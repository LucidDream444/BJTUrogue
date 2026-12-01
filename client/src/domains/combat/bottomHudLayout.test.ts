import { describe, expect, it } from 'vitest'
import { combatHudLayout } from './bottomHudLayout'

describe('fixed combat HUD placement', () => {
  it.each([
    [320, 568],
    [640, 360],
    [1280, 720],
    [1920, 1080],
    [2560, 1390],
  ])('uses the same fixed size at %dx%d', (width, height) => {
    const layout = combatHudLayout(width, height)
    expect(layout.loadout).toEqual({
      x: 18,
      y: 176,
      width: 286,
      height: 84,
      scale: 1,
    })
    expect(layout.skill).toEqual({
      x: 18,
      y: 272,
      width: 104,
      height: 104,
      scale: 1,
    })
  })
})
