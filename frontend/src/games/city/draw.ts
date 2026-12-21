import { Boxes, GLOW, rgb, shade, WINDOWS, type Rgb } from './engine'
import { CARS, type Car, objective, TRAIN, trainCars, speedOf, starsOf, type City, type Person } from './sim'
import { BLOCK, BLOCKS, exits, GRASS as GRASS_TILE, HILL, PAVED, PIER, RAIL, PITCH, ROAD, SAND as SAND_TILE, SIDEWALK, SIZE, TILES, TILE, URBAN, WATER, node, type Building, type Gun, type Vec, type World } from './world'

/** What the city and everything in it look like, as boxes. */

export const GIVER_COLORS = ['#e8743b', '#9b5cf0', '#ffd60a'] as const
/** Each gun's colour where it lies, on the map and in the shop. */
export const GUN_COLORS = { pistol: '#d8d8d8', smg: '#3bd1ff', shotgun: '#ff7a3b' } as const
export const SHOP_COLOR = '#3bd1ff'
const ASPHALT = rgb('#34363d')
const PAVEMENT = rgb('#8d8f94')
const KERB = rgb('#a7a9ad')
const GRASS = rgb('#4e8f3e')
const LINE = rgb('#d8c25a')
const WHITE = rgb('#eeeeee')
const BLACK = rgb('#141414')
const GLASS = rgb('#243241')
const TRUNK = rgb('#6b4a2b')
const SEA = rgb('#2b6f9e')
const SAND = rgb('#d9c48a')
const GRASS_LAND = rgb('#6aa64f')
const GRAVEL = rgb('#c9b98f')
const CONCRETE = rgb('#9a978e')

/** A number from 0 to 1 that depends only on where, for details that must stay put. */
const hash = (x: number, z: number) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

export function cityBoxes(world: World): Boxes {
  const boxes = new Boxes(8192)
  // The sea, far beyond the map.
  boxes.add(SIZE / 2, -2, SIZE / 2, SIZE + 1600, 1.6, SIZE + 1600, 0, SEA)
  land(world, boxes)
  lines(world, boxes)
  // The roads: a square at each crossing, a strip along each road there is.
  for (let j = 0; j <= BLOCKS; j++) {
    for (let i = 0; i <= BLOCKS; i++) {
      const ways = exits(world, i, j)
      if (!ways.length) continue
      const at = node(i, j)
      boxes.add(at.x, -1, at.z, ROAD, 1, ROAD, 0, ASPHALT)
      for (const [di, dj] of ways) {
        if (di < 0 || dj < 0) continue
        const mx = at.x + (di * PITCH) / 2
        const mz = at.z + (dj * PITCH) / 2
        boxes.add(mx, -1, mz, di ? BLOCK : ROAD, 1, dj ? BLOCK : ROAD, 0, ASPHALT)
        // The middle line, dashed, and stripes to cross by at each end.
        for (let d = ROAD / 2 + 2; d < PITCH - ROAD / 2 - 2; d += 5) {
          boxes.add(at.x + di * (d + 1.25), 0, at.z + dj * (d + 1.25), di ? 2.5 : 0.3, 0.03, dj ? 2.5 : 0.3, 0, LINE)
        }
        for (const end of [ROAD / 2 + 1.2, PITCH - ROAD / 2 - 1.2]) {
          for (let s = -ROAD / 2 + 1.5; s < ROAD / 2 - 1; s += 1.6) {
            boxes.add(at.x + di * end + dj * s, 0, at.z + dj * end + di * s, di ? 1.6 : 0.7, 0.03, dj ? 1.6 : 0.7, 0, WHITE)
          }
        }
      }
    }
  }
  for (const park of world.parks) {
    boxes.add((park.x0 + park.x1) / 2, 0, (park.z0 + park.z1) / 2, park.x1 - park.x0, 0.22, park.z1 - park.z0, 0, PAVEMENT)
    boxes.add((park.x0 + park.x1) / 2, 0, (park.z0 + park.z1) / 2, park.x1 - park.x0 - SIDEWALK * 2, 0.3, park.z1 - park.z0 - SIDEWALK * 2, 0, GRASS)
    // A gravel path round it.
    for (const [x, z, sx, sz] of [
      [(park.x0 + park.x1) / 2, park.z0 + 7, park.x1 - park.x0 - 14, 2], [(park.x0 + park.x1) / 2, park.z1 - 7, park.x1 - park.x0 - 14, 2],
      [park.x0 + 7, (park.z0 + park.z1) / 2, 2, park.z1 - park.z0 - 14], [park.x1 - 7, (park.z0 + park.z1) / 2, 2, park.z1 - park.z0 - 14],
    ] as const) boxes.add(x, 0, z, sx, 0.32, sz, 0, GRAVEL)
    // And two across it, corner to corner.
    const w = park.x1 - park.x0 - 14
    const d = park.z1 - park.z0 - 14
    for (const sign of [1, -1]) boxes.add((park.x0 + park.x1) / 2, 0, (park.z0 + park.z1) / 2, Math.hypot(w, d), 0.31, 2, Math.atan2(d, w) * sign, GRAVEL)
  }
  if (world.runway) {
    const r = world.runway
    const along = r.x1 - r.x0 > r.z1 - r.z0
    const cx = (r.x0 + r.x1) / 2
    const cz = (r.z0 + r.z1) / 2
    const length = along ? r.x1 - r.x0 : r.z1 - r.z0
    for (let d = -length / 2 + 12; d < length / 2 - 10; d += 12) boxes.add(along ? cx + d : cx, 0.08, along ? cz : cz + d, along ? 6 : 0.8, 0.03, along ? 0.8 : 6, 0, WHITE)
    for (const end of [-1, 1]) {
      for (let k = -3; k <= 3; k++) {
        const off = k * 3
        boxes.add(along ? cx + end * (length / 2 - 5) : cx + off, 0.08, along ? cz + off : cz + end * (length / 2 - 5), along ? 6 : 1.2, 0.03, along ? 1.2 : 6, 0, WHITE)
      }
    }
  }
  if (world.anchorage) {
    // A cargo ship at anchor, stacked with containers.
    const { x, z } = world.anchorage
    boxes.add(x, -2, z, 52, 6, 14, 0, rgb('#3c4a5c'))
    boxes.add(x + 27, -2, z, 4, 6, 9, Math.PI / 4, rgb('#3c4a5c'))
    boxes.add(x, 4, z, 51, 0.4, 13, 0, rgb('#7a3b2a'))
    boxes.add(x - 20, 4.4, z, 8, 7, 11, 0, WHITE, 1, WINDOWS)
    boxes.add(x - 22, 11.4, z, 2, 4, 2, 0, rgb('#c23b22'))
    for (let k = 0; k < 6; k++) for (let r = 0; r < 2; r++) boxes.add(x - 10 + k * 6, 4.4, z - 3 + r * 6, 5.6, 2.5 + ((k + r) % 3) * 2.5, 5.4, 0, rgb(['#c23b22', '#2f6fb0', '#d9822b', '#2f8f5a'][(k + r * 3) % 4]!))
  }
  for (const pier of world.piers) {
    const cx = (pier.x0 + pier.x1) / 2
    const cz = (pier.z0 + pier.z1) / 2
    boxes.add(cx, -1.2, cz, pier.x1 - pier.x0, 1.5, pier.z1 - pier.z0, 0, CONCRETE)
    for (let x = pier.x0 + 4; x < pier.x1; x += 8) {
      boxes.add(x, 0.3, pier.z0 + 0.5, 0.5, 0.6, 0.5, 0, BLACK)
      boxes.add(x, 0.3, pier.z1 - 0.5, 0.5, 0.6, 0.5, 0, BLACK)
    }
    // The crane's boom out over the water, and its cab.
    boxes.add(pier.x0 + 18, 10, cz, 26, 0.8, 1.2, 0, rgb('#e0b23a'))
    boxes.add(pier.x0 + 6.5, 8.5, cz, 2.6, 2, 2.6, 0, rgb('#c99a2a'))
  }
  for (const block of world.blocks) {
    const { rect } = block
    const cx = (rect.x0 + rect.x1) / 2
    const cz = (rect.z0 + rect.z1) / 2
    if (block.kind === 'city' || block.kind === 'docks' || (block.kind === 'park' && !world.parks.some(p => cx > p.x0 && cx < p.x1 && cz > p.z0 && cz < p.z1))) {
      boxes.add(cx, 0, cz, rect.x1 - rect.x0, 0.22, rect.z1 - rect.z0, 0, PAVEMENT)
      boxes.add(cx, 0, cz, rect.x1 - rect.x0 - 0.4, 0.24, rect.z1 - rect.z0 - 0.4, 0, KERB)
      boxes.add(cx, 0, cz, rect.x1 - rect.x0 - 1, 0.25, rect.z1 - rect.z0 - 1, 0, block.kind === 'docks' ? CONCRETE : PAVEMENT)
      if (block.kind === 'park') boxes.add(cx, 0, cz, rect.x1 - rect.x0 - SIDEWALK * 2, 0.3, rect.z1 - rect.z0 - SIDEWALK * 2, 0, GRASS)
    }
    for (const b of block.buildings) building(boxes, b)
  }
  return boxes
}

