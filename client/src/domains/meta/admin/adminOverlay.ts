/**
 * 游戏内管理面板（DOM）。用游戏登录得到的 JWT 调 `/api/admin/overview/`，
 * 不需要再登一次 Django Admin；完整后台仍在 `/admin/`。
 */
import type { CloudSyncService } from '../cloud/cloudSyncService'
import type { AdminOverview } from './adminTypes'

const PAPER = '#f6f4ef'
const INK = '#29344f'
const MUTED = '#596580'
const LINE = '#c2c8da'
const ACCENT = '#445ac0'

export function mountAdminOverlay(
  cloud: CloudSyncService,
  onClose?: () => void,
): () => void {
  let closed = false
  const root = document.createElement('div')
  root.style.cssText =
    'position:fixed;inset:0;z-index:99998;display:flex;align-items:center;justify-content:center;' +
    'padding:20px;background:rgba(7,19,30,.58);backdrop-filter:blur(5px);' +
    "font:14px/1.6 system-ui,-apple-system,'Microsoft YaHei',sans-serif;color:" + INK

  const cleanup = (): void => {
    if (closed) return
    closed = true
    root.remove()
    onClose?.()
  }

  const card = document.createElement('div')
  card.style.cssText =
    `width:min(820px,calc(100vw - 32px));max-height:88vh;overflow:auto;background:${PAPER};` +
    `border:1px solid ${LINE};border-radius:12px;padding:24px 26px;box-shadow:0 24px 60px #0006;` +
    'display:flex;flex-direction:column;gap:10px;position:relative'
  root.appendChild(card)

  const title = document.createElement('div')
  title.textContent = '管理面板'
  title.style.cssText = "font:600 26px/1.3 Georgia,'Songti SC',serif;letter-spacing:2px"
  card.appendChild(title)

  const hint = document.createElement('div')
  hint.textContent = '用当前游戏账号的 JWT 读取；完整 Django 后台仍在 /admin/。'
  hint.style.cssText = `font-size:13px;color:${MUTED}`
  card.appendChild(hint)

  const status = document.createElement('div')
  status.style.cssText = 'font-size:13px;min-height:20px;color:' + MUTED
  card.appendChild(status)

  const content = document.createElement('div')
  content.style.cssText = 'display:flex;flex-direction:column;gap:12px'
  card.appendChild(content)

  const actions = document.createElement('div')
  actions.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:2px'
  const refresh = button('刷新', false)
  const close = button('关闭', true)
  actions.append(refresh, close)
  card.appendChild(actions)

  const closeX = document.createElement('button')
  closeX.textContent = '×'
  closeX.setAttribute('aria-label', '关闭')
  closeX.style.cssText =
    `position:absolute;top:12px;right:14px;border:0;background:transparent;color:${MUTED};` +
    'font-size:26px;line-height:1;cursor:pointer'
  card.appendChild(closeX)

  const render = (data: AdminOverview): void => {
    content.textContent = ''
    const cards = document.createElement('div')
    cards.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap'
    for (const [label, value] of [
      ['账号数量', data.user_count],
      ['云存档数量', data.cloud_save_count],
      ['BUG 工单总数', data.ticket_count],
      ['未关闭工单', data.open_ticket_count],
    ] as const) {
      const box = document.createElement('div')
      box.style.cssText = `min-width:130px;padding:10px 14px;background:#fff;border:1px solid ${LINE};border-radius:8px`
      const number = document.createElement('b')
      number.textContent = String(value)
      number.style.cssText = 'display:block;font-size:26px;line-height:1.2'
      const caption = document.createElement('span')
      caption.textContent = label
      caption.style.cssText = `font-size:12px;color:${MUTED}`
      box.append(number, caption)
      cards.appendChild(box)
    }
    content.appendChild(cards)

    content.appendChild(table(
      ['BUG 分类', '数量'],
      data.categories.map((category) => [category.label, String(category.count)]),
    ))

    content.appendChild(table(
      ['标题', '分类', '严重度', '状态', '提交者', '时间'],
      data.latest_tickets.map((ticket) => [
        ticket.title,
        ticket.category_label,
        ticket.severity_label,
        ticket.status_label,
        ticket.player_name,
        formatTime(ticket.created_at),
      ]),
    ))
  }

  const load = (): void => {
    status.style.color = MUTED
    status.textContent = '加载中…'
    void cloud.fetchAdminOverview().then((data) => {
      if (closed) return
      if (!data) {
        status.style.color = '#ad453f'
        status.textContent = '没有管理员权限，或网络不可用。'
        return
      }
      status.textContent = ''
      render(data)
    }).catch((err: unknown) => {
      if (closed) return
      status.style.color = '#ad453f'
      status.textContent = `加载失败：${err instanceof Error ? err.message : String(err)}`
    })
  }

  refresh.addEventListener('click', load)
  close.addEventListener('click', cleanup)
  closeX.addEventListener('click', cleanup)
  root.addEventListener('pointerdown', (event) => {
    if (event.target === root) cleanup()
  })
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') cleanup()
  })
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

  document.body.appendChild(root)
  load()
  return cleanup
}

function table(headers: string[], rows: string[][]): HTMLElement {
  const wrap = document.createElement('div')
  wrap.style.cssText = `overflow:auto;border:1px solid ${LINE};border-radius:8px;background:#fff`
  const tableEl = document.createElement('table')
  tableEl.style.cssText = 'width:100%;border-collapse:collapse;font-size:13px'
  const head = document.createElement('thead')
  const headRow = document.createElement('tr')
  for (const label of headers) {
    const th = document.createElement('th')
    th.textContent = label
    th.style.cssText = `padding:7px 10px;text-align:left;background:#ece6da;font-weight:600;white-space:nowrap`
    headRow.appendChild(th)
  }
  head.appendChild(headRow)
  tableEl.appendChild(head)
  const body = document.createElement('tbody')
  for (const row of rows) {
    const tr = document.createElement('tr')
    for (const value of row) {
      const td = document.createElement('td')
      td.textContent = value
      td.style.cssText = `padding:6px 10px;border-top:1px solid #eee6d8;white-space:nowrap`
      tr.appendChild(td)
    }
    body.appendChild(tr)
  }
  tableEl.appendChild(body)
  wrap.appendChild(tableEl)
  return wrap
}

function button(text: string, primary: boolean): HTMLButtonElement {
  const el = document.createElement('button')
  el.textContent = text
  el.style.cssText =
    'padding:8px 18px;border-radius:6px;border:1px solid ' +
    (primary ? ACCENT : LINE) +
    ';background:' +
    (primary ? ACCENT : 'transparent') +
    ';color:' +
    (primary ? '#fff' : INK) +
    ';font:inherit;cursor:pointer'
  return el
}

function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN')
}
