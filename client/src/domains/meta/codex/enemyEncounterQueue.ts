/** 首次真正被看见 → 物种去重 → 顺序待阅。纯逻辑，不依赖 Phaser 或存储。 */
import type { EnemyKind, EnemyPresenceEvent } from '@/core/events'

export type EncounterKind = EnemyKind | 'first-boss' | 'stage2-boss' | 'acid-boss' | 'sports-boss' | 'rollcall-boss' | 'nailong-boss' | 'heart-demon'

export interface EnemyEncounter {
  /** 跨代际去重的物种身份。 */
  kind: EncounterKind
  /** 本次实际遇到的图鉴页，例如 splitter-2。 */
  entryId: string
}

/** 首领底层沿用肉盾模板，所以必须先认首领、再认普通怪。 */
export function identifyEnemyEncounter(
  event: EnemyPresenceEvent,
): EnemyEncounter | null {
  if (event.kind !== 'enemy') return null
  if (event.bossId !== undefined) {
    const byId: Record<string, EncounterKind> = {
      coursework: 'first-boss',
      paper_kite: 'stage2-boss',
      acid_sprinkler: 'acid-boss',
      sports_gear: 'sports-boss',
      roll_call: 'rollcall-boss',
      nailong: 'nailong-boss',
      heart_demon: 'heart-demon',
    }
    const kind = byId[event.bossId] ?? 'first-boss'
    return { kind, entryId: kind }
  }
  if (!event.enemyKind) return null
  return {
    kind: event.enemyKind,
    entryId:
      event.enemyKind === 'splitter' ? `splitter-${event.gen ?? 0}` : event.enemyKind,
  }
}

export class EnemyEncounterQueue {
  private readonly seen: Set<string>
  private readonly pending: EnemyEncounter[] = []
  private reading: EnemyEncounter | null = null

  constructor(seen: readonly string[] = []) {
    this.seen = new Set(seen)
  }

  /** 一种怪物第一次**被看见**就标记，避免同帧其他实例和后续子代重复入队。 */
  discover(event: EnemyPresenceEvent): EnemyEncounter | null {
    const encounter = identifyEnemyEncounter(event)
    if (!encounter || this.seen.has(encounter.kind)) return null
    this.seen.add(encounter.kind)
    this.pending.push(encounter)
    return encounter
  }

  get next(): EnemyEncounter | null {
    return this.pending[0] ?? null
  }

  get active(): EnemyEncounter | null {
    return this.reading
  }

  get pendingCount(): number {
    return this.pending.length
  }

  /** 测试场预览用：绕过已读集合，把指定遭遇插到队首且不重复堆积。 */
  preview(encounter: EnemyEncounter): void {
    const existing = this.pending.findIndex(
      (candidate) => candidate.kind === encounter.kind && candidate.entryId === encounter.entryId,
    )
    if (existing >= 0) this.pending.splice(existing, 1)
    this.pending.unshift({ ...encounter })
  }

  /** 提示超时未查看时丢弃当前项，让后续新怪物仍有机会占住提示位。 */
  dismissNext(): EnemyEncounter | null {
    return this.pending.shift() ?? null
  }

  /** 只有玩家按 Tab 时调用；关闭上一页绝不自动打开下一页。 */
  openNext(): EnemyEncounter | null {
    if (this.reading) return this.reading
    this.reading = this.pending.shift() ?? null
    return this.reading
  }

  close(): void {
    this.reading = null
  }
}
