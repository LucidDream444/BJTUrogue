/** 战斗中的首次遭遇提示和图鉴；战斗暂停、键盘入口均由宿主统一管理。 */
import Phaser from 'phaser'
import { isMobileLike } from '@/core/mobileShell'
import type { ConfigBundle, Difficulty } from '@/core/config'
import type { GameEvents } from '@/core/events'
import { DIFFICULTY_LABELS } from '../catalog'
import type { ProfileStore } from '../profile/ProfileStore'
import { ArchiveUI } from '../ui/ArchiveUI'
import { Button } from '../ui/Button'
import type { OverlaySink } from '../ui/overlayFrame'
import { OverlayLayer, uiViewport } from '../ui/overlayLayer'
import { SaveStatusBanner } from '../ui/SaveStatusBanner'
import { THEME, fontPx } from '../ui/theme'
import { CodexPanel } from './CodexPanel'
import { codexBossSkillConfig } from './bossCodexNotes'
import { buildCodexEntries, codexEncounterConfig, type CodexEntry } from './codexCatalog'
import { EnemyEncounterQueue, type EnemyEncounter } from './enemyEncounterQueue'

export interface EncounterCodexHost {
  /** 同时暂停游戏逻辑、物理和战斗输入。 */
  pause(): void
  resume(): void
  /** 战斗进行中且无其他弹层时才允许提示和打开。 */
  canOpen(): boolean
}

export interface EncounterCodexOverlayOptions {
  scene: Phaser.Scene
  bus: {
    on(
      event: 'entity_encountered',
      handler: (event: GameEvents['entity_encountered']) => void,
    ): () => void
  }
  store: ProfileStore
  bundle: ConfigBundle
  difficulty: Difficulty
  host: EncounterCodexHost
}

export class EncounterCodexOverlay {
  private readonly scene: Phaser.Scene
  private readonly store: ProfileStore
  private readonly host: EncounterCodexHost
  private readonly difficulty: Difficulty
  private readonly entries: readonly CodexEntry[]
  private readonly queue: EnemyEncounterQueue
  private readonly promptLayer: OverlayLayer
  private readonly prompt: Phaser.GameObjects.Container
  private readonly promptPanel: Phaser.GameObjects.Rectangle
  private readonly promptMessage: Phaser.GameObjects.Text
  private readonly promptHint: Phaser.GameObjects.Text
  private readonly onPreUpdate: () => void
  private readonly onResize: () => void
  private readonly unsubscribeEncounter: () => void
  private readonly unsubscribeStore: () => void

  private opened = false
  private selectedId: string | undefined
  private panel: CodexPanel | null = null
  private modalLayer: OverlayLayer | null = null
  private objects: Phaser.GameObjects.GameObject[] = []
  private buttons: Button[] = []
  private parts: Phaser.GameObjects.GameObject[] = []
  private saveBanner: SaveStatusBanner | null = null
  private promptSignature = ''
  private dismissedPrompt: string | null = null
  private promptDismissTimer: Phaser.Time.TimerEvent | null = null
  private promptFade: Phaser.Tweens.Tween | null = null

