import Phaser from 'phaser'
import { WEAPON_ART } from '@/core/assetManifest'
import { textureKeyFor } from '@/core/assets'
import { ARCHIVE_THEME as A } from '../meta/ui/theme'
import type { CombatSession } from './CombatSession'
import { HUD_BASE, combatHudLayout } from './bottomHudLayout'
import { hudText, placeHud } from './CombatHudSkin'

/**
 * 当前武器的无底板 HUD。
 *
 * 只画当前武器，把地图和场景完整留在下面；两把武器的切换仍由 X 完成，
 * 未选武器不露名字或立绘。
 */
export class LoadoutHud {
  private readonly root: Phaser.GameObjects.Container
  private readonly icon: Phaser.GameObjects.Image
  private readonly title: Phaser.GameObjects.Text
  private readonly switchRing: Phaser.GameObjects.Arc
  private readonly switchText: Phaser.GameObjects.Text
  private readonly tooltip: Phaser.GameObjects.Container
  private readonly tooltipPanel: Phaser.GameObjects.Graphics
  private readonly tooltipTitle: Phaser.GameObjects.Text
  private readonly tooltipBody: Phaser.GameObjects.Text
  private signature = ''
  private tooltipSignature = ''

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly session: CombatSession,
  ) {
    this.root = scene.add.container(0, 0).setScrollFactor(0).setDepth(15010)
    this.icon = scene.add.image(38, 42, textureKeyFor(scene, WEAPON_ART.pistol))
    this.title = hudText(scene, 82, 33, '', 18, A.paper)
      .setOrigin(0, 0.5)
      .setStroke(A.white, 4)
    this.switchRing = scene.add
      .circle(HUD_BASE.loadoutWidth - 34, 31, 17, A.charcoal, 0.96)
      .setStrokeStyle(2, A.cobalt)
    this.switchText = hudText(
      scene,
      HUD_BASE.loadoutWidth - 34,
      31,
      'X',
      16,
      A.white,
    )
      .setOrigin(0.5)
      .setFontStyle('bold')
    this.tooltip = scene.add.container(104, -12)
    this.tooltipPanel = scene.add.graphics()
    this.tooltipPanel
      .fillStyle(A.ink, 0.96)
      .fillRoundedRect(0, 0, 300, 116, 10)
      .lineStyle(2, A.cobalt, 0.9)
      .strokeRoundedRect(0, 0, 300, 116, 10)
    this.tooltipTitle = scene.add.text(16, 12, '', {
      fontFamily: A.font,
      fontSize: '16px',
      fontStyle: 'bold',
      color: A.pageBlue,
    })
    this.tooltipBody = scene.add.text(16, 40, '', {
      fontFamily: A.font,
      fontSize: '12px',
      color: A.pageBlue,
      lineSpacing: 5,
      wordWrap: { width: 268, useAdvancedWrap: true },
    })
    this.tooltip.add([this.tooltipPanel, this.tooltipTitle, this.tooltipBody])
    this.tooltip.setVisible(false)
    this.root.add([
      this.icon,
      this.title,
      this.switchRing,
      this.switchText,
      this.tooltip,
    ])
    this.update()
  }

  update(): void {
    const c = this.scene.cameras.main
    const layout = combatHudLayout(c.width, c.height)
    placeHud(this.root, c, layout.loadout)
    const weapon = this.session.weapon
    const hasAlternate = this.session.inventory.length > 1
    const signature = `${this.session.inventory.join('|')}:${weapon.id}:${weapon.name}:${weapon.description}:${weapon.artKey}:${hasAlternate}`
    if (signature !== this.signature) {
      this.signature = signature
      this.icon
        .setTexture(textureKeyFor(this.scene, weapon.artKey ?? WEAPON_ART.pistol))
        .setScale(Math.min(54 / this.icon.width, 42 / this.icon.height))
      this.icon.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
      this.title.setText(weapon.name)
      this.title.setScale(Math.min(1, 128 / Math.max(1, this.title.width)))
      this.switchRing.setAlpha(hasAlternate ? 1 : 0.42)
      this.switchText.setAlpha(hasAlternate ? 1 : 0.5)
      const tooltipSignature = `${weapon.id}:${weapon.name}:${weapon.description}`
      if (tooltipSignature !== this.tooltipSignature) {
        this.tooltipSignature = tooltipSignature
        this.tooltipTitle.setText(weapon.name)
        this.tooltipBody.setText(weapon.description)
      }
    }
    const pointer = this.scene.input.activePointer
    this.tooltip.setScale(Math.max(layout.loadout.scale, 0.82) / layout.loadout.scale)
    this.tooltip.setVisible(
      pointer.x >= layout.loadout.x &&
        pointer.x <= layout.loadout.x + layout.loadout.width &&
        pointer.y >= layout.loadout.y &&
        pointer.y <= layout.loadout.y + layout.loadout.height,
    )
  }

  destroy(): void {
    this.root.destroy()
  }
}
