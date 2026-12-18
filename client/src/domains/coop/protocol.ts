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
}

/** 房主广播的敌人权威状态（联机打怪的「同一批怪」来源）。 */
export interface EnemyStateMsg {
  type: 'enemies'
  seq: number
  enemies: EnemySnap[]
  /** 房主记录的访客血量（房主权威结算访客受到的伤害）。缺省表示旧协议。 */
  guestHp?: number
  guestMaxHp?: number
  /** 房主是否已阵亡（供访客判断是否要去救援房主）。 */
  hostDead?: boolean
  /** 当前救援进度（毫秒，0..10000），满 10000 复活。 */
  reviveMs?: number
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

export type CoopMessage = ServerSignal | PeerMessage

/** 服务端信号（非转发）的 `type` 集合。 */
const SIGNAL_TYPES = new Set(['peer_joined', 'peer_left', 'error'])
/** 业务消息的 `type` 集合。 */
const PEER_TYPES = new Set(['input', 'snapshot', 'config', 'enemies', 'build', 'chest', 'weapon_picked', 'chest_spawn'])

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
      hp: typeof m.hp === 'number' && Number.isFinite(m.hp) ? m.hp : undefined,
      maxHp: typeof m.maxHp === 'number' && Number.isFinite(m.maxHp) ? m.maxHp : undefined,
      layer: typeof m.layer === 'number' && Number.isFinite(m.layer) ? m.layer : undefined,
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
      })
    }
    const guestHp = typeof m.guestHp === 'number' && Number.isFinite(m.guestHp) ? m.guestHp : undefined
    const guestMaxHp =
      typeof m.guestMaxHp === 'number' && Number.isFinite(m.guestMaxHp) ? m.guestMaxHp : undefined
    const hostDead = m.hostDead === true
    const reviveMs = typeof m.reviveMs === 'number' && Number.isFinite(m.reviveMs) ? m.reviveMs : undefined
    return { type: 'enemies', seq, enemies: snaps, guestHp, guestMaxHp, hostDead, reviveMs }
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
    layer: typeof m.layer === 'number' && Number.isFinite(m.layer) ? m.layer : undefined,
  }
}

function finiteNum(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/** 房码校验：6 位，去掉了易混字符 0/O、1/I/L。与服务端字母表一致。 */
export function isValidRoomCode(code: string): boolean {
  return /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code.trim().toUpperCase())
}