  constructor(options: EncounterCodexOverlayOptions) {
    this.scene = options.scene
    this.store = options.store
    this.host = options.host
    this.difficulty = options.difficulty
    this.entries = buildCodexEntries(
      options.bundle, options.difficulty, codexEncounterConfig(this.scene.cache.json.get('combat.json')),
      codexBossSkillConfig(this.scene.cache.json.get('boss-skills.json')),
    )
    this.queue = new EnemyEncounterQueue(this.store.profile.encounteredEnemyKinds)

    this.promptLayer = new OverlayLayer(this.scene)
    this.prompt = this.scene.add.container(0, 0).setVisible(false)
    this.promptPanel = this.scene.add
      .rectangle(0, 0, 220, 86, THEME.color.panel, 0.98)
      .setOrigin(0)
      .setStrokeStyle(2, THEME.color.accent)
    this.promptMessage = this.promptText(14, 12, '', 15, THEME.text.body)
    this.promptHint = this.promptText(
      14,
      52,
      isMobileLike() ? '点此查看' : '按 tab 查看',
      13,
      THEME.text.accent,
    )
    this.prompt.add([this.promptPanel, this.promptMessage, this.promptHint])
    this.promptLayer.attach([this.prompt])

    this.unsubscribeEncounter = options.bus.on('entity_encountered', (event) => {
      const encounter = this.queue.discover(event)
      if (!encounter) return
      this.store.recordEnemyEncounter(encounter.kind)
      this.refreshPrompt()
    })
    this.unsubscribeStore = this.store.subscribe(() => this.saveBanner?.refresh())
    this.onPreUpdate = () => this.refreshPrompt()
    this.onResize = () => {
      this.layoutPrompt()
      if (this.opened) this.rebuildModal()
    }
    this.scene.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.onPreUpdate)
    this.scene.scale.on(Phaser.Scale.Events.RESIZE, this.onResize)
    this.layoutPrompt()
  }

  get isOpen(): boolean {
    return this.opened
  }

  get hasPending(): boolean {
    return this.queue.next !== null
  }

  /** 测试场专用入口：不推进永久已读记录，只把真实提示重新放回队列。 */
  preview(encounter: EnemyEncounter): boolean {
    if (this.opened) this.handleEscape()
    this.dismissedPrompt = null
    this.promptSignature = ''
    this.queue.preview(encounter)
    this.refreshPrompt()
    return this.queue.next?.entryId === encounter.entryId
  }

  /** 宿主只在唯一的 Tab 入口调用，并过滤 KeyboardEvent.repeat。 */
  handleTab(): boolean {
    if (this.opened) return this.handleEscape()
    if (!this.host.canOpen()) return false
    const encounter = this.queue.openNext()
    if (!encounter) return false
    this.selectedId = encounter.entryId
    this.opened = true
    this.hidePrompt()
    this.host.pause()
    this.modalLayer ??= new OverlayLayer(this.scene)
    this.rebuildModal()
    return true
  }

  handleEscape(): boolean {
    if (!this.opened) return false
    this.opened = false
    this.queue.close()
    this.clearModal()
    this.host.resume()
    this.refreshPrompt()
    return true
  }

  handleMoveSelection(delta: number): void {
    if (this.opened) this.panel?.moveSelection(delta)
  }

  /** 场景销毁时仅退订和清理，绝不恢复已经被引擎销毁的物理世界。 */
  destroy(): void {
    this.unsubscribeEncounter()
    this.unsubscribeStore()
    this.scene.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.onPreUpdate)
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.onResize)
    this.clearModal()
    this.cancelPromptMotion()
    this.modalLayer?.destroy()
    this.modalLayer = null
    this.promptLayer.destroy()
    this.opened = false
  }

  private promptText(x: number, y: number, value: string, size: number, color: string): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, value, {
      fontFamily: THEME.font.family,
      fontSize: fontPx(size),
      color,
    })
  }

  private layoutPrompt(): void {
    const view = uiViewport(this.scene)
    const width = Math.min(220, view.width - THEME.space.lg * 2)
    this.promptPanel.setSize(width, 86)
    this.promptMessage.setWordWrapWidth(width - 28)
    this.prompt.setPosition(
      view.width - width - THEME.space.lg,
      Math.max(THEME.space.md, (view.height - 86) / 2),
    )
  }

  private refreshPrompt(): void {
    const next = this.queue.next
    const key = next ? `${next.kind}:${next.entryId}` : null
    if (
      !next ||
      !key ||
      this.opened ||
      !this.host.canOpen() ||
      this.dismissedPrompt === key
    ) {
      this.hidePrompt(false)
      return
    }
    const entry = this.entries.find((candidate) => candidate.id === next.entryId)
    if (this.promptSignature !== key) {
      this.promptSignature = key
      this.promptMessage.setText(`遇见新怪物：${entry?.name ?? next.entryId}`)
    }
    if (!this.prompt.visible) {
      this.prompt.setAlpha(1).setVisible(true)
      this.armPromptDismiss(key)
    }
  }

  private armPromptDismiss(key: string): void {
    this.cancelPromptMotion()
    this.promptDismissTimer = this.scene.time.delayedCall(2_000, () => {
      this.promptDismissTimer = null
      this.promptFade = this.scene.tweens.add({
        targets: this.prompt,
        alpha: 0,
        duration: 300,
        ease: 'Quad.easeOut',
        onComplete: () => {
          this.promptFade = null
          this.dismissedPrompt = key
          this.prompt.setVisible(false).setAlpha(1)
          this.queue.dismissNext()
          this.promptSignature = ''
          this.refreshPrompt()
        },
      })
    })
  }

  private hidePrompt(dismiss = false): void {
    this.cancelPromptMotion()
    if (dismiss && this.promptSignature) this.dismissedPrompt = this.promptSignature
    this.prompt.setVisible(false).setAlpha(1)
  }

  private cancelPromptMotion(): void {
    this.promptDismissTimer?.remove(false)
    this.promptDismissTimer = null
    this.promptFade?.stop()
    this.promptFade = null
    this.prompt.setAlpha(1)
  }

  private rebuildModal(): void {
    this.clearModal()
    const sink: OverlaySink = {
      track: (obj) => {
        this.objects.push(obj)
        this.parts.push(obj)
      },
      button: (button) => {
        this.buttons.push(button)
        this.parts.push(...button.parts)
      },
    }
    const ui = new ArchiveUI(
      this.scene, sink, '怪物图鉴 · 首次遭遇', () => this.handleEscape(), true, '继续战斗  ×', 'codex',
    )
    this.panel = new CodexPanel(ui, {
      entries: this.entries,
      selectedId: this.selectedId,
      detail: true,
      difficultyLabel: DIFFICULTY_LABELS[this.difficulty],
      footerHint: isMobileLike()
        ? '战斗已暂停 · 点击档案切换 · 关闭按钮继续'
        : '战斗已暂停 · ↑↓ 切换档案 · Tab / Esc 关闭并继续',
      onSelect: (entry) => { this.selectedId = entry.id },
    })
    const view = uiViewport(this.scene)
    this.saveBanner = new SaveStatusBanner(
      this.scene, this.store, view.width / 2, 44, view.width,
    )
    this.parts.push(this.saveBanner.root)
    this.modalLayer?.attach(this.parts)
  }

  private clearModal(): void {
    this.saveBanner?.destroy()
    this.saveBanner = null
    for (const button of this.buttons) button.destroy()
    for (const object of this.objects) object.destroy()
    this.modalLayer?.detach()
    this.buttons = []
    this.objects = []
    this.parts = []
    this.panel = null
  }
}
