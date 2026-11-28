import { describe, it, expect } from 'vitest'
import { yichuanFrame, explosionPose } from './YichuanAnimation'
describe('弈川序列帧', () => {
  it('跑步循环，倒地停最后一帧', () => {
    expect(yichuanFrame(8 * 85, 85, 8)).toBe(0)
    expect(yichuanFrame(2000, 100, 8, false)).toBe(7)
  })
  it('爆炸完成后淡出再回收，同一时钟值保持不动', () => {
    expect(explosionPose(6 * 55, 55).frame).toBe(6)
    expect(explosionPose(9 * 55, 55).alpha).toBeCloseTo(2 / 3)
    expect(explosionPose(11 * 55, 55).done).toBe(true)
    expect(explosionPose(165, 55)).toEqual(explosionPose(165, 55))
  })
})
