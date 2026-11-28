from pathlib import Path
r=Path(r'D:/课后勇者/BJTUrogue-8090/client/src/domains/meta')
p=r/'ui/ArchiveUI.ts';s=p.read_text(encoding='utf-8')
s=s.replace("primary ? A.charcoal : A.page", "primary ? A.cobalt : A.page")
s=s.replace("      this.ticket(1390, 200", "      this.ticket(1390, 173")
s=s.replace("    for (const ratio of [1, .97, .90, .86, .75, .56, .32])", "    for (const ratio of [1, .985, .97, .90, .88, .86, .79, .75, .64, .56, .43, .32])")
s=s.replace("    g.lineStyle(1, A.cobalt, .35).lineBetween", """    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6
      this.label(x + Math.cos(angle) * r * .81, y + Math.sin(angle) * r * .81, String(i * 30).padStart(3, '0'), 8, filled ? '#d5dcfa' : A.energy).setOrigin(.5).setRotation(angle + Math.PI / 2)
    }
    g.lineStyle(.6, filled ? A.page : A.cobalt, .17)
    for (let i = -3; i <= 3; i++) {
      const d = i * r * .16, extent = Math.sqrt(r * r * .48 - d * d)
      g.lineBetween(x - extent, y + d, x + extent, y + d).lineBetween(x + d, y - extent, x + d, y + extent)
    }
    g.lineStyle(1, A.cobalt, .35).lineBetween""")
p.write_text(s,encoding='utf-8')
p=r/'upgrade/UpgradePanel.ts';s=p.read_text(encoding='utf-8');s=s.replace("    ui.art('companions', 220, 758, 365, 210).setAlpha(.8)", "")
s=s.replace("    ui.label(92, 303", "    ui.art('companions', 235, 753, 310, 164).setAlpha(.66)\n    ui.label(92, 303")
s=s.replace("const y = 367 + i * 78", "const y = 354 + i * 68").replace("275, 66", "275, 59").replace("y - 34", "y - 30")
s=s.replace("i === 2 ? A.energy : A.paper", "i === 2 ? A.energy : A.white")
p.write_text(s,encoding='utf-8')
p=r/'ui/NotebookPanels.ts';s=p.read_text(encoding='utf-8');s=s.replace("import type { DisplayMode", "import { createDefaultProfile } from '../profile/defaults'\nimport type { DisplayMode")
s=s.replace("store.setSettings({ bgmVolume: .6, sfxVolume: .8 }); refresh()", "const defaults = createDefaultProfile().settings; store.setSettings({ bgmVolume: defaults.bgmVolume, sfxVolume: defaults.sfxVolume }); refresh()")
needle="  ui.label(1260, 638, '校园梦境 / DEPARTURE'"
pos=s.index(needle)
s=s[:pos]+'''  const routes = ui.add(ui.scene.add.graphics()).lineStyle(1, A.page, .7)
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + i * Math.PI * 2 / 5
    const x = 1260 + Math.cos(angle) * 128, y = 428 + Math.sin(angle) * 128
    routes.strokeCircle(x, y, 13).fillStyle(A.page, .85).fillCircle(x, y, 3)
    ui.label(x, y - 24, String(i + 1).padStart(2, '0'), 10, A.white).setOrigin(.5)
  }
''' +s[pos:];p.write_text(s,encoding='utf-8')
