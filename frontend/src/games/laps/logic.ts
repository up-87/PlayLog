import { Random } from '../random'
import type { Level } from '../registry'

/*
 * Lap Rush: little cars seen from above race three laps round a track dealt from the seed. The
 * player's car (yellow) against bots; boost pads, item boxes (nitro, oil, zap), drifting for a
 * boost, grass that slows. Everything here is pure: the page steps it 60 times a second.
 */

export const STEP = 1 / 60
export const WORLD_W = 1280
export const WORLD_H = 960
export const ROAD = 52
export const LAPS = 3
export const SAMPLES = 480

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

export type Car = {
  id: number
  x: number
  y: number
  heading: number
  /** The way it moves, which lags behind the heading in a drift. */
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
  spin: number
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

export type Race = {
  level: Level
  seed: string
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

export const SPEED = { road: 165, grass: 70, boost: 95, accel: 210, brake: 420, reverse: -45, turn: 2.7, grip: 11, driftGrip: 2.4 }
export const PLAYER = 0

// ---- The track: a closed loop round the middle, its radius wandering, smoothed ----

function catmull(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const t2 = t * t
  const t3 = t2 * t
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) }
}

export function makeTrack(random: Random): Track {
  const count = 9 + random.int(4)
  const cx = WORLD_W / 2
  const cy = WORLD_H / 2
  const control: Point[] = []
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (random.next() - 0.5) * 0.25
    const r = 0.5 + random.next() * 0.42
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

// ---- A race ----

export function newRace(seed: string, level: Level): Race {
  const random = new Random(seed, `laps:${level}`)
  const track = makeTrack(new Random(seed, 'laps:track'))
  const { count, skill } = BOTS[level]
  const cars: Car[] = []
  // The grid: two by two behind the line, the player at the back.
  const order = Array.from({ length: count + 1 }, (_, i) => i)
  for (let slot = 0; slot <= count; slot++) {
    const id = order[slot === count ? 0 : slot + 1]!
    const back = 6 + Math.floor(slot / 2) * 6
    const at = (SAMPLES - back) % SAMPLES
    const p = beside(track, at, slot % 2 ? 12 : -12)
    const d = track.dirs[at]!
    const heading = Math.atan2(d.y, d.x)
    cars.push({
      id, x: p.x, y: p.y, heading, course: heading, speed: 0, at, progress: at - SAMPLES, lap: 0, halfway: true, offRoad: false,
      boost: 0, spin: 0, drift: 0, drifting: false, driftDir: 0, itemWait: 0,
      bot: id === PLAYER ? undefined : { skill: skill * (0.97 + random.next() * 0.05), lane: (random.next() - 0.5) * 22, think: random.next() * 2 },
    })
  }
  cars.sort((a, b) => a.id - b.id)
  const boxes = track.boxes.map(box => ({ ...box, ...beside(track, box.at, box.offset), back: 0 }))
  return { level, seed, track, cars, oils: [], zaps: [], boxes, phase: 'countdown', time: 0, clock: 0, laps: [], lapStart: 0, random, events: [] }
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
  if (race.phase === 'race' || race.phase === 'done') race.clock += dt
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
  if (car.spin > 0) {
    car.spin -= dt
    car.heading += 11 * dt
    car.speed *= Math.pow(0.15, dt)
    input = { steer: 0, brake: false, drift: false, use: false }
  }
  car.boost = Math.max(0, car.boost - dt)
  const top = (car.offRoad ? SPEED.grass : SPEED.road) * (car.bot?.skill ?? 1) * rubber(race, car) + (car.boost > 0 ? SPEED.boost : 0)
  if (input.brake && !input.drift) car.speed = Math.max(SPEED.reverse, car.speed - SPEED.brake * dt)
  else if (car.speed < top) car.speed = Math.min(top, car.speed + SPEED.accel * (car.boost > 0 ? 2 : 1) * dt)
  else car.speed = Math.max(top, car.speed - (car.offRoad ? 260 : 120) * dt)

  // Drifting: held with a turn at speed; the longer, the bigger the boost when let go.
  // Begun on the road; it goes on over the grass while held, but only the road builds the boost.
  const canDrift = input.drift && Math.abs(input.steer) > 0.2 && car.speed > (car.drifting ? 60 : 95) && car.spin <= 0 && (car.drifting || !car.offRoad)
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
    } else if (!car.offRoad) car.drift += dt
  }
  const turning = Math.min(1, Math.abs(car.speed) / 70) * Math.sign(car.speed || 1)
  const steer = car.drifting ? car.driftDir * (0.75 + 0.55 * Math.abs(input.steer)) : input.steer
  car.heading += steer * SPEED.turn * turning * (car.drifting ? 1.25 : 1) * dt
  const grip = car.drifting ? SPEED.driftGrip : SPEED.grip
  car.course += angleDiff(car.course, car.heading) * Math.min(1, grip * dt)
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
    if (Math.abs(car.x - p.x) < 16 && Math.abs(car.y - p.y) < 16 && car.boost < 0.5) give(race, car, 0.8, 'pad')
  }
  if (input.use && car.item && car.spin <= 0) useItem(race, car)
}

