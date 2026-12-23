/**
 * Thrill Acres' roller coasters: a track laid piece by piece from a station (straight on, a turn
 * left or right, a slope up or down, steep ones, a vertical loop, a launch), closed once it comes
 * back round to the station. Each kind of coaster has its own pieces, its own top height, train and
 * feel: a wooden one rattles, a wild mouse turns flat and sharp, an inverted one hangs under the
 * rail. The train runs the track by gravity, friction, the chain lift and the launch; a test run
 * measures its speed, drops, forces, inversions and air time and rates it.
 */

export type PieceKind = 'station' | 'straight' | 'left' | 'right' | 'up' | 'down' | 'steepUp' | 'steepDown' | 'loop' | 'launch'
export type LaidKind = Exclude<PieceKind, 'station'>
/** A piece of track from a tile, entered heading [dir] (0 +x, 1 +y, 2 −x, 3 −y) at height [h] (metres). A loop takes two tiles. */
export type Piece = { x: number; y: number; dir: number; h: number; kind: PieceKind; chain: boolean }

export type CoasterType = 'family' | 'wooden' | 'mine' | 'mouse' | 'looping' | 'inverted' | 'launched' | 'hyper'

export type CoasterSpec = {
  /** What the station costs, and each piece of track. */
  station: number
  track: number
  /** The highest the track may go, in metres. */
  maxH: number
  /** The pieces it has besides the plain ones. */
  extra: LaidKind[]
  /** Climbs by a chain lift (else by its launch track). */
  chain: boolean
  launchSpeed: number
  cars: number
  seats: number
  /** How wide its turns feel, in metres: banked turns feel wide, a wild mouse's flat ones tight. */
  turnR: number
  friction: number
  /** Added to the excitement, and what intensity and nausea are multiplied by. */
  thrill: number
  intensity: number
  nausea: number
  /** Drawn as: rails, sleepers, supports, cars, and how. Colours are 0xRRGGBB. */
  look: { rail: number; tie: number; support: number; car: number; trim: number; wood?: boolean; hangs?: boolean; mine?: boolean; mouse?: boolean; spine?: number }
}

