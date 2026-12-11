const fs = require('node:fs/promises')
const path = require('node:path')
function validate(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 16 * 1024 * 1024) throw new Error('Invalid snapshot size')
  const data = JSON.parse(raw)
  if (data.schemaVersion !== 1 || !data.entries || Array.isArray(data.entries)) throw new Error('Unsupported snapshot')
  for (const [key, value] of Object.entries(data.entries)) {
    if (!key.startsWith('bjtu-rogue:') || typeof value !== 'string') throw new Error('Invalid snapshot entry')
  }
  return raw
}
async function exists(file) { try { await fs.access(file); return true } catch { return false } }
class SnapshotFile {
  constructor(directory) { this.directory = directory; this.queue = Promise.resolve(); this.blocked = false }
  async load() {
    await fs.mkdir(this.directory, { recursive: true })
    const current = path.join(this.directory, 'snapshot.json')
    if (!await exists(current)) {
      const backup = path.join(this.directory, 'snapshot.backup.json')
      if (await exists(backup)) return { snapshot: validate(await fs.readFile(backup, 'utf8')), recovered: true }
      return { snapshot: null }
    }
    const raw = await fs.readFile(current, 'utf8')
    try { return { snapshot: validate(raw) } } catch (error) {
      this.blocked = true
      await fs.writeFile(path.join(this.directory, `snapshot.preserved-${Date.now()}.json`), raw, { flag: 'wx' })
      // Future versions require a newer application; never downgrade their snapshot.
      try { if (JSON.parse(raw).schemaVersion > 1) throw error } catch (parsed) { if (parsed === error) throw error }
      const backup = path.join(this.directory, 'snapshot.backup.json')
      if (!await exists(backup)) throw error
      const recovered = validate(await fs.readFile(backup, 'utf8'))
      this.blocked = false
      return { snapshot: recovered, recovered: true }
    }
  }
  save(raw) {
    validate(raw)
    const operation = this.queue.catch(() => {}).then(async () => {
      if (this.blocked) throw new Error('Original snapshot requires recovery')
      const target = path.join(this.directory, 'snapshot.json')
      const temporary = path.join(this.directory, 'snapshot.tmp')
      const backup = path.join(this.directory, 'snapshot.backup.json')
      const file = await fs.open(temporary, 'w')
      try { await file.writeFile(raw, 'utf8'); await file.sync() } finally { await file.close() }
      if (await exists(target)) {
        const old = await fs.readFile(target, 'utf8')
        try {
          validate(old)
          await fs.copyFile(target, backup + '.tmp')
          await fs.rename(backup + '.tmp', backup)
        } catch (error) {
          if (error.code) throw error
          // A preserved corrupt primary must not replace a valid recovery backup.
        }
      }
      await fs.rename(temporary, target)
    })
    this.queue = operation
    return operation
  }
}
module.exports = { SnapshotFile, validate }
