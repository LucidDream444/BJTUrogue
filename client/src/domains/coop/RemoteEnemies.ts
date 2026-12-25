import Phaser from 'phaser'
import type { ConfigBundle } from '@/core/config'
import { textureKeyFor } from '@/core/assets'
import type { CombatConfig } from '@/domains/combat/config'
import { bossArt, bossDisplayName } from '@/domains/enemies/presentation/bossArt'
import { bossHealthBarLayout } from '@/domains/enemies/presentation/BossHealthBarLayout'
import type { EnemySnap } from './protocol'

/**
 * 访客侧的远程敌人渲染：把房主广播的权威快照画成**真实的敌人美术**。
 * 访客不跑敌人 AI，只按房主快照里的贴图 / 帧 / 缩放 / 朝向 / 位置复现。
 * 精灵不带物理体，不参与碰撞；血条与首领 HUD 走独立图层。
 */

interface EnemyFallback {
  logicalKey: string
  scale: number
}

interface EnemySprite {
  sprite: Phaser.GameObjects.Sprite
  /** 配置表里的逻辑贴图 key / 缩放，快照缺字段时兜底。 */
  fallbackKey: string
  fallbackScale: number
  /** 当前已应用到精灵上的表现值，用于避免每帧重复 setTexture。 */
  textureKey: string
  frame: number
  scale: number
  flipX: boolean
}

interface BossLabel {
  name: Phaser.GameObjects.Text
  value: Phaser.GameObjects.Text
}

