/**
 * 联机同步链路状态机（房主/访客共用，纯逻辑）。
 *
 * 它只回答「现在连到哪一步了、对方在不在、这一帧该不该发」，
 * 不碰 WebSocket、不碰 Phaser —— 真正的收发由 transport 层做，
 * 每收到一条消息就喂给 `onMessage`，每帧问一句 `shouldSend`。
 */

import { isServerSignal, type CoopMessage, type CoopRole } from './protocol'

export type CoopLinkState =
  | 'idle'
  | 'connecting'
  | 'waiting_peer'
  | 'ready'
  | 'closed'

export interface CoopLinkOptions {
  /** 快照/输入的发送间隔（毫秒）。默认 66ms ≈ 15Hz，够顺滑也不占用带宽。 */
  sendIntervalMs?: number
}

export class CoopLink {
  private _state: CoopLinkState = 'idle'
  private _peerRole: CoopRole | null = null
  private _seq = 0
  private _lastSendAt = Number.NEGATIVE_INFINITY
  readonly sendIntervalMs: number

  constructor(
    readonly role: CoopRole,
    opts: CoopLinkOptions = {},
  ) {
    this.sendIntervalMs = Math.max(16, opts.sendIntervalMs ?? 66)
  }

  get state(): CoopLinkState {
    return this._state
  }
  /** 对方角色；`null` = 对方还没上线 / 已掉线。 */
  get peerRole(): CoopRole | null {
    return this._peerRole
  }
  get ready(): boolean {
    return this._state === 'ready'
  }

  /** WebSocket 已建立，等待对方接入。 */
  onOpen(): void {
    if (this._state !== 'closed') this._state = 'waiting_peer'
  }

  /** 每收到一条消息喂进来。服务端信号推进状态机，业务消息忽略（由调用方另处理）。 */
  onMessage(m: CoopMessage): void {
    if (!isServerSignal(m)) return
    if (m.type === 'peer_joined') {
      this._peerRole = m.role
      this._state = 'ready'
    } else if (m.type === 'peer_left') {
      this._peerRole = null
      this._state = 'waiting_peer'
    } else if (m.type === 'error') {
      this._state = 'closed'
    }
  }

  onClose(): void {
    this._state = 'closed'
    this._peerRole = null
  }

  /** 取下一个发送序号（房主快照 / 访客输入各自单调递增）。 */
  nextSeq(): number {
    this._seq += 1
    return this._seq
  }

  /** 这一帧该不该发快照/输入（按 `sendIntervalMs` 节流）。 */
  shouldSend(nowMs: number): boolean {
    return this._state === 'ready' && nowMs - this._lastSendAt >= this.sendIntervalMs
  }

  markSent(nowMs: number): void {
    this._lastSendAt = nowMs
  }
}