/** The kinds of coaster, from gentle to wild. */
export const COASTERS: Record<CoasterType, CoasterSpec> = {
  family: {
    station: 250, track: 30, maxH: 8, extra: [], chain: true, launchSpeed: 0, cars: 4, seats: 2, turnR: 7, friction: 1, thrill: 0.3, intensity: 0.6, nausea: 0.6,
    look: { rail: 0x3ddc84, tie: 0x2a7a4a, support: 0xffd23f, car: 0xff6b9a, trim: 0xffffff },
  },
  mine: {
    station: 350, track: 38, maxH: 12, extra: [], chain: true, launchSpeed: 0, cars: 5, seats: 2, turnR: 8, friction: 1.15, thrill: 0.8, intensity: 0.75, nausea: 0.8,
    look: { rail: 0x8a8e96, tie: 0x6b4426, support: 0x8a5a30, car: 0x9a5a2a, trim: 0x3a3a40, wood: true, mine: true },
  },
  wooden: {
    station: 350, track: 36, maxH: 22, extra: ['steepUp', 'steepDown'], chain: true, launchSpeed: 0, cars: 4, seats: 4, turnR: 7, friction: 1.3, thrill: 0.9, intensity: 1.05, nausea: 1.2,
    look: { rail: 0x9a9ca4, tie: 0x7a5432, support: 0xc8a070, car: 0xd8322c, trim: 0xf0d050, wood: true },
  },
  mouse: {
    station: 300, track: 34, maxH: 12, extra: ['steepDown'], chain: true, launchSpeed: 0, cars: 1, seats: 4, turnR: 4.2, friction: 1.05, thrill: 0.9, intensity: 1, nausea: 1.3,
    look: { rail: 0xe8e8e8, tie: 0x4a4f5a, support: 0x4a90d9, car: 0xffa030, trim: 0x30303a, mouse: true },
  },
  looping: {
    station: 400, track: 44, maxH: 26, extra: ['steepUp', 'steepDown', 'loop'], chain: true, launchSpeed: 0, cars: 5, seats: 4, turnR: 9, friction: 1, thrill: 0.4, intensity: 1, nausea: 1,
    look: { rail: 0xff4a4a, tie: 0xb02828, support: 0xf2f2f2, car: 0x2850c8, trim: 0xffd23f, spine: 0xc83030 },
  },
  inverted: {
    station: 500, track: 52, maxH: 30, extra: ['steepUp', 'steepDown', 'loop'], chain: true, launchSpeed: 0, cars: 6, seats: 4, turnR: 10, friction: 1, thrill: 0.9, intensity: 1.08, nausea: 1.1,
    look: { rail: 0x3a6ad8, tie: 0x23408a, support: 0xffc020, car: 0xf0f0f0, trim: 0x3a6ad8, hangs: true, spine: 0x2a50b0 },
  },
  launched: {
    station: 600, track: 56, maxH: 32, extra: ['steepUp', 'steepDown', 'loop', 'launch'], chain: false, launchSpeed: 25, cars: 5, seats: 4, turnR: 10, friction: 1, thrill: 1, intensity: 1.05, nausea: 1,
    look: { rail: 0x30303a, tie: 0x18181e, support: 0x9b7bff, car: 0x30d8c0, trim: 0x18181e, spine: 0x48485a },
  },
  hyper: {
    station: 700, track: 60, maxH: 46, extra: ['steepUp', 'steepDown'], chain: true, launchSpeed: 0, cars: 7, seats: 4, turnR: 12, friction: 0.95, thrill: 1, intensity: 0.95, nausea: 0.9,
    look: { rail: 0xffd23f, tie: 0xb08a1a, support: 0x4ab0f0, car: 0xe02850, trim: 0xffffff, spine: 0xd0a020 },
  },
}

export const COASTER_TYPES = Object.keys(COASTERS) as CoasterType[]
export const PLAIN: LaidKind[] = ['left', 'straight', 'right', 'up', 'down']
export const piecesOf = (type: CoasterType): LaidKind[] => [...PLAIN, ...COASTERS[type].extra]
export const seatsOf = (coaster: Coaster) => COASTERS[coaster.type].cars * COASTERS[coaster.type].seats
/** What a piece costs on a coaster of [type]. */
export const pieceCost = (type: CoasterType, kind: PieceKind) => Math.round(COASTERS[type].track * (kind === 'loop' ? 4 : kind === 'launch' ? 3 : kind.startsWith('steep') ? 1.5 : 1))
/** What a coaster has cost: station and track. */
export const coasterCost = (coaster: Coaster) => COASTERS[coaster.type].station + coaster.pieces.slice(3).reduce((s, p) => s + pieceCost(coaster.type, p.kind), 0)

export type TestResult = {
  ok: boolean
  /** Why not, when it is not: the train stalls on the way round, or falls out of a loop too slow. */
  stalled?: boolean
  maxSpeed: number
  length: number
  duration: number
  drops: number
  highestDrop: number
  maxLateral: number
  maxVertical: number
  minVertical: number
  airtime: number
  inversions: number
  excitement: number
  intensity: number
  nausea: number
}

export type Train = { s: number; v: number; state: 'loading' | 'running'; wait: number; best: number; since: number }

export type Coaster = {
  type: CoasterType
  pieces: Piece[]
  closed: boolean
  test?: TestResult
  train: Train
  /** The track, sampled every metre: where it is (tiles across, metres up) and what is under it. */
  path?: Sample[]
}

