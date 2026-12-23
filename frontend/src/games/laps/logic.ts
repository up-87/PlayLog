import { Random } from '../random'
import type { Level } from '../registry'

/*
 * Lap Rush: little cars seen from above race three laps a track, four tracks a cup. The player picks
 * one of six cars, each with its own speed, pick-up, handling and weight; the others race the rest.
 * Boost pads, item boxes (nitro, oil, zap), drifting for a boost, the ground off the road that slows.
 * Everything here is pure: the page steps it 60 times a second.
 */

export const STEP = 1 / 60
export const WORLD_W = 1280
export const WORLD_H = 960
export const ROAD = 52
export const LAPS = 3
export const SAMPLES = 480
export const PLAYER = 0

export type Point = { x: number; y: number }
export type Track = {
  points: Point[]
  /** Unit tangent at each point, the way the race goes. */
  dirs: Point[]
  pads: number[]
  boxes: { at: number; offset: number }[]
  length: number
}

export type Item = 'nitro' | 'oil' | 'zap'
export const ITEMS: readonly Item[] = ['nitro', 'oil', 'zap']

// ---- The cars to choose from ----

export type CarModel = {
  id: string
  color: string
  /** Top speed, pick-up, turning and grip as factors of the plain car's; weight in bumps; how fast a drift charges; how long a spin lasts. */
  speed: number
  accel: number
  turn: number
  grip: number
  weight: number
  drift: number
  spin: number
  /** Out of five, for the garage. */
  bars: { speed: number; accel: number; handling: number; weight: number }
}

export const CARS: readonly CarModel[] = [
  { id: 'sunny', color: '#ffd23f', speed: 1, accel: 1, turn: 1, grip: 1, weight: 1, drift: 1, spin: 1, bars: { speed: 3, accel: 3, handling: 3, weight: 3 } },
  { id: 'blaze', color: '#e8403a', speed: 1.06, accel: 0.85, turn: 0.9, grip: 0.95, weight: 1.15, drift: 1, spin: 1, bars: { speed: 5, accel: 2, handling: 2, weight: 3 } },
  { id: 'breeze', color: '#3a7ae8', speed: 0.98, accel: 1.02, turn: 1.15, grip: 1.25, weight: 0.9, drift: 1, spin: 1, bars: { speed: 3, accel: 3, handling: 5, weight: 2 } },
  { id: 'sprout', color: '#3ac860', speed: 0.95, accel: 1.4, turn: 1.08, grip: 1.1, weight: 0.7, drift: 1, spin: 1, bars: { speed: 2, accel: 5, handling: 4, weight: 1 } },
  { id: 'viper', color: '#b05ae8', speed: 1.02, accel: 0.95, turn: 1, grip: 1, weight: 0.9, drift: 1.4, spin: 1, bars: { speed: 4, accel: 3, handling: 3, weight: 2 } },
  { id: 'tank', color: '#f08a2a', speed: 1.03, accel: 0.8, turn: 0.9, grip: 1, weight: 1.8, drift: 1, spin: 0.6, bars: { speed: 4, accel: 1, handling: 2, weight: 5 } },
]

// ---- Where the races are ----

export type ThemeId = 'meadow' | 'dune' | 'frost' | 'lava'
/** Speed off the road, and grip on it as a factor. */
export const THEMES: Record<ThemeId, { offRoad: number; grip: number }> = {
  meadow: { offRoad: 70, grip: 1 },
  dune: { offRoad: 82, grip: 1 },
  frost: { offRoad: 66, grip: 0.62 },
  lava: { offRoad: 58, grip: 1 },
}

export type CupId = 'meadow' | 'dune' | 'frost' | 'lava' | 'code'
export const CUP_IDS: readonly CupId[] = ['meadow', 'dune', 'frost', 'lava', 'code']
/** The four cups built in, each four tracks of one land, each bendier than the last; the code cup deals its tracks from the seed. */
export const CUPS: Record<Exclude<CupId, 'code'>, { theme: ThemeId; wiggle: number; tracks: readonly string[] }> = {
  meadow: { theme: 'meadow', wiggle: 0, tracks: ['MILL', 'ORCHARD', 'CLOVER', 'BROOK'] },
  dune: { theme: 'dune', wiggle: 1, tracks: ['CANYON', 'DUSTDEVIL', 'OASIS', 'MIRAGE'] },
  frost: { theme: 'frost', wiggle: 2, tracks: ['GLACIER', 'BLIZZARD', 'AURORA', 'PINE'] },
  lava: { theme: 'lava', wiggle: 3, tracks: ['BASALT', 'MAGMA', 'CRATER', 'EMBER'] },
}
const CODE_THEMES: readonly ThemeId[] = ['meadow', 'dune', 'frost', 'lava']
export const RACES = 4
/** Points for each place in a race of the cup. */
export const POINTS = [10, 7, 5, 3, 2, 1]

