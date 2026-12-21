import { BEAM, Boxes, FLARE, GLOW, LAMP, mix, POOL, rgb, SEA, shade, WINDOWS, type Frame, type Light, type Mesh, type Rgb } from './engine'
import { CARS, type Car, objective, playerCar, signal, TRAIN, trainCars, speedOf, starsOf, type City, type Person } from './sim'
import { BLOCK, BLOCKS, exits, GRASS as GRASS_TILE, HILL, PAVED, PIER, RAIL, PITCH, ROAD, SAND as SAND_TILE, SIDEWALK, SIZE, TILES, TILE, URBAN, WATER, node, cornerHeights, surface, decksAt, deckTop, TRAIN_LENGTH, CLEAR, STEP, HIGHWAY_HALF, type Building, type Gun, type Station, type Vec, type World, type District } from './world'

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
const SEA_BLUE = rgb('#2b6f9e')
const SAND = rgb('#d9c48a')
const GRASS_LAND = rgb('#6aa64f')
const GRAVEL = rgb('#c9b98f')
const CONCRETE = rgb('#9a978e')

/** A number from 0 to 1 that depends only on where, for details that must stay put. */
const hash = (x: number, z: number) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

/** What never moves: the land, the shadows on it, and the city's shapes, its lamps' light and the sea. */
export function cityScene(world: World): { land: Mesh; shadows: Mesh; solid: Boxes; glow: Boxes; see: Boxes } {
  const boxes = new Boxes(8192)
  const glow = new Boxes(2048)
  const see = new Boxes(16)
  // The sea, far beyond the map, the sea floor under it.
  see.add(SIZE / 2, -1.4, SIZE / 2, SIZE + 1600, 1, SIZE + 1600, 0, SEA_BLUE, 0.84, SEA)
  boxes.add(SIZE / 2, -40, SIZE / 2, SIZE + 1600, 36.8, SIZE + 1600, 0, rgb('#4f5a4a'))
  landDetails(world, boxes)
  lines(world, boxes)
  lamps(world, boxes, glow)
  signalPosts(world, boxes)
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
      if (block.district === 'suburb') {
        // Lawns, and a drive from each house out to the street.
        boxes.add(cx, 0, cz, rect.x1 - rect.x0 - SIDEWALK * 2, 0.3, rect.z1 - rect.z0 - SIDEWALK * 2, 0, shade(GRASS, 1.12))
        for (const b of block.buildings) {
          if (b.kind !== 'house') continue
          const north = b.z0 - rect.z0 < rect.z1 - b.z1
          const x = b.x0 + (b.x1 - b.x0) * 0.25
          const z0 = north ? rect.z0 + SIDEWALK : b.z1
          const z1 = north ? b.z0 : rect.z1 - SIDEWALK
          boxes.add(x, 0, (z0 + z1) / 2, 3, 0.32, z1 - z0, 0, rgb('#b9b4a8'))
        }
      }
      if (block.district === 'shady') boxes.add(cx, 0, cz, rect.x1 - rect.x0 - SIDEWALK * 2, 0.27, rect.z1 - rect.z0 - SIDEWALK * 2, 0, rgb('#5e5a50'))
    }
    for (const b of block.buildings) {
      building(world, boxes, b, block.district)
      if (b.kind === 'barrel') glow.add((b.x0 + b.x1) / 2, 0.29, (b.z0 + b.z1) / 2, 9, 0.01, 9, 0, rgb('#ff8a3a'), 0.6, POOL)
    }
  }
  deckBoxes(world, boxes, glow)
  return { land: merge(landMesh(world), deckMesh(world)), shadows: shadowMesh(world), solid: boxes, glow, see }
}

/** The railway and the footpaths: strips along their curves. */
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
  for (const station of world.stations) stationBoxes(station, boxes)
  if (!world.railLoop && world.rail.length > 1) {
    // Buffer stops at both ends of the line.
    for (const end of [0, world.rail.length - 1]) {
      const tip = world.rail[end]!
      const from = world.rail[end === 0 ? 2 : end - 2]!
      const a = Math.atan2(tip.z - from.z, tip.x - from.x)
      boxes.add(tip.x, 0.2, tip.z, 0.8, 1.2, 3.4, a, rgb('#d23b3b'))
      boxes.add(tip.x, 1.4, tip.z, 0.85, 0.3, 3.5, a, WHITE)
    }
  }
  for (const path of world.paths) {
    along(path, false, (x, z, length, a) => {
      const tx = Math.floor(x / TILE)
      const tz = Math.floor(z / TILE)
      if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) return
      const k = tz * TILES + tx
      const g = world.ground[k]!
      if (g === WATER || g === URBAN || g === PAVED || g === RAIL) return
      // In short pieces, each at the land's height there, so it follows the slopes.
      const pieces = Math.max(1, Math.round(length / 0.8))
      for (let m = 0; m < pieces; m++) {
        const f = (m + 0.5) / pieces - 0.5
        const px = x + Math.cos(a) * length * f
        const pz = z + Math.sin(a) * length * f
        boxes.add(px, surface(world, px, pz) - 0.3, pz, length / pieces + 0.2, 0.38, 1.8, a, shade(GRAVEL, 0.95))
      }
    })
  }
}

