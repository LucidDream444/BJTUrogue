/**
 * 移动端自动瞄准/扇形选目标。纯几何，零 Phaser 依赖。
 *
 * 输入方向约定：`{x,y}` 是世界/屏幕平面上的方向，不要求归一化。
 * 线段遮挡由调用方注入（战斗场景用 terrain），这样本文件可以在 node 下测试。
 */
export interface AimPoint {
  x: number
  y: number
}

export interface AimTarget extends AimPoint {
  id: number
  radius?: number
}

export interface MobileAimConfig {
  /** 自动瞄准的最大距离（世界 px）。 */
  range: number
  /** 拖动扇形的总角度（度）。 */
  coneDegrees: number
  /** 拖动角度太小时使用的最小扇形（度）。 */
  minConeDegrees: number
}

export const DEFAULT_MOBILE_AIM: MobileAimConfig = {
  range: 520,
  coneDegrees: 72,
  minConeDegrees: 24,
}

export type BlockedCheck = (from: AimPoint, to: AimPoint) => boolean

function distance(a: AimPoint, b: AimPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function angleOf(direction: AimPoint): number {
  return Math.atan2(direction.y, direction.x)
}

function angleDistance(a: number, b: number): number {
  const twoPi = Math.PI * 2
  let d = (a - b) % twoPi
  if (d > Math.PI) d -= twoPi
  if (d < -Math.PI) d += twoPi
  return Math.abs(d)
}

function validTarget(
  origin: AimPoint,
  target: AimTarget,
  range: number,
  isBlocked: BlockedCheck,
): boolean {
  return distance(origin, target) <= range && !isBlocked(origin, target)
}

/**
 * 点击攻击：选射程内、视线未被挡的最近目标。
 * 没有目标时返回 null，由调用方退回移动/面朝方向。
 */
export function nearestAimTarget(
  origin: AimPoint,
  targets: readonly AimTarget[],
  range: number,
  isBlocked: BlockedCheck = () => false,
): AimTarget | null {
  let best: AimTarget | null = null
  let bestDistance = Infinity
  for (const target of targets) {
    if (!validTarget(origin, target, range, isBlocked)) continue
    const d = distance(origin, target)
    if (d < bestDistance) {
      best = target
      bestDistance = d
    }
  }
  return best
}

/**
 * 拖动扇形：在扇形内选择与拖动方向夹角最小、同角度下更近的目标。
 *
 * 扇形总角度不会小于 `minConeDegrees`，这样“向上/下/左/右”都有一个可用的
 * 最小选择范围，不会因为玩家手指只移动了几像素而选不到目标。
 */
export function coneAimTarget(
  origin: AimPoint,
  direction: AimPoint,
  targets: readonly AimTarget[],
  config: MobileAimConfig,
  isBlocked: BlockedCheck = () => false,
): AimTarget | null {
  if (Math.hypot(direction.x, direction.y) < 1e-6) return null
  const desired = angleOf(direction)
  const cone = (Math.max(config.minConeDegrees, config.coneDegrees) * Math.PI) / 360

  let best: AimTarget | null = null
  let bestAngle = Infinity
  let bestDistance = Infinity
  for (const target of targets) {
    if (!validTarget(origin, target, config.range, isBlocked)) continue
    const angle = angleDistance(angleOf({ x: target.x - origin.x, y: target.y - origin.y }), desired)
    if (angle > cone) continue
    const d = distance(origin, target)
    if (angle < bestAngle - 1e-6 || (Math.abs(angle - bestAngle) <= 1e-6 && d < bestDistance)) {
      best = target
      bestAngle = angle
      bestDistance = d
    }
  }
  return best
}

/**
 * 扇形绘制点（世界坐标）。只用于表现，不参与命中判定。
 */
export function coneOutline(
  origin: AimPoint,
  direction: AimPoint,
  config: MobileAimConfig,
  steps = 24,
): AimPoint[] {
  const length = Math.hypot(direction.x, direction.y)
  if (length < 1e-6) return [origin]
  const center = angleOf(direction)
  const half = (Math.max(config.minConeDegrees, config.coneDegrees) * Math.PI) / 360
  const points: AimPoint[] = [origin]
  for (let i = 0; i <= steps; i++) {
    const angle = center - half + (2 * half * i) / steps
    points.push({
      x: origin.x + Math.cos(angle) * config.range,
      y: origin.y + Math.sin(angle) * config.range,
    })
  }
  return points
}