/** The highway, the roads out to it, the railway and the footpaths: strips along their curves. */
function lines(world: World, boxes: Boxes) {
  const onBridge = (x: number, z: number) => {
    const tx = Math.floor(x / TILE)
    const tz = Math.floor(z / TILE)
    return tx >= 0 && tz >= 0 && tx < TILES && tz < TILES && world.bridge[tz * TILES + tx] === 1
  }
  const along = (line: Vec[], loop: boolean, each: (x: number, z: number, length: number, a: number, k: number) => void) => {
    const n = line.length
    for (let k = 0; k < (loop ? n : n - 1); k++) {
      const a = line[k]!
      const b = line[(k + 1) % n]!
      each((a.x + b.x) / 2, (a.z + b.z) / 2, Math.hypot(b.x - a.x, b.z - a.z), Math.atan2(b.z - a.z, b.x - a.x), k)
    }
  }
  const road = (line: Vec[], loop: boolean, width: number) => along(line, loop, (x, z, length, a, k) => {
    boxes.add(x, -0.9, z, length + 0.6, 1, width, a, ASPHALT)
    const c = Math.cos(a)
    const s = Math.sin(a)
    for (const side of [1, -1]) boxes.add(x - s * (width / 2 - 0.7) * side, 0.1, z + c * (width / 2 - 0.7) * side, length + 0.6, 0.03, 0.25, a, WHITE)
    if (k % 2 === 0) boxes.add(x, 0.1, z, 2.5, 0.03, 0.3, a, LINE)
    if (onBridge(x, z)) {
      for (const side of [1, -1]) boxes.add(x - s * (width / 2 + 0.2) * side, 0.1, z + c * (width / 2 + 0.2) * side, length + 0.6, 0.9, 0.3, a, rgb('#c9c9c9'))
      if (k % 4 === 0) boxes.add(x, -4, z, 2, 4, width * 0.6, a, CONCRETE)
    }
  })
  if (world.highway.length) road(world.highway, world.highwayLoop, 14)
  for (const spoke of world.spokes) road(spoke, false, 12)
  if (world.rail.length) {
    along(world.rail, world.railLoop, (x, z, length, a, k) => {
      const c = Math.cos(a)
      const s = Math.sin(a)
      const bridge = onBridge(x, z)
      boxes.add(x, bridge ? -1 : -0.6, z, length + 0.4, bridge ? 1.2 : 0.78, 4.4, a, bridge ? CONCRETE : rgb('#7d7468'))
      for (let m = -length / 2 + 1; m < length / 2; m += 2) boxes.add(x + c * m, 0.18, z + s * m, 0.5, 0.1, 3, a, rgb('#5a3f2a'))
      for (const side of [1, -1]) boxes.add(x - s * 0.75 * side, 0.28, z + c * 0.75 * side, length + 0.2, 0.14, 0.16, a, rgb('#b8bcc2'))
      if (bridge && k % 4 === 0) boxes.add(x, -4, z, 1.6, 3.2, 3, a, CONCRETE)
    })
  }
  for (const path of world.paths) {
    along(path, false, (x, z, length, a) => {
      const tx = Math.floor(x / TILE)
      const tz = Math.floor(z / TILE)
      if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) return
      const k = tz * TILES + tx
      const g = world.ground[k]!
      if (g === WATER || g === URBAN || g === PAVED || g === RAIL) return
      const top = g === HILL ? Math.max(2, Math.round(world.height[k]! / 2) * 2) : g === SAND_TILE ? 0.02 : 0.06
      boxes.add(x, top, z, length + 0.5, 0.06, 1.8, a, shade(GRAVEL, 0.95))
    })
  }
}

