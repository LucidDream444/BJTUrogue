/**
 * BUG 反馈弹层（DOM）。分类 + 标题 + 文本描述；提交到 `/api/feedback/`。
 * 不做附件（本界面只收文本），提交失败只影响这一条反馈，不影响游戏。
 */
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_SEVERITIES,
  submitFeedback,
  type FeedbackCategory,
  type FeedbackSeverity,
} from './feedbackService'

const PAPER = '#f6f4ef'
const INK = '#29344f'
const MUTED = '#596580'
const LINE = '#c2c8da'
const ACCENT = '#445ac0'

export function mountFeedbackOverlay(
  onClose?: () => void,
  accessToken?: () => string | null,
): () => void {
  let closed = false
  const cleanup = (): void => {
    if (closed) return
    closed = true
    root.remove()
    onClose?.()
  }

  const root = document.createElement('div')
  root.style.cssText =
    'position:fixed;inset:0;z-index:99998;display:flex;align-items:center;justify-content:center;' +
    'padding:20px;background:rgba(7,19,30,.58);backdrop-filter:blur(5px);' +
    "font:14px/1.6 system-ui,-apple-system,'Microsoft YaHei',sans-serif;color:" + INK

  const card = document.createElement('div')
  card.style.cssText =
    `width:min(560px,calc(100vw - 32px));max-height:86vh;overflow:auto;background:${PAPER};` +
    `border:1px solid ${LINE};border-radius:12px;padding:26px 28px;box-shadow:0 24px 60px #0006;` +
    'display:flex;flex-direction:column;gap:12px;position:relative'
  root.appendChild(card)

  const title = document.createElement('div')
  title.textContent = 'BUG 反馈'
  title.style.cssText = `font:600 26px/1.3 Georgia,'Songti SC',serif;letter-spacing:2px;color:${INK}`
  card.appendChild(title)

  const hint = document.createElement('div')
  hint.textContent = '请先选择分类，再写清楚发生了什么；提交后维护人员会在后台按分类处理。'
  hint.style.cssText = `font-size:13px;color:${MUTED};margin-bottom:2px`
  card.appendChild(hint)

  const row = document.createElement('div')
  row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap'
  const category = select(FEEDBACK_CATEGORIES)
  const severity = select(FEEDBACK_SEVERITIES, 'medium')
  row.appendChild(field('分类', category))
  row.appendChild(field('严重度', severity))
  card.appendChild(row)

  const titleInput = input('一句话概括问题')
  card.appendChild(field('标题', titleInput))
  const description = textarea('详细描述：在哪个模式/哪一屏、做了什么、看到什么', 5)
  card.appendChild(field('文本描述', description))
  const repro = textarea('复现步骤（可选）', 3)
  card.appendChild(field('复现步骤', repro))

  const status = document.createElement('div')
  status.style.cssText = 'font-size:13px;min-height:20px;color:#ad453f'
  card.appendChild(status)

  const actions = document.createElement('div')
  actions.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:2px'
  const cancel = button('取消', false)
  const submit = button('提交反馈', true)
  actions.appendChild(cancel)
  actions.appendChild(submit)
  card.appendChild(actions)

  const close = document.createElement('button')
  close.textContent = '×'
  close.setAttribute('aria-label', '关闭')
  close.style.cssText =
    `position:absolute;top:12px;right:14px;border:0;background:transparent;color:${MUTED};` +
    'font-size:26px;line-height:1;cursor:pointer'
  card.appendChild(close)

  cancel.addEventListener('click', cleanup)
  close.addEventListener('click', cleanup)
  root.addEventListener('pointerdown', (event) => {
    if (event.target === root) cleanup()
  })

  submit.addEventListener('click', () => {
    const t = titleInput.value.trim()
    const d = description.value.trim()
    if (!t) {
      status.textContent = '请填写标题'
      titleInput.focus()
      return
    }
    if (!d) {
      status.textContent = '请填写文本描述'
      description.focus()
      return
    }
    if (submit.disabled) return
    submit.disabled = true
    submit.textContent = '提交中…'
    status.textContent = ''
    void submitFeedback({
      category: category.value as FeedbackCategory,
      severity: severity.value as FeedbackSeverity,
      title: t,
      description: d,
      reproSteps: repro.value,
      token: accessToken?.() ?? null,
    })
      .then(() => {
        status.style.color = '#2f6f5f'
        status.textContent = '已提交，感谢反馈。'
        submit.textContent = '已提交'
        window.setTimeout(cleanup, 1200)
      })
      .catch((err: unknown) => {
        status.style.color = '#ad453f'
        status.textContent = `提交失败：${err instanceof Error ? err.message : String(err)}`
        submit.disabled = false
        submit.textContent = '提交反馈'
      })
  })

  // Phaser 在 window 上捕获键盘/指针；弹层打开时把事件留在表单里。
  for (const evt of [
    'keydown',
    'keyup',
    'keypress',
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'touchstart',
    'touchend',
  ]) {
    root.addEventListener(evt, (event) => event.stopPropagation())
  }
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') cleanup()
  })

  document.body.appendChild(root)
  titleInput.focus()
  return cleanup
}

function field(label: string, control: HTMLElement): HTMLElement {
  const wrap = document.createElement('label')
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:5px;flex:1;min-width:150px;font-size:13px'
  const caption = document.createElement('span')
  caption.textContent = label
  caption.style.cssText = `color:${MUTED};letter-spacing:1px`
  wrap.appendChild(caption)
  wrap.appendChild(control)
  return wrap
}

function input(placeholder: string): HTMLInputElement {
  const el = document.createElement('input')
  el.placeholder = placeholder
  el.style.cssText = inputStyle()
  return el
}

function textarea(placeholder: string, rows: number): HTMLTextAreaElement {
  const el = document.createElement('textarea')
  el.placeholder = placeholder
  el.rows = rows
  el.style.cssText = inputStyle() + 'resize:vertical;min-height:72px'
  return el
}

function select(options: readonly (readonly [string, string])[], value?: string): HTMLSelectElement {
  const el = document.createElement('select')
  el.style.cssText = inputStyle()
  for (const [optionValue, label] of options) {
    const option = document.createElement('option')
    option.value = optionValue
    option.textContent = label
    el.appendChild(option)
  }
  if (value) el.value = value
  return el
}

function inputStyle(): string {
  return (
    `width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid ${LINE};border-radius:6px;` +
    `background:#fff;color:${INK};font:inherit;outline-color:${ACCENT}`
  )
}

function button(text: string, primary: boolean): HTMLButtonElement {
  const el = document.createElement('button')
  el.textContent = text
  el.style.cssText =
    'padding:9px 20px;border-radius:6px;border:1px solid ' +
    (primary ? ACCENT : LINE) +
    ';background:' +
    (primary ? ACCENT : 'transparent') +
    ';color:' +
    (primary ? '#fff' : INK) +
    ';font:inherit;cursor:pointer'
  return el
}
