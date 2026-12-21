import { Random } from '../random'

/**
 * Getaway City's map, dealt from the seed: a valley with mountains along its north and west, a sea
 * coast in its east and south, and a city of blocks and two-lane roads in the flat land between,
 * its edge as ragged as the land lets it be. Units are metres; x runs east, z south. Traffic keeps
 * right.
 */
export const BLOCKS = 10
export const ROAD = 12
export const BLOCK = 64
export const PITCH = BLOCK + ROAD
export const SIDEWALK = 3
/** How far a lane's middle is from its road's middle. */
export const LANE = 3
export const SIZE = BLOCKS * PITCH + ROAD
/** The land outside the city comes in squares this many metres wide. */
export const TILE = 4
export const TILES = Math.ceil(SIZE / TILE)
/** A train's whole length, engine and carriages, in metres: its platforms are as long. */
export const TRAIN_LENGTH = 5 * 12 + 4 * 1.2

export type Vec = { x: number; z: number }
export type Rect = { x0: number; z0: number; x1: number; z1: number }
/** A gang's turf, or downtown, which belongs to nobody. */
export type Turf = 0 | 1 | 2
export const DOWNTOWN: Turf = 2

/** What a square of land is. */
export const WATER = 0
export const SAND = 1
export const GRASS = 2
export const HILL = 3
export const URBAN = 4
export const PIER = 5
/** Concrete out in the country: the army base, the airfield. */
export const PAVED = 6
/** A railway's gravel bed. */
export const RAIL = 7

/** The guns there are, besides fists. */
export type Gun = 'pistol' | 'smg' | 'shotgun'

export type SpecialKind = 'fire' | 'tank' | 'plane' | 'boat'

export type BuildingKind = 'house' | 'hedge' | 'barrel' | 'wreck' | 'tree' | 'hospital' | 'police' | 'garage' | 'spray' | 'gunshop' | 'firestation' | 'bank' | 'fence' | 'hangar' | 'tower' | 'pond' | 'container' | 'crane' | 'warehouse' | 'ship'
export type Building = Rect & { h: number; color: string; kind: BuildingKind; base?: number }
export type BlockKind = 'city' | 'park' | 'docks' | 'land'
/** A part of town with a look of its own: houses with gardens out at the edge, or the run-down streets. */
export type District = 'suburb' | 'shady'
export type Block = { i: number; j: number; rect: Rect; turf: Turf; kind: BlockKind; buildings: Building[]; bounds: Rect; district?: District }

export type World = {
  blocks: Block[]
  /** Each square of land's kind, row by row from the north-west. */
  ground: Uint8Array
  /** Each square's height: above 0 a hill, which nothing gets through. */
  height: Float32Array
  /** Each crossing's roads, a bit for each of [DIRECTIONS]. */
  roads: Uint8Array
  /** The big parks: a few blocks together, without roads between them. */
  parks: Rect[]
  piers: Rect[]
  /** Where the turfs part: blocks west of the first are the first gang's, east of the second the second's. */
  cuts: [number, number]
  hospital: Vec
  station: Vec
  spray: Vec
  /** Where guns are sold. */
  gunshop: Vec
  /** The bank's door. */
  bank: Vec
  /** A cargo ship at anchor out at sea, where a boat can lie alongside: its middle. */
  anchorage?: Vec
  /** Guns lying about, each in its place: back a while after it was taken. */
  stashes: (Vec & { weapon: Gun })[]
  /** Vehicles out of the ordinary, where they are kept: back there a while after one is wrecked. */
  vehicles: { kind: SpecialKind; x: number; z: number; a: number }[]
  /** The army base and the airfield's runway, where there was room for them. */
  base?: Rect
  runway?: Rect
  /**
   * The highways: each a straight line through the city, raised over a street on pillars, down to
   * the land outside it and into a tunnel in the hills (or out over the sea to an island's tunnel).
   */
  highways: Way[]
  /** Whether the railway goes all the way round, or stops short of the docks. */
  railLoop: boolean
  /** The ramps between the highways and the streets, each one-way, its deck sloping down to a street. */
  ramps: Way[]
  /** The pillars under the raised decks. */
  pillars: Pillar[]
  /** The ways a car takes between a highway and the streets, lane by lane. */
  links: Link[]
  /** Where the train stops: the platform's middle on the line, which side of it, and how far along. */
  stations: Station[]
  /** The railway round it all, closed, and how far along it each of its points is. */
  rail: Vec[]
  railAt: number[]
  /** Footpaths winding out over the land. */
  paths: Vec[][]
  /** The squares of sea a bridge crosses: cars drive over them, boats pass under. */
  bridge: Uint8Array
  /** The squares a road outside the city was laid over: grass at its sides rather than concrete. */
  verge: Uint8Array
  /** Where each of the three hands out jobs (the two gangs, then the fixer). */
  givers: [Vec, Vec, Vec]
  /** Where each of the three wants cars and packages brought. */
  garages: [Vec, Vec, Vec]
}

/**
 * A way between highway [road] and a street, as the lane a car keeps to: [exit] from the highway at
 * point [at] (going its way [dir]) down to crossing [node], or else from [node] up onto it there.
 */
export type Link = { path: Vec[]; node: [number, number]; road: number; at: number; dir: 1 | -1; exit: boolean }
/** How a highway ends: in a tunnel into the hills, or on an island out at sea, into a tunnel under it. */
export type WayEnd = 'tunnel' | 'island'
/**
 * A deck to drive on: its middle line, the height of its top at each point, half its width; a
 * barrier down the middle of a highway. A highway's [ends] say where its line goes on unseen.
 */
export type Way = { line: Vec[]; y: number[]; half: number; median: boolean; ends?: [WayEnd, WayEnd] }
/** A pillar under a deck: where, how thick, up to what height, and the way the deck over it runs. */
export type Pillar = { x: number; z: number; r: number; top: number; a: number }

/** How high a highway runs over the streets, and over the other one where they cross. */
export const DECK = 7
export const STACK = 13
/** Half a highway's width: two lanes each way and the barrier between. */
export const HIGHWAY_HALF = 7.4
export const RAMP_HALF = 3
/** The middles of a highway's two lanes each way, from its middle: the fast one inside, the slow one out. */
export const HIGHWAY_LANES_AT = [2, 5.4] as const
/** How far up or down a step onto a deck may be; under one at least this high there is room to pass. */
export const STEP = 1.3
export const CLEAR = 4.2
export type Station = { x: number; z: number; a: number; s: number; side: 1 | -1 }

export const DIRECTIONS: readonly [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]]

export function blockRect(i: number, j: number): Rect {
  const x0 = i * PITCH + ROAD
  const z0 = j * PITCH + ROAD
  return { x0, z0, x1: x0 + BLOCK, z1: z0 + BLOCK }
}

/** A smooth curve through [points] (Catmull-Rom), a point every [step] metres or so; closed when [loop]. */
export function curve(points: Vec[], step: number, loop: boolean): Vec[] {
  const out: Vec[] = []
  const n = points.length
  const at = (k: number) => points[loop ? ((k % n) + n) % n : Math.max(0, Math.min(n - 1, k))]!
  for (let k = 0; k < (loop ? n : n - 1); k++) {
    const p0 = at(k - 1)
    const p1 = at(k)
    const p2 = at(k + 1)
    const p3 = at(k + 2)
    const parts = Math.max(1, Math.round(Math.hypot(p2.x - p1.x, p2.z - p1.z) / step))
    for (let m = 0; m < parts; m++) {
      const t = m / parts
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) })
    }
  }
  if (!loop) out.push(points[n - 1]!)
  return out
}

/** The same line with its points every [step] metres along it, evenly. */
export function resample(line: Vec[], step: number): Vec[] {
  if (line.length < 2) return line
  const out: Vec[] = [line[0]!]
  let left = step
  for (let k = 1; k < line.length; k++) {
    let a = line[k - 1]!
    const b = line[k]!
    let span = Math.hypot(b.x - a.x, b.z - a.z)
    while (span >= left) {
      const f = left / span
      a = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f }
      out.push(a)
      span -= left
      left = step
    }
    left -= span
  }
  const last = line[line.length - 1]!
  if (Math.hypot(last.x - out[out.length - 1]!.x, last.z - out[out.length - 1]!.z) > step * 0.3) out.push(last)
  return out
}

/** The middle of the crossing (i, j), 0 to [BLOCKS] each. */
export function node(i: number, j: number): Vec {
  return { x: i * PITCH + ROAD / 2, z: j * PITCH + ROAD / 2 }
}

const nodeIndex = (i: number, j: number) => j * (BLOCKS + 1) + i
const inGrid = (i: number, j: number) => i >= 0 && j >= 0 && i <= BLOCKS && j <= BLOCKS

/** The ways out of crossing (i, j) that have a road. */
export function exits(world: World, i: number, j: number): [number, number][] {
  if (!inGrid(i, j)) return []
  const bits = world.roads[nodeIndex(i, j)]!
  return DIRECTIONS.filter((_, k) => bits & (1 << k)) as [number, number][]
}

export function hasRoad(world: World, i: number, j: number, di: number, dj: number): boolean {
  return exits(world, i, j).some(([a, b]) => a === di && b === dj)
}

/** The nearest crossing that has roads. */
export function nearestNode(world: World, x: number, z: number): [number, number] {
  const ci = Math.round((x - ROAD / 2) / PITCH)
  const cj = Math.round((z - ROAD / 2) / PITCH)
  let best: [number, number] = [ci, cj]
  let bestD = Infinity
  for (let r = 0; r < BLOCKS && bestD === Infinity; r++) {
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (!inGrid(i, j) || !world.roads[nodeIndex(i, j)]) continue
        const at = node(i, j)
        const d = Math.hypot(at.x - x, at.z - z)
        if (d < bestD) { bestD = d; best = [i, j] }
      }
    }
  }
  return best
}

export function turfAt(world: World, x: number): Turf {
  const i = Math.floor((x - ROAD) / PITCH)
  return i < world.cuts[0] ? 0 : i >= world.cuts[1] ? 1 : DOWNTOWN
}

/** Whether a point is on a road (not on a block). */
export function onRoad(x: number, z: number): boolean {
  const mx = ((x % PITCH) + PITCH) % PITCH
  const mz = ((z % PITCH) + PITCH) % PITCH
  return mx < ROAD || mz < ROAD
}

const PALETTES: Record<Turf, string[]> = {
  0: ['#a0522d', '#b5653a', '#8c3b2a', '#c2794a', '#7a4a3a', '#9e6b4f'],
  1: ['#5b4a7a', '#6e5a91', '#4a4560', '#7f6aa3', '#5d5470', '#8a7fa8'],
  2: ['#5f7f9a', '#6c8aa3', '#4e6b85', '#8aa0b3', '#3f5f7a', '#7895ab', '#9aa7b0'],
}
/** Soot-dark brick and grime, and pastel family houses. */
const SHADY = ['#4a3f3a', '#5a4636', '#3e3a40', '#5c5048', '#463a32', '#4f4a44']
const SUBURB = ['#e8dcc0', '#cfe0e8', '#d8e8cf', '#f0d0c0', '#e8e0a8', '#d8d0e8']
const TREES = ['#2f8f46', '#3a9e52', '#277a3c', '#4a8f3a']

export function groundAt(world: World, x: number, z: number): number {
  const tx = Math.floor(x / TILE)
  const tz = Math.floor(z / TILE)
  if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) return HILL
  // A bridge is ground to stand on.
  return world.bridge[tz * TILES + tx] ? PAVED : world.ground[tz * TILES + tx]!
}

