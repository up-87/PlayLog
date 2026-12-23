import { Random } from '../random'
import type { Level } from '../registry'

/*
 * Bumble Hop: a bumblebee flies on by itself; each tap lifts it a little and it sinks again. It has
 * to get through the gaps between bamboo stalks growing from above and below. One touch and it is
 * over, unless the switch for items is on: then bubbles in the gaps hold a shield, slow time, make
 * the bee tiny or count double for a while.
 */

export const STEP = 1 / 60
export const W = 320
export const H = 180
export const GROUND = 164
export const BEE_X = 88
export const BEE_R = 5
export const TINY_R = 3
export const STALK_W = 24
export const GRAVITY = 760
export const FLAP = -195
export const MAX_FALL = 300

export const RULES: Record<Level, { gap: number; speed: number; spacing: number; shift: number }> = {
  easy: { gap: 66, speed: 62, spacing: 132, shift: 40 },
  medium: { gap: 56, speed: 72, spacing: 122, shift: 50 },
  hard: { gap: 48, speed: 82, spacing: 114, shift: 56 },
}

export type ItemKind = 'shield' | 'slow' | 'tiny' | 'double'
export const ITEM_KINDS: readonly ItemKind[] = ['shield', 'slow', 'tiny', 'double']
/** How long each lasts, in seconds (the shield until it is used). */
export const LASTS: Record<Exclude<ItemKind, 'shield'>, number> = { slow: 5, tiny: 6, double: 8 }

export type Stalk = { x: number; gapY: number; passed: boolean }
export type Item = { x: number; y: number; kind: ItemKind; taken: boolean }
export type Phase = 'ready' | 'flying' | 'over'

export type Flight = {
  level: Level
  items: boolean
  random: Random
  itemRandom: Random
  phase: Phase
  y: number
  vy: number
  /** How far the world has moved by. */
  dist: number
  stalks: Stalk[]
  things: Item[]
  score: number
  passed: number
  shield: boolean
  slow: number
  tiny: number
  double: number
  /** Seconds the bee can go through stalks, after its shield broke. */
  safe: number
  time: number
  events: { kind: string; x: number; y: number }[]
}

export function newFlight(seed: string, level: Level, items: boolean): Flight {
  const flight: Flight = {
    level, items, random: new Random(seed, `bumble:${level}`), itemRandom: new Random(seed, `bumble:items:${level}`),
    phase: 'ready', y: H / 2 - 10, vy: 0, dist: 0, stalks: [], things: [], score: 0, passed: 0,
    shield: false, slow: 0, tiny: 0, double: 0, safe: 0, time: 0, events: [],
  }
  grow(flight)
  return flight
}

/** Stalks far enough ahead: the gaps wander, never further from one to the next than can be flown. */
function grow(flight: Flight) {
  const rules = RULES[flight.level]
  const top = 14 + rules.gap / 2
  const bottom = GROUND - 14 - rules.gap / 2
  while ((flight.stalks.at(-1)?.x ?? 0) < flight.dist + W + 60) {
    const last = flight.stalks.at(-1)
    const x = last ? last.x + rules.spacing : W + 40
    const from = last?.gapY ?? (top + bottom) / 2
    const gapY = Math.round(Math.max(top, Math.min(bottom, from + (flight.random.next() * 2 - 1) * rules.shift)))
    flight.stalks.push({ x, gapY, passed: false })
    // Items from their own draw, so the stalks are the same with them or without.
    const roll = flight.itemRandom.next()
    const kind = ITEM_KINDS[Math.floor(flight.itemRandom.next() * ITEM_KINDS.length)]!
    if (flight.items && last && roll < 0.22) flight.things.push({ x: x + STALK_W / 2, y: gapY, kind, taken: false })
  }
  if (flight.stalks.length > 12) flight.stalks.splice(0, flight.stalks.length - 12)
  if (flight.things.length > 12) flight.things = flight.things.filter(item => item.x > flight.dist - 40)
}

export const radius = (flight: Flight) => (flight.tiny > 0 ? TINY_R : BEE_R)
export const speedOf = (flight: Flight) => RULES[flight.level].speed * (1 + Math.min(0.3, flight.passed * 0.006))

/** Whether the bee at its place touches [stalk]: a circle against the stalk above the gap and the one below. */
export function touches(flight: Flight, stalk: Stalk): boolean {
  const r = radius(flight) - 0.5
  const left = stalk.x - flight.dist
  const gap = RULES[flight.level].gap / 2
  const dx = Math.max(left - BEE_X, 0, BEE_X - (left + STALK_W))
  if (dx >= r) return false
  const above = Math.max(0, flight.y - (stalk.gapY - gap))
  const below = Math.max(0, stalk.gapY + gap - flight.y)
  return dx * dx + above * above < r * r || dx * dx + below * below < r * r
}

export function flap(flight: Flight) {
  if ((flight.phase as Phase) === 'over') return
  if (flight.phase === 'ready') flight.phase = 'flying'
  flight.vy = FLAP
  flight.events.push({ kind: 'flap', x: BEE_X, y: flight.y })
}

function crash(flight: Flight, ground: boolean) {
  if (flight.safe > 0) return
  if (flight.shield) {
    flight.shield = false
    flight.safe = 1.2
    if (ground) flight.vy = FLAP
    flight.events.push({ kind: 'shield', x: BEE_X, y: flight.y })
    return
  }
  flight.phase = 'over'
  flight.events.push({ kind: 'over', x: BEE_X, y: flight.y })
}

export function step(flight: Flight) {
  const real = STEP
  flight.time += real
  if (flight.phase === 'ready') {
    flight.y = H / 2 - 10 + Math.sin(flight.time * 4) * 4
    return
  }
  if (flight.phase === 'over') {
    // Down it tumbles.
    if (flight.y < GROUND - BEE_R) {
      flight.vy = Math.min(MAX_FALL, flight.vy + GRAVITY * real)
      flight.y = Math.min(GROUND - BEE_R, flight.y + flight.vy * real)
    }
    return
  }
  flight.slow = Math.max(0, flight.slow - real)
  flight.tiny = Math.max(0, flight.tiny - real)
  flight.double = Math.max(0, flight.double - real)
  flight.safe = Math.max(0, flight.safe - real)
  const dt = real * (flight.slow > 0 ? 0.6 : 1)
  flight.vy = Math.min(MAX_FALL, flight.vy + GRAVITY * dt)
  flight.y += flight.vy * dt
  flight.dist += speedOf(flight) * dt
  const r = radius(flight)
  if (flight.y < r) {
    flight.y = r
    flight.vy = Math.max(0, flight.vy)
  }
  if (flight.y > GROUND - r) {
    flight.y = GROUND - r
    crash(flight, true)
    if ((flight.phase as Phase) === 'over') return
  }
  for (const stalk of flight.stalks) {
    if (touches(flight, stalk)) {
      crash(flight, false)
      if ((flight.phase as Phase) === 'over') return
    }
    if (!stalk.passed && stalk.x + STALK_W - flight.dist < BEE_X - r) {
      stalk.passed = true
      flight.passed++
      flight.score += flight.double > 0 ? 2 : 1
      flight.events.push({ kind: 'pass', x: BEE_X, y: flight.y })
    }
  }
  for (const item of flight.things) {
    if (item.taken || Math.hypot(item.x - flight.dist - BEE_X, item.y - flight.y) > r + 7) continue
    item.taken = true
    if (item.kind === 'shield') flight.shield = true
    else flight[item.kind] = LASTS[item.kind]
    flight.events.push({ kind: `item:${item.kind}`, x: BEE_X, y: flight.y })
  }
  grow(flight)
}
