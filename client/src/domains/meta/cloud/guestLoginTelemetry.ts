/**
 * 游客登录点击上报。只统计“本地游玩（不登录）”按钮被点击的次数，
 * 不参与登录/云存档，也不阻塞玩家进入游戏。
 *
 * 服务端按 `guest_login_click` 事件计数；同一个 `anon_id` 会生成独立的
 * 匿名档，因此看板能同时看到“点击次数”和“独立设备数”。
 */
import { getOrCreateAnonId } from '../net/anonId'
import { clientVersion } from '../net/clientVersion'
import { LocalStorageProfileStorage, type ProfileStorage } from '../profile/storage'
import { apiUrl, jsonRequest, type FetchLike } from './api'

export const GUEST_LOGIN_EVENT = 'guest_login_click'

export interface GuestLoginEvent {
  name: typeof GUEST_LOGIN_EVENT
  client_ts: string
  payload: { source: 'local_button' }
}

export function buildGuestLoginEvent(clientTs: string): GuestLoginEvent {
  return {
    name: GUEST_LOGIN_EVENT,
    client_ts: clientTs,
    payload: { source: 'local_button' },
  }
}

const DEFAULT_FETCH: FetchLike = (input, init) => fetch(input, init)

/**
 * fire-and-forget：失败只丢一次统计，绝不能影响玩家点“本地游玩”。
 * 存储不可用时 `getOrCreateAnonId()` 会返回临时 UUID，服务端仍能计数。
 */
export function recordGuestLoginClick(
  fetchImpl: FetchLike = DEFAULT_FETCH,
  storage: ProfileStorage = new LocalStorageProfileStorage(),
  now: () => Date = () => new Date(),
): void {
  try {
    const body = {
      anon_id: getOrCreateAnonId(storage),
      client_version: clientVersion(),
      events: [buildGuestLoginEvent(now().toISOString())],
    }
    void jsonRequest(fetchImpl, apiUrl('telemetry/events/'), {
      method: 'POST',
      body,
    }).catch(() => {
      // 统计失败不影响本地游玩
    })
  } catch {
    // 存储/网络异常都不阻塞按钮本身
  }
}
