/**
 * 联机消息协议（与 `server/apps/coop/` 中继对齐）。
 *
 * 房主权威：房主跑完整模拟，向访客广播**权威快照**；访客只发**输入**。
 * 服务端中继**不解释**任何游戏状态，只做三件事：配对、转发、通知双方对方上线/掉线。
 *
 * 纯逻辑、零 Phaser、零 DOM —— node 下可直接单测。
 */

export type CoopRole = 'host' | 'guest'

/** 服务端生成（非转发）：建房/加入的 REST 响应。 */
export interface RoomCreated {
  room_code: string
}
export interface RoomJoined {
  room_code: string
  role: 'guest'
}

/**
 * 服务端生成（非转发）的消息。`type` 固定，客户端据此分支。
 * 转发的业务消息（`snapshot` / `input`）服务端原样透传，不在这里定义。
 */
export type ServerSignal =
  | { type: 'peer_joined'; role: CoopRole }
  | { type: 'peer_left' }
  | { type: 'error'; code: string; detail: string }

/**
 * 访客输入。房主把它应用到「远程玩家」上。
 * 只发意图（坐标/朝向），不发明细动作 —— 移动逻辑由房主端统一结算。
 */
export interface GuestInput {
  type: 'input'
  /** 输入序号，房主用来判断乱序/去重。 */
  seq: number
  x: number
  y: number
  facingRad: number
  /** 是否正在开火（房主据此驱动访客的武器）。缺省 false 兼容旧客户端。 */
  firing?: boolean
  /** 访客当前血量（访客本地扣血后上报，房主据此判定死亡/救援）。 */
  hp?: number
  maxHp?: number
  /** 访客当前楼层（换层同步用）。 */
  layer?: number
  /** 访客瞄准的世界坐标（房主侧渲染访客持枪姿态用）。 */
  aimX?: number
  aimY?: number
  /** 访客角色 / 当前武器 / 移动状态 / 存活（房主侧按真实形象渲染访客）。 */
  characterId?: string
  weaponId?: string
  moving?: boolean
  alive?: boolean
}

/** 一只敌人的权威快照。字段只增不减（向后兼容）。 */
export interface EnemySnap {
  /** 敌人稳定 id（房主侧的 ActorModel.id）。 */
  id: number
  kind: 'splitter' | 'tank' | 'grabber' | 'sprayer' | 'muscovy' | 'nightmare_cat'
  x: number
  y: number
  hp: number
  maxHp: number
  gen: number
  /** 以下是房主权威表现快照：访客直接按房主那帧的贴图/帧/缩放/朝向渲染。 */
  state?: string
  vx?: number
  vy?: number
  flipX?: boolean
  /** 房主侧已解析的实际贴图 key（含首领换皮/动物方向图集）。 */
  texture?: string
  /** 当前帧号。 */
  frame?: number
  /** 当前视觉缩放。 */
  scale?: number
  /** 碰撞半径（访客侧接触判定 / 血条宽度用）。 */
  radius?: number
  /** 首领身份（普通敌人缺省）。 */
  bossStage?: number
  bossId?: string
  bossLayer?: number
  finalBoss?: boolean
  elite?: boolean
}

/** 敌方飞行弹幕（房主权威，访客渲染用）。 */
export interface EnemyShotSnap {
  id: number
  x: number
  y: number
  radius: number
  color?: number
}

/** 房主广播的敌人权威状态（联机打怪的「同一批怪」来源）。 */
export interface EnemyStateMsg {
  type: 'enemies'
  seq: number
  enemies: EnemySnap[]
  /** 当前活跃的敌方弹幕快照。 */
  enemyShots?: EnemyShotSnap[]
  /** 房主记录的访客血量（房主权威结算访客受到的伤害）。缺省表示旧协议。 */
  guestHp?: number
  guestMaxHp?: number
  /** 房主是否已阵亡（供访客判断是否要去救援房主）。 */
  hostDead?: boolean
  /** 当前救援进度（毫秒，0..10000），满 10000 复活。 */
  reviveMs?: number
  /** 房主复活访客的递增序号：访客只响应「新的一次复活」，不被旧血量消息提前拉活。 */
  reviveSeq?: number
  /** 房主是否正在按住救援（进度条/提示用）。 */
  reviving?: boolean
}

/** 访客的派生战斗数值（与 `EffectiveStats` 同构，10 个数字）。 */
export interface BuildStats {
  damage: number
  cooldownMs: number
  bulletSpeed: number
  spreadDeg: number
  pellets: number
  lifeMs: number
  moveSpeed: number
  maxHp: number
  maxStamina: number
  iframeMs: number
}

