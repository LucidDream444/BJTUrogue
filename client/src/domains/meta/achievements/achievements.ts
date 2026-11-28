import type { ProfileData } from '../profile/types'
export interface AchievementDef {
  id: string; name: string; description: string
  metric: 'runs' | 'wins' | 'bestDepth' | 'characters' | 'encounters'
  target: number; reward: number; icon: string
}
export function achievementProgress(profile: ProfileData, def: AchievementDef): number {
  const value = def.metric === 'characters' ? new Set(profile.unlocks.characters).size
    : def.metric === 'encounters' ? new Set(profile.encounteredEnemyKinds).size : profile.stats[def.metric]
  return Math.min(def.target, Math.max(0, value))
}
export function claimAchievement(profile: ProfileData, def: AchievementDef): boolean {
  if (profile.claimedAchievements.includes(def.id) || achievementProgress(profile, def) < def.target) return false
  profile.claimedAchievements.push(def.id)
  profile.currency.coins += def.reward
  return true
}
