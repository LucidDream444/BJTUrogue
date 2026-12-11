/**
 * 网页（dev）里挂上原生壳才有的「客户端 · 存档与更新」面板。
 *
 * 为什么要单独一个入口：`clientControls.ts` 只被 `src/nativeMain.ts` 挂载 ——
 * 那个入口要先 `installNativeRuntime()` 把 Capacitor 的 AppData 插件接上，
 * 在浏览器里跑不起来（`registerPlugin('AppData')` 的 web 实现会直接拒绝）。
 * 结果是：**网页版 index.html 从来就没有这个面板**，手机浏览器打开看不到不是 bug。
 *
 * 这个文件只做 nativeMain 里除原生存储之外的同一件事：
 * 导入游戏本体 → 挂面板 → inMenu 判定和原生壳保持一致。
 * 存档读写退回 `LocalStorageProfileStorage`（和原生壳共用 ProfileStore 接口），
 * 所以面板上的按钮、文案、布局都能在浏览器里调，改一行 Vite 就热更新。
 *
 * 默认展开：手机上那个右上角小开关只有 10px，容易被浏览器地址栏挡住或看不见，
 * 分不清「面板没挂上」还是「没点开」。dev 入口一进来就替你把开关点开，
 * 想测收起状态再点一下即可。**只在 dev 入口做，正式壳仍然是点开才显示。**
 *
 * ⚠️ dev-only：入口是 `client/native.html`，不在 vite.config.ts 的 build input 里，
 * 不会进正式产物；正式面板仍然只由 `src/nativeMain.ts` 挂载。
 */
import game from './main'
import { mountClientControls } from './domains/meta/platform/clientControls'

const dispose = mountClientControls(
  () => game.scene.isActive('MainMenu') || game.scene.isActive('main-menu'),
)

// 见文件头「默认展开」：dev 入口一挂上就点开，省得在手机上找那个小开关。
document.querySelector<HTMLButtonElement>('.bjtu-client-controls-toggle')?.click()

game.events.once('destroy', dispose)