/** 访客把自己的成长（武器 + 派生数值）同步给房主，房主据此驱动访客的远程武器。 */
export interface GuestBuild {
  type: 'build'
  weaponId: string
  stats: BuildStats
  /** 访客角色 id（房主据此显示访客角色名/换皮）。 */
  characterId?: string
}

/** 房主开始闯关：访客收到后自动进入同一局（无需再点一次）。 */
export interface StartMsg {
  type: 'start'
}

/** 房主开宝箱后广播，访客据此在本地把同一个宝箱打开、掉出同一批武器。 */
export interface ChestOpenedMsg {
  type: 'chest'
  x: number
  y: number
  weapons: string[]
}

/** 有玩家拾取地面武器后广播，对端据此移除同一位置的地面武器。 */
export interface WeaponPickedMsg {
  type: 'weapon_picked'
  x: number
  y: number
}

/** 房主刷出宝箱后广播，对端在相同位置补宝箱（若还没有）。 */
export interface ChestSpawnMsg {
  type: 'chest_spawn'
  points: { x: number; y: number }[]
}

/**
 * 房主权威快照：房主这一帧的玩家状态。首期只同步**位置/朝向/血量**，
 * 敌人与奖励的同步在后续里程碑加字段（协议向后兼容：加字段不改 `type`）。
 */
export interface HostSnapshot {
  type: 'snapshot'
  seq: number
  x: number
  y: number
  facingRad: number
  hp: number
  maxHp: number
  /** 房主当前楼层（换层同步用）。 */
  layer?: number
  /** 房主瞄准世界坐标 / 角色 / 武器 / 动作状态（访客按真实形象渲染房主）。 */
  aimX?: number
  aimY?: number
  characterId?: string
  weaponId?: string
  firing?: boolean
  moving?: boolean
  alive?: boolean
}

/** 房主权威宝箱快照。 */
export interface LootChestSnap {
  x: number
  y: number
  state: 'closed' | 'dropped' | 'collected'
}

/** 房主权威地面武器快照。`chest` = 所属宝箱下标（无则 undefined）。 */
export interface LootGroundSnap {
  id: WeaponIdLike
  x: number
  y: number
  reward: boolean
  chest?: number
}

export type WeaponIdLike = string

/** 房主广播的权威战利品状态：访客整份照抄渲染，不再各自随机。 */
export interface LootStateMsg {
  type: 'loot'
  chests: LootChestSnap[]
  ground: LootGroundSnap[]
}

/** 访客请求房主执行的权威动作（开箱 / 替换武器掉落）。 */
export interface GuestActionMsg {
  type: 'guest_action'
  kind: 'open_chest' | 'drop_weapon' | 'pickup_weapon' | 'start_revive'
  x: number
  y: number
  weaponId?: string
  /** 访客背包已满时选择的替换槽位。 */
  slot?: number
}

/** 房主把访客强制拉到指定位置（队友进房/换层跟随）。 */
export interface TeleportMsg {
  type: 'teleport'
  x: number
  y: number
}

/** 访客走进一间房：房主据此把房主也强制拉进同一间房。 */
export interface GuestRoomMsg {
  type: 'enter_room'
  x: number
  y: number
}

/** 访客触发楼梯/传送阵换层：房主权威切层后通过 world 广播强制所有人跟随。 */
export interface GuestFloorMsg {
  type: 'change_floor'
  layer: number
  zone: 'main' | 'finale'
}

/** 房主确认访客拾取成功并授予武器（访客收到后才真正放进背包，避免双方抢同一把）。 */
export interface WeaponGrantMsg {
  type: 'weapon_grant'
  id: string
  slot?: number
}

/** 房主权威房间/楼层进度：访客的封门、清房、换层全部跟随。 */
export interface WorldStateMsg {
  type: 'world'
  layer: number
  zone: 'main' | 'finale'
  activeRoom: number | null
  combatRooms: number[]
  cleared: number[]
  visited: number[]
  /** 房主已击败首领的层号（访客据此亮起楼梯/最终传送阵）。 */
  bossCleared?: number[]
  /** 房主是否已通关（访客据此进入结算）。 */
  won?: boolean
}

/** 一发飞行中的玩家子弹（房主权威表现）。 */
export interface ShotSnap {
  id: number
  weaponId: string
  x: number
  y: number
  angle: number
}

