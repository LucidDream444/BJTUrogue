import Phaser from 'phaser'
import { isMobileLike } from '@/core/mobileShell'
import { WEAPON_ART } from '@/core/assetManifest'
import { coopChestWeaponCount } from '@/core/config'
import type { WeaponId } from './config'
import { textureKeyFor } from '@/core/assets'
import type { CombatSession } from './CombatSession'
import type { Unsubscribe } from '@/core/events'
import type { LootChestSnap, LootGroundSnap } from '@/domains/coop/protocol'

interface GroundWeapon {
  id: WeaponId
  image: Phaser.GameObjects.Image
  label: Phaser.GameObjects.Text
  reward: boolean
  /** 这把武器是从哪个箱子里掉出来的；拾取后把那个箱子标成已完成。 */
  chest?: ChestRuntime
}

type ChestState = 'closed' | 'dropped' | 'collected'

interface ChestRuntime {
  image: Phaser.GameObjects.Image
  hint: Phaser.GameObjects.Text
  state: ChestState
  openedAt: number
}

/** 联机权威战利品快照（与 `LootStateMsg` 的 `chests`/`ground` 同构）。 */
export interface LootSnapshot {
  chests: LootChestSnap[]
  ground: LootGroundSnap[]
}

/**
 * Boss chest plus persistent room loot. Replacement drops remain until picked up or room exit.
 *
 * ★ 2026-11-28：从「一个箱子」扩展成「一组箱子」—— BOSSRUSH 每击败一位首领
 * 要在场地里同时刷新三个。普通闯关仍然只 `spawn()` 一个，行为不变。
 */