/** Whether nothing can pass the square there: the sea, a pond's edge or a hill. */
export function blockedAt(world: World, x: number, z: number): boolean {
  const g = groundAt(world, x, z)
  return g === WATER || g === HILL
}

export function makeWorld(seed: string): World {
  const random = new Random(seed, 'city|world')
  const phase = Array.from({ length: 8 }, () => random.next() * Math.PI * 2)
  const wobble = (v: number, a: number, b: number) => Math.sin(v / a + phase[b]!) + 0.45 * Math.sin(v / (a * 0.37) + phase[b + 1]!)
  // The coasts, east and south, and the mountains: along the north and west, and one big one.
  const coastX = (z: number) => SIZE - 58 + 20 * wobble(z, 80, 0)
  const coastZ = (x: number) => SIZE - 52 + 18 * wobble(x, 70, 2)
  const peak = { x: SIZE * (0.16 + random.next() * 0.08), z: SIZE * (0.16 + random.next() * 0.1), r: 120 + random.next() * 30 }
  const lump = (x: number, z: number) => Math.sin(x / 19 + phase[4]!) * Math.cos(z / 23 + phase[5]!) + 0.5 * Math.sin((x + z) / 11 + phase[6]!)
  const heightAt = (x: number, z: number) => {
    const edge = Math.min(x, z) - (14 + 10 * wobble(x + z, 60, 4))
    const ridge = edge < 40 ? 34 * Math.pow(1 - Math.max(0, edge) / 40, 1.3) : 0
    const d = Math.hypot(x - peak.x, z - peak.z) / peak.r
    const mountain = d < 1 ? 62 * Math.pow(1 - d, 1.5) : 0
    const h = Math.max(ridge, mountain)
    return h > 0 ? h + lump(x, z) * Math.min(4, h * 0.3) : 0
  }

  const ground = new Uint8Array(TILES * TILES)
  const height = new Float32Array(TILES * TILES)
  for (let tz = 0; tz < TILES; tz++) {
    for (let tx = 0; tx < TILES; tx++) {
      const x = tx * TILE + TILE / 2
      const z = tz * TILE + TILE / 2
      const k = tz * TILES + tx
      const sea = Math.min(coastX(z) - x, coastZ(x) - z)
      const h = heightAt(x, z)
      if (sea < 0) ground[k] = WATER
      else if (h > 1.2) { ground[k] = HILL; height[k] = h }
      else ground[k] = sea < 12 + 3 * wobble(x - z, 30, 6) ? SAND : GRASS
    }
  }
  const tileOf = (x: number, z: number) => ground[Math.max(0, Math.min(TILES - 1, Math.floor(z / TILE))) * TILES + Math.max(0, Math.min(TILES - 1, Math.floor(x / TILE)))]!
  /** Whether a whole rectangle is flat dry land. */
  const flat = (r: Rect) => {
    for (let z = r.z0; z <= r.z1; z += TILE / 2) for (let x = r.x0; x <= r.x1; x += TILE / 2) if (tileOf(x, z) !== GRASS) return false
    return true
  }

  // The city: blocks on flat land with room for their roads round them, in a ragged round shape.
  const candidate: boolean[] = []
  let ci = 0
  let cj = 0
  let count = 0
  for (let j = 0; j < BLOCKS; j++) {
    for (let i = 0; i < BLOCKS; i++) {
      const r = blockRect(i, j)
      const ok = flat({ x0: r.x0 - ROAD, z0: r.z0 - ROAD, x1: r.x1 + ROAD, z1: r.z1 + ROAD })
      candidate.push(ok)
      if (ok) { ci += i; cj += j; count++ }
    }
  }
  ci /= count || 1
  cj /= count || 1
  // Leaning towards the east coast, so the city has a waterfront.
  ci += 0.95
  const inCity = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= BLOCKS || j >= BLOCKS || !candidate[j * BLOCKS + i]) return false
    const angle = Math.atan2(j - cj, i - ci)
    // About 270 m round, give or take.
    return Math.hypot(i - ci, j - cj) * PITCH < 268 + 48 * Math.sin(angle * 3 + phase[7]!) + 30 * Math.sin(angle * 5 + phase[0]!)
  }
  // Only the largest piece joined together, so every road leads everywhere.
  const kinds: BlockKind[] = Array.from({ length: BLOCKS * BLOCKS }, () => 'land')
  {
    let best: number[] = []
    const seen = new Set<number>()
    for (let start = 0; start < BLOCKS * BLOCKS; start++) {
      if (seen.has(start) || !inCity(start % BLOCKS, Math.floor(start / BLOCKS))) continue
      const piece = [start]
      seen.add(start)
      for (let n = 0; n < piece.length; n++) {
        const i = piece[n]! % BLOCKS
        const j = Math.floor(piece[n]! / BLOCKS)
        for (const [di, dj] of DIRECTIONS) {
          const k = (j + dj) * BLOCKS + i + di
          if (inCity(i + di, j + dj) && !seen.has(k)) { seen.add(k); piece.push(k) }
        }
      }
      if (piece.length > best.length) best = piece
    }
    for (const k of best) kinds[k] = 'city'
  }
  const kindOf = (i: number, j: number): BlockKind => (i < 0 || j < 0 || i >= BLOCKS || j >= BLOCKS ? 'land' : kinds[j * BLOCKS + i]!)
  const urban = (i: number, j: number) => kindOf(i, j) !== 'land'

  /** How far east of a block's road the sea begins, if near enough for piers. */
  const seaBeyond = (r: Rect) => {
    for (let d = 0; d <= 70; d += 2) if ([r.z0 + 8, r.z1 - 8].every(z => tileOf(r.x1 + ROAD + d, z) === WATER)) return d
    return undefined
  }
  // The docks: city blocks on the east coast, with the sea close beyond their road.
  const onShore = (k: number) => {
    const i = k % BLOCKS
    const j = Math.floor(k / BLOCKS)
    return kinds[k] === 'city' && !urban(i + 1, j) && seaBeyond(blockRect(i, j)) !== undefined
  }
  if (!kinds.some((_, k) => onShore(k))) {
    // No waterfront: a harbour district out along one row to the coast, the shortest there is.
    let best: number[] | undefined
    for (let j = 0; j < BLOCKS; j++) {
      const east = kinds.reduce((last, kind, k) => (kind === 'city' && Math.floor(k / BLOCKS) === j ? Math.max(last, k % BLOCKS) : last), -1)
      if (east < 0) continue
      const strip: number[] = []
      for (let i = east + 1; i < BLOCKS && candidate[j * BLOCKS + i]; i++) {
        strip.push(j * BLOCKS + i)
        if (seaBeyond(blockRect(i, j)) !== undefined) {
          if (!best || strip.length < best.length) best = [...strip]
          break
        }
      }
    }
    for (const k of best ?? []) kinds[k] = 'city'
  }
  const shore = random.shuffle(Array.from({ length: BLOCKS * BLOCKS }, (_, k) => k).filter(k => {
    const i = k % BLOCKS
    const j = Math.floor(k / BLOCKS)
    if (kinds[k] !== 'city' || urban(i + 1, j)) return false
    return seaBeyond(blockRect(i, j)) !== undefined
  }))
  const docks: number[] = []
  for (const k of shore) {
    if (docks.length >= 3) break
    if (!docks.length || docks.some(d => Math.abs(Math.floor(d / BLOCKS) - Math.floor(k / BLOCKS)) === 1 && d % BLOCKS === k % BLOCKS)) docks.push(k)
  }
  for (const k of docks) kinds[k] = 'docks'

  // Big parks: two blocks side by side, the road between them gone.
  const parks: Rect[] = []
  const closed = new Set<string>()
  for (const k of random.shuffle(Array.from({ length: BLOCKS * BLOCKS }, (_, n) => n))) {
    if (parks.length >= 2) break
    const i = k % BLOCKS
    const j = Math.floor(k / BLOCKS)
    const across = random.next() < 0.5
    const square = across ? ([[i, j], [i + 1, j]] as const) : ([[i, j], [i, j + 1]] as const)
    if (!square.every(([a, b]) => kindOf(a, b) === 'city')) continue
    // Not right beside another park, and not where the inner roads hold the city together alone.
    if (parks.some(p => Math.abs(p.x0 - blockRect(i, j).x0) < PITCH * 2 && Math.abs(p.z0 - blockRect(i, j).z0) < PITCH * 2)) continue
    for (const [a, b] of square) kinds[b * BLOCKS + a] = 'park'
    // The road between the two: from (i + 1, j) south, or from (i, j + 1) east.
    const [a, b, di, dj] = across ? [i + 1, j, 0, 1] : [i, j + 1, 1, 0]
    closed.add(`${a},${b},${di},${dj}`).add(`${a + di},${b + dj},${-di},${-dj}`)
    const last = blockRect(...square[1])
    parks.push({ x0: blockRect(i, j).x0, z0: blockRect(i, j).z0, x1: last.x1, z1: last.z1 })
  }

  // The roads: along every side of a block of the city.
  const roads = new Uint8Array((BLOCKS + 1) * (BLOCKS + 1))
  for (let j = 0; j <= BLOCKS; j++) {
    for (let i = 0; i <= BLOCKS; i++) {
      DIRECTIONS.forEach(([di, dj], bit) => {
        if (!inGrid(i + di, j + dj) || closed.has(`${i},${j},${di},${dj}`)) return
        // The two blocks either side of the road from (i, j) towards (i + di, j + dj).
        const sides = di ? [[Math.min(i, i + di), j - 1], [Math.min(i, i + di), j]] : [[i - 1, Math.min(j, j + dj)], [i, Math.min(j, j + dj)]]
        if (sides.some(([a, b]) => urban(a!, b!))) roads[nodeIndex(i, j)]! |= 1 << bit
      })
    }
  }
  // The ground under the city is the city's.
  const pave = (r: Rect) => {
    for (let tz = Math.floor(r.z0 / TILE); tz < Math.ceil(r.z1 / TILE); tz++) for (let tx = Math.floor(r.x0 / TILE); tx < Math.ceil(r.x1 / TILE); tx++) if (tx >= 0 && tz >= 0 && tx < TILES && tz < TILES) ground[tz * TILES + tx] = URBAN
  }
  for (let j = 0; j <= BLOCKS; j++) {
    for (let i = 0; i <= BLOCKS; i++) {
      const bits = roads[nodeIndex(i, j)]!
      if (!bits) continue
      const at = node(i, j)
      pave({ x0: at.x - ROAD / 2, z0: at.z - ROAD / 2, x1: at.x + ROAD / 2, z1: at.z + ROAD / 2 })
      if (bits & 1) pave({ x0: at.x, z0: at.z - ROAD / 2, x1: at.x + PITCH, z1: at.z + ROAD / 2 })
      if (bits & 2) pave({ x0: at.x - ROAD / 2, z0: at.z, x1: at.x + ROAD / 2, z1: at.z + PITCH })
    }
  }
  for (let k = 0; k < kinds.length; k++) if (kinds[k] !== 'land') pave(blockRect(k % BLOCKS, Math.floor(k / BLOCKS)))
  for (const park of parks) pave(park)

  // The turfs, by the city's own width: its west third, its east third, downtown between.
  const columns = kinds.map((kind, k) => (kind === 'land' ? -1 : k % BLOCKS)).filter(i => i >= 0)
  const lo = Math.min(...columns)
  const hi = Math.max(...columns)
  const third = (hi - lo + 1) / 3
  const cuts: [number, number] = [Math.round(lo + third), Math.round(hi + 1 - third)]
  const turfOf = (i: number): Turf => (i < cuts[0] ? 0 : i >= cuts[1] ? 1 : DOWNTOWN)

  // The special places, each in a city block of its own.
  const cityBlocks = (turf: Turf) => random.shuffle(kinds.map((kind, k) => [k % BLOCKS, Math.floor(k / BLOCKS), kind] as const).filter(([i, , kind]) => kind === 'city' && turfOf(i) === turf).map(([i, j]) => [i, j] as [number, number]))
  const anyCity = () => kinds.map((kind, k) => [k % BLOCKS, Math.floor(k / BLOCKS), kind] as const).filter(([, , kind]) => kind === 'city').map(([i, j]) => [i, j] as [number, number])
  const taken = new Set<string>()
  const take = (choices: [number, number][]) => {
    // A turf too small for all its places borrows a block from the rest of the city.
    const found = choices.find(([i, j]) => !taken.has(`${i},${j}`)) ?? anyCity().find(([i, j]) => !taken.has(`${i},${j}`)) ?? anyCity()[0]!
    taken.add(`${found[0]},${found[1]}`)
    return found
  }
  const rust = cityBlocks(0)
  const velvet = cityBlocks(1)
  const downtown = cityBlocks(DOWNTOWN)
  const special = {
    giver0: take(rust), garage0: take(rust),
    giver1: take(velvet), garage1: take(velvet),
    giver2: take(downtown), garage2: take(downtown),
    hospital: take(downtown), police: take(downtown), gunshop: take(downtown), bank: take(downtown), firestation: take(random.shuffle([...downtown, ...rust, ...velvet])), spray: take(random.shuffle([...rust, ...velvet])),
  }
  const kindAt = new Map<string, keyof typeof special>()
  for (const [name, [i, j]] of Object.entries(special) as [keyof typeof special, [number, number]][]) kindAt.set(`${i},${j}`, name)
  /** In front of a block: on its sidewalk, the middle of its south side. */
  const front = ([i, j]: [number, number]): Vec => ({ x: blockRect(i, j).x0 + BLOCK / 2, z: blockRect(i, j).z1 - SIDEWALK / 2 })

  // Districts: houses with gardens round the city's edge, and a few run-down blocks in one gang's turf.
  const districts = new Map<string, District>()
  {
    const plain = (i: number, j: number) => kindOf(i, j) === 'city' && !kindAt.has(`${i},${j}`)
    // In whichever gang's turf has the room: up to four blocks side by side.
    const grow = (gang: Turf) => {
      const seeds = random.shuffle(Array.from({ length: BLOCKS * BLOCKS }, (_, k) => [k % BLOCKS, Math.floor(k / BLOCKS)] as [number, number])
        .filter(([i, j]) => plain(i, j) && turfOf(i) === gang))
      let best: [number, number][] = []
      for (const start of seeds) {
        const shady: [number, number][] = [start]
        for (let n = 0; n < shady.length && shady.length < 4; n++) {
          const [i, j] = shady[n]!
          for (const [di, dj] of DIRECTIONS) {
            const next: [number, number] = [i + di, j + dj]
            if (shady.length < 4 && plain(...next) && turfOf(next[0]) === gang && !shady.some(([a, b]) => a === next[0] && b === next[1])) shady.push(next)
          }
        }
        if (shady.length > best.length) best = shady
      }
      return best
    }
    const first: Turf = random.next() < 0.5 ? 0 : 1
    const a = grow(first)
    const b = grow((1 - first) as Turf)
    for (const [i, j] of b.length > a.length ? b : a) districts.set(`${i},${j}`, 'shady')
    for (let j = 0; j < BLOCKS; j++) for (let i = 0; i < BLOCKS; i++) {
      if (plain(i, j) && !districts.has(`${i},${j}`) && turfOf(i) !== DOWNTOWN && Math.hypot(i - ci, j - cj) * PITCH > 190) districts.set(`${i},${j}`, 'suburb')
    }
  }

  const blocks: Block[] = []
  const piers: Rect[] = []
  for (let j = 0; j < BLOCKS; j++) {
    for (let i = 0; i < BLOCKS; i++) {
      const rect = blockRect(i, j)
      const kind = kinds[j * BLOCKS + i]!
      const turf = turfOf(i)
      const buildings: Building[] = []
      const inner: Rect = { x0: rect.x0 + SIDEWALK, z0: rect.z0 + SIDEWALK, x1: rect.x1 - SIDEWALK, z1: rect.z1 - SIDEWALK }
      const special = kindAt.get(`${i},${j}`)
      const smallPark = kind === 'city' && !special && random.next() < 0.08
      if (kind === 'park' || smallPark) {
        trees(buildings, random, inner, smallPark ? random.between(12, 18) : random.between(10, 16))
      } else if (kind === 'docks') {
        dockYard(buildings, piers, random, rect, inner, seaBeyond(rect) ?? 0)
      } else if (kind === 'city' && special) {
        const own = special === 'hospital' ? 'hospital' : special === 'police' ? 'police' : special === 'spray' ? 'spray' : special === 'gunshop' ? 'gunshop' : special === 'firestation' ? 'firestation' : special === 'bank' ? 'bank' : 'garage'
        const colors = { hospital: '#e8e4dc', police: '#3d5a99', spray: '#2bb3a8', gunshop: '#3a3a3a', firestation: '#b23a2a', bank: '#d8cfb4', garage: '#6b6b6b' }
        // Set back behind a forecourt.
        buildings.push({ x0: inner.x0 + 10, z0: inner.z0 + 4, x1: inner.x1 - 10, z1: inner.z1 - 22, h: own === 'hospital' ? 14 : own === 'bank' ? 16 : 8, color: colors[own], kind: own })
      } else if (kind === 'city' && districts.get(`${i},${j}`) === 'suburb') {
        suburb(buildings, random, inner)
      } else if (kind === 'city') {
        const shady = districts.get(`${i},${j}`) === 'shady'
        // The block cut into lots, each with a house.
        const lots: Rect[] = [inner]
        for (let cut = random.between(4, 7); cut > 0; cut--) {
          const lot = lots.shift()!
          const wide = lot.x1 - lot.x0 >= lot.z1 - lot.z0
          const at = 0.35 + random.next() * 0.3
          if (wide) {
            const x = lot.x0 + (lot.x1 - lot.x0) * at
            lots.push({ ...lot, x1: x }, { ...lot, x0: x })
          } else {
            const z = lot.z0 + (lot.z1 - lot.z0) * at
            lots.push({ ...lot, z1: z }, { ...lot, z0: z })
          }
        }
        const middle = Math.max(0, 1 - (Math.hypot(i - ci, j - cj) * PITCH) / 270)
        for (const lot of lots) {
          // Now and then an open yard, room to walk through and park: more of them where it is run down.
          if (random.next() < (shady ? 0.3 : 0.14)) {
            if (shady) junkYard(buildings, random, lot)
            continue
          }
          // Low enough that the camera above always sees over them.
          const h = shady ? 3 + random.next() * 7 : turf === DOWNTOWN ? 9 + random.next() * 14 * middle + random.next() * 6 : 4 + random.next() * 9
          buildings.push({ x0: lot.x0 + 0.8, z0: lot.z0 + 0.8, x1: lot.x1 - 0.8, z1: lot.z1 - 0.8, h, color: random.pick(shady ? SHADY : PALETTES[turf]), kind: 'house' })
        }
      }
      blocks.push({ i, j, rect, turf, kind: smallPark ? 'park' : kind, buildings, bounds: rect, district: smallPark ? undefined : districts.get(`${i},${j}`) })
    }
  }
  // A pond in each big park.
  for (const park of parks) {
    const block = blocks.find(b => b.rect.x0 === park.x0 && b.rect.z0 === park.z0)!
    const cx = (park.x0 + park.x1) / 2 + (random.next() - 0.5) * 20
    const cz = (park.z0 + park.z1) / 2 + (random.next() - 0.5) * 20
    const w = 22 + random.next() * 14
    const d = 16 + random.next() * 12
    block.buildings.push({ x0: cx - w / 2, z0: cz - d / 2, x1: cx + w / 2, z1: cz + d / 2, h: 0.05, color: '#3d7fb0', kind: 'pond' })
    for (const b of blocks) {
      if (b.rect.x0 < park.x0 || b.rect.x1 > park.x1 || b.rect.z0 < park.z0 || b.rect.z1 > park.z1) continue
      b.buildings = b.buildings.filter(tree => tree.kind !== 'tree' || tree.x1 < cx - w / 2 - 1 || tree.x0 > cx + w / 2 + 1 || tree.z1 < cz - d / 2 - 1 || tree.z0 > cz + d / 2 + 1)
    }
    // Trees on the ground where the road was, too, clear of the pond.
    const extra: Building[] = []
    trees(extra, random, { x0: park.x0 + 9, z0: park.z0 + 9, x1: park.x1 - 9, z1: park.z1 - 9 }, 10)
    block.buildings.push(...extra.filter(tree => tree.x1 < cx - w / 2 - 1 || tree.x0 > cx + w / 2 + 1 || tree.z1 < cz - d / 2 - 1 || tree.z0 > cz + d / 2 + 1))
  }
  for (const pier of piers) {
    for (let tz = Math.floor(pier.z0 / TILE); tz < Math.ceil(pier.z1 / TILE); tz++) {
      for (let tx = Math.floor(pier.x0 / TILE); tx < Math.ceil(pier.x1 / TILE); tx++) if (tx < TILES && tz < TILES) ground[tz * TILES + tx] = PIER
    }
  }
  // ── A railway round the city, highways through it, footpaths over the land ──
  const bridge = new Uint8Array(TILES * TILES)
  const verge = new Uint8Array(TILES * TILES)
  const urbanBlocks = blocks.filter(b => b.kind !== 'land')
  const mx = urbanBlocks.reduce((sum, b) => sum + (b.rect.x0 + b.rect.x1) / 2, 0) / urbanBlocks.length
  const mz = urbanBlocks.reduce((sum, b) => sum + (b.rect.z0 + b.rect.z1) / 2, 0) / urbanBlocks.length
  const corners: (readonly [number, number])[] = urbanBlocks.flatMap(b => [[b.rect.x0 - ROAD, b.rect.z0 - ROAD], [b.rect.x1 + ROAD, b.rect.z0 - ROAD], [b.rect.x0 - ROAD, b.rect.z1 + ROAD], [b.rect.x1 + ROAD, b.rect.z1 + ROAD]] as const)
  // The piers too, and the ship between them, with room.
  for (const p of piers) corners.push([p.x1 + 14, p.z0 - 10], [p.x1 + 14, p.z1 + 10])
  /** A loop round the city [gap] metres beyond its outer roads, kept [margin] from the map's edge. */
  const ring = (gap: number, margin: number): { line: Vec[]; loop: boolean } => {
    const n = 48
    let radius = Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2
      let far = 0
      for (const [x, z] of corners) {
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(z - mz, x - mx) - a), Math.cos(Math.atan2(z - mz, x - mx) - a)))
        if (off < 0.45) far = Math.max(far, Math.hypot(x - mx, z - mz) * Math.cos(off))
      }
      return far + gap
    })
    // Smoothed, so it sweeps round rather than following every corner.
    for (let pass = 0; pass < 3; pass++) radius = radius.map((r, k) => Math.max(r, (radius[(k + n - 1) % n]! + r * 2 + radius[(k + 1) % n]!) / 4))
    const points = radius.map((r, k) => {
      const a = (k / n) * Math.PI * 2
      return { x: Math.max(margin, Math.min(SIZE - margin, mx + Math.cos(a) * r)), z: Math.max(margin, Math.min(SIZE - margin, mz + Math.sin(a) * r)) }
    })
    // Pushed in by the map's edge onto the docks, it stops there: open, from one side of them round to the other.
    const smooth = curve(points, 4, true)
    const m = smooth.length
    const blocked = smooth.map(p => piers.some(q => p.x > q.x0 - 12 && p.x < q.x1 + 12 && p.z > q.z0 - 16 && p.z < q.z1 + 16))
    if (!blocked.some(Boolean)) return { line: smooth, loop: true }
    let best: Vec[] = []
    for (let start = 0; start < m; start++) {
      if (!blocked[start] || blocked[(start + 1) % m]) continue
      const run: Vec[] = []
      for (let k = 1; k <= m && !blocked[(start + k) % m]; k++) run.push(smooth[(start + k) % m]!)
      if (run.length > best.length) best = run
    }
    // Its ends drawn back onto dry land, well clear of the docks, where they can end properly.
    const wet = (p: Vec) => tileOf(p.x, p.z) === WATER || piers.some(q => p.x > q.x0 - 30 && p.x < q.x1 + 30 && p.z > q.z0 - 30 && p.z < q.z1 + 30)
    let lo = 0
    let hi = best.length - 1
    while (lo < hi && wet(best[lo]!)) lo++
    while (hi > lo && wet(best[hi]!)) hi--
    best = best.slice(Math.min(lo + 4, hi), Math.max(lo, hi - 4) + 1)
    return best.length >= 30 ? { line: best, loop: false } : { line: [], loop: false }
  }
  /** Lays [kind] under a line [half] metres each side: flat through the hills, a bridge over the sea. */
  const lay = (line: Vec[], half: number, kind: number) => {
    for (let k = 0; k < line.length; k++) {
      const a = line[k]!
      const b = line[Math.min(line.length - 1, k + 1)]!
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2))
      for (let s = 0; s <= steps; s++) {
        const x = a.x + ((b.x - a.x) * s) / steps
        const z = a.z + ((b.z - a.z) * s) / steps
        for (let tz = Math.floor((z - half) / TILE); tz <= Math.floor((z + half) / TILE); tz++) {
          for (let tx = Math.floor((x - half) / TILE); tx <= Math.floor((x + half) / TILE); tx++) {
            if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) continue
            if (Math.hypot((tx + 0.5) * TILE - x, (tz + 0.5) * TILE - z) > half + TILE * 0.5) continue
            const t = tz * TILES + tx
            const g = ground[t]!
            if (g === URBAN || g === PIER) continue
            if (g === WATER) { if (kind === RAIL) bridge[t] = 1; continue }
            if (kind === RAIL && g === PAVED) continue
            if (kind === PAVED && g !== PAVED) verge[t] = 1
            ground[t] = kind
            height[t] = 0
          }
        }
      }
    }
  }
  const { line: rail, loop: railLoop } = ring(36, 10)
  lay(rail, 3, RAIL)

  // ── Two highways through the city, one east and west, one north and south, each over a street
  // of its own on pillars, the second over the first where they cross. Out of town they come down
  // to the land and go into the hills by a tunnel, or out over the sea to an island and under it.
  const highways: Way[] = []
  const ramps: Way[] = []
  const links: Link[] = []
  const pillars: Pillar[] = []
  /** The squares under a raised deck: nothing is built there. */
  const under = new Uint8Array(TILES * TILES)
  const docksAt = (i: number, j: number) => kindOf(i, j) === 'docks'
  const bits = (i: number, j: number) => (inGrid(i, j) ? roads[nodeIndex(i, j)]! : 0)
  const roadsOut = (b: number) => (b & 1) + ((b >> 1) & 1) + ((b >> 2) & 1) + ((b >> 3) & 1)
  /** The street a highway follows: the row (or column) of crossings through the middle of the city, away from the docks. */
  const pickStreet = (across: boolean) => {
    let best = -1
    let bestScore = -Infinity
    for (let n = 2; n <= BLOCKS - 2; n++) {
      let score = 0
      for (let m = 0; m <= BLOCKS; m++) {
        const [i, j] = across ? [m, n] : [n, m]
        if (bits(i, j) & (across ? 1 : 2)) score += 1
        if (across ? docksAt(m, n - 1) || docksAt(m, n) || docksAt(m - 1, n - 1) || docksAt(m - 1, n) : docksAt(n - 1, m) || docksAt(n, m) || docksAt(n - 1, m - 1) || docksAt(n, m - 1)) score -= 50
      }
      score -= Math.abs(n - ((across ? cj : ci) + 0.5)) * 2.2
      if (score > bestScore) { bestScore = score; best = n }
    }
    return best
  }
  const row = pickStreet(true)
  const column = pickStreet(false)
  const crossing = node(column, row)
  /** A highway's line along its street, cut where it meets high ground (a tunnel) or out near the map's edge at sea (an island). */
  const highwayLine = (across: boolean): { line: Vec[]; ends: [WayEnd, WayEnd] } => {
    const at = across ? crossing.z : crossing.x
    const points: Vec[] = []
    for (let s = 6; s <= SIZE - 6; s += 3) points.push(across ? { x: s, z: at } : { x: at, z: s })
    const middle = points.findIndex(p => (across ? p.x : p.z) >= (across ? crossing.x : crossing.z))
    const high = (p: Vec) => {
      const t = Math.floor(p.z / TILE) * TILES + Math.floor(p.x / TILE)
      return ground[t] === HILL && height[t]! > 3.5
    }
    const ends: WayEnd[] = []
    const cut: number[] = []
    for (const way of [-1, 1]) {
      let k = middle
      while (k + way >= 0 && k + way < points.length && !high(points[k + way]!)) k += way
      // Short of the map's edge at sea: there an island.
      if (k + way < 0 || k + way >= points.length) {
        while (k !== middle && (across ? points[k]!.x : points[k]!.z) > SIZE - 16) k -= way
        while (k !== middle && (across ? points[k]!.x : points[k]!.z) < 16) k -= way
        // Not over the railway just before it ends, with no room to come down: it ends short of it.
        const railNear = (q: Vec) => rail.some(r => Math.abs(r.x - q.x) < HIGHWAY_HALF + 5 && Math.abs(r.z - q.z) < HIGHWAY_HALF + 5)
        let near = -1
        for (let back = 0; back < 20; back++) if (points[k - way * back] && railNear(points[k - way * back]!)) near = back
        if (near >= 0) {
          k -= way * (near + 1)
          while (k !== middle && railNear(points[k]!)) k -= way
          k -= way * 3
        }
        ends.push(tileOf(points[k]!.x, points[k]!.z) === WATER ? 'island' : 'tunnel')
      } else {
        ends.push('tunnel')
        // Room to come down from over the railway before the tunnel: its mouth further into the hill.
        for (let back = 1; back <= 26; back++) {
          const q = points[k - way * back]
          if (!q || tileOf(q.x, q.z) !== RAIL) continue
          const need = 26 - back
          const inside = (q: Vec | undefined) => !!q && Math.min(q.x, q.z, SIZE - q.x, SIZE - q.z) > 22
          for (let m = 0; m < need && inside(points[k + way]); m++) k += way
          break
        }
      }
      cut.push(k)
    }
    return { line: points.slice(cut[0], cut[1]! + 1), ends: [ends[0]!, ends[1]!] }
  }
  /** Raised where it passes over the city, the railway or the sea, sloping down outside it; down to its ends. */
  const profile = (line: Vec[], ends: [WayEnd, WayEnd], lift: (p: Vec) => number) => {
    const n = line.length
    const y = line.map((p, k) => {
      let want = lift(p)
      for (let off = -HIGHWAY_HALF - 4; off <= HIGHWAY_HALF + 4; off += 2) {
        for (const along of [-3, 0, 3]) {
          const a = line[Math.max(0, k - 1)]!
          const b = line[Math.min(n - 1, k + 1)]!
          const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
          const ux = (b.x - a.x) / l
          const uz = (b.z - a.z) / l
          const g = tileOf(p.x + ux * along - uz * off, p.z + uz * along + ux * off)
          if (g === URBAN || g === PIER || g === WATER || g === RAIL) want = Math.max(want, DECK)
        }
      }
      return want
    })
    const GRADE = 0.1 * 3
    for (let k = 1; k < n; k++) y[k] = Math.max(y[k]!, y[k - 1]! - GRADE)
    for (let k = n - 2; k >= 0; k--) y[k] = Math.max(y[k]!, y[k + 1]! - GRADE)
    for (const [e, kind] of [[0, ends[0]], [n - 1, ends[1]]] as const) {
      for (let k = 0; k < n; k++) {
        const s = Math.abs(k - e) * 3
        y[k] = kind === 'tunnel' ? Math.min(y[k]!, Math.max(0, (s - 12) * 0.12)) : s < 27 ? ISLAND : Math.min(y[k]!, ISLAND + (s - 27) * 0.12)
      }
    }
    // Over the railway whatever, close to an end too: steeper there if it must be.
    const over = line.map(p => rail.some(q => Math.abs(q.x - p.x) < HIGHWAY_HALF + 5 && Math.abs(q.z - p.z) < HIGHWAY_HALF + 5))
    line.forEach((_, k) => { if (over[k]) y[k] = Math.max(y[k]!, CLEAR + 0.6) })
    for (let k = 1; k < n; k++) y[k] = Math.max(y[k]!, y[k - 1]! - 0.45)
    for (let k = n - 2; k >= 0; k--) y[k] = Math.max(y[k]!, y[k + 1]! - 0.45)
    return y
  }
  const ISLAND = 1.5
  {
    const ew = highwayLine(true)
    const ewY = profile(ew.line, ew.ends, () => 0)
    highways.push({ line: ew.line, y: ewY, half: HIGHWAY_HALF, median: true, ends: ew.ends })
    const atCrossing = ewY[ew.line.findIndex(p => p.x >= crossing.x)] ?? 0
    const ns = highwayLine(false)
    const nsY = profile(ns.line, ns.ends, p => (atCrossing >= STEP && Math.abs(p.z - crossing.z) < 20 && Math.abs(p.x - crossing.x) < 1 ? atCrossing + STACK - DECK : 0))
    highways.push({ line: ns.line, y: nsY, half: HIGHWAY_HALF, median: true, ends: ns.ends })
  }
  // The ground under them: laid flat where they run low, kept clear where they are up.
  for (const way of highways) {
    const low = way.line.filter((_, k) => way.y[k]! < CLEAR)
    // Laid in short runs, so that a run never bridges a raised stretch.
    let run: Vec[] = []
    way.line.forEach((p, k) => {
      if (way.y[k]! < CLEAR) run.push(p)
      if (way.y[k]! >= CLEAR || k === way.line.length - 1) { if (run.length) lay(run, HIGHWAY_HALF + 1.5, PAVED); run = [] }
    })
    void low
    way.line.forEach(p => {
      for (let off = -HIGHWAY_HALF - 2; off <= HIGHWAY_HALF + 2; off += 2) for (let along = -2; along <= 2; along += 2) {
        const across = way === highways[0]
        const x = p.x + (across ? along : off)
        const z = p.z + (across ? off : along)
        const tx = Math.floor(x / TILE)
        const tz = Math.floor(z / TILE)
        if (tx >= 0 && tz >= 0 && tx < TILES && tz < TILES) under[tz * TILES + tx] = 1
      }
    })
  }
  /** Where a highway passes (x, z) and how high, if it does. */
  const deckOver = (h: number, p: Vec) => {
    const way = highways[h]!
    let k = 0
    for (let m = 1; m < way.line.length; m++) if (Math.hypot(way.line[m]!.x - p.x, way.line[m]!.z - p.z) < Math.hypot(way.line[k]!.x - p.x, way.line[k]!.z - p.z)) k = m
    return { k, y: way.y[k]!, d: Math.hypot(way.line[k]!.x - p.x, way.line[k]!.z - p.z) }
  }
  // ── Ramps: at two crossings along each highway, the side streets either side of it become
  // ramps, down from the deck to the next crossing, one lane down and one up.
  const connected = () => {
    let start = -1
    let total = 0
    for (let k = 0; k < roads.length; k++) if (roads[k]) { total++; if (start < 0) start = k }
    const seen = new Set([start])
    const queue = [start]
    while (queue.length) {
      const k = queue.pop()!
      const i = k % (BLOCKS + 1)
      const j = Math.floor(k / (BLOCKS + 1))
      DIRECTIONS.forEach(([di, dj], bit) => {
        if (!(roads[k]! & (1 << bit))) return
        const m = nodeIndex(i + di, j + dj)
        if (!seen.has(m)) { seen.add(m); queue.push(m) }
      })
    }
    return seen.size === total
  }
  highways.forEach((_, h) => {
    const across = h === 0
    const u = across ? { x: 1, z: 0 } : { x: 0, z: 1 }
    const r = { x: -u.z, z: u.x }
    const fixed = across ? row : column
    const chosen: number[] = []
    const candidates: number[] = []
    for (let m = 1; m < BLOCKS; m++) {
      const [i, j] = across ? [m, fixed] : [fixed, m]
      const [ri, rj] = [r.x, r.z]
      if (roadsOut(bits(i, j)) < 4 || roadsOut(bits(i + ri, j + rj)) < 3 || roadsOut(bits(i - ri, j - rj)) < 3) continue
      if (Math.abs(m - (across ? column : row)) < 2) continue
      if ([[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].some(([a, b]) => kindOf(a!, b!) === 'docks' || kindOf(a!, b!) === 'land')) continue
      const N = node(i, j)
      const over = deckOver(h, N)
      if (Math.abs(over.y - DECK) > 0.01 || over.d > 2) continue
      candidates.push(m)
    }
    if (!candidates.length) return
    const lo = Math.min(...candidates)
    const hi = Math.max(...candidates)
    for (const want of [lo + (hi - lo) * 0.25, lo + (hi - lo) * 0.75]) {
      const pick = [...candidates].sort((a, b) => Math.abs(a - want) - Math.abs(b - want)).find(m => chosen.every(c => Math.abs(c - m) >= 2))
      if (pick === undefined) continue
      const [i, j] = across ? [pick, fixed] : [fixed, pick]
      // The two side streets go; the city must still hang together without them.
      const saved = Array.from(roads)
      for (const sgn of [1, -1]) {
        const di = r.x * sgn
        const dj = r.z * sgn
        const bit = DIRECTIONS.findIndex(([a, b]) => a === di && b === dj)
        const back = DIRECTIONS.findIndex(([a, b]) => a === -di && b === -dj)
        roads[nodeIndex(i, j)]! &= ~(1 << bit)
        roads[nodeIndex(i + di, j + dj)]! &= ~(1 << back)
      }
      if (!connected()) { roads.set(saved); continue }
      chosen.push(pick)
      const N = node(i, j)
      for (const dir of [1, -1] as const) {
        const v = { x: u.x * dir, z: u.z * dir }
        const w = { x: r.x * dir, z: r.z * dir }
        const at = (a: number, b: number): Vec => ({ x: N.x + v.x * a + w.x * b, z: N.z + v.z * a + w.z * b })
        const foot: [number, number] = [i + w.x, j + w.z]
        const off = resample(curve([at(-40, HIGHWAY_LANES_AT[1]), at(-24, HIGHWAY_LANES_AT[1]), at(-11, 6.2), at(-LANE, 14), at(-LANE, 30), at(-LANE, PITCH - 7)], 3, false), 3)
        const on = resample(curve([at(LANE, PITCH - 5), at(LANE, 30), at(LANE, 14), at(11, 6.2), at(24, HIGHWAY_LANES_AT[1]), at(40, HIGHWAY_LANES_AT[1])], 3, false), 3)
        const yOf = (p: Vec) => {
          const f = (p.x - N.x) * w.x + (p.z - N.z) * w.z
          return DECK * Math.max(0, Math.min(1, (PITCH - 8 - f) / (PITCH - 8 - 13)))
        }
        for (const [path, exit] of [[off, true], [on, false]] as const) {
          ramps.push({ line: path, y: path.map(yOf), half: RAMP_HALF, median: false })
          const end = exit ? path[0]! : path[path.length - 1]!
          links.push({ path, node: foot, road: h, at: deckOver(h, end).k, dir, exit })
          // Pillars under its high part, clear of the crossing.
          for (let k = 2; k < path.length; k += 4) {
            const p = path[k]!
            const y = yOf(p)
            const q = path[k + 1] ?? path[k - 1]!
            if (y >= CLEAR && Math.max(Math.abs(p.x - N.x), Math.abs(p.z - N.z)) > ROAD / 2 + 3) pillars.push({ x: p.x, z: p.z, r: 0.55, top: y - 1, a: Math.atan2(q.z - p.z, q.x - p.x) })
          }
        }
      }
      // Room for the ramps to turn: the corners of the blocks round the crossing are cleared.
      for (const [a, b] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]] as const) {
        const block = blocks[b * BLOCKS + a]
        if (!block) continue
        const plainKinds = ['house', 'tree', 'hedge', 'barrel', 'wreck', 'fence', 'pond']
        block.buildings = block.buildings.filter(bd => !plainKinds.includes(bd.kind) || bd.x1 < N.x - 17 || bd.x0 > N.x + 17 || bd.z1 < N.z - 17 || bd.z0 > N.z + 17)
      }
    }
  })
  // Pillars under the highways where they are up: at the street's sidewalks in the city, one in the middle elsewhere.
  highways.forEach((way, h) => {
    const other = highways[1 - h]
    for (let k = 3; k < way.line.length; k += 6) {
      const p = way.line[k]!
      const y = way.y[k]!
      if (y < CLEAR) continue
      if (other && other.line.some(q => Math.abs(q.x - p.x) < HIGHWAY_HALF + 4 && Math.abs(q.z - p.z) < HIGHWAY_HALF + 4)) continue
      const [ni, nj] = [Math.round((p.x - ROAD / 2) / PITCH), Math.round((p.z - ROAD / 2) / PITCH)]
      const nd = node(ni, nj)
      if (Math.abs(p.x - nd.x) < ROAD / 2 + 4 && Math.abs(p.z - nd.z) < ROAD / 2 + 4) continue
      const t = Math.floor(p.z / TILE) * TILES + Math.floor(p.x / TILE)
      if (ground[t] === RAIL) continue
      if (ground[t] === URBAN) {
        // At the kerb: clear of the lanes, and of the people walking along the sidewalk.
        for (const side of [1, -1]) pillars.push({ x: p.x + (h === 0 ? 0 : side * (ROAD / 2 + 0.4)), z: p.z + (h === 0 ? side * (ROAD / 2 + 0.4) : 0), r: 0.5, top: y - 1.1, a: h === 0 ? 0 : Math.PI / 2 })
      } else pillars.push({ x: p.x, z: p.z, r: 1.1, top: y - 1.1, a: h === 0 ? 0 : Math.PI / 2 })
    }
  })
  for (const link of links) link.path = resample(link.path, 3)
  const railAt: number[] = [0]
  for (let k = 1; k < rail.length; k++) railAt.push(railAt[k - 1]! + Math.hypot(rail[k]!.x - rail[k - 1]!.x, rail[k]!.z - rail[k - 1]!.z))
  // Footpaths: from the city's edge out to the mountain, the beach and a meadow, winding.
  const paths: Vec[][] = []
  {
    const ends: Vec[] = []
    let peak: Vec | undefined
    let top = 0
    let beach: Vec | undefined
    for (let tz = 0; tz < TILES; tz += 2) for (let tx = 0; tx < TILES; tx += 2) {
      const t = tz * TILES + tx
      if (ground[t] === HILL && height[t]! > top && height[t]! < 34) { top = height[t]!; peak = { x: (tx + 0.5) * TILE, z: (tz + 0.5) * TILE } }
      if (ground[t] === SAND && (!beach || random.next() < 0.004)) beach = { x: (tx + 0.5) * TILE, z: (tz + 0.5) * TILE }
    }
    if (peak) ends.push(peak)
    if (beach) ends.push(beach)
    const starts: Vec[] = []
    for (let j = 0; j <= BLOCKS; j++) for (let i = 0; i <= BLOCKS; i++) if (roads[nodeIndex(i, j)]) starts.push(node(i, j))
    for (const end of ends) {
      if (!starts.length) continue
      const from = starts.reduce((p, q) => (Math.hypot(q.x - end.x, q.z - end.z) < Math.hypot(p.x - end.x, p.z - end.z) ? q : p))
      const length = Math.hypot(end.x - from.x, end.z - from.z)
      if (length < 20) continue
      // Through a few points pushed aside, for its bends.
      const points: Vec[] = [from]
      const bends = Math.max(2, Math.round(length / 40))
      for (let b = 1; b < bends; b++) {
        const t = b / bends
        const side = (random.next() - 0.5) * Math.min(40, length * 0.35)
        points.push({ x: from.x + (end.x - from.x) * t - ((end.z - from.z) / length) * side, z: from.z + (end.z - from.z) * t + ((end.x - from.x) / length) * side })
      }
      points.push(end)
      paths.push(curve(points, 2.5, false).filter(p => p.x > 4 && p.z > 4 && p.x < SIZE - 4 && p.z < SIZE - 4))
    }
  }

  const vehicles: World['vehicles'] = []
  {
    const [fi, fj] = special.firestation
    const r = blockRect(fi, fj)
    vehicles.push({ kind: 'fire', x: r.x0 + BLOCK / 2, z: r.z1 - SIDEWALK - 11, a: Math.PI / 2 })
  }
  // Boats moored by the outer piers, on the side away from the ship.
  for (const block of blocks.filter(b => b.kind === 'docks')) {
    const own = piers.filter(p => p.z0 >= block.rect.z0 && p.z1 <= block.rect.z1)
    const ends = own.length ? [{ x: own[0]!.x1 - 8, z: own[0]!.z0 - 4.2 }, { x: own[own.length - 1]!.x1 - 8, z: own[own.length - 1]!.z1 + 4.2 }] : []
    for (const { x, z } of ends) {
      if ([x - 4, x, x + 4].every(bx => tileOf(bx, z) === WATER && tileOf(bx, z - 1.3) === WATER && tileOf(bx, z + 1.3) === WATER)) vehicles.push({ kind: 'boat', x, z, a: 0 })
    }
  }
  // Out in the country, on flat open land clear of the city: the army base and the airfield.
  // Open flat grass first; else low land of any kind, levelled.
  const findOpen = (w: number, d: number): Rect | undefined => open(w, d, false) ?? open(w, d, true)
  const open = (w: number, d: number, loose: boolean): Rect | undefined => {
    const fits = (x: number, z: number) => {
      const tx = Math.floor(x / TILE)
      const tz = Math.floor(z / TILE)
      const g = tileOf(x, z)
      if (under[Math.max(0, Math.min(TILES - 1, tz)) * TILES + Math.max(0, Math.min(TILES - 1, tx))]) return false
      return g === GRASS || (loose && (g === SAND || (g === HILL && height[tz * TILES + tx]! < 16)))
    }
    for (let attempt = 0; attempt < 400; attempt++) {
      const x0 = 40 + random.next() * (SIZE - 80 - w)
      const z0 = 40 + random.next() * (SIZE - 80 - d)
      const r = { x0, z0, x1: x0 + w, z1: z0 + d }
      let ok = true
      for (let z = z0 - 8; z <= r.z1 + 8 && ok; z += TILE) for (let x = x0 - 8; x <= r.x1 + 8 && ok; x += TILE) if (!fits(x, z)) ok = false
      if (ok) return r
    }
    return undefined
  }
  const country = (r: Rect, items: Building[]) => {
    for (let tz = Math.floor(r.z0 / TILE); tz < Math.ceil(r.z1 / TILE); tz++) for (let tx = Math.floor(r.x0 / TILE); tx < Math.ceil(r.x1 / TILE); tx++) { ground[tz * TILES + tx] = PAVED; height[tz * TILES + tx] = 0; verge[tz * TILES + tx] = 0 }
    for (const item of items) {
      const [bi, bj] = blockIndex((item.x0 + item.x1) / 2, (item.z0 + item.z1) / 2)
      blocks[Math.max(0, Math.min(BLOCKS - 1, bj)) * BLOCKS + Math.max(0, Math.min(BLOCKS - 1, bi))]!.buildings.push(item)
    }
  }
  const runway = findOpen(200, 28) ?? findOpen(28, 200) ?? findOpen(160, 26) ?? findOpen(26, 160)
  if (runway) {
    const along = runway.x1 - runway.x0 > runway.z1 - runway.z0
    country(runway, [])
    // A tower and a hangar beside the strip, on its own concrete.
    const side = along ? { x0: runway.x0 + 20, z0: runway.z1, x1: runway.x0 + 60, z1: runway.z1 + 22 } : { x0: runway.x1, z0: runway.z0 + 20, x1: runway.x1 + 22, z1: runway.z0 + 60 }
    if ([side.x0, side.x1].every(x => [side.z0, side.z1].every(z => tileOf(x, z) === GRASS))) {
      country(side, [
        { x0: side.x0 + 2, z0: side.z0 + 4, x1: side.x0 + 6, z1: side.z0 + 8, h: 12, color: '#d8d4c8', kind: 'tower' },
        along ? { x0: side.x0 + 12, z0: side.z0 + 4, x1: side.x0 + 36, z1: side.z1 - 1, h: 8, color: '#8a8f99', kind: 'hangar' } : { x0: side.x0 + 4, z0: side.z0 + 12, x1: side.x1 - 1, z1: side.z0 + 36, h: 8, color: '#8a8f99', kind: 'hangar' },
      ])
    }
    vehicles.push(along ? { kind: 'plane', x: runway.x0 + 14, z: (runway.z0 + runway.z1) / 2, a: 0 } : { kind: 'plane', x: (runway.x0 + runway.x1) / 2, z: runway.z0 + 14, a: Math.PI / 2 })
  }
  const base = findOpen(60, 52) ?? findOpen(50, 44)
  if (base) {
    // A fence round it, the gate in the middle of its south side; a hangar; two tanks.
    const t = 0.5
    const gate = (base.x0 + base.x1) / 2
    const fence = (x0: number, z0: number, x1: number, z1: number): Building => ({ x0, z0, x1, z1, h: 2.4, color: '#7c7f74', kind: 'fence' })
    country(base, [
      fence(base.x0, base.z0, base.x1, base.z0 + t), fence(base.x0, base.z0, base.x0 + t, base.z1), fence(base.x1 - t, base.z0, base.x1, base.z1),
      fence(base.x0, base.z1 - t, gate - 7, base.z1), fence(gate + 7, base.z1 - t, base.x1, base.z1),
      { x0: base.x0 + 4, z0: base.z0 + 4, x1: base.x0 + 30, z1: base.z0 + 22, h: 9, color: '#5f6b4a', kind: 'hangar' },
    ])
    vehicles.push({ kind: 'tank', x: base.x1 - 20, z: base.z0 + 18, a: Math.PI / 2 }, { kind: 'tank', x: base.x1 - 8, z: base.z0 + 18, a: Math.PI / 2 })
  }

  // Stations on the railway: at both ends of an open line, and one nearest the city.
  const stations: Station[] = []
  if (rail.length > 20) {
    const total = railAt[railAt.length - 1]!
    const at = (s: number) => {
      let k = 0
      while (k < rail.length - 2 && railAt[k + 1]! < s) k++
      const a = rail[k]!
      const b = rail[k + 1]!
      const f = Math.max(0, Math.min(1, (s - railAt[k]!) / (Math.hypot(b.x - a.x, b.z - a.z) || 1)))
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, a: Math.atan2(b.z - a.z, b.x - a.x) }
    }
    let middle = 0
    let near = Infinity
    for (let k = 0; k < rail.length; k++) {
      const d = Math.hypot(rail[k]!.x - mx, rail[k]!.z - mz)
      if (d < near) { near = d; middle = railAt[k]! }
    }
    const long = TRAIN_LENGTH / 2 + 8
    const wanted = railLoop ? [middle, middle + total / 3, middle + (2 * total) / 3].map(s => s % total) : [long, total - long, middle]
    for (const [index, s] of wanted.entries()) {
      // An open line's two ends have their stations whatever: a line never just stops.
      const terminus = !railLoop && index < 2
      if ((!railLoop && (s < long - 0.1 || s > total - long + 0.1)) || (!terminus && stations.some(o => Math.abs(o.s - s) < 160))) continue
      const p = at(s)
      // The platform on the side with dry land, away from the highway.
      const sideScore = (side: number) => {
        let score = 0
        for (let d = -24; d <= 24; d += 4) {
          const x = p.x + Math.cos(p.a) * d - Math.sin(p.a) * 5 * side
          const z = p.z + Math.sin(p.a) * d + Math.cos(p.a) * 5 * side
          const g = tileOf(x, z)
          if (g === WATER || g === URBAN || g === PIER || under[Math.floor(z / TILE) * TILES + Math.floor(x / TILE)] === 1) score -= 10
          if (bridge[Math.floor(z / TILE) * TILES + Math.floor(x / TILE)]) score -= 10
        }
        return score
      }
      const side: 1 | -1 = sideScore(1) >= sideScore(-1) ? 1 : -1
      if (sideScore(side) < -20 && !terminus) continue
      stations.push({ ...p, s, side })
      // The platform's ground, level.
      for (let d = -26; d <= 26; d += 2) for (let off = 2.5; off <= 8; off += 2) {
        const tx = Math.floor((p.x + Math.cos(p.a) * d - Math.sin(p.a) * off * side) / TILE)
        const tz = Math.floor((p.z + Math.sin(p.a) * d + Math.cos(p.a) * off * side) / TILE)
        if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) continue
        const g = ground[tz * TILES + tx]!
        if (g === GRASS || g === SAND || g === HILL) { ground[tz * TILES + tx] = PAVED; height[tz * TILES + tx] = 0; verge[tz * TILES + tx] = 0 }
      }
    }
    stations.sort((a, b) => a.s - b.s)
  }
  // A ship at anchor: open water well off the coast, the nearest such to the docks (or the city).
  let anchorage: Vec | undefined
  {
    const docks = blocks.filter(b => b.kind === 'docks')
    const from = docks.length ? { x: docks[0]!.rect.x1, z: (docks[0]!.rect.z0 + docks[0]!.rect.z1) / 2 } : { x: SIZE / 2, z: SIZE / 2 }
    let best = Infinity
    for (let z = 26; z < SIZE - 26; z += 4) {
      for (let x = 36; x < SIZE - 36; x += 4) {
        let open = true
        for (let dz = -22; dz <= 22 && open; dz += 4) for (let dx = -32; dx <= 32 && open; dx += 4) if (tileOf(x + dx, z + dz) !== WATER || bridge[Math.floor((z + dz) / TILE) * TILES + Math.floor((x + dx) / TILE)]) open = false
        for (let dz = -22; dz <= 22 && open; dz += 4) for (let dx = -32; dx <= 32 && open; dx += 4) if (under[Math.floor((z + dz) / TILE) * TILES + Math.floor((x + dx) / TILE)]) open = false
        if (!open) continue
        const d = Math.hypot(x - from.x, z - from.z)
        if (d < best) { best = d; anchorage = { x, z } }
      }
    }
  }

  // Woods on the open land: thick in places, none in others.
  const woods = (x: number, z: number) => 0.5 + 0.35 * Math.sin(x / 47 + phase[1]!) * Math.cos(z / 39 + phase[3]!) + 0.15 * Math.sin((x - z) / 23 + phase[2]!)
  for (let tz = 1; tz < TILES - 1; tz++) {
    for (let tx = 1; tx < TILES - 1; tx++) {
      const x = tx * TILE + random.next() * TILE
      const z = tz * TILE + random.next() * TILE
      const g = tileOf(x, z)
      const k = Math.floor(z / TILE) * TILES + Math.floor(x / TILE)
      const onHill = g === HILL && height[k]! < 20
      // Forests where the woods run thick, a lone tree now and then on the meadows.
      const thick = Math.max(0, Math.min(1, (woods(x, z) - 0.45) * 2.2))
      if (under[k]) continue
      if (!(g === GRASS || onHill) || random.next() > thick * (onHill ? 0.4 : 0.55) + 0.025) continue
      const near = [[x - 3, z], [x + 3, z], [x, z - 3], [x, z + 3]].every(([a, b]) => tileOf(a!, b!) === g || tileOf(a!, b!) === HILL)
      if (!near) continue
      const block = blocks[Math.max(0, Math.min(BLOCKS - 1, Math.floor((z - ROAD) / PITCH))) * BLOCKS + Math.max(0, Math.min(BLOCKS - 1, Math.floor((x - ROAD) / PITCH)))]!
      const base = onHill ? Math.floor(height[k]! / 2) * 2 : 0
      block.buildings.push({ x0: x - 0.5, z0: z - 0.5, x1: x + 0.5, z1: z + 0.5, h: 4 + random.next() * 4, color: random.pick(TREES), kind: 'tree', base })
    }
  }
  // Guns lying about: in yards, parks and the docks, where nothing stands.
  const stashes: World['stashes'] = []
  const places = blocks.filter(block => block.kind !== 'land')
  for (let attempt = 0; attempt < 400 && stashes.length < 10; attempt++) {
    const { rect, buildings } = random.pick(places)
    const x = rect.x0 + SIDEWALK + 2 + random.next() * (BLOCK - 2 * SIDEWALK - 4)
    const z = rect.z0 + SIDEWALK + 2 + random.next() * (BLOCK - 2 * SIDEWALK - 4)
    if (buildings.some(b => x > b.x0 - 1.5 && x < b.x1 + 1.5 && z > b.z0 - 1.5 && z < b.z1 + 1.5)) continue
    if (stashes.some(s => Math.hypot(s.x - x, s.z - z) < 90)) continue
    const roll = random.next()
    stashes.push({ x, z, weapon: roll < 0.5 ? 'pistol' : roll < 0.75 ? 'smg' : 'shotgun' })
  }
  for (const block of blocks) {
    const b = { ...block.rect }
    for (const bd of block.buildings) {
      b.x0 = Math.min(b.x0, bd.x0); b.z0 = Math.min(b.z0, bd.z0); b.x1 = Math.max(b.x1, bd.x1); b.z1 = Math.max(b.z1, bd.z1)
    }
    block.bounds = b
  }
  return {
    blocks, ground, height, roads, parks, piers, cuts, stashes, vehicles, base, runway, anchorage, highways, ramps, pillars, links, stations, rail, railLoop, railAt, paths, bridge, verge,
    bank: front(special.bank),
    gunshop: front(special.gunshop),
    hospital: front(special.hospital),
    station: front(special.police),
    spray: front(special.spray),
    givers: [front(special.giver0), front(special.giver1), front(special.giver2)],
    garages: [front(special.garage0), front(special.garage1), front(special.garage2)],
  }
}

