/**
 * 局外档的读写门面。**这就是 D4 对外提供的「存档接口」**（《人员分工方案》§四）：
 * 界面、以及别的域要持久化自己的数据时，都走它，**不自己碰 `localStorage`**。
 *
 * ## 三条不变式（每条都有单测钉着）
 *
 * 1. **`load()` 永不抛异常。** 存储读不出来（隐私模式、被清、配额满）只反映在
 *    返回的 `LoadOutcome` 上。游戏的核心循环不该因为存档挂掉 —— 这跟红线 1
 *    「服务端挂掉不影响游戏」是同一个态度，只是对象换成了本地存储。
 * 2. **`update()` 是先克隆再改，改完才落盘。** mutator 抛异常时内存档保持原样
 *    （不会改到一半），落盘失败时内存档照常可用 —— 玩家这一局继续玩，
 *    只是这一次没存上。
 * 3. **看不懂的档不覆盖。** 版本比本版新 / JSON 坏了 / 迁移链断了，都把原文
 *    **原样备份**到 `PROFILE_BACKUP_KEY`，再另起一份新档。
 *
 * ## 为什么每次 `update()` 都要过一遍 `normalizeProfile()`
 *
 * 它把"改动写错了"从一个**要等下次启动才炸的坏档**，变成一次当场被夹回合法范围的
 * 赋值。代价是每次改动多一次对象构造，量级上可以忽略（这个档只有几十个字段）。
 *
 * ## 云同步的接入位置
 *
 * 云同步是 Store 的**订阅者**，不是 `ProfileStorage` 的另一个实现：
 * 订阅 `'updated'` → 确认 `lastError === null` → 异步上传 `snapshot()`。
 * 这样本地写盘永远是同步的，网络慢或断线都不会阻塞战斗；`revision` 用于
 * 去重与冲突判断。不要把网络请求塞进 `ProfileStorage.write()`。
 */

import { createDefaultProfile } from './defaults'
import {
  cloneProfile,
  mergeSettings,
  migrateProfile,
  normalizeProfile,
  type MigrationRegistry,
} from './migrate'
import type { ProfileStorage } from './storage'
import {
  PROFILE_BACKUP_KEY,
  PROFILE_STORAGE_KEY,
  profileBackupKeyForAccount,
  profileStorageKeyForAccount,
  type LoadOutcome,
  type ProfileData,
  type ProfileSelection,
  type ProfileSettings,
} from './types'

/** 档发生变化时通知谁。**设置界面与暂停菜单同步靠的就是它**（需求 §4.5）。 */
export type ProfileStoreEvent =
  | 'loaded'
  | 'updated'
  | 'reset'
  /** 云端存档已成功应用到本地。它与普通 update 分开，因为 revision 不一定前进。 */
  | 'cloud-loaded'
  /** 云端载荷版本过高或无法迁移，本机档完全未修改。 */
  | 'cloud-rejected'
  /** `save()` 成功。云同步层可以在收到它之后再决定何时上传。 */
  | 'saved'
  /** `save()` 仍失败。界面靠 `lastError` 显示原因并保留重试入口。 */
  | 'save-failed'

export type ProfileListener = (profile: ProfileData, event: ProfileStoreEvent) => void

export interface ProfileStoreOptions {
  storage: ProfileStorage
  key?: string
  backupKey?: string
  /** 注入迁移表。**只给测试用**，产品里不传，走真表 */
  migrations?: MigrationRegistry
}

export class ProfileStore {
  private readonly storage: ProfileStorage
  private key: string
  private backupKey: string
  private readonly migrations: MigrationRegistry | undefined

  private current: ProfileData = createDefaultProfile()
  private outcome: LoadOutcome = { status: 'fresh' }
  private error: string | null = null
  private readonly listeners = new Set<ProfileListener>()

  constructor(options: ProfileStoreOptions) {
    this.storage = options.storage
    this.key = options.key ?? PROFILE_STORAGE_KEY
    this.backupKey = options.backupKey ?? PROFILE_BACKUP_KEY
    this.migrations = options.migrations
  }

  // ------------------------------------------------------------------ 读

  /**
   * 从存储读一份档。**把结论返回给调用方，不抛异常。**
   *
   * 迁移成功后**立刻落一次盘**：不落的话下次启动还会走同一条迁移，而
   * "迁移只在内存里发生过"这件事在玩家那边完全看不出来 —— 只有等到某天
   * 那条迁移被删掉，档才会开始读不出来。
   *
   * 全新档**不立刻落盘**：让存储保持空的，直到玩家真的改了什么。
   * 这样"从没玩过的人"和"玩过但没做任何持久化改动的人"在存储里长得一样。
   */
  load(): LoadOutcome {
    let raw: string | null
    try {
      raw = this.storage.read(this.key)
    } catch (err) {
      return this.recover(`存储读不出来：${messageOf(err)}`, null)
    }

    if (raw === null) {
      this.current = createDefaultProfile()
      this.error = null
      return this.finish({ status: 'fresh' })
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return this.recover('存档不是合法 JSON', raw)
    }

    const result = this.migrations
      ? migrateProfile(parsed, this.migrations)
      : migrateProfile(parsed)

    if (result.outcome.status === 'recovered') {
      return this.recover(result.outcome.reason, raw)
    }

    this.current = result.profile
    this.error = null
    if (result.outcome.status === 'migrated') this.writeCurrent()
    return this.finish(result.outcome)
  }

