/**
 * 匿名身份：给反馈/排行榜用的设备级 UUID。
 *
 * **不放进 `ProfileData`**：它是设备标识，不跟随云存档同步；换设备/清站点数据
 * 就是另一个匿名身份，符合文档里 `bjtu-rogue:anon-id` 的约定。
 */
import { LocalStorageProfileStorage, type ProfileStorage } from '../profile/storage'

export const ANON_ID_KEY = 'bjtu-rogue:anon-id'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** `crypto.randomUUID()`；不可用时用 Math.random 兜底（只要求形状像 UUID）。 */
export function randomUuid(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const hex = (n: number): string =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`
}

/** 读取或创建设备匿名 ID。存储损坏/不可用时返回一个内存里的临时 ID。 */
export function getOrCreateAnonId(
  storage: ProfileStorage = new LocalStorageProfileStorage(),
): string {
  try {
    const raw = storage.read(ANON_ID_KEY)
    if (raw && UUID_RE.test(raw)) return raw
  } catch {
    // 存储不可用时继续走下面的临时 ID
  }
  const id = randomUuid()
  try {
    storage.write(ANON_ID_KEY, id)
  } catch {
    // 写不进去也不影响本次反馈/榜单提交
  }
  return id
}
