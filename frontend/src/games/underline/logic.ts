import type { Box } from '../flat/screen'
import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Underline: a city grows station by station, and the player draws underground lines between them.
 * Every rider waits for a station of one shape; trains carry them there, changing lines where the
 * network makes them. A station that stays crowded too long closes the network, and the game.
 *
 * All of it is plain data stepped at a fixed rate from one seed, so the same code grows the same city.
 */

export const SIZE = 1000
export const STEP = 1 / 60

export type Shape = 'circle' | 'triangle' | 'square' | 'star' | 'diamond' | 'cross' | 'drop'
export const COMMON: readonly Shape[] = ['circle', 'triangle', 'square']
export const RARE: readonly Shape[] = ['star', 'diamond', 'cross', 'drop']

export const LINE_COLORS = ['#e8423c', '#2f6fd6', '#f2b41b', '#1f9d55', '#8e44ad', '#f07f1f', '#14a0b4'] as const
export const MAX_LINES = LINE_COLORS.length

export type Station = { id: number; x: number; y: number; shape: Shape; waiting: Shape[]; danger: number; hub: boolean; born: number }
export type Line = { id: number; color: number; stops: number[]; loop: boolean }
export type Train = { id: number; line: number; pos: number; dir: 1 | -1; cars: number; riders: Shape[]; dwell: number; at: number | null; x: number; y: number; angle: number }
export type Reward = 'line' | 'carriage' | 'tunnel' | 'hub'
export type Pool = { trains: number; carriages: number; hubs: number }
export type Event = { kind: 'deliver' | 'station' | 'week' | 'over' | 'reject' | 'board'; x: number; y: number }

export type Rules = { stationGap: number; riderRate: number; riderGrowth: number; crowdLimit: number; tunnels: number; week: number }
export const RULES: Record<Level, Rules> = {
  easy: { stationGap: 19, riderRate: 0.05, riderGrowth: 0.0035, crowdLimit: 60, tunnels: 4, week: 55 },
  medium: { stationGap: 15, riderRate: 0.06, riderGrowth: 0.005, crowdLimit: 42, tunnels: 3, week: 48 },
  hard: { stationGap: 12, riderRate: 0.07, riderGrowth: 0.0065, crowdLimit: 30, tunnels: 2, week: 42 },
}

/** Riders a station holds before it starts to crowd, and a train or carriage carries. */
export const CROWD = 6
export const HUB_CROWD = 12
export const SEATS = 6
/** World units a second a train runs. */
export const SPEED = 72
export const STATION_R = 15
const MARGIN = 45
const RIVER_W = 34

export type Game = {
  level: Level
  rand: Random
  time: number
  week: number
  weekTime: number
  stationClock: number
  riderClock: number
  stations: Station[]
  lines: Line[]
  trains: Train[]
  river: { x: number; y: number }[]
  /** Lines one may have in all (drawn or not), and tunnels under the river in all. */
  linesTotal: number
  tunnelsTotal: number
  pool: Pool
  reveal: Box
  score: number
  phase: 'play' | 'reward' | 'over'
  offer: Reward[]
  /** The station that closed the network. */
  overAt: number | null
  nextId: number
  events: Event[]
  /** Hops to the nearest station of each shape, from every station; remade when the network changes. */
  routes: Partial<Record<Shape, Map<number, number>>> | null
}

export function newGame(seed: string, level: Level): Game {
  const rules = RULES[level]
  const rand = new Random(seed, `underline|${level}`)
  const game: Game = {
    level, rand, time: 0, week: 1, weekTime: 0, stationClock: 0, riderClock: 0,
    stations: [], lines: [], trains: [], river: makeRiver(rand),
    linesTotal: 3, tunnelsTotal: rules.tunnels, pool: { trains: 3, carriages: 0, hubs: 0 },
    reveal: { x: SIZE / 2 - 230, y: SIZE / 2 - 230, w: 460, h: 460 },
    score: 0, phase: 'play', offer: [], overAt: null, nextId: 1, events: [], routes: null,
  }
  for (const shape of rand.shuffle(COMMON)) addStation(game, shape)
  return game
}