// ---- A race ----

export type Car = {
  id: number
  /** Which of [CARS] it is. */
  model: number
  x: number
  y: number
  heading: number
  /** The way it moves, which lags behind the heading in a drift and holds while it spins. */
  course: number
  speed: number
  /** Index of the nearest point of the track, and how far along the race it is in points. */
  at: number
  progress: number
  lap: number
  /** Whether it passed the far side of the track this lap: only then does crossing the line count. */
  halfway: boolean
  offRoad: boolean
  boost: number
  /** Seconds of a spin left, of [spinTotal]; it turns [spinTurns] times from [spinFrom] while it slides on. */
  spin: number
  spinTotal: number
  spinFrom: number
  spinTurns: number
  spinSlide: number
  drift: number
  drifting: boolean
  driftDir: number
  item?: Item
  itemWait: number
  finished?: number
  bot?: { skill: number; lane: number; think: number }
}

export type Oil = { x: number; y: number; life: number; owner: number }
export type Zap = { at: number; x: number; y: number; owner: number; life: number }
export type Box = { at: number; offset: number; x: number; y: number; back: number }

export type Phase = 'countdown' | 'race' | 'done'

export type Input = { steer: number; brake: boolean; drift: boolean; use: boolean }

export type RaceSetup = {
  /** Names the track: the same name deals the same track. */
  track: string
  level: Level
  theme: ThemeId
  wiggle: number
  /** The model of each car by its id; the player's first. */
  models: readonly number[]
  /** Car ids from the front of the grid to the back; the player at the back if not given. */
  grid?: readonly number[]
  /** Everyone driven by the computer, for the menu's backdrop. */
  demo?: boolean
}

export type Race = {
  level: Level
  setup: RaceSetup
  track: Track
  cars: Car[]
  oils: Oil[]
  zaps: Zap[]
  boxes: Box[]
  phase: Phase
  time: number
  /** Seconds since the start of the race (after the countdown). */
  clock: number
  /** The player's lap times so far. */
  laps: number[]
  lapStart: number
  random: Random
  events: { kind: string; x: number; y: number; car: number }[]
}

export const BOTS: Record<Level, { count: number; skill: number }> = {
  easy: { count: 3, skill: 0.8 },
  medium: { count: 4, skill: 0.9 },
  hard: { count: 5, skill: 0.985 },
}

export const SPEED = { road: 165, boost: 95, accel: 210, brake: 420, reverse: -45, turn: 2.7, grip: 11, driftGrip: 2.4 }

// ---- The track: a closed loop round the middle, its radius wandering, smoothed ----

function catmull(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const t2 = t * t
  const t3 = t2 * t
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) }
}

/** A track; [wiggle] from 0 to 3 gives it more bends and deeper ones. Tries again where the road comes near itself. */
export function makeTrack(random: Random, wiggle = 0): Track {
  for (let attempt = 0; attempt < 12; attempt++) {
    const track = makeLoop(random, attempt < 8 ? wiggle : Math.max(0, wiggle - 1 - (attempt - 8)))
    if (clear(track.points)) return track
  }
  return makeLoop(random, 0)
}

/** Whether points far apart along the loop are far apart on the ground too: no road touches another stretch. */
export function clear(points: readonly Point[]): boolean {
  for (let i = 0; i < SAMPLES; i += 3) {
    for (let j = i + 40; j < SAMPLES; j += 3) {
      if (SAMPLES - (j - i) < 40) continue
      if (Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y) <= ROAD * 1.3) return false
    }
  }
  return true
}

