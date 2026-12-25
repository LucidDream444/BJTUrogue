/**
 * 敌人域的总装。**这是 D1 唯一需要认识的东西。**
 *
 * ```
 *   SpawnQueue ──┐
 *                ├──→ EnemyPool ──→ EnemyModel（逻辑）+ Actor（表现）
 *   分裂链 ──────┘         │
 *                         ├──→ SpatialHash（分离力的邻居查询）
 *                         ├──→ FlowField（绕墙）
 *                         └──→ DamageLedger（帧伤结算）
 * ```
 *
 * ---
 *
 * ## 与物理引擎的时间关系（改这里之前先读这段）
 *
 * Phaser 3.90 每渲染帧的顺序（已对源码核实，详见 `core/actor/Actor.ts` 文件头）：
 *
 * ```
 *   body.preUpdate()          位置真值在这里推进
 *   colliders                 ← D1 的子弹 overlap 回调在这 → 我们 bulletContact() / touch()
 *   emit(WORLD_STEP)          ← 我们挂在**这个**事件上
 *       └─ ledger.step()      必须晚于 colliders，否则本步的接触真值还没登记
 *   World.postUpdate()        body.position → sprite.x/y，每帧一次
 * ```
 *
 * 掉帧时补步循环会让 colliders + WORLD_STEP 一帧内跑 N 次，**N 次共用同一个 `frameId`**。
 * 所以本文件里 AI、刷怪、哈希重建、分裂都是**按 `frameId` 去重**的：
 * 掉帧时跑 20 遍 AI 不会让游戏更快，只会让那一帧更卡。
 * 唯一每个物理步都要做的是 `touchContact()` + `ledger.step()` —— 那正是帧伤的节拍。
 *
 * ## 只会话一次的坑：全场 body 都停用后 WORLD_STEP 不再触发
 *
 * `physics.world.disableBody()` 把 body 从 `world.bodies` 里删掉，而
 * `World.update()` 的第一句是 `if (isPaused || bodies.size === 0) return` ——
 * **早于** `_elapsed += delta`。于是 WORLD_STEP 一次都不发，账本永远不 step，
 * 所有帧伤与表现静默僵住。
 *
 * 正常游戏里总有玩家和子弹，不会发生。但**测试场要注意**：
 * 一个只有敌人的空场子，把敌人全清掉之后整个系统会「假死」。
 * 同理，不要把本系统的收尾工作挂在 WORLD_STEP 上（见 `shutdown()`）。
 */

import type { BossPresentationConfig } from './presentation/BossFootprint'
import Phaser from 'phaser'
import { Actor } from '@/core/actor/Actor'
import {
  DamageLedger,
  type DamageSourceKind,
  type HitResult,
  type TickTarget,
} from '@/core/actor/damage'
import { allocActorId } from '@/core/actor/ActorModel'
import type { ActorEventSink, DamageEventInfo, KillEventInfo } from '@/core/actor/ActorModel'
import type {
  ActorSnapshot,
  Brain,
  BrainAttack,
  BrainContext,
  BrainSelfInfo,
  NavView,
} from '@/core/actor/types'
import type { GameClock } from '@/core/time'
import type { GameEvents, EnemyKind, EnemyPresenceEvent, TypedBus } from '@/core/events'
import { Rng } from '@/core/rng'
import {
  deriveBossSpeed,
  deriveGrabber,
  deriveSplitterGeneration,
  deriveTank,
  type ConfigBundle,
  type DerivedGrabber,
  type DerivedSplitterGeneration,
  type DerivedTank,
  type Difficulty,
  type DifficultyModifiers,
  type EnemyDef,
  type GrabberDef,
  type SplitterGenerationDef,
  type TankDef,
  type SprayerDef,
  type MuscovyDef,
  type NightmareCatDef,
} from '@/core/config'
import {
  EnemyModel,
  specFromGrabber,
  specFromSplitter,
  specFromTank,
  specFromSprayer,
  specFromCampusAnimal,
  type EnemySpec,
  type EnemyState,
} from './model/EnemyModel'
import { EnemyPool, type PooledEnemy } from './pool/EnemyPool'
import { SpawnQueue, type SpawnReason, type SpawnRequest } from './spawn/SpawnQueue'
import { acceptedMinionSpawns } from './spawn/MinionSpawnPolicy'
import { ContactResolver } from './contact/ContactResolver'
import { planSplitChildren } from './spawn/splitFan'
import { SpatialHash } from './nav/spatialHash'
import { FlowField } from './nav/flowField'
import { makeGrabberBrain } from './brains/GrabberBrain'
import { makeSplitterBrain } from './brains/SplitterBrain'
import { makeTankBrain } from './brains/TankBrain'
import { GrabQte } from './grab/grabQte'
import { pickFlingDirection, shouldLand } from './grab/fling'
import { targetsInBlast } from './grab/blast'
import { makeRadialBossBrain } from './brains/RadialBossBrain'
import { RadialProjectiles, type BossVolley } from './projectiles/RadialProjectiles'
import { bossArt } from './presentation/bossArt'
import { transformedHealth, type BossAppearance, type EnemySkillUnit } from './skills/SkillUnitState'
import { textureKeyFor } from '@/core/assets'
import { LiquidField } from './liquid/LiquidField'
import { makeSprayerBrain, type SprayAttack } from './brains/SprayerBrain'
import { LiquidFx } from './presentation/LiquidFx'
import { makeMuscovyBrain, finishMuscovyAttack } from './brains/MuscovyBrain'
import { makeVortexCatBrain } from './brains/VortexCatBrain'
import { ChargeSweep, type ChargeTarget, type SolidHitTime } from './charge/ChargeSweep'
import { VortexField, type VortexTarget } from './vortex/VortexField'
import { enemyVortexPull } from './vortex/VortexForces'
import type { EnemySnap } from '@/domains/coop/protocol'

type EnemyActor = Actor<EnemyState>
export type Entry = PooledEnemy<EnemyActor>

/**
 * 抓取中的那一只的全部状态。
 *
 * ⚠️ `movieMs` 是**电影时间**（由 D1 每帧喂 dt 攒出来的），不是 `clock.nowMs` ——
 * 抓取期间世界是冻结的，逻辑时钟停在那一刻，用它算咬人节拍会永远到不了点（静默死锁）。
 * 它同时也是「切走标签页时时间也停」的保证：rAF 停了，D1 不喂 dt，电影时间就不走。
 */
interface GrabRun {
  entry: Entry
  /** 吸附阶段才有（扑向期间还没有玩法判定） */
  qte: GrabQte | null
  phase: 'pounce' | 'holding'
  movieMs: number
  /** 扑向的起点（它站定的那个位置） */
  fromX: number
  fromY: number
}

interface FlightRun {
  entry: Entry
  /** 甩出那一刻的逻辑时间（飞行发生在**解冻之后**，用逻辑时钟是对的） */
  startedAtMs: number
  stuckMs: number
  lastX: number
  lastY: number
  /** 上一次采样时的逻辑时间（算 dt 用） */
  lastAtMs: number
}

/** 抓取状态快照。D1 每帧读它决定冻结 / 镜头 / 表现。 */
export interface GrabStatus {
  enemyId: number
  /** 抓取者的显示名（表现层与提示行用） */
  displayName: string
  /** `pounce` = 扑向动画中（还没有玩法判定）；`holding` = 吸附完成 */
  phase: 'pounce' | 'holding'
  /** 它当前的**血量比例**（抓取进度条就是这条血） */
  hpRatio: number
  /** 下一次咬击还有多久（毫秒） */
  msUntilBite: number
  /** 玩家已经按了多少下（表现层读数用） */
  presses: number
}

/** 敌人系统眼里的玩家。**D1 提供**（玩家角色归 D1），测试场塞一个假目标。 */
export interface PlayerView {
  /** 玩家的伤害模型 —— 账本的结算目标，也是「打玩家」的唯一入口 */
  readonly model: TickTarget
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  alive: boolean
}

/** 每帧被问一次「玩家现在在哪」。返回 `null` = 当前没有可追击的目标。 */
export type PlayerProvider = () => PlayerView | null

/**
 * 域内的表现钩子。**刻意不走总线**：顿帧、震屏、烟尘是 D3 自己的表现，
 * 加进 `GameEvents` 就等于改 C1 契约（要全员同意），而它跟别的域没关系。
 */
export interface EnemySystemHooks {
  /** 肉盾砸下来了。表现层据此做顿帧 / 震屏 / 烟尘 */
  onSlam?: (x: number, y: number, radius: number, hitstopMs: number) => void
  /** 抓取怪落地时的电磁脉冲表现；伤害结算仍留在本域。 */
  onGrabBlast?: (x: number, y: number, radius: number) => void
  /**
   * 抓取怪咬玩家一口。
   *
   * ⚠️ **不能走 `PlayerView.model.takeHit`**：那个入口在 `clock.paused` 时直接返回
   * （「暂停时什么都不该发生」是它对的设计），而抓取期间世界**正是冻结的** ——
   * 走那条路咬击会被静默吞掉，玩家永远咬不死，机制整个失效。
   * 所以由 D1 提供一个「剧本站定伤害」的入口：**绕过暂停守卫，但护盾 / 无敌帧 / 死亡照旧**。
   */
  onGrabBite?: (amount: number, sourceId: number, nowMs: number) => void
}

export interface EnemySystemNavOptions {
  originX: number
  originY: number
  cellSize: number
  cols: number
  rows: number
  isWalkable: (x: number, y: number) => boolean
  /** Map owner snaps all spawns, including split children, to safe ground. */
  safeSpawn?: (x: number, y: number, radius: number) => { x: number; y: number }
  /** Projectile geometry is narrower than enemy navigation clearance. */
  projectileBlocked?: (x0: number, y0: number, x1: number, y1: number, radius: number) => boolean
  /** First blocker, not only a boolean: high-speed charges must clip the real segment. */
  solidHitTime?: SolidHitTime
}

/** 光照可见性端口。D1 的 `LightingSystem` 结构上满足它，D3 不需要反向 import D1。 */
export interface LightPort {
  isLit(x: number, y: number): boolean
}

export interface EnemySystemOptions {
  scene: Phaser.Scene
  bus: TypedBus<GameEvents>
  clock: GameClock
  bundle: ConfigBundle
  difficulty: Difficulty
  player: PlayerProvider
  /** 玩家/子弹光照；不传 = 不做黑暗裁剪（测试场与旧宿主保持原行为）。 */
  light?: LightPort
  /** 给敌方弹幕/技能的绘图面挂共享光罩；由 D1 的 LightingSystem 注入。 */
  applyLightMask?: (obj: Phaser.GameObjects.GameObject) => void
  /**
   * 地图网格。**不传 = 没有墙**，全场直线追、零导航开销 ——
   * 空的测试场就该不传（建一张 BFS 场是纯粹的浪费）。
   */
  nav?: EnemySystemNavOptions
  /** 固定随机种子，保证同局可复现。地牢种子归 D2 */
  rngSeed?: number
  hooks?: EnemySystemHooks
  bossPresentation?: BossPresentationConfig
  /** Base boss contact tick damage; difficulty is applied at consumption. */
  bossContactDamagePerTick?: number
}

/** 一帧的 AI 记账。抽出来是为了让「远处降频」这件事可断言、能在 HUD 上看到。 */
export interface AiTickStats {
  /** 这一帧真正跑了 brain 的敌人 */
  ticked: number
  /** 近处（按 `nearTickHz`） */
  near: number
  /** 远处（按 `farTickHz` 降频） */
  far: number
}

/** 一具等待分裂 / 等待回收的尸体。 */
interface PendingDeath {
  entry: Entry
  /** 到点执行 */
  atMs: number
  /** 分裂链的下一代替。`split` 之外没有意义 */
  childGen: number
  /** 死者最后的速度方向（弧度），孩子们的扇形以它为轴 */
  baseAngleRad: number
  reason: 'split' | 'recycle'
}

/**
 * 「近」的判定半径（px）。
 *
 * 520 是屏幕对角线的量级：屏幕内的怪必须跑满帧率（玩家看得见它抖），
 * 屏幕外的降到 `farTickHz`。200 只怪时这一条把 AI 开销压掉大约一半。
 */
const NEAR_RADIUS_SQ = 520 * 520

/**
 * 抓取时「玩家按下攻击键」用的攻击源 id。
 *
 * 用一个**负数常量**：它不参与伤害账本（那一套是给子弹/挥砍的持续接触用的），
 * 只出现在 `HitResult` 与伤害事件里给调试与人看。负数不会和任何实体 id 撞。
 */
export const GRAB_PRESS_SOURCE_ID = -11

/**
 * 邻居查询半径的额外余量（px）。
 *
 * `separation()` 的判据是 `self.radius + other.radius + pad < dist`，
 * 所以查询半径至少要盖住「自己半径 + 最大邻居半径 + pad」。最大半径是肉盾的 40、
 * pad 配置里是 24 —— 120 有充足余量。查多了只是多扫几格，
 * **漏掉**邻居才会真的出错：表现是「怪叠在一起不散开」。
 */
const SEP_QUERY_MARGIN = 120

export class EnemySystem implements ActorEventSink {
  readonly liquid: LiquidField
  private readonly liquidFx: LiquidFx
  private liquidPlayerId = 0
  private readonly pendingPlayerContacts = new Set<number>()
  private liquidDeathUnsub: (() => void) | null = null
  private readonly scene: Phaser.Scene
  private readonly bus: TypedBus<GameEvents>
  private readonly clock: GameClock
  private readonly bundle: ConfigBundle
  private diffMods: DifficultyModifiers
  private readonly playerOf: PlayerProvider
  private extraPlayersOf: (() => PlayerView[]) | null = null
  private readonly navOptions: EnemySystemNavOptions | undefined
  private readonly extraNavs = new Map<number, FlowField>()
  private readonly patrolOrigins = new Map<number, { x: number; y: number }>()
  private readonly safeSpawn?: EnemySystemNavOptions['safeSpawn']
  private readonly projectileBlocked?: EnemySystemNavOptions['projectileBlocked']
  private solidHitTime?: SolidHitTime
  private readonly hooks: EnemySystemHooks
  private readonly bossPresentation?: BossPresentationConfig
  private readonly bossContactDamagePerTick: number
  private readonly rng: Rng
  private light: LightPort | null = null
  private readonly applyLightMaskCallback?: (obj: Phaser.GameObjects.GameObject) => void
  /** 已经真正被玩家看见过的敌人 id；`entity_encountered` 每只只发一次。 */
  private readonly encountered = new Set<number>()

  readonly radialShots: RadialProjectiles
  readonly vortex: VortexField
  private readonly chargeRuns = new Map<number, ChargeSweep>()
  readonly ledger: DamageLedger
  readonly spawns: SpawnQueue
  readonly pool: EnemyPool<EnemyActor>

  /**
   * D1 的子弹 overlap 用的组。
   *
   * ```ts
   * physics.add.overlap(bulletGroup, enemySystem.group, (bullet, enemy) => {
   *   const r = enemySystem.bulletContact(bullet.shotId, enemy, impact, tickDmg, maxTicks)
   *   if (r.consumed) recycleBullet(bullet)   // ← 永远只有这一句，没有 if (enemy is tank)
   * })
   * ```
   *
   * 停放的怪**还在这个组里**，但 `body.enable === false` 且已从 `world.bodies` 摘除，
   * `collideSpriteVsGroup` 的两条路径都会跳过它（源码已核实）。所以
   * **不要**为了「尸体别被打」去 `group.remove()` —— 那既会触发 Arcade Group 的
   * remove 回调，又意味着下次出生还要再 `add()` 一次，而 `add` 回调会重置
   * `maxVelocity`（见 `createActor`）。
   */
  private readonly crowdCollider: Phaser.Physics.Arcade.Collider
  readonly group: Phaser.Physics.Arcade.Group

  private readonly hash = new SpatialHash<ActorSnapshot>(48)
  private readonly nav: FlowField | null

