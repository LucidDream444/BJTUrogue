import Phaser from 'phaser'
import { explosionPose } from './YichuanAnimation'

/** Fixed-size pool. Game-clock advancement, no scene timers or independent animations. */
export class ChessEffects {
  private readonly pool: { sprite: Phaser.GameObjects.Sprite; started: number; row: number }[] = []
  private serial = 0
  constructor(
    private scene: Phaser.Scene,
    private frameMs: number,
    private capacity: number,
  ) {}
  emit(x: number, y: number, row: number, now: number, radius: number) {
    let slot = this.pool.find((p) => !p.sprite.active)
    if (!slot && this.pool.length < this.capacity) {
      slot = { sprite: this.scene.add.sprite(x, y, 'yichuan-explosions'), started: now, row }
      this.pool.push(slot)
    }
    slot ??= this.pool[this.serial++ % this.pool.length]!
    slot.started = now
    slot.row = row
    slot.sprite
      .setActive(true)
      .setVisible(true)
      .setPosition(x, y)
      .setDepth(y + 1)
      .setOrigin(0.5)
      .setScale((radius * 2) / 128)
      .setAlpha(1)
      .setFrame(row * 8)
    slot.sprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
  }
  update(now: number) {
    for (const s of this.pool) {
      if (!s.sprite.active) continue
      const p = explosionPose(now - s.started, this.frameMs)
      s.sprite.setFrame(s.row * 8 + p.frame).setAlpha(p.alpha)
      if (p.done) s.sprite.setActive(false).setVisible(false)
    }
  }
  clear() {
    for (const s of this.pool) s.sprite.setActive(false).setVisible(false)
  }
  destroy() {
    for (const s of this.pool) s.sprite.destroy()
    this.pool.length = 0
  }
}
