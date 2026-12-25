/**
 * 账号入口(简陋版):登录是可选能力,玩家也可以直接进入本地模式。
 * 登录成功后立即放行,云存档同步在后台继续;角落保留账号/退出入口。
 * 正式 UI 由 D4 后续接替。
 */
import { isMobileLike } from '@/core/mobileShell'
import type { CloudSyncService } from './cloudSyncService'
import { recordGuestLoginClick } from './guestLoginTelemetry'
import type { CloudSyncRunResult } from './types'

export interface LocalPlayOptions {
  initialLocalMode?: boolean
  onLocalModeChange?: (active: boolean) => void
}

export function mountCloudAuthOverlay(
  cloud: CloudSyncService,
  onAuthChange?: () => void,
  localPlay: LocalPlayOptions = {},
): () => void {
  let localMode = localPlay.initialLocalMode === true
  const mobile = isMobileLike()

  // 未选择本地模式时显示账号入口;本地模式不会弹出登录请求。
  const gate = document.createElement('div')
  gate.style.cssText =
    'position:fixed;inset:0;z-index:99999;background:rgba(9,11,19,0.97);' +
    'display:flex;align-items:center;justify-content:center;font:15px/1.6 system-ui,sans-serif;color:#e8e8f0'

  const card = document.createElement('div')
  card.style.cssText =
    'background:#1b1e30;padding:32px 36px;border-radius:14px;width:320px;' +
    'box-shadow:0 12px 40px rgba(0,0,0,0.5);display:flex;flex-direction:column;gap:10px'
  gate.appendChild(card)

  const title = document.createElement('div')
  title.textContent = '《课后勇者》账号'
  title.style.cssText = 'font-size:20px;font-weight:600;text-align:center'
  card.appendChild(title)

  const subtitle = document.createElement('div')
  subtitle.textContent = '登录可使用云存档；也可以直接本地游玩'
  subtitle.style.cssText = 'font-size:13px;opacity:0.7;text-align:center;margin-bottom:6px'
  card.appendChild(subtitle)

  const username = input('用户名')
  const password = input('密码', true)
  card.appendChild(username)
  card.appendChild(password)

  const hint = document.createElement('div')
  hint.textContent = '密码至少 8 位'
  hint.style.cssText = 'font-size:12px;opacity:0.6'
  card.appendChild(hint)

  const status = document.createElement('div')
  status.style.cssText = 'font-size:13px;min-height:20px;text-align:center;opacity:0.85'
  card.appendChild(status)

  const row = document.createElement('div')
  row.style.cssText = 'display:flex;gap:10px'
  const registerBtn = btn('注册新账号', '#3a5a8c')
  const loginBtn = btn('登录', '#2f9e6e')
  row.appendChild(registerBtn)
  row.appendChild(loginBtn)
  card.appendChild(row)

  const localBtn = btn('本地游玩（不登录）', '#4d5568')
  localBtn.style.flex = 'none'
  card.appendChild(localBtn)

  const localHint = document.createElement('div')
  localHint.textContent = '本地进度保存在当前浏览器；云存档和排行榜需要登录。'
  localHint.style.cssText = 'font-size:12px;opacity:0.55;text-align:center'
  card.appendChild(localHint)

  document.body.appendChild(gate)

  // 关键:Phaser 在 window 上 addCapture 了 SPACE/BACKSPACE/ENTER 等键并 preventDefault,
  // 会把 HTML 输入框的退格/空格/回车吞掉。这里在门内拦截冒泡,让这些事件到不了 window。
  for (const evt of ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
    gate.addEventListener(evt, (e) => e.stopPropagation())
  }

  // 已登录或本地游玩时的小角标。
  const badge = document.createElement('div')
  badge.style.cssText = mobile
    ? 'position:fixed;top:104px;left:12px;right:auto;z-index:99997;display:none;align-items:center;' +
      'justify-content:space-between;gap:6px;width:auto;max-width:min(210px,calc(100vw - 24px));' +
      'box-sizing:border-box;background:rgba(27,30,48,0.82);color:#e8e8f0;padding:3px 6px;' +
      'border-radius:5px;font:11px system-ui,sans-serif'
    : 'position:fixed;top:120px;left:16px;right:auto;z-index:99999;display:none;align-items:center;' +
      'justify-content:space-between;gap:8px;width:316px;max-width:calc(100vw - 32px);' +
      'box-sizing:border-box;background:rgba(27,30,48,0.9);color:#e8e8f0;padding:6px 10px;' +
      'border-radius:6px;font:13px system-ui,sans-serif'
  const badgeName = document.createElement('span')
  if (mobile) badgeName.style.cssText =
    'min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
  badge.appendChild(badgeName)
  const badgeActionBtn = btn('退出', '#5a3a4a')
  badgeActionBtn.style.cssText = mobile
    ? 'flex:none;padding:2px 6px;border-radius:4px;border:1px solid #666;' +
      'background:#3a2a35;color:#e8e8f0;cursor:pointer;font:10px system-ui,sans-serif'
    : 'flex:none;padding:3px 8px;border-radius:4px;border:1px solid #666;' +
      'background:#3a2a35;color:#e8e8f0;cursor:pointer;font:12px system-ui,sans-serif'
  badge.appendChild(badgeActionBtn)
  document.body.appendChild(badge)

  function setLocalMode(active: boolean): void {
    localMode = active
    localPlay.onLocalModeChange?.(active)
  }

  function refresh(): void {
    if (cloud.currentAccountKey) {
      setLocalMode(false)
      gate.style.display = 'none'
      badge.style.display = 'flex'
      badgeName.textContent = `${cloud.connectionState === 'reauth-required' ? '需重新登录' : cloud.connectionState === 'online' ? '已登录' : '离线账号'}：${cloud.currentAccountKey ?? ''}`
    } else if (localMode) {
      gate.style.display = 'none'
      badge.style.display = 'flex'
      badgeName.textContent = mobile ? '本地模式' : '本地模式 · 进度保存在本机'
    } else {
      gate.style.display = 'flex'
      badge.style.display = 'none'
      if (!mobile) username.focus()
    }
    if (cloud.isLoggedIn) {
      badgeActionBtn.textContent = '退出'
      badgeActionBtn.style.background = '#3a2a35'
    } else {
      badgeActionBtn.textContent = mobile ? '登录' : '登录 / 注册'
      badgeActionBtn.style.background = '#3a5a8c'
    }
    onAuthChange?.()
  }

  async function finishAccountEntry(label: string): Promise<void> {
    // 管理员仍走后台跳转；普通玩家的云同步完全在后台，不阻塞进游戏。
    const adminUrl = await cloud.openAdminSession()
    if (adminUrl) {
      status.textContent = '管理员登录成功，正在进入管理后台…'
      window.location.assign(adminUrl)
      return
    }
    status.textContent = `${label}成功，正在后台同步云存档…`
    const result = await cloud.sync()
    status.textContent = `云同步结果：${result.kind}`
  }

  let conflictPanel: HTMLDivElement | null = null
  function showSyncResult(result: CloudSyncRunResult): void {
    if (result.kind === 'conflict' && !conflictPanel) {
      const panel = document.createElement('div')
      conflictPanel = panel
      panel.style.cssText = 'position:fixed;inset:0;z-index:100001;background:#101728eF;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:18px;padding:24px;color:#fff;font:16px system-ui'
      for (const event of ['pointerdown', 'pointerup', 'keydown', 'keyup']) panel.addEventListener(event, (e) => e.stopPropagation())
      const description = document.createElement('div')
      description.textContent = `两端均有新进度。选择前会完整备份双方存档。\n本地：金币 ${result.local.coins}，局数 ${result.local.runs}；云端：金币 ${result.cloud.coins}，局数 ${result.cloud.runs}。`
      description.style.whiteSpace = 'pre-wrap'
      panel.append(description)
      for (const [label, choice] of [['保留本地进度', 'local'], ['使用云端进度', 'cloud']] as const) {
        const choose = btn(label, '#405a7b')
        choose.onclick = () => { choose.disabled = true; void cloud.resolveConflict(choice).then((resolved) => {
          description.textContent = `处理结果：${resolved.kind}`
          if (resolved.kind === 'uploaded' || resolved.kind === 'downloaded') { panel.remove(); conflictPanel = null; onAuthChange?.() }
          else choose.disabled = false
        }) }
        panel.append(choose)
      }
      const cancel = btn('稍后处理，继续本地游玩', '#555')
      cancel.onclick = () => { panel.remove(); conflictPanel = null }
      panel.append(cancel); document.body.append(panel)
    }
  }

  const stopSyncResults = cloud.subscribe(showSyncResult)
  const stopConnection = cloud.subscribeConnection(() => refresh())

  async function run(label: string, fn: () => Promise<void>): Promise<void> {
    status.textContent = `${label}中…`
    try {
      await fn()
      status.textContent = `${label}成功`
      refresh()
      void finishAccountEntry(label).catch((err: unknown) => {
        status.textContent =
          `已登录，云同步暂不可用：${err instanceof Error ? err.message : String(err)}`
        console.warn('[云存档] 后台同步失败，不影响游戏', err)
      })
    } catch (err) {
      status.textContent = `${label}失败:${err instanceof Error ? err.message : String(err)}`
      console.error(`[云存档] ${label}失败`, err)
    }
  }

  function validate(): string | null {
    const u = username.value.trim()
    const p = password.value
    if (!u) return '请输入用户名'
    if (p.length < 8) return '密码至少 8 位'
    return null
  }

  registerBtn.onclick = () => {
    const err = validate()
    if (err) {
      status.textContent = err
      return
    }
    void run('注册', () => cloud.register(username.value.trim(), password.value))
  }
  loginBtn.onclick = () => {
    const err = validate()
    if (err) {
      status.textContent = err
      return
    }
    void run('登录', () => cloud.login(username.value.trim(), password.value))
  }
  localBtn.onclick = () => {
    // 先放行本地游玩，再异步记一次点击；网络失败不能挡住按钮。
    recordGuestLoginClick()
    setLocalMode(true)
    status.textContent = ''
    refresh()
  }
  badgeActionBtn.onclick = () => {
    if (cloud.isLoggedIn) {
      cloud.logout()
    }
    setLocalMode(false)
    username.value = ''
    password.value = ''
    status.textContent = ''
    refresh()
  }

  // 密码框回车 = 登录
  password.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loginBtn.click()
  })

  refresh()
  return () => {
    stopSyncResults()
    stopConnection()
    conflictPanel?.remove()
    gate.remove()
    badge.remove()
  }
}

function input(placeholder: string, isPassword = false): HTMLInputElement {
  const el = document.createElement('input')
  el.placeholder = placeholder
  if (isPassword) el.type = 'password'
  el.style.cssText =
    'width:100%;box-sizing:border-box;padding:9px 12px;border-radius:8px;' +
    'border:1px solid #444;background:#11141f;color:#e8e8f0;font:inherit'
  return el
}

function btn(text: string, bg: string): HTMLButtonElement {
  const b = document.createElement('button')
  b.textContent = text
  b.style.cssText =
    'flex:1;padding:9px 0;border-radius:8px;border:none;cursor:pointer;' +
    `background:${bg};color:#fff;font:inherit;font-weight:500`
  return b
}