/** A block of family houses: two rows of three, each in its garden behind a front lawn, hedges between, a tree and now and then a pool out back. */
function suburb(into: Building[], random: Random, inner: Rect) {
  const w = (inner.x1 - inner.x0) / 3
  const mid = (inner.z0 + inner.z1) / 2
  for (const north of [true, false]) {
    for (let k = 0; k < 3; k++) {
      const x0 = inner.x0 + w * k
      const x1 = x0 + w
      const width = 9 + random.next() * 3.5
      const depth = 7.5 + random.next() * 2.5
      const cx = (x0 + x1) / 2 + (random.next() - 0.5) * 2
      // Set back behind its front lawn, facing the street.
      const z0 = north ? inner.z0 + 5 : inner.z1 - 5 - depth
      into.push({ x0: cx - width / 2, z0, x1: cx + width / 2, z1: z0 + depth, h: 3.6 + random.next() * 1.8, color: random.pick(SUBURB), kind: 'house' })
      // The garden behind: a tree, perhaps a pool.
      const gz = north ? z0 + depth + (mid - z0 - depth) / 2 : (mid + z0) / 2
      if (random.next() < 0.3) into.push({ x0: cx - 3, z0: gz - 1.8, x1: cx + 3, z1: gz + 1.8, h: 0.05, color: '#4fb3d9', kind: 'pond' })
      else {
        const tx = x0 + 3 + random.next() * (w - 6)
        into.push({ x0: tx - 0.5, z0: gz - 0.5, x1: tx + 0.5, z1: gz + 0.5, h: 4 + random.next() * 3, color: random.pick(TREES), kind: 'tree' })
      }
      // A hedge between neighbours' gardens.
      if (k > 0) into.push({ x0: x0 - 0.35, z0: north ? z0 + depth + 1 : mid + 0.5, x1: x0 + 0.35, z1: north ? mid - 0.5 : z0 - 1, h: 1.3, color: '#3f7a35', kind: 'hedge' })
    }
  }
  // And one along the back, between the two rows.
  into.push({ x0: inner.x0 + 1, z0: mid - 0.4, x1: inner.x1 - 1, z1: mid + 0.4, h: 1.3, color: '#3f7a35', kind: 'hedge' })
}

