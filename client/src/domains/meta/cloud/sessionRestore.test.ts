import { describe, expect, it } from 'vitest'
import { ProfileStore } from '../profile/ProfileStore'
import { MemoryProfileStorage } from '../profile/storage'
import { CloudSyncService } from './cloudSyncService'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('恢复已登录账号', () => {
  it('网页端恢复会话后也会验证 token，并从「离线恢复」更新为已登录', async () => {
    const storage = new MemoryProfileStorage({
      'bjtu-rogue:auth:tokens': JSON.stringify({ access: 'access', refresh: 'refresh' }),
      'bjtu-rogue:auth:account': 'alice',
    })
    const calls: string[] = []
    const fetch = async (url: string): Promise<Response> => {
      calls.push(url)
      if (url.endsWith('/auth/me/')) return json({ id: '1', username: 'alice' })
      if (url.endsWith('/auth/claim/')) return json({ ok: true })
      if (url.endsWith('/profile/save/')) return json({}, 404)
      return json({})
    }
    const store = new ProfileStore({ storage })
    store.load()
    const service = new CloudSyncService(store, fetch, storage)
    let notified = 0
    const off = service.subscribeConnection(() => notified++)
    expect(service.currentAccountKey).toBe('alice')
    for (let i = 0; i < 50 && service.connectionState !== 'online'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    expect(service.connectionState).toBe('online')
    expect(calls.some((url) => url.endsWith('/auth/me/'))).toBe(true)
    expect(notified).toBeGreaterThan(0)
    off()
    service.dispose()
  })
})
