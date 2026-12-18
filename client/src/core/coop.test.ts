import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  coopChestWeaponCount,
  coopScaledModifiers,
  parseConfigBundle,
  validateCoop,
  type ConfigBundle,
} from './config'

const CONFIG_DIR = fileURLToPath(new URL('../../public/config/', import.meta.url))
const readJson = (name: string): unknown =>
  JSON.parse(readFileSync(CONFIG_DIR + name, 'utf8'))

function bundle(): ConfigBundle {
  return parseConfigBundle({
    balance: readJson('balance.json'),
    difficulty: readJson('difficulty.json'),
    enemies: readJson('enemies.json'),
    coop: readJson('coop.json'),
  })
}

describe('联机缩放 coop.json', () => {
  it('coop.json 通过校验，且目标人数 = 2', () => {
    const coop = validateCoop(readJson('coop.json'))
    expect(coop.players).toBe(2)
    expect(coop.chestWeaponCount).toBe(2)
    expect(coop.enemyHpMultiplier).toBeGreaterThanOrEqual(1)
  })

  it('单人（playerCount < 2）不改任何倍率', () => {
    const b = bundle()
    const base = b.difficulty.difficulties.normal
    expect(coopScaledModifiers(b, 'normal', 1)).toEqual(base)
    expect(coopScaledModifiers(b, 'hard', 0)).toEqual(b.difficulty.difficulties.hard)
  })

  it('2 人：血量按 enemyHpMultiplier 缩放，速度保持不变', () => {
    const b = bundle()
    const base = b.difficulty.difficulties.normal
    const scaled = coopScaledModifiers(b, 'normal', 2)
    expect(scaled.enemyHp).toBeCloseTo(base.enemyHp * b.coop.enemyHpMultiplier, 10)
    expect(scaled.enemyDamage).toBeCloseTo(base.enemyDamage * b.coop.enemyDamageMultiplier, 10)
    expect(scaled.enemyCount).toBeCloseTo(base.enemyCount * b.coop.enemyCountMultiplier, 10)
    expect(scaled.enemySpeed).toBe(base.enemySpeed)
  })

  it('宝箱武器数：单人 1 把，2 人按 chestWeaponCount', () => {
    const b = bundle()
    expect(coopChestWeaponCount(b, 1)).toBe(1)
    expect(coopChestWeaponCount(b, 2)).toBe(b.coop.chestWeaponCount)
  })

  it('缺省 coop（旧宿主/测试场不加载 coop.json）回退到「无缩放」', () => {
    const b = parseConfigBundle({
      balance: readJson('balance.json'),
      difficulty: readJson('difficulty.json'),
      enemies: readJson('enemies.json'),
    })
    // 即便人数给到 2，缺省配置的倍率也是 1，宝箱仍是 1 把。
    expect(coopScaledModifiers(b, 'normal', 2)).toEqual(b.difficulty.difficulties.normal)
    expect(coopChestWeaponCount(b, 2)).toBe(1)
  })

  it('非法 coop 配置被拒绝', () => {
    expect(() => validateCoop({ schemaVersion: 1, players: 1 })).toThrow()
    expect(() =>
      validateCoop({ ...(readJson('coop.json') as Record<string, unknown>), chestWeaponCount: 0 }),
    ).toThrow()
  })
})
