import { fileURLToPath, URL } from 'node:url'
import { defineConfig, mergeConfig } from 'vite'
import shared from './vite.config'
import distribution from './distribution.json'

const api = process.env.VITE_API_BASE_URL
if (!api || new URL(api).protocol !== 'https:') throw new Error('Native build requires a public HTTPS VITE_API_BASE_URL')
const platform = process.env.CLIENT_PLATFORM ?? 'windows-x64'
if (!['windows-x64', 'android'].includes(platform)) throw new Error('Unknown CLIENT_PLATFORM')

export default mergeConfig(shared, defineConfig({
  plugins: [{
    name: 'local-native-entry',
    configResolved(config) {
      config.build.rollupOptions.input = fileURLToPath(new URL('./index.html', import.meta.url))
    },
    transformIndexHtml: { order: 'pre', handler(html) {
      const csp = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ${new URL(api).origin}; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-src 'none'`
      return html.replace('/src/main.ts', '/src/nativeMain.ts').replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`)
    } },
    generateBundle(_options, bundle) {
      for (const key of Object.keys(bundle)) if (key === 'test.html' || key.endsWith('.map')) delete bundle[key]
    },
  }],
  define: {
    'import.meta.env.VITE_NATIVE_BUILD': JSON.stringify('true'),
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(api),
    'import.meta.env.VITE_CLIENT_PLATFORM': JSON.stringify(platform),
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(distribution.appVersion),
    'import.meta.env.VITE_API_VERSION': JSON.stringify(distribution.apiVersion),
    'import.meta.env.VITE_GITHUB_REPOSITORY': JSON.stringify(distribution.githubRepository),
  },
  resolve: { alias: { '@capacitor/core': fileURLToPath(new URL('./native/node_modules/@capacitor/core/dist/index.js', import.meta.url)) } },
  server: { proxy: {} },
  build: {
    outDir: 'dist-native', sourcemap: false,
    rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)) } },
  },
}))
