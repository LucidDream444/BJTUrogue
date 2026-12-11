import { installNativeRuntime } from './domains/meta/platform/runtime'
import type { NativeBridge } from './domains/meta/platform/durableStorage'

async function start(): Promise<void> {
  let bridge = window.bjtuNative
  if (!bridge) {
    const { registerPlugin } = await import('@capacitor/core')
    const plugin = registerPlugin<{
      load(): Promise<{ snapshot: string | null; recovered?: boolean }>
      save(options: { snapshot: string }): Promise<void>
      openExternal(options: { url: string }): Promise<void>
      exportFile(options: { name: string; data: string }): Promise<void>
    }>('AppData')
    bridge = {
      load: () => plugin.load(),
      save: (snapshot) => plugin.save({ snapshot }),
      openExternal: (url) => plugin.openExternal({ url }),
      exportFile: (name, data) => plugin.exportFile({ name, data }),
    } satisfies NativeBridge
  }
  await installNativeRuntime(bridge)
  const { default: game } = await import('./main')
  const { mountClientControls } = await import('./domains/meta/platform/clientControls')
  const dispose = mountClientControls(() => game.scene.isActive('MainMenu') || game.scene.isActive('main-menu'))
  game.events.once('destroy', dispose)
}
void start().catch((error: unknown) => {
  const note = document.querySelector('.game-loading-note')
  if (note) note.textContent = `本地数据读取失败，原文件已保留：${error instanceof Error ? error.message : String(error)}。请备份应用数据目录后重试。`
})