/** 房主广播的自己的子弹（让访客看到队友的射击）。 */
export interface ShotsMsg {
  type: 'shots'
  shots: ShotSnap[]
}

/**
 * 房主在双方就绪后发给访客的**本局配置**：让双方跑同一颗种子、同一难度，
 * 从而进入同一个世界（首期只同步玩家位置，敌人/奖励同步是后续里程碑）。
 */
export interface HostConfig {
  type: 'config'
  seed: number
  difficulty: 'easy' | 'normal' | 'hard'
  /** 房主角色 id（访客据此显示房主角色名/换皮）。 */
  characterId?: string
}

/** 业务消息（房主↔访客，服务端透传）。 */
export type PeerMessage =
  | GuestInput
  | HostSnapshot
  | HostConfig
  | EnemyStateMsg
  | GuestBuild
  | ChestOpenedMsg
  | WeaponPickedMsg
  | ChestSpawnMsg
  | LootStateMsg
  | GuestActionMsg
  | WorldStateMsg
  | ShotsMsg
  | StartMsg
  | WeaponGrantMsg
  | TeleportMsg
  | GuestRoomMsg
  | GuestFloorMsg

export type CoopMessage = ServerSignal | PeerMessage

/** 服务端信号（非转发）的 `type` 集合。 */
const SIGNAL_TYPES = new Set(['peer_joined', 'peer_left', 'error'])
/** 业务消息的 `type` 集合。 */
const PEER_TYPES = new Set([
  'input',
  'snapshot',
  'config',
  'enemies',
  'build',
  'chest',
  'weapon_picked',
  'chest_spawn',
  'loot',
  'guest_action',
  'world',
  'shots',
  'start',
  'weapon_grant',
  'teleport',
  'enter_room',
  'change_floor',
])

/** 是不是服务端信号（而非业务转发消息）。 */
export function isServerSignal(m: CoopMessage): m is ServerSignal {
  return SIGNAL_TYPES.has((m as CoopMessage).type)
}

/**
 * 解析并校验一条来自 WebSocket 的 JSON 消息。非法 / 不认识的消息返回 `null`
 * （调用方静默丢弃，绝不让坏消息打断游戏主循环）。
 */
export function parseMessage(raw: unknown): CoopMessage | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  const type = m.type
  if (typeof type !== 'string') return null
  if (SIGNAL_TYPES.has(type)) return parseSignal(type, m)
  if (PEER_TYPES.has(type)) return parsePeer(type, m)
  return null
}

function parseSignal(type: string, m: Record<string, unknown>): CoopMessage | null {
  if (type === 'peer_joined') {
    const role = m.role
    if (role !== 'host' && role !== 'guest') return null
    return { type: 'peer_joined', role }
  }
  if (type === 'peer_left') return { type: 'peer_left' }
  // error
  const code = typeof m.code === 'string' ? m.code : 'unknown'
  const detail = typeof m.detail === 'string' ? m.detail : ''
  return { type: 'error', code, detail }
}

