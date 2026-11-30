import type { SkillStatus } from './CharacterSkill'

/** Formats the circular HUD countdown. Values below ten seconds keep one decimal. */
export function formatSkillCooldown(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return ''
  const tenths = Math.ceil(remainingMs / 100) / 10
  return tenths >= 10 ? `${Math.ceil(tenths)}s` : `${tenths.toFixed(1)}s`
}

/** Uses explicit runtime data first, then the text fallback for legacy skill kinds. */
export function skillCooldownRemainingMs(
  status: Pick<SkillStatus, 'state' | 'detail' | 'cooldownRemainingMs'>,
): number {
  if (Number.isFinite(status.cooldownRemainingMs) && status.cooldownRemainingMs! > 0) {
    return status.cooldownRemainingMs!
  }
  const text = `${status.state} ${status.detail}`
  const match = text.match(/(?:冷却|下一充能)\s*([\d.]+)\s*(?:秒|s)/i)
  return match ? Number(match[1]) * 1000 : 0
}

export function skillTooltipLines(status: SkillStatus): string[] {
  return [status.description?.trim() ?? '', status.state, status.detail].filter(
    (line, index, lines) => line.length > 0 && lines.indexOf(line) === index,
  )
}