  /** 模型 id → 池槽位。sink 回调只给 id，得靠它找回表现对象 */
  private readonly finalBosses = new Set<number>()
  private readonly eliteBosses = new Set<number>()
  private readonly bossStages = new Map<number, number>()
  private readonly bossIds = new Map<number, string>()
  private readonly bossLayers = new Map<number, number>()
  private readonly skillCapExempt = new Set<number>()
  private readonly cloneBossStages = new Map<number, number>()
  private readonly bossAppearances = new Map<number, BossAppearance>()
  private readonly bossDamageMultipliers = new Map<number, number>()
  /** Only boss rooms opt in. Ordinary rooms retain their complete splitting chains. */
  private minionCap: number | null = null
  /**
   * **同类冷却**：所有抓取怪共享的「最早可以起手」时刻（逻辑时间）。
   *
   * 一次抓取结束（挣脱）之后写一次，于是连锁抓取被挡住。字段挂在系统上而不是模型上 ——
   * 它是**这一局所有同类共享**的一格状态，跟「谁抓的」无关。
   */
  private grabberReadyAtMs = 0
  /** 正在抓的那一只（**同一时刻最多一只**）。null = 没有抓取。 */
  private grab: GrabRun | null = null
  /**
   * 已经完成前摇、但当时另一只正在抓取，没抢到的攻击。
   *
   * 不能让它就这么白起手：它的状态已经被 brain 写回 chase，冷却也已经起算；
   * 旧逻辑会留在玩家身上抖几秒才重新进入前摇。这里排队，当前抓取一结束
   * 就让排队者立刻接上（它已经完成前摇了）。
   */
  private readonly pendingGrabs: Entry[] = []
  /**
   * 正在飞的被甩飞者，**按敌人 id 各记一份**。
   *
   * 不能只用一个槽：A 被甩出后、还没落地时如果 B 立刻抓人并被玩家挣脱，
   * B 会覆盖同一个 `flight` 槽，A 就永远停在 `flung`（活着、不落地、不爆炸），
   * 关卡清不掉。两只同时飞是合法状态，必须各自结算。
   */
  private readonly flights = new Map<number, FlightRun>()
  private readonly byId = new Map<number, Entry>()
  private readonly brains = new Map<EnemyModel, Brain>()
  /** 每只怪一份复用的快照。**同时**喂 `ctx.self` 和空间哈希 —— 两者必须是同一份数据 */
  private readonly snaps = new Map<EnemyModel, ActorSnapshot>()
  private readonly nextAiAt = new Map<EnemyModel, number>()
  private readonly pendingDeaths: PendingDeath[] = []

  /** 派生结果按 (代际, 难度) 缓存。配置整局不变，没理由每只怪出生都重算一遍 15 个字段 */
  private readonly splitterCache = new Map<number, DerivedSplitterGeneration>()
  private tankCache: DerivedTank | null = null
  private grabberCache: DerivedGrabber | null = null

  /** 每渲染帧重建一次的在用槽位列表。免得每个物理步都 `[...checkedOut]` 分配一个数组 */
  private readonly frameEntries: Entry[] = []

  /**
   * 「碰到了 → 伤害」的翻译层。**纯逻辑，所以它能在 node 下被单测** ——
   * 这正是它单独成文件的原因：`EnemySystem` 是 Phaser 接线层，测不了，
   * 而这里守着唯一一个「只在高负载机器上复现」的 bug（见该文件头）。
   */
  private readonly contacts: ContactResolver

  // ---- 复用的上下文对象。每帧 × 200 只怪都新分配的话，GC 会在最需要帧率时插一脚 ----
  private readonly ctx: BrainContext
  private readonly selfInfo: BrainSelfInfo
  private readonly neighborBuf: ActorSnapshot[] = []
  private readonly blank: ActorSnapshot
  private targetSnap: ActorSnapshot | null = null
  private lastFrameId = -1
  private lastAiMs = 0
  private lastAiStats: AiTickStats = { ticked: 0, near: 0, far: 0 }
  /** `WORLD_STEP` 一共进来过几次。**它不涨 = 物理世界没在步**，见文件头那段 ⚠️ */
  private worldStepCount = 0
  /** 上一个物理步里**物理体速度非零**的活怪数。HUD 读数，见 `movingEnemies` */
  private movingCount = 0
  /** `create()` 有没有被调过。没调过就刷怪 = 队列永远没人取，见 `assertWired()` */
  private wired = false
  private disposed = false

  constructor(opts: EnemySystemOptions) {
    this.scene = opts.scene
    this.light = opts.light ?? null
    this.applyLightMaskCallback = opts.applyLightMask
    this.bossPresentation = opts.bossPresentation
    this.bossContactDamagePerTick = opts.bossContactDamagePerTick ?? 0
    this.bus = opts.bus
    this.clock = opts.clock
    this.bundle = opts.bundle
    this.liquid = new LiquidField(opts.bundle.enemies.enemies.sprayer)
    this.liquidFx = new LiquidFx(
      opts.scene,
      opts.clock,
      this.liquid,
      opts.player,
      () =>
        this.liveEnemies
          .filter((e) => e.model.enemyKind === 'sprayer' && e.model.state === 'windup')
          .map((e) => ({
            x: e.model.sprayX,
            y: e.model.sprayY,
            progress: e.model.stateAgeMs(opts.clock.nowMs) / this.liquid.cfg.spray.windupMs,
          })),
      (obj) => this.applyLightMask(obj),
    )
    this.radialShots = new RadialProjectiles(opts.bundle.enemies.stage2Boss.projectile)
    this.diffMods = opts.bundle.difficulty.difficulties[opts.difficulty]
    this.playerOf = opts.player
    this.navOptions = opts.nav
    this.safeSpawn = opts.nav?.safeSpawn
    this.projectileBlocked = opts.nav?.projectileBlocked
    this.solidHitTime = opts.nav?.solidHitTime
    this.vortex = new VortexField(opts.bundle.enemies.enemies.nightmare_cat.vortex.maxFields)
    this.hooks = opts.hooks ?? {}
    this.rng = new Rng(opts.rngSeed ?? 0x5eed)

    const b = opts.bundle.balance
    this.ledger = new DamageLedger({
      tickMs: b.frameDamage.tickMs,
      pairTtlMs: b.frameDamage.pairTtlMs,
      maxTicksPerSourceDefault: b.frameDamage.maxTicksPerSourceDefault,
    })

    this.spawns = new SpawnQueue({
      maxSpawnsPerFrame: b.spawn.maxSpawnsPerFrame,
      overflowStaggerMs: b.spawn.overflowStaggerMs,
      maxAliveSoft: b.spawn.maxAliveSoft,
      maxAliveHard: b.spawn.maxAliveHard,
      maxQueueAgeMs: b.spawn.maxQueueAgeMs,
      maxQueueLength: b.spawn.maxQueueLength,
    })

    this.pool = new EnemyPool<EnemyActor>({
      capacity: b.spawn.poolCapacity,
      createView: (model) => this.createActor(model),
      destroyView: (actor) => actor.park(),
      // ⚠️ 账本配对（不变式 ④）。池的 `release()` 一定会调到这里，所以
      // 「怪回池了但账本还记着它」在结构上就不可能发生 —— 不需要任何调用方记得。
      onRelease: (model) => {
        this.stopAnimalAttack(model)
        this.liquid.releaseEnemy(model)
        this.radialShots.removeOwner(model.id)
        this.ledger.releaseTarget(model)
        this.brains.delete(model)
        this.snaps.delete(model)
        this.nextAiAt.delete(model)
        this.byId.delete(model.id)
        this.bossStages.delete(model.id)
        this.bossIds.delete(model.id)
        this.bossLayers.delete(model.id)
        this.skillCapExempt.delete(model.id)
        this.cloneBossStages.delete(model.id)
        this.bossAppearances.delete(model.id)
        this.finalBosses.delete(model.id)
        this.eliteBosses.delete(model.id)
        this.bossDamageMultipliers.delete(model.id)
        this.patrolOrigins.delete(model.id)
        this.encountered.delete(model.id)
      },
    })

    // 不传 defaults：Arcade Group 的 add 回调会把 defaults 里每一项往 body 上打一遍，
    // 而默认值包含 maxVelocity(10000,10000) —— 见 `createActor`。
    this.group = opts.scene.physics.add.group({ runChildUpdate: false })
    this.crowdCollider = opts.scene.physics.add.collider(
      this.group, this.group, undefined,
      (a, b) => this.collidesWithUnits((a as EnemyActor).model.id) && this.collidesWithUnits((b as EnemyActor).model.id),
    )

    this.nav = this.createFlowField()

    this.blank = {
      id: 0,
      kind: 'enemy',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 0,
      hp: 0,
      maxHp: 0,
      alive: false,
      state: '',
    }
    this.contacts = new ContactResolver(this.ledger, opts.clock)
    this.selfInfo = { gen: 0, speed: 0, spawnedAtMs: 0 }
    this.ctx = {
      nowMs: 0,
      dtSec: 1 / 60,
      self: this.blank,
      selfInfo: this.selfInfo,
      target: null,
      neighbors: this.neighborBuf,
      nav: this.navView(),
      rng: this.rng,
    }
  }

  private createFlowField(): FlowField | null {
    const nav = this.navOptions
    if (!nav) return null
    return new FlowField({
      originX: nav.originX,
      originY: nav.originY,
      cellSize: nav.cellSize,
      cols: nav.cols,
      rows: nav.rows,
      isWalkable: nav.isWalkable,
      // 玩家跨格子才重建；再叠一个下限，防止他贴着格子边界来回蹭导致每帧重建
      rebuildIntervalMs: 250,
      targetSnapRadiusCells: 2,
    })
  }

  /** 联机：注册额外玩家目标（访客），让怪物 AI/弹幕/接触伤害同时作用于两名玩家。 */
  setExtraPlayers(provider: (() => PlayerView[]) | null): void {
    this.extraPlayersOf = provider
  }

  private allPlayers(): PlayerView[] {
    const out: PlayerView[] = []
    const primary = this.playerOf()
    if (primary) out.push(primary)
    if (this.extraPlayersOf) {
      for (const extra of this.extraPlayersOf()) {
        if (!extra) continue
        if (primary && extra.model.id === primary.model.id) continue
        out.push(extra)
      }
    }
    return out
  }

  private alivePlayers(): PlayerView[] {
    return this.allPlayers().filter((player) => player.alive)
  }

  private navForPlayer(player: PlayerView): FlowField | null {
    if (!this.nav) return null
    const primary = this.playerOf()
    if (primary && player.model.id === primary.model.id) return this.nav
    let nav = this.extraNavs.get(player.model.id)
    if (!nav) {
      nav = this.createFlowField() ?? undefined
      if (nav) this.extraNavs.set(player.model.id, nav)
    }
    return nav ?? null
  }

  private nearestPlayerTo(x: number, y: number): PlayerView | null {
    let best = Infinity
    let found: PlayerView | null = null
    for (const player of this.alivePlayers()) {
      const distance = Math.hypot(player.x - x, player.y - y)
      if (distance < best) {
        best = distance
        found = player
      }
    }
    return found
  }

  /** 联机：敌方弹幕权威快照（供访客渲染）。 */
  coopEnemyShots(): { id: number; x: number; y: number; radius: number; color?: number }[] {
    const out: { id: number; x: number; y: number; radius: number; color?: number }[] = []
    for (const shot of this.radialShots.shots) {
      if (!shot.active) continue
      out.push({ id: shot.id, x: shot.x, y: shot.y, radius: shot.radius, color: shot.color })
    }
    return out
  }

  // ------------------------------------------------------------ 生命周期

  /** 挂到物理世界的 step 事件上。**在场景的 `create()` 里调一次。** */
  /**
   * 换层时更新生命、伤害、速度倍率。
   *
   * 派生结果有缓存，必须一起清掉；否则同一只怪会继续使用上一层派生出的血量。
   * 调用方应在 `despawnAll()` 之后、生成新一层的怪之前调用。
   */
  setDifficultyModifiers(mods: DifficultyModifiers): void {
    for (const [name, value] of Object.entries(mods))
      if (!Number.isFinite(value) || value <= 0)
        throw new Error(`EnemySystem: 非法难度倍率 ${name}=${value}`)
    this.diffMods = { ...mods }
    this.splitterCache.clear()
    this.tankCache = null
    this.grabberCache = null
  }

  create(): void {
    if (this.wired) return
    this.wired = true
    this.liquidDeathUnsub = this.bus.on('entity_killed', (e) => {
      if (e.kind === 'player' && e.id === this.liquidPlayerId) this.clearLiquid()
    })
    this.scene.physics.world.on(Phaser.Physics.Arcade.Events.WORLD_STEP, this.onWorldStep, this)
  }

  /**
   * 忘了调 `create()` 就刷怪时**当场炸**。
   *
   * 为什么值得为「调用方少写一行」专门写一段抛错：这个疏漏的现场**没有任何声音** ——
   * 怪全躺在队列里、AI 一次不跑、帧伤一次不结，画面上只是「场上空的」，
   * 和「刷怪逻辑写错了」「配置表读错了」长得一模一样，
   * 而类型检查、lint、构建、全部单测**一个都不会红**（真发生过）。
   * 炸在这里，屏幕上于是写着「EnemySystem.create() 没被调用」。
   */
  private assertWired(): void {
    if (this.wired) return
    throw new Error(
      'EnemySystem 还没 create() 就被要求刷怪 —— 队列永远不会有人取走，怪不会出现。\n' +
        '场景建好 EnemySystem 之后、第一次 requestSpawn 之前，必须调一次 enemies.create()。',
    )
  }

  /**
   * 拆干净。**场景 `shutdown` 里必须调**，而且不能指望 WORLD_STEP 帮你收尾
   * （见文件头：「全场 body 都停用后 WORLD_STEP 不再触发」）。
   *
   * 漏了它的后果：监听器留着（重启 3 次就有 3 个 handler，每帧跑 3 遍 AI），
   * 账本和哈希里留着指向已销毁对象的条目。
   *
   * ## ⚠️ 这个方法被调到的时候，场景**可能已经被引擎拆掉一半了**
   *
   * 它是从场景的 `SHUTDOWN` 事件里调的，而 `SHUTDOWN` 的监听器**按注册顺序**跑；
   * 引擎自己的那些（`ArcadePhysics`、`UpdateList`、`DisplayList`…）都在场景 `boot`
   * 时就注册好了，比任何 `create()` 里的都早。所以到这里：
   *
   * | 想碰的东西 | 到这儿是什么样 | 谁干的 |
   * |---|---|---|
   * | `scene.physics.world` | **`null`** | `ArcadePhysics.shutdown()` 的 `this.world = null` |
   * | `group.children` | **`undefined`**（组已被销毁） | `UpdateList.shutdown()` 把表里的对象全 `destroy()` |
   *
   * **不加护栏的后果不是「少退订一个监听器」，是整个页面死掉：** 异常在
   * `SceneManager.processQueue` 里抛出 → 排在后面的 `start` 那条 op 永远轮不到
   * （`scene.restart()` 只发 op，stop 和 start 是**两条**）→ 场景停在 SHUTDOWN；
   * 异常再从 `Game.step` 冲出 rAF 回调，而 Phaser 是**先调回调再排下一帧**，
   * 于是下一帧再也不会被排上 —— 帧号冻住，画面停死，点哪儿都不应。
   * 2026-10-15 实测：按 `A` / `N` / `R` 全都这样（D2 的换种子场子里查出来的），
   * 而屏幕上显示的却是「扫种子扫了 3 秒」—— 量错了七倍的估算把真凶盖了一整天。
   *
   * 护栏**不会漏掉任何清理**：
   * - world 真被销毁时，`World.destroy()` → `shutdown()` 里有 `removeAllListeners()`
   *   （源码已核实），`WORLD_STEP` 的监听器早随 world 一起没了；
   * - 组真被销毁时，`Group.destroy()` 会把 `children` 置成 `undefined`，也早清空了。
   *
   * **没被拆掉的那条路上，这里做的事一个字都没少** —— 所以这里不是「假装清理过了」。
   */
  shutdown(): void {
    if (this.disposed) return
    this.disposed = true
    this.liquidDeathUnsub?.()
    this.liquidDeathUnsub = null
    this.clearLiquid()
    this.clearVortices()
    this.liquidFx.destroy()

    // `?.` 两层都要：`physics` 是场景插件本身（关了也还在），被置 null 的是 `.world`
    const world = this.scene.physics?.world
    if (world) {
      world.off(Phaser.Physics.Arcade.Events.WORLD_STEP, this.onWorldStep, this)
      this.crowdCollider.destroy()
    }
    this.pool.releaseAll() // 每只怪都走 release() → ledger.releaseTarget，不用另写一套清理
    this.spawns.clear()
    this.pendingDeaths.length = 0
    this.pendingGrabs.length = 0
    this.contacts.clear()
    this.frameEntries.length = 0
    this.flights.clear()
    this.ledger.clear()
    this.radialShots.clear()
    this.hash.clear()
    // `clear(false, false)`：只移出组，**不销毁**对象 —— Actor 归池管。
    // 传 true 会把它们 destroy 掉，下次 acquire 复用就是一个已销毁的 Sprite。
    //
    // ⚠️ 组可能**已经被 `UpdateList.shutdown()` 销毁**（见上面那段 ⚠️）：销毁过的组
    // `children` 是 `undefined`，`clear()` 里 `children.size` 会当场抛 ——
    // 而且是在「已经清空」的组上抛的，判据和 `world` 那条一样：引擎拆过就不用再拆。
    if (this.group.children) this.group.clear(false, false)
  }

  // ------------------------------------------------------------ 每步 / 每帧

  /** 物理体速度是否非零（阈值 1px/s，把浮点残渣和分离力的微推排除掉）。 */
  private isMovingBody(entry: Entry): boolean {
    const v = entry.view.body.velocity
    return v.x * v.x + v.y * v.y > 1
  }

