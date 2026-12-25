/**
 * 账号云同步服务:把 AuthSession + HTTP transport + CloudSyncCoordinator 接到一个
 * ProfileStore 上。**纯逻辑,不碰 UI** —— 界面(登录框/同步按钮)由场景负责。
 *
 * 登录后会自动订阅 store 的 `saved` 事件做异步上传(战斗结算落盘后触发)。
 * 账号名(accountKey)与 token 一起持久化,刷新页面后能自动恢复会话。
 */
import { clearAnonId, getOrCreateAnonId, rotateAnonId } from '../net/anonId'
import type { ProfileStore } from '../profile/ProfileStore'
import { LocalStorageProfileStorage } from '../profile/storage'
import { apiBase, apiUrl, HttpError, jsonRequest, type FetchLike } from './api'
import { AuthSession, type AuthStorage } from './auth'
import { CloudSyncCoordinator } from './coordinator'
import { CloudSyncMetaStore } from './metadata'
import { createHttpCloudSyncTransport } from './httpTransport'
import type { CloudSyncRunResult } from './types'
import { flushLocalData, isNativeClient, openAdminPanel } from '../platform/runtime'
import { RetryGate } from './retry'
import policy from '../platform/clientPolicy.json'
import { ScoreQueue } from '../leaderboard/scoreQueue'

const ACCOUNT_KEY = 'bjtu-rogue:auth:account'

const DEFAULT_FETCH: FetchLike = (input, init) => fetch(input, init)

export class CloudSyncService {
  private readonly auth: AuthSession
  private readonly storage: AuthStorage
  private readonly fetchImpl: FetchLike
  private coordinator: CloudSyncCoordinator | null = null
  private accountKey: string | null = null
  private unsubscribe: (() => void) | null = null
  private generation = 0
  private identity: { schemaVersion: 1; id: string; username: string; is_staff?: boolean } | null = null
  private adminOpenedGeneration = -1
  private syncGate: RetryGate<CloudSyncRunResult> | null = null
  private verified = false
  private readonly resultListeners = new Set<(result: CloudSyncRunResult) => void>()
  subscribe(listener: (result: CloudSyncRunResult) => void): () => void {
    this.resultListeners.add(listener)
    return () => this.resultListeners.delete(listener)
  }
  private readonly connectionListeners = new Set<() => void>()
  /** 订阅登录/在线状态变化（刷新角标用）。 */
  subscribeConnection(listener: () => void): () => void {
    this.connectionListeners.add(listener)
    return () => this.connectionListeners.delete(listener)
  }
  private notifyConnection(): void {
    for (const listener of [...this.connectionListeners]) {
      try { listener() } catch { /* UI 刷新失败不影响账号状态 */ }
    }
  }
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly resume = (): void => { void this.syncGate?.trigger() }
  private readonly manual = (): void => { void this.sync() }
  /** 客户端菜单的“管理后台”：仅在已登录且服务端确认 staff 时尝试。 */
  private readonly openAdmin = (event: Event): void => {
    const detail = (event as CustomEvent<{ handled?: boolean }>).detail
    if (detail && typeof detail === 'object') {
      detail.handled = this.auth.isLoggedIn && this.verified && this.identity?.is_staff === true
    }
    void this.openAdminSession().catch(() => {})
  }

