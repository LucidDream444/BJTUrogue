/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const path = require('node:path')
const sharp = require('sharp')

const root = path.resolve(__dirname, '../../public/assets/yichuan')
const cellWidth = 128
const atlasWidth = 768
const frameSize = 96

async function loadKeyed(name) {
  const file = path.join(root, name)
  const result = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { data, info } = result
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    if (r > g + 30 && b > g + 30 && r > 100 && b > 100) data[i + 3] = 0
  }
  return { data, width: info.width, height: info.height }
}

function blank(width, height) {
  return { data: Buffer.alloc(width * height * 4), width, height }
}

function alphaBounds(image, left, top, width, height) {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = image.data[((top + y) * image.width + left + x) * 4 + 3]
      if (!alpha) continue
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}

function mainComponentBounds(image, left, top, width, height) {
  const seen = new Uint8Array(width * height)
  const components = []
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      if (seen[index] || !image.data[((top + y) * image.width + left + x) * 4 + 3]) continue
      seen[index] = 1
      const queue = [[x, y]]
      let area = 0
      let minX = x
      let minY = y
      let maxX = x
      let maxY = y
      while (queue.length) {
        const [cx, cy] = queue.pop()
        area += 1
        minX = Math.min(minX, cx)
        minY = Math.min(minY, cy)
        maxX = Math.max(maxX, cx)
        maxY = Math.max(maxY, cy)
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = cx + dx
            const ny = cy + dy
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
            const next = ny * width + nx
            if (seen[next] || !image.data[((top + ny) * image.width + left + nx) * 4 + 3]) continue
            seen[next] = 1
            queue.push([nx, ny])
          }
        }
      }
      components.push({ area, x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
    }
  }
  return components.sort((a, b) => b.area - a.area)[0] ?? null
}

async function cropResize(image, box, scale) {
  return sharp(image.data, { raw: { width: image.width, height: image.height, channels: 4 } })
    .extract({ left: box.left, top: box.top, width: box.width, height: box.height })
    .resize({ width: Math.round(box.width * scale), height: Math.round(box.height * scale), kernel: 'nearest' })
    .png()
    .toBuffer()
}

async function compose(base, layers) {
  const data = await sharp(base.data, { raw: { width: base.width, height: base.height, channels: 4 } })
    .composite(layers)
    .raw()
    .toBuffer()
  return { ...base, data }
}

async function writePng(image, name) {
  await sharp(image.data, { raw: { width: image.width, height: image.height, channels: 4 } })
    .png()
    .toFile(path.join(root, name))
}

async function buildBaseMovement() {
  const source = await loadKeyed('unarmed-movement.png')
  const rows = [
    [0, 185, 177],
    [190, 349, 338],
    [359, 510, 499],
    [520, 671, 658],
    [686, 846, 835],
    [856, 1016, 991],
  ]
  const layers = []
  rows.forEach(([top, bottom, baseline], row) => {
    for (let col = 0; col < 8; col += 1) {
      const left = col * cellWidth
      const height = bottom - top
      const all = alphaBounds(source, left, top, cellWidth, height)
      const body = mainComponentBounds(source, left, top, cellWidth, height)
      if (!all || !body) return
      if (row === 5) {
        layers.push({
          input: cropResize(source, { left, top, width: cellWidth, height }, 0.4),
          left: col * frameSize + Math.round(48 - 64 * 0.4),
          top: row * frameSize + Math.round(88 - (baseline - top) * 0.4),
        })
        return
      }
      const scale = 78 / body.height
      layers.push({
        input: cropResize(source, { left: left + all.x, top: top + all.y, width: all.width, height: all.height }, scale),
        left: col * frameSize + Math.round(48 - (body.x + body.width / 2 - all.x) * scale),
        top: row * frameSize + 88 - Math.round((body.y + body.height - all.y) * scale),
      })
    }
  })
  const resolved = await Promise.all(layers.map(async ({ input, left, top }) => ({ input: await input, left, top })))
  return compose(blank(atlasWidth, frameSize * rows.length), resolved)
}

