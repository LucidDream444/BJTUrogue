const { app, BrowserWindow, ipcMain, protocol, net, shell, session, dialog } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const { SnapshotFile } = require('./snapshot.cjs')
const config = require('./distribution.json')
protocol.registerSchemesAsPrivileged([{ scheme: 'bjtu', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }])
app.setName(config.productName)
app.setAppUserModelId(config.appId)
app.setPath('userData', process.env.BJTU_SMOKE_DATA || path.join(app.getPath('appData'), config.appId))
if (!app.requestSingleInstanceLock()) app.quit()
let window
let adminWindow
const storage = new SnapshotFile(app.getPath('userData'))
app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus() } })
const apiBase = new URL(config.apiBase)
const adminBase = new URL('../admin/', apiBase)
const adminEnter = new URL('../admin/enter/', apiBase)
const gameRoot = new URL('..', apiBase)
function allowedAdminEntry(raw) {
  if (typeof raw !== 'string') return false
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || url.search) return false
    return url.origin === adminEnter.origin && url.pathname.startsWith(adminEnter.pathname) &&
      /^[A-Za-z0-9_-]{20,}\/$/.test(url.pathname.slice(adminEnter.pathname.length))
  } catch { return false }
}
function isLogoutToGame(raw) {
  try {
    const url = new URL(raw)
    return url.origin === apiBase.origin && url.pathname === gameRoot.pathname && url.searchParams.get('logout') === '1'
  } catch { return false }
}
/**
 * 管理员看板在应用内子窗口打开。一次性登录链接在窗口里完成 Django session
 * 登录并跳转；看板的“退出并返回游戏”清完 session 后关闭窗口，不加载网页版。
 */
function openAdminWindow(target) {
  if (adminWindow && !adminWindow.isDestroyed()) { adminWindow.focus(); return }
  const admin = new BrowserWindow({
    parent: window, show: process.env.BJTU_SMOKE_TEST !== '1', width: 1120, height: 840, minWidth: 800, minHeight: 560,
    title: '课后勇者 · 管理员看板', autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, devTools: !app.isPackaged },
  })
  adminWindow = admin
  const guard = (event, url) => {
    // 服务端已清 session；关掉子窗口回到游戏，不在窗口里加载网页版入口。
    if (isLogoutToGame(url)) { event.preventDefault(); admin.close(); return }
    let parsed
    try { parsed = new URL(url) } catch { event.preventDefault(); return }
    if (parsed.origin !== adminBase.origin || !parsed.pathname.startsWith(adminBase.pathname)) event.preventDefault()
  }
  admin.webContents.on('will-navigate', guard)
  admin.webContents.on('will-redirect', guard)
  admin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  admin.webContents.on('will-attach-webview', (event) => event.preventDefault())
  admin.on('closed', () => { if (adminWindow === admin) adminWindow = null })
  void admin.loadURL(target)
}
function allowedLink(raw) {
  if (typeof raw !== 'string') return false
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || url.search) return false
    const api = new URL(config.apiBase)
    const enter = new URL('../admin/enter/', api)
    const token = url.pathname.startsWith(enter.pathname) ? url.pathname.slice(enter.pathname.length) : ''
    const adminLink = url.origin === enter.origin && /^[A-Za-z0-9_-]{20,}\/$/.test(token)
    return (url.href === new URL('../admin/dashboard/', api).href) || adminLink ||
      (url.hostname === 'github.com' && url.pathname.startsWith(`/${config.githubRepository}/releases/`) && !url.pathname.includes('%'))
  } catch { return false }
}
app.whenReady().then(() => {
  const content = path.resolve(__dirname, 'game')
  protocol.handle('bjtu', async (request) => {
    const url = new URL(request.url)
    if (url.hostname !== 'game' || request.method !== 'GET') return new Response('Forbidden', { status: 403 })
    let relative
    try { relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html' } catch { return new Response('', { status: 400 }) }
    const file = path.resolve(content, relative)
    if (!file.startsWith(content + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('', { status: 404 })
    return net.fetch(pathToFileURL(file).href)
  })
  window = new BrowserWindow({ show: process.env.BJTU_SMOKE_TEST !== '1', width: 1440, height: 900, minWidth: 960, minHeight: 600,
    title: '课后勇者：异次元校园', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false,
      contextIsolation: true, sandbox: true, webSecurity: true, devTools: !app.isPackaged },
  })
  const trusted = (event) => event.sender === window.webContents && event.senderFrame?.url.startsWith('bjtu://game/')
  ipcMain.handle('data:load', (event) => { if (!trusted(event)) throw new Error('Forbidden'); return storage.load() })
  ipcMain.handle('data:save', (event, raw) => { if (!trusted(event)) throw new Error('Forbidden'); return storage.save(raw) })
  ipcMain.handle('links:open', async (event, url) => {
    if (!trusted(event) || !allowedLink(url)) throw new Error('Forbidden URL')
    await shell.openExternal(url)
  })
  ipcMain.handle('admin:open', (event, url) => {
    if (!trusted(event) || !allowedAdminEntry(url)) throw new Error('Forbidden URL')
    openAdminWindow(url)
  })
  ipcMain.handle('data:export', async (event, name, data) => {
    if (!trusted(event) || !['bjtu-progress.json', 'bjtu-scores.json'].includes(name) || typeof data !== 'string' || data.length > 16 * 1024 * 1024) throw new Error('Invalid export')
    JSON.parse(data)
    const selected = await dialog.showSaveDialog(window, { defaultPath: name, filters: [{ name: 'JSON backup', extensions: ['json'] }] })
    if (!selected.canceled && selected.filePath) await require('node:fs/promises').writeFile(selected.filePath, data, 'utf8')
  })
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  window.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F11' && input.type === 'keyDown') { event.preventDefault(); window.setFullScreen(!window.isFullScreen()) }
  })
  let closing = false
  window.on('close', (event) => {
    if (closing) return
    event.preventDefault()
    // Flush queued renderer writes before shutdown; battle beforeunload remains active.
    void window.webContents.executeJavaScript('window.bjtuFlushLocalData?.()').then(async () => {
      await storage.queue.catch(() => {})
      closing = true
      if (adminWindow && !adminWindow.isDestroyed()) adminWindow.close()
      window.close()
    }).catch(() => { dialog.showErrorBox('保存失败', '本地进度尚未成功写盘，请先导出进度或释放磁盘空间后重试。') })
  })
  window.webContents.on('will-prevent-unload', (event) => {
    if (dialog.showMessageBoxSync(window, { type: 'question', buttons: ['继续游戏', '退出'], defaultId: 0, cancelId: 0, message: '当前正在闯关，退出会结束本局。已保存的局外进度会保留。' }) === 1) event.preventDefault()
  })
  void window.loadURL('bjtu://game/index.html')
})
app.on('window-all-closed', () => app.quit())
