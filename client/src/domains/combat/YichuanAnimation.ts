/** Animation timing uses the game clock so pause freezes sprites and effects. */
export function yichuanFrame(elapsed: number, frameMs: number, count: number, loop = true): number {
  const frame = Math.floor(Math.max(0, elapsed) / frameMs)
  return loop ? frame % count : Math.min(count - 1, frame)
}
export function explosionPose(elapsed: number, frameMs: number) {
  const step = Math.floor(Math.max(0, elapsed) / frameMs)
  return {
    frame: Math.min(7, step),
    alpha: step < 8 ? 1 : Math.max(0, 1 - (elapsed / frameMs - 8) / 3),
    done: step >= 11,
  }
}
