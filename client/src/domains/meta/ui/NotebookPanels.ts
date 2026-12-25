import type Phaser from 'phaser'
import { ARCHIVE_ART, CAMPUS_MENU_ART } from '@/core/assetManifest'
import type { Difficulty } from '@/core/config'
import { CHARACTERS, DIFFICULTY_LABELS, DIFFICULTY_ORDER, characterById } from '../catalog'
import type { MetaConfig } from '../metaConfig'
import { unlockedCount } from '../menu/menuModel'
import type { ProfileStore } from '../profile/ProfileStore'
import { createDefaultProfile } from '../profile/defaults'
import type { DisplayMode, ProfileData } from '../profile/types'
import { isUnlocked, totalLevelsFor } from '../progress/progress'
import type { RunSnapshot } from '../pause/runSnapshot'
import { ArchiveUI } from './ArchiveUI'
import { helpSectionsFor } from './helpContent'
import { isMobileLike } from '@/core/mobileShell'
import { ARCHIVE_THEME as A } from './theme'

function chapter(
  ui: ArchiveUI,
  number: string,
  title: string,
  description: string,
  art: string,
): void {
  ui.label(116, 222, `CAMPUS ARCHIVE  /  ${number}`, A.size.micro, ui.muted)
  ui.image(art, 292, 404, 136, 148)
  ui.label(292, 535, title, A.size.heading, ui.textColor, undefined, true).setOrigin(0.5)
  ui.label(130, 592, description, A.size.small, ui.muted, 320)
}

/**
 * 新档的首次操作引导。内容刻意只覆盖「移动 / 攻击 / 交互 / 暂停 / 死亡规则」，
 * 完整键位仍由冒险手册承载。右上角关闭与主按钮都会结束引导并写档。
 */
export function buildNotebookFirstRun(ui: ArchiveUI, onStart: () => void): void {
  ui.label(116, 222, 'FIRST DEPARTURE  /  00', A.size.micro, ui.muted)
  ui.image(ARCHIVE_ART.book, 292, 404, 136, 148)
  ui.label(292, 535, '第一次出发', A.size.heading, ui.textColor, undefined, true).setOrigin(0.5)
  ui.label(
    130,
    592,
    '记住最基本的操作。\n剩下的，交给校园另一面的冒险。',
    A.size.small,
    ui.muted,
    320,
  )

  ui.label(592, 190, '在校园醒来之前', A.size.heading, ui.textColor, undefined, true)
  ui.label(592, 236, '首次冒险速查  /  你可以随时跳过', A.size.micro, ui.muted)
  const mobile = isMobileLike()
  const rows = mobile
    ? ([
        ['摇杆', '左侧摇杆移动角色'],
        ['攻击键', '点按自动瞄准最近目标；按住拖动选方向'],
        ['技能键', '释放角色技能；放置类按住拖动、松手释放'],
        ['互动键', '开宝箱、拾取武器、上下楼、传送阵'],
        ['右上暂停', '暂停游戏；暂停菜单可查看完整说明'],
        ['死亡', '本局结束；金币、角色解锁与技能升级保留'],
      ] as const)
    : ([
        ['WASD', '移动角色'],
        ['鼠标', '瞄准；按住左键连续攻击'],
        ['Space', '释放当前角色技能'],
        ['E / F', 'E 开宝箱或拾取；F 在楼梯口上下楼'],
        ['Esc', '暂停游戏；暂停菜单可查看完整说明'],
        ['死亡', '本局结束；金币、角色解锁与技能升级保留'],
      ] as const)
  rows.forEach(([key, description], index) => {
    const y = 292 + index * 61
    ui.panel(592, y - 9, 140, 43, 0.7)
    ui.label(662, y + 12, key, A.size.small, ui.textColor, undefined, true).setOrigin(0.5)
    ui.label(760, y, description, A.size.small, ui.muted, 690)
    ui.rule(760, y + 45, 690)
  })

  ui.panel(592, 678, 858, 98, 0.62)
  ui.label(620, 696, '小提示', A.size.small, A.energy, undefined, true)
  ui.label(
    620,
    728,
    mobile
      ? '之后可从校园地图的「说明」再次查看完整操作；首次引导不会重复出现。'
      : '之后可从校园地图的「说明」再次查看完整键位；首次引导不会重复出现。',
    A.size.micro,
    ui.muted,
    790,
  )
  ui.button(1275, 824, 354, 76, '开始冒险  →', onStart, true)
}

