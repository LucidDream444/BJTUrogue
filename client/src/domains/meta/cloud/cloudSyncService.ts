/**
 * 账号云同步服务:把 AuthSession + HTTP transport + CloudSyncCoordinator 接到一个
 * ProfileStore 上。**纯逻辑,不碰 UI** —— 界面(登录框/同步按钮)由场景负责。
 *
 * 登录后会自动订阅 store 的 `saved` 事件做异步上传(战斗结算落盘后触发)。
 * 账号名(accountKey)与 token 一起持久化,刷新页面后能自动恢复会话。
 */
import type { AdminOverview } from '../admin/adminTypes'
import type { ProfileStore } from '../profile/ProfileStore'
import { LocalStorageProfileStorage } from '../profile/storage'
import { apiUrl, HttpError, jsonRequest, type FetchLike } from './api'
import { AuthSession, type AuthStorage } from './auth'
import { CloudSyncCoordinator } from './coordinator'
import { CloudSyncMetaStore } from './metadata'
import { createHttpCloudSyncTransport } from './httpTransport'
import type { CloudSyncRunResult } from './types'

const ACCOUNT_KEY = 'bjtu-rogue:auth:account'

const DEFAULT_FETCH: FetchLike = (input, init) => fetch(input, init)

export class CloudSyncService {
  private readonly auth: AuthSession
  private readonly storage: AuthStorage
  private readonly fetchImpl: FetchLike
  private coordinator: CloudSyncCoordinator | null = null
  private accountKey: string | null = null
  private unsubscribe: (() => void) | null = null

  constructor(
    private readonly store: ProfileStore,
    fetchImpl: FetchLike = DEFAULT_FETCH,
    storage?: AuthStorage,
  ) {
    this.fetchImpl = fetchImpl
    this.storage = storage ?? new LocalStorageProfileStorage()
    this.auth = new AuthSession(fetchImpl, this.storage)
    // 刷新后 token 还在 → 恢复账号名并重建协调器。
    const restored = this.readAccount()
    if (this.auth.isLoggedIn && restored) this.attach(restored)
  }

  get isLoggedIn(): boolean {
    return this.auth.isLoggedIn
  }

  get currentAccountKey(): string | null {
    return this.accountKey
  }

  async register(username: string, password: string): Promise<void> {
    await this.auth.register(username, password)
    this.persistAccount(username)
    this.attach(username)
  }

  async login(username: string, password: string): Promise<void> {
    await this.auth.login(username, password)
    this.persistAccount(username)
    this.attach(username)
  }

  logout(): void {
    this.auth.logout()
    try {
      this.storage.remove(ACCOUNT_KEY)
    } catch {
      // 忽略
    }
    this.detach()
  }

  /** 场景关闭时退订；**不清 token / 账号**，下次进入场景还能恢复登录。 */
  dispose(): void {
    this.detach()
  }

  /** 立即同步一次。未登录返回 offline。 */
  async sync(): Promise<CloudSyncRunResult> {
    if (!this.coordinator) return { kind: 'offline', message: '未登录' }
    return this.coordinator.sync()
  }

  /**
   * staff 账号用游戏 JWT 读取管理概览；非 staff、未登录或网络失败一律返回 null。
   * 这是附加查询，不参与游戏循环，失败不影响游戏。
   */
  async fetchAdminOverview(): Promise<AdminOverview | null> {
    if (!this.auth.isLoggedIn) return null
    const request = (): Promise<AdminOverview> =>
      jsonRequest<AdminOverview>(this.fetchImpl, apiUrl('admin/overview/'), {
        method: 'GET',
        token: this.auth.accessToken,
      })
    try {
      return await request()
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) {
        if (await this.auth.refresh()) {
          try {
            return await request()
          } catch {
            return null
          }
        }
      }
      return null
    }
  }

  private attach(username: string): void {
    this.accountKey = username
    const metaStore = new CloudSyncMetaStore(this.storage, username)
    const transport = createHttpCloudSyncTransport(this.auth, this.fetchImpl)
    this.coordinator = new CloudSyncCoordinator({
      accountKey: username,
      store: this.store,
      metaStore,
      transport,
    })
    // 本地写盘成功后异步上传。结算走 `update()` 触发 `updated`,这里 fire-and-forget;
    // 指纹不含音量/显示模式,改设置不会产生无意义的云端上传(见 projection.syncFingerprint)。
    this.unsubscribe = this.store.subscribe((_profile, event) => {
      if ((event === 'updated' || event === 'saved') && this.coordinator) {
        void this.coordinator.sync()
      }
    })
  }

  private detach(): void {
    this.unsubscribe?.()
    this.unsubscribe = null
    this.coordinator = null
    this.accountKey = null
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
