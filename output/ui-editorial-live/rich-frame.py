from pathlib import Path
p=Path(r'D:/课后勇者/BJTUrogue-8090/client/src/domains/meta/ui/ArchiveUI.ts')
s=p.read_text(encoding='utf-8-sig')
a=s.index('    if (scene.textures.exists(E.paper))');b=s.index('\n  add<T',a)
s=s[:a]+'''    const featured = /成就|设置|升级|成长|图鉴|闯关|出发准备/.test(title)
    const english = /成就|记录/.test(title) ? 'ACHIEVEMENTS' : /设置/.test(title) ? 'SETTINGS'
      : /升级|成长/.test(title) ? 'GROWTH' : /图鉴/.test(title) ? 'BESTIARY'
      : /闯关|出发|准备/.test(title) ? 'DEPARTURE' : /手册|说明|引导/.test(title) ? 'HANDBOOK' : 'CAMPUS ARCHIVE'
    if (scene.textures.exists('editorial-rich-paper-grain')) this.art('paper-grain', 800, 450, 1600, 900)
    const g = this.add(scene.add.graphics())
    g.lineStyle(1, A.brass, .65).strokeRect(32, 22, 1536, 856)
    for (const x of [32, 72, 600, 1000, 1528, 1568]) for (const y of [22, 98, 838, 878]) {
      g.lineBetween(x - 6, y, x + 6, y).lineBetween(x, y - 6, x, y + 6)
    }
    this.rule(72, 98, 1456)
    this.rule(72, 838, 1456)
    this.compass(88, 59, 24)
    this.label(127, 30, '课后勇者', 32, A.paper, undefined, true)
    this.label(129, 70, 'AFTER SCHOOL HERO', 10, A.energy).setLetterSpacing(2)
    this.label(735, 48, '校园  /  梦境  /  冒险', 15, A.muted).setLetterSpacing(3)
    this.button(1415, 58, 218, 42, closeLabel, onClose)
    if (featured) {
      this.art('campus-photo', 1110, 163, 445, 170).setAlpha(.23).setAngle(-4)
      this.halftone(1370, 130, 140, 126, .25)
      this.ticket(1390, 200, '课 后 · 行 动 档 案', 'CAMPUS / RECORD 026', -9, 220)
      this.label(78, 116, english, 85, A.energy, undefined, true).setLetterSpacing(-3)
      this.label(82, 217, /升级|成长/.test(title) ? '成长升级' : /设置/.test(title) ? '设置' : /图鉴/.test(title) ? '怪物图鉴' : /成就/.test(title) ? '成就' : '开始闯关', 37, A.paper, undefined, true)
      this.rule(82, 276, /成就/.test(title) ? 720 : 450)
      this.compass(/成就/.test(title) ? 811 : 542, 276, 10)
      const bg = this.add(scene.add.graphics())
      bg.lineStyle(1, A.cobalt, .13).lineBetween(21, 807, 1450, 117).lineBetween(1460, 812, 1100, 145)
      this.halftone(32, 726, 160, 108, .18)
      this.art('campus-strip', 1250, 812, 540, 130).setAlpha(.20)
      this.label(1538, 320, 'AFTER SCHOOL / INTERACTIVE ARCHIVE', 10, A.muted).setAngle(90).setLetterSpacing(2)
      this.barcode(1450, 767, 65, 24)
    } else {
      this.label(75, 116, english, 44, A.energy, undefined, true)
      this.label(77, 166, title, 18, A.muted)
    }
    this.label(74, 857, 'CAMPUS ARCHIVE  /  2026', 12, A.muted).setOrigin(0, .5)
    this.label(1523, 857, 'INTERACTIVE EDITION  ↗', 12, A.energy).setOrigin(1, .5)
  }
''' +s[b:]
# serif normal gives closer book/editorial character vs chunky bold UI
s=s.replace("fontStyle: serif ? 'bold' : 'normal'", "fontStyle: 'normal'")
# remove full-panel opacity floor for collage to remain visible
s=s.replace('Math.max(0.82, opacity)', 'opacity')
# add reusable layered editorial motifs
pos=s.index('  image(key:')
s=s[:pos]+'''  art(name: string, x: number, y: number, w: number, h = w): Phaser.GameObjects.Image {
    return this.add(this.scene.add.image(x, y, textureKeyFor(this.scene, `editorial-rich-${name}`))).setDisplaySize(w, h)
  }
  compass(x: number, y: number, r: number): void {
    const g = this.add(this.scene.add.graphics())
    g.lineStyle(1, A.cobalt, .6).strokeCircle(x, y, r * .6)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, length = i % 2 ? r * .58 : r
      g.fillStyle(i % 2 ? A.brass : A.cobalt, .85).fillTriangle(x + Math.cos(a) * length, y + Math.sin(a) * length,
        x + Math.cos(a + 1.57) * r * .13, y + Math.sin(a + 1.57) * r * .13,
        x - Math.cos(a + 1.57) * r * .13, y - Math.sin(a + 1.57) * r * .13)
    }
  }
  halftone(x: number, y: number, w: number, h: number, alpha = .3): void {
    const g = this.add(this.scene.add.graphics()).fillStyle(A.cobalt, alpha)
    for (let i = 0; i < w; i += 6) for (let j = 0; j < h; j += 6) {
      g.fillCircle(x + i, y + j, .3 + 1.15 * (i / w) * (1 - j / h))
    }
  }
  barcode(x: number, y: number, w: number, h: number): void {
    const g = this.add(this.scene.add.graphics()).fillStyle(A.cobalt, .6)
    for (let i = 0; i < w; i += 4) g.fillRect(x + i, y, i % 12 ? 1 : 2, h)
  }
  ticket(x: number, y: number, title: string, sub: string, angle = -8, w = 225): void {
    const group = this.add(this.scene.add.container(x, y).setAngle(angle))
    const g = this.scene.add.graphics()
    g.fillStyle(A.cobalt, .12).fillRect(-w / 2 + 5, -34 + 6, w, 70)
    g.fillStyle(A.page, .96).fillRect(-w / 2, -34, w, 70)
    g.lineStyle(1, A.brass).strokeRect(-w / 2, -34, w, 70).strokeRect(-w / 2 + 5, -29, w - 10, 60)
    g.lineStyle(1, A.cobalt, .4).lineBetween(-w / 2 + 15, 5, w / 2 - 15, 5)
    group.add(g)
    group.add(this.scene.add.text(-w / 2 + 16, -23, title, { fontFamily: A.font, fontSize: 19, color: A.energy }))
    group.add(this.scene.add.text(-w / 2 + 16, 14, sub, { fontFamily: 'Georgia', fontSize: 9, color: A.muted, letterSpacing: 1 }))
  }
  navigation(active: string, onSelect: (id: string) => void): void {
    const items = [['start', '闯关', 'play'], ['codex', '图鉴', 'handbook'], ['upgrade', '成长', 'shield'], ['achievements', '成就', 'achievements'], ['settings', '设置', 'settings']]
    items.forEach(([id, title, icon], i) => {
      const x = 471 + i * 163, selected = active === id || (active === 'run-setup' && id === 'start')
      const hit = this.add(this.scene.add.rectangle(x, 857, 150, 35, selected ? A.cobalt : A.page, selected ? 1 : .01))
      const key = `editorial-button-icon-${icon}`
      if (this.scene.textures.exists(key)) this.add(this.scene.add.image(x - 43, 857, key).setDisplaySize(25, 25)).setAlpha(selected ? .75 : 1)
      this.label(x + 12, 857, title!, 20, selected ? A.white : A.paper, undefined, true).setOrigin(.5)
      hit.setName(`nav:${id}`).setInteractive({ useHandCursor: true }).on('pointerup', () => onSelect(id!))
      if (selected) this.add(this.scene.add.graphics()).fillStyle(A.cobalt).fillTriangle(x - 6, 876, x + 6, 876, x, 882)
    })
  }
''' +s[pos:]
a=s.index('  dial(');b=s.index('  orbit(',a)
s=s[:a]+'''  dial(x: number, y: number, r: number, filled = false): void {
    const g = this.add(this.scene.add.graphics())
    if (filled) {
      g.fillStyle(A.cobalt).fillCircle(x, y, r - 14)
      g.fillStyle(0x6b80ce, .22).fillCircle(x - r * .17, y - r * .12, r * .72)
      this.halftone(x + r * .52, y + r * .55, r * .55, r * .45, .4)
    }
    for (const ratio of [1, .97, .90, .86, .75, .56, .32]) {
      g.lineStyle(ratio === .86 ? 2 : 1, filled && ratio < .9 ? A.page : A.cobalt, ratio === .86 ? .8 : .45)
        .strokeCircle(x, y, r * ratio)
    }
    for (let i = 0; i < 120; i++) {
      const a = i * Math.PI / 60, major = i % 10 === 0
      g.lineStyle(major ? 1.5 : .7, filled ? A.page : A.cobalt, major ? .8 : .36)
        .lineBetween(x + Math.cos(a) * (r * .88), y + Math.sin(a) * (r * .88), x + Math.cos(a) * (r * .88 - (major ? 13 : 5)), y + Math.sin(a) * (r * .88 - (major ? 13 : 5)))
      if (major) g.lineStyle(1, filled ? A.page : A.cobalt, .2).lineBetween(x + Math.cos(a) * r * .3, y + Math.sin(a) * r * .3, x + Math.cos(a) * r * .75, y + Math.sin(a) * r * .75)
    }
    g.lineStyle(1, A.cobalt, .35).lineBetween(x - r - 27, y, x + r + 27, y).lineBetween(x, y - r - 27, x, y + r + 27)
    const inscription = 'AFTER SCHOOL / CAMPUS ARCHIVE / '
    ;[...inscription].forEach((char, i) => {
      const angle = -Math.PI * .92 + i / inscription.length * Math.PI * 1.85
      this.label(x + Math.cos(angle) * r * .935, y + Math.sin(angle) * r * .935, char, 11, A.energy, undefined, true).setOrigin(.5).setRotation(angle + Math.PI / 2)
    })
    for (let i = 0; i < 4; i++) this.compass(x + Math.cos(i * Math.PI / 2) * r, y + Math.sin(i * Math.PI / 2) * r, 9)
    // Only the fine outer construction marks rotate; labels and hit regions remain stable.
    const moving = this.add(this.scene.add.graphics({ x, y }))
    moving.lineStyle(1, A.cobalt, .25)
    for (let i = 0; i < 8; i++) moving.beginPath().arc(0, 0, r + 12, i * Math.PI / 4, i * Math.PI / 4 + .35).strokePath()
    const tween = this.scene.tweens.add({ targets: moving, angle: 360, duration: 100000, repeat: -1 })
    moving.once('destroy', () => tween.remove())
    this.label(x + r + 14, y - 15, '02', 12, A.muted)
    this.label(x - r - 20, y + 12, '01', 12, A.muted)
  }
''' +s[b:]
p.write_text(s,encoding='utf-8')
# Footer nav only on primary five screens; do not bypass first-run/confirmation flows.
p=p.parent.parent/'scenes/MainMenuScene.ts';s=p.read_text(encoding='utf-8-sig');needle="    this.noticeText = ui.label(800, 882, '', THEME.font.heading).setOrigin(0.5, 1)"
s=s.replace(needle,"    if (['achievements', 'settings', 'upgrade', 'codex', 'run-setup'].includes(screen)) {\n      ui.navigation(screen, (id) => this.run(id as MenuAction))\n    }\n    this.noticeText = ui.label(800, 820, '', 16, '#445ac0').setOrigin(0.5, 1)")
p.write_text(s,encoding='utf-8')