/** A river crossing the city, across or down, wandering a little. */
function makeRiver(rand: Random) {
  const across = rand.next() < 0.5
  const points: { x: number; y: number }[] = []
  let off = SIZE * (0.3 + rand.next() * 0.4)
  for (let t = -40; t <= SIZE + 40; t += 80) {
    off = Math.max(SIZE * 0.22, Math.min(SIZE * 0.78, off + (rand.next() - 0.5) * 90))
    points.push(across ? { x: t, y: off } : { x: off, y: t })
  }
  return points
}

// ── Geometry ────────────────────────────────────────────────────────────────

export const stationById = (game: Game, id: number) => game.stations.find(station => station.id === id)

/** The track from [a] to [b]: straight first, then on the diagonal, as maps of the underground draw it. */
export function bend(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (Math.abs(ax - ay) < 1 || ax < 1 || ay < 1) return [a, b]
  const mid = ax > ay ? { x: a.x + Math.sign(dx) * (ax - ay), y: a.y } : { x: a.x, y: a.y + Math.sign(dy) * (ay - ax) }
  return [a, mid, b]
}

export type Geometry = { points: { x: number; y: number }[]; at: number[]; length: number; stopAt: number[] }
const geometries = new WeakMap<Line, { key: string; geometry: Geometry }>()

/** Where a line runs: its points, the distance at each, and the distance at each of its stops. */
export function geometryOf(game: Game, line: Line): Geometry {
  const key = `${line.stops.join(',')}|${line.loop}`
  const kept = geometries.get(line)
  if (kept?.key === key) return kept.geometry
  const stops = line.stops.map(id => stationById(game, id)!)
  const points: { x: number; y: number }[] = []
  const stopAt: number[] = []
  const at: number[] = []
  let length = 0
  const push = (point: { x: number; y: number }) => {
    const last = points[points.length - 1]
    if (last) length += Math.hypot(point.x - last.x, point.y - last.y)
    points.push(point)
    at.push(length)
  }
  const legs = line.loop ? stops.length : stops.length - 1
  if (stops.length) push({ x: stops[0]!.x, y: stops[0]!.y })
  stopAt.push(0)
  for (let i = 0; i < legs; i++) {
    const [, ...rest] = bend(stops[i]!, stops[(i + 1) % stops.length]!)
    for (const point of rest) push({ x: point.x, y: point.y })
    if (i + 1 < stops.length) stopAt.push(length)
  }
  const geometry = { points, at, length, stopAt }
  geometries.set(line, { key, geometry })
  return geometry
}

/** The point [distance] along a line, and the way it heads there. */
export function pointAt(geometry: Geometry, distance: number) {
  const { points, at } = geometry
  if (points.length < 2) return { x: points[0]?.x ?? 0, y: points[0]?.y ?? 0, angle: 0 }
  let i = 1
  while (i < points.length - 1 && at[i]! < distance) i++
  const a = points[i - 1]!
  const b = points[i]!
  const span = at[i]! - at[i - 1]! || 1
  const t = Math.max(0, Math.min(1, (distance - at[i - 1]!) / span))
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) }
}

/** The distance along a line nearest to ([x], [y]). */
function nearestOn(geometry: Geometry, x: number, y: number) {
  let best = 0
  let bestGap = Infinity
  for (let i = 1; i < geometry.points.length; i++) {
    const a = geometry.points[i - 1]!
    const b = geometry.points[i]!
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / len2))
    const gap = Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - y)
    if (gap < bestGap) {
      bestGap = gap
      best = geometry.at[i - 1]! + t * (geometry.at[i]! - geometry.at[i - 1]!)
    }
  }
  return { distance: best, gap: bestGap }
}

function crosses(p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }, s: { x: number; y: number }) {
  const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x)
  if (d === 0) return false
  const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d
  const u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d
  return t >= 0 && t <= 1 && u >= 0 && u <= 1
}