export class RemoteEnemies {
  private readonly targets = new Map<number, EnemySnap>()
  private readonly sprites = new Map<number, EnemySprite>()
  private readonly healthBars: Phaser.GameObjects.Graphics
  private readonly bossRoot: Phaser.GameObjects.Container
  private readonly bossGraphics: Phaser.GameObjects.Graphics
  private readonly bossLabels = new Map<number, BossLabel>()
  private disposed = false

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly bundle: ConfigBundle,
    _cfg: CombatConfig,
  ) {
    this.healthBars = scene.add.graphics().setDepth(4600)
    this.bossRoot = scene.add.container(0, 0).setScrollFactor(0).setDepth(5002)
    this.bossGraphics = scene.add.graphics()
    this.bossRoot.add(this.bossGraphics)
    this.bossRoot.setVisible(false)
  }

  /** 每收到一帧权威敌人快照就调用：同步目标集合，增删精灵。 */
  apply(snaps: EnemySnap[]): void {
    if (this.disposed) return
    const next = new Map<number, EnemySnap>()
    for (const snap of snaps) next.set(snap.id, snap)
    for (const id of [...this.sprites.keys()]) {
      if (!next.has(id)) this.removeSprite(id)
    }
    for (const snap of next.values()) {
      if (!this.sprites.has(snap.id)) this.spawnSprite(snap)
    }
    this.targets.clear()
    for (const [id, snap] of next) this.targets.set(id, snap)
  }

  /** 每帧插值并重绘血条 / 首领 HUD。 */
  update(deltaMs: number): void {
    if (this.disposed) return
    const dtMs = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    const factor = Math.min(1, dtMs / 60)
    for (const [id, entry] of this.sprites) {
      const target = this.targets.get(id)
      if (!target) continue
      const sprite = entry.sprite
      const dx = target.x - sprite.x
      const dy = target.y - sprite.y
      if (dx * dx + dy * dy > 200 * 200) sprite.setPosition(target.x, target.y)
      else sprite.setPosition(sprite.x + dx * factor, sprite.y + dy * factor)
      this.syncVisual(entry, target)
      sprite.setDepth(sprite.y)
    }
    this.drawHealthBars()
  }

  /** 清空所有敌人精灵与血条 / 首领 HUD（换层 / 重置）。 */
  clear(): void {
    for (const id of [...this.sprites.keys()]) this.removeSprite(id)
    this.targets.clear()
    this.clearBossLabels()
    this.healthBars.clear()
    this.bossGraphics.clear()
    this.bossRoot.setVisible(false)
  }

  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.clear()
    this.healthBars.destroy()
    this.bossRoot.destroy()
  }

  private spawnSprite(snap: EnemySnap): void {
    const fallback = this.fallbackFor(snap)
    const textureKey = this.resolveTexture(snap, fallback.logicalKey)
    const frame = this.resolveFrame(textureKey, snap.frame)
    const scale = this.resolveScale(snap, fallback.scale)
    const flipX = snap.flipX ?? (snap.vx ?? 0) < 0
    const sprite = this.scene.add
      .sprite(snap.x, snap.y, textureKey, frame)
      .setOrigin(0.5, 0.5)
      .setScale(scale)
      .setFlipX(flipX)
      .setDepth(snap.y)
    this.sprites.set(snap.id, {
      sprite,
      fallbackKey: fallback.logicalKey,
      fallbackScale: fallback.scale,
      textureKey,
      frame,
      scale,
      flipX,
    })
  }

  private syncVisual(entry: EnemySprite, snap: EnemySnap): void {
    const textureKey = this.resolveTexture(snap, entry.fallbackKey)
    const frame = this.resolveFrame(textureKey, snap.frame)
    if (textureKey !== entry.textureKey) {
      entry.sprite.setTexture(textureKey, frame)
      entry.textureKey = textureKey
      entry.frame = frame
    } else if (frame !== entry.frame) {
      entry.sprite.setFrame(frame)
      entry.frame = frame
    }
    const scale = this.resolveScale(snap, entry.fallbackScale)
    if (scale !== entry.scale) {
      entry.sprite.setScale(scale)
      entry.scale = scale
    }
    const flipX = snap.flipX ?? (snap.vx ?? 0) < 0
    if (flipX !== entry.flipX) {
      entry.sprite.setFlipX(flipX)
      entry.flipX = flipX
    }
  }

  private resolveTexture(snap: EnemySnap, fallbackKey: string): string {
    if (snap.texture && this.scene.textures.exists(snap.texture)) return snap.texture
    return textureKeyFor(this.scene, fallbackKey)
  }

  private resolveFrame(textureKey: string, frame: number | undefined): number {
    if (frame === undefined || !Number.isFinite(frame)) return 0
    const texture = this.scene.textures.get(textureKey)
    return texture.has(String(frame)) ? frame : 0
  }

  private resolveScale(snap: EnemySnap, fallback: number): number {
    return snap.scale !== undefined && Number.isFinite(snap.scale) && snap.scale > 0
      ? snap.scale
      : fallback
  }

  /** 按 kind / gen / 首领档位从配置表取真实贴图与缩放，供快照缺字段时兜底。 */
  private fallbackFor(snap: EnemySnap): EnemyFallback {
    const enemies = this.bundle.enemies
    if (snap.bossStage !== undefined) {
      const art = bossArt(snap.bossStage)
      return {
        logicalKey: art.key,
        scale: snap.bossStage === 3 ? enemies.stage2Boss.visualScale : art.scale,
      }
    }
    if (snap.finalBoss === true) {
      const art = bossArt(9)
      return { logicalKey: art.key, scale: art.scale }
    }
    const defs = enemies.enemies
    switch (snap.kind) {
      case 'splitter': {
        const gens = defs.splitter.generations
        const g = gens[snap.gen] ?? gens[gens.length - 1]!
        return { logicalKey: g.textureKey, scale: g.visualScale }
      }
      case 'tank':
        return { logicalKey: defs.tank.textureKey, scale: defs.tank.visualScale }
      case 'grabber':
        return { logicalKey: defs.grabber.textureKey, scale: defs.grabber.visualScale }
      case 'sprayer':
        return { logicalKey: defs.sprayer.textureKey, scale: defs.sprayer.visualScale }
      case 'muscovy':
        return { logicalKey: defs.muscovy.textureKey, scale: defs.muscovy.visualScale }
      case 'nightmare_cat':
        return { logicalKey: defs.nightmare_cat.textureKey, scale: defs.nightmare_cat.visualScale }
    }
  }

  private isBossHud(snap: EnemySnap): boolean {
    return snap.elite !== true && (snap.bossStage !== undefined || snap.finalBoss === true)
  }

  private drawHealthBars(): void {
    this.healthBars.clear()
    for (const [id, entry] of this.sprites) {
      const snap = this.targets.get(id)
      if (!snap || this.isBossHud(snap)) continue
      const sprite = entry.sprite
      const width = Math.max(28, Math.min(56, (snap.radius ?? 14) * 2))
      const height = 5
      const x = sprite.x - width / 2
      const y = sprite.y - sprite.displayHeight / 2 - 11
      const ratio = Math.max(0, Math.min(1, snap.hp / Math.max(1, snap.maxHp)))
      const color = snap.kind === 'tank' ? 0xff8383 : 0x7cdd8e
      this.healthBars
        .fillStyle(0x050913, 0.95)
        .fillRoundedRect(x - 2, y - 2, width + 4, height + 4, 3)
      this.healthBars.fillStyle(0x293247, 1).fillRect(x, y, width, height)
      if (ratio > 0) this.healthBars.fillStyle(color, 1).fillRect(x, y, width * ratio, height)
    }
    this.drawBossBars()
  }

  private drawBossBars(): void {
    const bosses: EnemySnap[] = []
    for (const snap of this.targets.values()) {
      if (this.sprites.has(snap.id) && this.isBossHud(snap)) bosses.push(snap)
    }
    const aliveIds = new Set(bosses.map((boss) => boss.id))
    for (const [id, label] of this.bossLabels) {
      if (aliveIds.has(id)) continue
      label.name.destroy()
      label.value.destroy()
      this.bossLabels.delete(id)
    }
    this.bossRoot.setVisible(bosses.length > 0)
    this.bossGraphics.clear()
    if (bosses.length === 0) return
    const layout = bossHealthBarLayout(this.scene.cameras.main)
    this.bossRoot.setPosition(layout.x, layout.y).setScale(layout.scale)
    const width = layout.width
    for (let row = 0; row < bosses.length; row++) {
      const boss = bosses[row]!
      const stage = boss.bossStage ?? 9
      const finalBoss = boss.finalBoss === true
      const y = row * 60
      const color = finalBoss ? 0xcb83ff : 0xffae61
      const ratio = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)))
      this.bossGraphics
        .fillStyle(0x091323, 0.96)
        .fillRoundedRect(-10, y - 5, width + 20, 48, 6)
        .lineStyle(1, color, 0.75)
        .strokeRoundedRect(-10, y - 5, width + 20, 48, 6)
        .fillStyle(0x293247, 1)
        .fillRect(0, y + 23, width, 12)
      if (ratio > 0) this.bossGraphics.fillStyle(color, 1).fillRect(0, y + 23, width * ratio, 12)
      let label = this.bossLabels.get(boss.id)
      if (!label) {
        const style = {
          fontFamily: 'Microsoft YaHei, sans-serif',
          fontSize: '14px',
          color: '#fff2df',
        }
        label = {
          name: this.scene.add.text(0, 0, '', style),
          value: this.scene.add.text(0, 0, '', style).setOrigin(1, 0),
        }
        this.bossRoot.add([label.name, label.value])
        this.bossLabels.set(boss.id, label)
      }
      const name = finalBoss
        ? '奶龙'
        : bossDisplayName(stage, this.bundle.enemies.stage2Boss.displayName)
      const layerLabel = `第 ${boss.bossLayer ?? stage} 层`
      label.name
        .setPosition(0, y)
        .setText(finalBoss ? `最终战 · ${name}` : `${layerLabel} · ${name}`)
      label.value.setPosition(width, y).setText(`${Math.ceil(boss.hp)} / ${Math.ceil(boss.maxHp)}`)
    }
  }

  private clearBossLabels(): void {
    for (const label of this.bossLabels.values()) {
      label.name.destroy()
      label.value.destroy()
    }
    this.bossLabels.clear()
  }

  private removeSprite(id: number): void {
    const entry = this.sprites.get(id)
    if (!entry) return
    entry.sprite.destroy()
    this.sprites.delete(id)
    this.targets.delete(id)
  }
}
