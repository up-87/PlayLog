import { Random } from '../random'
import type { Level } from '../registry'

/*
 * Horizon Run: a road seen from just behind the car, drawn as a ground plane line by line (in the
 * manner of the old mode 7 racers). The road steers itself through its bends; the player only moves
 * the car left and right, round cones, barrels, rocks and parked trucks, through orbs and boost
 * arrows. Everything is in road space: s how far along, u how far from the middle (the road is
 * two wide, from -1 to 1).
 */

export const STEP = 1 / 60
export const ROAD_HALF = 1
export const LANES = [-0.62, 0, 0.62] as const
export const CAR_HALF = 0.22
/** How fast the car moves sideways, in road widths a second. */
export const SIDE_SPEED = 2.8
export const EDGE = 1.75

export type ObstacleKind = 'cone' | 'barrel' | 'rock' | 'truck'
export type PickupKind = 'orb' | 'boost'
export type Thing = { s: number; u: number; kind: ObstacleKind | PickupKind; taken?: boolean }

export const HALF_WIDTH: Record<ObstacleKind | PickupKind, number> = { cone: 0.14, barrel: 0.2, rock: 0.26, truck: 0.3, orb: 0.16, boost: 0.25 }
export const isObstacle = (thing: Thing) => thing.kind === 'cone' || thing.kind === 'barrel' || thing.kind === 'rock' || thing.kind === 'truck'

export const RULES: Record<Level, { lives: number; start: number; top: number; growth: number; gap: number }> = {
  easy: { lives: 5, start: 20, top: 44, growth: 0.012, gap: 1.0 },
  medium: { lives: 3, start: 24, top: 54, growth: 0.016, gap: 0.85 },
  hard: { lives: 3, start: 28, top: 64, growth: 0.02, gap: 0.72 },
}

/** A stretch of road and how much it bends (per unit along: positive bends right). */
type Bend = { from: number; length: number; curve: number }

export type Run = {
  level: Level
  random: Random
  bends: Bend[]
  things: Thing[]
  /** How far ahead things have been laid. */
  laidTo: number
  s: number
  u: number
  speed: number
  lives: number
  orbs: number
  score: number
  boost: number
  /** Seconds the car cannot be hurt after a crash. */
  shield: number
  crash: number
  offRoad: boolean
  /** How far round the sky has turned with the bends, for the far hills. */
  heading: number
  time: number
  over: boolean
  events: { kind: string; u: number }[]
}

export function newRun(seed: string, level: Level): Run {
  const random = new Random(seed, `horizon:${level}`)
  const rules = RULES[level]
  const run: Run = {
    level, random, bends: [{ from: 0, length: 60, curve: 0 }], things: [], laidTo: 50,
    s: 0, u: 0, speed: rules.start, lives: rules.lives, orbs: 0, score: 0, boost: 0, shield: 0, crash: 0, offRoad: false, heading: 0, time: 0, over: false, events: [],
  }
  extend(run, 400)
  return run
}

/** Lays road and things up to [to]. */
function extend(run: Run, to: number) {
  const { random } = run
  while (run.bends.at(-1)!.from + run.bends.at(-1)!.length < to + 200) {
    const last = run.bends.at(-1)!
    const straight = random.next() < 0.3
    const strength = 0.004 + random.next() * 0.009 * Math.min(1, 0.5 + last.from / 3000)
    run.bends.push({ from: last.from + last.length, length: 50 + random.int(110), curve: straight ? 0 : (random.next() < 0.5 ? -1 : 1) * strength })
  }
  while (run.laidTo < to) {
    const rules = RULES[run.level]
    const speedThere = speedAt(rules, run.laidTo)
    // Rows far enough apart to cross two lanes between them, closer as the road gets faster.
    const gap = Math.max(speedThere * 0.62, (22 + random.int(14)) * rules.gap)
    run.laidTo += gap
    layRow(run, run.laidTo)
  }
}

