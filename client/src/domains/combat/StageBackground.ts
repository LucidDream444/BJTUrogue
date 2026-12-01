import Phaser from 'phaser'
import { isMobileLike } from '@/core/mobileShell'
import { CAMPAIGN_ART } from '@/core/assetManifest'
import { COLORS } from '@/domains/procgen/presentation/floorplan'
import { ROOM_KIND_LABELS } from '@/domains/procgen/model/types'
import type { DungeonMap } from '@/domains/procgen/model/types'
import type { RoomsConfig } from '@/domains/procgen/config'
import { left, top } from '@/domains/procgen/model/rect'
import type { SolidRect } from './StageGeometry'
import type { DungeonRoom, DoorBrief } from './DungeonStages'
import { CampusMapArt } from './CampusMapArt'

/**
 * 三张参考画。★ **整层连续之后战斗里已经不用它们了**，但 `joint/_d1Scenes.ts`
 * 还在按它取图，而且「一间的底色 = 关别」那个映射本身没错 —— 留着这一份导出，
 * 不去动别人的场子。
 */
export const STAGE_BACKGROUNDS = [
  CAMPAIGN_ART.level1,
  CAMPAIGN_ART.level2,
  CAMPAIGN_ART.level3,
] as const

/** 房号字号。整层 1:1，所以这是**世界像素**，不是屏幕像素。 */
const LABEL_FONT = 20

/**
 * 房号那行字从**门洞中心**往房间里让多少（世界像素）。
 *
 * ★ 2026-11-06（用户：「房间文本放在房间门口，不要放在房间中间」）：房号改为贴着
 * 自己那扇门摆，不再悬在房间正中。40 = 半堵墙（20）+ 半行字（约 12）+ 8px 余量，
 * 字的**整行**都落在房间内侧，不会压在门洞/门框上。
 *
 * ⚠️ 竖门（`axis === 'v'`，字横着写）不能只让 40 —— 一行字有 100 多像素宽，
 * 居中摆会让半个字压在墙上。所以竖门改成**贴着门边对齐**（`originX` 靠房间那一侧），
 * 让字从门边往房间里铺开；见 `labelSpot()`。
 */
const DOOR_LABEL_INSET = 40

/** 挡板本来就有厚度，描边再往外这点像素才看得出来。**只用在观感上**，与物理无关。 */
const DOOR_INSET = 3

/**
 * The real continuous floor uses CampusMapArt materials and cropped furniture.
 * Static artwork is rebuilt on floor changes; door seals and room progress keep
 * their existing independent Graphics/state. No physics geometry is changed.
 */
export class StageBackground {
  private readonly mobile = isMobileLike()
  private readonly floor: Phaser.GameObjects.Graphics
  private readonly art: CampusMapArt
  private readonly doors: Phaser.GameObjects.Graphics
  private readonly labels: Phaser.GameObjects.Text[] = []
  /** 房号 → 那个 Text。`setCleared` 要按房号改字，不靠下标对齐。 */
  private readonly labelOf = new Map<string, Phaser.GameObjects.Text>()
  private sealed: ReadonlySet<number> = new Set()
  /**
   * **打完的**那些房（按 `Room.id`）。
   *
   * ⚠️ **不是「进过的」** —— 2026-10-21 之前这里收的是 `BattleScene.visited`，
   * 而那个集合在**人刚跨进门口**那一刻就被写进去了（封门和刷怪也在那一刻）。
   * 于是普通关一进门、一只怪都没打，地上那行字就写着「已清」。
   * 用户当天报的就是这个：「刚进普通关还没打怪就显示已清」。
   */
  private cleared: ReadonlySet<string> = new Set()
  private lastPulse = -1

  constructor(
    private readonly scene: Phaser.Scene,
    /** 这一层的地图 —— 房号定位要用 `navCellSize`（门洞/墙厚的单位）。 */
    private readonly map: DungeonMap,
    private readonly rooms: readonly DungeonRoom[],
    _cfg: RoomsConfig,
    /**
     * 整层的碰撞矩形 —— **与玩家撞的那一份**（`DungeonStages` 交出来的
     * `stages[0].solids`）。画的就是它，不再从 `map.walls` 另推一遍。
     *
     * `kind` 从 **id 前缀**读（`wall-1` / `desk-2` / `chair-3`）——
     * `DungeonStages` 造 id 时按种类加了前缀，那正是为了这里能分开上色。
     */
    solids: readonly SolidRect[],
    /**
     * 「异常」层（8F）的两处差别（用户 2026-11-04：「小房间是来的房间，放传送阵就行」）：
     * - `drawStairs: false` —— 那间 `start` 房是传送阵的落点，不画楼梯；
     * - `arrivalRoom: true` —— 房号那行字写「落点 · 传送阵」，不再写「楼梯间 · 中转站」。
     */
    private readonly opts: {
      drawStairs?: boolean
      arrivalRoom?: boolean
      /** `start` 房的显示名覆盖（BOSSRUSH 把落点房当商店用）。 */
      startLabel?: string
    } = {},
  ) {
    const b = map.bounds
    this.floor = scene.add.graphics().setDepth(-120)
    this.floor.fillStyle(COLORS.outside, 1).fillRect(left(b), top(b), b.width, b.height)
    this.art = new CampusMapArt(scene, map, solids, this.opts.drawStairs !== false)
    this.doors = scene.add.graphics().setDepth(-101)
    this.makeLabels()
    this.refresh()
  }