function building(boxes: Boxes, b: Building) {
  const bx = (b.x0 + b.x1) / 2
  const bz = (b.z0 + b.z1) / 2
  const w = b.x1 - b.x0
  const d = b.z1 - b.z0
  const color = rgb(b.color)
  switch (b.kind) {
    case 'tree': {
      const base = b.base ?? 0.3
      boxes.add(bx, base, bz, 0.5, 2, 0.5, 0, TRUNK)
      boxes.add(bx, base + 1.7, bz, 2.6, b.h - 2, 2.6, hash(bx, bz), color)
      return
    }
    case 'pond':
      boxes.add(bx, 0, bz, w + 1.6, 0.33, d + 1.6, 0, SAND)
      boxes.add(bx, 0, bz, w, 0.36, d, 0, rgb(b.color))
      return
    case 'container': {
      const levels = Math.round(b.h / 2.6)
      for (let k = 0; k < levels; k++) boxes.add(bx, 0.25 + k * 2.6, bz, w, 2.5, d, 0, shade(color, k % 2 ? 0.85 : 1))
      return
    }
    case 'crane':
      boxes.add(bx, 0.3, bz, w, b.h, d, 0, color)
      return
    case 'ship':
      boxes.add(bx, -1.5, bz, w, b.h + 1.5, d, 0, color)
      boxes.add(bx, b.h, bz, w - 1, 0.3, d - 1, 0, rgb('#8a7a5a'))
      boxes.add(b.x0 + 5, b.h, bz, 6, 5, d - 1.5, 0, WHITE, 1, WINDOWS)
      boxes.add(b.x0 + 4, b.h + 5, bz, 1.6, 3, 1.6, 0, rgb('#222222'))
      for (let x = b.x0 + 12; x < b.x1 - 3; x += 6.5) boxes.add(x, b.h + 0.3, bz, 6, 2.5, d - 2, 0, rgb(['#c23b22', '#2f6fb0', '#d9822b', '#2f8f5a'][Math.floor(x) % 4]!))
      return
    case 'fence':
      boxes.add(bx, 0.08, bz, w, b.h, d, 0, color)
      return
    case 'hangar': {
      boxes.add(bx, 0.08, bz, w, b.h, d, 0, color)
      // A rounded roof, in steps, and a big door.
      const across = w < d
      for (let k = 1; k <= 3; k++) boxes.add(bx, b.h + (k - 1) * 0.8, bz, across ? w - k * w * 0.22 : w, 0.8, across ? d : d - k * d * 0.22, 0, shade(color, 0.9 - k * 0.06))
      if (across) boxes.add(b.x1 + 0.05, 0.08, bz, 0.2, b.h * 0.8, d * 0.7, 0, shade(color, 0.5))
      else boxes.add(bx, 0.08, b.z1 + 0.05, w * 0.7, b.h * 0.8, 0.2, 0, shade(color, 0.5))
      return
    }
    case 'tower':
      boxes.add(bx, 0.08, bz, w, b.h, d, 0, color)
      boxes.add(bx, b.h, bz, w + 2, 2.2, d + 2, 0, GLASS)
      boxes.add(bx, b.h + 2.2, bz, w + 2.4, 0.4, d + 2.4, 0, shade(color, 0.7))
      boxes.add(bx, b.h + 2.6, bz, 0.3, 2, 0.3, 0, rgb('#ff3b3b'), 1, GLOW)
      return
    case 'warehouse':
      boxes.add(bx, 0.25, bz, w, b.h, d, 0, color)
      for (let z = b.z0 + 1; z < b.z1; z += 2) boxes.add(bx, b.h + 0.25, z, w, 0.2, 0.8, 0, shade(color, 0.8))
      boxes.add(b.x1 + 0.05, 0.25, bz, 0.2, 4.5, d * 0.4, 0, shade(color, 0.5))
      return
    default:
      break
  }
  boxes.add(bx, 0.25, bz, w, b.h, d, 0, color, 1, WINDOWS)
  const top = b.h + 0.25
  boxes.add(bx, top, bz, w - 0.6, 0.5, d - 0.6, 0, shade(color, 0.72))
  if (b.kind === 'house') {
    // Something on the roof now and then.
    if (hash(bx, bz) > 0.4) boxes.add(bx + (hash(bz, bx) - 0.5) * w * 0.5, top, bz + (hash(bx + 1, bz) - 0.5) * d * 0.5, 2, 1.4, 2, 0, rgb('#9aa0a6'))
    if (hash(bx + 3, bz) > 0.75) boxes.add(bx - w * 0.25, top, bz - d * 0.2, 1, 3, 1, 0, rgb('#5a5f66'))
  } else if (b.kind === 'hospital') {
    boxes.add(bx, top + 0.5, bz, 8, 0.15, 2.4, 0, rgb('#e23c3c'), 1, GLOW)
    boxes.add(bx, top + 0.5, bz, 2.4, 0.15, 8, 0, rgb('#e23c3c'), 1, GLOW)
  } else if (b.kind === 'police') {
    boxes.add(bx, top + 0.5, bz, w - 3, 0.6, 1, 0, rgb('#2f6bff'), 1, GLOW)
  } else if (b.kind === 'bank') {
    // Columns along its front, steps, and a golden sign.
    for (let x = b.x0 + 2; x < b.x1 - 1; x += 4) boxes.add(x, 0.25, b.z1 + 1.2, 1, 7, 1, 0, rgb('#efe9d6'))
    boxes.add(bx, 7.25, b.z1 + 1.2, w, 1, 2.6, 0, rgb('#efe9d6'))
    boxes.add(bx, 0.25, b.z1 + 1.5, w * 0.6, 0.3, 3, 0, rgb('#cfc8b2'))
    boxes.add(bx, 8.5, b.z1 + 2.55, w * 0.4, 1, 0.2, 0, rgb('#ffd60a'), 1, GLOW)
  } else if (b.kind === 'firestation') {
    // Three big doors, a red stripe and a siren on top.
    for (const k of [-1, 0, 1]) boxes.add(bx + k * w * 0.28, 0.25, b.z1 + 0.05, w * 0.22, 5, 0.2, 0, rgb('#d9d4c8'))
    boxes.add(bx, 6, b.z1 + 0.1, w, 0.6, 0.2, 0, rgb('#ffd60a'), 1, GLOW)
  } else if (b.kind === 'garage' || b.kind === 'spray' || b.kind === 'gunshop') {
    boxes.add(bx, 0.25, b.z1 + 0.05, w * 0.5, 4, 0.2, 0, shade(color, 0.5))
    if (b.kind === 'gunshop') boxes.add(bx, 4.5, b.z1 + 0.1, w * 0.6, 0.8, 0.2, 0, rgb(SHOP_COLOR), 1, GLOW)
    if (b.kind === 'spray') boxes.add(bx, 4.5, b.z1 + 0.1, w * 0.6, 0.8, 0.2, 0, rgb('#ff4fd8'), 1, GLOW)
  }
}

