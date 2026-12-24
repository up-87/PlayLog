import { Random } from '../random'
import { DAILY, FLOWER_COLORS, FOSSILS, FRUITS, type Fruit, type Looks, VILLAGERS } from './data'

/**
 * Clover Cove's places: a player's island village (dealt from its seed: a beach all round, a
 * plateau in the north with ramps up, a river from a waterfall to the sea, a pond, the houses),
 * the plaza where everyone meets, and the inside of a house. The ground is cells of two metres,
 * each with a kind and a level; [heightAt] makes smooth banks and steep cliffs between them.
 */

export const CELL = 2
export const SEA = -0.25
export const GRASS = 0.35
export const SAND = 0.12
export const HIGH = 2.75
const DEEP = -1.3
const BED = 1.15

export type Kind = 'sea' | 'sand' | 'grass' | 'high' | 'ramp' | 'river' | 'pond' | 'bridge' | 'paved'
export type Cell = { k: Kind; lv: number; lo?: number; hi?: number }
export type Bld = { id: string; i: number; j: number; w: number; h: number }
export type IslandKind = 'village' | 'plaza'
export type Island = { kind: IslandKind; w: number; h: number; cells: Cell[]; blds: Bld[]; bldAt: Int16Array; spawn: [number, number]; name: string }

/** What stands on a cell. */
export type Obj =
  | { t: 'tree'; f: Fruit | 'cedar' | 'palm' | 'oak'; at?: number }
  | { t: 'sapling'; f: Fruit; at: number }
  | { t: 'flower'; c: number }
  | { t: 'bulb'; c: number; at: number }
  | { t: 'weed' }
  | { t: 'rock'; hits: number }
  | { t: 'shell' }
  | { t: 'crack'; fossil: string }
  | { t: 'hole'; at: number }
  | { t: 'f'; id: string; r: number }

export type Item = { id: string; n: number }

/** A house's inside: its wallpaper and floor (indices into WALLS and FLOORS) and what stands where. */
export type Room = { wall: number; floor: number; items: [number, number, string, number][] }
export const ROOM = 8

/** What is kept of a village and its owner. */
export type Save = {
  v: 1
  seed: string
  looks: Looks
  clovers: number
  inv: (Item | null)[]
  objs: [number, number, Obj][]
  room: Room
  friends: Record<string, number>
  talked: Record<string, string>
  book: string[]
  day: string
  /** How many times each kind of thing was done, for the badges on the passport. */
  stats: Record<string, number>
}

export const BAG = 20

export const idx = (island: Island, i: number, j: number) => j * island.w + i
export const inside = (island: Island, i: number, j: number) => i >= 0 && j >= 0 && i < island.w && j < island.h
export const cellAt = (island: Island, i: number, j: number): Cell | undefined => (inside(island, i, j) ? island.cells[idx(island, i, j)] : undefined)
export const isWater = (k: Kind | undefined) => k === 'sea' || k === 'river' || k === 'pond'

/** The level a cell stands at, at [x], [z] inside it (a ramp rises along itself). */
function baseOf(cell: Cell, z: number, j: number): number {
  if (cell.k === 'ramp') {
    // Ramps run north (high) to south (low): two cells, from the top of the upper one.
    const top = (j - (cell.lo === 1 ? 1 : 0)) * CELL
    const t = Math.max(0, Math.min(1, (z - top) / (CELL * 2)))
    return HIGH + (GRASS - HIGH) * t
  }
  return cell.lv
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/** The height of the ground at [x], [z]: banks into water and cliffs up to higher cells. */
export function heightAt(island: Island, x: number, z: number): number {
  const i = Math.floor(x / CELL)
  const j = Math.floor(z / CELL)
  const cell = cellAt(island, i, j)
  if (!cell) return DEEP
  const own = baseOf(cell, z, j)
  let h = own
  const fx = x - i * CELL
  const fz = z - j * CELL
  const band = cell.k === 'sea' ? 2.6 : isWater(cell.k) ? 0.7 : 0.4
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if (!di && !dj) continue
    const other = cellAt(island, i + di, j + dj)
    if (!other || other.k === 'ramp') continue
    const level = other.k === 'bridge' ? (other.lo ?? other.lv) : other.lv
    if (level <= own + 0.01) continue
    // A ramp's sides meet the plateau: no wall rises over its walkway from the side.
    if (cell.k === 'ramp' && dj === 0) continue
    const dx = di < 0 ? fx : di > 0 ? CELL - fx : 0
    const dz = dj < 0 ? fz : dj > 0 ? CELL - fz : 0
    const d = Math.hypot(dx, dz)
    if (d >= band) continue
    h = Math.max(h, level - (level - own) * smooth(d / band))
  }
  return h
}

