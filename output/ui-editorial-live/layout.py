from pathlib import Path
root=Path(r'D:/课后勇者/BJTUrogue-8090/client/src/domains/meta')
p=root/'ui/ArchiveUI.ts';s=p.read_text(encoding='utf-8')
s=s.replace("closeLabel = '返回校园  ×'", "closeLabel = '返回校园'")
a=s.index('    const fill = disabled');b=s.index('    return hit',a)
s=s[:a]+'''    const fill = disabled ? A.codex.panelAlt : primary ? A.charcoal : A.page
    const hit = this.add(this.scene.add.rectangle(x, y, w, h, fill).setStrokeStyle(1, A.brass))
    hit.setName(`button:${title}`).setData('disabled', disabled)
    const family = /^开始闯关/.test(title) ? 'start' : title === '确认升级' ? 'upgrade' : title === '返回校园' ? 'back' : null
    const texture = family ? `editorial-button-${family}-${disabled ? 'disabled' : 'normal'}` : ''
    const art = texture && this.scene.textures.exists(texture)
      ? this.add(this.scene.add.image(x, y, texture).setDisplaySize(w, h)) : null
    const normalText = disabled ? A.dim : primary ? A.white : this.textColor
    const label = this.label(x, y, title, primary ? A.size.heading : A.size.small, normalText, undefined, true).setOrigin(0.5)
    if (art) label.setVisible(false)
    if (label.width > w - 28) label.setScale((w - 28) / label.width)
    const state = (value: 'normal' | 'hover' | 'pressed'): void => {
      art?.setTexture(`editorial-button-${family}-${value}`).setDisplaySize(w, h)
      hit.setFillStyle(value === 'normal' ? fill : value === 'hover' ? A.cobalt : 0x30438f)
        .setStrokeStyle(value === 'normal' ? 1 : 2, value === 'normal' ? A.brass : A.cobalt)
      label.setColor(value === 'normal' ? normalText : A.white).setY(y + (value === 'pressed' ? 2 : 0))
    }
    if (!disabled) {
      let pressed = false
      hit.setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => state('hover'))
      hit.on('pointerdown', () => { pressed = true; state('pressed') })
      hit.on('pointerout', () => { pressed = false; state('normal') })
      hit.on('pointerup', () => { const activate = pressed; pressed = false; state('hover'); if (activate) action() })
    }
''' +s[b:]
# Detailed live diagram, not a full-page flattened image.
pos=s.index('  orbit(')
s=s[:pos]+'''  dial(x: number, y: number, r: number, filled = false): void {
    const g = this.add(this.scene.add.graphics())
    if (filled) g.fillStyle(A.cobalt).fillCircle(x, y, r - 12)
    for (const ratio of [1, 0.96, 0.88, 0.77, 0.57, 0.3]) {
      g.lineStyle(1, filled && ratio < 0.9 ? A.page : A.cobalt, 0.48).strokeCircle(x, y, r * ratio)
    }
    for (let i = 0; i < 80; i++) {
      const angle = i * Math.PI / 40
      const outer = r + (i % 10 === 0 ? 10 : 3)
      g.lineStyle(i % 10 === 0 ? 2 : 1, A.cobalt, 0.55)
        .lineBetween(x + Math.cos(angle) * (r - 7), y + Math.sin(angle) * (r - 7), x + Math.cos(angle) * outer, y + Math.sin(angle) * outer)
    }
    g.lineStyle(1, filled ? A.page : A.cobalt, 0.35)
      .lineBetween(x - r - 20, y, x + r + 20, y).lineBetween(x, y - r - 20, x, y + r + 20)
    g.lineBetween(x - r * .65, y - r * .65, x + r * .65, y + r * .65)
    this.label(x, y - r - 36, 'C A M P U S   /   A R C H I V E', 14, A.energy).setOrigin(.5)
  }
''' +s[pos:];p.write_text(s,encoding='utf-8')
# Settings: keep existing real volume bindings; include explicit save and key guide.
p=root/'ui/NotebookPanels.ts';s=p.read_text(encoding='utf-8');s=s.replace("import { ARCHIVE_ART, CAMPUS_MENU_ART }", "import { ARCHIVE_ART, CAMPUS_MENU_ART, EDITORIAL_ART as E }")
s=s.replace('  onDisplayMode: (mode: DisplayMode) => void,\n): NotebookSettingsParts', '  onDisplayMode: (mode: DisplayMode) => void,\n  onKeys?: () => void,\n): NotebookSettingsParts')
s=s.replace("  chapter(ui, '03', '调整你的节奏', '音量会即时保存。\\n调好声音与画面，再出发。', ARCHIVE_ART.orb)", "  ui.dial(298, 403, 185)\n  ui.image(E.dial, 298, 403, 320)\n  ui.image(E.campus, 298, 691, 310, 200).setAlpha(0.55)\n  ui.label(298, 625, '调整你的节奏', 30, A.energy, undefined, true).setOrigin(0.5)")
s=s.replace("  ui.label(650, 767, '拖动滑杆或点击轨道调节 · − / + 微调音量', A.size.small, A.muted)", """  ui.button(790, 744, 280, 48, '按键设置 / 操作说明', () => onKeys?.(), false, !onKeys)
  ui.button(1145, 744, 340, 48, '保存设置', () => {
    const ok = store.save()
    mode.setText(ok ? '设置已保存' : '保存失败，请重试').setColor(ok ? A.energy : A.warning)
  }, true)
  ui.label(650, 808, '拖动滑杆调节 · 音量即时生效并自动保存', A.size.micro, A.muted)""")