/** A point of the track: [loop] is how far round a loop (radians), when in one; [dx, dy] the heading. */
export type Sample = { x: number; y: number; h: number; chain: boolean; station: boolean; turn: number; launch: boolean; loop?: number; dx: number; dy: number }

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const
/** Metres to a tile. */
export const TILE_M = 4
/** How much a slope piece climbs or falls, in metres; a steep one twice that. */
export const RISE = 2
/** A loop's radius in metres, and the wider one its forces are felt by (loops are tear-shaped). */
export const LOOP_R = 5.5
const LOOP_FEEL = 10
const G = 9.81

export function newCoaster(x: number, y: number, dir: number, type: CoasterType = 'looping'): Coaster {
  const [dx, dy] = DIRS[dir]!
  const pieces: Piece[] = [0, 1, 2].map(k => ({ x: x + dx * k, y: y + dy * k, dir, h: 0, kind: 'station' as const, chain: false }))
  return { type, pieces, closed: false, train: { s: 0, v: 0, state: 'loading', wait: 6, best: 0, since: 0 } }
}

const span = (kind: PieceKind) => (kind === 'loop' ? 2 : 1)
const exitDir = (p: { dir: number; kind: PieceKind }) => (p.kind === 'left' ? (p.dir + 3) % 4 : p.kind === 'right' ? (p.dir + 1) % 4 : p.dir)
const climb = (kind: PieceKind) => (kind === 'up' ? RISE : kind === 'down' ? -RISE : kind === 'steepUp' ? 2 * RISE : kind === 'steepDown' ? -2 * RISE : 0)
const exitH = (p: { h: number; kind: PieceKind }) => p.h + climb(p.kind)

/** Where the track goes on from its last piece: the tile, the heading and the height. */
export function endOf(coaster: Coaster): { x: number; y: number; dir: number; h: number } {
  const last = coaster.pieces.at(-1)!
  const dir = exitDir(last)
  const [dx, dy] = DIRS[dir]!
  const n = span(last.kind)
  return { x: last.x + dx * n, y: last.y + dy * n, dir, h: exitH(last) }
}

/** The tiles a piece covers, and the heights it fills over each. */
function tilesOf(p: { x: number; y: number; dir: number; h: number; kind: PieceKind }): { x: number; y: number; low: number; high: number }[] {
  const [dx, dy] = DIRS[p.dir]!
  const low = Math.min(p.h, exitH(p))
  const high = p.kind === 'loop' ? p.h + 2 * LOOP_R : Math.max(p.h, exitH(p))
  return Array.from({ length: span(p.kind) }, (_, k) => ({ x: p.x + dx * k, y: p.y + dy * k, low, high }))
}

/** The tiles the track covers, and how low it runs over each. */
export function trackTiles(coaster: Coaster): { x: number; y: number; low: number; over: boolean }[] {
  return coaster.pieces.flatMap(p => tilesOf(p).map(t => ({ x: t.x, y: t.y, low: t.low, over: false })))
}

export type Ground = (x: number, y: number) => 'free' | 'path' | 'water' | 'taken' | 'edge'

/**
 * Whether a piece of [kind] can go on next: the coaster must have it, the tiles must be free (or a
 * path the track runs at least 3 m over, or its own track 3 m apart), heights between 0 and the
 * coaster's top, and the station only entered to close the loop.
 */
export function canAdd(coaster: Coaster, kind: LaidKind, ground: Ground): boolean {
  if (coaster.closed) return false
  const spec = COASTERS[coaster.type]
  if (!piecesOf(coaster.type).includes(kind)) return false
  const end = endOf(coaster)
  const piece: Piece = { ...end, kind, chain: false }
  const high = exitH(piece)
  if (high < 0 || high > spec.maxH) return false
  if (kind === 'loop' && end.h + 2 * LOOP_R > spec.maxH + 4) return false
  const start = coaster.pieces[0]!
  for (const t of tilesOf(piece)) {
    if (t.x === start.x && t.y === start.y) return false
    const under = ground(t.x, t.y)
    if (under === 'edge' || under === 'taken') return false
    if (under === 'path' && t.low < 3) return false
    for (const other of coaster.pieces) for (const o of tilesOf(other)) {
      if (o.x !== t.x || o.y !== t.y) continue
      if (t.low < o.high + 3 && t.high > o.low - 3) return false
    }
  }
  return true
}