async function sideRowLayers(source, sourceRow, targetRow) {
  const sourceHeight = Math.floor(source.height / 2)
  return Promise.all(Array.from({ length: 8 }, async (_, col) => {
    const left = col * cellWidth
    const top = sourceRow * sourceHeight
    const all = alphaBounds(source, left, top, cellWidth, sourceHeight)
    const body = mainComponentBounds(source, left, top, cellWidth, sourceHeight)
    if (!all || !body) return null
    const scale = 78 / body.height
    return {
      input: await cropResize(source, { left: left + all.x, top: top + all.y, width: all.width, height: all.height }, scale),
      left: col * frameSize + Math.round(48 - (body.x + body.width / 2 - all.x) * scale),
      top: targetRow * frameSize + 88 - Math.round((body.y + body.height - all.y) * scale),
    }
  })).then((layers) => layers.filter(Boolean))
}

async function buildMovement() {
  let base = await buildBaseMovement()
  for (const row of [2, 3]) base.data.fill(0, row * frameSize * atlasWidth * 4, (row + 1) * frameSize * atlasWidth * 4)
  const source = await loadKeyed('godot-yichuan-side-run-redesign.png')
  const layers = [
    ...(await sideRowLayers(source, 0, 2)),
    ...(await sideRowLayers(source, 1, 3)),
  ]
  base = await compose(base, layers)
  await writePng(base, 'movement-atlas.png')
  const sideOnly = await compose(blank(atlasWidth, frameSize * 2), layers.map((layer) => ({ ...layer, top: layer.top - frameSize * 2 })))
  await writePng(sideOnly, 'movement-side-atlas.png')
}

async function buildAttack() {
  const source = await loadKeyed('godot-yichuan-side-stone-attacks-v2.png')
  const sourceHeight = Math.floor(source.height / 3)
  const layers = []
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const left = col * cellWidth
      const top = row * sourceHeight
      const all = alphaBounds(source, left, top, cellWidth, sourceHeight)
      const body = mainComponentBounds(source, left, top, cellWidth, sourceHeight)
      if (!all || !body) continue
      const scale = 78 / body.height
      layers.push({
        input: cropResize(source, { left: left + all.x, top: top + all.y, width: all.width, height: all.height }, scale),
        left: col * frameSize + Math.round(48 - (body.x + body.width / 2 - all.x) * scale),
        top: row * frameSize + 88 - Math.round((body.y + body.height - all.y) * scale),
      })
    }
  }
  const resolved = await Promise.all(layers.map(async ({ input, left, top }) => ({ input: await input, left, top })))
  await writePng(await compose(blank(atlasWidth, frameSize * 3), resolved), 'stone-attack-atlas.png')
}

async function buildPoses() {
  const source = await loadKeyed('poses.png')
  const sourceWidth = 80
  const sourceHeight = 80
  const rows = Math.floor(source.height / sourceHeight)
  const layers = []
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const left = col * sourceWidth
      const top = row * sourceHeight
      const all = alphaBounds(source, left, top, sourceWidth, sourceHeight)
      const body = mainComponentBounds(source, left, top, sourceWidth, sourceHeight)
      if (!all || !body) continue
      const scale = 78 / body.height
      layers.push({
        input: cropResize(source, { left: left + all.x, top: top + all.y, width: all.width, height: all.height }, scale),
        left: col * frameSize + Math.round(48 - (body.x + body.width / 2 - all.x) * scale),
        top: row * frameSize + 88 - Math.round((body.y + body.height - all.y) * scale),
      })
    }
  }
  const resolved = await Promise.all(layers.map(async ({ input, left, top }) => ({ input: await input, left, top })))
  await writePng(await compose(blank(atlasWidth, frameSize * rows), resolved), 'poses-atlas.png')
}

async function main() {
  await buildMovement()
  await buildAttack()
  await buildPoses()
  console.log('Wrote redesigned movement and stone attack atlases.')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
