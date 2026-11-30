import Phaser from 'phaser'
import type { BattleScene } from '@/domains/combat/BattleScene'
import { combatUiScale } from '@/domains/combat/bottomHudLayout'

/** 在启用 `skillLab` 的 D1 测试场显示角色、技能等级与难度。 */
export class SkillLabHud {
  private readonly root: Phaser.GameObjects.Container
  private readonly panel: Phaser.GameObjects.Rectangle
  private readonly title: Phaser.GameObjects.Text
  private readonly body: Phaser.GameObjects.Text
  private readonly onF2: (event: KeyboardEvent) => void

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly battle: BattleScene,
    private readonly characterCycle = true,
  ) {
    this.root = scene.add.container(0, 0).setScrollFactor(0).setDepth(15000)
    this.panel = scene.add
      .rectangle(0, 0, 360, 178, 0x101914, 0.96)
      .setOrigin(0)
      .setStrokeStyle(1, 0xd5b274)
    this.title = scene.add.text(12, 9, '技能调试台', {
      fontFamily: 'Microsoft YaHei',
      fontSize: '15px',
      color: '#efd198',
    })
    this.body = scene.add.text(12, 31, '', {
      fontFamily: 'Microsoft YaHei',
      fontSize: '12px',
      color: '#f4e7cc',
      lineSpacing: 4,
    })
    this.root.add([this.panel, this.title, this.body])
    this.onF2 = (event) => {
      if (event.repeat) return
      this.battle.showLabEncounterPrompt()
    }
    scene.input.keyboard?.on('keydown-F2', this.onF2)
    scene.input.keyboard?.addCapture(['F2'])
  }

  update(): void {
    const state = this.battle.skillLabState()
    if (!state) {
      this.root.setVisible(false)
      return
    }
    this.root.setVisible(true)
    const camera = this.scene.cameras.main
    const anchor = this.battle.skillLabHudAnchor()
    if (!anchor) {
      this.root.setVisible(false)
      return
    }
    const compact = camera.width < 900
    const width = compact ? 230 : 360
    const height = compact ? 72 : 178
    const scale = Math.min(
      combatUiScale(camera.width, camera.height),
      (camera.width * 0.58) / width,
    )
    this.panel.setSize(width, height)
    const screenX = compact
      ? Math.max(8, camera.width - 12 - width * scale)
      : anchor.x
    const objectX = compact
      ? camera.width * camera.originX * (1 - 1 / camera.zoom) + screenX / camera.zoom
      : anchor.x
    this.root
      .setScale(scale / camera.zoom)
      .setPosition(objectX, anchor.y)
    this.title.setText(
      `技能调试台 · 难度 ${state.difficultyLabel}`,
    )
    this.body.setText(
      compact
        ? [
            `角色 ${state.characterName} · ${state.skillName} Lv.${state.level}`,
            `${this.characterCycle ? '[ / ] 角色 · ' : ''}- / = 等级 · F2 遭遇 · R 重开`,
            state.lines.at(-1) ?? '',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `角色 ${state.characterName} · ${state.skillName} Lv.${state.level}`,
            `当前难度：${state.difficultyLabel}    PageUp / PageDown 切换（会重开本局）`,
            this.characterCycle
              ? '[ / ] 切换角色    - / = 调整技能等级    F2 预览首次遭遇    R 重开'
              : '- / = 调整技能等级    F2 预览首次遭遇    R 重开',
            ...state.lines,
          ].join('\n'),
    )
  }

  destroy(): void {
    this.scene.input.keyboard?.off('keydown-F2', this.onF2)
    this.root.destroy(true)
  }
}
