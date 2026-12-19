import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Cable Link: every tile holds a piece of cable; turn the tiles until each computer is wired to
 * the server in the middle, with no loose end. The network is a tree drawn from the seed, then
 * every tile is turned at random.
 */
export const SIZES: Record<Level, number> = { easy: 5, medium: 7, hard: 9 }

/** A tile's ends as bits: up 1, right 2, down 4, left 8. */
export const UP = 1
export const RIGHT = 2
export const DOWN = 4
export const LEFT = 8
const SIDES = [UP, RIGHT, DOWN, LEFT] as const
const OPPOSITE: Record<number, number> = { [UP]: DOWN, [RIGHT]: LEFT, [DOWN]: UP, [LEFT]: RIGHT }

/** [ends] turned a quarter clockwise, [times] times. */
export function rotate(ends: number, times = 1): number {
  let result = ends
  for (let n = 0; n < ((times % 4) + 4) % 4; n++) result = ((result << 1) | (result >> 3)) & 15
  return result
}

export type Puzzle = { size: number; server: number; solution: number[]; turns: number[] }

function neighbour(size: number, cell: number, side: number): number {
  const x = cell % size
  const y = Math.floor(cell / size)
  if (side === UP) return y > 0 ? cell - size : -1
  if (side === DOWN) return y < size - 1 ? cell + size : -1
  if (side === LEFT) return x > 0 ? cell - 1 : -1
  return x < size - 1 ? cell + 1 : -1
}

/**
 * The puzzle of [seed]: a random tree from the middle, grown by picking a random edge out of what is
 * wired so far (which branches more than a walk does), no tile with all four ends; then each tile
 * turned at random, at least one wrong.
 */
export function makePuzzle(seed: string, level: Level): Puzzle {
  const random = new Random(seed, `pipes|${level}`)
  const size = SIZES[level]
  const server = Math.floor((size * size) / 2)
  const solution = new Array<number>(size * size).fill(0)
  const wired = new Set([server])
  const edges: [number, number][] = SIDES.map((side) => [server, side])
  while (wired.size < size * size && edges.length) {
    const index = random.int(edges.length)
    const [cell, side] = edges.splice(index, 1)[0]!
    const next = neighbour(size, cell, side)
    if (next < 0 || wired.has(next)) continue
    // Three ends at most, so no tile is a cross that turns into itself.
    if (bitCount(solution[cell]!) >= 3) continue
    solution[cell]! |= side
    solution[next]! |= OPPOSITE[side]!
    wired.add(next)
    for (const out of SIDES) edges.push([next, out])
  }
  // Rarely a corner is left unwired when its only neighbours are full: wire it to any neighbour then.
  for (let cell = 0; cell < solution.length; cell++) {
    if (solution[cell]) continue
    const side = SIDES.find((each) => neighbour(size, cell, each) >= 0)!
    solution[cell] = side
    solution[neighbour(size, cell, side)]! |= OPPOSITE[side]!
  }
  const turns = solution.map((ends) => {
    const symmetric = rotate(ends, 2) === ends
    return random.int(symmetric ? 2 : 4)
  })
  if (turns.every((turn, cell) => rotate(solution[cell]!, turn) === solution[cell])) turns[random.int(turns.length)] = 1
  // A straight piece's half turn is the same piece: make sure one tile is really off.
  if (solved(size, server, solution.map((ends, cell) => rotate(ends, turns[cell]!)))) turns[server] = (turns[server]! + 1) % 4
  return { size, server, solution, turns }
}

export const bitCount = (ends: number) => ((ends & 1) + ((ends >> 1) & 1) + ((ends >> 2) & 1) + ((ends >> 3) & 1))

/** The tiles wired to the server as the tiles stand: ends that meet ends. */
export function connected(size: number, server: number, tiles: readonly number[]): Set<number> {
  const reached = new Set([server])
  const stack = [server]
  while (stack.length) {
    const cell = stack.pop()!
    for (const side of SIDES) {
      if (!(tiles[cell]! & side)) continue
      const next = neighbour(size, cell, side)
      if (next < 0 || reached.has(next) || !(tiles[next]! & OPPOSITE[side]!)) continue
      reached.add(next)
      stack.push(next)
    }
  }
  return reached
}

/** Whether every tile is wired and no end hangs loose. */
export function solved(size: number, server: number, tiles: readonly number[]): boolean {
  if (connected(size, server, tiles).size !== tiles.length) return false
  return tiles.every((ends, cell) => SIDES.every((side) => {
    if (!(ends & side)) return true
    const next = neighbour(size, cell, side)
    return next >= 0 && !!(tiles[next]! & OPPOSITE[side]!)
  }))
}