function parsePeer(type: string, m: Record<string, unknown>): PeerMessage | null {
  const seq = finiteNum(m.seq, 0)
  if (type === 'start') return { type: 'start' }
  if (type === 'input') {
    const x = m.x
    const y = m.y
    const facingRad = m.facingRad
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(facingRad)) return null
    return {
      type: 'input',
      seq,
      x: x as number,
      y: y as number,
      facingRad: facingRad as number,
      firing: m.firing === true,
      hp: finiteOpt(m.hp),
      maxHp: finiteOpt(m.maxHp),
      layer: finiteOpt(m.layer),
      aimX: finiteOpt(m.aimX),
      aimY: finiteOpt(m.aimY),
      characterId: stringOpt(m.characterId),
      weaponId: stringOpt(m.weaponId),
      moving: boolOpt(m.moving),
      alive: boolOpt(m.alive),
    }
  }
  if (type === 'config') {
    const seed = m.seed
    const difficulty = m.difficulty
    if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return null
    if (difficulty !== 'easy' && difficulty !== 'normal' && difficulty !== 'hard') return null
    return {
      type: 'config',
      seed,
      difficulty,
      characterId: typeof m.characterId === 'string' ? m.characterId : undefined,
    }
  }
  if (type === 'enemies') {
    const enemies = m.enemies
    if (!Array.isArray(enemies)) return null
    const snaps: EnemySnap[] = []
    for (const raw of enemies) {
      const e = raw as Record<string, unknown>
      const kind = e.kind
      if (
        kind !== 'splitter' &&
        kind !== 'tank' &&
        kind !== 'grabber' &&
        kind !== 'sprayer' &&
        kind !== 'muscovy' &&
        kind !== 'nightmare_cat'
      )
        return null
      if (
        !Number.isFinite(e.id) ||
        !Number.isFinite(e.x) ||
        !Number.isFinite(e.y) ||
        !Number.isFinite(e.hp) ||
        !Number.isFinite(e.maxHp) ||
        !Number.isFinite(e.gen)
      )
        return null
      snaps.push({
        id: e.id as number,
        kind,
        x: e.x as number,
        y: e.y as number,
        hp: e.hp as number,
        maxHp: e.maxHp as number,
        gen: e.gen as number,
        state: stringOpt(e.state),
        vx: finiteOpt(e.vx),
        vy: finiteOpt(e.vy),
        flipX: boolOpt(e.flipX),
        texture: stringOpt(e.texture),
        frame: finiteOpt(e.frame),
        scale: finiteOpt(e.scale),
        radius: finiteOpt(e.radius),
        bossStage: finiteOpt(e.bossStage),
        bossId: stringOpt(e.bossId),
        bossLayer: finiteOpt(e.bossLayer),
        finalBoss: boolOpt(e.finalBoss),
        elite: boolOpt(e.elite),
      })
    }
    const guestHp = typeof m.guestHp === 'number' && Number.isFinite(m.guestHp) ? m.guestHp : undefined
    const guestMaxHp =
      typeof m.guestMaxHp === 'number' && Number.isFinite(m.guestMaxHp) ? m.guestMaxHp : undefined
    const hostDead = m.hostDead === true
    const reviveMs = typeof m.reviveMs === 'number' && Number.isFinite(m.reviveMs) ? m.reviveMs : undefined
    const reviveSeq = finiteOpt(m.reviveSeq)
    const reviving = boolOpt(m.reviving)
    let enemyShots: EnemyShotSnap[] | undefined
    if (Array.isArray(m.enemyShots)) {
      enemyShots = []
      for (const rawShot of m.enemyShots) {
        const s = rawShot as Record<string, unknown>
        if (!Number.isFinite(s.id) || !Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.radius)) continue
        enemyShots.push({
          id: s.id as number,
          x: s.x as number,
          y: s.y as number,
          radius: s.radius as number,
          color: finiteOpt(s.color),
        })
      }
    }
    return { type: 'enemies', seq, enemies: snaps, enemyShots, guestHp, guestMaxHp, hostDead, reviveMs, reviveSeq, reviving }
  }
  if (type === 'build') {
    const weaponId = m.weaponId
    const stats = m.stats as Record<string, unknown> | undefined
    if (typeof weaponId !== 'string' || typeof stats !== 'object' || stats === null) return null
    const fields: (keyof BuildStats)[] = [
      'damage',
      'cooldownMs',
      'bulletSpeed',
      'spreadDeg',
      'pellets',
      'lifeMs',
      'moveSpeed',
      'maxHp',
      'maxStamina',
      'iframeMs',
    ]
    const out = {} as BuildStats
    for (const f of fields) {
      const v = stats[f]
      if (typeof v !== 'number' || !Number.isFinite(v)) return null
      out[f] = v
    }
    return {
      type: 'build',
      weaponId,
      stats: out,
      characterId: typeof m.characterId === 'string' ? m.characterId : undefined,
    }
  }
  if (type === 'chest') {
    const x = m.x
    const y = m.y
    const weapons = m.weapons
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Array.isArray(weapons)) return null
    if (!weapons.every((w) => typeof w === 'string')) return null
    return { type: 'chest', x: x as number, y: y as number, weapons: weapons as string[] }
  }
  if (type === 'weapon_picked') {
    const x = m.x
    const y = m.y
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return { type: 'weapon_picked', x: x as number, y: y as number }
  }
  if (type === 'chest_spawn') {
    const points = m.points
    if (!Array.isArray(points)) return null
    const out: { x: number; y: number }[] = []
    for (const p of points) {
      const r = p as Record<string, unknown>
      if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) return null
      out.push({ x: r.x as number, y: r.y as number })
    }
    return { type: 'chest_spawn', points: out }
  }
  if (type === 'loot') {
    const chestsRaw = m.chests
    const groundRaw = m.ground
    if (!Array.isArray(chestsRaw) || !Array.isArray(groundRaw)) return null
    const chests: LootChestSnap[] = []
    for (const raw of chestsRaw) {
      const c = raw as Record<string, unknown>
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return null
      if (c.state !== 'closed' && c.state !== 'dropped' && c.state !== 'collected') return null
      chests.push({ x: c.x as number, y: c.y as number, state: c.state })
    }
    const ground: LootGroundSnap[] = []
    for (const raw of groundRaw) {
      const g = raw as Record<string, unknown>
      if (typeof g.id !== 'string' || !Number.isFinite(g.x) || !Number.isFinite(g.y)) return null
      ground.push({
        id: g.id,
        x: g.x as number,
        y: g.y as number,
        reward: g.reward === true,
        chest: finiteOpt(g.chest),
      })
    }
    return { type: 'loot', chests, ground }
  }
  if (type === 'guest_action') {
    const kind = m.kind
    if (kind !== 'open_chest' && kind !== 'drop_weapon' && kind !== 'pickup_weapon' && kind !== 'start_revive') return null
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return null
    return {
      type: 'guest_action',
      kind,
      x: m.x as number,
      y: m.y as number,
      weaponId: stringOpt(m.weaponId),
      slot: finiteOpt(m.slot),
    }
  }
  if (type === 'weapon_grant') {
    if (typeof m.id !== 'string') return null
    return { type: 'weapon_grant', id: m.id, slot: finiteOpt(m.slot) }
  }
  if (type === 'teleport' || type === 'enter_room') {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return null
    return { type, x: m.x as number, y: m.y as number }
  }
  if (type === 'change_floor') {
    if (!Number.isFinite(m.layer)) return null
    if (m.zone !== 'main' && m.zone !== 'finale') return null
    return { type: 'change_floor', layer: m.layer as number, zone: m.zone }
  }
  if (type === 'world') {
    if (!Number.isFinite(m.layer)) return null
    const zone = m.zone
    if (zone !== 'main' && zone !== 'finale') return null
    const activeRoom = m.activeRoom === null || m.activeRoom === undefined ? null : finiteOpt(m.activeRoom)
    if (m.activeRoom !== null && m.activeRoom !== undefined && activeRoom === undefined) return null
    const nums = (v: unknown): number[] | null =>
      Array.isArray(v) && v.every((n) => Number.isFinite(n)) ? (v as number[]) : null
    const combatRooms = nums(m.combatRooms)
    const cleared = nums(m.cleared)
    const visited = nums(m.visited)
    if (combatRooms === null || cleared === null || visited === null) return null
    const bossCleared = m.bossCleared === undefined ? undefined : (nums(m.bossCleared) ?? null)
    if (m.bossCleared !== undefined && bossCleared === null) return null
    return {
      type: 'world',
      layer: m.layer as number,
      zone,
      activeRoom: activeRoom ?? null,
      combatRooms,
      cleared,
      visited,
      ...(bossCleared ? { bossCleared } : {}),
      won: boolOpt(m.won),
    }
  }
  if (type === 'shots') {
    const rawShots = m.shots
    if (!Array.isArray(rawShots)) return null
    const shots: ShotSnap[] = []
    for (const raw of rawShots) {
      const s = raw as Record<string, unknown>
      if (
        !Number.isFinite(s.id) ||
        typeof s.weaponId !== 'string' ||
        !Number.isFinite(s.x) ||
        !Number.isFinite(s.y) ||
        !Number.isFinite(s.angle)
      )
        return null
      shots.push({
        id: s.id as number,
        weaponId: s.weaponId,
        x: s.x as number,
        y: s.y as number,
        angle: s.angle as number,
      })
    }
    return { type: 'shots', shots }
  }
  // snapshot
  const { x, y, facingRad, hp, maxHp } = m
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(facingRad) ||
    !Number.isFinite(hp) ||
    !Number.isFinite(maxHp)
  )
    return null
  return {
    type: 'snapshot',
    seq,
    x: x as number,
    y: y as number,
    facingRad: facingRad as number,
    hp: hp as number,
    maxHp: maxHp as number,
    layer: finiteOpt(m.layer),
    aimX: finiteOpt(m.aimX),
    aimY: finiteOpt(m.aimY),
    characterId: stringOpt(m.characterId),
    weaponId: stringOpt(m.weaponId),
    firing: boolOpt(m.firing),
    moving: boolOpt(m.moving),
    alive: boolOpt(m.alive),
  }
}

function finiteNum(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function finiteOpt(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

function stringOpt(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined
}

function boolOpt(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined
}

/** 房码校验：6 位，去掉了易混字符 0/O、1/I/L。与服务端字母表一致。 */
export function isValidRoomCode(code: string): boolean {
  return /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code.trim().toUpperCase())
}