  /** 世界步回调。挂在 WORLD_STEP 上，掉帧时一帧会被调 N 次（N 次共用同一个 frameId）。 */
  private onWorldStep(dtSec: number): void {
    if (this.disposed) return
    if (this.clock.paused || this.clock.frozen) return
    this.worldStepCount++

    const nowMs = this.clock.nowMs
    const frameId = this.clock.frameId
    const newFrame = frameId !== this.lastFrameId

    if (newFrame) {
      this.lastFrameId = frameId
      // 每渲染帧一次。空间哈希、流向场、AI、刷怪、分裂都是「整帧共用」的东西，
      // 按物理步重跑纯属浪费（掉帧时是 N 倍浪费）。
      this.frameEntries.length = 0
      for (const e of this.pool.activeEntries()) this.frameEntries.push(e)
    }
    // A charge has already moved during this physical step, even on catch-up steps.
    const players = this.allPlayers()
    this.stepCharges(players, nowMs, dtSec)
    // Follow resolved body travel, including other cats' pull and wall separation.
    // Ignore center changes caused solely by squash/frame dimensions.
    for (const entry of this.frameEntries) {
      const model = entry.model
      if (!model.alive || model.state !== 'spin') continue
      const body = entry.view.body
      model.spinX += body.position.x - body.prev.x
      model.spinY += body.position.y - body.prev.y
      body.position.x += model.spinX - body.center.x
      body.position.y += model.spinY - body.center.y
      body.updateCenter()
      this.vortex.moveOwner(model.id, model.spinX, model.spinY)
    }
    if (newFrame) {
      this.refreshSnaps()
      const primary = this.playerOf()
      this.stepLiquid(primary, nowMs, frameId)
      for (const player of players) {
        if (!player.alive) continue
        this.navForPlayer(player)?.update(player.x, player.y, nowMs)
      }
      this.runAi(players, nowMs)
      this.stepVortices(players, nowMs, frameId)
      this.stepRadialShots(players, nowMs)
      // 先让到点的尸体分裂（要用它的当前坐标），再刷怪 —— 这样新生的孩子
      // 当帧就能被 `drainSpawns` 取走（受单帧限额约束，多余的顺延）。
      this.stepFlight(nowMs)
      this.reapDead(nowMs)
      this.drainSpawns(nowMs)
    }

    // 这两句**每个物理步**都要跑 —— 它们就是帧伤的节拍本身。
    // 掉帧时一帧内跑 N 次是正确的：物理步多了，接触次数本来就该多，
    // 而「每个配对单帧最多结算一次」由账本的 lastSettledFrameId 闸门守着。
    this.touchContact(nowMs)
    const player = this.playerOf()
    if (player?.alive)
      for (const id of this.pendingPlayerContacts) {
        const entry = this.byId.get(id)
        if (entry) this.registerPlayerContact(entry.model, player, nowMs)
      }
    this.pendingPlayerContacts.clear()
    this.liquid.stepContact(nowMs, frameId)
    this.ledger.step(nowMs, frameId)

    // **把 brain 写好的速度意图落到物理体上。这是它唯一的写入点。**
    //
    // ⚠️ 这段以前**不存在**，速度只在状态切换时被写过一次（见 `runAi` 里那段 ⚠️）。
    // 两个症状：① 怪沿着「上一次状态切换那一刻的速度」直线滑行，玩家移动了不跟、
    // 撞上墙不绕；② `graceMs: 0` 的怪（第三代分裂怪、肉盾）出生即 `chase`、
    // 状态从不切换，速度一次都没写过 —— **原地不动**。
    //
    // 放在**每个物理步**而不是每帧：Arcade 的 body 每个步都按当前 velocity 积分，
    // 而 `WORLD_STEP` 是 `World.step()` 的**最后一句**（`World.js` L1058，
    // 在 `body.update(delta)` 之后）—— 所以这里写的速度作用于**下一个**步。
    // 一帧有 N 个物理步时写 N 次是幂等的（意图一帧只变一次），不浪费。
    //
    // 只写活着的：死掉的那只已经 `park()` 过了（`Actor.park()` 里 `body.stop()`，
    // 并且把 body 摘出了物理世界），它的位置要**冻在死的那一刻** ——
    // `reapDead` 之后正是拿 `entry.view.x/y` 去算孩子出生的坐标。
    // 这里再写一次速度（哪怕写 0）都不是「没效果」，而是「多了一个改尸体位置的路径」。
    let moving = 0
    const vortexFields = this.vortex.snapshots
    for (let i = 0; i < this.frameEntries.length; i++) {
      const entry = this.frameEntries[i]!
      if (!entry.model.alive) continue
      const model = entry.model
      if (nowMs < model.skillStunnedUntilMs || nowMs < model.skillControlledUntilMs || model.skillStationary) {
        model.velIntent.x = model.velIntent.y = 0
        entry.view.body.stop()
        continue
      }
      const baseX = model.velIntent.x, baseY = model.velIntent.y
      const pull = vortexFields.length ? enemyVortexPull(model.id, entry.view.body.center, vortexFields) : null
      const kbLeft = model.knockbackUntilMs - nowMs
      const kbScale =
        kbLeft > 0 && model.state !== 'flung'
          ? kbLeft / Math.max(1, model.knockbackUntilMs - model.knockbackStartedMs)
          : 0
      model.velIntent.x += (pull?.x ?? 0) + model.knockbackVx * kbScale
      model.velIntent.y += (pull?.y ?? 0) + model.knockbackVy * kbScale
      entry.view.applyVelocityIntent()
      model.velIntent.x = baseX
      model.velIntent.y = baseY
      // 读数从**物理体**上取，不是从 `velIntent` 上取 —— 这两者不同才是问题本身：
      // 上面那行的缺失会让意图算得好好的而 body 一动不动。从意图取数就永远读不出这个 bug。
      if (this.isMovingBody(entry)) moving++
    }
    this.movingCount = moving
  }

  /** 把每只活着的怪的位置/速度回读进各自的快照。哈希与 brain 吃的是同一份。 */
  private refreshSnaps(): void {
    for (let i = 0; i < this.frameEntries.length; i++) {
      const entry = this.frameEntries[i]!
      const model = entry.model
      if (!model.alive) continue
      let snap = this.snaps.get(model)
      if (!snap) {
        snap = { ...this.blank }
        this.snaps.set(model, snap)
      }
      entry.view.writeSnapshot(snap)
    }
  }

  private stepLiquid(target: PlayerView | null, nowMs: number, frameId: number): void {
    const oldActive = this.liquid.active
    const oldStill = this.liquid.stillMs
    const drainSourceId = this.liquid.sourceId
    const amount = this.liquid.step(
      nowMs,
      frameId,
      target ? { ...target, id: target.model.id } : null,
    )
    if (target) this.liquidPlayerId = target.model.id
    if (oldActive !== this.liquid.active || oldStill !== this.liquid.stillMs) this.publishLiquid()
    if (amount > 0 && target?.alive)
      this.bus.emit('player_liquid_drain', {
        playerId: target.model.id,
        sourceId: drainSourceId,
        amount,
        frameId,
        nowMs,
      })
  }

  private publishLiquid(): void {
    this.bus.emit('player_liquid_changed', {
      playerId: this.liquidPlayerId,
      active: this.liquid.active,
      speedMultiplier: this.liquid.active ? this.liquid.cfg.coating.speedMultiplier : 1,
      stillMs: this.liquid.stillMs,
      cleanseMs: this.liquid.cfg.coating.cleanseStillMs,
    })
  }

  /** 换楼层时旧坐标的液滩与身上效果一起清除。 */
  clearLiquid(): void {
    this.liquid.clear()
    this.publishLiquid()
    this.pendingPlayerContacts.clear()
  }

  /** Host uses the same predicate for player × enemy collision composition. */
  collidesWithUnits(id: number): boolean {
    return !this.bossAppearances.get(id)?.hidden && this.byId.get(id)?.model.state !== 'dash'
  }

  /** Map composition can replace geometry queries without rebuilding the enemy system. */
  setChargeGeometryQuery(query: SolidHitTime): void { this.solidHitTime = query }

  /** Stops attack effects without generating additional kills or loot. */
  clearVortices(): void {
    for (const field of this.vortex.clear()) this.bus.emit('enemy_vortex_ended', field)
    this.chargeRuns.clear()
    for (const entry of this.pool.activeEntries()) {
      const model = entry.model
      if (model.enemyKind !== 'muscovy' && model.enemyKind !== 'nightmare_cat') continue
      if (entry.view.body) {
        entry.view.body.setImmovable(false)
        entry.view.body.pushable = true
      }
      model.attackSourceId = model.vortexFieldId = 0
      if (model.alive) {
        model.velIntent.x = model.velIntent.y = 0
        if (model.state === 'windup' || model.state === 'dash' || model.state === 'spin') {
          const cooldown = model.enemyKind === 'muscovy' ? this.bundle.enemies.enemies.muscovy.charge.cooldownMs : this.bundle.enemies.enemies.nightmare_cat.vortex.cooldownMs
          model.attackReadyAtMs = this.clock.nowMs + cooldown
          model.setState('recover', this.clock.nowMs)
        }
      }
    }
  }

  /**
   * BOSS 倒下后清掉场上剩余的小怪（召唤物 / 分裂子代 / 影分身）。
   *
   * ★ 2026-11-28 用户要求：「BOSS死亡后自动清空剩余小怪」。首领已经死了还让
   * 玩家追着残血小怪跑，会把「打赢了」拖成「打扫战场」；清场判定也会一直等
   * 那些小怪死光，门口传送阵迟迟不开。
   *
   * ⚠️ **只放非 BOSS**：主首领（`isBoss`）还在死亡动画里，一起释放会把尸体
   * 和击杀反馈一起吞掉。影分身不是 `bossStages`，会被正常清掉。
   */
  despawnMinions(): void {
    this.spawns.clear()
    this.pendingGrabs.length = 0
    if (this.grab && !this.isBoss(this.grab.entry.model.id)) this.endGrab()
    this.pendingGrabs.length = 0
    for (const entry of [...this.pool.activeEntries()]) {
      if (this.isBoss(entry.model.id)) continue
      this.pool.release(entry)
    }
    this.clearLiquid()
  }

  /** A final victory/floor teardown is despawn, not a simulated kill. */
  despawnAll(): void {
    this.minionCap = null
    this.clearVortices()
    this.radialShots.clear()
    this.spawns.clear()
    this.pendingDeaths.length = 0
    this.pendingGrabs.length = 0
    this.flights.clear()
    this.encountered.clear()
    this.pool.releaseAll()
    this.contacts.clear()
    this.ledger.clear()
    this.frameEntries.length = 0
    this.extraNavs.clear()
    this.clearLiquid()
  }

  private stopAnimalAttack(model: EnemyModel): void {
    this.chargeRuns.delete(model.id)
    for (const field of this.vortex.removeOwner(model.id)) this.bus.emit('enemy_vortex_ended', field)
    const body = this.byId.get(model.id)?.view.body
    if (body) { body.setImmovable(false); body.pushable = true }
    model.attackSourceId = model.vortexFieldId = 0
  }

  private animalStateChanged(entry: Entry, previous: EnemyState, nowMs: number): void {
    const model = entry.model
    if (model.enemyKind === 'muscovy') {
      if (previous === 'dash') this.stopAnimalAttack(model)
      if (model.state === 'dash') {
        model.attackSourceId = allocActorId()
        this.chargeRuns.set(model.id, new ChargeSweep(model.attackSourceId, model.id))
      }
    }
    if (model.enemyKind === 'nightmare_cat') {
      if (previous === 'spin') this.stopAnimalAttack(model)
      if (model.state === 'spin') {
        const cfg = this.bundle.enemies.enemies.nightmare_cat.vortex
        model.attackSourceId = allocActorId()
        model.vortexFieldId = allocActorId()
        const field = this.vortex.start(model.vortexFieldId, model.attackSourceId, model.id, model.spinX, model.spinY, nowMs, cfg, Math.round(cfg.damage * this.diffMods.enemyDamage))
        // A spinning cat can be pulled by other cats and must still resolve walls.
        entry.view.body.setImmovable(false)
        entry.view.body.pushable = true
        if (field) this.bus.emit('enemy_vortex_started', field)
      }
    }
  }

  private animalTargets(players: readonly PlayerView[]): VortexTarget[] {
    const targets: VortexTarget[] = []
    for (const entry of this.frameEntries) {
      if (!entry.model.alive || !entry.view.body.enable) continue
      const center = entry.view.body.center
      targets.push({ id: entry.model.id, spawnSeq: entry.model.spawnSeq, x: center.x, y: center.y, radius: entry.model.stats.radius, alive: true })
    }
    for (const player of players) {
      if (!player.alive) continue
      targets.push({ id: player.model.id, spawnSeq: player.model.spawnSeq, x: player.x, y: player.y, radius: player.radius, alive: true })
    }
    return targets
  }

  /** Correct this step's real body before applying any swept attack damage. */
  private stepCharges(players: readonly PlayerView[], nowMs: number, dtSec: number): void {
    const targets: ChargeTarget[] = this.animalTargets(players)
    const cfg = this.bundle.enemies.enemies.muscovy.charge
    for (const entry of this.frameEntries) {
      const model = entry.model
      const run = this.chargeRuns.get(model.id)
      if (!model.alive || model.state !== 'dash' || !run) continue
      const from = { x: model.dashLastX, y: model.dashLastY }
      const intendedDistance = cfg.dashSpeed * Math.max(0, dtSec)
      const pull = enemyVortexPull(model.id, from, this.vortex.snapshots)
      const to = {
        x: from.x + model.lockedDirX * intendedDistance + pull.x * Math.max(0, dtSec),
        y: from.y + model.lockedDirY * intendedDistance + pull.y * Math.max(0, dtSec),
      }
      const sweep = run.sweep(from, to, model.stats.radius, cfg.dashDistance - model.dashTravelled, targets, this.chargeBlockTime)
      // body.position is the single position authority; sync sprite only for this explicit correction.
      const center = entry.view.body.center
      const correctionX = sweep.endpoint.x - center.x, correctionY = sweep.endpoint.y - center.y
      entry.view.body.position.x += correctionX
      entry.view.body.position.y += correctionY
      entry.view.body.updateCenter()
      model.dashTravelled += sweep.distance
      model.dashLastX = sweep.endpoint.x
      model.dashLastY = sweep.endpoint.y
      for (const target of sweep.targets) {
        if (!model.alive || !this.chargeRuns.has(model.id)) break
        const request = { sourceId: run.sourceId, hitKey: `charge:${run.sourceId}`, mode: 'instant' as const, sourceKind: 'aoe' as const, amount: Math.round(cfg.damage * this.diffMods.enemyDamage), frameId: this.clock.frameId, nowMs }
        const hitPlayer = players.find((p) => p.alive && p.model.id === target.id && p.model.spawnSeq === target.spawnSeq)
        if (hitPlayer) this.bus.emit('enemy_attack_requested', { ...request, targetId: target.id, targetSpawnSeq: target.spawnSeq })
        else {
          const victim = this.byId.get(target.id)?.model
          if (victim?.spawnSeq === target.spawnSeq) victim.takeHit(request)
        }
      }
      if (sweep.stopped || model.dashTravelled >= cfg.dashDistance) {
        finishMuscovyAttack(model, cfg, nowMs)
        this.stopAnimalAttack(model)
      }
    }
  }

  private readonly chargeBlockTime: SolidHitTime = (x0, y0, x1, y1, radius) => {
    const bounds = this.scene.physics.world.bounds
    let boundary: number | null = null
    const dx = x1 - x0, dy = y1 - y0
    if (dx > 0 && x1 > bounds.right - radius) boundary = (bounds.right - radius - x0) / dx
    if (dx < 0 && x1 < bounds.left + radius) boundary = (bounds.left + radius - x0) / dx
    if (dy > 0 && y1 > bounds.bottom - radius) boundary = Math.min(boundary ?? 1, (bounds.bottom - radius - y0) / dy)
    if (dy < 0 && y1 < bounds.top + radius) boundary = Math.min(boundary ?? 1, (bounds.top + radius - y0) / dy)
    if (boundary !== null) boundary = Math.max(0, boundary)
    if (this.solidHitTime) {
      const solid = this.solidHitTime(x0, y0, x1, y1, radius)
      return solid === null ? boundary : Math.min(boundary ?? 1, solid)
    }
    const blocked = (x: number, y: number): boolean => this.projectileBlocked
      ? this.projectileBlocked(x0, y0, x, y, radius)
      : this.nav !== null && !this.nav.hasLineOfSight(x0, y0, x, y)
    if (!blocked(x1, y1)) return boundary
    let low = 0, high = 1
    for (let i = 0; i < 16; i++) {
      const middle = (low + high) / 2
      if (blocked(x0 + (x1 - x0) * middle, y0 + (y1 - y0) * middle)) high = middle
      else low = middle
    }
    return Math.min(boundary ?? 1, low)
  }

