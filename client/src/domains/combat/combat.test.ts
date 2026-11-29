import { readFileSync } from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
import { parseConfigBundle, deriveTank } from '@/core/config'
import { GameClock } from '@/core/time'
import { Rng } from '@/core/rng'
import { DamageLedger } from '@/core/actor/damage'
import { ContactResolver } from '../enemies/contact/ContactResolver'
import { EnemyModel, specFromTank } from '../enemies/model/EnemyModel'
import { AttackPool } from './AttackPool'
import { PlayerModel, moveVelocity, FireGate } from './PlayerModel'
import { RewardRun } from './RewardRun'
import { DamageBatches } from './DamageBatches'
import { parseCombatConfig, parseRewards, deriveStats } from './config'
import { roomPlan } from './balance'
const read = (name: string) =>
  JSON.parse(readFileSync(new URL('../../../public/config/' + name, import.meta.url), 'utf8'))
const bundle = parseConfigBundle({
  balance: read('balance.json'),
  difficulty: read('difficulty.json'),
  enemies: read('enemies.json'),
})
const cfg = parseCombatConfig(read('combat.json')),
  defs = parseRewards(JSON.parse(readFileSync(new URL('./fixtures/legacy-rewards.json', import.meta.url), 'utf8')))
describe('D1 movement and clock', () => {
  it('normalizes diagonal and decelerates without overshoot', () => {
    const a = moveVelocity(0, 0, 1, 0, 200, 1500, 2000, 1),
      b = moveVelocity(0, 0, 1, 1, 200, 1500, 2000, 1)
    expect(Math.hypot(b.x, b.y)).toBeCloseTo(a.x)
    expect(moveVelocity(b.x, b.y, 0, 0, 200, 1500, 2000, 1)).toEqual({ x: 0, y: 0 })
  })
  it('paused clock cannot accumulate shots', () => {
    const c = new GameClock(),
      g = new FireGate()
    g.fired(c.nowMs, 250)
    c.pause()
    c.advance(30000)
    expect(g.ready(c.nowMs)).toBe(false)
    c.resume()
    c.advance(249)
    expect(g.ready(c.nowMs)).toBe(false)
    c.advance(1)
    expect(g.ready(c.nowMs)).toBe(true)
    g.fired(c.nowMs, 250)
    expect(g.ready(c.nowMs)).toBe(false)
  })
  it('player uses single HP model, protection and death', () => {
    const c = new GameClock(),
      p = new PlayerModel(
        bundle.balance.baseline.player,
        c,
        cfg.player.hurtMs,
        cfg.player.maxShield,
      )
    p.iframeMs = 500
    const hit = () =>
      p.takeHit({
        sourceId: 1,
        hitKey: 'test',
        mode: 'instant',
        sourceKind: 'bullet',
        amount: 20,
        frameId: c.frameId,
        nowMs: c.nowMs,
      })
    expect(p.maxHp).toBe(50)
    expect(p.maxShield).toBe(5)
    expect(hit().applied).toBe(15)
    expect(p.shield).toBe(0)
    expect(p.hp).toBe(35)
    const until = p.hurtUntilMs
    c.advance(100)
    expect(hit().applied).toBe(0)
    expect(p.hurtUntilMs).toBe(until)
    c.advance(400)
    expect(hit().applied).toBe(20)
    expect(p.shield).toBe(0)
    expect(p.hp).toBe(15)
    c.pause()
    c.advance(1000)
    expect(hit().applied).toBe(0)
    c.resume()
    c.advance(500)
    p.restoreFromPickup('shield', 5)
    const overflow = p.takeHit({
      sourceId: 3,
      hitKey: 'overflow',
      mode: 'instant',
      sourceKind: 'aoe',
      amount: 10,
      frameId: c.frameId,
      nowMs: c.nowMs,
    })
    expect(overflow.applied).toBe(5)
    expect(p.shield).toBe(0)
    expect(p.hp).toBe(10)
    c.advance(p.iframeMs)
    p.takeHit({
      sourceId: 2,
      hitKey: 'kill',
      mode: 'instant',
      sourceKind: 'aoe',
      amount: 9999,
      frameId: c.frameId,
      nowMs: c.nowMs,
    })
    p.syncState(true)
    expect(p.state).toBe('dead')
    expect(hit().applied).toBe(0)
  })
})
describe('D1 pool with existing damage bridge', () => {
  it('deduplicates across frames; recycle clears both ledgers and renews IDs', () => {
    const c = new GameClock(),
      ledger = new DamageLedger(),
      resolver = new ContactResolver(ledger, c),
      pool = new AttackPool(1, (id) => resolver.release(id))
    const def = bundle.enemies.enemies.tank,
      m = new EnemyModel('tank')
    m.respawn(
      specFromTank(deriveTank(def, bundle.difficulty.difficulties.normal, bundle.balance), def),
      0,
    )
    const slot = pool.acquire(1, 0, 900)[0]!,
      id = slot.id
    expect(resolver.contact(id, m, 'bullet', 10, 3, 3)).toMatchObject({
      applied: 10,
      consumed: false,
    })
    expect(resolver.contact(id, m, 'bullet', 10, 3, 3).applied).toBe(0)
    c.advance(16)
    expect(resolver.contact(id, m, 'bullet', 10, 3, 3).applied).toBe(0)
    expect(ledger.entryCount).toBe(1)
    pool.release(slot)
    expect(ledger.entryCount).toBe(0)
    expect(resolver.trackedSources).toBe(0)
    const next = pool.acquire(1, 16, 900)[0]!
    expect(next).toBe(slot)
    expect(next.id).toBeGreaterThan(id)
    expect(resolver.contact(next.id, m, 'bullet', 10, 3, 3).applied).toBe(10)
    pool.clear()
    expect(ledger.entryCount).toBe(0)
  })
  it('each pellet has an ID; one volley is atomic at capacity', () => {
    const release = vi.fn(),
      pool = new AttackPool(5, release),
      slots = pool.acquire(5, 0, 500)
    expect(new Set(slots.map((s) => s.id)).size).toBe(5)
    expect(new Set(slots.map((s) => s.volleyId)).size).toBe(1)
    expect(pool.acquire(1, 0, 500)).toEqual([])
    pool.clear()
    pool.clear()
    expect(release).toHaveBeenCalledTimes(5)
  })
})
describe('expanded weapon roster', () => {
  it('contains 10 melee, 25 projectile and 1 beam weapon', () => {
    expect(cfg.weapons).toHaveLength(36)
    expect(cfg.weapons.filter((w) => w.mode === 'melee')).toHaveLength(10)
    expect(cfg.weapons.filter((w) => w.mode === 'projectile')).toHaveLength(25)
    expect(cfg.weapons.filter((w) => w.mode === 'beam')).toHaveLength(1)
    expect(new Set(cfg.weapons.map((w) => w.id)).size).toBe(36)
  })
  it('makes every melee weapon free to swing', () => {
    for (const weapon of cfg.weapons.filter((w) => w.mode === 'melee'))
      expect(weapon.staminaCost, weapon.id).toBe(0)
  })
  it('derives a melee weapon as one hit with its configured damage', () => {
    const weapon = cfg.weapons.find((w) => w.id === 'ruler_sword')!
    const stats = deriveStats(bundle.balance, cfg, weapon, defs, new Map())
    expect(stats.pellets).toBe(1)
    expect(stats.damage).toBeCloseTo(bundle.balance.baseline.bullet.damage * weapon.damageScale)
    expect(stats.cooldownMs).toBeCloseTo(
      bundle.balance.baseline.bullet.fireIntervalMs * weapon.cooldownScale,
    )
  })
  it('rejects a weapon id outside the canonical roster', () => {
    const bad = structuredClone(read('combat.json'))
    bad.weapons[0].id = 'not_a_weapon'
    expect(() => parseCombatConfig(bad)).toThrow()
  })
  it('每次解析都返回独立配置：上一局的改动不会污染缓存', () => {
    // BOSSRUSH 会把 talents.maxOwned 改成 16，弈川会把 go_stone push 进 weapons。
    // 解析结果必须是这一局自己的副本，否则第二次 parse 会读到被改过的缓存，
    // 直接抛「天赋规则无效」——表现为第二次进 BOSSRUSH 卡死。
    const raw = read('combat.json')
    const first = parseCombatConfig(raw)
    const originalMaxOwned = first.talents!.maxOwned
    first.talents!.maxOwned = 16
    first.weapons.push({ ...first.weapons[0]!, id: 'go_stone' })
    const second = parseCombatConfig(raw)
    expect(second.talents!.maxOwned).toBe(originalMaxOwned)
    expect(second.weapons.some((w) => w.id === 'go_stone')).toBe(false)
  })
})

