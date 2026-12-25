import { describe, expect, it } from 'vitest'
import { createRoom, joinRoom, CoopRoomError } from './room'
import { isValidRoomCode, parseMessage, type CoopMessage, type EnemySnap } from './protocol'
import { CoopLink } from './sync'
import { coopWsUrl } from './transport'
import { CoopRuntime } from './runtime'
import { captureEnemies, diffEnemies, type EnemyView } from './snapshot'

describe('联机协议 parseMessage', () => {
  it('解析服务端信号', () => {
    expect(parseMessage({ type: 'peer_joined', role: 'host' })).toEqual({
      type: 'peer_joined',
      role: 'host',
    })
    expect(parseMessage({ type: 'peer_left' })).toEqual({ type: 'peer_left' })
    expect(parseMessage({ type: 'error', code: 'room_not_found', detail: 'x' })).toEqual({
      type: 'error',
      code: 'room_not_found',
      detail: 'x',
    })
  })

  it('解析业务消息', () => {
    expect(parseMessage({ type: 'input', seq: 3, x: 1, y: 2, facingRad: 0.5 })).toEqual({
      type: 'input',
      seq: 3,
      x: 1,
      y: 2,
      facingRad: 0.5,
      firing: false,
    })
    expect(
      parseMessage({ type: 'snapshot', seq: 1, x: 0, y: 0, facingRad: 0, hp: 50, maxHp: 50 }),
    ).toEqual({ type: 'snapshot', seq: 1, x: 0, y: 0, facingRad: 0, hp: 50, maxHp: 50 })
  })

  it('解析访客成长 build', () => {
    const stats = {
      damage: 10,
      cooldownMs: 250,
      bulletSpeed: 520,
      spreadDeg: 5,
      pellets: 1,
      lifeMs: 1000,
      moveSpeed: 260,
      maxHp: 50,
      maxStamina: 100,
      iframeMs: 500,
    }
    expect(parseMessage({ type: 'build', weaponId: 'pencil', stats })).toEqual({
      type: 'build',
      weaponId: 'pencil',
      stats,
    })
    expect(parseMessage({ type: 'build', weaponId: 'x' })).toBeNull()
    expect(parseMessage({ type: 'build', weaponId: 'x', stats: { damage: 'nope' } })).toBeNull()
  })

  it('解析敌人权威快照', () => {
    expect(
      parseMessage({
        type: 'enemies',
        seq: 1,
        enemies: [{ id: 5, kind: 'tank', x: 10, y: 20, hp: 30, maxHp: 60, gen: 0 }],
      }),
    ).toEqual({
      type: 'enemies',
      seq: 1,
      enemies: [{ id: 5, kind: 'tank', x: 10, y: 20, hp: 30, maxHp: 60, gen: 0 }],
      guestHp: undefined,
      guestMaxHp: undefined,
      hostDead: false,
      reviveMs: undefined,
    })
    // 非法 kind / 缺字段 → null
    expect(parseMessage({ type: 'enemies', seq: 1, enemies: [{ id: 5, kind: 'nope' }] })).toBeNull()
    expect(parseMessage({ type: 'enemies', seq: 1, enemies: 'x' })).toBeNull()
  })

  it('解析带访客血量的敌人快照', () => {
    const m = parseMessage({
      type: 'enemies',
      seq: 2,
      enemies: [],
      guestHp: 30,
      guestMaxHp: 50,
    })
    expect(m).toMatchObject({ type: 'enemies', guestHp: 30, guestMaxHp: 50 })
  })

  it('非法消息返回 null（坏数据绝不打断游戏循环）', () => {
    expect(parseMessage(null)).toBeNull()
    expect(parseMessage('x')).toBeNull()
    expect(parseMessage({})).toBeNull()
    expect(parseMessage({ type: 'nope' })).toBeNull()
    expect(parseMessage({ type: 'peer_joined', role: 'observer' })).toBeNull()
    expect(parseMessage({ type: 'snapshot', seq: 1, x: NaN, y: 0, facingRad: 0, hp: 1, maxHp: 1 })).toBeNull()
  })

  it('房码校验与服务端字母表一致', () => {
    expect(isValidRoomCode('ABC234')).toBe(true)
    expect(isValidRoomCode(' abc234 ')).toBe(true)
    expect(isValidRoomCode('ABC123')).toBe(false) // 1 不在字母表
    expect(isValidRoomCode('AB')).toBe(false)
    expect(isValidRoomCode('ABCDEFG')).toBe(false)
  })

  it('解析房主权威扩展：玩家形象字段 / 敌人表现快照', () => {
    expect(
      parseMessage({
        type: 'snapshot',
        seq: 2,
        x: 1,
        y: 2,
        facingRad: 0.5,
        hp: 40,
        maxHp: 50,
        aimX: 10,
        aimY: 20,
        characterId: 'athlete',
        weaponId: 'pulse',
        firing: true,
        moving: true,
        alive: true,
      }),
    ).toMatchObject({
      type: 'snapshot',
      characterId: 'athlete',
      weaponId: 'pulse',
      firing: true,
      moving: true,
      alive: true,
      aimX: 10,
      aimY: 20,
    })
    expect(
      parseMessage({
        type: 'input',
        seq: 1,
        x: 1,
        y: 2,
        facingRad: 0,
        characterId: 'scholar',
        weaponId: 'pencil',
        aimX: 3,
        aimY: 4,
        moving: true,
        alive: true,
      }),
    ).toMatchObject({ type: 'input', characterId: 'scholar', weaponId: 'pencil', moving: true })
    expect(
      parseMessage({
        type: 'enemies',
        seq: 1,
        enemies: [
          {
            id: 5,
            kind: 'tank',
            x: 10,
            y: 20,
            hp: 30,
            maxHp: 60,
            gen: 0,
            state: 'windup',
            vx: 1,
            vy: 2,
            flipX: true,
            texture: 'boss_bull_idle',
            frame: 3,
            scale: 1.5,
            radius: 34,
            bossStage: 2,
            bossId: 'bull',
            bossLayer: 1,
            finalBoss: false,
            elite: true,
          },
        ],
      }),
    ).toMatchObject({
      type: 'enemies',
      enemies: [
        {
          id: 5,
          state: 'windup',
          texture: 'boss_bull_idle',
          frame: 3,
          scale: 1.5,
          bossStage: 2,
          elite: true,
        },
      ],
    })
  })

  it('解析权威战利品 / 访客动作 / 世界进度 / 子弹快照', () => {
    expect(
      parseMessage({
        type: 'loot',
        chests: [{ x: 1, y: 2, state: 'dropped' }],
        ground: [{ id: 'pulse', x: 3, y: 4, reward: true, chest: 0 }],
      }),
    ).toEqual({
      type: 'loot',
      chests: [{ x: 1, y: 2, state: 'dropped' }],
      ground: [{ id: 'pulse', x: 3, y: 4, reward: true, chest: 0 }],
    })
    expect(parseMessage({ type: 'loot', chests: [{ x: 1, y: 2, state: 'bad' }], ground: [] })).toBeNull()
    expect(parseMessage({ type: 'guest_action', kind: 'open_chest', x: 5, y: 6 })).toEqual({
      type: 'guest_action',
      kind: 'open_chest',
      x: 5,
      y: 6,
      weaponId: undefined,
    })
    expect(parseMessage({ type: 'guest_action', kind: 'drop_weapon', x: 5, y: 6, weaponId: 'pulse' }))
      .toMatchObject({ kind: 'drop_weapon', weaponId: 'pulse' })
    expect(
      parseMessage({
        type: 'world',
        layer: 1,
        zone: 'main',
        activeRoom: 2,
        combatRooms: [2],
        cleared: [1],
        visited: [1, 2],
        won: false,
      }),
    ).toEqual({
      type: 'world',
      layer: 1,
      zone: 'main',
      activeRoom: 2,
      combatRooms: [2],
      cleared: [1],
      visited: [1, 2],
      won: false,
    })
    expect(
      parseMessage({
        type: 'shots',
        shots: [{ id: 1, weaponId: 'pencil', x: 10, y: 20, angle: 0.5 }],
      }),
    ).toEqual({ type: 'shots', shots: [{ id: 1, weaponId: 'pencil', x: 10, y: 20, angle: 0.5 }] })
    expect(parseMessage({ type: 'shots', shots: [{ id: 1, weaponId: 2, x: 0, y: 0, angle: 0 }] })).toBeNull()
  })

  it('解析房主权威扩展：敌方弹幕 / 救援 / 强制进房换层', () => {
    const enemies = parseMessage({
      type: 'enemies',
      seq: 3,
      enemies: [],
      enemyShots: [{ id: 1, x: 2, y: 3, radius: 8, color: 255 }],
      reviveSeq: 2,
      reviving: true,
    })
    expect(enemies).toMatchObject({
      type: 'enemies',
      reviveSeq: 2,
      reviving: true,
      enemyShots: [{ id: 1, x: 2, y: 3, radius: 8, color: 255 }],
    })
    expect(parseMessage({ type: 'teleport', x: 1, y: 2 })).toEqual({ type: 'teleport', x: 1, y: 2 })
    expect(parseMessage({ type: 'enter_room', x: 1, y: 2 })).toEqual({ type: 'enter_room', x: 1, y: 2 })
    expect(parseMessage({ type: 'change_floor', layer: 2, zone: 'main' })).toEqual({
      type: 'change_floor',
      layer: 2,
      zone: 'main',
    })
    expect(parseMessage({ type: 'guest_action', kind: 'start_revive', x: 1, y: 2 })).toMatchObject({
      type: 'guest_action',
      kind: 'start_revive',
    })
    expect(
      parseMessage({
        type: 'world',
        layer: 1,
        zone: 'main',
        activeRoom: null,
        combatRooms: [],
        cleared: [],
        visited: [],
        bossCleared: [1],
      }),
    ).toMatchObject({ type: 'world', bossCleared: [1] })
    expect(parseMessage({ type: 'change_floor', layer: 2, zone: 'bad' })).toBeNull()
  })
})

