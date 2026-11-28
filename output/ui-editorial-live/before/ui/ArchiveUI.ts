import Phaser from 'phaser'
import { ARCHIVE_ART, EDITORIAL_ART as E, findAsset } from '@/core/assetManifest'
import { textureKeyFor } from '@/core/assets'
import type { OverlaySink } from './overlayFrame'
import { ARCHIVE_THEME as A, THEME } from './theme'

/** Live editorial UI: artwork is decoration; labels, values and hit areas stay dynamic. */
export class ArchiveUI {
  readonly root: Phaser.GameObjects.Container
  readonly width = 1600
  readonly height = 900
  readonly textColor = A.paper
  readonly muted = A.muted
  constructor(
    readonly scene: Phaser.Scene,
    sink: OverlaySink,
    title: string,
    onClose: () => void,
    readonly light = false,
    closeLabel = '返回校园  ×',
    readonly variant: 'notebook' | 'codex' = 'notebook',
  ) {
    const W = scene.scale.width, H = scene.scale.height
    sink.track(scene.add.rectangle(W / 2, H / 2, W, H, A.page).setInteractive())
    const scale = Math.min(W / this.width, H / this.height)
    this.root = scene.add.container((W - this.width * scale) / 2, (H - this.height * scale) / 2).setScale(scale)
    sink.track(this.root)
    this.add(scene.add.rectangle(800, 450, 1600, 900, A.page))
    if (scene.textures.exists(E.paper)) {
      this.add(scene.add.tileSprite(800, 450, 1600, 900, E.paper)).setAlpha(0.22)
    }
    const g = this.add(scene.add.graphics())
    g.lineStyle(1, A.brass, 0.5).strokeRect(40, 28, 1520, 838)
    for (const x of [40, 560, 1040, 1560]) {
      for (const y of [28, 124, 866]) {
        g.lineBetween(x - 7, y, x + 7, y).lineBetween(x, y - 7, x, y + 7)
      }
    }
    // Sparse registration dots and construction arcs keep content readable.
    for (let x = 1460; x < 1550; x += 8) for (let y = 730; y < 840; y += 8)
      g.fillStyle(A.cobalt, 0.12).fillCircle(x, y, 1)
    g.lineStyle(1, A.cobalt, 0.18).strokeCircle(1370, 210, 250).strokeCircle(1370, 210, 260)
    const english = /成就|记录/.test(title) ? 'ACHIEVEMENTS' : /设置/.test(title) ? 'SETTINGS'
      : /升级|成长/.test(title) ? 'GROWTH' : /图鉴/.test(title) ? 'BESTIARY'
      : /闯关|出发|准备/.test(title) ? 'DEPARTURE' : /手册|说明|引导/.test(title) ? 'HANDBOOK' : 'CAMPUS ARCHIVE'
    this.label(72, 39, english, 50, A.energy, undefined, true)
    this.label(76, 96, `课后勇者  /  ${title}`, A.size.micro, this.muted)
    this.button(1422, 75, 204, 48, closeLabel, onClose)
    this.rule(72, 124, 1456)
    this.rule(72, 866, 1456)
    this.label(78, 872, 'AFTER SCHOOL  /  CAMPUS ARCHIVE', 13, this.muted)
    this.label(1522, 872, 'INTERACTIVE EDITION   ↗', 13, A.energy).setOrigin(1, 0)
  }
  add<T extends Phaser.GameObjects.GameObject>(obj: T): T { this.root.add(obj); return obj }
  image(key: string, x: number, y: number, w: number, h = w): Phaser.GameObjects.Image {
    const icons: Record<string, string> = {
      [ARCHIVE_ART.book]: E.bookIcon, [ARCHIVE_ART.grimoire]: E.growth,
      [ARCHIVE_ART.seal]: E.medal, [ARCHIVE_ART.crystal]: E.starIcon,
      [ARCHIVE_ART.paper]: E.flagIcon, [ARCHIVE_ART.orb]: E.dial,
      [ARCHIVE_ART.sakura]: E.flaskIcon, [ARCHIVE_ART.stone]: E.medalIcon,
    }
    const resolved = icons[key] ?? key
    const image = this.add(this.scene.add.image(x, y, textureKeyFor(this.scene, resolved)))
    const scale = Math.min(w / image.width, h / image.height)
    return image.setScale(scale)
  }
  label(x: number, y: number, value: string, size: number = A.size.body,
    color: string = this.textColor, wrap?: number, serif = false): Phaser.GameObjects.Text {
    return this.add(this.scene.add.text(x, y, value, {
      fontFamily: serif ? A.font : THEME.font.family, fontSize: size, color,
      fontStyle: serif ? 'bold' : 'normal', lineSpacing: 6,
      wordWrap: wrap ? { width: wrap, useAdvancedWrap: true } : undefined,
    }))
  }
  rule(x: number, y: number, w: number): void {
    this.add(this.scene.add.graphics()).lineStyle(1, A.brass, 0.65).lineBetween(x, y, x + w, y)
  }
  panel(x: number, y: number, w: number, h: number, opacity = 0.8): void {
    const g = this.add(this.scene.add.graphics())
    g.fillStyle(A.glass, Math.max(0.82, opacity)).fillRect(x, y, w, h)
    g.lineStyle(1, A.brass, 0.7).strokeRect(x, y, w, h)
    g.lineStyle(2, A.cobalt, 0.65)
    g.lineBetween(x + 5, y + 17, x + 5, y + 5).lineBetween(x + 5, y + 5, x + 17, y + 5)
    g.lineBetween(x + w - 17, y + h - 5, x + w - 5, y + h - 5)
  }
  plaque(x: number, y: number, w: number, text: string, selected = false): void {
    this.add(this.scene.add.rectangle(x, y, w, 42, selected ? A.cobalt : A.page).setStrokeStyle(1, A.brass))
    this.label(x, y, text, A.size.body, selected ? A.white : this.textColor, undefined, true).setOrigin(0.5)
  }
  button(x: number, y: number, w: number, h: number, title: string, action: () => void,
    primary = false, disabled = false): Phaser.GameObjects.Rectangle {
    const fill = disabled ? A.codex.panelAlt : primary ? A.charcoal : A.page
    const hit = this.add(this.scene.add.rectangle(x, y, w, h, fill).setStrokeStyle(1, A.brass))
    const line = this.add(this.scene.add.graphics())
    line.lineStyle(1, primary ? A.light : A.cobalt, 0.7)
      .lineBetween(x - w / 2 + 5, y - h / 2 + 13, x - w / 2 + 5, y - h / 2 + 5)
      .lineBetween(x - w / 2 + 5, y - h / 2 + 5, x - w / 2 + 13, y - h / 2 + 5)
      .lineBetween(x + w / 2 - 13, y + h / 2 - 5, x + w / 2 - 5, y + h / 2 - 5)
    const normalText = disabled ? A.dim : primary ? A.white : this.textColor
    const label = this.label(x, y, title, primary ? A.size.heading : A.size.small, normalText, undefined, true).setOrigin(0.5)
    if (label.width > w - 28) label.setScale((w - 28) / label.width)
    if (!disabled) {
      hit.setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => { hit.setFillStyle(A.cobalt).setStrokeStyle(2, A.cobalt); label.setColor(A.white) })
      hit.on('pointerdown', () => { hit.setFillStyle(A.charcoal); label.setY(y + 2) })
      hit.on('pointerout', () => { hit.setFillStyle(fill).setStrokeStyle(1, A.brass); label.setColor(normalText).setY(y) })
      hit.on('pointerup', () => { label.setY(y); action() })
    }
    return hit
  }
  portrait(key: string, x: number, y: number, size: number): Phaser.GameObjects.Sprite {
    const sprite = this.add(this.scene.add.sprite(x, y, textureKeyFor(this.scene, key), 0))
    const asset = findAsset(key)
    sprite.setScale(size / Math.max(asset?.frameWidth ?? sprite.width, asset?.frameHeight ?? sprite.height))
    sprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
    return sprite
  }
  orbit(x: number, y: number, r: number, color: number = A.cyan): void {
    const g = this.add(this.scene.add.graphics())
    g.fillStyle(color, 0.06).fillCircle(x, y, r)
    g.lineStyle(1, color, 0.4).strokeCircle(x, y, r).strokeCircle(x + 2, y - 1, r - 7)
    g.lineBetween(x - r - 12, y, x + r + 12, y).lineBetween(x, y - r - 12, x, y + r + 12)
    for (let i = 0; i < 32; i++) {
      const a = i * Math.PI / 16, outer = r + (i % 4 === 0 ? 10 : 4)
      g.lineBetween(x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a) * outer, y + Math.sin(a) * outer)
    }
  }
}