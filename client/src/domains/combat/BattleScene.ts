import { TalentHud } from './TalentHud'
import Phaser from 'phaser'
import {
  preloadAssets,
  ensurePlaceholderTextures,
  registerAnimations,
  textureKeyFor,
} from '@/core/assets'
import { DIFFICULTIES, parseConfigBundle, type ConfigBundle, type Difficulty } from '@/core/config'
import type { EnemyKind, RunResultCommitted } from '@/core/events'
import { Rng } from '@/core/rng'
import { hideLoading, setLoadingProgress, showLoading } from '@/core/loadingOverlay'
import {
  parseCombatConfig,
  parseRewards,
  type CombatConfig,
  type RewardDef,
  type WeaponId,
} from '@/domains/combat/config'
import { parseLeaderboardConfig } from '@/domains/meta/leaderboard/leaderboardConfig'
import { submitRunScore } from '@/domains/meta/leaderboard/leaderboardService'
import { CombatSession } from '@/domains/combat/CombatSession'
import { CoopTransport, type WebSocketLike } from '@/domains/coop/transport'
import { CoopRuntime, type CoopPose, type CoopOwnState } from '@/domains/coop/runtime'
import { RemotePlayer } from '@/domains/coop/RemotePlayer'
import { RemoteEnemies } from '@/domains/coop/RemoteEnemies'
import { RemoteShots } from '@/domains/coop/RemoteShots'
import { RemoteEnemyShots } from '@/domains/coop/RemoteEnemyShots'
import type { CoopMessage, WorldStateMsg } from '@/domains/coop/protocol'
import { RewardPanel } from '@/domains/combat/RewardPanel'
import { roomPlan } from '@/domains/combat/balance'
import { StatusHud } from '@/domains/combat/StatusHud'
import { GameCursor } from '@/domains/combat/GameCursor'
import { campusKey } from '@/domains/combat/uiSkin'
import { StageBackground } from './StageBackground'
import {
  parseStageCollisions,
  stageGeometry,
  type StageCollisionConfig,
} from './StageGeometry'
import {
  arenaOf,
  buildDungeonStages,
  chestSpotAtCenter,
  chestSpotIn,
  clampPointInsideRoom,
  FLOOR_STAGE,
  floorSeeds,
  roomAt,
  roomEnterInset,
  roomIdsOf,
  type DungeonRoom,
  type DungeonStages,
} from './DungeonStages'
import { doorShouldBeClosed } from '@/domains/procgen/roomFlow'
import {
  FLOORS_CONFIG_NAME,
  ROOMS_CONFIG_NAME,
  roomHasChest,
  roomsConfigFromCache,
  type RoomsConfig,
} from '@/domains/procgen/config'
import {
  FLOOR_PLAN_BOSSRUSH_BOSS_NAME,
  FLOOR_PLAN_BOSSRUSH_SHOP_NAME,
  FLOOR_PLAN_FILES,
  floorPlanFromCache,
  floorPlansForRun,
  type RunFloorPlans,
} from '@/domains/procgen/gen/floorPlan'
import { ROOM_KIND_LABELS } from '@/domains/procgen/model/types'
import { containsPoint } from '@/domains/procgen/model/rect'
import { Minimap } from './Minimap'
import { FloorExit } from './FloorExit'
import { AnomalyGate } from './AnomalyGate'
import { ElevatorPanel } from './ElevatorPanel'
import { FloorProgress, stairPadSpots } from './Stairwell'
import { FirstBossLoot } from '@/domains/combat/FirstBossLoot'
import { ShopWorld } from '@/domains/combat/ShopWorld'
import { LoadoutHud } from '@/domains/combat/LoadoutHud'
import { SkillHud } from '@/domains/combat/SkillHud'
// —— 局外成长（D4）的两个界面组件：暂停菜单、结算界面 ——
//
// 这两个都是**可复用组件**（不是场景），接法就是宿主给一个 `host` 对象：
// 「暂停语义」「这一局打了多少」由战斗场景提供，界面与规则归 D4。
// 它们本来只能在测试场里跑（`?arena=d4_pause` / `?arena=d4_settlement`），
// 这里接上之后才是产品里的那一份。
import {
  META_CONFIG_NAME,
  META_CONFIG_URL,
  parseMetaConfig,
  type MetaConfig,
} from '@/domains/meta/metaConfig'
import { CHARACTERS, characterById } from '@/domains/meta/catalog'
import { PauseOverlay } from '@/domains/meta/pause/PauseOverlay'
import { EncounterCodexOverlay } from '@/domains/meta/codex/EncounterCodexOverlay'
import { ProfileStore } from '@/domains/meta/profile/ProfileStore'
import {
  LocalStorageProfileStorage,
  MemoryProfileStorage,
} from '@/domains/meta/profile/storage'
import {
  effectiveMaxEnergy,
  effectiveMaxHp,
  effectiveMaxShield,
  effectiveStats,
  skillLevelOf,
  trackKey,
  type RunInput,
} from '@/domains/meta/progress/progress'
import { RunLedger } from '@/domains/meta/run/RunLedger'
import { ShopRun } from '@/domains/meta/shop/ShopRun'
import {
  SHOP_PRICES_CONFIG_NAME,
  SHOP_PRICES_CONFIG_URL,
  parseShopPrices,
  type ShopPricesConfig,
} from '@/domains/meta/shop/shopConfig'
import { D4SettlementAdapter } from '@/domains/meta/settlement/D4SettlementAdapter'
import { RunFlow } from './RunFlow'
import { BossReinforcements } from './BossReinforcements'
import { BossEncounterController } from './BossEncounterController'
import { bossArenaBoundsFromRect } from './BossArenaBounds'
import { parseBossSkillsTable, type BossSkillsTable } from './BossSkillRuntime'
import { parseBossPools, pickLayerBosses, type BossPicks } from './bossPools'
import {
  BOSS_RUSH_CONFIG_NAME,
  BossRushRun,
  parseBossRushConfig,
  type BossRushConfig,
} from './BossRushRun'
import { TouchControls } from './TouchControls'
import {
  coneAimTarget,
  coneOutline,
  DEFAULT_MOBILE_AIM,
  nearestAimTarget,
  type AimPoint,
  type AimTarget,
  type MobileAimConfig,
} from './mobileAim'
import {
  readInputModePreference,
  readInputSignals,
  resolveInputMode,
} from '@/core/input/deviceMode'
import { isMobileLike } from '@/core/mobileShell'

/**
 * 「够得着」的距离门槛（世界像素）。**量的是到目标矩形的最短距离**，贴着它才是 0。
 *
 * ★ 改了（2026-10-21，整层连续）：原来它量的是**门**（`DOOR_REACH`，站在门口按 F 过门）。
 * 现在门是**走过去就行**的实体（见 `DungeonStages.ts` 文件头），没有"门前按 F"这件事了，
 * 于是它只剩一个用处：**「下一层」的入口** —— 那个入口按设计就是要站上去的。
 */
const EXIT_REACH = 50

/** 刷怪时要求怪物中心离墙至少这么远（世界像素）。比怪物半径大一点，别一出生就嵌在墙里。 */
const ENEMY_CLEARANCE = 26

/**
 * 刷怪点离**玩家进这间房时站的位置**至少这么远（世界像素）。
 *
 * 4 格。比 `rooms.json` 的 `spawnPointMinGap`（80px，那是两个刷怪点之间）大一倍 ——
 * 玩家比怪胖、而且刚推门进来那一下是躲不开的，给的距离要比怪与怪之间宽。
 *
 * ★ 改了（2026-10-21）：量的是**玩家现在站的地方**，不再是 `spawnPoints[0]`。
 * `spawnPoints[0]` 是「离房间中心最近的那个点」，那是「一间房 = 一关」时期的写法 ——
 * 那时玩家被**空投**到那个点上，所以它等于玩家的位置。整层连续之后玩家是**走进来的**，
 * 从哪扇门进来就站在哪边，`spawnPoints[0]` 通常离他远远的。
 */
const SAFE_SPAWN_GAP = 160

/**
 * ## ★ 2026-10-21：从「一间房 = 一关」改成「**整层连续**」
 *
 * 这个场景原来把一个 `StageCollisionConfig` 的第 n 关读成「第 n 间房」，
 * 过门 = `enterStage(下一间)`：换一整张几何、把玩家空投到那一间的落脚点、
 * 相机钉死在那一间的取景框里。整层连续之后这些**全部没有了**：
 *
 * | | 上一版 | 现在 |
 * |---|---|---|
 * | `stage` | 「第几间」（1 起），是**状态** | 没了。几何整层一份、永不更换 |
 * | 玩家在哪 | 就是 `stage` | `roomOrder`，**每帧由 `roomAt()` 现算**，`-1` = 走廊 |
 * | 过门 | 站门口按 `F` | **走过去**。门是 `StageColliders` 里可开关的挡板 |
 * | 相机 | `fitCamera()` 把整张图塞进屏幕，`stopFollow()` | **1:1 跟随玩家**（`cfg.camera`） |
 * | 出生点 | 本间房中心附近那个刷怪点 | **楼梯间门外的走廊上**（`DungeonStages.spawn`） |
 * | 清房 | 「本间」= 当前 stage | 「**我站着的这一间**」= `roomAt()` 给的那一间 |
 * | 门什么时候开 | 选完强化 → `doorOpen = true` | 那一间**不在战斗**里（`doorShouldBeClosed`） |
 *
 * ⚠️ **最容易漏的一条：清房判定必须是「这一间里的怪」，不是「全图的怪」。**
 * 整层只有一间的怪是活的（进门才刷、出生点只有一个），所以今天两者数值上相同 ——
 * 但写成「全图」之后，一个被挤出墙外的怪的处置、以及将来任何一次「同时两间在打」
 * 都会把别的房间的怪算进来，表现是「这间明明清完了，门不开」。
 */
export interface BattleSceneData {
  difficulty?: Difficulty
  characterId?: string
  /**
   * `campaign` = 原来的三层闯关（默认）；`bossrush` = 八层首领连战。
   *
   * BOSSRUSH 的入口在「出发准备」页，和「开始闯关」并列；两者共用角色、
   * 难度与种子，区别只在 `create()` 里走哪一条流程。
   */
  mode?: 'campaign' | 'bossrush'
  /**
   * 本局种子。**由「出发准备」页传入**（玩家在那里看过/改过）；
   * 不传时退回 URL 的 `?seed=`，再没有就随机。
   */
  seed?: number
  /** 测试场专用：使用内存档并开放角色 / 技能等级调试。 */
  skillLab?: boolean
  skillLabCharacterId?: string
  skillLabLevel?: number
  /** 主菜单传入的共享档;测试场不传,战斗自己新建。 */
  store?: ProfileStore
  /** 联机人数：1 = 单人（默认），2 = 房主侧的 2 人合作。 */
  coopPlayerCount?: number
  /** 联机角色（房主/访客）；不传 = 单人。 */
  coopRole?: 'host' | 'guest'
  /** 联机房间码。 */
  roomCode?: string
}

export interface SkillLabState {
  characterId: string
  characterName: string
  skillName: string
  level: number
  difficulty: Difficulty
  difficultyLabel: string
  lines: readonly string[]
}

export class BattleScene extends Phaser.Scene {
  private scenery!: StageBackground
  private loot!: FirstBossLoot
  private shopWorld!: ShopWorld
  private shopRun!: ShopRun
  private shopPrices!: ShopPricesConfig
  private loadout!: LoadoutHud
  private skillHud!: SkillHud
  private difficulty: Difficulty = 'normal'
  /** 联机人数：1 = 单人（默认），2 = 房主侧的 2 人合作。驱动怪物/奖励缩放。 */
  private coopPlayerCount = 1
  /** 联机角色：无 = 单人；`host` = 房主（跑模拟广播快照）；`guest` = 访客（发输入渲染房主）。 */
  private coopRole: 'host' | 'guest' | null = null
  /** 联机房间码；`coopRole` 非空时才有。 */
  private coopRoomCode = ''
  private coopTransport: CoopTransport | null = null
  private coopRuntime: CoopRuntime | null = null
  private remotePlayer: RemotePlayer | null = null
  /** 访客：房主权威敌人的真实美术渲染（不再跑本地刷怪/AI）。 */
  private remoteEnemies: RemoteEnemies | null = null
  /** 访客：房主子弹渲染（队友开火看得见）。 */
  private remoteShots: RemoteShots | null = null
  /** 访客：敌方弹幕渲染（房主权威快照）。 */
  private remoteEnemyShots: RemoteEnemyShots | null = null
  private coopLastEnemySendMs = 0
  private coopLastShotsSendMs = 0
  private coopLastWorldSendMs = 0
  private coopLastLootSendMs = 0
  private coopLastLootKey = ''
  private coopLastWorldKey = ''
  private coopLastBuildSendMs = 0
  private coopReconnect: (() => void) | null = null
  private coopConnectAttempts = 0
  /** 联机：对方角色 id（显示角色名）。 */
  private coopPeerCharacterId: string | null = null
  /** 房主：访客权威血量（由房主结算接触伤害与复活）。 */
  private coopGuestHp = 0
  private coopGuestMaxHp = 0
  private coopGuestHpInitialized = false
  /** 房主：刚复活访客，忽略在途的 hp=0 输入，直到访客回报 hp>0。 */
  private coopGuestRevivePending = false
  private coopGuestReviveSeq = 0
  /** 房主：开箱事件订阅（dispose 时退订）。 */
  private coopUnsubChest: (() => void) | null = null
  /** 房主：刷宝箱事件订阅。 */
  private coopUnsubChestSpawn: (() => void) | null = null
  /** 双方：拾取武器事件订阅。 */
  private coopUnsubWeapon: (() => void) | null = null
  /** 访客：请求房主执行权威动作（开箱 / 替换掉落）。 */
  private coopUnsubAction: (() => void) | null = null
  /** 访客：替换武器掉落同步。 */
  private coopUnsubReplace: (() => void) | null = null
  /** 房主：救援进度（毫秒），按互动键开始、站尸体旁累积到配置时间复活，离开归 0。 */
  private coopReviveMs = 0
  /** 房主：是否已按互动键开始救援（未按键不自动救）。 */
  private coopReviveActive = false
  /** 访客：房主广播的「正在救援」状态。 */
  private coopReviving = false
  /** 访客：房主是否已阵亡（来自广播）。 */
  private coopHostDead = false
  /** 房主：访客最后位置（阵亡时作为尸体位置）。 */
  private coopGuestLastPos: { x: number; y: number } | null = null
  /** 联机提示文字（对方掉线 / 访客阵亡等）。 */
  private coopNotice: Phaser.GameObjects.Text | null = null
  /** 「出发准备」页选好的种子。`init()` 每次重开都会重置：从菜单进来才有，场景自重启时为 `undefined`。 */
  private launchSeed: number | undefined
  private skillLab = false
  private skillLabCharacterId: string | undefined
  private skillLabLevel = 1
  private sharedStore: ProfileStore | undefined
  private session!: CombatSession
  /**
   * 本局是否已经构造过 `CombatSession`。`applyArena()` 用它区分“新开一局”和
   * “局内换层”：重开场景时 `session` 字段还指着上一局已销毁的对象，只看
   * `session !== undefined` 会误判成换层，BOSSRUSH 的 7600×2400 就会被拿来和
   * 新配置的 1344×832 比较而抛错（第二次进 BOSSRUSH 卡死的第二个原因）。
   */
  private sessionStarted = false
  private rewardPanel!: RewardPanel
  private cursor!: GameCursor
  /** 触摸模式 HUD；桌面为 null。 */
  private touchControls: TouchControls | null = null
  private weaponChoiceMode: 'loot' | 'shop' | null = null
  /** 移动端 reward 暂停但面板不可用时的计时起点；用于防止永久冻结。 */
  private rewardPanelUnusableSince: number | null = null
  private touchAimGfx: Phaser.GameObjects.Graphics | null = null
  private touchMove: { x: number; y: number } = { x: 0, y: 0 }
  private touchSkillAim: { x: number; y: number } | null = null
  /** 攻击键按住时不要被摇杆方向覆盖瞄准。 */
  private touchAttackHeld = false
  private stageConfig!: StageCollisionConfig
  private cfg!: CombatConfig
  private bundle!: ConfigBundle
  private rewardDefs!: RewardDef[]
  private statusHud!: StatusHud
  private notice!: Phaser.GameObjects.Text
  private skillBanner!: Phaser.GameObjects.Text
  /** `performance.now()` 时间点；技能开启提示的淡出终点。 */
  private skillBannerUntil = 0
  private deathNotice!: Phaser.GameObjects.Text
  private runCoinHud!: Phaser.GameObjects.Container
  private runCoinText!: Phaser.GameObjects.Text
  private gameWon = false
  /**
   * 玩家**现在在哪一间**（`Room.order`）。`-1` = **在走廊里**。
   *
   * ★ 改了（2026-10-21，整层连续）：原来是 `stage`（「第几间」，1 起），
   * 而它的作用不止是"在哪" —— `enterStage(stage)` 拿它**换整张几何**
   * （一间房一关）。整层连续之后几何**整层只有一份、永远不换**，
   * 于是它的含义缩回一件事：**玩家站在哪一间里**。而这件事每帧都变
   * （走过去就变了），所以它在 `update()` 里由 `roomAt()` 现算。
   *
   * ⚠️ **`-1` 而不是 `0`**：`0` 是楼梯间，是个真实存在的房间号。
   * 用 `0` 当「不在任何一间里」的话，玩家一出生（在走廊上）就会被判成
   * 「在楼梯间里」，而那会让楼梯间在第一帧就被标成「已进过」、
   * 顺带把它的门当成"打完了"。走廊里没有房间号，所以需要一个房间号之外的哨兵值。
   */
  private roomOrder = -1
  /**
   * 这一层楼的生成结果（D2）。**整层连续**：`stages` 里**只有一关**（整层），
   * `rooms` 是这一层**每一间房**的逐间信息（几间、什么关别、刷怪点在哪、门开在谁身上）。
   * 拆法见 `DungeonStages.ts` 的文件头。
   *
   * ⚠️ 一局有**多层**楼（`arena.maxStages`），所以它会被整个换掉 ——
   * `loadFloor()` 是唯一该改它的地方。
   */
  private dungeon!: DungeonStages
  /**
   * D2 的 `rooms.json`。★ 新增（v5）：原来是每层现算一份
   * （`roomsConfigWithRoomCount(缓存, 房间数, 侧室数)`），现在**整局一份就够** ——
   * 房间数不再是这里给的参数，几何全在 `floor-plan.json` 里。
   *
   * 三处用它：`buildFloor()` 交给 D2 的生成器、`Minimap` 用来问「这一间打不打架」
   * （`roomFillColor`）、`roomPlan()` 的强度倍数要 `budgetBase`。
   * **别在哪一层现读缓存** —— 那会多出一处「配置从哪儿来」。
   */
  private rooms!: RoomsConfig
  /**
   * **每一层**的平面图（已解析），按层号排 —— `plans[n - 1]` 是第 `n` 层。
   * 与种子无关：同一层每次生成长得一样，变的是内容。
   *
   * ★ 改了（2026-10-22）：原先是**一个** `plan` —— 「几何整局一份，换层只换内容」。
   * 用户要的是「进入游戏先是 YF3，下一层是 YF6」，于是换层**整层换掉几何**。
   * 哪一层走哪张图不在这里决定（那是配置：`floors.json`），这里只拿那一串。
   *
   * ⚠️ ★ 改了（2026-10-22 晚）：上一版这里写的是「第 2、3 层**是同一张图**，
   * 所以房号在两层之间会重复」—— 三层三张图之后那句话不成立了（1F / 3F / 6F
   * 的房号各是各的，三张都有的只剩楼梯间那一个 `STAIR`）。**但按房号的记账
   * 照旧要清**，理由换成了另一条，而且是更硬的一条：**同一层可以来回走**
   * （上了 3F 还能从楼梯间下回 1F），回到同一层时房号当然**一模一样**。
   * 清理（`loadFloor()`）与还原（`FloorProgress`）是同一件事的两半，
   * 见 `Stairwell.ts` 那个类头上「不还原的后果」。
   */
  private runPlans!: RunFloorPlans
  private bossPicks!: BossPicks
  /**
   * 现在在第几层（1 起）。**这一局打的是「第几层」**。
   *
   * ★ 改了（2026-10-21，整层连续）：原来是「每层自己有一张随机地图、自己的一串房间，
   * 最后一间是本层的首领」—— 三件都不成立了：**一层就是一层楼**，
   * **首领写死在平面图里**（6F 是 `YF604`，16 间里排第 5、离末位很远），
   * 每层变的只是**内容**（关别、障碍物、刷怪点）。
   *
   * ★ 又改了（2026-10-22）：上一句里「楼整局一份」也没了 —— **三层三张图**
   * （`floors.json`：1F → 2F → 3F → 4F → 5F → 6F），换层连**几何**一起换（`plans`）。
   * 首领房因此**逐层不同**（3F 是 `YF304`、6F 是 `YF604`），别再当成一个全局常量；
   * 而第 1 层（逸夫楼 1F）**一间首领房都没有**（13 间全空房），
   * 所以「本层首领」在这三层里是**可有可无**的 —— 见 `bossDown()`。
   */
  private layer = 0
  /** `'main'` = 1F/第 1—2 层；`'finale'` = 奶龙最终战。 */
  private zone: 'main' | 'finale' = 'main'
  /** 这一局是普通闯关还是 BOSSRUSH。整局不变，只在 `init()` 里设。 */
  private mode: 'campaign' | 'bossrush' = 'campaign'
  /** BOSSRUSH 的纯规则（顺序 / 成长 / 经验）；普通闯关时为 `null`。 */
  private bossRush: BossRushRun | null = null
  private bossRushConfig: BossRushConfig | null = null
  /** BOSSRUSH 当前正在打（或刚打完）的层号。HUD 与首领名读它，不读 `run.currentFloor`。 */
  private bossRushFloor = 1
  /** 首领已倒下、三个宝箱已出，等玩家走出首领房进商店。 */
  private bossRushWaitingForShop = false
  /** 玩家现在在 BOSSRUSH 的商店房里。 */
  private bossRushInShop = false
  /** 第八层首领已倒下，等最后一批天赋选完再把通关交给 RunFlow。 */
  private bossRushFinalPending = false
  /** 当前加载的是 BOSSRUSH 的哪张图：只有首领房 / 只有商店。 */
  private bossRushArea: 'boss' | 'shop' = 'boss'
  /** 首领房门口 / 商店门口的传送阵；两段流程都靠它按 F 切换。 */
  private bossRushPortal!: AnomalyGate
  private bossRushHud!: Phaser.GameObjects.Container
  private bossRushHudText!: Phaser.GameObjects.Text
  /** 哪些层的池内首领已经死了（按层号 1—2）。第 2 层死后开最终传送阵。 */
  private readonly bossCleared = new Set<number>()
  /**
   * 本局每一层的种子（长度 = `floors()`）。整局共用一条 `runSeed` 派生出来，
   * 于是**报出 `runSeed` 就能复现整局**（推导见 `DungeonStages.floorSeeds()`）。
   */
  private floorSeedList: number[] = []
  /**
   * 楼梯间里那个「**上一层**」入口 —— **它就是前进方向**：打完本层首领才亮，
   * 最后一层不亮（那是通关）。
   *
   * ★ 改了（2026-10-22 晚，用户：「原来的上下概念颠倒，不再是向下的地牢层数，
   * 而是向上的楼层」）：上一版前进 = **下**第 N+1 层（那时层号是「往下挖」的），
   * 现在前进 = **上**第 N+1 层。一局的层号与楼的层号从此是同一个方向
   * （`floors.json`：1F → 2F → 3F → 4F → 5F → 6F），所以「上楼」既是关卡前进、也是字面意思。
   *
   * 位置见 `stairPadSpots()` 的 `up`（那间房的**右侧**，互动点在楼梯图下方，
   * 见 `refreshStairPads()`）。
   *
   * ★ 2026-10-21（用户报的）：它原来亮在**楼梯间门外的走廊上**（= 玩家出生的那个点）。
   * 用户的原话是「打完该层首领后去下一层的路应该出现在楼梯间里，而不是楼梯间门口」——
   * 楼梯间是这一层楼**唯一的上下楼口**，入口摆在门口等于把「中转站」这个名字
   * 挂在一个玩家路过都不必进去的门框上。
   */
  /**
   * ★ 新增（2026-10-22 晚·七）：**电梯能去第几层** —— 「已解锁」= 走到过的最高层。
   *
   * 用户：「可以在电梯间选择层数前往（**仅能前往当前已解锁层数**）」。
   * 解锁的口径就是**走过**：`loadFloor()` 每落一层把这里推到那一层，
   * 于是电梯只会亮起「你到过的地方」，不会把玩家直接送进没打过的楼。
   * `init()` 里回到 1（新的一局从第 1 层开始）。
   */
  private maxLayerReached = 1
  /**
   * ★ 2026-10-23：电梯的**楼层选择面板**（用户：「进去后可以选择楼层（之后楼层比较多），
   * 不然和楼梯没区别」）。原来电梯里摆的是一列方框 —— 和楼梯间同一个交互，
   * 而且楼层一多就摆不下。现在走进电梯间弹这个面板，点一下 / 按数字键就去。
   */
  private elevatorPanel!: ElevatorPanel
  /**
   * 第 3 层池内首领死后，首领房里的**最终传送阵**（通往 8F 奶龙战）。
   * 组件复用 `AnomalyGate`（圆 + 六芒星），但不再有「走过几间房」的解锁条件。
   */
  private finalGate!: AnomalyGate
  private exitUp!: FloorExit
  /**
   * 楼梯间里那个「**下一层**」入口 —— **它就是回去的路**：**第 1 层没有**
   * （下面没有楼），其余每层一直在，**从不看首领**。
   *
   * 用户 2026-10-21：「如果有上一层，在楼梯间里可以回去」（那时方向还是反的），
   * ★ 2026-10-22 晚上下调了个个儿：这一格是「回去」的那一个，位置在
   * `stairPadSpots()` 的 `down`（那间房的**左侧**，互动点在楼梯图下方）。
   *
   * ⚠️ **它和「上一层」是两件事，别合并成一个「换层」入口**：
   * 一个要打完首领才出现、一个从上一层楼那一刻起就在；一个把玩家送到没打过的楼层、
   * 一个送回去。合成一个「按 F 换层」的话，玩家在楼梯间里按下去是上还是下，
   * 只能靠代码里的顺序决定 —— 而那正是「一次按键同时满足两条判据」的经典写法
   * （见 `stairPadSpots()`：两个方框刻意离得比够得着的门槛远）。
   */
  private exitDown!: FloorExit
  /**
   * **每一层各自记着的进度**（进过哪些房、打完哪些房、开过哪些宝箱）。
   *
   * ★ 新增（2026-10-21）：有了「上一层」就必须有它 —— `loadFloor()` 每次换层都要把
   * 那三份记账清干净（换层的理由写在那个函数头上），于是回上一层时得**有地方取回来**。
   * 不取回来的三种表现（都不报错）见 `Stairwell.FloorProgress` 的类注释。
   */
  private readonly progress = new FloorProgress()
  /**
   * **正在战斗**的那些房间（`Room.order`）。门该不该关只读它
   * （判据是 D2 的 `doorShouldBeClosed`，这里是那份判据的输入）。
   *
   * ★ 取代了 v4 的 `doorOpen`（一个布尔：「本间的门开了没有」）。
   * 布尔值表达不了整层：16 间房各有各的门，而每扇门的开关是**按房**判的。
   *
   * 今天**最多只有一个元素**（进门才刷怪，而玩家进不了第二间 —— 门封着），
   * 用集合是因为判据的签名就是集合（`DoorStateInput.combatRooms`），
   * 而传一个「集合，但保证只有一个」比传一个 `order` 更贴判据、也少一处转译。
   */
  private combatRooms = new Set<number>()
  /**
   * 已经进过的房间（`Room.order`）。**回走的房间不该再刷一遍怪** ——
   * 没有这一条，回头再进门就是重打一遍，而「能回头」立刻变成惩罚。
   *
   * ⚠️ **它不等于「打完了」。** 一进门就写进来（封门与刷怪也在那一刻），
   * 而小地图那一行的「走过 N / M 间」问的正是「去过没有」—— 两份是一件事。
   * 「打完了没有」是下面那个 `cleared`，**别再把这一份喂给房号那行字**。
   */
  private visited = new Set<number>()
  /**
   * **打完的**房间（`Room.order`）。喂给观感层（地上的房号、门的颜色）。
   *
   * 与 `visited` 只差一件事，但差在**玩家一眼就能看见的地方**：
   * 普通关推门进去、一只怪都还没打的时候，`visited` 里已经有了、`cleared` 里还没有。
   * 2026-10-21 之前房号读的是 `visited`，于是那一刻地上写着「已清」（用户报的 bug）。
   *
   * **不用打的房（道具关 / 宝箱关）：宝箱开了才算清** —— 它们的「这一间做完了」
   * 就是「东西拿到了」，不是「走进来了」（见 `enterRoom()` 与 `trackChestOpened()`）。
   *
   * ★ 改了（2026-10-21，紧随用户报的「刚进普通关还没打怪就显示已清」）：
   * 原来是**一进门就算清**（理由是「不用打的房一进场就没有悬念了」）。可那几间的
   * 悬念不是打不打，是**箱子里那把武器**——玩家进门、箱子还没开，地上就写着「已清」，
   * 与用户报的那条是同一类错：**「已清」要读作「这间没别的事了」**。
   *
   * 楼梯间（`start`）**永远不进这一份**：它没有可做完的事，它是过道。
   */
  private cleared = new Set<number>()
  /**
   * 道具关 / 宝箱关的宝箱**开过没有**（`Room.order`）。
   *
   * 有它才能做到「宝箱是**这一间**的东西」：没开过 → 每次进来它都在原地；
   * 开过 → 不再出现。少了「开过」这一半就是**一台重抽武器的机器**
   * （出门再进门，宝箱里又是一把随机武器）—— 而房间里那把武器是随机的
   * （`FirstBossLoot.interact()` 走 `chooseRandomWeaponId()`）。
   */
  private lootedRooms = new Set<number>()
  /**
   * 现在场上那个宝箱属于哪一间（`Room.order`）。`null` = 场上没有宝箱。
   *
   * 只用来在离开时**结账**：走之前问一句「它开过没有」，记到 `lootedRooms` 里
   * （见 `settleChest()`）。宝箱是**世界里的东西**，它不属于「现在在哪一间」。
   */
  private chestRoom: number | null = null
  /** 右上角的一层缩略图。**整层走起来很容易走丢**，没有它玩家不知道还剩几间。 */
  private minimap!: Minimap
  /** 本局的楼层种子。**每局都换**，留在场上是为了能复现同一层。 */
  private runSeed = 0
  /**
   * 正在打的那一间（`combatRooms` 里那一个的房间数据）。
   *
   * **和 `roomOrder` 不是一回事**：`roomOrder` 是「我脚底下是哪间」（走出门就变），
   * 这个是「哪一间还没打完」（人走了也还在打）。分开存是为了清房判定有个稳定的主语 ——
   * 用它去数怪，就不会出现「玩家一只脚踏在门口，判据在数和走廊之间来回跳」。
   */
  private activeRoom: DungeonRoom | null = null
  /**
   * 「这一间已经清空」是从哪一刻开始成立的（游戏时钟毫秒）。`null` = 还没清空。
   *
   * ⚠️ **不能见到「怪全死了」就当清完**：最后一只分裂怪死掉时，子代还在
   * `enemies.json` 的 `splitDelayMs` 里等着，那一段「存活 0、队列 0」是真的。
   * 一空就开门会提前放行，而玩家走进隔壁之后子代才在原地冒出来 ——
   * 表现是「有一间永远清不掉」。晾 `rooms.json` 的 `settleMs` 再宣告
   * （那条判据由 `roomFlow.test.ts` 盯着「必须大于最大的 splitDelayMs」）。
   */
  private clearSince: number | null = null
  /** 这一间的清空**已经宣告过**了。同一间只发一次成长、只掉一次宝箱。 */
  private clearEmitted = false
  /** 过「下一层」的键。**和暂停的 `ESC`、拾取的 `E` 错开**，别让人捡东西时误按。 */
  private passKey!: Phaser.Input.Keyboard.Key
  /** 抓取冻结已经持续了多久（毫秒，渲染时间）。**兜底用**：一直解不开就强制放人 */
  private grabFrozenMs = 0

