/**
 * 输入模式识别（纯逻辑，node 下可测）。
 *
 * 判据是“主输入方式”而不是设备品牌：
 * - 触屏手机/平板：coarse pointer + no hover + touch points
 * - 触屏笔记本：有 touch points，但主指针仍是 fine + hover → 默认键鼠
 * - iPadOS 桌面模式：UA 伪装 Macintosh，但 touch points 仍存在
 *
 * 玩家可以在设置里覆盖；覆盖值存 localStorage，不进入云存档。
 */
export type InputMode = 'touch' | 'desktop'
export type InputModePreference = InputMode | 'auto'

export interface InputSignals {
  coarsePointer: boolean
  hover: boolean
  maxTouchPoints: number
  userAgent: string
}

export const INPUT_MODE_STORAGE_KEY = 'bjtu-rogue:input-mode'

export function readInputModePreference(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage,
): InputModePreference {
  try {
    const raw = storage?.getItem(INPUT_MODE_STORAGE_KEY)
    if (raw === 'touch' || raw === 'desktop') return raw
  } catch {
    // 隐私模式/禁用存储：回退自动
  }
  return 'auto'
}

export function writeInputModePreference(
  value: InputModePreference,
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage,
): void {
  try {
    storage?.setItem(INPUT_MODE_STORAGE_KEY, value)
  } catch {
    // 存不了只影响下次启动；本次仍然生效
  }
}

/** 从浏览器读取信号；测试可以完全绕过这个函数。 */
export function readInputSignals(): InputSignals {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { coarsePointer: false, hover: true, maxTouchPoints: 0, userAgent: '' }
  }
  return {
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    hover: window.matchMedia?.('(hover: hover)').matches ?? true,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    userAgent: navigator.userAgent ?? '',
  }
}

/**
 * 自动判断主输入方式。
 *
 * UA 只用于识别 iPadOS 桌面模式，不负责普通手机/PC 的主判断。
 */
export function detectInputMode(signals: InputSignals): InputMode {
  const touch = signals.maxTouchPoints > 0
  if (!touch) return 'desktop'

  // iPadOS 桌面模式：UA 可能是 Macintosh，但触屏仍然存在且没有 hover。
  const ipadDesktopUa = /Macintosh/i.test(signals.userAgent) && !signals.hover
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(signals.userAgent)
  if (ipadDesktopUa) return 'touch'

  // 手机/平板浏览器即使某些版本把 hover 报成 true，也按触屏处理；
  // 触屏笔记本的 UA 不是 Mobile，仍走下面的键鼠分支。
  if (mobileUa || (signals.coarsePointer && !signals.hover)) return 'touch'

  // 触屏笔记本/带鼠标平板：主指针是 fine 且有 hover，默认键鼠。
  return 'desktop'
}

export function resolveInputMode(
  preference: InputModePreference,
  signals: InputSignals = readInputSignals(),
): InputMode {
  return preference === 'auto' ? detectInputMode(signals) : preference
}
