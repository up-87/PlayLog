import { CodeReader, CodeWriter } from '../codes'
import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Packet Jam: blocks on a 6 × 6 board slide along their length only. The packet, the first block,
 * lies across the exit's row and has to leave through the exit on the right.
 */
export const SIZE = 6
export const EXIT_ROW = 2

export type Block = { id: number; row: number; col: number; length: number; across: boolean }

/** How many moves the shortest way out takes, by level; the generator keeps the first puzzle in range. */
export const MOVES: Record<Level, { min: number; max: number; blocks: [number, number] }> = {
  easy: { min: 3, max: 6, blocks: [6, 8] },
  medium: { min: 7, max: 11, blocks: [9, 11] },
  hard: { min: 12, max: 60, blocks: [11, 13] },
}

function cells(block: Block): number[] {
  return [...Array(block.length).keys()].map((step) =>
    block.across ? block.row * SIZE + block.col + step : (block.row + step) * SIZE + block.col)
}

/** The board's cells, each holding the id of the block on it or -1. */
export function occupancy(blocks: readonly Block[]): Int8Array {
  const board = new Int8Array(SIZE * SIZE).fill(-1)
  for (const block of blocks) for (const cell of cells(block)) board[cell] = block.id
  return board
}

/** How far [block] can slide back (negative) and forth (positive) on [board]. */
export function reach(block: Block, board: Int8Array): [number, number] {
  const free = (row: number, col: number) => row >= 0 && col >= 0 && row < SIZE && col < SIZE && board[row * SIZE + col] === -1
  let back = 0
  let forth = 0
  if (block.across) {
    while (free(block.row, block.col - back - 1)) back++
    while (free(block.row, block.col + block.length + forth)) forth++
  } else {
    while (free(block.row - back - 1, block.col)) back++
    while (free(block.row + block.length + forth, block.col)) forth++
  }
  return [back ? -back : 0, forth]
}

export function shift(blocks: readonly Block[], id: number, by: number): Block[] {
  return blocks.map((block) => block.id !== id ? block : block.across ? { ...block, col: block.col + by } : { ...block, row: block.row + by })
}

/** Whether the packet's way to the exit is clear: then it slides out. */
export function free(blocks: readonly Block[]): boolean {
  const packet = blocks[0]!
  const board = occupancy(blocks)
  return packet.col + packet.length + reach(packet, board)[1] === SIZE
}

/**
 * The fewest moves out, a move being one block slid any distance and the last the packet's own to
 * the exit: the positions after each move, the start first; undefined when there is no way
 * out within [limit] positions. A position is kept as one character per block, its row or column.
 */
export function solve(start: readonly Block[], limit = 80_000): Block[][] | undefined {
  const count = start.length
  const lines = start.map((block) => block.across ? block.row : block.col)
  const lengths = start.map((block) => block.length)
  const across = start.map((block) => block.across)
  const encode = (positions: number[]) => String.fromCharCode(...positions)
  const first = start.map((block) => block.across ? block.col : block.row)
  const parents = new Map<string, string>([[encode(first), '']])
  const board = new Int8Array(SIZE * SIZE)
  let frontier = [encode(first)]
  while (frontier.length) {
    const next: string[] = []
    for (const state of frontier) {
      board.fill(-1)
      for (let id = 0; id < count; id++) {
        const at = state.charCodeAt(id)
        for (let step = 0; step < lengths[id]!; step++) {
          board[across[id] ? lines[id]! * SIZE + at + step : (at + step) * SIZE + lines[id]!] = id
        }
      }
      if (state.charCodeAt(0) === SIZE - start[0]!.length) {
        const path: Block[][] = []
        for (let at = state; at; at = parents.get(at)!) {
          path.unshift(start.map((block, id) => block.across ? { ...block, col: at.charCodeAt(id) } : { ...block, row: at.charCodeAt(id) }))
        }
        return path
      }
      for (let id = 0; id < count; id++) {
        const at = state.charCodeAt(id)
        const cell = (position: number) => across[id] ? lines[id]! * SIZE + position : position * SIZE + lines[id]!
        for (const direction of [-1, 1]) {
          for (let to = at + direction; ; to += direction) {
            const edge = direction < 0 ? to : to + lengths[id]! - 1
            if (edge < 0 || edge >= SIZE || board[cell(edge)] !== -1) break
            const moved = state.slice(0, id) + String.fromCharCode(to) + state.slice(id + 1)
            if (parents.has(moved)) continue
            parents.set(moved, state)
            next.push(moved)
          }
        }
      }
      if (parents.size > limit) return undefined
    }
    frontier = next
  }
  return undefined
}

