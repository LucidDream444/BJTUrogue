import type { StorageLike } from '../profile/storage'

export interface AppSnapshot {
  schemaVersion: 1
  entries: Record<string, string>
}

export interface NativeBridge {
  load(): Promise<{ snapshot: string | null; recovered?: boolean }>
  save(snapshot: string): Promise<void>
  openExternal(url: string): Promise<void>
  /** Electron：在应用内子窗口打开管理员看板；没有实现时退回系统浏览器。 */
  openAdminWindow?(url: string): Promise<void>
  exportFile?(name: string, data: string): Promise<void>
}

export function parseSnapshot(raw: string | null): AppSnapshot {
  if (raw === null) return { schemaVersion: 1, entries: {} }
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object') throw new Error('Invalid application snapshot')
  const snapshot = value as AppSnapshot
  if (snapshot.schemaVersion !== 1 || !snapshot.entries || typeof snapshot.entries !== 'object' || Array.isArray(snapshot.entries)) {
    throw new Error('Unsupported application snapshot; original data has been preserved')
  }
  for (const [key, entry] of Object.entries(snapshot.entries)) {
    if (!key.startsWith('bjtu-rogue:') || typeof entry !== 'string') throw new Error('Invalid application data')
  }
  return snapshot
}

/** Synchronous game-facing snapshot, serial asynchronous durable commits. */
export class DurableStorage implements StorageLike {
  private readonly entries: Record<string, string>
  private revision = 0
  private confirmed = 0
  private running: Promise<void> | null = null
  private failure: Error | null = null
  private readonly listeners = new Set<() => void>()
  recovered: boolean

  constructor(private readonly bridge: NativeBridge, snapshot: AppSnapshot, recovered = false) {
    this.entries = Object.assign(Object.create(null) as Record<string, string>, snapshot.entries)
    this.recovered = recovered
  }

  get status(): 'pending' | 'confirmed' | 'failed' {
    return this.failure ? 'failed' : this.confirmed === this.revision ? 'confirmed' : 'pending'
  }

  get lastError(): string | null { return this.failure?.message ?? null }
  getItem(key: string): string | null { return this.entries[key] ?? null }
  setItem(key: string, value: string): void {
    if (!key.startsWith('bjtu-rogue:')) throw new Error('Invalid storage key')
    this.entries[key] = value
    this.changed()
  }
  removeItem(key: string): void { delete this.entries[key]; this.changed() }
  keys(): string[] { return Object.keys(this.entries) }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  private notify(): void { for (const listener of this.listeners) listener() }
  private changed(): void {
    this.revision++
    this.failure = null
    this.notify()
    queueMicrotask(() => { void this.flush().catch(() => { /* Exposed through status, never a false success. */ }) })
  }
  async flush(): Promise<void> {
    if (this.running) { await this.running; if (this.confirmed !== this.revision) return this.flush(); return }
    if (this.confirmed === this.revision) return
    this.running = (async () => {
      while (this.confirmed < this.revision) {
        const committing = this.revision
        const snapshot = JSON.stringify({ schemaVersion: 1, entries: this.entries })
        await this.bridge.save(snapshot)
        this.confirmed = committing
      }
      this.failure = null
    })()
    try { await this.running } catch (error) {
      this.failure = error instanceof Error ? error : new Error(String(error))
      throw this.failure
    } finally { this.running = null; this.notify() }
  }
}
