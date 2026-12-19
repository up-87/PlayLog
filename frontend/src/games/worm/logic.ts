import type { Direction } from '../controls'
import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Data Worm: a worm of data crawls over a grid, eating packets and growing with each; it must not
 * bite itself (nor, from medium on, run into the edge or a firewall). A golden byte now and then is
 * worth more, if reached before it fades.
 */
export const SIZE = 20

export type Cell = { x: number; y: number }
export type Rules = { wraps: boolean; walls: number; speed: number; faster: number }

/** Steps a second at the start, and how many more each packet eaten adds, up to twice as fast. */
export const RULES: Record<Level, Rules> = {
  easy: { wraps: true, walls: 0, speed: 6, faster: 0.08 },
  medium: { wraps: false, walls: 0, speed: 8, faster: 0.12 },
  hard: { wraps: false, walls: 3, speed: 10, faster: 0.15 },
}

export const PACKET = 10
export const GOLD = 50
/** How many steps a golden byte stays. */
export const GOLD_STEPS = 40

const STEP: Record<Direction, Cell> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }
export const OPPOSITE: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left' }

export type Worm = {
  body: Cell[]
  heading: Direction
  walls: Cell[]
  food: Cell
  gold?: Cell & { left: number }
  score: number
  eaten: number
  dead: boolean
  /** Cells the worm still grows by. */
  growing: number
}

const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y
const key = (cell: Cell) => cell.y * SIZE + cell.x

/** A free cell, at random. */
function freeCell(worm: Pick<Worm, 'body' | 'walls'> & { food?: Cell; gold?: Cell }, random: Random): Cell {
  const taken = new Set([...worm.body, ...worm.walls, ...(worm.food ? [worm.food] : []), ...(worm.gold ? [worm.gold] : [])].map(key))
  const free: Cell[] = []
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!taken.has(y * SIZE + x)) free.push({ x, y })
  return random.pick(free)
}

/** Firewalls on hard: short bars, kept away from where the worm starts. */
function firewalls(count: number, random: Random): Cell[] {
  const walls: Cell[] = []
  for (let i = 0; i < count; i++) {
    const across = random.next() < 0.5
    const length = random.between(3, 5)
    const x = random.between(2, SIZE - 3 - (across ? length : 0))
    const y = random.between(2, SIZE - 3 - (across ? 0 : length))
    for (let n = 0; n < length; n++) {
      const cell = { x: x + (across ? n : 0), y: y + (across ? 0 : n) }
      if (Math.abs(cell.y - SIZE / 2) > 1 && !walls.some((wall) => same(wall, cell))) walls.push(cell)
    }
  }
  return walls
}

export function newWorm(level: Level, random: Random): Worm {
  const middle = SIZE / 2
  const body = [{ x: 6, y: middle }, { x: 5, y: middle }, { x: 4, y: middle }]
  const walls = firewalls(RULES[level].walls, random)
  const worm: Worm = { body, heading: 'right', walls, food: { x: 0, y: 0 }, score: 0, eaten: 0, dead: false, growing: 0 }
  worm.food = freeCell(worm, random)
  return worm
}

/** Steps a second now: faster with each packet eaten. */
export const speedOf = (worm: Worm, rules: Rules) => Math.min(rules.speed * 2, rules.speed + worm.eaten * rules.faster)

/** One step [heading]: the worm moves, eats, grows, or dies. */
export function step(worm: Worm, heading: Direction, rules: Rules, random: Random): Worm {
  if (worm.dead) return worm
  if (heading === OPPOSITE[worm.heading]) heading = worm.heading
  const move = STEP[heading]
  let head = { x: worm.body[0]!.x + move.x, y: worm.body[0]!.y + move.y }
  if (rules.wraps) head = { x: (head.x + SIZE) % SIZE, y: (head.y + SIZE) % SIZE }
  const outside = head.x < 0 || head.y < 0 || head.x >= SIZE || head.y >= SIZE
  // The tail moves away as the head moves in, unless the worm is growing.
  const keeps = worm.growing > 0 ? worm.body : worm.body.slice(0, -1)
  if (outside || keeps.some((cell) => same(cell, head)) || worm.walls.some((wall) => same(wall, head))) return { ...worm, heading, dead: true }
  const next: Worm = { ...worm, heading, body: [head, ...keeps], growing: Math.max(0, worm.growing - 1) }
  if (same(head, worm.food)) {
    next.score += PACKET
    next.eaten++
    next.growing += 1
    next.food = freeCell(next, random)
    // Every fifth packet, a golden byte, if there is none.
    if (next.eaten % 5 === 0 && !next.gold) next.gold = { ...freeCell(next, random), left: GOLD_STEPS }
  } else if (next.gold && same(head, next.gold)) {
    next.score += GOLD
    next.growing += 3
    next.gold = undefined
  }
  if (next.gold) next.gold = next.gold.left <= 1 ? undefined : { ...next.gold, left: next.gold.left - 1 }
  return next
}
