import { describe, expect, it } from 'vitest'
import { coneAimTarget, coneOutline, nearestAimTarget, type MobileAimConfig } from './mobileAim'

const cfg: MobileAimConfig = { range: 400, coneDegrees: 72, minConeDegrees: 24 }

describe('nearestAimTarget', () => {
  it('选射程内最近目标', () => {
    expect(
      nearestAimTarget({ x: 0, y: 0 }, [{ id: 1, x: 300, y: 0 }, { id: 2, x: 100, y: 0 }], 400)?.id,
    ).toBe(2)
  })

  it('射程外和墙后的目标不选', () => {
    expect(nearestAimTarget({ x: 0, y: 0 }, [{ id: 1, x: 500, y: 0 }], 400)).toBeNull()
    expect(
      nearestAimTarget(
        { x: 0, y: 0 },
        [{ id: 1, x: 100, y: 0 }, { id: 2, x: 200, y: 0 }],
        400,
        (_from, to) => to.x === 100,
      )?.id,
    ).toBe(2)
  })
})

describe('coneAimTarget', () => {
  it('按拖动方向选择扇形内目标', () => {
    expect(
      coneAimTarget({ x: 0, y: 0 }, { x: 1, y: 0 }, [
        { id: 1, x: 100, y: 0 },
        { id: 2, x: 0, y: 100 },
      ], cfg)?.id,
    ).toBe(1)
    expect(
      coneAimTarget({ x: 0, y: 0 }, { x: 0, y: 1 }, [
        { id: 1, x: 100, y: 0 },
        { id: 2, x: 0, y: 100 },
      ], cfg)?.id,
    ).toBe(2)
  })

  it('扇形外目标不选', () => {
    expect(
      coneAimTarget({ x: 0, y: 0 }, { x: 1, y: 0 }, [{ id: 1, x: 0, y: 300 }], cfg),
    ).toBeNull()
  })

  it('最小扇形保证轻微拖动也能选到目标', () => {
    const target = { id: 1, x: 100, y: 25 }
    const narrow = { ...cfg, coneDegrees: 8, minConeDegrees: 30 }
    expect(coneAimTarget({ x: 0, y: 0 }, { x: 100, y: 0 }, [target], narrow)?.id).toBe(1)
    expect(coneAimTarget({ x: 0, y: 0 }, { x: 100, y: -100 }, [target], narrow)).toBeNull()
  })
})

describe('coneOutline', () => {
  it('扇形点在射程内且包含原点', () => {
    const points = coneOutline({ x: 10, y: 20 }, { x: 1, y: 0 }, cfg, 8)
    expect(points[0]).toEqual({ x: 10, y: 20 })
    expect(points).toHaveLength(10)
    for (const p of points.slice(1)) expect(Math.hypot(p.x - 10, p.y - 20)).toBeCloseTo(400)
  })
})
