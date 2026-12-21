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

export type BuildingKind = 'house' | 'tree' | 'hospital' | 'police' | 'garage' | 'spray' | 'gunshop' | 'firestation' | 'bank' | 'fence' | 'hangar' | 'tower' | 'pond' | 'container' | 'crane' | 'warehouse' | 'ship'
export type Building = Rect & { h: number; color: string; kind: BuildingKind; base?: number }
export type BlockKind = 'city' | 'park' | 'docks' | 'land'
export type Block = { i: number; j: number; rect: Rect; turf: Turf; kind: BlockKind; buildings: Building[]; bounds: Rect }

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
  /** The highway round the city, a closed curve of points about 4 m apart, and the roads out to it from the city. */
  highway: Vec[]
  /** Whether the highway and the railway go all the way round, or stop short of the docks. */
  highwayLoop: boolean
  railLoop: boolean
  /** Two-way roads from the city's edge to the highway's interchanges, or on from its open ends. */
  spokes: Vec[][]
  /** One-way ramps off and onto the highway. */
  ramps: Vec[][]
  /** The ways a car takes between the highway and the streets, lane by lane. */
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
 * A way between the highway and a street, as the lane a car keeps to: [exit] from the highway at
 * point [at] (going its way [dir]) down to crossing [node], or else from [node] up onto it there.
 * [end]: where an open highway runs out, everyone going that way takes it.
 */
