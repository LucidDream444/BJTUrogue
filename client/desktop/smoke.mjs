import { _electron as electron } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
const base = fileURLToPath(new URL('.', import.meta.url))
const output = fileURLToPath(new URL('../../artifacts/client-migration/', import.meta.url))
await mkdir(output, { recursive: true })
const env = { ...process.env, BJTU_SMOKE_TEST: '1', BJTU_SMOKE_DATA: output + 'windows-user-data' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: fileURLToPath(new URL('../packages/BJTUrogue-win32-x64/BJTUrogue.exe', import.meta.url)), args: [], env })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => { if (message.type() === 'error') console.log('renderer:', message.text()) })
page.on('requestfailed', request => console.log('failed:', request.url(), request.failure()?.errorText))
const remoteAssets = []
page.on('request', request => { if (/^https?:/.test(request.url()) && /\.(png|jpg|webp|ogg|mp3|wav)(\?|$)/.test(request.url())) remoteAssets.push(request.url()) })
await page.route(/^https?:/, route => route.abort('internetdisconnected'))
await page.reload()
try { await page.waitForFunction(() => document.querySelector('canvas') !== null, { timeout: 15000 }) }
catch (error) { console.log('DOM', await page.locator('body').innerText(), 'errors', errors); await app.close(); throw error }
await page.screenshot({ path: output + 'windows-title.png' })
await page.locator('canvas').click({ position: { x: 300, y: 300 } })
await page.getByRole('button', { name: '本地游玩（不登录）', exact: true }).click({ timeout: 30000 })
await page.waitForTimeout(1500)
await page.screenshot({ path: output + 'windows-offline-menu.png' })
const durable = await page.evaluate(async () => {
  await window.bjtuNative.save(JSON.stringify({ schemaVersion: 1, entries: { 'bjtu-rogue:smoke': 'persisted' } }))
  return window.bjtuNative.load()
})
const report = { platform: 'windows-x64', offlineTitleAndMenu: true, remoteAssets, errors, durableBridge: durable.snapshot.includes('persisted') }
await writeFile(output + 'windows-smoke.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify(report))
await app.close()
if (errors.length || remoteAssets.length) process.exitCode = 1
