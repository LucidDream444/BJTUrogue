import { describe, expect, it } from 'vitest'
import { DurableStorage, parseSnapshot } from './durableStorage'

describe('durable application storage', () => {
  it('never confirms or uploads a failed write and permits explicit retry', async () => {
    let failed = true
    const storage = new DurableStorage({
      load: async () => ({ snapshot: null }), openExternal: async () => {},
      save: async () => { if (failed) throw new Error('disk full') },
    }, parseSnapshot(null))
    storage.setItem('bjtu-rogue:profile', 'progress')
    await expect(storage.flush()).rejects.toThrow('disk full')
    expect(storage.status).toBe('failed')
    expect(storage.getItem('bjtu-rogue:profile')).toBe('progress')
    failed = false
    await storage.flush()
    expect(storage.status).toBe('confirmed')
  })

  it('serializes writes and commits later mutations before flush resolves', async () => {
    const writes: string[] = []
    let release: (() => void) | undefined
    const storage = new DurableStorage({
      load: async () => ({ snapshot: null }), openExternal: async () => {},
      save: async (raw) => { writes.push(raw); if (writes.length === 1) await new Promise<void>((resolve) => { release = resolve }) },
    }, parseSnapshot(null))
    storage.setItem('bjtu-rogue:profile:account:A', 'A')
    const flush = storage.flush()
    storage.setItem('bjtu-rogue:profile:account:B', 'B')
    expect(storage.status).toBe('pending')
    release?.()
    await flush
    expect(storage.status).toBe('confirmed')
    expect(parseSnapshot(writes.at(-1) ?? null).entries).toEqual({
      'bjtu-rogue:profile:account:A': 'A', 'bjtu-rogue:profile:account:B': 'B',
    })
  })

  it('rejects corrupt and future snapshots without silently producing empty data', () => {
    expect(() => parseSnapshot('{')).toThrow()
    expect(() => parseSnapshot('{"schemaVersion":2,"entries":{}}')).toThrow()
    expect(() => parseSnapshot('{"schemaVersion":1,"entries":{"outside":"data"}}')).toThrow()
  })
})