/** An empty lot in the run-down streets: a wrecked car, junk, a barrel burning, a chain-link fence along part of it. */
function junkYard(into: Building[], random: Random, lot: Rect) {
  const cx = (lot.x0 + lot.x1) / 2
  const cz = (lot.z0 + lot.z1) / 2
  if (lot.x1 - lot.x0 > 7 && lot.z1 - lot.z0 > 5) into.push({ x0: cx - 2.2, z0: cz - 1, x1: cx + 2.2, z1: cz + 1, h: 1.3, color: random.pick(['#7a4a2a', '#5a5f66', '#6b3a3a']), kind: 'wreck' })
  if (random.next() < 0.7) {
    const x = lot.x0 + 1.5 + random.next() * Math.max(0, lot.x1 - lot.x0 - 3)
    const z = random.next() < 0.5 ? lot.z0 + 1.2 : lot.z1 - 1.2
    into.push({ x0: x - 0.45, z0: z - 0.45, x1: x + 0.45, z1: z + 0.45, h: 1.1, color: '#6b4a2f', kind: 'barrel' })
  }
  if (random.next() < 0.6) into.push({ x0: lot.x0 + 0.6, z0: lot.z0 + 0.4, x1: lot.x1 - 0.6, z1: lot.z0 + 0.6, h: 2.2, color: '#8a9096', kind: 'fence' })
}

