import { Random } from '../random'
import type { ZoneId } from './data'

/**
 * Ashen Hunt's places, the same for every hunter: Cinderhold, a walled town at night, and three
 * hunting grounds, each a stretch of rough ground walled in by cliffs: the Gallows Wood (dead
 * pines, a ruined chapel), the Weeping Mire (black pools, reeds, drowned trees) and the Cinder
 * Rift (basalt, rivers of lava, falling ash). Heights are a smooth function; what stands in the
 * way are circles and boxes.
 */

export type PlaceId = 'town' | ZoneId
export type Circle = { x: number; z: number; r: number }
export type Rect = { x0: number; z0: number; x1: number; z1: number; h: number }
export type Tree = { x: number; z: number; h: number; lean: number; kind: 'pine' | 'dead' | 'drowned' }
export type Rock = { x: number; z: number; r: number; h: number; kind: 'boulder' | 'pillar' | 'grave' }
export type Torch = { x: number; y: number; z: number }

export type Place = {
  id: PlaceId
  size: number
  seed: number
  trees: Tree[]
  rocks: Rock[]
  rects: Rect[]
  torches: Torch[]
  /** Where hunters come in, and where the beast roams between. */
  camp: [number, number]
  lairs: [number, number][]
  /** Spots for the small beasts' packs. */
  dens: [number, number][]
  grid: Map<number, Circle[]>
}

const GRID = 8
const key = (gx: number, gz: number) => gx * 1000 + gz

const smooth = (t: number) => t * t * (3 - 2 * t)
function noise(seed: number, x: number, y: number) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453
  return n - Math.floor(n)
}
function value(seed: number, x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = smooth(x - xi)
  const fy = smooth(y - yi)
  const a = noise(seed, xi, yi)
  const b = noise(seed, xi + 1, yi)
  const c = noise(seed, xi, yi + 1)
  const d = noise(seed, xi + 1, yi + 1)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}
const fbm = (seed: number, x: number, y: number) => value(seed, x, y) * 0.6 + value(seed + 7, x * 2.1, y * 2.1) * 0.28 + value(seed + 13, x * 4.3, y * 4.3) * 0.12

export const SIZES: Record<PlaceId, number> = { town: 64, wood: 150, mire: 150, rift: 160 }
const SEEDS: Record<PlaceId, number> = { town: 11, wood: 23, mire: 37, rift: 53 }

/** How high the ground is at [x], [z]; cliffs rise round the edge of every hunting ground. */
export function heightAt(place: Place, x: number, z: number): number {
  const size = place.size
  if (place.id === 'town') {
    const out = Math.max(0, Math.max(Math.abs(x - size / 2), Math.abs(z - size / 2)) - size / 2 + 2)
    return out * 3 + (Math.abs(x - size / 2) < 5 && z > size / 2 ? -out * 2.8 : 0)
  }
  const s = place.seed
  const edge = Math.min(x, z, size - x, size - z)
  const wall = edge < 14 ? smooth(Math.max(0, Math.min(1, (14 - edge) / 14))) * (place.id === 'rift' ? 22 : 16) + (14 - Math.max(0, edge)) * 0.3 * value(s + 3, x * 0.2, z * 0.2) : 0
  let h = (fbm(s, x * 0.035, z * 0.035) - 0.5) * (place.id === 'mire' ? 2.2 : place.id === 'rift' ? 6 : 4.5)
  if (place.id === 'mire') {
    const pool = poolDepth(place, x, z)
    h -= pool
  }
  if (place.id === 'rift') {
    const ridge = 1 - Math.abs(value(s + 5, x * 0.05, z * 0.05) * 2 - 1)
    h += ridge * ridge * 4.5
    h -= lavaDepth(place, x, z) * 1.6
  }
  // The camp and the lairs lie on level ground.
  for (const [px, pz] of [place.camp, ...place.lairs]) {
    const d = Math.hypot(x - px, z - pz)
    if (d < 16) h = h * smooth(Math.min(1, d / 16)) + baseAt(place, px, pz) * (1 - smooth(Math.min(1, d / 16)))
  }
  return h + wall
}

function baseAt(place: Place, x: number, z: number) {
  return (fbm(place.seed, x * 0.035, z * 0.035) - 0.5) * (place.id === 'mire' ? 2.2 : place.id === 'rift' ? 6 : 4.5) * 0.3
}