describe('联机房间 REST（注入假 fetch）', () => {
  const jsonRes = (status: number, body: unknown): Response =>
    ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response

  it('建房成功返回房码', async () => {
    const fetch = async () => jsonRes(201, { room_code: 'ABC234' })
    await expect(createRoom(fetch)).resolves.toBe('ABC234')
  })

  it('加入成功返回规范化的房码', async () => {
    const fetch = async () => jsonRes(200, { room_code: 'ABC234', role: 'guest' })
    await expect(joinRoom(fetch, ' abc234 ')).resolves.toBe('ABC234')
  })

  it('加入房满 / 不存在抛对应错误', async () => {
    await expect(joinRoom(async () => jsonRes(409, {}), 'ABC234')).rejects.toMatchObject({
      status: 409,
    })
    await expect(joinRoom(async () => jsonRes(404, {}), 'ABC234')).rejects.toMatchObject({
      status: 404,
    })
  })

  it('非法房码在发请求前就被拦下', async () => {
    let called = false
    const fetch = async () => {
      called = true
      return jsonRes(200, { room_code: 'ABC234', role: 'guest' })
    }
    await expect(joinRoom(fetch, 'bad')).rejects.toBeInstanceOf(CoopRoomError)
    expect(called).toBe(false)
  })
})

describe('敌人权威快照差分', () => {
  const e = (id: number, over: Partial<EnemySnap> = {}): EnemySnap => ({
    id,
    kind: 'tank',
    x: 0,
    y: 0,
    hp: 60,
    maxHp: 60,
    gen: 0,
    ...over,
  })

  it('新增 / 移除 / 更新三类都识别', () => {
    const prev = [e(1), e(2)]
    const next = [e(2, { hp: 30 }), e(3)]
    const d = diffEnemies(prev, next)
    expect(d.spawned).toEqual([e(3)])
    expect(d.updated).toEqual([e(2, { hp: 30 })])
    expect(d.removed).toEqual([1])
  })

  it('完全不变的敌人不产生更新', () => {
    const prev = [e(1)]
    expect(diffEnemies(prev, [e(1)])).toEqual({ spawned: [], updated: [], removed: [] })
  })

  it('captureEnemies 拍平最小视图', () => {
    const views: EnemyView[] = [{ id: 9, kind: 'sprayer', x: 1, y: 2, hp: 10, maxHp: 20, gen: 0 }]
    expect(captureEnemies(views)).toEqual([
      { id: 9, kind: 'sprayer', x: 1, y: 2, hp: 10, maxHp: 20, gen: 0 },
    ])
  })
})