/** A station: a platform beside the line, a roof on posts over its middle, benches, a sign. */
function stationBoxes(st: Station, boxes: Boxes) {
  const c = Math.cos(st.a)
  const s = Math.sin(st.a)
  const at = (along: number, off: number) => [st.x + c * along - s * off * st.side, st.z + s * along + c * off * st.side] as const
  const length = TRAIN_LENGTH + 4
  const [px, pz] = at(0, 4.7)
  boxes.add(px, 0, pz, length, 0.32, 4.2, st.a, rgb('#b3aea2'))
  const [ex, ez] = at(0, 2.9)
  boxes.add(ex, 0.32, ez, length, 0.02, 0.4, st.a, rgb('#ffd60a'))
  for (let d = -16; d <= 16; d += 8) {
    const [cx, cz] = at(d, 6)
    boxes.add(cx, 0.32, cz, 0.3, 3.2, 0.3, st.a, rgb('#5a5f66'))
    if (d < 16) {
      const [bx, bz] = at(d + 4, 5.8)
      boxes.add(bx, 0.32, bz, 2, 0.5, 0.6, st.a, rgb('#7a5a3a'))
    }
  }
  const [rx, rz] = at(0, 5)
  boxes.add(rx, 3.5, rz, 36, 0.3, 3.6, st.a, rgb('#3f6f8f'))
  const [sx, sz] = at(-20, 6)
  boxes.add(sx, 0.32, sz, 0.3, 3, 0.3, st.a, rgb('#5a5f66'))
  boxes.add(sx, 3, sz, 2.6, 0.9, 0.2, st.a, rgb('#2f6bff'), 1, GLOW)
}