function layRow(run: Run, s: number) {
  const { random, things } = run
  const roll = random.next()
  const lanes = random.shuffle([0, 1, 2])
  const obstacle = (): ObstacleKind => random.pick(['cone', 'cone', 'barrel', 'barrel', 'rock', 'truck'] as const)
  if (roll < 0.18) {
    // A line of orbs down one lane.
    const lane = LANES[lanes[0]!]
    for (let k = 0; k < 5; k++) things.push({ s: s + k * 2.5, u: lane, kind: 'orb' })
  } else if (roll < 0.26) {
    things.push({ s, u: LANES[lanes[0]!], kind: 'boost' })
    things.push({ s, u: LANES[lanes[1]!], kind: obstacle() })
  } else if (roll < 0.62) {
    // Two lanes shut: one way through, an orb in it now and then.
    things.push({ s, u: LANES[lanes[0]!], kind: obstacle() })
    things.push({ s, u: LANES[lanes[1]!], kind: obstacle() })
    if (random.next() < 0.4) things.push({ s, u: LANES[lanes[2]!], kind: 'orb' })
  } else {
    things.push({ s, u: LANES[lanes[0]!], kind: obstacle() })
    if (random.next() < 0.3) things.push({ s: s + 1, u: (random.next() - 0.5) * 0.3 + LANES[lanes[1]!], kind: 'cone' })
  }
}

const speedAt = (rules: (typeof RULES)[Level], s: number) => Math.min(rules.top, rules.start + s * rules.growth)

/** How much the road bends at [s], eased between stretches. */
export function curveAt(run: Pick<Run, 'bends'>, s: number): number {
  const bends = run.bends
  let i = bends.length - 1
  while (i > 0 && bends[i]!.from > s) i--
  const bend = bends[i]!
  const before = i > 0 ? bends[i - 1]!.curve : 0
  const ease = Math.min(1, Math.max(0, (s - bend.from) / 25))
  const t = ease * ease * (3 - 2 * ease)
  return before + (bend.curve - before) * t
}

/**
 * How far to the side the middle of the road is at [ahead] units in front of the car, seen from
 * the car (which always faces along the road): the bends between add up.
 */
export function sideOf(run: Pick<Run, 'bends' | 's'>, ahead: number, stepSize = 1): number {
  let slope = 0
  let side = 0
  for (let z = 0; z < ahead; z += stepSize) {
    const dz = Math.min(stepSize, ahead - z)
    slope += curveAt(run, run.s + z) * dz
    side += slope * dz
  }
  return side
}

export type Input = { steer: number }

export function step(run: Run, input: Input) {
  if (run.over) return
  const dt = STEP
  const rules = RULES[run.level]
  run.time += dt
  run.boost = Math.max(0, run.boost - dt)
  run.shield = Math.max(0, run.shield - dt)
  run.crash = Math.max(0, run.crash - dt)
  run.u = Math.max(-EDGE, Math.min(EDGE, run.u + input.steer * SIDE_SPEED * dt * (run.crash > 0 ? 0.3 : 1)))
  run.offRoad = Math.abs(run.u) > ROAD_HALF
  const target = speedAt(rules, run.s) * (run.offRoad ? 0.55 : 1) * (run.boost > 0 ? 1.45 : 1)
  run.speed += (target - run.speed) * Math.min(1, dt * (run.speed < target ? 0.9 : 2.5))
  const before = run.s
  run.s += run.speed * dt
  run.heading += curveAt(run, run.s) * run.speed * dt
  run.score = Math.floor(run.s) + run.orbs * 50
  extend(run, run.s + 300)

  for (const thing of run.things) {
    if (thing.taken || thing.s > run.s || thing.s <= before - 0.01) continue
    if (Math.abs(thing.u - run.u) >= HALF_WIDTH[thing.kind] + CAR_HALF) continue
    thing.taken = true
    if (thing.kind === 'orb') {
      run.orbs++
      run.events.push({ kind: 'orb', u: thing.u })
    } else if (thing.kind === 'boost') {
      run.boost = 2.2
      run.events.push({ kind: 'boost', u: thing.u })
    } else if (run.shield <= 0 && run.boost <= 0) {
      run.lives--
      run.speed *= 0.35
      run.shield = 1.8
      run.crash = 0.6
      run.events.push({ kind: 'crash', u: thing.u })
      if (run.lives <= 0) {
        run.over = true
        run.events.push({ kind: 'over', u: run.u })
      }
    } else run.events.push({ kind: 'smash', u: thing.u })
  }
  // Forget what is well behind.
  if (run.things.length > 400) run.things = run.things.filter(thing => thing.s > run.s - 20)
}

/** What lies ahead within [range], nearest first. */
export const ahead = (run: Run, range: number) => run.things.filter(thing => thing.s > run.s - 2 && thing.s < run.s + range).sort((a, b) => b.s - a.s)