describe('联机 WebSocket 地址', () => {
  it('http→ws、https→wss，且带上角色参数', () => {
    expect(coopWsUrl('ABC234', 'host', 'http://localhost:5173')).toBe(
      'ws://localhost:5173/ws/coop/ABC234/?role=host',
    )
    expect(coopWsUrl('ABC234', 'guest', 'https://game.example.com')).toBe(
      'wss://game.example.com/ws/coop/ABC234/?role=guest',
    )
  })
})

describe('联机运行时 CoopRuntime', () => {
  const own = { x: 10, y: 20, facingRad: 0.5, hp: 50, maxHp: 50 }

  it('房主就绪后按节流发 snapshot，未就绪不发', () => {
    const sent: CoopMessage[] = []
    const rt = new CoopRuntime('host', (m) => sent.push(m), { sendIntervalMs: 100 })
    rt.onOpen()
    rt.onMessage({ type: 'peer_joined', role: 'guest' })
    expect(rt.tick(0, own)).toBeNull()
    expect(sent).toEqual([
      { type: 'snapshot', seq: 1, x: 10, y: 20, facingRad: 0.5, hp: 50, maxHp: 50 },
    ])
    expect(rt.tick(50, own)).toBeNull()
    expect(sent).toHaveLength(1) // 节流中，不再发
    rt.tick(100, own)
    expect(sent[1]).toMatchObject({ type: 'snapshot', seq: 2 })
  })

  it('访客发 input（带血量与开火意图）', () => {
    const sent: CoopMessage[] = []
    const rt = new CoopRuntime('guest', (m) => sent.push(m), { sendIntervalMs: 100 })
    rt.onOpen()
    rt.onMessage({ type: 'peer_joined', role: 'host' })
    rt.tick(0, own)
    expect(sent[0]).toEqual({
      type: 'input',
      seq: 1,
      x: 10,
      y: 20,
      facingRad: 0.5,
      firing: false,
      hp: 50,
      maxHp: 50,
    })
    rt.tick(100, { ...own, firing: true })
    expect(sent[1]).toMatchObject({ type: 'input', firing: true })
  })

  it('收到对方消息后折成 remote 位置', () => {
    const rt = new CoopRuntime('host', () => {}, { sendIntervalMs: 100 })
    rt.onOpen()
    rt.onMessage({ type: 'peer_joined', role: 'guest' })
    rt.onMessage({ type: 'input', seq: 1, x: 99, y: 88, facingRad: 1.2 })
    expect(rt.remote).toEqual({ x: 99, y: 88, facingRad: 1.2 })

    const g = new CoopRuntime('guest', () => {}, { sendIntervalMs: 100 })
    g.onOpen()
    g.onMessage({ type: 'peer_joined', role: 'host' })
    g.onMessage({ type: 'snapshot', seq: 1, x: 1, y: 2, facingRad: 0, hp: 40, maxHp: 50 })
    expect(g.remote).toEqual({ x: 1, y: 2, facingRad: 0, hp: 40, maxHp: 50 })
  })

  it('对方掉线清空 remote', () => {
    const rt = new CoopRuntime('host', () => {}, { sendIntervalMs: 100 })
    rt.onOpen()
    rt.onMessage({ type: 'peer_joined', role: 'guest' })
    rt.onMessage({ type: 'input', seq: 1, x: 1, y: 2, facingRad: 0 })
    rt.onMessage({ type: 'peer_left' })
    expect(rt.remote).toBeNull()
  })
})

