# 课后勇者：异次元校园

> 2D 俯视角校园异次元 Roguelike。单局短、构筑轻，随时开一把。

《课后勇者：异次元校园》是一款面向大学生群体的 2D 俯视角轻量化地牢闯关游戏。游戏以校园与梦境交错的异次元为舞台，单局时长较短，适合课后与宿舍休憩等碎片时间游玩。

目前提供 **Windows / Android 客户端**与**浏览器网页端**两种游玩方式。

---

## 下载与游玩

**推荐下载客户端。** 客户端的美术、音效与关卡配置随安装包保存在本地，启动与进入战斗的速度明显快于网页端；网页端首次加载需要下载较多资源，受网络状况影响较大。

| 平台 | 获取方式 | 说明 |
|---|---|---|
| Windows | [Releases 下载](https://github.com/LucidDream444/BJTUrogue/releases/latest) | Windows 10 / 11 64 位，解压后运行 `BJTUrogue.exe`，键鼠操作 |
| Android | [Releases 下载](https://github.com/LucidDream444/BJTUrogue/releases/latest) | Android 7.0 及以上，安装 APK，横屏触控游玩 |
| 浏览器 | [打开下载页](http://82.157.132.139:8080/) | 在浏览器中进入下载页，获取 Windows / Android 客户端 |

- 最新版本与更新说明：[GitHub Releases](https://github.com/LucidDream444/BJTUrogue/releases/latest)
- 当前发布版本：[`v0.2.1`](https://github.com/LucidDream444/BJTUrogue/releases/tag/v0.2.1)
- 客户端覆盖安装可保留本地进度；卸载或清除应用数据前请先导出备份。

### 快速开始（网页端）

1. 打开 [http://82.157.132.139:8090/](http://82.157.132.139:8090/)。
2. 使用账号登录，或在登录页选择本地游玩。
3. 首次进入需要加载资源，请耐心等待；后续访问会使用浏览器缓存。

> 如果网页端访问缓慢或入口不可用，请优先使用上方 Windows / Android 客户端。

### 进度与账号

- 本地进度保存在当前设备/浏览器；登录后可使用云存档与排行榜。
- 游戏核心循环不依赖网络：断网或服务端不可用时仍可继续本地游玩。
- 客户端与网页端使用同一套账号体系；换端时可通过云存档或浏览器进度导出迁移。

---

## 游戏内容

- **随机楼层**：每局从不同楼层与房间组合中生成路线，商店、电梯与楼梯间构成多层推进。
- **三选一天赋**：清房、首领与开局阶段提供天赋选择，围绕武器、技能与生存方向构筑本局流派。
- **多角色技能**：新生、大鹅、小红果、演奏家大鹅、奕川拥有不同的主动技能与操作节奏。
- **首领与 BOSSRUSH**：常规闯关包含多层首领与最终战；BOSSRUSH 提供连续首领连战模式。
- **双端输入**：桌面端支持 WASD + 鼠标 + 键盘技能；移动端使用虚拟摇杆与触摸按钮，支持扇形瞄准与拖动施法。

---

## 仓库结构

```text
BJTUrogue/
├── client/          客户端：Phaser 3 + TypeScript + Vite   ← 游戏本体与客户端资源
├── server/          服务端：Django 5 + DRF                   ← 账号、云存档、排行榜、反馈与版本发布
├── docs/            项目文档（分工方案、技术选型、需求分析、各域设计文档）
├── .claude/         Claude Code 的项目级配置
└── openspec/        OpenSpec 工作目录
```

客户端与服务端使用两套独立的工具链（npm / Vite 与 pip / Django），分目录存放，依赖、配置与构建产物互不干扰。

---

## 本地开发

环境要求：Node.js 20 LTS。

```bash
cd client
npm install
npm run dev          # http://localhost:5173
```

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器，热重载 |
| `npm run build` | 类型检查 + 生产构建，产物在 `client/dist/` |
| `npm run preview` | 本地预览构建产物 |
| `npm run typecheck` | 只做类型检查 |
| `npm test` | Vitest 单测（watch） |
| `npm run test:run` | Vitest 单测（跑一次，CI 用） |
| `npm run lint` / `npm run format` | ESLint / Prettier |

依赖版本锁定在 `client/package.json`；Node 版本见 `client/.nvmrc`。

### 白箱测试场

没有正式美术或需要单独验证某个域时，使用白箱测试场：白色方块代替美术，通过 URL 参数选择场景。测试场全部位于 [`client/src/test/`](client/src/test/)，新增测试场不需要修改其他域的文件。

```bash
cd client && npm run dev
# 打开 http://localhost:5173/test.html
```

详细规则、启动方式与新增场步骤见 [`client/src/test/README.md`](client/src/test/README.md)。

---

## 关键文档

| 文档 | 内容 |
|---|---|
| [docs/需求分析与产品设计.md](docs/需求分析与产品设计.md) | 需求基线：P0/P1/P2 需求、R01—R10 风险、UC01—UC11 用例 |
| [docs/人员分工方案.md](docs/人员分工方案.md) | 五个设计域的划分、域间契约（C1/C2/C3）、三条技术红线 |
| [docs/技术选型.md](docs/技术选型.md) | 技术栈、客户端架构、配置数据管线、浏览器与移动端适配 |
| [docs/手机端真机调试.md](docs/手机端真机调试.md) | 真机验证流程：USB 共享网络、Vite 热更新、浏览器版原生面板入口 |
| [docs/Phaser3性能与引擎事实.md](docs/Phaser3性能与引擎事实.md) | Phaser 3.90 引擎事实与性能约定 |
| [docs/敌人设计.md](docs/敌人设计.md) | D3：分裂怪与肉盾怪完整规格（数值表、Actor 基类、伤害账本、测试场） |
| [AGENTS.md](AGENTS.md) | 面向所有 AI 助手的项目约定 |
| [持续更新12.11.md](持续更新12.11.md) | 改动日志；文件名日期为最后一次改动日期 |

---

## 技术红线（《人员分工方案》§9.4）

1. 游戏核心循环**永远不 `await` 网络**；遥测与云同步必须 fire-and-forget。
2. **配置数值不写死在代码里**，一律走配置表。
3. 所有本地存档数据带 `schemaVersion` 字段。
