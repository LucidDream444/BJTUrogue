import { describe, expect, it } from 'vitest'
import {
  formatSkillCooldown,
  skillCooldownRemainingMs,
  skillTooltipLines,
} from './skillHudModel'

describe('skill HUD model', () => {
  it('formats short cooldowns with a decimal and long cooldowns as whole seconds', () => {
    expect(formatSkillCooldown(0)).toBe('')
    expect(formatSkillCooldown(995)).toBe('1.0s')
    expect(formatSkillCooldown(3_201)).toBe('3.3s')
    expect(formatSkillCooldown(12_100)).toBe('13s')
  })

  it('prefers runtime cooldown data and falls back to displayed charge text', () => {
    expect(
      skillCooldownRemainingMs({
        state: '任意',
        detail: '',
        cooldownRemainingMs: 2_400,
      }),
    ).toBe(2_400)
    expect(
      skillCooldownRemainingMs({
        state: '充能 0 / 2',
        detail: '下一充能 4.2s',
      }),
    ).toBe(4_200)
  })

  it('deduplicates tooltip copy while keeping the current state', () => {
    expect(
      skillTooltipLines({
        name: '演奏',
        level: 4,
        state: 'Space 开始演奏',
        detail: '200ms 节拍窗',
        ready: true,
        description: '跟随节拍演奏',
      }),
    ).toEqual(['跟随节拍演奏', 'Space 开始演奏', '200ms 节拍窗'])
  })
})
