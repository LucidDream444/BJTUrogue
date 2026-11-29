/** Screen-space layout shared by the weapon and skill HUD; no Phaser dependencies.
 *
 * 武器/技能现在统一贴在左上，排在状态条和通知栏下面；小地图、金币和
 * BOSSRUSH HUD 仍留在右上。文件/常量名保留历史的 `BOTTOM_HUD`，但返回的
 * 是左上坐标，避免两个 HUD 分散在屏幕两侧。
 */
export const BOTTOM_HUD = {
  margin: 18,
  gap: 12,
  slotWidth: 192,
  slotGap: 10,
  height: 84,
  skillWidth: 354,
  /** 顶部状态条 + 通知栏占用的高度；武器/技能从这下面开始。 */
  top: 176,
} as const
export interface HudBox {
  x: number
  y: number
  width: number
  height: number
  scale: number
}
export function combatHudLayout(
  width: number,
  height: number,
): { loadout: HudBox; skill: HudBox; stacked: boolean } {
  const { margin, gap, slotWidth, slotGap, height: h, skillWidth, top } = BOTTOM_HUD
  const group = slotWidth * 2 + slotGap
  const usable = Math.max(1, width - margin * 2)
  const availableHeight = Math.max(1, height - top - margin)
  const scale = Math.min(1, usable / group, availableHeight / (h * 2 + gap))
  const loadout = { x: margin, y: top, width: group * scale, height: h * scale, scale }
  const skill = {
    x: margin,
    y: top + h * scale + gap,
    width: skillWidth * scale,
    height: h * scale,
    scale,
  }
  return { loadout, skill, stacked: true }
}