  /* ---- 局外成长（D4）：一局的账本、结算界面、暂停菜单 ---- */

  private store!: ProfileStore
  /** 成长数值表。**读不出来时是 `null`**，那时这一局照常玩，只是结束时退回旧的那行文字 */
  private meta: MetaConfig | null = null
  private ledger!: RunLedger
  private settlementAdapter: D4SettlementAdapter | null = null
  private flow: RunFlow | null = null
  private launchCharacterId: string | undefined
  private resultPresented = false
  private pauseMenu!: PauseOverlay
  private encounterCodex: EncounterCodexOverlay | null = null
  private bossReinforcements!: BossReinforcements
  private bossSkills: BossEncounterController | null = null
  /**
   * BOSSRUSH 同一层有 2—3 位首领时，第一位用 `bossSkills`，其余各一台独立控制器。
   * 每台控制器只驱动自己那个 `bossStage` 的弹幕 / 技能（`BossEncounterController`
   * 是按单个 profile 设计的，不能一台同时跑两个）。
   */
  private bossRushExtras: BossEncounterController[] = []
  private bossSkillsTable: BossSkillsTable | null = null
  private reinforcementRng!: Rng
  /**
   * 这一局结算过没有。
   *
   * ⚠️ **必须有这道闸门**：死亡和通关在 `update()` 里是"每帧都成立"的条件，
   * 而 `R` 也会走同一条路 —— 没有它，币会按帧翻倍。
   * （`SettlementOverlay.show()` 自己也幂等，那是第二层保险，不是这一道的替代品。）
   */
  private runEnded = false

  constructor(key = 'battle') {
    super(key)
  }
  /** 一局几层。**就是 `arena.maxStages`** —— 第 1..N 层各有一个首领。 */
  private get floors(): number {
    return this.cfg.arena.maxStages
  }
  init(data: BattleSceneData = {}): void {
    this.difficulty = data.difficulty ?? 'normal'
    this.coopPlayerCount = Math.max(1, data.coopPlayerCount ?? 1)
    this.coopRole = data.coopRole ?? null
    this.coopRoomCode = data.roomCode ?? ''
    this.mode = data.mode === 'bossrush' ? 'bossrush' : 'campaign'
    this.launchSeed = data.seed
    this.launchCharacterId = data.characterId
    this.bossRush = null
    this.bossRushConfig = null
    this.bossRushFloor = 1
    this.bossRushWaitingForShop = false
    this.bossRushInShop = false
    this.bossRushFinalPending = false
    this.bossRushArea = 'boss'
    this.skillLab = data.skillLab === true
    this.skillLabCharacterId = data.skillLabCharacterId
    this.skillLabLevel = Phaser.Math.Clamp(data.skillLabLevel ?? 1, 1, 4)
    this.sharedStore = data.store
    this.layer = 0
    this.zone = 'main'
    this.maxLayerReached = 1
    this.bossCleared.clear()
    this.floorSeedList = []
    this.roomOrder = -1
    this.activeRoom = null
    this.combatRooms.clear()
    this.clearSince = null
    this.clearEmitted = false
    this.gameWon = false
    this.visited.clear()
    this.cleared.clear()
    this.lootedRooms.clear()
    this.chestRoom = null
    // ⚠️ **每层的记性也要清**，否则重开的第二局一进楼梯间就能「回上一层」——
    // 回到的是**上一局**某一层的快照，而那一层的房号、门、宝箱全按老规矩亮着。
    this.progress.forget()
    // 场景实例是复用的，字段必须在这里回到初始值 —— 漏了 `runEnded` 的话，
    // 重开的第二局一上来就"已经结算过"，结算界面再也不会出现。
    this.runEnded = false
    this.rewardPanelUnusableSince = null
    this.sessionStarted = false
    this.settlementAdapter = null
    this.flow = null
    this.resultPresented = false
    this.encounterCodex = null
  }

  /* ---- 联机运行时（D5 牵头）：房主权威模拟，访客薄渲染 ---- */

  /** 本地角色 id（联机同步给对端渲染用）。 */
  private localCharacterId(): string {
    return (
      this.skillLab
        ? this.store?.profile.selected.characterId
        : this.flow?.context.characterId ?? this.launchCharacterId ?? this.store?.profile.selected.characterId
    ) ?? 'student'
  }

