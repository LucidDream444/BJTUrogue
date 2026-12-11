import type { ProfileStorage } from '../profile/storage'
import { HttpError, type FetchLike, jsonRequest } from '../cloud/api'
import policy from '../platform/clientPolicy.json'

export interface QueuedScore {
  submissionId: string
  accountId: string | null
  apiBase: string
  payload: Record<string, unknown>
  createdAt: number
  status: 'pending' | 'failed' | 'guest'
  reason?: string
  attempts: number
  nextAt: number
}
const KEY = 'bjtu-rogue:scores:queue'
export class ScoreQueue {
  private running: Promise<void> | null = null
  constructor(private readonly storage: ProfileStorage, private readonly flush: () => Promise<void> = async () => {}, private readonly now = Date.now) {}
  read(): QueuedScore[] {
    const raw = this.storage.read(KEY)
    if (!raw) return []
    const data = JSON.parse(raw) as { schemaVersion: number; records: QueuedScore[] }
    if (data.schemaVersion !== 1 || !Array.isArray(data.records)) throw new Error('成绩队列无法读取，原数据已保留')
    return data.records
  }
  private async save(records: QueuedScore[]): Promise<void> {
    this.storage.write(KEY, JSON.stringify({ schemaVersion: 1, records }))
    await this.flush()
  }
  async clearLocalHistory(): Promise<void> {
    await this.save(this.read().filter((row) => row.status === 'pending'))
  }
  async enqueue(record: Omit<QueuedScore, 'status' | 'attempts' | 'nextAt' | 'createdAt'>): Promise<void> {
    const records = this.read()
    if (records.some((row) => row.submissionId === record.submissionId)) return
    if (records.length >= policy.scoreQueueCapacity) throw new Error('成绩待传队列已满，请在存档面板导出或处理记录后重试')
    records.push({ ...record, payload: structuredClone(record.payload), createdAt: this.now(), attempts: 0, nextAt: 0, status: record.accountId ? 'pending' : 'guest' })
    await this.save(records)
  }
  drain(accountId: string, token: string, apiBase: string, fetch: FetchLike, isCurrent: () => boolean): Promise<void> {
    if (this.running) return this.running
    this.running = this.process(accountId, token, apiBase, fetch, isCurrent).finally(() => { this.running = null })
    return this.running
  }
  private async process(accountId: string, token: string, apiBase: string, fetch: FetchLike, isCurrent: () => boolean): Promise<void> {
    await this.flush()
    const candidates = this.read().filter((row) => row.accountId === accountId && row.apiBase === apiBase && row.status === 'pending' && row.nextAt <= this.now()).slice(0, policy.queueBatchSize)
    for (const record of candidates) {
      if (!isCurrent()) break
      try {
        await jsonRequest(fetch, apiBase.replace(/\/?$/, '/') + 'leaderboard/submit/', { method: 'POST', token, body: record.payload })
        // Re-read to preserve records enqueued while awaiting the response.
        await this.save(this.read().filter((row) => row.submissionId !== record.submissionId))
      } catch (error) {
        const rows = this.read()
        const target = rows.find((row) => row.submissionId === record.submissionId)
        if (!target) continue
        target.attempts++
        const updateRequired = error instanceof HttpError && (error.body as { code?: string })?.code === 'client_update_required'
        if (error instanceof HttpError && [400, 403, 409, 413, 422].includes(error.status) && !updateRequired) target.status = 'failed'
        target.reason = error instanceof Error ? error.message : String(error)
        target.nextAt = this.now() + policy.retryDelayMs[Math.min(target.attempts, policy.retryDelayMs.length - 1)]
        await this.save(rows)
        if (!(error instanceof HttpError) || error.status === 401 || error.status === 429 || updateRequired) break
      }
    }
  }
}