describe('pulse loadout balance', () => {
  it('includes all six legacy weapons with a playable cannon stamina cost', () => {
    expect(cfg.weapons.map((w) => w.id)).toEqual(
      expect.arrayContaining(['pencil', 'pulse', 'venom', 'flare', 'rail', 'smg']),
    )
    expect(cfg.weapons.find((w) => w.id === 'pulse')!.staminaCost).toBe(14)
  })
  it('cannon damage is target-independent and remains single-shot after pistol multishot', () => {
    const gun = cfg.weapons.find((w) => w.id === 'pulse')!
    const before = deriveStats(bundle.balance, cfg, gun, defs, new Map())
    expect(before.damage).toBe(24)
    expect(deriveStats(
      bundle.balance,
      { ...cfg, encounter: { ...cfg.encounter, bossHp: 9999 } },
      gun,
      defs,
      new Map(),
    ).damage).toBe(24)
    expect(before.pellets).toBe(1)
    const after = deriveStats(
      bundle.balance,
      cfg,
      gun,
      defs,
      new Map([
        ['double_shot', 3],
        ['sharp', 1],
      ]),
    )
    expect(after.pellets).toBe(1)
    expect(after.damage).toBeCloseTo(before.damage * 1.2)
  })
  it('rejects missing cannon mechanics and invalid boss health', () => {
    const bad = structuredClone(cfg)
    delete bad.weapons[1]!.chainTargets
    expect(() => parseCombatConfig(bad)).toThrow()
    expect(() =>
      parseCombatConfig({ ...cfg, encounter: { ...cfg.encounter, bossHp: 0 } }),
    ).toThrow()
  })
  it.each([0, -1, NaN, Infinity, undefined])('rejects invalid boss damage multiplier %s', (value) => {
    expect(() => parseCombatConfig({
      ...cfg, encounter: { ...cfg.encounter, bossDamageMultiplier: value },
    })).toThrow('Boss伤害倍率')
  })
  it.each([
    { cooldownMs: 0 }, { cooldownMs: Infinity },
    { maxAlive: 0 }, { maxAlive: 1.5 }, { spawnCount: -1 }, { spawnCount: 0.5 },
  ])('rejects invalid boss reinforcement setting %j', (patch) => {
    expect(() => parseCombatConfig({
      ...cfg,
      encounter: {
        ...cfg.encounter,
        bossReinforcements: { ...cfg.encounter.bossReinforcements, ...patch },
      },
    })).toThrow('Boss补怪')
  })
})

