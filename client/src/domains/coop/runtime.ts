/**
 * 联机运行时（房主/访客共用，纯逻辑）：把 `CoopLink` 状态机接到实际收发上。
 *
 * 它不碰 WebSocket、不碰 Phaser —— 只负责两件事：
 * 1. 每帧按节流发自己的状态（房主发 `snapshot`、访客发 `input`）；
 * 2. 把收到的对方消息折成「对方的最近位置」供渲染。
 *
 * 真正的发送函数由调用方注入（`transport.send`），所以 node 单测传假 send 即可。
 */

import { CoopLink, type CoopLinkOptions } from './sync'
import type { CoopMessage, CoopRole } from './protocol'

/** 对方最近的位置/朝向（可选带血量，房主快照才有）。 */
export interface CoopPose {
  x: number
  y: number
  facingRad: number
  hp?: number
  maxHp?: number
  layer?: number
  aimX?: number
  aimY?: number
  characterId?: string
  weaponId?: string
  firing?: boolean
  moving?: boolean
  alive?: boolean
}

/** 自己这一帧要同步出去的状态。 */
export interface CoopOwnState {
  x: number
  y: number
  facingRad: number
  hp: number
  maxHp: number
  /** 是否正在开火（访客发给房主，房主据此驱动访客的远程武器）。 */
  firing?: boolean
  /** 当前楼层（换层同步用）。 */
  layer?: number
  aimX?: number
  aimY?: number
  characterId?: string
  weaponId?: string
  moving?: boolean
  alive?: boolean
}

export class CoopRuntime {
  readonly link: CoopLink
  private _remote: CoopPose | null = null
  private readonly send: (m: CoopMessage) => void

  constructor(
    readonly role: CoopRole,
    send: (m: CoopMessage) => void,
    opts?: CoopLinkOptions,
  ) {
    this.link = new CoopLink(role, opts)
    this.send = send
  }

  /** 对方的最近位置；`null` = 对方还没上线 / 还没发过数据。 */
  get remote(): CoopPose | null {
    return this._remote
  }
  get state() {
    return this.link.state
  }
  get ready() {
    return this.link.ready
  }

  onOpen(): void {
    this.link.onOpen()
  }
  onMessage(m: CoopMessage): void {
    this.link.onMessage(m)
    if (m.type === 'snapshot') {
      this._remote = {
        x: m.x,
        y: m.y,
        facingRad: m.facingRad,
        hp: m.hp,
        maxHp: m.maxHp,
        layer: m.layer,
        aimX: m.aimX,
        aimY: m.aimY,
        characterId: m.characterId,
        weaponId: m.weaponId,
        firing: m.firing,
        moving: m.moving,
        alive: m.alive,
      }
    } else if (m.type === 'input') {
      this._remote = {
        x: m.x,
        y: m.y,
        facingRad: m.facingRad,
        layer: m.layer,
        aimX: m.aimX,
        aimY: m.aimY,
        characterId: m.characterId,
        weaponId: m.weaponId,
        firing: m.firing,
        moving: m.moving,
        alive: m.alive,
        hp: m.hp,
        maxHp: m.maxHp,
      }
    } else if (m.type === 'peer_left' || m.type === 'error') {
      // 对方掉线 / 链路关闭：清掉对方的旧位置，不再渲染幽灵。
      this._remote = null
    }
  }
  onClose(): void {
    this.link.onClose()
    this._remote = null
  }

  /** 每帧调用：按节流发自己的状态，返回对方的最近位置（null = 还没有）。 */
  tick(nowMs: number, own: CoopOwnState): CoopPose | null {
    if (this.link.shouldSend(nowMs)) {
      this.link.markSent(nowMs)
      const seq = this.link.nextSeq()
      if (this.role === 'host') {
        this.send({
          type: 'snapshot',
          seq,
          x: own.x,
          y: own.y,
          facingRad: own.facingRad,
          hp: own.hp,
          maxHp: own.maxHp,
          layer: own.layer,
          ...(own.aimX !== undefined ? { aimX: own.aimX } : {}),
          ...(own.aimY !== undefined ? { aimY: own.aimY } : {}),
          ...(own.characterId !== undefined ? { characterId: own.characterId } : {}),
          ...(own.weaponId !== undefined ? { weaponId: own.weaponId } : {}),
          ...(own.firing !== undefined ? { firing: own.firing } : {}),
          ...(own.moving !== undefined ? { moving: own.moving } : {}),
          ...(own.alive !== undefined ? { alive: own.alive } : {}),
        })
      } else {
        this.send({
          type: 'input',
          seq,
          x: own.x,
          y: own.y,
          facingRad: own.facingRad,
          firing: own.firing === true,
          hp: own.hp,
          maxHp: own.maxHp,
          layer: own.layer,
          ...(own.aimX !== undefined ? { aimX: own.aimX } : {}),
          ...(own.aimY !== undefined ? { aimY: own.aimY } : {}),
          ...(own.characterId !== undefined ? { characterId: own.characterId } : {}),
          ...(own.weaponId !== undefined ? { weaponId: own.weaponId } : {}),
          ...(own.moving !== undefined ? { moving: own.moving } : {}),
          ...(own.alive !== undefined ? { alive: own.alive } : {}),
        })
      }
    }
    return this._remote
  }
}