/** Where one stands at [x], [z]: on a bridge's deck, else on the ground. */
export function standAt(island: Island, x: number, z: number): number {
  const cell = cellAt(island, Math.floor(x / CELL), Math.floor(z / CELL))
  if (cell?.k === 'bridge') return (cell.hi ?? GRASS) + 0.12
  return heightAt(island, x, z)
}

/** The water's surface over a cell, if it is water (a river on the plateau runs higher). */
export function surfaceOf(cell: Cell | undefined): number | undefined {
  if (!cell) return SEA
  if (cell.k === 'sea') return SEA
  if (cell.k === 'river' || cell.k === 'pond') return cell.lv + BED - 0.3
  if (cell.k === 'bridge') return (cell.lo ?? cell.lv) + BED - 0.3
  return undefined
}

// ── Dealing a village ────────────────────────────────────────────────────────

function noise(seed: number, x: number, y: number) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453
  return n - Math.floor(n)
}
/** Smooth noise, 0 to 1. */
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

export const VILLAGE = 48

/** The neighbours who live in the village dealt from [seed]. */
export function villagersOf(seed: string): string[] {
  return new Random(seed, 'cove|folk').shuffle(VILLAGERS.map(each => each.id)).slice(0, 4)
}

/** The village dealt from [seed]: its ground and buildings, and what grows on it at first. */
export function buildVillage(seed: string): { island: Island; objs: [number, number, Obj][] } {
  const rng = new Random(seed, 'cove|island')
  const s = rng.int(1000)
  const W = VILLAGE
  const cells: Cell[] = []
  const c = W / 2
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const a = Math.atan2(j - c, i - c)
    const r = 18.5 + (value(s, Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5) - 0.5) * 5 + Math.sin(a * 3 + s) * 0.8
    const d = Math.hypot(i + 0.5 - c, (j + 0.5 - c) * 1.04)
    let k: Kind = d > r ? 'sea' : d > r - 2.2 - (j > c ? 1 : 0) ? 'sand' : 'grass'
    // The plateau: the north, with a wavy edge.
    const edge = 15 + Math.round((value(s + 1, i * 0.18, 3) - 0.5) * 4)
    if (k === 'grass' && j < edge && d < r - 3.2) k = 'high'
    cells.push({ k, lv: k === 'sea' ? DEEP : k === 'sand' ? SAND : k === 'high' ? HIGH : GRASS })
  }
  const island: Island = { kind: 'village', w: W, h: W, cells, blds: [], bldAt: new Int16Array(W * W).fill(-1), spawn: [0, 0], name: '' }
  const at = (i: number, j: number) => cellAt(island, i, j)
  // The river: from the plateau's north down to the sea, wandering, two cells wide.
  let rx = 17 + rng.int(14)
  let lastLand = 0
  for (let j = 4; j < W; j++) {
    rx += Math.round((value(s + 2, j * 0.22, 1) - 0.5) * 2.4)
    rx = Math.max(10, Math.min(W - 12, rx))
    let wet = false
    for (const i of [rx, rx + 1]) {
      const cell = at(i, j)
      if (!cell) continue
      if (cell.k === 'sea') continue
      wet = true
      const land = cell.k === 'high' ? HIGH : GRASS
      cell.k = 'river'
      cell.lv = land - BED
    }
    if (wet) lastLand = j
    else if (j > lastLand + 1 && lastLand > 0) break
  }
  // The pond: a round one in the grass, away from the river.
  for (let tries = 0; tries < 60; tries++) {
    const pi = 8 + rng.int(W - 16)
    const pj = 22 + rng.int(14)
    const free = (di: number, dj: number) => at(pi + di, pj + dj)?.k === 'grass'
    let ok = true
    for (let dj = -3; dj <= 3 && ok; dj++) for (let di = -3; di <= 3 && ok; di++) if (!free(di, dj)) ok = false
    if (!ok) continue
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      if (Math.hypot(di * 1.1, dj) > 2.3 + rng.next() * 0.4) continue
      const cell = at(pi + di, pj + dj)!
      cell.k = 'pond'
      cell.lv = GRASS - BED
    }
    break
  }
  // Ramps up the plateau: where its south edge runs straight for four cells.
  const ramps: number[] = []
  const edgeRow = (i: number) => {
    for (let j = W - 1; j >= 1; j--) if (at(i, j)?.k === 'high' && at(i, j + 1)?.k === 'grass') return j
    return -1
  }
  for (const want of [10, 34, 22]) {
    for (let off = 0; off < 10; off++) {
      const i = want + (off % 2 ? off : -off)
      const j = edgeRow(i)
      if (j < 3) continue
      if ([-1, 0, 1, 2].some(d => edgeRow(i + d) !== j || at(i + d, j - 1)?.k !== 'high')) continue
      if (ramps.some(r => Math.abs(r - i) < 6)) continue
      for (const di of [0, 1]) {
        at(i + di, j)!.k = 'ramp'
        at(i + di, j)!.lo = 1
        at(i + di, j - 1)!.k = 'ramp'
        at(i + di, j - 1)!.lo = 0
      }
      ramps.push(i)
      break
    }
    if (ramps.length >= 2) break
  }
  // Bridges over the river on the low ground.
  const bridges: number[] = []
  for (let j = 18; j < W && bridges.length < 2; j++) {
    const row = [...Array(W).keys()].filter(i => at(i, j)?.k === 'river')
    if (row.length !== 2 || row[1] !== row[0]! + 1) continue
    if (at(row[0]! - 1, j)?.k !== 'grass' || at(row[1]! + 1, j)?.k !== 'grass') continue
    if (bridges.some(b => Math.abs(b - j) < 9)) continue
    for (const i of row) {
      const cell = at(i, j)!
      cell.k = 'bridge'
      cell.lo = cell.lv
      cell.hi = GRASS
    }
    bridges.push(j)
  }
  // Buildings: the player's house, Burl's shop, the board, the dock, four neighbours' houses.
  const used = new Set<number>()
  const fits = (i: number, j: number, w: number, h: number, kind: Kind = 'grass', margin = 1) => {
    for (let y = j - margin; y < j + h + margin + 1; y++) for (let x = i - margin; x < i + w + margin; x++) {
      const cell = at(x, y)
      if (!cell || used.has(idx(island, x, y))) return false
      const inner = x >= i && x < i + w && y >= j && y < j + h
      if (inner && cell.k !== kind) return false
      if (!inner && (isWater(cell.k) || cell.k === 'ramp' || cell.k === 'bridge')) return false
    }
    return true
  }
  const place = (id: string, i: number, j: number, w: number, h: number) => {
    const n = island.blds.length
    island.blds.push({ id, i, j, w, h })
    for (let y = j; y < j + h; y++) for (let x = i; x < i + w; x++) {
      used.add(idx(island, x, y))
      island.bldAt[idx(island, x, y)] = n
    }
    // The way in is kept clear.
    for (let x = i; x < i + w; x++) used.add(idx(island, x, j + h))
  }
  const near = (ci: number, cj: number, w: number, h: number, id: string, kind: Kind = 'grass', spread = 10) => {
    for (let tries = 0; tries < 400; tries++) {
      const r = 1 + (tries / 400) * spread
      const i = Math.round(ci + (rng.next() - 0.5) * 2 * r)
      const j = Math.round(cj + (rng.next() - 0.5) * 2 * r)
      if (fits(i, j, w, h, kind)) {
        place(id, i, j, w, h)
        return true
      }
    }
    return false
  }
  near(c - 6, c + 2, 2, 2, 'house', 'grass', 14)
  near(c + 2, c - 1, 3, 2, 'shop', 'grass', 14)
  near(c - 1, c + 4, 1, 1, 'board', 'grass', 14)
  const folk = villagersOf(seed)
  const spots: [number, number][] = [[c - 12, c - 2], [c + 10, c + 2], [c - 8, c + 9], [c + 6, c + 9]]
  folk.forEach((id, n) => near(spots[n]![0], spots[n]![1], 2, 2, `vh:${id}`, 'grass', 16))
  // The dock: a pier out into the sea on the south shore.
  for (let tries = 0; tries < 200; tries++) {
    const i = c - 4 + rng.int(9)
    let j = W - 1
    while (j > 0 && at(i, j)?.k === 'sea') j--
    if (at(i, j)?.k !== 'sand' || at(i, j + 1)?.k !== 'sea' || at(i, j + 2)?.k !== 'sea') continue
    island.blds.push({ id: 'dock', i, j: j + 1, w: 1, h: 3 })
    for (let y = j + 1; y <= j + 3; y++) if (inside(island, i, y)) island.bldAt[idx(island, i, y)] = island.blds.length - 1
    break
  }
  const house = island.blds.find(b => b.id === 'house')!
  island.spawn = [(house.i + 1) * CELL, (house.j + house.h + 1) * CELL]
  // What grows: fruit trees of the village's own fruit, cedars on the plateau, palms on the beach, flowers, rocks.
  const fruit = rng.pick(FRUITS)
  const objs: [number, number, Obj][] = []
  const taken = new Set<number>(used)
  const free = (i: number, j: number, kinds: Kind[]) => {
    const cell = at(i, j)
    if (!cell || !kinds.includes(cell.k) || taken.has(idx(island, i, j)) || island.bldAt[idx(island, i, j)]! >= 0) return false
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (at(i + di, j + dj)?.k === 'ramp' || island.bldAt[idx(island, i + di, j + dj)] === undefined) return false
    return true
  }
  const put = (i: number, j: number, obj: Obj) => {
    objs.push([i, j, obj])
    taken.add(idx(island, i, j))
  }
  for (let n = 0; n < 900 && objs.length < 95; n++) {
    const i = rng.int(W)
    const j = rng.int(W)
    const cell = at(i, j)
    if (!cell) continue
    // Trees in groves: likelier where the noise is high.
    if (value(s + 5, i * 0.25, j * 0.25) < 0.45) continue
    if (cell.k === 'grass' && free(i, j, ['grass']) && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => objs.some(([x, y, o]) => x === i + di! && y === j + dj! && o.t === 'tree'))) put(i, j, { t: 'tree', f: rng.next() < 0.35 ? fruit : 'oak' })
    else if (cell.k === 'high' && free(i, j, ['high'])) put(i, j, { t: 'tree', f: rng.next() < 0.6 ? 'cedar' : 'oak' })
  }
  for (let n = 0; n < 300 && objs.filter(([, , o]) => o.t === 'tree' && o.f === 'palm').length < 9; n++) {
    const i = rng.int(W)
    const j = Math.floor(W / 2) + rng.int(W / 2)
    if (free(i, j, ['sand']) && at(i, j - 1)?.k !== 'sea') put(i, j, { t: 'tree', f: 'palm' })
  }
  for (let n = 0; n < 400 && objs.filter(([, , o]) => o.t === 'flower').length < 34; n++) {
    const i = rng.int(W)
    const j = rng.int(W)
    if (free(i, j, ['grass', 'high'])) {
      const color = rng.int(FLOWER_COLORS.length)
      put(i, j, { t: 'flower', c: color })
      // Flowers in little patches.
      for (const [di, dj] of [[1, 0], [0, 1], [1, 1]] as const) if (rng.next() < 0.6 && free(i + di, j + dj, ['grass', 'high'])) put(i + di, j + dj, { t: 'flower', c: color })
    }
  }
  for (let n = 0; n < 300 && objs.filter(([, , o]) => o.t === 'rock').length < 5; n++) {
    const i = rng.int(W)
    const j = rng.int(W)
    if (free(i, j, ['grass', 'high'])) put(i, j, { t: 'rock', hits: 0 })
  }
  return { island, objs }
}

