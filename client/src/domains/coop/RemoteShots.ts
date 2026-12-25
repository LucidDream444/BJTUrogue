import Phaser from 'phaser'
import { PROJECTILE_ART } from '@/core/assetManifest'
import { textureKeyFor } from '@/core/assets'
import { LEGACY_WEAPON_IDS, type CombatConfig, type WeaponDef } from '@/domains/combat/config'
import type { ShotSnap } from './protocol'

/**
 * 访客侧的远程子弹渲染：把房主广播的 `ShotSnap[]` 画成和房主一致的弹丸贴图 / 颜色 / 旋转。
 * 不参与命中判定，只做表现。
 */

interface ShotSprite {
  sprite: Phaser.GameObjects.Sprite
  weaponId: string
}

export class RemoteShots {
  private readonly targets = new Map<number, ShotSnap>()
  private readonly sprites = new Map<number, ShotSprite>()
  private disposed = false

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly cfg: CombatConfig,
  ) {}

  /** 每收到一帧房主子弹快照就调用：同步集合，增删精灵。 */
  apply(shots: ShotSnap[]): void {
    if (this.disposed) return
    const next = new Map<number, ShotSnap>()
    for (const shot of shots) next.set(shot.id, shot)
    for (const id of [...this.sprites.keys()]) {
      if (!next.has(id)) this.removeShot(id)
    }
    for (const shot of next.values()) {
      if (!this.sprites.has(shot.id)) this.spawnShot(shot)
    }
    this.targets.clear()
    for (const [id, shot] of next) this.targets.set(id, shot)
  }

  /** 每帧插值位置并同步旋转。 */
  update(deltaMs: number): void {
    if (this.disposed) return
    const dtMs = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    const factor = Math.min(1, dtMs / 60)
    for (const [id, entry] of this.sprites) {
      const target = this.targets.get(id)
      if (!target) continue
      if (entry.weaponId !== target.weaponId) this.applyVisual(entry, target)
      const sprite = entry.sprite
      const dx = target.x - sprite.x
      const dy = target.y - sprite.y
      if (dx * dx + dy * dy > 200 * 200) sprite.setPosition(target.x, target.y)
      else sprite.setPosition(sprite.x + dx * factor, sprite.y + dy * factor)
      sprite.setRotation(this.rotationFor(target))
    }
  }

  clear(): void {
    for (const id of [...this.sprites.keys()]) this.removeShot(id)
    this.targets.clear()
  }

  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.clear()
  }

  private weaponDef(weaponId: string): WeaponDef | undefined {
    return this.cfg.weapons.find((weapon) => weapon.id === weaponId)
  }

  private logicalKeyFor(weaponId: string, weaponDef: WeaponDef | undefined): string {
    return weaponDef?.projectileArt ?? PROJECTILE_ART[weaponId] ?? 'bullet_default'
  }

  private rotationFor(shot: ShotSnap): number {
    const legacy = (LEGACY_WEAPON_IDS as readonly string[]).includes(shot.weaponId)
    return shot.weaponId === 'pulse' || !legacy ? shot.angle : 0
  }

  private spawnShot(shot: ShotSnap): void {
    const weaponDef = this.weaponDef(shot.weaponId)
    const logicalKey = this.logicalKeyFor(shot.weaponId, weaponDef)
    const sprite = this.scene.add
      .sprite(shot.x, shot.y, textureKeyFor(this.scene, logicalKey))
      .setDepth(2000)
      .setScale(1)
    sprite.setRotation(this.rotationFor(shot))
    if (weaponDef) sprite.setTint(weaponDef.color)
    else sprite.clearTint()
    this.sprites.set(shot.id, { sprite, weaponId: shot.weaponId })
  }

  private applyVisual(entry: ShotSprite, shot: ShotSnap): void {
    const weaponDef = this.weaponDef(shot.weaponId)
    const logicalKey = this.logicalKeyFor(shot.weaponId, weaponDef)
    entry.sprite.setTexture(textureKeyFor(this.scene, logicalKey)).setScale(1)
    if (weaponDef) entry.sprite.setTint(weaponDef.color)
    else entry.sprite.clearTint()
    entry.weaponId = shot.weaponId
  }

  private removeShot(id: number): void {
    const entry = this.sprites.get(id)
    if (!entry) return
    entry.sprite.destroy()
    this.sprites.delete(id)
    this.targets.delete(id)
  }
}