/** Adds a piece; true if it went on. The loop closes when the track comes back into the station level and heading on. */
export function addPiece(coaster: Coaster, kind: LaidKind, chain: boolean, ground: Ground): boolean {
  if (!canAdd(coaster, kind, ground)) return false
  const end = endOf(coaster)
  const climbs = kind === 'up' || kind === 'steepUp'
  coaster.pieces.push({ ...end, kind, chain: chain && climbs && COASTERS[coaster.type].chain })
  const next = endOf(coaster)
  const start = coaster.pieces[0]!
  if (next.x === start.x && next.y === start.y && next.dir === start.dir && next.h === 0) close(coaster)
  return true
}

export function removeLast(coaster: Coaster): boolean {
  if (coaster.pieces.length <= 3) return false
  coaster.pieces.pop()
  coaster.closed = false
  coaster.path = undefined
  coaster.test = undefined
  return true
}

function close(coaster: Coaster) {
  coaster.closed = true
  coaster.path = sample(coaster)
  coaster.train = { s: 0, v: 0, state: 'loading', wait: 4, best: 0, since: 0 }
}

/** The track, a sample a metre: positions along each piece, heights smoothed so slopes ease in and out. */
export function sample(coaster: Coaster): Sample[] {
  const out: Sample[] = []
  for (const p of coaster.pieces) {
    const [dx, dy] = DIRS[p.dir]!
    const cx = p.x + 0.5
    const cy = p.y + 0.5
    const launch = p.kind === 'launch'
    if (p.kind === 'loop') {
      // A circle stood up along the heading, over two tiles, edging a little sideways so it clears itself.
      const n = Math.round(2 * Math.PI * LOOP_R) + 4
      for (let k = 0; k < n; k++) {
        const t = k / n
        const a = t * Math.PI * 2
        const ahead = t * 2 + (LOOP_R * Math.sin(a)) / TILE_M - 0.5
        const side = (t - 0.5) * 0.3
        out.push({
          x: cx + dx * ahead - dy * side, y: cy + dy * ahead + dx * side, h: p.h + LOOP_R * (1 - Math.cos(a)),
          chain: false, station: false, turn: 0, launch: false, loop: a, dx, dy,
        })
      }
      continue
    }
    const turnSign = p.kind === 'left' ? -1 : p.kind === 'right' ? 1 : 0
    const [ex, ey] = DIRS[exitDir(p)]!
    for (let k = 0; k < TILE_M; k++) {
      const t = k / TILE_M
      let x: number
      let y: number
      let hx: number = dx
      let hy: number = dy
      if (turnSign) {
        // A quarter circle round the tile's corner between where it comes in and where it goes out.
        const ox = cx - dx * 0.5 + ex * 0.5
        const oy = cy - dy * 0.5 + ey * 0.5
        const a = (t * Math.PI) / 2
        x = ox + (-ex * Math.cos(a) + dx * Math.sin(a)) * 0.5
        y = oy + (-ey * Math.cos(a) + dy * Math.sin(a)) * 0.5
        hx = ex * Math.sin(a) + dx * Math.cos(a)
        hy = ey * Math.sin(a) + dy * Math.cos(a)
      } else {
        x = cx + dx * (t - 0.5)
        y = cy + dy * (t - 0.5)
      }
      out.push({ x, y, h: p.h + climb(p.kind) * t, chain: p.chain, station: p.kind === 'station', turn: turnSign, launch, dx: hx, dy: hy })
    }
  }
  // Smooth the heights round the loop, so a slope eases in and out.
  for (let pass = 0; pass < 5; pass++) {
    const h = out.map(s => s.h)
    for (let i = 0; i < out.length; i++) {
      if (out[i]!.station || out[i]!.loop !== undefined) continue
      out[i]!.h = (h[(i - 1 + h.length) % h.length]! + h[i]! * 2 + h[(i + 1) % h.length]!) / 4
    }
  }
  // The chain runs on over the crest, where the smoothing has rounded the top.
  for (let i = out.length - 1; i >= 0; i--) {
    if (!out[i]!.chain) continue
    for (let k = 1; k <= 3; k++) {
      const next = out[(i + k) % out.length]!
      if (next.chain || next.station || next.loop !== undefined) break
      next.chain = true
    }
  }
  return out
}