function trees(into: Building[], random: Random, area: Rect, count: number) {
  for (let k = count; k > 0; k--) {
    const x = area.x0 + 2 + random.next() * Math.max(0, area.x1 - area.x0 - 4)
    const z = area.z0 + 2 + random.next() * Math.max(0, area.z1 - area.z0 - 4)
    into.push({ x0: x - 0.5, z0: z - 0.5, x1: x + 0.5, z1: z + 0.5, h: 4 + random.next() * 3, color: random.pick(TREES), kind: 'tree' })
  }
}

/** A dock block: a warehouse, stacks of containers and a crane; and piers out into the sea, a ship by one. */
function dockYard(into: Building[], piers: Rect[], random: Random, rect: Rect, inner: Rect, beach: number) {
  into.push({ x0: inner.x0 + 1, z0: inner.z0 + 1, x1: inner.x0 + 16, z1: inner.z1 - 1, h: 8, color: random.pick(['#7d8a8f', '#8f7d6a', '#6a7d8f']), kind: 'warehouse' })
  const colors = ['#c23b22', '#2f6fb0', '#d9822b', '#2f8f5a', '#8a8f99', '#b0a12f']
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      if (random.next() < 0.25) continue
      const x0 = inner.x0 + 20 + col * 7
      const z0 = inner.z0 + 2 + row * 9
      const stack = random.between(1, 3)
      into.push({ x0, z0, x1: x0 + 6, z1: z0 + 2.6, h: 2.6 * stack, color: random.pick(colors), kind: 'container' })
    }
  }
  // Piers from the far side of the road east, into the sea.
  const start = rect.x1 + ROAD
  for (const z of [rect.z0 + 6, rect.z0 + 26, rect.z0 + 46]) {
    // Never out to the edge of the map, which the sea keeps.
    const pier = { x0: start, z0: z, x1: Math.min(start + beach + 36, SIZE - 3 * TILE), z1: z + 8 }
    piers.push(pier)
    // A crane at its root, its legs on the pier's sides.
    into.push({ x0: start + 6, z0: z, x1: start + 7, z1: z + 1, h: 10, color: '#e0b23a', kind: 'crane' })
    into.push({ x0: start + 6, z0: z + 7, x1: start + 7, z1: z + 8, h: 10, color: '#e0b23a', kind: 'crane' })
  }
  if (random.next() < 0.8) into.push({ x0: start + beach + 2, z0: rect.z0 + 15.5, x1: Math.min(start + beach + 34, SIZE - 3 * TILE), z1: rect.z0 + 24.5, h: 5, color: random.pick(['#8c2f2f', '#2f4f8c', '#2f6b4f']), kind: 'ship' })
}

