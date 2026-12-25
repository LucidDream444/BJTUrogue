import Phaser from 'phaser'
import type { GameClock } from '@/core/time'
import type { BalanceConfig } from '@/core/config'
import type { TypedBus } from '@/core/events'
import type { CombatConfig } from '@/domains/combat/config'
import type { CombatEvents } from '@/domains/combat/events'
import { Player } from '@/domains/combat/Player'
import { characterById } from '@/domains/meta/catalog'

/**
 * 远程玩家：把联机对端同步过来的状态交给一个**真实的 `Player`** 渲染。
 *
 * 复用单人模式的角色/动画/持枪表现（新生、大鹅、小红果、演奏家大鹅、弈川），
 * 但它是纯表现壳：物理体不移动、不参与碰撞、不结算伤害、不发总线事件。
 */

export interface RemotePlayerOptions {
  clock: GameClock
  cfg: CombatConfig
  balance: BalanceConfig
  bus: TypedBus<CombatEvents>
  name: string
}

export interface RemotePose {
  x: number
  y: number
  aimX: number
  aimY: number
  moving: boolean
  firing: boolean
  alive: boolean
  hp: number
  maxHp: number
  characterId?: string
  weaponId?: string
}

export class RemotePlayer {
  private readonly player: Player
  private readonly label: Phaser.GameObjects.Text
  private name: string
  private pose: RemotePose | null = null
  private pendingCharacterId: string | undefined
  private shown = false
  private disposed = false
  /** 显示位置：向最新 pose 平滑插值；远距离（换层/传送）直接吸附。 */
  private displayX = 0
  private displayY = 0
  /** 没有有效 aim 时的默认朝向（弧度）。 */
  private facingRad = 0

  constructor(scene: Phaser.Scene, opts: RemotePlayerOptions) {
    this.name = opts.name
    this.player = new Player(scene, opts.clock, opts.cfg, opts.balance, opts.bus, 0, 0)
    // 纯表现：Arcade 不积分速度、不可被推动；BattleScene 不为它注册碰撞。
    this.player.body.moves = false
    this.player.body.setImmovable(true)
    this.player.body.setCollideWorldBounds(false)
    this.player.setRemoteVisible(false)
    this.label = scene.add
      .text(0, 0, opts.name, {
        fontFamily: 'Microsoft YaHei',
        fontSize: '12px',
        color: '#c9f4ff',
        stroke: '#0b1320',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(5001)
      .setVisible(false)
  }

  /** 收到新的对端权威状态；真正的绘制在下一帧 `update()` 里完成。 */
  setPose(pose: RemotePose): void {
    if (this.disposed) return
    if (
      Number.isFinite(pose.aimX) &&
      Number.isFinite(pose.aimY) &&
      (pose.aimX !== pose.x || pose.aimY !== pose.y)
    ) {
      this.facingRad = Math.atan2(pose.aimY - pose.y, pose.aimX - pose.x)
    } else if (this.pose && Number.isFinite(pose.x) && Number.isFinite(pose.y)) {
      const dx = pose.x - this.pose.x
      const dy = pose.y - this.pose.y
      if (dx !== 0 || dy !== 0) this.facingRad = Math.atan2(dy, dx)
    }
    this.pose = { ...pose }
  }

  /** 更新对端角色（决定换皮与名字；未知 id 保持现有名字）。 */
  setCharacter(characterId: string): void {
    if (this.disposed) return
    this.pendingCharacterId = characterId
    const def = characterById(characterId)
    if (def) this.setName(def.name)
  }

  setName(name: string): void {
    if (this.disposed) return
    this.name = name
    this.label.setText(this.name)
  }

  /** 每帧调用：插值位置、驱动真实 Player 绘制、更新头顶名字。 */
  update(deltaMs: number): void {
    if (this.disposed || !this.pose) return
    const pose = this.pose
    const targetX = Number.isFinite(pose.x) ? pose.x : this.displayX
    const targetY = Number.isFinite(pose.y) ? pose.y : this.displayY
    if (!this.shown) {
      this.shown = true
      this.displayX = targetX
      this.displayY = targetY
      this.player.setRemoteVisible(true)
      this.label.setVisible(true)
    }
    const dtMs = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    const dx = targetX - this.displayX
    const dy = targetY - this.displayY
    if (Math.hypot(dx, dy) > 250) {
      this.displayX = targetX
      this.displayY = targetY
    } else {
      const raw = dtMs / 50
      const factor = Math.min(0.5, Math.max(0.35, Number.isFinite(raw) ? raw : 0.4))
      this.displayX += dx * factor
      this.displayY += dy * factor
    }
    let aimX = pose.aimX
    let aimY = pose.aimY
    if (!Number.isFinite(aimX) || !Number.isFinite(aimY)) {
      aimX = this.displayX + Math.cos(this.facingRad) * 32
      aimY = this.displayY + Math.sin(this.facingRad) * 32
    }
    this.player.syncRemote({
      x: this.displayX,
      y: this.displayY,
      aimX,
      aimY,
      moving: pose.moving === true,
      firing: pose.firing === true,
      alive: pose.alive !== false,
      hp: Number.isFinite(pose.hp) ? pose.hp : undefined,
      maxHp: Number.isFinite(pose.maxHp) ? pose.maxHp : undefined,
      characterId: this.pendingCharacterId ?? pose.characterId,
      weaponId: pose.weaponId,
      dtMs,
    })
    this.label.setPosition(this.player.x, this.player.feetY - 34).setVisible(true)
  }

  /** 对端掉线 / 尚未上线：隐藏并丢弃旧状态，下一次 `setPose` 重新出现。 */
  hide(): void {
    if (this.disposed) return
    this.pose = null
    this.shown = false
    this.player.setRemoteVisible(false)
    this.label.setVisible(false)
  }

  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.pose = null
    this.player.destroy()
    this.label.destroy()
  }
}
