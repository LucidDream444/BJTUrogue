import { describe, expect, it } from 'vitest'
import { ANON_ID_KEY } from '../net/anonId'
import { createDefaultProfile } from '../profile/defaults'
import { ProfileStore } from '../profile/ProfileStore'
import { MemoryProfileStorage } from '../profile/storage'
import {
  PROFILE_STORAGE_KEY,
  profileStorageKeyForAccount,
} from '../profile/types'
import { CloudSyncService } from './cloudSyncService'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** 登录/claim 的假服务端：同一个 anon_id 第二次绑定返回 409。 */
function fakeServer(): {
  fetch: (input: string, init?: RequestInit) => Promise<Response>
  attempts: string[]
} {
  const claimed = new Set<string>()
  const attempts: string[] = []
  return {
    attempts,
    fetch: async (input: string, init?: RequestInit) => {
      if (input.endsWith('/auth/token/')) {
        return json({ access: 'access-token', refresh: 'refresh-token' })
      }
      if (input.endsWith('/auth/claim/')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { anon_id?: unknown }
        const anon = typeof body.anon_id === 'string' ? body.anon_id : ''
        attempts.push(anon)
        if (claimed.has(anon)) return json({ detail: '已被其他账号绑定' }, 409)
        claimed.add(anon)
        return json({ ok: true })
      }
      return json({ detail: 'not found' }, 404)
    },
  }
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('账号切换：本地档与匿名身份一起隔离', () => {
  it('A/B 两个账号各拿自己的金币；B 遇到 claim 409 会换新 anon_id', async () => {
    const guest = createDefaultProfile()
    guest.currency.coins = 100
    const storage = new MemoryProfileStorage({
      [PROFILE_STORAGE_KEY]: JSON.stringify(guest),
    })
    const store = new ProfileStore({ storage })
    store.load()
    const server = fakeServer()
    const service = new CloudSyncService(store, server.fetch, storage)

    await service.login('alice', 'password123')
    await flush()
    expect(store.profile.currency.coins).toBe(100)
    expect(storage.read(PROFILE_STORAGE_KEY)).toBeNull()
    expect(storage.read(profileStorageKeyForAccount('alice'))).not.toBeNull()
    const aliceAnon = storage.read(ANON_ID_KEY)
    expect(aliceAnon).not.toBeNull()

    // 同一台设备换 B：不能看到 A 的 100 金币。B 是新档，尚未写盘，
    // 但内存里的档必须是默认值（ProfileStore 的隔离用例另行验 key）。
    await service.login('bob', 'password123')
    await flush()
    expect(store.profile.currency.coins).toBe(0)

    // A 的 anon 已被 alice 绑定；B 的第一次 claim 得到 409，轮换后重新绑定。
    expect(server.attempts).toHaveLength(3)
    expect(server.attempts[0]).toBe(aliceAnon)
    expect(server.attempts[1]).toBe(aliceAnon)
    expect(server.attempts[2]).not.toBe(aliceAnon)
    expect(storage.read(ANON_ID_KEY)).toBe(server.attempts[2])

    // 退出回访客档；匿名身份也清掉，下一次不会拿 B 的身份继续用。
    service.logout()
    expect(store.profile.currency.coins).toBe(0)
    expect(storage.read(ANON_ID_KEY)).toBeNull()
  })
})