export function blockAt(world: World, i: number, j: number): Block | undefined {
  if (i < 0 || j < 0 || i >= BLOCKS || j >= BLOCKS) return undefined
  return world.blocks[j * BLOCKS + i]
}

/** The block a point lies on or next to. */
export function blockIndex(x: number, z: number): [number, number] {
  return [Math.floor((x - ROAD) / PITCH), Math.floor((z - ROAD) / PITCH)]
}

export type Push = { x: number; z: number; nx: number; nz: number; hit: boolean }

/**
 * A circle of radius [r] at (x, z) pushed out of every building, the sea, the hills and the map's
 * edge it overlaps: where it ends up, and the direction it was pushed in (the wall's normal) if it was.
 */
export function collide(world: World, x: number, z: number, r: number, boat = false): Push {
  let nx = 0
  let nz = 0
  let hit = false
  const out = (x0: number, z0: number, x1: number, z1: number) => {
    const cx = Math.max(x0, Math.min(x1, x))
    const cz = Math.max(z0, Math.min(z1, z))
    const dx = x - cx
    const dz = z - cz
    const d2 = dx * dx + dz * dz
    if (d2 >= r * r) return
    hit = true
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2)
      x = cx + (dx / d) * r
      z = cz + (dz / d) * r
      nx += dx / d
      nz += dz / d
    } else {
      // The middle inside: out by the nearest side.
      const sides = [x - x0, x1 - x, z - z0, z1 - z]
      const side = sides.indexOf(Math.min(...sides))
      if (side === 0) { x = x0 - r; nx -= 1 } else if (side === 1) { x = x1 + r; nx += 1 } else if (side === 2) { z = z0 - r; nz -= 1 } else { z = z1 + r; nz += 1 }
    }
  }
  /** A pond is round: out of its ellipse, the way from its middle. */
  const round = (b: Building) => {
    const cx = (b.x0 + b.x1) / 2
    const cz = (b.z0 + b.z1) / 2
    const ax = (b.x1 - b.x0) / 2 + r
    const az = (b.z1 - b.z0) / 2 + r
    const u = (x - cx) / ax
    const v = (z - cz) / az
    const d = Math.hypot(u, v)
    if (d >= 1) return
    hit = true
    const k = d > 1e-6 ? 1 / d : 1
    const ux = d > 1e-6 ? u : 1
    x = cx + ux * k * ax
    z = cz + (d > 1e-6 ? v : 0) * k * az
    nx += ux * k
    nz += (d > 1e-6 ? v : 0) * k
  }
  const [bi, bj] = blockIndex(x, z)
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const block = blockAt(world, bi + di, bj + dj)
      if (!block) continue
      const { bounds } = block
      if (x + r < bounds.x0 || x - r > bounds.x1 || z + r < bounds.z0 || z - r > bounds.z1) continue
      for (const b of block.buildings) {
        if (b.kind === 'pond') round(b)
        else if (b.kind !== 'crane' || r > 0.3) out(b.x0, b.z0, b.x1, b.z1)
      }
    }
  }
  // The sea and the hills, a square at a time.
  // The squares under where it was at first: x and z move as it is pushed, and the squares must not follow.
  const tz0 = Math.floor((z - r) / TILE)
  const tz1 = Math.floor((z + r) / TILE)
  const tx0 = Math.floor((x - r) / TILE)
  const tx1 = Math.floor((x + r) / TILE)
  for (let tz = tz0; tz <= tz1; tz++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const g = tx < 0 || tz < 0 || tx >= TILES || tz >= TILES ? HILL : world.ground[tz * TILES + tx]!
      const over = g === WATER && tx >= 0 && tz >= 0 && tx < TILES && tz < TILES && world.bridge[tz * TILES + tx] === 1
      if (boat ? g !== WATER : (g === WATER && !over) || g === HILL) out(tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE)
    }
  }
  // The ship at anchor, for boats.
  if (boat && world.anchorage) out(world.anchorage.x - 26, world.anchorage.z - 7, world.anchorage.x + 26, world.anchorage.z + 7)
  if (x < r) { x = r; nx += 1; hit = true }
  if (z < r) { z = r; nz += 1; hit = true }
  if (x > SIZE - r) { x = SIZE - r; nx -= 1; hit = true }
  if (z > SIZE - r) { z = SIZE - r; nz -= 1; hit = true }
  const length = Math.hypot(nx, nz) || 1
  return { x, z, nx: nx / length, nz: nz / length, hit }
}

