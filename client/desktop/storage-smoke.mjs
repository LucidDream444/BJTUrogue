import { _electron as electron } from 'playwright-core'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const output = fileURLToPath(new URL('../../artifacts/client-migration/', import.meta.url))
await mkdir(output, { recursive: true })
const installed = fileURLToPath(new URL('../packages/BJTUrogue-win32-x64/', import.meta.url))
const alternate = path.join(output, 'windows-relocated')
try { await symlink(installed, alternate, 'junction') } catch (error) { if (error.code !== 'EEXIST') throw error }
const env = { ...process.env, BJTU_SMOKE_TEST: '1', BJTU_SMOKE_DATA: path.join(output, 'windows-relocation-data') }
delete env.ELECTRON_RUN_AS_NODE
async function launch(directory) {
  const app = await electron.launch({ executablePath: path.join(directory, 'BJTUrogue.exe'), env })
  const page = await app.firstWindow()
  await page.waitForFunction(() => typeof window.bjtuFlushLocalData === 'function')
  await page.route(/^https?:/, route => route.abort('internetdisconnected'))
  return { app, page }
}
const first = await launch(installed)
await first.page.evaluate(async () => { await window.bjtuNative.save(JSON.stringify({schemaVersion:1, entries:{'bjtu-rogue:relocation-check':'preserved'}})) })
await first.app.close()
const second = await launch(alternate)
const survived = await second.page.evaluate(async () => JSON.parse((await window.bjtuNative.load()).snapshot).entries['bjtu-rogue:relocation-check'] === 'preserved')
await second.app.close()
if (!survived) throw new Error('Moving program path lost local data')
await writeFile(path.join(output, 'windows-relocation.json'), JSON.stringify({ changedExecutableDirectory: true, fixedApplicationDataPreserved: survived }))
console.log('Windows changed executable directory preserves local data')
