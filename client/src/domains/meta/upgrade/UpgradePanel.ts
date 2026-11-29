import { ARCHIVE_ART, CAMPUS_MENU_ART } from '@/core/assetManifest'
import { CHARACTERS, characterById } from '../catalog'
import type { MetaConfig, CharacterSkillLevelDef, CharacterSkillKind } from '../metaConfig'
import type { ProfileStore } from '../profile/ProfileStore'
import {
  buySkillUpgrade,
  isUnlocked,
  nextSkillRankIndex,
  skillLevelOf,
  skillUpgradeCost,
  unlock,
} from '../progress/progress'
import { ArchiveUI } from '../ui/ArchiveUI'
import { ARCHIVE_THEME as A } from '../ui/theme'

/** Four real permanent skill ranks arranged around a live celestial diagram. */
export function buildUpgradePanel(
  ui: ArchiveUI, store: ProfileStore, meta: MetaConfig | null,
  selectedCharacterId: string, onSelectCharacter: (id: string) => void,
  onChanged: (notice: string) => void,
): void {
  if (!meta || !meta.characters[selectedCharacterId]) {
    ui.label(90, 350, '成长配置暂不可用，请返回校园重试。', 24, A.warning)
    return
  }
  const character = meta.characters[selectedCharacterId]!, profile = store.profile
  const unlocked = isUnlocked(profile, selectedCharacterId)
  const level = skillLevelOf(profile, meta, selectedCharacterId)
  const cost = skillUpgradeCost(profile, meta, selectedCharacterId), skill = character.skill
  const nextRank = nextSkillRankIndex(profile, meta, selectedCharacterId)
  let preview = nextRank ?? Math.max(0, level - 1)
  const start = ui.root.list.length
  const render = (): void => {
    ui.root.list.slice(start).forEach(obj => obj.destroy())
    ui.art('companions', 235, 753, 310, 164).setAlpha(.66)
    ui.label(92, 303, '冒险伙伴 / CHARACTER', 15, A.muted).setLetterSpacing(2)
    CHARACTERS.forEach((c, i) => {
      if (!meta.characters[c.id]) return
      const y = 354 + i * 68, selected = c.id === selectedCharacterId, available = isUnlocked(profile, c.id)
      const characterLevel = skillLevelOf(profile, meta, c.id)
      ui.panel(88, y - 30, 275, 59, .45)
      if (selected) ui.add(ui.scene.add.rectangle(225, y - 1, 275, 59, A.cobalt, .09).setStrokeStyle(2, A.cobalt))
      const key = CAMPUS_MENU_ART.characterCards[c.id as keyof typeof CAMPUS_MENU_ART.characterCards]
      if (key) ui.portrait(key, 124, y, 48).setAlpha(available ? 1 : .4)
      ui.label(164, y - 25, c.name, 24, A.paper, undefined, true)
      ui.label(
        164,
        y + 8,
        available ? `已解锁 · Lv.${characterLevel}/4` : `${meta.characters[c.id]!.unlockCost} 金币解锁`,
        13,
        A.muted,
      )
      ui.add(ui.scene.add.rectangle(225, y, 275, 59, A.page, .001).setInteractive({ useHandCursor: true })).setName(`character:${c.id}`)
        .on('pointerup', () => { if (!selected) { onSelectCharacter(c.id); onChanged('') } })
    })

    ui.dial(765, 480, 230, true)
    const key = CAMPUS_MENU_ART.characterCards[selectedCharacterId as keyof typeof CAMPUS_MENU_ART.characterCards]
    if (key) ui.portrait(key, 765, 471, 154)
    ui.label(765, 566, characterById(selectedCharacterId)?.name ?? '', 28, A.white, undefined, true).setOrigin(.5)
    ui.label(
      765,
      604,
      unlocked ? `当前等级  Lv.${level} / ${skill.levels.length}` : '角色尚未解锁',
      21,
      unlocked ? A.energy : A.warning,
      undefined,
      true,
    ).setOrigin(.5)
    const icons = [ARCHIVE_ART.crystal, ARCHIVE_ART.book, ARCHIVE_ART.paper, ARCHIVE_ART.stone]
    skill.levels.forEach((_rank, i) => {
      const angle = -Math.PI / 2 + i * Math.PI / 2
      const x = 765 + Math.cos(angle) * 174, y = 480 + Math.sin(angle) * 174
      const chosen = preview === i
      const mastered = unlocked && i < level
      const currentRank = unlocked && i === level - 1
      const upgradeRank = i === nextRank
      const g = ui.add(ui.scene.add.graphics())
      g.lineStyle(3, A.light, .8).lineBetween(765 + Math.cos(angle) * 83, 480 + Math.sin(angle) * 83, x, y)
      g.fillStyle(chosen ? A.coral : A.page).fillCircle(x, y, 42)
      g.fillStyle(currentRank ? A.cobalt : upgradeRank ? 0x596b96 : mastered ? 0x455f88 : 0x3b4152).fillCircle(x, y, 34)
      ui.image(icons[i]!, x, y - 3, 35, 35).setTintFill(0xffffff).setAlpha(currentRank || upgradeRank ? 1 : mastered ? .72 : .35)
      ui.add(ui.scene.add.circle(x, y, 44, A.page, .001).setInteractive({ useHandCursor: true })).setName(`rank:${i}`)
        .on('pointerup', () => { preview = i; render() })
    })
    ui.label(765, 794, `${character.passive.name} · ${character.passive.description}`, 16, A.muted, 590).setOrigin(.5)
    const inspected = skill.levels[preview]!
    ui.label(1110, 295, `永久技能 · 当前 Lv.${level} / ${skill.levels.length}`, 14, A.energy).setLetterSpacing(1)
    ui.label(1110, 331, skill.name, 32, A.paper, undefined, true)
    const previewLabel = !unlocked
      ? preview === 0 ? '解锁获得' : '解锁后预览'
      : preview < level - 1
        ? '已掌握'
        : preview === level - 1
          ? '当前阶'
          : preview === nextRank
            ? '下一阶预览'
            : '未来阶预览'
    ui.label(1110, 380, `${String(preview + 1).padStart(2, '0')}  ${inspected.name}  ·  ${previewLabel}`, 23, A.energy, undefined, true)
    ui.rule(1110, 420, 350)
    ui.label(1110, 440, inspected.description, 17, A.muted, 350)
    const current = level ? skill.levels[level - 1] : undefined
    const rows = comparisonRows(skill.kind, current, inspected)
    const rowGap = rows.length > 3 ? 28 : 41
    const firstRowY = rows.length > 3 ? 500 : 535
    ui.label(1280, firstRowY - 22, '当前', 13, A.muted).setOrigin(.5, 0)
    ui.label(1460, firstRowY - 22, '查看', 13, A.muted).setOrigin(1, 0)
    rows.forEach((row, i) => {
      const y = firstRowY + i * rowGap
      ui.label(1110, y, row.label, 16, A.muted)
      ui.label(1280, y, row.current, 19, A.paper).setOrigin(.5, 0)
      ui.label(1340, y, '→', 19, A.muted)
      ui.label(1460, y, row.preview, 19, A.energy).setOrigin(1, 0)
      ui.rule(1110, y + 24, 350)
    })
    const spend = unlocked ? cost : character.unlockCost
    const affordable = spend !== null && profile.currency.coins >= spend
    ui.label(1110, 682, spend === null ? '全部阶位已掌握' : `消耗  ${spend} 金币    /    持有 ${profile.currency.coins}`, 19, A.paper)
    const title = unlocked
      ? cost === null
        ? '已满级'
        : preview !== nextRank
          ? `仅查看 · 请选择 ${level + 1} 阶`
          : affordable
            ? `升级到 ${level + 1} 阶`
            : '金币不足'
      : affordable
        ? '解锁角色'
        : '金币不足'
    ui.button(1285, 750, 350, 70, title, () => {
      if (unlocked) {
        let result = { ok: false, notice: '' }
        const saved = store.update(draft => { result = buySkillUpgrade(draft, meta, selectedCharacterId) })
        onChanged(result.ok && !saved ? `${result.notice}（但未保存到本机）` : result.notice)
      } else {
        let ok = false
        const saved = store.update(draft => { ok = unlock(draft, meta, selectedCharacterId).ok })
        onChanged(ok ? `已解锁：${characterById(selectedCharacterId)?.name}${saved ? '' : '（但未保存到本机）'}` : '金币不足，无法解锁')
      }
    }, true, unlocked ? !affordable || preview !== nextRank : !affordable)
    ui.label(1110, 805, '点击任意阶位查看效果 · 升级只能按顺序购买下一阶', 15, A.muted)
  }
  render()
}

