import { STUDENT_SKIN_SOURCES } from './studentSkinManifest'
import {
  CAMPUS_PIXEL_FURNITURE_KEYS,
  CAMPUS_PIXEL_PROP_KEYS,
  CAMPUS_PIXEL_TILE_KEYS,
} from './campusPixelManifest'
export { CAMPUS_PIXEL_ART, CAMPUS_PIXEL_SPRITES } from './campusPixelManifest'
export type { CampusPixelSpriteGeometry } from './campusPixelManifest'

/**
 * 资源清单 —— **纯数据，零依赖**。
 *
 * 为什么和 `assets.ts` 拆成两个文件：清单的消费者里有一个是**纯逻辑**的
 * （`core/config.ts` 要校验配置表里的 `textureKey` 是否存在）。如果把清单和生成占位纹理的代码
 * 放在一起，纯逻辑就被拖进了 Phaser —— 而 `import('phaser')` 在 node 下会直接
 * `ReferenceError: window is not defined`，所有不需要浏览器的单测当场全崩。
 *
 * 所以：**清单（本文件）零依赖；加载与占位生成（`assets.ts`）才允许 import Phaser。**
 *
 * ---
 *
 * ## 占位纹理：为什么用独立 key 而不是「和真图同 key」
 *
 * `[源码]` `gameobjects/graphics/Graphics.js`：`generateTexture(key, w, h)` 在 key 已存在、
 * 且源是 canvas 纹理时，**是往同一张 canvas 上再画一次** —— 不替换、不报错。
 *
 * 「同 key」方案看起来更省事（占位期和正式期共用一个 key，什么都不用解析），但真美术到位后
 * 只要漏掉一道守卫，**真图会被白方块静默覆盖**，而且**只有到接入真美术那天才会发现**。
 *
 * 独立 key 的失败方式相反：谁硬编码了真 key，占位期立刻显示 `__MISSING` 纹理，
 * **开发时当场看得见**。用一次当场报错，换掉一次三个月后的静默失效。
 *
 * 代价是必须走 `resolveTextureKey()`，由 `architecture.test.ts` 的字面量扫描兜住。
 */

export type AssetKind = 'image' | 'spritesheet' | 'audio'

export interface AssetEntry {
  /** 逻辑 key。游戏代码只用它，从不写路径。 */
  key: string
  /** 相对 `public/assets/` 的路径；`kind: 'audio'` 时是**不含扩展名的基名** */
  path: string
  /** `true` = 运行时生成白色方块 / 播放时静默返回，不发起网络加载 */
  placeholder: boolean
  kind: AssetKind
  /** 占位方块的尺寸（也是真图应有的尺寸约定） */
  width?: number
  height?: number
  /** `kind: 'spritesheet'` 时必填 */
  frameWidth?: number
  frameHeight?: number
  /** `kind: 'audio'` 时列出所有格式，按优先级排列（Safari 不支持 ogg） */
  codecs?: readonly string[]
  /**
   * 只给测试场/素材实验室用的大图：产品启动预加载默认跳过，测试场底座
   * 用 `includeDeferred` 显式加载。它们不该进每局战斗的 50MB。
   */
  defer?: boolean
}

/**
 * 命名规范见 `client/public/assets/README.md`（**那份文件是唯一真值，owner 是 D4**）：
 * `<域>_<对象>_<变体>[_<帧号>]`，全小写下划线，按 `sprites/` `audio/sfx/` 分层。
 *
 * ⚠️ 改这里 = 改共用层（`core/`），《人员分工方案》要求全员同意。
 */
/** Split HUD layers derived from the supplied bars; only the fill is cropped at runtime. */
export const STATUS_HUD_ART = {
  health: {
    icon: 'ui_campus_heart',
    empty: 'ui_campus_bar_pink_empty',
    fill: 'ui_campus_bar_pink_fill',
  },
  stamina: {
    icon: 'ui_campus_energy',
    empty: 'ui_campus_bar_blue_empty',
    fill: 'ui_campus_bar_blue_fill',
  },
  shield: {
    icon: 'ui_campus_shield',
    empty: 'ui_campus_bar_blue_empty',
    fill: 'ui_campus_bar_blue_fill',
  },
} as const
export const STATUS_BAR_FILL_BOUNDS = { left: 31, rightInset: 32 } as const

export const TANK_ART = { walk: 'enemy_tank_walk', attack: 'enemy_tank_idle' } as const
export const SPRAYER_ART = { texture: 'enemy_sprayer_idle', windupFrame: 4, sprayFrame: 5 } as const
export const LIQUID_SFX = {
  spray: 'sfx_liquid_spray',
  pickup: 'sfx_liquid_pickup',
  cleanse: 'sfx_liquid_cleanse',
} as const

/** 抓取怪的笔记本电脑动作图集。帧由 D3 的抓取状态驱动，不把玩家画进敌人图。 */
export const GRABBER_ART = {
  texture: 'enemy_grabber_idle',
  frames: {
    idle: 0,
    walkA: 1,
    walkB: 2,
    windup: 3,
    pounce: 4,
    holding: 5,
    hurt: 6,
    flung: 7,
  },
} as const

export const WEAPON_ART = { chest: 'chest', pistol: 'weapon_pistol' } as const

/** 商店消耗品：像素图保持 32×32，由商店世界层按 1:1 显示。 */
export const SHOP_ITEM_ART = {
  healthPotion: 'ui_shop_health_potion_base',
  energyPotion: 'ui_shop_energy_potion_base',
} as const

/** 3F 商店的商人立绘。独立 key，方便后续直接换图不改场景代码。 */
export const SHOP_MERCHANT_ART = 'ui_shop_merchant' as const

/** D1 主动技能表现。参考书复用校园 UI 中已交付的书本图。 */
export const SKILL_ART = { referenceBook: 'ui_campus_book' } as const

/** 大鹅保留 athlete 存档身份；这里只定义美术几何，不定义角色数值。 */
export const GOOSE_ART = {
  characterId: 'athlete',
  portrait: 'player_goose_portrait',
  performerPortrait: 'player_goose_performer_portrait',
  performerHat: 'player_goose_hat_performer',
  portraitSize: 92,
  frameSize: 96,
  visualScale: 0.5,
  foot: [48, 86],
  neck: { texture: 'player_goose_neck', pivot: [14, 48], mouth: [84, 48], axis: 0 },
  directions: {
    right: { body: 'player_goose_body_right', socket: [60, 60] },
    left: { body: 'player_goose_body_left', socket: [34, 60] },
    up: { body: 'player_goose_body_up', socket: [48, 58] },
    down: { body: 'player_goose_body_down', socket: [48, 62] },
  },
  states: {
    idle: { start: 0, count: 4, frameRate: 4, loop: true },
    run: { start: 4, count: 8, frameRate: 10, loop: true },
    shoot: { start: 12, count: 4, frameRate: 18, loop: false },
    hurt: { start: 16, count: 4, frameRate: 9, loop: false },
    death: { start: 20, count: 4, frameRate: 8, loop: false },
  },
  guns: {
    pencil: 'player_goose_gun_pencil', pulse: 'player_goose_gun_pulse',
    venom: 'player_goose_gun_venom', flare: 'player_goose_gun_flare',
    rail: 'player_goose_gun_rail', smg: 'player_goose_gun_smg',
  },
  gunSize: [48, 32],
  grip: [12, 16],
  muzzle: [44, 16],
} as const

/** 小红果只改变第三角色表现，scholar仍是存档身份。 */
export const RED_BERRY_ART = {
  characterId: 'scholar', texture: 'player_red_berry_body', portrait: 'player_red_berry_portrait',
  frameSize: 64, foot: [32, 56], center: [32, 35], visualScale: 0.65,
  hopHeight: 8, socketRadius: 14, recoilDistance: 3,
  states: {
    idle: { start: 0, count: 4, frameRate: 4, loop: true },
    run: { start: 4, count: 8, frameRate: 10, loop: true },
    shoot: { start: 12, count: 4, frameRate: 16, loop: false },
    hurt: { start: 16, count: 4, frameRate: 10, loop: false },
    death: { start: 20, count: 6, frameRate: 8, loop: false },
  },
} as const

export const PUBLIC_WEAPON_ART = {
  pencil: { texture: 'weapon_pencil_base', size: [48, 32], grip: [12, 16], muzzle: [44, 16], visualScale: 1 },
  pulse: { texture: 'weapon_pulse_base', size: [48, 32], grip: [12, 16], muzzle: [44, 16], visualScale: 1 },
  venom: { texture: 'weapon_venom_base', size: [48, 32], grip: [12, 16], muzzle: [44, 16], visualScale: 1 },
  flare: { texture: 'weapon_flare_base', size: [48, 32], grip: [12, 16], muzzle: [44, 16], visualScale: 1 },
  rail: { texture: 'weapon_rail_base', size: [48, 32], grip: [12, 16], muzzle: [44, 16], visualScale: 1 },
  smg: { texture: 'weapon_smg_base', size: [48, 32], grip: [12, 16], muzzle: [44, 16], visualScale: 1 },
} as const

export const MUSCOVY_ART = {
  texture: 'enemy_muscovy_body', frameSize: 96, foot: [48, 82],
  directions: { right: 0, down: 32, left: 64, up: 96 },
  states: {
    idle: { start: 0, count: 4, frameRate: 4, loop: true },
    walk: { start: 4, count: 6, frameRate: 8, loop: true },
    windup: { start: 10, count: 6, frameRate: 8, loop: false },
    dash: { start: 16, count: 4, frameRate: 16, loop: true },
    recover: { start: 20, count: 4, frameRate: 8, loop: false },
    hit: { start: 24, count: 2, frameRate: 12, loop: false },
    death: { start: 26, count: 6, frameRate: 10, loop: false },
  },
} as const

