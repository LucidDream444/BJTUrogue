/**
 * 敌人权威快照的捕获与差分（纯逻辑）。
 *
 * 房主每帧把自己世界里的敌人抓成 `EnemySnap[]` 广播；访客收到后与上一帧
 * 差分，得到「新增/更新/移除」再驱动远程敌人渲染。这里是那个差分的核心，
 * 不碰 Phaser、不碰 EnemySystem 内部 —— 两侧只通过 `EnemyView` 这种最小视图对接。
 */

import type { EnemySnap } from './protocol'

/** 房主侧抓快照用的最小敌人视图（由 BattleScene 从 EnemySystem 映射过来）。 */
export interface EnemyView {
  id: number
  kind: EnemySnap['kind']
  x: number
  y: number
  hp: number
  maxHp: number
  gen: number
}

export function captureEnemies(views: readonly EnemyView[]): EnemySnap[] {
  return views.map((v) => ({
    id: v.id,
    kind: v.kind,
    x: v.x,
    y: v.y,
    hp: v.hp,
    maxHp: v.maxHp,
    gen: v.gen,
  }))
}

export interface EnemyDiff {
  spawned: EnemySnap[]
  updated: EnemySnap[]
  removed: number[]
}

/** 把两帧敌人快照折成「新增 / 更新 / 移除」。 */
export function diffEnemies(prev: readonly EnemySnap[], next: readonly EnemySnap[]): EnemyDiff {
  const prevById = new Map(prev.map((e) => [e.id, e]))
  const spawned: EnemySnap[] = []
  const updated: EnemySnap[] = []
  const seen = new Set<number>()
  for (const e of next) {
    seen.add(e.id)
    const p = prevById.get(e.id)
    if (!p) {
      spawned.push(e)
    } else if (
      p.kind !== e.kind ||
      p.x !== e.x ||
      p.y !== e.y ||
      p.hp !== e.hp ||
      p.maxHp !== e.maxHp ||
      p.gen !== e.gen
    ) {
      updated.push(e)
    }
  }
  const removed: number[] = []
  for (const e of prev) if (!seen.has(e.id)) removed.push(e.id)
  return { spawned, updated, removed }
}
