/**
 * 联机 WebSocket 传输层：把 `CoopLink` 接到真实网络上。
 *
 * 只做三件事：建连接、把收到的 JSON 解析后喂给处理器、把要发的消息发出去。
 * 状态机与协议解析在 `sync.ts` / `protocol.ts`，这里不掺业务。
 *
 * `WebSocket` 以工厂注入，node 单测可传假实现。
 */

import { parseMessage, type CoopMessage, type CoopRole } from './protocol'

export type WebSocketFactory = (url: string) => WebSocketLike

export interface WebSocketLike {
  send(data: string): void
  close(): void
  onopen: ((ev: unknown) => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onclose: ((ev: unknown) => void) | null
  onerror: ((ev: unknown) => void) | null
}

/** 由页面 http(s) 源推导出 ws(s) 的联机地址。 */
export function coopWsUrl(code: string, role: CoopRole, httpOrigin: string): string {
  const u = new URL(`/ws/coop/${code}/`, httpOrigin)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.searchParams.set('role', role)
  return u.toString()
}

export interface CoopTransportOptions {
  createSocket: WebSocketFactory
  /** 页面源，浏览器里传 `window.location.origin`。 */
  httpOrigin: string
}

export class CoopTransport {
  private socket: WebSocketLike | null = null
  constructor(
    private readonly opts: CoopTransportOptions,
    private readonly onMessage: (m: CoopMessage) => void,
    private readonly onOpen: () => void,
    private readonly onClose: () => void,
  ) {}

  connect(code: string, role: CoopRole): void {
    this.disconnect()
    const url = coopWsUrl(code, role, this.opts.httpOrigin)
    const socket = this.opts.createSocket(url)
    this.socket = socket
    socket.onopen = () => this.onOpen()
    socket.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return
      let raw: unknown
      try {
        raw = JSON.parse(ev.data)
      } catch {
        return
      }
      const msg = parseMessage(raw)
      if (msg !== null) this.onMessage(msg)
    }
    socket.onclose = () => this.onClose()
    socket.onerror = () => this.onClose()
  }

  send(m: CoopMessage): void {
    this.socket?.send(JSON.stringify(m))
  }

  disconnect(): void {
    if (this.socket) {
      const s = this.socket
      this.socket = null
      // 主动断开不回调 onClose：场景切走/开战斗时会主动关大厅连接，
      // 否则异步 onclose 会把已销毁的大厅再画一遍或误报“对方断开”。
      s.onopen = null
      s.onmessage = null
      s.onclose = null
      s.onerror = null
      s.close()
    }
  }
}