  /**
   * 切换到某个账号的本地档（`null` = 访客档），并立即读一遍。
   *
   * 同一台设备上，账号 A 和账号 B 必须各有一份独立的 `ProfileData`。
   * 11.29 的用户反馈「切换账号后金币互通」就是所有账号共用 `PROFILE_STORAGE_KEY`
   * 造成的：退出登录只清了 token，没有换档。
   *
   * `migrateGuest`：第一次把访客档收编到账号时用。只有目标账号的 key
   * **还不存在**才搬，搬完把访客档删掉 —— 否则下一个账号登录时会再捡到
   * 同一份金币，这正是要修的 bug。搬失败（存储不可用）不阻塞登录：
   * 账号按新档开始，后面的云存档仍会尝试拉回进度。
   */
  switchAccount(
    accountKey: string | null,
    options: { migrateGuest?: boolean } = {},
  ): LoadOutcome {
    const nextKey = profileStorageKeyForAccount(accountKey)
    if (nextKey === this.key) return this.outcome
    if (accountKey !== null && options.migrateGuest === true) {
      this.claimGuestProfile(nextKey)
    }
    this.key = nextKey
    this.backupKey = profileBackupKeyForAccount(accountKey)
    this.current = createDefaultProfile()
    this.outcome = { status: 'fresh' }
    this.error = null
    return this.load()
  }

  /** 把访客档原样交给账号；账号已经有档时不覆盖，也不动访客档。 */
  private claimGuestProfile(accountKey: string): void {
    try {
      const guest = this.storage.read(PROFILE_STORAGE_KEY)
      if (guest === null) return
      if (this.storage.read(accountKey) !== null) return
      this.storage.write(accountKey, guest)
      this.storage.remove(PROFILE_STORAGE_KEY)
    } catch {
      // 存储不可用：不迁移，账号从新档开始。这不是数据损坏，别把登录拖死。
    }
  }

  /** 当前档。**只读约定** —— 要改走 `update()`，否则改动不会落盘。 */
  get profile(): ProfileData {
    return this.current
  }

  /** 上一次 `load()` 的结论。界面用它决定要不要提示玩家。 */
  get lastOutcome(): LoadOutcome {
    return this.outcome
  }

  /** 上一次存储操作的错误。`null` = 一切正常。 */
  get lastError(): string | null {
    return this.error
  }

  /** 可被云同步层安全读取的一份副本；修改它不会影响当前内存档。 */
  snapshot(): ProfileData {
    return cloneProfile(this.current)
  }

  // ------------------------------------------------------------------ 写

  /**
   * 改档并落盘。返回「落盘成功了没有」。
   *
   * ⚠️ 返回 `false` **不代表改动没生效** —— 内存档已经改了，玩家这一局照常玩。
   * 它只表示"这一次没存上"。要提示玩家的话，看 `lastError` 里的原因。
   */
  update(mutate: (draft: ProfileData) => void): boolean {
    let draft: ProfileData
    try {
      draft = cloneProfile(this.current)
      mutate(draft)
    } catch (err) {
      // mutator 自己炸了：**内存档一点不动**。改到一半的档比不改更糟，
      // 它会以一个"看起来正常"的样子落盘。
      this.error = `改档失败：${messageOf(err)}`
      this.emit('save-failed')
      return false
    }

    // revision 由 Store 统一维护，mutator 改不了它。即使这次落盘失败也要递增：
    // 内存中的进度已经变了，稍后的“重试保存”必须上传这个新版本。
    draft.revision = this.current.revision + 1
    this.current = normalizeProfile(draft)
    const ok = this.writeCurrent()
    this.emit('updated')
    return ok
  }

  /**
   * 主动重试落盘。存储不可用 / 配额满 → 返回 `false`，不抛。
   *
   * 这是界面的“重试保存”按钮调用的唯一入口。成功后它会发 `'saved'`，
   * 失败则发 `'save-failed'`；两个事件都不影响当前内存档。
   */
  save(): boolean {
    const ok = this.writeCurrent()
    this.emit(ok ? 'saved' : 'save-failed')
    return ok
  }

  /** 存储层内部写盘。**不通知订阅者**，由调用方决定发哪个语义事件。 */
  private writeCurrent(): boolean {
    try {
      this.storage.write(this.key, JSON.stringify(this.current))
      this.error = null
      return true
    } catch (err) {
      this.error = `存档写不进去：${messageOf(err)}`
      // 控制台留一份：画面上有没有提示是界面的事，但排查的人要能看到原因。
      console.warn('[profile]', this.error)
      return false
    }
  }