/** Whether the track between two stations passes under the river. */
export function underRiver(game: Game, a: { x: number; y: number }, b: { x: number; y: number }) {
  const track = bend(a, b)
  for (let i = 1; i < track.length; i++) {
    for (let j = 1; j < game.river.length; j++) if (crosses(track[i - 1]!, track[i]!, game.river[j - 1]!, game.river[j]!)) return true
  }
  return false
}

function distanceToRiver(game: Game, x: number, y: number) {
  let best = Infinity
  for (let j = 1; j < game.river.length; j++) {
    const a = game.river[j - 1]!
    const b = game.river[j]!
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / len2))
    best = Math.min(best, Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - y))
  }
  return best
}
export const RIVER_WIDTH = RIVER_W

/** Tunnels the stops of a line take, [loop] closing it. */
export function tunnelsOf(game: Game, stops: readonly number[], loop: boolean) {
  let count = 0
  const legs = loop ? stops.length : stops.length - 1
  for (let i = 0; i < legs; i++) {
    const a = stationById(game, stops[i]!)
    const b = stationById(game, stops[(i + 1) % stops.length]!)
    if (a && b && underRiver(game, a, b)) count++
  }
  return count
}

/** Tunnels left if line [lineId] (or a new one, for null) had [stops]. */
export function tunnelsLeft(game: Game, lineId: number | null, stops: readonly number[], loop: boolean) {
  let used = tunnelsOf(game, stops, loop)
  for (const line of game.lines) if (line.id !== lineId) used += tunnelsOf(game, line.stops, line.loop)
  return game.tunnelsTotal - used
}

// ── The network ─────────────────────────────────────────────────────────────

export const freeLines = (game: Game) => game.linesTotal - game.lines.length

/**
 * Gives line [lineId] the stops [stops] (a new line for null), [loop] closing it: false when it
 * cannot be (too few stops, a stop twice, not enough tunnels, no line left). Fewer than two stops
 * take an existing line away.
 */
export function setLine(game: Game, lineId: number | null, stops: readonly number[], loop: boolean): boolean {
  const line = lineId === null ? undefined : game.lines.find(each => each.id === lineId)
  if (lineId !== null && !line) return false
  if (stops.length < 2) {
    if (line) removeLine(game, line.id)
    return !!line
  }
  if (new Set(stops).size !== stops.length || stops.some(id => !stationById(game, id))) return false
  if (loop && stops.length < 3) return false
  if (tunnelsLeft(game, lineId, stops, loop) < 0) return false
  if (!line) {
    // A line needs a train of its own to begin with.
    if (freeLines(game) <= 0 || game.pool.trains <= 0) return false
    const used = new Set(game.lines.map(each => each.color))
    const color = LINE_COLORS.findIndex((_, i) => !used.has(i))
    const made: Line = { id: game.nextId++, color, stops: [...stops], loop }
    game.lines.push(made)
    game.pool.trains--
    addTrainTo(game, made)
  } else {
    const before = game.trains.filter(train => train.line === line.id).map(train => ({ train, x: train.x, y: train.y, at: train.at }))
    line.stops = [...stops]
    line.loop = loop
    const geometry = geometryOf(game, line)
    for (const { train, x, y, at } of before) {
      const index = at === null ? -1 : line.stops.indexOf(at)
      if (index >= 0) {
        train.pos = geometry.stopAt[index]!
      } else {
        train.pos = nearestOn(geometry, x, y).distance
        train.at = null
        train.dwell = 0
      }
      place(train, geometry)
    }
  }
  game.routes = null
  return true
}

