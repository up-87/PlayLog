/**
 * Thrill Acres' roller coasters: a track laid piece by piece from a station (straight on, a turn
 * left or right, a slope up or down, a chain lift to pull the train up), closed once it comes back
 * round to the station. The train runs it by gravity, friction and the chain; a test run measures
 * its speed, drops, forces and air time and rates it.
 */

export type PieceKind = 'station' | 'straight' | 'left' | 'right' | 'up' | 'down'
/** A piece of track on a tile, entered heading [dir] (0 +x, 1 +y, 2 −x, 3 −y) at height [h] (metres). */
export type Piece = { x: number; y: number; dir: number; h: number; kind: PieceKind; chain: boolean }

export type TestResult = {
  ok: boolean
  /** Why not, when it is not: the train stalls on the way round. */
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
  excitement: number
  intensity: number
  nausea: number
}

export type Train = { s: number; v: number; state: 'loading' | 'running'; wait: number; best: number; since: number }

export type Coaster = {
  pieces: Piece[]
  closed: boolean
  test?: TestResult
  train: Train
  /** The track, sampled every metre: where it is (tiles across, metres up) and what is under it. */
  path?: Sample[]
}

export type Sample = { x: number; y: number; h: number; chain: boolean; station: boolean; turn: number }

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const
/** Metres to a tile. */
export const TILE_M = 4
/** How much a slope piece climbs or falls, in metres. */
export const RISE = 2
export const MAX_H = 24
const G = 9.81
const BANKED_R = 9

export function newCoaster(x: number, y: number, dir: number): Coaster {
  const [dx, dy] = DIRS[dir]!
  const pieces: Piece[] = [0, 1, 2].map(k => ({ x: x + dx * k, y: y + dy * k, dir, h: 0, kind: 'station' as const, chain: false }))
  return { pieces, closed: false, train: { s: 0, v: 0, state: 'loading', wait: 6, best: 0, since: 0 } }
}

/** Where the track goes on from its last piece: the tile, the heading and the height. */
export function endOf(coaster: Coaster): { x: number; y: number; dir: number; h: number } {
  const last = coaster.pieces.at(-1)!
  const dir = exitDir(last)
  const [dx, dy] = DIRS[dir]!
  return { x: last.x + dx, y: last.y + dy, dir, h: exitH(last) }
}
const exitDir = (p: Piece) => (p.kind === 'left' ? (p.dir + 3) % 4 : p.kind === 'right' ? (p.dir + 1) % 4 : p.dir)
const exitH = (p: Piece) => (p.kind === 'up' ? p.h + RISE : p.kind === 'down' ? p.h - RISE : p.h)

/** The tiles the track covers, and whether each runs high over a path (guests walk under). */
export function trackTiles(coaster: Coaster): { x: number; y: number; low: number; over: boolean }[] {
  return coaster.pieces.map(p => ({ x: p.x, y: p.y, low: Math.min(p.h, exitH(p)), over: false }))
}

export type Ground = (x: number, y: number) => 'free' | 'path' | 'water' | 'taken' | 'edge'

/**
 * Whether a piece of [kind] can go on next: the tile must be free (or a path the track runs at
 * least 3 m over, or its own track 3 m apart), heights between 0 and the top, and the station only
 * entered to close the loop.
 */
export function canAdd(coaster: Coaster, kind: Exclude<PieceKind, 'station'>, ground: Ground): boolean {
  if (coaster.closed) return false
  const end = endOf(coaster)
  const piece: Piece = { ...end, kind, chain: false }
  const high = exitH(piece)
  if (high < 0 || high > MAX_H) return false
  if (kind === 'down' && end.h < RISE) return false
  const start = coaster.pieces[0]!
  if (end.x === start.x && end.y === start.y) return false
  const low = Math.min(end.h, high)
  const under = ground(end.x, end.y)
  if (under === 'edge' || under === 'taken') return false
  if (under === 'path' && low < 3) return false
  for (const other of coaster.pieces) {
    if (other.x !== end.x || other.y !== end.y) continue
    const otherLow = Math.min(other.h, exitH(other))
    const otherHigh = Math.max(other.h, exitH(other))
    if (low < otherHigh + 3 && Math.max(end.h, high) > otherLow - 3) return false
  }
  return true
}

