import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseLeaderboardConfig } from './leaderboardConfig'
import { scoreForRun } from './score'

const raw = JSON.parse(
  readFileSync(new URL('../../../../public/config/leaderboard.json', import.meta.url), 'utf8'),
) as unknown

describe('排行榜配置与得分公式', () => {
  it('真实配置能解析', () => {
    const config = parseLeaderboardConfig(raw)
    expect(config).not.toBeNull()
    expect(config!.score.perCoin).toBe(2)
    expect(config!.score.perClearedRoom).toBe(20)
  })

  it('非法配置返回 null，不抛异常', () => {
    expect(parseLeaderboardConfig(null)).toBeNull()
    expect(parseLeaderboardConfig({ schemaVersion: 1 })).toBeNull()
    expect(parseLeaderboardConfig({ ...raw as object, schemaVersion: 2 })).toBeNull()
  })

  it('剧情通关按金币 + 清房 + 时间奖励 + 通关奖励计算', () => {
    const config = parseLeaderboardConfig(raw)!
    expect(
      scoreForRun(config, {
        outcome: 'cleared',
        difficulty: 'normal',
        runCoinsEarned: 80,
        clearedRooms: 12,
        elapsedMs: 60_000,
      }),
    ).toBe(1740)
  })

  it('未通关不计分；难度系数生效', () => {
    const config = parseLeaderboardConfig(raw)!
    const base = {
      outcome: 'cleared' as const,
      difficulty: 'normal',
      runCoinsEarned: 80,
      clearedRooms: 12,
      elapsedMs: 60_000,
    }
    expect(scoreForRun(config, { ...base, outcome: 'dead' })).toBe(0)
    expect(scoreForRun(config, { ...base, difficulty: 'hard' })).toBe(
      Math.round(1740 * 1.3),
    )
  })
})
