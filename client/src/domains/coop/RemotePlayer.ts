import Phaser from 'phaser'
import { displayArt, PLAYER_ART } from '@/domains/combat/Player'

/**
 * 远程玩家：把对方同步过来的位置画成**真实角色立绘**（复用单人模式的渲染），
 * 而不是之前的蓝点。不参与物理、不参与战斗。
 *
 * 首期用默认学生角色的 idle 帧；等角色 id 同步后换成对方真实角色立绘。
 */
export class RemotePlayer {
  private readonly sprite: Phaser.GameObjects.Sprite
  private readonly label: Phaser.GameObjects.Text
  private disposed = false

  constructor(
    scene: Phaser.Scene,
    name: string,
  ) {
    this.sprite = scene.add.sprite(0, 0, '__MISSING').setDepth(5000)
    const art = PLAYER_ART.idle[0]
    if (art) displayArt(this.sprite, art, 0, false, 1, 0)
    this.label = scene.add
      .text(0, 0, name, {
        fontFamily: 'Microsoft YaHei',
        fontSize: '12px',
        color: '#c9f4ff',
        stroke: '#0b1320',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(5001)
    this.hide()
  }

  /** 更新对方显示的名字（收到对方角色 id 后）。 */
  setName(name: string): void {
    if (this.disposed) return
    this.label.setText(name)
  }

  /** 把对方立绘摆到同步位置。 */
  update(x: number, y: number): void {
    if (this.disposed) return
    this.sprite.setPosition(x, y).setVisible(true)
    this.label.setPosition(x, y - 24).setVisible(true)
  }

  hide(): void {
    if (this.disposed) return
    this.sprite.setVisible(false)
    this.label.setVisible(false)
  }

  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.sprite.destroy()
    this.label.destroy()
  }
}