  constructor(
    private readonly store: ProfileStore,
    fetchImpl: FetchLike = DEFAULT_FETCH,
    storage?: AuthStorage,
  ) {
    this.fetchImpl = fetchImpl
    this.storage = storage ?? new LocalStorageProfileStorage()
    this.auth = new AuthSession(fetchImpl, this.storage)
    // 管理后台的“退出并返回游戏”会带 `?logout=1`：先清游戏 JWT/账号，
    // 否则下一次进入游戏又会被管理员自动重定向回后台，永远换不回普通账号。
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      if (params.get('logout') === '1') {
        this.auth.logout()
        try {
          this.storage.remove(ACCOUNT_KEY)
        } catch {
          // 存储不可用也不影响本次登出
        }
        params.delete('logout')
        const qs = params.toString()
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`,
        )
      }
    }
    // 刷新后 token 还在 → 恢复账号名并重建协调器。
    // 先切到该账号自己的本地档：刷新页面不能把上一个账号的金币带进来。
    const restored = this.readAccount()
    if (restored) {
      this.store.switchAccount(restored, { migrateGuest: true })
      this.attach(restored)
      // 刷新/切场景恢复会话时，后台验证一次 token 把状态从「离线恢复」变成「已登录」；
      // 网页端也要做，否则退出联机房间回到主菜单后角标会一直显示离线账号。
      queueMicrotask(() => {
        void this.verifyIdentity().finally(() => {
          this.notifyConnection()
          void this.syncGate?.trigger()
        })
      })
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.resume)
      window.addEventListener('bjtu-resume', this.resume)
      window.addEventListener('bjtu-sync', this.manual)
      window.addEventListener('bjtu-admin', this.openAdmin)
    }
  }

  get isLoggedIn(): boolean {
    return this.auth.isLoggedIn
  }

  get currentAccountKey(): string | null {
    return this.accountKey
  }

  get accountId(): string | null { return this.identity?.id ?? null }
  async verifiedCredentials(): Promise<{ id: string; token: string } | null> {
    if (!await this.verifyIdentity() || !this.auth.accessToken || !this.identity) return null
    return { id: this.identity.id, token: this.auth.accessToken }
  }
  get connectionState(): 'offline' | 'online' | 'reauth-required' | 'guest' {
    return this.accountKey && !this.auth.isLoggedIn ? 'reauth-required' : this.auth.connectionState
  }

  /** 反馈等附加请求可复用当前游戏登录的 access token。 */
  get accessToken(): string | null {
    return this.auth.accessToken
  }

  async register(username: string, password: string): Promise<void> {
    await this.auth.register(username, password)
    this.persistAccount(username)
    this.enterAccount(username, true)
    this.notifyConnection()
    if (isNativeClient()) {
      await this.verifyIdentity()
      this.notifyConnection()
    }
  }

  async login(username: string, password: string): Promise<void> {
    await this.auth.login(username, password)
    this.persistAccount(username)
    this.enterAccount(username, true)
    this.notifyConnection()
    if (isNativeClient()) {
      await this.verifyIdentity()
      this.notifyConnection()
    }
  }

  logout(): void {
    this.auth.logout()
    try {
      this.storage.remove(ACCOUNT_KEY)
    } catch {
      // 忽略
    }
    this.detach()
    // 退出后回到访客档；同时换掉设备匿名身份，避免下一个账号继续使用
    // 上一个账号已经 claim 过的 anon_id（否则排行榜会把成绩记到旧账号）。
    clearAnonId(this.storage)
    this.store.switchAccount(null)
    this.notifyConnection()
  }

  /**
   * 进入某个账号的本地档再挂云同步。
   *
   * `migrateGuest` 只在设备上第一次登录时生效：把访客档交给该账号并删除访客档，
   * 之后同一台设备上的其他账号就看不到这份进度了。
   */
  private enterAccount(username: string, migrateGuest: boolean): void {
    this.detach()
    this.store.switchAccount(username, { migrateGuest })
    this.attach(username)
  }

  /** 场景关闭时退订；**不清 token / 账号**，下次进入场景还能恢复登录。 */
  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.resume)
      window.removeEventListener('bjtu-resume', this.resume)
      window.removeEventListener('bjtu-sync', this.manual)
      window.removeEventListener('bjtu-admin', this.openAdmin)
    }
    this.detach()
  }

  /** 立即同步一次。未登录返回 offline。 */
  async sync(): Promise<CloudSyncRunResult> {
    if (!this.coordinator) return { kind: 'offline', message: '未登录' }
    if (!this.auth.isLoggedIn) return { kind: 'offline', message: '需要重新登录；本地进度可继续游玩' }
    const result = await this.syncGate?.trigger(true)
    if (result && result.kind !== 'offline' && this.auth.isLoggedIn) {
      this.auth.markOnline()
      this.notifyConnection()
    }
    return result ?? { kind: 'busy' }
  }

  async resolveConflict(choice: 'local' | 'cloud'): Promise<CloudSyncRunResult> {
    if (!this.coordinator || !await this.verifyIdentity()) return { kind: 'offline', message: '需要先联网验证原账号' }
    return this.coordinator.resolveConflict(choice)
  }

  private async verifyIdentity(): Promise<boolean> {
    if (!this.auth.isLoggedIn || !this.accountKey) return false
    const generation = this.generation
    const request = () => jsonRequest<{ id: string; username: string; is_staff?: boolean }>(this.fetchImpl, apiUrl('auth/me/'), { method: 'GET', token: this.auth.accessToken })
    try {
      let account
      try { account = await request() } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 401 || !await this.auth.refresh()) throw error
        account = await request()
      }
      if (generation !== this.generation) return false
      if (typeof account.id !== 'string' || account.username !== this.accountKey || (this.identity && this.identity.id !== account.id)) throw new Error('账号身份不一致，请重新登录')
      this.identity = { schemaVersion: 1, ...account }
      this.storage.write(`bjtu-rogue:identity:${encodeURIComponent(this.accountKey)}`, JSON.stringify(this.identity))
      await flushLocalData()
      this.verified = true
      this.auth.markOnline()
      this.notifyConnection()
      return true
    } catch { this.verified = false; this.auth.markOffline(); this.notifyConnection(); return false }
  }

  /**
   * 管理员入口。网页端返回一次性链接，由调用方整页跳转；桌面端把同一个
   * 链接交给应用内子窗口打开（安卓退回系统浏览器）。新窗口里没有游戏
   * 网络栈的 session，所以链接自带短命、单次使用的登录令牌，打开后由
   * 服务端建立 session 再进自写看板 `/admin/dashboard/`，而不是 Django
   * 登录页。
   *
   * 一次登录只打开一次；离线缓存不能触发管理员入口。
   */
  async openAdminSession(): Promise<string | null> {
    if (!isNativeClient()) return this.requestAdminSessionUrl()
    if (!this.auth.isLoggedIn || !this.verified || this.identity?.is_staff !== true || this.adminOpenedGeneration === this.generation) return null
    const generation = this.generation
    // 先占位再 await：登录后的两个回调（登录框 + 主菜单）同时到达时只开一次入口。
    this.adminOpenedGeneration = generation
    try {
      const url = await this.requestAdminSessionUrl()
      if (!url) {
        if (this.generation === generation) this.adminOpenedGeneration = -1
        return null
      }
      await openAdminPanel(url)
      return null
    } catch (error) {
      if (this.generation === generation) this.adminOpenedGeneration = -1
      throw error
    }
  }

  private async requestAdminSessionUrl(): Promise<string | null> {
    if (!this.auth.isLoggedIn) return null
    const request = (): Promise<{ url?: unknown }> =>
      jsonRequest<{ url?: unknown }>(this.fetchImpl, apiUrl('auth/admin-session/'), {
        method: 'POST',
        token: this.auth.accessToken,
      })
    const parse = (data: { url?: unknown }): string | null =>
      typeof data?.url === 'string' && data.url.startsWith('/') ? data.url : null
    try {
      return parse(await request())
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) {
        if (await this.auth.refresh()) {
          try {
            return parse(await request())
          } catch {
            return null
          }
        }
      }
      return null
    }
  }

  /** 把本设备的匿名 ID 绑到当前账号，让排行榜/反馈显示真实用户名。 */
  private claimAnonId(): void {
    if (!this.auth.isLoggedIn) return
    const attempt = async (anonId: string, canRotate: boolean): Promise<void> => {
      try {
        await jsonRequest(this.fetchImpl, apiUrl('auth/claim/'), {
          method: 'POST',
          token: this.auth.accessToken,
          body: { anon_id: anonId },
        })
      } catch (err) {
        if (err instanceof HttpError && err.status === 401 && (await this.auth.refresh())) {
          await attempt(anonId, canRotate)
          return
        }
        // 409：这个 anon_id 已属于别的账号（同一台设备切换账号）。
        // 换一个新的匿名身份再绑一次，否则新账号的反馈/成绩会记到旧账号名下。
        if (canRotate && err instanceof HttpError && err.status === 409) {
          await attempt(rotateAnonId(this.storage), false)
        }
      }
    }
    void attempt(getOrCreateAnonId(this.storage), true)
  }

  private attach(username: string): void {
    const generation = ++this.generation
    this.accountKey = username
    try {
      const raw = this.storage.read(`bjtu-rogue:identity:${encodeURIComponent(username)}`)
      this.identity = raw ? JSON.parse(raw) as typeof this.identity : null
    } catch { this.identity = null }
    // 登录/恢复会话时把匿名 ID 绑到账号；失败只影响显示名，不影响游戏。
    this.claimAnonId()
    const metaStore = new CloudSyncMetaStore(this.storage, username)
    const transport = createHttpCloudSyncTransport(this.auth, this.fetchImpl)
    this.coordinator = new CloudSyncCoordinator({
      accountKey: username,
      store: this.store,
      metaStore,
      transport,
      isCurrent: () => this.generation === generation,
      flush: flushLocalData,
      backupConflict: async (local, cloud) => {
        this.storage.write(`bjtu-rogue:conflict:${encodeURIComponent(username)}:${Date.now()}`, JSON.stringify({ schemaVersion: 1, local, cloud }))
        await flushLocalData()
      },
    })
    const coordinator = this.coordinator
    this.syncGate = new RetryGate(async () => {
      if (isNativeClient() && !await this.verifyIdentity()) return { kind: 'offline', message: '联网验证暂不可用，本地进度已保留' }
      const result = await coordinator.sync()
      if (this.generation === generation) for (const listener of this.resultListeners) listener(result)
      if (this.generation === generation && this.verified && this.identity && this.auth.accessToken) {
        await new ScoreQueue(this.storage, flushLocalData).drain(this.identity.id, this.auth.accessToken, apiBase(), this.fetchImpl, () => this.generation === generation)
      }
      return result
    }, (result) => result.kind === 'offline', policy.retryDelayMs)
    if (isNativeClient()) {
      this.timer = setInterval(this.resume, policy.retryDelayMs[0])
      queueMicrotask(this.resume)
    }
    // 本地写盘成功后异步上传。结算走 `update()` 触发 `updated`,这里 fire-and-forget;
    // 指纹不含音量/显示模式,改设置不会产生无意义的云端上传(见 projection.syncFingerprint)。
    this.unsubscribe = this.store.subscribe((_profile, event) => {
      if ((event === 'updated' || event === 'saved') && this.coordinator) {
        void this.syncGate?.trigger()
      }
    })
  }

  private detach(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.generation++
    this.unsubscribe?.()
    this.unsubscribe = null
    this.coordinator = null
    this.accountKey = null
    this.identity = null
    this.verified = false
    this.syncGate = null
  }

  private persistAccount(username: string): void {
    try {
      this.storage.write(ACCOUNT_KEY, username)
    } catch {
      // 写失败只影响下次免登录,不影响本次
    }
  }

  private readAccount(): string | null {
    try {
      const value = this.storage.read(ACCOUNT_KEY)
      return value && value.trim() ? value.trim() : null
    } catch {
      return null
    }
  }
}
