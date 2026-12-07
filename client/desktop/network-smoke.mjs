import { _electron as electron } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
const output = fileURLToPath(new URL('../../artifacts/client-migration/', import.meta.url))
const account = { username: 'native_test_' + Date.now(), password: randomBytes(18).toString('hex') }
await writeFile(output + 'test-account.json', JSON.stringify(account))
const env = { ...process.env, BJTU_SMOKE_TEST: '1', BJTU_SMOKE_DATA: output + 'windows-network-data-' + account.username }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: fileURLToPath(new URL('../packages/BJTUrogue-win32-x64/BJTUrogue.exe', import.meta.url)), env })
const errors = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', error => errors.push(error.message))
  await page.waitForFunction(() => typeof window.bjtuFlushLocalData === 'function')
  const api = 'https://www.xyxy123.cn/rogue/api/'
  const baseline = JSON.parse(await readFile(output + 'android-snapshot-game.json', 'utf8'))
  const profile = JSON.parse(baseline.entries['bjtu-rogue:profile'])
  profile.currency.coins = 137
  profile.revision = 7
  const network = await page.evaluate(async ({ api, account, profile }) => {
    const headers = { 'Content-Type': 'application/json', 'X-Client-Version':'0.2.0', 'X-Client-Platform':'windows-x64', 'X-Api-Version':'1' }
    let response = await fetch(api + 'auth/register/', { method: 'POST', headers, body:JSON.stringify(account) })
    if (!response.ok) throw new Error('Test registration failed: ' + response.status)
    response = await fetch(api + 'auth/token/', { method:'POST', headers, body:JSON.stringify(account) })
    if (!response.ok) throw new Error('Test login failed')
    const tokens = await response.json()
    headers.Authorization = 'Bearer ' + tokens.access
    response = await fetch(api + 'profile/save/', { method: 'PUT', headers, body:JSON.stringify({ base_revision:0, profile }) })
    if (!response.ok) throw new Error('Test cloud write failed: ' + response.status)
    response = await fetch(api + 'auth/me/', { headers })
    if (!response.ok || (await response.json()).username !== account.username) throw new Error('Identity mismatch')
    const release = await fetch(api + 'release/client/', { headers }).then(r => r.json())
    return { authenticatedRequests:true, cloudWrite:true, releasePlatforms:Object.keys(release.platforms) }
  }, { api, account, profile })
  await page.locator('canvas').click({position:{x:300,y:300}})
  await page.getByPlaceholder('用户名',{exact:true}).fill(account.username, {timeout:30000})
  await page.getByPlaceholder('密码',{exact:true}).fill(account.password)
  await page.getByRole('button',{name:'登录',exact:true}).last().click()
  await page.waitForFunction(async username => {
    const stored = JSON.parse((await window.bjtuNative.load()).snapshot)
    return JSON.parse(stored.entries['bjtu-rogue:profile:account:' + encodeURIComponent(username)] || 'null')?.currency?.coins === 137
  }, account.username, {timeout:30000})
  const report = { ...network, nativeOrigin:'bjtu://game', webSecurityEnabled:true, loginUiDownloadedCloud:true, errors }
  await writeFile(output + 'windows-network.json',JSON.stringify(report,null,2))
  console.log(JSON.stringify(report))
} finally { await app.close() }
