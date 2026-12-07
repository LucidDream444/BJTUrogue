import { describe, it, expect } from 'vitest'
import { CloudSyncCoordinator } from './coordinator'
import { CloudSyncMetaStore } from './metadata'
import { ProfileStore } from '../profile/ProfileStore'
import { MemoryProfileStorage } from '../profile/storage'
import { createDefaultProfile } from '../profile/defaults'
import type { CloudLoadResponse } from './types'

describe('in-flight account isolation', () => {
  it('never applies an old account download after switching accounts', async () => {
    const storage = new MemoryProfileStorage()
    const store = new ProfileStore({ storage }); store.load()
    let current = true
    let release: ((response: CloudLoadResponse) => void) | undefined
    const sync = new CloudSyncCoordinator({ accountKey: 'A', store, metaStore: new CloudSyncMetaStore(storage, 'A'),
      isCurrent: () => current,
      transport: { load: () => new Promise(resolve => { release = resolve }), upload: async () => { throw new Error('unexpected') } },
    })
    const pending = sync.sync()
    await Promise.resolve()
    current = false
    store.switchAccount('B')
    const remote = createDefaultProfile(); remote.currency.coins = 999; remote.revision = 3
    release?.({ kind: 'found', save: { payload: remote, schemaVersion: 8, revision: 3, updatedAt: null } })
    expect((await pending).kind).toBe('offline')
    expect(store.profile.currency.coins).toBe(0)
    expect(new CloudSyncMetaStore(storage, 'A').load()).toBeNull()
  })
  it('does not contact cloud until the durable write completes', async () => {
    const storage = new MemoryProfileStorage(), store = new ProfileStore({ storage }); store.load()
    let loaded = false
    const sync = new CloudSyncCoordinator({ accountKey: 'A', store, metaStore: new CloudSyncMetaStore(storage, 'A'),
      flush: async () => { throw new Error('disk failed') },
      transport: { load: async () => { loaded = true; return { kind: 'empty' } }, upload: async () => { throw new Error('unexpected') } },
    })
    expect((await sync.sync()).kind).toBe('offline')
    expect(loaded).toBe(false)
  })
})