export function removeLine(game: Game, lineId: number) {
  const line = game.lines.find(each => each.id === lineId)
  if (!line) return
  for (const train of game.trains.filter(each => each.line === lineId)) {
    // Its riders get off at the stop nearest to the train, to wait there.
    const nearest = line.stops.map(id => stationById(game, id)!).reduce((a, b) => (Math.hypot(a.x - train.x, a.y - train.y) <= Math.hypot(b.x - train.x, b.y - train.y) ? a : b))
    nearest.waiting.push(...train.riders)
    game.pool.trains++
    game.pool.carriages += train.cars
  }
  game.trains = game.trains.filter(each => each.line !== lineId)
  game.lines = game.lines.filter(each => each !== line)
  game.routes = null
}

function addTrainTo(game: Game, line: Line, near?: { x: number; y: number }) {
  const geometry = geometryOf(game, line)
  const others = game.trains.filter(train => train.line === line.id).length
  // A second train starts from the far end, so the two do not run together.
  const end = others % 2 === 1 && !line.loop
  const train: Train = { id: game.nextId++, line: line.id, pos: end ? geometry.length : 0, dir: end ? -1 : 1, cars: 0, riders: [], dwell: 0.5, at: line.stops[end ? line.stops.length - 1 : 0]!, x: 0, y: 0, angle: 0 }
  if (near) {
    // Put down by hand: at the station it was dropped on, or on the track where it was dropped.
    const stop = line.stops.findIndex(id => {
      const station = stationById(game, id)!
      return Math.hypot(station.x - near.x, station.y - near.y) <= STATION_R + 10
    })
    train.pos = stop >= 0 ? geometry.stopAt[stop]! : nearestOn(geometry, near.x, near.y).distance
    train.at = stop >= 0 ? line.stops[stop]! : null
    train.dwell = stop >= 0 ? 0.5 : 0
    train.dir = !line.loop && train.pos >= geometry.length - 1 ? -1 : 1
  }
  place(train, geometry)
  game.trains.push(train)
}

/** A spare train onto [lineId]: where it was dropped, [near], or at the line's end. */
export function giveTrain(game: Game, lineId: number, near?: { x: number; y: number }) {
  const line = game.lines.find(each => each.id === lineId)
  if (!line || game.pool.trains <= 0) return false
  game.pool.trains--
  addTrainTo(game, line, near)
  return true
}

/** A spare carriage onto a train of [lineId]: the one nearest [near], or the one with the fewest. */
export function giveCarriage(game: Game, lineId: number, near?: { x: number; y: number }) {
  const trains = game.trains.filter(train => train.line === lineId)
  if (!trains.length || game.pool.carriages <= 0) return false
  const pick = near
    ? trains.reduce((a, b) => (Math.hypot(b.x - near.x, b.y - near.y) < Math.hypot(a.x - near.x, a.y - near.y) ? b : a))
    : trains.reduce((a, b) => (b.cars < a.cars ? b : a))
  pick.cars++
  game.pool.carriages--
  return true
}

/** A spare interchange onto [stationId]: room for more, and quicker changes. */
export function giveHub(game: Game, stationId: number) {
  const station = stationById(game, stationId)
  if (!station || station.hub || game.pool.hubs <= 0) return false
  station.hub = true
  game.pool.hubs--
  return true
}

function place(train: Train, geometry: Geometry) {
  const point = pointAt(geometry, train.pos)
  train.x = point.x
  train.y = point.y
  train.angle = point.angle
}

/** The hops from every station to the nearest one of each shape, over the lines as they are. */
export function routes(game: Game) {
  if (game.routes) return game.routes
  const near = new Map<number, Set<number>>()
  const link = (a: number, b: number) => {
    if (!near.has(a)) near.set(a, new Set())
    near.get(a)!.add(b)
  }
  for (const line of game.lines) {
    const legs = line.loop ? line.stops.length : line.stops.length - 1
    for (let i = 0; i < legs; i++) {
      const a = line.stops[i]!
      const b = line.stops[(i + 1) % line.stops.length]!
      link(a, b)
      link(b, a)
    }
  }
  const result: Partial<Record<Shape, Map<number, number>>> = {}
  for (const shape of new Set(game.stations.map(station => station.shape))) {
    const hops = new Map<number, number>()
    let front = game.stations.filter(station => station.shape === shape).map(station => station.id)
    for (const id of front) hops.set(id, 0)
    let depth = 0
    while (front.length) {
      depth++
      const next: number[] = []
      for (const id of front) {
        for (const other of near.get(id) ?? []) {
          if (hops.has(other)) continue
          hops.set(other, depth)
          next.push(other)
        }
      }
      front = next
    }
    result[shape] = hops
  }
  game.routes = result
  return result
}

