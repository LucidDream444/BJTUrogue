import { packager } from '@electron/packager'
import { readFile, writeFile, cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const base = fileURLToPath(new URL('.', import.meta.url))
const config = JSON.parse(await readFile(new URL('../distribution.json', import.meta.url), 'utf8'))
const apiBase = process.env.VITE_API_BASE_URL
if (!apiBase || new URL(apiBase).protocol !== 'https:') throw new Error('HTTPS VITE_API_BASE_URL required')
await writeFile(new URL('./distribution.json', import.meta.url), JSON.stringify({ ...config, apiBase }))
await rm(new URL('./game', import.meta.url), { recursive: true, force: true })
await mkdir(new URL('./game', import.meta.url), { recursive: true })
await cp(new URL('../dist-native/', import.meta.url), new URL('./game/', import.meta.url), { recursive: true })
await packager({ dir: base, name: config.productName, appVersion: config.appVersion, executableName: 'BJTUrogue',
  platform: 'win32', arch: 'x64', out: fileURLToPath(new URL('../packages', import.meta.url)), overwrite: true,
  ignore: [/^\/(package\.mjs|(?:[a-z-]+-)?smoke\.mjs|sign-android\.ps1)$/, /^\/package-lock\.json$/, /\.test\.cjs$/, /^\/node_modules/], prune: true, junk: false, asar: false,
  win32metadata: { CompanyName: 'BJTUrogue Team', FileDescription: '课后勇者：异次元校园', ProductName: 'BJTUrogue' },
})
