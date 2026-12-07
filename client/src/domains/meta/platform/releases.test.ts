import { describe, expect, it } from 'vitest'
import { compareVersions, validateManifest } from './releases'
import { safeGithubUrl } from './runtime'
import { exportProgress, importProgress } from '../profile/transfer'
import { createDefaultProfile } from '../profile/defaults'

describe('native release and progress boundaries', () => {
  it('compares semantic components rather than timestamps or text order', () => {
    expect(compareVersions('0.10.0', '0.2.0')).toBe(1)
    expect(compareVersions('1.0.0', '0.999.999')).toBe(1)
    expect(() => compareVersions('2026-12-07', '0.2.0')).toThrow()
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0)
  })
  it('rejects scripts, different hosts/repositories, encoded paths and credentials', () => {
    expect(safeGithubUrl('https://github.com/LucidDream444/BJTUrogue/releases/tag/v0.2.0')).toBe(true)
    for (const url of ['javascript:alert(1)', 'https://github.com.evil.test/LucidDream444/BJTUrogue/releases/tag/v1', 'https://github.com/other/repo/releases/tag/v1', 'https://attacker@github.com/LucidDream444/BJTUrogue/releases/tag/v1', 'https://github.com/LucidDream444/BJTUrogue/releases/%2e%2e/unsafe']) expect(safeGithubUrl(url)).toBe(false)
    expect(() => validateManifest({ schema_version: 1, server_version: '1.1.0', supported_api_versions: ['1'], platforms: { android: { latest_client_version: '0.2.0', min_supported_client_version: '0.2.0', release_url: 'javascript:evil', asset_url: 'javascript:evil', sha256: 'a'.repeat(64) } } })).toThrow()
  })
  it('exports only progress, imports legacy data and preserves unknown versions by rejection', () => {
    const profile = createDefaultProfile(); profile.currency.coins = 81
    expect(importProgress(exportProgress(profile)).currency.coins).toBe(81)
    expect(importProgress(JSON.stringify(profile)).currency.coins).toBe(81)
    expect(() => importProgress(JSON.stringify({ ...profile, schemaVersion: 99 }))).toThrow()
    expect(() => importProgress('{"schemaVersion":1,"kind":"bjtu-progress","profile":null}')).toThrow()
    expect(() => importProgress('{"schemaVersion":8}')).toThrow()
    expect(exportProgress(profile)).not.toContain('accessToken')
  })
})