function makeLoop(random: Random, wiggle: number): Track {
  const count = 9 + wiggle + random.int(4)
  const cx = WORLD_W / 2
  const cy = WORLD_H / 2
  const control: Point[] = []
  const low = 0.5 - wiggle * 0.035
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (random.next() - 0.5) * 0.25
    const r = low + random.next() * (0.92 - low)
    control.push({ x: cx + Math.cos(angle) * r * (WORLD_W / 2 - 110), y: cy + Math.sin(angle) * r * (WORLD_H / 2 - 110) })
  }
  // Densely along the curve, then evenly spaced by distance.
  const dense: Point[] = []
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 40; k++) dense.push(catmull(control[(i - 1 + count) % count]!, control[i]!, control[(i + 1) % count]!, control[(i + 2) % count]!, k / 40))
  }
  const lengths = [0]
  for (let i = 1; i <= dense.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(dense[i % dense.length]!.x - dense[i - 1]!.x, dense[i % dense.length]!.y - dense[i - 1]!.y))
  const total = lengths.at(-1)!
  const points: Point[] = []
  let j = 0
  for (let i = 0; i < SAMPLES; i++) {
    const want = (i / SAMPLES) * total
    while (lengths[j + 1]! < want) j++
    const a = dense[j]!
    const b = dense[(j + 1) % dense.length]!
    const t = (want - lengths[j]!) / (lengths[j + 1]! - lengths[j]! || 1)
    points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  }
  const dirs = points.map((_, i) => {
    const a = points[(i - 1 + SAMPLES) % SAMPLES]!
    const b = points[(i + 1) % SAMPLES]!
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
  })
  // Boost pads on the straightest stretches, item boxes spread round.
  const bend = (i: number) => {
    let sum = 0
    for (let k = -12; k <= 12; k += 4) {
      const a = dirs[(i + k + SAMPLES) % SAMPLES]!
      const b = dirs[(i + k + 4 + SAMPLES) % SAMPLES]!
      sum += Math.abs(a.x * b.y - a.y * b.x)
    }
    return sum
  }
  const straight = Array.from({ length: SAMPLES }, (_, i) => i).filter(i => i > 40 && i < SAMPLES - 20).sort((a, b) => bend(a) - bend(b))
  const pads: number[] = []
  for (const i of straight) {
    if (pads.length >= 3) break
    if (pads.every(p => Math.min(Math.abs(p - i), SAMPLES - Math.abs(p - i)) > 60)) pads.push(i)
  }
  const boxes = [0.27, 0.58, 0.86].flatMap(f => [-16, 0, 16].map(offset => ({ at: Math.floor(f * SAMPLES), offset })))
  return { points, dirs, pads, boxes, length: total }
}

/** Where a point [offset] pixels to the right of the track's middle at [at] is. */
export function beside(track: Track, at: number, offset: number): Point {
  const p = track.points[at]!
  const d = track.dirs[at]!
  return { x: p.x - d.y * offset, y: p.y + d.x * offset }
}

export const trackOf = (setup: Pick<RaceSetup, 'track' | 'wiggle'>) => makeTrack(new Random(setup.track, 'laps:track'), setup.wiggle)

export function newRace(setup: RaceSetup): Race {
  const { level } = setup
  const random = new Random(setup.track, `laps:${level}`)
  const track = trackOf(setup)
  const { skill } = BOTS[level]
  const ids = setup.models.map((_, id) => id)
  const grid = setup.grid ?? [...ids.slice(1), PLAYER]
  const cars: Car[] = []
  grid.forEach((id, slot) => {
    const back = 6 + Math.floor(slot / 2) * 6
    const at = (SAMPLES - back) % SAMPLES
    const p = beside(track, at, slot % 2 ? 12 : -12)
    const d = track.dirs[at]!
    const heading = Math.atan2(d.y, d.x)
    const bot = id !== PLAYER || setup.demo
    cars.push({
      id, model: setup.models[id]!, x: p.x, y: p.y, heading, course: heading, speed: 0, at, progress: at - SAMPLES, lap: 0, halfway: true, offRoad: false,
      boost: 0, spin: 0, spinTotal: 0, spinFrom: 0, spinTurns: 0, spinSlide: 0, drift: 0, drifting: false, driftDir: 0, itemWait: 0,
      bot: bot ? { skill: skill * (0.97 + random.next() * 0.05), lane: (random.next() - 0.5) * 22, think: random.next() * 2 } : undefined,
    })
  })
  cars.sort((a, b) => a.id - b.id)
  const boxes = track.boxes.map(box => ({ ...box, ...beside(track, box.at, box.offset), back: 0 }))
  return { level, setup, track, cars, oils: [], zaps: [], boxes, phase: 'countdown', time: 0, clock: 0, laps: [], lapStart: 0, random, events: [] }
}