/** Whether a straight line from a to b runs clear of buildings and hills (sampled every couple of metres). */
export function clearLine(world: World, a: Vec, b: Vec): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2)
  for (let s = 1; s < steps; s++) {
    const x = a.x + ((b.x - a.x) * s) / steps
    const z = a.z + ((b.z - a.z) * s) / steps
    if (groundAt(world, x, z) === HILL) return false
    if (onRoad(x, z)) continue
    const [i, j] = blockIndex(x, z)
    const block = blockAt(world, i, j)
    if (block?.buildings.some(bd => bd.kind !== 'tree' && bd.kind !== 'pond' && bd.kind !== 'crane' && x > bd.x0 && x < bd.x1 && z > bd.z0 && z < bd.z1)) return false
  }
  return true
}

/** A point on a road lane near [near], at least [min] and at most [max] away; heading along the lane. */
export function lanePoint(world: World, random: Random, near: Vec, min: number, max: number): { x: number; z: number; a: number; from: [number, number]; to: [number, number] } {
  // Crossings round about, then a road out of one of them.
  const [ci, cj] = nearestNode(world, near.x, near.z)
  const reach = Math.ceil(max / PITCH) + 1
  for (let attempt = 0; attempt < 60; attempt++) {
    const i = ci + random.between(-reach, reach)
    const j = cj + random.between(-reach, reach)
    const ways = exits(world, i, j)
    if (!ways.length) continue
    const [di, dj] = random.pick(ways)
    const from = node(i, j)
    const t = 10 + random.next() * (PITCH - 20)
    const x = from.x + di * t - dj * LANE
    const z = from.z + dj * t + di * LANE
    const d = Math.hypot(x - near.x, z - near.z)
    if (d >= min && d <= max) return { x, z, a: Math.atan2(dj, di), from: [i, j], to: [i + di, j + dj] }
  }
  const [di, dj] = exits(world, ci, cj)[0] ?? [1, 0]
  const at = node(ci, cj)
  return { x: at.x + di * 10 - dj * LANE, z: at.z + dj * 10 + di * LANE, a: Math.atan2(dj, di), from: [ci, cj], to: [ci + di, cj + dj] }
}

