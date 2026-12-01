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
  const fit = (): void => {
    content.style.transform = 'none'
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
  return {
    fit,
    destroy: () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      observer?.disconnect()
    },
  }
}