describe('permanent meta growth bridge', () => {
  it('changes starting HP, energy and fire interval before the first shot', () => {
    const gun = cfg.weapons[0]!
    const base = deriveStats(bundle.balance, cfg, gun, defs, new Map())
    const grown = deriveStats(bundle.balance, cfg, gun, defs, new Map(), {
      maxHp: 260,
      maxStamina: 700,
      maxShield: 30,
      attackSpeedPct: 50,
      moveSpeedPct: 0,
      energyRegenPct: 0,
    })
    expect(grown.maxHp).toBe(260)
    expect(grown.maxStamina).toBe(700)
    expect(grown.cooldownMs).toBeCloseTo(base.cooldownMs / 1.5)
  })

  it('adds permanent attack speed to in-run tempo before the shared cap', () => {
    const gun = cfg.weapons[0]!
    const grown = deriveStats(bundle.balance, cfg, gun, defs, new Map([['tempo', 1]]), {
      maxHp: 200,
      maxStamina: 500,
      maxShield: 5,
      attackSpeedPct: 50,
      moveSpeedPct: 0,
      energyRegenPct: 0,
    })
    const baseInterval = bundle.balance.baseline.bullet.fireIntervalMs * gun.cooldownScale
    expect(grown.cooldownMs).toBeCloseTo(baseInterval / 1.65)
  })

  it('new-student temporary haste enters the same cooldown formula', () => {
    const gun = cfg.weapons[0]!
    const base = deriveStats(bundle.balance, cfg, gun, defs, new Map())
    const hasted = deriveStats(bundle.balance, cfg, gun, defs, new Map(), undefined, 80)
    expect(hasted.cooldownMs).toBeCloseTo(base.cooldownMs / 1.8)
  })

  it('applies the athlete movement identity through the same permanent bridge', () => {
    const gun = cfg.weapons[0]!
    const base = deriveStats(bundle.balance, cfg, gun, defs, new Map())
    const goose = deriveStats(bundle.balance, cfg, gun, defs, new Map(), {
      maxHp: 50,
      maxStamina: 500,
      maxShield: 5,
      attackSpeedPct: 0,
      moveSpeedPct: 20,
      energyRegenPct: 0,
    })
    expect(goose.moveSpeed).toBeCloseTo(base.moveSpeed * 1.2)
  })
})
describe('D1 rewards', () => {
  it('same seed has same unique choices', () => {
    const a = new RewardRun(defs, new Rng(42)),
      b = new RewardRun(defs, new Rng(42))
    expect(a.offer('r1', 'pencil', 200, 200)).toEqual(b.offer('r1', 'pencil', 200, 200))
    expect(new Set(a.offered.map((r) => r.id)).size).toBe(3)
  })
  it('limits capped upgrades but keeps three useful repeatable upgrades for every round', () => {
    const r = new RewardRun(defs, new Rng(1))
    for (const def of defs) r.stacks.set(def.id, def.maxStacks || 1000)
    const options = r.legal('pencil', 50, 50)
    expect(options.map((x) => x.id).sort()).toEqual(['lunch', 'reserves', 'sharp'])
    const before = deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, r.stacks)
    for (const option of options) {
      const next = new Map(r.stacks)
      next.set(option.id, next.get(option.id)! + 1)
      expect(deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, next)).not.toEqual(before)
    }
    expect(defs.some((r) => r.effects.some((e) => e.stat === 'heal'))).toBe(false)
    expect(r.offer('round1001', 'pencil', 50, 50)).toHaveLength(3)
  })
  it('filters upgrades that no longer improve the effective stats', () => {
    const r = new RewardRun(defs, new Rng(1))
    const options = r.offer('filtered', 'pencil', 50, 50, (reward) => reward.id !== 'tempo')!
    expect(options.map((x) => x.id)).not.toContain('tempo')
    expect(options).toHaveLength(3)
  })
  it('one choice only and same room cannot reoffer', () => {
    const r = new RewardRun(defs, new Rng(1))
    const id = r.offer('r', 'pencil', 200, 200)![0]!.id
    expect(r.choose('invalid')).toBeNull()
    expect(r.choose(id)).not.toBeNull()
    expect(r.choose(id)).toBeNull()
    expect(r.stacks.get(id)).toBe(1)
    expect(r.offer('r', 'pencil', 200, 200)).toBeNull()
  })
  it('fewer than three and zero candidates terminate', () => {
    const one = { ...defs[0]!, maxStacks: 1 },
      r = new RewardRun([one], new Rng(1))
    expect(r.offer('one', 'pencil', 200, 200)).toHaveLength(1)
    r.choose(one.id)
    expect(r.offer('empty', 'pencil', 200, 200)).toEqual([])
    expect(r.roomId).toBeNull()
    expect(r.completedRooms.has('empty')).toBe(true)
  })
  it('mutual exclusion works in both directions', () => {
    const a = { ...defs[0]!, excludes: [defs[1]!.id] },
      b = defs[1]!,
      r = new RewardRun([a, b], new Rng(1))
    r.stacks.set(a.id, 1)
    expect(r.legal('pencil', 200, 200).map((x) => x.id)).not.toContain(b.id)
    r.stacks.clear()
    r.stacks.set(b.id, 1)
    expect(r.legal('pencil', 200, 200).map((x) => x.id)).not.toContain(a.id)
  })
  it('separates attack frequency, projectiles per attack and stamina capacity', () => {
    const before = deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, new Map())
    const after = deriveStats(
      bundle.balance,
      cfg,
      cfg.weapons[0]!,
      defs,
      new Map([
        ['tempo', 1],
        ['double_shot', 1],
        ['reserves', 1],
      ]),
    )
    expect(1000 / after.cooldownMs).toBeCloseTo((1000 / before.cooldownMs) * 1.15)
    expect(after.pellets).toBe(before.pellets + 1)
    expect(after.maxStamina).toBe(600)
  })
  it('offers exactly three different useful rewards over repeated rounds', () => {
    const r = new RewardRun(defs, new Rng(20261013))
    for (let round = 1; round <= 200; round++) {
      const before = deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, r.stacks)
      const options = r.offer('round' + round, 'pencil', 50, before.maxHp, (reward) => {
        const next = new Map(r.stacks)
        next.set(reward.id, (next.get(reward.id) ?? 0) + 1)
        return (
          JSON.stringify(deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, next)) !==
          JSON.stringify(before)
        )
      })!
      expect(options).toHaveLength(3)
      expect(new Set(options.map((x) => x.id)).size).toBe(3)
      r.choose(options[round % 3]!.id)
    }
  })
  it('derived stats do not drift and new run resets', () => {
    const stacks = new Map([
        ['sharp', 4],
        ['lunch', 3],
      ]),
      a = deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, stacks)
    expect(a.damage).toBeCloseTo(18)
    expect(a.maxHp).toBe(80)
    for (let i = 0; i < 100; i++)
      expect(deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, stacks)).toEqual(a)
    const r = new RewardRun(defs, new Rng(1))
    expect(deriveStats(bundle.balance, cfg, cfg.weapons[0]!, defs, r.stacks).damage).toBe(10)
  })
})
it('aggregates valid damage within bounded capacity', () => {
  const b = new DamageBatches(100, 1)
  b.add(1, 0, 0, 0, 0, false)
  expect(b.pending.size).toBe(0)
  b.add(1, 10, 0, 0, 0, false)
  b.add(1, 5, 1, 2, 50, false)
  b.add(2, 10, 0, 0, 50, false)
  expect(b.pending.size).toBe(1)
  expect(b.flush(99)).toEqual([])
  expect(b.flush(100)[0]!.amount).toBe(15)
  expect(b.pending.size).toBe(0)
})
it('difficulty count applied once and pacing differs', () => {
  const easy = roomPlan(bundle, cfg, 'easy', 1),
    hard = roomPlan(bundle, cfg, 'hard', 1)
  expect(easy.splitters).toBe(2)
  expect(hard.splitters).toBe(4)
  expect(hard.phaseDelayMs).toBeLessThan(easy.phaseDelayMs)
})
it('invalid config and duplicate reward IDs fail early', () => {
  expect(() => parseCombatConfig({ ...cfg, projectiles: { capacity: 1, radius: 4 } })).toThrow()
  expect(() => parseRewards({ schemaVersion: 1, rewards: [defs[0], defs[0]] })).toThrow()
})

