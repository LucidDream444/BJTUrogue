import { yichuanFrame } from './YichuanAnimation'
import Phaser from 'phaser'
import { D1_ART, D1_ANIMS } from '@/core/d1AssetManifest'
import { textureKeyFor } from '@/core/assets'
import type { GameClock } from '@/core/time'
import type { TypedBus } from '@/core/events'
import type { Unsubscribe } from '@/core/events'
import type { CombatEvents } from './events'
import {
  publicWeaponVisual,
  type CombatConfig,
  type PublicWeaponId,
  type WeaponDef,
  type WeaponMode,
} from './config'
import { PlayerModel, staminaAfterRegen } from './PlayerModel'
import { advancePlayerMovement, type MovementVector } from './MovementForces'
import { aimBand, aimFrame, equippedGrip, shotRecoil } from './AimPose'
import type { PlayerPort } from './EnemyBridge'
import type { BalanceConfig } from '@/core/config'
import { GOOSE_ART, PUBLIC_WEAPON_ART, RED_BERRY_ART } from '@/core/assetManifest'
import { GooseView } from './GooseView'
import { gooseDirection, gooseFrame, goosePose, type GooseDirection } from './GoosePose'
import { RedBerryView } from './RedBerryView'
import { redBerryFrame, redBerryPose } from './RedBerryPose'
type Art = (typeof D1_ART)[number]
/**
 * 新生手上武器贴图的额外缩放。
 * 公共单图是 48×32，按角色 1.3 倍直接挂会明显大于旧整帧图里的枪；
 * 0.5 后尺寸与原来的持枪动画接近。枪口计算也用同一个系数。
 */
const HELD_WEAPON_SCALE = 0.5
/** 联机对端玩家的视觉状态（房主渲染访客 / 访客渲染房主）。 */
export interface RemotePlayerVisualState {
  x: number
  y: number
  aimX: number
  aimY: number
  moving: boolean
  firing: boolean
  alive: boolean
  hp?: number
  maxHp?: number
  characterId?: string
  weaponId?: string
  dtMs: number
}
export const PLAYER_ART = {
  pulseRun: D1_ART.find((a) => a.group === 'pulse_run')!,
  pulseShoot: D1_ART.find((a) => a.group === 'pulse_shoot')!,
  pulseHurt: D1_ART.find((a) => a.group === 'pulse_hurt')!,
  hurt: D1_ART.find((a) => a.group === 'hurt')!,
  sword: D1_ART.find((a) => a.group === '1')!,
  shoot: D1_ART.find((a) => a.group === '2')!,
  runGun: D1_ART.find((a) => a.group === '4')!,
  run: D1_ART.find((a) => a.group === '8')!,
  idle: D1_ART.filter((a) => a.group === '3' && a.frameWidth === 64),
}
function artFrame(art: Art, nowMs: number): number {
  const anim = D1_ANIMS.find((a) => a.textureKey === art.key)
  const frames = anim?.frames ?? [0]
  return frames[Math.floor(nowMs / (1000 / (anim?.frameRate ?? 1))) % frames.length] ?? 0
}
/** Render an exported animation using the shared logical clock, not Sprite's real-time update. */
export function displayArt(
  sprite: Phaser.GameObjects.Sprite,
  art: Art,
  nowMs: number,
  flip = false,
  scale = 1,
  stillFrame?: number,
): void {
  const frame = stillFrame ?? artFrame(art, nowMs)
  const anchor = art.anchors[frame] ?? art.anchors[0]!
  sprite.setTexture(textureKeyFor(sprite.scene, art.key), frame).setFlipX(flip).setScale(scale)
  sprite.setOrigin(flip ? 1 - anchor[0] : anchor[0], anchor[1])
}
export class Player {
  private readonly liquidUnsubs: Unsubscribe[] = []
  readonly model: PlayerModel
  readonly body: Phaser.Physics.Arcade.Body
  readonly sprite: Phaser.GameObjects.Sprite
  /** 新生专用的“手上武器贴图”；高于角色贴图，独立于动画帧。 */
  private readonly weaponSprite: Phaser.GameObjects.Image
  readonly anchor: Phaser.GameObjects.Zone
  private readonly keys: Record<string, Phaser.Input.Keyboard.Key>
  private aimX = 0
  private aimY = 0
  private facingLeft = false
  private moving = false
  private controlVelocity: MovementVector = { x: 0, y: 0 }
  /** 触摸摇杆输出；null = 继续读键盘。 */
  private touchMove: MovementVector | null = null
  private isYichuan = false
  // ---- 联机远端表现（本地玩家不走这些字段） ----
  private remoteCharacterId: string | undefined
  private remoteWeaponId: string | undefined
  private remoteWasDead = false
  private remoteHidden = false
  private remoteHasPosition = false
  private remotePrevX = 0
  private remotePrevY = 0


