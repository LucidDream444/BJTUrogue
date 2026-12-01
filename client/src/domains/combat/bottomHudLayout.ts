/** Screen-space layout shared by the combat HUD; no Phaser dependencies.
 *
 * 固定尺寸布局，不做整组 UI 缩放。武器与圆形技能键依次排在左上状态区下方。
 */
export const HUD_BASE = {
  margin: 18,
  gap: 12,
  loadoutWidth: 286,
  loadoutHeight: 84,
  skillSize: 104,
  top: 176,
} as const

/** 兼容旧调用名。 */
export const BOTTOM_HUD = HUD_BASE

export interface HudBox {
  x: number
  y: number
  width: number
  height: number
  scale: number
}

export function combatHudLayout(
  _width: number,
  _height: number,
): { loadout: HudBox; skill: HudBox; stacked: boolean } {
  const { margin, gap, loadoutWidth, loadoutHeight, skillSize, top } = HUD_BASE
  const loadout = {
    x: margin,
    y: top,
    width: loadoutWidth,
    height: loadoutHeight,
    scale: 1,
  }
  const skill = {
    x: margin,
    y: top + loadoutHeight + gap,
    width: skillSize,
    height: skillSize,
    scale: 1,
  }
  return { loadout, skill, stacked: true }
}