/**
 * 抓取怪的刷怪轴：**离楼梯间最近的那几间 0 只，越远越多**。
 *
 * ★ 改了（2026-10-21，整层连续）：原来是「第 1 层 0 只、之后按层出现」——
 * 那时"深度"由**层号**表达（`stageGrowth`）。整层连续之后同层之内每间房也不一样强，
 * 而那个差别由 D2 的威胁预算表达，于是这条判据换成**同一张曲线上的两端**
 * （`growth ∈ [1, budgetGrowth]`）。
 *
 * 两端取的是 `rooms.json` 的**真数**，不是随手写的 1 和 3：
 * 真去改 `budgetGrowth`（比如调到 1.1）而让最近那间也开始出抓取怪，
 * 这条会红 —— 「先让玩家在别处认识『!』再让它来抓人」是设计意图，不该被静默改掉。
 */
it('抓取怪的刷怪轴：楼梯间旁边 0 只，全层最远的那间才出现', () => {
  const rooms = read('rooms.json'),
    near = rooms.budgetBase / rooms.budgetBase, // = 1，出生点旁边那间
    far = rooms.budgetGrowth // = 全层最远那间的倍数（budget = base × growth^1）
  // 最近那间不刷是**刻意的**：这一条也顺手把「有人给它套上 max(1, ...)」挡住。
  expect(roomPlan(bundle, cfg, 'normal', near).grabbers).toBe(0)
  expect(roomPlan(bundle, cfg, 'normal', far).grabbers).toBeGreaterThanOrEqual(1)
  // 另外两个轴照旧：**任何一间**都至少有一只（那才是"这间要打"的含义）
  for (const growth of [near, 1.3, far]) {
    const p = roomPlan(bundle, cfg, 'normal', growth)
    expect(p.splitters).toBeGreaterThan(0)
    expect(p.tanks).toBeGreaterThan(0)
    expect(p.grabbers).toBeGreaterThanOrEqual(0)
  }
})