  private castAt = -Infinity
  showChessCast(): void { this.castAt = this.clock.nowMs }
  private goose: GooseView | null = null
  private redBerry: RedBerryView | null = null
  private berryAimAngle = 0
  private gooseFacing: GooseDirection = 'right'
  private deathAtMs = 0
  private runAnimationMs = 0
  private aimBandValue = 1
  private weaponIdValue: WeaponDef['id'] = 'pencil'
  private weaponVisualIdValue: PublicWeaponId = 'pencil'
  private weaponModeValue: WeaponMode = 'projectile'
  private attackPoseMsValue: number
  maxStamina: number
  stamina: number
  private energyRegenPct = 0
  private lastEnergySpendAt = -Infinity
  private readonly shadow: Phaser.GameObjects.Ellipse
  constructor(
    scene: Phaser.Scene,
    private readonly clock: GameClock,
    private readonly cfg: CombatConfig,
    balance: BalanceConfig,
    bus: TypedBus<CombatEvents>,
    x: number,
    y: number,
  ) {
    this.maxStamina = cfg.player.maxStamina
    this.stamina = this.maxStamina
    this.attackPoseMsValue = cfg.player.attackPoseMs
    this.model = new PlayerModel(
      balance.baseline.player,
      clock,
      cfg.player.hurtMs,
      cfg.player.maxShield,
    )
    this.model.onHurt = (req, hpDamage, shieldDamage) => {
      this.controlVelocity = { x: 0, y: 0 }
      this.body.stop()
      bus.emit('player_hurt', {
        id: this.model.id,
        hpDamage,
        shieldDamage,
        sourceKind: req.sourceKind,
        frameId: req.frameId,
      })
    }
    this.model.iframeMs = balance.baseline.player.iframeMs
    this.liquidUnsubs.push(
      bus.on('player_liquid_changed', (e) => {
        if (e.playerId === this.model.id) this.model.applyLiquidCoating(e.active, e.speedMultiplier)
      }),
      bus.on('player_liquid_drain', (e) => {
        if (e.playerId === this.model.id)
          this.model.takeLiquidDrain(e.amount, e.sourceId, e.frameId, e.nowMs)
      }),
    )
    this.model.protectedUntilMs = clock.nowMs + cfg.player.spawnGraceMs
    const radius = this.model.stats.radius
    this.anchor = scene.add.zone(x, y, radius * 2, radius * 2)
    scene.physics.add.existing(this.anchor)
    this.body = this.anchor.body as Phaser.Physics.Arcade.Body
    this.body.setCircle(radius).setCollideWorldBounds(true)
    this.shadow = scene.add.ellipse(x, y, radius * 2, radius, 0x000000, 0.3)
    this.sprite = scene.add.sprite(
      x,
      y,
      textureKeyFor(scene, PLAYER_ART.shoot.key),
      cfg.player.gunIdleFrame,
    )
    this.weaponSprite = scene.add
      .image(x, y, textureKeyFor(scene, PUBLIC_WEAPON_ART.pencil.texture))
      .setVisible(false)
    // 初始朝右，整帧姿态由鼠标所在的方向档决定。
    this.aimX = x + 1
    this.aimY = y
    this.keys = scene.input.keyboard!.addKeys('W,A,S,D') as Record<
      string,
      Phaser.Input.Keyboard.Key
    >
    this.model.sink = {
      onDamaged: (e) => {
        if (e.amount <= 0) return
        bus.emit('entity_damaged', { ...e, targetKind: 'player', batched: false, tickCount: 1 })
      },
      onKilled: (e) => {
        this.controlVelocity = { x: 0, y: 0 }
        this.deathAtMs = this.clock.realNowMs
        this.body.stop()
        bus.emit('entity_killed', {
          id: e.targetId,
          kind: 'player',
          x: this.x,
          y: this.y,
          sourceId: e.sourceId,
        })
      },
    }
  }
  get weaponId(): WeaponDef['id'] {
    return this.weaponIdValue
  }
  /** 当前瞄准的世界坐标（联机快照 / 对端表现用）。 */
  get aimPosition(): { x: number; y: number } {
    return { x: this.aimX, y: this.aimY }
  }

  setWeapon(weapon: WeaponDef): void {
    this.weaponIdValue = weapon.id
    this.weaponVisualIdValue = publicWeaponVisual(weapon.visualId ?? weapon.id)
    this.weaponModeValue = weapon.mode
    this.attackPoseMsValue =
      weapon.mode === 'melee'
        ? (weapon.swingMs ?? this.cfg.player.attackPoseMs)
        : this.cfg.player.attackPoseMs
    this.weaponSprite.setTexture(
      textureKeyFor(this.sprite.scene, PUBLIC_WEAPON_ART[this.weaponVisualIdValue].texture),
    )
  }

