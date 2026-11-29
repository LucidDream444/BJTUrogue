import { apiUrl, jsonRequest, type FetchLike } from '../cloud/api'
import { getOrCreateAnonId, randomUuid } from '../net/anonId'
import { clientVersion } from '../net/clientVersion'
import type { LeaderboardConfig } from './leaderboardConfig'
import { scoreForRun } from './score'

export type LeaderboardMode = 'campaign' | 'bossrush'

export interface LeaderboardSnapshot {
  runId: string
  outcome: 'cleared' | 'dead' | 'quit'
  depth: number
  kills: number
  clearedRooms: number
  elapsedMs: number
  runCoinsSpent?: number
}

export interface SubmitRunScoreInput {
  snapshot: LeaderboardSnapshot
  mode: LeaderboardMode
  difficulty: string
  characterId: string
  runCoinsEarned: number
  config: LeaderboardConfig
  anonId?: string
  clientVersion?: string
  fetchImpl?: FetchLike
}

export interface LeaderboardRow {
  rank: number | null
  player_name: string
  mode: string
  outcome: string
  character_id: string
  difficulty: string
  depth: number
  kills: number
  cleared_rooms: number
  elapsed_ms: number
  run_coins_earned: number
  score: number
  created_at: string
}

const DEFAULT_FETCH: FetchLike = (input, init) => fetch(input, init)

/** 提交一局成绩。调用方必须 fire-and-forget，不能 await 进游戏循环。 */
export async function submitRunScore(input: SubmitRunScoreInput): Promise<void> {
  const snapshot = input.snapshot
  const fetchImpl = input.fetchImpl ?? DEFAULT_FETCH
  const body = {
    anon_id: input.anonId ?? getOrCreateAnonId(),
    submission_id: randomUuid(),
    run_id: snapshot.runId,
    mode: input.mode,
    outcome: snapshot.outcome,
    character_id: input.characterId,
    difficulty: input.difficulty,
    depth: Math.max(0, Math.round(snapshot.depth)),
    kills: Math.max(0, Math.round(snapshot.kills)),
    cleared_rooms: Math.max(0, Math.round(snapshot.clearedRooms)),
    elapsed_ms: Math.max(0, Math.round(snapshot.elapsedMs)),
    run_coins_earned: Math.max(0, Math.round(input.runCoinsEarned)),
    run_coins_spent: Math.max(0, Math.round(snapshot.runCoinsSpent ?? 0)),
    score:
      input.mode === 'campaign'
        ? scoreForRun(input.config, {
            outcome: snapshot.outcome,
            difficulty: input.difficulty,
            runCoinsEarned: input.runCoinsEarned,
            clearedRooms: snapshot.clearedRooms,
            elapsedMs: snapshot.elapsedMs,
          })
        : 0,
    client_version: input.clientVersion ?? clientVersion(),
  }
  await jsonRequest(fetchImpl, apiUrl('leaderboard/submit/'), {
    method: 'POST',
    body,
  })
}

/** 拉排行榜；`mode=bossrush` 按通关耗时，`mode=campaign` 按得分。 */
export async function fetchLeaderboard(
  mode: LeaderboardMode,
  limit = 50,
  fetchImpl: FetchLike = DEFAULT_FETCH,
): Promise<LeaderboardRow[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.round(limit)))
  const url = apiUrl(
    `leaderboard/?mode=${encodeURIComponent(mode)}&outcome=cleared&limit=${safeLimit}`,
  )
  return jsonRequest<LeaderboardRow[]>(fetchImpl, url, { method: 'GET' })
}
