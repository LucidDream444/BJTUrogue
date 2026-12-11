import { chromium } from 'playwright-core'
import { readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
const root = new URL('../packages/download/', import.meta.url)
const profile = { schemaVersion: 8, revision: 9, currency: { coins: 121 }, stats: { runs: 7, wins: 1, deaths: 6, bestDepth: 2 } }
const server = http.createServer(async (request, response) => {
  const file = request.url.split('?')[0] === '/' ? 'index.html' : request.url.split('?')[0].slice(1)
  if (file.startsWith('api/')) {
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({ platforms: Object.fromEntries(['windows-x64','android'].map(platform => [platform,{ latest_client_version: '0.2.0', asset_url: 'https://github.com/LucidDream444/BJTUrogue/releases/download/v0.2.0/game.zip', release_url: 'https://github.com/LucidDream444/BJTUrogue/releases/tag/v0.2.0' }])) }))
  } else {
    try { const data = await readFile(new URL(file, root)); response.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8'); response.end(data) }
    catch { response.statusCode = 404; response.end() }
  }
})
await new Promise(resolve => server.listen(0,'127.0.0.1', resolve))
const browser = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/ms-playwright/chromium-1243/chrome-win64/chrome.exe', headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  await context.addInitScript(profile => {
    localStorage.setItem('bjtu-rogue:profile', JSON.stringify(profile))
    localStorage.setItem('bjtu-rogue:auth:tokens', 'SECRET_TOKEN_MUST_NOT_EXPORT')
  }, profile)
  const page = await context.newPage()
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.locator('#windows-x64[href]').waitFor()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出浏览器进度' }).click()
  const exported = await download
  const text = await readFile(await exported.path(),'utf8')
  if (text.includes('SECRET_TOKEN') || JSON.parse(text).profile.currency.coins !== 121) throw new Error('Export boundary failed')
  await page.screenshot({path: new URL('../../artifacts/client-migration/download-desktop.png', import.meta.url).pathname.replace(/^\/(\w:)/,'$1'),fullPage:true})
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path: new URL('../../artifacts/client-migration/download-mobile.png', import.meta.url).pathname.replace(/^\/(\w:)/,'$1'),fullPage:true})
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  if (overflow) throw new Error('Mobile horizontal overflow')
  await writeFile(new URL('../../artifacts/client-migration/download-smoke.json',import.meta.url),JSON.stringify({ responsive:true,oldProfileExport:true,noTokenExport:true }))
  console.log('Download page desktop/mobile/export checks passed')
} finally { await browser.close(); server.close() }