export const NIGHTMARE_CAT_ART = {
  texture: 'enemy_nightmare_cat_body', vortex: 'fx_nightmare_cat_vortex', void: 'fx_nightmare_cat_void',
  frameSize: 96, foot: [48, 82], fxFrameCount: 8, fxFrameRate: 12,
  states: {
    idle: { start: 0, count: 4, frameRate: 4, loop: true },
    walk: { start: 4, count: 6, frameRate: 8, loop: true },
    windup: { start: 10, count: 6, frameRate: 8, loop: false },
    spin: { start: 16, count: 8, frameRate: 14, loop: true },
    recover: { start: 24, count: 4, frameRate: 8, loop: false },
    hit: { start: 28, count: 2, frameRate: 12, loop: false },
    purify: { start: 30, count: 6, frameRate: 8, loop: false },
    vanish: { start: 36, count: 6, frameRate: 8, loop: false },
  },
} as const

export const BOSS_FIRST_ART = {
  texture: 'boss_first_body', frameSize: 128,
  states: {
    idle: { start: 0, count: 4, frameRate: 4, loop: true },
    walk: { start: 4, count: 6, frameRate: 7, loop: true },
    windup: { start: 10, count: 6, frameRate: 8, loop: false },
    attack: { start: 16, count: 4, frameRate: 12, loop: false },
    recover: { start: 20, count: 4, frameRate: 8, loop: false },
    hit: { start: 24, count: 2, frameRate: 12, loop: false },
    death: { start: 26, count: 6, frameRate: 8, loop: false },
  },
} as const

export const NAILONG_ART = {
  texture: 'enemy_nailong_reference',
  laugh: 'enemy_nailong_laugh',
  laughAnim: 'enemy_nailong_laugh_anim',
  frameSize: 256,
  laughFrames: 8,
  laughFrameRate: 8,
} as const

export interface BossRosterArt {
  idle: string
  skill: string
  idleFrames: number
  skillFrames: number
  idleFrameRate: number
  skillFrameRate: number
  /** Display scale for the 256px cell; elite bosses multiply this down. */
  displayScale: number
  audio: string
  audioGain: number
}

/** 2—8 regular bosses; profile 9 is the final Nailong (existing art). */
export const BOSS_ROSTER_ART: Readonly<Record<number, BossRosterArt>> = {
  2: {
    idle: 'boss_bull_idle', skill: 'boss_bull_skill',
    idleFrames: 1, skillFrames: 1, idleFrameRate: 1, skillFrameRate: 1,
    displayScale: 0.95, audio: 'sfx_boss_bull_skill', audioGain: 1.0,
  },
  3: {
    idle: 'boss_pigeon_idle', skill: 'boss_pigeon_skill',
    idleFrames: 1, skillFrames: 24, idleFrameRate: 1, skillFrameRate: 12,
    displayScale: 1.5, audio: 'sfx_boss_pigeon_skill', audioGain: 2.0,
  },
  4: {
    idle: 'boss_barba_idle', skill: 'boss_barba_skill',
    idleFrames: 24, skillFrames: 24, idleFrameRate: 10, skillFrameRate: 12,
    displayScale: 1.0, audio: 'sfx_boss_barba_skill', audioGain: 2.0,
  },
  5: {
    idle: 'boss_shielddog_idle', skill: 'boss_shielddog_skill',
    idleFrames: 1, skillFrames: 1, idleFrameRate: 1, skillFrameRate: 1,
    displayScale: 1.05, audio: 'sfx_boss_shielddog_skill', audioGain: 2.0,
  },
  6: {
    idle: 'boss_roundcat_idle', skill: 'boss_roundcat_skill',
    idleFrames: 1, skillFrames: 13, idleFrameRate: 1, skillFrameRate: 12,
    displayScale: 1.0, audio: 'sfx_boss_roundcat_skill', audioGain: 2.0,
  },
  7: {
    idle: 'boss_bananacat_idle', skill: 'boss_bananacat_skill',
    idleFrames: 24, skillFrames: 22, idleFrameRate: 10, skillFrameRate: 12,
    displayScale: 1.15, audio: 'sfx_boss_bananacat_skill', audioGain: 2.0,
  },
  8: {
    idle: 'boss_fatcat_idle', skill: 'boss_fatcat_skill',
    idleFrames: 1, skillFrames: 1, idleFrameRate: 1, skillFrameRate: 1,
    displayScale: 1.0, audio: 'sfx_boss_fatcat_skill', audioGain: 2.0,
  },
}

/**
 * 第七层奶龙的三段技能语音：`nailong.mp3` 按 0—3s / 3—7s / 7—10s 切开。
 * 每次释放技能随机播其中一段；资源只有 mp3（源文件就是 mp3，未生成 ogg）。
 */
export const NAILONG_SKILL_AUDIO = [
  'sfx_boss_nailong_skill_01',
  'sfx_boss_nailong_skill_02',
  'sfx_boss_nailong_skill_03',
] as const

function dreamAssets(): AssetEntry[] {
  const sheet = (key: string, path: string, frameSize: number, frames = 1): AssetEntry => ({
    key, path, placeholder: false, kind: 'spritesheet', width: frameSize * frames, height: frameSize,
    frameWidth: frameSize, frameHeight: frameSize,
  })
  return [
    { key: NAILONG_ART.texture, path: 'sprites/enemies/enemy_nailong_reference.png', placeholder: false, kind: 'image' },
    sheet(NAILONG_ART.laugh, 'sprites/enemies/enemy_nailong_laugh.png', NAILONG_ART.frameSize),
    sheet(RED_BERRY_ART.texture, 'sprites/player/red_berry/player_red_berry_body.png', RED_BERRY_ART.frameSize),
    { key: RED_BERRY_ART.portrait, path: 'sprites/player/red_berry/player_red_berry_portrait.png', placeholder: false, kind: 'image' },
    ...Object.values(PUBLIC_WEAPON_ART).map((a): AssetEntry => ({
      key: a.texture, path: `sprites/weapons/${a.texture}.png`, placeholder: false, kind: 'image',
    })),
    sheet(MUSCOVY_ART.texture, 'sprites/enemies/enemy_muscovy_body.png', MUSCOVY_ART.frameSize),
    sheet(NIGHTMARE_CAT_ART.texture, 'sprites/enemies/enemy_nightmare_cat_body.png', NIGHTMARE_CAT_ART.frameSize),
    sheet(NIGHTMARE_CAT_ART.vortex, 'sprites/fx/fx_nightmare_cat_vortex.png', NIGHTMARE_CAT_ART.frameSize),
    sheet(NIGHTMARE_CAT_ART.void, 'sprites/fx/fx_nightmare_cat_void.png', NIGHTMARE_CAT_ART.frameSize),
    sheet(BOSS_FIRST_ART.texture, 'sprites/enemies/boss_first_body.png', BOSS_FIRST_ART.frameSize),
    ...Object.values(BOSS_ROSTER_ART).flatMap((art): AssetEntry[] => [
      sheet(art.idle, `sprites/enemies/bosses/${art.idle}.png`, 256, art.idleFrames),
      sheet(art.skill, `sprites/enemies/bosses/${art.skill}.png`, 256, art.skillFrames),
      { key: art.audio, path: `audio/sfx/boss/${art.audio}`, kind: 'audio', placeholder: false, codecs: ['mp3'] },
    ]),
  ]
}

function campusPixelAssets(): AssetEntry[] {
  return [
    ...CAMPUS_PIXEL_TILE_KEYS.map((key) => ({
      key, path: `maps/campus_20261023/tiles/${key}.png`, placeholder: false,
      kind: 'image' as const, width: 64, height: 64,
    })),
    ...CAMPUS_PIXEL_FURNITURE_KEYS.map((key) => ({
      key, path: `sprites/furniture/campus_20261023/${key}.png`, placeholder: false,
      kind: 'image' as const, width: 128, height: 128,
    })),
    ...CAMPUS_PIXEL_PROP_KEYS.map((key) => ({
      key, path: `sprites/props/campus_20261023/${key}.png`, placeholder: false,
      kind: 'image' as const, width: 128, height: 128,
    })),
  ]
}

function gooseAssets(): AssetEntry[] {
  return [
    ...[...Object.values(GOOSE_ART.directions).map((d) => d.body), GOOSE_ART.neck.texture].map((key) => ({
      key, path: `sprites/player/goose/${key}.png`, placeholder: false,
      kind: 'spritesheet' as const, frameWidth: GOOSE_ART.frameSize, frameHeight: GOOSE_ART.frameSize,
    })),
    ...[
      GOOSE_ART.portrait,
      GOOSE_ART.performerPortrait,
      GOOSE_ART.performerHat,
      ...Object.values(GOOSE_ART.guns),
    ].map((key) => ({
      key, path: `sprites/player/goose/${key}.png`, placeholder: false, kind: 'image' as const,
    })),
  ]
}

export const GAME_CURSOR_ART = {
  arrow: { key: 'ui_cursor_arrow_game', hotspotX: 7, hotspotY: 6 },
  hand: { key: 'ui_cursor_hand_game', hotspotX: 13, hotspotY: 5 },
} as const
export const PROJECTILE_ART: Record<string, string> = {
  pencil: 'bullet_default',
  pulse: 'pulse_projectile',
  venom: 'venom_projectile',
  flare: 'flare_projectile',
  rail: 'rail_projectile',
  smg: 'smg_projectile',
}

export const GAME_AUDIO = {
  bgm: 'bgm_pixel_dungeon_rush',
  performer: 'bgm_performer_stage_loop_4bar_60bpm',
  shot: 'sfx_player_shot',
} as const

/** 演奏家大鹅专用音乐：60 BPM，16 拍/四小节，循环总长必须正好 16 秒。 */
export const PERFORMANCE_LOOP = {
  key: GAME_AUDIO.performer,
  bpm: 60,
  beatMs: 1000,
  beats: 16,
  durationMs: 16_000,
} as const

/** 角色语音的五个固定触发点。语音资源可以逐个到齐，未到齐的 cue 静默。 */
export const CHARACTER_VOICE_CUES = ['hurt', 'death', 'skill', 'reward', 'boss_kill'] as const
export type CharacterVoiceCue = (typeof CHARACTER_VOICE_CUES)[number]