it('一局两层，且强度倍数算不出来时当场抛', () => {
  // 层数（`maxStages`）管的是「有几个首领」—— 几个首领各守一层。
  // ★ 改了（2026-10-30 晚）：6 → **7** —— 7F 也加进来了（1F … 6F → 7F）。
  expect(cfg.arena.maxStages).toBe(3)
  // ★ 改了（2026-10-21）：原来这里断言的是 `stagePlan(..., 4)` / `(..., 0)` 抛，
  //   因为函数的参数是**层号**、而层号有定义域。现在参数是 `growth = 预算 ÷ budgetBase`，
  //   它由 D2 现算 —— 于是定义域判据换成了「这个倍数是不是个数」。
  //   层号的边界搬去了 `BattleScene.floors` / `descend()`（`floor >= floors` 就不下楼）。
  expect(() => roomPlan(bundle, cfg, 'normal', Number.NaN)).toThrow()
  expect(() => roomPlan(bundle, cfg, 'normal', -1)).toThrow()
  // ⚠️ 非有限值必须**抛**而不是"刷 0 只"：`NaN` 一路乘下去喂给 `Math.round` 还是 `NaN`，
  //    而 `for (let i = 0; i < NaN; i++)` 一只都不刷、**不报错** ——
  //    于是"预算算错了"表现成"这间房是空的"，清房判定还会当帧成立。
  expect(() => roomPlan(bundle, cfg, 'normal', Infinity)).toThrow()
})