/** The colour of a hill's square by its height: meadow, scrub, rock, then snow at the top. */
/** Soft patches of lighter and darker ground, 0 to 2, that follow no grid. */
const tintOf = (tx: number, tz: number) => {
  const n = Math.sin(tx * 0.21 + 1.3) * Math.cos(tz * 0.17 + 0.4) + 0.55 * Math.sin((tx + tz) * 0.11 + 2) + 0.35 * Math.sin(tx * 0.53 - tz * 0.41)
  return n > 0.55 ? 2 : n > -0.35 ? 1 : 0
}
const TINTS = [0.9, 1, 1.07]
function hillColor(h: number, tx: number, tz: number): Rgb {
  const tint = TINTS[tintOf(tx, tz)]!
  const base = h < 6 ? '#5f9a46' : h < 12 ? '#4c8438' : h < 20 ? '#6e6a52' : h < 36 ? '#86837b' : '#e9eef1'
  return shade(rgb(base), tint)
}

/** The land outside the city, square by square, runs of the same kind along a row made one box. */
function land(world: World, boxes: Boxes) {
  for (let tz = 0; tz < TILES; tz++) {
    let tx = 0
    while (tx < TILES) {
      const k = tz * TILES + tx
      const g = world.ground[k]!
      if (g === WATER || g === URBAN || g === PIER) { tx++; continue }
      const step = g === HILL ? Math.max(2, Math.round(world.height[k]! / 2) * 2) : 0
      const color = g === HILL ? hillColor(step, tx, tz) : g === PAVED ? CONCRETE : g === RAIL ? shade(GRAVEL, 0.8) : shade(g === SAND_TILE ? SAND : GRASS_LAND, TINTS[tintOf(tx, tz)]!)
      let end = tx + 1
      while (end < TILES) {
        const n = tz * TILES + end
        const same = world.ground[n] === g && (g !== HILL || (Math.max(2, Math.round(world.height[n]! / 2) * 2) === step && tintOf(end, tz) === tintOf(tx, tz))) && tintOf(end, tz) === tintOf(tx, tz)
        if (!same) break
        end++
      }
      const top = g === HILL ? step : g === SAND_TILE ? 0.02 : g === PAVED || g === RAIL ? 0.08 : 0.06
      boxes.add(((tx + end) / 2) * TILE, -1.5, (tz + 0.5) * TILE, (end - tx) * TILE, top + 1.5, TILE, 0, color)
      // Bushes, flowers and stones here and there, where nothing grows tall.
      for (let t = tx; t < end; t++) {
        const r = hash(t * 7.13, tz * 3.71)
        const x = (t + hash(tz, t)) * TILE
        const z = (tz + hash(t + 0.5, tz)) * TILE
        if (g === GRASS_TILE && r < 0.07) boxes.add(x, top, z, 1.4, 0.9, 1.2, r * 40, shade(rgb('#3f7a34'), 0.9 + r))
        else if (g === GRASS_TILE && r < 0.1) boxes.add(x, top, z, 0.35, 0.3, 0.35, 0, rgb(['#f2e14b', '#f28fb0', '#ffffff', '#b98ff2'][Math.floor(r * 400) % 4]!))
        else if ((g === HILL && r < 0.05) || (g === SAND_TILE && r < 0.025)) boxes.add(x, top, z, 1.2 + r * 10, 0.7, 1 + r * 8, r * 30, rgb('#8d8a84'))
      }
      tx = end
    }
  }
}