/** The plaza where everyone meets: paved round a fountain, Burl's stall, the board of who is online, the ferry dock, benches and lamps, a pier to fish from. */
export function buildPlaza(): { island: Island; objs: [number, number, Obj][] } {
  const W = 36
  const cells: Cell[] = []
  const c = W / 2
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const d = Math.hypot(i + 0.5 - c, j + 0.5 - c)
    let k: Kind = j >= W - 6 ? (j >= W - 4 ? 'sea' : 'sand') : d < 7.5 || (Math.abs(i + 0.5 - c) < 1.6 && j > c) || (Math.abs(j + 0.5 - c) < 1.6 && j < W - 6) ? 'paved' : 'grass'
    if (i < 1 || i >= W - 1 || j < 1) k = 'high'
    cells.push({ k, lv: k === 'sea' ? DEEP : k === 'sand' ? SAND : k === 'high' ? HIGH + 1.5 : k === 'paved' ? GRASS + 0.05 : GRASS })
  }
  const island: Island = { kind: 'plaza', w: W, h: W, cells, blds: [], bldAt: new Int16Array(W * W).fill(-1), spawn: [c * CELL, (c + 4) * CELL], name: 'plaza' }
  const place = (id: string, i: number, j: number, w: number, h: number) => {
    island.blds.push({ id, i, j, w, h })
    for (let y = j; y < j + h; y++) for (let x = i; x < i + w; x++) island.bldAt[idx(island, x, y)] = island.blds.length - 1
  }
  place('fountain', c - 2, c - 2, 4, 4)
  place('stall', c - 9, c - 7, 3, 2)
  place('board', c + 6, c - 6, 1, 1)
  place('cafe', c + 5, c - 13, 3, 2)
  place('dock', c - 1, W - 4, 2, 4)
  const objs: [number, number, Obj][] = []
  const rng = new Random('plaza', 'cove|plaza')
  for (let j = 2; j < W - 6; j++) for (let i = 2; i < W - 2; i++) {
    const cell = cells[j * W + i]!
    if (cell.k !== 'grass' || island.bldAt[j * W + i]! >= 0) continue
    const d = Math.hypot(i + 0.5 - c, j + 0.5 - c)
    if (d > 12 && (i + j) % 3 === 0 && rng.next() < 0.7) objs.push([i, j, { t: 'tree', f: rng.next() < 0.3 ? 'cherry' : 'oak' }])
    else if (d > 8.5 && d < 10.5 && rng.next() < 0.5) objs.push([i, j, { t: 'flower', c: (i * 7 + j) % FLOWER_COLORS.length }])
  }
  for (const [di, dj] of [[-5, 0], [5, 0], [0, -5], [-4, 4], [4, 4], [-4, -4], [4, -4]] as const) objs.push([c + di - (di < 0 ? 1 : 0), c + dj - (dj < 0 ? 1 : 0), { t: 'f', id: Math.abs(di) === Math.abs(dj) ? 'lantern' : 'bench', r: dj > 0 ? 2 : dj < 0 ? 0 : di > 0 ? 3 : 1 }])
  return { island, objs }
}