  private setupCoop(): void {
    if (this.coopRole === null || !this.coopRoomCode) return
    const role = this.coopRole
    this.coopLastBuildSendMs = -1e9
    this.coopConnectAttempts = 0
    // 每次重连都换一套 runtime/transport，避免链路状态机停在 closed。
    const open = (): void => {
      this.coopTransport?.disconnect()
      const runtime = new CoopRuntime(role, (m) => this.coopTransport?.send(m))
      this.coopRuntime = runtime
      const transport = new CoopTransport(
        {
          httpOrigin: window.location.origin,
          createSocket: (url) => new WebSocket(url) as unknown as WebSocketLike,
        },
        (m: CoopMessage) => this.onCoopMessage(m, role),
        () => runtime.onOpen(),
        () => {
          runtime.onClose()
          if (this.coopRuntime === runtime) this.showCoopNotice('联机连接已断开')
        },
      )
      this.coopTransport = transport
      transport.connect(this.coopRoomCode, role)
    }
    this.coopReconnect = open
    // 延迟一点再连：大厅切战斗时旧 WebSocket 先关闭，服务端需要处理完旧连接。
    this.time.delayedCall(400, open)
    this.remotePlayer = new RemotePlayer(this, {
      clock: this.session.clock,
      cfg: this.cfg,
      balance: this.bundle.balance,
      bus: this.session.bus,
      name: role === 'host' ? '访客' : '房主',
    })
    if (role === 'guest') {
      this.remoteEnemies = new RemoteEnemies(this, this.bundle, this.cfg)
      this.remoteShots = new RemoteShots(this, this.cfg)
      this.remoteEnemyShots = new RemoteEnemyShots(this)
    }
    if (role === 'host') {
      // 敌人伤害打到房主侧的访客目标时，同步到联机血量状态并下次广播给访客。
      this.session.onGuestTargetHp = (hp, maxHp, alive) => {
        this.coopGuestHp = Math.max(0, alive ? hp : 0)
        this.coopGuestMaxHp = Math.max(1, maxHp)
        this.coopGuestHpInitialized = true
        if (!alive || hp <= 0) {
          this.coopGuestHp = 0
          this.coopGuestRevivePending = false
        }
      }
      this.coopUnsubChest = this.session.bus.on('chest_opened', (e) => {
        this.coopTransport?.send({ type: 'chest', x: e.x, y: e.y, weapons: e.weapons })
        this.broadcastLootState(true)
      })
      this.coopUnsubChestSpawn = this.session.bus.on('chest_spawned', (e) => {
        this.coopTransport?.send({ type: 'chest_spawn', points: e.points })
        this.broadcastLootState(true)
      })
    } else {
      // 访客：开箱/替换掉落请求房主执行权威动作。
      this.coopUnsubAction = this.session.bus.on('coop_guest_action', (e) => {
        this.coopTransport?.send({
          type: 'guest_action',
          kind: e.kind,
          x: e.x,
          y: e.y,
          weaponId: e.weaponId,
          slot: e.slot,
        })
      })
      this.coopUnsubReplace = this.session.bus.on('weapon_replaced', (e) => {
        this.coopTransport?.send({
          type: 'guest_action',
          kind: 'drop_weapon',
          x: e.x,
          y: e.y,
          weaponId: e.dropped,
        })
      })
    }
    // 双方：拾取武器时同步移除对端地面上同一把武器。
    this.coopUnsubWeapon = this.session.bus.on('weapon_picked_up', (e) => {
      this.coopTransport?.send({ type: 'weapon_picked', x: e.x, y: e.y })
      if (role === 'host') this.broadcastLootState(true)
    })
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.disposeCoop())
  }

  private onCoopMessage(m: CoopMessage, role: 'host' | 'guest'): void {
    this.coopRuntime?.onMessage(m)
    if (m.type === 'error') {
      if (this.coopConnectAttempts < 8) {
        this.coopConnectAttempts += 1
        this.showCoopNotice('联机重连中…')
        this.time.delayedCall(500, () => this.coopReconnect?.())
      } else {
        this.showCoopNotice(`联机连接失败：${m.code}`)
      }
      return
    }
    if (m.type === 'peer_joined') {
      this.coopConnectAttempts = 0
      if (this.coopNotice && /断开|重连/.test(this.coopNotice.text)) this.coopNotice.setVisible(false)
    }

    if (role === 'host') {
      if (m.type === 'input') {
        this.session.setGuestInput(m.x, m.y, m.facingRad, m.firing === true)
        const maxHp = m.maxHp !== undefined ? Math.max(1, m.maxHp) : this.coopGuestMaxHp
        if (m.maxHp !== undefined) this.coopGuestMaxHp = maxHp
        if (!this.coopGuestHpInitialized && m.hp !== undefined && m.alive !== false) {
          this.coopGuestHp = Math.max(0, m.hp)
          this.coopGuestMaxHp = maxHp > 0 ? maxHp : this.coopGuestHp
          this.coopGuestHpInitialized = true
          this.session.setGuestTargetState(this.coopGuestHp, this.coopGuestMaxHp, true)
        } else if (m.maxHp !== undefined) {
          const target = this.session.guestTarget
          if (target) target.setState(target.model.hp, maxHp, target.alive)
        }
        if (!this.coopGuestRevivePending && (m.alive === false || (m.hp !== undefined && m.hp <= 0))) {
          this.coopGuestHp = 0
          this.coopGuestHpInitialized = true
          this.session.setGuestTargetState(0, maxHp, false)
        }
        if (this.coopGuestRevivePending && m.alive !== false && m.hp !== undefined && m.hp > 0) {
          this.coopGuestRevivePending = false
        }
        if (m.characterId) this.setPeerCharacter(m.characterId)
        if (m.weaponId && this.session.guestWeaponId !== m.weaponId) {
          this.session.guestWeaponId = m.weaponId
        }
        return
      }
      if (m.type === 'build') {
        this.session.setGuestBuild(m.weaponId, m.stats)
        if (m.characterId) this.setPeerCharacter(m.characterId)
        return
      }
      if (m.type === 'weapon_picked') {
        this.loot.removeWeaponAt(m.x, m.y)
        this.broadcastLootState(true)
        return
      }
      if (m.type === 'guest_action') {
        if (m.kind === 'open_chest') {
          this.loot.openChestNear(m.x, m.y)
          this.broadcastLootState(true)
        } else if (m.kind === 'drop_weapon' && m.weaponId) {
          this.loot.dropFromPeer(m.weaponId as WeaponId, m.x, m.y)
          this.broadcastLootState(true)
        } else if (m.kind === 'pickup_weapon') {
          const id = this.loot.takeWeaponAt(m.x, m.y)
          this.broadcastLootState(true)
          if (id) {
            this.coopTransport?.send({
              type: 'weapon_grant',
              id,
              ...(m.slot !== undefined ? { slot: m.slot } : {}),
            })
          }
        } else if (m.kind === 'start_revive') {
          // 访客按互动键救援房主：必须房主已阵亡、访客活着且站在尸体旁。
          if (!this.session.player.model.alive && this.coopGuestHp > 0) {
            const guest = this.session.guestTarget
            const radius = this.bundle.coop.reviveRadius
            const near = guest
              ? Math.hypot(guest.x - this.session.player.x, guest.y - this.session.player.y) <= radius
              : false
            if (near) this.coopReviveActive = true
          }
        }
        return
      }
      if (m.type === 'enter_room') {
        // 访客先进了房间：把房主也强制拉进同一间房（再由 enterRoom 正常刷怪/封门）。
        if (!this.session.player.model.alive) return
        const radius = this.bundle.balance.baseline.player.radius
        const unit = roomAt(this.dungeon.rooms, m.x, m.y, radius)
        if (!unit || this.roomOrder === unit.order) return
        this.session.guestTarget?.setPose(m.x, m.y)
        if (this.combatRooms.size > 0 && ![...this.combatRooms].includes(unit.order)) return
        const spot = this.coopRoomPullPoint(unit, this.session.player.model.stats.radius)
        this.session.teleportPlayer(spot.x, spot.y)
        this.trackPlayerRoom()
        return
      }
      if (m.type === 'change_floor') {
        if (m.zone === 'finale') this.enterFinale()
        else this.goToFloor(m.layer)
        return
      }
      if (m.type === 'peer_left') this.showCoopNotice('对方已断开连接')
      return
    }

    // ---- guest ----
    if (m.type === 'loot') {
      this.loot.applySnapshot({ chests: m.chests, ground: m.ground })
      return
    }
    if (m.type === 'world') {
      this.applyHostWorld(m)
      return
    }
    if (m.type === 'enemies') {
      this.remoteEnemies?.apply(m.enemies)
      this.remoteEnemyShots?.apply(m.enemyShots ?? [])
      this.coopHostDead = m.hostDead === true
      this.coopReviving = m.reviving === true
      if (m.reviveMs !== undefined) this.coopReviveMs = m.reviveMs
      if (m.guestHp !== undefined) {
        const seq = m.reviveSeq ?? 0
        const alive = this.session.player.model.alive
        if (m.guestHp > 0 && !alive) {
          // 只有房主发出新一次复活序号，才把已阵亡的访客拉起来；
          // 否则旧的血量广播会把本地刚落水/刚死的访客瞬间“复活”。
          if (seq > this.coopGuestReviveSeq) {
            this.coopGuestReviveSeq = seq
            this.session.applyRemoteHp(m.guestHp)
          }
        } else {
          this.coopGuestReviveSeq = Math.max(this.coopGuestReviveSeq, seq)
          this.session.applyRemoteHp(m.guestHp)
        }
      }
      if (m.guestMaxHp !== undefined) this.coopGuestMaxHp = m.guestMaxHp
      return
    }
    if (m.type === 'shots') {
      this.remoteShots?.apply(m.shots)
      return
    }
    if (m.type === 'teleport') {
      this.session.teleportPlayer(m.x, m.y)
      return
    }
    if (m.type === 'weapon_picked') {
      this.loot.removeWeaponAt(m.x, m.y)
      return
    }
    if (m.type === 'weapon_grant') {
      this.loot.applyGuestGrant(m.id as WeaponId, m.slot)
      return
    }
    if (m.type === 'config' && m.characterId) {
      this.setPeerCharacter(m.characterId)
      return
    }
    if (m.type === 'peer_left') this.showCoopNotice('对方已断开连接')
  }

  private tickCoop(delta: number): void {
    const rt = this.coopRuntime
    if (!rt || this.coopRole === null) return
    const p = this.session.player
    const now = this.time.now
    const aim = p.aimPosition
    const own: CoopOwnState = {
      x: p.x,
      y: p.y,
      facingRad: p.meleeAngle,
      hp: p.model.hp,
      maxHp: p.model.maxHp,
      aimX: aim.x,
      aimY: aim.y,
      characterId: this.localCharacterId(),
      weaponId: this.session.weapon.id,
      firing: this.session.weapons.firing,
      moving: Math.hypot(p.body.velocity.x, p.body.velocity.y) > 12,
      alive: p.model.alive,
      layer: this.layer,
    }
    const remote = rt.tick(now, own)
    this.updateRemotePlayer(remote, delta)
    if (this.coopRole === 'host') this.updateHostCoop(now, delta, remote)
    else this.updateGuestCoop(now, delta)
  }

  private updateRemotePlayer(remote: CoopPose | null, delta: number): void {
    if (!this.remotePlayer) return
    if (!remote) {
      this.remotePlayer.hide()
      return
    }
    if (remote.characterId) this.setPeerCharacter(remote.characterId)
    const aimX = remote.aimX ?? remote.x + Math.cos(remote.facingRad) * 120
    const aimY = remote.aimY ?? remote.y + Math.sin(remote.facingRad) * 120
    this.remotePlayer.setPose({
      x: remote.x,
      y: remote.y,
      aimX,
      aimY,
      moving: remote.moving === true,
      firing: remote.firing === true,
      alive: remote.alive !== false && (remote.hp === undefined || remote.hp > 0),
      hp: remote.hp ?? 1,
      maxHp: remote.maxHp ?? 1,
      characterId: remote.characterId ?? this.coopPeerCharacterId ?? undefined,
      weaponId: remote.weaponId,
    })
    this.remotePlayer.update(delta)
  }

  private updateHostCoop(now: number, delta: number, guest: CoopPose | null): void {
    const rt = this.coopRuntime
    if (!rt?.ready) return
    const guestPos = guest ? { x: guest.x, y: guest.y } : null
    this.updateCoopRevive(delta, guestPos)
    this.updateHostCoopNotice(guestPos)

    // 敌人权威快照 + 死亡/救援状态 + 敌方弹幕，20Hz。
    if (now - this.coopLastEnemySendMs >= 50) {
      this.coopLastEnemySendMs = now
      const readyHp = this.coopGuestHpInitialized
      this.coopTransport?.send({
        type: 'enemies',
        seq: rt.link.nextSeq(),
        enemies: this.session.enemies.enemySnapshots(),
        enemyShots: this.session.enemies.enemyShots(),
        ...(readyHp ? { guestHp: this.coopGuestHp, guestMaxHp: this.coopGuestMaxHp } : {}),
        hostDead: !this.session.player.model.alive,
        reviveMs: this.coopReviveMs,
        reviveSeq: this.coopGuestReviveSeq,
        reviving: this.coopReviveActive,
      })
    }
    // 房主自己的子弹，20Hz（访客看得到队友开火）。
    if (now - this.coopLastShotsSendMs >= 50) {
      this.coopLastShotsSendMs = now
      this.coopTransport?.send({
        type: 'shots',
        shots: this.session.weapons.projectileSnapshots(),
      })
    }
    // 房间/楼层进度，10Hz。
    if (now - this.coopLastWorldSendMs >= 100) {
      this.coopLastWorldSendMs = now
      this.coopTransport?.send({
        type: 'world',
        layer: this.layer,
        zone: this.zone,
        activeRoom: this.activeRoom?.order ?? null,
        combatRooms: [...this.combatRooms],
        cleared: [...this.cleared],
        visited: [...this.visited],
        bossCleared: [...this.bossCleared],
        won: this.gameWon,
      })
    }
    // 战利品快照（变化立即发，另 10Hz 兜底）。
    if (now - this.coopLastLootSendMs >= 100) this.broadcastLootState(false)
  }

  private updateGuestCoop(now: number, _delta: number): void {
    const rt = this.coopRuntime
    if (!rt?.ready) return
    this.remoteEnemies?.update(_delta)
    this.remoteShots?.update(_delta)
    this.remoteEnemyShots?.update(_delta)
    // 访客成长（武器 + 派生数值）定期上报房主，2Hz。
    if (now - this.coopLastBuildSendMs >= 500) {
      this.coopLastBuildSendMs = now
      this.coopTransport?.send({
        type: 'build',
        weaponId: this.session.weapon.id,
        stats: this.session.stats,
        characterId: this.localCharacterId(),
      })
    }
    const guestDead = !this.session.player.model.alive
    const pct = Math.min(100, Math.floor((this.coopReviveMs / this.bundle.coop.reviveMs) * 100))
    if (guestDead) {
      this.showCoopNotice(
        this.coopReviving || this.coopReviveMs > 0
          ? `房主正在救援你 ${pct}%…`
          : '你已阵亡，等待房主靠近按互动键救援…',
      )
    } else if (this.coopHostDead) {
      const hostPose = this.coopRuntime?.remote
      const radius = this.bundle.coop.reviveRadius
      const near =
        hostPose != null &&
        Math.hypot(this.session.player.x - hostPose.x, this.session.player.y - hostPose.y) <= radius
      if (this.coopReviveMs > 0 || this.coopReviving) {
        this.showCoopNotice(`正在救援房主 ${pct}%…（原地等待）`)
      } else {
        this.showCoopNotice(
          near ? '房主已阵亡 · 按互动键开始救援' : '房主已阵亡 · 靠近尸体按互动键救援',
        )
      }
    } else if (this.coopNotice && /阵亡|救援/.test(this.coopNotice.text)) {
      this.coopNotice.setVisible(false)
    }
  }

  /** 房主侧顶部提示：队友倒地/正在救援时的操作指引与百分比。 */
  private updateHostCoopNotice(guestPos: { x: number; y: number } | null): void {
    if (this.coopRole !== 'host') return
    const hostAlive = this.session.player.model.alive
    const guestAlive = this.coopGuestHp > 0
    if (hostAlive && guestAlive) {
      if (this.coopNotice && /阵亡|救援/.test(this.coopNotice.text)) this.coopNotice.setVisible(false)
      return
    }
    if (!hostAlive || this.coopGuestHpInitialized === false) return
    const pct = Math.min(100, Math.floor((this.coopReviveMs / this.bundle.coop.reviveMs) * 100))
    if (this.coopReviveActive || this.coopReviveMs > 0) {
      this.showCoopNotice(`正在救援访客 ${pct}%…（原地等待）`)
      return
    }
    const corpse = this.coopGuestLastPos ?? guestPos
    const near =
      corpse !== null &&
      Math.hypot(this.session.player.x - corpse.x, this.session.player.y - corpse.y) <=
        this.bundle.coop.reviveRadius
    this.showCoopNotice(
      near ? '访客已阵亡 · 按互动键开始救援' : '访客已阵亡 · 靠近尸体按互动键救援',
    )
  }

  /** 房主：把权威战利品整份广播给访客（开箱/掉落/拾取全部以房主为准）。 */
  private broadcastLootState(force: boolean): void {
    if (this.coopRole !== 'host' || !this.coopTransport) return
    const key = this.loot.snapshotKey()
    const now = this.time.now
    if (!force && key === this.coopLastLootKey && now - this.coopLastLootSendMs < 500) return
    this.coopLastLootKey = key
    this.coopLastLootSendMs = now
    const snap = this.loot.snapshot()
    this.coopTransport.send({ type: 'loot', chests: snap.chests, ground: snap.ground })
  }

  /** 访客：跟随房主的楼层、封门、清房与当前位置（整层几何同种子生成，序号一致）。 */
  private applyHostWorld(m: WorldStateMsg): void {
    const sig = JSON.stringify(m)
    if (sig === this.coopLastWorldKey) return
    this.coopLastWorldKey = sig
    if (this.mode !== 'bossrush') {
      if (m.zone === 'finale' && (this.zone !== 'finale' || this.layer !== m.layer)) {
        this.leaveFloor()
        this.layer = m.layer
        this.zone = 'finale'
        this.loadFloor()
      } else if (m.zone === 'main' && (this.zone !== 'main' || this.layer !== m.layer)) {
        this.leaveFloor()
        this.layer = m.layer
        this.zone = 'main'
        this.loadFloor()
      }
    }
    this.visited = new Set(m.visited)
    this.cleared = new Set(m.cleared)
    this.combatRooms = new Set(m.combatRooms)
    if (m.bossCleared) {
      this.bossCleared.clear()
      for (const layer of m.bossCleared) this.bossCleared.add(layer)
    }
    this.activeRoom = m.activeRoom !== null ? this.dungeon.rooms[m.activeRoom] ?? null : null
    this.applyLightingMode()
    this.syncRoomState()
    this.refreshStairPads()
    this.refreshFinalGate()
    if (m.won === true && !this.gameWon && !this.runEnded && this.session.player.model.alive) {
      this.finishRun()
    }
  }

  private disposeCoop(): void {
    this.coopReconnect = null
    this.coopTransport?.disconnect()
    this.coopTransport = null
    this.coopRuntime = null
    this.remotePlayer?.destroy()
    this.remotePlayer = null
    this.remoteEnemies?.destroy()
    this.remoteEnemies = null
    this.remoteShots?.destroy()
    this.remoteShots = null
    this.remoteEnemyShots?.destroy()
    this.remoteEnemyShots = null
    this.coopUnsubChest?.()
    this.coopUnsubChest = null
    this.coopUnsubChestSpawn?.()
    this.coopUnsubChestSpawn = null
    this.coopUnsubWeapon?.()
    this.coopUnsubWeapon = null
    this.coopUnsubAction?.()
    this.coopUnsubAction = null
    this.coopUnsubReplace?.()
    this.coopUnsubReplace = null
    this.coopNotice?.destroy()
    this.coopNotice = null
  }

  /** 顶部显示一条联机提示（对方掉线 / 访客阵亡等）。 */
  private showCoopNotice(text: string): void {
    if (!this.coopNotice) {
      this.coopNotice = this.add
        .text(this.scale.width / 2, 120, text, {
          fontFamily: 'Microsoft YaHei',
          fontSize: '22px',
          color: '#ffd58a',
          stroke: '#13182d',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(9000)
    } else {
      this.coopNotice.setText(text).setVisible(true)
    }
  }

  /** 联机：只要还有一方活着就返回 true（双方都死才 false → 结算）。 */
  private coopAnyAlive(): boolean {
    if (this.coopRole === null) return this.session.player.model.alive
    if (this.coopRole === 'host') {
      return this.session.player.model.alive || this.coopGuestHp > 0
    }
    // guest：自己的存活 + 房主存活（广播）。
    return this.session.player.model.alive || !this.coopHostDead
  }

  /** 记录对方角色并更新 RemotePlayer 显示名/立绘。 */
  private setPeerCharacter(characterId: string): void {
    if (this.coopPeerCharacterId === characterId) return
    this.coopPeerCharacterId = characterId
    const name = characterById(characterId)?.name ?? (this.coopRole === 'host' ? '访客' : '房主')
    this.remotePlayer?.setCharacter(characterId)
    this.remotePlayer?.setName(name)
  }

  /**
   * 房主：救援/复活状态机（每帧跑）。
   * 元气骑士式：另一方靠近尸体按互动键「开始救援」，之后原地等待进度条走满；
   * 离开尸体范围会取消并清零。
   */
  private updateCoopRevive(deltaMs: number, guestPos: { x: number; y: number } | null): void {
    if (this.coopRole !== 'host') return
    const hostAlive = this.session.player.model.alive
    const guestAlive = this.coopGuestHp > 0

    if (guestPos && guestAlive) this.coopGuestLastPos = { x: guestPos.x, y: guestPos.y }

    if (hostAlive === guestAlive) {
      this.coopReviveReset()
      return
    }

    const alivePos = hostAlive
      ? { x: this.session.player.x, y: this.session.player.y }
      : guestPos ?? this.coopGuestLastPos
    const corpsePos = hostAlive
      ? (this.coopGuestLastPos ?? guestPos)
      : { x: this.session.player.x, y: this.session.player.y }
    if (!alivePos || !corpsePos) {
      this.coopReviveReset()
      return
    }

    const radius = this.bundle.coop.reviveRadius
    const dist = Math.hypot(alivePos.x - corpsePos.x, alivePos.y - corpsePos.y)
    if (!this.coopReviveActive || dist > radius) {
      // 没按互动键不自动救；离开尸体范围则取消本次救援。
      if (dist > radius) this.coopReviveActive = false
      this.coopReviveMs = 0
      return
    }
    this.coopReviveMs += deltaMs
    if (this.coopReviveMs < this.bundle.coop.reviveMs) return

    if (hostAlive) {
      const maxHp = this.coopGuestMaxHp > 0
        ? this.coopGuestMaxHp
        : this.bundle.balance.baseline.player.maxHp
      const reviveHp = Math.max(1, Math.round(maxHp * this.bundle.coop.reviveHpRatio))
      this.coopGuestHp = reviveHp
      this.coopGuestMaxHp = maxHp
      this.coopGuestRevivePending = true
      this.coopGuestReviveSeq += 1
      this.session.setGuestTargetState(reviveHp, maxHp, true)
    } else {
      this.session.revive(
        Math.max(1, Math.round(this.session.player.model.maxHp * this.bundle.coop.reviveHpRatio)),
      )
    }
    this.coopReviveReset()
  }

  private coopReviveReset(): void {
    this.coopReviveMs = 0
    this.coopReviveActive = false
  }

  /** 互动键优先处理的联机救援入口（在开箱/拾取之前）。 */
  private tryCoopReviveInteract(): boolean {
    if (this.coopRole === null) return false
    const radius = this.bundle.coop.reviveRadius
    if (this.coopRole === 'host') {
      if (!this.session.player.model.alive || this.coopGuestHp > 0 || !this.coopGuestHpInitialized) {
        return false
      }
      const corpse = this.coopGuestLastPos
      if (!corpse) return false
      if (
        Math.hypot(this.session.player.x - corpse.x, this.session.player.y - corpse.y) > radius
      ) {
        return false
      }
      this.coopReviveActive = true
      return true
    }
    // guest：房主已阵亡时按互动键请求房主开始救援
    if (!this.session.player.model.alive || !this.coopHostDead) return false
    if (!this.coopRuntime?.ready) return false
    const host = this.coopRuntime.remote
    if (!host) return false
    if (Math.hypot(this.session.player.x - host.x, this.session.player.y - host.y) > radius) {
      return false
    }
    this.coopTransport?.send({ type: 'guest_action', kind: 'start_revive', x: host.x, y: host.y })
    return true
  }

  /** 计算一间房内的安全落点（强制拉人进房用）。 */
  private coopRoomPullPoint(unit: DungeonRoom, radius: number): { x: number; y: number } {
    const r = unit.room.rect
    const spot = this.session.terrain.safeSpawn(r.x, r.y, radius, radius)
    if (containsPoint(r, spot.x, spot.y)) return spot
    return { x: r.x, y: r.y }
  }

  /** 房主进入房间时把访客强制拉进同一间房（元气骑士式：一人进门、队友跟着进）。 */
  private pullGuestIntoRoom(unit: DungeonRoom): void {
    if (this.coopRole !== 'host' || !this.coopRuntime?.ready) return
    const guest = this.session.guestTarget
    if (!guest) return
    const radius = this.bundle.balance.baseline.player.radius
    const guestRoom = roomAt(this.dungeon.rooms, guest.x, guest.y, radius)
    if (guestRoom && guestRoom.order === unit.order) return
    const spot = this.coopRoomPullPoint(unit, radius)
    this.coopTransport?.send({ type: 'teleport', x: spot.x, y: spot.y })
    guest.setPose(spot.x, spot.y)
    if (this.coopGuestHp <= 0) this.coopGuestLastPos = { x: spot.x, y: spot.y }
  }
  preload(): void {
    showLoading()
    this.load.on('progress', setLoadingProgress)
    this.load.json('yichuan.json', 'config/yichuan.json')
    preloadAssets(this)
    // ⚠️ **`stage-collisions.json` 与 `painted-rooms.json` 不在这一串里了**
    // （2026-10-21，整层连续）：关卡几何现在来自 **D2 的生成器**
    // （`buildDungeonStages()`），那两份手画的 JSON 是「一间房一关」时代的产物。
    // 前者还被 `StageGeometry.test.ts` 当作**校验器的夹具**直接从磁盘读（不经过这里），
    // 后者连同 `PaintedRooms.ts` 一起删了。
    for (const n of [
      'balance.json',
      'difficulty.json',
      'enemies.json',
      'coop.json',
      'combat.json',
      'boss-skills.json',
      'boss-pools.json',
      BOSS_RUSH_CONFIG_NAME,
      'rewards.json',
      'leaderboard.json',
      // D2 的地牢生成配置：**数值 + 几何 + 楼层表**。
      // **必须走 Phaser 的 loader，不能 fetch** ——
      // 场景生命周期保证 `create()` 一定在所有加载完成之后才跑。
      ROOMS_CONFIG_NAME,
      // ★ 改了（2026-10-22）：平面图从**一张**变成 `FLOOR_PLAN_FILES` 那**一串**
      //   （今天三张：逸夫楼 1F + 3F + 6F）。**一局用哪几张，这里看不出来** ——
      //   加载清单必须是常量（`floors.json` 自己也是被加载进来的，先有鸡才有蛋），
      //   哪一层走哪张由下面那份 `FLOORS_CONFIG_NAME` 说。
      ...FLOOR_PLAN_FILES,
      FLOORS_CONFIG_NAME,
    ])
      this.load.json(n, `config/${n}`)
    this.load.json(SHOP_PRICES_CONFIG_NAME, SHOP_PRICES_CONFIG_URL)
    // 文件名与路径走 D4 的常量，别在这里再写一遍字面量（`metaConfig.ts` 是唯一真值）
    this.load.json(META_CONFIG_NAME, META_CONFIG_URL)
  }
  /**
   * 本局种子：**出发准备页传进来的优先**，其次 URL 的 `?seed=`，最后随机。
   *
   * 「出发准备」页已经让玩家看过/改过种子，所以正常流程走第一条；
   * `?seed=` 保留给直接进战斗的测试入口与旧链接。场景自己 `R` 重开时
   * 这三条都不是（`init()` 把 `launchSeed` 清成 `undefined`），于是换一个新种子。
   *
   * 只认十进制非负整数：`?seed=abc` 当作没写，继续随机。
   */
  private resolveRunSeed(forced?: number): number {
    if (forced !== undefined && Number.isFinite(forced)) return forced >>> 0
    if (typeof window !== 'undefined') {
      const raw = new URLSearchParams(window.location.search).get('seed')
      if (raw !== null && /^\d+$/.test(raw.trim())) {
        const value = Number.parseInt(raw, 10)
        if (Number.isSafeInteger(value)) return value >>> 0
      }
    }
    return (Math.random() * 0x100000000) >>> 0
  }
  create(): void {
    hideLoading()
    try {
      Object.defineProperty(window, '__d1', { value: this, configurable: true })
      ensurePlaceholderTextures(this)
      registerAnimations(this)
      this.bundle = parseConfigBundle({
        balance: this.cache.json.get('balance.json'),
        difficulty: this.cache.json.get('difficulty.json'),
        enemies: this.cache.json.get('enemies.json'),
        coop: this.cache.json.get('coop.json'),
      })
      this.cfg = parseCombatConfig(this.cache.json.get('combat.json'))
      this.rewardDefs = parseRewards(this.cache.json.get('rewards.json'))
      this.shopPrices = parseShopPrices(this.cache.json.get(SHOP_PRICES_CONFIG_NAME))
      // 关卡几何来自 **D2 的生成器**：整层一张连续地图（房间 + 走廊 + 门），一局**多层楼**。
      // ⚠️ **v5 起房间数不由这里决定了。** 原来走 `roomsConfigWithRoomCount()` 把
      //    `totalRooms` / `mainRoomMin` / `mainRoomMax` 三个数一起改，是因为几何
      //    **算**出来的、房间数是个自由参数。现在几何是**画**出来的
      //    （`public/config/floor-plan-*.json`，照平面图照片量的），
      //    一间房几间、在哪儿 = 改那张图；而「这一层有几间」由平面图自己声明
      //    （`roomTotal`，★ 2026-10-22 从 `rooms.json` 搬过去的 —— 三层楼间数各不同）。
      // ⚠️ **种子必须每局换**。`combat.json` 里那个 `arena.seed` 是**固定值**
      //    （它本来是给测试场复现用的），拿它当每局的种子 = 每局都生成一模一样的楼，
      //    「随机生成」四个字就没了。下面把 `runSeed` 留在场上，方便复现整局。
      this.rooms = roomsConfigFromCache(this.cache.json)
      // ⚠️ **种子必须每局换**，而且要先于地图/首领抽取：抽图与抽首领都从它派生。
      // 种子来自「出发准备」页；没有时退回 `?seed=` 或随机（见 `resolveRunSeed()`）。
      this.runSeed = this.resolveRunSeed(this.launchSeed)
      // ⚠️ **把本局种子写回 `cfg.arena.seed`**：天赋/奖励/敌人生成/首领技能
      //    这些地方的随机流原本读的是配置表里那个固定值，不写回的话它们每局一样。
      //    必须在 `new CombatSession()` 之前写 —— 它构造时就开了这几条流。
      this.cfg.arena.seed = this.runSeed
      const bossSkills = parseBossSkillsTable(this.cache.json.get('boss-skills.json'))
      this.bossSkillsTable = bossSkills
      const bossPools = parseBossPools(this.cache.json.get('boss-pools.json'), bossSkills, this.floors)
      if (this.mode === 'bossrush') {
        // BOSSRUSH 不读 `floors.json`：它固定复用 8F 的「一间首领房 + 落点房」，
        // 前七层按名册不重复随机、第八层固定奶龙。首领名册仍然是 boss-pools.json。
        this.bossRushConfig = parseBossRushConfig(
          this.cache.json.get(BOSS_RUSH_CONFIG_NAME),
          bossPools,
          bossSkills,
        )
        this.bossRush = new BossRushRun(
          this.bossRushConfig,
          bossPools,
          bossSkills,
          this.runSeed,
          this.difficulty,
        )
        // BOSSRUSH 的天赋上限比闯关高（默认 16 vs 12）；TalentRun 在构造时读这份 rules。
        if (this.cfg.talents) this.cfg.talents.maxOwned = this.bossRushConfig.talentMaxOwned
        this.layer = 1
        this.bossRushFloor = 1
        // `bossPicks` 在 BOSSRUSH 里不用，但它是非空字段；照常算一份，
        // 让所有普通闯关的分支读到的是合法数据而不是 undefined。
        this.bossPicks = pickLayerBosses(this.runSeed, bossPools, bossSkills, this.floors)
        this.floorSeedList = []
      } else {
        // **整局的地图计划一次取好**：1F 出发层 + 第 1/2/3 层 + 8F 最终战。
        // `floorPlansForRun` 会先解析并校验**所有候选**，再按 `runSeed` 抽三张。
        this.runPlans = floorPlansForRun(this.cache.json, this.rooms, this.floors, this.runSeed)
        this.bossPicks = pickLayerBosses(this.runSeed, bossPools, bossSkills, this.floors)
        // **整局的每层/最终战种子先抽好**：`[1F, L1, L2, L3, 8F]`。
        this.floorSeedList = floorSeeds(this.runSeed, this.floors + 2)
      }
      this.shopRun = new ShopRun(this.shopPrices, new Rng((this.runSeed ^ 0x5a17) >>> 0))
      this.reinforcementRng = new Rng(this.runSeed)
      this.bossReinforcements = new BossReinforcements(this.cfg.encounter.bossReinforcements)
      this.dungeon = this.buildArea()
      // ⚠️ **竞技场 = 整层包围盒**，必须在 `new CombatSession()` **之前**写回去：
      //    物理世界边界、寻路网格的行列数、`TerrainMap` 的宽高全在构造函数里读它，
      //    之后再改就晚了（`TerrainMap.width` 还是 readonly）。见 `applyArena()`。
      this.applyArena()
      // 过 D1 自己的校验器。**不是形式**：关编号、标识唯一、矩形不越界、
      // 出生点不在墙里 —— 四条都是这个接法最容易错的地方，而错了都不报错。
      // ⚠️ 关卡数传 `FLOOR_STAGE`（= 1）：整层**只有一关**，见 `DungeonStages`。
      this.stageConfig = parseStageCollisions(this.dungeon.stages, FLOOR_STAGE)
      this.drawWorld()
      this.session = new CombatSession(
        this,
        this.bundle,
        this.cfg,
        this.rewardDefs,
        this.difficulty,
        this.stageConfig,
        this.coopPlayerCount,
        this.coopRole,
      )
      this.sessionStarted = true
      // 联机：接入中继，房主广播快照、访客发输入，并各自渲染对方的幽灵。
      this.setupCoop()
      // 首局创建不走 `loadFloor()`，必须在这里先设定一次；否则第零层要等
      // 玩家第一次走进房间（`enterRoom`）才全亮，刚进游戏仍是黑的。
      this.applyLightingMode()
      this.applySceneryLightMask()
      this.bossSkills = this.makeBossEncounterController()
      this.fitCamera()
      this.scale.on('resize', this.fitCamera, this)
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
        this.scale.off('resize', this.fitCamera, this),
      )
      this.minimap = new Minimap(
        this,
        this.dungeon.map,
        this.rooms,
        this.layer,
        this.mode === 'bossrush' ? (this.bossRush?.totalFloors ?? this.floors) : this.floors,
        this.areaTitle(),
      )
      // 楼梯间里那两个入口（上楼 / 下楼）。**两个都要先建出来**，哪怕第 1 层
      // 下面没有楼 —— 「这一层有没有楼下」是 `refreshStairPads()` 每层现判的事。
      // ⚠️ `dir` 与字段名一一对应：`exitUp` 画朝上的箭头（暖黄，「上一层」），
      // `exitDown` 画朝下的（青绿，「下一层」）—— 见 `FloorExit.LOOKS`。
      this.exitUp = new FloorExit(this, { reach: EXIT_REACH, dir: 'up' })
      this.exitDown = new FloorExit(this, { reach: EXIT_REACH, dir: 'down' })
      // ★ 2026-10-23：电梯的楼层面板（走进去弹、走出去关）。选完直接换层。
      // ⚠️ **从电梯走的人，落地要出现在那一部电梯前**（用户 2026-10-23）——
      //    所以把「现在站在哪一部电梯里」一起带进 `goToFloor()`。
      this.finalGate = new AnomalyGate(this, { reach: EXIT_REACH })
      this.bossRushPortal = new AnomalyGate(this, { reach: EXIT_REACH })
      this.elevatorPanel = new ElevatorPanel((target) => {
        const here = this.roomOrder >= 0 ? this.dungeon.rooms[this.roomOrder] : undefined
        this.goToFloor(target, here?.room.kind === 'elevator' ? here.room.id : null)
      })
      this.rewardPanel = new RewardPanel(this.session)
      const talentHud = new TalentHud(this.session)
      this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>talentHud.destroy())
      this.makeHud()
      this.cursor = new GameCursor(this)
      this.setupTouchControls()
      // 换层键（上 / 下都用它，按下去往哪边走看脚下踩着哪个方框）。
      // **和拾取的 `E`、暂停的 `ESC` 错开**，别让人捡东西时误按。
      this.passKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.F)
      this.loot = new FirstBossLoot(this, this.session)
      this.loadout = new LoadoutHud(this, this.session)
      this.skillHud = new SkillHud(this, this.session)
      this.session.bus.on('entity_killed', (event) => {
        // 首领也不例外：**每一间都是「清完 → 开箱 → 门开」**，首领那间不再单独掉。
        if (event.kind === 'enemy' && event.bossLayer === this.layer) {
          // **本层首领全部倒下**才清小怪：一层多首领时，先死的那只不能把
          // 还活着那只的召唤物 / 影分身一起清掉（否则它的技能就白放了）。
          if (!this.anyBossAlive()) {
            this.session.enemies.despawnMinions()
            this.session.resetBossPlayerControl()
          }
          if (this.mode === 'bossrush') {
            // 真正的结算在 `onBossRushCleared()`（要等清场判定过 settleMs）。
            // 这里只报一句，别提前 `recordFinalBossDeath()` —— 否则第八层会在
            // 天赋奖励面板还没关掉时就切结算。
            if (event.finalBoss === true) this.notice.setText('奶龙已击败')
            return
          }
          if (event.finalBoss === true) {
            this.notice.setText('奶龙已击败')
            this.flow?.recordFinalBossDeath()
          } else {
            this.bossCleared.add(this.layer)
            this.notice.setText('本层首领已击败 · 最终传送阵已开启')
            this.refreshFinalGate()
          }
        }
      })
      // 成长选完（或没有可选项）之后：**把这一间收尾**，再说清「接下来去哪儿」。
      //
      // ⚠️ 这一条是**按房**判的，不是按「第几间」——`event.roomId` 里装的是
      //    `Room.id`（`YF604` 这种），不是 v4 那个自己拼的 `d1-room-7`。
      this.session.bus.on('reward_finished', (event) => {
        if (
          event.runId !== this.session.runId ||
          this.gameWon ||
          !this.session.player.model.alive
        )
          return
        if (this.mode === 'bossrush') {
          // BOSSRUSH 的奖励 token 是 `bossrush:<层>`（不是房号）。选完之后
          // 通知栏要回到「宝箱 + 商店」，而不是走闯关的「门开了」。
          if (event.roomId.startsWith('bossrush:')) {
            if (this.bossRushFinalPending) {
              this.bossRushFinalPending = false
              this.notice.setText('最后一批天赋已生效 · BOSSRUSH 通关')
              this.refreshBossRushHud()
              this.flow?.recordFinalBossDeath()
              return
            }
            this.notice.setText(
              this.touchControls
                ? '天赋已生效 · 三个宝箱已出现（点互动键开）· 门口传送阵点互动键进随机商店'
                : '天赋已生效 · 三个宝箱已出现（E 开）· 门口传送阵按 F 进随机商店',
            )
            this.refreshBossRushHud()
          }
          return
        }
        const unit = this.roomById(event.roomId)
        if (unit === null) return
        const bonus: {name:string}|null = null
        const label = ''
        if (unit.room.kind !== 'boss') {
          this.notice.setText(label + `强化已生效 · 门开了（绿色）· 走廊里随便走，挑一间推门进去`)
          return
        }
        // **本层的首领打完了**：层内没有"下一个首领"了，改亮「下一层」的入口。
        // 最后一层不亮楼梯 —— 出口是首领房里的最终传送阵；奶龙最终房不参与。
        if (this.zone === 'finale') return
        if (this.layer >= this.floors) {
          this.refreshFinalGate()
          this.notice.setText(
            label +
              (this.touchControls
                ? '最终传送阵已开启 · 走进阵里点互动键进入最终战'
                : '最终传送阵已开启 · 走进阵里按 F 进入最终战'),
          )
          return
        }
        this.showFloorExit(bonus)
      })
      // ---- 局外成长（D4）：这一局打的账、暂停菜单、结算界面 ----
      //
      // 战斗场景需要一份档（结算要发币），但**不是**在战斗里读它改它 ——
      // 结算、设置和首次怪物生成事件经 ProfileStore 更新档案；重复生成不再写盘。
      this.store =
        !this.skillLab && this.sharedStore
          ? this.sharedStore
          : new ProfileStore({
              storage: this.skillLab
                ? new MemoryProfileStorage()
                : new LocalStorageProfileStorage(),
            })
      this.store.load()
      if (this.skillLab) {
        this.store.update((draft) => {
          draft.unlocks.characters = CHARACTERS.map((character) => character.id)
          const characterId =
            this.skillLabCharacterId ?? CHARACTERS[0]?.id ?? 'student'
          draft.selected.characterId = characterId
          draft.upgrades[trackKey(characterId, 'skill')] = this.skillLabLevel - 1
        })
        this.skillLabCharacterId = this.store.profile.selected.characterId
      }
      const requestedCharacterId = this.launchCharacterId ?? this.store.profile.selected.characterId
      const characterId = this.store.profile.unlocks.characters.includes(requestedCharacterId)
        ? requestedCharacterId : this.store.profile.selected.characterId
      this.launchCharacterId = characterId
      this.session.player.setCharacter(characterId)
      this.flow = new RunFlow({ runId: this.session.runId, characterId, difficulty: this.difficulty })
      const syncAudio = (): void => {
        const { bgmVolume, sfxVolume } = this.store.profile.settings
        this.session.setAudioVolumes(bgmVolume, sfxVolume)
      }
      syncAudio()
      const unsubscribeAudio = this.store.subscribe(syncAudio)
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribeAudio)
      try {
        this.meta = parseMetaConfig(this.cache.json.get(META_CONFIG_NAME))
      } catch (err) {
        // 成长表读不出来**不该让这一局玩不下去**：战斗照常，结束时退回原来那行文字。
        // （与 `MainMenuScene` 对同一份表的态度一致：那个菜单也照常能用。）
        this.meta = null
        console.error('[meta] 成长配置读不出来：', err)
      }
      this.applyProfileToRun()
      if (this.mode === 'bossrush') {
        // 用户 2026-11-28：BOSSRUSH 开局固定为**一把近战 + 一把远程**（各自随机）。
        // 用局内随机流抽取，所以同一个种子仍然能复现同一组开局武器。
        this.session.inventory.splice(0, this.session.inventory.length)
        this.session.grantRandomWeaponMatching((weapon) => weapon.mode === 'melee')
        this.session.grantRandomWeaponMatching((weapon) => weapon.mode !== 'melee')
      }
      this.ledger = new RunLedger(this.session.bus)
      this.shopWorld = new ShopWorld({
        scene: this,
        session: this.session,
        shopRun: this.shopRun,
        wallet: {
          remaining: () => (this.meta && this.ledger ? this.ledger.remaining(this.meta) : 0),
          spend: (amount) =>
            this.meta !== null && this.ledger !== undefined && this.ledger.spend(this.meta, amount),
          refund: (amount) => this.ledger?.refund(amount),
        },
        notice: (message) => this.notice.setText(message),
      })
      if (this.meta) {
        this.settlementAdapter = new D4SettlementAdapter({
          scene: this, bus: this.session.bus, store: this.store, meta: this.meta,
        })
      }
      this.session.bus.on('settlement_action_requested', (event) => {
        if (event.runId !== this.session.runId) return
        if (event.action === 'restart') this.restartRun()
        else if (event.action === 'upgrade') this.goToUpgrade()
        else this.backToMenu()
      })
      this.session.bus.on('run_result_committed', (event) => {
        // 排行榜是附加功能：fire-and-forget，不挡结算、不 await。
        this.submitRunToLeaderboard(event)
        if (event.runId !== this.session.runId || this.resultPresented || !this.flow?.result) return
        this.resultPresented = true
        this.session.bus.emit('settlement_requested', { runId: this.session.runId })
      })
      if (this.meta && !this.meta.finalRewards[this.finalRewardId()])
        throw new Error('最终收益ID不存在：' + this.finalRewardId())
      this.pauseMenu = new PauseOverlay({
        scene: this,
        store: this.store,
        host: {
          // 需求 §4.3：「暂停后敌人、子弹、伤害与战斗计时一并停止」。
          // 时钟 + 物理世界**都要**冻，理由见 `PauseOverlay` 文件头。
          //
          // 用 `'user'` 这个 reason 而不是另起一个：`update()` 里"下一轮倒计时"
          // 那段本来就靠 `reasons.has('user')` 判断要不要暂停推进。
          pause: () => this.session.pause('user'),
          resume: () => {
            // ⚠️ **两种暂停都要清**，只清 'user' 会把玩家永久卡住：
            //
            // `'hidden'` 是 `CombatSession` 自己在 `window.blur` / 标签页切走时加的
            // （防的是"人不在的时候继续挨打"）。以前的唯一出口是空格上的
            // `session.togglePause()`，而那个键现在归暂停菜单了 —— 于是"切出去过一趟"
            // 之后再点「继续游戏」，`'hidden'` 还留在集合里，时钟永远不动。
            // （实测：blur 之后菜单开着也停、关掉还停。）
            //
            // 顺序无所谓：`resume()` 只在"集合空了"的时候才真的恢复时钟，
            // 所以两条都调，谁先谁后都对。
            this.session.resume('user')
            this.session.resume('hidden')
          },
          // 暂停菜单里的「返回主菜单」**不结算**：需求 §4.3 写的是
          // 「本局进度不会保存」，确认后直接回主菜单。
          quitToMenu: () => this.backToMenu(),
          // 暂停期间这些值不会变，所以 `PauseOverlay` 只在打开时取一次快照。
          //
          // 2026-10-16 补上「能量」与「装备技能」：它们原来一直显示「—」，
          // 因为这份快照**压根没给**这几个字段 —— 不是界面的问题。（原来的注释写
          // "护盾 / 能量 / 技能在 balance.json 里还没有字段"，早就过时了：玩家现在有护盾，
          // 能量就是 `combat.json` 的 `player.maxStamina`，也就是战斗 HUD 上那条「能量」。）
          //
          // ⚠️ 三个名字指同一个东西，是**历史遗留**而不是笔误，别照着一个去改另一个：
          // 界面写「能量」，D4 的快照字段叫 `magic`（局外成长里那条成长线的 id 也是 `magic`，
          // 显示名倒是「能量上限」），D1 这边叫 `stamina`。要统一是跨域改名，得先在群里说 ——
          // 这里只做映射。
          snapshot: () => ({
            characterId: this.flow?.context.characterId ?? this.store.profile.selected.characterId,
            difficulty: this.label(),
            hp: Math.round(this.session.player.model.hp),
            maxHp: this.session.player.model.maxHp,
            shield: Math.round(this.session.player.model.shield),
            maxShield: this.session.player.model.maxShield,
            magic: Math.round(this.session.player.stamina),
            maxMagic: this.session.player.maxStamina,
            weaponName: this.session.weapon.name,
            skillName: this.skillNames(),
          }),
        },
      })
      const unsubscribeHiddenPause = this.session.bus.on('app_paused', ({ reason }) => {
        if (
          reason !== 'hidden' ||
          this.pauseMenu.isOpen ||
          this.session.reasons.size !== 1 ||
          this.runEnded ||
          this.flow?.phase !== 'playing'
        ) return
        // 窗口失焦也只使用同一个精致暂停菜单，不再显示旧的简单提示块。
        this.pauseMenu.show()
      })
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribeHiddenPause)
      this.encounterCodex = new EncounterCodexOverlay({
        scene: this,
        bus: this.session.bus,
        store: this.store,
        bundle: this.bundle,
        difficulty: this.difficulty,
        host: {
          pause: () => this.session.pause('codex'),
          resume: () => {
            this.session.resume('codex')
            this.session.resume('hidden')
          },
          canOpen: () => this.flow?.phase === 'playing' &&
            this.session.player.model.alive && !this.grabbing &&
            !this.session.clock.paused && !this.session.clock.frozen &&
            !this.pauseMenu.isOpen && !this.elevatorPanel.visible &&
            !this.loot.replacementPending,
        },
      })
      this.bindKeys()
      // 出生点就在楼梯间门外的走廊上（`DungeonStages.spawn`），一帧都不用进房。
      this.syncRoomState()
      // 开局这一屏也要走一遍 `refreshStairPads()`：上/下两个入口的可见性是它一处
      // 算的，别让"开局这一层"成为唯一一条不走它的路径（那正是「以后有人给第 1 层
      // 加了个入口、而它只在换层时才亮」这类错的温床）。
      // ★ 2026-10-22 晚起，第 1 层（逸夫楼 1F）**真的会亮一个**：它没有首领房 =
      // 没有门槛（`bossDown()`），所以一进游戏，楼梯间**右边**那个暖黄的「上一层」
      // 就已经亮着 —— 这正是用户要的「进去后先是 YF1，然后可以从楼梯间上一层」。
      this.refreshStairPads()
      // 电梯面板这时是关着的（玩家不在电梯间里），建出来就行 —— 走进去才弹。
      if (this.mode === 'bossrush') {
        // BOSSRUSH 一进来就站进首领房开第一场；天赋从「击败首领」来，
        // 不走闯关模式的出发准备三选一，所以这里不调 `offerOpeningTalent()`。
        this.startBossRushFloor()
      } else {
        // 移动端开局会紧接着触发全屏/方向变化；晚一帧开面板，避免在视口还没
        // 稳定时测量天赋面板。PC 仍是原来的 0 延迟。
        this.time.delayedCall(isMobileLike() ? 180 : 0, () => this.session.offerOpeningTalent())
      }
    } catch (e) {
      this.showFatal(e)
    }
  }

  /** 把当前测试/正式档里的角色被动和技能重新应用到本局。 */
  private applyProfileToRun(): void {
    const characterId = this.skillLab ? this.store.profile.selected.characterId :
      this.flow?.context.characterId ?? this.launchCharacterId ?? this.store.profile.selected.characterId
    this.session.setCharacterVoice(characterId)
    if (!this.meta) return
    const permanent = effectiveStats(this.store.profile, this.meta, characterId)
    this.session.player.setCharacter(characterId)
    this.session.applyPermanentRunStats({
      maxHp: effectiveMaxHp(this.bundle.balance.baseline.player.maxHp, permanent),
      maxStamina: effectiveMaxEnergy(this.cfg.player.maxStamina),
      maxShield: effectiveMaxShield(this.cfg.player.maxShield),
      attackSpeedPct: 0,
      moveSpeedPct: permanent.moveSpeedPct,
      energyRegenPct: permanent.energyRegenPct,
    })
    const characterSkill = this.meta.characters[characterId]?.skill
    const skillLevel = skillLevelOf(this.store.profile, this.meta, characterId)
    const rank = characterSkill?.levels[Math.max(0, skillLevel - 1)]
    if (!characterSkill || !rank) return
    this.session.configureCharacterSkill({
      id: characterSkill.id,
      name: characterSkill.name,
      description: [characterSkill.description, rank.description].filter(Boolean).join('\n'),
      kind: characterSkill.kind,
      level: skillLevel,
      cooldownMs: rank.cooldownMs,
      durationMs: rank.durationMs,
      attackSpeedPct: rank.attackSpeedPct,
      distance: rank.distance,
      dashMs: rank.dashMs,
      dashDamage: rank.dashDamage,
      iframeMs: rank.iframeMs,
      attackSpeedPerEnemyPct: rank.attackSpeedPerEnemyPct,
      maxMechanicEnemies: rank.maxMechanicEnemies,
      pageDamage: rank.pageDamage,
      fireIntervalMs: rank.fireIntervalMs,
      range: rank.range,
      maxCharges: rank.maxCharges,
      beatPeriodMs: rank.beatPeriodMs,
      beatHitWindowMs: rank.beatHitWindowMs,
      songCooldownMs: rank.songCooldownMs,
      maxStacks: rank.maxStacks,
      stackDurationMs: rank.stackDurationMs,
      redDamage: rank.redDamage,
      redDamagePerStackPct: rank.redDamagePerStackPct,
      redRadius: rank.redRadius,
      damageBonusPctPerStack: rank.damageBonusPctPerStack,
      moveSpeedPctPerStack: rank.moveSpeedPctPerStack,
      shieldPerStack: rank.shieldPerStack,
      blueShieldRestore: rank.blueShieldRestore,
      manaCost: rank.manaCost,
    })
  }

  /** 测试场专用状态。正式入口始终返回 null。 */
  skillLabState(): SkillLabState | null {
    if (!this.skillLab || !this.meta) return null
    const characterId = this.store.profile.selected.characterId
    const character = this.meta.characters[characterId]
    if (!character) return null
    const level = skillLevelOf(this.store.profile, this.meta, characterId)
    const rank = character.skill.levels[Math.max(0, level - 1)]!
    return {
      characterId,
      characterName: characterById(characterId)?.name ?? characterId,
      skillName: character.skill.name,
      level,
      difficulty: this.difficulty,
      difficultyLabel: this.label(),
      lines: this.skillLabLines(character.skill.kind, rank),
    }
  }

  /** 测试场 F2：重新显示“发现新怪物”提示，不修改玩家的永久已读记录。 */
  showLabEncounterPrompt(): boolean {
    if (!this.skillLab || !this.encounterCodex) return false
    return this.encounterCodex.preview({ kind: 'splitter', entryId: 'splitter-0' })
  }

  /** 测试场专用角色切换。 */
  cycleSkillLabCharacter(delta: number): boolean {
    if (!this.skillLab) return false
    const ids = CHARACTERS.map((character) => character.id)
    const current = Math.max(0, ids.indexOf(this.store.profile.selected.characterId))
    const next = (current + delta + ids.length) % ids.length
    const characterId = ids[next]
    if (!characterId) return false
    this.skillLabCharacterId = characterId
    this.store.update((draft) => {
      if (!draft.unlocks.characters.includes(characterId)) {
        draft.unlocks.characters.push(characterId)
      }
      draft.selected.characterId = characterId
      draft.upgrades[trackKey(characterId, 'skill')] = this.skillLabLevel - 1
    })
    this.applyProfileToRun()
    return true
  }

  /** 测试场专用技能等级调整，范围为 1—4。 */
  changeSkillLabLevel(delta: number): boolean {
    if (!this.skillLab || !this.meta) return false
    const characterId = this.store.profile.selected.characterId
    const level = skillLevelOf(this.store.profile, this.meta, characterId)
    const next = Phaser.Math.Clamp(level + delta, 1, 4)
    if (next === level) return false
    this.skillLabLevel = next
    this.store.update((draft) => {
      draft.upgrades[trackKey(characterId, 'skill')] = next - 1
    })
    this.applyProfileToRun()
    return true
  }

  /** 测试场专用难度切换；切换后重开本局，角色与技能等级保持不变。 */
  changeSkillLabDifficulty(delta: number): boolean {
    if (!this.skillLab) return false
    const current = DIFFICULTIES.indexOf(this.difficulty)
    const next = DIFFICULTIES[(current + delta + DIFFICULTIES.length) % DIFFICULTIES.length]
    if (!next) return false
    this.restartDifficulty(next)
    return true
  }

  /** 测试 HUD 锚点：小地图下方，并为局内金币条留出空间。 */
  skillLabHudAnchor(): { x: number; y: number } | null {
    if (!this.skillLab) return null
    return this.minimap.belowPanel(this.cameras.main, 48)
  }

  private skillLabLines(
    kind: 'haste' | 'dash' | 'summon' | 'performance' | 'chess',
    rank: {
      cooldownMs: number
      durationMs: number
      attackSpeedPct: number
      distance: number
      dashMs: number
      dashDamage: number
      iframeMs: number
      attackSpeedPerEnemyPct: number
      maxMechanicEnemies: number
      pageDamage: number
      fireIntervalMs: number
      range: number
      maxCharges: number
      beatPeriodMs: number
      beatHitWindowMs: number
      songCooldownMs: number
      maxStacks: number
      stackDurationMs: number
      redDamage: number
      redDamagePerStackPct: number
      redRadius: number
      damageBonusPctPerStack: number
      moveSpeedPctPerStack: number
      shieldPerStack: number
      blueShieldRestore: number
      manaCost: number
    },
  ): string[] {
    if (kind === 'chess')
      return [
        `每颗 ${rank.pageDamage} 伤害 · 4颗棋子`,
        this.touchControls ? '点技能键布棋 · 拖动选落点' : 'Space 布棋 · 左键落子',
        '延迟1.5秒 · 大范围十字爆炸',
      ]
    if (kind === 'haste') {
      return [
        `冷却 ${rank.cooldownMs / 1000}s`,
        `攻速 +${rank.attackSpeedPct}%`,
        `持续 ${rank.durationMs / 1000}s`,
      ]
    }
    if (kind === 'summon') {
      return [
        `冷却 ${rank.cooldownMs / 1000}s`,
        `参考书 ${rank.durationMs / 1000}s · 射程 ${rank.range}px`,
        `书页 ${rank.pageDamage} 伤害 / ${rank.fireIntervalMs}ms`,
        `充能 ${rank.maxCharges}`,
      ]
    }
    if (kind === 'performance') {
      return [
        this.touchControls ? '无冷却 · 魔力耗尽或再点技能键停止' : '无冷却 · 魔力耗尽或再按 Space 停止',
        `节拍 ${rank.beatPeriodMs}ms · 命中窗 ${rank.beatHitWindowMs}ms`,
        `红歌 ${rank.redDamage} 伤害 / max${rank.maxStacks}层`,
        `蓝歌护盾 ${rank.blueShieldRestore} · 每首 ${rank.manaCost} 魔力`,
      ]
    }
    const lines = [
      `冷却 ${rank.cooldownMs / 1000}s`,
      `突进 ${rank.distance}px / ${rank.dashMs}ms`,
      `沿途伤害 ${rank.dashDamage} · 无敌 ${rank.iframeMs}ms`,
    ]
    if (rank.attackSpeedPerEnemyPct > 0) {
      lines.push(
        `穿敌 +${rank.attackSpeedPerEnemyPct}% 攻速/名，最多 ${rank.maxMechanicEnemies} 名`,
        `Buff ${rank.durationMs / 1000}s`,
      )
    }
    return lines
  }

  /** 首领技能的合法活动范围：首领房；换图/过场时退回整层包围盒。 */
  private bossEncounterBounds(): { left: number; top: number; right: number; bottom: number } {
    const room = this.dungeon.rooms.find((unit) => unit.room.kind === 'boss')?.room.rect
      ?? this.activeRoom?.room.rect
    return room
      ? bossArenaBoundsFromRect(room)
      : { left: 0, top: 0, right: this.cfg.arena.width, bottom: this.cfg.arena.height }
  }

  /** 建一台首领技能控制器。BOSSRUSH 一层多首领时每只各一台。 */
  private makeBossEncounterController(): BossEncounterController {
    if (!this.bossSkillsTable) throw new Error('首领技能表尚未加载')
    return new BossEncounterController(this, this.session, this.bossSkillsTable, {
      bounds: () => this.bossEncounterBounds(),
      sfxVolume: () => this.store?.profile.settings.sfxVolume ?? this.cfg.audio.shotVolume,
      bossSkillSfx: () => this.store?.profile.settings.bossSkillSfx ?? true,
      // BOSSRUSH 一层多首领：一只倒下时不要顺手清掉另一只给玩家的控制效果。
      resetPlayerControlOnClear: this.mode === 'campaign',
    })
  }

  /** 只清掉 BOSSRUSH 的额外控制器；`bossSkills` 是常驻的那一台。 */
  private disposeBossRushExtras(): void {
    for (const extra of this.bossRushExtras) extra.destroy()
    this.bossRushExtras.length = 0
  }

  /**
   * 给这一层的首领组合准备好控制器：第一位复用 `bossSkills`，其余各建一台。
   * **必须在 `spawnBoss()` 之前调**，否则第一帧的弹幕/技能时钟会按错的倍率起步。
   */
  private ensureBossRushControllers(count: number): BossEncounterController[] {
    this.disposeBossRushExtras()
    if (!this.bossSkills) throw new Error('主首领技能控制器不存在')
    const controllers = [this.bossSkills]
    for (let i = 1; i < count; i++) {
      const extra = this.makeBossEncounterController()
      this.bossRushExtras.push(extra)
      controllers.push(extra)
    }
    return controllers
  }

  /** 清空所有首领技能控制器（清层 / 换图 / 进商店）。 */
  private clearAllBossControllers(): void {
    this.bossSkills?.clear()
    for (const extra of this.bossRushExtras) extra.clear()
  }

  /**
   * 这一层还有没有活着的首领。BOSSRUSH 一层可能 1—3 位；
   * 普通闯关还是只看当前档位的那一位。
   */
  private anyBossAlive(): boolean {
    if (this.mode === 'bossrush') {
      const group = this.bossRush?.bossesAt(this.bossRushFloor) ?? []
      return group.some((boss) => this.session.enemies.bossStatus(boss.profile) !== null)
    }
    const profile = this.currentBossProfile()
    return profile !== null && this.session.enemies.bossStatus(profile) !== null
  }

  override update(_time: number, delta: number): void {
    if (!this.session) return
    if (this.flow?.phase === 'settlement') {
      this.session.player.draw()
      this.layoutHud()
      // 结算后触摸按钮必须一起收起，否则会压在结算画面上。
      this.updateTouchUi()
      return
    }
    this.driveGrab(delta)
    this.trackPlayerRoom()
    this.recontainPlayerInCombatRoom()
    this.updateTouchUi()
    this.tickCoop(delta)
    // `F` 只管**换层**（楼梯间里那两个入口）—— 门是走过去就行的，没有"过门键"了。
    // 人活着、没暂停才认 —— 也别在切走标签页的时候吃按键。
    if (
      Phaser.Input.Keyboard.JustDown(this.passKey) &&
      !this.session.clock.paused &&
      // 抓取期间只剩挣脱：换层键也不认（那时候人还挂在怪身上）
      !this.grabbing &&
      this.session.player.model.alive
    ) {
      // ⚠️ **两个入口各问各的**，顺序不代表优先级：两个方框之间隔得比
      //    「够得着」的门槛远（`stairPadSpots()`），所以**永远不会同时成立**。
      //    真要有一天同时成立了，说明有人把方框挪近了/把门槛调大了 ——
      //    那时该改的是那两个数，而不是在这里挑一个先判。
      const px = this.session.player.x,
        py = this.session.player.y
      // ★ 改了（2026-10-23）：**电梯不再用 `F`** —— 走进电梯间弹的是楼层面板，
      // 点一下 / 按数字键就走（`ElevatorPanel`）。`F` 只剩楼梯间那两个方框。
      if (this.shopWorld.tryPurchase()) {
        // 商品桌优先消费 F；失败也消费，避免同一下误触楼梯入口。
      } else if (
        this.mode === 'bossrush' &&
        this.bossRushPortal.visible &&
        this.bossRushPortal.near(px, py)
      ) {
        // BOSSRUSH 的两段流程都走门口这块传送阵：
        // 首领房 → 只有商店的新地方；商店 → 只有下一位首领的新房间。
        if (this.bossRushInShop) this.leaveBossRushShop()
        else if (this.bossRushWaitingForShop) this.enterBossRushShop()
      } else if (this.exitUp.visible && this.exitUp.near(px, py)) this.goUp()
      else if (this.exitDown.visible && this.exitDown.near(px, py)) this.goDown()
      else if (this.finalGate.visible && this.finalGate.near(px, py)) this.enterFinale()
      else if (this.exitUp.visible || this.exitDown.visible)
        this.notice.setText(this.stairHintWhenMissed())
    }
    this.exitUp.update(this.time.now)
    this.exitDown.update(this.time.now)
    this.finalGate.update(this.time.now)
    this.bossRushPortal?.update(this.time.now)
    this.trackChestOpened()
    this.shopWorld.update()
    // 门一开就换成亮绿 + 呼吸 —— 打完一间找不到门出不去是这一层最容易卡人的地方。
    // 用场景时间（`this.time.now`）而不是 `performance.now()`：暂停时场景时间会停，
    // 画面才是静的。
    this.scenery.update(this.time.now)
    this.session.update(delta)
    if (this.mode === 'bossrush' && this.bossRushArea === 'boss') {
      // 一层 1—3 位首领：每台控制器只驱动自己那个 profile。
      const group = this.bossRush?.bossesAt(this.bossRushFloor) ?? []
      const controllers = [this.bossSkills, ...this.bossRushExtras]
      group.forEach((boss, index) => controllers[index]?.update(boss.profile))
    } else if (this.mode !== 'bossrush') {
      this.bossSkills?.update(this.currentBossProfile() ?? -1)
    }
    // Scene.UPDATE在本帧物理事件和全部伤害生产者之后运行，不在单个死亡回调抢先暂停。
    // 联机：只要还有一方活着就不结算（另一方进入可被救援的阵亡态）。
    const outcome = this.flow?.adjudicate(this.coopAnyAlive())
    if (outcome === 'cleared') this.finishRun()
    else if (outcome === 'dead') this.endRun('dead')
    if (this.runEnded) return
    this.loot.update()
    this.loadout.update()
    this.skillHud.update()
    this.updateBossReinforcements()
    this.checkRoomCleared()
    this.layoutHud()
    this.updateHud()
    const ended = !this.session.player.model.alive
    // 结算面板铺上去之后就不需要这行兜底文字了（面板上的信息更全）。
    // 只有成长表读不出来、结算建不出来时，才退回无结算面板的兜底提示。
    const fallbackNotice = ended && this.settlementAdapter === null
    this.deathNotice.setVisible(fallbackNotice)
    if (fallbackNotice) {
      this.deathNotice.setText(
        this.gameWon
          ? `奶龙已击败 · 本局通关！`
          : this.session.player.model.deathCause === 'water'
            ? '落水身亡'
            : '你倒下了',
      )
      const camera = this.cameras.main
      this.deathNotice.setPosition(camera.width / 2, camera.height / 2)
    }
  }

  /* ------------------------------------------------------------ 整层连续：一间房的生命周期 */

  /**
   * 第零层是出发层、商店是安全屋：两处都全亮。
   * 其余楼层/房间保持暗区 + 玩家光圈。
   */
  private applyLightingMode(): void {
    // 第零层整层全亮；BOSSRUSH 整场取消暗区（用户 2026-11-28：「光照系统就取消掉」）。
    // 普通闯关的商店不是整层全亮，而是把商店房本身登记为固定亮区。
    this.session.lighting.setFullBright(this.layer === 0 || this.mode === 'bossrush')
    const lit: { x: number; y: number; width: number; height: number }[] = []
    const shop = this.dungeon.rooms.find((unit) => unit.room.kind === 'shop')
    if (shop) lit.push(this.roomRect(shop))
    this.session.lighting.setAlwaysLitRects(lit)
  }

  private roomRect(unit: DungeonRoom): { x: number; y: number; width: number; height: number } {
    const rect = unit.room.rect
    return {
      x: rect.x - rect.width / 2,
      y: rect.y - rect.height / 2,
      width: rect.width,
      height: rect.height,
    }
  }

  /**
   * **每帧算一次「我站在哪一间」**，变了就转接。整层连续里这是唯一的"进度"来源。
   *
   * ⚠️ `inset` 取玩家半径，与 `roomAt()` 的文档说的同一件事：不取 inset 的话，
   * 人刚跨过门口那条线（身体还有一截在门洞里）就算「进来了」，
   * 而**封门与刷怪都发生在那一刻**。封门后若身体还压着挡板，物理会把玩家
   * 推回走廊并导致关卡卡住（11.29 用户报的「怪还没打完就从房间卡出来」）。
   * 这里保持半径级判定，封门后的兜底由 `recontainPlayerInCombatRoom()` 负责：
   * 它的夹取边距包含挡板半厚，能把人放回挡板内侧。
   */
  private trackPlayerRoom(): void {
    if (this.gameWon || !this.session.player.model.alive) return
    const radius = this.session.player.model.stats.radius
    const unit = roomAt(this.dungeon.rooms, this.session.player.x, this.session.player.y, radius)
    const order = unit?.order ?? -1
    if (order === this.roomOrder) return
    this.session.clearRoomSkillObjects()
    this.roomOrder = order
    this.applyLightingMode()
    // 走到走廊里：把「现在在哪一间」清掉（小地图上的箭头本来就在那儿，见 `setPlayer`）。
    if (unit === null) {
      this.shopWorld.leaveRoom()
      this.syncElevatorPanel(null)
      this.syncRoomState()
      return
    }
    this.enterRoom(unit)
  }

  /**
   * 战斗房封门后的最后一道保险：**人必须在房间里**。
   *
   * 11.29 用户报「怪还没打完就从房间卡出来了」。根因是进房判定只收玩家半径，
   * 而门洞挡板向房内伸 `wallThickness / 2`（40px 墙 = 20px）：玩家中心刚过
   * 半径就被判进房，身体仍压着随后启用的挡板，Arcade 沿穿透最浅的一侧把他
   * 推回走廊。房间留在 `combatRooms` 里、门在他身后封死，关卡就卡住了。
   *
   * 这里不重做进房判定（那会让贴墙走的人迟迟不算进房），而是在每帧末尾
   * 把已经跑出去的人夹回挡板内侧。夹取边距包含挡板半厚，所以放回去之后
   * 身体不会再和挡板重叠。首领房有专门的 `bossArenaBounds`，不在这里处理。
   */
  private recontainPlayerInCombatRoom(): void {
    if (this.coopRole === 'guest') return
    const unit = this.activeRoom
    if (!unit || this.combatRooms.size === 0 || unit.room.kind === 'boss') return
    if (!this.session.player.model.alive) return
    const player = this.session.player
    const rect = unit.room.rect
    const margin = roomEnterInset(player.model.stats.radius, this.rooms.wallThickness) + 2
    const inside = clampPointInsideRoom(rect, player.x, player.y, margin)
    if (Math.abs(inside.x - player.x) < 0.5 && Math.abs(inside.y - player.y) < 0.5) return
    player.body.reset(inside.x, inside.y)
    player.draw()
    this.notice.setText(`${this.roomLabel(unit)} · 门已封死，战斗中不能离开房间`)
  }

  /**
   * 进一间房。**第一次进和回走是两件事** —— 回走的房间不刷怪、不封门、
   * 也不重发成长（「能回头」不该变成惩罚，也不该变成刷怪机）。
   */
  private enterRoom(unit: DungeonRoom): void {
    // 联机访客：世界进度完全跟随房主（刷怪/封门/宝箱/奖励/商店都以房主为准）。
    if (this.coopRole === 'guest') {
      // 访客先进房：通知房主把房主也拉进来（再由房主广播刷怪/封门）。
      if (this.coopRuntime?.ready && this.session.player.model.alive) {
        this.coopTransport?.send({
          type: 'enter_room',
          x: this.session.player.x,
          y: this.session.player.y,
        })
      }
      this.applyLightingMode()
      this.syncRoomState()
      this.notice.setText(this.roomBrief(unit))
      return
    }
    if (this.coopRole === 'host') this.pullGuestIntoRoom(unit)
    this.applyLightingMode()
    // ⚠️ **离开这一间之前先把宝箱结账**（见 `settleChest()`）：出了这道门，
    //    下面任何一条分支都可能 `loot.reset()` 把它连同「开过没有」一起抹掉。
    this.settleChest()
    this.shopWorld.leaveRoom()
    // ★ 2026-10-23：电梯面板**跟着「人现在在哪一间」开关** —— 走进电梯间弹、
    //    走进别的房（或走廊）关。放在最前面：后面每条分支都会 return。
    this.syncElevatorPanel(unit.room.kind)
    // ⚠️ **「还在打」要排在最前面，而且只看 `combatRooms`，不看 `visited`。**
    //
    // `roomAt()` 的判据是「身体整个进到房间里」（`inset = 玩家半径`），而门就开在房间的
    // 边界上 —— 于是**顶着封着的门站在门里的人**会被判成「不在任何一间房里」。
    // 玩家贴着门站、又走回来，就构成一次「重新进入」，而这时 `visited` 里已经有它了。
    //
    // 早先没有这一段，那么这一下会掉进下面的「回走」分支，通知栏印出
    // **「已清过，放心走」—— 而满屋子的怪就在他身边**。不抛错、不影响判定
    // （封门读的是 `combatRooms`，不是这里），只在画面上说反话。
    if (this.combatRooms.has(unit.order)) {
      this.syncRoomState()
      this.notice.setText(this.roomBrief(unit))
      return
    }
    const first = !this.visited.has(unit.order)
    this.visited.add(unit.order)
    if (!unit.needsFight) {
      // 不用打的房间：**一只都不刷**，门也不封。里面装的是什么，分两种 ——
      // 见下面的两支。**两支都要排在「回走」之前**（理由在下面那一段里）。
      if (roomHasChest(unit.room.kind)) {
        // 道具关 / 宝箱关：**要给宝箱** —— 不打怪的房间里如果连宝箱都没有，
        // 它就是个纯过道，玩家没有理由进来。（`chest` / `reward` 这类关别
        // 存在的意义就是「进来拿东西」。）
        //
        // ⚠️ 它**不发成长**：清房事件只从「打完怪」来。早先无条件发，玩家的体感是
        //    「打完怪给了一次，过一道门又给一次」，而那两间其实是**两件不同的事**。
        //
        // ⚠️ **这一段排在下面的「回走」之前，是 2026-10-21 改的。** 原来它排在后面，
        //    于是**回走的道具房再也拿不到宝箱**：第一次进来时宝箱生成了，出门去别的房
        //    那一趟 `loot.reset()` 把它销毁（宝箱只有一个位子），再回来时 `first === false`
        //    直接走「已清过，放心走」—— 宝箱**永久消失**，而且通知栏还说这间有宝箱。
        //    用户报的「宝箱生成和显示有问题」里就有这一半。
        //
        // ⚠️ **但「不用打」不是判据，「这一间装的是宝箱」才是。** 这一段原来是
        //    `if (!unit.needsFight)` 本身，于是**楼梯间也捞到了一个宝箱**
        //    （它的关别 `start` 同样不打架）—— 用户 2026-10-21 报的
        //    「进入楼梯间会生成一个宝箱，这不对」。判据搬回 D2 的 `roomHasChest()`，
        //    加新的非战斗关别时得在那里明确表态。
        //
        // 这一间的 `cleared` **不在这里写**：它的「做完」是**开箱**，见 `trackChestOpened()`。
        if (this.chestRoom !== unit.order) {
          // 宝箱**是这一间的东西**：开过就不再生（否则出门再进门 = 重抽武器），
          // 没开过则每次进来都摆回**同一个位置**（正中心）。`chestRoom` 已经等于
          // 这一间时什么都不做 —— 宝箱还在原地，连地上的武器都别动它。
          if (!this.lootedRooms.has(unit.order)) {
            this.loot.reset()
            const spot = chestSpotAtCenter(unit)
            this.loot.spawn(spot.x, spot.y)
            this.chestRoom = unit.order
          }
        }
        this.syncRoomState()
        this.notice.setText(
          `${this.roomLabel(unit)} · 这间不用打 · ` +
            (this.lootedRooms.has(unit.order)
              ? '宝箱已开过'
              : this.touchControls
                ? '有宝箱（点互动键开）'
                : '有宝箱（E 开）') +
            ' · 门一直开着',
        )
        return
      }
      // 楼梯间：**过道，不是一间内容房**（用户 2026-10-21：「楼梯间不算起点，
      // 应该是每层之间的中转站」）。里面没有怪、没有宝箱，**也不进 `cleared`** ——
      // 它没有"做完"这件事，房号那行字就一直读作「不用打」。
      //
      // 它有的是**上下楼的入口**（那两个方框），而那件事每层都可能不同
      // （第 1 层下面没有楼、没打完首领的层上不去），所以每进一次现算一遍。
      //
      // ★ 改了（2026-10-22 晚·七）：**这一支现在只给 `start`**。原来它接的是
      // 所有「不用打又没宝箱」的房 —— 空房、商店、以及新加的电梯间全挤进来，
      // 于是走进电梯间时通知栏写的是「每层之间的中转站 · 楼梯间里有下第 1 层的入口」
      // （那句是楼梯间的事，电梯里既没有楼梯也没有那两个方框）。
      if (unit.room.kind === 'start') {
        this.refreshStairPads()
        this.syncRoomState()
        this.notice.setText(this.stairBrief(unit))
        return
      }
      if (unit.room.kind === 'elevator') {
        this.syncRoomState()
        this.notice.setText(this.elevatorBrief(unit))
        return
      }
      if (unit.room.kind === 'shop') {
        this.shopWorld.showRoom(this.layer, unit)
        this.syncRoomState()
        return
      }
      // 其余「不用打又没宝箱」的房：空房。门一直开着，里面什么都没有。
      this.syncRoomState()
      this.notice.setText(
        `${this.roomLabel(unit)} · 这间不用打 · 门一直开着`,
      )
      return
    }
    if (!first) {
      this.syncRoomState()
      this.notice.setText(`${this.roomLabel(unit)} · 已清过，放心走`)
      return
    }
    this.combatRooms.add(unit.order)
    this.activeRoom = unit
    this.clearSince = null
    this.clearEmitted = false
    this.loot.reset()
    this.clearAllBossControllers()
    this.bossReinforcements.reset()
    this.session.enemies.setMinionCap(
      unit.room.kind === 'boss' ? this.cfg.encounter.bossReinforcements.maxAlive : null,
    )
    this.syncRoomState()
    this.spawnRoomEnemies(unit)
    this.notice.setText(this.roomBrief(unit))
  }

  /**
   * 把场上那个宝箱「开过没有」记到**它自己那一间**名下，然后放手。
   *
   * ⚠️ **必须在 `loot.reset()` 之前问** —— `reset()` 把 `state` 打回 `'absent'`，
   * 之后 `loot.opened` 就恒为假，再问也没有答案了。
   *
   * 只记「开过」的那一半：没开过的房间不进 `lootedRooms`，于是重进来时
   * 宝箱会照原样摆回去（`enterRoom()` 那一支），玩家不会因为出去绕了一圈就丢了它。
   */
  private settleChest(): void {
    if (this.chestRoom !== null && this.loot.opened) this.lootedRooms.add(this.chestRoom)
    this.chestRoom = null
  }

  /**
   * 宝箱**一开就算这一间做完了** —— 每帧看一眼，开了就结账。
   *
   * ⚠️ **为什么是每帧看，而不是「离开时结账」**：房号那行字（`StageBackground`）
   * 读的是 `cleared`，而玩家开完箱**不会立刻出门** —— 他要捡地上那把武器、读一读
   * 通知栏、再决定去哪儿。等他出门才变色的话，那一整段时间里地上都写着
   * 「不用打」，而箱子**已经空了**。（`settleChest()` 那条「离开时」的路径照旧保留：
   * 它是最后一道保险，万一有哪条路绕过了这里。）
   *
   * 判据是 `loot.opened`（只读），不是"宝箱还在不在" —— 开过的箱子仍然画在原地。
   */
  private trackChestOpened(): void {
    if (this.coopRole === 'guest') return
    const order = this.chestRoom
    if (order === null || !this.loot.opened || this.lootedRooms.has(order)) return
    this.settleChest()
    // ⚠️ 写在 `syncRoomState()` **之前**：房号那行字读的是它。
    this.cleared.add(order)
    this.syncRoomState()
  }

  /**
   * 宝箱该摆在**这一间的哪儿**：玩家身前 60px，但**不许出这一间**。
   *
   * ⚠️ 那条「不许出这一间」不是保险，是**必需**的：`enterRoom()` 是在玩家**刚跨进门口**
   * 那一刻触发的（`roomAt()` 要求身体整个进到房里），这时玩家离门外的走廊只有十几像素 ——
   * 「玩家上面 60px」正好落在**墙外**。而走廊和房间里一样是可走地面，
   * `safeSpawn()` 看不出区别（它只认地面不认墙），于是宝箱就摆到门外去了。
   *
   * （另一半原因在 `TerrainMap.safeSpawn()` 的通行半径上，见那份注释。）
   */
  private chestSpot(unit: DungeonRoom): { x: number; y: number } {
    return chestSpotIn(
      unit,
      this.session.player.x,
      this.session.player.y,
      60,
      this.cfg.chest.visualSize / 2,
    )
  }

  /**
   * 把「走过哪些房」「封着哪些门」「现在在哪一间」一次同步给三个收件人。
   *
   * 三处**共用一个函数**，因为它们本来就是同一件事的三个投影：观感层（`StageBackground`）、
   * 缩略图（`Minimap`）、物理（`CombatSession.sealDoors`）。分成三个调用点的话，
   * 迟早有一处漏调 —— 而漏的那一处表现是「门看着开着、人却过不去」（或反过来），
   * 两个方向都不报错。
   *
   * 三个收件人**各自幂等**（`setSealed` / `setCleared` 都比对集合，`setState` 重画一次），
   * 所以每帧调也不会抖 —— 但调用点仍然只在**状态真的变了**的时候，
   * 因为 `setSealed` 会把**这一层的门**全部重画一遍。
   *
   * ⚠️ **「去过没有」和「打完没有」是两份，三个收件人要的不是同一份**：
   * 小地图的标题写着「走过 N / M 间」，问的是**去过**（`visited`）；
   * 而地上的房号和门的颜色说的是**这一间能不能走了**，问的是**打完**（`cleared`）。
   * 两边都喂 `visited` 就是用户 2026-10-21 报的那条：「刚进普通关还没打怪就显示已清」。
   */
  private syncRoomState(): void {
    const rooms = this.dungeon?.rooms ?? []
    const visited = roomIdsOf(this.visited, rooms)
    const cleared = roomIdsOf(this.cleared, rooms)
    const sealed = this.sealedDoors()
    this.scenery?.setCleared(cleared)
    this.scenery?.setSealed(sealed)
    this.minimap?.setState(this.currentRoomId(), visited)
    this.session?.sealDoors(sealed)
  }

  /**
   * 现在该封着哪些门。**判据在 D2 的 `doorShouldBeClosed()` 里**（纯函数、
   * `roomFlow.test.ts` 钉着），这里只做「把判据喂给它、把结论落到实处」。
   *
   * 今天这一条退化成 `combatRooms` 的复制（那正是判据的全部内容：**只有正在战斗的
   * 房间关门**）。仍然走一遍判据而不是直接传 `combatRooms`，是为了**只有一个地方
   * 知道那条规则** —— 规则改了（比如将来「首领房要打完才放行」）这里自动跟上。
   */
  private sealedDoors(): ReadonlySet<number> {
    const sealed = new Set<number>()
    for (const order of this.combatRooms)
      if (doorShouldBeClosed({ ownerOrder: order, combatRooms: this.combatRooms }))
        sealed.add(order)
    return sealed
  }

  /**
   * 这一间的怪还差几只（活着 + 排队还没出生的）。
   *
   * ⚠️ **起点是 `remaining`，不是 `targets().length`。**
   *
   * `remaining = 池子里活着的 + 排队还没出生的`；而 `targets()` 只有**已经出生**的。
   * 刷怪是带延迟的（第二批有 `phaseDelayMs`），所以进房间那一刻「已出生的」是 0 ——
   * 拿 `targets().length` 当判据就会**当帧判定清空**：宝箱立刻掉、门立刻开、
   * 一层楼一间房都没打就"通关"了。
   *
   * 然后从这里扣掉**不在这一间里 / 已经挤出墙外再也打不到**的那些：
   * 前者是位置判据（怪被物理推到隔壁去了），后者是 `reachableRemaining()` 原来那道
   * 兜底（重叠的静态体会把怪继续往外推，于是它卡在墙外，而清场判定数的是"还活着的"
   * → **这一间永远清不完，卡死**）。
   */
  private roomRemaining(unit: DungeonRoom): number {
    const enemies = this.session.enemies
    let outside = 0
    for (const t of enemies.targets()) {
      const r = unit.room.rect
      const inside =
        t.x >= r.x - r.width / 2 &&
        t.x <= r.x + r.width / 2 &&
        t.y >= r.y - r.height / 2 &&
        t.y <= r.y + r.height / 2
      if (!inside || !this.session.terrain.isWalkable(t.x, t.y, 4)) outside++
    }
    return Math.max(0, enemies.remaining - outside)
  }

  /**
   * 清房判定：**这一间的怪清完 + 安静够 `settleMs`**。
   *
   * 两个条件缺一不可，各自的理由见 `clearSince` 与 `roomRemaining()`。
   * 宣告只发一次（`clearEmitted`），而「回走」的房间根本不进这条路径
   * （`activeRoom` 是 `null`）。
   */
  private checkRoomCleared(): void {
    if (this.coopRole === 'guest') return
    const unit = this.activeRoom
    if (unit === null || this.clearEmitted || this.gameWon) return
    if (!this.session.player.model.alive || this.session.clock.paused) return
    if (unit.room.kind === 'boss' && this.anyBossAlive()) {
      this.clearSince = null
      return
    }
    if (this.roomRemaining(unit) > 0) {
      this.clearSince = null
      return
    }
    const now = this.session.clock.nowMs
    if (this.clearSince === null) {
      this.clearSince = now
      return
    }
    if (now - this.clearSince < this.rooms.settleMs) return
    this.onRoomCleared(unit)
  }

  /** 首领存活期间按游戏时间补怪；活怪、等待出生和分裂子代共同占用上限。 */
  private updateBossReinforcements(): void {
    if (this.coopRole === 'guest') return
    // BOSSRUSH 也保留首领房补怪：有些首领技能是**依赖小怪**的
    // （圆头耄耋的 transmute 要把小怪变形、酸 sprinkler / 肥猫的 rally 要号令小怪）。
    // 一个空场地上放这些技能等于没放；补怪上限走 `combat.json` 的 bossReinforcements。
    if (this.session.clock.paused || this.session.clock.frozen) return
    const unit = this.activeRoom
    const bossAlive = unit?.room.kind === 'boss' && this.anyBossAlive()
    const count = this.bossReinforcements.update(
      this.session.clock.nowMs, bossAlive, this.session.enemies.minionPopulation,
    )
    if (!bossAlive) return
    if (!unit || count === 0) return
    this.spawnBossMinions(unit, count)
  }

  /** 首领房补怪能抽到的普通怪种类（按当前层解锁）。 */
  private bossMinionKinds(): EnemyKind[] {
    return (Object.keys(this.bundle.enemies.enemies) as EnemyKind[]).filter((kind) =>
      (kind !== 'muscovy' || this.layer >= this.cfg.arena.muscovyMinFloor) &&
      (kind !== 'nightmare_cat' || this.layer >= this.cfg.arena.nightmareCatMinFloor),
    )
  }

  /**
   * 在首领房里排队生成 `count` 只普通怪：落点离玩家至少 `SAFE_SPAWN_GAP`，
   * 并过 `safeSpawn()` / 房间矩形双重校验。BOSSRUSH 开局的初始小怪与
   * 之后的 8 秒补怪共用这一条路径。
   */
  private spawnBossMinions(unit: DungeonRoom, count: number): void {
    const kinds = this.bossMinionKinds()
    const player = this.session.player
    const far = unit.spawnPoints.filter((point) =>
      Math.hypot(point.x - player.x, point.y - player.y) >= SAFE_SPAWN_GAP,
    )
    const spots = far.length ? far : [...unit.spawnPoints].sort((a, b) =>
      Math.hypot(b.x - player.x, b.y - player.y) - Math.hypot(a.x - player.x, a.y - player.y),
    ).slice(0, 1)
    if (!spots.length || !kinds.length) return
    for (let i = 0; i < count; i++) {
      const raw = this.reinforcementRng.pick(spots)
      const spot = this.session.terrain.safeSpawn(
        raw.x, raw.y, ENEMY_CLEARANCE, player.model.stats.radius,
      )
      if (!containsPoint(unit.room.rect, spot.x, spot.y)) continue
      this.session.enemies.spawn(this.reinforcementRng.pick(kinds), 0, spot.x, spot.y)
    }
  }

  /**
   * 这一间清完了。**顺序是有讲究的**（三件事不能颠倒）：
   *
   * 1. **先解封**（`combatRooms.delete` + `syncRoomState`）—— 门开着是这一间的结果，
   *    而下一步发出去的事件会**当场暂停游戏**（`CombatSession` 收到 `room_cleared`
   *    会 `pause('reward')` 并弹三选一）。排在后面的话，暂停期间门还是封的，
   *    而玩家选完之后看到的是「强化生效了但门没开一下」。
   * 2. **宝箱**（只给精英关）—— 和 v4 一样：普通战斗房给三选一就够了，
   *    每一间都塞一个宝箱，宝箱就不值钱了。
   * 3. **最后才发 `room_cleared`** —— 它带着 `Room.id`（不是自己拼的房间号），
   *    因为奖励是**按房**记账的（`RewardRun.completedRooms`）：
   *    键撞了的话，重进一间已清过的房会再发一次成长。
   */
  private onRoomCleared(unit: DungeonRoom): void {
    if (this.coopRole === 'guest') return
    this.clearAllBossControllers()
    this.session.resetBossPlayerControl()
    this.bossReinforcements.reset()
    // 清房判定会忽略墙外残留怪；撤场而非击杀，避免它们占用下一间首领房的名额。
    this.session.enemies.despawnAll()
    this.clearEmitted = true
    this.activeRoom = null
    this.combatRooms.delete(unit.order)
    // ⚠️ **写在 `syncRoomState()` 之前** —— 房号那行字和门的绿都读 `cleared`，
    //    排在后面的话要等下一次同步才变色（表现是「门开了但房号还写着没打」）。
    this.cleared.add(unit.order)
    this.syncRoomState()
    this.ledger.countClearedRoom()
    if (this.mode === 'bossrush') {
      // BOSSRUSH 不发明「清房三选一」的 `room_cleared`：奖励按「击败第几层首领」
      // 由 `onBossRushCleared()` 单独发。否则会同时弹两层奖励面板。
      this.onBossRushCleared(unit)
      return
    }
    if (unit.room.kind === 'elite') {
      this.loot.reset()
      const spot = this.chestSpot(unit)
      this.loot.spawn(spot.x, spot.y)
    }
    this.session.bus.emit('room_cleared', {
      runId: this.session.runId,
      roomId: unit.room.id,
    })
    // ⚠️ **精英那一间也要更新通知栏。** 早先这一句套在 `kind !== 'elite'` 里，
    // 于是清完精英房之后屏幕上还留着一行「门已封上，清完才开」—— 门其实已经开了，
    // 而这一行正是玩家判断「现在能不能出去」的依据。（实测 2026-10-21 走一遍时看到。）
    this.notice.setText(
      unit.room.kind === 'elite'
        ? `${this.roomLabel(unit)} · 清怪完成 · ★ 宝箱已出现（${this.touchControls ? '点互动键开' : 'E 开'}）· 选择一项强化`
        : `${this.roomLabel(unit)} · 清怪完成 · 选择一项强化`,
    )
  }

  /**
   * 在一间房里刷怪。**位置全部来自 D2 给的刷怪点**，不是「以玩家为圆心撒一圈」——
   * 后者是按旧的大竞技场调的，撒在一间教室里等于怪全糊在玩家脸上。
   */
  private spawnRoomEnemies(unit: DungeonRoom): void {
    // 联机访客：不跑本地刷怪/AI，只渲染房主通过 enemies 快照广播的权威敌人。
    if (this.coopRole === 'guest') return
    this.session.beginTalentRoom(unit.room.id,unit.room.kind==='boss')
    if (this.mode === 'bossrush') {
      // BOSSRUSH 一层 1—3 位首领（简单 1 / 普通 2 / 困难 3），外加首领房小怪：
      // transmute / rally 这类技能需要目标，空场地上等于没放。
      const run = this.bossRush
      if (!run) return
      const group = run.bossesAt(this.bossRushFloor)
      if (!group.length) throw new Error(`BOSSRUSH 第 ${this.bossRushFloor} 层没有首领`)
      const scaling = run.scalingFor(this.bossRushFloor)
      const controllers = this.ensureBossRushControllers(group.length)
      for (const controller of controllers)
        controller.setScaling({
          barrageRate: scaling.barrageRate,
          projectileSpeed: scaling.projectileSpeedMultiplier,
          skillRate: scaling.skillRate,
          damage: scaling.damageMultiplier,
        })
      const spawnPoints = unit.spawnPoints.length
        ? unit.spawnPoints
        : [{ x: this.session.player.x, y: this.session.player.y }]
      group.forEach((boss, index) => {
        const spot = spawnPoints[index % spawnPoints.length]!
        this.session.enemies.spawnBoss(
          boss.profile,
          this.bossRushFloor,
          boss.id,
          spot.x,
          spot.y - 40,
          scaling.hp,
          boss.id === run.config.finalBoss,
          this.cfg.encounter.bossDamageMultiplier * scaling.damageMultiplier,
          false,
          scaling.speedMultiplier,
        )
      })
      this.spawnBossMinions(unit, run.config.initialMinions)
      return
    }
    const cx = this.session.player.x,
      cy = this.session.player.y
    // ⚠️ **离玩家进这间房时站的位置太近的刷怪点要跳过。**
    //    刚推门进来那一下是躲不开的，怪贴脸出生不是难度，是偷袭。
    //    落点全被滤掉时退回**最远的那个点**，而不是退回玩家脚下 ——
    //    宁可怪从房间那头走过来，也不要它长在玩家身上。
    const far = (q: { x: number; y: number }) => Math.hypot(q.x - cx, q.y - cy)
    const kept = unit.spawnPoints.filter((q) => far(q) >= SAFE_SPAWN_GAP)
    const spots = kept.length
      ? kept
      : unit.spawnPoints.length
        ? [unit.spawnPoints.reduce((a, b) => (far(b) > far(a) ? b : a))]
        : []
    // ⚠️ **刷怪点也要过 `safeSpawn()`。**
    //    D2 的刷怪点是从门可达的，但**不一定离墙够远** —— 怪的物理体一出生就
    //    和墙重叠，物理解算会把它**继续往外推**（已经重叠的静态体，推开方向由
    //    最小穿透轴决定，可能是墙外），于是它卡在墙外再也回不来，
    //    而清场判定数的是「还活着的怪」→ **这一间永远清不完，卡死**。
    const at = (i: number) => {
      const raw = spots.length === 0 ? { x: cx, y: cy } : spots[i % spots.length]!
      // ⚠️ 最后一个参数是**通行半径**（走得到那儿的是谁）= 玩家，不是怪的净空。
      //    见 `TerrainMap.safeSpawn()`：门洞比怪窄的房间（如种子 20261012 的 YF611），
      //    拿 26 去泛洪会把整间房判成「不可达」，刷怪点被扔到**隔壁房和走廊**。
      return this.session.terrain.safeSpawn(
        raw.x,
        raw.y,
        ENEMY_CLEARANCE,
        this.session.player.model.stats.radius,
      )
    }
    // 怪比刷怪点多时同一个点会叠人 —— 按序号错开一点，避免完全重合
    const offset = (i: number) => (spots.length && i >= spots.length ? (i % 3) * 26 - 26 : 0)
    // ⚠️ **强度按这一间的威胁预算来，不按层号。**
    //    `Room.budget` 由 D2 按「到楼梯间的跳数」算（`gen/budget.ts`），
    //    `budgetBase` 是 `t = 0`（出生点旁边那间）的值 —— 比值正好是强度倍数。
    const growth = unit.room.budget / this.rooms.budgetBase
    const p = roomPlan(this.bundle, this.cfg, this.difficulty, growth, this.layer, this.coopPlayerCount)
    // Elite rooms: one boss from the run's elite pool, shrunk and halved. It keeps
    // movement + barrages but never casts configured skills.
    if (unit.room.kind === 'elite' && this.bossPicks.elites.length > 0) {
      const hash = [...unit.room.id].reduce(
        (h, ch) => (((h << 5) - h) + ch.charCodeAt(0)) | 0,
        this.runSeed,
      )
      const elite = this.bossPicks.elites[Math.abs(hash) % this.bossPicks.elites.length]!
      const spot = at(0)
      const hp = Math.max(
        1,
        Math.round(
          (this.cfg.encounter.bossHp + (this.layer - 1) * this.cfg.encounter.bossHpPerStage) *
            this.cfg.encounter.eliteBossHpScale,
        ),
      )
      this.session.enemies.spawnBoss(
        elite.profile, this.layer, elite.id, spot.x, spot.y, hp,
        false, this.cfg.encounter.bossDamageMultiplier, true,
      )
      // An elite is still a room fight: keep a small escort so the player cannot
      // simply circle one shrunken boss in an otherwise empty classroom.
      for (let i = 0; i < this.cfg.encounter.eliteEscortCount; i++) {
        const escort = at(i + 1)
        this.session.enemies.spawn(
          i % 2 === 0 ? 'splitter' : 'sprayer',
          0,
          escort.x + offset(i + 1),
          escort.y + offset(i + 1),
        )
      }
      return
    }
    for (let i = 0; i < p.splitters; i++) {
      const s = at(i)
      this.session.enemies.spawn(
        'splitter',
        0,
        s.x + offset(i),
        s.y + offset(i),
        i >= Math.ceil(p.splitters * p.secondPhaseFraction) ? p.phaseDelayMs : 0,
      )
    }
    // 抓取怪：第三个轴（`arena.initialGrabbers`，可以是小数 = 概率）。
    // 靠近楼梯间的那几间算出来是 0 只 —— 先让玩家在别处认识「!」，再让它来抓人。
    for (let i = 0; i < p.grabbers; i++) {
      const k = p.splitters + p.tanks + i
      const s = at(k)
      this.session.enemies.spawn('grabber', 0, s.x + offset(k), s.y + offset(k))
    }
    for (let i = 0; i < p.sprayers; i++) {
      const k = p.splitters + p.tanks + p.grabbers + i
      const s = at(k)
      this.session.enemies.spawn('sprayer', 0, s.x + offset(k), s.y + offset(k))
    }
    for (const [kind, count] of [['muscovy', p.muscovies], ['nightmare_cat', p.nightmareCats]] as const) {
      for (let i = 0; i < count; i++) {
        const k = p.splitters + p.tanks + p.grabbers + p.sprayers +
          (kind === 'nightmare_cat' ? p.muscovies : 0) + i
        const s = at(k)
        this.session.enemies.spawn(kind, 0, s.x + offset(k), s.y + offset(k))
      }
    }
    for (let i = 0; i < p.tanks; i++) {
      const s = at(p.splitters + i)
      this.session.enemies.spawn(
        'tank',
        0,
        s.x + offset(p.splitters + i),
        s.y + offset(p.splitters + i),
      )
    }
    // 首领：**只有 `kind === 'boss'` 那一间出**。别的房间一只都不出 ——
    // 一局三层，三个首领，一层一个。
    //
    // ★ 改了（v5）：v4 这里写的是「只有本层的**最后一间**出（D2 只把它放在末间、
    // 而且不放侧室里）」—— 「末间」是进度轴的说法，「侧室」随 `Room.branch` 删了。
    // v5 里 D2 在平面图上**写死**是哪一间：YF604（一层 16 间里排第 5）。
    //
    // ⚠️ **别改回「主干上每一间都出一个」。** 那是「一局只有一层」时期的写法
    //    （那时一层十几间，隔几间摆一个首领才像有节奏）；现在一局三层、
    //    每层十六间房，再按主干摆就是一层两三个首领 —— 首领贬值成路障，
    //    而三个真正的首领（蘑菇 / 霜翼使徒 / 终焉蛛王）该各自守一层。
    //
    // 档位 = **层的序号**，不是房间进度：第 1 档是蘑菇首领（肉盾模板）、
    // 第 2 档是远程的霜翼使徒、第 3 档（最后一层）是终焉蛛王。`requestBoss()` 按这个号挑模板，
    // 末层那位走 `finalBoss: true`（不用远程模板 —— 那是「还没到最终战」的区分）。
    //
    // ⚠️ ★ 2026-10-22 晚：一局里第 1 档**今天不会出现** —— 第 1 层是逸夫楼 1F，
    //    它一间首领房都没有（13 间全空房），所以「蘑菇首领」这一局碰不到；
    //    真正要打的是第 2 层的霜翼使徒与第 3 层的终焉蛛王。
    //    **这是这一局的形状，不是 bug**：档位仍按层的序号取，改的是哪一层有首领。
    if (unit.room.kind === 'boss') {
      const pick = this.zone === 'finale' ? this.bossPicks.finalBoss : this.bossPicks.layers[this.layer - 1]
      if (!pick) throw new Error(`第 ${this.layer} 层没有首领抽取结果`)
      // 首领摆在**离房间中心最近的那个刷怪点**（`spawnPoints[0]`），再往上让 40px：
      // 首领体形大，摆在格子中心会有一截压在墙/课桌上。
      const spot = unit.spawnPoints[0] ?? { x: cx, y: cy }
      const finalBoss = this.zone === 'finale'
      this.session.enemies.spawnBoss(
        pick.profile,
        this.layer,
        pick.id,
        spot.x,
        spot.y - 40,
        finalBoss
          ? this.cfg.arena.finale.heartDemonHp
          : this.cfg.encounter.bossHp + (this.layer - 1) * this.cfg.encounter.bossHpPerStage,
        finalBoss,
        this.cfg.encounter.bossDamageMultiplier,
      )
    }
  }

  /** 一间房在通知栏里的那一行：房号、关别、尺寸、刷了什么。 */
  private roomBrief(unit: DungeonRoom): string {
    const r = unit.room.rect
    return (
      `${this.roomLabel(unit)} · ${r.width}×${r.height} · ${this.label()} · ` +
      `门已封上，清完才开`
    )
  }
  private kindLabel(unit: DungeonRoom): string {
    return ROOM_KIND_LABELS[unit.room.kind] ?? unit.room.kind
  }
  /** 门牌/通知栏用的「N 号 关别」；设施只写关别名。 */
  private roomLabel(unit: DungeonRoom): string {
    const kind = this.kindLabel(unit)
    return unit.displayNo == null ? kind : `${unit.displayNo} 号 ${kind}`
  }
  /** 按 `Room.id` 找一间，找不到给 `null`。 */
  private roomById(id: string): DungeonRoom | null {
    return this.dungeon?.rooms.find((r) => r.room.id === id) ?? null
  }
  /** 玩家现在在哪一间（`Room.id`）。拿不到时 `null` —— 小地图把 `null` 读作「不在任何一间房里」。 */
  private currentRoomId(): string | null {
    return this.dungeon?.rooms.find((r) => r.order === this.roomOrder)?.room.id ?? null
  }
  /* ------------------------------------------------------------ 换层 */

  /**
   * 生成第 `n` 层（1 起）。**一层楼一份几何**：`buildFloor()` 交出来的
   * `DungeonStages.stages` 里只有一关（整层），内容（关别 / 桌椅 / 刷怪点）随种子变。
   *
   * 种子取的是**开局就抽好的那一串**（`floorSeedList`），不是现抽一个 ——
   * 这样 `runSeed` 能复现整局，而不只是「回到某一层再生成一次」。
   *
   * ★ 改了（2026-10-22）：平面图是**按层取的**（`plans[n - 1]`）—— 第 1 层是逸夫楼 1F、
   * 第 2 层是 3F、第 3 层是 6F。
   * 越界由 `floorPlansForRun()` 那层校验挡在前面（条数 = `arena.maxStages` = `floors`），
   * 所以这里的 `!` 是在断言一件**已经被验过**的事。
   */
  /** 当前区域的进度键：1F=0、第 1—3 层=1..3、8F 最终战=4。 */
  private areaKey(): number {
    return this.zone === 'finale' ? 4 : this.layer
  }
  /**
   * 生成**当前区域**。几何来自本局抽中的平面图；种子来自 `floorSeedList`
   * （0=1F，1—3=层，4=8F），所以同一 `runSeed` 能复现整局。
   */
  private buildArea(): DungeonStages {
    if (this.mode === 'bossrush') return this.buildBossRushArea('boss')
    const entry =
      this.zone === 'finale'
        ? this.runPlans.finale
        : this.layer === 0
          ? this.runPlans.prologue
          : this.runPlans.layers[this.layer - 1]!
    const seed = this.floorSeedList[this.areaKey()] ?? this.runSeed
    return buildDungeonStages(seed, this.rooms, entry.plan, this.cfg)
  }

  /**
   * BOSSRUSH 的两张图：`boss` 只有一间大厅，`shop` 只有一间商店。
   * 两张图外框都是 190×60 格，所以换图时物理世界大小不变（见 `applyArena()`）。
   */
  private buildBossRushArea(area: 'boss' | 'shop'): DungeonStages {
    const file =
      area === 'boss' ? FLOOR_PLAN_BOSSRUSH_BOSS_NAME : FLOOR_PLAN_BOSSRUSH_SHOP_NAME
    const plan = floorPlanFromCache(this.cache.json, this.rooms, file)
    return buildDungeonStages((this.runSeed ^ 0x42525553) >>> 0, this.rooms, plan, this.cfg)
  }
  /**
   * 把**整层的包围盒**写回 `cfg.arena`。换层/换区域时包围盒必须不变；
   * 不同时当场抛（物理世界边界在 CombatSession 构造时就定死了）。
   */
  private applyArena(): void {
    const arena = arenaOf(this.dungeon.map)
    if (
      this.sessionStarted &&
      (arena.width !== this.cfg.arena.width || arena.height !== this.cfg.arena.height)
    )
      throw new Error(
        `当前区域（${this.areaTitle()}）的包围盒（${arena.width}×${arena.height}）与上一层` +
          `（${this.cfg.arena.width}×${this.cfg.arena.height}）不一样 —— 换层换的应该是内容，` +
          `不是尺寸（物理世界边界在 CombatSession 构造时就定死了）。`,
      )
    this.cfg.arena.width = arena.width
    this.cfg.arena.height = arena.height
  }
  /** 前进一步：1F→第 1 层、第 1→2 层、第 2→3 层；第 3 层没有上一层。 */
  private goUp(): void {
    if (this.zone === 'finale' || this.layer >= this.floors) return
    this.goToFloor(this.layer + 1)
  }
  /** 回去一步：第 3→2 层、第 2→1 层、第 1 层→1F；1F 没有下一层。 */
  private goDown(): void {
    if (this.zone === 'finale' || this.layer <= 0) return
    this.goToFloor(this.layer - 1)
  }
  /** 记下**当前区域**的进度；必须在改 `layer` / `zone` 之前调。 */
  private leaveFloor(): void {
    this.progress.save(this.areaKey(), {
      visited: this.visited,
      cleared: this.cleared,
      lootedRooms: this.lootedRooms,
    })
  }
  /**
   * 换上**当前 `layer` / `zone`** 的几何与观感。
   * 所有按房的记账都要按区域清空并从 `progress.restore()` 取回。
   */
  private loadFloor(fromElevator: string | null = null): void {
    this.clearAllBossControllers()
    this.bossReinforcements.reset()
    this.session.enemies.despawnAll()
    this.dungeon = this.buildArea()
    this.applyArena()
    this.stageConfig = parseStageCollisions(this.dungeon.stages, FLOOR_STAGE)
    this.scenery.destroy()
    this.drawWorld()
    this.applySceneryLightMask()
    this.minimap.setFloor(
      this.dungeon.map,
      this.areaKey(),
      this.floors,
      this.zone === 'finale',
      null,
      this.areaTitle(),
    )
    const past = this.progress.restore(this.areaKey())
    this.visited = past === null ? new Set() : new Set(past.visited)
    this.cleared = past === null ? new Set() : new Set(past.cleared)
    this.lootedRooms = past === null ? new Set() : new Set(past.lootedRooms)
    this.chestRoom = null
    this.combatRooms.clear()
    this.activeRoom = null
    this.roomOrder = -1
    this.clearSince = null
    this.clearEmitted = false
    this.loot.reset()
    this.session.rewards.forgetFloor()
    this.shopWorld.leaveRoom()
    this.session.loadFloor(this.stageConfig)
    this.applyLightingMode()
    this.session.enemies.setFloor(this.layer)
    this.session.setTalentFloor(this.layer, this.zone === 'finale')
    this.ledger?.setDepth(this.layer)
    if (fromElevator !== null) this.spawnAtElevator(fromElevator)
    this.syncRoomState()
    if (this.zone === 'main' && this.layer >= 1)
      this.maxLayerReached = Math.max(this.maxLayerReached, this.layer)
    this.refreshStairPads()
    this.syncElevatorPanel(null)
    this.refreshFinalGate()
    this.notice.setText('')
  }

  /* ------------------------------------------------------------ BOSSRUSH */

  /**
   * 换 BOSSRUSH 的场地：`boss` 只有一间大厅，`shop` 只有一间商店。
   *
   * 两张图共用 190×60 格的外框，所以换图不会改物理世界大小；`CombatSession.loadFloor()`
   * 会把子弹 / 掉落 / 技能地面清干净，但**保留武器与天赋**（跨商店/跨层成长）。
   */
  private loadBossRushArea(area: 'boss' | 'shop'): void {
    this.clearAllBossControllers()
    this.disposeBossRushExtras()
    this.bossReinforcements.reset()
    this.session.enemies.despawnAll()
    this.session.clearRoomSkillObjects()
    this.session.rewards.forgetFloor()
    this.shopWorld.leaveRoom()
    this.loot.reset()
    this.chestRoom = null
    this.combatRooms.clear()
    this.visited.clear()
    this.cleared.clear()
    this.lootedRooms.clear()
    this.roomOrder = -1
    this.activeRoom = null
    this.clearSince = null
    this.clearEmitted = false
    this.bossRushPortal.hide()
    this.bossRushArea = area
    this.dungeon = this.buildBossRushArea(area)
    this.applyArena()
    this.stageConfig = parseStageCollisions(this.dungeon.stages, FLOOR_STAGE)
    this.scenery.destroy()
    this.drawWorld()
    this.applySceneryLightMask()
    this.session.loadFloor(this.stageConfig)
    this.applyLightingMode()
    this.session.enemies.setFloor(this.layer)
    this.session.setTalentFloor(this.layer, false)
    this.minimap.setFloor(
      this.dungeon.map,
      this.bossRushFloor,
      this.bossRush?.totalFloors ?? 8,
      false,
      null,
      this.areaTitle(),
    )
    this.syncRoomState()
  }

  /**
   * 开 BOSSRUSH 的下一场。**层数由 `BossRushRun` 自己推进**：击败首领时
   * `defeatCurrentBoss()` 已经把 `currentFloor` 挪到下一层，这里只读。
   *
   * 场地是「只有首领房」的那张图；从商店回来时先换图再摆首领。
   */
  private startBossRushFloor(): void {
    const run = this.bossRush
    if (!run) return

    this.bossRushFloor = run.currentFloor
    this.layer = this.bossRushFloor
    this.zone = 'main'
    this.bossRushWaitingForShop = false
    this.bossRushInShop = false
    this.bossRushFinalPending = false
    this.ledger?.setDepth(this.layer)

    if (this.bossRushArea !== 'boss') this.loadBossRushArea('boss')

    const unit = this.dungeon.rooms.find((entry) => entry.room.kind === 'boss')
    if (!unit) throw new Error('BOSSRUSH 场地缺少首领房（floor-plan-bossrush-boss.json 的 BR_BOSS）')

    this.clearAllBossControllers()
    this.bossReinforcements.reset()
    this.session.enemies.despawnAll()
    this.session.clearRoomSkillObjects()
    this.session.rewards.forgetFloor()
    this.shopWorld.leaveRoom()
    this.loot.reset()
    this.chestRoom = null
    this.combatRooms.clear()
    this.visited.clear()
    this.cleared.clear()
    this.activeRoom = null
    this.roomOrder = -1
    this.clearSince = null
    this.clearEmitted = false
    this.session.setTalentFloor(this.layer, false)
    this.ledger?.setDepth(this.layer)

    // 从最上面的入口（楼梯间外走廊）进场；玩家往下走进首领房时，
    // 正常的 `trackPlayerRoom() → enterRoom()` 才触发刷怪和封门。
    this.placeBossRushEntry()
    this.bossRushPortal.hide()
    this.applyLightingMode()
    this.minimap.setFloor(this.dungeon.map, this.bossRushFloor, run.totalFloors, false, null, this.areaTitle())
    this.syncRoomState()
    this.notice.setText(
      `BOSSRUSH 第 ${this.bossRushFloor} / ${run.totalFloors} 层 · ` +
        `从上方入口往下走，进入首领房触发战斗`,
    )
    this.refreshBossRushHud()
  }

  /** 首领房 / 商店房间的「门内侧」坐标；传送阵和落地都用它。 */
  private roomDoorPoint(unit: DungeonRoom, inset: number): { x: number; y: number } {
    const rect = unit.room.rect
    const door = unit.doors[0]
    if (!door) return { x: rect.x, y: rect.y }
    const doorX = door.x + door.width / 2
    const doorY = door.y + door.height / 2
    const dx = rect.x - doorX
    const dy = rect.y - doorY
    const length = Math.hypot(dx, dy) || 1
    return { x: doorX + (dx / length) * inset, y: doorY + (dy / length) * inset }
  }

  /** 把玩家放进 `unit` 的门内侧 `inset` 像素，并过一遍安全落点。 */
  private placeAtRoomDoor(unit: DungeonRoom, inset = 100): void {
    const radius = this.session.player.model.stats.radius
    const point = this.roomDoorPoint(unit, inset)
    const at = this.session.terrain.safeSpawn(point.x, point.y, radius, radius)
    this.session.player.body.reset(at.x, at.y)
  }

  /**
   * BOSSRUSH 每层进场点：地图最上面的楼梯间外走廊。
   *
   * **不要**把玩家直接放进首领房 —— 那样 `activeRoom`/`combatRooms` 会被
   * `startBossRushFloor()` 预先写死，首领战在玩家还没进门时就开始了。
   * 现在从入口落地，等正常房间检测把玩家带进首领房再触发战斗。
   */
  private placeBossRushEntry(): void {
    const radius = this.session.player.model.stats.radius
    const at = this.session.terrain.safeSpawn(
      this.dungeon.spawn.x,
      this.dungeon.spawn.y,
      radius,
      radius,
    )
    this.session.player.body.reset(at.x, at.y)
  }

  /**
   * 首领清完后在首领房门口亮出传送阵；按 F 切到「只有商店」的那张图。
   *
   * 「随机」由 `ShopRun` 按 `shopId = 层号:SHOP` 懒生成：每层第一次进店
   * 都是一份新库存（和闯关的商店记账同一条规矩）。
   */
  private enterBossRushShop(): void {
    this.bossRushWaitingForShop = false
    this.bossRushInShop = true
    this.loadBossRushArea('shop')
    const shop = this.bossRushShopUnit()
    if (!shop) throw new Error('BOSSRUSH 商店图缺少 fixed:shop 房间')
    this.roomOrder = shop.order
    this.visited.add(shop.order)
    // 商店房很大：玩家落在房间中部（商品桌附近），传送阵留在门内 80px。
    // 这样一进店就能看见商品与商人；回程要往门口走，避免误触。
    this.placeAtRoomDoor(shop, Math.min(620, shop.room.rect.height * 0.45))
    this.shopWorld.showRoom(this.layer, shop)
    const portalAt = this.roomDoorPoint(shop, 80)
    this.bossRushPortal.show(portalAt.x, portalAt.y)
    this.bossRushPortal.setState(true, 0, '回首领房 · 走近按 F')
    this.syncRoomState()
    this.notice.setText(
      this.touchControls
        ? 'BOSSRUSH 随机商店 · 靠近商品点互动键购买 · 门口传送阵点互动键回首领房'
        : 'BOSSRUSH 随机商店 · 靠近商品按 F 购买 · 门口传送阵按 F 回首领房',
    )
    this.refreshBossRushHud()
  }

  /** 商店门口按 F：切回「只有首领房」的图，并把下一位首领摆好。 */
  private leaveBossRushShop(): void {
    if (!this.bossRushInShop) return
    this.bossRushInShop = false
    this.shopWorld.leaveRoom()
    this.startBossRushFloor()
  }

  private bossRushShopUnit(): DungeonRoom | null {
    return this.dungeon.rooms.find((unit) => unit.room.kind === 'shop') ?? null
  }

  /** 首领清完后，把传送阵摆在首领房门口内侧。 */
  private showBossRushPortalAtBossDoor(unit: DungeonRoom): void {
    const at = this.roomDoorPoint(unit, 90)
    this.bossRushPortal.show(at.x, at.y)
    this.bossRushPortal.setState(true, 0, '随机商店 · 走近按 F')
  }

  /** 首领倒下后的收尾：金币、经验/天赋、三个宝箱、下一层的门。 */
  private onBossRushCleared(unit: DungeonRoom): void {
    const run = this.bossRush
    if (!run) return
    const reward = run.defeatCurrentBoss()
    this.ledger.grant(reward.coins)
    this.bossRushWaitingForShop = !run.allDefeated

    if (run.allDefeated) {
      // 第八层是终点：不再刷箱子/开商店。最后一轮天赋仍然发，**选完再通关** ——
      // 否则结算面板会和天赋面板抢同一帧，最后两次升级等于白给。
      this.notice.setText(
        `第 ${reward.floor}/${run.totalFloors} 层 · ${this.bossRushName(reward.floor)}已击败 · ` +
          `BOSSRUSH 通关 · 获得 ${reward.coins} 金币`,
      )
      this.refreshBossRushHud()
      if (reward.talentChoices > 0) {
        this.bossRushFinalPending = true
        const offered = this.session.offerBossRushTalents(reward.talentChoices, reward.floor)
        if (!offered) {
          this.bossRushFinalPending = false
          this.flow?.recordFinalBossDeath()
        }
      } else {
        this.flow?.recordFinalBossDeath()
      }
      return
    }

    this.spawnBossRushChests(unit)
    this.showBossRushPortalAtBossDoor(unit)
    if (reward.talentChoices > 0)
      this.session.offerBossRushTalents(reward.talentChoices, reward.floor)
    this.notice.setText(
      `第 ${reward.floor}/${run.totalFloors} 层首领已击败 · 获得 ${reward.coins} 金币 · ` +
        `经验 +${reward.xpGained}（Lv.${reward.level}，天赋 +${reward.talentChoices}）· ` +
        `${this.bossRushConfig?.chestCount ?? 3} 个宝箱已出现 · 门口传送阵${this.touchControls ? '点互动键' : '按 F'}进随机商店`,
    )
    this.refreshBossRushHud()
  }

  /** BOSSRUSH 每层固定刷一组宝箱；位置按首领房宽度均分。 */
  private spawnBossRushChests(unit: DungeonRoom): void {
    const count = this.bossRushConfig?.chestCount ?? 3
    const rect = unit.room.rect
    const spacing = Math.min(240, rect.width / (count + 1))
    const points = Array.from({ length: count }, (_, index) => ({
      x: rect.x + (index - (count - 1) / 2) * spacing,
      y: rect.y + 40,
    }))
    this.loot.reset()
    this.loot.spawnMany(points)
    this.chestRoom = unit.order
  }

  private bossRushName(floor: number): string {
    const group = this.bossRush?.bossesAt(floor) ?? []
    return group.length ? group.map((boss) => boss.name).join(' + ') : '首领'
  }

  /** BOSSRUSH 专用读数：层数、首领、等级/经验、当前阶段。 */
  private refreshBossRushHud(): void {
    const run = this.bossRush
    if (!run || this.mode !== 'bossrush') return
    const phase = run.allDefeated
      ? '已通关'
      : this.bossRushInShop
        ? this.touchControls
          ? '随机商店 · 门口点互动键回首领房'
          : '随机商店 · 门口按 F 回首领房'
        : this.bossRushWaitingForShop
          ? this.touchControls
            ? '首领已击败 · 门口点互动键进商店'
            : '首领已击败 · 门口按 F 进商店'
          : this.activeRoom === null
            ? '从上方入口进首领房触发战斗'
            : '交战中'
    const line1 = this.bossRushInShop
      ? `BOSSRUSH 商店 · Lv.${run.level} EXP ${run.xpIntoLevel}/${run.xpToNext}`
      : `BOSSRUSH ${this.bossRushFloor}/${run.totalFloors} · Lv.${run.level} ` +
        `EXP ${run.xpIntoLevel}/${run.xpToNext}`
    const line2 = this.bossRushInShop
      ? '补给整备'
      : `首领：${this.bossRushName(this.bossRushFloor)}`
    this.bossRushHudText.setText(`${line1}\n${line2}\n${phase}`)
    this.bossRushHud.setVisible(true)
  }

  /**
   * 走进**电梯间**时通知栏那一行（★ 2026-10-22 晚·七）。
   *
   * 说的是「这儿能去哪」：已经解锁的层**有几个就报几个**（方框就摆在电梯里，
   * 一个已解锁的层一个）；一层都还没解锁时说明白**为什么**没有 ——
   * 不然玩家会以为电梯坏了。
   */
  private elevatorBrief(unit: DungeonRoom): string {
    const unlocked = this.elevatorTargets()
    const here = unlocked.length
      ? `面板里选一层（${unlocked.map((n) => this.elevatorLabel(n)).join(' / ')}），或按数字键`
      : '别的层还没解锁 —— 先从楼梯间往上走，或打完这层的首领'
    return `${this.roomLabel(unit)} · 电梯 · ${here}`
  }
  /**
   * 楼梯间那一间（`kind === 'start'`）。八张平面图（`floors.json`），
   * 但每一张都把楼梯间画在**逐格相同**的位置上（`x38 y31 11×12`，见各份的
   * `_stairwell_comment`）—— 所以它每层都是同一间房。**这是刻意的**：
   * 换层之后玩家落在楼梯间的同一处，方位感不用重建。
   * 但它的**内容**（要不要摆入口、摆几个）逐层不同。
   */
  private stairwellUnit(): DungeonRoom | null {
    return this.dungeon?.rooms.find((r) => r.room.kind === 'start') ?? null
  }
  /**
   * 本层首领倒下了没有。**它就是「前进方向能不能走」**（打完首领那个入口才亮）。
   * 前进是**上楼**（`exitUp`，暖黄）—— 见 `refreshStairPads()`。
   *
   * ★ 改了（2026-10-22 晚，D2 提的需求）：**这一层没有首领房 = 没有门槛**，
   * 返回 `true`。用户给第 1 层（逸夫楼 1F）的要求是「所有房间都是空房间，
   * 不生成任何东西」—— 那一层因此一间 `kind === 'boss'` 都没有，而它排在一局的
   * **第 1 层**（`floors.json`：1F → 2F → 3F → 4F → 5F → 6F），玩家进来就得能从楼梯间上第 2 层（3F）。
   *
   * 上一版是 `unit !== undefined && cleared.has(unit.order)` —— 找不到首领房就
   * 返回 `false`，于是那一层**永远**没有前进的入口：屏幕上什么都不缺、
   * 没有任何报错，只是楼梯间里少一个青绿的箭头，而玩家会把整层翻遍找一间
   * 根本不存在的首领房。**「没有首领」与「首领还活着」是两件事，
   * 上一版把它们写成了同一件。**
   *
   * ⚠️ 上界那一侧没变：一个平面图**至多**一间首领房（`validate/contract.ts`），
   * 「最后一层必须有首领房」由 `floors.test.ts` 盯着 —— 那是**一局**的性质
   * （最后一层打不出首领就永远通不了关），不是单张图的性质。
   */
  /** 本层的池内首领倒下了没有；1F 出发层没有首领，恒为 true。 */
  private bossDown(): boolean {
    if (this.zone === 'finale') return false
    if (this.layer === 0) return true
    return this.bossCleared.has(this.layer)
  }
  /**
   * 重算楼梯间里那两个入口的可见性与位置。**`loadFloor()` / `create()` /
   * 打完首领 / 走进楼梯间**都走它 —— 一处算，别处只读结果。
   *
   * | | 什么时候亮 | 位置 |
   * |---|---|---|
   * | **上一层**（暖黄，`exitUp`）= **前进** | 本层首领已倒下，**且**不是最后一层（最后一层是通关，走 `finishRun()`） | 楼梯间**右边**（`spots.up`），楼梯图下方 |
   * | **下一层**（青绿，`exitDown`）= **回去** | `floor > 1`。**不看首领** —— 回去不该有任何门槛，那是玩家自己走过的楼 | 楼梯间**左边**（`spots.down`），楼梯图下方 |
   *
   * ★ 改了（2026-10-22 晚）：两行的**含义**对调了（前进从「下一层」变成「上一层」）。
   * ★ 改了（2026-11-04，用户「向下的楼梯在左边，向上的楼梯放右边，互动点放在楼梯下方」）：
   * 两个方框从**上下排**改成**左右排**，并且一起下移到楼梯图下方 —— 与 `FloorExit`
   * 画的箭头仍然一致：左 = 青绿朝下、右 = 暖黄朝上。
   * 一局的层号现在与楼的层号同向（1F → 2F → … → 8F），所以「上」既是屏幕上的上方、
   * 也是关卡前进的方向、也是楼的层数，三个意思第一次对上了。
   *
   * ⚠️ 位置**不是** `dungeon.spawn`（楼梯间门外的走廊），是**楼梯间里面**
   * （用户 2026-10-21：「去下一层的路应该出现在楼梯间里，而不是楼梯间门口」）。
   * 两个入口的位置由 `stairPadSpots()` 按楼梯间的**大小**算，再过一遍
   * `safeSpawn()` —— 楼梯间是非战斗房、里面没有桌椅（`obstacles.ts` 对非战斗房
   * 直接返回空），所以这一步今天必然落在原地；留着他管的是**将来**。
   */
  /**
   * ★ 新增（2026-10-22 晚·七）：**电梯间里那几个方框**。
   *
   * 用户：「每层添加三个电梯间，可以在电梯间选择层数前往（**仅能前往当前已解锁层数**）」。
   *
   * | | 什么时候亮 | 摆在哪 |
   * |---|---|---|
   * | 第 N 层那个方框 | `N ≤ maxFloorReached` 且 `N ≠ 当前层` | 电梯间**竖着**排（第 1 层在最上、第 3 层在最下），与楼梯间两个方框同一个画法 |
   *
   * ⚠️ **三个电梯间各一套方框**（同一层里三处都能坐电梯），不是只认某一个。
   * 方框的 `dir` 只决定**颜色与箭头**：目标更高 = 暖黄朝上、更低 = 青绿朝下 ——
   * 与楼梯间那两个入口同一套色，玩家不用重新学。
   *
   * ⚠️ 位置那次 `safeSpawn()` 与楼梯间同理：电梯间今天是非战斗房、里面没有桌椅，
   * 所以今天必然落在原地；留着它管的是**将来**（电梯间里摆了东西的那天）。
   */
  /**
   * ★ 新增（2026-10-23）：**电梯允许去的层**。
   *
   * - **来过的层**（`≤ maxFloorReached`）：随便去 —— 回下层看看是应该的。
   * - **前进的下一层**：与楼梯间**同一个门槛**（本层首领已倒，或本层根本没有首领房）。
   *   用户：「YF1 开局……可以直接**楼梯或电梯**上 YF3」—— 1F 没有首领房 ⇒ 一进游戏，
   *   电梯里就该亮着「第 2 层」那个方框，而不是要先去楼梯间走一趟才「解锁」。
   *
   * ⚠️ 两条合起来才是「已解锁」：只按 `maxFloorReached` 算的话，开局电梯是个摆设
   * （实测就是这么发现的：第 1 层一个方框都没有，只能走楼梯）。
   * 而**再往上跳**（3F 没打完首领就想坐电梯去 6F）两条都不满足 ⇒ 没有方框。
   */
  private elevatorTargets(): number[] {
    const out: number[] = []
    const current = this.zone === 'main' ? this.layer : -1
    // 第 0 层 = 1F 出发层：电梯一直可以回去（电梯不列 1F 之外的设施）。
    if (current !== 0) out.push(0)
    for (let n = 1; n <= this.floors; n++) {
      if (n === current) continue
      if (n <= this.maxLayerReached) out.push(n)
      else if (current >= 0 && n === current + 1 && this.bossDown()) out.push(n)
    }
    return out
  }
  /** 电梯的层名：0 = 第 0 层（1F 出发层），1—3 = 第 N 层。**格式与其它层一致。** */
  private elevatorLabel(n: number): string {
    return `第 ${n} 层`
  }
  /** 电梯面板列第 0 层（1F 出发层）+ 第 1/2/3 层。 */
  private elevatorRows(): { target: number; label: string; here: boolean; unlocked: boolean }[] {
    const targets = new Set(this.elevatorTargets())
    const rows: { target: number; label: string; here: boolean; unlocked: boolean }[] = []
    for (let n = 0; n <= this.floors; n++) {
      rows.push({
        target: n,
        label: this.elevatorLabel(n),
        here: this.zone === 'main' && this.layer === n,
        unlocked: targets.has(n),
      })
    }
    return rows
  }
  /** 玩家走进 / 走出电梯间时开关面板。**一处在判定，别处只读结果。** */
  private syncElevatorPanel(kind: DungeonRoom['room']['kind'] | null): void {
    if (kind === 'elevator') {
      this.elevatorPanel.show(this.elevatorRows(), this.elevatorLabel(this.layer))
      return
    }
    this.elevatorPanel.hide()
  }
  /** 把玩家放到**目标层上同 id 那部电梯的门口**；目标图缺那部电梯就退回楼梯间门口。 */
  private spawnAtElevator(id: string): void {
    const unit = this.dungeon.rooms.find((r) => r.room.id === id && r.room.kind === 'elevator')
    if (unit === undefined) return
    const radius = this.session.player.model.stats.radius
    const cell = this.dungeon.map.navCellSize
    const door = unit.doors[0]
    let spot: { x: number; y: number } | null = null
    if (door !== undefined) {
      const cx = door.x + door.width / 2
      const cy = door.y + door.height / 2
      const alongX = door.axis === 'v'
      for (const step of [2, 1, 3]) {
        for (const sign of [1, -1]) {
          const p = alongX
            ? { x: cx + sign * step * cell, y: cy }
            : { x: cx, y: cy + sign * step * cell }
          if (this.dungeon.map.passages.some((q) => containsPoint(q.rect, p.x, p.y))) {
            spot = p
            break
          }
        }
        if (spot !== null) break
      }
    }
    const from = spot ?? { x: unit.room.rect.x, y: unit.room.rect.y }
    const at = this.session.terrain.safeSpawn(from.x, from.y, radius, radius)
    this.session.player.body.reset(at.x, at.y)
  }
  /** 坐电梯/楼梯换到第 `target` 层（0=1F，1—3=层）。 */
  private goToFloor(target: number, fromElevator: string | null = null): void {
    if (this.mode === 'bossrush') return
    if (target < 0 || target > this.floors || target === this.layer) return
    if (this.coopRole === 'guest') {
      // 访客不能自己切层：请求房主权威切层，随后 world 消息强制所有人跟随。
      if (this.coopRuntime?.ready) {
        this.coopTransport?.send({ type: 'change_floor', layer: target, zone: 'main' })
      }
      return
    }
    this.leaveFloor()
    this.layer = target
    this.zone = 'main'
    this.loadFloor(fromElevator)
  }
  /** 第 2 层池内首领死后，进入奶龙最终战。 */
  private enterFinale(): void {
    if (this.mode === 'bossrush') return
    if (this.zone !== 'main' || this.layer !== this.floors || !this.bossCleared.has(this.floors)) return
    if (this.coopRole === 'guest') {
      if (this.coopRuntime?.ready) {
        this.coopTransport?.send({ type: 'change_floor', layer: this.layer, zone: 'finale' })
      }
      return
    }
    this.leaveFloor()
    this.zone = 'finale'
    this.loadFloor()
  }
  /** 第 3 层首领房里的最终传送阵：只在池内首领已死时出现。 */
  private refreshFinalGate(): void {
    this.finalGate.hide()
    if (this.zone !== 'main' || this.layer !== this.floors || !this.bossCleared.has(this.floors)) return
    const room = this.dungeon.rooms.find((unit) => unit.room.kind === 'boss')?.room.rect
    if (!room) return
    const radius = this.session.player.model.stats.radius
    const at = this.session.terrain.safeSpawn(room.x, room.y, radius, radius)
    this.finalGate.show(at.x, at.y)
    this.finalGate.setState(true, 0, '最终战 · 奶龙 · 走近按 F')
  }
  /** 当前区域的首领档位（1F/没有首领时为 null）。 */
  private currentBossProfile(): number | null {
    if (this.mode === 'bossrush')
      return this.bossRush?.bossAt(this.bossRushFloor)?.profile ?? null
    if (this.zone === 'finale') return this.bossPicks.finalBoss.profile
    if (this.layer < 1 || this.layer > this.floors) return null
    if (this.activeRoom?.room.kind === 'elite') {
      const elite = this.session.enemies.eliteBossProfile()
      if (elite !== null) return elite
    }
    return this.bossPicks.layers[this.layer - 1]?.profile ?? null
  }
  /** HUD / 小地图的区域标题。 */
  private areaTitle(): string {
    if (this.mode === 'bossrush') {
      if (this.bossRushArea === 'shop') return 'BOSSRUSH 商店'
      const group = this.bossRush?.bossesAt(this.bossRushFloor) ?? []
      const label =
        group.length > 1 ? `${group[0]!.name} 等${group.length}位` : (group[0]?.name ?? '首领')
      return `BOSSRUSH ${this.bossRushFloor} / ${this.bossRush?.totalFloors ?? 8} · ${label}`
    }
    if (this.zone === 'finale') return '最终战 · 奶龙'
    if (this.layer === 0) return '第 0 层 · 出发层'
    return `第 ${this.layer} / ${this.floors} 层`
  }
  private refreshStairPads(): void {
    this.exitUp.hide()
    this.exitDown.hide()
    if (this.mode === 'bossrush') return
    if (this.zone === 'finale') return
    const stair = this.stairwellUnit()
    if (stair === null) return
    const spots = stairPadSpots(stair.room.rect, FloorExit.SIZE)
    const player = this.session.player.model.stats.radius
    const place = (p: { x: number; y: number }) =>
      this.session.terrain.safeSpawn(p.x, p.y, FloorExit.SIZE / 2, player)
    const canUp = this.layer === 0 || (this.layer < this.floors && this.bossDown())
    if (canUp) {
      const at = place(spots.up)
      this.exitUp.show(at.x, at.y)
    }
    if (this.layer > 0) {
      const at = place(spots.down)
      this.exitDown.show(at.x, at.y)
    }
  }
  /** 通知栏里「楼梯间现在能做什么」那一截。 */
  private stairHint(): string {
    const parts: string[] = []
    if (this.exitDown.visible)
      parts.push(`楼梯间里有下${this.layer - 1 === 0 ? '第 0 层' : `第 ${this.layer - 1} 层`}的入口`)
    if (this.exitUp.visible) parts.push(`楼梯间里已有上第 ${this.layer + 1} 层的入口`)
    return parts.join(' · ')
  }
  private stairBrief(unit: DungeonRoom): string {
    if (this.zone === 'finale')
      return `落点 · 最终战 · 对面的门里是${this.bossPicks.finalBoss.name}`
    const parts = [`${this.roomLabel(unit)}`, '每层之间的中转站']
    const here = this.stairHint()
    parts.push(here === '' ? '门一直开着' : here)
    if (this.layer === this.floors)
      parts.push('打倒本层首领后，首领房里会出现最终传送阵')
    else if (!this.exitUp.visible && !this.bossDown())
      parts.push(`打倒这层的首领，上第 ${this.layer + 1} 层的入口才亮在这儿`)
    return parts.join(' · ')
  }
  private stairHintWhenMissed(): string {
    const where = '（都在楼梯间里）'
    const up = this.layer + 1
    const down = this.layer - 1 === 0 ? '第 0 层' : `第 ${this.layer - 1} 层`
    if (this.exitUp.visible && this.exitDown.visible)
      return `要走到方框上才能换层：暖黄 = 上第 ${up} 层、青绿 = 下${down}${where}`
    if (this.exitUp.visible) return `要走到暖黄方框上才能上楼（第 ${up} 层）${where}`
    return `要走到青绿方框上才能下楼（${down}）${where}`
  }
  private showFloorExit(bonus: { name: string } | null): void {
    this.refreshStairPads()
    this.syncElevatorPanel(this.roomOrder >= 0 ? this.dungeon.rooms[this.roomOrder]?.room.kind ?? null : null)
    this.notice.setText(
      (bonus ? '获得随机武器：' + bonus.name + ' · ' : '') +
        `第 ${this.layer} 层通关 · ${this.bossName(this.layer)}已击败 · ` +
        `回楼梯间，走到暖黄方框上${this.touchControls ? '点互动键' : '按 F'}上到第 ${this.layer + 1} 层`,
    )
  }
  private finishRun(): void {
    if (this.gameWon || this.runEnded || !this.session.player.model.alive) return
    const room = this.dungeon.rooms.find((unit) => unit.room.kind === 'boss')
    if (room && !this.cleared.has(room.order)) {
      this.cleared.add(room.order)
      this.ledger.countClearedRoom()
    }
    this.activeRoom = null
    this.clearEmitted = true
    this.gameWon = true
    this.endRun('cleared')
    this.notice.setText(
      this.mode === 'bossrush'
        ? `奶龙已击败 · BOSSRUSH 通关${this.touchControls ? '' : ' · 按 R 开始新一局'}`
        : `奶龙已击败 · 本局通关${this.touchControls ? '' : ' · 按 R 开始新一局'}`,
    )
  }

  /** 通关奖励 id：BOSSRUSH 有自己的结算奖励（bossrush_clear），普通闯关读最终战配置。 */
  private finalRewardId(): string {
    return this.mode === 'bossrush'
      ? (this.bossRushConfig?.finalRewardId ?? 'bossrush_clear')
      : this.cfg.arena.finale.finalRewardId
  }
  /** 第 `layer` 层抽到的首领名；最终战返回奶龙。 */
  private bossName(layer = this.layer): string {
    if (this.mode === 'bossrush') return this.bossRushName(layer)
    if (this.zone === 'finale') return this.bossPicks.finalBoss.name
    if (layer < 1) return '首领'
    return this.bossPicks.layers[layer - 1]?.name ?? '首领'
  }

  /* ------------------------------------------------------------ 相机与观感层 */

  /**
   * 整层的**观感层**：地面、墙、门、房号，一次画完。
   *
   * ⚠️ 画的矩形与**物理撞的是同一批**（走 `stageGeometry()` 出来的那一份，
   * 不带 `frame_*` 那四块世界外沿）—— 观感与碰撞各推一遍的失败模式是
   * 「看得见的墙能穿过去、看不见的地方走不动」，两边都画得出来，而玩家只会说
   * 「这游戏碰撞坏了」。
   */
  /** 桌椅挂共享光罩；墙不挂。首层与每次换层重建世界后都要重挂。 */
  private applySceneryLightMask(): void {
    this.scenery.applyLightMask((object) => this.session.lighting.applyMask(object))
  }

  private drawWorld(): void {
    const layout = stageGeometry(
      this.stageConfig,
      FLOOR_STAGE,
      this.cfg.arena.width,
      this.cfg.arena.height,
    )
    this.scenery = new StageBackground(
      this,
      this.dungeon.map,
      this.dungeon.rooms,
      this.rooms,
      layout.solids,
      {
        // 「异常」层（8F）的小房间是**传送阵落点**，不是楼梯间：
        // 不画楼梯图、房号也改写成「落点 · 传送阵」（用户 2026-11-04）。
        // BOSSRUSH 的入口房是一间小前厅（首领图 / 商店图各一间）：不画楼梯。
        drawStairs: this.zone !== 'finale' && this.mode !== 'bossrush',
        arrivalRoom: this.zone === 'finale',
        startLabel: this.mode === 'bossrush' ? '入口' : undefined,
      },
    )
  }
  /**
   * 相机：**1:1 跟着玩家走**（整层 10520×2920，塞不进屏幕）。
   *
   * ⚠️ 缩放读的是 `cfg.camera.viewWidth / viewHeight`（**相机窗口在世界里有多大**），
   * 不是屏幕分辨率 —— 这样「看得见多大一片」与分辨率无关，大屏上东西更大、
   * 看得见的范围一样（推导见 `config.ts` 的 `camera` 那一段）。
   * 原来这里算的是 `min(1, 画布 / 竞技场)`：整张图塞进屏幕。
   * 那个式子在整层连续下会得到 **0.12 倍**，画面变成一张蚂蚁大的平面图。
   */
  private fitCamera(): void {
    // ⚠️ 抓取特写期间**不许重算**：这个函数是「整层按配置取景」，
    //    挂在窗口 resize 上 —— 特写时拖一下窗口，镜头就会被拍回全景，
    //    而玩家正被按在原地连点，画面却已经拉远（看起来像卡住了）。
    if (this.grabbing) return
    const cam = this.cameras.main
    // ★ 改了（2026-11-04，用户「一卡一卡」的第二轮排查）：**相机缩放取整数**。
    //
    // 原来它是 `min(1280/1344, 720/832) = 0.865` —— 一个非整数。而相机是
    // `startFollow(..., roundPixels = true, …)`：取景位置每帧被**取整到整数世界像素**，
    // 于是世界的推进只会是 0 / 2 / 3 px 这种**不均匀**的整数台阶（实测 240 帧里有
    // 12 帧完全不动），而角色是**亚像素**匀速滑（每帧 1.69 世界像素）。
    // 两者错开 → 角色相对地面每帧来回差 ±1px、并且时不时「停一下」，就是那个「卡」。
    //
    // 缩放取整之后，1 世界像素 = 1 屏幕像素，台阶变成**均匀**的 1 / 2 px（2,2,1,2,2,1…），
    // 眼睛读到的是一条匀速的线，而不是随机的大小跳。
    //
    // ⚠️ 代价：`camera.viewWidth/viewHeight` 从「看得见多大一片」降级成「**目标**取景」——
    // 实际可视范围现在是 `画布 ÷ 整数缩放`，会随窗口大小变（1280×720 时是 1280×720 世界像素，
    // 比原来的 1344×832 小一圈）。想改取景大小就调那两个数，**别再改回小数缩放**。
    // 移动端画布是物理像素（CSS 已按 1/dpr 缩回去），所以「设计取景」要按
    // 物理画布换算：1688×780 的物理画布想看到 1344 宽的世界，zoom = 1.26。
    // 不能再用「画布比 CSS 视口大」判断：PC 新布局是固定 1600×900 的 FIT 画布，
    // 这个比值在普通窗口也会 >1。直接用移动端能力判断。
    const highDpi = isMobileLike()
    const widthFit = this.scale.width / this.cfg.camera.viewWidth
    const heightFit = this.scale.height / this.cfg.camera.viewHeight
    const fit = highDpi ? Math.max(widthFit, heightFit) : Math.min(widthFit, heightFit)
    // 视野不能大于当前区域的包围盒，否则相机会露出地图外的黑边。
    // 这条只对高 DPI 移动端生效；PC 保持原来的 min 取景公式。
    const raw = highDpi
      ? Math.max(
          fit,
          this.scale.width / this.cfg.arena.width,
          this.scale.height / this.cfg.arena.height,
        )
      : fit
    cam.setZoom(
      highDpi
        ? Math.max(1, Math.ceil(raw * 100) / 100)
        : Math.max(1, Math.round(raw)),
    )
    // 世界边界 = 整层。`setBounds` 之后相机不会跟出地图外（露出黑边）。
    cam.setBounds(0, 0, this.cfg.arena.width, this.cfg.arena.height)
    cam.startFollow(
      this.session.player.anchor,
      true,
      this.cfg.camera.followLerp,
      this.cfg.camera.followLerp,
    )
  }
  /**
   * 抓取特写：拉近到玩家身上。**不管 HUD** —— 所有 HUD 与覆盖层每帧都按 `1/zoom`
   * 反算自己的位置，改 zoom 它们自动跟住。
   */
  private cameraCloseUp(): void {
    const cam = this.cameras.main
    // ★ 同上（2026-11-04）：特写也用**整数**缩放，别在抓取的那几秒里冒出同一类台阶。
    const zoom = Math.min(3, Math.max(2, Math.round(cam.zoom * 2.4)))
    cam.setZoom(zoom).centerOn(this.session.player.x, this.session.player.y)
  }
  private layoutHud(): void {
    const camera = this.cameras.main
    // 战斗中隐藏小地图与金币数；BOSSRUSH 整场不显示小地图。
    const inCombat = this.combatRooms.size > 0
    const showMinimap = this.mode !== 'bossrush' && !inCombat
    const showCoins = !inCombat
    this.minimap.setVisible(showMinimap)
    this.minimap.layout(camera)
    const coinAnchor = showMinimap
      ? this.minimap.belowPanel(camera)
      : this.minimap.topRightAnchor(camera)
    this.runCoinHud.setVisible(showCoins)
    this.runCoinHud.setPosition(coinAnchor.x, coinAnchor.y).setScale(1 / camera.zoom)
    if (this.mode === 'bossrush' && this.bossRushHud) {
      this.bossRushHud
        .setPosition(coinAnchor.x, coinAnchor.y + (showCoins ? 40 : 0) / camera.zoom)
        .setScale(1 / camera.zoom)
      this.refreshBossRushHud()
    }
    // 小地图上的「你在这儿」箭头：**每帧**跟着玩家走、跟着枪口转
    // （用户 2026-11-04：「加一个小地图玩家的实时位置，小箭头，箭头方向代表指向」）。
    // 它只改标记的位置/角度，不重画面板 —— `Minimap.setPlayer()` 的设计就是这样的。
    if (showMinimap) {
      this.minimap.setPlayer(
        this.session.player.x,
        this.session.player.y,
        this.session.player.angle,
      )
    }
    const uiScale = Math.min(1, Math.max(0.3, (camera.width - 36) / 450))
    this.notice
      .setScale(uiScale / camera.zoom)
      .setPosition(
        camera.width * camera.originX * (1 - 1 / camera.zoom) + 18 / camera.zoom,
        camera.height * camera.originY * (1 - 1 / camera.zoom) + (16 + 132 * uiScale) / camera.zoom,
      )
    const bannerLeft = this.skillBannerUntil - performance.now()
    if (bannerLeft > 0) {
      this.skillBanner
        .setVisible(true)
        .setAlpha(Math.min(1, bannerLeft / 320))
        .setScale(uiScale / camera.zoom)
        .setPosition(
          camera.width / 2,
          camera.height * camera.originY * (1 - 1 / camera.zoom) +
            (176 * uiScale) / camera.zoom,
        )
    } else {
      this.skillBanner.setVisible(false)
    }
    this.deathNotice.setScale(Math.min(1, (camera.width - 32) / 320) / camera.zoom)
  }

  /* ------------------------------------------------------------ 杂项 */

  /** 现在是不是「被抓着」—— 一处的判据，别在五个地方各写一遍 `reasons.has('grab')` */
  private get grabbing(): boolean {
    return this.session?.reasons.has('grab') ?? false
  }
  /**
   * **抓取驱动**：每渲染帧跑一次。冻结世界、推近镜头、把 delta 喂给 D3 的抓取电影时间。
   *
   * ⚠️ 为什么解冻在这里按：抓取期间世界是冻结的，**敌人系统整体停机**
   * （AI、攻击、伤害账本全挂在物理 `WORLD_STEP` 上），它不可能自己解冻自己。
   * 所以「什么时候结束」这件事必须由冻结它的那一方负责，而且要有无条件兜底 ——
   * 一个解不开的抓取就是永久卡死。
   *
   * 喂给 D3 的是**渲染帧的 delta**（不是 `clock.nowMs`）：冻结时逻辑时钟停着，
   * 用它算咬人节拍永远到不了点；而渲染 delta 在切走标签页时会停（rAF 停），
   * 玩家不会在看不见的时候被咬。
   */
  private driveGrab(deltaMs: number): void {
    const status = this.session.enemies.grabStatus()
    if (status) {
      if (!this.grabbing) {
        // 抓取刚开始（扑向那一帧）：冻结 + 特写 + 玩家失去操作，**同时发生**
        this.session.pause('grab')
        this.grabFrozenMs = 0
        this.cameraCloseUp()
      }
      this.grabFrozenMs += deltaMs
      // 兜底一：拿不到结束信号就自己放人（硬上限的 4 倍 —— 正常路径早该结束了）
      const cfg = this.bundle.enemies.enemies.grabber.grab
      if (this.grabFrozenMs > cfg.biteIntervalMs * 4) {
        this.session.enemies.abortGrab()
        this.session.resume('grab')
        this.grabFrozenMs = 0
        this.notice.setText('抓取超时，已强制挣脱（这一条不该出现，出现了说明有 bug）')
        return
      }
      this.session.enemies.tickGrab(deltaMs)
      return
    }
    if (this.grabbing) {
      // 结束了（挣脱 / 超时 / 玩家死）：解冻 + 镜头还原
      this.session.resume('grab')
      this.grabFrozenMs = 0
      this.fitCamera()
    }
  }
  private makeHud(): void {
    this.statusHud = new StatusHud(this)
    const coinIcon = this.add
      .image(16, 16, textureKeyFor(this, campusKey('coin')))
      .setDisplaySize(22, 22)
    this.runCoinText = this.add
      .text(32, 16, '局内 0', {
        fontFamily: 'Microsoft YaHei, sans-serif',
        fontSize: '14px',
        color: '#f7e3aa',
        stroke: '#091323',
        strokeThickness: 3,
      })
      .setOrigin(0, 0.5)
    const hudBackground = this.add
      .rectangle(0, 0, 126, 32, 0x101923, 0.82)
      .setOrigin(0)
      .setStrokeStyle(1, 0xb89a61, 0.8)
    this.runCoinHud = this.add
      .container(0, 0, [hudBackground, coinIcon, this.runCoinText])
      .setScrollFactor(0)
      .setDepth(4601)
    // BOSSRUSH 的层数 / 等级 / 经验读数。普通闯关一直隐藏。
    const bossRushBackground = this.add
      .rectangle(0, 0, 360, 68, 0x101923, 0.86)
      .setOrigin(0)
      .setStrokeStyle(1, 0x9699dc, 0.85)
    this.bossRushHudText = this.add.text(10, 6, '', {
      fontFamily: 'Microsoft YaHei, sans-serif',
      fontSize: '12px',
      color: '#e7e9ff',
      lineSpacing: 3,
    })
    this.bossRushHud = this.add
      .container(0, 0, [bossRushBackground, this.bossRushHudText])
      .setScrollFactor(0)
      .setDepth(4601)
      .setVisible(this.mode === 'bossrush')
    this.deathNotice = this.add
      .text(0, 0, '', {
        fontFamily: 'Microsoft YaHei, sans-serif',
        fontSize: '30px',
        color: '#ffffff',
        backgroundColor: '#091522dd',
        padding: { x: 26, y: 18 },
        align: 'center',
        lineSpacing: 12,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(10000)
      .setVisible(false)
    this.notice = this.add
      .text(28, 145, '', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#9fe8c8',
        backgroundColor: '#17251fe6',
        padding: { x: 8, y: 4 },
        wordWrap: { width: 900 },
      })
      .setScrollFactor(0)
      .setDepth(5001)
    this.skillBanner = this.add
      .text(0, 0, '', {
        fontFamily: 'Microsoft YaHei, sans-serif',
        fontSize: '20px',
        color: '#ffe7a8',
        backgroundColor: '#2a1c0bee',
        stroke: '#140e05',
        strokeThickness: 3,
        align: 'center',
        lineSpacing: 4,
        padding: { x: 18, y: 9 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(5002)
      .setVisible(false)
  }
  private updateHud(): void {
    const p = this.session.player
    this.statusHud.update(
      p.model.hp,
      p.model.maxHp,
      p.stamina,
      p.maxStamina,
      p.model.shield,
      p.model.maxShield,
    )
    const remaining = this.meta && this.ledger ? this.ledger.remaining(this.meta) : 0
    this.runCoinText.setText(`局内 ${remaining}`)
  }
  /**
   * 暂停面板「装备技能」那一行要显示的名字。
   *
   * 每个角色只有一个固定技能；名字来自 meta，等级来自统一 skill 存档。
   */
  private skillNames(): string | undefined {
    const characterId = this.skillLab ? this.store.profile.selected.characterId :
      this.flow?.context.characterId ?? this.store.profile.selected.characterId
    const skill = this.meta?.characters[characterId]?.skill
    if (!skill || !this.meta) return undefined
    return `${skill.name} Lv.${skillLevelOf(this.store.profile, this.meta, characterId)}`
  }
  /* ------------------------------------------------------------ 触摸操作 */

  private mobileAimConfig(): MobileAimConfig {
    return this.cfg.mobileAim ?? DEFAULT_MOBILE_AIM
  }

  private touchTargets(): AimTarget[] {
    return this.session.enemies.targets().map((target) => ({
      x: target.x, y: target.y, id: target.id, radius: target.radius,
    }))
  }

  private touchBlocked(from: AimPoint, to: AimPoint): boolean {
    return this.session.terrain.crossesSolid(from, to, 1)
  }

  private touchFallbackAim(): AimPoint {
    const player = this.session.player
    const move = this.touchMove
    const length = Math.hypot(move.x, move.y)
    const range = this.mobileAimConfig().range
    if (length > 0.05)
      return { x: player.x + (move.x / length) * range, y: player.feetY + (move.y / length) * range }
    const angle = player.angle
    return { x: player.x + Math.cos(angle) * range, y: player.feetY + Math.sin(angle) * range }
  }

  private touchNearestAim(): AimPoint {
    const player = this.session.player
    const origin = { x: player.x, y: player.feetY }
    const target = nearestAimTarget(origin, this.touchTargets(), this.mobileAimConfig().range,
      (from, to) => this.touchBlocked(from, to))
    return target ?? this.touchFallbackAim()
  }

  private touchConeAim(direction: { x: number; y: number }): AimPoint {
    const player = this.session.player
    const origin = { x: player.x, y: player.feetY }
    const config = this.mobileAimConfig()
    const target = coneAimTarget(origin, direction, this.touchTargets(), config,
      (from, to) => this.touchBlocked(from, to))
    if (target) return { x: target.x, y: target.y }
    const length = Math.hypot(direction.x, direction.y) || 1
    return { x: origin.x + (direction.x / length) * config.range,
      y: origin.y + (direction.y / length) * config.range }
  }

  private setTouchAim(aim: AimPoint): void {
    this.session.setTouchAim(aim)
  }

  private drawTouchAim(direction: { x: number; y: number }, aim: AimPoint): void {
    const gfx = this.touchAimGfx
    if (!gfx) return
    const player = this.session.player
    const origin = { x: player.x, y: player.feetY }
    const points = coneOutline(origin, direction, this.mobileAimConfig(), 24)
    gfx.clear().fillStyle(0xffd58a, 0.1).beginPath().moveTo(points[0]!.x, points[0]!.y)
    for (const point of points.slice(1)) gfx.lineTo(point.x, point.y)
    gfx.closePath().fillPath().lineStyle(2, 0xffdf9f, 0.7).strokePoints(points, false)
      .lineStyle(3, 0xfff4cb, 0.9).strokeCircle(aim.x, aim.y, 14)
      .lineStyle(1, 0xfff4cb, 0.45).lineBetween(aim.x - 22, aim.y, aim.x + 22, aim.y)
      .lineBetween(aim.x, aim.y - 22, aim.x, aim.y + 22)
  }

  private clearTouchAim(): void {
    this.touchAimGfx?.clear()
  }

  private drawTouchPlacement(aim: AimPoint): void {
    const gfx = this.touchAimGfx
    if (!gfx) return
    gfx.clear().lineStyle(3, 0x9ad4ff, 0.9).strokeCircle(aim.x, aim.y, 34)
      .lineStyle(1, 0xd9f2ff, 0.55).strokeCircle(aim.x, aim.y, 52)
      .lineBetween(aim.x - 46, aim.y, aim.x + 46, aim.y)
      .lineBetween(aim.x, aim.y - 46, aim.x, aim.y + 46)
  }

  /** 技能成功开启：屏幕上方给一条两行提示，触摸技能键同时跳一下。 */
  private tryActivateSkill(aim: { x: number; y: number }): boolean {
    if (!this.session.activateSkill(aim)) return false
    const kind = this.session.skillKind()
    const detail =
      kind === 'chess'
        ? '按住技能拖动选择落点，松手落子'
        : kind === 'summon'
          ? '按住技能预览位置，松手召唤'
          : kind === 'performance'
            ? '攻击键 = 红歌 · 互动键 = 蓝歌'
            : kind === 'dash'
              ? '朝摇杆方向冲刺'
              : '立即生效'
    // 只在触屏模式提示；PC 的技能开启表现保持原样（只有技能本身生效）。
    if (this.touchControls) {
      this.skillBanner.setText(`技能开启 · ${this.session.skillName() ?? '技能'}
${detail}`)
      this.skillBannerUntil = performance.now() + 1400
      this.skillBanner.setVisible(true).setAlpha(1)
      this.touchControls.pulseSkill()
    }
    return true
  }

  private setupTouchControls(): void {
    const mode = resolveInputMode(readInputModePreference(), readInputSignals())
    if (mode !== 'touch') return
    this.touchControls = new TouchControls({
      onMove: (move) => {
        this.touchMove = move ?? { x: 0, y: 0 }
        this.session.player.setTouchMove(move)
        // 没有锁敌、没有按住攻击、也不是落点预览时，面朝摇杆方向。
        if (
          !this.touchAttackHeld &&
          !this.session.skillIsPlacing() &&
          !this.session.isPerforming() &&
          Math.hypot(this.touchMove.x, this.touchMove.y) > 0.05
        ) {
          this.setTouchAim(this.touchFallbackAim())
        }
      },
      onAttackDown: () => this.touchAttackDown(),
      onAttackDrag: (direction) => this.touchAttackDrag(direction),
      onAttackUp: () => this.touchAttackUp(),
      onSkillDown: () => this.touchSkillDown(),
      onSkillDrag: (direction) => this.touchSkillDrag(direction),
      onSkillUp: (cancelled) => this.touchSkillUp(cancelled),
      onInteract: () => this.touchInteract(),
      onWeaponSwitch: () => {
        if (this.flow?.phase === 'playing' && !this.session.clock.paused) this.session.cycleWeapon()
      },
      onPause: () => this.togglePauseMenu(),
      onQtePress: () => {
        if (this.grabbing) this.session.enemies.grabPress()
      },
    })
    // 暂停键在右上角（12 + 46 + 8），小地图从它下面开始，避免互相遮挡。
    this.session.setTouchMode(true)
    this.minimap.setMobileLayout(true)
    this.minimap.setTopInset(66)
    this.touchAimGfx = this.add.graphics().setDepth(4001)
    // 先给一个合法的初始瞄准点，避免触摸模式下第一帧还在读 (0,0) 的鼠标指针。
    this.setTouchAim(this.touchFallbackAim())
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.session.setTouchMode(false)
      this.touchControls?.destroy()
      this.touchControls = null
      this.touchAimGfx?.destroy()
      this.touchAimGfx = null
    })
  }

  private updateTouchUi(): void {
    if (!this.touchControls) return
    this.checkRewardPanelFallback()
    const playable = this.flow?.phase === 'playing' && !this.session.clock.paused && !this.elevatorPanel.visible
    this.touchControls.setGameplayVisible(playable)
    this.touchControls.setQteMode(this.grabbing)
    this.touchControls.setPlacingMode(this.session.skillIsPlacing())
    // 演奏模式最后设置：它会覆盖技能键文案为“结束”，不能被 placing 的“技能”冲掉。
    this.touchControls.setPerformanceMode(this.session.isPerforming())
    const skillStatus = this.session.skillStatus()
    this.touchControls.setPerformanceSnapshot(
      playable && skillStatus?.performance?.active ? skillStatus.performance : null,
      skillStatus?.performanceMana,
    )
    if (playable) this.syncWeaponChoicePanel()
    else {
      this.weaponChoiceMode = null
      this.touchControls.hideWeaponChoice()
    }
  }

  /**
   * 任意一次 reward 暂停如果超过 2 秒仍看不到可用的天赋面板，就跳过这次奖励并恢复游戏。
   * 覆盖开局天赋、房间天赋、BOSSRUSH 天赋；PC 不走触摸 HUD，不启用。
   */
  private checkRewardPanelFallback(): void {
    if (!this.touchControls) return
    if (!this.session.reasons.has('reward')) {
      this.rewardPanelUnusableSince = null
      return
    }
    if (this.rewardPanel?.isUsable) {
      this.rewardPanelUnusableSince = null
      return
    }
    const now = performance.now()
    if (this.rewardPanelUnusableSince === null) {
      this.rewardPanelUnusableSince = now
      return
    }
    if (now - this.rewardPanelUnusableSince < 2000) return
    this.rewardPanelUnusableSince = null
    if (this.session.abortReward()) this.notice.setText('天赋面板未能显示，已跳过本次天赋')
  }

  /** 武器槽满时，移动端给两个可点的槽位按钮，替代键盘 1 / 2。 */
  private syncWeaponChoicePanel(): void {
    if (!this.touchControls) return
    const mode = this.loot.replacementPending
      ? 'loot'
      : this.shopWorld.exchangePending
        ? 'shop'
        : null
    if (mode === null) {
      this.weaponChoiceMode = null
      this.touchControls.hideWeaponChoice()
      return
    }
    if (this.weaponChoiceMode === mode) return
    this.weaponChoiceMode = mode
    const slots = this.session.inventory.map((id, index) => ({
      label: `槽 ${index + 1} · ${this.session.cfg.weapons.find((w) => w.id === id)?.name ?? id}`,
    }))
    const finish = (): void => {
      this.weaponChoiceMode = null
      this.touchControls?.hideWeaponChoice()
    }
    this.touchControls.showWeaponChoice(
      slots,
      (slot) => {
        if (mode === 'loot') this.loot.chooseReplacement(slot)
        else this.shopWorld.chooseReplacement(slot)
        finish()
      },
      () => {
        if (mode === 'loot') this.loot.cancelReplacement()
        else this.shopWorld.cancelReplacement()
        finish()
      },
    )
  }

  private touchAttackDown(): void {
    if (this.session.isPerforming()) {
      const effect = this.session.playPerformanceSongEffect('red')
      if (effect) this.touchControls?.flashPerformanceFeedback(effect.onBeat)
      return
    }
    if (this.session.clock.paused || this.flow?.phase !== 'playing') return
    this.touchAttackHeld = true
    this.setTouchAim(this.touchNearestAim())
    this.session.setTouchFiring(true)
  }

  private touchAttackDrag(direction: { x: number; y: number }): void {
    if (this.session.isPerforming() || this.session.clock.paused) return
    const aim = this.touchConeAim(direction)
    this.setTouchAim(aim)
    this.drawTouchAim(direction, aim)
  }

  private touchAttackUp(): void {
    this.touchAttackHeld = false
    this.session.setTouchFiring(false)
    this.clearTouchAim()
  }

  private touchSkillDown(): void {
    if (this.session.isPerforming()) {
      this.session.stopPerformance()
      return
    }
    if (this.session.clock.paused || this.flow?.phase !== 'playing') return
    const kind = this.session.skillKind()
    const aim = kind === 'dash' ? this.touchFallbackAim() : this.touchNearestAim()
    this.touchSkillAim = aim
    this.setTouchAim(aim)
    // 小红果/召唤类技能：按住先显示落点，松手才真正放置。
    if (kind === 'summon') {
      this.drawTouchPlacement(aim)
      return
    }
    if (!this.tryActivateSkill(aim)) return
    if (this.session.skillIsPlacing()) this.drawTouchPlacement(aim)
  }

  private touchSkillDrag(direction: { x: number; y: number }): void {
    if (!this.session.skillIsPlacing()) return
    const aim = this.touchConeAim(direction)
    this.touchSkillAim = aim
    this.setTouchAim(aim)
    this.drawTouchPlacement(aim)
  }

  private touchSkillUp(cancelled: boolean): void {
    const aim = this.touchSkillAim ?? this.touchFallbackAim()
    if (this.session.skillIsPlacing()) {
      if (cancelled) this.session.activateSkill(aim)
      else this.session.deployChessAt(aim)
    } else if (!cancelled && this.session.skillKind() === 'summon') {
      // 召唤类：按下时只预览，松手才提交。
      this.tryActivateSkill(aim)
    }
    this.touchSkillAim = null
    this.clearTouchAim()
  }

  private touchInteract(): void {
    if (this.encounterCodex?.isOpen || this.grabbing) return
    if (this.flow?.phase !== 'playing' || this.session.clock.paused) return
    if (this.session.isPerforming()) {
      const effect = this.session.playPerformanceSongEffect('blue')
      if (effect) this.touchControls?.flashPerformanceFeedback(effect.onBeat)
      return
    }
    // 联机救援优先于开箱/拾取：靠近倒地队友按互动键开始原地救援。
    if (this.tryCoopReviveInteract()) return
    // 槽位已满时不再用互动键取消：改由屏幕上的槽位按钮选择替换/取消。
    if (this.loot.replacementPending || this.shopWorld.exchangePending) return
    if (this.shopWorld.interact()) return
    if (this.shopWorld.tryPurchase()) return
    const px = this.session.player.x
    const py = this.session.player.y
    if (this.mode === 'bossrush' && this.bossRushPortal.visible && this.bossRushPortal.near(px, py)) {
      if (this.bossRushInShop) this.leaveBossRushShop()
      else if (this.bossRushWaitingForShop) this.enterBossRushShop()
      return
    }
    if (this.exitUp.visible && this.exitUp.near(px, py)) this.goUp()
    else if (this.exitDown.visible && this.exitDown.near(px, py)) this.goDown()
    else if (this.finalGate.visible && this.finalGate.near(px, py)) this.enterFinale()
    else this.loot.interact()
  }

  private bindKeys(): void {
    const k = this.input.keyboard
    // 重开只走结算界面的按钮；不再提供 R 快捷键。
    k?.on('keydown-E', () => {
      if (this.encounterCodex?.isOpen || this.flow?.phase !== 'playing') return
      if (this.tryCoopReviveInteract()) return
      if (this.loot.replacementPending) {
        this.loot.interact()
        return
      }
      if (this.shopWorld.interact()) return
      this.loot.interact()
    })
    k?.on('keydown-ONE', () =>
      this.encounterCodex?.isOpen || this.flow?.phase !== 'playing' ? undefined :
        this.loot.replacementPending ? this.loot.chooseReplacement(0) :
          this.shopWorld.exchangePending ? this.shopWorld.chooseReplacement(0) :
            this.session.equipSlot(0),
    )
    k?.on('keydown-TWO', () =>
      this.encounterCodex?.isOpen || this.flow?.phase !== 'playing' ? undefined :
        this.loot.replacementPending ? this.loot.chooseReplacement(1) :
          this.shopWorld.exchangePending ? this.shopWorld.chooseReplacement(1) :
            this.session.equipSlot(1),
    )
    k?.on('keydown-X', () => {
      if (!this.encounterCodex?.isOpen && this.flow?.phase === 'playing') this.session.cycleWeapon()
    })
    if (k) {
      // 这几个键默认会让页面滚动（`Scale.RESIZE` 下画布就是整页）—— 不捕获的话
      // 按一下空格整页就跳。
      k.addCapture(['TAB', 'SPACE', 'ESC', 'UP', 'DOWN', 'ENTER', 'X'])
      k.on('keydown-TAB', (event: KeyboardEvent) => {
        if (!event.repeat) this.encounterCodex?.handleTab()
      })
      // ⚠️ 暂停的键盘入口**只有这一处**（`togglePauseMenu`）。宿主自己再绑一个
      // "Esc 关菜单"，按一下就会同时又关又开 —— 见 `PauseOverlay` 文件头。
      k.on('keydown-ESC', () => {
        if (this.encounterCodex?.handleEscape()) return
        if (this.grabbing || this.flow?.phase !== 'playing') return
        if (this.loot.replacementPending) this.loot.cancelReplacement()
        else if (this.shopWorld.cancelReplacement()) return
        else this.togglePauseMenu()
      })
      k.on('keydown-SPACE', (event: KeyboardEvent) => {
        if (this.grabbing || this.session.clock.paused || this.flow?.phase !== 'playing') return
        if (event.repeat) return
        if (this.session.isPerforming()) {
          this.session.stopPerformance()
          return
        }
        const pointer = this.input.activePointer
        const aim = this.cameras.main.getWorldPoint(pointer.x, pointer.y)
        this.tryActivateSkill({ x: aim.x, y: aim.y })
      })
      k.on('keydown-UP', () => {
        if (this.encounterCodex?.isOpen) this.encounterCodex.handleMoveSelection(-1)
        else this.pauseMenu.handleMoveFocus(-1)
      })
      k.on('keydown-DOWN', () => {
        if (this.encounterCodex?.isOpen) this.encounterCodex.handleMoveSelection(1)
        else this.pauseMenu.handleMoveFocus(1)
      })
      k.on('keydown-ENTER', () => this.pauseMenu.handleActivate())
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      k?.removeAllListeners()
      // 退订要**显式**做：`SettlementOverlay` 没订阅什么，但 `PauseOverlay`
      // 在构造里订了 `RESIZE` —— 漏掉的话重启三次就留三个重建回调。
      this.ledger?.dispose()
      this.settlementAdapter?.destroy()
      this.pauseMenu?.destroy()
      this.encounterCodex?.destroy()
      this.rewardPanel?.destroy()
      // 两个换层入口（`FloorExit` 自己画 Graphics、自己挂 Text，得显式收）。
      this.exitUp?.destroy()
      this.exitDown?.destroy()
      this.bossRushPortal?.destroy()
      this.cursor?.destroy()
      this.loadout?.destroy()
      this.skillHud?.destroy()
      this.loot?.destroy()
      this.shopWorld?.destroy()
      this.disposeBossRushExtras()
      this.bossSkills?.destroy()
      this.bossSkills = null
      this.session?.destroy()
    })
  }
  /**
   * Esc / 空格的**唯一**入口（需求 §4.6：暂停按钮 / Esc → 暂停菜单）。
   *
   * 优先级是排过的，三件事不能颠倒：
   *
   * 1. **结算面板开着** → 什么都不做。结算是死胡同（需求 §4.6 只给了
   *    「重新开始」和「返回主菜单」两条路），能按 Esc 溜掉的话，
   *    玩家会在没看清"这一局得了多少币"的时候回到菜单。
   * 2. **正在选武器替换** → 这一下 Esc 是"取消"（原有的行为）。
   * 3. 其余交给 `PauseOverlay` —— 顶着菜单时它是"继续游戏"，否则是"打开菜单"。
   */
  private togglePauseMenu(): void {
    if (this.encounterCodex?.handleEscape()) return
    if (this.flow?.phase !== 'playing') return
    if (this.loot.replacementPending) {
      this.loot.reset()
      return
    }
    // 只被「切走窗口」暂停时（`'hidden'`，菜单没开），这一下就是**继续** ——
    // 旧版空格走的就是这条路。不这么做的话，玩家为了回到游戏得先开一次菜单、
    // 再关掉（多按一次），而屏幕上本来就没有菜单可关，看起来就是"暂停后恢复不了"。
    // 还有一处更隐蔽的：奖励三选一的时候切走窗口，`reasons` 是 `[reward, hidden]` ——
    // 这里把 `'hidden'` 清掉之后 `'reward'` 仍然挡着，选完奖励自然就继续了。
    if (!this.pauseMenu.isOpen && this.session.reasons.has('hidden')) {
      this.session.resume('hidden')
      return
    }
    this.pauseMenu.handleToggleKey()
  }

  /**
   * 这一局结束了：**先记账，再把结算面板铺上去**
   * （需求 §4.6：血量归零 / 通关 → 结算界面 → 重新开始 / 返回主菜单）。
   *
   * ⚠️ **幂等**，见 `runEnded` 那段注释。
   */
  /** 结算提交后异步上报排行榜；失败只记日志，不影响结算或游戏循环。 */
  private submitRunToLeaderboard(event: RunResultCommitted): void {
    const config = parseLeaderboardConfig(this.cache.json.get('leaderboard.json'))
    if (!config) return
    const snapshot = event.snapshot
    void submitRunScore({
      snapshot: {
        runId: snapshot.runId,
        outcome: snapshot.outcome,
        depth: snapshot.depth,
        kills: snapshot.kills,
        clearedRooms: snapshot.clearedRooms,
        elapsedMs: snapshot.elapsedMs,
        runCoinsSpent: snapshot.runCoinsSpent,
      },
      mode: this.mode,
      difficulty: snapshot.difficulty,
      characterId: snapshot.characterId,
      runCoinsEarned: event.runCoinsEarned,
      config,
    }).catch((err: unknown) => console.warn('[leaderboard] 提交失败', err))
  }

  private endRun(outcome: RunInput['outcome']): void {
    if (this.runEnded) return
    this.runEnded = true
    this.clearAllBossControllers()
    this.bossReinforcements.reset()
    this.ledger.setDepth(this.layer)
    const snapshot = {
      ...this.flow!.context, ...this.ledger.input(outcome), elapsedMs: this.session.clock.nowMs,
      ...(this.meta
        ? {
            runCoinsEarned: this.ledger.earned(this.meta),
            runCoinsSpent: this.ledger.spent,
          }
        : {}),
      ...(outcome === 'cleared' ? { finalRewardId: this.finalRewardId() } : {}),
    }
    this.flow?.commit(snapshot)
    this.ledger.dispose()
    this.session.pause(outcome === 'dead' ? 'death' : 'victory')
    this.session.weapons.clear()
    this.session.enemies.despawnAll()
    this.session.bus.emit('run_result_ready', snapshot)
    if (!this.settlementAdapter) {
      this.deathNotice.setText(
        (outcome === 'cleared' ? '奶龙已击败 · 本局通关' : '本局已结束') +
          (this.touchControls ? '' : ' · 按 R 重开'),
      )
        .setPosition(this.cameras.main.width / 2, this.cameras.main.height / 2).setVisible(true)
    }
  }

  /**
   * 重开一局：由结算界面的 `restart` 动作调用（不再绑定 R 键）。
   *
   * - 死亡 / 通关之后：结算已经发生，直接重开；
   * - 局进行中若被调用：先记一次「主动退出」的账再重开。
   */
  private restartRun(): void {
    if (!this.runEnded) this.endRun('quit')
    this.restartDifficulty(this.difficulty)
  }

  /**
   * 回**标题画面**（D1 的 `main-menu`），不是 D4 那个局外成长主菜单。
   *
   * **不结算**：暂停菜单里那条「返回主菜单」按需求 §4.3 是"本局进度不会保存"，
   * 结算只有"这一局打完了"（死亡 / 通关）才发生。
   */
  private backToMenu(): void {
    this.disposeBossRushExtras()
    this.bossSkills?.destroy()
    this.bossSkills = null
    this.session.destroy()
    if (this.scene.manager.keys['main-menu']) this.scene.start('main-menu')
  }

  /** 结算后的「去升级」：直接进入 D4 主菜单，并让升级弹层预先打开。 */
  private goToUpgrade(): void {
    this.disposeBossRushExtras()
    this.bossSkills?.destroy()
    this.bossSkills = null
    this.session.destroy()
    if (this.scene.manager.keys['MainMenu']) {
      this.scene.start('MainMenu', { initialScreen: 'upgrade' })
    } else if (this.scene.manager.keys['main-menu']) {
      // D1 单独启动、没有注册 D4 主菜单时退回标题画面，避免静默停在结算层。
      this.scene.start('main-menu')
    }
  }

  private restartDifficulty(d: Difficulty): void {
    this.disposeBossRushExtras()
    this.bossSkills?.destroy()
    this.bossSkills = null
    this.session.destroy()
    this.scene.restart({
      difficulty: d,
      mode: this.mode,
      skillLab: this.skillLab,
      skillLabCharacterId: this.skillLabCharacterId,
      skillLabLevel: this.skillLabLevel,
    })
  }
  private label(): string {
    return this.difficulty === 'easy' ? '入门' : this.difficulty === 'hard' ? '困难' : '普通'
  }
  private showFatal(e: unknown): void {
    const m = e instanceof Error ? e.message : String(e)
    console.error(e)
    this.add.text(40, 40, `D1 初始化失败\n${m}`, {
      fontFamily: 'monospace',
      fontSize: '18px',
      color: '#ff8b8b',
      wordWrap: { width: 1200 },
    })
  }
}

