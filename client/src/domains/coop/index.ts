/**
 * 联机（2 人合作，房主权威）客户端域。
 *
 * 分层：
 * - `protocol.ts`  消息协议 + 解析（纯逻辑）
 * - `room.ts`      建房/加入 REST（纯逻辑，注入 fetch）
 * - `sync.ts`      链路状态机 + 发送节流（纯逻辑）
 * - `transport.ts` WebSocket 传输（注入 WebSocket 工厂）
 *
 * 本期交付的是**网络同步地基**：协议、房间生命周期、链路状态机、传输层，
 * 全部 node 可测。大厅 UI 与「房主跑模拟 + 访客渲染权威快照」的运行时接线
 * 在后续里程碑接入战斗场景。
 */
export * from './protocol'
export * from './room'
export * from './sync'
export * from './transport'
