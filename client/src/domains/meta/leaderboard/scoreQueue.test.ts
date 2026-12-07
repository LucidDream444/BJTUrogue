import { describe, it, expect } from 'vitest'
import { ScoreQueue } from './scoreQueue'
import { MemoryProfileStorage } from '../profile/storage'

const record = (id: string, accountId: string | null = 'A') => ({ submissionId: id, accountId, apiBase: 'https://api.example/api/', payload: { submission_id: id, score: 12 } })
describe('persistent score queue', () => {
  it('retries the same ID/body after lost response and restart, only as its owner', async () => {
    const storage = new MemoryProfileStorage()
    const first = new ScoreQueue(storage, async () => {}, () => 100)
    await first.enqueue(record('same'))
    await first.enqueue(record('other', 'B'))
    await first.enqueue(record('guest', null))
    const sent: string[] = []
    await first.drain('A', 'token-a', 'https://api.example/api/', async (_url, init) => { sent.push(String(init?.body)); throw new Error('lost response') }, () => true)
    const reopened = new ScoreQueue(storage, async () => {}, () => 999999)
    await reopened.drain('B', 'token-b', 'https://api.example/api/', async () => new Response('{}'), () => true)
    expect(reopened.read().map((row) => row.submissionId)).toEqual(['same', 'guest'])
    await reopened.drain('A', 'token-a', 'https://api.example/api/', async (_url, init) => { sent.push(String(init?.body)); return new Response('{}') }, () => true)
    expect(sent[0]).toBe(sent[1])
    expect(reopened.read().map((row) => row.status)).toEqual(['guest'])
  })
  it('keeps permanent rejection reasons and does not send before disk confirmation', async () => {
    const storage = new MemoryProfileStorage()
    const queue = new ScoreQueue(storage)
    await queue.enqueue(record('bad'))
    await queue.drain('A', 'token', 'https://api.example/api/', async () => new Response('{"detail":"invalid score"}', { status: 400 }), () => true)
    expect(queue.read()[0].status).toBe('failed')
    expect(queue.read()[0].reason).toBe('invalid score')
    const blocked = new ScoreQueue(storage, async () => { throw new Error('disk full') })
    let sent = false
    await expect(blocked.drain('A', 'token', 'https://api.example/api/', async () => { sent = true; return new Response('{}') }, () => true)).rejects.toThrow('disk full')
    expect(sent).toBe(false)
  })
  it('signals full capacity without dropping any previous record', async () => {
    const storage = new MemoryProfileStorage()
    const queue = new ScoreQueue(storage)
    for (let index = 0; index < 200; index++) await queue.enqueue(record(String(index), null))
    await expect(queue.enqueue(record('overflow'))).rejects.toThrow('队列已满')
    expect(queue.read()).toHaveLength(200)
    expect(queue.read()[0].submissionId).toBe('0')
  })
})
