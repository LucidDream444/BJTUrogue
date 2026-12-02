/**
 * 把一个 DOM 弹层等比缩进视口，保证不出现纵向滚动。
 *
 * 电梯/天赋这类弹层的内容是动态的（行数、已拥有天赋数），仅靠 CSS 断点
 * 无法保证每种手机尺寸都刚好放下；这里在显示和 resize 时测量一次，
 * 用 transform 等比缩放，布局尺寸仍是原尺寸，但视觉完整落在视口里。
 */
export interface FittedPanel {
  fit(): void
  destroy(): void
}

export function fitPanelToViewport(
  root: HTMLElement,
  content: HTMLElement,
  padding = 8,
): FittedPanel {
  let retry: number | null = null
  const scheduleRetry = (): void => {
    if (retry !== null) return
    retry = window.setTimeout(() => {
      retry = null
      fit()
    }, 120)
  }
  const fit = (): void => {
    content.style.transform = 'none'
    // 全屏/横竖屏切换的过渡帧里，视口可能短暂是 0 或极小；此时不要按 0 缩放，
    // 否则面板会被缩成看不见的一个点。等下一帧/下一百毫秒再量。
    if (window.innerWidth < 120 || window.innerHeight < 120) {
      root.style.overflow = 'auto'
      scheduleRetry()
      return
    }
    // 按弹层自己的内容盒算，而不是 window：root 可能还有 padding（电梯 24px、
    // 紧凑模式 6px），只减 window 会让内容刚好压在 padding 上仍判成「放得下」。
    const rootStyle = getComputedStyle(root)
    const padX =
      parseFloat(rootStyle.paddingLeft || '0') + parseFloat(rootStyle.paddingRight || '0')
    const padY =
      parseFloat(rootStyle.paddingTop || '0') + parseFloat(rootStyle.paddingBottom || '0')
    const boxWidth = Math.max(1, root.clientWidth - padX)
    const boxHeight = Math.max(1, root.clientHeight - padY)
    // 额外留白只影响缩放，不参与居中判断；否则内容本来正好填满时会平白左移。
    const availableWidth = Math.max(1, boxWidth - padding * 2)
    const availableHeight = Math.max(1, boxHeight - padding * 2)
    const width = Math.max(1, content.offsetWidth)
    const height = Math.max(1, content.offsetHeight)
    const scale = Math.min(1, availableWidth / width, availableHeight / height)
    // 极端情况下（布局尚未完成/内容异常大）宁可让面板按原尺寸显示并允许滚动，
    // 也不能 scale(0) 让它消失、把游戏永久留在暂停状态。
    if (!Number.isFinite(scale) || scale < 0.2) {
      root.style.overflow = 'auto'
      scheduleRetry()
      return
    }
    content.style.transformOrigin = 'center center'
    // 内容比容器大时，flex 的 auto margin 会退化成 0，盒子从 padding 边开始、
    // 缩放后视觉中心仍在原盒子中心，会偏下/偏右。补一个容器与内容的中心差。
    const dx = width > boxWidth ? (boxWidth - width) / 2 : 0
    const dy = height > boxHeight ? (boxHeight - height) / 2 : 0
    const shift = dx || dy ? `translate(${dx}px,${dy}px) ` : ''
    content.style.transform = scale < 0.999 || shift ? `${shift}scale(${scale})` : 'none'
    root.style.overflow = 'hidden'
  }
  const onResize = (): void => fit()
  window.addEventListener('resize', onResize)
  window.addEventListener('orientationchange', onResize)
  // 字体/图片加载后内容高度会变；transform 不改变布局尺寸，不会自激。
  const observer =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fit()) : null
  observer?.observe(content)
  // 等浏览器完成当前布局再量；show() 里 DOM 刚插入时 offsetHeight 可能还是 0。
  requestAnimationFrame(fit)
  // 部分浏览器在 fullscreen/orientation 变更后不会给面板一个 resize 事件；
  // 再补两次测量，保证开局天赋面板一定落在最终视口里。
  const late = window.setTimeout(fit, 240)
  const later = window.setTimeout(fit, 800)
  return {
    fit,
    destroy: () => {
      if (retry !== null) window.clearTimeout(retry)
      window.clearTimeout(late)
      window.clearTimeout(later)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      observer?.disconnect()
    },
  }
}
