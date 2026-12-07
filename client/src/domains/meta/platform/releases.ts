import { safeGithubUrl } from './runtime'

export interface PlatformRelease {
  latest_client_version: string
  min_supported_client_version: string
  release_url: string
  asset_url: string
  sha256: string
}
export interface ReleaseManifest {
  schema_version: 1
  server_version: string
  supported_api_versions: string[]
  platforms: Record<string, PlatformRelease>
}
export function compareVersions(left: string, right: string): number {
  const parse = (value: string): number[] => {
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) throw new Error('无效版本号')
    return value.split('.').map(Number)
  }
  const a = parse(left), b = parse(right)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1
  return 0
}
export function validateManifest(value: ReleaseManifest): ReleaseManifest {
  if (value.schema_version !== 1 || typeof value.server_version !== 'string' || !Array.isArray(value.supported_api_versions)) throw new Error('版本信息格式错误')
  for (const release of Object.values(value.platforms)) {
    compareVersions(release.latest_client_version, release.min_supported_client_version)
    if (!safeGithubUrl(release.release_url) || !safeGithubUrl(release.asset_url) || !/^[0-9a-f]{64}$/.test(release.sha256)) throw new Error('不可信的版本信息')
  }
  return value
}
