/* global document, window, localStorage, URL, Blob, setTimeout, fetch, navigator, caches */
/* No game, authentication, or cloud writes run on the retired website. */
const message = document.getElementById('message')
const profiles = document.getElementById('profiles')
const prefix = 'bjtu-rogue:profile:account:'
const entries = []
try {
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index)
    if (key !== 'bjtu-rogue:profile' && (!key.startsWith(prefix) || key.slice(prefix.length).includes(':'))) continue
    const raw = localStorage.getItem(key)
    const profile = JSON.parse(raw)
    if (!Number.isInteger(profile.schemaVersion) || !profile.currency || !profile.stats) continue
    entries.push({ key, profile })
    const option = document.createElement('option')
    option.value = String(entries.length - 1)
    option.textContent = `${key === 'bjtu-rogue:profile' ? '游客' : decodeURIComponent(key.slice(prefix.length))} · 金币 ${profile.currency.coins} · ${profile.stats.runs} 局`
    profiles.append(option)
  }
} catch { document.getElementById('migration').textContent = '浏览器存储不可用，请用原来游玩的浏览器重试。' }
document.getElementById('export').disabled = entries.length === 0
if (!entries.length) document.getElementById('migration').textContent = '当前来源没有找到本地进度。请确认浏览器、网址、http/https 和端口均与原游戏相同；已有云存档可登录原账号取回。'
document.getElementById('export').onclick = () => {
  const selected = entries[Number(profiles.value)]
  if (!selected) return
  const url = URL.createObjectURL(new Blob([JSON.stringify({ schemaVersion: 1, kind: 'bjtu-progress', exportedAt: new Date().toISOString(), profile: selected.profile }, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a'); link.href = url; link.download = 'bjtu-progress.json'; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
function trusted(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'github.com' && !url.username && !url.password && url.pathname.startsWith('/LucidDream444/BJTUrogue/releases/') && !url.pathname.includes('%') } catch { return false }
}
fetch('./api/release/client/', { cache: 'no-store' }).then(response => { if (!response.ok) throw new Error('暂时无法获取版本'); return response.json() }).then(data => {
  for (const platform of ['windows-x64', 'android']) {
    const release = data.platforms[platform]
    if (!release || !trusted(release.asset_url) || !trusted(release.release_url)) throw new Error('发布尚未准备完成')
    const link = document.getElementById(platform)
    link.href = release.asset_url; link.removeAttribute('aria-disabled')
    document.getElementById('version').textContent = '当前版本 v' + release.latest_client_version
    document.getElementById('notes').href = release.release_url.replace(/\/$/, '')
  }
}).catch(error => { document.getElementById('version').textContent = '下载信息暂不可用'; message.textContent = `${error.message}。可通过 GitHub 更新说明页重试。` })
// Retire only this game's asset caches; keep profiles and unrelated site data.
if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(registrations => {
  for (const registration of registrations) {
    const worker = registration.active || registration.waiting || registration.installing
    if (worker && worker.scriptURL === new URL('./sw.js', window.location.href).href) void registration.unregister()
  }
})
if ('caches' in window) caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('bjtu-game-assets-')).map(key => caches.delete(key))))