export function buildNotebookAchievements(ui: ArchiveUI, profile: ProfileData): void {
  chapter(
    ui,
    '01',
    '每一步，都有记录',
    '从踏入校园，到直面梦境。\n这里记录你的每一步成长。',
    ARCHIVE_ART.seal,
  )
  const count = unlockedCount(profile)
  ui.label(595, 182, '校史馆 · 冒险记录', A.size.heading, ui.textColor, undefined, true)
  ui.label(595, 229, '每一次归来，都会留下新的篇章。', A.size.small, ui.muted)
  const records = [
    ['累计冒险', `${profile.stats.runs}`, '次出发', ARCHIVE_ART.book],
    ['通关记录', `${profile.stats.wins}`, '次梦醒', ARCHIVE_ART.crystal],
    ['失败记录', `${profile.stats.deaths}`, '次重新启程', ARCHIVE_ART.paper],
    ['最深抵达', `${profile.stats.bestDepth}`, '层', ARCHIVE_ART.orb],
    ['角色档案', `${count.unlocked} / ${count.total}`, '位冒险伙伴', ARCHIVE_ART.sakura],
    ['校园资产', `${profile.currency.coins}`, '枚金币', ARCHIVE_ART.stone],
  ] as const
  records.forEach(([title, value, suffix, art], i) => {
    const x = 595 + (i % 2) * 440,
      y = 290 + Math.floor(i / 2) * 168
    ui.panel(x, y, 410, 144, 0.66)
    ui.image(art, x + 60, y + 66, 62, 68)
    ui.label(x + 114, y + 18, title, A.size.small, ui.muted)
    const number = ui.label(x + 114, y + 51, value, 38, ui.textColor, undefined, true)
    if (number.width > 270) number.setScale(270 / number.width)
    ui.label(x + 114, y + 106, suffix, A.size.micro, ui.muted)
  })
  ui.label(595, 827, '记录来自当前存档 · 永久成长与金币保留', A.size.micro, ui.muted)
}

export function buildNotebookHelp(ui: ArchiveUI): void {
  ui.label(116, 211, 'ADVENTURER’S HANDBOOK', A.size.micro, ui.muted)
  ui.image(ARCHIVE_ART.book, 290, 341, 100, 108)
  ui.label(290, 430, '冒险者手册', A.size.heading, ui.textColor, undefined, true).setOrigin(0.5)
  ui.label(132, 668, '熟悉操作，观察预警。\n按自己的节奏探索校园。', A.size.small, ui.muted, 320)
  let tab = 0
  const mobile = isMobileLike()
  const sections = helpSectionsFor(mobile)
  const start = ui.root.list.length
  const render = (): void => {
    ui.root.list.slice(start).forEach((o) => o.destroy())
    sections.forEach((section, index) => {
      const hit = ui.button(
        290,
        514 + index * 78,
        320,
        56,
        `${index + 1 === 1 ? '01' : '02'}  ${section.title}`,
        () => {
          tab = index
          render()
        },
      )
      if (index === tab) {
        hit.setStrokeStyle(2, A.cyan)
        hit.on('pointerout', () => hit.setStrokeStyle(2, A.cyan))
      }
    })
    const section = sections[tab]!
    ui.label(592, 190, section.title, A.size.heading, ui.textColor, undefined, true)
    ui.label(
      592,
      236,
      tab === 0
        ? mobile
          ? '触屏操作  /  校园冒险'
          : '键位速查  /  鼠标与键盘'
        : '战斗指南  /  成长与结算',
      A.size.micro,
      ui.muted,
    )
    section.rows.forEach(([key, description], i) => {
      const y = 298 + i * 61
      ui.panel(592, y - 9, 140, 43, 0.7)
      ui.label(662, y + 12, key, A.size.small, ui.textColor, undefined, true).setOrigin(0.5)
      ui.label(760, y, description, A.size.small, ui.muted, 690)
      ui.rule(760, y + 45, 690)
    })
    ui.label(592, 824, mobile ? '点击标签切换 · 右上角关闭' : 'Esc 返回上一页', A.size.micro, ui.muted)
  }
  render()
}

export interface NotebookSettingsParts {
  refresh(): void
}