  private stepVortices(players: readonly PlayerView[], nowMs: number, frameId: number): void {
    this.vortex.step(nowMs, frameId, this.animalTargets(players), (request) => {
      const hitPlayer = players.find((p) => p.alive && p.model.id === request.targetId && p.model.spawnSeq === request.targetSpawnSeq)
      if (hitPlayer) this.bus.emit('enemy_attack_requested', request)
      else {
        const target = this.byId.get(request.targetId)?.model
        if (target?.spawnSeq === request.targetSpawnSeq) target.takeHit(request)
      }
    })
  }

  private rebuildHash(): void {
    this.hash.clear()
    for (let i = 0; i < this.frameEntries.length; i++) {
      const model = this.frameEntries[i]!.model
      if (!model.alive) continue
      const snap = this.snaps.get(model)
      if (snap) this.hash.insert(snap, snap.x, snap.y)
    }
  }

  // ------------------------------------------------------------ 每帧 AI

  private runAi(players: readonly PlayerView[], nowMs: number): void {
    this.rebuildHash()
    this.ctx.nowMs = nowMs
    const dtSec = (nowMs - this.lastAiMs) / 1000
    this.ctx.dtSec = dtSec > 0 && dtSec < 0.5 ? dtSec : 1 / 60
    this.lastAiMs = nowMs

    let ticked = 0
    let near = 0
    let far = 0

    for (let i = 0; i < this.frameEntries.length; i++) {
      const entry = this.frameEntries[i]!
      const model = entry.model
      if (!model.alive) continue

      if (nowMs < model.skillStunnedUntilMs || nowMs < model.skillControlledUntilMs) {
        model.velIntent.x = model.velIntent.y = 0
        continue
      }

      const brain = this.brains.get(model)
      const self = this.snaps.get(model)
      if (!brain || !self) continue

      const due = this.nextAiAt.get(model) ?? 0
      const animal = model.enemyKind === 'muscovy' || model.enemyKind === 'nightmare_cat'
      // Active animal stages run every physics frame, including after loss of aggro.
      if (!animal && nowMs < due) continue

      const actor = entry.view
      const origin = this.patrolOrigins.get(model.id)
      const alertRadius = this.isStage2Boss(model.id)
        ? this.bundle.enemies.stage2Boss.aggroRadius
        : this.defFor(model.enemyKind).aggroRadius
      const distanceFromOrigin =
        origin ? Math.hypot(actor.x - origin.x, actor.y - origin.y) : 0
      const activityRadius = this.isStage2Boss(model.id)
        ? this.bundle.enemies.stage2Boss.aggroRadius
        : this.bundle.enemies.enemies.tank.aggroRadius
      const inActivityRange = nowMs < model.skillRallyUntilMs || distanceFromOrigin <= activityRadius
      // 多名玩家时选最近的、且在警戒范围内的那一个（房主与访客都会成为目标）。
      let alertTarget: PlayerView | null = null
      let alertDistance = Infinity
      if (inActivityRange) {
        for (const candidate of players) {
          if (!candidate.alive) continue
          const distance = Math.hypot(actor.x - candidate.x, actor.y - candidate.y)
          if ((nowMs < model.skillRallyUntilMs || distance <= alertRadius) && distance < alertDistance) {
            alertDistance = distance
            alertTarget = candidate
          }
        }
      }
      const isNear = alertTarget
        ? (actor.x - alertTarget.x) * (actor.x - alertTarget.x) +
            (actor.y - alertTarget.y) * (actor.y - alertTarget.y) <=
          NEAR_RADIUS_SQ
        : false
      const ai = this.aiCfgFor(model)
      this.nextAiAt.set(model, nowMs + 1000 / Math.max(1, isNear ? ai.nearTickHz : ai.farTickHz))

      // 邻居：只查自己周围一圈，**不是全场**。这是「200 只怪也不卡」的关键。
      // 查询结果写进 `neighborBuf`（length 被设成结果数），brain 同步读完就还回来。
      this.hash.query(self.x, self.y, model.stats.radius + SEP_QUERY_MARGIN, this.neighborBuf)

      this.ctx.self = self
      this.selfInfo.gen = model.gen
      this.selfInfo.speed = model.speedNow(nowMs)
      this.selfInfo.spawnedAtMs = 0

      if (alertTarget) {
        const snap = this.targetSnap ?? (this.targetSnap = { ...this.blank, kind: 'player' })
        snap.id = alertTarget.model.id
        snap.kind = 'player'
        snap.x = alertTarget.x
        snap.y = alertTarget.y
        snap.vx = alertTarget.vx
        snap.vy = alertTarget.vy
        snap.radius = alertTarget.radius
        snap.hp = alertTarget.alive ? 1 : 0
        snap.maxHp = 1
        snap.alive = alertTarget.alive
        snap.state = ''
        this.ctx.target = snap
        this.ctx.nav = this.navForPlayer(alertTarget)
      } else {
        this.ctx.target = null
        this.ctx.nav = this.navView()
      }
      const out = brain(this.ctx)

      // **brain 只输出意图**：写回 model，由 `onWorldStep` 的末尾统一交给物理体。
      // 一帧的延迟是无所谓的（速度是 px/s 的量），换来的是一条硬规矩：
      // brain 不碰物理、不碰别的实体，所以它能在 node 里直测。
      //
      // ⚠️ **这里不许再顺手 `applyVelocityIntent()`。** 曾经这里是这样写的：
      // 「状态刚切进去就要被 Actor 看见，所以不等下一物理步，直接同步一次速度」——
      // 于是**速度就只在状态切换的那一刻被写过**，之后再没人写。
      // brain 每 tick 算出来的新方向全部烂在 `model.velIntent` 里，物理体永远
      // 沿着上一次状态切换时的那个速度直线滑行：玩家跑了不跟、被墙挡住不绕，
      // 而 `graceMs: 0` 的怪（第三代分裂怪、肉盾）出生就是 `chase`、
      // **从头到尾没切换过状态**，于是速度一次都没写过 —— 原地不动。
      // 唯一的写入点是 `onWorldStep` 末尾那个循环，见那里的注释。
      const committed = animal && (model.state === 'windup' || model.state === 'dash' || model.state === 'spin' || model.state === 'recover')
      if (!alertTarget && origin && !committed) {
        // Smooth circular patrol. It does not chase the player and does not add the old target-point zigzag.
        const patrolRadius = Math.min(activityRadius * 0.45, alertRadius * 0.65)
        const phase = nowMs / 2600 + model.id * 0.73
        const speed = model.speedNow(nowMs)
        const offsetX = actor.x - origin.x,
          offsetY = actor.y - origin.y
        const outside = Math.hypot(offsetX, offsetY) > patrolRadius
        if (outside) {
          const distance = Math.max(1, Math.hypot(offsetX, offsetY))
          model.velIntent.x = (-offsetX / distance) * speed
          model.velIntent.y = (-offsetY / distance) * speed
        } else {
          model.velIntent.x = -Math.sin(phase) * speed
          model.velIntent.y = Math.cos(phase) * speed
        }
      } else {
        model.velIntent.x = out.vx
        model.velIntent.y = out.vy
      }
      const next = out.nextState
      if (next !== undefined && next !== model.state) {
        const previous = model.state
        model.setState(next as EnemyState, nowMs)
        this.animalStateChanged(entry, previous, nowMs)
      }
      if (out.attack && !model.skillManualAttacks) this.resolveAttack(entry, out.attack, alertTarget)

      ticked++
      if (isNear) near++
      else far++
    }

    // 用完还回去。留着一个 length > 0 的常驻数组，下一帧在 runAi 之前
    // 读 `ctx.neighbors` 的任何代码（含调试 HUD）都会拿到上一帧的邻居。
    this.neighborBuf.length = 0
    this.lastAiStats = { ticked, near, far }
  }

  /**
   * brain 报了攻击 → **由系统统一结算**（brain 不碰物理、不碰别的实体）。
   *
   * 范围在这里**重新量一次是刻意的**：brain 是在「前摇结束」那一 tick 报的，
   * 而玩家可能在那 700ms 里已经跑开了 —— 前摇存在的全部意义就是「跑得掉」。
   * 拿 brain 里的旧距离判定，前摇就退化成了一个纯装饰。
   */
  private stepRadialShots(players: readonly PlayerView[], nowMs: number): void {
    if (this.clock.paused || this.clock.frozen) return
    const targets = players.filter((player) => player.alive)
    this.radialShots.step(
      nowMs,
      targets,
      (id) => this.byId.get(id)?.model.alive ?? false,
      (x0, y0, x1, y1, radius) =>
        !this.projectileBlocked
          ? !this.nav || this.nav.hasLineOfSight(x0, y0, x1, y1)
          : !this.projectileBlocked(x0, y0, x1, y1, radius),
      (shot, victim) =>
        (victim as PlayerView | undefined)?.model.takeHit({
          sourceId: shot.ownerId,
          hitKey: `radial:${shot.id}`,
          mode: 'instant',
          amount: shot.damage,
          frameId: this.clock.frameId,
          nowMs,
          sourceKind: 'bullet',
        }),
      this.vortex.snapshots,
    )
  }

  // ------------------------------------------------------------ 抓取序列

  /** 抓取怪那一份配置。取用点很多，收在这里免得到处都是三段下标。 */
  private grabberConfig() {
    return this.bundle.enemies.enemies.grabber.grab
  }

  /**
   * 开始一次抓取。**同一时刻最多一只** —— 已经有抓取在跑时，这一只白起手了：
   * 它的 brain 已经把状态写回 `chase`（`resolveAttack` 跑在状态写回之后），这里什么都不做。
   */
  private startGrab(entry: Entry): void {
    const model = entry.model
    if (!model.alive) return
    if (this.grab) {
      // 前摇已经完成，不能把这次攻击吞掉；当前抓取结束后立即接上。
      if (!this.pendingGrabs.includes(entry)) this.pendingGrabs.push(entry)
      return
    }
    model.setState('grabbing', this.clock.nowMs)
    model.velIntent.x = 0
    model.velIntent.y = 0
    this.grab = {
      entry,
      qte: null,
      phase: 'pounce',
      movieMs: 0,
      fromX: entry.view.x,
      fromY: entry.view.y,
    }
  }

  /**
   * **每帧由 D1 喂一次**（抓取期间世界冻结，这是唯一还活着的时间线）。
   * 没有抓取时是空转。
   *
   * ⚠️ `dtMs` 用渲染帧的 delta，不是 `clock.nowMs` 的差：冻结时后者是 0（永远到不了咬人时刻），
   * 而渲染帧的 delta 在**切走标签页时也会停**（rAF 停）—— 玩家不会在看不见的时候被咬。
   */
  tickGrab(dtMs: number): void {
    const g = this.grab
    if (!g) return
    if (!g.entry.model.alive) {
      this.endGrab()
      return
    }
    const cfg = this.grabberConfig()
    g.movieMs += Math.max(0, dtMs)
    const target = this.playerOf()

    if (g.phase === 'pounce') {
      // 扑向：**脚本化位移**。冻结期间物理是停的，所以这一段只动表现；
      // 吸附完成那一刻把唯一的位置真值（物理体）对齐过去。
      const t = Math.min(1, g.movieMs / cfg.pounceMs)
      const to = target ?? { x: g.fromX, y: g.fromY }
      g.entry.view.setPosition(g.fromX + (to.x - g.fromX) * t, g.fromY + (to.y - g.fromY) * t)
      if (t < 1) return
      g.entry.view.body.reset(to.x, to.y)
      this.syncPlacedBody(g.entry)
      g.phase = 'holding'
      // **玩法判定从「吸附完成」这一刻才开始**：咬人节拍与连点都从这时起算
      const d = this.derivedGrabber(this.bundle.enemies.enemies.grabber)
      g.qte = new GrabQte(
        {
          pressDamage: d.pressDamage,
          biteIntervalMs: cfg.biteIntervalMs,
          biteDamage: d.biteDamage,
          hardLimitMs: cfg.biteIntervalMs * 2,
        },
        g.movieMs,
      )
      return
    }

    const r = g.qte!.tick(g.movieMs)
    if (r.bite && target?.alive) {
      this.hooks.onGrabBite?.(r.damage, g.entry.model.id, this.clock.nowMs)
    }
    // 两条无条件出口：硬上限到了、或者玩家已经死了 —— 抓取**一定要能解开**
    if (r.timedOut || (target && !target.alive)) this.endGrab()
  }

  /**
   * 玩家按下一次攻击键（D1 转发，只在吸附阶段有效）。
   *
   * 扣的是 `pressDamage`（= 最大血量 × 5%，派生好的），**与武器无关、也不看武器冷却**。
   */
  grabPress(): void {
    const g = this.grab
    if (!g || g.phase !== 'holding' || !g.qte) return
    const model = g.entry.model
    if (!model.alive) return
    const r = g.qte.press(model.hp)
    // 挣脱阈值不是死亡阈值：那一下**只把它打到 1 血**。
    // 它要活着飞出去、落地才死 —— 死了的实体会被立刻 park（位置冻住），尸体飞不起来。
    const damage = r.escaped ? Math.max(0, model.hp - 1) : r.damage
    if (damage > 0) {
      model.takeHit({
        sourceId: GRAB_PRESS_SOURCE_ID,
        // 每按一次换一个 key：`frameId` 在冻结期间是不变的，
        // 同一个 key 会被「同帧去重」静默吃掉后面的按下
        hitKey: `grab-press:${g.qte.presses}`,
        mode: 'instant',
        amount: damage,
        frameId: this.clock.frameId,
        nowMs: this.clock.nowMs,
        sourceKind: 'melee',
      })
    }
    if (r.escaped) this.releaseGrab(g)
  }

  /** 抓取状态快照。D1 每帧读它决定冻结 / 镜头 / 表现；`null` = 没有抓取。 */
  grabStatus(): GrabStatus | null {
    const g = this.grab
    if (!g) return null
    const model = g.entry.model
    return {
      enemyId: model.id,
      displayName: this.bundle.enemies.enemies.grabber.displayName,
      phase: g.phase,
      hpRatio: model.maxHp > 0 ? Math.max(0, Math.min(1, model.hp / model.maxHp)) : 0,
      msUntilBite: g.qte
        ? g.qte.msUntilNextBite(g.movieMs)
        : this.grabberConfig().biteIntervalMs,
      presses: g.qte?.presses ?? 0,
    }
  }

  /**
   * **无条件结束抓取** —— D1 的兜底出口。
   *
   * 抓取期间世界冻结、敌人系统整体停机，「解冻」只能由 D1 的时间线来按。
   * 万一 D3 这边的结束条件没走到（bug、异常路径），D1 会用这个把抓取强制拆掉 ——
   * 一个解不开的抓取就是永久卡死，这条通道必须存在。
   */
  abortGrab(): void {
    this.endGrab()
  }

  /** 抓取结束（没挣脱的那些路径：硬上限、玩家死、抓取者死）。 */
  private endGrab(): void {
    const g = this.grab
    if (!g) return
    const model = g.entry.model
    if (model.alive && model.state === 'grabbing') model.setState('chase', this.clock.nowMs)
    // 同类冷却**从抓取结束起算** —— 异常结束同样要挡住连锁抓
    this.grabberReadyAtMs = this.clock.nowMs + this.grabberConfig().sameTypeCooldownMs
    this.grab = null
    this.startPendingGrab()
  }

  /** 当前抓取结束后，接上已经完成前摇、但之前没抢到的抓取。 */
  private startPendingGrab(): void {
    while (this.pendingGrabs.length > 0) {
      const entry = this.pendingGrabs.shift()!
      if (!entry.model.alive) continue
      if (this.grab) {
        this.pendingGrabs.unshift(entry)
        return
      }
      // 玩家已经死了就没有再接一抓的意义；清掉，避免下一局/下一层串场。
      if (!this.playerOf()?.alive) {
        this.pendingGrabs.length = 0
        return
      }
      this.startGrab(entry)
      return
    }
  }

  /** 挣脱：把它甩出去。它飞出去之后才落地、才死、才炸。 */
  private releaseGrab(g: GrabRun): void {
    const cfg = this.grabberConfig()
    const model = g.entry.model
    const player = this.playerOf()
    const origin = player
      ? { x: player.x, y: player.y }
      : { x: g.entry.view.x, y: g.entry.view.y }
    const others = this.weaponTargets().filter((t) => t.id !== model.id)
    const dir = pickFlingDirection(
      origin,
      cfg.flingDistance,
      cfg.blastRadius,
      others,
      this.nav ? (a, b) => !this.nav!.hasLineOfSight(a.x, a.y, b.x, b.y) : undefined,
    )
    const speed = this.derivedGrabber(this.bundle.enemies.enemies.grabber).flingSpeed
    // 飞行是**意图**，不是一次性冲量：`applyVelocityIntent()` 每步都会覆盖物理体的速度，
    // 设一次等于下一帧就被抹掉（brain 的 `flung` 分支负责把它原样喂回去）。
    model.flingVx = dir.x * speed
    model.flingVy = dir.y * speed
    model.setState('flung', this.clock.nowMs)
    this.grabberReadyAtMs = this.clock.nowMs + cfg.sameTypeCooldownMs
    this.grab = null
    this.flights.set(model.id, {
      entry: g.entry,
      startedAtMs: this.clock.nowMs,
      stuckMs: 0,
      lastX: g.entry.view.x,
      lastY: g.entry.view.y,
      lastAtMs: this.clock.nowMs,
    })
    this.startPendingGrab()
  }

