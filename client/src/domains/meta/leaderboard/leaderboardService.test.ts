import { describe, expect, it } from 'vitest'
import type { FetchLike } from '../cloud/api'
import { parseLeaderboardConfig } from './leaderboardConfig'
import { fetchLeaderboard, submitRunScore } from './leaderboardService'

const config = parseLeaderboardConfig({
  schemaVersion: 1,
  topN: 50,
  score: {
    perCoin: 2,
    perClearedRoom: 20,
    timeBonusSeconds: 900,
    timeBonusPerSecond: 1,
    clearBonus: 500,
    difficultyMultiplier: { normal: 1 },
  },
})!

function response(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('排行榜客户端 transport', () => {
  it('提交剧情通关成绩：带 anon_id、幂等 submission_id 和算好的 score', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, init })
      return response({ ok: true })
    }
    await submitRunScore({
      snapshot: {
        runId: 'run-1',
        outcome: 'cleared',
        depth: 3,
        kills: 20,
        clearedRooms: 12,
        elapsedMs: 60_000,
        runCoinsSpent: 10,
      },
      mode: 'campaign',
      difficulty: 'normal',
      characterId: 'student',
      runCoinsEarned: 80,
      config,
      anonId: '00000000-0000-4000-8000-000000000001',
      clientVersion: 'test',
      fetchImpl,
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toContain('/api/leaderboard/submit/')
    const body = JSON.parse(String(calls[0]!.init!.body)) as Record<string, unknown>
    expect(body.anon_id).toBe('00000000-0000-4000-8000-000000000001')
    expect(body.mode).toBe('campaign')
    expect(body.score).toBe(1740)
    expect(String(body.submission_id)).toMatch(/^[0-9a-f-]{36}$/i)
  })

  it('BOSSRUSH 只按时间排名，score 固定为 0', async () => {
    let body: Record<string, unknown> = {}
    const fetchImpl: FetchLike = async (_url, init) => {
      body = JSON.parse(String(init!.body)) as Record<string, unknown>
      return response({ ok: true })
    }
    await submitRunScore({
      snapshot: {
        runId: 'run-2',
        outcome: 'cleared',
        depth: 8,
        kills: 60,
        clearedRooms: 8,
        elapsedMs: 123_000,
      },
      mode: 'bossrush',
      difficulty: 'normal',
      characterId: 'student',
      runCoinsEarned: 500,
      config,
      anonId: '00000000-0000-4000-8000-000000000002',
      fetchImpl,
    })
    expect(body.score).toBe(0)
    expect(body.elapsed_ms).toBe(123000)
  })

  it('查询榜单会带 mode/outcome/limit', async () => {
    const calls: string[] = []
    const fetchImpl: FetchLike = async (url) => {
      calls.push(String(url))
      return response([])
    }
    await fetchLeaderboard('bossrush', 20, fetchImpl)
    expect(calls[0]).toContain('mode=bossrush')
    expect(calls[0]).toContain('outcome=cleared')
    expect(calls[0]).toContain('limit=20')
  })
})
