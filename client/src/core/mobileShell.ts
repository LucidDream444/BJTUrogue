/**
 * 移动浏览器壳：横屏提示、全屏请求和浏览器手势/缩放兜底。
 *
 * 纯 DOM，不依赖 Phaser；必须在游戏创建前安装，登录门/菜单也能被横屏遮罩覆盖。
 * 全屏和 orientation lock 只能由用户点击触发，失败时只提示、不阻断游戏。
 */
const OVERLAY_ID = 'mobile-orientation-gate'

export function isMobileLike(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false
  if (navigator.maxTouchPoints > 0) {
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true
    if (window.matchMedia?.('(pointer: coarse)').matches && !window.matchMedia?.('(hover: hover)').matches)
      return true
  }
  return false
}

function installStyles(): void {
  if (document.getElementById(`${OVERLAY_ID}-style`)) return
  const style = document.createElement('style')
  style.id = `${OVERLAY_ID}-style`
  style.textContent = `
    #${OVERLAY_ID} {
      position: fixed;
      inset: 0;
      z-index: 100000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
      box-sizing: border-box;
      background: #0b0b10;
      color: #ffe8a3;
      font: 600 18px/1.8 system-ui, -apple-system, 'Microsoft YaHei', sans-serif;
      text-align: center;
      touch-action: none;
    }
    #${OVERLAY_ID} .mobile-orientation-card { max-width: 520px; padding: 24px; }
    #${OVERLAY_ID} .mobile-orientation-icon { font-size: 42px; margin-bottom: 12px; }
    #${OVERLAY_ID} button {
      display: block;
      width: 100%;
      margin-top: 20px;
      padding: 13px 20px;
      border: 1px solid #d5b274;
      border-radius: 10px;
      background: #3c5139;
      color: #fff4d4;
      font: 600 16px system-ui, sans-serif;
    }
    html.mobile-game, html.mobile-game body { overscroll-behavior: none; touch-action: none; }
    html.mobile-game #game-root, html.mobile-game #game-root canvas { touch-action: none; }
  `
  document.head.append(style)
}

function isPortrait(): boolean {
  return window.innerHeight > window.innerWidth
}

export function installMobileShell(): void {
  if (!isMobileLike()) return
  installStyles()
  document.documentElement.classList.add('mobile-game')

  const gate = document.createElement('div')
  gate.id = OVERLAY_ID
  const card = document.createElement('div')
  card.className = 'mobile-orientation-card'
  card.innerHTML =
    '<div class="mobile-orientation-icon">▭</div>' +
    '<div>请将手机横过来游玩</div>' +
    '<div style="font-size:13px;font-weight:400;opacity:.72;margin-top:8px">' +
    '横屏后点击按钮进入全屏，隐藏浏览器上下栏</div>'
  const button = document.createElement('button')
  button.textContent = '进入横屏全屏'
  button.type = 'button'
  card.append(button)
  gate.append(card)
  document.body.append(gate)

  const sync = (): void => {
    // 只在竖屏挡住游戏；横屏时移除遮罩，保留全屏请求能力。
    gate.style.display = isPortrait() ? 'flex' : 'none'
  }

  const enterImmersive = async (): Promise<void> => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.()
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>
      }
      await orientation?.lock?.('landscape')
    } catch {
      // iOS Safari 不支持网页全屏/锁定；让用户手动横屏即可
    }
    sync()
  }

  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    void enterImmersive()
  })

  // 横屏后第一次用户点击时尝试进入全屏。必须发生在手势回调里。
  document.addEventListener(
    'pointerdown',
    () => {
      if (!isPortrait()) void enterImmersive()
    },
    { once: true, capture: true },
  )

  window.addEventListener('resize', sync)
  window.addEventListener('orientationchange', sync)
  sync()
}

/**
 * 移动端按物理像素渲染，但 CSS 仍按视口尺寸显示。
 *
 * Phaser 的 `RESIZE` 模式会把画布强制设成父容器尺寸，`ScaleManager.resize()`
 * 会被 `updateScale()` 立刻覆盖回去（3.90 实测），所以高 DPI 不能靠 resize。
 * 移动端改用 `Phaser.Scale.NONE`：游戏内部尺寸 = 视口 × DPR，画布 CSS 尺寸 = 视口。
 * 文字和像素画按物理像素生成，浏览器 1:1 显示；相机看到的范围也按物理尺寸计算。
 *
 * 这里只做 DOM/尺寸计算，不 import Phaser，保持 core 的零引擎依赖。
 */
export function mobileRenderSize(): {
  width: number
  height: number
  cssWidth: number
  cssHeight: number
} | null {
  if (!isMobileLike()) return null
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
  const cssWidth = Math.max(1, Math.round(window.innerWidth))
  const cssHeight = Math.max(1, Math.round(window.innerHeight))
  return {
    width: Math.max(1, Math.round(cssWidth * dpr)),
    height: Math.max(1, Math.round(cssHeight * dpr)),
    cssWidth,
    cssHeight,
  }
}

export interface MobileScaleTarget {
  scale: { resize(width: number, height: number): unknown }
  canvas: HTMLCanvasElement
}

/** 游戏创建后调用：窗口变化时同步 NONE 模式的内部尺寸和画布 CSS。 */
export function installMobileCanvasScale(game: MobileScaleTarget): void {
  const apply = (): void => {
    const size = mobileRenderSize()
    if (!size) return
    game.scale.resize(size.width, size.height)
    game.canvas.style.width = `${size.cssWidth}px`
    game.canvas.style.height = `${size.cssHeight}px`
  }
  window.addEventListener('resize', apply)
  window.addEventListener('orientationchange', apply)
  apply()
}