  /** 当前武器是否近战；表现层据此切换挥剑图。 */
  get weaponMode(): WeaponMode {
    return this.weaponModeValue
  }

  /**
   * 近战挥砍方向：从**玩家中心**指向鼠标。
   * 不用 `angle`：那个角度从枪口算起，长枪/长尺会让近战弧线偏到一边。
   */
  get meleeAngle(): number {
    return Math.atan2(this.aimY - this.feetY, this.aimX - this.x)
  }

  /** 只换美术，存档身份和角色战斗数值继续由宿主决定。 */
  setCharacter(characterId: string): void {
    this.isYichuan = characterId === 'yichuan'
    if (characterId === GOOSE_ART.characterId || characterId === 'performer') {
      this.goose ??= new GooseView(this.sprite)
      this.goose.setPerformer(characterId === 'performer')
    }
    else {
      this.goose?.destroy()
      this.goose = null
    }
    if (characterId === RED_BERRY_ART.characterId) this.redBerry ??= new RedBerryView(this.sprite)
    else {
      this.redBerry?.destroy()
      this.redBerry = null
    }
    this.draw()
  }

  get x(): number {
    return this.body.center.x
  }
  get y(): number {
    return this.body.center.y
  }
  get feetY(): number {
    return this.y + this.model.stats.radius
  }
  view(): PlayerPort {
    return {
      model: this.model,
      bite: (amount, sourceId, nowMs) => this.model.takeGrabBite(amount, sourceId, nowMs),
      x: this.x,
      y: this.y,
      vx: this.body.velocity.x,
      vy: this.body.velocity.y,
      radius: this.model.stats.radius,
      alive: this.model.alive,
    }
  }
  /** 设置触摸摇杆方向；传 null 恢复键盘输入。向量不必归一化。 */
  setTouchMove(move: MovementVector | null): void {
    this.touchMove = move === null ? null : { x: move.x, y: move.y }
  }

  move(dtMs: number, enabled: boolean, external: MovementVector = { x: 0, y: 0 }, speedMultiplier = 1): void {
    if (!enabled || !this.model.alive) {
      this.body.stop()
      this.controlVelocity = { x: 0, y: 0 }
      this.moving = false
      this.runAnimationMs = 0
      return
    }
    const dx = this.touchMove?.x ?? (Number(this.keys.D!.isDown) - Number(this.keys.A!.isDown)),
      dy = this.touchMove?.y ?? (Number(this.keys.S!.isDown) - Number(this.keys.W!.isDown))
    this.gooseFacing = gooseDirection(dx, dy, this.gooseFacing)
    // Movement sets the default facing; active mouse fire can override it afterwards.
    if (dx !== 0) this.facingLeft = dx < 0
    const result = advancePlayerMovement(
      this.controlVelocity,
      { x: dx, y: dy },
      this.model.stats.speed * this.model.liquidSpeedMultiplier *
        (Number.isFinite(speedMultiplier) ? Math.max(0, speedMultiplier) : 1),
      this.cfg.player.acceleration,
      this.cfg.player.deceleration,
      dtMs / 1000,
      external,
    )
    this.controlVelocity = result.control
    this.body.setVelocity(result.body.x, result.body.y)
    const speed = Math.hypot(result.body.x, result.body.y)
    this.moving = speed > 1
    if (this.moving) this.runAnimationMs += (Math.max(0, dtMs) * speed) / this.model.stats.speed
    else this.runAnimationMs = 0
  }
  /** 地面技能独占移动，交给 Arcade 物理推进和碰撞；这里不手动积分坐标。 */
  forceMovement(dtMs: number, velocity: MovementVector): void {
    this.controlVelocity = { x: 0, y: 0 }
    if (!this.model.alive) {
      this.body.stop()
      this.moving = false
      this.runAnimationMs = 0
      return
    }
    const vx = Number.isFinite(velocity.x) ? velocity.x : 0
    const vy = Number.isFinite(velocity.y) ? velocity.y : 0
    this.body.setVelocity(vx, vy)
    this.gooseFacing = gooseDirection(vx, vy, this.gooseFacing)
    if (vx !== 0) this.facingLeft = vx < 0
    const speed = Math.hypot(vx, vy)
    this.moving = speed > 1
    this.runAnimationMs = this.moving ? this.runAnimationMs + Math.max(0, dtMs) * speed / this.model.stats.speed : 0
  }
  applyStaminaLimit(maximum: number): void {
    this.maxStamina = maximum
    this.stamina = Math.min(this.stamina, maximum)
  }
  /** 开局应用局外能量成长后直接满能量；局内容量升级仍走 `applyStaminaLimit()` 不补满。 */
  applyRunStartStaminaLimit(maximum: number): void {
    this.maxStamina = maximum
    this.stamina = maximum
  }
  applyEnergyRegenBonus(pct: number): void {
    this.energyRegenPct = Math.max(0, pct)
  }
  advanceStamina(deltaMs: number, firing: boolean, blocked = false): void {
    if (
      blocked ||
      !this.model.alive ||
      this.clock.paused ||
      this.clock.frozen ||
      !Number.isFinite(deltaMs)
    )
      return
    this.stamina = staminaAfterRegen(
      this.stamina,
      this.maxStamina,
      this.cfg.player.staminaRegenPerSec * (!firing && this.cfg.talents && this.clock.nowMs-this.lastEnergySpendAt>=this.cfg.talents.stoppedRegenDelayMs ? this.cfg.talents.stoppedRegenScale : 1),
      this.energyRegenPct,
      deltaMs,
    )
  }