function building(world: World, boxes: Boxes, b: Building, district?: District) {
  const bx = (b.x0 + b.x1) / 2
  const bz = (b.z0 + b.z1) / 2
  const w = b.x1 - b.x0
  const d = b.z1 - b.z0
  const color = rgb(b.color)
  switch (b.kind) {
    case 'tree': {
      const base = b.base ? surface(world, bx, bz) - 0.2 : 0.25
      const r = hash(bx, bz)
      boxes.cylinder(bx, base, bz, 0.45, 2.4, 0.45, 0, TRUNK)
      if (r < 0.3 && b.base) {
        // A fir on the hills: two cones of balls.
        boxes.ball(bx, base + 1.2, bz, 3, b.h * 0.55, 3, 0, shade(color, 0.85))
        boxes.ball(bx, base + 1.2 + b.h * 0.35, bz, 2, b.h * 0.5, 2, 0, color)
      } else {
        const size = 2.6 + r * 1.4
        boxes.ball(bx, base + 1.5, bz, size, b.h - 1.3, size, r * 6, color)
        if (r > 0.6) boxes.ball(bx + 0.6, base + b.h * 0.45, bz - 0.5, size * 0.7, (b.h - 1.3) * 0.6, size * 0.7, 0, shade(color, 1.08))
      }
      return
    }
    case 'pond':
      boxes.cylinder(bx, 0, bz, w + 2, 0.33, d + 2, 0, SAND)
      boxes.cylinder(bx, 0, bz, w, 0.36, d, 0, rgb(b.color), 1, SEA)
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
      boxes.add(bx, 0.08, bz, w, b.h, d, 0, color, district === 'shady' ? 0.75 : 1)
      return
    case 'hedge':
      boxes.add(bx, 0.25, bz, w + 0.3, b.h, d + 0.3, 0, color)
      boxes.add(bx, 0.25 + b.h * 0.6, bz, w + 0.5, b.h * 0.45, d + 0.5, 0, shade(color, 1.15))
      return
    case 'barrel':
      // An oil drum with a fire in it.
      boxes.cylinder(bx, 0.25, bz, w, b.h, d, 0, color)
      boxes.cylinder(bx, 0.25 + b.h, bz, w * 0.8, 0.5, d * 0.8, 0, rgb('#ff8a2a'), 1, GLOW)
      boxes.ball(bx, 0.35 + b.h, bz, w * 0.5, 0.9, d * 0.5, 0, rgb('#ffd04a'), 1, GLOW)
      return
    case 'wreck': {
      // A burnt-out car up on blocks.
      const along = w >= d
      boxes.add(bx, 0.45, bz, along ? w : d, b.h * 0.55, along ? d : w, along ? 0 : Math.PI / 2, color)
      boxes.add(bx, 0.45 + b.h * 0.55, bz, (along ? w : d) * 0.5, b.h * 0.4, (along ? d : w) - 0.3, along ? 0 : Math.PI / 2, BLACK)
      return
    }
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
  // Run down: half the windows boarded up, and paint sprayed over the walls.
  const boarded = district === 'shady' && hash(bx, bz + 11) < 0.5
  boxes.add(bx, 0.25, bz, w, b.h, d, 0, color, 1, boarded ? 0 : WINDOWS)
  if (district === 'shady') {
    const paint = ['#ff4fd8', '#3bff6a', '#ffd60a', '#3bd1ff', '#ff5a3b']
    for (let k = 0; k < 3; k++) {
      const r = hash(bx + k * 3.1, bz - k)
      const color = rgb(paint[Math.floor(r * paint.length)]!)
      const side = Math.floor(hash(bz + k, bx) * 4)
      const along = (r - 0.5) * 0.6
      const length = 1.5 + r * 2.5
      if (side < 2) boxes.add(bx + along * w, 0.6 + r, side ? b.z1 + 0.04 : b.z0 - 0.04, length, 0.5 + r * 0.8, 0.08, 0, color)
      else boxes.add(side === 2 ? b.x1 + 0.04 : b.x0 - 0.04, 0.6 + r, bz + along * d, 0.08, 0.5 + r * 0.8, length, 0, color)
    }
  }
  const top = b.h + 0.25
  // Pitched roofs on low houses now and then, on every family house, never in the run-down streets.
  const pitched = b.kind === 'house' && district !== 'shady' && (district === 'suburb' || (b.h < 10 && hash(bx + 7, bz) > 0.35))
  if (!pitched) boxes.add(bx, top, bz, w - 0.6, 0.5, d - 0.6, 0, shade(color, 0.72))
  if (district === 'shady' && b.kind === 'house') {
    // Rubbish and a broken skylight on the roof.
    boxes.add(bx + (hash(bx, bz) - 0.5) * w * 0.5, top + 0.5, bz + (hash(bz, bx) - 0.5) * d * 0.5, 2.4, 0.5, 1.6, hash(bx, bz) * 3, rgb('#3a342e'))
    boxes.add(bx - w * 0.2, top + 0.5, bz + d * 0.15, 2, 0.15, 2, 0, rgb('#1d2a33'))
    return
  }
  if (pitched) {
    // A low house with a pitched roof, its ridge along its longer side.
    const along = w >= d
    const roofColor = rgb(['#8c3b2a', '#5a4a44', '#6b6f75', '#7a4030'][Math.floor(hash(bx, bz + 3) * 4)]!)
    boxes.roof(bx, top, bz, (along ? w : d) + 0.4, Math.min(w, d) * 0.32, (along ? d : w) + 0.4, along ? 0 : Math.PI / 2, roofColor)
    return
  }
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


type V3 = readonly [number, number, number]
const PARAPET = rgb('#bcb8ae')
const DECK_SIDE = rgb('#8f8c84')
const DECK_TOP = rgb('#3b3d44')

/** The decks, highways and ramps, as one mesh: smooth slopes, barriers along their edges and down a highway's middle, its lanes marked. */
function deckMesh(world: World): Mesh {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const quad = (a: V3, b: V3, c: V3, d: V3, n: V3, color: Rgb) => {
    const o = positions.length / 3
    for (const v of [a, b, c, d]) { positions.push(v[0], v[1], v[2]); normals.push(n[0], n[1], n[2]); colors.push(color[0], color[1], color[2], 1) }
    // Facing [n]: wound the other way if not.
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) indices.push(o, o + 1, o + 2, o, o + 2, o + 3)
    else indices.push(o, o + 2, o + 1, o, o + 3, o + 2)
  }
  const UP: V3 = [0, 1, 0]
  for (const way of [...world.highways, ...world.ramps]) {
    const { line, half } = way
    const n = line.length
    const sides = line.map((_, k) => {
      const a = line[Math.max(0, k - 1)]!
      const b = line[Math.min(n - 1, k + 1)]!
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
      return { x: -(b.z - a.z) / l, z: (b.x - a.x) / l }
    })
    const top = (k: number) => Math.max(way.y[k]!, 0.11)
    const at = (k: number, off: number, up = 0): V3 => [line[k]!.x + sides[k]!.x * off, top(k) + up, line[k]!.z + sides[k]!.z * off]
    /** A strip along the deck from [o0] to [o1] across, [up] above it. */
    const strip = (k: number, o0: number, o1: number, up: number, color: Rgb) => quad(at(k, o0, up), at(k, o1, up), at(k + 1, o1, up), at(k + 1, o0, up), UP, color)
    /** A wall along the deck at [off] across, from [lo] to [hi] above it, facing out by [face]. */
    const wall = (k: number, off: number, lo0: number, lo1: number, hi: number, face: number, color: Rgb) => {
      const s = sides[k]!
      quad(at(k, off, lo0), at(k + 1, off, lo1), at(k + 1, off, hi), at(k, off, hi), [s.x * face, 0, s.z * face], color)
    }
    /** Whether a point at the deck's edge lies inside another deck as high: no barrier there. */
    const joined = (k: number, off: number) => {
      const p = at(k, off)
      return decksAt(world, p[0], p[2]).some(d => Math.abs(d.y - way.y[k]!) < 1 && d.d < d.half - 0.5)
    }
    for (let k = 0; k < n - 1; k++) {
      const y0 = way.y[k]!
      const y1 = way.y[k + 1]!
      strip(k, -half, half, 0, DECK_TOP)
      // Its sides: a slab where it is up, a wall to the ground where it is low.
      if (Math.max(y0, y1) > 0.3) {
        const bottom = (y: number) => (y < CLEAR ? -0.2 - y : -1.1)
        for (const side of [1, -1]) wall(k, half * side, bottom(top(k)), bottom(top(k + 1)), 0, side, shade(DECK_SIDE, side > 0 ? 0.92 : 1))
      }
      // Barriers along its edges where it is up, and down a highway's middle.
      for (const side of [1, -1]) {
        if (Math.min(y0, y1) < STEP * 0.6 && !way.median) continue
        if (joined(k, (half - 0.2) * side) || joined(k + 1, (half - 0.2) * side)) continue
        const o = half * side
        const i = (half - 0.35) * side
        wall(k, o, 0, 0, 0.95, side, PARAPET)
        wall(k, i, 0, 0, 0.95, -side, shade(PARAPET, 0.9))
        strip(k, i, o, 0.95, shade(PARAPET, 1.08))
      }
      if (way.median) {
        for (const side of [1, -1]) wall(k, 0.3 * side, 0, 0, 0.8, side, shade(PARAPET, 0.95))
        strip(k, -0.3, 0.3, 0.8, PARAPET)
        // Its lanes: a line along each edge and inside, dashes between the two lanes each way.
        for (const side of [1, -1]) {
          strip(k, (half - 0.85) * side, (half - 0.62) * side, 0.03, WHITE)
          strip(k, 0.62 * side, 0.82 * side, 0.03, LINE)
          if (k % 3 === 0) strip(k, 3.6 * side, 3.82 * side, 0.03, WHITE)
        }
      }
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), colors: new Float32Array(colors), indices: new Uint32Array(indices) }
}

/** Two meshes as one. */
function merge(a: Mesh, b: Mesh): Mesh {
  const offset = a.positions.length / 3
  const indices = new Uint32Array(a.indices.length + b.indices.length)
  indices.set(a.indices)
  for (let k = 0; k < b.indices.length; k++) indices[a.indices.length + k] = b.indices[k]! + offset
  const join = (x: Float32Array, y: Float32Array) => {
    const out = new Float32Array(x.length + y.length)
    out.set(x)
    out.set(y, x.length)
    return out
  }
  return { positions: join(a.positions, b.positions), normals: join(a.normals, b.normals), colors: join(a.colors, b.colors), indices }
}

/** What holds the decks up and where the highways go on unseen: pillars, tunnel mouths, islands out at sea. */
function deckBoxes(world: World, boxes: Boxes, glow: Boxes) {
  for (const p of world.pillars) {
    const wet = world.ground[Math.floor(p.z / TILE) * TILES + Math.floor(p.x / TILE)] === WATER
    const base = wet ? -3 : 0
    boxes.cylinder(p.x, base, p.z, p.r * 2, p.top - base, p.r * 2, 0, CONCRETE)
    // A head under the deck: across it for a pillar in the middle.
    if (p.r > 1) boxes.add(p.x, p.top - 1, p.z, 2.2, 1, HIGHWAY_HALF * 1.5, p.a, shade(CONCRETE, 0.92))
    else boxes.add(p.x, p.top - 0.7, p.z, 1.8, 0.7, 1.8, p.a, shade(CONCRETE, 0.92))
  }
  for (const way of world.highways) {
    const n = way.line.length
    if (!way.ends || n < 8) continue
    for (const [end, kind] of [[0, way.ends[0]], [n - 1, way.ends[1]]] as const) {
      const tip = way.line[end]!
      const from = way.line[end === 0 ? 4 : n - 5]!
      const a = Math.atan2(tip.z - from.z, tip.x - from.x)
      const c = Math.cos(a)
      const s = Math.sin(a)
      const y = way.y[end]!
      if (kind === 'island') {
        // An island of rock and concrete, the road on it going down under the sea.
        const back = 16
        boxes.add(tip.x - c * back, -3, tip.z - s * back, 46, y + 2.9, way.half * 2 + 10, a, rgb('#8d8a80'))
        boxes.add(tip.x - c * back, -3, tip.z - s * back, 50, 3.4, way.half * 2 + 16, a, SAND)
        for (const side of [1, -1]) boxes.ball(tip.x - c * (back - 18) - s * (way.half + 6) * side, -1, tip.z - s * (back - 18) + c * (way.half + 6) * side, 7, 3.5, 5, a, rgb('#6f6b62'))
      }
      // The tunnel's mouth: a wall across the road, dark inside, lit along its roof.
      const mx = tip.x + c * 1.4
      const mz = tip.z + s * 1.4
      boxes.add(mx, y - 0.5, mz, 3, 9.5, way.half * 2 + 6, a, shade(CONCRETE, 0.85))
      boxes.add(mx, y + 9, mz, 3.4, 0.6, way.half * 2 + 6.4, a, PARAPET)
      boxes.add(tip.x + c * 1.2, y + 0.05, tip.z + s * 1.2, 3.4, 5.8, way.half * 2 - 1, a, BLACK)
      boxes.add(tip.x - c * 0.6, y + 5.9, tip.z - s * 0.6, 0.3, 0.6, way.half * 2 - 1, a, rgb('#ffb84a'), 1, GLOW)
      glow.add(tip.x - c * 4, y + 0.2, tip.z - s * 4, 10, 0.01, way.half * 2, a, rgb('#ffb84a'), 0.5, POOL)
      // The dark going in, darker the further.
      for (let k = 0; k < 4; k++) boxes.add(tip.x - c * (1.5 + k * 2.2), Math.max(0.11, y) + 0.04 + k * 0.001, tip.z - s * (1.5 + k * 2.2), 2.2, 0.02, way.half * 2 - 0.8, a, mix(BLACK, DECK_TOP, k * 0.22))
      if (kind === 'tunnel') {
        // The hill over and behind it, closing round the cut.
        boxes.ball(tip.x + c * 17, y - 5, tip.z + s * 17, 28, 17, way.half * 2 + 26, a, hillColor(12))
      }
    }
  }
}

/** The colour of a hill by its height: meadow, scrub, rock, then snow at the top. */
/** Soft patches of lighter and darker ground, 0 to 2, that follow no grid. */
const tintOf = (tx: number, tz: number) => {
  const n = Math.sin(tx * 0.21 + 1.3) * Math.cos(tz * 0.17 + 0.4) + 0.55 * Math.sin((tx + tz) * 0.11 + 2) + 0.35 * Math.sin(tx * 0.53 - tz * 0.41)
  return 0.93 + 0.07 * Math.max(-1.5, Math.min(1.5, n))
}
function hillColor(h: number): Rgb {
  const stops: [number, Rgb][] = [[0, rgb('#5f9a46')], [8, rgb('#4c8438')], [18, rgb('#6e6a52')], [32, rgb('#86837b')], [44, rgb('#e9eef1')]]
  for (let k = 1; k < stops.length; k++) {
    if (h <= stops[k]![0]) return mix(stops[k - 1]![1], stops[k]![1], (h - stops[k - 1]![0]) / (stops[k]![0] - stops[k - 1]![0]))
  }
  return stops[stops.length - 1]![1]
}

/** The land as one mesh over the corners of its squares: smooth slopes, beaches down into the sea, colours running into each other. */
function landMesh(world: World): Mesh {
  const n = TILES + 1
  const heights = cornerHeights(world)
  const tileColor = (tx: number, tz: number): Rgb | undefined => {
    if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) return undefined
    const k = tz * TILES + tx
    const g = world.ground[k]!
    if (g === WATER || g === PIER) return undefined
    if (g === HILL) return hillColor(world.height[k]!)
    if (g === SAND_TILE) return SAND
    if (g === URBAN) return PAVEMENT
    if (g === RAIL) return shade(GRAVEL, 0.8)
    if (g === PAVED) return world.verge[k] ? GRASS_LAND : CONCRETE
    return GRASS_LAND
  }
  const positions = new Float32Array(n * n * 3)
  const normals = new Float32Array(n * n * 3)
  const colors = new Float32Array(n * n * 4)
  const seabed = rgb('#8f8a64')
  for (let vz = 0; vz < n; vz++) {
    for (let vx = 0; vx < n; vx++) {
      const v = vz * n + vx
      const h = heights[v]!
      positions.set([vx * TILE, h, vz * TILE], v * 3)
      const at = (a: number, b: number) => heights[Math.max(0, Math.min(n - 1, b)) * n + Math.max(0, Math.min(n - 1, a))]!
      const dx = (at(vx + 1, vz) - at(vx - 1, vz)) / (2 * TILE)
      const dz = (at(vx, vz + 1) - at(vx, vz - 1)) / (2 * TILE)
      const l = Math.hypot(dx, 1, dz)
      normals.set([-dx / l, 1 / l, -dz / l], v * 3)
      let r = 0
      let g = 0
      let b = 0
      let count = 0
      for (const [tx, tz] of [[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]] as const) {
        const color = tileColor(tx, tz)
        if (!color) continue
        r += color[0]; g += color[1]; b += color[2]; count++
      }
      const tint = tintOf(vx, vz)
      const color: Rgb = count ? [(r / count) * tint, (g / count) * tint, (b / count) * tint] : seabed
      colors.set([...color, 1], v * 4)
    }
  }
  const indices = new Uint32Array(TILES * TILES * 6)
  let o = 0
  for (let tz = 0; tz < TILES; tz++) {
    for (let tx = 0; tx < TILES; tx++) {
      const a = tz * n + tx
      const b = a + 1
      const c = a + n
      const d = c + 1
      // Split along the flatter diagonal.
      if (Math.abs(heights[a]! - heights[d]!) < Math.abs(heights[b]! - heights[c]!)) indices.set([a, c, d, a, d, b], o)
      else indices.set([a, c, b, b, c, d], o)
      o += 6
    }
  }
  return { positions, normals, colors, indices }
}