export class FirstBossLoot {
  private readonly mobile = isMobileLike()
  private chests: ChestRuntime[] = []
  private readonly halo: Phaser.GameObjects.Graphics
  private readonly ground: GroundWeapon[] = []
  private choice: GroundWeapon | null = null
  /** 访客：已向房主请求拾取的地面武器坐标（等待授权期间不重复请求）。 */
  private guestPickupPending: { x: number; y: number } | null = null
  private readonly off: Unsubscribe
  private disposed = false
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly session: CombatSession,
  ) {
    this.halo = scene.add.graphics().setDepth(4)
    this.off = session.bus.on('weapon_replaced', (e) => this.drop(e.dropped, e.x, e.y, false))
  }
  get replacementPending(): boolean {
    return this.choice !== null
  }
  get completed(): boolean {
    return this.chests.length > 0 && this.chests.every((chest) => chest.state === 'collected')
  }
  /**
   * 宝箱**开过了没有**（开了 = 里面那把武器已经掉出来了）。
   *
   * ⚠️ **`reset()` 会把答案抹掉**（它把所有箱子清掉），所以调用方必须在
   * `reset()` **之前**问 —— `BattleScene.settleChest()` 就是干这个的。
   * 记下来的用途是「这一间的宝箱开过就不再出现」，见那一段。
   */
  get opened(): boolean {
    return this.chests.some((chest) => chest.state !== 'closed')
  }
  /** 当前宝箱与地面武器的权威快照（联机同步用）。 */
  snapshot(): LootSnapshot {
    return {
      chests: this.chests.map((chest) => ({
        x: chest.image.x,
        y: chest.image.y,
        state: chest.state,
      })),
      ground: this.ground.map((item) => ({
        id: item.id,
        x: item.image.x,
        y: item.image.y,
        reward: item.reward,
        ...(item.chest ? { chest: this.chests.indexOf(item.chest) } : {}),
      })),
    }
  }
  /** 快照指纹，用于变更检测（只在变化时广播/应用）。 */
  snapshotKey(): string {
    return JSON.stringify(this.snapshot())
  }
  /** 联机访客：按房主权威快照重建本地宝箱与地面武器（不发任何事件）。 */
  applySnapshot(snap: LootSnapshot): void {
    // 直接清空选择，不碰可能已销毁对象的 label。
    this.choice = null
    for (const item of this.ground) {
      item.image.destroy()
      item.label.destroy()
    }
    this.ground.length = 0
    for (const chest of this.chests) {
      chest.image.destroy()
      chest.hint.destroy()
    }
    this.chests.length = 0
    this.halo.clear()
    const cfg = this.session.cfg.chest
    for (const c of snap.chests) {
      const image = this.scene.add
        .image(c.x, c.y, textureKeyFor(this.scene, WEAPON_ART.chest))
        .setDisplaySize(cfg.visualSize, cfg.visualSize)
        .setDepth(c.y + 1)
      const closed = c.state === 'closed'
      const hint = this.scene.add
        .text(
          c.x,
          c.y - 48,
          closed
            ? this.mobile
              ? '宝箱 · 靠近点互动键'
              : '宝箱 · 靠近按 E'
            : this.mobile
              ? '宝箱已开启 · 靠近后点互动键'
              : '宝箱已开启 · 靠近武器按 E',
          {
            fontFamily: 'Microsoft YaHei',
            fontSize: '14px',
            color: '#fff1ac',
            stroke: '#13182d',
            strokeThickness: 4,
          },
        )
        .setOrigin(0.5)
        .setDepth(4000)
      if (!closed) image.setTint(0x87cfff).setAlpha(0.6)
      this.chests.push({
        image,
        hint,
        state: c.state,
        // 已开箱（非 collected）不重放开箱特效。
        openedAt: c.state === 'dropped' ? this.session.clock.nowMs - cfg.openFxMs : 0,
      })
    }
    for (const g of snap.ground) {
      const def = this.session.cfg.weapons.find((w) => w.id === g.id)
      if (!def) continue
      const image = this.scene.add
        .image(g.x, g.y, textureKeyFor(this.scene, def.artKey))
        .setDisplaySize(51, 46)
        .setDepth(g.y + 10)
      const label = this.scene.add
        .text(g.x, g.y - 38, def.name + (this.mobile ? ' · 点互动键拾取' : ' · 按 E 拾取'), {
          fontFamily: 'Microsoft YaHei',
          fontSize: '12px',
          color: '#f9e8bd',
          stroke: '#0b1320',
          strokeThickness: 4,
          align: 'center',
        })
        .setOrigin(0.5)
        .setDepth(4000)
      this.ground.push({
        id: g.id as WeaponId,
        image,
        label,
        reward: g.reward,
        chest: g.chest !== undefined ? this.chests[g.chest] : undefined,
      })
    }
    if (this.guestPickupPending) {
      const p = this.guestPickupPending
      if (!this.ground.some((g) => Math.hypot(g.image.x - p.x, g.image.y - p.y) <= 48)) {
        this.guestPickupPending = null
      }
    }
  }
  reset(): void {
    this.cancelReplacement()
    this.guestPickupPending = null
    for (const item of this.ground) {
      item.image.destroy()
      item.label.destroy()
    }
    this.ground.length = 0
    for (const chest of this.chests) {
      chest.image.destroy()
      chest.hint.destroy()
    }
    this.chests.length = 0
    this.halo.clear()
  }
  spawn(x: number, y: number): void {
    this.spawnMany([{ x, y }])
  }
  /**
   * 一次摆多个箱子。已经摆过一组时返回 `false` —— 与原来的 `spawn()` 同一条
   * 「不重复刷」的守卫，BOSSRUSH 每层换首领前会先 `reset()`。
   */
  spawnMany(points: readonly { x: number; y: number }[]): boolean {
    if (this.chests.length > 0 || points.length === 0) return false
    for (const { x, y } of points) {
      // ⚠️ `visualSize` 是**边长**，当成净空半径用要减半 —— 见 `TerrainMap.safeSpawn()`：
      //    直接拿 56 当半径 = 要求 112px 的空地，比门洞还宽，宝箱会被扔到走廊去（实测 200—540px）。
      //    第四个参数是**通行半径** = 玩家：宝箱不是走过去的，是玩家走过去开它。
      const point = this.session.terrain.safeSpawn(
        x,
        y,
        this.session.cfg.chest.visualSize / 2,
        this.session.player.model.stats.radius,
      )
      const image = this.scene.add
        .image(point.x, point.y, textureKeyFor(this.scene, WEAPON_ART.chest))
        .setDisplaySize(this.session.cfg.chest.visualSize, this.session.cfg.chest.visualSize)
        .setDepth(point.y + 1)
      const hint = this.scene.add
        .text(point.x, point.y - 48, this.mobile ? '宝箱 · 靠近点互动键' : '宝箱 · 靠近按 E', {
          fontFamily: 'Microsoft YaHei',
          fontSize: '14px',
          color: '#fff1ac',
          stroke: '#13182d',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(4000)
      this.chests.push({ image, hint, state: 'closed', openedAt: 0 })
    }
    // 联机：房主刷出宝箱后广播，让访客在同一位置补宝箱（若访客本地还没刷出来）。
    if (this.session.coopRole === 'host') {
      this.session.bus.emit('chest_spawned', {
        points: points.map((p) => ({ x: p.x, y: p.y })),
      })
    }
    return true
  }
  private drop(
    id: WeaponId,
    x: number,
    y: number,
    reward: boolean,
    chest?: ChestRuntime,
  ): GroundWeapon {
    const p = this.session.terrain.safeSpawn(x, y, this.session.player.model.stats.radius)
    const def = this.session.cfg.weapons.find((w) => w.id === id)!
    const image = this.scene.add
      .image(p.x, p.y, textureKeyFor(this.scene, def.artKey))
      .setDisplaySize(51, 46)
      .setDepth(p.y + 10)
    const label = this.scene.add
      .text(p.x, p.y - 38, def.name + (this.mobile ? ' · 点互动键拾取' : ' · 按 E 拾取'), {
        fontFamily: 'Microsoft YaHei',
        fontSize: '12px',
        color: '#f9e8bd',
        stroke: '#0b1320',
        strokeThickness: 4,
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(4000)
    const item = { id, image, label, reward, chest }
    this.ground.push(item)
    return item
  }
  private canInteract(): boolean {
    return (
      this.session.player.model.alive && !this.session.clock.paused && !this.session.clock.frozen
    )
  }
  interact(): void {
    if (!this.canInteract()) return
    const p = this.session.player,
      cfg = this.session.cfg.chest
    let nearestChest: ChestRuntime | null = null,
      chestDistance = cfg.interactRadius
    for (const chest of this.chests) {
      if (chest.state !== 'closed') continue
      const d = Phaser.Math.Distance.Between(p.x, p.y, chest.image.x, chest.image.y)
      if (d <= chestDistance) {
        chestDistance = d
        nearestChest = chest
      }
    }
    if (nearestChest) {
      if (this.session.coopRole === 'guest') {
        // 访客不本地开箱（不碰随机数），请房主权威开箱后广播快照。
        this.session.bus.emit('coop_guest_action', {
          kind: 'open_chest',
          x: nearestChest.image.x,
          y: nearestChest.image.y,
        })
        return
      }
      this.openChest(nearestChest)
      return
    }
    if (this.choice) {
      this.cancelReplacement()
      return
    }
    let closest: GroundWeapon | null = null,
      distance = cfg.interactRadius
    for (const item of this.ground) {
      const d = Phaser.Math.Distance.Between(p.x, p.y, item.image.x, item.image.y)
      if (d <= distance) {
        distance = d
        closest = item
      }
    }
    if (closest) this.pickup(closest)
  }

  private openChest(chest: ChestRuntime): void {
    if (this.session.coopRole === 'guest') return
    const cfg = this.session.cfg.chest
    chest.state = 'dropped'
    chest.openedAt = this.session.clock.nowMs
    chest.image.setTint(0x87cfff).setAlpha(0.6)
    // 联机：宝箱房武器数量按人数缩放（单人 1 把，2 人每人 1 把）。放在同一条
    // 水平线上错开，互不遮挡；每把都是「这一箱」的货，拾取后把箱子标成已完成。
    const count = coopChestWeaponCount(this.session.bundle, this.session.coopPlayerCount)
    const droppedIds = new Set<WeaponId>()
    for (let i = 0; i < count; i++) {
      const id = this.pickDistinctWeapon(droppedIds)
      if (id === null) break
      droppedIds.add(id)
      const offset = cfg.visualSize * (i - (count - 1) / 2)
      const item = this.drop(id, chest.image.x + offset, chest.image.y, true, chest)
      if (i === 0) {
        item.label.setText(
          this.session.cfg.weapons.find((w) => w.id === id)!.name +
            (this.mobile ? ' · 靠近自动拾取 / 互动键' : ' · 靠近自动拾取 / E'),
        )
      }
    }
    chest.hint.setText(this.mobile ? '宝箱已开启 · 靠近后点互动键' : '宝箱已开启 · 靠近武器按 E')
    // 联机：房主开箱后广播，让访客在本地打开同一宝箱、掉同一批武器。
    if (this.session.coopRole === 'host') {
      this.session.bus.emit('chest_opened', {
        x: chest.image.x,
        y: chest.image.y,
        weapons: [...droppedIds],
      })
    }
  }
  /** 联机访客：按房主广播的位置与武器，在本地打开同一宝箱。 */
  openChestAt(x: number, y: number, weapons: WeaponId[]): void {
    const cfg = this.session.cfg.chest
    let nearest: ChestRuntime | null = null
    let nearestDist = cfg.interactRadius
    for (const chest of this.chests) {
      if (chest.state !== 'closed') continue
      const d = Phaser.Math.Distance.Between(x, y, chest.image.x, chest.image.y)
      if (d <= nearestDist) {
        nearestDist = d
        nearest = chest
      }
    }
    if (!nearest) return
    nearest.state = 'dropped'
    nearest.openedAt = this.session.clock.nowMs
    nearest.image.setTint(0x87cfff).setAlpha(0.6)
    weapons.forEach((id, i) => {
      const offset = cfg.visualSize * (i - (weapons.length - 1) / 2)
      this.drop(id, nearest!.image.x + offset, nearest!.image.y, true, nearest!)
    })
    nearest.hint.setText(this.mobile ? '宝箱已开启 · 靠近后点互动键' : '宝箱已开启 · 靠近武器按 E')
  }
  /** 房主：按坐标打开容差内最近的未开宝箱（访客请求开箱时调用）。 */
  openChestNear(x: number, y: number, tolerance = 48): boolean {
    if (this.session.coopRole === 'guest') return false
    let nearest: ChestRuntime | null = null
    let nearestDist = tolerance
    for (const chest of this.chests) {
      if (chest.state !== 'closed') continue
      const d = Phaser.Math.Distance.Between(x, y, chest.image.x, chest.image.y)
      if (d <= nearestDist) {
        nearestDist = d
        nearest = chest
      }
    }
    if (!nearest) return false
    this.openChest(nearest)
    return true
  }
  /** 房主：把访客替换武器丢下的旧武器加入权威地面战利品。 */
  dropFromPeer(id: WeaponId, x: number, y: number): void {
    if (!this.session.cfg.weapons.some((w) => w.id === id)) return
    this.drop(id, x, y, false)
  }
  /** 抽一把不在 `avoid` 里、也不在玩家背包里的武器；抽不中就返回 null。 */
  private pickDistinctWeapon(avoid: Set<WeaponId>): WeaponId | null {
    for (let attempt = 0; attempt < 8; attempt++) {
      const id = this.session.chooseRandomWeaponId()
      if (id === null) return null
      if (!avoid.has(id)) return id
    }
    // 8 次都撞车（池子极小才会）：退回任意一把，宁可重复也不空箱。
    return this.session.chooseRandomWeaponId()
  }
  private pickup(item: GroundWeapon): void {
    if (this.session.inventory.includes(item.id)) {
      item.label.setText('已携带此武器 · 留在地面')
      return
    }
    if (this.session.coopRole === 'guest') {
      if (this.session.inventory.length >= 2) {
        this.choice = item
        item.label.setText(
          this.mobile
            ? '武器槽已满 · 点互动键取消\n旧武器留在脚边'
            : '按 1 / 2 替换 · 旧武器留在脚边\nEsc 取消，地面武器保留',
        )
        return
      }
      this.requestGuestPickup(item)
      return
    }
    if (this.session.pickupWeapon(item.id)) {
      this.collect(item)
      return
    }
    if (this.session.inventory.length >= 2) {
      this.choice = item
      item.label.setText(
        this.mobile
          ? '武器槽已满 · 点互动键取消\n旧武器留在脚边'
          : '按 1 / 2 替换 · 旧武器留在脚边\nEsc 取消，地面武器保留',
      )
    }
  }
  /** 访客：请求房主从权威地面移除该武器并授予自己（避免两人抢同一把）。 */
  private requestGuestPickup(item: GroundWeapon, slot?: number): void {
    const x = item.image.x
    const y = item.image.y
    if (
      this.guestPickupPending &&
      Math.hypot(this.guestPickupPending.x - x, this.guestPickupPending.y - y) < 8
    ) {
      return
    }
    this.guestPickupPending = { x, y }
    this.session.bus.emit('coop_guest_action', { kind: 'pickup_weapon', x, y, slot })
  }
  /** 房主：从权威地面移除 (x,y) 附近的武器并返回武器 id（访客拾取请求用）。 */
  takeWeaponAt(x: number, y: number): WeaponId | null {
    let closest: GroundWeapon | null = null
    let closestDist = 32
    for (const item of this.ground) {
      const d = Phaser.Math.Distance.Between(x, y, item.image.x, item.image.y)
      if (d <= closestDist) {
        closestDist = d
        closest = item
      }
    }
    if (!closest) return null
    const id = closest.id
    const index = this.ground.indexOf(closest)
    this.ground.splice(index, 1)
    closest.image.destroy()
    closest.label.destroy()
    if (this.choice === closest) this.choice = null
    if (closest.reward && closest.chest) {
      closest.chest.state = 'collected'
      closest.chest.hint.setText(this.mobile ? '已拾取武器 · 点换武器键切换' : '已拾取武器 · 1 / 2 或 Q 切换')
    }
    return id
  }
  /** 房主确认后，访客把武器放进背包（或替换指定槽位）。 */
  applyGuestGrant(id: WeaponId, slot?: number): void {
    this.guestPickupPending = null
    if (slot !== undefined && Number.isInteger(slot) && slot >= 0 && slot < 2) {
      this.choice = null
      this.session.replaceWeapon(slot, id)
      return
    }
    this.session.pickupWeapon(id)
  }
  private collect(item: GroundWeapon): void {
    const index = this.ground.indexOf(item)
    if (index < 0) return
    const x = item.image.x
    const y = item.image.y
    this.ground.splice(index, 1)
    item.image.destroy()
    item.label.destroy()
    if (item.reward && item.chest) {
      item.chest.state = 'collected'
      item.chest.hint.setText(this.mobile ? '已拾取武器 · 点换武器键切换' : '已拾取武器 · 1 / 2 或 Q 切换')
    }
    if (this.choice === item) this.choice = null
    // 联机：广播拾取，让对端也从地面移除同一把武器。
    if (this.session.coopRole) {
      this.session.bus.emit('weapon_picked_up', { x, y })
    }
  }
  /** 联机对端：把 (x,y) 附近的地面武器移除（同步拾取）。 */
  removeWeaponAt(x: number, y: number): void {
    let closest: GroundWeapon | null = null
    let closestDist = 32
    for (const item of this.ground) {
      const d = Phaser.Math.Distance.Between(x, y, item.image.x, item.image.y)
      if (d <= closestDist) {
        closestDist = d
        closest = item
      }
    }
    if (!closest) return
    const index = this.ground.indexOf(closest)
    this.ground.splice(index, 1)
    closest.image.destroy()
    closest.label.destroy()
    if (this.choice === closest) this.choice = null
  }
  chooseReplacement(slot: number): boolean {
    const item = this.choice
    if (!item || !this.canInteract()) return false
    const p = this.session.player
    if (
      Phaser.Math.Distance.Between(p.x, p.y, item.image.x, item.image.y) >
      this.session.cfg.chest.interactRadius
    ) {
      this.cancelReplacement()
      return false
    }
    if (this.session.coopRole === 'guest') {
      this.requestGuestPickup(item, slot)
      return true
    }
    // weapon_replaced synchronously adds the old gun; collect only the selected item.
    if (!this.session.replaceWeapon(slot, item.id)) return false
    this.collect(item)
    return true
  }
  cancelReplacement(): void {
    if (!this.choice) return
    this.choice.label.setText(
      this.session.cfg.weapons.find((w) => w.id === this.choice!.id)!.name +
        (this.mobile ? ' · 点互动键拾取' : ' · 按 E 拾取'),
    )
    this.choice = null
  }
  update(): void {
    if (this.disposed) return
    const now = this.session.clock.nowMs,
      p = this.session.player,
      cfg = this.session.cfg.chest
    this.halo.clear()
    if (
      this.choice &&
      Phaser.Math.Distance.Between(p.x, p.y, this.choice.image.x, this.choice.image.y) >
        cfg.interactRadius
    )
      this.cancelReplacement()
    for (const chest of this.chests) {
      if (chest.state === 'closed')
        this.drawHalo(chest.image.x, chest.image.y, 0x58dcff, now)
      if (chest.state === 'dropped') {
        const t = Math.min(1, (now - chest.openedAt) / cfg.openFxMs)
        this.halo
          .lineStyle(3, 0xffe1a4, 1 - t)
          .strokeCircle(chest.image.x, chest.image.y, 20 + t * 60)
      }
    }
    for (const item of this.ground) {
      const def = this.session.cfg.weapons.find((w) => w.id === item.id)!
      this.drawHalo(item.image.x, item.image.y, def.color, now)
      item.label.setVisible(
        Phaser.Math.Distance.Between(p.x, p.y, item.image.x, item.image.y) <=
          cfg.interactRadius * 2 || this.choice === item,
      )
    }
    // New chest rewards can auto-fill an empty slot; exchanged guns always require E.
    if (this.canInteract() && !this.choice && this.session.inventory.length < 2) {
      const item = this.ground.find(
        (g) =>
          g.reward &&
          Phaser.Math.Distance.Between(p.x, p.y, g.image.x, g.image.y) <= cfg.pickupRadius,
      )
      if (item) this.pickup(item)
    }
  }
  private drawHalo(x: number, y: number, color: number, now: number): void {
    this.halo
      .lineStyle(2, color, this.mobile ? 0.65 : 0.55 + 0.2 * Math.sin(now / 300))
      .strokeEllipse(x, y + 16, 55, 18)
  }
  destroy(): void {
    if (this.disposed) return
    this.reset()
    this.disposed = true
    this.off()
    this.halo.destroy()
  }
}