/** How deep a mire pool is at [x], [z] (0 on dry ground). */
export function poolDepth(place: Place, x: number, z: number): number {
  if (place.id !== 'mire') return 0
  const n = value(place.seed + 9, x * 0.06, z * 0.06)
  return n < 0.38 ? Math.min(1.3, (0.38 - n) * 9) : 0
}

/** How far into a lava river [x], [z] lies (0 outside). */
export function lavaDepth(place: Place, x: number, z: number): number {
  if (place.id !== 'rift') return 0
  const n = Math.abs(value(place.seed + 11, x * 0.03, z * 0.03) - 0.5)
  return n < 0.035 ? (0.035 - n) / 0.035 : 0
}

export const WATER = -0.35
export const LAVA = -0.7

function build(id: PlaceId): Place {
  const size = SIZES[id]
  const seed = SEEDS[id]
  const rng = new Random(String(seed), `ashen|${id}`)
  const place: Place = { id, size, seed, trees: [], rocks: [], rects: [], torches: [], camp: [size / 2, size - 22], lairs: [], dens: [], grid: new Map() }
  if (id === 'town') {
    buildTown(place)
    index(place)
    return place
  }
  place.lairs = [[size / 2, size * 0.32], [size * 0.27, size * 0.5], [size * 0.73, size * 0.48], [size * 0.5, size * 0.6]]
  place.dens = [[size * 0.3, size * 0.75], [size * 0.7, size * 0.7], [size * 0.25, size * 0.25], [size * 0.78, size * 0.28]]
  const clear = (x: number, z: number, r: number) => [place.camp, ...place.lairs].every(([px, pz]) => Math.hypot(x - px, z - pz) > r + 9)
  const inside = (x: number, z: number) => Math.min(x, z, size - x, size - z) > 12
  const trees = id === 'wood' ? 420 : id === 'mire' ? 160 : 0
  for (let n = 0; n < trees * 3 && place.trees.length < trees; n++) {
    const x = rng.next() * size
    const z = rng.next() * size
    if (!inside(x, z) || !clear(x, z, 1)) continue
    if (id === 'wood' && value(seed + 2, x * 0.05, z * 0.05) < 0.36) continue
    if (id === 'mire' && poolDepth(place, x, z) > 0.4 && rng.next() < 0.6) continue
    if (place.trees.some(t => Math.hypot(t.x - x, t.z - z) < 2.6)) continue
    place.trees.push({ x, z, h: 7 + rng.next() * 7, lean: (rng.next() - 0.5) * 0.15, kind: id === 'mire' ? 'drowned' : rng.next() < 0.35 ? 'dead' : 'pine' })
  }
  const rocks = id === 'rift' ? 170 : id === 'wood' ? 40 : 30
  for (let n = 0; n < rocks * 4 && place.rocks.length < rocks; n++) {
    const x = rng.next() * size
    const z = rng.next() * size
    if (!inside(x, z) || !clear(x, z, 2)) continue
    if (lavaDepth(place, x, z) > 0 || poolDepth(place, x, z) > 0.3) continue
    const r = 0.8 + rng.next() * (id === 'rift' ? 2.4 : 1.4)
    if (place.rocks.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 1.5)) continue
    place.rocks.push({ x, z, r, h: id === 'rift' && rng.next() < 0.5 ? r * 3 + rng.next() * 4 : r * 1.2, kind: id === 'rift' && rng.next() < 0.5 ? 'pillar' : 'boulder' })
  }
  // A ruined chapel and its graves in the wood; the gallows at the crossing.
  if (id === 'wood') {
    const [cx, cz] = [size * 0.3, size * 0.4]
    place.rects.push({ x0: cx - 6, z0: cz - 8, x1: cx - 5, z1: cz + 6, h: 4 }, { x0: cx + 5, z0: cz - 8, x1: cx + 6, z1: cz + 6, h: 3 }, { x0: cx - 6, z0: cz - 9, x1: cx + 6, z1: cz - 8, h: 6 })
    for (let k = 0; k < 9; k++) place.rocks.push({ x: cx - 12 + (k % 3) * 2.4, z: cz + 2 + Math.floor(k / 3) * 2.6, r: 0.4, h: 1, kind: 'grave' })
    place.torches.push({ x: cx, y: heightAt(place, cx, cz) + 2, z: cz - 7 })
  }
  // Torches at the camp.
  const [cx, cz] = place.camp
  place.torches.push({ x: cx - 3, y: 0, z: cz }, { x: cx + 3, y: 0, z: cz })
  for (const torch of place.torches) torch.y = heightAt(place, torch.x, torch.z) + 1.8
  index(place)
  return place
}

