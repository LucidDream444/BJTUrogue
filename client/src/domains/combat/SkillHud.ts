import Phaser from 'phaser'
import { SKILL_ART } from '@/core/assetManifest'
import { textureKeyFor } from '@/core/assets'
import { ARCHIVE_THEME as A } from '../meta/ui/theme'
import type { CombatSession } from './CombatSession'
import type { SkillStatus } from './CharacterSkill'
import { HUD_BASE, combatHudLayout } from './bottomHudLayout'
import { hudText, placeHud } from './CombatHudSkin'
import {
  formatSkillCooldown,
  skillCooldownRemainingMs,
  skillTooltipLines,
} from './skillHudModel'

/** 圆形主动技能键：冷却遮罩、剩余秒数与悬浮说明都围绕同一个图标。 */
export class SkillHud {
  private readonly root: Phaser.GameObjects.Container
  private readonly halo: Phaser.GameObjects.Arc
  private readonly disc: Phaser.GameObjects.Arc
  private readonly icon: Phaser.GameObjects.Image
  private readonly cooldown: Phaser.GameObjects.Text
  private readonly spacePlate: Phaser.GameObjects.Rectangle
  private readonly spaceLabel: Phaser.GameObjects.Text
  private readonly tooltip: Phaser.GameObjects.Container
  private readonly tooltipPanel: Phaser.GameObjects.Graphics
  private readonly tooltipTitle: Phaser.GameObjects.Text
  private readonly tooltipBody: Phaser.GameObjects.Text
  private cooling: boolean | null = null
  private tooltipStatus = ''

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly session: CombatSession,
  ) {
    this.root = scene.add.container(0, 0).setScrollFactor(0).setDepth(15020)
    const center = HUD_BASE.skillSize / 2
    this.halo = scene.add
      .circle(center, center, center - 1, A.cobalt, 0.18)
      .setStrokeStyle(3, A.cobalt, 0.92)
    this.disc = scene.add
      .circle(center, center, center - 7, A.glass, 1)
      .setStrokeStyle(2, A.brass, 0.9)
      .setInteractive({ useHandCursor: true })
    this.icon = scene.add
      .image(center, center - 8, textureKeyFor(scene, SKILL_ART.referenceBook))
      .setDisplaySize(58, 58)
    this.cooldown = hudText(scene, center, center - 6, '', 20, '#ffffff')
      .setOrigin(0.5)
      .setFontStyle('bold')
      .setStroke('#0c1118', 4)
    this.spacePlate = scene.add
      .rectangle(center, HUD_BASE.skillSize - 18, 58, 20, A.charcoal, 0.96)
      .setStrokeStyle(1, A.cobalt, 0.9)
    this.spaceLabel = hudText(scene, center, HUD_BASE.skillSize - 18, 'SPACE', 11, A.white)
      .setOrigin(0.5)
      .setLetterSpacing(1)
    this.tooltip = scene.add.container(76, -18)
    this.tooltipPanel = scene.add.graphics()
    this.tooltipPanel
      .fillStyle(A.ink, 0.96)
      .fillRoundedRect(0, 0, 300, 184, 10)
      .lineStyle(2, A.cobalt, 0.9)
      .strokeRoundedRect(0, 0, 300, 184, 10)
    this.tooltipTitle = scene.add.text(16, 13, '', {
      fontFamily: A.font,
      fontSize: '16px',
      fontStyle: 'bold',
      color: A.pageBlue,
    })
    this.tooltipBody = scene.add.text(16, 42, '', {
      fontFamily: A.font,
      fontSize: '12px',
      color: A.pageBlue,
      lineSpacing: 5,
      wordWrap: { width: 268, useAdvancedWrap: true },
    })
    this.tooltip.add([
      this.tooltipPanel,
      this.tooltipTitle,
      this.tooltipBody,
    ])
    this.tooltip.setVisible(false)

    this.root.add([
      this.halo,
      this.disc,
      this.icon,
      this.cooldown,
      this.spacePlate,
      this.spaceLabel,
      this.tooltip,
    ])
    this.update()
  }

  update(): void {
    const status = this.session.skillStatus()
    if (!status) {
      this.root.setVisible(false)
      return
    }
    this.root.setVisible(true)
    const c = this.scene.cameras.main
    const layout = combatHudLayout(c.width, c.height)
    placeHud(this.root, c, layout.skill)
    const pointer = this.scene.input.activePointer
    const centerX = layout.skill.x + layout.skill.width / 2
    const centerY = layout.skill.y + layout.skill.height / 2
    // 提示层保证至少 82% 的设计字号，避免 640×360 下缩成不可读的小字。
    this.tooltip.setScale(Math.max(layout.skill.scale, 0.82) / layout.skill.scale)
    this.tooltip.setVisible(
      Math.hypot(pointer.x - centerX, pointer.y - centerY) <= layout.skill.width / 2,
    )
    const remainingMs = skillCooldownRemainingMs(status)
    const cooling = !status.ready && status.performance?.active !== true
    if (cooling !== this.cooling) {
      this.cooling = cooling
      this.halo
        .setFillStyle(cooling ? A.ink : A.cobalt, cooling ? 0.2 : 0.18)
        .setStrokeStyle(3, cooling ? A.brass : A.cobalt, cooling ? 0.45 : 0.92)
      this.disc
        .setFillStyle(cooling ? A.charcoal : A.glass, 1)
        .setStrokeStyle(2, cooling ? A.brass : A.brass, cooling ? 0.35 : 0.9)
      if (cooling) this.icon.setTintFill(0x111111)
      else this.icon.clearTint()
      this.spacePlate.setFillStyle(cooling ? 0x111111 : A.charcoal, 0.96)
      this.spaceLabel.setColor(cooling ? '#aeb4c2' : A.white)
    }
    const cooldownLabel = formatSkillCooldown(remainingMs)
    this.cooldown
      .setVisible(cooling)
      .setText(cooldownLabel || '…')
    this.updateTooltip(status)
  }

  private updateTooltip(status: SkillStatus): void {
    const signature = `${status.name}:${status.level}:${status.description ?? ''}:${status.state}:${status.detail}`
    if (signature === this.tooltipStatus) return
    this.tooltipStatus = signature
    this.tooltipTitle.setText(`${status.name} · Lv.${status.level}`)
    this.tooltipBody.setText(skillTooltipLines(status).join('\n'))
  }

  destroy(): void {
    this.root.destroy(true)
  }
}
