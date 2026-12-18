import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

// 部署时可用 ASSET_VERSION 固定资源版本：版本没变时 Service Worker 不清旧缓存，
// 用户只下载新 hash 的 chunk，不会整包重新加载。
const assetVersion = process.env.ASSET_VERSION || new Date().toISOString()

export default defineConfig({
  // 相对路径：部署时静态产物按版本号分目录（见《技术选型》§7），
  // 绝对路径会在 /game/v1.2.3/ 这类子目录下 404。
  base: './',

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  // public/assets 的文件名不变；用构建时间做版本查询串，让浏览器可以一年 immutable。
  define: {
    __ASSET_VERSION__: JSON.stringify(assetVersion),
  },

  server: {
    port: 5173,
    host: true,
    // 本地 dev 需要登录门时，用 VITE_DEV_API_PROXY 指向后端；不要写死生产地址。
    ...(process.env.VITE_DEV_API_PROXY
      ? {
          proxy: {
            '/api': {
              target: process.env.VITE_DEV_API_PROXY,
              changeOrigin: true,
              secure: false,
            },
            // 联机 WebSocket 中继：本地 dev 双开时让 ws 也转发到后端。
            '/ws': {
              target: process.env.VITE_DEV_API_PROXY,
              changeOrigin: true,
              secure: false,
              ws: true,
            },
          },
        }
      : {}),
  },

  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      // 两个入口：`index.html` 是游戏，`test.html` 是白箱测试场。
      //
      // ⚠️ 不加这一段的话，构建时 Vite **只认根目录的 `index.html`** ——
      // `test.html` 会被静默忽略：`npm run dev` 下它还能用（dev server 按需编译），
      // 但 `npm run build` 之后的产物里**根本没有这个文件**。
      // 那种「开发时好好的、一构建就没了」的差别，最容易在需要给队友发一份
      // 静态产物时才被发现。
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        test: fileURLToPath(new URL('./test.html', import.meta.url)),
      },
    },
  },

  test: {
    // 纯逻辑单测：全部跑在 node 环境，不加载 Phaser / 不碰 DOM。
    // 这条配置本身就是架构约束 —— 如果某个测试需要 jsdom，说明逻辑没和表现层分开。
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/test/**', 'src/main.ts'],
    },
  },
})