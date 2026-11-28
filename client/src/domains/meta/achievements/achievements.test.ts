import { describe, expect, it } from 'vitest'
import { createDefaultProfile } from '../profile/defaults'
import { migrateProfile } from '../profile/migrate'
import { achievementProgress, claimAchievement, type AchievementDef } from './achievements'
const def: AchievementDef = { id: 'first-step', name: '初次出发', description: '', metric: 'runs', target: 1, reward: 30, icon: 'flag' }
describe('成就奖励与存档', () => {
  it('未完成不能领取，完成后只发一次奖励', () => {
    const p = createDefaultProfile()
    expect(claimAchievement(p, def)).toBe(false)
    p.stats.runs = 2
    expect(achievementProgress(p, def)).toBe(1)
    expect(claimAchievement(p, def)).toBe(true)
    expect(claimAchievement(p, def)).toBe(false)
    expect(p.currency.coins).toBe(30)
    const loaded = migrateProfile(JSON.parse(JSON.stringify(p))).profile
    expect(claimAchievement(loaded, def)).toBe(false)
    expect(loaded.currency.coins).toBe(30)
  })
  it('旧档迁移保留余额与进度且不会自动发奖', () => {
    const old = { ...createDefaultProfile(), schemaVersion: 6, claimedAchievements: undefined, currency: { coins: 321 }, stats: { runs: 8, wins: 2, deaths: 6, bestDepth: 3 } }
    const result = migrateProfile(old)
    expect(result.outcome.status).toBe('migrated')
    expect(result.profile.claimedAchievements).toEqual([])
    expect(result.profile.currency.coins).toBe(321)
    expect(result.profile.stats).toEqual(old.stats)
  })
})