/** Updates existing objects while dragging; never rebuilds the page in a slider callback. */
export function buildNotebookSettings(
  ui: ArchiveUI,
  store: ProfileStore,
  onDisplayMode: (mode: DisplayMode) => void,
  onKeys?: () => void,
): NotebookSettingsParts {
  ui.dial(343, 502, 206)
  ui.compass(343, 502, 67)
  ui.halftone(480, 637, 150, 140, .35)
  ui.art('campus-tower', 145, 690, 255, 262).setAlpha(.5).setAngle(-7)
  ui.art('campus-photo', 420, 746, 370, 150).setAlpha(.5).setAngle(7)
  ui.ticket(236, 757, '校园 · 声音 · 记忆', 'MAKE YOURSELF AT HOME', -10, 244)
  ui.label(781, 200, '声音与显示', 27, A.paper, undefined, true)
  ui.label(781, 243, 'PREFERENCES  /  02', 12, A.muted).setLetterSpacing(3)
  const bgm = volumeControl(ui, 800, 330, '音乐音量', () => store.profile.settings.bgmVolume, v => store.setSettings({ bgmVolume: v }))
  const sfx = volumeControl(ui, 800, 430, '音效音量', () => store.profile.settings.sfxVolume, v => store.setSettings({ sfxVolume: v }))
  ui.rule(780, 482, 700)
  ui.compass(790, 520, 7)
  ui.label(816, 505, '显示模式', 24, A.paper, undefined, true)
  const windowed = ui.button(1160, 526, 170, 44, '窗口模式', () => onDisplayMode('windowed'))
  const fullscreen = ui.button(1350, 526, 170, 44, '全屏模式', () => onDisplayMode('fullscreen'))
  const mode = ui.label(816, 558, '', 15, A.muted)
  ui.rule(780, 590, 700)
  ui.compass(790, 623, 7)
  ui.label(816, 610, 'BOSS 技能音效', 20, A.paper, undefined, true)
  const sfxOn = ui.button(1190, 622, 150, 42, '开启', () => { store.setSettings({ bossSkillSfx: true }); refresh() })
  const sfxOff = ui.button(1360, 622, 150, 42, '关闭', () => { store.setSettings({ bossSkillSfx: false }); refresh() })
  ui.label(816, 644, '开启后首领释放技能时播放专属音效', 12, A.muted)
  ui.button(1110, 688, 660, 44, '按键设置 / 查看操作说明                         ›', () => onKeys?.(), false, !onKeys)
  ui.button(930, 768, 280, 52, '恢复默认设置', () => { const defaults = createDefaultProfile().settings; store.setSettings({ bgmVolume: defaults.bgmVolume, sfxVolume: defaults.sfxVolume, bossSkillSfx: defaults.bossSkillSfx }); refresh() })
  ui.button(1285, 768, 330, 52, '保存设置', () => {
    const ok = store.save()
    mode.setText(ok ? '设置已保存' : '保存失败，请重试').setColor(ok ? A.energy : A.warning)
  }, true)
  ui.label(784, 812, '音量即时生效并自动保存  /  拖动滑杆或使用 − / + 微调', 13, A.muted)
  const refresh = (): void => {
    bgm(); sfx()
    const full = store.profile.settings.displayMode === 'fullscreen'
    windowed.setStrokeStyle(full ? 1 : 2, full ? A.brass : A.cyan)
    fullscreen.setStrokeStyle(full ? 2 : 1, full ? A.cyan : A.brass)
    const bossSfx = store.profile.settings.bossSkillSfx
    sfxOn.setStrokeStyle(bossSfx ? 2 : 1, bossSfx ? A.cyan : A.brass)
    sfxOff.setStrokeStyle(bossSfx ? 1 : 2, bossSfx ? A.brass : A.cyan)
    mode.setText(`当前：${full ? '全屏' : '窗口'}模式  ·  设置自动保存`)
  }
  windowed.on('pointerout', refresh); fullscreen.on('pointerout', refresh)
  refresh()
  return { refresh }
}