/**
 * 角色与声线身份是显式一对一关系。
 *
 * `voiceId` 后续必须唯一：它可以和角色 id 相同，但换成另一套配音资源时
 * 不能让两个角色指向同一个 voiceId。资源 key 与文件路径都由它生成。
 */
export const CHARACTER_VOICE_PROFILES = [
  { characterId: 'student', voiceId: 'student' },
  { characterId: 'athlete', voiceId: 'athlete' },
  // UI 与战斗身份已是小红果；scholar 只作为旧存档 id 保留。
  { characterId: 'scholar', voiceId: 'red_berry' },
  // 复用大鹅模型，但声线身份保持独立；未交付前对应 cue 静默。
  { characterId: 'performer', voiceId: 'performer' },
] as const

export type CharacterVoiceProfile = (typeof CHARACTER_VOICE_PROFILES)[number]

/** Boss 击杀由题设要求全角色共用同一条语音，不复制三份资源。 */
export const SHARED_CHARACTER_VOICE_KEYS = {
  boss_kill: 'voice_player_all_boss_kill',
} as const

/** 目前可出战的四名角色。新增角色时补 profile，资源清单会一并生成五个空槽。 */
export const CHARACTER_VOICE_CHARACTER_IDS = CHARACTER_VOICE_PROFILES.map(
  (profile) => profile.characterId,
)

/** 业务代码只通过这个函数取角色语音 key，不自己拼字符串。 */
export function characterVoiceKey(characterId: string, cue: CharacterVoiceCue): string {
  if (cue === 'boss_kill') return SHARED_CHARACTER_VOICE_KEYS.boss_kill
  const profile = CHARACTER_VOICE_PROFILES.find((p) => p.characterId === characterId)
  const voiceId = profile?.voiceId ?? characterId
  return `voice_player_${voiceId}_${cue}`
}

/**
 * 真正已交付的角色语音 key。文件进仓后在这里登记对应 key，
 * 预加载才会读取它；不在集合里的 cue 继续静默，不发起网络请求。
 */
const CHARACTER_VOICE_READY_KEYS: ReadonlySet<string> = new Set([
  'voice_player_student_hurt',
  'voice_player_student_death',
  'voice_player_student_skill',
  'voice_player_student_reward',
  'voice_player_athlete_hurt',
  'voice_player_athlete_death',
  'voice_player_athlete_skill',
  'voice_player_athlete_reward',
  SHARED_CHARACTER_VOICE_KEYS.boss_kill,
])

function characterVoiceAssets(): AssetEntry[] {
  const keys = new Set(
    CHARACTER_VOICE_PROFILES.flatMap(({ characterId }) =>
      CHARACTER_VOICE_CUES.map((cue) => characterVoiceKey(characterId, cue)),
    ),
  )
  return [...keys].map((key) =>
    audio(key, `audio/voice/player/${key}`, !CHARACTER_VOICE_READY_KEYS.has(key)),
  )
}

export const STAGE2_BOSS_ART = {
  idle: 'enemy_stage2_idle',
  attack: 'enemy_stage2_attack',
} as const

export const FINAL_BOSS_ART = {
  walk: 'boss_final_walk',
  attack: 'boss_final_attack',
  idle: 'boss_final_idle',
  poison: 'boss_final_poison',
} as const

export const CAMPAIGN_ART = {
  title: 'game_title',
  level1: 'level_1_classroom',
  level2: 'level_2_laboratory',
  level3: 'level_3_classroom',
} as const

/** D4 主菜单的校园地图底图。交互热区与建筑名在 `meta/menu/campusMenuModel.ts`。 */
/** D4 图鉴运行时装饰切片；文字、费用与等级由界面实时绘制。 */
export const REWARD_ART = {
  header: 'ui_reward_header',
  survival: 'ui_reward_survival',
  utility: 'ui_reward_utility',
  firepower: 'ui_reward_firepower',
  growth: 'ui_reward_growth',
  speed: 'ui_reward_speed',
} as const

export const ARCHIVE_ART = {
  dark: 'ui_notebook_dark',
  light: 'ui_notebook_light',
  codexBackground: 'ui_campus_codex_bjtu_background',
  grimoire: 'ui_notebook_grimoire',
  crystal: 'ui_notebook_crystal',
  book: 'ui_notebook_book',
  orb: 'ui_notebook_orb',
  paper: 'ui_notebook_paper',
  sakura: 'ui_notebook_sakura',
  stone: 'ui_notebook_stone',
  seal: 'ui_notebook_seal',
  button: 'ui_notebook_button',
} as const

export const EDITORIAL_BUTTON_NAMES = [
  ...['start', 'upgrade', 'back'].flatMap(name => ['normal', 'hover', 'pressed', 'disabled'].map(state => `${name}-${state}`)),
  ...['back', 'close', 'settings', 'achievements', 'handbook', 'shield', 'play'].map(name => `icon-${name}`),
]
export const EDITORIAL_DETAIL_ASSETS: readonly AssetEntry[] = [
  ...EDITORIAL_BUTTON_NAMES.map((name): AssetEntry => ({ key: `editorial-button-${name}`, path: `ui/editorial/buttons/${name}.png`, kind: 'image', placeholder: false })),
  ...['medal-icon', 'book-icon', 'flag-icon', 'clock-icon', 'flask-icon', 'star-icon', 'companions', 'campus-tower', 'campus-strip', 'campus-photo', 'ticket-campus', 'paper-grain'].map((name): AssetEntry => ({ key: `editorial-rich-${name}`, path: `ui/editorial/rich/${name}.${name === 'paper-grain' ? 'jpg' : 'png'}`, kind: 'image', placeholder: false })),
]

export const EDITORIAL_ART = {
  paper: 'ui_editorial_paper',
  dial: 'ui_editorial_dial',
  medal: 'ui_editorial_medal',
  growth: 'ui_editorial_growth',
  campus: 'ui_editorial_campus',
  medalIcon: 'ui_editorial_medal_icon',
  bookIcon: 'ui_editorial_book_icon',
  flagIcon: 'ui_editorial_flag_icon',
  clockIcon: 'ui_editorial_clock_icon',
  flaskIcon: 'ui_editorial_flask_icon',
  starIcon: 'ui_editorial_star_icon',
} as const

export const GENERATED_UI_ART = {
  mainMenuConcept: 'ui_generated_main_menu_concept',
  buttonSheet: 'ui_generated_button_sheet',
  battleOverlayConcept: 'ui_generated_battle_overlay_concept',
  achievementsFlat: 'ui_achievements_flat',
  settingsFlat: 'ui_settings_flat',
  upgradeFlat: 'ui_upgrade_flat',
  codexFlat: 'ui_codex_flat',
  runSetupFlat: 'ui_run_setup_flat',
  flatButtons: 'ui_flat_buttons',
} as const

export const CAMPUS_MENU_ART = {
  map: 'ui_campus_main_menu_map',
  /** Seven cut-out campus-map buttons; positions live in campusMenuModel.ts. */
  buttons: {
    achievements: 'ui_campus_button_achievements',
    upgrade: 'ui_campus_button_upgrade',
    help: 'ui_campus_button_help',
    quit: 'ui_campus_button_quit',
    settings: 'ui_campus_button_settings',
    codex: 'ui_campus_button_codex',
    start: 'ui_campus_button_start',
  },
  /**
   * 出发准备页的角色卡立绘。角色 id 与 `meta/catalog.ts` 的目录一致；
   * 新生用现有待机图集的第一帧；大鹅与小红果使用各自已交付的立绘；
   * 演奏家大鹅复用大鹅立绘。
   */
  characterCards: {
    student: 'player_student_idle_s',
    athlete: GOOSE_ART.portrait,
    scholar: RED_BERRY_ART.portrait,
    performer: GOOSE_ART.performerPortrait,
    yichuan: 'yichuan-card',
  },
} as const

/** 校园场景美术：教室现役资源与走廊/电子屏备用资源统一从清单取用。 */
export const CAMPUS_ART = {
  classroom: {
    chalkboard: 'prop_chalkboard_green',
    desk: 'furniture_classroom_desk',
    chairFolded: 'furniture_lecture_chair_folded',
    chairDown: 'furniture_lecture_chair_down',
  },
  corridor: {
    overview: 'corridor_hallway',
    screenSmall: 'prop_corridor_screen_small',
    screenFull: 'ui_corridor_screen_full',
  },
} as const

/**
 * 玩家持枪图集的**分层底表**。每张原图拆成两份：`_body`（不含手臂与枪的身体）
 * 与 `_arm`（手臂+枪，整体绕肩旋转）。
 *
 * 为什么要有分层：持枪图只有朝右一个方向，枪管永远横着，而子弹朝鼠标飞 ——
 * 贴脸时枪口方向和弹道能差近 90°，玩家看着别扭。分层之后手臂可以跟着鼠标转，
 * 身体的左右两个朝向保持不变。
 *
 * 生成脚本见 `src/test/arenas/D1/tools/split_arm_layers.py`（切分位置是那里的常量），
 * 报告在 `artifacts/arm-split.json`。**改切分位置要重新跑那个脚本。**
 *
 * 帧几何与原图**完全一致**（同尺寸、同帧数、同锚点），所以 `D1_ART` 里
 * 对应的条目直接复制几何即可，见 `d1AssetManifest.ts`。
 */