/** A single race on the track named [track], the player in [car] against the next cars in line: for tests and the menu's backdrop. */
export function quickRace(track: string, level: Level, car = 0, demo = false): Race {
  const models = [car, ...CARS.map((_, i) => i).filter(i => i !== car)].slice(0, BOTS[level].count + 1)
  return newRace({ track, level, theme: 'meadow', wiggle: 0, models, demo })
}

const wrap = (i: number) => ((i % SAMPLES) + SAMPLES) % SAMPLES
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

function nearest(track: Track, car: Car): number {
  let best = car.at
  let bestD = Infinity
  for (let k = -10; k <= 24; k++) {
    const i = wrap(car.at + k)
    const p = track.points[i]!
    const d = (p.x - car.x) ** 2 + (p.y - car.y) ** 2
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  car.offRoad = Math.sqrt(bestD) > ROAD / 2
  return best
}

/** The places, best first: finished cars by time, the rest by how far along they are. */
export function standings(race: Race): Car[] {
  return [...race.cars].sort((a, b) => (a.finished !== undefined && b.finished !== undefined ? a.finished - b.finished : a.finished !== undefined ? -1 : b.finished !== undefined ? 1 : b.progress - a.progress))
}
export const placeOf = (race: Race, id: number) => standings(race).findIndex(car => car.id === id) + 1

export function step(race: Race, input: Input) {
  const dt = STEP
  race.time += dt
  if (race.phase === 'countdown') {
    if (race.time >= 3) {
      race.phase = 'race'
      race.lapStart = 0
      race.events.push({ kind: 'go', x: 0, y: 0, car: PLAYER })
    }
    return
  }
  race.clock += dt
  const player = race.cars[PLAYER]!
  for (const car of race.cars) {
    const control = car.finished !== undefined ? autoInput(race, car, true) : car.bot ? autoInput(race, car) : input
    drive(race, car, control, dt)
  }
  bump(race)
  stepItems(race, dt)
  for (const car of race.cars) lapCheck(race, car)
  if (race.phase === 'race' && player.finished !== undefined) race.phase = 'done'
}

function drive(race: Race, car: Car, input: Input, dt: number) {
  const { track } = race
  const model = CARS[car.model]!
  const theme = THEMES[race.setup.theme]
  const spinning = car.spin > 0
  if (spinning) {
    // A spin: the body whirls round, quick at first and slowing, but the car slides on the way it
    // was going, veering a little, losing speed, and the driver can do nothing until it is over.
    car.spin = Math.max(0, car.spin - dt)
    const done = 1 - car.spin / car.spinTotal
    const eased = 1 - (1 - done) ** 2
    car.heading = car.spinFrom + car.spinTurns * Math.PI * 2 * eased
    car.course += car.spinSlide * (1 - done) * dt
    car.speed *= Math.pow(0.42, dt)
    input = { steer: 0, brake: false, drift: false, use: false }
  }
  car.boost = Math.max(0, car.boost - dt)
  const top = (car.offRoad ? theme.offRoad : SPEED.road * model.speed) * (car.bot?.skill ?? 1) * rubber(race, car) + (car.boost > 0 ? SPEED.boost : 0)
  if (spinning) {
    // Coasting only.
  } else if (input.brake && !input.drift) car.speed = Math.max(SPEED.reverse, car.speed - SPEED.brake * dt)
  else if (car.speed < top) car.speed = Math.min(top, car.speed + SPEED.accel * model.accel * (car.boost > 0 ? 2 : 1) * dt)
  else car.speed = Math.max(top, car.speed - (car.offRoad ? 260 : 120) * dt)

  // Drifting: held with a turn at speed; the longer, the bigger the boost when let go.
  // Begun on the road; it goes on over the grass while held, but only the road builds the boost.
  const canDrift = input.drift && Math.abs(input.steer) > 0.2 && car.speed > (car.drifting ? 60 : 95) && !spinning && (car.drifting || !car.offRoad)
  if (canDrift && !car.drifting) {
    car.drifting = true
    car.driftDir = Math.sign(input.steer)
    car.drift = 0
  }
  if (car.drifting) {
    if (!canDrift || Math.sign(input.steer) !== car.driftDir) {
      if (car.drift > 1.4) give(race, car, 1.0, 'drift2')
      else if (car.drift > 0.7) give(race, car, 0.55, 'drift1')
      car.drifting = false
      car.drift = 0
    } else if (!car.offRoad) car.drift += dt * model.drift
  }
  if (!spinning) {
    const turning = Math.min(1, Math.abs(car.speed) / 70) * Math.sign(car.speed || 1)
    const steer = car.drifting ? car.driftDir * (0.75 + 0.55 * Math.abs(input.steer)) : input.steer
    car.heading += steer * SPEED.turn * model.turn * turning * (car.drifting ? 1.25 : 1) * dt
    const grip = (car.drifting ? SPEED.driftGrip : SPEED.grip * model.grip) * theme.grip
    car.course += angleDiff(car.course, car.heading) * Math.min(1, grip * dt)
  }
  car.x += Math.cos(car.course) * car.speed * dt
  car.y += Math.sin(car.course) * car.speed * dt
  car.x = Math.max(10, Math.min(WORLD_W - 10, car.x))
  car.y = Math.max(10, Math.min(WORLD_H - 10, car.y))

  const before = car.at
  car.at = nearest(track, car)
  let moved = car.at - before
  if (moved < -SAMPLES / 2) moved += SAMPLES
  if (moved > SAMPLES / 2) moved -= SAMPLES
  car.progress += moved
  if (car.at > SAMPLES * 0.4 && car.at < SAMPLES * 0.6) car.halfway = true

  for (const pad of track.pads) {
    const p = track.points[pad]!
    if (Math.abs(car.x - p.x) < 16 && Math.abs(car.y - p.y) < 16 && car.boost < 0.5 && !spinning) give(race, car, 0.8, 'pad')
  }
  if (input.use && car.item && !spinning) useItem(race, car)
}

function give(race: Race, car: Car, seconds: number, kind: string) {
  car.boost = Math.max(car.boost, seconds)
  if (car.speed < SPEED.road) car.speed = SPEED.road
  race.events.push({ kind, x: car.x, y: car.y, car: car.id })
}

/** Bots far ahead ease off a little, those far behind push a little: the race stays close. */
function rubber(race: Race, car: Car): number {
  if (!car.bot || race.setup.demo) return 1
  const gap = car.progress - race.cars[PLAYER]!.progress
  return gap > 60 ? 0.93 : gap < -60 ? 1.07 : 1
}

function autoInput(race: Race, car: Car, cruise = false): Input {
  const { track } = race
  const look = 7 + Math.floor(Math.abs(car.speed) / 22)
  const lane = car.bot?.lane ?? 0
  const target = beside(track, wrap(car.at + look), lane)
  const want = Math.atan2(target.y - car.y, target.x - car.x)
  const off = angleDiff(car.heading, want)
  const steer = Math.max(-1, Math.min(1, off * 2.6))
  // Slow for sharp bends ahead, sooner where the road is slippery.
  const a = track.dirs[car.at]!
  const b = track.dirs[wrap(car.at + look * 2)]!
  const bendAhead = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y))
  const slippery = THEMES[race.setup.theme].grip < 1
  const brake = (Math.abs(off) > 0.9 && car.speed > 60) || (bendAhead > (slippery ? 1.05 : 1.25) && car.speed > (slippery ? 115 : 130))
  let use = false
  if (car.bot && car.item && !cruise) {
    car.bot.think -= STEP
    if (car.bot.think <= 0) {
      use = true
      car.bot.think = 1 + race.random.next() * 3
    }
  }
  return { steer: cruise ? steer * 0.8 : steer, brake, drift: false, use }
}