const hurt = (color: Rgb, part: number): Rgb => shade(color, 0.35 + 0.65 * part)

/** Everything that moves, near the camera: [solid] boxes, and see-through ones in [clear]. */
export function movingBoxes(city: City, solid: Boxes, see: Boxes, focus: { x: number; z: number }, range: number) {
  solid.clear()
  see.clear()
  const near = (x: number, z: number) => Math.abs(x - focus.x) < range && Math.abs(z - focus.z) < range
  const t = city.time
  const stars = starsOf(city.heat)
  for (const car of city.cars) {
    if (!near(car.x, car.z)) continue
    const spec = CARS[car.kind]
    if (car.kind === 'fire' || car.kind === 'tank' || car.kind === 'plane' || car.kind === 'boat') {
      special(city, car, solid, see)
      continue
    }
    const part = Math.max(0, car.hp / spec.hp)
    const body = car.wreck ? rgb('#2b2522') : hurt(rgb(car.color), 0.4 + 0.6 * part)
    const c = Math.cos(car.a)
    const s = Math.sin(car.a)
    const at = (along: number, aside: number) => [car.x + c * along - s * aside, car.z + s * along + c * aside] as const
    see.add(car.x + 0.4, 0.02, car.z + 0.4, spec.length + 0.3, 0.02, spec.width + 0.3, car.a, BLACK, 0.35)
    const high = car.kind === 'van' ? 1.6 : 0.9
    solid.add(car.x, 0.35, car.z, spec.length, high, spec.width, car.a, body)
    const [cx, cz] = at(car.kind === 'van' ? 0.9 : -0.3, 0)
    const cabin = car.kind === 'van' ? spec.length * 0.35 : spec.length * 0.5
    if (car.kind !== 'van') solid.add(cx, 0.35 + high, cz, cabin, 0.7, spec.width - 0.3, car.a, car.wreck ? BLACK : GLASS)
    else solid.add(cx + c * 0.9, 0.35 + 0.7, cz + s * 0.9, 0.3, 0.6, spec.width - 0.2, car.a, GLASS)
    if (car.kind === 'police') {
      solid.add(car.x + c * 1.4, 0.36, car.z + s * 1.4, 1, high + 0.01, spec.width + 0.02, car.a, BLACK)
      solid.add(car.x - c * 1.6, 0.36, car.z - s * 1.6, 0.8, high + 0.01, spec.width + 0.02, car.a, BLACK)
      const flash = car.chase && stars > 0 && !car.wreck ? Math.floor(t * 6) % 2 : -1
      const [lx, lz] = at(-0.3, spec.width * 0.2)
      const [rx, rz] = at(-0.3, -spec.width * 0.2)
      solid.add(lx, 1.95 + 0.05, lz, 0.5, 0.25, 0.6, car.a, flash === 0 ? rgb('#ff2a2a') : rgb('#7a1a1a'), 1, flash === 0 ? GLOW : 0)
      solid.add(rx, 1.95 + 0.05, rz, 0.5, 0.25, 0.6, car.a, flash === 1 ? rgb('#2a6bff') : rgb('#1a2a7a'), 1, flash === 1 ? GLOW : 0)
    } else if (car.kind === 'sports' || car.kind === 'gold') {
      const [sx, sz] = at(-spec.length / 2 + 0.3, 0)
      solid.add(sx, 0.35 + high, sz, 0.4, 0.25, spec.width, car.a, shade(body, 0.7))
    }
    // Wheels, and lights at both ends.
    for (const along of [spec.length / 2 - 0.9, -spec.length / 2 + 0.9]) {
      for (const aside of [spec.width / 2, -spec.width / 2]) {
        const [wx, wz] = at(along, aside)
        solid.add(wx, 0, wz, 0.9, 0.8, 0.3, car.a, BLACK)
      }
    }
    if (!car.wreck) {
      for (const aside of [spec.width / 2 - 0.35, -spec.width / 2 + 0.35]) {
        const [fx, fz] = at(spec.length / 2, aside)
        solid.add(fx, 0.55, fz, 0.1, 0.3, 0.4, car.a, rgb('#fff6c8'), 1, GLOW)
        const [bx, bz] = at(-spec.length / 2, aside)
        solid.add(bx, 0.55, bz, 0.1, 0.3, 0.4, car.a, rgb('#c21d1d'), 1, GLOW)
      }
    }
  }
  if (city.world.rail.length > 1) {
    trainCars(city.world, city.train).forEach((at, k) => {
      if (!near(at.x, at.z)) return
      const c = Math.cos(at.a)
      const s = Math.sin(at.a)
      const engine = k === 0
      see.add(at.x + 0.5, 0.3, at.z + 0.5, TRAIN.length, 0.02, 3.4, at.a, BLACK, 0.3)
      solid.add(at.x, 0.3, at.z, TRAIN.length - 0.6, 0.6, 2.8, at.a, BLACK)
      solid.add(at.x, 0.9, at.z, TRAIN.length, 2.8, 3, at.a, rgb(engine ? '#c8281e' : '#2f6fb0'), 1, engine ? 0 : WINDOWS)
      solid.add(at.x, 3.7, at.z, TRAIN.length - 0.4, 0.35, 2.6, at.a, rgb(engine ? '#8a1c14' : '#d9d9d9'))
      if (engine) {
        solid.add(at.x + c * (TRAIN.length / 2 - 1.2), 2.2, at.z + s * (TRAIN.length / 2 - 1.2), 1.6, 1.2, 3.02, at.a, GLASS)
        for (const side of [1, -1]) solid.add(at.x + c * (TRAIN.length / 2) - s * side, 1.2, at.z + s * (TRAIN.length / 2) + c * side, 0.12, 0.4, 0.5, at.a, rgb('#fff6c8'), 1, GLOW)
      }
    })
  }
  const people: Person[] = city.car < 0 ? [...city.people, city.player] : city.people
  for (const p of people) {
    if (!near(p.x, p.z)) continue
    const shirt = rgb(p.shirt)
    const skin = rgb(p.skin)
    const legs = p.role === 'cop' ? rgb('#16244f') : p.role === 'gang' ? rgb('#222222') : rgb('#3a3f55')
    const c = Math.cos(p.a)
    const s = Math.sin(p.a)
    if (p.down >= 0) {
      solid.add(p.x, 0, p.z, 1.7, 0.4, 0.6, p.a, shirt)
      solid.add(p.x + c * 1, 0, p.z + s * 1, 0.45, 0.4, 0.45, p.a, skin)
      continue
    }
    see.add(p.x + 0.2, 0.02, p.z + 0.2, 0.9, 0.02, 0.9, 0, BLACK, Math.max(0.1, 0.3 - p.y * 0.1))
    const lift = p.y
    const swing = p.y > 0 ? 0.25 : Math.sin(p.stride * 2.2) * 0.35
    for (const side of [1, -1]) {
      const lx = p.x - s * 0.17 * side + c * swing * side
      const lz = p.z + c * 0.17 * side + s * swing * side
      solid.add(lx, lift, lz, 0.28, 0.8, 0.26, p.a, legs)
    }
    solid.add(p.x, lift + 0.8, p.z, 0.45, 0.75, 0.75, p.a, shirt)
    solid.add(p.x, lift + 1.55, p.z, 0.42, 0.42, 0.42, p.a, skin)
    if (p.role === 'cop') solid.add(p.x, 1.95, p.z, 0.5, 0.14, 0.5, p.a, rgb('#16244f'))
    if (p.role === 'gang') solid.add(p.x - c * 0.05, 1.93, p.z - s * 0.05, 0.48, 0.12, 0.48, p.a, shade(shirt, 0.6))
    if (p.role === 'player') solid.add(p.x, lift + 1.97, p.z, 0.44, 0.1, 0.44, p.a, rgb('#2a2a2a'))
    if (p.role !== 'civ' && (p.role !== 'player' || city.weapon !== 'fists')) solid.add(p.x + c * 0.45, lift + 1.05, p.z + s * 0.45, 0.5, 0.15, 0.15, p.a, BLACK)
    if (p.role === 'player' && city.chute && p.y > 0) {
      solid.add(p.x, lift + 3.4, p.z, 3.6, 0.4, 3.6, p.a, rgb('#ff7a3b'))
      solid.add(p.x, lift + 3.8, p.z, 2.4, 0.3, 2.4, p.a, rgb('#ffd60a'))
    }
    if (p.mission) see.add(p.x, 2.6, p.z, 0.5, 0.5, 0.5, t * 3, rgb('#ff3b3b'), 0.9, GLOW)
  }
  for (const bullet of city.bullets) {
    const a = Math.atan2(bullet.dz, bullet.dx)
    if (bullet.kind === 'water') see.add(bullet.x, 1.4, bullet.z, 1.6, 0.4, 0.4, a, rgb('#8fd6ff'), 0.7)
    else if (bullet.kind === 'shell') solid.add(bullet.x, 1.9, bullet.z, 1, 0.35, 0.35, a, rgb('#ffb02e'), 1, GLOW)
    else solid.add(bullet.x, 1.15, bullet.z, 0.8, 0.12, 0.12, a, rgb('#fff27a'), 1, GLOW)
  }
  for (const pickup of city.pickups) {
    if (!near(pickup.x, pickup.z)) continue
    if (pickup.weapon) gunLying(solid, pickup.x, pickup.z, pickup.weapon, t)
    else solid.add(pickup.x, 0.4 + Math.sin(t * 4 + pickup.x) * 0.2, pickup.z, 0.8, 0.5, 0.5, t * 2, rgb('#3ddc84'), 1, GLOW)
  }
  for (const fx of city.fx) {
    const k = fx.t / fx.life
    if (fx.kind === 'boom') {
      const size = 2 + k * 9
      see.add(fx.x, 0.2, fx.z, size, size * 0.7, size, k, rgb(k < 0.3 ? '#fff2a8' : '#ff7a1a'), 0.85 * (1 - k), GLOW)
    } else if (fx.kind === 'fire') {
      see.add(fx.x, fx.y + k * 2, fx.z, 0.9 * (1 - k) + 0.2, 0.9 * (1 - k) + 0.2, 0.9 * (1 - k) + 0.2, k, rgb(k < 0.5 ? '#ffb02e' : '#ff4a1a'), 0.9, GLOW)
    } else if (fx.kind === 'smoke') {
      const size = 0.8 + k * 1.5
      see.add(fx.x, fx.y + k * 4, fx.z, size, size, size, k, rgb('#5a5a5a'), 0.5 * (1 - k))
    } else if (fx.kind === 'splash') {
      see.add(fx.x, fx.y + k, fx.z, 0.6 + k, 0.6 + k, 0.6 + k, k, rgb('#bfe8ff'), 0.7 * (1 - k))
    } else {
      see.add(fx.x, fx.y, fx.z, 0.5, 0.5, 0.5, 0, rgb(fx.kind === 'flash' ? '#fff27a' : '#ffd27a'), 1 - k, GLOW)
    }
  }
  markers(city, solid, see)
}