/** Adds a piece; true if it went on. The loop closes when the track comes back into the station level and heading on. */
export function addPiece(coaster: Coaster, kind: Exclude<PieceKind, 'station'>, chain: boolean, ground: Ground): boolean {
  if (!canAdd(coaster, kind, ground)) return false
  const end = endOf(coaster)
  coaster.pieces.push({ ...end, kind, chain: chain && kind === 'up' })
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
  const per = TILE_M
  for (const p of coaster.pieces) {
    const [dx, dy] = DIRS[p.dir]!
    const cx = p.x + 0.5
    const cy = p.y + 0.5
    const turnSign = p.kind === 'left' ? -1 : p.kind === 'right' ? 1 : 0
    const d2 = exitDir(p)
    const [ex, ey] = DIRS[d2]!
    for (let k = 0; k < per; k++) {
      const t = k / per
      let x: number
      let y: number
      if (turnSign) {
        // A quarter circle round the tile's corner between where it comes in and where it goes out.
        const ox = cx - dx * 0.5 + ex * 0.5
        const oy = cy - dy * 0.5 + ey * 0.5
        const a = (t * Math.PI) / 2
        x = ox + (-ex * Math.cos(a) + dx * Math.sin(a)) * 0.5
        y = oy + (-ey * Math.cos(a) + dy * Math.sin(a)) * 0.5
      } else {
        x = cx + dx * (t - 0.5)
        y = cy + dy * (t - 0.5)
      }
      out.push({ x, y, h: p.h + (exitH(p) - p.h) * t, chain: p.chain, station: p.kind === 'station', turn: turnSign })
    }
  }
  // Smooth the heights round the loop, so a slope eases in and out.
  for (let pass = 0; pass < 3; pass++) {
    const h = out.map(s => s.h)
    for (let i = 0; i < out.length; i++) {
      if (out[i]!.station) continue
      out[i]!.h = (h[(i - 1 + h.length) % h.length]! + h[i]! * 2 + h[(i + 1) % h.length]!) / 4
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
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, chain: a.chain, station: a.station, turn: a.turn, slope: b.h - a.h }
}

/** Moves the train on by [dt]; returns 'lap' when it is back in the station, 'stalled' when it has made no headway for long. */
export function runTrain(coaster: Coaster, dt: number): 'lap' | 'stalled' | undefined {
  const path = coaster.path
  if (!path) return undefined
  const train = coaster.train
  const length = path.length
  if (train.state === 'loading') return undefined
  const here = at(path, train.s)
  let a = -G * here.slope - (0.012 * G + 0.0007 * train.v * train.v) * Math.sign(train.v)
  if (here.turn) a -= 0.004 * train.v * train.v * Math.sign(train.v)
  train.v += a * dt
  // The chain pulls the train up at a walking pace; the station's tyres push it out.
  if (here.chain && train.v < 3) train.v = 3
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
  let ended: 'lap' | 'stalled' | undefined
  for (let step = 0; step < 30 * 400 && !ended; step++) {
    ended = runTrain(copy, dt)
    duration += dt
    const v = Math.abs(copy.train.v)
    maxSpeed = Math.max(maxSpeed, v)
    const here = at(path, copy.train.s)
    if (here.turn) {
      // Banked, so the turn feels wider than it is.
      maxLateral = Math.max(maxLateral, (v * v) / (BANKED_R * G))
      if (v > 6 && copy.train.s - lastTurnAt > TILE_M) {
        fastTurns++
        lastTurnAt = copy.train.s
      }
    }
    // Up and down forces from how the track bends over and under.
    const before = at(path, copy.train.s - 1).h
    const after = at(path, copy.train.s + 1).h
    const bend = after - 2 * here.h + before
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
  const turns = coaster.pieces.filter(p => p.kind === 'left' || p.kind === 'right').length
  const clamp = (v: number) => Math.max(0, Math.min(10, Math.round(v * 100) / 100))
  const intensity = clamp(maxLateral * 1.1 + Math.max(0, maxVertical - 1) * 1.2 + Math.max(0, -minVertical) * 2 + maxSpeed * 0.07)
  let excitement = 1.2 + maxSpeed * 0.25 + drops * 0.6 + Math.min(airtime, 6) * 0.4 + path.length / 100 + fastTurns * 0.15
  if (intensity > 9) excitement *= 0.7
  const nausea = clamp(turns * 0.07 + maxLateral * 0.5 + intensity * 0.22)
  const ok = ended === 'lap'
  return {
    ok, stalled: !ok, maxSpeed, length: path.length, duration, drops, highestDrop, maxLateral, maxVertical, minVertical, airtime,
    excitement: ok ? clamp(excitement) : 0, intensity: ok ? intensity : 0, nausea: ok ? nausea : 0,
  }
}
