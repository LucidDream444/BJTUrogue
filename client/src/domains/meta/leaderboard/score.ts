import type { LeaderboardConfig } from './leaderboardConfig'

export interface ScoreRunInput {
  outcome: 'cleared' | 'dead' | 'quit'
  difficulty: string
  runCoinsEarned: number
  clearedRooms: number
  elapsedMs: number
}

/**
 * 剧情模式得分：局内金币 + 清房数 + 通关时间奖励，再乘难度系数。
 *
 * 只有 `cleared` 计入榜单；BOSSRUSH 按耗时排名，不走这个公式。
 * 所有权重来自 `leaderboard.json`，改平衡不需要改代码。
 */
export function scoreForRun(config: LeaderboardConfig, input: ScoreRunInput): number {
  if (input.outcome !== 'cleared') return 0
  const s = config.score
  const seconds = Math.max(0, input.elapsedMs) / 1000
  const timeBonus = Math.max(0, s.timeBonusSeconds - seconds) * s.timeBonusPerSecond
  const raw =
    Math.max(0, input.runCoinsEarned) * s.perCoin +
    Math.max(0, input.clearedRooms) * s.perClearedRoom +
    timeBonus +
    s.clearBonus
  const multiplier = s.difficultyMultiplier[input.difficulty] ?? 1
  return Math.max(0, Math.round(raw * multiplier))
}