  restoreStamina(amount: number): number {
    if (
      !this.model.alive ||
      this.clock.paused ||
      this.clock.frozen ||
      !Number.isFinite(amount) ||
      amount <= 0
    )
      return 0
    const restored = Math.min(amount, this.maxStamina - this.stamina)
    this.stamina += restored
    return restored
  }

  spendStamina(amount: number): boolean {
    if(amount>0)this.lastEnergySpendAt=this.clock.nowMs
    if (
      !Number.isFinite(amount) ||
      amount < 0 ||
      !this.model.alive ||
      this.clock.paused ||
      this.clock.frozen
    )
      return false
    if (this.stamina < amount) return false
    this.stamina -= amount
    return true
  }
  aim(worldX: number, worldY: number, faceTarget = false): void {
    this.aimX = worldX
    this.aimY = worldY
    // Mirror the complete equipped pose toward the cursor; a deadzone prevents vertical-aim flicker.
    const offset = worldX - this.x
    if (faceTarget || Math.abs(offset) > this.cfg.player.facingDeadzonePx)
      this.facingLeft = offset < 0
    this.aimBandValue = aimBand(
      this.cfg.aimArt,
      offset,
      worldY - (this.feetY - this.cfg.aimArt.aimOriginOffsetY * this.cfg.player.visualScale),
      this.aimBandValue,
    )
  }
  /**
   * 远端玩家同步：用对端发来的状态驱动**同一套**角色 / 动画 / 持枪渲染。
   * 不结算伤害、不发总线事件；只改表现状态。
   */
  syncRemote(state: RemotePlayerVisualState): void {
    if (state.characterId !== undefined && state.characterId !== this.remoteCharacterId) {
      this.remoteCharacterId = state.characterId
      this.setCharacter(state.characterId)
      if (this.remoteHidden) this.hideRemoteVisuals()
    }
    if (state.weaponId !== undefined && state.weaponId !== this.remoteWeaponId) {
      this.remoteWeaponId = state.weaponId
      const weapon = this.cfg.weapons.find((w) => w.id === state.weaponId)
      if (weapon) this.setWeapon(weapon)
    }
    const x = Number.isFinite(state.x) ? state.x : this.x
    const y = Number.isFinite(state.y) ? state.y : this.y
    this.body.reset(x, y)
    this.aimX = Number.isFinite(state.aimX) ? state.aimX : this.aimX
    this.aimY = Number.isFinite(state.aimY) ? state.aimY : this.aimY
    // 与 `aim()` 同一套朝向死区与瞄准带公式。
    const offset = this.aimX - this.x
    if (Math.abs(offset) > this.cfg.player.facingDeadzonePx) this.facingLeft = offset < 0
    this.aimBandValue = aimBand(
      this.cfg.aimArt,
      offset,
      this.aimY - (this.feetY - this.cfg.aimArt.aimOriginOffsetY * this.cfg.player.visualScale),
      this.aimBandValue,
    )
    const alive = state.alive
    this.moving = state.moving && alive
    if (this.moving) {
      const dtMs = Number.isFinite(state.dtMs) ? Math.max(0, state.dtMs) : 0
      const speed = this.model.stats.speed
      const speedFactor = Number.isFinite(speed) && speed > 0 ? speed / 260 : 1
      this.runAnimationMs += dtMs * speedFactor
      if (this.remoteHasPosition)
        this.gooseFacing = gooseDirection(x - this.remotePrevX, y - this.remotePrevY, this.gooseFacing)
    } else {
      this.runAnimationMs = 0
    }
    this.remotePrevX = x
    this.remotePrevY = y
    this.remoteHasPosition = true
    this.model.alive = alive
    if (state.hp !== undefined && Number.isFinite(state.hp)) this.model.hp = Math.max(0, state.hp)
    if (
      state.maxHp !== undefined &&
      Number.isFinite(state.maxHp) &&
      state.maxHp > 0 &&
      state.maxHp !== this.model.stats.maxHp
    )
      this.model.stats = { ...this.model.stats, maxHp: state.maxHp }
    if (!alive) {
      if (!this.remoteWasDead) {
        this.remoteWasDead = true
        this.deathAtMs = this.clock.realNowMs
      }
      this.moving = false
      this.runAnimationMs = 0
    } else {
      this.remoteWasDead = false
    }
    if (state.firing && alive) {
      this.model.attackUntilMs = this.clock.nowMs + Math.max(80, this.attackPoseMsValue)
    } else {
      this.model.attackUntilMs = 0
    }
    this.model.hurtUntilMs = 0
    this.draw()
  }

