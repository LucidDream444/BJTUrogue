import { _electron as electron } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
const password = process.env.BJTU_ADMIN_SMOKE_PASSWORD
if (!password) throw new Error('Set BJTU_ADMIN_SMOKE_PASSWORD for the isolated test-server administrator')
const output = fileURLToPath(new URL('../../artifacts/client-migration/', import.meta.url))
const env = { ...process.env, BJTU_SMOKE_TEST: '1', BJTU_SMOKE_DATA: output + 'windows-admin-data-' + Date.now() }
delete env.ELECTRON_RUN_AS_NODE
delete env.BJTU_ADMIN_SMOKE_PASSWORD
const app = await electron.launch({ executablePath: fileURLToPath(new URL('../packages/BJTUrogue-win32-x64/BJTUrogue.exe', import.meta.url)), env })
try {
  // Exercise the production IPC allowlist while intercepting the final OS launch.
  await app.evaluate(({ shell }) => {
    globalThis.bjtuAdminSmokeUrls = []
    shell.openExternal = async url => { globalThis.bjtuAdminSmokeUrls.push(url) }
  })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.waitForFunction(() => typeof window.bjtuFlushLocalData === 'function')
  await page.locator('canvas').click({ position: { x:300, y:300 } })
  await page.getByPlaceholder('用户名', {exact:true}).fill('403', { timeout:30000 })
  await page.getByPlaceholder('密码', {exact:true}).fill(password)
  await page.getByRole('button', {name:'登录',exact:true}).last().click()
  let opened = []
  for (let attempt = 0; attempt < 100; attempt++) {
    opened = await app.evaluate(() => globalThis.bjtuAdminSmokeUrls)
    if (opened.length) break
    await page.waitForTimeout(200)
  }
  await page.waitForTimeout(600)
  opened = await app.evaluate(() => globalThis.bjtuAdminSmokeUrls)
  if (opened.length !== 1 || opened[0] !== 'https://www.xyxy123.cn/rogue/admin/dashboard/') throw new Error('Admin browser handoff failed: ' + JSON.stringify(opened))
  if (errors.length) throw new Error(errors.join('; '))
  await writeFile(output + 'windows-admin-smoke.json', JSON.stringify({ version:'0.2.1', actualAdminLogin:true, browserOpenedOnce:true, url:opened[0], errors },null,2))
  console.log('Administrator 403 login opens the fixed external admin page exactly once')
} finally { await app.close() }