  /**
   * 飞行与落地。**跑在解冻之后**（挂在每帧那一段，物理是活的）——
   * 位置由物理体走，这里只回答「这一帧算不算落地了」。
   */
  private stepFlight(nowMs: number): void {
    // 拷贝一份再遍历：落地死亡会触发 `onKilled`，可能间接改动池/映射；
    // 而且一次爆炸可能同时结算另一只飞行怪，不能一边迭代一边删。
    for (const [id, f] of [...this.flights]) {
      const model = f.entry.model
      if (!model.alive || model.state !== 'flung') {
        // 它在半空中就没了（被补枪、被别的爆炸卷进去、被清场……）：
        // **爆炸照放**，摆在它最后待过的位置。甩出去那一下是挣脱的回报，
        // 不能因为「它提前死了」就悄无声息地取消掉。
        this.flights.delete(id)
        this.blastAt(f.lastX, f.lastY, model.id)
        continue
      }
      const cfg = this.grabberConfig()
      const x = f.entry.view.x
      const y = f.entry.view.y
      const r = shouldLand(
        { flingTimeMs: cfg.flingTimeMs },
        nowMs - f.startedAtMs,
        Math.hypot(x - f.lastX, y - f.lastY),
        f.stuckMs,
        Math.max(0, nowMs - f.lastAtMs),
      )
      f.stuckMs = r.stuckForMs
      f.lastX = x
      f.lastY = y
      f.lastAtMs = nowMs
      if (!r.land) continue

      this.flights.delete(id)
      // 落地：**它死在这儿**（挣脱时特意留了 1 血），炸在它落下的位置
      this.blastAt(x, y, model.id)
      // ⚠️ 用 `dieOnLanding()` 而不是 `takeHit()`：飞行的整段免疫外来伤害
      //（它只剩 1 血，玩家正握着枪），而落地这一下必须**一定生效** ——
      // 走 takeHit 会被那条免伤挡掉，它就会带着 1 血永远飞下去（实测踩过）。
      model.dieOnLanding(nowMs)
    }
  }

  /**
   * 落点爆炸。**只打其它敌人** —— 爆炸半径内的玩家不掉血、不被击退，
   * 这是挣脱这件事的正反馈（规格里专门有一条）。玩家不在 `weaponTargets()` 里，
   * 所以这条规则是结构性的，不是靠调用方记得跳过。
   */
  private blastAt(x: number, y: number, excludeId: number): void {
    const cfg = this.grabberConfig()
    this.hooks.onGrabBlast?.(x, y, cfg.blastRadius)
    const damage = this.derivedGrabber(this.bundle.enemies.enemies.grabber).blastDamage
    if (damage <= 0) return
    const ids = targetsInBlast({ x, y }, cfg.blastRadius, this.weaponTargets()).filter(
      (id) => id !== excludeId,
    )
    if (!ids.length) return
    // 一次性源：每次落地**新分配**一个 sourceId（`weaponHit` 的接口注释要求）
    const source = allocActorId()
    for (const id of ids) this.weaponHit(id, source, damage, null)
  }

  private resolveAttack(entry: Entry, attack: BrainAttack, preferredTarget?: PlayerView | null): void {
    if (attack.kind === 'spray') {
      const spray = attack as SprayAttack
      const from = entry.view.body.center
      this.liquid.spray(
        entry.model.id,
        spray.x,
        spray.y,
        this.clock.nowMs,
        (x, y, radius) => !this.projectileBlocked?.(from.x, from.y, x, y, radius),
      )
      this.liquidFx.spray()
      return
    }
    if (attack.kind === 'grab') {
      // ⚠️ **不重新量距离。** 肉盾的下砸要在这一帧重量一次（前摇的意义就是「跑得掉」），
      //    抓取相反：预警到点就锁死、必定扑中。躲的窗口是那 2 秒预警本身，
      //    最后一帧翻盘只会让玩家学不到任何确定的规则。
      const primary = this.playerOf()
      if (preferredTarget && primary && preferredTarget.model.id !== primary.model.id) {
        // 抓取冻结是单玩家机制，不能把房主世界冻住去抓访客；对访客按咬击伤害直接结算。
        const d = this.derivedGrabber(this.bundle.enemies.enemies.grabber)
        preferredTarget.model.takeHit({
          sourceId: entry.model.id,
          hitKey: `grab-guest:${entry.model.id}:${this.clock.frameId}`,
          mode: 'instant',
          amount: d.biteDamage,
          frameId: this.clock.frameId,
          nowMs: this.clock.nowMs,
          sourceKind: 'melee',
        })
        return
      }
      this.startGrab(entry)
      return
    }
    if (attack.kind === 'radial') {
      if (!this.clock.paused && !this.clock.frozen && this.alivePlayers().length > 0)
        this.radialShots.emit(
          entry.model.id,
          entry.view.body.center.x,
          entry.view.body.center.y,
          this.clock.nowMs,
          attack.damage,
        )
      return
    }
    let hitAny = false
    for (const target of this.alivePlayers()) {
      const dx = target.x - entry.view.x
      const dy = target.y - entry.view.y
      const reach = attack.radius + target.radius
      if (dx * dx + dy * dy > reach * reach) continue
      target.model.takeHit({
        sourceId: entry.model.id,
        hitKey: `attack:${entry.model.id}:${this.clock.frameId}`,
        mode: 'instant',
        amount: attack.damage,
        frameId: this.clock.frameId,
        nowMs: this.clock.nowMs,
        // 归到 'aoe'：下砸是一个**范围**判定，不是「贴着打」的接触伤害。
        // 玩家的减伤/闪避若按 sourceKind 分类，它该和「子弹」「接触」区分开。
        sourceKind: 'aoe',
        // 击退**只上报，不执行**：玩家物理体归 D1，D3 不许去推它。
        // D1 的玩家模型读 `req.knockback` 决定怎么处理（通常是写成 velIntent）。
        knockback: attack.knockback,
      })
      hitAny = true
    }
    if (hitAny) this.hooks.onSlam?.(entry.view.x, entry.view.y, attack.radius, attack.hitstopMs ?? 0)
  }

  private aiCfgFor(model: EnemyModel) {
    return this.defFor(model.enemyKind).ai
  }

  private navView(): NavView | null {
    return this.nav
  }

  // ------------------------------------------------------------ 接触伤害

  /**
   * 敌人贴到玩家 → 登记一次接触，由账本按 `tickMs` 节拍结算。
   *
   * **刻意不走 brain。** 账本要的是「这一刻它们挨着」这个物理事实，
   * 而 brain 是按 `nearTickHz` 降频跑的 —— 照 brain 来就会出现
   * 「远处的怪摸到你却不掉血」，而那个 bug 只在玩家往回跑的时候才出现。
   */
  /** Solid collision reports contact after separating bodies, so overlap is no longer required. */
  playerContact(enemyGO: Phaser.GameObjects.GameObject): void {
    if (this.disposed || this.clock.paused || this.clock.frozen) return
    const actor = enemyGO as EnemyActor
    const model = actor.model as EnemyModel | undefined
    if (!model || this.byId.get(model.id)?.view !== actor || this.bossAppearances.get(model.id)?.hidden) return
    const target = this.playerOf()
    if (target?.alive) this.pendingPlayerContacts.add(model.id)
  }

  private registerPlayerContact(model: EnemyModel, target: PlayerView, nowMs: number): void {
    if (!model.alive || this.bossAppearances.get(model.id)?.hidden) return
    this.liquid.touchContact(target.model.id, model, nowMs)
    if (this.liquid.active) {
      // 穿怪时保留重叠帧伤，移除敌人旧接触伤害配对，不让穿梭被受击硬直打断。
      this.ledger.releaseSource(model.id)
      return
    }
    // 出生宽限只限制敌人伤害玩家，不应让新分裂的纸团免疫沾液攻击。
    if (model.state === 'spawning') return
    const amountPerTick = this.contactDamagePerTick(model)
    if (amountPerTick <= 0) return
    this.ledger.touch(
      model.id,
      target.model,
      {
        sourceKind: 'contact',
        amountPerTick,
        maxTicks: this.bundle.balance.frameDamage.contactMaxTicks,
      },
      nowMs,
    )
  }

  private touchContact(nowMs: number): void {
    const players = this.alivePlayers()
    if (!players.length) return
    for (const entry of this.frameEntries) {
      if (!entry.model.alive || !entry.view.body.enable) continue
      // Read the post-separation body center, not the AI snapshot from an earlier step.
      const center = entry.view.body.center
      for (const target of players) {
        const dx = target.x - center.x,
          dy = target.y - center.y
        // Arcade circle separation can leave a sub-pixel gap; this is numerical slop, not attack range.
        const reach = entry.model.stats.radius + target.radius + 1
        if (dx * dx + dy * dy > reach * reach) continue
        this.registerPlayerContact(entry.model, target, nowMs)
      }
    }
  }

  /** 接触伤害。**分裂怪按代际**（每一代不一样），其余按模板。 */
  private contactDamagePerTick(model: EnemyModel): number {
    if (this.isBoss(model.id) || this.cloneBossStages.has(model.id))
      return Math.round(this.bossContactDamagePerTick * this.diffMods.enemyDamage)
    if (model.enemyKind === 'splitter') {
      const gens = this.bundle.enemies.enemies.splitter.generations
      const g = gens[model.gen] ?? gens[gens.length - 1]!
      return Math.round(g.contactDamagePerTick * this.diffMods.enemyDamage)
    }
    return Math.round(
      this.unitDefFor(model.enemyKind).contactDamagePerTick * this.diffMods.enemyDamage,
    )
  }

  // ------------------------------------------------------------ 刷怪

  /** Activate before a boss room's initial spawns; null restores ordinary-room behavior. */
  setMinionCap(maxAlive: number | null): void {
    if (maxAlive !== null && (!Number.isInteger(maxAlive) || maxAlive < 1))
      throw new Error('EnemySystem: minion cap must be a positive integer or null')
    this.minionCap = maxAlive
    if (maxAlive !== null) {
      const queued = this.spawns.peek().filter((request) => request.bossStage === undefined && !request.skillCapExempt).length
      this.spawns.limitMinions(acceptedMinionSpawns(queued, this.minionPopulation - queued, maxAlive))
    }
  }

  /** Pending children reserve slots, so the reinforcement timer cannot steal a split's budget. */
  get minionPopulation(): number {
    let count = 0
    for (const { model } of this.byId.values())
      if (model.alive && !this.isBoss(model.id) && !this.skillCapExempt.has(model.id)) count++
    for (const request of this.spawns.peek())
      if (request.bossStage === undefined && !request.skillCapExempt) count++
    const generations = this.bundle.enemies.enemies.splitter.generations
    for (const death of this.pendingDeaths) {
      if (death.reason !== 'split' || this.skillCapExempt.has(death.entry.model.id)) continue
      count += generations[death.entry.model.gen]?.childCount ?? 0
    }
    return count
  }

  /**
   * 把一只怪排进出生队列。**不立刻出生** —— 理由见 `SpawnQueue` 文件头
   * （同帧 8 只怪一起进物理世界 = 那一帧顶到天花板 + 表现层同时开 8 路音）。
   */
  requestSpawn(
    kind: EnemyKind,
    gen: number,
    x: number,
    y: number,
    reason: SpawnReason,
    delayMs = 0,
  ): boolean {
    this.assertWired()
    if (this.minionCap !== null && acceptedMinionSpawns(1, this.minionPopulation, this.minionCap) === 0)
      return false
    const nowMs = this.clock.nowMs
    return this.spawns.push({
      spec: this.specFor(kind, gen),
      x,
      y,
      atMs: nowMs + delayMs,
      enqueuedAtMs: nowMs,
      reason,
    })
  }

  requestBoss(
    stage: number,
    layer: number,
    bossId: string,
    x: number,
    y: number,
    maxHp: number,
    finalBoss = false,
    damageMultiplier = 1,
    eliteBoss = false,
    eliteRadius = 22,
    eliteVisualScale = 0.24,
    speedMultiplier = 1,
  ): boolean {
    const spec = this.specFor('tank', 0)
    const ranged = stage === 3 && !eliteBoss ? this.bundle.enemies.stage2Boss : null
    return this.spawns.push({
      spec: {
        ...spec,
        // 首领用肉盾模板（怪物模板太少），但**不吃穿透** ——
        // 见 `EnemySpec.pierceImmune`。写在这里而不是「出生时推一下」：
        // spec 是整份重写的，回池复用时不会把首领身份留给下一只蘑菇怪。
        pierceImmune: true,
        stats: {
          ...spec.stats,
          maxHp,
          speed: Math.round(
            deriveBossSpeed(
              this.bundle.enemies,
              bossId,
              layer,
              this.diffMods.enemySpeed,
            ) * (Number.isFinite(speedMultiplier) && speedMultiplier > 0 ? speedMultiplier : 1),
          ),
          radius: eliteBoss ? eliteRadius : ranged ? ranged.radius : spec.stats.radius,
        },
      },
      x,
      y,
      bossStage: stage,
      bossId,
      bossLayer: eliteBoss ? undefined : layer,
      finalBoss,
      eliteBoss,
      eliteVisualScale,
      bossDamageMultiplier: damageMultiplier,
      reason: 'wave',
      atMs: this.clock.nowMs,
      enqueuedAtMs: this.clock.nowMs,
    })
  }
  bossStatus(
    stage: number,
  ): { id: number; hp: number; maxHp: number; x: number; y: number } | null {
    for (const [id, bossStage] of this.bossStages) {
      const entry = this.byId.get(id)
      if (bossStage === stage && entry?.model.alive)
        return {
          id,
          hp: entry.model.hp,
          maxHp: entry.model.maxHp,
          x: entry.view.x,
          y: entry.view.y,
        }
    }
    return null
  }
  /** All encountered, living bosses remain visible in the HUD even outside the camera. */
  bossStatuses(): {
    id: number
    stage: number
    bossId?: string
    layer?: number
    finalBoss: boolean
    hp: number
    maxHp: number
  }[] {
    const statuses = []
    for (const [id, stage] of this.bossStages) {
      const model = this.byId.get(id)?.model
      if (!model?.alive || this.eliteBosses.has(id) || this.bossAppearances.get(id)?.hidden) continue
      statuses.push({
        id,
        stage,
        bossId: this.bossIds.get(id),
        layer: this.bossLayers.get(id),
        finalBoss: this.finalBosses.has(id),
        hp: model.hp,
        maxHp: model.maxHp,
      })
    }
    return statuses
  }
  /** Stable public snapshots; consumers never hold pooled EnemyModel references. */
  weaponTarget(id: number): { id: number; x: number; y: number; radius: number } | null {
    const e = this.byId.get(id)
    if (!e?.model.alive || !e.view.body.enable || this.bossAppearances.get(id)?.hidden) return null
    const radius = e.view.body.halfWidth *
      (this.isBoss(id) && !this.eliteBosses.has(id) || this.cloneBossStages.has(id)
        ? this.bossPresentation?.bossHitRadiusMultiplier ?? 1
        : 1)
    return { id, x: e.view.body.center.x, y: e.view.body.center.y, radius }
  }

  skillUnits(): EnemySkillUnit[] {
    if (this.disposed) return []
    const result: EnemySkillUnit[] = []
    for (const { model, view } of this.byId.values()) {
      // Phaser destroys display bodies before user SHUTDOWN listeners execute.
      if (!model.alive || model.hp <= 0 || !view.body) continue
      result.push({ id: model.id, x: view.body.center.x, y: view.body.center.y,
        hp: model.hp, maxHp: model.maxHp, kind: model.enemyKind, gen: model.gen,
        bossStage: this.bossStages.get(model.id),
        cloneBossStage: this.cloneBossStages.get(model.id),
        radius: view.body.halfWidth,
        vx: view.body.velocity.x, vy: view.body.velocity.y })
    }
    return result
  }

