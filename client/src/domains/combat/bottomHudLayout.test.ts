import { describe, expect, it } from 'vitest'
import { combatHudLayout, combatUiScale } from './bottomHudLayout'

describe('responsive combat HUD placement', () => {
  it.each([
    [320, 568],
    [390, 844],
    [640, 360],
    [800, 600],
    [1280, 720],
    [1920, 1080],
    [2560, 1080],
    [3840, 2160],
  ])('keeps the weapon and skill controls on screen at %dx%d', (width, height) => {
    const { loadout, skill } = combatHudLayout(width, height)
    for (const box of [loadout, skill]) {
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(box.y + box.height).toBeLessThanOrEqual(height)
      expect(box.scale).toBeGreaterThan(0)
    }
    expect(loadout.width).toBeLessThanOrEqual(width * 0.4)
    expect(loadout.y + loadout.height).toBeLessThan(skill.y)
  })

  it('scales proportionally above 1080p and compacts on smaller screens', () => {
    expect(combatUiScale(1920, 1080)).toBe(1)
    expect(combatUiScale(1280, 720)).toBeCloseTo(2 / 3)
    expect(combatUiScale(3840, 2160)).toBe(1.5)
    expect(combatHudLayout(1280, 720).loadout.width).toBeLessThan(
      combatHudLayout(1920, 1080).loadout.width,
    )
  })
})