/** Cars that touch push apart, the lighter one further; a hard knock is heard and felt. */
function bump(race: Race) {
  const cars = race.cars
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i]!
      const b = cars[j]!
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy)
      if (d >= 11 || d === 0) continue
      const wa = CARS[a.model]!.weight
      const wb = CARS[b.model]!.weight
      const push = 11 - d
      a.x -= (dx / d) * push * (wb / (wa + wb))
      a.y -= (dy / d) * push * (wb / (wa + wb))
      b.x += (dx / d) * push * (wa / (wa + wb))
      b.y += (dy / d) * push * (wa / (wa + wb))
      a.speed *= 1 - 0.03 * Math.min(2, wb / wa)
      b.speed *= 1 - 0.03 * Math.min(2, wa / wb)
      const closing = Math.abs(Math.cos(a.course) * a.speed - Math.cos(b.course) * b.speed) + Math.abs(Math.sin(a.course) * a.speed - Math.sin(b.course) * b.speed)
      if (closing > 60 && (a.id === PLAYER || b.id === PLAYER)) race.events.push({ kind: 'bump', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, car: PLAYER })
    }
  }
}

function useItem(race: Race, car: Car) {
  const item = car.item!
  car.item = undefined
  if (item === 'nitro') give(race, car, 1.3, 'nitro')
  else if (item === 'oil') {
    race.oils.push({ x: car.x - Math.cos(car.course) * 14, y: car.y - Math.sin(car.course) * 14, life: 25, owner: car.id })
    race.events.push({ kind: 'oil', x: car.x, y: car.y, car: car.id })
  } else {
    race.zaps.push({ at: wrap(car.at + 3), x: car.x, y: car.y, owner: car.id, life: 6 })
    race.events.push({ kind: 'zap', x: car.x, y: car.y, car: car.id })
  }
}