/** Bushes, flowers and stones here and there on the open land, on its surface. */
function landDetails(world: World, boxes: Boxes) {
  for (let tz = 0; tz < TILES; tz++) {
    for (let tx = 0; tx < TILES; tx++) {
      const g = world.ground[tz * TILES + tx]!
      if (g !== GRASS_TILE && g !== HILL && g !== SAND_TILE) continue
      const r = hash(tx * 7.13, tz * 3.71)
      if (r > 0.1) continue
      const x = (tx + hash(tz, tx)) * TILE
      const z = (tz + hash(tx + 0.5, tz)) * TILE
      const y = surface(world, x, z) - 0.15
      if (g === GRASS_TILE && r < 0.07) boxes.ball(x, y, z, 1.8, 1.3, 1.5, r * 40, shade(rgb('#3f7a34'), 0.9 + r))
      else if (g === GRASS_TILE) boxes.cylinder(x, y + 0.1, z, 0.4, 0.4, 0.4, 0, rgb(['#f2e14b', '#f28fb0', '#ffffff', '#b98ff2'][Math.floor(r * 400) % 4]!))
      else if ((g === HILL && r < 0.05) || (g === SAND_TILE && r < 0.025)) boxes.ball(x, y - 0.2, z, 1.4 + r * 12, 1.2, 1.1 + r * 9, r * 30, rgb('#8d8a84'))
    }
  }
}

