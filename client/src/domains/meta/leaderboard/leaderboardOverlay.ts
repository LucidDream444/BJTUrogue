/**
 * 排行榜弹层（DOM）。两个榜：
 * - BOSSRUSH：按通关耗时升序
 * - 剧情模式：按 scoreForRun 算出的得分降序
 * 打开/切页时才发请求；失败只显示错误，不影响游戏。
 */
import {
  fetchLeaderboardWithCache,
  type LeaderboardMode,
  type LeaderboardRow,
} from './leaderboardService'

const PAPER = '#f6f4ef'
const INK = '#29344f'
const MUTED = '#596580'
const LINE = '#c2c8da'
const ACCENT = '#445ac0'

export function mountLeaderboardOverlay(onClose?: () => void): () => void {
  let closed = false
  let mode: LeaderboardMode = 'bossrush'
  let loadId = 0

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
    `width:min(760px,calc(100vw - 32px));max-height:86vh;overflow:auto;background:${PAPER};` +
    `border:1px solid ${LINE};border-radius:12px;padding:24px 26px;box-shadow:0 24px 60px #0006;` +
    'display:flex;flex-direction:column;gap:10px;position:relative'
  root.appendChild(card)

  const title = document.createElement('div')
  title.textContent = '排行榜'
  title.style.cssText = `font:600 26px/1.3 Georgia,'Songti SC',serif;letter-spacing:2px`
  card.appendChild(title)

  const hint = document.createElement('div')
  hint.textContent =
    'BOSSRUSH 按通关时间升序；剧情模式得分 = 局内金币 + 通关房间数 + 时间奖励（按难度加权）。'
  hint.style.cssText = `font-size:13px;color:${MUTED}`
  card.appendChild(hint)

  const tabs = document.createElement('div')
  tabs.style.cssText = 'display:flex;gap:8px;margin:4px 0 2px'
  const bossrushTab = tab('BOSSRUSH · 通关时间')
  const campaignTab = tab('剧情模式 · 得分')
  tabs.appendChild(bossrushTab)
  tabs.appendChild(campaignTab)
  card.appendChild(tabs)

  const status = document.createElement('div')
  status.style.cssText = 'font-size:13px;min-height:20px;color:' + MUTED
  card.appendChild(status)

  const tableWrap = document.createElement('div')
  tableWrap.style.cssText = 'overflow:auto;border:1px solid ' + LINE + ';border-radius:8px;background:#fff'
  card.appendChild(tableWrap)

  const actions = document.createElement('div')
  actions.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:2px'
  const refresh = button('刷新', false)
  const close = button('关闭', true)
  actions.appendChild(refresh)
  actions.appendChild(close)
  card.appendChild(actions)

  const closeX = document.createElement('button')
  closeX.textContent = '×'
  closeX.setAttribute('aria-label', '关闭')
  closeX.style.cssText =
    `position:absolute;top:12px;right:14px;border:0;background:transparent;color:${MUTED};` +
    'font-size:26px;line-height:1;cursor:pointer'
  card.appendChild(closeX)

  const paintTabs = (): void => {
    for (const [tabEl, tabMode] of [
      [bossrushTab, 'bossrush'],
      [campaignTab, 'campaign'],
    ] as const) {
      const active = mode === tabMode
      tabEl.style.background = active ? ACCENT : 'transparent'
      tabEl.style.color = active ? '#fff' : INK
      tabEl.style.borderColor = active ? ACCENT : LINE
    }
  }

  const render = (rows: LeaderboardRow[]): void => {
    tableWrap.textContent = ''
    const table = document.createElement('table')
    table.style.cssText = 'width:100%;border-collapse:collapse;font-size:13px'
    const head = document.createElement('thead')
    const headRow = document.createElement('tr')
    const labels =
      mode === 'bossrush'
        ? ['名次', '玩家', '用时', '角色', '难度']
        : ['名次', '玩家', '得分', '局内金币', '清房', '用时']
    for (const label of labels) {
      const th = document.createElement('th')
      th.textContent = label
      th.style.cssText = `padding:8px 10px;text-align:left;background:#ece6da;color:${INK};font-weight:600;white-space:nowrap`
      headRow.appendChild(th)
    }
    head.appendChild(headRow)
    table.appendChild(head)

    const body = document.createElement('tbody')
    for (const row of rows) {
      const tr = document.createElement('tr')
      const cells =
        mode === 'bossrush'
          ? [
              String(row.rank ?? '-'),
              row.player_name,
              formatDuration(row.elapsed_ms),
              row.character_id || '-',
              row.difficulty || '-',
            ]
          : [
              String(row.rank ?? '-'),
              row.player_name,
              formatScore(row.score),
              formatScore(row.run_coins_earned),
              String(row.cleared_rooms),
              formatDuration(row.elapsed_ms),
            ]
      for (const value of cells) {
        const td = document.createElement('td')
        td.textContent = value
        td.style.cssText = `padding:7px 10px;border-top:1px solid #eee6d8;white-space:nowrap;color:${INK}`
        tr.appendChild(td)
      }
      body.appendChild(tr)
    }
    table.appendChild(body)
    tableWrap.appendChild(table)
    if (rows.length === 0) {
      const empty = document.createElement('div')
      empty.textContent = '这个榜还没有通关记录。'
      empty.style.cssText = `padding:22px;text-align:center;color:${MUTED}`
      tableWrap.appendChild(empty)
    }
  }

  const load = (): void => {
    const id = ++loadId
    paintTabs()
    status.style.color = MUTED
    status.textContent = '加载中…'
    void fetchLeaderboardWithCache(mode, 50)
      .then(({ rows, cached, fetchedAt }) => {
        if (closed || id !== loadId) return
        status.textContent = `${cached ? '离线缓存' : '已获取'} · 上次更新 ${new Date(fetchedAt).toLocaleString('zh-CN')}`
        render(rows)
      })
      .catch((err: unknown) => {
        if (closed || id !== loadId) return
        status.style.color = '#ad453f'
        status.textContent = `加载失败：${err instanceof Error ? err.message : String(err)}`
      })
  }

  const setMode = (next: LeaderboardMode): void => {
    mode = next
    load()
  }

  bossrushTab.addEventListener('click', () => setMode('bossrush'))
  campaignTab.addEventListener('click', () => setMode('campaign'))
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

function tab(text: string): HTMLButtonElement {
  const el = document.createElement('button')
  el.textContent = text
  el.style.cssText =
    `padding:8px 14px;border-radius:6px;border:1px solid ${LINE};background:transparent;` +
    `color:${INK};font:inherit;cursor:pointer`
  return el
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

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function formatScore(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString('zh-CN')
}