/** Sends [car] into a spin of about [seconds]: whole turns, so it comes out facing the way it went. */
export function spinOut(race: Race, car: Car, seconds: number) {
  if (car.spin > 0) return
  const total = seconds * CARS[car.model]!.spin
  const side = race.random.next() < 0.5 ? -1 : 1
  car.spin = car.spinTotal = total
  car.spinFrom = car.heading
  car.spinTurns = (total > 0.8 ? 2 : 1) * side
  // It veers a little to the side it whirls, up to about a fifth of a turn in all.
  car.spinSlide = side * (0.4 + race.random.next() * 0.5) / total
  car.drifting = false
  car.drift = 0
  car.boost = 0
  race.events.push({ kind: 'spin', x: car.x, y: car.y, car: car.id })
}

function stepItems(race: Race, dt: number) {
  const { track } = race
  for (const box of race.boxes) {
    if (box.back > 0) {
      box.back -= dt
      continue
    }
    for (const car of race.cars) {
      if (Math.abs(car.x - box.x) < 9 && Math.abs(car.y - box.y) < 9) {
        box.back = 3
        if (!car.item && car.finished === undefined) {
          car.item = pickItem(race, car)
          race.events.push({ kind: 'box', x: box.x, y: box.y, car: car.id })
        }
        break
      }
    }
  }
  for (const oil of race.oils) {
    oil.life -= dt
    for (const car of race.cars) {
      if (oil.life > 0 && Math.hypot(car.x - oil.x, car.y - oil.y) < 9 && !(car.id === oil.owner && oil.life > 24)) {
        spinOut(race, car, 1.1)
        oil.life = 0
      }
    }
  }
  race.oils = race.oils.filter(oil => oil.life > 0)
  // Zaps run along the track, a little to the side of whoever they near.
  for (const zap of race.zaps) {
    zap.life -= dt
    const owner = race.cars[zap.owner]!
    const ahead = race.cars.filter(car => car.id !== zap.owner && car.finished === undefined && car.progress > owner.progress - 2).sort((a, b) => a.progress - b.progress)[0]
    let distance = 300 * dt
    const near = ahead && Math.hypot(ahead.x - zap.x, ahead.y - zap.y) < 40 ? ahead : undefined
    if (near) {
      // Close: straight at it.
      const d = Math.hypot(near.x - zap.x, near.y - zap.y) || 1
      zap.x += ((near.x - zap.x) / d) * Math.min(d, distance)
      zap.y += ((near.y - zap.y) / d) * Math.min(d, distance)
      distance = 0
    }
    while (distance > 0) {
      const next = track.points[wrap(zap.at + 1)]!
      const d = Math.hypot(next.x - zap.x, next.y - zap.y)
      if (d > distance) {
        zap.x += ((next.x - zap.x) / d) * distance
        zap.y += ((next.y - zap.y) / d) * distance
        distance = 0
      } else {
        zap.x = next.x
        zap.y = next.y
        zap.at = wrap(zap.at + 1)
        distance -= d
      }
    }
    for (const car of race.cars) {
      if (car.id !== zap.owner && Math.hypot(car.x - zap.x, car.y - zap.y) < 10) {
        spinOut(race, car, 1.4)
        zap.life = 0
      }
    }
  }
  race.zaps = race.zaps.filter(zap => zap.life > 0)
}