/** The moves of the shortest way out: one per position after the start. */
export const movesOf = (path: readonly unknown[]) => path.length - 1

/** Whether the packet is at the exit: then it leaves, and the puzzle is solved. */
export const out = (blocks: readonly Block[]) => blocks[0]!.col === SIZE - blocks[0]!.length

function deal(random: Random, count: number): Block[] {
  const packetCol = 0
  const blocks: Block[] = [{ id: 0, row: EXIT_ROW, col: packetCol, length: 2, across: true }]
  let board = occupancy(blocks)
  for (let tries = 0; blocks.length < count && tries < 200; tries++) {
    const across = random.next() < 0.5
    const length = random.next() < 0.3 ? 3 : 2
    const row = random.int(across ? SIZE : SIZE - length + 1)
    const col = random.int(across ? SIZE - length + 1 : SIZE)
    if (across && row === EXIT_ROW) continue
    const block = { id: blocks.length, row, col, length, across }
    if (cells(block).some((cell) => board[cell] !== -1)) continue
    blocks.push(block)
    board = occupancy(blocks)
  }
  return blocks
}

/** The kinds of block a cell can start, in the order a code numbers them; the packet's row has no blocks across. */
const SHAPES = [undefined, { across: true, length: 2 }, { across: true, length: 3 }, { across: false, length: 2 }, { across: false, length: 3 }] as const

/** What may start at [row], [col] on [board]: the indexes of [SHAPES] that fit. */
function startsAt(board: Int8Array, row: number, col: number): number[] {
  return SHAPES.flatMap((shape, index) => {
    if (!shape) return [index]
    for (let step = 1; step < shape.length; step++) {
      const r = shape.across ? row : row + step
      const c = shape.across ? col + step : col
      if (r >= SIZE || c >= SIZE || board[r * SIZE + c] !== -1) return []
    }
    return shape.across && row === EXIT_ROW ? [] : [index]
  })
}

/**
 * A board laid in the editor as a code (see [CodeWriter]): cell by cell, for each one free, what
 * starts there. The packet is always at the left of its row.
 */
export function layoutCode(blocks: readonly Block[]): string {
  const writer = new CodeWriter()
  const board = occupancy([blocks[0]!])
  for (let cell = 0; cell < SIZE * SIZE; cell++) {
    if (board[cell] !== -1) continue
    const row = Math.floor(cell / SIZE)
    const col = cell % SIZE
    const options = startsAt(board, row, col)
    const block = blocks.find((b) => b.id !== 0 && b.row === row && b.col === col)
    const shape = block ? SHAPES.findIndex((s) => s?.across === block.across && s.length === block.length) : 0
    writer.write(options.indexOf(shape), options.length)
    if (block) for (const at of cells(block)) board[at] = block.id
  }
  return writer.code()
}

/** The board of a code from the editor, or undefined for any other seed. */
export function layoutOf(seed: string): Block[] | undefined {
  const reader = CodeReader.of(seed)
  if (!reader) return undefined
  const blocks: Block[] = [{ id: 0, row: EXIT_ROW, col: 0, length: 2, across: true }]
  const board = occupancy(blocks)
  for (let cell = 0; cell < SIZE * SIZE; cell++) {
    if (board[cell] !== -1) continue
    const row = Math.floor(cell / SIZE)
    const col = cell % SIZE
    const options = startsAt(board, row, col)
    const shape = SHAPES[options[reader.read(options.length)]!]
    if (!shape) continue
    const block = { id: blocks.length, row, col, length: shape.length, across: shape.across }
    blocks.push(block)
    for (const at of cells(block)) board[at] = block.id
  }
  return reader.done ? blocks : undefined
}

/** The puzzle for [seed] and [level], with its shortest solution's length; a code from the editor gives its own board. */
export function puzzle(seed: string, level: Level): { blocks: Block[]; best: number } {
  const own = layoutOf(seed)
  if (own) {
    const path = solve(own)
    return { blocks: own, best: path ? movesOf(path) : 0 }
  }
  const random = new Random(seed, `jam|${level}`)
  const wanted = MOVES[level]
  let fallback: { blocks: Block[]; best: number } | undefined
  for (let attempt = 0; attempt < 400; attempt++) {
    const blocks = deal(random, random.between(...wanted.blocks))
    if (free(blocks)) continue
    const path = solve(blocks)
    if (!path) continue
    const best = movesOf(path)
    if (best >= wanted.min && best <= wanted.max) return { blocks, best }
    if (!fallback || Math.abs(best - wanted.min) < Math.abs(fallback.best - wanted.min)) fallback = { blocks, best }
  }
  return fallback!
}