function comparisonRows(
  kind: CharacterSkillKind,
  current: CharacterSkillLevelDef | undefined,
  next: CharacterSkillLevelDef,
): { label: string; current: string; preview: string }[] {
  if (kind === 'performance') {
    const fullRed = (rank: CharacterSkillLevelDef): string =>
      String(Math.round(rank.redDamage * (1 + (rank.maxStacks - 1) * rank.redDamagePerStackPct / 100)))
    const fullShield = (rank: CharacterSkillLevelDef): string =>
      String(rank.blueShieldRestore * rank.maxStacks)
    const fullMove = (rank: CharacterSkillLevelDef): string =>
      `+${rank.moveSpeedPctPerStack * rank.maxStacks}%`
    return [
      { label: '满层红歌伤害', current: current ? fullRed(current) : '未解锁', preview: fullRed(next) },
      { label: '红歌范围', current: current ? `${current.redRadius}px` : '未解锁', preview: `${next.redRadius}px` },
      { label: '每层红歌增伤', current: current ? `+${current.redDamagePerStackPct}%` : '未解锁', preview: `+${next.redDamagePerStackPct}%` },
      { label: '满层蓝歌护盾', current: current ? fullShield(current) : '未解锁', preview: fullShield(next) },
      { label: '满层移速', current: current ? fullMove(current) : '未解锁', preview: fullMove(next) },
      { label: '每首魔力', current: current ? String(current.manaCost) : '未解锁', preview: String(next.manaCost) },
    ]
  }
  const fields: [string, keyof CharacterSkillLevelDef, string][] =
    kind === 'chess' ? [['棋阵伤害', 'pageDamage', '']] : kind === 'haste'
      ? [
          ['攻速', 'attackSpeedPct', '%'],
          ['持续', 'durationMs', '秒'],
          ['冷却', 'cooldownMs', '秒'],
        ]
      : kind === 'dash'
        ? [
            ['伤害', 'dashDamage', ''],
            ['无敌', 'iframeMs', '秒'],
            ['冷却', 'cooldownMs', '秒'],
          ]
        : kind === 'summon'
          ? [
              ['书页伤害', 'pageDamage', ''],
              ['充能', 'maxCharges', '层'],
              ['冷却', 'cooldownMs', '秒'],
            ]
          : [
              ['红歌伤害', 'redDamage', ''],
              ['蓝歌护盾', 'blueShieldRestore', ''],
              ['每首歌魔力', 'manaCost', ''],
            ]
  const format = (v: number | string, suffix: string): string =>
    `${suffix === '秒' ? Number(v) / 1000 : v}${suffix}`
  return fields.map(([label, key, suffix]) => ({
    label,
    current: current ? format(current[key], suffix) : '未解锁',
    preview: format(next[key], suffix),
  }))
}