function volumeControl(
  ui: ArchiveUI,
  x: number,
  y: number,
  title: string,
  value: () => number,
  change: (v: number) => void,
): () => void {
  const width = 480
  ui.compass(x - 10, y - 40, 7)
  ui.label(x + 16, y - 58, title, A.size.body, A.paper, undefined, true)
  const percent = ui.label(x + width, y - 58, '', A.size.body, A.energy).setOrigin(1, 0)
  const track = ui.add(ui.scene.add.graphics())
  const thumb = ui.add(ui.scene.add.circle(x, y, 13, A.light).setStrokeStyle(3, A.cyan))
  const hit = ui.add(
    ui.scene.add
      .rectangle(x + width / 2, y, width, 48, A.ink, 0.001)
      .setInteractive({ useHandCursor: true }),
  )
  const refresh = (): void => {
    const v = Math.max(0, Math.min(1, value()))
    track
      .clear()
      .fillStyle(A.ink)
      .fillRoundedRect(x, y - 5, width, 10, 5)
    if (v > 0)
      track.fillGradientStyle(A.brass, A.cyan, A.brass, A.cyan, 1).fillRect(x, y - 5, width * v, 10)
    track.lineStyle(1, A.brass).strokeRoundedRect(x, y - 5, width, 10, 5)
    thumb.setX(x + width * v)
    percent.setText(`${Math.round(v * 100)}%`)
  }
  const update = (pointer: Phaser.Input.Pointer): void => {
    const matrix = hit.getWorldTransformMatrix()
    const local = matrix.applyInverse(pointer.worldX, pointer.worldY)
    change(Math.max(0, Math.min(1, (local.x + width / 2) / width)))
    refresh()
  }
  hit.on('pointerdown', update)
  hit.on('drag', update)
  ui.scene.input.setDraggable(hit)
  ui.button(x + width + 60, y, 54, 44, '−', () => {
    change(Math.max(0, value() - 0.05))
    refresh()
  })
  ui.button(x + width + 130, y, 54, 44, '+', () => {
    change(Math.min(1, value() + 0.05))
    refresh()
  })
  refresh()
  return refresh
}

/** 「出发准备」页的种子控件（显示值、输入草稿、两个动作）。 */
export interface RunSetupSeedControl {
  readonly value: number
  readonly draft: string | null
  readonly onEdit: () => void
  readonly onRandom: () => void
}

/** 种子显示要在按键时原地刷新，不能整页重建 —— 否则输入框会在手底下闪。 */
export interface NotebookRunSetupParts {
  refreshSeed(value: number, draft: string | null): void
}

