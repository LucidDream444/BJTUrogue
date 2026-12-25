import { TalentRun, talentApplicable } from './TalentRun'
import { TalentCombat } from './TalentCombat'
import { TalentAuraView } from './TalentAuraView'
import Phaser from 'phaser'
import { GameClock } from '@/core/time'
import { Rng } from '@/core/rng'
import { TypedBus, type Unsubscribe } from '@/core/events'
import { vortexPullVelocity, type VortexSnapshot } from '@/core/vortex'
import { allocActorId } from '@/core/actor/ActorModel'
import type { ConfigBundle, Difficulty } from '@/core/config'
import { Player } from './Player'
import { LightingSystem } from './LightingSystem'
import type { LightRect } from './lighting'
import { planReplacement } from './WeaponInventory'
import { TerrainMap } from './TerrainMap'
import { StageColliders } from './StageColliders'
import { earliestObstacleHit } from './BarrierSweep'
import { stageGeometry, type StageCollisionConfig } from './StageGeometry'
import { EnemyBridge } from './EnemyBridge'
import { Weapons } from './Weapons'
import { RemoteShooter } from '@/domains/coop/RemoteShooter'
import { GuestTarget } from '@/domains/coop/GuestTarget'
import { CombatFeedback } from './CombatFeedback'
import { CombatAudio } from './CombatAudio'
import { CharacterVoice } from './CharacterVoice'
import { RewardRun } from './RewardRun'
import { RecoveryDrops } from './RecoveryDrops'
import {
  deriveStats,
  type CombatConfig,
  type RewardDef,
  type WeaponDef,
  type WeaponId,
  type EffectiveStats,
  type PermanentRunStats,
  type CharacterSkillConfig,
} from './config'
import type { CombatEvents } from './events'
import { CharacterSkill, type SkillStatus } from './CharacterSkill'
import type { MovementVector } from './MovementForces'
import type { SongColor, SongEffect } from './GoosePerformance'
export type PauseReason =
  | 'user'
  | 'hidden'
  | 'reward'
  | 'preview'
  | 'codex'
  | 'death'
  | 'intermission'
  | 'victory'
  /**
   * **抓取怪抓住了玩家**：世界冻结、镜头特写、只留挣脱连点。
   *
   * 它和其他 reason 的关键区别是**没有自动到期** —— 解冻时机由抓取序列决定
   * （挣脱 / 硬上限 / 玩家死亡），所以 D1 侧必须有一条无条件兜底，
   * 否则任何一条路径漏掉就是永久卡死（见 `BattleScene` 的抓取驱动）。
   */
  | 'grab'