  /** Host-authoritative presentation snapshots for coop (plain objects, no pooled refs). */
  coopSnapshots(): EnemySnap[] {
    if (this.disposed) return []
    const snaps: EnemySnap[] = []
    for (const [id, entry] of this.byId) {
      const model = entry.model
      const view = entry.view
      if (!model.alive || !view.body || this.bossAppearances.get(id)?.hidden === true) continue
      const frame = Number(view.frame?.name)
      const snap: EnemySnap = {
        id: model.id,
        kind: model.enemyKind,
        x: view.x,
        y: view.y,
        hp: model.hp,
        maxHp: model.maxHp,
        gen: model.gen,
        state: model.state,
        vx: view.body.velocity.x,
        vy: view.body.velocity.y,
        flipX: view.flipX,
        texture: view.texture.key,
        frame: Number.isFinite(frame) ? frame : 0,
        scale: view.visualScale,
        radius: model.stats.radius,
      }
      const bossStage =
        this.bossAppearances.get(id)?.skinBossStage ??
        this.cloneBossStages.get(id) ??
        this.bossStages.get(id)
      const boss =
        bossStage !== undefined ||
        this.bossIds.has(id) ||
        this.bossLayers.has(id) ||
        this.finalBosses.has(id) ||
        this.eliteBosses.has(id)
      if (boss) {
        snap.bossStage = bossStage
        snap.bossId = this.bossIds.get(id)
        snap.bossLayer = this.bossLayers.get(id)
        snap.finalBoss = this.finalBosses.has(id)
        snap.elite = this.eliteBosses.has(id)
      }
      snaps.push(snap)
    }
    return snaps
  }

  /**
   * Guest-side contact damage against host-authoritative enemies.
   * Mirrors the host's per-tick contact rule and reach slop (`touchContact`).
   */
  coopContactDamageAt(x: number, y: number, radius: number): number {
    if (this.disposed) return 0
    let total = 0
    for (const [id, entry] of this.byId) {
      const model = entry.model
      const body = entry.view.body
      if (!model.alive || !body || !body.enable || this.bossAppearances.get(id)?.hidden === true) continue
      const center = body.center
      const dx = x - center.x
      const dy = y - center.y
      const reach = model.stats.radius + radius + 1
      if (dx * dx + dy * dy > reach * reach) continue
      total += this.contactDamagePerTick(model)
    }
    return total
  }

  setUnitPosition(id: number, x: number, y: number): boolean {
    const entry = this.byId.get(id)
    if (this.disposed || !entry?.model.alive || !entry.view.body || !Number.isFinite(x) || !Number.isFinite(y)) return false
    // The skill adapter already checks walls or chooses a teleport landing point. Running
    // navigation fallback here again would replace short moves with jumps to distant cells.
    const position = { x, y }
    entry.view.setPosition(position.x, position.y)
    entry.view.body.reset(position.x, position.y)
    this.syncPlacedBody(entry)
    entry.model.dashLastX = entry.view.body.center.x
    entry.model.dashLastY = entry.view.body.center.y
    entry.model.spinX = entry.view.body.center.x
    entry.model.spinY = entry.view.body.center.y
    this.vortex.moveOwner(id, entry.model.spinX, entry.model.spinY)
    this.patrolOrigins.set(id, { x: entry.model.spinX, y: entry.model.spinY })
    return true
  }

  setUnitHp(id: number, hp: number): boolean {
    return this.byId.get(id)?.model.setHealthFromSkill(hp, this.clock.nowMs, this.clock.frameId) ?? false
  }

  setUnitSpeedBoost(id: number, multiplier: number, untilMs: number): boolean {
    const entry = this.byId.get(id)
    if (this.disposed || !entry?.model.alive || !entry.view.body || !Number.isFinite(multiplier) || multiplier <= 0 || !Number.isFinite(untilMs)) return false
    entry.model.skillSpeedMultiplier = multiplier
    entry.model.skillSpeedUntilMs = untilMs
    entry.view.body.setMaxVelocity(Math.max(entry.model.stats.speed * 3, entry.model.stats.speed * multiplier))
    return true
  }

  setUnitRally(id: number, untilMs: number): boolean {
    const model = this.byId.get(id)?.model
    if (!model?.alive || !Number.isFinite(untilMs)) return false
    model.skillRallyUntilMs = untilMs
    this.nextAiAt.set(model, 0)
    return true
  }

  setBossInvulnerable(id: number, untilMs: number): boolean {
    const model = this.byId.get(id)?.model
    if (!model?.alive || !this.isBoss(id) || !Number.isFinite(untilMs)) return false
    model.skillInvulnerableUntilMs = untilMs
    return true
  }

  setBossControlled(id: number, untilMs: number): boolean {
    const entry = this.byId.get(id)
    if (this.disposed || !entry?.model.alive || !entry.view.body || !this.isBoss(id) || !Number.isFinite(untilMs)) return false
    entry.model.skillControlledUntilMs = untilMs
    this.stopSkillUnit(entry)
    return true
  }

  setBossManualAttacks(id: number, manual: boolean): boolean {
    const entry = this.byId.get(id)
    if (!entry?.model.alive || !this.isBoss(id)) return false
    entry.model.skillManualAttacks = manual
    entry.model.setState('chase', this.clock.nowMs)
    this.nextAiAt.set(entry.model, 0)
    return true
  }

  setUnitStunned(id: number, untilMs: number): boolean {
    const entry = this.byId.get(id)
    if (this.disposed || !entry?.model.alive || !entry.view.body || !Number.isFinite(untilMs)) return false
    entry.model.skillStunnedUntilMs = untilMs
    this.stopSkillUnit(entry)
    return true
  }

  setUnitAnimationPaused(id: number, paused: boolean): boolean {
    const model = this.byId.get(id)?.model
    if (!model?.alive) return false
    model.skillAnimationPaused = paused
    return true
  }

  setUnitLaugh(id: number, untilMs: number): boolean {
    const model = this.byId.get(id)?.model
    if (!model?.alive || !Number.isFinite(untilMs)) return false
    model.skillLaughUntilMs = untilMs
    return true
  }

  setBossSkillAnimation(id: number, untilMs: number): boolean {
    const model = this.byId.get(id)?.model
    if (!model?.alive || !Number.isFinite(untilMs)) return false
    model.skillAnimationUntilMs = untilMs
    return true
  }

  /** A different animation sheet must not shift the body's center or change its solid radius. */
  setPresentationTexture(id: number, key: string, frame?: number): void {
    const entry = this.byId.get(id)
    if (this.disposed || !entry?.model.alive || !entry.view.body) return
    const center = { x: entry.view.body.center.x, y: entry.view.body.center.y }
    const radius = entry.view.body.halfWidth
    const velocity = { x: entry.view.body.velocity.x, y: entry.view.body.velocity.y }
    entry.view.setTexture(textureKeyFor(this.scene, key), frame)
    entry.view.setPosition(center.x, center.y)
    entry.view.body.reset(center.x, center.y)
    this.restoreBodyRadius(entry, radius)
    entry.view.body.setVelocity(velocity.x, velocity.y)
  }

  private stopSkillUnit(entry: Entry): void {
    if (this.grab?.entry === entry) this.endGrab()
    this.stopAnimalAttack(entry.model)
    entry.model.setState('chase', this.clock.nowMs)
    entry.model.velIntent.x = entry.model.velIntent.y = 0
    entry.view.body.stop()
    this.nextAiAt.set(entry.model, 0)
  }

  bossAppearance(id: number): Readonly<BossAppearance> | undefined { return this.bossAppearances.get(id) }
  bossSkinStage(id: number): number | undefined {
    return this.bossAppearances.get(id)?.skinBossStage ?? this.cloneBossStages.get(id) ?? this.bossStages.get(id)
  }

  setBossAppearance(id: number, appearance: BossAppearance): boolean {
    const entry = this.byId.get(id)
    if (this.disposed || !entry?.model.alive || !entry.view.body || (!this.isBoss(id) && !this.cloneBossStages.has(id))) return false
    const stage = appearance.skinBossStage ?? this.cloneBossStages.get(id) ?? this.bossStages.get(id)!
    const textureKey = appearance.playerTextureKey ?? bossArt(stage).key
    const radius = entry.view.body.halfWidth
    const position = { x: entry.view.body.center.x, y: entry.view.body.center.y }
    const visualScale = appearance.visualScale ?? this.defaultBossVisualScale(this.bossStages.get(id) ?? this.cloneBossStages.get(id)!)
    if (!Number.isFinite(visualScale) || visualScale <= 0) return false
    this.bossAppearances.set(id, { ...appearance })
    entry.model.skillStationary = appearance.stationary ?? false
    entry.view.spawnAt({ ...position, textureKey, visualScale, collideWorldBounds: this.nav !== null })
    // Monochrome frames are derived at runtime from a manifest-backed player sheet.
    if (appearance.playerTextureKey && this.scene.textures.exists(appearance.playerTextureKey)) {
      const playerTexture = this.scene.textures.get(appearance.playerTextureKey)
      entry.view.setTexture(appearance.playerTextureKey, playerTexture.has('0') ? 0 : undefined)
    }
    this.restoreBodyRadius(entry, radius)
    entry.view.setVisible(!appearance.hidden).clearTint().setTint(appearance.black ? 0x333333 : 0xffffff)
    return true
  }

  private defaultBossVisualScale(stage: number): number {
    return bossArt(stage).scale
  }

  private restoreBodyRadius(entry: Entry, radius: number): void {
    const local = radius / entry.view.scaleX
    entry.view.body.setCircle(local, entry.view.frame.realWidth / 2 - local, entry.view.frame.realHeight / 2 - local)
    this.syncPlacedBody(entry)
  }

  /** Arcade reset uses the sprite corner; the circle offset must share the same frame baseline. */
  private syncPlacedBody(entry: Entry): void {
    const body = entry.view.body
    body.updateFromGameObject()
    body.prev.copy(body.position)
    body.prevFrame.copy(body.position)
    // Phaser 3.90 keeps this reset baseline at runtime but omits it from its public types.
    const autoFrame = (body as Phaser.Physics.Arcade.Body & { autoFrame: Phaser.Math.Vector2 }).autoFrame
    autoFrame.copy(body.position)
  }

  clearBossShots(): void {
    this.radialShots.clear()
  }

  fireBossVolley(id: number, volley: BossVolley): number {
    const entry = this.byId.get(id)
    if (this.disposed || !entry?.model.alive || !entry.view.body || (!this.isBoss(id) && !this.cloneBossStages.has(id))) return 0
    const center = entry.view.body.center
    return this.radialShots.emitCustom(id, center.x, center.y, this.clock.nowMs, volley)
  }

  summonSkillEnemy(kind: EnemyKind, gen: number, x: number, y: number): number | null {
    this.assertWired()
    const nowMs = this.clock.nowMs
    return this.spawnRequest({ spec: this.specFor(kind, gen), x, y, skillCapExempt: true,
      reason: 'wave', atMs: nowMs, enqueuedAtMs: nowMs }, nowMs, false, { x, y })
  }

  spawnBossClone(ownerId: number, x: number, y: number, hp: number): number | null {
    const owner = this.byId.get(ownerId)
    const stage = this.bossStages.get(ownerId)
    if (this.disposed || !owner?.model.alive || !owner.view.body || stage === undefined || !Number.isFinite(hp) || hp <= 0) return null
    const base = this.specFor('tank', 0)
    const nowMs = this.clock.nowMs
    const id = this.spawnRequest({ spec: { ...base, pierceImmune: true,
      stats: { ...owner.model.stats, maxHp: hp } }, x, y, skillCapExempt: true,
      cloneBossStage: stage, reason: 'wave', atMs: nowMs, enqueuedAtMs: nowMs }, nowMs, false, { x, y })
    if (id === null) return null
    this.setBossAppearance(id, { ...this.bossAppearances.get(ownerId), hidden: false, stationary: false })
    const clone = this.byId.get(id)
    if (clone) this.restoreBodyRadius(clone, owner.view.body.halfWidth)
    return id
  }

  despawnSkillUnit(id: number): void {
    const entry = this.byId.get(id)
    if (this.disposed || !entry || !entry.view.body) return
    if (this.grab?.entry === entry) this.endGrab()
    for (let i = this.pendingDeaths.length - 1; i >= 0; i--)
      if (this.pendingDeaths[i]?.entry === entry) this.pendingDeaths.splice(i, 1)
    this.pool.release(entry)
  }

  transformMinions(kind: EnemyKind): number {
    let count = 0
    const nowMs = this.clock.nowMs
    for (const entry of [...this.byId.values()]) {
      const model = entry.model
      if (!model.alive || model.hp <= 0 || this.isBoss(model.id)) continue
      const spec = this.specFor(kind, 0)
      const request: SpawnRequest = { spec, x: entry.view.body.center.x, y: entry.view.body.center.y,
        skillCapExempt: this.skillCapExempt.has(model.id),
        initialHpRatio: transformedHealth(model.hp, model.maxHp, spec.stats.maxHp) / spec.stats.maxHp,
        reason: 'wave', atMs: nowMs, enqueuedAtMs: nowMs }
      if (!this.spawns.push(request)) continue
      this.despawnSkillUnit(model.id)
      count++
    }
    return count
  }
  weaponTargets(): { id: number; x: number; y: number; radius: number }[] {
    const result: { id: number; x: number; y: number; radius: number }[] = []
    for (const id of this.byId.keys()) {
      const target = this.weaponTarget(id)
      if (target) result.push(target)
    }
    return result
  }
  weaponHit(id: number, sourceId: number, amount: number, tick: number | null): HitResult {
    const e = this.byId.get(id)
    if (!e?.model.alive || this.bossAppearances.get(id)?.hidden) return { applied: 0, killed: false, consumed: false }
    // Fixed weapon damage follows the existing heavy-cannon rule, while still using takeHit.
    const multiplier = e.model.state === 'recover' ? e.model.vulnerableMult : 1
    return e.model.takeHit({
      sourceId,
      hitKey: 'weapon:' + sourceId + ':' + (tick ?? 'impact'),
      sourceKind: 'aoe',
      mode: tick === null ? 'instant' : 'tick',
      amount: amount / multiplier,
      nowMs: this.clock.nowMs,
      frameId: this.clock.frameId,
    })
  }

  /** Hazard identity owns deduplication: overlapping acid pools are independent sources. */
  skillDamage(id: number, amount: number, sourceId: number, hitKey: string): HitResult {
    const model = this.byId.get(id)?.model
    if (this.disposed || !model?.alive || this.bossAppearances.get(id)?.hidden)
      return { applied: 0, killed: false, consumed: false }
    return model.takeHit({ sourceId, hitKey, sourceKind: 'aoe', mode: 'instant', amount,
      nowMs: this.clock.nowMs, frameId: this.clock.frameId })
  }
  weaponSlow(id: number, multiplier: number, untilMs: number): void {
    const e = this.byId.get(id)
    if (!e?.model.alive) return
    e.model.weaponSlowMultiplier = multiplier
    e.model.weaponSlowUntilMs = untilMs
  }

  /**
   * 玩家武器的击退。**不直接写 body 速度**：`applyVelocityIntent()` 每步都会覆盖它。
   * 冲量存进 model，物理步里和 `velIntent` 合流后按剩余时间线性衰减。
   */
  applyKnockback(id: number, vx: number, vy: number, durationMs: number): void {
    const model = this.byId.get(id)?.model
    if (!model?.alive || !Number.isFinite(vx) || !Number.isFinite(vy)) return
    if (!Number.isFinite(durationMs) || durationMs <= 0) return
    const nowMs = this.clock.nowMs
    model.knockbackVx = vx
    model.knockbackVy = vy
    model.knockbackStartedMs = nowMs
    model.knockbackUntilMs = nowMs + durationMs
  }

  /**
   * 近战消弹：把扇形范围内的敌方弹丸直接关掉（不改变阵营，只销毁）。
   * 返回值用于表现层反馈（命中几发）。
   */
  destroyShotsInArc(
    x: number,
    y: number,
    range: number,
    angle: number,
    arcRad: number,
  ): number {
    const half = Math.max(0, arcRad) / 2
    const cosHalf = Math.cos(half)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    let destroyed = 0
    for (const shot of this.radialShots.shots) {
      if (!shot.active || !shot.clearable) continue
      const dx = shot.x - x
      const dy = shot.y - y
      const distance = Math.hypot(dx, dy)
      if (distance > range + shot.radius) continue
      if (distance > 1e-6 && (dx * cos + dy * sin) / distance < cosHalf) continue
      shot.active = false
      destroyed++
    }
    return destroyed
  }

  /** Pulse shot has one exact impact, without armor tick damage or vulnerability amplification. */
  pulseContact(sourceId: number, enemy: Phaser.GameObjects.GameObject, amount: number): HitResult {
    const model = (enemy as EnemyActor).model as EnemyModel | undefined
    if (!model || !model.alive || !this.byId.has(model.id))
      return { applied: 0, killed: false, consumed: true }
    if (this.bossAppearances.get(model.id)?.hidden) return { applied: 0, killed: false, consumed: false }
    const multiplier = model.state === 'recover' ? model.vulnerableMult : 1
    const result = model.takeHit({
      sourceId,
      hitKey: 'pulse:' + sourceId,
      sourceKind: 'bullet',
      mode: 'instant',
      amount: amount / multiplier,
      nowMs: this.clock.nowMs,
      frameId: this.clock.frameId,
    })
    return { ...result, consumed: true }
  }

  /** 测试场 / 调试用：立刻就要（仍然受单帧限额与软/硬上限约束）。 */
  spawnNow(kind: EnemyKind, gen: number, x: number, y: number): boolean {
    return this.requestSpawn(kind, gen, x, y, 'debug')
  }

