import Phaser from 'phaser'

/**
 * 远程玩家幽灵：把对方同步过来的位置画成一颗发光的点 + 名字标签。
 * 不参与物理、不参与战斗 —— 只是「对方在哪儿」的可视化。
 *
 * 首期不依赖任何美术资源（`add.circle` + 文本），接入正式角色立绘时再替换。
 */
export class RemotePlayer {
  private readonly body: Phaser.GameObjects.Arc
  private readonly label: Phaser.GameObjects.Text
  private disposed = false

  constructor(
    scene: Phaser.Scene,
    name: string,
  ) {
    this.body = scene.add
      .circle(0, 0, 12, 0x58dcff, 0.9)
      .setStrokeStyle(2, 0xffffff, 0.9)
      .setDepth(5000)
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

  /** 把幽灵摆到对方的同步位置。 */
  update(x: number, y: number): void {
    if (this.disposed) return
    this.body.setPosition(x, y).setVisible(true)
    this.label.setPosition(x, y - 20).setVisible(true)
  }

  hide(): void {
    if (this.disposed) return
    this.body.setVisible(false)
    this.label.setVisible(false)
  }

  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.body.destroy()
    this.label.destroy()
  }
}
