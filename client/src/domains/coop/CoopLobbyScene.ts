import Phaser from 'phaser'
import { createRoom, joinRoom, CoopRoomError } from './room'
import { isValidRoomCode, type CoopMessage, type CoopRole } from './protocol'
import { CoopTransport, type WebSocketLike } from './transport'
import { CoopRuntime } from './runtime'

interface LobbyData {
  store?: unknown
  characterId?: string
  difficulty?: 'easy' | 'normal' | 'hard'
  seed?: number
}

type Mode = 'menu' | 'host-wait' | 'guest-input' | 'waiting' | 'ready' | 'error'

/**
 * 联机大厅：房主建房、访客凭码加入，双方握手后带着房主的种子一起开一局。
 *
 * 首期只管「把两个人接上并进入同一个世界」；进战斗后的同步见 `BattleScene`
 * 的 `CoopRuntime`。纯 UI + 网络，不参与战斗逻辑。
 */
export class CoopLobbyScene extends Phaser.Scene {
  private lobbyData: LobbyData = {}
  private mode: Mode = 'menu'
  private role: CoopRole | null = null
  private roomCode = ''
  private inputDraft = ''
  private hostConfig: { seed: number; difficulty: 'easy' | 'normal' | 'hard' } | null = null
  private hostSeed: number | null = null
  private launching = false
  private transport: CoopTransport | null = null
  private runtime: CoopRuntime | null = null
  private errorMsg = ''
  private root!: Phaser.GameObjects.Container

  constructor() {
    super('coop-lobby')
  }

  init(data: LobbyData = {}): void {
    this.lobbyData = data
    this.mode = 'menu'
    this.role = null
    this.roomCode = ''
    this.inputDraft = ''
    this.hostConfig = null
    this.hostSeed = null
    this.launching = false
    this.errorMsg = ''
  }

  create(): void {
    this.root = this.add.container(0, 0)
    this.input.keyboard?.on('keydown', this.onKey, this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this)
    this.redraw()
  }

  private onKey(event: KeyboardEvent): void {
    if (this.mode === 'guest-input') {
      if (/^[a-z0-9]$/i.test(event.key) && this.inputDraft.length < 6) {
        this.inputDraft += event.key.toUpperCase()
        this.redraw()
      } else if (event.key === 'Backspace') {
        this.inputDraft = this.inputDraft.slice(0, -1)
        this.redraw()
      } else if (event.key === 'Enter') {
        this.submitJoin()
      } else if (event.key === 'Escape') {
        this.mode = 'menu'
        this.redraw()
      }
    }
  }

  private onShutdown(): void {
    this.input.keyboard?.off('keydown', this.onKey, this)
    this.transport?.disconnect()
    this.transport = null
    this.runtime = null
  }