/** A fire engine, a tank, a plane or a boat. */
function special(city: City, car: Car, solid: Boxes, see: Boxes) {
  const spec = CARS[car.kind]
  const t = city.time
  const part = Math.max(0, car.hp / spec.hp)
  const body = car.wreck ? rgb('#2b2522') : hurt(rgb(car.color), 0.4 + 0.6 * part)
  const c = Math.cos(car.a)
  const s = Math.sin(car.a)
  const at = (along: number, aside: number) => [car.x + c * along - s * aside, car.z + s * along + c * aside] as const
  const alt = car.alt ?? 0
  const lights = !car.wreck
  if (car.kind === 'boat') {
    const bob = Math.sin(t * 2 + car.x) * 0.08
    see.add(car.x, -0.05, car.z, spec.length + 1.5, 0.02, spec.width + 1.2, car.a, WHITE, Math.min(0.5, Math.hypot(car.vx, car.vz) / 30))
    solid.add(car.x, -0.5 + bob, car.z, spec.length, 1.1, spec.width, car.a, body)
    const [bx, bz] = at(spec.length / 2 + 0.4, 0)
    solid.add(bx, -0.3 + bob, bz, 1.2, 0.8, spec.width * 0.5, car.a + Math.PI / 4, body)
    solid.add(car.x, 0.6 + bob, car.z, spec.length - 0.6, 0.15, spec.width - 0.5, car.a, rgb('#b5894e'))
    const [wx, wz] = at(0.4, 0)
    solid.add(wx, 0.75 + bob, wz, 1.4, 1, spec.width - 0.8, car.a, GLASS)
    const [mx, mz] = at(-spec.length / 2 - 0.2, 0)
    solid.add(mx, 0 + bob, mz, 0.6, 1, 0.6, car.a, BLACK)
    // Loot from the ship, stacked behind.
    if (city.mission?.kind === 'ship' && city.mission.stage === 3 && city.mission.car === car.id) {
      for (const along of [-1.2, -2.3]) {
        const [kx, kz] = at(along, 0)
        solid.add(kx, 0.75 + bob, kz, 1, 0.9, 1.6, car.a, rgb('#b5894e'))
      }
    }
    return
  }
  if (car.kind === 'plane') {
    const y = 0.6 + alt
    // Its shadow on the ground, smaller and fainter the higher it flies.
    const shrink = Math.max(0.4, 1 - alt / 50)
    see.add(car.x + alt * 0.3, 0.05, car.z + alt * 0.3, spec.length * shrink, 0.02, 10 * shrink, car.a, BLACK, 0.3 * shrink)
    solid.add(car.x, y, car.z, spec.length, 1.4, spec.width, car.a, body)
    const [nx, nz] = at(spec.length / 2 + 0.3, 0)
    solid.add(nx, y + 0.2, nz, 0.6, 1, 1.2, car.a, shade(body, 0.8))
    // The propeller, turning.
    if (lights) solid.add(nx + c * 0.4, y + 0.7, nz + s * 0.4, 0.1, 0.25, 2.4, car.a + Math.sin(t * 40) * 0.3, BLACK)
    const [cx, cz] = at(1.6, 0)
    solid.add(cx, y + 1.4, cz, 1.8, 0.6, 1.4, car.a, GLASS)
    const [wx, wz] = at(0.8, 0)
    solid.add(wx, y + 1, wz, 2.2, 0.25, 11, car.a, rgb('#d23b3b'))
    const [tx, tz] = at(-spec.length / 2 + 0.6, 0)
    solid.add(tx, y + 0.8, tz, 1.2, 0.2, 4, car.a, rgb('#d23b3b'))
    solid.add(tx, y + 1, tz, 1.2, 1.6, 0.2, car.a, rgb('#d23b3b'))
    if (alt < 0.5) for (const aside of [1.4, -1.4]) {
      const [gx, gz] = at(1, aside)
      solid.add(gx, 0, gz, 0.6, 0.6, 0.3, car.a, BLACK)
    }
    if (lights) {
      const blink = Math.floor(t * 2) % 2 === 0
      const [lx, lz] = at(0.8, 5.5)
      const [rx, rz] = at(0.8, -5.5)
      solid.add(lx, y + 1, lz, 0.3, 0.3, 0.3, 0, rgb(blink ? '#3bff6a' : '#145a24'), 1, blink ? GLOW : 0)
      solid.add(rx, y + 1, rz, 0.3, 0.3, 0.3, 0, rgb(blink ? '#ff3b3b' : '#5a1414'), 1, blink ? GLOW : 0)
    }
    return
  }
  see.add(car.x + 0.4, 0.02, car.z + 0.4, spec.length + 0.3, 0.02, spec.width + 0.3, car.a, BLACK, 0.35)
  if (car.kind === 'tank') {
    // Tracks, the hull, and a turret with its long gun.
    for (const aside of [spec.width / 2 - 0.4, -spec.width / 2 + 0.4]) {
      const [kx, kz] = at(0, aside)
      solid.add(kx, 0, kz, spec.length, 1, 0.8, car.a, BLACK)
    }
    solid.add(car.x, 0.6, car.z, spec.length - 0.6, 1, spec.width - 1.4, car.a, body)
    const [tx, tz] = at(-0.4, 0)
    solid.add(tx, 1.6, tz, 3, 1, 2.2, car.a, shade(body, 1.1))
    const [gx, gz] = at(2.2, 0)
    solid.add(gx, 1.95, gz, 3.6, 0.3, 0.3, car.a, shade(body, 0.7))
    const [hx, hz] = at(-0.9, 0.5)
    solid.add(hx, 2.6, hz, 0.8, 0.2, 0.8, car.a, shade(body, 0.8))
    return
  }
  // The fire engine: a long red truck with a ladder, lights flashing while someone drives it.
  const high = 1.7
  solid.add(car.x, 0.4, car.z, spec.length, high, spec.width, car.a, body)
  const [cx, cz] = at(spec.length / 2 - 1.1, 0)
  solid.add(cx, 0.4 + high * 0.45, cz, 0.3, high * 0.45, spec.width - 0.2, car.a, GLASS)
  const [lx, lz] = at(-0.6, 0)
  solid.add(lx, 0.4 + high, lz, spec.length - 2.6, 0.25, 1, car.a, rgb('#d9d9d9'))
  for (let k = -2; k <= 2; k++) {
    const [rx, rz] = at(-0.6 + k * 1, 0)
    solid.add(rx, 0.4 + high + 0.25, rz, 0.15, 0.1, 1, car.a, rgb('#9aa0a6'))
  }
  const [sx, sz] = at(0, 0)
  solid.add(sx, 0.9, sz, spec.length - 0.4, 0.2, spec.width + 0.04, car.a, WHITE)
  const on = car.driver === 'player' && lights
  const flash = on ? Math.floor(t * 7) % 2 : -1
  for (const [side, k] of [[1, 0], [-1, 1]] as const) {
    const [fx, fz] = at(spec.length / 2 - 1.1, side * 0.7)
    solid.add(fx, 0.4 + high, fz, 0.5, 0.3, 0.5, car.a, flash === k ? rgb('#ff2a2a') : rgb('#7a1a1a'), 1, flash === k ? GLOW : 0)
  }
  for (const along of [spec.length / 2 - 1.2, -spec.length / 2 + 1.4, -spec.length / 2 + 2.6]) {
    for (const aside of [spec.width / 2, -spec.width / 2]) {
      const [wx, wz] = at(along, aside)
      solid.add(wx, 0, wz, 1.1, 1, 0.35, car.a, BLACK)
    }
  }
}