  /** 清档并写回默认。**只该由玩家主动触发。** */
  reset(): boolean {
    // Reset 也是一次修改；revision 不能从 42 回到 0，否则云端会把旧档误判成新档。
    this.current = {
      ...createDefaultProfile(),
      revision: this.current.revision + 1,
    }
    let removed = true
    try {
      this.storage.remove(this.key)
    } catch (err) {
      this.error = `清档失败：${messageOf(err)}`
      removed = false
    }
    const saved = this.writeCurrent()
    this.emit('reset')
    return removed && saved
  }

  // ------------------------------------------------------------- 常用改动

  /**
   * 改设置。**暂停菜单的「游戏音量」与设置菜单的「BGM 音量」调的是同一个方法**
   * —— 需求 §4.5 那句"改一处两边同步"就是靠"只有一处状态"实现的。
   */
  setSettings(patch: Partial<ProfileSettings>): boolean {
    return this.update((draft) => {
      draft.settings = mergeSettings(draft.settings, patch)
    })
  }

  /**
   * 把档里的显示模式同步到浏览器的**实际**状态。
   *
   * 只在状态真的变了时写盘。全屏请求成功、玩家按 Esc 退出全屏，以及窗口状态
   * 首次校正都调用这里；不能相信“刚才点的是全屏”就等于浏览器已经进入了全屏。
   */
  syncDisplayMode(isFullscreen: boolean): boolean {
    const displayMode = isFullscreen ? 'fullscreen' : 'windowed'
    if (this.current.settings.displayMode === displayMode) return true
    return this.setSettings({ displayMode })
  }

  /** 记住主菜单上的角色 / 难度选择（需求 §4.4：从升级页返回后要保留）。 */
  setSelection(patch: Partial<ProfileSelection>): boolean {
    return this.update((draft) => {
      draft.selected = { ...draft.selected, ...patch }
    })
  }

  /**
   * 结束首次进入引导。**成功后同一份档永远只写一次**，所以重复调用不会让
   * revision 无意义地前进；写盘失败时内存档仍标记为已看，本次会话不会被反复拦住。
   */
  markTutorialSeen(): boolean {
    if (this.current.onboarding.tutorialSeen) return this.error === null
    return this.update((draft) => {
      draft.onboarding.tutorialSeen = true
    })
  }

  /** 首次生成才写档；后续同类及分裂后代不会反复推进 revision。 */
  recordEnemyEncounter(kind: string): boolean {
    if (this.current.encounteredEnemyKinds.includes(kind)) return this.error === null
    return this.update((draft) => {
      draft.encounteredEnemyKinds.push(kind)
    })
  }

  /**
   * 把一份云端载荷应用到本地。**这是下载云档的唯一入口。**
   *
   * - 先走正式迁移；版本比本版新、坏 JSON 或迁移链断裂时整次拒绝，本机档不动；
   * - 音量、显示模式等设备设置永远保留当前本机值；
   * - revision 只允许前进，防止本机设置已经产生更新的 revision 时被云档回退；
   * - 这不是普通 `update()`，不会额外 +1。
   */
  applyCloudProfile(raw: unknown): boolean {
    const migrated = migrateProfile(raw)
    if (migrated.outcome.status === 'recovered') {
      this.emit('cloud-rejected')
      return false
    }

    const remote = migrated.profile
    this.current = normalizeProfile({
      ...remote,
      revision: Math.max(this.current.revision, remote.revision),
      settings: { ...this.current.settings },
    })
    const ok = this.writeCurrent()
    this.emit(ok ? 'cloud-loaded' : 'save-failed')
    return ok
  }

  // ------------------------------------------------------------- 订阅

  /** 订阅变化。**返回退订函数，场景 shutdown 里必须调**（同 `core/events.ts` 的约定）。 */
  subscribe(fn: ProfileListener): () => void {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  // ------------------------------------------------------------- 内部

  /**
   * 走「看不懂的档」这条路：**先把原文备份掉，再换成默认档**。
   *
   * 顺序不能反：先换档后备份的话，中间任何一步失败都会把原文永久丢掉。
   */
  private recover(reason: string, raw: string | null): LoadOutcome {
    if (raw !== null) this.backup(raw)
    this.current = createDefaultProfile()
    return this.finish({ status: 'recovered', reason })
  }

  /** 备份是**尽力而为**：备份失败不能把"继续玩"也一起拖下水。 */
  private backup(raw: string): void {
    try {
      this.storage.write(this.backupKey, raw)
    } catch {
      // 存储本来就坏了，备份写不进去是预期内的事。
      // 这里**不能**改 this.error —— 那条信息是给界面"存档坏了"用的，
      // 被备份的失败覆盖掉的话，玩家看到的提示会变成一句无关的话。
    }
  }

  private finish(outcome: LoadOutcome): LoadOutcome {
    this.outcome = outcome
    this.emit('loaded')
    return outcome
  }

  private emit(event: ProfileStoreEvent): void {
    // 复制一份再遍历：订阅者在回调里退订不会让迭代器失效（同 `TypedBus.emit`）。
    for (const fn of [...this.listeners]) {
      try {
        fn(this.current, event)
      } catch (err) {
        // 一个订阅者炸掉不能拖垮其他订阅者，更不能中断游戏主循环。
        console.error('[profile] 订阅者抛异常：', err)
      }
    }
  }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