/** Where the sun is: high in the north-west. Shadows fall the other way. */
const SUN: readonly [number, number, number] = (() => {
  const v = [-0.35, 0.85, -0.4]
  const l = Math.hypot(v[0]!, v[1]!, v[2]!)
  return [v[0]! / l, v[1]! / l, v[2]! / l] as const
})()
const SHADOW_X = -SUN[0] / SUN[1]
const SHADOW_Z = -SUN[2] / SUN[1]

/** The shadows of the buildings and trees on the flat, all in one mesh. */
function shadowMesh(world: World): Mesh {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const y = 0.27
  const polygon = (points: [number, number][], alpha: number) => {
    // The convex hull, then a fan.
    const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
    const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const lower: [number, number][] = []
    for (const p of sorted) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop(); lower.push(p) }
    const upper: [number, number][] = []
    for (const p of [...sorted].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop(); upper.push(p) }
    const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)]
    const o = positions.length / 3
    for (const [x, z] of hull) { positions.push(x, y, z); colors.push(0, 0, 0, alpha) }
    for (let k = 1; k < hull.length - 1; k++) indices.push(o, o + k, o + k + 1)
  }
  for (const block of world.blocks) {
    for (const b of block.buildings) {
      if (b.kind === 'pond' || b.kind === 'crane' || b.kind === 'ship' || (b.base ?? 0) > 0) continue
      if (b.kind === 'tree') {
        const cx = (b.x0 + b.x1) / 2
        const cz = (b.z0 + b.z1) / 2
        const h = b.h * 0.7
        const ring: [number, number][] = []
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2
          ring.push([cx + h * SHADOW_X + Math.cos(a) * 1.5, cz + h * SHADOW_Z + Math.sin(a) * 1.5])
        }
        polygon(ring, 0.26)
        continue
      }
      const h = b.kind === 'container' ? b.h + 0.25 : b.h + 0.75
      const ox = h * SHADOW_X
      const oz = h * SHADOW_Z
      polygon([[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [b.x0 + ox, b.z0 + oz], [b.x1 + ox, b.z0 + oz], [b.x0 + ox, b.z1 + oz], [b.x1 + ox, b.z1 + oz]], 0.32)
    }
  }
  // The decks where they are up, over the streets and the land.
  for (const way of [...world.highways, ...world.ramps]) {
    const { line, half } = way
    for (let k = 0; k < line.length - 1; k++) {
      const a = line[k]!
      const b = line[k + 1]!
      const h = (way.y[k]! + way.y[k + 1]!) / 2
      if (h < CLEAR || world.ground[Math.floor(a.z / TILE) * TILES + Math.floor(a.x / TILE)] === WATER) continue
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const sx = (-(b.z - a.z) / l) * half
      const sz = ((b.x - a.x) / l) * half
      const ox = h * SHADOW_X
      const oz = h * SHADOW_Z
      const corners: [number, number][] = [[a.x + sx, a.z + sz], [a.x - sx, a.z - sz], [b.x + sx, b.z + sz], [b.x - sx, b.z - sz]]
      polygon([...corners, ...corners.map(([x, z]) => [x + ox, z + oz] as [number, number])].filter((_, m) => m >= 4), 0.3)
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(positions.length), colors: new Float32Array(colors), indices: new Uint32Array(indices) }
}