export function buildNotebookRunSetup(
  ui: ArchiveUI,
  profile: ProfileData,
  meta: MetaConfig | null,
  onCharacter: (id: string) => void,
  onDifficulty: (d: Difficulty) => void,
  onStart: () => void,
  onUpgrade: () => void,
  seed: RunSetupSeedControl,
  onCoop: () => void = () => {},
): NotebookRunSetupParts {
  ui.label(92, 300, '选择今天的冒险伙伴', 23, A.paper, undefined, true)

  const cardWidth = 166, gap = 16
  CHARACTERS.forEach((character, i) => {
    const x = 92 + i * (cardWidth + gap), center = x + cardWidth / 2
    const unlocked = isUnlocked(profile, character.id), selected = profile.selected.characterId === character.id
    const def = meta?.characters[character.id]
    ui.panel(x, 345, cardWidth, 345, .46)
    if (selected) ui.add(ui.scene.add.rectangle(center, 517, cardWidth, 345, A.cobalt, .06).setStrokeStyle(2, A.cobalt))
    ui.label(x + 14, 362, String(i + 1).padStart(2, '0'), 18, A.muted)
    const key = CAMPUS_MENU_ART.characterCards[character.id as keyof typeof CAMPUS_MENU_ART.characterCards]
    ui.orbit(center, 463, 62, selected ? A.cobalt : A.brass)
    if (key) ui.portrait(key, center, 455, 102).setAlpha(unlocked ? 1 : .4)
    ui.label(center, 551, character.name, 24, A.paper, undefined, true).setOrigin(.5)
    ui.label(center, 594, def?.skill.name ?? '成长档案', 20, A.energy, 145).setOrigin(.5)
    ui.label(center, 651, selected ? '◆ 当前出战' : unlocked ? '选择角色' : `${def?.unlockCost ?? '—'} 金币解锁`, 17, A.muted).setOrigin(.5)
    const hit = ui.add(ui.scene.add.rectangle(center, 517, cardWidth, 345, A.page, .001))
    if (unlocked) hit.setInteractive({ useHandCursor: true }).on('pointerup', () => onCharacter(character.id))
  })
  ui.dial(1260, 428, 187, true)
  ui.art('campus-tower', 1260, 428, 165, 180).setTintFill(0xffffff).setAlpha(.9)
  const routes = ui.add(ui.scene.add.graphics()).lineStyle(1, A.page, .7)
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + i * Math.PI * 2 / 5
    const x = 1260 + Math.cos(angle) * 128, y = 428 + Math.sin(angle) * 128
    routes.strokeCircle(x, y, 13).fillStyle(A.page, .85).fillCircle(x, y, 3)
    ui.label(x, y - 24, String(i + 1).padStart(2, '0'), 10, A.white).setOrigin(.5)
  }
  ui.label(1260, 638, '校园梦境 / DEPARTURE', 20, A.energy).setOrigin(.5)
  DIFFICULTY_ORDER.forEach((difficulty, i) => {
    ui.button(1128 + i * 132, 681, 120, 44, DIFFICULTY_LABELS[difficulty], () => onDifficulty(difficulty), profile.selected.difficulty === difficulty)
  })
  // 角色卡占 y345..690、种子面板占 x92..452：两行状态放在卡片下方，
  // 「查看角色升级」放在中间空档（x830..1050），与左侧文字和右侧开始按钮各留出间距。
  ui.label(486, 706, `出战 / ${characterById(profile.selected.characterId)?.name ?? '—'}`, 28, A.paper, 300, true)
  ui.label(486, 746, `难度 / ${DIFFICULTY_LABELS[profile.selected.difficulty]}     ·     选择会自动保存`, 20, A.muted, 320)
  ui.button(940, 738, 220, 48, '查看角色升级', onUpgrade)
  ui.button(1270, 752, 400, 56, '开始闯关', onStart, true)
  ui.button(1270, 812, 400, 42, '联机 · 2 人合作', onCoop)

  // 本局种子：**开局之前**就能看到、能指定。放在开始按钮左侧那一行空白里，
  // 不跟战斗 HUD 抢地方 —— 玩家在这里确认/修改完再出发。
  ui.panel(92, 708, 360, 126, 0.62)
  ui.label(112, 720, '本局种子', A.size.small, A.paper, undefined, true)
  const seedBox = ui.add(ui.scene.add.rectangle(222, 772, 220, 48, A.ink, 0.55))
  seedBox.setInteractive({ useHandCursor: true }).on('pointerup', seed.onEdit)
  const seedValue = ui.label(222, 772, '', A.size.body, A.paper, undefined, true).setOrigin(0.5)
  ui.button(390, 772, 100, 48, '随机', seed.onRandom)
  const seedHint = ui.label(112, 802, '', A.size.micro, A.muted, 390)
  const refreshSeed = (value: number, draft: string | null): void => {
    seedValue.setText(draft !== null ? `${draft}▌` : String(value))
    seedBox.setStrokeStyle(2, draft !== null ? A.cyan : A.brass, 0.85)
    seedHint
      .setColor(draft !== null ? A.energy : A.muted)
      .setText(
        isMobileLike()
          ? draft !== null
            ? '输入数字 · 收起键盘确认'
            : '点击数字框输入种子'
          : draft !== null
            ? '输入数字 · Enter 确认 · Esc 取消'
            : '点击数字框可指定种子',
      )
  }
  refreshSeed(seed.value, seed.draft)
  return { refreshSeed }
}

/** 「开始闯关」后的二选一：剧情模式（campaign）或 BOSSRUSH。 */
export function buildNotebookModePick(
  ui: ArchiveUI,
  onCampaign: () => void,
  onBossRush: () => void,
  onCancel: () => void,
  onCoop: () => void = () => {},
): void {
  ui.label(115, 220, 'CHOOSE YOUR ROUTE', A.size.micro, A.muted)
  ui.image(ARCHIVE_ART.grimoire, 420, 450, 215, 265)
  ui.orbit(420, 590, 158)
  ui.label(420, 662, '两条路，同一座校园。', A.size.heading, A.paper, undefined, true).setOrigin(0.5)
  ui.panel(760, 230, 690, 560, 0.86)
  ui.label(814, 285, '选择冒险方式', 38, A.paper, undefined, true)
  ui.label(
    814,
    345,
    '剧情模式：三层校园闯关，适合熟悉流程。\nBOSSRUSH：八层首领连战，难度集中在首领。\n联机：房主建房、访客凭码加入，2 人合作。',
    A.size.body,
    A.muted,
    565,
  )
  ui.rule(814, 470, 580)
  ui.button(1105, 540, 560, 58, '剧情模式 · 三层闯关', onCampaign, true)
  ui.button(1105, 612, 560, 58, 'BOSSRUSH · 八层连战', onBossRush)
  ui.button(960, 710, 270, 52, '联机 · 2 人合作', onCoop)
  ui.button(1245, 710, 270, 52, '返回出发准备', onCancel)
}