/** Whether a block has sidewalks people walk on. */
export const walkable = (block: Block | undefined) => block?.kind === 'city' || block?.kind === 'docks'

/** A spot on some city block's sidewalk, at least [min] and at most [max] from [near], in [turf] if given. */
export function sidewalkPoint(world: World, random: Random, near: Vec, min: number, max: number, turf?: Turf): Vec {
  let best: Vec | undefined
  const choices = world.blocks.filter(block => walkable(block) && (turf === undefined || block.turf === turf))
  for (let attempt = 0; attempt < 80 && choices.length; attempt++) {
    const { rect } = random.pick(choices)
    const side = random.int(4)
    const t = 2 + random.next() * (BLOCK - 4)
    const edge = SIDEWALK / 2
    const point = side === 0 ? { x: rect.x0 + t, z: rect.z0 + edge } : side === 1 ? { x: rect.x1 - edge, z: rect.z0 + t } : side === 2 ? { x: rect.x0 + t, z: rect.z1 - edge } : { x: rect.x0 + edge, z: rect.z0 + t }
    const d = Math.hypot(point.x - near.x, point.z - near.z)
    if (d >= min && d <= max) return point
    if (!best || Math.abs(d - (min + max) / 2) < Math.abs(Math.hypot(best.x - near.x, best.z - near.z) - (min + max) / 2)) best = point
  }
  return best ?? world.hospital
}

/** How high the land is at each corner of its squares, (TILES + 1)² row by row: flat where people walk, rising inside the hills, down into the sea. */
const corners = new WeakMap<World, Float32Array>()
export function cornerHeights(world: World): Float32Array {
  let found = corners.get(world)
  if (found) return found
  const n = TILES + 1
  found = new Float32Array(n * n)
  const level = (g: number) => (g === SAND ? 0.02 : g === GRASS ? 0.06 : g === URBAN ? -0.05 : 0.04)
  for (let vz = 0; vz < n; vz++) {
    for (let vx = 0; vx < n; vx++) {
      let flat = -Infinity
      let hill = 0
      let hills = 0
      let wet = 0
      let all = 0
      for (const [tx, tz] of [[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]] as const) {
        if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) continue
        all++
        const g = world.ground[tz * TILES + tx]!
        // A pier stands in the sea: the ground under it is the sea floor.
        if (g === WATER || g === PIER) wet++
        else if (g === HILL) { hill += world.height[tz * TILES + tx]!; hills++ }
        else flat = Math.max(flat, level(g))
      }
      found[vz * n + vx] = flat > -Infinity ? flat : hills ? hill / hills : wet === all ? -2.6 : 0
    }
  }
  corners.set(world, found)
  return found
}

/** The height of the land's surface at (x, z), between its corners. */
export function surface(world: World, x: number, z: number): number {
  const h = cornerHeights(world)
  const n = TILES + 1
  const fx = Math.max(0, Math.min(TILES - 0.001, x / TILE))
  const fz = Math.max(0, Math.min(TILES - 0.001, z / TILE))
  const ix = Math.floor(fx)
  const iz = Math.floor(fz)
  const u = fx - ix
  const v = fz - iz
  const at = (a: number, b: number) => h[b * n + a]!
  return (at(ix, iz) * (1 - u) + at(ix + 1, iz) * u) * (1 - v) + (at(ix, iz + 1) * (1 - u) + at(ix + 1, iz + 1) * u) * v
}

// ── Decks: the highways and ramps, driven on at their own height ──

type Seg = { ax: number; az: number; dx: number; dz: number; len2: number; ya: number; yb: number; half: number; median: boolean }
/** A deck under or near a point: its height there, how far the point is from its middle line (and which way), half its width. */
export type Deck = { y: number; d: number; nx: number; nz: number; half: number; median: boolean }
const CELL = 24
const deckCells = new WeakMap<World, { segs: Map<number, Seg[]>; pillars: Map<number, Pillar[]> }>()
const cellKey = (cx: number, cz: number) => (cz + 64) * 4096 + cx + 64
function deckIndex(world: World) {
  let found = deckCells.get(world)
  if (found) return found
  found = { segs: new Map(), pillars: new Map() }
  const put = <T>(map: Map<number, T[]>, item: T, x0: number, z0: number, x1: number, z1: number) => {
    for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
        const key = cellKey(cx, cz)
        const list = map.get(key)
        if (list) list.push(item)
        else map.set(key, [item])
      }
    }
  }
  for (const way of [...world.highways, ...world.ramps]) {
    for (let k = 0; k < way.line.length - 1; k++) {
      const a = way.line[k]!
      const b = way.line[k + 1]!
      const seg: Seg = { ax: a.x, az: a.z, dx: b.x - a.x, dz: b.z - a.z, len2: (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1e-6, ya: way.y[k]!, yb: way.y[k + 1]!, half: way.half, median: way.median }
      const pad = way.half + 3
      put(found.segs, seg, Math.min(a.x, b.x) - pad, Math.min(a.z, b.z) - pad, Math.max(a.x, b.x) + pad, Math.max(a.z, b.z) + pad)
    }
  }
  for (const p of world.pillars) put(found.pillars, p, p.x - p.r - 3, p.z - p.r - 3, p.x + p.r + 3, p.z + p.r + 3)
  deckCells.set(world, found)
  return found
}

/** The decks within [reach] of their edge from (x, z). */
export function decksAt(world: World, x: number, z: number, reach = 0): Deck[] {
  const segs = deckIndex(world).segs.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)))
  if (!segs) return []
  const out: Deck[] = []
  for (const s of segs) {
    const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.len2))
    const qx = s.ax + s.dx * t
    const qz = s.az + s.dz * t
    const d = Math.hypot(x - qx, z - qz)
    if (d > s.half + reach) continue
    out.push({ y: s.ya + (s.yb - s.ya) * t, d, nx: d > 1e-6 ? (x - qx) / d : -s.dz / Math.sqrt(s.len2), nz: d > 1e-6 ? (z - qz) / d : s.dx / Math.sqrt(s.len2), half: s.half, median: s.median })
  }
  return out
}

/** The height of what one standing at (x, z) at height [level] stands on now: a deck near that height, or the ground. */
export function deckLevel(world: World, x: number, z: number, level: number): number {
  let best: number | undefined
  for (const deck of decksAt(world, x, z)) {
    if (Math.abs(deck.y - level) <= STEP && (best === undefined || Math.abs(deck.y - level) < Math.abs(best - level))) best = deck.y
  }
  if (best !== undefined) return best
  return level >= STEP ? level : 0
}

/** The highest deck over (x, z), if there is one: what a camera looks down on. */
export function deckTop(world: World, x: number, z: number): number {
  let top = 0
  for (const deck of decksAt(world, x, z)) top = Math.max(top, deck.y)
  return top
}

/**
 * [collide], for one at height [level]: up on a deck only its barriers stop it, at its edges and
 * down a highway's middle; on the ground the pillars and any deck too low to pass under do too.
 */
export function collideAt(world: World, x: number, z: number, r: number, level: number, boat = false): Push {
  let nx = 0
  let nz = 0
  let hit = false
  const median = (decks: Deck[]) => {
    for (const deck of decks) {
      if (!deck.median || Math.abs(deck.y - level) > STEP || deck.d >= 0.35 + r) continue
      const by = 0.35 + r - deck.d
      x += deck.nx * by
      z += deck.nz * by
      nx += deck.nx
      nz += deck.nz
      hit = true
    }
  }
  if (level >= STEP && !boat) {
    const near = decksAt(world, x, z, r + 1).filter(deck => Math.abs(deck.y - level) < 2.2)
    // Inside the deck it is most inside: pushed back in if over its edge.
    let best: Deck | undefined
    for (const deck of near) if (!best || deck.half - deck.d > best.half - best.d) best = deck
    if (best) {
      const over = best.d + r - best.half
      if (over > 0) {
        x -= best.nx * over
        z -= best.nz * over
        nx -= best.nx
        nz -= best.nz
        hit = true
      }
    }
    median(near)
    if (x < r) { x = r; nx += 1; hit = true }
    if (z < r) { z = r; nz += 1; hit = true }
    if (x > SIZE - r) { x = SIZE - r; nx -= 1; hit = true }
    if (z > SIZE - r) { z = SIZE - r; nz -= 1; hit = true }
    const length = Math.hypot(nx, nz) || 1
    return { x, z, nx: nx / length, nz: nz / length, hit }
  }
  const push = collide(world, x, z, r, boat)
  x = push.x
  z = push.z
  hit = push.hit
  nx = push.nx
  nz = push.nz
  if (boat) return push
  for (const p of deckIndex(world).pillars.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
    if (p.top < level + 1) continue
    const dx = x - p.x
    const dz = z - p.z
    const d = Math.hypot(dx, dz)
    if (d >= p.r + r) continue
    const ux = d > 1e-6 ? dx / d : 1
    const uz = d > 1e-6 ? dz / d : 0
    x = p.x + ux * (p.r + r)
    z = p.z + uz * (p.r + r)
    nx += ux
    nz += uz
    hit = true
  }
  const near = decksAt(world, x, z, r)
  // The side of a deck too high to step onto and too low to pass under.
  for (const deck of near) {
    if (deck.y - level <= STEP || deck.y - level >= CLEAR) continue
    if (near.some(other => Math.abs(other.y - level) <= STEP && other.d < other.half)) continue
    const by = deck.half + r - deck.d
    if (by <= 0) continue
    x += deck.nx * by
    z += deck.nz * by
    nx += deck.nx
    nz += deck.nz
    hit = true
  }
  median(near)
  const length = Math.hypot(nx, nz) || 1
  return { x, z, nx: nx / length, nz: nz / length, hit }
}