/** Gameplay component: no imports from the arena/test harness. */
export class CombatSession {
  readonly clock = new GameClock()
  readonly bus = new TypedBus<CombatEvents>()
  readonly runId = `run-${allocActorId()}`
  readonly terrain: TerrainMap
  private readonly stageColliders: StageColliders
  readonly player: Player
  readonly lighting: LightingSystem
  /** 每帧复用的光照遮挡列表：墙体/家具 + 当前封着的门挡板。 */
  private readonly lightOccluders: LightRect[] = []
  /** 这一层固定的墙体/家具（带 `furniture` 标记）；换层时重建，不每帧 new。 */
  private readonly lightSolids: LightRect[] = []
  readonly enemies: EnemyBridge
  readonly weapons: Weapons
  /** 联机：访客在房主侧的受击目标（房主才有；怪物会追击/攻击它）。 */
  guestTarget: GuestTarget | null = null
  /** 联机：房主侧访客血量变化（敌人伤害）回调。 */
  onGuestTargetHp: ((hp: number, maxHp: number, alive: boolean) => void) | null = null
  /** 联机：访客在房主侧的远程射手（房主才有）。 */
  remoteShooter: RemoteShooter | null = null
  /** 联机：访客在房主侧的武器系统，复用现有武器打到权威敌人上（房主才有）。 */
  guestWeapons: Weapons | null = null
  /** 联机：访客当前武器 id（同步自访客成长）。 */
  guestWeaponId: string | null = null
  /** 联机：访客派生的战斗数值（同步自访客成长；空则用房主占位）。 */
  guestStats: EffectiveStats | null = null
  readonly drops: RecoveryDrops
  readonly rewards: RewardRun
  readonly feedback: CombatFeedback
  private readonly audio: CombatAudio
  private readonly voice: CharacterVoice
  readonly reasons = new Set<PauseReason>()
  private readonly unsubs: Unsubscribe[] = []
  private readonly waterZones: Phaser.GameObjects.Zone[] = []
  private readonly waterColliders: Phaser.Physics.Arcade.Collider[] = []
  private previousFeet!: { x: number; y: number }
  private readonly playerCollider: Phaser.Physics.Arcade.Collider
  private readonly aim = new Phaser.Math.Vector2()
  /** 触摸模式下的瞄准点；null = 继续用鼠标。 */
  private touchAim: { x: number; y: number } | null = null
  /** 触摸模式：屏幕空白处不再当鼠标射击/施法。 */
  private touchMode = false
  readonly inventory: WeaponId[] = ['pencil']
  private readonly pendingWeaponIds: WeaponId[] = []
  /** 随机武器（宝箱、商店换货）的流。**从本局种子派生**，报出种子就能复现。 */
  private readonly weaponRng: Rng
  weapon: WeaponDef
  stats: EffectiveStats
  private permanent: PermanentRunStats
  private temporaryAttackSpeedPct = 0
  private temporaryMoveSpeedPct = 0
  private temporaryDamagePct = 0
  private skillShieldCapacity = 0
  private skill: CharacterSkill | null = null
  kills = 0
  private dead = false
  readonly talents: TalentRun
  readonly talentCombat: TalentCombat
  readonly talentAura: TalentAuraView | null
  private talentLayer = 0
  private talentFinale = false
  private talentBoss = false
  private rewardHost: string | null = null
  private rewardRemaining = 0
  private rewardClaimFloor = ''
  private rewardSequence = 0
  /**
   * 这一轮天赋三选一是不是 BOSSRUSH 的「击败首领升级」。
   * BOSSRUSH 不走闯关模式的 `floorChoices` 配额（那张表按三层配的），
   * 所以选项上限要单独放开，见 `nextTalentOffer()`。
   */
  private rewardBossRush = false
  private rewardBossRushFloor = 0
  private disposed = false
  private readonly vortices = new Map<number, VortexSnapshot>()
  /** 首领技能的临时移动控制，全部使用游戏时间；不会改写玩家成长数值。 */
  bossSpeedMultiplier = 1
  bossSlowUntilMs = 0
  bossStunnedUntilMs = 0
  bossForcedVelocity: MovementVector | null = null
  constructor(
    private readonly scene: Phaser.Scene,
    readonly bundle: ConfigBundle,
    readonly cfg: CombatConfig,
    readonly rewardDefs: RewardDef[],
    readonly difficulty: Difficulty,
    private stageConfig: StageCollisionConfig,
    readonly coopPlayerCount = 1,
    readonly coopRole: 'host' | 'guest' | null = null,
  ) {
    this.weaponRng = new Rng((cfg.arena.seed ^ 0x57454150) >>> 0)
    // 每局独立的武器表，角色专属武器随弈川入场。
    this.cfg = { ...cfg, weapons: [...cfg.weapons] }
    this.terrain = new TerrainMap(cfg, stageConfig.navigationCellSize)
    const firstRoom = stageGeometry(stageConfig, 1, cfg.arena.width, cfg.arena.height)
    this.terrain.setStage(firstRoom)
    this.rebuildLightSolids()
    const spawn = this.terrain.safeSpawn(
      firstRoom.playerSpawn.x,
      firstRoom.playerSpawn.y,
      bundle.balance.baseline.player.radius,
    )
    this.weapon = cfg.weapons[0]!
    this.rewards = new RewardRun(rewardDefs, new Rng(cfg.arena.seed), cfg.talents)
    this.talents = new TalentRun(rewardDefs, this.rewards.stacks, cfg.talents, new Rng(cfg.arena.seed + 31))
    this.permanent = {
      maxHp: bundle.balance.baseline.player.maxHp,
      maxStamina: cfg.player.maxStamina,
      maxShield: cfg.player.maxShield,
      attackSpeedPct: 0,
      moveSpeedPct: 0,
      energyRegenPct: 0,
    }
    this.stats = deriveStats(
      bundle.balance,
      cfg,
      this.weapon,
      rewardDefs,
      this.rewards.stacks,
      this.permanent,
      0,
      0,
      0,
    )
    scene.physics.world.resume()
    scene.physics.world.setBounds(0, 0, cfg.arena.width, cfg.arena.height)
    this.player = new Player(scene, this.clock, cfg, bundle.balance, this.bus, spawn.x, spawn.y)
    // 光照在敌人系统之前建：敌方技能的绘图面在 `JuiceDirector.create()` 里就要挂上共享光罩。
    this.lighting = new LightingSystem(scene, cfg.lighting, this.player, () =>
      this.lightOccludersForFrame(),
    )
    this.previousFeet = { x: this.player.x, y: this.player.feetY }
    const largestEnemyRadius = Math.max(
      bundle.enemies.enemies.tank.radius,
      bundle.enemies.stage2Boss.radius,
      ...bundle.enemies.enemies.splitter.generations.map((g) => g.radius),
    )
    this.player.setWeapon(this.weapon)
    if (this.coopRole === 'host') {
      this.guestTarget = new GuestTarget(
        bundle.balance.baseline.player.radius,
        bundle.balance.baseline.player.maxHp,
        (_amount, hp, maxHp, alive) => this.onGuestTargetHp?.(hp, maxHp, alive),
      )
    }
    this.enemies = new EnemyBridge(
      scene,
      this.bus,
      this.clock,
      bundle,
      cfg,
      difficulty,
      coopPlayerCount,
      () => this.player.view(),
      cfg.arena.seed,
      {
        originX: 0,
        originY: 0,
        cellSize: this.terrain.cellSize,
        cols: Math.ceil(cfg.arena.width / this.terrain.cellSize),
        rows: Math.ceil(cfg.arena.height / this.terrain.cellSize),
        isWalkable: (x, y) => this.terrain.isWalkable(x, y, largestEnemyRadius),
        // ⚠️ 第四个参数是**通行半径**（能走到那儿的是谁），不是摆放净空 ——
        //    见 `TerrainMap.safeSpawn()` 上那段：只传 `radius` 的话，
        //    比门洞粗的东西会把整间房判成「不可达」，落点被扔到走廊去。
        //    怪刷在自己的房间里，但**要能走到它跟前的是玩家**，所以取玩家半径。
        safeSpawn: (x, y, radius) =>
          this.terrain.safeSpawn(x, y, radius, bundle.balance.baseline.player.radius),
        projectileBlocked: (x0, y0, x1, y1, radius) =>
          x1 < radius ||
          y1 < radius ||
          x1 > this.terrain.width - radius ||
          y1 > this.terrain.height - radius ||
          this.terrain.crossesSolid({ x: x0, y: y0 }, { x: x1, y: y1 }, radius),
        solidHitTime: (x0, y0, x1, y1, radius) => {
          const from = { x: x0, y: y0 }, to = { x: x1, y: y1 }
          return earliestObstacleHit(
            this.terrain.solidHitTime(from, to, radius),
            this.stageColliders?.barrierHitTime(from, to, radius) ?? null,
          )
        },
      },
      cfg.encounter,
      1,
      this.lighting,
      (obj) => this.lighting.applyMask(obj),
    )
    if (this.guestTarget) {
      this.enemies.setExtraPlayers(() => (this.guestTarget ? [this.guestTarget] : []))
    }
    for (const rect of this.terrain.water) {
      const zone = scene.add.zone(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
        rect.width,
        rect.height,
      )
      scene.physics.add.existing(zone, true)
      this.waterZones.push(zone)
      this.waterColliders.push(scene.physics.add.collider(this.enemies.group, zone))
    }
    // Non-pushable by enemies, but still separable from static desks and walls.
    this.player.body.setImmovable(false)
    this.player.body.pushable = false
    this.stageColliders = new StageColliders(
      scene,
      this.player.anchor,
      this.enemies.group,
      // ⚠️ **挡板也算在这个上限里**（`StageColliders.rebuild` 把两者加进同一个组）。
      //    漏掉它的话，整层那一份几何（~190 块墙 + 16 扇门）会在**组满之后**把门
      //    一扇扇地丢掉 —— 而 `Group.add()` 满了是**静默返回**的（不抛、不警告），
      //    表现是「最后几扇门永远关不上」。`+ 64` 是给门留的余量，比今天实际用的多。
      Math.max(...stageConfig.stages.map((s) => s.solids.length)) +
        Math.max(...stageConfig.stages.map((s) => s.barriers?.length ?? 0)) +
        64,
    )
    // ⚠️ **挡板必须在这里一起建出来，漏了它的失败模式是「门封不上，而且不报错」。**
    //
    // 整层连续（2026-10-21）之后门不再是「换一张几何」而是**原地开关的挡板**
    // （见 `StageColliders.doorZones`），而这道开关要能按，挡板就得先在物理世界里存在。
    // 早先这一行是 `rebuild(this.terrain)` —— 少了第二个参数，`barriers` 走默认值 `[]`，
    // 于是 16 扇门**一块挡板都没建**：`setSealed()` 遍历一个空数组（什么都不做）、
    // `sealedOrders()` 恒返回 `[]`。表现是**玩家在战斗中可以随时走出房间**
    // （于是能带着满屋子的怪跑到走廊里、再走回来），而控制台**一个字都没有**。
    //
    // `enterStage()` 那一头本来就是对的（它传了 `layout.barriers ?? []`），
    // 所以这个错**只在「刚进场景、还没换过层」那一段存在** —— 更难被发现。
    this.stageColliders.rebuild(this.terrain, firstRoom.barriers ?? [])
    this.playerCollider = scene.physics.add.collider(
      this.player.anchor,
      this.enemies.group,
      (_player, enemy) => this.enemies.touchPlayer(enemy as Phaser.GameObjects.GameObject),
      (_player, enemy) => this.player.model.collidesWithEnemies &&
        this.enemies.collidesWithUnits(enemy as Phaser.GameObjects.GameObject),
    )
    this.audio = new CombatAudio(scene, this.bus, cfg.audio, cfg.bgmWarp)
    this.voice = new CharacterVoice(scene, {
      volume: cfg.audio.shotVolume,
      hurtCooldownMs: cfg.audio.voiceHurtCooldownMs,
    })
    this.weapons = new Weapons(
      scene,
      this.clock,
      cfg,
      new Rng(cfg.arena.seed + 1),
      this.enemies,
      this.player,
      this.terrain,
      (weapon) => this.audio.fire(weapon),
      {state:this.talents,attack:(event)=>this.talentCombat.attack(event),hit:(event)=>this.talentCombat.hit(event)},
    )
    // 联机房主：给访客开一套远程武器。复用同一个 `EnemyBridge` 端口，所以访客的
    // 子弹打在房主的权威敌人上（真正联机打怪）。武器/属性先用房主的做占位，
    // 等「访客成长同步」之后再换成访客自己的 build。
    if (this.coopRole === 'host') {
      this.remoteShooter = new RemoteShooter()
      this.guestWeapons = new Weapons(
        scene,
        this.clock,
        cfg,
        new Rng(cfg.arena.seed + 99),
        this.enemies,
        this.remoteShooter as unknown as Player,
        this.terrain,
        () => {},
        undefined,
      )
    }
    this.feedback = new CombatFeedback(scene, this.bus, this.clock, cfg, (id) =>
      id === this.player.model.id
        ? { x: this.player.x, y: this.player.y }
        : this.enemies.position(id),
    )
    this.drops = new RecoveryDrops(
      scene,
      this.clock,
      cfg.drops,
      this.player,
      new Rng(cfg.arena.seed + 2),
    )
    this.talentCombat = new TalentCombat({scene,clock:this.clock,run:this.talents,player:this.player,enemies:this.enemies,terrain:this.terrain,drops:this.drops,spawn:(event,options)=>this.weapons.spawnTalentProjectile(event,options)})
    this.talentAura = cfg.talentFx
      ? new TalentAuraView(scene, this.clock, this.talents, this.player, cfg.talentFx)
      : null
    this.player.model.onShieldBreak = (overflow)=>this.talentCombat.shieldBreak(overflow)
    this.unsubs.push(
      this.bus.on('enemy_vortex_started', (field) => { this.vortices.set(field.fieldId, field) }),
      this.bus.on('enemy_vortex_ended', ({ fieldId }) => { this.vortices.delete(fieldId) }),
      this.bus.on('enemy_attack_requested', (request) => {
        if (this.clock.paused || this.clock.frozen) return
        if (request.targetId === this.player.model.id &&
          request.targetSpawnSeq === this.player.model.spawnSeq) {
          this.player.model.takeHit(request)
        } else if (this.guestTarget &&
          request.targetId === this.guestTarget.model.id &&
          request.targetSpawnSeq === this.guestTarget.model.spawnSeq) {
          this.guestTarget.model.takeHit(request)
        }
      }),
      this.bus.on('player_hurt', () => {
        this.voice.play('hurt')
      }),
      this.bus.on('room_cleared', (e) => {
        if (e.runId !== this.runId || !this.player.model.alive) return
        if (this.cfg.talents) { this.offerTalentRoom(e.roomId); return }
        const options = this.rewards.offer(
          e.roomId,
          this.weapon.id,
          this.player.model.hp,
          this.player.model.maxHp,
          (reward) => this.rewardChanges(reward).length > 0,
        )
        if (options === null) return
        if (options.length) this.pause('reward')
        this.bus.emit('reward_offered', { ...e, ids: options.map((r) => r.id) })
        if (!options.length) this.bus.emit('reward_finished', { ...e, reason: 'empty' })
      }),
      this.bus.on('entity_killed', (e) => {
        if (e.kind === 'enemy') {
          this.kills++
          this.talentCombat.killed(e.id,e.x,e.y)
          this.drops.enemyDefeated(e.id, e.x, e.y)
          if (e.bossStage !== undefined) this.voice.play('boss_kill')
        } else {
          this.dead = true
          this.voice.play('death')
        }
      }),
    )
    scene.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.beforePhysics, this)
    scene.input.mouse?.disableContextMenu()
    scene.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this)
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this)
    window.addEventListener('blur', this.onBlur)
    document.addEventListener('visibilitychange', this.onVisibility)
  }
  /**
   * **换一整层楼**：外层的几何整份换掉（`stageConfig` 是 D2 另一次生成的产物），
   * 落到新层的第 1 间。
   *
   * 一层楼一张图，层与层之间连房间数都可能一样、但**每个坐标都不一样** ——
   * 所以这不是 `enterStage()` 那种「同一份几何里的第 n 关」，
   * 而是「把几何换掉再进第 1 关」。`enterStage(1)` 那三步（寻路网格、碰撞体、
   * 玩家落脚点）本来就是按 `stageConfig` 重算的，所以换完几何再走一遍就全对了。
   *
   * `keepLoadout` 走默认的 `false`：枪和强化**跨层保留**（那是局内成长，`inventory`
   * 和强化都不在这里清），清掉的只是这一层留下的**子弹与地面掉落物** ——
   * 那些东西的坐标属于旧那一层，带下去只会散在新房间的地板上。
   */
  loadFloor(stageConfig: StageCollisionConfig): void {
    this.enemies.clearLiquid()
    this.enemies.clearVortices()
    this.vortices.clear()
    this.talentCombat.clear()
    this.talents.inCombat = false
    this.stageConfig = stageConfig
    this.enterStage(1)
  }

  /**
   * 封门。`sealed` 是**应该封着的那些房号**（`Room.order`），不是开关指令 ——
   * 重传同一个集合不会抖（见 `StageColliders.setSealed`）。
   *
   * 「哪些该封」是关卡的规则、归宿主（`BattleScene` 按 `roomFlow.doorShouldBeClosed`
   * 判）；这里只把结论落到物理上。**判定与执行分开**是为了那条规则能在 node 里单测
   * —— 它已经测过了，`roomFlow.test.ts`。
   *
   * ⚠️ `enterStage()` 里那次 `rebuild()` 结尾已经把所有的门**打开**了
   * （新的一层，没有哪一间在打）。所以从上一层带下来的"封着"不会串到这一层。
   */
  sealDoors(sealed: ReadonlySet<number>): void {
    this.stageColliders.setSealed(sealed)
  }
  /**
   * 转接：换几何 → 重建碰撞 → 找落脚点 → 清输入 → 挪人。
   *
   * `keepLoadout`：**回走**到一间打过的房间时用。清装备是「进入新的一关」的语义，
   * 而回走不是新关 —— 把玩家手里的枪洗掉只会让人不敢往回走，
   * 而回走正是这一层想要的「地牢感」。
   */
  enterStage(stage: number, keepLoadout = false): void {
    this.resetBossPlayerControl()
    const layout = stageGeometry(
      this.stageConfig,
      stage,
      this.cfg.arena.width,
      this.cfg.arena.height,
    )
    if (!keepLoadout) {
      this.weapons.clear()
      this.drops.clear()
    }
    this.terrain.setStage(layout)
    this.rebuildLightSolids()
    // ⚠️ 挡板**只给碰撞体、不给 `terrain`**：`terrain.setStage(layout)` 只吃
    //    `solids`，而门洞必须留在寻路网格之外（进了网格整层就变成一间间孤岛，
    //    见 `StageGeometry.StageLayout.barriers`）。
    this.stageColliders.rebuild(this.terrain, layout.barriers ?? [])
    const spawn = this.terrain.safeSpawn(
      layout.playerSpawn.x,
      layout.playerSpawn.y,
      this.player.model.stats.radius,
    )
    this.player.clearInput()
    this.player.body.reset(spawn.x, spawn.y)
    this.player.draw()
    this.previousFeet = { x: this.player.x, y: this.player.feetY }
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    // ⚠️ **抓取期间这一条必须排在暂停守卫之前。** 世界是冻结的，下面那句
    //    `!this.clock.paused` 会把按键整条吃掉 —— QTE 就永远收不到输入，
    //    表现是「连点没反应」，而且不报任何错。
    //    转的是**按下边沿**（`POINTER_DOWN` 本身就是离散事件），按住只算一次。
    if (this.reasons.has('grab')) {
      if (pointer.leftButtonDown()) this.enemies.grabPress()
      return
    }
    // 触摸端所有战斗输入都走屏幕按钮；空白处点击/拖动不应开枪或施法。
    if (this.touchMode) return
    if (this.clock.paused || this.clock.frozen || !this.player.model.alive || this.bossMovementLocked()) return
    if (pointer.button === 0 && this.skill?.chess?.ultimate) {
      const aim = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y)
      if (this.skill.chess.deploy({ x: aim.x, y: aim.y }, this.clock.nowMs)) this.player.showChessCast()
      return
    }
    if (this.skill?.isPerforming()) {
      if (pointer.leftButtonDown()) this.playPerformanceSong('red')
      else if (pointer.rightButtonDown()) this.playPerformanceSong('blue')
      return
    }
    if (!pointer.leftButtonDown()) return
    if (this.skill?.chess?.ultimate) return
    this.weapons.firing = true
  }
  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.touchMode) return
    if (pointer.leftButtonDown()) return
    this.weapons.stopFiring()
  }
  private readonly onBlur = (): void => this.pause('hidden')
  private readonly onVisibility = (): void => {
    if (document.hidden) this.pause('hidden')
    else this.resume('hidden')
  }
  /** BattleScene 创建触摸 HUD 时打开；关闭后恢复原键鼠路径。 */
  setTouchMode(enabled: boolean): void {
    this.touchMode = enabled
    if (enabled) this.weapons.stopFiring()
  }

  /** 触摸摇杆/瞄准：设置后用这份 aim，不再读鼠标。 */
  setTouchAim(aim: { x: number; y: number } | null): void {
    this.touchAim = aim === null ? null : { x: aim.x, y: aim.y }
  }

  /** 触摸攻击键按住/松开。 */
  setTouchFiring(firing: boolean): void {
    if (firing) this.weapons.firing = true
    else this.weapons.stopFiring()
  }

  /** 联机：把访客的输入（位置/朝向/开火）喂给房主侧的远程射手。 */
  setGuestInput(x: number, y: number, facingRad: number, firing: boolean): void {
    this.guestTarget?.setPose(x, y)
    if (!this.remoteShooter || !this.guestWeapons) return
    this.remoteShooter.x = x
    this.remoteShooter.feetY = y
    this.remoteShooter.angle = facingRad
    this.guestWeapons.firing = firing
  }

  /** 联机房主：同步访客权威血量/存活到敌方目标（复活/本地落水/初始状态）。 */
  setGuestTargetState(hp: number, maxHp: number, alive: boolean): void {
    this.guestTarget?.setState(hp, maxHp, alive)
  }

  /** 联机：把本地玩家传送到指定点（强制进房/跟随换层），同步更新落水判定起点。 */
  teleportPlayer(x: number, y: number): void {
    const radius = this.player.model.stats.radius
    const spot = this.terrain.safeSpawn(x, y, radius, radius)
    this.player.clearInput()
    this.player.body.reset(spot.x, spot.y)
    this.player.draw()
    this.previousFeet = { x: this.player.x, y: this.player.feetY }
  }

  /** 联机：把访客的成长（武器 + 派生数值）同步过来，替换占位 build。 */
  setGuestBuild(weaponId: string, stats: EffectiveStats): void {
    this.guestWeaponId = weaponId
    this.guestStats = stats
  }

  /**
   * 联机：被队友救起 / 房主权威复活。清掉死亡暂停与 `dead` 闸门，恢复时钟与物理。
   * 之前直接改 `model.alive = true` 是不够的 —— `dead` 仍然是 true，
   * 下一帧 `update()` 又会 `pause('death')`，人永远动不了。
   */
  revive(hp?: number): void {
    const model = this.player.model
    const next = Math.max(1, Math.min(model.maxHp, Math.round(hp ?? model.maxHp * 0.3)))
    model.alive = true
    model.hp = next
    model.deathCause = null
    model.hurtUntilMs = 0
    model.protectedUntilMs = this.clock.nowMs + 1000
    this.dead = false
    const hadDeath = this.reasons.delete('death')
    if (this.reasons.size === 0) {
      this.clock.resume()
      this.scene.physics.world.resume()
    }
    this.player.clearInput()
    this.player.draw()
    if (hadDeath) this.bus.emit('app_resumed', {})
  }

  /**
   * 联机访客：血量/存活以房主权威为准。房主广播的 guestHp 落到本地玩家身上：
   * 大于 0 且本地已死 → 复活；等于 0 且本地还活着 → 进入阵亡态等待救援。
   */
  applyRemoteHp(hp: number): void {
    const model = this.player.model
    if (!Number.isFinite(hp)) return
    if (hp > 0) {
      if (!model.alive) this.revive(hp)
      else model.hp = Math.min(model.maxHp, hp)
      return
    }
    if (!model.alive) return
    model.hp = 0
    model.alive = false
    model.deathCause = 'damage'
    this.dead = true
    this.weapons.clear()
    this.pause('death')
  }

  /** 当前技能种类与放置状态，供触摸 HUD 决定按钮形态。 */
  skillName(): string | null {
    return this.skill?.name ?? null
  }

  skillKind(): CharacterSkillConfig['kind'] | null {
    return this.skill?.kind ?? null
  }

  skillIsPlacing(): boolean {
    return this.skill?.chess?.ultimate === true
  }

  /** 奕川棋子触摸落点；只在放置状态生效。 */
  deployChessAt(aim: { x: number; y: number }): boolean {
    if (!this.skill?.chess?.ultimate) return false
    return this.skill.chess.deploy(aim, this.clock.nowMs)
  }

  private beforePhysics(_time: number, delta: number): void {
    if (!this.clock.paused) this.checkWater()
    const before = this.clock.nowMs
    this.clock.advance(delta)
    if (this.dead) this.pause('death')
    if (this.clock.paused || this.clock.frozen) {
      this.scene.physics.world.pause()
      return
    }
    this.scene.physics.world.resume()
    if (this.touchAim !== null) this.aim.set(this.touchAim.x, this.touchAim.y)
    else {
      const pointer = this.scene.input.activePointer
      this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y, this.aim)
    }
    const fields = [...this.vortices.values()]
    const movementLocked = this.bossMovementLocked()
    const pull = movementLocked ? { x: 0, y: 0 } :
      vortexPullVelocity({ x: this.player.x, y: this.player.y }, fields)
    this.skill?.setExternalVelocity(pull)
    // 冲刺直接重置位置：受控首帧先走现有的 blocked 收尾，避免晕眩结束后补冲刺。
    if (movementLocked && this.skill?.isDashing()) this.skill.update(this.clock.nowMs)
    const elapsed = this.clock.nowMs - before
    if (this.clock.nowMs < this.bossStunnedUntilMs) {
      this.player.move(elapsed, false)
    } else if (this.bossForcedVelocity !== null) {
      // 水滑控制独占这一帧速度，不能再叠输入惯性、旋风吸力或冲刺位移。
      this.player.forceMovement(elapsed, this.bossForcedVelocity)
    } else if (!this.skill?.isDashing()) {
      const multiplier = this.clock.nowMs < this.bossSlowUntilMs ? this.bossSpeedMultiplier : 1
      this.player.move(elapsed, true, pull, multiplier)
    } else {
      this.player.clearMovementInertia()
      this.player.body.stop()
    }
    this.weapons.applyVortices(fields, (this.clock.nowMs - before) / 1000)
    this.player.aim(this.aim.x, this.aim.y, this.weapons.firing)
    // 0 耗武器（近战）按住攻击键不应该阻止回能：没有消耗就没有“停火回能”的理由。
    this.player.advanceStamina(
      this.clock.nowMs - before,
      this.weapons.firing && this.weapon.staminaCost > 0,
      this.skill?.isPerforming() === true,
    )
    this.recompute()
    if (this.skill?.chess?.ultimate) this.weapons.stopFiring()
    this.weapons.update(this.stats, this.talents.weapon(this.weapon))
  }
  update(delta: number): void {
    if (!this.clock.paused) this.checkWater()
    if (this.dead) {
      this.pause('death')
      this.weapons.clear()
    }
    // 先重算光域，再同步敌人可见性 —— `EnemyBridge.update()` 里的血条会读 `view.visible`。
    this.lighting.update(this.weapons.bulletLights())
    this.enemies.applyLightVisibility(this.lighting)
    this.enemies.update(delta)
    this.player.model.advanceShield(
      this.clock.nowMs,
      Math.min(100, Math.max(0, delta)),
      this.cfg.player.shieldRegenPerSec,
      this.cfg.player.shieldRegenDelayMs,
    )
    this.skill?.update(this.clock.nowMs)
    this.audio.setPerformanceActive(this.skill?.isPerforming() ?? false)
    this.talentCombat.update()
    this.talentCombat.draw()
    this.drops.update()
    this.drops.applyLightVisibility(this.lighting)
    this.player.draw()
    this.talentAura?.update()
    this.weapons.resolveTerrain()
    this.weapons.draw()
    // 联机：驱动访客的远程武器（房主才有）。`update` 内部按 `firing` 决定是否开火，
    // 并推进访客子弹的飞行/命中 —— 命中走同一个 `EnemyBridge` 端口，打在权威敌人上。
    if (this.guestWeapons) {
      const guestWeapon = this.guestWeaponId
        ? (this.cfg.weapons.find((w) => w.id === this.guestWeaponId) ?? this.weapon)
        : this.weapon
      const guestStats = this.guestStats ?? this.stats
      this.guestWeapons.update(guestStats, guestWeapon)
      this.guestWeapons.resolveTerrain()
      this.guestWeapons.draw()
    }
    this.feedback.update()
  }
  private checkWater(): void {
    const feet = { x: this.player.x, y: this.player.feetY }
    if (this.player.model.alive && this.terrain.crossesWater(this.previousFeet, feet)) {
      this.player.model.fallIntoWater()
      this.weapons.clear()
      this.pause('death')
    }
    this.previousFeet = feet
  }

  /**
   * 光照的遮挡几何 = 墙体/家具 + **当前封着的门挡板**。
   * 每帧只重建一次；`LightingSystem` 缓存给 `isLit()`，不会按每只敌人重复分配。
   */
  private lightOccludersForFrame(): readonly LightRect[] {
    this.lightOccluders.length = 0
    for (const rect of this.lightSolids) this.lightOccluders.push(rect)
    for (const barrier of this.stageColliders.sealedBarrierRects())
      this.lightOccluders.push(barrier)
    return this.lightOccluders
  }

  /** 换层时重建墙体/家具的 `LightRect` 缓存；桌椅带 `furniture` 标记。 */
  private rebuildLightSolids(): void {
    this.lightSolids.length = 0
    for (const rect of this.terrain.solids) {
      this.lightSolids.push({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        furniture: rect.id.startsWith('desk') || rect.id.startsWith('chair'),
      })
    }
  }

  setAudioVolumes(bgm: number, sfx: number): void {
    this.audio.setVolumes(bgm, sfx)
    this.voice.setVolume(sfx)
  }

  /** 当前出战角色决定语音资源前缀；尚未接入语音的角色会静默。 */
  setCharacterVoice(characterId: string): void {
    this.voice.setCharacter(characterId)
  }

  pause(reason: PauseReason): void {
    if (this.reasons.has(reason)) return
    const already = this.reasons.size > 0
    this.reasons.add(reason)
    this.clock.pause()
    this.scene.physics.world.pause()
    this.player.clearInput()
    this.weapons.stopFiring()
    if (!already) this.bus.emit('app_paused', { reason: reason === 'hidden' ? 'hidden' : 'user' })
  }
  resume(reason: PauseReason): void {
    if (!this.reasons.delete(reason) || this.reasons.size) return
    this.player.clearInput()
    this.weapons.stopFiring()
    this.clock.resume()
    this.scene.physics.world.resume()
    this.bus.emit('app_resumed', {})
  }
  togglePause(): void {
    if (this.reasons.has('hidden')) {
      this.resume('hidden')
      return
    }
    if (this.reasons.has('user')) this.resume('user')
    else this.pause('user')
  }
  equip(id: WeaponId, allowDuringReward = false): boolean {
    if (
      // 抓取期间不换枪：世界冻着，换成大威力武器就能秒脱身 ——
      // 那正是「除了挣脱，其他都不能动」要堵掉的口子
      this.reasons.has('grab') ||
      !this.inventory.includes(id) ||
      (!allowDuringReward && this.rewards.roomId) ||
      !this.player.model.alive
    )
      return false
    const weapon = this.cfg.weapons.find((w) => w.id === id)
    if (!weapon) return false
    this.weapons.stopFiring()
    this.weapon = weapon
    this.player.setWeapon(weapon)
    this.recompute()
    return true
  }
  chooseRandomWeaponId(): WeaponId | null {
    const available = this.cfg.weapons.filter((w) => !this.inventory.includes(w.id))
    return available.length ? available[this.weaponRng.between(0, available.length - 1)]!.id : null
  }
  replaceWeapon(slot: number, id: WeaponId): boolean {
    if (!this.player.model.alive || this.clock.paused || this.clock.frozen) return false
    const plan = planReplacement(
      this.inventory,
      slot,
      id,
      this.cfg.weapons.map((w) => w.id),
    )
    if (!plan) return false
    this.weapons.stopFiring()
    this.inventory[slot] = id
    if (!this.equip(id, true)) {
      this.inventory[slot] = plan.dropped
      return false
    }
    this.bus.emit('weapon_replaced', {
      dropped: plan.dropped,
      equipped: id,
      slot,
      x: this.player.x,
      y: this.player.y,
    })
    return true
  }
  equipSlot(slot: number): boolean {
    return this.equip(this.inventory[slot]!)
  }
  cycleWeapon(): boolean {
    if (this.inventory.length < 2) return false
    const next = (this.inventory.indexOf(this.weapon.id) + 1) % this.inventory.length
    return this.equip(this.inventory[next]!)
  }

  /** 当前合法、可供商店陈列的局内强化 ID。 */
  shopUpgradeCandidates(): string[] {
    return this.rewards
      .legal(this.weapon.id, this.player.model.hp, this.player.model.maxHp)
      .filter((reward) => this.rewardChanges(reward).length > 0)
      .map((reward) => reward.id)
  }

  canApplyShopReward(id: string): boolean {
    return this.shopUpgradeCandidates().includes(id)
  }

  /** 商店购买强化：只改整局叠层并重算，不占用清房三选一的房间记录。 */
  applyShopReward(id: string): boolean {
    if (!this.player.model.alive || !this.canApplyShopReward(id)) return false
    const hpRatio=this.player.model.hp/this.player.model.maxHp
    this.rewards.stacks.set(id, (this.rewards.stacks.get(id) ?? 0) + 1)
    this.recompute()
    if(this.rewardDefs.find((reward)=>reward.id===id)?.talent?.kind==='glass')this.player.model.hp=Math.max(1,hpRatio*this.player.model.maxHp)
    this.talentCombat.acquired()
    return true
  }

  shopRewardDescription(id: string): string | null {
    const reward = this.rewardDefs.find((entry) => entry.id === id)
    return reward ? this.rewardDescription(reward) : null
  }

  /** 商店武器池排除已携带和已经买下、尚待交换的武器。 */
  shopWeaponCandidates(): WeaponId[] {
    return this.cfg.weapons
      .map((weapon) => weapon.id)
      .filter((id) => !this.inventory.includes(id) && !this.pendingWeaponIds.includes(id))
  }

  canAcquireShopWeapon(id: WeaponId): boolean {
    return this.player.model.alive &&
      this.cfg.weapons.some((weapon) => weapon.id === id) &&
      !this.inventory.includes(id) &&
      !this.pendingWeaponIds.includes(id)
  }

  /**
   * 武器购买不受两格上限阻止：有空格直接装备，满格则进入待交换队列。
   * 已经买过但未交换的武器也占“已拥有”，避免同一把武器重复进队列。
   */
  acquireShopWeapon(id: WeaponId): boolean {
    if (!this.canAcquireShopWeapon(id)) return false
    if (this.inventory.length < 2) {
      this.inventory.push(id)
      if (this.equip(id, true)) return true
      this.inventory.pop()
      return false
    }
    this.pendingWeaponIds.push(id)
    return true
  }

  get pendingWeapons(): readonly WeaponId[] {
    return this.pendingWeaponIds
  }

  /** 与普通奖励武器相同的槽位替换；成功后从待交换队列移除。 */
  exchangePendingWeapon(slot: number): boolean {
    const id = this.pendingWeaponIds[0]
    if (!id || !this.replaceWeapon(slot, id)) return false
    this.pendingWeaponIds.shift()
    return true
  }

  pickupWeapon(id: WeaponId): boolean {
    return this.grantWeapon(id)
  }
  pickupPulse(): boolean {
    return this.grantWeapon('pulse')
  }
  grantRandomWeapon(): WeaponDef | null {
    const available = this.cfg.weapons.filter((w) => !this.inventory.includes(w.id))
    if (this.inventory.length >= 2 || !available.length) return null
    const weapon = available[this.weaponRng.between(0, available.length - 1)]!
    this.grantWeapon(weapon.id)
    return weapon
  }
  /**
   * 按类别随机发一把武器。BOSSRUSH 开局要求「一把近战 + 一把远程」，
   * 所以调用方分别传 `w.mode === 'melee'` 与 `w.mode !== 'melee'`。
   * 随机流仍是本局 `weaponRng`，同种子可复现。
   */
  grantRandomWeaponMatching(match: (weapon: WeaponDef) => boolean): WeaponDef | null {
    const available = this.cfg.weapons.filter((w) => !this.inventory.includes(w.id) && match(w))
    if (this.inventory.length >= 2 || !available.length) return null
    const weapon = available[this.weaponRng.between(0, available.length - 1)]!
    this.grantWeapon(weapon.id)
    return weapon
  }
  private grantWeapon(id: WeaponId): boolean {
    if (!this.player.model.alive || this.inventory.length >= 2 || this.inventory.includes(id))
      return false
    const weapon = this.cfg.weapons.find((w) => w.id === id)
    if (!weapon) return false
    this.inventory.push(id)
    this.equip(id, true)
    return true
  }
  /**
   * 进入一局时应用 D4 永久成长。
   *
   * 这一步发生在第一帧之前；局内核心循环不会再次读取存档。
   * 生命、能量和护盾都以成长后的上限“满状态”开始，随后局内奖励只提高上限，
   * 不会顺手回满。
   */
  applyPermanentRunStats(permanent: PermanentRunStats): void {
    this.permanent = {
      maxHp: Math.max(1, Math.round(permanent.maxHp)),
      maxStamina: Math.max(1, Math.round(permanent.maxStamina)),
      maxShield: Math.max(0, Math.round(permanent.maxShield)),
      attackSpeedPct: Math.max(0, permanent.attackSpeedPct),
      moveSpeedPct: Math.max(0, permanent.moveSpeedPct),
      energyRegenPct: Math.max(0, permanent.energyRegenPct),
    }
    this.stats = deriveStats(
      this.bundle.balance,
      this.cfg,
      this.weapon,
      this.rewardDefs,
      this.rewards.stacks,
      this.permanent,
      this.temporaryAttackSpeedPct,
      this.temporaryMoveSpeedPct,
      this.temporaryDamagePct,
    )
    this.player.model.applyRunStartStats(
      this.stats.maxHp,
      this.stats.moveSpeed,
      this.stats.iframeMs,
    )
    this.player.applyRunStartStaminaLimit(this.stats.maxStamina)
    this.player.applyEnergyRegenBonus(this.permanent.energyRegenPct)
    this.player.model.applyMaxShield(this.permanent.maxShield + this.skillShieldCapacity)
  }
  configureCharacterSkill(config: CharacterSkillConfig): void {
    const wasChess = !!this.skill?.chess
    if (config.kind === 'chess' && !wasChess) {
      if (!this.cfg.weapons.some(w=>w.id==='go_stone')) this.cfg.weapons.push(this.scene.cache.json.get('yichuan.json').weapon)
      this.inventory[0]='go_stone'; this.equip('go_stone',true)
    } else if (wasChess && config.kind !== 'chess') {
      const slot=this.inventory.indexOf('go_stone'); if(slot>=0) this.inventory[slot]='pencil'
      this.equip(this.inventory[0]!,true); this.cfg.weapons=this.cfg.weapons.filter(w=>w.id!=='go_stone')
    }
    this.skill?.destroy()
    this.temporaryAttackSpeedPct = 0
    this.temporaryMoveSpeedPct = 0
    this.temporaryDamagePct = 0
    this.skillShieldCapacity = 0
    this.player.model.applyMaxShield(this.permanent.maxShield)
    this.skill = new CharacterSkill(
      {
        scene: this.scene,
        clock: this.clock,
        player: this.player,
        enemies: this.enemies,
        stoneSound: (heavy) => this.audio.stone(heavy),
        crossesSolid: (from, to, radius) => this.bossMovementLocked() || earliestObstacleHit(
          this.terrain.solidHitTime(from, to, radius),
          this.stageColliders.barrierHitTime(from, to, radius),
        ) !== null,
        setTemporaryAttackSpeed: (pct) => {
          this.temporaryAttackSpeedPct = pct
          this.recompute()
        },
        setTemporaryMoveSpeed: (pct) => {
          this.temporaryMoveSpeedPct = pct
          this.recompute()
        },
        setTemporaryDamage: (pct) => {
          this.temporaryDamagePct = pct
          this.recompute()
        },
        setSkillShieldCapacity: (amount) => {
          this.skillShieldCapacity = Math.max(0, amount)
          this.player.model.applyMaxShield(this.permanent.maxShield + this.skillShieldCapacity)
        },
        restoreSkillShield: (amount) => {
          this.player.model.restoreFromPickup('shield', amount)
        },
      },
      config,
    )
  }
  get openingChess() { return this.rewardClaimFloor === 'opening' ? this.skill?.chess : null }
  activateSkill(aim: { x: number; y: number }): boolean {
    if (this.bossMovementLocked()) return false
    const activated = this.skill?.activate(aim) ?? false
    if (activated) {
      // 布棋独占左键；其他技能保留上游持续普攻行为。
      if (this.skill?.chess) { this.player.showChessCast(); this.weapons.stopFiring() }
      this.audio.setPerformanceActive(this.skill?.isPerforming() === true)
      this.voice.play('skill')
      this.talentCombat.skill(aim)
    }
    return activated
  }
  playPerformanceSong(color: SongColor): boolean {
    return this.playPerformanceSongEffect(color) !== null
  }

  /** 触摸端需要知道这一下是否踩中节拍，用来显示一次性的命中/未命中反馈。 */
  playPerformanceSongEffect(color: SongColor): SongEffect | null {
    if (this.bossMovementLocked() || this.clock.paused || this.clock.frozen) return null
    const result = this.skill?.playSong(color) ?? null
    if (result) this.talentCombat.skill(this.aim)
    this.audio.setPerformanceActive(this.skill?.isPerforming() === true)
    return result
  }
  isPerforming(): boolean {
    return this.skill?.isPerforming() ?? false
  }
  stopPerformance(): boolean {
    const stopped = this.skill?.stopPerformance() ?? false
    if (stopped) this.audio.setPerformanceActive(false)
    return stopped
  }
  clearRoomSkillObjects(): void {
    this.skill?.clearRoom()
  }
  skillStatus(): SkillStatus | null {
    return this.skill?.status() ?? null
  }
  /** 首领死亡、清房或换层时撤销全部临时控制，不调整角色基础速度。 */
  resetBossPlayerControl(): void {
    this.bossSpeedMultiplier = 1
    this.bossSlowUntilMs = 0
    this.bossStunnedUntilMs = 0
    this.bossForcedVelocity = null
    this.player.clearMovementInertia()
  }
  private bossMovementLocked(): boolean {
    return this.clock.nowMs < this.bossStunnedUntilMs || this.bossForcedVelocity !== null
  }
  private recompute(): void {
    this.stats = deriveStats(
      this.bundle.balance,
      this.cfg,
      this.weapon,
      this.rewardDefs,
      this.rewards.stacks,
      this.permanent,
      this.temporaryAttackSpeedPct,
      this.temporaryMoveSpeedPct,
      this.temporaryDamagePct,
    )
    this.stats = this.talents.stats(this.stats,this.player.model,this.clock.nowMs)
    this.stats.cooldownMs=Math.max(this.bundle.balance.baseline.bullet.fireIntervalMs*this.weapon.cooldownScale/this.cfg.limits.fireRateScale,this.stats.cooldownMs)
    this.stats.moveSpeed=Math.min(this.bundle.balance.baseline.player.speed*this.cfg.limits.moveScale,this.stats.moveSpeed)
    this.skill?.setCooldownScale(this.talents.skillScale())
    this.player.model.applyStats(this.stats.maxHp, this.stats.moveSpeed, this.stats.iframeMs)
    this.player.applyStaminaLimit(this.stats.maxStamina)
  }
  choose(id: string): boolean {
    if (!this.player.model.alive || !this.reasons.has('reward')) return false
    const token=this.rewards.roomId,previousHp=this.player.model.hp,previousMax=this.player.model.maxHp
    const reward=this.rewards.choose(id)
    if(!reward||token===null)return false
    this.recompute()
    if(reward.talent?.kind==='glass')this.player.model.hp=Math.max(1,Math.min(this.player.model.maxHp,previousHp/previousMax*this.player.model.maxHp))
    this.talentCombat.acquired()
    if(reward.talent)this.talentAura?.acquire(reward.talent.kind)
    this.bus.emit('reward_selected',{runId:this.runId,roomId:token,rewardId:id,stacks:this.rewards.stacks.get(id)!})
    this.voice.play('reward')
    if(this.rewardHost!==null){
      this.talents.claim(this.rewardClaimFloor)
      this.rewardRemaining--
      if(this.rewardRemaining>0){this.nextTalentOffer();return true}
      this.finishTalentOffer()
    }else{
      this.resume('reward')
      this.bus.emit('reward_finished',{runId:this.runId,roomId:token,reason:'selected'})
    }
    return true
  }
  setTalentFloor(layer:number,finale=false):void{this.talentLayer=layer;this.talentFinale=finale;this.talents.inCombat=false}
  beginTalentRoom(roomId:string,boss=false):void{this.talentBoss=boss;this.talentCombat.beginRoom(this.talentLayer+':'+(this.talentFinale?'finale:':'main:')+roomId)}
  /** 面板未能显示时的兜底：清掉 reward 暂停并结束本次选择，避免永久冻结。 */
  abortReward():boolean{
    if(!this.reasons.has('reward')||this.rewardHost===null)return false
    this.finishTalentOffer()
    return true
  }
  offerOpeningTalent():void{
    if(!this.cfg.talents||this.talents.claimed('opening')||this.rewards.roomId!==null)return
    this.rewardBossRush=false
    this.rewardHost='opening';this.rewardClaimFloor='opening';this.rewardRemaining=1;this.nextTalentOffer()
  }
  /**
   * BOSSRUSH 击败首领后的天赋奖励。与 `offerTalentRoom()` 分开：
   * 那边按 `floorChoices`（闯关三层）配额发，这边按「升级了几级 × 每级几次」发，
   * 且不读那张三层表。`maxOwned` 上限仍由配置统一管。
   */
  offerBossRushTalents(count:number,floor:number):boolean{
    if(!this.cfg.talents||count<=0)return false
    const remaining=Math.min(count,Math.max(0,this.cfg.talents.maxOwned-this.talents.owned.length))
    if(remaining<=0)return false
    this.rewardBossRush=true
    this.rewardBossRushFloor=floor
    this.rewardHost='bossrush:'+floor
    this.rewardClaimFloor='bossrush:'+floor
    this.rewardRemaining=remaining
    this.nextTalentOffer()
    return true
  }
  private offerTalentRoom(roomId:string):void{
    this.rewardBossRush=false
    this.talentCombat.finishRoom()
    const rules=this.cfg.talents!,scope=String(this.talentLayer),quota=rules.floorChoices[this.talentLayer-1]??0,claimed=this.talents.claimed(scope)
    const count=this.talentFinale?0:this.talentBoss?Math.max(0,quota-claimed):(claimed<quota-1?1:0)
    if(!count||this.talents.owned.length>=rules.maxOwned){this.bus.emit('reward_finished',{runId:this.runId,roomId,reason:'empty'});return}
    this.rewardHost=roomId;this.rewardClaimFloor=scope;this.rewardRemaining=Math.min(count,rules.maxOwned-this.talents.owned.length);this.nextTalentOffer()
  }
  private nextTalentOffer():void{
    const token=this.rewardClaimFloor+':talent:'+this.rewardSequence++
    const floorPicksLeft = this.rewardClaimFloor === 'opening' || this.rewardBossRush ? Infinity
      : (this.cfg.talents!.floorChoices[this.talentLayer - 1] ?? 0) - this.talents.claimed(this.rewardClaimFloor)
    const options=this.rewards.offer(token,this.weapon.id,this.player.model.hp,this.player.model.maxHp,(reward)=>this.rewardChanges(reward).length>0,floorPicksLeft)
    if(!options?.length){while(this.rewardRemaining-->0)this.talents.claim(this.rewardClaimFloor);this.finishTalentOffer();return}
    this.pause('reward')
    this.bus.emit('reward_offered',{runId:this.runId,roomId:token,ids:options.map((reward)=>reward.id)})
  }
  private finishTalentOffer():void{
    const roomId=this.rewardHost
    this.rewardHost=null;this.rewardRemaining=0;this.rewardBossRush=false
    this.resume('reward')
    if(roomId!==null)this.bus.emit('reward_finished',{runId:this.runId,roomId,reason:'selected'})
  }
  rerollRewards():boolean{
    if(!this.reasons.has('reward')||this.rewards.roomId===null)return false
    const roomId=this.rewards.roomId,options=this.rewards.reroll()
    if(!options)return false
    this.bus.emit('reward_offered',{runId:this.runId,roomId,ids:options.map((reward)=>reward.id)})
    return true
  }
  get rewardLocation():string{return this.rewardBossRush?('BOSSRUSH · 第 '+this.rewardBossRushFloor+' 层 · 首领已击败'):this.rewardClaimFloor==='opening'?'出发准备':this.talentFinale?'最终战':('第'+this.talentLayer+'层 · 战斗完成')}

  rewardChanges(r: RewardDef): { label: string; before: string; after: string }[] {
    if (r.talent) {
      const weapons=this.inventory.map((id)=>this.cfg.weapons.find((weapon)=>weapon.id===id)!).filter(Boolean)
      if(this.talents.owned.length>=(this.cfg.talents?.maxOwned??Infinity)||!talentApplicable(r,weapons,this.player.model.maxShield,this.skill!==null))return []
      return [{label:'新增能力',before:'未获得',after:r.headline??r.name}]
    }
    const next = new Map(this.rewards.stacks)
    next.set(r.id, (next.get(r.id) ?? 0) + 1)
    const after = deriveStats(
      this.bundle.balance,
      this.cfg,
      this.weapon,
      this.rewardDefs,
      next,
      this.permanent,
      this.temporaryAttackSpeedPct,
      this.temporaryMoveSpeedPct,
      this.temporaryDamagePct,
    )
    const display = (value: number) => Number(value.toFixed(2)).toString()
    const metrics: {
      key: keyof EffectiveStats
      label: string
      format: (value: number) => string
    }[] = [
      { key: 'maxHp', label: '生命上限', format: display },
      { key: 'damage', label: '单颗伤害', format: display },
      { key: 'cooldownMs', label: '每秒攻击次数', format: (v) => display(1000 / v) + ' 次/秒' },
      { key: 'pellets', label: '每次射击弹丸', format: (v) => display(v) + ' 颗' },
      { key: 'maxStamina', label: '能量上限', format: display },
      { key: 'moveSpeed', label: '移动速度', format: (v) => display(v) + ' px/s' },
      { key: 'iframeMs', label: '受击保护', format: (v) => display(v / 1000) + ' 秒' },
      { key: 'bulletSpeed', label: '弹丸速度', format: display },
      { key: 'spreadDeg', label: '散布', format: (v) => display(v) + '°' },
    ]
    const hidden =
      this.weapon.mode === 'melee'
        ? new Set<keyof EffectiveStats>(['bulletSpeed', 'spreadDeg', 'pellets'])
        : new Set<keyof EffectiveStats>()
    return metrics
      .filter((m) => !hidden.has(m.key) && after[m.key] !== this.stats[m.key])
      .map((m) => ({
        label: m.label,
        before: m.format(this.stats[m.key]),
        after: m.format(after[m.key]),
      }))
  }
  rewardDescription(r: RewardDef): string {
    const changes = this.rewardChanges(r).map((c) => c.label + ' ' + c.before + ' → ' + c.after)
    return r.description + '\n' + changes.join('；')
  }

  /**
   * 影分身首领借用的武器快照。玩家持近战时回退到起始手枪：
   * 近战的 `bulletSpeed`/`pellets` 不是可射击参数，直接快照会让影子开不出弹。
   */
  shadowWeapon(): { weapon: WeaponDef; stats: EffectiveStats } {
    if (this.weapon.mode !== 'melee') return { weapon: this.weapon, stats: this.stats }
    const weapon = this.cfg.weapons.find((w) => w.id === 'pencil')!
    const stats = deriveStats(
      this.bundle.balance,
      this.cfg,
      weapon,
      this.rewardDefs,
      this.rewards.stacks,
      this.permanent,
      this.temporaryAttackSpeedPct,
    )
    return { weapon, stats }
  }
  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.skill?.destroy()
    this.skill = null
    this.scene.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.beforePhysics, this)
    this.scene.input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this)
    this.scene.input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this)
    window.removeEventListener('blur', this.onBlur)
    document.removeEventListener('visibilitychange', this.onVisibility)
    for (const off of this.unsubs) off()
    this.playerCollider.destroy()
    this.stageColliders.destroy()
    for (const collider of this.waterColliders) collider.destroy()
    for (const zone of this.waterZones) zone.destroy()
    this.voice.destroy()
    this.audio.destroy()
    this.lighting.destroy()
    this.talentCombat.destroy()
    this.talentAura?.destroy()
    this.weapons.destroy()
    this.drops.destroy()
    this.feedback.destroy()
    this.enemies.destroy()
    this.player.destroy()
    this.bus.clear()
  }
}