  /**
   * **三种模板的公共取值入口。**
   *
   * 谁要读「这个 kind 的某条数值」都走这里，别在别处再写一遍
   * `kind === 'tank' ? A : B` —— 那种写法在加第三种模板时**不报错**，
   * 只会让新怪静默继承分裂怪的那份数值（aggro 半径、接触伤害、贴图……）。
   *
   * `default` 里那句 `const never: never = kind` 是刻意的：将来再加模板时，
   * **这里会当场编译不过**，而不是安静地走错分支。
   */
  private defFor(kind: EnemyKind): EnemyDef {
    switch (kind) {
      case 'splitter':
        return this.bundle.enemies.enemies.splitter
      case 'tank':
        return this.bundle.enemies.enemies.tank
      case 'grabber':
        return this.bundle.enemies.enemies.grabber
      case 'sprayer':
        return this.bundle.enemies.enemies.sprayer
      case 'muscovy':
        return this.bundle.enemies.enemies.muscovy
      case 'nightmare_cat':
        return this.bundle.enemies.enemies.nightmare_cat
      default: {
        const never: never = kind
        throw new Error(`未处理的敌人模板：${String(never)}`)
      }
    }
  }

  /**
   * 数值**直接挂在 def 上**的那两个模板（肉盾、抓取怪）。
   *
   * 分裂怪不在这里：它的 `textureKey` / `visualScale` / 接触伤害是**每一代各一份**
   * （`generations[]`），拿不到一个平坦值 —— 所以它的那几处永远走「按代际」的支路。
   * 这个类型收窄不是洁癖：它让「以后再加模板时忘了补支路」变成编译错误。
   */
  private unitDefFor(kind: Exclude<EnemyKind, 'splitter'>): TankDef | GrabberDef | SprayerDef | MuscovyDef | NightmareCatDef {
    return this.bundle.enemies.enemies[kind]
  }

  /** **配置 → 模型参数的唯一入口。** 派生结果按 (代际, 难度) 缓存。 */
  specFor(kind: EnemyKind, gen: number): EnemySpec {
    switch (kind) {
      case 'splitter': {
        const def = this.bundle.enemies.enemies.splitter
        const gens = def.generations
        const g = gens[gen] ?? gens[gens.length - 1]!
        return specFromSplitter(this.derivedGen(g), def)
      }
      case 'tank': {
        const def = this.bundle.enemies.enemies.tank
        return specFromTank(this.derivedTank(def), def)
      }
      case 'grabber': {
        const def = this.bundle.enemies.enemies.grabber
        return specFromGrabber(this.derivedGrabber(def), def)
      }
      case 'sprayer':
        return specFromSprayer(
          this.bundle.enemies.enemies.sprayer,
          this.diffMods,
          this.bundle.balance,
        )
      case 'muscovy':
      case 'nightmare_cat':
        return specFromCampusAnimal(this.bundle.enemies.enemies[kind], this.diffMods, this.bundle.balance)
      default: {
        const never: never = kind
        throw new Error(`未处理的敌人模板：${String(never)}`)
      }
    }
  }

  private derivedGen(g: SplitterGenerationDef): DerivedSplitterGeneration {
    let hit = this.splitterCache.get(g.gen)
    if (!hit) {
      hit = deriveSplitterGeneration(g, this.diffMods, this.bundle.balance)
      this.splitterCache.set(g.gen, hit)
    }
    return hit
  }

  private derivedTank(def: TankDef): DerivedTank {
    if (!this.tankCache) this.tankCache = deriveTank(def, this.diffMods, this.bundle.balance)
    return this.tankCache
  }

  private derivedGrabber(def: GrabberDef): DerivedGrabber {
    if (!this.grabberCache) {
      this.grabberCache = deriveGrabber(def, this.diffMods, this.bundle.balance)
    }
    return this.grabberCache
  }

  /** 每发子弹打在肉盾身上的穿透 tick 伤害。D1 从这取，别在武器代码里写死 */
  get tankPierceTickDamage(): number {
    return this.derivedTank(this.bundle.enemies.enemies.tank).pierceTickDamage
  }

  private drainSpawns(nowMs: number): void {
    const result = this.spawns.drain(nowMs, this.pool.live)
    for (const request of result.spawned) this.spawnRequest(request, nowMs)
  }

  private spawnRequest(req: SpawnRequest, nowMs: number, deferIfFull = true,
    skillPosition?: { x: number; y: number }): number | null {
    if (this.minionCap !== null && req.bossStage === undefined && !req.skillCapExempt) {
      let liveMinions = 0
      for (const { model } of this.byId.values())
        if (model.alive && !this.isBoss(model.id) && !this.skillCapExempt.has(model.id)) liveMinions++
      if (acceptedMinionSpawns(1, liveMinions, this.minionCap) === 0) return null
    }
    const entry = this.pool.acquire(req.spec, nowMs)

    if (!entry) {
      // 池满了。**留在队列里等**，不是丢掉 —— 丢掉一只分裂怪的孩子，
      // 玩家看到的就是「打爆了但什么都没出来」，整个割草爽感的机制就没了。
      //
      // ⚠️ `enqueuedAtMs` 必须保留原值（不能写 nowMs）：写 nowMs 等于「刚刚入队」，
      // 积压兜底会永远判不出来，队列会一直涨。只有 `atMs` 该被推后。
      if (deferIfFull) this.spawns.push({
        ...req,
        atMs: nowMs + this.bundle.balance.spawn.overflowStaggerMs,
      })
      return null
    }

    const model = entry.model
    // Skill positions were validated inside the sealed boss room by the adapter. A second
    // whole-floor navigation fallback could relocate a clone or summon across a wall.
    const position = skillPosition ?? this.safeSpawn?.(req.x, req.y, model.stats.radius) ?? req
    const portrait = req.bossStage === undefined ? null : bossArt(req.bossStage)
    const elite = req.eliteBoss === true
    const baseVisualScale = portrait
      ? portrait.scale * (elite ? (req.eliteVisualScale ?? 0.24) : 1)
      : req.bossStage === 3
        ? this.bundle.enemies.stage2Boss.visualScale
        : this.visualScaleFor(model.enemyKind, model.gen)
    entry.view.spawnAt({
      x: position.x,
      y: position.y,
      collideWorldBounds: this.nav !== null,
      textureKey: portrait?.key ?? this.textureKeyFor(model.enemyKind, model.gen),
      visualScale: baseVisualScale,
      // 速度上限：Arcade 默认 maxVelocity 是 (10000,10000)，分离力 + 击退叠起来
      // 能把怪甩出房间。这只是兜底，不参与正常移动。
      speedCap: model.enemyKind === 'muscovy'
        ? Math.max(model.stats.speed * 3, this.bundle.enemies.enemies.muscovy.charge.dashSpeed)
        : model.stats.speed * 3,
    })
    if (portrait) this.restoreBodyRadius(entry, model.stats.radius)
    this.syncPlacedBody(entry)
    // Bosses and textbooks share pool buckets. Never carry a boss tint into a normal enemy.
    entry.view.clearTint().setTint(portrait?.tint ?? 0xffffff)
    entry.view.body.setImmovable(false)
    entry.view.body.pushable = true

    this.byId.set(model.id, entry)
    if (req.bossStage !== undefined) this.bossStages.set(model.id, req.bossStage)
    if (req.bossId !== undefined) this.bossIds.set(model.id, req.bossId)
    if (req.bossLayer !== undefined) this.bossLayers.set(model.id, req.bossLayer)
    if (req.finalBoss) this.finalBosses.add(model.id)
    if (req.eliteBoss) this.eliteBosses.add(model.id)
    if (req.bossStage !== undefined)
      this.bossDamageMultipliers.set(model.id, req.bossDamageMultiplier ?? 1)
    if (req.skillCapExempt) this.skillCapExempt.add(model.id)
    if (req.cloneBossStage !== undefined) this.cloneBossStages.set(model.id, req.cloneBossStage)
    this.patrolOrigins.set(model.id, { x: position.x, y: position.y })
    model.sink = this
    this.brains.set(model, this.makeBrain(model))
    this.nextAiAt.set(model, 0) // 出生的下一帧立刻跑一次 AI，别等满一个降频周期
    this.snaps.set(model, { ...this.blank })

    if (req.initialHpRatio !== undefined)
      model.setHealthFromSkill(model.maxHp * req.initialHpRatio, nowMs, this.clock.frameId)
    this.bus.emit('entity_spawned', this.presenceEvent(model, position.x, position.y))
    return model.id
  }

  /** 出生与首次遭遇共用的负载；首领身份全部从运行时映射读，避免两处各写一遍。 */
  private presenceEvent(model: EnemyModel, x: number, y: number): EnemyPresenceEvent {
    return {
      bossStage: this.bossStages.get(model.id),
      bossId: this.bossIds.get(model.id),
      bossLayer: this.bossLayers.get(model.id),
      finalBoss: this.finalBosses.has(model.id),
      id: model.id,
      kind: 'enemy',
      enemyKind: model.enemyKind,
      gen: model.gen,
      x,
      y,
    }
  }

  /** 贴图 key。**分裂怪按代际**（每一代是一张图），其余按模板。 */
  private textureKeyFor(kind: EnemyKind, gen: number): string {
    if (kind === 'splitter') {
      const gens = this.bundle.enemies.enemies.splitter.generations
      return (gens[gen] ?? gens[gens.length - 1]!).textureKey
    }
    return this.unitDefFor(kind).textureKey
  }

  private visualScaleFor(kind: EnemyKind, gen: number): number {
    if (kind === 'splitter') {
      const gens = this.bundle.enemies.enemies.splitter.generations
      return (gens[gen] ?? gens[gens.length - 1]!).visualScale
    }
    return this.unitDefFor(kind).visualScale
  }

  /**
   * 造表现对象。**只在池子新建槽位时调一次**，所以这是唯一的 `group.add` 时机。
   *
   * ⚠️ 为什么不能每次出生都 `group.add()` 一次：
   * Arcade Group 的 `createCallbackHandler`（`PhysicsGroup.js`，已核实）会把
   * `this.defaults` 里每一项往 body 上打一遍 —— 其中包含
   * `setMaxVelocityX(10000)` / `setMaxVelocityY(10000)` / `setEnable(true)`。
   * 前者会**静默抹掉 `spawnAt()` 设的速度上限**（表现是偶发的「怪被甩出房间」，
   * 只在分离力叠满时出现）；后者会让一具停放中的尸体**重新变成可命中的目标**
   * （表现是「子弹打在空气上消失了」）。两个都不报错。
   */
  private createActor(model: EnemyModel): EnemyActor {
    const actor = new Actor<EnemyState>(this.scene, model)
    this.group.add(actor)
    // 上面那句 add 把 body.enable 打开了，但它并不在 world.bodies 里 ——
    // 撤销掉，让「刚造好的槽位」和「停放中的槽位」是同一种状态。
    // （`spawnAt()` 会自己在 `_parked` 分支里 world.add 回来。）
    this.scene.physics.world.disableBody(actor.body)
    return actor
  }

  private makeBrain(model: EnemyModel): Brain {
    if (this.cloneBossStages.has(model.id)) {
      const ai = this.bundle.enemies.enemies.tank.ai
      return makeSplitterBrain(model, { sepStrength: ai.separationStrength, sepPad: ai.separationPad })
    }
    if (this.eliteBosses.has(model.id)) {
      const t = this.bundle.enemies.enemies.tank
      // Elite bosses keep chase movement and barrages, but no slam/skill. A zero
      // slam range makes the tank brain a pure chaser.
      return makeTankBrain(model, {
        sepStrength: t.ai.separationStrength,
        sepPad: t.ai.separationPad,
        slamRange: 0,
        slamWindupMs: t.slam.windupMs,
        slamCooldownMs: t.slam.cooldownMs,
        slamRecoverMs: t.slam.recoverMs,
        slamDamage: 0,
        slamRadius: 0,
        slamKnockback: 0,
        slamHitstopMs: 0,
        unstuckMs: t.antiPin.unstuckMs,
        stuckSpeedThreshold: t.antiPin.stuckSpeedThreshold,
        lateralEscapeMs: t.antiPin.lateralEscapeMs,
        lateralSpeedMult: t.antiPin.lateralSpeedMult,
        staggerMs: t.hitSlow.staggerMs,
        staggerSpeedMult: t.hitSlow.staggerSpeedMult,
        staggerCooldownMs: t.hitSlow.staggerCooldownMs,
      })
    }
    if (model.enemyKind === 'muscovy') return makeMuscovyBrain(model, this.bundle.enemies.enemies.muscovy)
    if (model.enemyKind === 'nightmare_cat') return makeVortexCatBrain(model, this.bundle.enemies.enemies.nightmare_cat)
    if (model.enemyKind === 'sprayer')
      return makeSprayerBrain(model, this.bundle.enemies.enemies.sprayer)
    if (this.isStage2Boss(model.id)) {
      const cfg = this.bundle.enemies.stage2Boss
      return makeRadialBossBrain(
        model,
        cfg,
        Math.round(
          cfg.projectile.damage * this.diffMods.enemyDamage *
            (this.bossDamageMultipliers.get(model.id) ?? 1),
        ),
      )
    }
    const def = this.bundle.enemies.enemies
    if (model.enemyKind === 'grabber') {
      const g = def.grabber
      return makeGrabberBrain(model, {
        sepStrength: g.ai.separationStrength,
        sepPad: g.ai.separationPad,
        grabRange: g.grab.range,
        telegraphMs: g.grab.telegraphMs,
        cooldownMs: g.grab.cooldownMs,
        releaseRangeMult: g.grab.releaseRangeMult,
        // 同类冷却是**所有 grabber 共享**的，所以读系统上那一个字段，不是这只怪自己的
        sameTypeReadyAtMs: () => this.grabberReadyAtMs,
      })
    }
    if (model.enemyKind === 'tank') {
      const t = def.tank
      return makeTankBrain(model, {
        sepStrength: t.ai.separationStrength,
        sepPad: t.ai.separationPad,
        slamRange: t.slam.range,
        slamWindupMs: t.slam.windupMs,
        slamCooldownMs: t.slam.cooldownMs,
        slamRecoverMs: t.slam.recoverMs,
        slamDamage: Math.round(
          t.slam.damage * this.diffMods.enemyDamage *
            (this.bossDamageMultipliers.get(model.id) ?? 1),
        ),
        slamRadius: t.slam.radius,
        slamKnockback: t.slam.knockback,
        slamHitstopMs: t.slam.hitstopMs,
        unstuckMs: t.antiPin.unstuckMs,
        stuckSpeedThreshold: t.antiPin.stuckSpeedThreshold,
        lateralEscapeMs: t.antiPin.lateralEscapeMs,
        lateralSpeedMult: t.antiPin.lateralSpeedMult,
        staggerMs: t.hitSlow.staggerMs,
        staggerSpeedMult: t.hitSlow.staggerSpeedMult,
        staggerCooldownMs: t.hitSlow.staggerCooldownMs,
      })
    }
    return makeSplitterBrain(model, {
      sepStrength: def.splitter.ai.separationStrength,
      sepPad: def.splitter.ai.separationPad,
    })
  }

  // ------------------------------------------------------------ 死亡与分裂链

  /**
   * 到点的尸体：该分裂的分裂，该回收的回收。
   *
   * **顺序是有讲究的**：先取坐标 → 算孩子的出生位 → `pool.release()` → 入队。
   * 反过来的话（先 release 再算）会拿到一份 `park()` 过的对象：
   * `byId` 里的映射已被清掉，而 `planSplitChildren` 要用死者**当前的坐标** ——
   * 那坐标在 `park()` 之后读到的就是停放前的旧值或者别的什么，反正不是「死在哪」。
   */
  private reapDead(nowMs: number): void {
    for (let i = this.pendingDeaths.length - 1; i >= 0; i--) {
      const pd = this.pendingDeaths[i]!
      if (nowMs < pd.atMs) continue
      this.pendingDeaths.splice(i, 1)

      const { entry } = pd
      if (!this.byId.has(entry.model.id)) {
        // 已经被 shutdown / 清场回收了。静默跳过 —— 这时候再 release 一次
        // 会抛「重复释放」，而那是我们自己的清场路径，不是 bug。
        continue
      }

      const x = entry.view.x
      const y = entry.view.y
      const parentId = entry.model.id
      const parentGen = entry.model.gen

      const allPlans = pd.reason === 'split' ? this.planChildren(parentGen, x, y, pd.baseAngleRad) : []
      const capExempt = this.skillCapExempt.has(entry.model.id)
      const plans = this.minionCap === null || capExempt
        ? allPlans
        : allPlans.slice(0, acceptedMinionSpawns(allPlans.length, this.minionPopulation, this.minionCap))

      this.pool.release(entry) // 内部一定会调 ledger.releaseTarget

      for (let k = 0; k < plans.length; k++) {
        const p = plans[k]!
        if (capExempt) this.spawns.push({
          spec: this.specFor('splitter', pd.childGen), x: p.x, y: p.y,
          reason: 'split', atMs: nowMs + p.delayMs, enqueuedAtMs: nowMs, skillCapExempt: true,
        })
        else this.requestSpawn('splitter', pd.childGen, p.x, p.y, 'split', p.delayMs)
      }

      if (plans.length > 0) {
        // `children` 填不满：具体 id 要等它们真的出生才知道。
        // 表现层要配对父子，请用 `entity_spawned` 的 (gen, 时间) 对齐 ——
        // 在这里编 id 会编出一个永远不存在的实体。
        this.bus.emit('enemy_split', {
          parentId,
          children: [],
          parentGen,
          childGen: pd.childGen,
        })
      }
    }
  }