const hopsTo = (game: Game, shape: Shape, station: number) => routes(game)[shape]?.get(station) ?? Infinity

/** The stop index a train leaving stop [index] goes to next, and the way it then runs. */
function nextStop(line: Line, index: number, dir: 1 | -1): { index: number; dir: 1 | -1 } {
  const n = line.stops.length
  if (line.loop) return { index: (index + dir + n) % n, dir }
  if (index + dir < 0 || index + dir >= n) return { index: index - dir, dir: (-dir) as 1 | -1 }
  return { index: index + dir, dir }
}

// ── Time ────────────────────────────────────────────────────────────────────

export function step(game: Game) {
  if (game.phase !== 'play') return
  const rules = RULES[game.level]
  game.time += STEP
  game.weekTime += STEP
  game.stationClock += STEP
  if (game.stationClock >= rules.stationGap * (game.stations.length > 14 ? 1.4 : 1)) {
    game.stationClock = 0
    addStation(game)
  }
  spawnRiders(game, rules)
  for (const train of game.trains) runTrain(game, train)
  crowding(game, rules)
  if (game.phase === 'play' && game.weekTime >= rules.week) newWeek(game)
}

function spawnRiders(game: Game, rules: Rules) {
  const shapes = [...new Set(game.stations.map(station => station.shape))]
  const perStation = rules.riderRate + rules.riderGrowth * (game.time / 10)
  game.riderClock += STEP * perStation * game.stations.length
  while (game.riderClock >= 1) {
    game.riderClock -= 1
    // Newer stations get riders a little later: a station just opened is quiet at first.
    const candidates = game.stations.filter(station => game.time - station.born > 4)
    if (!candidates.length) return
    const station = game.rand.pick(candidates)
    const wants = shapes.filter(shape => shape !== station.shape)
    if (!wants.length) return
    // The common shapes are wanted most; a rare one is everybody's goal now and then.
    const weighted = wants.flatMap(shape => (shape === 'circle' ? [shape, shape, shape] : shape === 'triangle' ? [shape, shape] : [shape]))
    station.waiting.push(game.rand.pick(weighted))
  }
}

function addStation(game: Game, forced?: Shape) {
  const { reveal } = game
  const present = new Set(game.stations.map(station => station.shape))
  let shape: Shape
  if (forced) {
    shape = forced
  } else {
    const rare = RARE.filter(each => !present.has(each))
    const roll = game.rand.next()
    if (game.week >= 3 && rare.length && roll < 0.1) shape = game.rand.pick(rare)
    else shape = roll < 0.55 ? 'circle' : roll < 0.85 ? 'triangle' : 'square'
  }
  for (let tries = 0; tries < 60; tries++) {
    const x = reveal.x + MARGIN + game.rand.next() * Math.max(1, reveal.w - MARGIN * 2)
    const y = reveal.y + MARGIN + game.rand.next() * Math.max(1, reveal.h - MARGIN * 2)
    const room = tries < 40 ? 95 : 70
    if (game.stations.some(station => Math.hypot(station.x - x, station.y - y) < room)) continue
    if (distanceToRiver(game, x, y) < RIVER_W + 12) continue
    const station: Station = { id: game.nextId++, x: Math.round(x), y: Math.round(y), shape, waiting: [], danger: 0, hub: false, born: game.time }
    game.stations.push(station)
    game.routes = null
    if (game.time > 0) game.events.push({ kind: 'station', x: station.x, y: station.y })
    return station
  }
  return undefined
}