/** The light at [hour]: bright day, a warm dawn and dusk, a dark blue night. */
export function lightAt(hour: number): Light {
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const day = smooth(5, 7.5, hour) * (1 - smooth(17.5, 20.5, hour))
  const warm = Math.max(0, 1 - Math.abs(hour - 6.6) / 1.4) + Math.max(0, 1 - Math.abs(hour - 19) / 1.6)
  const sunColor = mix(rgb('#141a2e'), [0.46 + warm * 0.2, 0.44 + warm * 0.04, 0.4 - warm * 0.14], day)
  const ambient = mix([0.17, 0.2, 0.34], [0.58 - warm * 0.04, 0.6 - warm * 0.1, 0.64 - warm * 0.18], day)
  return { sun: SUN, sunColor, ambient, night: 1 - day, clear: mix(rgb('#0b1020'), rgb('#7fb3d9'), day) }
}

/** Street lamps along the roads, the highway and its ramps: a post, an arm, a lamp, and the pool of light it throws at night. */
function lamps(world: World, solid: Boxes, glow: Boxes) {
  const post = rgb('#4a4f57')
  const bulb = rgb('#ffd9a0')
  const warm = rgb('#ffbe6a')
  const lamp = (x: number, z: number, toward: number, reach: number) => {
    const c = Math.cos(toward)
    const s = Math.sin(toward)
    solid.cylinder(x, 0.2, z, 0.28, 6.2, 0.28, 0, post)
    solid.add(x + c * reach * 0.5, 6.1, z + s * reach * 0.5, reach, 0.18, 0.18, toward, post)
    solid.add(x + c * reach, 5.9, z + s * reach, 0.9, 0.25, 0.45, toward, bulb, 1, LAMP)
    glow.add(x + c * reach, 0.29, z + s * reach, 17, 0.01, 17, 0, warm, 0.5, POOL)
  }
  // City roads: three a block, on alternate sides.
  for (let j = 0; j <= BLOCKS; j++) {
    for (let i = 0; i <= BLOCKS; i++) {
      const at = node(i, j)
      for (const [di, dj] of exits(world, i, j)) {
        if (di < 0 || dj < 0) continue
        for (let k = 0; k < 3; k++) {
          const t = 19 + k * 19
          const side = (k + i + j) % 2 ? 1 : -1
          // Beside the road: across it from its middle.
          const off = (ROAD / 2 + 0.7) * side
          const x = at.x + di * t - dj * off
          const z = at.z + dj * t + di * off
          lamp(x, z, Math.atan2(di * side, -dj * side), 2.2)
        }
      }
    }
  }
  // The highways: double lamps on their middle barriers.
  for (const way of world.highways) {
    for (let k = 5; k < way.line.length - 1; k += 10) {
      const p = way.line[k]!
      const q = way.line[k + 1]!
      const a = Math.atan2(q.z - p.z, q.x - p.x)
      const y = Math.max(0.11, way.y[k]!)
      solid.cylinder(p.x, y + 0.8, p.z, 0.3, 7, 0.3, 0, post)
      for (const side of [1, -1]) {
        const toward = a + (side * Math.PI) / 2
        solid.add(p.x + Math.cos(toward) * 1.6, y + 7.6, p.z + Math.sin(toward) * 1.6, 3.2, 0.18, 0.18, toward, post)
        solid.add(p.x + Math.cos(toward) * 3.2, y + 7.4, p.z + Math.sin(toward) * 3.2, 1, 0.25, 0.5, toward, bulb, 1, LAMP)
        glow.add(p.x + Math.cos(toward) * 4.2, y + 0.18, p.z + Math.sin(toward) * 4.2, 15, 0.01, 15, 0, warm, 0.45, POOL)
      }
    }
  }
  for (const st of world.stations) {
    for (const d of [-14, 14]) {
      const x = st.x + Math.cos(st.a) * d - Math.sin(st.a) * 6.4 * st.side
      const z = st.z + Math.sin(st.a) * d + Math.cos(st.a) * 6.4 * st.side
      lamp(x, z, st.a + (st.side > 0 ? -Math.PI / 2 : Math.PI / 2), 1.5)
    }
  }
}

/** The posts of the traffic lights: one on the right of each road into a crossing that has them. */
function signalPosts(world: World, solid: Boxes) {
  for (let j = 0; j <= BLOCKS; j++) {
    for (let i = 0; i <= BLOCKS; i++) {
      for (const p of signalHeads(world, i, j)) {
        solid.cylinder(p.x, 0.2, p.z, 0.22, 3.4, 0.22, 0, rgb('#3a3d42'))
        solid.add(p.x, 3.4, p.z, 0.7, 0.5, 1.7, p.a, rgb('#1d1f22'))
      }
    }
  }
}
/** Where crossing (i, j)'s traffic lights stand, and which way the traffic they stop goes (along x or not). */
export function signalHeads(world: World, i: number, j: number): { x: number; z: number; a: number; along: boolean }[] {
  const ways = exits(world, i, j)
  if (ways.length < 3) return []
  const at = node(i, j)
  // Traffic coming in from each road there is, going (di, dj): its post at the stop line, on its right.
  return ways.map(([wi, wj]) => {
    const di = -wi
    const dj = -wj
    const back = ROAD / 2 + 1.2
    const right = ROAD / 2 + 0.9
    return { x: at.x - di * back - dj * right, z: at.z - dj * back + di * right, a: Math.atan2(dj, di), along: di !== 0 }
  })
}

