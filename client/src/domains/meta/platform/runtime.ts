import { installProfileStorageBackend } from '../profile/storage'
import { DurableStorage, parseSnapshot, type NativeBridge } from './durableStorage'

declare global {
  interface Window { bjtuNative?: NativeBridge; bjtuFlushLocalData?: () => Promise<void> }
}

let durable: DurableStorage | null = null
export function nativeStorage(): DurableStorage | null { return durable }
export function isNativeClient(): boolean { return import.meta.env.VITE_NATIVE_BUILD === 'true' }
export async function flushLocalData(): Promise<void> {
  await durable?.flush()
  if (durable?.recovered) throw new Error('本地数据从备份恢复，请先在存档面板确认后再同步')
}
export function safeGithubUrl(value: string): boolean {
  try {
    const url = new URL(value)
    const repository = import.meta.env.VITE_GITHUB_REPOSITORY ?? 'LucidDream444/BJTUrogue'
    const prefix = `/${repository}/releases/`
    return url.protocol === 'https:' && url.hostname === 'github.com' && !url.username && !url.password && !url.port &&
      url.pathname.startsWith(prefix) && !url.pathname.includes('%') && !url.search && !url.hash
  } catch { return false }
}
export async function openDownload(url: string): Promise<void> {
  if (!safeGithubUrl(url)) throw new Error('不可信的下载地址')
  if (window.bjtuNative) await window.bjtuNative.openExternal(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
}
/**
 * 打开服务端签发的一次性管理员登录链接。服务端在页面加载时建立 session，
 * 再跳转自写看板；不能直接打开 `/admin/dashboard/`，那样没有 session。
 *
 * 桌面端优先在应用内子窗口打开（`openAdminWindow`），安卓等没有该能力的壳
 * 退回系统浏览器。两者都走同一条一次性链接。
 */
export async function openAdminPanel(path: string): Promise<void> {
  const base = import.meta.env.VITE_API_BASE_URL
  if (!base) throw new Error('未配置服务地址')
  if (!path.startsWith('/')) throw new Error('无效的管理后台地址')
  const url = new URL(path, new URL(base).origin).href
  if (window.bjtuNative?.openAdminWindow) await window.bjtuNative.openAdminWindow(url)
  else if (window.bjtuNative) await window.bjtuNative.openExternal(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
}
export async function installNativeRuntime(bridge: NativeBridge): Promise<void> {
  const loaded = await bridge.load()
  durable = new DurableStorage(bridge, parseSnapshot(loaded.snapshot), loaded.recovered)
  if (!window.bjtuNative) window.bjtuNative = bridge
  window.bjtuFlushLocalData = () => durable?.flush() ?? Promise.resolve()
  installProfileStorageBackend(durable)
  window.addEventListener('bjtu-flush', () => { void durable?.flush().catch(() => {}) })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void durable?.flush().catch(() => {})
    else window.dispatchEvent(new Event('bjtu-resume'))
  })
}