export type Link = { path: Vec[]; node: [number, number]; at: number; dir: 1 | -1; exit: boolean; end?: boolean }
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
      } else if (kind === 'city') {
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
          // Now and then an open yard, room to walk through and park.
          if (random.next() < 0.14) continue
          // Low enough that the camera above always sees over them.
          const h = turf === DOWNTOWN ? 9 + random.next() * 14 * middle + random.next() * 6 : 4 + random.next() * 9
          buildings.push({ x0: lot.x0 + 0.8, z0: lot.z0 + 0.8, x1: lot.x1 - 0.8, z1: lot.z1 - 0.8, h, color: random.pick(PALETTES[turf]), kind: 'house' })
        }
      }
      blocks.push({ i, j, rect, turf, kind: smallPark ? 'park' : kind, buildings, bounds: rect })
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
  // ── A highway and a railway round the city, roads out to the highway, footpaths over the land ──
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
            if (g === WATER) { bridge[t] = 1; continue }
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
  const { line: highway, loop: highwayLoop } = ring(18, 24)
  lay(rail, 3, RAIL)
  lay(highway, 9.5, PAVED)
  // ── Roads out to the highway: each leaves the grid straight on along a street, then meets the
  // highway at an interchange, a ramp off it and a ramp onto it, so nothing crosses it level.
  const spokes: Vec[][] = []
  const ramps: Vec[][] = []
  const links: Link[] = []
  const hn = highway.length
  const hAt = (k: number) => highway[highwayLoop ? ((k % hn) + hn) % hn : Math.max(0, Math.min(hn - 1, k))]!
  /** The highway's way along at [k], a unit vector. */
  const tangent = (k: number): Vec => {
    const a = hAt(k - 1)
    const b = hAt(k + 1)
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
  }
  /** A point beside the highway at [k], [off] metres to the side [side] (+1 right of its way along). */
  const beside = (k: number, off: number, side: number): Vec => {
    const t = tangent(k)
    return { x: hAt(k).x - t.z * off * side, z: hAt(k).z + t.x * off * side }
  }
  /** A line moved [off] metres to its right, its own way along: the lane a car keeps to. */
  const lane = (line: Vec[], off: number): Vec[] => line.map((p, k) => {
    const a = line[Math.max(0, k - 1)]!
    const b = line[Math.min(line.length - 1, k + 1)]!
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: p.x - ((b.z - a.z) / l) * off, z: p.z + ((b.x - a.x) / l) * off }
  })
  const nearPier = (p: Vec, by: number) => piers.some(q => p.x > q.x0 - by && p.x < q.x1 + by && p.z > q.z0 - by && p.z < q.z1 + by)
  /** Whether a new road keeps off the city's blocks (past its first [from] metres) and the docks. */
  const clear = (line: Vec[], from: Vec, skip: number, pier = 10) => line.every(p => {
    if (nearPier(p, pier)) return false
    if (Math.hypot(p.x - from.x, p.z - from.z) < skip) return true
    return tileOf(p.x, p.z) !== URBAN && tileOf(p.x, p.z) !== PIER
  })
  /** The ways out of the grid: a crossing at the city's edge and a way on from it where no block stands. */
  const ways: { i: number; j: number; di: number; dj: number }[] = []
  for (let j = 0; j <= BLOCKS; j++) for (let i = 0; i <= BLOCKS; i++) {
    if (!roads[nodeIndex(i, j)]) continue
    DIRECTIONS.forEach(([di, dj], bit) => {
      if (roads[nodeIndex(i, j)]! & (1 << bit)) return
      const sides = di ? [[Math.min(i, i + di), j - 1], [Math.min(i, i + di), j]] : [[i - 1, Math.min(j, j + dj)], [i, Math.min(j, j + dj)]]
      if (sides.some(([a, b]) => urban(a!, b!))) return
      ways.push({ i, j, di, dj })
    })
  }
  if (hn > 40) {
    const turn0 = random.next() * Math.PI * 2
    for (let q = 0; q < 6 && spokes.length < 4; q++) {
      const a = turn0 + (q * Math.PI) / 3
      const ua = { x: Math.cos(a), z: Math.sin(a) }
      const ranked = ways.map(w => {
        const at = node(w.i, w.j)
        return { w, score: (at.x - mx) * ua.x + (at.z - mz) * ua.z + 60 * (w.di * ua.x + w.dj * ua.z) }
      }).sort((p, q) => q.score - p.score)
      for (const { w } of ranked.slice(0, 6)) {
        const start = node(w.i, w.j)
        if (spokes.some(s => Math.hypot(s[0]!.x - start.x, s[0]!.z - start.z) < 120)) break
        const stub = { x: start.x + w.di * 26, z: start.z + w.dj * 26 }
        let k = 0
        for (let m = 1; m < hn; m++) if (Math.hypot(highway[m]!.x - stub.x, highway[m]!.z - stub.z) < Math.hypot(highway[k]!.x - stub.x, highway[k]!.z - stub.z)) k = m
        if (!highwayLoop && (k < 24 || k > hn - 25)) continue
        const J = highway[k]!
        if (Math.hypot(J.x - start.x, J.z - start.z) < 66) continue
        const t = tangent(k)
        // Which of the highway's sides faces the city, and the way along of the lanes on that side.
        const d = -t.z * (start.x - J.x) + t.x * (start.z - J.z) > 0 ? 1 : -1
        const n = { x: -t.z * d, z: t.x * d }
        const B = { x: J.x + n.x * 28, z: J.z + n.z * 28 }
        if (Math.hypot(B.x - stub.x, B.z - stub.z) < 14 || (B.x - stub.x) * w.di + (B.z - stub.z) * w.dj < 0) continue
        const spoke = curve([start, stub, { x: B.x + n.x * 12, z: B.z + n.z * 12 }, B], 4, false)
        const off = curve([beside(k - d * 17, 6.1, d), beside(k - d * 11, 9, d), { x: J.x + n.x * 17 - t.x * d * 9, z: J.z + n.z * 17 - t.z * d * 9 }, B], 4, false)
        const on = curve([B, { x: J.x + n.x * 17 + t.x * d * 9, z: J.z + n.z * 17 + t.z * d * 9 }, beside(k + d * 11, 9, d), beside(k + d * 17, 6.1, d)], 4, false)
        if (!clear(spoke, start, 10) || !clear(off, start, 0) || !clear(on, start, 0)) continue
        spokes.push(spoke)
        ramps.push(off, on)
        const back = [...spoke].reverse()
        links.push({ path: [...off, ...lane(back, LANE).slice(1)], node: [w.i, w.j], at: ((k - d * 17) % hn + hn) % hn, dir: d as 1 | -1, exit: true })
        links.push({ path: [...lane(spoke, LANE), ...on.slice(1)], node: [w.i, w.j], at: ((k + d * 17) % hn + hn) % hn, dir: d as 1 | -1, exit: false })
        break
      }
    }
  }
  // An open highway goes on into the city at its ends, a road down into the nearest street.
  if (!highwayLoop && hn > 40) {
    for (const end of [0, hn - 1]) {
      const inward = end === 0 ? 1 : -1
      const tip = highway[end]!
      const from = highway[end + inward * 4]!
      const l = Math.hypot(tip.x - from.x, tip.z - from.z) || 1
      const u = { x: (tip.x - from.x) / l, z: (tip.z - from.z) / l }
      let best: { line: Vec[]; w: (typeof ways)[number] } | undefined
      let bestLength = Infinity
      for (const w of ways) {
        const at = node(w.i, w.j)
        const stub = { x: at.x + w.di * 18, z: at.z + w.dj * 18 }
        const reach = Math.hypot(stub.x - tip.x, stub.z - tip.z)
        if (reach > 220 || (stub.x - tip.x) * u.x + (stub.z - tip.z) * u.z < 8) continue
        const line = curve([tip, { x: tip.x + u.x * 16, z: tip.z + u.z * 16 }, stub, at], 4, false)
        let length = 0
        for (let m = 1; m < line.length; m++) length += Math.hypot(line[m]!.x - line[m - 1]!.x, line[m]!.z - line[m - 1]!.z)
        if (length > reach * 1.6 || length >= bestLength || !clear(line, at, 10, 5)) continue
        bestLength = length
        best = { line, w }
      }
      if (!best) continue
      spokes.push(best.line)
      const toward = (-inward) as 1 | -1
      links.push({ path: lane(best.line, LANE), node: [best.w.i, best.w.j], at: end + inward * 5, dir: toward, exit: true, end: true })
      links.push({ path: lane([...best.line].reverse(), LANE), node: [best.w.i, best.w.j], at: end, dir: (-toward) as 1 | -1, exit: false })
    }
  }
  for (const link of links) link.path = resample(link.path, 3)
  for (const s of spokes) lay(s, 6.5, PAVED)
  for (const r of ramps) lay(r, 4.5, PAVED)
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
    for (const end of ends) {
      if (!highway.length) continue
      const from = highway.reduce((p, q) => (Math.hypot(q.x - end.x, q.z - end.z) < Math.hypot(p.x - end.x, p.z - end.z) ? q : p))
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
          if (g === WATER || g === URBAN || g === PIER || (g === PAVED && !bridge[Math.floor(z / TILE) * TILES + Math.floor(x / TILE)] && highway.some(h => Math.hypot(h.x - x, h.z - z) < 11))) score -= 10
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
    blocks, ground, height, roads, parks, piers, cuts, stashes, vehicles, base, runway, anchorage, highway, highwayLoop, spokes, ramps, links, stations, rail, railLoop, railAt, paths, bridge, verge,
    bank: front(special.bank),
    gunshop: front(special.gunshop),
    hospital: front(special.hospital),
    station: front(special.police),
    spray: front(special.spray),
    givers: [front(special.giver0), front(special.giver1), front(special.giver2)],
    garages: [front(special.garage0), front(special.garage1), front(special.garage2)],
  }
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