const hurt = (color: Rgb, part: number): Rgb => shade(color, 0.35 + 0.65 * part)

/** Everything that moves, near the camera: [solid] boxes, and see-through ones in [clear]. */
export function movingBoxes(city: City, frame: Frame, focus: { x: number; z: number }, range: number, light: Light) {
  const { solid, see, glow } = frame
  solid.clear()
  see.clear()
  glow.clear()
  solid.lift = see.lift = glow.lift = 0
  const dark = light.night > 0.05
  // The traffic lights, as they are now.
  for (let j = 0; j <= BLOCKS; j++) {
    for (let i = 0; i <= BLOCKS; i++) {
      const at = node(i, j)
      if (Math.abs(at.x - focus.x) > range || Math.abs(at.z - focus.z) > range) continue
      for (const head of signalHeads(city.world, i, j)) {
        const state = signal(city.world, city.time, i, j, head.along)
        const c = Math.cos(head.a)
        const s = Math.sin(head.a)
        ;[rgb('#2bd14a'), rgb('#ffb000'), rgb('#ff2a1a')].forEach((color, k) => {
          const on = state === k
          // Red at the back, green nearest the traffic coming.
          const across = (k - 1) * 0.52
          solid.cylinder(head.x - s * across, 3.9, head.z + c * across, 0.42, 0.06, 0.42, 0, on ? color : shade(color, 0.22), 1, on ? GLOW : 0)
          if (on && dark) glow.add(head.x - s * across, 0.29, head.z + c * across, 4, 0.01, 4, 0, color, 0.5, POOL)
        })
      }
    }
  }
  const near = (x: number, z: number) => Math.abs(x - focus.x) < range && Math.abs(z - focus.z) < range
  const t = city.time
  const stars = starsOf(city.heat)
  const lift = (by: number) => { solid.lift = by; see.lift = by; glow.lift = by }
  for (const car of city.cars) {
    if (!near(car.x, car.z)) continue
    lift(car.lv)
    const spec = CARS[car.kind]
    if (car.kind === 'fire' || car.kind === 'tank' || car.kind === 'plane' || car.kind === 'boat' || car.kind === 'heli' || car.kind === 'barrier') {
      special(city, car, solid, see, glow, light)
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
      if (dark && car.driver !== 'none') headlights(glow, car, spec.length)
    }
    if (dark && car.kind === 'police' && car.chase && stars > 0 && !car.wreck) {
      glow.add(car.x, 0.29, car.z, 12, 0.01, 12, 0, rgb(Math.floor(t * 6) % 2 ? '#2a6bff' : '#ff2a2a'), 0.55, POOL)
    }
  }
  lift(0)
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
    lift(p.lv)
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
    const jump = p.y
    const swing = p.y > 0 ? 0.25 : Math.sin(p.stride * 2.2) * 0.35
    for (const side of [1, -1]) {
      const lx = p.x - s * 0.17 * side + c * swing * side
      const lz = p.z + c * 0.17 * side + s * swing * side
      solid.add(lx, jump, lz, 0.28, 0.8, 0.26, p.a, legs)
    }
    solid.add(p.x, jump + 0.8, p.z, 0.45, 0.75, 0.75, p.a, shirt)
    solid.ball(p.x, jump + 1.52, p.z, 0.5, 0.5, 0.5, p.a, skin)
    if (p.role === 'cop') solid.add(p.x, 1.95, p.z, 0.5, 0.14, 0.5, p.a, rgb('#16244f'))
    if (p.role === 'gang') solid.add(p.x - c * 0.05, 1.93, p.z - s * 0.05, 0.48, 0.12, 0.48, p.a, shade(shirt, 0.6))
    if (p.role === 'player') solid.add(p.x, jump + 1.97, p.z, 0.44, 0.1, 0.44, p.a, rgb('#2a2a2a'))
    if (p.role !== 'civ' && (p.role !== 'player' || city.weapon !== 'fists')) solid.add(p.x + c * 0.45, jump + 1.05, p.z + s * 0.45, 0.5, 0.15, 0.15, p.a, BLACK)
    if (p.role === 'player' && city.chute && p.y > 0) {
      solid.add(p.x, jump + 3.4, p.z, 3.6, 0.4, 3.6, p.a, rgb('#ff7a3b'))
      solid.add(p.x, jump + 3.8, p.z, 2.4, 0.3, 2.4, p.a, rgb('#ffd60a'))
    }
    if (p.mission) see.add(p.x, 2.6, p.z, 0.5, 0.5, 0.5, t * 3, rgb('#ff3b3b'), 0.9, GLOW)
  }
  lift(0)
  // Under a deck the player is out of sight: a marker on the deck over them.
  {
    const me = playerCar(city) ?? city.player
    const top = deckTop(city.world, me.x, me.z)
    if (me.lv < STEP && top >= CLEAR) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 6)
      see.add(me.x, top + 0.3, me.z, 2.6 * pulse, 0.12, 2.6 * pulse, t, rgb('#ffd60a'), 0.85, GLOW)
      see.cylinder(me.x, top + 0.25, me.z, 4.4, 0.06, 4.4, 0, rgb('#ffd60a'), 0.35, GLOW)
    }
  }
  for (const bullet of city.bullets) {
    lift(bullet.lv ?? 0)
    const a = Math.atan2(bullet.dz, bullet.dx)
    if (bullet.kind === 'water') see.add(bullet.x, 1.4, bullet.z, 1.6, 0.4, 0.4, a, rgb('#8fd6ff'), 0.7)
    else if (bullet.kind === 'shell') solid.add(bullet.x, 1.9, bullet.z, 1, 0.35, 0.35, a, rgb('#ffb02e'), 1, GLOW)
    else solid.add(bullet.x, 1.15, bullet.z, 0.8, 0.12, 0.12, a, rgb('#fff27a'), 1, GLOW)
  }
  lift(0)
  for (const pickup of city.pickups) {
    if (!near(pickup.x, pickup.z)) continue
    if (pickup.weapon) gunLying(solid, pickup.x, pickup.z, pickup.weapon, t)
    else solid.add(pickup.x, 0.4 + Math.sin(t * 4 + pickup.x) * 0.2, pickup.z, 0.8, 0.5, 0.5, t * 2, rgb('#3ddc84'), 1, GLOW)
  }
  for (const fx of city.fx) {
    const k = fx.t / fx.life
    if (fx.kind === 'boom') glow.add(fx.x, 0.29, fx.z, 26, 0.01, 26, 0, rgb('#ff9a3a'), 0.9 * (1 - k), FLARE)
    else if (fx.kind === 'fire' && dark) glow.add(fx.x, 0.29, fx.z, 7, 0.01, 7, 0, rgb('#ff8a2a'), 0.25, POOL)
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
  markers(city, solid, see, glow)
}