/** The track at [s] metres from the station's start, between samples. */
export function at(path: Sample[], s: number): Sample & { slope: number } {
  const n = path.length
  const wrapped = ((s % n) + n) % n
  const i = Math.floor(wrapped)
  const t = wrapped - i
  const a = path[i]!
  const b = path[(i + 1) % n]!
  return {
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, chain: a.chain, station: a.station, turn: a.turn, launch: a.launch,
    loop: a.loop !== undefined ? a.loop + (b.loop !== undefined && b.loop > a.loop ? (b.loop - a.loop) * t : 0) : undefined, dx: a.dx, dy: a.dy, slope: b.h - a.h,
  }
}

/** Moves the train on by [dt]; returns 'lap' when it is back in the station, 'stalled' when it has made no headway for long. */
export function runTrain(coaster: Coaster, dt: number): 'lap' | 'stalled' | undefined {
  const path = coaster.path
  if (!path) return undefined
  const spec = COASTERS[coaster.type]
  const train = coaster.train
  const length = path.length
  if (train.state === 'loading') return undefined
  const here = at(path, train.s)
  let a = -G * here.slope - (0.012 * G * spec.friction + 0.0007 * train.v * train.v) * Math.sign(train.v)
  if (here.turn) a -= 0.004 * train.v * train.v * Math.sign(train.v)
  train.v += a * dt
  // The chain pulls the train up at a walking pace; the launch track hurls it; the station's tyres push it out.
  if (here.chain && train.v < 3.2) train.v = 3.2
  if (here.launch && train.v < spec.launchSpeed) train.v = Math.min(spec.launchSpeed, Math.max(train.v, 2) + 28 * dt)
  if (here.station && train.s < length / 2 && train.v < 2.5) train.v = 2.5
  // Brakes before the station.
  if (train.s > length - 8 && train.v > 3) train.v -= 6 * dt
  train.s += train.v * dt
  train.since += dt
  if (train.s < 0) {
    train.s = 0
    train.v = 2.5
  }
  if (train.s > train.best + 0.5) {
    train.best = train.s
    train.since = 0
  }
  if (train.s >= length) {
    train.s = 0
    train.v = 0
    train.state = 'loading'
    train.best = 0
    train.since = 0
    return 'lap'
  }
  if (train.since > 25) return 'stalled'
  return undefined
}

export function dispatch(coaster: Coaster) {
  coaster.train.state = 'running'
  coaster.train.v = 2.5
  coaster.train.best = 0
  coaster.train.since = 0
}