function give(race: Race, car: Car, seconds: number, kind: string) {
  car.boost = Math.max(car.boost, seconds)
  if (car.speed < SPEED.road) car.speed = SPEED.road
  race.events.push({ kind, x: car.x, y: car.y, car: car.id })
}

/** Bots far ahead ease off a little, those far behind push a little: the race stays close. */
function rubber(race: Race, car: Car): number {
  if (!car.bot) return 1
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
  // Slow for sharp bends ahead.
  const a = track.dirs[car.at]!
  const b = track.dirs[wrap(car.at + look * 2)]!
  const bendAhead = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y))
  const brake = (Math.abs(off) > 0.9 && car.speed > 60) || (bendAhead > 1.25 && car.speed > 130)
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
      const push = (11 - d) / 2
      a.x -= (dx / d) * push
      a.y -= (dy / d) * push
      b.x += (dx / d) * push
      b.y += (dy / d) * push
      a.speed *= 0.97
      b.speed *= 0.97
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

function spinOut(race: Race, car: Car, seconds: number) {
  if (car.spin > 0) return
  car.spin = seconds
  car.drifting = false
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
        spinOut(race, car, 0.9)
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
        spinOut(race, car, 1.2)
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

/** Points for a race: a place, and the time it took. */
export function scoreOf(race: Race): number {
  const place = placeOf(race, PLAYER)
  const time = race.cars[PLAYER]!.finished ?? race.clock
  return Math.max(0, (race.cars.length + 1 - place) * 1000 + Math.round(Math.max(0, 240 - time) * 10))
}

// ---- The ghost of the best lap on a track, kept on the device ----

/** A lap as it was driven: where the car was every tenth of a second. */
export type Ghost = { time: number; path: number[] }
const GHOST_KEY = 'playlog.laps.ghosts'
const KEPT = 6

export function ghostOf(seed: string): Ghost | undefined {
  try {
    const all = JSON.parse(localStorage.getItem(GHOST_KEY) ?? '{}') as Record<string, Ghost & { at: number }>
    return all[seed]
  } catch {
    return undefined
  }
}

/** Keeps [ghost] for the track of [seed] if it is faster than the one kept; true if it was. */
export function offerGhost(seed: string, ghost: Ghost): boolean {
  try {
    const all = JSON.parse(localStorage.getItem(GHOST_KEY) ?? '{}') as Record<string, Ghost & { at: number }>
    if (all[seed] && all[seed]!.time <= ghost.time) return false
    // Newest last: a time later than any kept, even within the same millisecond.
    all[seed] = { ...ghost, at: Math.max(Date.now(), ...Object.values(all).map(each => each.at + 1)) }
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
