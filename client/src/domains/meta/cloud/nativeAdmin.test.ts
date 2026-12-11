import { afterEach, describe, expect, it, vi } from 'vitest'
import * as runtime from '../platform/runtime'
import { ProfileStore } from '../profile/ProfileStore'
import { MemoryProfileStorage } from '../profile/storage'
import { CloudSyncService } from './cloudSyncService'

const ADMIN_PATH = `/admin/enter/${'a'.repeat(43)}/`

describe('native administrator entry', () => {
  const services: CloudSyncService[] = []
  afterEach(() => { for (const service of services) service.dispose(); services.length = 0; vi.restoreAllMocks() })

  function service(staff: boolean) {
    vi.spyOn(runtime, 'isNativeClient').mockReturnValue(true)
    const open = vi.spyOn(runtime, 'openAdminPanel').mockResolvedValue()
    const storage = new MemoryProfileStorage()
    const fetch = vi.fn(async (url: string) => {
      const body = url.endsWith('/auth/token/') ? { access: 'access', refresh: 'refresh' }
        : url.endsWith('/auth/me/') ? { id: '7', username: '403', is_staff: staff }
          : url.endsWith('/auth/admin-session/') ? { url: ADMIN_PATH }
            : {}
      return new Response(JSON.stringify(body), { status: url.endsWith('/profile/save/') ? 404 : 200 })
    })
    const cloud = new CloudSyncService(new ProfileStore({ storage }), fetch, storage)
    services.push(cloud)
    return { cloud, open, fetch, storage }
  }

  it('opens the one-time admin login link once despite duplicate menu callbacks', async () => {
    const { cloud, open, fetch } = service(true)
    await cloud.login('403', 'password123')
    await Promise.all([cloud.openAdminSession(), cloud.openAdminSession()])
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith(ADMIN_PATH)
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/auth/admin-session/'))).toHaveLength(1)
    cloud.logout()
    await cloud.login('403', 'password123')
    await cloud.openAdminSession()
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('keeps ordinary users in the game and ignores forged cached permissions', async () => {
    const { cloud, open, fetch, storage } = service(false)
    storage.write('bjtu-rogue:identity:403', JSON.stringify({ schemaVersion: 1, id: '7', username: '403', is_staff: true }))
    await cloud.login('403', 'password123')
    await cloud.openAdminSession()
    expect(open).not.toHaveBeenCalled()
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/auth/admin-session/'))).toBe(false)
  })

  it('does not open the admin browser when online verification fails', async () => {
    const { cloud, open, fetch } = service(true)
    fetch.mockImplementation(async url => {
      if (url.endsWith('/auth/token/')) return new Response('{"access":"access","refresh":"refresh"}')
      throw new Error('offline')
    })
    await cloud.login('403', 'password123')
    await cloud.openAdminSession()
    expect(open).not.toHaveBeenCalled()
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/auth/admin-session/'))).toBe(false)
  })
})