# All five character cards fit, reserve right-hand diagram and bottom action.
a=s.index('  ui.label(115, 215,',s.index('export function buildNotebookRunSetup'));b=s.index('\n}\n',a)
s=s[:a]+'''  ui.label(92, 174, '选择今天的冒险伙伴', 32, A.paper, undefined, true)
  ui.label(92, 222, '放学后的校园，另一场冒险即将开始。', 20, A.muted)
  const cardWidth = 166, gap = 16
  CHARACTERS.forEach((character, i) => {
    const x = 92 + i * (cardWidth + gap), center = x + cardWidth / 2
    const unlocked = isUnlocked(profile, character.id), selected = profile.selected.characterId === character.id
    const def = meta?.characters[character.id]
    ui.panel(x, 295, cardWidth, 365)
    if (selected) ui.add(ui.scene.add.rectangle(center, 477, cardWidth, 365, A.cobalt, .06).setStrokeStyle(2, A.cobalt))
    ui.label(x + 14, 309, String(i + 1).padStart(2, '0'), 18, A.muted)
    const key = CAMPUS_MENU_ART.characterCards[character.id as keyof typeof CAMPUS_MENU_ART.characterCards]
    ui.orbit(center, 421, 62, selected ? A.cobalt : A.brass)
    if (key) ui.portrait(key, center, 415, 102).setAlpha(unlocked ? 1 : .4)
    ui.label(center, 511, character.name, 24, A.paper, undefined, true).setOrigin(.5)
    ui.label(center, 554, def?.skill.name ?? '成长档案', 20, A.energy, 145).setOrigin(.5)
    ui.label(center, 615, selected ? '◆ 当前出战' : unlocked ? '选择角色' : `${def?.unlockCost ?? '—'} 金币解锁`, 17, A.muted).setOrigin(.5)
    const hit = ui.add(ui.scene.add.rectangle(center, 477, cardWidth, 365, A.page, .001))
    if (unlocked) hit.setInteractive({ useHandCursor: true }).on('pointerup', () => onCharacter(character.id))
  })
  ui.dial(1260, 395, 181, true)
  ui.image(E.campus, 1260, 395, 180, 180).setAlpha(.88)
  ui.label(1260, 602, '校园梦境 / DEPARTURE', 20, A.energy).setOrigin(.5)
  DIFFICULTY_ORDER.forEach((difficulty, i) => {
    ui.button(1128 + i * 132, 655, 120, 44, DIFFICULTY_LABELS[difficulty], () => onDifficulty(difficulty), profile.selected.difficulty === difficulty)
  })
  ui.label(94, 721, `出战 / ${characterById(profile.selected.characterId)?.name ?? '—'}`, 28, A.paper, undefined, true)
  ui.label(94, 769, `难度 / ${DIFFICULTY_LABELS[profile.selected.difficulty]}     ·     选择会自动保存`, 20, A.muted)
  ui.button(1260, 756, 380, 76, '开始闯关', onStart, true)
  ui.button(865, 760, 240, 54, '查看角色升级', onUpgrade)
''' +s[b:];p.write_text(s,encoding='utf-8')