/** Runs the train once round on its own and rates the ride. */
export function testRun(coaster: Coaster): TestResult {
  const spec = COASTERS[coaster.type]
  const path = coaster.path ?? sample(coaster)
  coaster.path = path
  const copy: Coaster = { ...coaster, train: { s: 0, v: 0, state: 'loading', wait: 0, best: 0, since: 0 } }
  dispatch(copy)
  const dt = 1 / 30
  let maxSpeed = 0
  let maxLateral = 0
  let maxVertical = 1
  let minVertical = 1
  let airtime = 0
  let duration = 0
  let fastTurns = 0
  let lastTurnAt = -10
  let fell = false
  let ended: 'lap' | 'stalled' | undefined
  for (let step = 0; step < 30 * 400 && !ended && !fell; step++) {
    ended = runTrain(copy, dt)
    duration += dt
    const v = Math.abs(copy.train.v)
    maxSpeed = Math.max(maxSpeed, v)
    const here = at(path, copy.train.s)
    if (here.loop !== undefined) {
      // Round a loop: pressed into the seat by speed, less so upside down; too slow over the top and it falls.
      const up = Math.cos(here.loop)
      const vertical = (v * v) / (G * LOOP_FEEL) + up
      maxVertical = Math.max(maxVertical, vertical)
      minVertical = Math.min(minVertical, vertical)
      if (up < 0 && v * v < G * LOOP_R * -up * 0.9) fell = true
      continue
    }
    if (here.turn) {
      maxLateral = Math.max(maxLateral, (v * v) / (spec.turnR * G))
      if (v > 6 && copy.train.s - lastTurnAt > TILE_M) {
        fastTurns++
        lastTurnAt = copy.train.s
      }
    }
    // Up and down forces from how the track bends over and under, over a couple of metres.
    const before = at(path, copy.train.s - 3)
    const after = at(path, copy.train.s + 3)
    if (before.loop !== undefined || after.loop !== undefined) continue
    const bend = (after.h - 2 * here.h + before.h) / 9
    const vertical = 1 + (v * v * bend) / G
    maxVertical = Math.max(maxVertical, vertical)
    minVertical = Math.min(minVertical, vertical)
    if (vertical < 0.3) airtime += dt
  }
  // Drops: runs downhill, counted when they fall at least three metres.
  let drops = 0
  let highestDrop = 0
  let fall = 0
  for (let i = 0; i < path.length; i++) {
    if (path[i]!.loop !== undefined) {
      if (fall >= 3) drops++
      highestDrop = Math.max(highestDrop, fall)
      fall = 0
      continue
    }
    const d = path[i]!.h - path[(i + 1) % path.length]!.h
    if (d > 0.01) fall += d
    else {
      if (fall >= 3) drops++
      highestDrop = Math.max(highestDrop, fall)
      fall = 0
    }
  }
  if (fall >= 3) drops++
  highestDrop = Math.max(highestDrop, fall)
  const inversions = coaster.pieces.filter(p => p.kind === 'loop').length
  const launches = coaster.pieces.some(p => p.kind === 'launch') ? 1 : 0
  const turns = coaster.pieces.filter(p => p.kind === 'left' || p.kind === 'right').length
  const clamp = (v: number) => Math.max(0, Math.min(10, Math.round(v * 100) / 100))
  const intensity = clamp(
    (maxLateral * 0.7 + Math.max(0, Math.min(4.5, maxVertical) - 1) * 0.9 + Math.max(0, -minVertical) * 1.5 + maxSpeed * 0.05 + inversions * 0.4) * spec.intensity,
  )
  // Each thing counts less past a point: a long track of many little dips is no wilder for it.
  let excitement = 1.2 + spec.thrill + maxSpeed * 0.22 + Math.min(drops, 7) * 0.5 + Math.min(airtime, 6) * 0.4 + Math.min(path.length, 360) / 120 + Math.min(fastTurns, 10) * 0.12 + Math.min(inversions, 4) * 0.6 + launches * 0.5
  if (intensity > 9) excitement *= 0.7
  const nausea = clamp((turns * 0.07 + maxLateral * 0.5 + intensity * 0.22 + inversions * 0.4) * spec.nausea)
  const ok = ended === 'lap' && !fell
  return {
    ok, stalled: !ok, maxSpeed, length: path.length, duration, drops, highestDrop, maxLateral, maxVertical, minVertical, airtime, inversions,
    excitement: ok ? clamp(excitement) : 0, intensity: ok ? intensity : 0, nausea: ok ? nausea : 0,
  }
}
