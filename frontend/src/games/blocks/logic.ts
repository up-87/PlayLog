import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Block Drop: shapes of four blocks fall into a well ten wide; a full row clears. Seven shapes come
 * in bags of seven, each bag shuffled from the seed, so the same seed drops the same shapes.
 */
export const WIDTH = 10
export const HEIGHT = 20
/** Rows above the well where a shape appears. */
export const HIDDEN = 2

export const SHAPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const
export type Shape = (typeof SHAPES)[number]

/** Each shape's cells in its first turn, on a grid of 4 (I) or 3; turning goes clockwise. */
const CELLS: Record<Shape, [number, number][]> = {
  I: [[0, 1], [1, 1], [2, 1], [3, 1]],
  O: [[1, 0], [2, 0], [1, 1], [2, 1]],
  T: [[1, 0], [0, 1], [1, 1], [2, 1]],
  S: [[1, 0], [2, 0], [0, 1], [1, 1]],
  Z: [[0, 0], [1, 0], [1, 1], [2, 1]],
  J: [[0, 0], [0, 1], [1, 1], [2, 1]],
  L: [[2, 0], [0, 1], [1, 1], [2, 1]],
}
const BOX: Record<Shape, number> = { I: 4, O: 4, T: 3, S: 3, Z: 3, J: 3, L: 3 }

export type Piece = { shape: Shape; turn: number; x: number; y: number }

/** The cells [piece] covers, as [x, y] in the well (y counted from the top of the hidden rows). */
export function cellsOf(piece: Piece): [number, number][] {
  const size = BOX[piece.shape]
  return CELLS[piece.shape].map(([cx, cy]) => {
    let [x, y] = [cx, cy]
    for (let n = 0; n < ((piece.turn % 4) + 4) % 4; n++) [x, y] = [size - 1 - y, x]
    return [piece.x + x, piece.y + y]
  })
}

/** The well: rows top to bottom, each cell empty (null) or the shape that left it. */
export type Well = (Shape | 'G' | null)[][]

export const emptyWell = (): Well => Array.from({ length: HEIGHT + HIDDEN }, () => new Array(WIDTH).fill(null))

export function fits(well: Well, piece: Piece): boolean {
  return cellsOf(piece).every(([x, y]) => x >= 0 && x < WIDTH && y < HEIGHT + HIDDEN && (y < 0 || well[y]![x] === null))
}

export function spawn(shape: Shape): Piece {
  return { shape, turn: 0, x: shape === 'O' ? 3 : 3, y: shape === 'I' ? 0 : 0 }
}

/** Turning by [by] (1 clockwise, -1 back): tried in place, then a step aside or up, as a wall allows. */
export function turned(well: Well, piece: Piece, by: 1 | -1): Piece | undefined {
  if (piece.shape === 'O') return piece
  const turn = (piece.turn + by + 4) % 4
  const kicks = piece.shape === 'I' ? [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]] : [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1]]
  for (const [dx, dy] of kicks) {
    const next = { ...piece, turn, x: piece.x + dx!, y: piece.y + dy! }
    if (fits(well, next)) return next
  }
  return undefined
}

/** Where [piece] lands if dropped. */
export function dropped(well: Well, piece: Piece): Piece {
  let at = piece
  while (fits(well, { ...at, y: at.y + 1 })) at = { ...at, y: at.y + 1 }
  return at
}

/** [piece] laid into [well], full rows cleared: the new well and the rows cleared. */
export function lock(well: Well, piece: Piece): { well: Well; cleared: number[]; topOut: boolean } {
  const next = well.map((row) => [...row])
  let topOut = true
  for (const [x, y] of cellsOf(piece)) {
    if (y >= 0) next[y]![x] = piece.shape
    if (y >= HIDDEN) topOut = false
  }
  const cleared = next.flatMap((row, y) => (row.every(Boolean) ? [y] : []))
  const kept = next.filter((_, y) => !cleared.includes(y))
  while (kept.length < HEIGHT + HIDDEN) kept.unshift(new Array(WIDTH).fill(null))
  return { well: kept, cleared, topOut }
}

/** Points for rows cleared at once, times the speed level. */
export const LINE_POINTS = [0, 100, 300, 500, 800]

export type Rules = { startLevel: number; garbage: number }
export const RULES: Record<Level, Rules> = {
  easy: { startLevel: 1, garbage: 0 },
  medium: { startLevel: 3, garbage: 0 },
  hard: { startLevel: 6, garbage: 5 },
}

/** How long a row of falling takes at speed [level], in ms: from 800 down to 60. */
export const fallMs = (level: number) => Math.max(60, Math.round(800 * Math.pow(0.82, level - 1)))

/** The shapes to come: bags of all seven, shuffled. */
export class Bag {
  private queue: Shape[] = []
  private random: Random
  constructor(random: Random) {
    this.random = random
  }
  next(): Shape {
    if (this.queue.length < 7) this.queue.push(...this.random.shuffle(SHAPES))
    return this.queue.shift()!
  }
  peek(count: number): Shape[] {
    while (this.queue.length < count) this.queue.push(...this.random.shuffle(SHAPES))
    return this.queue.slice(0, count)
  }
}

/** Rows of grey rubble at the bottom on hard, each with one gap. */
export function withGarbage(well: Well, rows: number, random: Random): Well {
  const next = well.map((row) => [...row])
  for (let n = 0; n < rows; n++) {
    const gap = random.int(WIDTH)
    next[HEIGHT + HIDDEN - 1 - n] = Array.from({ length: WIDTH }, (_, x) => (x === gap ? null : 'G'))
  }
  return next
}