/** A new village and its owner, looking as [looks]. */
export function newSave(seed: string, looks: Looks): Save {
  const { objs } = buildVillage(seed)
  const save: Save = {
    v: 1, seed, looks, clovers: 1000, inv: Array.from({ length: BAG }, () => null), objs, room: { wall: 0, floor: 0, items: [[1, 1, 'bed', 0], [5, 2, 'lamp', 0]] },
    friends: {}, talked: {}, book: [], day: '', stats: {},
  }
  save.inv[0] = { id: 'f:chair', n: 1 }
  return save
}

/** Today as kept: the local date. */
export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

/** A new day in the village: weeds and shells come up, fossils are buried, rocks are full again, holes close, saplings and bulbs grow. */
export function newDay(save: Save, island: Island, day: string, now: number) {
  if (save.day === day) return false
  const rng = new Random(save.seed, `cove|day|${day}`)
  const taken = new Map<number, Obj>()
  for (const [i, j, obj] of save.objs) taken.set(idx(island, i, j), obj)
  const kept: [number, number, Obj][] = []
  for (const entry of save.objs) {
    const [, , obj] = entry
    if (obj.t === 'hole' || obj.t === 'shell' || obj.t === 'crack') continue
    if (obj.t === 'rock') obj.hits = 0
    if (obj.t === 'sapling' && now - obj.at > 2 * 86_400_000) entry[2] = { t: 'tree', f: obj.f, at: 0 }
    if (obj.t === 'bulb' && now - obj.at > 20 * 3600_000) entry[2] = { t: 'flower', c: obj.c }
    kept.push(entry)
  }
  const used = new Set(kept.map(([i, j]) => idx(island, i, j)))
  const free = (i: number, j: number, kinds: Kind[]) => {
    const cell = cellAt(island, i, j)
    return !!cell && kinds.includes(cell.k) && !used.has(idx(island, i, j)) && island.bldAt[idx(island, i, j)]! < 0 && !nearDoor(island, i, j)
  }
  const add = (count: number, kinds: Kind[], make: () => Obj) => {
    for (let n = 0, made = 0; n < 500 && made < count; n++) {
      const i = rng.int(island.w)
      const j = rng.int(island.h)
      if (!free(i, j, kinds)) continue
      kept.push([i, j, make()])
      used.add(idx(island, i, j))
      made++
    }
  }
  const weeds = kept.filter(([, , o]) => o.t === 'weed').length
  add(Math.max(0, Math.min(DAILY.weeds, 14 - weeds)), ['grass', 'high'], () => ({ t: 'weed' }))
  add(DAILY.shells, ['sand'], () => ({ t: 'shell' }))
  add(DAILY.fossils, ['grass', 'high', 'sand'], () => ({ t: 'crack', fossil: rng.pick(FOSSILS).id }))
  save.objs = kept
  save.day = day
  return true
}

/** Whether [i], [j] lies just before a building's door (kept free). */
export function nearDoor(island: Island, i: number, j: number) {
  return island.blds.some(b => b.id !== 'dock' && j === b.j + b.h && i >= b.i && i < b.i + b.w)
}
