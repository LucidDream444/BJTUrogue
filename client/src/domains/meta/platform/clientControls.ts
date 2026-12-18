import { ProfileStore } from '../profile/ProfileStore'
import { LocalStorageProfileStorage } from '../profile/storage'
import { exportProgress, importProgress } from '../profile/transfer'
import { profileStorageKeyForAccount } from '../profile/types'
import { apiUrl, jsonRequest } from '../cloud/api'
import { ScoreQueue } from '../leaderboard/scoreQueue'
import { isMobileLike } from '@/core/mobileShell'
import { nativeStorage, flushLocalData, openDownload } from './runtime'
import { validateManifest, compareVersions, type ReleaseManifest } from './releases'

const STYLE_ID = 'bjtu-client-controls-style'

function installStyles(): void {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .bjtu-client-controls-toggle {
      position: fixed;
      top: 12px;
      right: 12px;
      z-index: 99996;
      display: none;
      align-items: center;
      border: 1px solid #8c774b;
      border-radius: 6px;
      background: #142139e8;
      color: #e8e4d7;
      padding: 6px 10px;
      font: 12px system-ui;
      cursor: pointer;
      touch-action: manipulation;
    }
    .bjtu-client-controls {
      position: fixed;
      top: 48px;
      right: 12px;
      z-index: 99996;
      display: none;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      max-width: min(820px, calc(100vw - 24px));
      box-sizing: border-box;
      border: 1px solid #8c774b;
      border-radius: 8px;
      background: #111b2de8;
      color: #e8e4d7;
      padding: 8px 12px;
      font: 12px system-ui;
    }
    .bjtu-client-controls-actions {
      display: contents;
    }
    .bjtu-client-controls-button {
      border: 1px solid #b8a373;
      border-radius: 5px;
      background: #27334c;
      color: #fff4db;
      padding: 5px 9px;
      font: inherit;
      cursor: pointer;
      touch-action: manipulation;
    }
    .bjtu-client-controls-toggle.is-mobile {
      top: 8px;
      right: 8px;
      top: max(8px, env(safe-area-inset-top));
      right: max(8px, env(safe-area-inset-right));
      max-width: calc(100vw - 16px);
      padding: 5px 8px;
      font-size: 10px;
    }
    .bjtu-client-controls.is-mobile {
      top: auto;
      right: 8px;
      bottom: 8px;
      left: 8px;
      right: max(8px, env(safe-area-inset-right));
      bottom: max(8px, env(safe-area-inset-bottom));
      left: max(8px, env(safe-area-inset-left));
      max-width: none;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      padding: 7px 8px;
      font-size: 10px;
      box-shadow: 0 8px 24px #0008;
    }
    .bjtu-client-controls.is-mobile .bjtu-client-controls-status {
      max-width: 100%;
      overflow: hidden;
      line-height: 1.35;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bjtu-client-controls.is-mobile .bjtu-client-controls-actions {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 5px;
    }
    .bjtu-client-controls.is-mobile .bjtu-client-controls-button {
      width: 100%;
      min-width: 0;
      min-height: 30px;
      overflow: hidden;
      padding: 5px 3px;
      font-size: 10px;
      line-height: 1.2;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `
  document.head.append(style)
}

/** Native utility controls live in menus; no DOM controls appear over a battle. */
export function mountClientControls(inMenu: () => boolean): () => void {
  installStyles()
  const mobile = isMobileLike()
  const storage = new LocalStorageProfileStorage()
  const root = document.createElement('div')
  root.className = 'bjtu-client-controls'
  if (mobile) root.classList.add('is-mobile')
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'bjtu-client-controls-toggle'
  if (mobile) toggle.classList.add('is-mobile')
  toggle.textContent = '客户端 · 存档与更新'
  let expanded = false
  toggle.onclick = (event) => { event.stopPropagation(); expanded = !expanded; paint() }
  for (const event of ['pointerdown', 'pointerup', 'keydown', 'keyup']) toggle.addEventListener(event, (e) => e.stopPropagation())
  for (const event of ['pointerdown', 'pointerup', 'keydown', 'keyup']) root.addEventListener(event, (e) => e.stopPropagation())
  const status = document.createElement('span')
  status.className = 'bjtu-client-controls-status'
  const actions = document.createElement('div')
  actions.className = 'bjtu-client-controls-actions'
  root.append(status, actions)
  const button = (label: string, action: () => void): HTMLButtonElement => {
    const element = document.createElement('button')
    element.type = 'button'
    element.className = 'bjtu-client-controls-button'
    element.textContent = label
    element.onclick = action
    actions.append(element)
    return element
  }
  const download = (name: string, text: string): void => {
    if (window.bjtuNative?.exportFile) { void window.bjtuNative.exportFile(name, text).catch((error: unknown) => window.alert(String(error))); return }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a'); link.href = url; link.download = name; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  const currentStore = (): ProfileStore => {
    const store = new ProfileStore({ storage })
    store.switchAccount(storage.read('bjtu-rogue:auth:account'))
    return store
  }
  button('导出进度', () => download('bjtu-progress.json', exportProgress(currentStore().snapshot())))
  button('导入进度', () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json'
    input.onchange = () => { void (async () => {
      const file = input.files?.[0]; if (!file) return
      const profile = importProgress(await file.text())
      const target = currentStore()
      if (!window.confirm(`导入进度：金币 ${profile.currency.coins}，局数 ${profile.stats.runs}。当前金币 ${target.profile.currency.coins}，局数 ${target.profile.stats.runs}。将先备份当前进度，再用导入文件替换。`)) return
      const key = profileStorageKeyForAccount(storage.read('bjtu-rogue:auth:account'))
      storage.write(`${key}:before-import:${Date.now()}`, exportProgress(target.snapshot()))
      await flushLocalData()
      if (!target.applyCloudProfile(profile)) throw new Error('存档无法安全导入')
      await flushLocalData()
      window.location.reload()
    })().catch((error: unknown) => window.alert(error instanceof Error ? error.message : String(error))) }
    input.click()
  })
  button('待传记录', () => {
    const rows = new ScoreQueue(storage).read()
    window.alert(rows.length ? rows.map((row) => `${row.status === 'guest' ? '游客本地' : row.status === 'failed' ? '已拒绝' : '待上传'} · ${row.payload.mode} · ${row.reason ?? new Date(row.createdAt).toLocaleString()}`).join('\n') : '没有待传成绩')
  })
  button('导出待传', () => download('bjtu-scores.json', JSON.stringify({ schemaVersion: 1, records: new ScoreQueue(storage).read() }, null, 2)))
  button('清理本地成绩', () => {
    if (window.confirm('将删除游客本地成绩和已被服务器拒绝的记录。待上传成绩会保留。建议先导出待传记录。确认清理？')) void new ScoreQueue(storage, flushLocalData).clearLocalHistory()
  })
  button('管理后台', () => {
    const detail: { handled: boolean } = { handled: false }
    window.dispatchEvent(new CustomEvent('bjtu-admin', { detail }))
    if (!detail.handled) window.alert('请先用管理员账号登录游戏')
  })
  button('同步进度', () => window.dispatchEvent(new Event('bjtu-sync')))
  let notice = ''
  let release: ReleaseManifest | null = null
  const update = button('检查更新', () => { void check() })
  const restoreRelease = (): void => {
    const info = release?.platforms[import.meta.env.VITE_CLIENT_PLATFORM]
    if (info) { update.textContent = '前往下载页'; update.onclick = () => { void openDownload(info.release_url) } }
  }
  try {
    const cached = storage.read('bjtu-rogue:release-cache')
    if (cached) release = validateManifest((JSON.parse(cached) as { manifest: ReleaseManifest }).manifest)
    restoreRelease()
  } catch { /* Invalid cache never opens a link. */ }
  const check = async (): Promise<void> => {
    try {
      release = validateManifest(await jsonRequest<ReleaseManifest>(fetch, apiUrl('release/client/'), { method: 'GET' }))
      storage.write('bjtu-rogue:release-cache', JSON.stringify({ schemaVersion: 1, manifest: release }))
      const info = release.platforms[import.meta.env.VITE_CLIENT_PLATFORM]
      notice = info && compareVersions(info.latest_client_version, import.meta.env.VITE_APP_VERSION) > 0 ? `有新版 ${info.latest_client_version}` : '客户端已是最新版本'
      const last = storage.read('bjtu-rogue:last-server-version')
      if (last && last !== release.server_version) notice += ` · 服务已更新至 ${release.server_version}`
      storage.write('bjtu-rogue:last-server-version', release.server_version)
      update.textContent = info ? '前往下载页' : '检查更新'
      update.onclick = () => { if (info) void openDownload(info.release_url); else void check() }
    } catch { notice = '更新检查失败，可继续离线游玩'; restoreRelease() }
  }
  const paint = (): void => {
    toggle.style.display = inMenu() ? 'block' : 'none'
    root.style.display = inMenu() && expanded ? 'flex' : 'none'
    const local = nativeStorage()
    status.textContent = local?.status === 'failed' ? `本地保存失败：${local.lastError}` : local?.status === 'pending' ? '本地保存中…' : `本地已保存 · ${notice || `v${import.meta.env.VITE_APP_VERSION}`}`
  }
  if (nativeStorage()?.recovered) button('确认恢复备份', () => {
    if (window.confirm('已从上一份完整备份恢复。确认保留此进度并重新开启联网同步？原损坏文件仍保留在应用数据目录。')) {
      const local = nativeStorage(); if (local) local.recovered = false
    }
  })
  document.body.append(root)
  document.body.append(toggle)
  const timer = setInterval(paint, 1000)
  void check(); paint()
  return () => { clearInterval(timer); root.remove(); toggle.remove() }
}
