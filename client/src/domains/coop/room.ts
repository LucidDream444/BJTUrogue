/**
 * 联机房间的 REST 生命周期：建房 / 加入。走服务端 `apps/coop` 的接口。
 *
 * 与云存档同理，**只在这里 await 网络**（大厅阶段），游戏核心循环不碰它。
 * `fetch` 以参数注入，node 单测传假 fetch 即可。
 */

import type { RoomCreated, RoomJoined } from './protocol'
import { isValidRoomCode } from './protocol'

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export class CoopRoomError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'CoopRoomError'
  }
}

/** 服务端联机 REST 的根路径。相对当前源（Caddy/同域反代）。 */
export const COOP_API_ROOT = '/api/coop'

export async function createRoom(fetchFn: FetchLike, base = ''): Promise<string> {
  const res = await fetchFn(`${base}${COOP_API_ROOT}/rooms/`, { method: 'POST' })
  if (!res.ok) {
    throw new CoopRoomError(`建房失败（HTTP ${res.status}）`, res.status)
  }
  const body = (await res.json()) as RoomCreated
  if (!isValidRoomCode(body.room_code)) {
    throw new CoopRoomError('服务端返回了非法的房码', res.status)
  }
  return body.room_code
}

export async function joinRoom(fetchFn: FetchLike, code: string, base = ''): Promise<string> {
  const normalized = code.trim().toUpperCase()
  if (!isValidRoomCode(normalized)) {
    throw new CoopRoomError('房码格式不对：应为 6 位大写字母/数字', 400)
  }
  const res = await fetchFn(`${base}${COOP_API_ROOT}/rooms/${normalized}/join/`, {
    method: 'POST',
  })
  if (res.status === 404) throw new CoopRoomError('房间不存在或已关闭', 404)
  if (res.status === 409) throw new CoopRoomError('房间已满', 409)
  if (!res.ok) throw new CoopRoomError(`加入失败（HTTP ${res.status}）`, res.status)
  const body = (await res.json()) as RoomJoined
  if (body.role !== 'guest') throw new CoopRoomError('服务端返回了非法的角色', res.status)
  return normalized
}
