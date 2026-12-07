/** 服务端 `client_version` 只用来区分版本；用构建时间戳，长度限制 32。 */
export function clientVersion(): string {
  if (import.meta.env.VITE_APP_VERSION) return import.meta.env.VITE_APP_VERSION
  const value = typeof __ASSET_VERSION__ === 'string' ? __ASSET_VERSION__ : 'dev'
  return value.slice(0, 32)
}
