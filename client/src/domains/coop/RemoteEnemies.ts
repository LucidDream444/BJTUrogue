import Phaser from 'phaser'
import type { EnemySnap } from './protocol'
import { diffEnemies } from './snapshot'

/**
 * 远程敌人渲染：把房主广播的敌人权威快照画成幽灵（红点 + 血量条）。
 * 访客侧用 —— 它自己不模拟敌人，只把房主世界的敌人「照出来」。
 *
 * 首期用几何图形占位（`add.circle` / 血条），接入正式敌人美术时再换。
 */
export class RemoteEnemies {
  private last: EnemySnap[] = []
  private readonly ghosts = new Map<number, { body: Phaser.GameObjects.Arc; hp: Phaser.GameObjects.Rectangle }>()
  private disposed = false

  constructor(private readonly scene: Phaser.Scene) {}

  /** 每帧喂一帧权威快照，内部做差分，只更新有变化的敌人。 */
  apply(snaps: EnemySnap[]): void {
    if (this.disposed) return
    const d = diffEnemies(this.last, snaps)
    for (const id of d.removed) this.removeGhost(id)
    for (const e of d.spawned) this.spawnGhost(e)
    for (const e of d.updated) this.updateGhost(e)
    this.last = snaps
  }

  clear(): void {
    for (const id of [...this.ghosts.keys()]) this.removeGhost(id)
    this.last = []
  }

  private spawnGhost(e: EnemySnap): void {
    const body = this.scene.add
      .circle(e.x, e.y, 13, 0xff6b6b, 0.9)
      .setStrokeStyle(2, 0xffffff, 0.85)
      .setDepth(5000)
    const hp = this.scene.add
      .rectangle(e.x, e.y - 20, 26, 4, 0x5cff7d)
      .setStrokeStyle(1, 0x0b1320)
      .setDepth(5001)
    this.ghosts.set(e.id, { body, hp })
  }

  private updateGhost(e: EnemySnap): void {
    const g = this.ghosts.get(e.id)
    if (!g) return this.spawnGhost(e)
    g.body.setPosition(e.x, e.y)
    g.hp.setPosition(e.x, e.y - 20)
    const ratio = e.maxHp > 0 ? Math.max(0, Math.min(1, e.hp / e.maxHp)) : 0
    g.hp.setScale(ratio, 1)
    g.hp.setFillStyle(ratio > 0.5 ? 0x5cff7d : ratio > 0.25 ? 0xffd166 : 0xff6b6b)
  }

  private removeGhost(id: number): void {
    const g = this.ghosts.get(id)
    if (!g) return
    g.body.destroy()
    g.hp.destroy()
    this.ghosts.delete(id)
  }

  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.clear()
  }
}
