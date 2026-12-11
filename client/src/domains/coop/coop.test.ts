import { describe, expect, it } from 'vitest'
import { createRoom, joinRoom, CoopRoomError } from './room'
import { isValidRoomCode, parseMessage, type CoopMessage } from './protocol'
import { CoopLink } from './sync'
import { coopWsUrl } from './transport'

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
    })
    expect(
      parseMessage({ type: 'snapshot', seq: 1, x: 0, y: 0, facingRad: 0, hp: 50, maxHp: 50 }),
    ).toEqual({ type: 'snapshot', seq: 1, x: 0, y: 0, facingRad: 0, hp: 50, maxHp: 50 })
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