describe('联机同步链路 CoopLink', () => {
  const msg = (m: CoopMessage): CoopMessage => m

  it('连接后等待对方，收到 peer_joined 就绪', () => {
    const link = new CoopLink('host')
    expect(link.state).toBe('idle')
    link.onOpen()
    expect(link.state).toBe('waiting_peer')
    link.onMessage(msg({ type: 'peer_joined', role: 'guest' }))
    expect(link.state).toBe('ready')
    expect(link.peerRole).toBe('guest')
    expect(link.ready).toBe(true)
  })

  it('对方掉线回到等待，error/close 关闭', () => {
    const link = new CoopLink('guest')
    link.onOpen()
    link.onMessage(msg({ type: 'peer_joined', role: 'host' }))
    link.onMessage(msg({ type: 'peer_left' }))
    expect(link.state).toBe('waiting_peer')
    expect(link.peerRole).toBeNull()
    link.onMessage(msg({ type: 'error', code: 'x', detail: '' }))
    expect(link.state).toBe('closed')
  })

  it('未就绪不发；就绪后按节流间隔发，序号单调', () => {
    const link = new CoopLink('host', { sendIntervalMs: 100 })
    expect(link.shouldSend(0)).toBe(false)
    link.onOpen()
    link.onMessage(msg({ type: 'peer_joined', role: 'guest' }))
    expect(link.shouldSend(0)).toBe(true)
    link.markSent(0)
    expect(link.shouldSend(50)).toBe(false)
    expect(link.shouldSend(100)).toBe(true)
    expect(link.nextSeq()).toBe(1)
    expect(link.nextSeq()).toBe(2)
  })
})
