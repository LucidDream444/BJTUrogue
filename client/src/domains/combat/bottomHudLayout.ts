/** Screen-space layout shared by the combat HUD; no Phaser dependencies.
 *
 * 设计基准是 1920×1080。窗口变大/变小时，整组 HUD 以同一倍率缩放；
 * 窄屏再叠一道可用宽度上限，避免武器卡压到画面中央。
 */
export const HUD_BASE = {
  viewportWidth: 1920,
  viewportHeight: 1080,
  margin: 18,
  gap: 12,
  loadoutWidth: 286,
  loadoutHeight: 84,
  skillSize: 104,
  /** 顶部状态条 + 通知栏占用的基准高度；武器/技能从这下面开始。 */
  top: 176,
  minScale: 0.55,
  maxScale: 1.5,
} as const

/** 兼容旧调用名；实际尺寸已经是新武器卡 + 圆形技能图标。 */
export const BOTTOM_HUD = HUD_BASE

export interface HudBox {
  x: number
  y: number
  width: number
  height: number
  scale: number
}

export function combatUiScale(width: number, height: number): number {
  const fit = Math.min(width / HUD_BASE.viewportWidth, height / HUD_BASE.viewportHeight)
  return Math.min(HUD_BASE.maxScale, Math.max(HUD_BASE.minScale, fit))
}

export function combatHudLayout(
  width: number,
  height: number,
): { loadout: HudBox; skill: HudBox; stacked: boolean } {
  const { margin, loadoutWidth, loadoutHeight, gap, skillSize, top } = HUD_BASE
  // 小屏上 HUD 最多占屏宽 40%；余下空间始终留给战斗画面。
  const scale = Math.min(combatUiScale(width, height), (width * 0.4) / loadoutWidth)
  const x = margin * scale
  // 手机竖屏时小地图会占满右上横向空间，武器组改从它下方开始。
  const topBase = width < 600 ? 480 : top
  const loadout = {
    x,
    y: topBase * scale,
    width: loadoutWidth * scale,
    height: loadoutHeight * scale,
    scale,
  }
  const skill = {
    x,
    y: loadout.y + loadout.height + gap * scale,
    width: skillSize * scale,
    height: skillSize * scale,
    scale,
  }
  return { loadout, skill, stacked: true }
}