  private redraw(): void {
    this.root.removeAll(true)
    const cx = this.scale.width / 2
    const title = this.add
      .text(cx, 80, '联机（2 人合作）', {
        fontFamily: 'Microsoft YaHei',
        fontSize: '28px',
        color: '#e8f4ff',
        stroke: '#0b1320',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
    this.root.add(title)

    if (this.mode === 'menu') {
      this.menuButtons(cx)
    } else if (this.mode === 'host-wait' || this.mode === 'waiting' || this.mode === 'ready') {
      this.roomStatus(cx)
    } else if (this.mode === 'guest-input') {
      this.guestInput(cx)
    } else {
      this.errorView(cx)
    }
  }

  private menuButtons(cx: number): void {
    const hostBtn = this.button(cx, 200, '创建房间（房主）', () => this.startHost())
    const guestBtn = this.button(cx, 260, '输入房码加入（访客）', () => {
      this.mode = 'guest-input'
      this.redraw()
    })
    const backBtn = this.button(cx, 320, '返回菜单', () => this.scene.start('MainMenu', { store: this.lobbyData.store }))
    this.root.add([hostBtn, guestBtn, backBtn])
  }

  private roomStatus(cx: number): void {
    const roleLabel = this.role === 'host' ? '房主' : '访客'
    this.root.add(
      this.add
        .text(cx, 180, `${roleLabel} · 房间码`, {
          fontFamily: 'Microsoft YaHei',
          fontSize: '16px',
          color: '#9fb4c8',
        })
        .setOrigin(0.5),
    )
    this.root.add(
      this.add
        .text(cx, 230, this.roomCode || '——', {
          fontFamily: 'monospace',
          fontSize: '52px',
          color: '#ffd58a',
          stroke: '#13182d',
          strokeThickness: 5,
        })
        .setOrigin(0.5),
    )
    const status =
      this.mode === 'ready'
        ? this.role === 'host'
          ? '对方已加入，可以开始'
          : '对方已就绪，等待房主开始…'
        : this.mode === 'waiting'
          ? '等待对方加入…'
          : '正在连接…'
    this.root.add(
      this.add
        .text(cx, 300, status, {
          fontFamily: 'Microsoft YaHei',
          fontSize: '18px',
          color: this.mode === 'ready' ? '#7dffa8' : '#cfe1f2',
        })
        .setOrigin(0.5),
    )
    if (this.mode === 'ready' && this.role === 'host') {
      this.root.add(this.button(cx, 370, '开始闯关', () => this.launchBattle()))
    }
    this.root.add(this.button(cx, 430, '取消', () => this.cancelRoom()))
  }

  private guestInput(cx: number): void {
    this.root.add(
      this.add
        .text(cx, 200, '输入房主给你的 6 位房码', {
          fontFamily: 'Microsoft YaHei',
          fontSize: '18px',
          color: '#cfe1f2',
        })
        .setOrigin(0.5),
    )
    this.root.add(
      this.add
        .text(cx, 260, this.inputDraft.padEnd(6, '_').split('').join(' '), {
          fontFamily: 'monospace',
          fontSize: '44px',
          color: '#ffd58a',
          stroke: '#13182d',
          strokeThickness: 5,
        })
        .setOrigin(0.5),
    )
    this.root.add(
      this.add
        .text(cx, 320, '输入后按 Enter 加入 · Esc 返回', {
          fontFamily: 'Microsoft YaHei',
          fontSize: '14px',
          color: '#7f93a8',
        })
        .setOrigin(0.5),
    )
    this.root.add(this.button(cx, 380, '加入', () => this.submitJoin()))
  }

  private errorView(cx: number): void {
    this.root.add(
      this.add
        .text(cx, 240, this.errorMsg || '出错了', {
          fontFamily: 'Microsoft YaHei',
          fontSize: '18px',
          color: '#ff8a8a',
          align: 'center',
        })
        .setOrigin(0.5),
    )
    this.root.add(this.button(cx, 320, '返回', () => {
      this.cancelRoom()
      this.scene.start('MainMenu', { store: this.lobbyData.store })
    }))
  }

  private button(x: number, y: number, label: string, onClick: () => void): Phaser.GameObjects.Container {
    const zone = this.add.zone(0, 0, 320, 52).setInteractive({ useHandCursor: true })
    zone.on('pointerup', onClick)
    const bg = this.add.rectangle(0, 0, 320, 52, 0x1b2740, 0.9).setStrokeStyle(1, 0x3a4c6e)
    const text = this.add.text(0, 0, label, {
      fontFamily: 'Microsoft YaHei',
      fontSize: '18px',
      color: '#e8f4ff',
    }).setOrigin(0.5)
    const c = this.add.container(x, y, [bg, text, zone])
    return c
  }

  private startHost(): void {
    this.role = 'host'
    this.mode = 'host-wait'
    this.redraw()
    createRoom(fetch)
      .then((code) => {
        this.roomCode = code
        this.mode = 'waiting'
        this.redraw()
        this.connect(code, 'host')
      })
      .catch((e) => this.fail(e))
  }

  private submitJoin(): void {
    if (!isValidRoomCode(this.inputDraft)) {
      this.errorMsg = '房码格式不对：6 位大写字母/数字'
      this.mode = 'error'
      this.redraw()
      return
    }
    this.role = 'guest'
    this.mode = 'waiting'
    this.redraw()
    joinRoom(fetch, this.inputDraft)
      .then((code) => {
        this.roomCode = code
        this.connect(code, 'guest')
      })
      .catch((e) => this.fail(e))
  }

  private connect(code: string, role: CoopRole): void {
    const onMessage = (m: CoopMessage) => this.onCoopMessage(m, role)
    const transport = new CoopTransport(
      {
        httpOrigin: window.location.origin,
        createSocket: (url) => new WebSocket(url) as unknown as WebSocketLike,
      },
      onMessage,
      () => this.runtime?.onOpen(),
      () => this.onPeerClosed(),
    )
    this.transport = transport
    this.runtime = new CoopRuntime(role, (m) => transport.send(m))
    transport.connect(code, role)
  }

  private onCoopMessage(m: CoopMessage, role: CoopRole): void {
    this.runtime?.onMessage(m)
    if (m.type === 'config' && role === 'guest') {
      // 访客：拿到房主的种子/难度才算真正就绪，避免「点了开始还没拿到种子」的竞态。
      this.hostConfig = { seed: m.seed, difficulty: m.difficulty }
      this.mode = 'ready'
      this.redraw()
      return
    }
    if (m.type === 'start' && role === 'guest') {
      this.launchBattle()
      return
    }
    if (m.type === 'peer_left') {
      if (this.mode === 'ready' || this.mode === 'waiting') {
        this.errorMsg = role === 'host' ? '访客已离开房间，请重新创建房间' : '房主已断开连接'
        this.mode = 'error'
        this.redraw()
      }
      return
    }
    if (m.type === 'peer_joined') {
      if (role === 'host') {
        this.mode = 'ready'
        // 房主把本局配置推给访客，让双方进同一个世界。
        const difficulty = this.lobbyData.difficulty ?? 'normal'
        const seed = this.lobbyData.seed ?? (this.hostSeed ??= Math.floor(Math.random() * 0x7fffffff) >>> 0)
        this.transport?.send({
          type: 'config',
          seed,
          difficulty,
          characterId: this.lobbyData.characterId,
        })
      }
      this.redraw()
    }
  }

  private onPeerClosed(): void {
    if (this.mode === 'ready' || this.mode === 'waiting') {
      this.errorMsg = '对方已断开连接'
      this.mode = 'error'
      this.redraw()
    }
  }

  private fail(e: unknown): void {
    this.errorMsg = e instanceof CoopRoomError ? e.message : e instanceof Error ? e.message : String(e)
    this.mode = 'error'
    this.redraw()
  }

  private cancelRoom(): void {
    this.transport?.disconnect()
    this.transport = null
    this.runtime = null
    this.mode = 'menu'
    this.role = null
    this.roomCode = ''
    this.inputDraft = ''
    this.hostConfig = null
    this.redraw()
  }

  private launchBattle(): void {
    if (this.launching) return
    this.launching = true
    const difficulty = this.role === 'host' ? (this.lobbyData.difficulty ?? 'normal') : (this.hostConfig?.difficulty ?? 'normal')
    const seed = this.role === 'host'
      ? (this.lobbyData.seed ?? (this.hostSeed ??= Math.floor(Math.random() * 0x7fffffff) >>> 0))
      : (this.hostConfig?.seed ?? 0)
    const start = () => {
      this.scene.start('battle', {
        difficulty,
        characterId: this.lobbyData.characterId,
        seed,
        mode: 'campaign',
        store: this.lobbyData.store,
        coopRole: this.role,
        roomCode: this.roomCode,
        coopPlayerCount: 2,
      })
    }
    if (this.role === 'host') {
      // 通知访客一起开局，留一小段时间让消息发出去再切场景。
      this.transport?.send({ type: 'start' })
      this.time.delayedCall(80, start)
    } else {
      start()
    }
  }
}
