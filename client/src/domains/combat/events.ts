import type { WeaponId } from './config'
import type { GameEvents } from '@/core/events'
export interface CombatEvents extends GameEvents {
  weapon_replaced: { dropped: WeaponId; equipped: WeaponId; slot: number; x: number; y: number }
  /** 房主开了宝箱（联机同步用）：访客据此在本地打开同一宝箱、掉同一批武器。 */
  chest_opened: { x: number; y: number; weapons: WeaponId[] }
  /** 有玩家拾取了地面武器（联机同步用）：对端据此把同一位置的地面武器移除。 */
  weapon_picked_up: { x: number; y: number }
  /** 房主侧刷出宝箱（首领死亡等）：对端据此在本地同一位置补一个宝箱（若还没有）。 */
  chest_spawned: { points: { x: number; y: number }[] }
  /** 联机访客请求房主执行权威动作（开箱 / 替换掉落）。 */
  coop_guest_action: { kind: 'open_chest' | 'drop_weapon' | 'pickup_weapon'; x: number; y: number; weaponId?: string; slot?: number }
  player_hurt: {
    id: number
    hpDamage: number
    shieldDamage: number
    sourceKind: GameEvents['entity_damaged']['sourceKind']
    frameId: number
  }
  room_cleared: { runId: string; roomId: string }
  reward_offered: { runId: string; roomId: string; ids: string[] }
  reward_selected: { runId: string; roomId: string; rewardId: string; stacks: number }
  reward_finished: { runId: string; roomId: string; reason: 'selected' | 'empty' }
}
