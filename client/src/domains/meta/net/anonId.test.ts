import { describe, expect, it } from 'vitest'
import { MemoryProfileStorage } from '../profile/storage'
import {
  ANON_ID_KEY,
  clearAnonId,
  getOrCreateAnonId,
  rotateAnonId,
} from './anonId'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

describe('匿名 ID', () => {
  it('首次生成并入盘，之后复用同一个', () => {
    const storage = new MemoryProfileStorage()
    const first = getOrCreateAnonId(storage)
    expect(first).toMatch(UUID_RE)
    expect(storage.read(ANON_ID_KEY)).toBe(first)
    expect(getOrCreateAnonId(storage)).toBe(first)
  })

  it('存储里的非法值会被替换成新的 UUID', () => {
    const storage = new MemoryProfileStorage({ [ANON_ID_KEY]: 'not-a-uuid' })
    const id = getOrCreateAnonId(storage)
    expect(id).toMatch(UUID_RE)
    expect(storage.read(ANON_ID_KEY)).toBe(id)
  })

  it('存储不可用时返回临时 UUID，不抛异常', () => {
    const broken = {
      read: () => { throw new Error('no storage') },
      write: () => { throw new Error('no storage') },
      remove: () => { throw new Error('no storage') },
    }
    expect(() => getOrCreateAnonId(broken as never)).not.toThrow()
    expect(getOrCreateAnonId(broken as never)).toMatch(UUID_RE)
  })

  it('退出账号时清掉，下一次生成新的 ID', () => {
    const storage = new MemoryProfileStorage()
    const first = getOrCreateAnonId(storage)
    clearAnonId(storage)
    expect(storage.read(ANON_ID_KEY)).toBeNull()
    const second = getOrCreateAnonId(storage)
    expect(second).not.toBe(first)
  })

  it('claim 冲突时轮换 ID，避免新账号继续用旧账号的匿名身份', () => {
    const storage = new MemoryProfileStorage()
    const first = getOrCreateAnonId(storage)
    const rotated = rotateAnonId(storage)
    expect(rotated).not.toBe(first)
    expect(storage.read(ANON_ID_KEY)).toBe(rotated)
  })
})
