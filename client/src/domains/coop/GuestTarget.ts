/**
 * 房主侧「访客玩家」的受击目标。
 *
 * 敌人 AI 的 PlayerView 只认识「位置 + 半径 + model.takeHit」；
 * 访客在房主世界里没有完整的 Player/物理体，所以用这个轻量目标接收
 * 追踪、近战、弹幕、接触伤害，再把血量变化交回 BattleScene 广播给访客。
 */
import { allocActorId } from '@/core/actor/ActorModel'
import type { HitRequest, HitResult, TickTarget } from '@/core/actor/damage'

export type GuestDamageHandler = (
  amount: number,
  hp: number,
  maxHp: number,
  alive: boolean,
) => void

export class GuestTargetModel implements TickTarget {
  readonly id: number
  readonly spawnSeq: number
  alive = true
  hp: number
  maxHp: number

  constructor(maxHp: number, private readonly onDamage: GuestDamageHandler) {
    this.id = allocActorId()
    this.spawnSeq = this.id
    this.maxHp = Math.max(1, Math.round(maxHp))
    this.hp = this.maxHp
  }

  takeHit(req: HitRequest): HitResult {
    if (!this.alive || !Number.isFinite(req.amount) || req.amount <= 0) {
      return { applied: 0, killed: false, consumed: false }
    }
    const applied = Math.min(this.hp, req.amount)
    this.hp = Math.max(0, this.hp - applied)
    const killed = this.hp <= 0
    if (killed) this.alive = false
    this.onDamage(applied, this.hp, this.maxHp, this.alive)
    return { applied, killed, consumed: false }
  }

  setState(hp: number, maxHp: number, alive: boolean): void {
    if (Number.isFinite(maxHp) && maxHp > 0) this.maxHp = Math.max(1, Math.round(maxHp))
    if (Number.isFinite(hp)) this.hp = Math.max(0, Math.min(this.maxHp, hp))
    this.alive = alive && this.hp > 0
    if (!this.alive) this.hp = 0
  }
}

export class GuestTarget {
  readonly model: GuestTargetModel
  x = 0
  y = 0
  vx = 0
  vy = 0
  radius: number
  alive = true

  constructor(radius: number, maxHp: number, onDamage: GuestDamageHandler) {
    this.radius = radius
    this.model = new GuestTargetModel(maxHp, (amount, hp, nextMaxHp, alive) => {
      this.alive = alive
      onDamage(amount, hp, nextMaxHp, alive)
    })
  }

  setPose(x: number, y: number, vx = 0, vy = 0): void {
    this.x = x
    this.y = y
    this.vx = vx
    this.vy = vy
  }

  setState(hp: number, maxHp: number, alive: boolean): void {
    this.model.setState(hp, maxHp, alive)
    this.alive = this.model.alive
  }
}