export const PLAYER_LAYERS = [
  // 步枪 5 把共用同一套身体与手臂 —— 它们的原图逐字节相同，所以只存一份。
  { key: 'player_body_rifle_shoot', group: 'body_rifle_shoot', frameWidth: 96, frameHeight: 80 },
  { key: 'player_body_rifle_run', group: 'body_rifle_run', frameWidth: 96, frameHeight: 80 },
  { key: 'player_arm_rifle_shoot', group: 'arm_rifle_shoot', frameWidth: 96, frameHeight: 80 },
  { key: 'player_arm_rifle_run', group: 'arm_rifle_run', frameWidth: 96, frameHeight: 80 },
  // 枪每把一张；逐帧位置由 combat.json 的 gunMuzzles 推（枪是刚体）。
  { key: 'player_gun_pulse', group: 'gun_pulse', frameWidth: 96, frameHeight: 80 },
  { key: 'player_gun_venom', group: 'gun_venom', frameWidth: 96, frameHeight: 80 },
  { key: 'player_gun_flare', group: 'gun_flare', frameWidth: 96, frameHeight: 80 },
  { key: 'player_gun_rail', group: 'gun_rail', frameWidth: 96, frameHeight: 80 },
  { key: 'player_gun_smg', group: 'gun_smg', frameWidth: 96, frameHeight: 80 },
  // 手枪只有一把武器，没有跨武器复用可言 —— 它的枪没拆，留在手臂层里。
  { key: 'player_body_pencil_shoot', group: 'body_pencil_shoot', frameWidth: 72, frameHeight: 72 },
  { key: 'player_body_pencil_run', group: 'body_pencil_run', frameWidth: 71, frameHeight: 71 },
  { key: 'player_arm_pencil_shoot', group: 'arm_pencil_shoot', frameWidth: 72, frameHeight: 72 },
  { key: 'player_arm_pencil_run', group: 'arm_pencil_run', frameWidth: 71, frameHeight: 71 },
] as const

function playerLayerAssets(): AssetEntry[] {
  return PLAYER_LAYERS.map((l) => ({
    key: l.key,
    path: `sprites/player/${l.key}.png`,
    placeholder: false,
    kind: 'spritesheet' as const,
    frameWidth: l.frameWidth,
    frameHeight: l.frameHeight,
  }))
}

