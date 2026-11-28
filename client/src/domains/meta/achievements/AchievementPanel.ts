import { EDITORIAL_ART as E } from '@/core/assetManifest'
import type { ProfileStore } from '../profile/ProfileStore'
import { ArchiveUI } from '../ui/ArchiveUI'
import { ARCHIVE_THEME as A } from '../ui/theme'
import { achievementProgress, claimAchievement, type AchievementDef } from './achievements'

/** Live progress and one-time rewards share the main profile transaction. */
export function buildAchievementPanel(ui: ArchiveUI, store: ProfileStore): void {
  const defs: AchievementDef[] = ui.scene.cache.json.get('achievements.json')?.entries ?? []
  const start = ui.root.list.length
  let filter = '全部', selected = defs[0]?.id, notice = ''
  const icons: Record<string, string> = {
    flag: E.flagIcon,
    medal: E.medalIcon,
    clock: E.clockIcon,
    book: E.bookIcon,
    star: E.starIcon,
    flask: E.flaskIcon,
  }

  const render = (): void => {
    ui.root.list.slice(start).forEach(obj => obj.destroy())
    const profile = store.profile
    const completed = (def: AchievementDef): boolean => achievementProgress(profile, def) >= def.target
    const entries = defs.filter(def => filter === '全部' || (filter === '已完成' ? completed(def) : !completed(def)))
    if (!entries.some(def => def.id === selected)) selected = entries[0]?.id

    ui.label(90, 322, '每一步，都有回响', 25, A.paper, undefined, true)
    ui.label(92, 361, 'ACHIEVEMENT COLLECTION', 16, A.muted)
    ui.label(90, 404, String(defs.filter(completed).length).padStart(2, '0'), 92, A.energy, undefined, true)
    ui.label(222, 460, `/ ${String(defs.length).padStart(2, '0')}`, 32, A.muted)
    ui.rule(92, 520, 260)
    ui.label(92, 544, `已领取  ${profile.claimedAchievements.filter(id => defs.some(d => d.id === id)).length} 项\n持有金币  ${profile.currency.coins}`, 23, A.muted)
    ui.art('campus-tower', 212, 715, 290, 255).setAlpha(.65)
    ui.ticket(240, 771, '课后勇者 · 留念', 'EVERY STEP COUNTS', -12, 225)

    ;['全部', '已完成', '未完成'].forEach((name, i) =>
      ui.button(467 + i * 164, 309, 150, 44, name, () => {
        filter = name
        render()
      }, name === filter),
    )

    entries.forEach((def, i) => {
      const x = 390 + (i % 2) * 228
      const y = 347 + Math.floor(i / 2) * 150
      ui.panel(x, y, 208, 136, selected === def.id ? .9 : .62)
      if (selected === def.id)
        ui.add(ui.scene.add.rectangle(x + 104, y + 68, 208, 136).setFillStyle(A.cobalt, 0.06).setStrokeStyle(2, A.cobalt))
      ui.image(icons[def.icon] ?? E.starIcon, x + 104, y + 38, 48, 48).setBlendMode(2)
      ui.label(x + 104, y + 80, def.name, 24, A.paper, undefined, true).setOrigin(0.5)
      ui.label(x + 104, y + 113, profile.claimedAchievements.includes(def.id) ? '已领取' : `${achievementProgress(profile, def)} / ${def.target}`, 18, A.muted).setOrigin(0.5)
      ui.add(ui.scene.add.rectangle(x + 104, y + 68, 208, 136, A.page, 0.001).setInteractive({ useHandCursor: true }))
        .on('pointerup', () => {
          selected = def.id
          notice = ''
          render()
        })
    })

    if (!entries.length) ui.label(450, 470, '这个分类还没有记录', 26, A.muted)

    const def = entries.find(d => d.id === selected)
    if (def) {
      const progress = Math.min(1, Math.max(0, achievementProgress(profile, def) / Math.max(1, def.target)))
      const claimed = profile.claimedAchievements.includes(def.id)
      const detailX = 970
      const detailY = 322
      const detailW = 560
      const detailH = 466

      // 详情卡把圆形徽章收进一个明确的版块，避免大圆盘压住标题和奖励信息。
      ui.panel(detailX, detailY, detailW, detailH, .78)
      ui.label(detailX + 28, detailY + 24, 'SELECTED ACHIEVEMENT', 13, A.muted).setLetterSpacing(2)
      ui.rule(detailX + 28, detailY + 55, detailW - 56)

      drawProgressBadge(ui, detailX + 114, detailY + 190, 86, progress, claimed)
      ui.image(icons[def.icon] ?? E.medalIcon, detailX + 114, detailY + 190, 62, 62).setTintFill(A.cobalt)
      ui.label(detailX + 114, detailY + 305, `${Math.round(progress * 100)}%`, 28, A.energy, undefined, true).setOrigin(.5)
      ui.label(detailX + 114, detailY + 337, '完成度', 14, A.muted).setOrigin(.5)

      const copyX = detailX + 230
      ui.label(copyX, detailY + 85, def.name, 34, A.energy, undefined, true)
      ui.label(copyX, detailY + 139, def.description, 19, A.muted, 286)
      ui.rule(copyX, detailY + 214, 286)
      ui.label(copyX, detailY + 235, '当前进度', 15, A.muted)
      ui.label(copyX + 286, detailY + 230, `${achievementProgress(profile, def)} / ${def.target}`, 21, A.paper, undefined, true).setOrigin(1, 0)
      drawProgressBar(ui, copyX, detailY + 274, 286, progress)
      ui.label(copyX, detailY + 310, `奖励  ${def.reward} 金币`, 18, A.paper)

      ui.button(detailX + detailW / 2, detailY + detailH - 45, 338, 54,
        claimed ? '已领取奖励' : completed(def) ? '领取奖励' : '尚未完成',
        () => {
          let claimedNow = false
          const saved = store.update(draft => { claimedNow = claimAchievement(draft, def) })
          notice = claimedNow ? saved ? `已领取 ${def.reward} 金币` : '已领取，但保存失败，请重试保存' : '奖励已经领取'
          render()
        },
        true,
        claimed || !completed(def),
      )
    }

    ui.label(92, 814, notice || '完成冒险后更新记录 · 奖励仅可领取一次', 18, notice.includes('失败') ? A.warning : A.muted)
  }

  render()
}