export function buildNotebookQuit(
  ui: ArchiveUI,
  profile: ProfileData,
  onConfirm: () => void,
  onCancel: () => void,
  inBattle = false,
): void {
  ui.label(115, 220, 'END OF CHAPTER', A.size.micro, A.muted)
  ui.image(ARCHIVE_ART.grimoire, 420, 450, 215, 265)
  ui.orbit(420, 590, 158)
  ui.label(420, 662, '下一次冒险，再见。', A.size.heading, A.paper, undefined, true).setOrigin(0.5)
  ui.panel(760, 247, 690, 474, 0.86)
  ui.label(814, 298, inBattle ? '要返回校园吗？' : '今天就到这里吗？', 38, A.paper, undefined, true)
  ui.label(
    814,
    365,
    inBattle
      ? '本局临时进度将结束。\n永久解锁、升级与金币会保留。'
      : '已获得的金币与永久成长会保留。\n下次回来，可以继续从校园出发。',
    A.size.body,
    A.muted,
    565,
  )
  ui.rule(814, 474, 580)
  ui.label(
    814,
    503,
    `当前金币  ${profile.currency.coins}   ·   已解锁角色  ${unlockedCount(profile).unlocked} / ${CHARACTERS.length}`,
    A.size.small,
    A.paper,
  )
  ui.label(
    814,
    556,
    inBattle ? '确认后回到校园地图。' : '若浏览器无法关闭页面，请手动关闭标签页。',
    A.size.micro,
    A.muted,
    570,
  )
  ui.button(957, 648, 280, 68, inBattle ? '继续本局' : '留在校园', onCancel, true)
  ui.button(1271, 648, 230, 52, inBattle ? '确认返回校园' : '确认退出', onConfirm)
}

/** Pause keeps the same host callbacks and keyboard focus order as before. */
export function buildNotebookPause(
  ui: ArchiveUI,
  profile: ProfileData,
  snapshot: RunSnapshot | null,
  onAction: (index: number) => void,
): Phaser.GameObjects.Rectangle[] {
  const labels = ['继续游戏', '操作说明', '设置', '返回校园']
  const buttons = labels.map((title, index) =>
    ui.button(300, 314 + index * 104, 330, 68, title, () => onAction(index), index === 0),
  )
  ui.label(135, 226, '让冒险，稍作停留。', A.size.body, A.paper, undefined, true)
  ui.label(
    635,
    800,
    isMobileLike() ? '点击按钮选择 · 右上角暂停键继续' : '↑ ↓ 选择 · Enter 确认 · Esc 继续当前冒险',
    A.size.small,
    A.muted,
  )
  ui.panel(592, 220, 854, 546, 0.86)
  ui.label(635, 252, '本局档案', A.size.heading, A.paper, undefined, true)
  if (snapshot) {
    const name = characterById(snapshot.characterId)?.name ?? snapshot.characterId
    const key =
      CAMPUS_MENU_ART.characterCards[
        snapshot.characterId as keyof typeof CAMPUS_MENU_ART.characterCards
      ]
    ui.orbit(777, 529, 108)
    if (key) ui.portrait(key, 777, 442, 200)
    ui.label(777, 582, name, A.size.heading, A.paper, undefined, true).setOrigin(0.5)
    ui.label(777, 633, '已暂停 · 等你归来', A.size.micro, A.muted).setOrigin(0.5)
    const rows = [
      ['生命', snapshot.hp + ' / ' + snapshot.maxHp],
      [
        '护盾',
        snapshot.shield === undefined ? '—' : snapshot.shield + ' / ' + (snapshot.maxShield ?? '—'),
      ],
      [
        '能量',
        snapshot.magic === undefined ? '—' : snapshot.magic + ' / ' + (snapshot.maxMagic ?? '—'),
      ],
      ['难度', snapshot.difficulty ?? '—'],
      ['武器', snapshot.weaponName ?? '—'],
      ['技能', snapshot.skillName ?? '—'],
      ['永久升级', totalLevelsFor(profile, snapshot.characterId) + ' 次'],
    ]
    rows.forEach(([label, value], index) => {
      const y = 335 + index * 59
      ui.label(974, y, label!, A.size.small, A.muted)
      const text = ui.label(1395, y, value!, A.size.small, A.paper).setOrigin(1, 0)
      if (text.width > 284) text.setScale(284 / text.width)
      ui.rule(974, y + 37, 421)
    })
  } else ui.label(636, 355, '本局档案暂不可用', A.size.body, A.muted)
  return buttons
}