function buildTown(place: Place) {
  const s = place.size
  const c = s / 2
  // The walls, with the gate in the south.
  const wall = 1.2
  place.rects.push({ x0: 4, z0: 4, x1: s - 4, z1: 4 + wall, h: 7 }, { x0: 4, z0: 4, x1: 4 + wall, z1: s - 4, h: 7 }, { x0: s - 4 - wall, z0: 4, x1: s - 4, z1: s - 4, h: 7 })
  place.rects.push({ x0: 4, z0: s - 4 - wall, x1: c - 4, z1: s - 4, h: 7 }, { x0: c + 4, z0: s - 4 - wall, x1: s - 4, z1: s - 4, h: 7 })
  // Houses along the walls: the forge west, the hall north, the inn east.
  place.rects.push({ x0: 6, z0: c - 7, x1: 16, z1: c + 3, h: 5.5 })
  place.rects.push({ x0: c - 8, z0: 6, x1: c + 8, z1: 16, h: 8 })
  place.rects.push({ x0: s - 16, z0: c - 9, x1: s - 6, z1: c + 1, h: 6 })
  place.rects.push({ x0: 7, z0: 7, x1: 15, z1: 15, h: 5 }, { x0: s - 15, z0: 7, x1: s - 7, z1: 15, h: 5.5 }, { x0: 7, z0: s - 17, x1: 17, z1: s - 7, h: 4.5 }, { x0: s - 17, z0: s - 17, x1: s - 7, z1: s - 7, h: 5 })
  // The statue in the square, and braziers.
  place.rocks.push({ x: c, z: c - 2, r: 1.6, h: 5, kind: 'pillar' })
  for (const [x, z] of [[c - 6, c - 6], [c + 6, c - 6], [c - 6, c + 5], [c + 6, c + 5], [c - 4, s - 7], [c + 4, s - 7], [17.5, c - 2], [c - 3, 17.5], [s - 17.5, c - 4]] as const) place.torches.push({ x, y: 1.3, z })
  for (let k = 0; k < 7; k++) place.trees.push({ x: 20 + k * 4.2, z: s - 20 + (k % 2) * 3, h: 6, lean: 0.05 * (k % 3 - 1), kind: 'dead' })
  place.trees.splice(3, 1)
  place.camp = [c, s - 12]
}

function index(place: Place) {
  const add = (circle: Circle) => {
    const gx0 = Math.floor((circle.x - circle.r) / GRID)
    const gx1 = Math.floor((circle.x + circle.r) / GRID)
    const gz0 = Math.floor((circle.z - circle.r) / GRID)
    const gz1 = Math.floor((circle.z + circle.r) / GRID)
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const list = place.grid.get(key(gx, gz)) ?? []
      list.push(circle)
      place.grid.set(key(gx, gz), list)
    }
  }
  for (const tree of place.trees) add({ x: tree.x, z: tree.z, r: 0.45 })
  for (const rock of place.rocks) add({ x: rock.x, z: rock.z, r: rock.r * 0.9 })
}

const cache = new Map<PlaceId, Place>()
export function placeOf(id: PlaceId): Place {
  let place = cache.get(id)
  if (!place) cache.set(id, (place = build(id)))
  return place
}

/** Whether something of radius [r] may stand at [x], [z]: not in a tree, a rock, a wall, or up a cliff from [from]. */
export function free(place: Place, x: number, z: number, r: number, from?: number): boolean {
  const size = place.size
  if (x < 2 || z < 2 || x > size - 2 || z > size - 2) return false
  for (const circle of place.grid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? []) if (Math.hypot(x - circle.x, z - circle.z) < circle.r + r) return false
  for (const rect of place.rects) if (x > rect.x0 - r && x < rect.x1 + r && z > rect.z0 - r && z < rect.z1 + r) return false
  if (from !== undefined && heightAt(place, x, z) > from + 0.9) return false
  if (place.id === 'town' && Math.max(Math.abs(x - size / 2), Math.abs(z - size / 2)) > size / 2 - 5.5 && !(Math.abs(x - size / 2) < 3.5 && z > size / 2)) return false
  return true
}

/** Where one stands: the ground, or the pool's bottom (wading). */
export const groundOf = (place: Place, x: number, z: number) => heightAt(place, x, z)
