from pathlib import Path
import shutil,json
root=Path(r'D:/课后勇者/BJTUrogue-8090')
backup=root/'output/ui-editorial-live/before'; backup.mkdir(parents=True,exist_ok=True)
paths=['ui/ArchiveUI.ts','ui/NotebookPanels.ts','scenes/MainMenuScene.ts','upgrade/UpgradePanel.ts','codex/CodexPanel.ts','profile/types.ts','profile/defaults.ts','profile/migrate.ts']
for p in paths:
 s=root/'client/src/domains/meta'/p; d=backup/p; d.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(s,d)
def edit(p,fn):
 p=root/p;p.write_text(fn(p.read_text(encoding='utf-8-sig')),encoding='utf-8')
base='client/src/domains/meta/'
edit(base+'profile/types.ts',lambda s:s.replace('PROFILE_SCHEMA_VERSION = 6','PROFILE_SCHEMA_VERSION = 7').replace('  encounteredEnemyKinds: string[]','  encounteredEnemyKinds: string[]\n  /** 已领取成就奖励；与金币在同一次存档更新中写入。 */\n  claimedAchievements: string[]'))
edit(base+'profile/defaults.ts',lambda s:s.replace('    encounteredEnemyKinds: [],','    encounteredEnemyKinds: [],\n    claimedAchievements: [],'))
edit(base+'profile/migrate.ts',lambda s:s.replace('  5: migrateV5ToV6,','  5: migrateV5ToV6,\n  6: (data) => ({ ...data, schemaVersion: 7, claimedAchievements: data.claimedAchievements ?? [] }),').replace('    encounteredEnemyKinds: [...new Set(idList(root.encounteredEnemyKinds, []))],','    encounteredEnemyKinds: [...new Set(idList(root.encounteredEnemyKinds, []))],\n    claimedAchievements: [...new Set(idList(root.claimedAchievements, []))],'))
edit(base+'codex/enemyEncounterQueue.test.ts',lambda s:s.replace("from: 5, to: 6", "from: 5, to: 7"))
config=[('first-step','初次出发','完成一次冒险结算','runs',1,30,'flag'),('first-win','初次胜利','通关一次校园梦境','wins',1,80,'medal'),('returning','再度启程','累计完成五次冒险','runs',5,60,'clock'),('explorer','深入梦境','最深抵达第三层','bestDepth',3,50,'book'),('companions','并肩同行','解锁三位冒险伙伴','characters',3,60,'star'),('observer','异界观察员','遇见五种不同怪物','encounters',5,50,'flask')]
(root/'client/public/config/achievements.json').write_text(json.dumps({'schemaVersion':1,'entries':[dict(zip(['id','name','description','metric','target','reward','icon'],x)) for x in config]},ensure_ascii=False,indent=2),encoding='utf-8')
d=root/'client/src/domains/meta/achievements';d.mkdir(exist_ok=True)
(d/'achievements.ts').write_text('''import type { ProfileData } from '../profile/types'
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
''',encoding='utf-8')
# Copy all original components, preserving the design package.
dest=root/'client/public/assets/ui/editorial/buttons';dest.mkdir(exist_ok=True)
for p in Path(r'D:/课后勇者/output/ui-masses-v2/buttons').glob('*.png'):shutil.copy2(p,dest/p.name)
(root/(base+'ui/editorialAssets.ts')).write_text('''import type Phaser from 'phaser'
export const EDITORIAL_BUTTONS = [
  ...['start', 'upgrade', 'back'].flatMap(name => ['normal', 'hover', 'pressed', 'disabled'].map(state => `${name}-${state}`)),
  ...['back', 'close', 'settings', 'achievements', 'handbook', 'shield', 'play'].map(name => `icon-${name}`),
]
export function preloadEditorial(scene: Phaser.Scene): void {
  for (const name of EDITORIAL_BUTTONS) {
    const key = `editorial-button-${name}`
    if (!scene.textures.exists(key)) scene.load.image(key, `${import.meta.env.BASE_URL}assets/ui/editorial/buttons/${name}.png`)
  }
  scene.load.json('achievements.json', `${import.meta.env.BASE_URL}config/achievements.json`)
}
''',encoding='utf-8')
edit(base+'scenes/MainMenuScene.ts',lambda s:s.replace("import Phaser from 'phaser'","import Phaser from 'phaser'\nimport { preloadEditorial } from '../ui/editorialAssets'\nimport { buildAchievementPanel } from '../achievements/AchievementPanel'").replace('  buildNotebookAchievements,\n','').replace('  preload(): void {','  preload(): void {\n    preloadEditorial(this)').replace('        buildNotebookAchievements(ui, this.store.profile)','        buildAchievementPanel(ui, this.store)').replace("          this.setDisplayMode(mode),\n        )","          this.setDisplayMode(mode),\n          () => this.run('help'),\n        )"))