  /**
   * 家具（桌椅）与门口房号文本挂共享光罩；墙与黑板等建筑不挂，只在暗色滤镜里变暗。
   * 房号在深度 4000（暗色滤镜 3999 之上），不挂遮罩就会在黑暗里一直亮着。
   */
  applyLightMask(apply: (object: Phaser.GameObjects.GameObject) => void): void {
    this.art.applyLightMask(apply)
    for (const label of this.labels) apply(label)
  }

  private makeLabels(): void {
    for (const unit of this.rooms) {
      const spot = this.labelSpot(unit)
      const label = this.scene.add
        .text(spot.x, spot.y, '', {
          fontFamily: 'Microsoft YaHei, sans-serif',
          fontSize: `${LABEL_FONT}px`,
          color: '#e9f2ff',
          stroke: '#0b0b10',
          strokeThickness: 5,
          align: 'center',
        })
        .setOrigin(spot.originX, 0.5)
        // Room annotations stay above world-y-sorted furniture and actors.
        .setDepth(4000)
      this.labels.push(label)
      this.labelOf.set(unit.room.id, label)
    }
  }

  /**
   * 房号那行字摆在**房间门口**（用户 2026-11-06：「房间文本放在房间门口，
   * 不要放在房间中间」）。
   *
   * 门只有一扇（`DungeonRoom.doors[0]`），门洞的 `x` / `y` 是**左上角**，
   * 字以门洞中心为基准：
   *
   * | 门 | 怎么让 |
   * |---|---|
   * | 横门（`axis === 'h'`，人沿 y 穿过） | 沿 y 往房间那一侧让 `DOOR_LABEL_INSET`，左右居中 |
   * | 竖门（`axis === 'v'`，人沿 x 穿过） | 沿 x 让到门边，`originX` 靠着房间那一侧 —— 否则一行字有半截压在墙上 |
   *
   * 房间中心（`rect.x` / `rect.y`）只用来判断房间在门的哪一侧。
   * 没有门的房间（今天不存在）退回房间中心。
   */
  private labelSpot(unit: DungeonRoom): { x: number; y: number; originX: number } {
    const r = unit.room.rect
    const door = unit.doors[0]
    if (door === undefined) return { x: r.x, y: r.y, originX: 0.5 }
    const cx = door.x + door.width / 2
    const cy = door.y + door.height / 2
    if (door.axis === 'h') {
      const dir = r.y < cy ? -1 : 1
      return { x: cx, y: cy + dir * DOOR_LABEL_INSET, originX: 0.5 }
    }
    const dir = r.x < cx ? -1 : 1
    return {
      x: cx + dir * (this.map.navCellSize / 2 + 4),
      y: cy,
      // 房间在门的西边 → 字从门边往西铺（右对齐）；东边 → 左对齐。
      originX: dir < 0 ? 1 : 0,
    }
  }

  /**
   * 房号那一行字：**只说这间房是什么**（编号 + 关别）。
   *
   * ★ 2026-11-06（用户：「删掉游戏里不该出现的文本，比如不用打、已清」）：
   * 去掉了「已清」「不用打」「中转站」这些**状态/说明后缀** —— 它们是给
   * 开发看的，放在世界里既啰嗦又容易变成假话（`cleared` 是「打完了」，
   * 不是「进过了」，曾经就出过「刚进门还没打就写已清」）。
   *
   * 「打没打过」现在只由**颜色**说（`refresh()`：打过的房号染绿），
   * 不再是一句挂在门口的文字。
   */
  private labelText(unit: DungeonRoom): string {
    if (this.opts.arrivalRoom && unit.room.kind === 'start') return '落点'
    if (this.opts.startLabel && unit.room.kind === 'start') return this.opts.startLabel
    const kind = ROOM_KIND_LABELS[unit.room.kind] ?? unit.room.kind
    return unit.displayNo == null ? kind : `${unit.displayNo} 号 ${kind}`
  }