/** Items by place: the leaders get oil, those behind more nitro and zaps. */
function pickItem(race: Race, car: Car): Item {
  const place = placeOf(race, car.id)
  const roll = race.random.next()
  if (place === 1) return roll < 0.6 ? 'oil' : roll < 0.85 ? 'zap' : 'nitro'
  if (place >= race.cars.length - 1) return roll < 0.5 ? 'nitro' : roll < 0.85 ? 'zap' : 'oil'
  return ITEMS[Math.floor(roll * 3)]!
}

function lapCheck(race: Race, car: Car) {
  if (car.finished !== undefined) return
  const lap = Math.floor(car.progress / SAMPLES) + 1
  if (lap > car.lap && car.halfway) {
    if (car.lap >= 1) {
      if (car.id === PLAYER) {
        race.laps.push(race.clock - race.lapStart)
        race.lapStart = race.clock
        race.events.push({ kind: car.lap === LAPS ? 'finish' : 'lap', x: car.x, y: car.y, car: car.id })
      }
    }
    // The first crossing starts the first lap's clock.
    if (car.lap === 0 && car.id === PLAYER) race.lapStart = race.clock
    car.lap = lap
    car.halfway = false
    if (car.lap > LAPS) car.finished = race.clock
  }
}

// ---- A cup: four races, points for each place, the most points take the cup ----

export type CupRun = {
  cup: CupId
  /** The code the code cup's tracks are dealt from. */
  seed: string
  level: Level
  /** The player's model, then the rivals' in the order they line up for the first race. */
  models: number[]
  /** The race to drive next, from 0; [RACES] once the cup is over. */
  race: number
  /** Points so far, by car id (the player 0). */
  points: number[]
  /** Each race's finishing order, car ids best first. */
  results: number[][]
  /** The player's race times, for the score. */
  times: number[]
}

export function newCup(cup: CupId, level: Level, car: number, seed: string): CupRun {
  const random = new Random(cup === 'code' ? seed : cup, `laps:rivals:${level}`)
  const others = random.shuffle(CARS.map((_, i) => i).filter(i => i !== car))
  const models = [car, ...others.slice(0, BOTS[level].count)]
  return { cup, seed, level, models, race: 0, points: models.map(() => 0), results: [], times: [] }
}

/** The track of race [index] of [run]'s cup, its land and how bendy it is. */
export function cupTrack(run: Pick<CupRun, 'cup' | 'seed'>, index: number): { track: string; theme: ThemeId; wiggle: number } {
  if (run.cup === 'code') return { track: `${run.seed}:${index + 1}`, theme: CODE_THEMES[index % CODE_THEMES.length]!, wiggle: Math.min(3, index) }
  const cup = CUPS[run.cup]
  return { track: cup.tracks[index]!, theme: cup.theme, wiggle: cup.wiggle }
}

/** The car ids in the cup's order: most points first, a tie to the one who did better in the last race. */
export function cupStandings(run: CupRun): number[] {
  const last = run.results.at(-1) ?? []
  return run.models.map((_, id) => id).sort((a, b) => run.points[b]! - run.points[a]! || last.indexOf(a) - last.indexOf(b) || a - b)
}

/** The next race of [run]: on the first, the player starts last; after it, the cup's leader does. */
export function cupRace(run: CupRun): RaceSetup {
  const where = cupTrack(run, run.race)
  const grid = run.race === 0 ? [...run.models.map((_, id) => id).slice(1), PLAYER] : cupStandings(run).reverse()
  return { ...where, level: run.level, models: run.models, grid }
}

/** Writes a finished race into [run]: the points each car earned, by car id. */
export function addResult(run: CupRun, race: Race): number[] {
  const order = standings(race).map(car => car.id)
  const earned = run.models.map(() => 0)
  order.forEach((id, place) => (earned[id] = POINTS[place] ?? 0))
  earned.forEach((points, id) => (run.points[id]! += points))
  run.results.push(order)
  run.times.push(race.cars[PLAYER]!.finished ?? race.clock)
  run.race++
  return earned
}

