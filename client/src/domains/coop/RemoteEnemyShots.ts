import type Phaser from 'phaser'
import type { EnemyShotSnap } from './protocol'

/**
 * 访客侧的敌方弹幕渲染：按房主广播的权威弹幕快照画出发光弹丸。
 * 不参与命中判定（伤害全在房主侧结算），只让访客看到同样的弹幕。
 */
export class RemoteEnemyShots {
  private readonly targets = new Map<number, EnemyShotSnap>()
  private readonly discs = new Map<
    number,
    { disc: Phaser.GameObjects.Arc; radius: number; color: number }
  >()
  private disposed = false

  constructor(private readonly scene: Phaser.Scene) {}

  apply(shots: readonly EnemyShotSnap[]): void {
    if (this.disposed) return
    const next = new Map<number, EnemyShotSnap>()
    for (const shot of shots) next.set(shot.id, shot)
    for (const id of [...this.discs.keys()]) {
      if (!next.has(id)) this.remove(id)
    }
    for (const shot of next.values()) {
      const existing = this.discs.get(shot.id)
      if (existing) {
        this.targets.set(shot.id, shot)
        const color = shot.color ?? 0xff8a5c
        if (existing.radius !== shot.radius || existing.color !== color) {
          existing.disc.setRadius(shot.radius).setFillStyle(color, 0.95)
          existing.radius = shot.radius
          existing.color = color
        }
        continue
      }
      const color = shot.color ?? 0xff8a5c
      const disc = this.scene.add
        .circle(shot.x, shot.y, shot.radius, color, 0.95)
        .setStrokeStyle(2, 0xffffff, 0.85)
        .setDepth(2001)
      this.discs.set(shot.id, { disc, radius: shot.radius, color })
    }
    this.targets.clear()
    for (const [id, shot] of next) this.targets.set(id, shot)
  }

  update(deltaMs: number): void {
    if (this.disposed) return
    const factor = Math.min(1, Math.max(0, deltaMs) / 60)
    for (const [id, entry] of this.discs) {
      const target = this.targets.get(id)
      if (!target) continue
      const disc = entry.disc
      const dx = target.x - disc.x
      const dy = target.y - disc.y
      if (dx * dx + dy * dy > 200 * 200) disc.setPosition(target.x, target.y)
      else disc.setPosition(disc.x + dx * factor, disc.y + dy * factor)
    }
  }

  clear(): void {
    for (const id of [...this.discs.keys()]) this.remove(id)
    this.targets.clear()
  }

  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.clear()
  }

  private remove(id: number): void {
    const entry = this.discs.get(id)
    if (!entry) return
    entry.disc.destroy()
    this.discs.delete(id)
    this.targets.delete(id)
  }
}
