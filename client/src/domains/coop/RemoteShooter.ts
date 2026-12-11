/**
 * 访客的「远程射手」：房主侧用来给访客开火的一套极简 Player 替身。
 *
 * 它只提供 `Weapons` 需要的那一小撮成员（位置/朝向/耐力/枪口/模型），
 * 让房主能把访客的火力**复用现有武器系统**打到权威敌人上 —— 这就是
 * 「方案 1：房主侧给访客开一套远程武器」，而不用为访客真的造一个完整 `Player`。
 *
 * 注意：这是运行时替身，不是产品 Player；模型上的血/受击状态都是占位。
 */

export interface RemoteShooterModel {
  alive: boolean
  hurtUntilMs: number
  attackUntilMs: number
  restoreFromPickup: (kind: 'health' | 'shield', amount: number) => number
}

export class RemoteShooter {
  x = 0
  feetY = 0
  angle = 0

  readonly model: RemoteShooterModel = {
    alive: true,
    hurtUntilMs: 0,
    attackUntilMs: 0,
    restoreFromPickup: () => 0,
  }

  get meleeAngle(): number {
    return this.angle
  }
  /** 访客的耐力在访客端自己管；房主这里不设限，火不火力由访客的 `firing` 决定。 */
  get stamina(): number {
    return Number.POSITIVE_INFINITY
  }
  spendStamina(_amount: number): boolean {
    return true
  }
  muzzle(): { x: number; y: number } {
    return {
      x: this.x + Math.cos(this.angle) * 20,
      y: this.feetY + Math.sin(this.angle) * 20,
    }
  }
}
