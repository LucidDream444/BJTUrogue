/** 排行榜分数权重（`public/config/leaderboard.json`）。数值全部走配置，不写死在代码里。 */
export interface LeaderboardConfig {
  schemaVersion: 1
  topN: number
  score: {
    perCoin: number
    perClearedRoom: number
    /** 通关时间快于这个秒数才有时间奖励；超过只给 0，不扣分。 */
    timeBonusSeconds: number
    timeBonusPerSecond: number
    clearBonus: number
    difficultyMultiplier: Record<string, number>
  }
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

/** 解析失败返回 `null`：排行榜是附加功能，配置坏了不能让游戏打不开。 */
export function parseLeaderboardConfig(raw: unknown): LeaderboardConfig | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const root = raw as Record<string, unknown>
  if (root.schemaVersion !== 1) return null
  const topN = num(root.topN)
  const score = root.score
  if (topN === null || !Number.isInteger(topN) || topN < 1 || topN > 100) return null
  if (typeof score !== 'object' || score === null || Array.isArray(score)) return null
  const s = score as Record<string, unknown>
  const perCoin = num(s.perCoin)
  const perClearedRoom = num(s.perClearedRoom)
  const timeBonusSeconds = num(s.timeBonusSeconds)
  const timeBonusPerSecond = num(s.timeBonusPerSecond)
  const clearBonus = num(s.clearBonus)
  if (
    perCoin === null ||
    perClearedRoom === null ||
    timeBonusSeconds === null ||
    timeBonusPerSecond === null ||
    clearBonus === null
  )
    return null
  const rawMultiplier = s.difficultyMultiplier
  if (typeof rawMultiplier !== 'object' || rawMultiplier === null || Array.isArray(rawMultiplier))
    return null
  const difficultyMultiplier: Record<string, number> = {}
  for (const [key, value] of Object.entries(rawMultiplier as Record<string, unknown>)) {
    const multiplier = num(value)
    if (!key || multiplier === null) return null
    difficultyMultiplier[key] = multiplier
  }
  return {
    schemaVersion: 1,
    topN,
    score: {
      perCoin,
      perClearedRoom,
      timeBonusSeconds,
      timeBonusPerSecond,
      clearBonus,
      difficultyMultiplier,
    },
  }
}