  /** 显隐远端玩家（对端未上线 / 掉线时隐藏全部图层）。 */
  setRemoteVisible(visible: boolean): void {
    this.remoteHidden = !visible
    if (!visible) {
      this.hideRemoteVisuals()
      return
    }
    this.sprite.setVisible(true)
    this.shadow.setVisible(true)
    if (this.goose) this.goose.neck.setVisible(true)
    // weaponSprite / 大鹅的枪与礼帽 / 小红果的枪由下一次 draw() 按当前状态决定显隐。
  }

  private hideRemoteVisuals(): void {
    this.sprite.setVisible(false)
    this.weaponSprite.setVisible(false)
    this.shadow.setVisible(false)
    if (this.goose) {
      this.goose.neck.setVisible(false)
      this.goose.gun.setVisible(false)
      this.goose.hat.setVisible(false)
    }
    this.redBerry?.gun.setVisible(false)
  }
  /** Body layers for a cosmetic boss snapshot; weapon stays a separately mounted asset. */
  appearanceLayers(): readonly (
    | Phaser.GameObjects.Sprite
    | Phaser.GameObjects.Image
  )[] {
    if (!this.goose) return [this.sprite]
    return this.goose.hat.visible
      ? [this.sprite, this.goose.neck, this.goose.hat]
      : [this.sprite, this.goose.neck]
  }
  get angle(): number {
    // 鼠标在长脖子内侧时也保持枪管方向，不能从枪口反算后突然倒射。
    if (this.goose) return this.goosePose().angle
    if (this.redBerry) return this.redBerryPose().angle
    const muzzle = this.muzzle()
    return Math.atan2(this.aimY - muzzle.y, this.aimX - muzzle.x)
  }
  private visualPose() {
    const art = this.cfg.aimArt
    const elapsed =
      this.clock.nowMs < this.model.attackUntilMs
        ? Math.max(0, this.clock.nowMs - (this.model.attackUntilMs - this.attackPoseMsValue))
        : null
    const pose = aimFrame(art, this.aimBandValue, this.moving, this.runAnimationMs)
    const recoil = shotRecoil(art, elapsed, this.attackPoseMsValue, this.facingLeft)
    return {
      ...pose,
      position: { x: this.x + recoil.x, y: this.feetY + recoil.y },
      // 新生只保留原有的一套瞄准动画；武器不再按 id 换整帧图，改为手上叠贴图。
      key: 'player_pencil_aim_' + pose.sheet + '_' + pose.state,
    }
  }
  muzzle(): { x: number; y: number } {
    if (this.isYichuan) {
      if (this.weaponId !== 'go_stone' && this.weaponModeValue !== 'melee') return this.yichuanWeaponPose().muzzle
      const angle = Math.atan2(this.aimY - (this.feetY-32), this.aimX-this.x)
      return { x: this.x+Math.cos(angle)*22, y: this.feetY-32+Math.sin(angle)*22 }
    }
    if (this.goose) return this.goosePose().muzzle
    if (this.redBerry) return this.redBerryPose().muzzle
    const pose = this.visualPose()
    const art = PUBLIC_WEAPON_ART[this.weaponVisualIdValue]
    const scale = this.cfg.player.visualScale * art.visualScale * HELD_WEAPON_SCALE
    const grip = equippedGrip(
      this.cfg.aimArt,
      pose,
      pose.position,
      this.cfg.player.visualScale,
      this.facingLeft,
    )
    // 枪口固定落在「手 → 鼠标」射线上：与 `drawHeldWeapon` 用同一个变换。
    const aimAngle = Math.atan2(this.aimY - grip.y, this.aimX - grip.x)
    const flipY = Math.cos(aimAngle) < 0
    const localX = (art.muzzle[0] - art.grip[0]) * scale
    const localY = (art.muzzle[1] - art.grip[1]) * scale * (flipY ? -1 : 1)
    const length = Math.hypot(localX, localY)
    return {
      x: grip.x + Math.cos(aimAngle) * length,
      y: grip.y + Math.sin(aimAngle) * length,
    }
  }
  draw(): void {
    if (this.remoteHidden) return
    this.model.syncState(this.moving)
    // ★ 新增（2026-11-04，用户「角色一/三走路还是卡」）：**视觉位置与相机同一个像素栅格**。
    //
    // 相机是 `startFollow(..., roundPixels = true, …)` + 整数缩放（`fitCamera()`）：
    // 它的取景位置每帧被取整到**整数世界像素**，而角色原先画在 `body.center` 的**亚像素**位置上。
    // 两者错开 ⇒ 屏幕上的角色相对地面每帧来回摆 ±0.5px（实测：新生 260px/s 时
    // −0.43 / +0.58 交替；大鹅因为 +20% 速度恰好是 2.08px/帧，反而几乎不动 = 看起来不卡）。
    // 这里只把**画的那个位置**取整（物理、命中、枪口全都不动），于是角色和世界落在同一个
    // 1px 栅格上：不再来回摆，代价是角色自身以 1/2px 的整台阶前进（像素游戏的常规做法）。
    const vx = Math.round(this.x)
    const vy = Math.round(this.feetY)
    const hurt = this.model.alive && this.clock.nowMs < this.model.hurtUntilMs
    if (this.isYichuan) {
      const now = this.clock.nowMs, dy = this.aimY-(vy-32), dx = Math.abs(this.aimX-vx)
      const timing = this.sprite.scene.cache.json.get('yichuan.json').animation
      const band = Math.abs(dy) > dx*.45 ? (dy < 0 ? 1 : 2) : 0

      const cast=now-this.castAt, firing=now<this.model.attackUntilMs
      const stone=this.weaponId==='go_stone', ranged=this.weaponModeValue!=='melee'
      let texture='yichuan-movement', row=0, frame=this.moving ? yichuanFrame(now,timing.idleMs,8) : 0, flip=this.facingLeft
      if(!this.model.alive){row=5;frame=yichuanFrame(this.clock.realNowMs-this.deathAtMs,timing.deathMs,8,false)}
      else if(hurt){row=4;frame=yichuanFrame(now-this.model.hurtAtMs,timing.hurtMs,8,false)}

      else if(stone){
        // Keep locomotion independent of the throw: firing must never replace running legs.
        const step=yichuanFrame(this.runAnimationMs,timing.runMs,8)
        texture='yichuan-stone-attacks';row=this.moving ? 3+band*8+step : band
        frame=cast<timing.castMs*6 ? yichuanFrame(cast,timing.castMs*6/8,8,false) : firing ? yichuanFrame(now-(this.model.attackUntilMs-this.attackPoseMsValue),this.attackPoseMsValue/8,8,false) : 0
      } else if(firing && !ranged){
        texture='yichuan-poses';row=5;frame=yichuanFrame(now-(this.model.attackUntilMs-this.attackPoseMsValue),this.attackPoseMsValue/6,6,false)
      } else if(!stone && ranged){
        texture='yichuan-gun';row=0;frame=this.yichuanWeaponPose().frame
      }else if(this.moving){
        const walking=Math.hypot(this.body.velocity.x,this.body.velocity.y)<this.model.stats.speed*.75
        row=walking?1:this.facingLeft?3:2;frame=yichuanFrame(this.runAnimationMs,walking?timing.walkMs:timing.runMs,8)
        if(row===3)flip=false
      }
      this.sprite.setTexture(texture,row*8+frame).setPosition(vx,vy).setOrigin(.5,88/96)
        .setScale(this.cfg.player.visualScale*.8).setDepth(this.feetY).setFlipX(flip).setRotation(0).setAlpha(1)
      if (hurt) this.sprite.setTint(0xffb5b5); else this.sprite.clearTint()
      this.sprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
      if (texture === 'yichuan-gun') {
        const pose = this.yichuanWeaponPose()
        const art = PUBLIC_WEAPON_ART[this.weaponVisualIdValue]
        this.weaponSprite.setTexture(textureKeyFor(this.sprite.scene, art.texture))
          .setOrigin(art.grip[0]/art.size[0],art.grip[1]/art.size[1])
          .setPosition(pose.x,pose.y).setScale(pose.scale).setFlip(false,pose.flipY)
          .setRotation(pose.rotation).setDepth(this.feetY+0.1).setVisible(true).setAlpha(1).clearTint()
        this.weaponSprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
      } else this.weaponSprite.setVisible(false)
      this.shadow.setPosition(vx,vy).setDepth(this.feetY-1)
      return
    }
    if (this.redBerry) {
      const attack = this.clock.nowMs < this.model.attackUntilMs
      const action = !this.model.alive ? 'death' : hurt ? 'hurt' : attack ? 'shoot' : this.moving ? 'run' : 'idle'
      const elapsed = !this.model.alive ? this.clock.realNowMs - this.deathAtMs
        : hurt ? this.clock.nowMs - this.model.hurtAtMs
        : attack ? this.clock.nowMs - (this.model.attackUntilMs - this.attackPoseMsValue)
        : this.moving ? this.runAnimationMs : this.clock.nowMs
      const duration = hurt ? this.cfg.player.hurtMs : attack ? this.attackPoseMsValue : undefined
      const pose = this.redBerryPose({ x: vx, y: vy })
      this.berryAimAngle = pose.angle
      this.redBerry.draw(pose, redBerryFrame(action, elapsed, duration),
        this.cfg.player.visualScale * RED_BERRY_ART.visualScale, this.weaponVisualIdValue, this.model.alive,
        hurt && this.clock.nowMs - this.model.hurtAtMs < this.cfg.feedback.hurtFlashMs)
      this.weaponSprite.setVisible(false)
      this.shadow.setPosition(vx, vy).setDepth(this.feetY - 1)
      return
    }
    if (this.goose) {
      const attack = this.clock.nowMs < this.model.attackUntilMs
      const action = !this.model.alive ? 'death' : hurt ? 'hurt' : attack ? 'shoot' : this.moving ? 'run' : 'idle'
      // 死亡后玩法时钟立即暂停；倒地收尾仅使用表现时间，不推进任何战斗状态。
      const elapsed = !this.model.alive ? this.clock.realNowMs - this.deathAtMs
        : hurt ? this.clock.nowMs - this.model.hurtAtMs
        : attack ? this.clock.nowMs - (this.model.attackUntilMs - this.attackPoseMsValue)
        : this.moving ? this.runAnimationMs : this.clock.nowMs
      const duration = hurt ? this.cfg.player.hurtMs : attack ? this.attackPoseMsValue : undefined
      this.goose.draw({ x: vx, y: vy }, this.gooseFacing, gooseFrame(action, elapsed, duration),
        this.cfg.player.visualScale * GOOSE_ART.visualScale, { x: this.aimX, y: this.aimY },
        this.weaponVisualIdValue, this.model.alive,
        hurt && this.clock.nowMs - this.model.hurtAtMs < this.cfg.feedback.hurtFlashMs)
      this.weaponSprite.setVisible(false)
      this.shadow.setPosition(vx, vy).setDepth(this.feetY - 1)
      return
    }
    const pose = this.visualPose(),
      art = this.cfg.aimArt
    const anchorX = (art.anchor[0] * art.frameWidth + art.render.offset[0]) / art.render.frameWidth
    const anchorY =
      (art.anchor[1] * art.frameHeight + art.render.offset[1]) / art.render.frameHeight
    this.sprite
      .setPosition(Math.round(pose.position.x), Math.round(pose.position.y))
      .setDepth(this.feetY)
      .setTexture(textureKeyFor(this.sprite.scene, pose.key), pose.frame)
      .setFlipX(this.facingLeft)
      .setScale(this.cfg.player.visualScale)
      .setOrigin(this.facingLeft ? 1 - anchorX : anchorX, anchorY)
    if (hurt) {
      // 新生只保留原有受击动画；不再按武器换整帧图。
      const hurtArt = PLAYER_ART.hurt
      const frames = D1_ANIMS.find((a) => a.textureKey === hurtArt.key)!.frames
      const progress = Phaser.Math.Clamp(
        (this.clock.nowMs - this.model.hurtAtMs) / this.cfg.player.hurtMs,
        0,
        1,
      )
      const frame = frames[Math.min(frames.length - 1, Math.floor(progress * frames.length))]!
      this.sprite.setPosition(vx, vy)
      displayArt(
        this.sprite,
        hurtArt,
        this.clock.nowMs,
        this.facingLeft,
        this.cfg.player.visualScale,
        frame,
      )
    }
    this.sprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
    this.sprite
      .setRotation(this.model.alive ? 0 : -Math.PI / 2)
      .setAlpha(this.model.alive ? 1 : 0.45)
    if (hurt && this.clock.nowMs - this.model.hurtAtMs < this.cfg.feedback.hurtFlashMs)
      this.sprite.setTint(0xffb5b5)
    else this.sprite.clearTint()
    this.drawHeldWeapon(pose, hurt)
    this.shadow.setPosition(vx, vy).setDepth(this.feetY - 1)
  }