  /** 门与房号现在长什么样，**全都按这两个集合算**。 */
  private refresh(): void {
    for (const unit of this.rooms) {
      const label = this.labelOf.get(unit.room.id)
      if (label)
        label
          .setText(this.labelText(unit))
          .setColor(this.cleared.has(unit.room.id) ? '#9ff0bd' : '#e9f2ff')
    }
    this.paintDoors(this.scene.time.now)
    // ⚠️ 记下画的是哪一帧的脉搏，`update()` 靠它决定要不要重画 ——
    //    不记的话「封着的门在呼吸」会变成「每帧重画 16 扇门」，
    //    而这里重画的是 Graphics（`clear()` + 重建全部绘制指令），不是改一个颜色值。
    this.lastPulse = this.pulseBucket(this.scene.time.now)
  }

  private pulseBucket(timeMs: number): number {
    return Math.floor(timeMs / 120)
  }

  private paintDoors(timeMs: number): void {
    const g = this.doors
    g.clear()
    // 呼吸：**只有封着的门在动**。它是「你被关在这儿」唯一会动的信号，
    // 而「哪扇门封着」这件事每打完一间就变一次 —— 静态色块容易被忽略。
    const pulse = this.mobile ? 0.78 : 0.55 + Math.sin(timeMs / 260) * 0.3
    for (const door of this.doorList) {
      const closed = this.sealed.has(door.ownerOrder)
      const done = this.cleared.has(this.ownerId(door.ownerOrder))
      const color = closed ? 0xe0663a : done ? 0x8ff0b4 : COLORS.door
      g.fillStyle(color, closed ? pulse : 0.08).fillRect(
        door.x + DOOR_INSET,
        door.y + DOOR_INSET,
        door.width - DOOR_INSET * 2,
        door.height - DOOR_INSET * 2,
      )
      if (!closed) g.lineStyle(2, color, 0.7).strokeRect(door.x, door.y, door.width, door.height)
      // 封着的门再描一圈更外的边 —— 门洞只有 40px 厚，1:1 下那一条线在砖色的墙上
      // 并不显眼，而「这扇门现在过不去」是这一刻唯一要知道的事。
      if (closed)
        g.lineStyle(3, 0xffb08a, pulse).strokeRect(
          door.x - 6,
          door.y - 6,
          door.width + 12,
          door.height + 12,
        )
    }
  }

  private ownerId(order: number): string {
    return this.doorOwner.get(order) ?? ''
  }

  private get doorList(): readonly DoorBrief[] {
    return this.doorListCache ?? (this.doorListCache = this.rooms.flatMap((r) => r.doors))
  }
  private doorListCache: readonly DoorBrief[] | null = null

  private get doorOwner(): ReadonlyMap<number, string> {
    if (!this._doorOwner) {
      const m = new Map<number, string>()
      for (const r of this.rooms) m.set(r.order, r.room.id)
      this._doorOwner = m
    }
    return this._doorOwner
  }
  private _doorOwner: ReadonlyMap<number, string> | null = null

  /* ------------------------------------------------------------ 每帧的接口 */

  /**
   * 哪些门封着。传的是**应该封着的那些房号**（与 `CombatSession.sealDoors` 同一个入参），
   * 所以调用方不必记住上一帧的状态 —— 重复传同一个集合不会重画。
   */
  setSealed(sealed: ReadonlySet<number>): void {
    if (sameSet(this.sealed, sealed)) return
    this.sealed = sealed
    this.refresh()
  }

  /**
   * **打完的**房（按 `Room.id`）。喂进来的是 `roomIdsOf(this.cleared, …)` 那一份，
   * **不是** `roomIdsOf(this.visited, …)` —— 这两个集合在 `BattleScene` 里是**两份**，
   * 分别回答「打完了没有」和「去过没有」。混成一个的表现就是这条 bug：一进门就印「已清」。
   */
  setCleared(cleared: ReadonlySet<string>): void {
    if (sameSet(this.cleared, cleared)) return
    this.cleared = cleared
    this.refresh()
  }

  /**
   * 每帧一次。**只在封着的门该换一个亮度时才重画** —— 见 `lastPulse`。
   */
  update(timeMs: number): void {
    if (!this.sealed.size) return
    const bucket = this.pulseBucket(timeMs)
    if (bucket === this.lastPulse) return
    this.lastPulse = bucket
    this.paintDoors(timeMs)
  }

  destroy(): void {
    this.art.destroy()
    this.floor.destroy()
    this.doors.destroy()
    for (const label of this.labels) label.destroy()
    this.labels.length = 0
    this.labelOf.clear()
  }
}

/** 两个集合内容一样吗。用来把「每帧都传一遍」变成「变了才重画」。 */
function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a.size !== b.size) return false
  for (const v of b) if (!a.has(v)) return false
  return true
}
