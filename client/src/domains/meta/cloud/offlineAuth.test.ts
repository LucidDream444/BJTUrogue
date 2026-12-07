import { describe, expect, it } from 'vitest'
import { AuthSession } from './auth'
import { jsonRequest, NetworkError } from './api'
import { MemoryProfileStorage } from '../profile/storage'

describe('offline credentials', () => {
  const tokens = { access: 'access', refresh: 'refresh' }
  it.each([0, 500, 503])('keeps tokens on network/temporary failure %s', async (status) => {
    const storage = new MemoryProfileStorage({ 'bjtu-rogue:auth:tokens': JSON.stringify(tokens) })
    const auth = new AuthSession(async () => { if (!status) throw new Error('offline'); return new Response('{}', { status }) }, storage)
    expect(await auth.refresh()).toBe(false)
    expect(auth.accessToken).toBe('access')
    expect(auth.connectionState).toBe('offline')
    expect(storage.read('bjtu-rogue:auth:tokens')).not.toBeNull()
  })
  it('pauses protected writes only on explicit credential rejection', async () => {
    const storage = new MemoryProfileStorage({ 'bjtu-rogue:auth:tokens': JSON.stringify(tokens) })
    const auth = new AuthSession(async () => new Response('{}', { status: 401 }), storage)
    expect(await auth.refresh()).toBe(false)
    expect(auth.connectionState).toBe('reauth-required')
    expect(auth.accessToken).toBeNull()
  })
  it('bounds even a fetch implementation that never resolves', async () => {
    await expect(jsonRequest(async () => new Promise<Response>(() => {}), '/api/', { method: 'GET', timeoutMs: 5 })).rejects.toBeInstanceOf(NetworkError)
  })
  it('ignores a refresh response after logout instead of resurrecting credentials', async () => {
    const storage = new MemoryProfileStorage({ 'bjtu-rogue:auth:tokens': JSON.stringify(tokens) })
    let finish: ((response: Response) => void) | undefined
    const auth = new AuthSession(() => new Promise(resolve => { finish = resolve }), storage)
    const pending = auth.refresh()
    auth.logout()
    finish?.(new Response('{"access":"old-account"}'))
    expect(await pending).toBe(false)
    expect(auth.accessToken).toBeNull()
  })
})
