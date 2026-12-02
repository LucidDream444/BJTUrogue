import { describe, expect, it } from 'vitest'
import { ANON_ID_KEY } from '../net/anonId'
import { MemoryProfileStorage } from '../profile/storage'
import {
  GUEST_LOGIN_EVENT,
  buildGuestLoginEvent,
  recordGuestLoginClick,
} from './guestLoginTelemetry'

describe('游客登录点击上报', () => {
  it('事件名与载荷固定，服务端可按事件名计数', () => {
    expect(buildGuestLoginEvent('2026-12-03T12:00:00.000Z')).toEqual({
      name: GUEST_LOGIN_EVENT,
      client_ts: '2026-12-03T12:00:00.000Z',
      payload: { source: 'local_button' },
    })
  })

  it('点击后向遥测接口发一次事件，且不阻塞调用方', async () => {
    const storage = new MemoryProfileStorage()
    const calls: { url: string; body: unknown }[] = []
    const fetchImpl = async (url: string, init?: RequestInit): Promise<Response> => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) })
      return new Response('{}', { status: 202, headers: { 'Content-Type': 'application/json' } })
    }
    recordGuestLoginClick(fetchImpl, storage, () => new Date('2026-12-03T12:00:00.000Z'))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toMatch(/\/api\/telemetry\/events\/$/)
    const body = calls[0]!.body as {
      anon_id: string
      client_version: string
      events: { name: string }[]
    }
    expect(body.anon_id).toBe(storage.read(ANON_ID_KEY))
    expect(body.events[0]!.name).toBe(GUEST_LOGIN_EVENT)
  })
})