  private planChildren(gen: number, x: number, y: number, baseAngleRad: number) {
    const gens = this.bundle.enemies.enemies.splitter.generations
    const def = gens[gen] ?? gens[gens.length - 1]!
    return planSplitChildren({
      parentX: x,
      parentY: y,
      fanAngleDeg: def.fanAngleDeg,
      spawnRadius: def.spawnRadius,
      childCount: def.childCount,
      spawnStaggerMs: def.spawnStaggerMs,
      baseAngleRad,
    })
  }

  // ------------------------------------------------------------ ActorEventSink

  onDamaged(info: DamageEventInfo): void {
    if (!this.byId.has(info.targetId)) return
    this.bus.emit('entity_damaged', {
      targetId: info.targetId,
      targetKind: 'enemy',
      amount: info.amount,
      hpAfter: info.hpAfter,
      sourceId: info.sourceId,
      sourceKind: info.sourceKind,
      mode: info.mode,
      // 逐条发，不在这里攒批。聚合是**表现**的事（飘字合并、音效限频），
      // 归 `presentation/JuiceDirector`；模型层一旦开始攒批，
      // 任何直接订阅总线的调试工具看到的就是「伤害怎么晚了一截」。
      batched: false,
      tickCount: 1,
      frameId: info.frameId,
    })
  }

  /**
   * 死亡。**分裂链在这里启动**，不在 `EnemyModel` 里 ——
   * 模型只负责「我死了」（`alive = false`），什么时候分裂、裂几只、往哪裂
   * 全是系统的事（`EnemyModel.test.ts` 有断言锁着这条分工）。
   *
   * 尸体**还占着池槽位**直到 `splitDelayMs` 走完（见 `reapDead`）：
   * 玩家看到的是「尸体停一下 → 炸开」，而不是「原地消失 → 那边凭空冒出一堆」。
   */
  onKilled(info: KillEventInfo): void {
    const entry = this.byId.get(info.targetId)
    if (!entry) return
    this.radialShots.removeOwner(info.targetId)

    const model = entry.model
    this.stopAnimalAttack(model)
    const nowMs = this.clock.nowMs
    const x = entry.view.body.center.x
    const y = entry.view.body.center.y

    this.bus.emit('entity_killed', {
      bossStage: this.bossStages.get(model.id),
      bossId: this.bossIds.get(model.id),
      bossLayer: this.bossLayers.get(model.id),
      finalBoss: this.finalBosses.has(model.id),
      id: model.id,
      kind: 'enemy',
      enemyKind: model.enemyKind,
      gen: model.gen,
      x,
      y,
      sourceId: info.sourceId,
    })

    const gens = this.bundle.enemies.enemies.splitter.generations
    const def = gens[model.gen] ?? gens[gens.length - 1]!
    const canSplit =
      model.enemyKind === 'splitter' && def.childCount > 0 && model.gen + 1 < gens.length

    // 扇形的中心朝向用**死者最后的速度意图**，这样「你打退它，它朝你反方向炸开」，
    // 而不是永远朝世界右方炸。静止时退化成 0 弧度 —— 也还行，至少是确定的。
    const vl = Math.hypot(model.velIntent.x, model.velIntent.y)
    const baseAngleRad = vl > 1e-3 ? Math.atan2(model.velIntent.y, model.velIntent.x) : 0

    // 先推状态，再 park。park() 会 `model.despawn()`，但它**不动 `state`** ——
    // 顺序其实不敏感，写成这样只是为了让「state 在 park 之后仍然是 splitting」
    // 这件事在代码里显式可见（brain 与表现层都要读它）。
    if (canSplit) model.setState('splitting', nowMs)
    entry.view.park() // 停物理、隐藏。此后 model.alive 已经是 false

    this.pendingDeaths.push({
      entry,
      atMs: nowMs + (canSplit ? def.splitDelayMs : 0),
      childGen: model.gen + 1,
      baseAngleRad,
      reason: canSplit ? 'split' : 'recycle',
    })
  }

  // ------------------------------------------------------------ D1 的调用口

  /**
   * **子弹碰到敌人。** 返回的 `HitResult.consumed` 就是「这颗子弹该不该回收」。
   *
   * 普通敌人 `consumed: true`（挡下）；**肉盾 `false`**（穿透）。于是
   * 「肉盾每 100ms 结算一次帧伤」不需要 D1 写任何分支 ——
   * 子弹继续飞，overlap 继续响，我们继续 `touch()`。
   *
   * @param impactDamage 冲击那一发的伤害（同一个源只算一次）
   * @param pierceTickDamage 穿透期间每 tick 的伤害
   * @param maxTicks 同一个源最多结算几次 tick（配置 `frameDamage.bullet.maxTicksPerSource`）
   */
  bulletContact(
    shotId: number,
    enemyGO: Phaser.GameObjects.GameObject,
    impactDamage: number,
    pierceTickDamage: number,
    maxTicks: number,
  ): HitResult {
    return this.contactSource(shotId, enemyGO, 'bullet', impactDamage, pierceTickDamage, maxTicks)
  }

  /**
   * **扫掠射线落到某只怪身上**（D1 的特殊弹走这条，手枪走 `bulletContact`）。
   *
   * 两条路**共用同一套结算**（`ContactResolver`）：冲击每个源只算一次、
   * 帧伤按 `tickMs` 进账本。区别只是 D1 手上有什么 ——
   * 物理重叠回调给的是碰撞对象，射线路径给的是怪 id。
   *
   * ⚠️ **不要为了省一个方法就把射线路径改回 `weaponHit()`。**
   * 那条路是「一次性的固定伤害」：`hitKey` 里的 `frameId` 让基类的去重跨不了帧，
   * 而**可穿透的目标根本不进 `hitIds`**（D1 那边只记 `consumed` 的），
   * 于是同一发子弹**每一帧都兑现一次全额冲击**。肉盾半径 40、停留 = 直径 ÷ 弹速
   * （≈5~12 帧，看武器）—— 一发 54 点的大威力弹能打出 600 点以上，
   * 520 血的肉盾一发就没了，「穿过去」和「帧伤跳字」两个特性一个都看不见。
   * `contact.test.ts` 里那条「13 点，不是 90 点」说的是同一件事，只是走的重叠路径。
   */
  bulletRayContact(
    shotId: number,
    enemyId: number,
    impactDamage: number,
    pierceTickDamage: number,
    maxTicks: number,
  ): HitResult {
    const entry = this.byId.get(enemyId)
    // 不在池子里的 id（已经回收 / 不是我们的东西）：让子弹回池，别让它一直飞。
    if (!entry) return { applied: 0, killed: false, consumed: true }
    if (this.bossAppearances.get(enemyId)?.hidden) return { applied: 0, killed: false, consumed: false }
    return this.contacts.contact(
      shotId,
      entry.model,
      'bullet',
      impactDamage,
      pierceTickDamage,
      maxTicks,
    )
  }

  /**
   * **近战碰到敌人。** 挥砍是一个持续存在的源：接触期间按 tick 结算，
   * 离开时 D1 调 `releaseMelee(swingId)`。
   *
   * 肉盾同样 `consumed: false`（挥砍不被它吃掉）。如果 D1 用 `consumed` 结束一次挥砍，
   * 这里返回 `true` 会让肉盾的近战帧伤静默退化成「一次挥砍只掉一下」。
   */
  meleeContact(
    swingId: number,
    enemyGO: Phaser.GameObjects.GameObject,
    impactDamage: number,
    tickDamage: number,
    maxTicks: number,
  ): HitResult {
    return this.contactSource(swingId, enemyGO, 'melee', impactDamage, tickDamage, maxTicks)
  }

  /**
   * 子弹被回收时调。**D1 一定要调**，否则：
   * ① 账本里那条 `(子弹, 怪)` 配对会一直留到 TTL 过期；
   * ② `impactDone` 整张表随子弹序号无限增长 —— 长时间游玩慢慢吃内存。
   */
  releaseBullet(shotId: number): void {
    this.contacts.release(shotId)
  }

  /** 近战挥砍结束时调，同上。 */
  releaseMelee(swingId: number): void {
    this.releaseBullet(swingId)
  }

  private contactSource(
    sourceId: number,
    enemyGO: Phaser.GameObjects.GameObject,
    kind: DamageSourceKind,
    impactDamage: number,
    tickDamage: number,
    maxTicks: number,
  ): HitResult {
    const model = (enemyGO as EnemyActor).model as EnemyModel | undefined
    if (!model || !this.byId.has(model.id)) {
      // 碰到的不是池子里的敌人（别的组的东西、或者已回收的槽位）。
      // 让子弹回池，否则它会一直飞下去。
      return { applied: 0, killed: false, consumed: true }
    }
    if (this.bossAppearances.get(model.id)?.hidden) return { applied: 0, killed: false, consumed: false }
    return this.contacts.contact(sourceId, model, kind, impactDamage, tickDamage, maxTicks)
  }

  // ------------------------------------------------------------ 调试 / 测试场

  /** 当前这一帧的 AI 记账 */
  get aiStats(): AiTickStats {
    return this.lastAiStats
  }

  /**
   * `WORLD_STEP` 一共进来过几次。
   *
   * **它不涨就等于整个敌人系统是死的** —— 不刷怪、不跑 AI、不结算帧伤，
   * 而且一声不吭。物理世界一空（`bodies.size === 0`）或一被暂停就会这样，
   * 见文件头那段 ⚠️。HUD 直接显示它，就是为了把「静默」这两个字去掉。
   */
  get worldSteps(): number {
    return this.worldStepCount
  }

  /**
   * 上一个物理步里**真的在动**的活怪数（按物理体速度算，不是按速度意图）。
   *
   * 为什么值得占 HUD 一行：这个数**小于 `liveEnemies.length` 就是有人不动**，
   * 而「不动」的原因里最坏的一种是「速度意图根本没被写进物理体」——
   * 那会让怪沿着上一次状态切换时的速度直线滑行、或者干脆站住，
   * 而 AI 次数、账本、队列、帧率**全部正常**，画面上只是「怪有点呆」。
   * 从 `velIntent` 取数是读不出这个 bug 的（意图一直是对的），必须读物理体。
   *
   * ⚠️ **它可能比 `liveEnemies.length` 少最多 `maxSpawnsPerFrame` 只**：
   * 当帧刚出生的怪不在 `frameEntries` 里（那个数组在 `runAi` 之前就填好了），
   * 所以要等下一帧才被算进来。密集刷怪时 `moving` 略小于 `alive` 是正常的 ——
   * 判据是「**一只都不动**」，不是「两个数相等」。
   */
  get movingEnemies(): number {
    return this.movingCount
  }

  /**
   * 还记着冲击（穿透/持续伤害）的源。**只涨不落 = 有人忘了 release**。
   *
   * 测试场的 HUD 直接显示它：漏 `releaseBullet()` 的话这里会一直往上涨，
   * 而那种泄漏**不会有任何报错**（见 `ContactResolver`）。
   */
  get contactsTracked(): number {
    return this.contacts.trackedSources
  }

  /** 池里活着的敌人（只读快照）。遍历时不要在里面刷怪 */
  /** Horizontal target direction for enemy presentation; zero retains its current facing. */
  isStage2Boss(id: number): boolean {
    return this.bossStages.get(id) === 3 && !this.finalBosses.has(id) && !this.eliteBosses.has(id)
  }
  isFinalBoss(id: number): boolean {
    return this.finalBosses.has(id)
  }
  isEliteBoss(id: number): boolean {
    return this.eliteBosses.has(id)
  }
  /** Profile of the currently alive elite boss, if any. */
  eliteBossProfile(): number | null {
    for (const id of this.eliteBosses) {
      if (this.byId.get(id)?.model.alive) return this.bossStages.get(id) ?? null
    }
    return null
  }
  isBoss(id: number): boolean {
    return this.bossStages.has(id)
  }

  playerDirectionX(id: number): number {
    const entry = this.byId.get(id)
    if (!entry) return 0
    const center = entry.view.body.center
    const target = this.nearestPlayerTo(center.x, center.y)
    if (!target?.alive) return 0
    const dx = target.x - center.x
    return Math.abs(dx) > 1 ? Math.sign(dx) : 0
  }

  isPlayerInRange(id: number, radius: number): boolean {
    const entry = this.byId.get(id)
    if (!entry) return false
    const center = entry.view.body.center
    for (const target of this.alivePlayers()) {
      if (Math.hypot(target.x - center.x, target.y - center.y) <= radius) return true
    }
    return false
  }

  /**
   * 每帧按光照刷新敌人本体的可见性。
   *
   * - 只看**中心点**；一部分身体伸进光圈、中心还在黑暗里的怪会被整只藏掉，
   *   这是有意的 —— 逐像素遮罩要给每只怪挂 stencil，几百只时开销不划算。
   * - 首领的 `bossAppearances.hidden` 优先：分身/飞行阶段由 D1 显式隐藏，光照不能把它变回来。
   * - `frameEntries` 每渲染帧由 `WORLD_STEP` 重建一次，和 AI 用的是同一份列表。
   */
  applyLightVisibility(light: LightPort | null): void {
    this.light = light
    if (this.disposed) return
    // 用 `byId` 而不是 `frameEntries`：刚在本帧 `drainSpawns` 里出生的孩子还没进
    // `frameEntries`，但已经进 `byId`；漏掉它们会让新生的怪在黑暗里亮一帧。
    for (const entry of this.byId.values()) {
      if (!entry.model.alive) continue
      const hidden = this.bossAppearances.get(entry.model.id)?.hidden === true
      const visible = !hidden && (light === null || light.isLit(entry.view.x, entry.view.y))
      entry.view.setVisible(visible)
      // 战斗笔记只认「真正被看见」：进房时一排怪已经出生在黑暗/房间另一头，
      // 不能因为 `entity_spawned` 就提前解锁。
      if (visible && !this.encountered.has(entry.model.id)) {
        this.encountered.add(entry.model.id)
        this.bus.emit(
          'entity_encountered',
          this.presenceEvent(entry.model, entry.view.x, entry.view.y),
        )
      }
    }
  }

  /** 敌方技能表现层查询光照（避开 D1 的类，只留一个纯布尔口）。 */
  isLit(x: number, y: number): boolean {
    return this.light?.isLit(x, y) ?? true
  }

  /** 给敌方技能的绘图面挂共享光罩；没注入光照时是空操作。 */
  applyLightMask(obj: Phaser.GameObjects.GameObject): void {
    this.applyLightMaskCallback?.(obj)
  }

  get liveEnemies(): readonly Entry[] {
    return this.pool.activeEntries()
  }

  /**
   * 按 id 找**池条目**（表现对象 + 模型）。**给表现层用** ——
   * `JuiceDirector` 订阅的事件里只有 id，没有对象。
   *
   * 返回整个条目而不是只返回 `view`：表现层要同时读
   * 「对象」（改 alpha / scale / 播动画）和「模型」（`enemyKind`、
   * 当前状态、血量比），只给 `view` 的话它还得再找一次模型。
   *
   * 返回 `undefined` 是**正常情况**，不是错误：事件逐帧投递，
   * 而怪可能在这几帧里已经被回收（`killAll()` 一条链就走完了，
   * 或者击杀 → 分裂延迟 → `reapDead` 已经把槽位还回池子）。
   * 所以调用方一律 `if (!entry) return`，**不要拿它当断言用**。
   */
  entryOf(id: number): Entry | undefined {
    return this.byId.get(id)
  }

  /** 调试用：把场上全部打死（测试场的「清场」按钮）。会正常走分裂链 */
  killAll(): void {
    for (const entry of this.pool.activeEntries()) {
      entry.model.takeHit({
        sourceId: -1,
        hitKey: `debug-kill:${entry.model.id}`,
        mode: 'instant',
        amount: Number.MAX_SAFE_INTEGER,
        frameId: this.clock.frameId,
        nowMs: this.clock.nowMs,
        // `DamageSourceKind` 没有 'debug' 这一档，也不该有 ——
        // 加一个只给调试用的枚举值，等于让「玩家被什么打死的」多出一种永远不出现的答案。
        // 清场用 'aoe' 最贴切：它就是一次把所有人都扫掉的范围伤害。
        sourceKind: 'aoe',
      })
    }
  }
}