/** A gun lying about: a turning shape in its colour, with a faint glow under it. */
function gunLying(solid: Boxes, x: number, z: number, gun: Gun, t: number) {
  const color = rgb(GUN_COLORS[gun])
  const y = 0.6 + Math.sin(t * 3 + x) * 0.15
  const length = gun === 'pistol' ? 0.7 : 1.3
  solid.add(x, y, z, length, 0.22, 0.22, t * 1.5, color, 1, GLOW)
  solid.add(x - Math.cos(t * 1.5) * length * 0.3, y - 0.3, z - Math.sin(t * 1.5) * length * 0.3, 0.2, 0.32, 0.2, t * 1.5, color, 1, GLOW)
  solid.add(x, 0.27, z, 1.4, 0.04, 1.4, t, color, 1, GLOW)
}

function beam(see: Boxes, solid: Boxes, x: number, z: number, color: Rgb, t: number, height = 18) {
  const pulse = 0.25 + 0.1 * Math.sin(t * 4)
  see.add(x, 0, z, 2.6, height, 2.6, t * 0.6, color, pulse, GLOW)
  solid.add(x, 0.26, z, 4.2, 0.06, 4.2, t * 0.6, color, 1, GLOW)
}

function markers(city: City, solid: Boxes, see: Boxes) {
  const t = city.time
  const { world } = city
  const mission = city.mission
  if (!mission && !city.out) {
    world.givers.forEach((spot, giver) => beam(see, solid, spot.x, spot.z, rgb(GIVER_COLORS[giver]!), t))
  }
  if (city.heat > 0) beam(see, solid, world.spray.x, world.spray.z, rgb('#ff4fd8'), t, 8)
  beam(see, solid, world.gunshop.x, world.gunshop.z, rgb(SHOP_COLOR), t, 6)
  world.stashes.forEach((stash, k) => {
    if (!city.stashes[k] && Math.abs(stash.x - city.player.x) < 120 && Math.abs(stash.z - city.player.z) < 120) gunLying(solid, stash.x, stash.z, stash.weapon, t)
  })
  const goal = objective(city)
  const target = goal.target
  if (target && mission && mission.kind !== 'hit') {
    if (mission.kind === 'race') {
      // The gate: two posts and a band across.
      const a = Math.atan2(target.z - city.player.z, target.x - city.player.x)
      for (const side of [1, -1]) solid.add(target.x - Math.sin(a) * 5 * side, 0, target.z + Math.cos(a) * 5 * side, 0.6, 4, 0.6, a, rgb('#ffd60a'), 1, GLOW)
      see.add(target.x, 3.4, target.z, 0.4, 0.6, 10, a, rgb('#ffd60a'), 0.8, GLOW)
    } else {
      beam(see, solid, target.x, target.z, rgb('#ffd60a'), t, mission.kind === 'boost' && mission.stage === 0 ? 8 : 18)
    }
  }
  // An arrow at the player's feet towards where to go.
  if (target && !city.out) {
    const from = city.car >= 0 ? city.cars.find(car => car.id === city.car) ?? city.player : city.player
    const d = Math.hypot(target.x - from.x, target.z - from.z)
    if (d > 8) {
      const a = Math.atan2(target.z - from.z, target.x - from.x)
      const r = city.car >= 0 ? 4.4 : 2.4
      const tip = { x: from.x + Math.cos(a) * r, z: from.z + Math.sin(a) * r }
      for (const side of [1, -1]) {
        const wing = a + side * 2.5
        solid.add(tip.x + Math.cos(wing) * 0.45, 0.3, tip.z + Math.sin(wing) * 0.45, 1, 0.12, 0.22, a - side * 0.65, rgb('#ffd60a'), 1, GLOW)
      }
    }
  }
}

/** Where the camera looks and from how high: higher the faster the player goes. */
export function cameraHeight(city: City): number {
  const car = city.car >= 0 ? city.cars.find(c => c.id === city.car) : undefined
  if (car?.kind === 'plane') return 40 + (car.alt ?? 0) * 1.6 + Math.min(20, speedOf(car) * 0.4)
  if (city.chute) return 36 + city.player.y
  return car ? 36 + Math.min(34, speedOf(car) * 1.1) : 36
}