export const cupOver = (run: CupRun) => run.race >= RACES
export const cupPlace = (run: CupRun) => cupStandings(run).indexOf(PLAYER) + 1

/** Points for a cup: its points, and a little for each quick race. */
export function cupScore(run: CupRun): number {
  return run.points[PLAYER]! * 250 + Math.round(run.times.reduce((sum, time) => sum + Math.max(0, 150 - time) * 5, 0))
}

// ---- Kept on the device: trophies, the car last driven, a cup half driven ----

export type Garage = {
  car: number
  /** The best place in each cup on each level, 1 to 3 for a trophy. */
  trophies: Partial<Record<CupId, Partial<Record<Level, number>>>>
  run?: CupRun
}
const GARAGE_KEY = 'playlog.laps.garage'

export function loadGarage(): Garage {
  try {
    const kept = JSON.parse(localStorage.getItem(GARAGE_KEY) ?? '{}') as Partial<Garage>
    return { car: typeof kept.car === 'number' && CARS[kept.car] ? kept.car : 0, trophies: kept.trophies ?? {}, run: kept.run }
  } catch {
    return { car: 0, trophies: {} }
  }
}

export function saveGarage(garage: Garage) {
  try {
    localStorage.setItem(GARAGE_KEY, JSON.stringify(garage))
  } catch {
    // Then it is not kept.
  }
}

/** A cup is open when it is the first or the code cup, or a trophy was won in the cup before it on any level. */
export function cupOpen(garage: Garage, cup: CupId): boolean {
  const index = CUP_IDS.indexOf(cup)
  if (cup === 'code' || index === 0) return true
  const before = garage.trophies[CUP_IDS[index - 1]!] ?? {}
  return Object.values(before).some(place => place !== undefined && place <= 3)
}

/** Writes [run]'s place into the trophies if it is a trophy and better than the one kept. */
export function award(garage: Garage, run: CupRun) {
  const place = cupPlace(run)
  if (place > 3) return
  const cup = (garage.trophies[run.cup] ??= {})
  if (!cup[run.level] || cup[run.level]! > place) cup[run.level] = place
}

// ---- The ghost of the best lap on a track, kept on the device ----

/** A lap as it was driven: where the car was every tenth of a second. */
export type Ghost = { time: number; path: number[] }
const GHOST_KEY = 'playlog.laps.ghosts'
const KEPT = 24

export function ghostOf(track: string): Ghost | undefined {
  try {
    const all = JSON.parse(localStorage.getItem(GHOST_KEY) ?? '{}') as Record<string, Ghost & { at: number }>
    return all[track]
  } catch {
    return undefined
  }
}

/** Keeps [ghost] for [track] if it is faster than the one kept; true if it was. */
export function offerGhost(track: string, ghost: Ghost): boolean {
  try {
    const all = JSON.parse(localStorage.getItem(GHOST_KEY) ?? '{}') as Record<string, Ghost & { at: number }>
    if (all[track] && all[track]!.time <= ghost.time) return false
    // Newest last: a time later than any kept, even within the same millisecond.
    all[track] = { ...ghost, at: Math.max(Date.now(), ...Object.values(all).map(each => each.at + 1)) }
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, KEPT)
    localStorage.setItem(GHOST_KEY, JSON.stringify(Object.fromEntries(keep)))
    return true
  } catch {
    return false
  }
}

/** Where the ghost is [seconds] into its lap: x, y and heading. */
export function ghostAt(ghost: Ghost, seconds: number): { x: number; y: number; heading: number } | undefined {
  const i = Math.floor(seconds * 10)
  if (i < 0 || (i + 1) * 3 > ghost.path.length) return undefined
  const k = seconds * 10 - i
  const a = i * 3
  const b = Math.min(ghost.path.length - 3, a + 3)
  return { x: ghost.path[a]! + (ghost.path[b]! - ghost.path[a]!) * k, y: ghost.path[a + 1]! + (ghost.path[b + 1]! - ghost.path[a + 1]!) * k, heading: ghost.path[a + 2]! }
}

export const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, '0')}`