function runTrain(game: Game, train: Train) {
  const line = game.lines.find(each => each.id === train.line)
  if (!line) return
  const geometry = geometryOf(game, line)
  if (train.dwell > 0) {
    train.dwell -= STEP
    if (train.dwell > 0) return
  }
  const before = train.pos
  let after = before + train.dir * SPEED * STEP
  const length = geometry.length
  // The next stop it reaches on this step, if any.
  let reached = -1
  if (line.loop) {
    const candidates = geometry.stopAt.map((at, index) => ({ at, index }))
    for (const { at, index } of candidates) {
      if (train.at === line.stops[index] && Math.abs(at - before) < 0.01) continue
      const ahead = train.dir === 1 ? (at - before + length) % length : (before - at + length) % length
      if (ahead > 0 && ahead <= SPEED * STEP + 0.001 && (reached < 0 || ahead < (train.dir === 1 ? (geometry.stopAt[reached]! - before + length) % length : (before - geometry.stopAt[reached]! + length) % length))) reached = index
    }
    if (reached >= 0) after = geometry.stopAt[reached]!
    else after = ((after % length) + length) % length
  } else {
    after = Math.max(0, Math.min(length, after))
    for (let index = 0; index < geometry.stopAt.length; index++) {
      const at = geometry.stopAt[index]!
      if (train.at === line.stops[index] && Math.abs(at - before) < 0.01) continue
      const passed = train.dir === 1 ? at > before && at <= after + 0.001 : at < before && at >= after - 0.001
      if (passed && (reached < 0 || Math.abs(at - before) < Math.abs(geometry.stopAt[reached]! - before))) reached = index
    }
    if (reached >= 0) after = geometry.stopAt[reached]!
    // Stood at an end that is no stop of its own any more (the line was cut back): it turns.
    else if (Math.abs(after - before) < 0.001) train.dir = (-train.dir) as 1 | -1
  }
  train.pos = after
  if (Math.abs(after - before) > 0.001 && reached < 0) train.at = null
  place(train, geometry)
  if (reached >= 0) arrive(game, train, line, reached)
}

/** A train at stop [index]: riders off where they are going or change, riders on who are helped on. */
function arrive(game: Game, train: Train, line: Line, index: number) {
  const station = stationById(game, line.stops[index]!)!
  const onward = nextStop(line, index, train.dir)
  train.dir = onward.dir
  train.at = station.id
  const next = line.stops[onward.index]!
  const here = station.id
  let moved = 0
  const staying: Shape[] = []
  for (const rider of train.riders) {
    if (rider === station.shape) {
      game.score++
      moved++
      game.events.push({ kind: 'deliver', x: station.x, y: station.y })
    } else if (hopsTo(game, rider, next) < hopsTo(game, rider, here)) {
      staying.push(rider)
    } else {
      station.waiting.push(rider)
      moved++
    }
  }
  train.riders = staying
  const seats = SEATS * (1 + train.cars)
  const left: Shape[] = []
  for (const rider of station.waiting) {
    if (train.riders.length < seats && hopsTo(game, rider, next) < hopsTo(game, rider, here)) {
      train.riders.push(rider)
      moved++
    } else {
      left.push(rider)
    }
  }
  if (left.length < station.waiting.length) game.events.push({ kind: 'board', x: station.x, y: station.y })
  station.waiting = left
  train.dwell = 0.45 + moved * (station.hub ? 0.05 : 0.11)
}

function crowding(game: Game, rules: Rules) {
  for (const station of game.stations) {
    const room = station.hub ? HUB_CROWD : CROWD
    if (station.waiting.length > room) station.danger += STEP / rules.crowdLimit
    else station.danger = Math.max(0, station.danger - STEP / (rules.crowdLimit * 0.6))
    if (station.danger >= 1) {
      station.danger = 1
      game.phase = 'over'
      game.overAt = station.id
      game.events.push({ kind: 'over', x: station.x, y: station.y })
      return
    }
  }
}

