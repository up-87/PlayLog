import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Packet Crossing: a packet hops across a network, row by row, to the port at the top. Bus lanes
 * carry traffic that flattens it; data streams wash it away unless it rides a frame drifting along.
 * Each crossing is laid out anew from the seed, a little faster and fuller than the last.
 */
export const COLS = 13
/** The rows of a crossing: the start at the bottom (0), the lanes, the port at the top. */
export const ROWS = 14

export type LaneKind = 'safe' | 'road' | 'stream'
export type Lane = {
  kind: LaneKind
  /** Cells a second, the sign its direction. */
  speed: number
  /** Things on the lane: where each starts (cells, from the left) and how long it is. */
  things: { x: number; length: number; look: number }[]
  /** The lane's length before it repeats, wider than the screen so things come in from outside. */
  period: number
}

export const LIVES = 3
/** Seconds for a crossing. */
export const TIME = 40

export const SPEED: Record<Level, number> = { easy: 0.7, medium: 1, hard: 1.3 }

/** The lanes of crossing [stage] (from 0): groups of bus lanes and streams with safe rows between, more and faster as stages go on. */
export function layout(stage: number, level: Level, random: Random): Lane[] {
  const lanes: Lane[] = [{ kind: 'safe', speed: 0, things: [], period: COLS }]
  const pace = SPEED[level] * (1 + stage * 0.12)
  let kind: LaneKind = random.next() < 0.5 ? 'road' : 'stream'
  while (lanes.length < ROWS - 1) {
    const room = ROWS - 1 - lanes.length
    const group = Math.min(room, random.between(2, Math.min(5, 2 + Math.floor(stage / 2) + (level === 'hard' ? 1 : 0))))
    let direction = random.next() < 0.5 ? 1 : -1
    for (let n = 0; n < group; n++) {
      lanes.push(lane(kind, direction * pace * (0.9 + random.next() * 1.4), stage, level, random))
      direction = -direction
    }
    if (lanes.length < ROWS - 1) lanes.push({ kind: 'safe', speed: 0, things: [], period: COLS })
    kind = kind === 'road' ? 'stream' : 'road'
  }
  lanes.push({ kind: 'safe', speed: 0, things: [], period: COLS })
  return lanes
}

function lane(kind: LaneKind, speed: number, stage: number, level: Level, random: Random): Lane {
  const period = COLS + random.between(4, 9)
  const things: Lane['things'] = []
  // Traffic gets denser, frames shorter and fewer as the stages go on.
  const crowd = Math.min(0.55, 0.28 + stage * 0.03 + (level === 'hard' ? 0.08 : 0))
  let x = random.next() * 3
  while (x < period - 1) {
    const length = kind === 'road' ? random.between(1, 3) : Math.max(2, random.between(2, 5) - Math.floor(stage / 3))
    if (x + length > period) break
    things.push({ x, length, look: random.int(4) })
    const gap = kind === 'road' ? length / crowd - length : random.between(2, 4) + stage * 0.15
    x += length + Math.max(kind === 'road' ? 1.6 : 1.2, gap * (0.6 + random.next() * 0.8))
  }
  return { kind, speed, things, period }
}

/** Where [thing] is at [time] seconds, its left edge in cells, wrapped around the lane's period. */
export function placeOf(lane: Lane, thing: Lane['things'][number], time: number): number {
  const raw = thing.x + lane.speed * time
  return ((raw % lane.period) + lane.period) % lane.period - (lane.period - COLS) / 2
}

/** Whether a thing on [lane] covers the column at [x] (the packet's middle) at [time]. */
export function covered(lane: Lane, x: number, time: number, margin = 0): boolean {
  return lane.things.some((thing) => {
    const left = placeOf(lane, thing, time)
    // A thing wrapping around: it shows at both ends.
    return [left, left - lane.period, left + lane.period].some((at) => x + 0.5 > at + margin && x + 0.5 < at + thing.length - margin)
  })
}

/** What happens to a packet standing at [x] on [lane] at [time]: fine, or lost to traffic, to the stream, or carried off the screen. */
export function fate(lane: Lane, x: number, time: number): 'ok' | 'hit' | 'drowned' | 'off' {
  if (x < -0.45 || x > COLS - 0.55) return 'off'
  if (lane.kind === 'road') return covered(lane, x, time, 0.15) ? 'hit' : 'ok'
  if (lane.kind === 'stream') return covered(lane, x, time, -0.1) ? 'ok' : 'drowned'
  return 'ok'
}

export const STEP_POINTS = 10
export const CROSSING_POINTS = 200