/** A fire engine, a tank, a plane or a boat. */
function special(city: City, car: Car, solid: Boxes, see: Boxes, glow: Boxes, light: Light) {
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
  if (car.kind === 'barrier') {
    // A striped bar on two legs.
    for (const side of [1, -1]) {
      const [lx, lz] = at(side * 1.3, 0)
      solid.add(lx, 0, lz, 0.2, 1, 0.6, car.a, rgb('#3a3d42'))
    }
    for (let k = 0; k < 4; k++) {
      const [bx, bz] = at(-1.275 + k * 0.85, 0)
      solid.add(bx, 0.8, bz, 0.85, 0.35, 0.25, car.a, car.wreck ? BLACK : rgb(k % 2 ? '#f2f2f2' : '#e04a3a'))
    }
    if (light.night > 0.05 && !car.wreck) {
      const [fx, fz] = at(0, 0)
      solid.add(fx, 1.15, fz, 0.25, 0.25, 0.25, 0, rgb(Math.floor(t * 3) % 2 ? '#ffb000' : '#5a3a00'), 1, Math.floor(t * 3) % 2 ? GLOW : 0)
    }
    return
  }
  if (car.kind === 'heli') {
    const y = alt
    // Its shadow, its searchlight on the ground below, the body, tail and spinning rotor.
    see.add(car.x + alt * 0.3, 0.05, car.z + alt * 0.3, 7, 0.02, 3, car.a, BLACK, 0.25)
    if (!car.wreck && car.hp > 0 && city.car >= -1) {
      const target = city.car >= 0 ? city.cars.find(c => c.id === city.car) ?? city.player : city.player
      glow.add(target.x, 0.31, target.z, 12, 0.01, 12, 0, rgb('#fff6d8'), 0.3 + 0.5 * light.night, FLARE)
    }
    solid.ball(car.x, y, car.z, 5.2, 2.6, 2.6, car.a, body)
    const [gx, gz] = at(1.4, 0)
    solid.ball(gx, y + 0.5, gz, 2.4, 1.6, 2.2, car.a, GLASS)
    const [tx, tz] = at(-4, 0)
    solid.add(tx, y + 1, tz, 4.4, 0.5, 0.5, car.a, body)
    solid.add(tx - Math.cos(car.a) * 1.8, y + 1, tz - Math.sin(car.a) * 1.8, 0.4, 1.6, 0.2, car.a, body)
    const spin = car.hp > 0 ? t * 30 : t * 8
    for (const k of [0, Math.PI / 2]) solid.add(car.x, y + 2.7, car.z, 10, 0.08, 0.4, spin + k, rgb('#222222'))
    solid.cylinder(car.x, y + 2.3, car.z, 0.4, 0.4, 0.4, 0, rgb('#222222'))
    for (const side of [1, -1]) {
      const [sx, sz] = at(0, side * 1.3)
      solid.add(sx, y - 1.6, sz, 4, 0.15, 0.2, car.a, rgb('#222222'))
    }
    if (lights) {
      const blink = Math.floor(t * 2) % 2 === 0
      solid.add(car.x, y + 1.35, car.z, 0.3, 0.3, 0.3, 0, rgb(blink ? '#ff3b3b' : '#5a1414'), 1, blink ? GLOW : 0)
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
  if (light.night > 0.05 && car.driver !== 'none' && !car.wreck) headlights(glow, car, spec.length)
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

/** A car's headlights at night: a cone of light along the road ahead. */
function headlights(glow: Boxes, car: Car, length: number) {
  const c = Math.cos(car.a)
  const s = Math.sin(car.a)
  glow.add(car.x + c * (length / 2 + 9), 0.3, car.z + s * (length / 2 + 9), 18, 0.01, 10, car.a, rgb('#fff1c9'), 0.75, BEAM)
  glow.add(car.x - c * (length / 2 + 0.8), 0.3, car.z - s * (length / 2 + 0.8), 3.2, 0.01, 3.2, 0, rgb('#ff2a1a'), 0.35, POOL)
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

function markers(city: City, solid: Boxes, see: Boxes, glow: Boxes) {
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
  if (city.blaze) {
    beam(see, solid, city.blaze.x, city.blaze.z, rgb('#ff4a1a'), t, city.blaze.building.h + 14)
    const b = city.blaze.building
    glow.add(city.blaze.x, 0.31, city.blaze.z, b.x1 - b.x0 + 14, 0.01, b.z1 - b.z0 + 14, 0, rgb('#ff7a2a'), 0.5 * (city.blaze.hp / city.blaze.full), FLARE)
  }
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