function newWeek(game: Game) {
  game.week++
  game.weekTime = 0
  game.pool.trains++
  const grow = 70
  const r = game.reveal
  const w = Math.min(SIZE, r.w + grow)
  const h = Math.min(SIZE, r.h + grow)
  game.reveal = { x: Math.max(0, SIZE / 2 - w / 2), y: Math.max(0, SIZE / 2 - h / 2), w, h }
  const kinds: Reward[] = ['carriage', 'tunnel', 'hub']
  if (game.linesTotal < MAX_LINES) kinds.push('line')
  game.offer = game.rand.shuffle(kinds).slice(0, 2)
  game.phase = 'reward'
  game.events.push({ kind: 'week', x: SIZE / 2, y: SIZE / 2 })
}

/** The week's gift chosen: one of [Game.offer]. */
export function choose(game: Game, reward: Reward) {
  if (game.phase !== 'reward' || !game.offer.includes(reward)) return
  if (reward === 'line') game.linesTotal = Math.min(MAX_LINES, game.linesTotal + 1)
  if (reward === 'carriage') game.pool.carriages++
  if (reward === 'tunnel') game.tunnelsTotal += 2
  if (reward === 'hub') game.pool.hubs++
  game.offer = []
  game.phase = 'play'
}

/** The station within [reach] of ([x], [y]), the nearest. */
export function stationNear(game: Game, x: number, y: number, reach: number) {
  let best: Station | undefined
  let bestGap = reach
  for (const station of game.stations) {
    const gap = Math.hypot(station.x - x, station.y - y)
    if (gap <= bestGap) {
      best = station
      bestGap = gap
    }
  }
  return best
}

/** The leg of a line within [reach] of ([x], [y]): the line and the index of the stop it leaves from. */
export function legNear(game: Game, x: number, y: number, reach: number) {
  let best: { line: Line; index: number } | undefined
  let bestGap = reach
  for (const line of game.lines) {
    const legs = line.loop ? line.stops.length : line.stops.length - 1
    for (let i = 0; i < legs; i++) {
      const a = stationById(game, line.stops[i]!)!
      const b = stationById(game, line.stops[(i + 1) % line.stops.length]!)!
      const track = bend(a, b)
      for (let k = 1; k < track.length; k++) {
        const p = track[k - 1]!
        const q = track[k]!
        const len2 = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 || 1
        const t = Math.max(0, Math.min(1, ((x - p.x) * (q.x - p.x) + (y - p.y) * (q.y - p.y)) / len2))
        const gap = Math.hypot(p.x + (q.x - p.x) * t - x, p.y + (q.y - p.y) * t - y)
        if (gap < bestGap) {
          bestGap = gap
          best = { line, index: i }
        }
      }
    }
  }
  return best
}

/** Where a line's end handle sits: a short stub beyond its end stop, pointing away from the line. */
export function handleOf(game: Game, line: Line, end: 'head' | 'tail') {
  if (line.loop || line.stops.length < 2) return undefined
  const last = end === 'tail' ? line.stops.length - 1 : 0
  const a = stationById(game, line.stops[last]!)!
  const b = stationById(game, line.stops[end === 'tail' ? last - 1 : 1]!)!
  const track = bend(b, a)
  const from = track[track.length - 2]!
  const len = Math.hypot(a.x - from.x, a.y - from.y) || 1
  const ux = (a.x - from.x) / len
  const uy = (a.y - from.y) / len
  // Several lines ending at one station fan their handles out.
  const ending = game.lines.filter(other => !other.loop && (other.stops[0] === a.id || other.stops[other.stops.length - 1] === a.id))
  const k = ending.indexOf(line)
  const spread = (k - (ending.length - 1) / 2) * 0.6
  const cos = Math.cos(spread)
  const sin = Math.sin(spread)
  const dx = ux * cos - uy * sin
  const dy = ux * sin + uy * cos
  return { x: a.x + dx * 34, y: a.y + dy * 34, from: { x: a.x + dx * STATION_R, y: a.y + dy * STATION_R } }
}
