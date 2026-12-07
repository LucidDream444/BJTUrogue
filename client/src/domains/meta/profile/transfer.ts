import { migrateProfile } from './migrate'
import type { ProfileData } from './types'

export function exportProgress(profile: ProfileData): string {
  return JSON.stringify({ schemaVersion: 1, kind: 'bjtu-progress', exportedAt: new Date().toISOString(), profile }, null, 2)
}
export function importProgress(raw: string): ProfileData {
  if (raw.length > 262144) throw new Error('存档文件过大')
  const input: unknown = JSON.parse(raw)
  if (!input || typeof input !== 'object') throw new Error('存档文件格式无效')
  const envelope = input as { kind?: string; schemaVersion?: number; profile?: unknown }
  if (envelope.kind && (envelope.kind !== 'bjtu-progress' || envelope.schemaVersion !== 1)) throw new Error('不支持的备份文件版本')
  const value = envelope.kind ? envelope.profile : input
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('备份中没有有效进度')
  const data = value as Record<string, unknown>
  if (!Number.isInteger(data.schemaVersion) || !data.currency || typeof data.currency !== 'object' || !data.stats || typeof data.stats !== 'object') throw new Error('进度字段不完整，拒绝用默认档替换当前数据')
  const migrated = migrateProfile(value)
  if (migrated.outcome.status === 'recovered') throw new Error(migrated.outcome.reason)
  return migrated.profile
}
