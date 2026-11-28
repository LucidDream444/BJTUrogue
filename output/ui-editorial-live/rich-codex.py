from pathlib import Path
p=Path(r'D:/课后勇者/BJTUrogue-8090/client/src/domains/meta/codex/CodexPanel.ts');s=p.read_text(encoding='utf-8-sig')
a=s.index('  private render():');b=s.index('  private portrait(',a)
s=s[:a]+'''  private render(): void {
    const ui = this.ui
    ui.root.list.slice(this.start).forEach(obj => obj.destroy())
    const entry = this.entries[this.selected]
    if (!entry) { ui.label(95, 350, '暂无怪物档案'); return }
    if (this.detail) this.buildNotes(entry)
    else this.buildRoster()
    this.buildPortrait(entry)
    ui.label(90, 816, `收录 / ${this.options.entries.length} 条`, 14, A.muted)
    ui.label(1465, 813, this.options.footerHint ?? '方向键切换 · Enter 详情 · Esc 返回', 13, A.muted).setOrigin(1, 0)
  }
  private buildRoster(): void {
    const ui = this.ui
    ;(['全部', '普通敌人', '首领'] as const).forEach((category, i) => {
      ui.button(146 + i * 128, 315, 118, 38, category, () => {
        this.filter = category; this.selected = 0
        this.options.onSelect?.(this.entries[0]!)
        this.render()
      }, this.filter === category)
    })
    const page = Math.floor(this.selected / 6)
    this.entries.slice(page * 6, page * 6 + 6).forEach((entry, i) => {
      const x = 88 + i % 2 * 198, y = 350 + Math.floor(i / 2) * 137
      const selected = page * 6 + i === this.selected
      ui.panel(x, y, 180, 125, .5)
      if (selected) ui.add(ui.scene.add.rectangle(x + 90, y + 62, 180, 125, A.cobalt, .07).setStrokeStyle(2, A.cobalt))
      ui.label(x + 9, y + 5, String(page * 6 + i + 1).padStart(2, '0'), 12, A.muted)
      this.portrait(entry, x + 90, y + 46, 70, false)
      const title = ui.label(x + 90, y + 91, entry.name, 22, A.paper, undefined, true).setOrigin(.5)
      if (title.width > 160) title.setScale(160 / title.width)
      ui.label(x + 90, y + 113, entry.variant, 12, A.muted).setOrigin(.5)
      ui.add(ui.scene.add.rectangle(x + 90, y + 62, 180, 125, A.page, .001).setInteractive({ useHandCursor: true })).setName(`enemy:${entry.id}`)
        .on('pointerup', () => { this.selected = page * 6 + i; this.options.onSelect?.(entry); this.render() })
    })
    const pages = Math.ceil(this.entries.length / 6)
    ui.label(276, 785, `${page + 1} / ${pages}`, 17, A.muted).setOrigin(.5)
    ui.button(145, 783, 110, 34, '← 上页', () => { this.selected = (page - 1) * 6; this.options.onSelect?.(this.entries[this.selected]!); this.render() }, false, page === 0)
    ui.button(405, 783, 110, 34, '下页 →', () => { this.selected = (page + 1) * 6; this.options.onSelect?.(this.entries[this.selected]!); this.render() }, false, page + 1 >= pages)
  }
  private buildNotes(entry: CodexEntry): void {
    const ui = this.ui
    ui.button(275, 317, 376, 38, '← 返回档案目录', () => this.back())
    ui.label(90, 360, '战斗笔记 / FIELD NOTES', 22, A.energy, undefined, true)
    ui.rule(90, 401, 386)
    const text = ui.label(91, 420, '', 20, A.paper, 380)
    const all = entry.combatNotes.join('\\n\\n') + '\\n\\n战斗参数\\n' + entry.stats.map(s => `${s.label}：${s.value}`).join('\\n')
    const lines = text.getWrappedText(all), linesPerPage = 12, pages = Math.max(1, Math.ceil(lines.length / linesPerPage))
    this.notePage = Math.min(this.notePage, pages - 1)
    text.setWordWrapWidth(0).setText(lines.slice(this.notePage * linesPerPage, (this.notePage + 1) * linesPerPage).join('\\n'))
    ui.button(144, 785, 110, 34, '上一页', () => { this.notePage--; this.render() }, false, this.notePage === 0)
    ui.label(276, 785, `${this.notePage + 1} / ${pages}`, 17, A.muted).setOrigin(.5)
    ui.button(406, 785, 110, 34, '下一页', () => { this.notePage++; this.render() }, false, this.notePage + 1 >= pages)
  }
  private buildPortrait(entry: CodexEntry): void {
    const ui = this.ui
    ui.dial(838, 487, 218)
    ui.halftone(996, 629, 135, 135, .4)
    this.portrait(entry, 838, 473, 280, true)
    ui.label(838, 624, `威胁  ${'◆'.repeat(entry.threatLevel)}${'◇'.repeat(5 - entry.threatLevel)}`, 16, A.energy).setOrigin(.5)
    ui.label(613, 732, String(this.selected + 1).padStart(3, '0'), 45, A.energy, undefined, true)
    const name = ui.label(722, 729, entry.name, 38, A.energy, undefined, true)
    if (name.width > 350) name.setScale(350 / name.width)
    ui.label(722, 781, `${entry.category} / ${entry.variant}`, 16, A.muted)
    ui.label(1155, 308, '观察记录', 28, A.paper, undefined, true)
    ui.label(1155, 349, `当前难度 / ${this.options.difficultyLabel}`, 14, A.muted)
    ui.rule(1155, 383, 300)
    entry.stats.slice(0, 5).forEach((stat, i) => {
      const y = 405 + i * 45
      ui.label(1155, y, stat.label, 16, A.muted)
      const value = ui.label(1455, y, stat.value, 21, A.paper).setOrigin(1, 0)
      if (value.width > 180) value.setScale(180 / value.width)
      ui.rule(1155, y + 32, 300)
    })
    ui.label(1155, 650, entry.role, 17, A.muted, 300)
    ui.button(1305, 755, 300, 60, this.detail ? '返回图鉴' : '应对 / 战斗笔记', () => this.activate(), true)
  }
''' +s[b:];p.write_text(s,encoding='utf-8')
