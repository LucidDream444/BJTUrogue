import { _electron as electron } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
const distribution = JSON.parse(readFileSync(new URL('./distribution.json', import.meta.url), 'utf8'))
const dashboardUrl = new URL('../admin/dashboard/', distribution.apiBase).href
const password = process.env.BJTU_ADMIN_SMOKE_PASSWORD
if (!password) throw new Error('Set BJTU_ADMIN_SMOKE_PASSWORD for the isolated test-server administrator')
const output = fileURLToPath(new URL('../../artifacts/client-migration/', import.meta.url))
const env = { ...process.env, BJTU_SMOKE_TEST: '1', BJTU_SMOKE_DATA: output + 'windows-admin-data-' + Date.now() }
delete env.ELECTRON_RUN_AS_NODE
delete env.BJTU_ADMIN_SMOKE_PASSWORD
const app = await electron.launch({ executablePath: fileURLToPath(new URL('../packages/BJTUrogue-win32-x64/BJTUrogue.exe', import.meta.url)), env })
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.waitForFunction(() => typeof window.bjtuFlushLocalData === 'function')
  await page.locator('canvas').click({ position: { x:300, y:300 } })
  await page.getByPlaceholder('用户名', {exact:true}).fill('403', { timeout:30000 })
  await page.getByPlaceholder('密码', {exact:true}).fill(password)
  await page.getByRole('button', {name:'登录',exact:true}).last().click()

  // The desktop client opens the admin dashboard in an in-app window, authenticated
  // by a one-time link; the window must end on the custom dashboard, not Django login.
  let adminPage = null
  for (let attempt = 0; attempt < 100; attempt++) {
    adminPage = app.windows().find(candidate => candidate !== page && candidate.url().includes('/admin/'))
    if (adminPage) break
    await page.waitForTimeout(200)
  }
  if (!adminPage) throw new Error('Admin window did not open')
  adminPage.on('pageerror', error => errors.push(error.message))
  await adminPage.waitForURL(url => url.href === dashboardUrl, { timeout: 30000 }).catch(() => {})
  if (adminPage.url() !== dashboardUrl) throw new Error('Admin window ended at ' + adminPage.url())
  const body = await adminPage.locator('body').innerText({ timeout: 10000 })
  if (!body.includes('账号数量') || !body.includes('BUG 日志')) throw new Error('Custom dashboard did not render: ' + body.slice(0, 120))
  if (errors.length) throw new Error(errors.join('; '))
  await writeFile(output + 'windows-admin-smoke.json', JSON.stringify({ version:'0.2.1', actualAdminLogin:true, inAppWindow:true, url:adminPage.url(), rendered:true, errors },null,2))
  console.log('Administrator 403 login opens the in-app custom dashboard through a one-time link')
} finally { await app.close() }