function drawProgressBadge(ui: ArchiveUI, x: number, y: number, radius: number, progress: number, claimed: boolean): void {
  const g = ui.add(ui.scene.add.graphics())
  const color = claimed ? 0x327a68 : A.cobalt
  g.fillStyle(A.codex.panel, .92).fillCircle(x, y, radius + 8)
  g.lineStyle(1, A.brass, .75).strokeCircle(x, y, radius + 8)
  g.lineStyle(2, A.codex.lineSoft, .45).strokeCircle(x, y, radius)
  g.lineStyle(7, A.codex.lineSoft, .38).beginPath().arc(x, y, radius - 7, -Math.PI / 2, Math.PI * 1.5).strokePath()
  if (progress > 0) {
    g.lineStyle(7, color, .95).beginPath().arc(x, y, radius - 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress).strokePath()
  }
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6 - Math.PI / 2
    const outer = radius + 16
    const inner = radius + (i % 3 === 0 ? 7 : 11)
    g.lineStyle(i % 3 === 0 ? 1.5 : .7, A.cobalt, i % 3 === 0 ? .7 : .35)
      .lineBetween(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner, x + Math.cos(angle) * outer, y + Math.sin(angle) * outer)
  }
}

function drawProgressBar(ui: ArchiveUI, x: number, y: number, width: number, progress: number): void {
  const g = ui.add(ui.scene.add.graphics())
  g.fillStyle(A.codex.lineSoft, .3).fillRoundedRect(x, y, width, 8, 4)
  if (progress > 0) g.fillStyle(A.cobalt, .92).fillRoundedRect(x, y, width * progress, 8, 4)
  g.lineStyle(1, A.brass, .6).strokeRoundedRect(x, y, width, 8, 4)
}