  /** 把当前武器贴图固定接在瞄准动画的手上；枪层高于角色层。 */
  private yichuanWeaponPose() {
    const cfg = this.sprite.scene.cache.json.get('yichuan.json').art
    const now = this.clock.nowMs
    const elapsed = now - (this.model.attackUntilMs-this.attackPoseMsValue)
    const firing = now < this.model.attackUntilMs
    const frame = this.moving ? 4+yichuanFrame(this.runAnimationMs,cfg.armedRunMs,4)
      : firing ? yichuanFrame(elapsed,this.attackPoseMsValue/4,4,false) : 0
    const bodyScale = this.cfg.player.visualScale*.8
    const grip = cfg.grips[frame] as [number,number]
    const sign = this.facingLeft ? -1 : 1
    let x = Math.round(this.x) + sign*(grip[0]-48)*bodyScale
    let y = Math.round(this.feetY) + (grip[1]-88)*bodyScale
    const angle = Math.atan2(this.aimY-y,this.aimX-x)
    const recoil = firing ? cfg.recoilPx*Math.sin(Math.PI*Math.min(1,Math.max(0,elapsed/this.attackPoseMsValue))) : 0
    x -= Math.cos(angle)*recoil; y -= Math.sin(angle)*recoil
    const art = PUBLIC_WEAPON_ART[this.weaponVisualIdValue]
    const scale = bodyScale*cfg.weaponScale*art.visualScale
    const flipY = Math.cos(angle)<0
    const localX = (art.muzzle[0]-art.grip[0])*scale
    const localY = (art.muzzle[1]-art.grip[1])*scale*(flipY ? -1 : 1)
    const rotation = angle-Math.atan2(localY,localX)
    return {frame,x,y,scale,flipY,rotation,muzzle:{
      x:x+localX*Math.cos(rotation)-localY*Math.sin(rotation),
      y:y+localX*Math.sin(rotation)+localY*Math.cos(rotation)}}
  }
  private drawHeldWeapon(
    pose: ReturnType<Player['visualPose']>,
    hurt: boolean,
  ): void {
    if (!this.model.alive || hurt) {
      this.weaponSprite.setVisible(false)
      return
    }
    const art = PUBLIC_WEAPON_ART[this.weaponVisualIdValue]
    const scale = this.cfg.player.visualScale * art.visualScale * HELD_WEAPON_SCALE
    const grip = equippedGrip(
      this.cfg.aimArt,
      pose,
      pose.position,
      this.cfg.player.visualScale,
      this.facingLeft,
    )
    const aimAngle = Math.atan2(this.aimY - grip.y, this.aimX - grip.x)
    const flipY = Math.cos(aimAngle) < 0
    const localX = (art.muzzle[0] - art.grip[0]) * scale
    const localY = (art.muzzle[1] - art.grip[1]) * scale * (flipY ? -1 : 1)
    const rotation = aimAngle - Math.atan2(localY, localX)
    this.weaponSprite
      .setTexture(textureKeyFor(this.sprite.scene, art.texture))
      .setOrigin(art.grip[0] / art.size[0], art.grip[1] / art.size[1])
      .setPosition(grip.x, grip.y)
      .setScale(scale)
      .setFlip(false, flipY)
      .setRotation(rotation)
      .setDepth(this.feetY + 0.1)
      .setVisible(true)
      .setAlpha(1)
      .clearTint()
    this.weaponSprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
  }
  clearMovementInertia(): void {
    this.controlVelocity = { x: 0, y: 0 }
  }
  clearInput(): void {
    this.touchMove = null
    this.clearMovementInertia()
    for (const key of Object.values(this.keys)) key.reset()
    this.body.stop()
  }
  private goosePose() {
    return goosePose({ x: this.x, y: this.feetY }, this.gooseFacing,
      this.cfg.player.visualScale * GOOSE_ART.visualScale, { x: this.aimX, y: this.aimY })
  }
  private redBerryPose(feet: { x: number; y: number } = { x: this.x, y: this.feetY }) {
    const attack = this.model.alive && this.clock.nowMs < this.model.attackUntilMs
    return redBerryPose({
      feet, aim: { x: this.aimX, y: this.aimY },
      scale: this.cfg.player.visualScale * RED_BERRY_ART.visualScale,
      weapon: this.weaponVisualIdValue, moving: this.moving && this.model.alive,
      runElapsedMs: this.runAnimationMs,
      attackElapsedMs: attack ? this.clock.nowMs - (this.model.attackUntilMs - this.attackPoseMsValue) : null,
      attackDurationMs: this.attackPoseMsValue, previousAngle: this.berryAimAngle,
    })
  }
  destroy(): void {
    for (const off of this.liquidUnsubs) off()
    this.model.sink = null
    this.model.onHurt = null
    this.goose?.destroy()
    this.redBerry?.destroy()
    this.sprite.destroy()
    this.weaponSprite.destroy()
    this.shadow.destroy()
    this.anchor.destroy()
  }
}