const BASE_ASSETS: readonly AssetEntry[] = [
  ...EDITORIAL_DETAIL_ASSETS,
  { key: EDITORIAL_ART.paper, path: 'ui/editorial/paper.png', kind: 'image', placeholder: false, width: 24, height: 68 },
  { key: EDITORIAL_ART.dial, path: 'ui/editorial/dial.png', kind: 'image', placeholder: false, width: 430, height: 430 },
  { key: EDITORIAL_ART.medal, path: 'ui/editorial/medal.png', kind: 'image', placeholder: false, width: 340, height: 340 },
  { key: EDITORIAL_ART.growth, path: 'ui/editorial/growth.png', kind: 'image', placeholder: false, width: 750, height: 730 },
  { key: EDITORIAL_ART.campus, path: 'ui/editorial/campus.png', kind: 'image', placeholder: false, width: 270, height: 300 },
  { key: EDITORIAL_ART.medalIcon, path: 'ui/editorial/medal-icon.png', kind: 'image', placeholder: false, width: 62, height: 76 },
  { key: EDITORIAL_ART.bookIcon, path: 'ui/editorial/book-icon.png', kind: 'image', placeholder: false, width: 80, height: 68 },
  { key: EDITORIAL_ART.flagIcon, path: 'ui/editorial/flag-icon.png', kind: 'image', placeholder: false, width: 65, height: 78 },
  { key: EDITORIAL_ART.clockIcon, path: 'ui/editorial/clock-icon.png', kind: 'image', placeholder: false, width: 82, height: 82 },
  { key: EDITORIAL_ART.flaskIcon, path: 'ui/editorial/flask-icon.png', kind: 'image', placeholder: false, width: 65, height: 83 },
  { key: EDITORIAL_ART.starIcon, path: 'ui/editorial/star-icon.png', kind: 'image', placeholder: false, width: 76, height: 80 },
  {
    key: SPRAYER_ART.texture,
    path: 'sprites/enemies/enemy_sprayer_idle.png',
    kind: 'spritesheet',
    placeholder: false,
    width: 64,
    height: 64,
    frameWidth: 64,
    frameHeight: 64,
  },
  ...Object.values(LIQUID_SFX).map((key): AssetEntry => ({
    key,
    path: `audio/sfx/enemies/${key}`,
    kind: 'audio',
    placeholder: false,
    codecs: ['ogg', 'mp3'],
  })),
  ...['pencil', 'pulse', 'venom', 'flare', 'rail', 'smg'].flatMap((weapon) =>
    ['up', 'down'].flatMap((direction) =>
      ['run', 'stand'].map((state): AssetEntry => ({
        key: `player_${weapon}_aim_${direction}_${state}`,
        path: `sprites/player/player_${weapon}_aim_${direction}_${state}.png`,
        kind: 'spritesheet',
        placeholder: false,
        frameWidth: 112,
        frameHeight: 96,
      })),
    ),
  ),
  ...['player_student_aim_up', 'player_student_aim_down'].map((key): AssetEntry => ({
    key,
    path: `sprites/player/${key}.png`,
    kind: 'spritesheet',
    placeholder: false,
    frameWidth: 71,
    frameHeight: 71,
    width: 71,
    height: 71,
  })),
  {
    key: GAME_AUDIO.bgm,
    path: 'audio/bgm/bgm_pixel_dungeon_rush',
    kind: 'audio',
    placeholder: false,
    codecs: ['mp3'],
  },
  {
    key: GAME_AUDIO.performer,
    path: 'audio/bgm/bgm_performer_stage_loop_4bar_60bpm',
    kind: 'audio',
    placeholder: false,
    codecs: ['wav'],
  },
  {
    key: GAME_AUDIO.shot,
    path: 'audio/sfx/player/sfx_player_shot',
    kind: 'audio',
    placeholder: false,
    codecs: ['mp3'],
  },
  {
    key: 'enemy_stage2_idle',
    path: 'sprites/enemies/stage2_boss/enemy_stage2_idle.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 128,
    frameWidth: 128,
    frameHeight: 128,
  },
  {
    key: 'enemy_stage2_attack',
    path: 'sprites/enemies/stage2_boss/enemy_stage2_attack.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 128,
    frameWidth: 128,
    frameHeight: 128,
  },

  {
    key: 'game_title',
    path: 'maps/ui_title_bjtu_crest.png',
    placeholder: false,
    kind: 'image',
    width: 1672,
    height: 941,
  },
  {
    key: GENERATED_UI_ART.mainMenuConcept,
    path: 'ui/generated/ui-main-menu-concept.png',
    placeholder: false,
    kind: 'image',
    width: 1024,
    height: 1024,
  },
  {
    key: GENERATED_UI_ART.buttonSheet,
    path: 'ui/generated/ui-button-sheet.png',
    placeholder: false,
    kind: 'image',
    width: 1024,
    height: 1024,
  },
  {
    key: GENERATED_UI_ART.battleOverlayConcept,
    path: 'ui/generated/ui-battle-overlay-concept.png',
    placeholder: false,
    kind: 'image',
    width: 1024,
    height: 1024,
  },
  ...([
    [GENERATED_UI_ART.achievementsFlat, 'ui-achievements-flat.png', 1024, 1024],
    [GENERATED_UI_ART.settingsFlat, 'ui-settings-flat.png', 1672, 941],
    [GENERATED_UI_ART.upgradeFlat, 'ui-upgrade-flat.png', 1024, 1024],
    [GENERATED_UI_ART.codexFlat, 'ui-codex-flat.png', 1024, 1024],
    [GENERATED_UI_ART.runSetupFlat, 'ui-run-setup-flat.png', 1024, 1024],
    [GENERATED_UI_ART.flatButtons, 'ui-flat-buttons.png', 1024, 1024],
  ] as const).map(([key, file, width, height]): AssetEntry => ({
    key,
    path: `ui/generated/${file}`,
    // 升级页底图从未交付，代码里也没有任何地方引用它。若按真实资源加载，
    // 每次启动都会 404（线上日志里出现 24 次）。标成占位后启动期一个字都不下载，
    // 真要接入时把这张图放进目录、把这里改回 false 即可。
    placeholder: key === GENERATED_UI_ART.upgradeFlat,
    kind: 'image',
    width,
    height,
  })),
  {
    key: CAMPUS_MENU_ART.map,
    path: 'ui/campus/ui_campus_main_menu_map.png',
    placeholder: false,
    kind: 'image',
    width: 1459,
    height: 821,
  },
  ...([
    [CAMPUS_MENU_ART.buttons.achievements, 'ui_campus_button_achievements.png', 139, 60],
    [CAMPUS_MENU_ART.buttons.upgrade, 'ui_campus_button_upgrade.png', 155, 165],
    [CAMPUS_MENU_ART.buttons.help, 'ui_campus_button_help.png', 88, 121],
    [CAMPUS_MENU_ART.buttons.quit, 'ui_campus_button_quit.png', 118, 82],
    [CAMPUS_MENU_ART.buttons.settings, 'ui_campus_button_settings.png', 156, 97],
    [CAMPUS_MENU_ART.buttons.codex, 'ui_campus_button_codex.png', 160, 93],
    [CAMPUS_MENU_ART.buttons.start, 'ui_campus_button_start.png', 202, 159],
  ] as const).map(([key, file, width, height]): AssetEntry => ({
    key, path: `ui/campus/${file}`, placeholder: false, kind: 'image', width, height,
  })),
  {
    key: 'level_1_classroom',
    path: 'maps/level_1_classroom.png',
    placeholder: false,
    kind: 'image',
    width: 3840,
    height: 2160,
  },
  {
    key: 'level_2_laboratory',
    path: 'maps/level_2_laboratory.png',
    placeholder: false,
    kind: 'image',
    width: 3840,
    height: 2160,
    defer: true,
  },
  {
    key: 'level_3_classroom',
    path: 'maps/level_3_classroom.png',
    placeholder: false,
    kind: 'image',
    width: 3840,
    height: 2160,
  },
  {
    key: 'corridor_hallway',
    path: 'maps/corridor_hallway.png',
    placeholder: false,
    kind: 'image',
    width: 512,
    height: 288,
  },
  {
    key: 'prop_chalkboard_green',
    path: 'sprites/props/prop_chalkboard_green.png',
    placeholder: false,
    kind: 'image',
    width: 256,
    height: 96,
  },
  {
    key: 'furniture_classroom_desk',
    path: 'sprites/furniture/furniture_classroom_desk.png',
    placeholder: false,
    kind: 'image',
    width: 192,
    height: 96,
  },
  {
    key: 'furniture_lecture_chair_folded',
    path: 'sprites/furniture/furniture_lecture_chair_folded.png',
    placeholder: false,
    kind: 'image',
    width: 96,
    height: 128,
  },
  {
    key: 'furniture_lecture_chair_down',
    path: 'sprites/furniture/furniture_lecture_chair_down.png',
    placeholder: false,
    kind: 'image',
    width: 96,
    height: 128,
  },
  {
    key: 'prop_corridor_screen_small',
    path: 'sprites/props/prop_corridor_screen_small.png',
    placeholder: false,
    kind: 'image',
    width: 192,
    height: 120,
  },
  {
    key: 'ui_corridor_screen_full',
    path: 'ui/campus/ui_corridor_screen_full.png',
    placeholder: false,
    kind: 'image',
    width: 960,
    height: 540,
  },

  {
    key: 'boss_final_poison',
    path: 'sprites/enemies/final_boss/boss_final_poison.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 128,
    frameWidth: 128,
    frameHeight: 128,
  },

  {
    key: 'boss_final_walk',
    path: 'sprites/enemies/final_boss/boss_final_walk.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 128,
    frameWidth: 128,
    frameHeight: 128,
  },
  {
    key: 'boss_final_attack',
    path: 'sprites/enemies/final_boss/boss_final_attack.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 128,
    frameWidth: 128,
    frameHeight: 128,
  },
  {
    key: 'boss_final_idle',
    path: 'sprites/enemies/final_boss/boss_final_idle.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 128,
    frameWidth: 128,
    frameHeight: 128,
  },

  {
    key: 'weapon_venom',
    path: 'sprites/weapons/weapon_venom_reference.png',
    placeholder: false,
    kind: 'image',
    width: 64,
    height: 64,
  },
  {
    key: 'venom_projectile',
    path: 'sprites/weapons/venom_projectile.png',
    placeholder: false,
    kind: 'image',
    width: 32,
    height: 18,
  },
  {
    key: 'player_venom_run_equipped',
    path: 'sprites/player/player_venom_run_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_venom_shoot_equipped',
    path: 'sprites/player/player_venom_shoot_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_venom_hurt_equipped',
    path: 'sprites/player/player_venom_hurt_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'weapon_flare',
    path: 'sprites/weapons/weapon_flare_reference.png',
    placeholder: false,
    kind: 'image',
    width: 64,
    height: 64,
  },
  {
    key: 'flare_projectile',
    path: 'sprites/weapons/flare_projectile.png',
    placeholder: false,
    kind: 'image',
    width: 32,
    height: 18,
  },
  {
    key: 'player_flare_run_equipped',
    path: 'sprites/player/player_flare_run_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_flare_shoot_equipped',
    path: 'sprites/player/player_flare_shoot_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_flare_hurt_equipped',
    path: 'sprites/player/player_flare_hurt_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'weapon_rail',
    path: 'sprites/weapons/weapon_rail_reference.png',
    placeholder: false,
    kind: 'image',
    width: 64,
    height: 64,
  },
  {
    key: 'rail_projectile',
    path: 'sprites/weapons/rail_projectile.png',
    placeholder: false,
    kind: 'image',
    width: 32,
    height: 18,
  },
  {
    key: 'player_rail_run_equipped',
    path: 'sprites/player/player_rail_run_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_rail_shoot_equipped',
    path: 'sprites/player/player_rail_shoot_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_rail_hurt_equipped',
    path: 'sprites/player/player_rail_hurt_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'weapon_smg',
    path: 'sprites/weapons/weapon_smg_reference.png',
    placeholder: false,
    kind: 'image',
    width: 64,
    height: 64,
  },
  {
    key: 'smg_projectile',
    path: 'sprites/weapons/smg_projectile.png',
    placeholder: false,
    kind: 'image',
    width: 32,
    height: 18,
  },
  {
    key: 'player_smg_run_equipped',
    path: 'sprites/player/player_smg_run_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_smg_shoot_equipped',
    path: 'sprites/player/player_smg_shoot_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_smg_hurt_equipped',
    path: 'sprites/player/player_smg_hurt_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_pulse_run_equipped',
    path: 'sprites/player/player_pulse_run_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_pulse_shoot_equipped',
    path: 'sprites/player/player_pulse_shoot_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'player_pulse_hurt_equipped',
    path: 'sprites/player/player_pulse_hurt_equipped.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 80,
    frameWidth: 96,
    frameHeight: 80,
  },
  {
    key: 'weapon_pulse',
    path: 'sprites/weapons/weapon_pulse_reference.png',
    placeholder: false,
    kind: 'image',
    width: 64,
    height: 64,
  },
  {
    key: 'pulse_projectile',
    path: 'sprites/weapons/pulse_projectile.png',
    placeholder: false,
    kind: 'image',
    width: 32,
    height: 18,
  },
  {
    key: 'ui_cursor_arrow_game',
    path: 'ui/campus/ui_campus_cursor_arrow_game.png',
    placeholder: false,
    kind: 'image',
    width: 34,
    height: 44,
  },
  {
    key: 'ui_cursor_hand_game',
    path: 'ui/campus/ui_campus_cursor_hand_game.png',
    placeholder: false,
    kind: 'image',
    width: 36,
    height: 44,
  },
  {
    key: 'chest',
    path: 'sprites/weapons/chest.png',
    placeholder: false,
    kind: 'image',
    width: 64,
    height: 64,
  },
  {
    key: 'weapon_pistol',
    path: 'sprites/weapons/weapon_pistol.png',
    placeholder: false,
    kind: 'image',
    width: 64,
    height: 64,
  },
  {
    key: 'enemy_tank_walk',
    path: 'sprites/enemies/enemy_tank_textbook_walk.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 96,
    frameWidth: 96,
    frameHeight: 96,
  },
  {
    key: 'player_student_hurt',
    path: 'sprites/player/player_student_hurt.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 71,
    height: 71,
    frameWidth: 71,
    frameHeight: 71,
  },
  {
    key: 'ui_campus_bar_pink_empty',
    path: 'ui/campus/ui_campus_bar_pink_empty.png',
    placeholder: false,
    kind: 'image',
    width: 1006,
    height: 85,
  },
  {
    key: 'ui_campus_bar_pink_fill',
    path: 'ui/campus/ui_campus_bar_pink_fill.png',
    placeholder: false,
    kind: 'image',
    width: 1006,
    height: 85,
  },
  {
    key: 'ui_campus_bar_blue_empty',
    path: 'ui/campus/ui_campus_bar_blue_empty.png',
    placeholder: false,
    kind: 'image',
    width: 1008,
    height: 90,
  },
  {
    key: 'ui_campus_bar_blue_fill',
    path: 'ui/campus/ui_campus_bar_blue_fill.png',
    placeholder: false,
    kind: 'image',
    width: 1008,
    height: 90,
  },
  ...([
    {
      key: 'ui_campus_school',
      path: 'ui/campus/ui_campus_school.png',
      placeholder: false,
      kind: 'image',
      width: 316,
      height: 308,
    },
    {
      key: 'ui_campus_backpack',
      path: 'ui/campus/ui_campus_backpack.png',
      placeholder: false,
      kind: 'image',
      width: 281,
      height: 294,
    },
    {
      key: 'ui_campus_book',
      path: 'ui/campus/ui_campus_book.png',
      placeholder: false,
      kind: 'image',
      width: 303,
      height: 294,
    },
    {
      key: 'ui_campus_scroll_map',
      path: 'ui/campus/ui_campus_scroll_map.png',
      placeholder: false,
      kind: 'image',
      width: 309,
      height: 292,
    },
    {
      key: 'ui_campus_characters',
      path: 'ui/campus/ui_campus_characters.png',
      placeholder: false,
      kind: 'image',
      width: 295,
      height: 294,
    },
    {
      key: 'ui_campus_gear',
      path: 'ui/campus/ui_campus_gear.png',
      placeholder: false,
      kind: 'image',
      width: 281,
      height: 279,
    },
    {
      key: 'ui_campus_energy',
      path: 'ui/campus/ui_campus_energy.png',
      placeholder: false,
      kind: 'image',
      width: 143,
      height: 174,
    },
    {
      key: 'ui_campus_gem',
      path: 'ui/campus/ui_campus_gem.png',
      placeholder: false,
      kind: 'image',
      width: 133,
      height: 171,
    },
    {
      key: 'ui_campus_star_badge',
      path: 'ui/campus/ui_campus_star_badge.png',
      placeholder: false,
      kind: 'image',
      width: 159,
      height: 171,
    },
    {
      key: 'ui_campus_shield',
      path: 'ui/campus/ui_campus_shield.png',
      placeholder: false,
      kind: 'image',
      width: 151,
      height: 170,
    },
    {
      key: 'ui_campus_gift',
      path: 'ui/campus/ui_campus_gift.png',
      placeholder: false,
      kind: 'image',
      width: 171,
      height: 173,
    },
    {
      key: 'ui_campus_calendar',
      path: 'ui/campus/ui_campus_calendar.png',
      placeholder: false,
      kind: 'image',
      width: 180,
      height: 168,
    },
    {
      key: 'ui_campus_coin',
      path: 'ui/campus/ui_campus_coin.png',
      placeholder: false,
      kind: 'image',
      width: 158,
      height: 162,
    },
    {
      key: 'ui_campus_trophy',
      path: 'ui/campus/ui_campus_trophy.png',
      placeholder: false,
      kind: 'image',
      width: 193,
      height: 165,
    },
    {
      key: 'ui_campus_heart',
      path: 'ui/campus/ui_campus_heart.png',
      placeholder: false,
      kind: 'image',
      width: 157,
      height: 153,
    },
    {
      key: 'ui_campus_star',
      path: 'ui/campus/ui_campus_star.png',
      placeholder: false,
      kind: 'image',
      width: 192,
      height: 141,
    },
    {
      key: 'ui_campus_button_blue',
      path: 'ui/campus/ui_campus_button_blue.png',
      placeholder: false,
      kind: 'image',
      width: 420,
      height: 148,
    },
    {
      key: 'ui_campus_button_purple',
      path: 'ui/campus/ui_campus_button_purple.png',
      placeholder: false,
      kind: 'image',
      width: 157,
      height: 160,
    },
    {
      key: 'ui_campus_button_purple_alt',
      path: 'ui/campus/ui_campus_button_purple_alt.png',
      placeholder: false,
      kind: 'image',
      width: 415,
      height: 146,
    },
    {
      key: 'ui_campus_button_dark',
      path: 'ui/campus/ui_campus_button_dark.png',
      placeholder: false,
      kind: 'image',
      width: 424,
      height: 143,
    },
    {
      key: 'ui_campus_panel_small',
      path: 'ui/campus/ui_campus_panel_small.png',
      placeholder: false,
      kind: 'image',
      width: 418,
      height: 142,
    },
    {
      key: 'ui_campus_icon_shop',
      path: 'ui/campus/ui_campus_icon_shop.png',
      placeholder: false,
      kind: 'image',
      width: 225,
      height: 222,
    },
    {
      key: SHOP_ITEM_ART.healthPotion,
      path: 'ui/shop/ui_shop_health_potion_base.png',
      placeholder: false,
      kind: 'image',
      width: 32,
      height: 32,
    },
    {
      key: SHOP_ITEM_ART.energyPotion,
      path: 'ui/shop/ui_shop_energy_potion_base.png',
      placeholder: false,
      kind: 'image',
      width: 32,
      height: 32,
    },
    {
      key: SHOP_MERCHANT_ART,
      path: 'ui/shop/ui_shop_merchant.png',
      placeholder: false,
      kind: 'image',
      width: 196,
      height: 226,
    },
    {
      key: 'ui_campus_icon_map',
      path: 'ui/campus/ui_campus_icon_map.png',
      placeholder: false,
      kind: 'image',
      width: 220,
      height: 222,
    },
    {
      key: 'ui_campus_icon_book',
      path: 'ui/campus/ui_campus_icon_book.png',
      placeholder: false,
      kind: 'image',
      width: 223,
      height: 219,
    },
    {
      key: 'ui_campus_icon_lock',
      path: 'ui/campus/ui_campus_icon_lock.png',
      placeholder: false,
      kind: 'image',
      width: 222,
      height: 220,
    },
    {
      key: 'ui_campus_icon_group',
      path: 'ui/campus/ui_campus_icon_group.png',
      placeholder: false,
      kind: 'image',
      width: 225,
      height: 221,
    },
    {
      key: 'ui_campus_icon_crosshair',
      path: 'ui/campus/ui_campus_icon_crosshair.png',
      placeholder: false,
      kind: 'image',
      width: 224,
      height: 220,
    },
    {
      key: 'ui_campus_icon_sword',
      path: 'ui/campus/ui_campus_icon_sword.png',
      placeholder: false,
      kind: 'image',
      width: 225,
      height: 219,
    },
    {
      key: 'ui_campus_icon_shield',
      path: 'ui/campus/ui_campus_icon_shield.png',
      placeholder: false,
      kind: 'image',
      width: 221,
      height: 220,
    },
    {
      key: 'ui_campus_map_round',
      path: 'ui/campus/ui_campus_map_round.png',
      placeholder: false,
      kind: 'image',
      width: 411,
      height: 402,
    },
    {
      key: 'ui_campus_bar_blue',
      path: 'ui/campus/ui_campus_bar_blue.png',
      placeholder: false,
      kind: 'image',
      width: 1008,
      height: 90,
    },
    {
      key: 'ui_campus_cursor',
      path: 'ui/campus/ui_campus_cursor.png',
      placeholder: false,
      kind: 'image',
      width: 117,
      height: 119,
    },
    {
      key: 'ui_campus_hand',
      path: 'ui/campus/ui_campus_hand.png',
      placeholder: false,
      kind: 'image',
      width: 117,
      height: 120,
    },
    {
      key: 'ui_campus_move_cross',
      path: 'ui/campus/ui_campus_move_cross.png',
      placeholder: false,
      kind: 'image',
      width: 119,
      height: 119,
    },
    {
      key: 'ui_campus_bar_pink',
      path: 'ui/campus/ui_campus_bar_pink.png',
      placeholder: false,
      kind: 'image',
      width: 1006,
      height: 85,
    },
    {
      key: 'ui_campus_bar_segments',
      path: 'ui/campus/ui_campus_bar_segments.png',
      placeholder: false,
      kind: 'image',
      width: 251,
      height: 96,
    },
    {
      key: 'ui_campus_frame_corner_tl',
      path: 'ui/campus/ui_campus_frame_corner_tl.png',
      placeholder: false,
      kind: 'image',
      width: 91,
      height: 94,
    },
    {
      key: 'ui_campus_bar_purple',
      path: 'ui/campus/ui_campus_bar_purple.png',
      placeholder: false,
      kind: 'image',
      width: 1007,
      height: 85,
    },
    {
      key: 'ui_campus_panel_reward',
      path: 'ui/campus/ui_campus_panel_reward.png',
      placeholder: false,
      kind: 'image',
      width: 494,
      height: 302,
    },
    {
      key: 'ui_campus_panel_notice',
      path: 'ui/campus/ui_campus_panel_notice.png',
      placeholder: false,
      kind: 'image',
      width: 831,
      height: 327,
    },
    {
      key: 'ui_campus_panel_message',
      path: 'ui/campus/ui_campus_panel_message.png',
      placeholder: false,
      kind: 'image',
      width: 552,
      height: 186,
    },
    {
      key: 'ui_campus_bar_short',
      path: 'ui/campus/ui_campus_bar_short.png',
      placeholder: false,
      kind: 'image',
      width: 387,
      height: 120,
    },
    {
      key: 'ui_campus_corner_tl',
      path: 'ui/campus/ui_campus_corner_tl.png',
      placeholder: false,
      kind: 'image',
      width: 72,
      height: 73,
    },
    {
      key: 'ui_campus_corner_tr',
      path: 'ui/campus/ui_campus_corner_tr.png',
      placeholder: false,
      kind: 'image',
      width: 70,
      height: 71,
    },
    {
      key: 'ui_campus_skill_orb_purple',
      path: 'ui/campus/ui_campus_skill_orb_purple.png',
      placeholder: false,
      kind: 'image',
      width: 195,
      height: 184,
    },
    {
      key: 'ui_campus_skill_orb_blue',
      path: 'ui/campus/ui_campus_skill_orb_blue.png',
      placeholder: false,
      kind: 'image',
      width: 190,
      height: 183,
    },
    {
      key: 'ui_campus_skill_orb_white',
      path: 'ui/campus/ui_campus_skill_orb_white.png',
      placeholder: false,
      kind: 'image',
      width: 188,
      height: 183,
    },
    {
      key: 'ui_campus_skill_orb_speed',
      path: 'ui/campus/ui_campus_skill_orb_speed.png',
      placeholder: false,
      kind: 'image',
      width: 189,
      height: 183,
    },
    {
      key: 'ui_campus_cursor_diamond',
      path: 'ui/campus/ui_campus_cursor_diamond.png',
      placeholder: false,
      kind: 'image',
      width: 145,
      height: 142,
    },
    {
      key: 'ui_campus_cursor_arrow',
      path: 'ui/campus/ui_campus_cursor_arrow.png',
      placeholder: false,
      kind: 'image',
      width: 106,
      height: 137,
    },
    {
      key: 'ui_campus_cursor_hand',
      path: 'ui/campus/ui_campus_cursor_hand.png',
      placeholder: false,
      kind: 'image',
      width: 98,
      height: 121,
    },
    {
      key: 'ui_campus_button_purple_long',
      path: 'ui/campus/ui_campus_button_purple_long.png',
      placeholder: false,
      kind: 'image',
      width: 388,
      height: 120,
    },
    {
      key: 'ui_campus_corner_bl',
      path: 'ui/campus/ui_campus_corner_bl.png',
      placeholder: false,
      kind: 'image',
      width: 71,
      height: 72,
    },
    {
      key: 'ui_campus_corner_br',
      path: 'ui/campus/ui_campus_corner_br.png',
      placeholder: false,
      kind: 'image',
      width: 71,
      height: 72,
    },
  ] as const),
  ...([
    {
      key: 'player_student_sword',
      path: 'sprites/player/player_student_sword.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 76,
      height: 76,
      frameWidth: 76,
      frameHeight: 76,
    },
    {
      key: 'player_student_shoot',
      path: 'sprites/player/player_student_shoot.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 72,
      height: 72,
      frameWidth: 72,
      frameHeight: 72,
    },
    {
      key: 'player_student_idle_overview',
      path: 'sprites/player/player_student_idle_overview.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 192,
      height: 192,
      frameWidth: 192,
      frameHeight: 192,
    },
    {
      key: 'player_student_idle_nw',
      path: 'sprites/player/player_student_idle_nw.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_idle_n',
      path: 'sprites/player/player_student_idle_n.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_idle_ne',
      path: 'sprites/player/player_student_idle_ne.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_idle_e',
      path: 'sprites/player/player_student_idle_e.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_idle_w',
      path: 'sprites/player/player_student_idle_w.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_idle_sw',
      path: 'sprites/player/player_student_idle_sw.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_idle_s',
      path: 'sprites/player/player_student_idle_s.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_idle_se',
      path: 'sprites/player/player_student_idle_se.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
    {
      key: 'player_student_run_gun',
      path: 'sprites/player/player_student_run_gun_clean.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 71,
      height: 71,
      frameWidth: 71,
      frameHeight: 71,
    },
    {
      key: 'ui_campus_pixel_board',
      path: 'ui/d1/ui_campus_pixel_board.png',
      placeholder: false,
      kind: 'image',
      width: 2048,
      height: 2048,
      defer: true,
    },
    {
      key: 'ui_campus_fantasy_board',
      path: 'ui/d1/ui_campus_fantasy_board.png',
      placeholder: false,
      kind: 'image',
      width: 2048,
      height: 2048,
      defer: true,
    },
    {
      key: 'player_student_run',
      path: 'sprites/player/player_student_run.png',
      placeholder: false,
      kind: 'spritesheet',
      width: 64,
      height: 64,
      frameWidth: 64,
      frameHeight: 64,
    },
  ] as const),
  // ---- 敌人：纸团三代。64×64，4 列 8 行；0–7 待机，8–31 展开分裂 / 淡出 ----
  {
    key: 'enemy_splitter_t1_idle',
    path: 'sprites/enemies/enemy_splitter_paper.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 64,
    height: 64,
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: 'enemy_splitter_t2_idle',
    path: 'sprites/enemies/enemy_splitter_paper.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 64,
    height: 64,
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: 'enemy_splitter_t3_idle',
    path: 'sprites/enemies/enemy_splitter_paper.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 64,
    height: 64,
    frameWidth: 64,
    frameHeight: 64,
  },

  // ---- 敌人：厚课本（保留 tank 逻辑身份与 key）----
  {
    key: 'enemy_tank_idle',
    path: 'sprites/enemies/enemy_tank_textbook_attack.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 96,
    height: 96,
    frameWidth: 96,
    frameHeight: 96,
  },

  // ---- 敌人：缠抱怪（抓取型）----
  //
  // 笔记本电脑动作图集：逻辑仍沿用 grabber key，表现层按抓取状态选择帧。
  // 图集不画玩家，扑向 / 吸附 / QTE 受击的反馈由代码特效叠加。
  {
    key: 'enemy_grabber_idle',
    path: 'sprites/enemies/enemy_grabber_laptop.png',
    placeholder: false,
    kind: 'spritesheet',
    width: 512,
    height: 64,
    frameWidth: 64,
    frameHeight: 64,
  },

  // ---- 玩家与抛射物（占位期测试场要用，正式资源归 D1 / D4）----
  {
    key: 'player_idle',
    path: 'sprites/player/player_idle.png',
    placeholder: true,
    kind: 'image',
    width: 24,
    height: 24,
  },
  {
    key: 'bullet_default',
    path: 'sprites/projectiles/bullet_default.png',
    placeholder: true,
    kind: 'image',
    width: 8,
    height: 8,
  },

  // ---- 特效 ----
  {
    key: 'fx_spark',
    path: 'sprites/fx/fx_spark.png',
    placeholder: true,
    kind: 'image',
    width: 8,
    height: 8,
  },

  // ---- 音效。path 是不含扩展名的基名，codecs 按优先级排列 ----
  audio('sfx_enemy_splitter_hit', 'audio/sfx/enemies/sfx_enemy_splitter_hit'),
  audio('sfx_enemy_splitter_pop', 'audio/sfx/enemies/sfx_enemy_splitter_pop'),
  audio('sfx_enemy_tank_hit', 'audio/sfx/enemies/sfx_enemy_tank_hit'),
  audio('sfx_enemy_tank_grind', 'audio/sfx/enemies/sfx_enemy_tank_grind'),
  audio('sfx_enemy_tank_windup', 'audio/sfx/enemies/sfx_enemy_tank_windup'),
  audio('sfx_enemy_tank_slam', 'audio/sfx/enemies/sfx_enemy_tank_slam'),
  audio('sfx_enemy_tank_stagger', 'audio/sfx/enemies/sfx_enemy_tank_stagger'),
  audio('sfx_enemy_tank_death', 'audio/sfx/enemies/sfx_enemy_tank_death'),
  audio('sfx_enemy_grabber_qte_hit', 'audio/sfx/enemies/sfx_enemy_grabber_qte_hit', false),
  audio('sfx_enemy_grabber_pounce', 'audio/sfx/enemies/sfx_enemy_grabber_pounce', false),
  audio('sfx_enemy_grabber_latch', 'audio/sfx/enemies/sfx_enemy_grabber_latch', false),
  audio('sfx_enemy_grabber_emp', 'audio/sfx/enemies/sfx_enemy_grabber_emp', false),
  audio('sfx_enemy_grabber_land', 'audio/sfx/enemies/sfx_enemy_grabber_land', false),
  audio('sfx_kill_flourish', 'audio/sfx/ui/sfx_kill_flourish'),
  // 第七层奶龙的技能语音：源文件是 mp3，只交付 mp3 候选。
  ...NAILONG_SKILL_AUDIO.map((key): AssetEntry => ({
    key,
    path: `audio/sfx/boss/${key}`,
    kind: 'audio',
    placeholder: false,
    codecs: ['mp3'],
  })),
  ...characterVoiceAssets(),

  // ---- 玩家分层：身体层 / 手臂+枪层（由 PLAYER_LAYER_BASES 展开，见上）----
  ...Object.values(REWARD_ART).map((key): AssetEntry => ({
    key, path: 'ui/rewards/' + key + '.png', placeholder: false, kind: 'image',
  })),
  ...Object.values(ARCHIVE_ART).map((key): AssetEntry => ({
    key, path: 'ui/codex/' + key + '.png', placeholder: false, kind: 'image',
  })),
  ...playerLayerAssets(),
  ...gooseAssets(),
  { key: 'yichuan-movement', path: 'yichuan/movement-v7-atlas.png', kind: 'spritesheet', frameWidth: 96, frameHeight: 96, placeholder: false },
  { key: 'yichuan-stone-attacks', path: 'yichuan/stone-steady-v7-atlas.png', kind: 'spritesheet', frameWidth: 96, frameHeight: 96, placeholder: false },
  { key: 'yichuan-gun', path: 'yichuan/armed-body-atlas.png', kind: 'spritesheet', frameWidth: 96, frameHeight: 96, placeholder: false },
  { key: 'yichuan-explosions', path: 'yichuan/explosion-atlas.png', kind: 'spritesheet', frameWidth: 160, frameHeight: 256, placeholder: false },
  { key: 'go_stone', path: 'yichuan/stone.png', kind: 'image', placeholder: false },
  { key: 'yichuan-card', path: 'yichuan/card.png', kind: 'image', placeholder: false },
  { key: 'yichuan-poses', path: 'yichuan/poses-atlas.png', kind: 'spritesheet', frameWidth: 96, frameHeight: 96, placeholder: false },
  ...dreamAssets(),
  ...campusPixelAssets(),
]

/** Apply the outfit in the asset manifest, leaving animation keys and timing untouched. */
const studentSkinPaths = new Set(STUDENT_SKIN_SOURCES.map((name) => 'sprites/player/' + name + '.png'))
export const ASSETS: readonly AssetEntry[] = BASE_ASSETS.map((asset) =>
  studentSkinPaths.has(asset.path)
    ? { ...asset, path: asset.path.replace('sprites/player/', 'sprites/player/skins/bjtu/') }
    : asset,
)

function audio(key: string, path: string, placeholder = true): AssetEntry {
  return { key, path, placeholder, kind: 'audio', codecs: ['ogg', 'mp3'] }
}

/**
 * 动画表 —— **占位期不加载也不注册**。
 *
 * 为什么要单独一张表：清单如果只有 `kind: 'image' | 'audio'`，美术交付序列帧时
 * 只改 `placeholder` 是**不生效**的 —— 还得改加载代码（帧尺寸）并新增 `anims.create`。
 * 那就等于「美术丢文件即生效」这句承诺只在单帧资源上成立。
 *
 * 有了这张表，美术交付图集时只需把 `kind` 改成 `'spritesheet'`、填 `frameWidth/frameHeight`，
 * 再加一条动画条目，**加载与注册代码一行不改**。
 */
export interface AnimDef {
  animKey: string
  /** 指向 `ASSETS` 里的 key，且那条必须是 `kind: 'spritesheet'` */
  textureKey: string
  /** 帧序号（`spritesheet` 的第几格） */
  frames: readonly number[]
  /** 每秒播放帧数 */
  frameRate: number
  /** -1 = 无限循环 */
  repeat: number
  yoyo?: boolean
}

export const GOOSE_ANIMS: readonly AnimDef[] = [
  ...Object.values(GOOSE_ART.directions).map((d) => d.body), GOOSE_ART.neck.texture,
].flatMap((textureKey) => Object.entries(GOOSE_ART.states).map(([state, a]) => ({
  animKey: `${textureKey}_${state}`, textureKey,
  frames: Array.from({ length: a.count }, (_, i) => a.start + i),
  frameRate: a.frameRate, repeat: a.loop ? -1 : 0,
})))

export const PAPER_DEATH_ANIMS: readonly AnimDef[] = [
  {
    animKey: 'enemy_splitter_unfold_two',
    textureKey: 'enemy_splitter_t1_idle',
    frames: [8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 24,
    repeat: 0,
  },
  {
    animKey: 'enemy_splitter_unfold_four',
    textureKey: 'enemy_splitter_t1_idle',
    frames: [16, 17, 18, 19, 20, 21, 22, 23],
    frameRate: 24,
    repeat: 0,
  },
  {
    animKey: 'enemy_splitter_unfold_fade',
    textureKey: 'enemy_splitter_t1_idle',
    frames: [24, 25, 26, 27, 28, 29, 30, 31],
    frameRate: 24,
    repeat: 0,
  },
]

export const ANIMS: readonly AnimDef[] = [
  {
    animKey: NAILONG_ART.laughAnim,
    textureKey: NAILONG_ART.laugh,
    frames: Array.from({ length: NAILONG_ART.laughFrames }, (_, i) => i),
    frameRate: NAILONG_ART.laughFrameRate,
    repeat: -1,
  },
  ...Object.entries(RED_BERRY_ART.states).map(([state, a]): AnimDef => ({
    animKey: `${RED_BERRY_ART.texture}_${state}`, textureKey: RED_BERRY_ART.texture,
    frames: Array.from({ length: a.count }, (_, i) => a.start + i), frameRate: a.frameRate,
    repeat: a.loop ? -1 : 0,
  })),
  ...Object.entries(MUSCOVY_ART.directions).flatMap(([direction, offset]) =>
    Object.entries(MUSCOVY_ART.states).map(([state, a]): AnimDef => ({
      animKey: `${MUSCOVY_ART.texture}_${direction}_${state}`, textureKey: MUSCOVY_ART.texture,
      frames: Array.from({ length: a.count }, (_, i) => offset + a.start + i), frameRate: a.frameRate,
      repeat: a.loop ? -1 : 0,
    }))),
  ...Object.entries(NIGHTMARE_CAT_ART.states).map(([state, a]): AnimDef => ({
    animKey: `${NIGHTMARE_CAT_ART.texture}_${state}`, textureKey: NIGHTMARE_CAT_ART.texture,
    frames: Array.from({ length: a.count }, (_, i) => a.start + i), frameRate: a.frameRate,
    repeat: a.loop ? -1 : 0,
  })),
  ...[NIGHTMARE_CAT_ART.vortex, NIGHTMARE_CAT_ART.void].map((textureKey): AnimDef => ({
    animKey: `${textureKey}_loop`, textureKey,
    frames: Array.from({ length: NIGHTMARE_CAT_ART.fxFrameCount }, (_, i) => i),
    frameRate: NIGHTMARE_CAT_ART.fxFrameRate, repeat: -1,
  })),
  ...Object.entries(BOSS_FIRST_ART.states).map(([state, a]): AnimDef => ({
    animKey: `${BOSS_FIRST_ART.texture}_${state}`, textureKey: BOSS_FIRST_ART.texture,
    frames: Array.from({ length: a.count }, (_, i) => a.start + i), frameRate: a.frameRate,
    repeat: a.loop ? -1 : 0,
  })),
  ...Object.values(BOSS_ROSTER_ART).flatMap((art): AnimDef[] => [
    {
      animKey: `${art.idle}_loop`, textureKey: art.idle,
      frames: Array.from({ length: art.idleFrames }, (_, i) => i),
      frameRate: art.idleFrameRate, repeat: -1,
    },
    {
      animKey: `${art.skill}_cast`, textureKey: art.skill,
      frames: Array.from({ length: art.skillFrames }, (_, i) => i),
      frameRate: art.skillFrameRate, repeat: 0,
    },
  ]),
  {
    animKey: 'enemy_sprayer_idle_loop',
    textureKey: SPRAYER_ART.texture,
    frames: [0, 1, 2, 3],
    frameRate: 6,
    repeat: -1,
  },
  ...GOOSE_ANIMS,
  ...PAPER_DEATH_ANIMS,
  {
    animKey: 'enemy_grabber_idle_loop',
    textureKey: 'enemy_grabber_idle',
    frames: [0, 1, 2],
    frameRate: 5,
    repeat: -1,
  },
  {
    animKey: 'enemy_grabber_action_frames',
    textureKey: 'enemy_grabber_idle',
    frames: [3, 4, 5, 6, 7],
    frameRate: 10,
    repeat: 0,
  },
  {
    animKey: 'enemy_stage2_idle_anim',
    textureKey: 'enemy_stage2_idle',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'enemy_stage2_attack_anim',
    textureKey: 'enemy_stage2_attack',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: 0,
  },

  {
    animKey: 'boss_final_poison_loop',
    textureKey: 'boss_final_poison',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: 0,
  },
  {
    animKey: 'boss_final_walk_loop',
    textureKey: 'boss_final_walk',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'boss_final_attack_loop',
    textureKey: 'boss_final_attack',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'boss_final_idle_loop',
    textureKey: 'boss_final_idle',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },

  {
    animKey: 'player_venom_run_equipped_anim',
    textureKey: 'player_venom_run_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_venom_shoot_equipped_anim',
    textureKey: 'player_venom_shoot_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_venom_hurt_equipped_anim',
    textureKey: 'player_venom_hurt_equipped',
    frames: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 30,
    repeat: 0,
  },
  {
    animKey: 'player_flare_run_equipped_anim',
    textureKey: 'player_flare_run_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_flare_shoot_equipped_anim',
    textureKey: 'player_flare_shoot_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_flare_hurt_equipped_anim',
    textureKey: 'player_flare_hurt_equipped',
    frames: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 30,
    repeat: 0,
  },
  {
    animKey: 'player_rail_run_equipped_anim',
    textureKey: 'player_rail_run_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_rail_shoot_equipped_anim',
    textureKey: 'player_rail_shoot_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_rail_hurt_equipped_anim',
    textureKey: 'player_rail_hurt_equipped',
    frames: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 30,
    repeat: 0,
  },
  {
    animKey: 'player_smg_run_equipped_anim',
    textureKey: 'player_smg_run_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_smg_shoot_equipped_anim',
    textureKey: 'player_smg_shoot_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_smg_hurt_equipped_anim',
    textureKey: 'player_smg_hurt_equipped',
    frames: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 30,
    repeat: 0,
  },
  {
    animKey: 'player_pulse_run_equipped_anim',
    textureKey: 'player_pulse_run_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_pulse_shoot_equipped_anim',
    textureKey: 'player_pulse_shoot_equipped',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_pulse_hurt_equipped_anim',
    textureKey: 'player_pulse_hurt_equipped',
    frames: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 30,
    repeat: 0,
  },
  {
    animKey: 'enemy_tank_walk_loop',
    textureKey: 'enemy_tank_walk',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 16,
    repeat: -1,
  },
  {
    animKey: 'player_student_hurt_once',
    textureKey: 'player_student_hurt',
    frames: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 30,
    repeat: 0,
  },
  {
    animKey: 'enemy_splitter_t1_idle_loop',
    textureKey: 'enemy_splitter_t1_idle',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    frameRate: 12,
    repeat: -1,
  },
  {
    animKey: 'enemy_splitter_t2_idle_loop',
    textureKey: 'enemy_splitter_t2_idle',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    frameRate: 12,
    repeat: -1,
  },
  {
    animKey: 'enemy_splitter_t3_idle_loop',
    textureKey: 'enemy_splitter_t3_idle',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    frameRate: 12,
    repeat: -1,
  },
  {
    animKey: 'enemy_tank_idle_loop',
    textureKey: 'enemy_tank_idle',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_sword_export',
    textureKey: 'player_student_sword',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_shoot_export',
    textureKey: 'player_student_shoot',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_overview_export',
    textureKey: 'player_student_idle_overview',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_nw_export',
    textureKey: 'player_student_idle_nw',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_n_export',
    textureKey: 'player_student_idle_n',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_ne_export',
    textureKey: 'player_student_idle_ne',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_e_export',
    textureKey: 'player_student_idle_e',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_w_export',
    textureKey: 'player_student_idle_w',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_sw_export',
    textureKey: 'player_student_idle_sw',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_s_export',
    textureKey: 'player_student_idle_s',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_idle_se_export',
    textureKey: 'player_student_idle_se',
    frames: [0],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_run_gun_export',
    textureKey: 'player_student_run_gun',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    frameRate: 8,
    repeat: -1,
  },
  {
    animKey: 'player_student_run_export',
    textureKey: 'player_student_run',
    frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    frameRate: 8,
    repeat: -1,
  },
]

export const PLACEHOLDER_SUFFIX = '__placeholder'
/** 真资源加载失败时的统一兜底，一眼能看出「这里缺东西」 */
export const PLACEHOLDER_MISSING_KEY = '__placeholder_missing'

const byKey = new Map<string, AssetEntry>(ASSETS.map((a) => [a.key, a]))

/** 某个 key 在清单里的定义。 */
export function findAsset(key: string): AssetEntry | undefined {
  return byKey.get(key)
}

/** 清单里所有合法的 key。契约测试拿它校验配置表。 */
export function assetKeys(): readonly string[] {
  return ASSETS.map((a) => a.key)
}

/**
 * 把一个**逻辑 key** 解析成当前**实际该用的 texture key**。
 *
 * 游戏代码永远调它，永远不直接写 texture key。
 * 占位期返回 `${key}__placeholder`；真资源到位（`placeholder: false`）后返回 `key` 本身。
 */
export function resolveTextureKey(key: string): string {
  const entry = byKey.get(key)
  if (!entry) return PLACEHOLDER_MISSING_KEY
  if (entry.kind === 'audio') return key
  return entry.placeholder ? key + PLACEHOLDER_SUFFIX : key
}

/** 音效文件的实际 URL（按 codecs 顺序给候选，浏览器挑第一个能播的）。 */
/**
 * 给 public 下的固定文件名资源加版本查询串。
 *
 * JS/CSS 由 Vite 自动带哈希，但 `public/assets/` 的图片/音频文件名不变；
 * 只有 URL 带本次构建版本，才能安全地把它们也设成一年 immutable。
 * 测试/dev 不加查询串，保持资源路径可读、可被 node 测试直接打开。
 */
function versionedAssetUrl(url: string): string {
  if (!import.meta.env.PROD || typeof __ASSET_VERSION__ !== 'string') return url
  return `${url}?v=${encodeURIComponent(__ASSET_VERSION__)}`
}

/** 音效文件的实际 URL（按 codecs 顺序给候选，浏览器挑第一个能播的）。 */
export function audioUrls(entry: AssetEntry): string[] {
  const codecs = entry.codecs ?? ['ogg', 'mp3']
  return codecs.map((c) => versionedAssetUrl(`assets/${entry.path}.${c}`))
}

/** 图片文件的实际 URL。 */
export function imageUrl(entry: AssetEntry): string {
  return versionedAssetUrl(`assets/${entry.path}`)
}






