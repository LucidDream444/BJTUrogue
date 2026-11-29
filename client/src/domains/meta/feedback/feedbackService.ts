import { apiUrl, jsonRequest, type FetchLike } from '../cloud/api'
import { getOrCreateAnonId } from '../net/anonId'
import { clientVersion } from '../net/clientVersion'

export const FEEDBACK_CATEGORIES = [
  ['crash', '崩溃'],
  ['performance', '性能'],
  ['save', '存档'],
  ['rule', '规则'],
  ['clarity', '清晰度'],
  ['other', '其他'],
] as const

export const FEEDBACK_SEVERITIES = [
  ['low', '低'],
  ['medium', '中'],
  ['high', '高'],
  ['critical', '严重'],
] as const

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number][0]
export type FeedbackSeverity = (typeof FEEDBACK_SEVERITIES)[number][0]

export interface FeedbackInput {
  category: FeedbackCategory
  severity: FeedbackSeverity
  title: string
  description: string
  reproSteps?: string
  anonId?: string
  /** 已登录时带上游戏 JWT，服务端会把工单绑到真实账号。 */
  token?: string | null
}

const DEFAULT_FETCH: FetchLike = (input, init) => fetch(input, init)

function platform(): string {
  if (typeof navigator === 'undefined') return ''
  return navigator.userAgent.slice(0, 64)
}

/** 提交一条 BUG 反馈。文本走 JSON；附件不在本界面范围内。 */
export async function submitFeedback(
  input: FeedbackInput,
  fetchImpl: FetchLike = DEFAULT_FETCH,
): Promise<void> {
  await jsonRequest(fetchImpl, apiUrl('feedback/'), {
    method: 'POST',
    token: input.token,
    body: {
      anon_id: input.anonId ?? getOrCreateAnonId(),
      category: input.category,
      severity: input.severity,
      title: input.title.trim().slice(0, 120),
      description: input.description.trim().slice(0, 4000),
      repro_steps: (input.reproSteps ?? '').trim().slice(0, 2000),
      client_version: clientVersion(),
      client_platform: platform(),
    },
  })
}
