import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Bit Merge: blocks of bits on a grid slide all together; two of the same size that meet become one
 * of twice the size. The level sets the grid, how often a new block is twice the smallest, and the
 * size to reach.
 */
export type BitRules = { size: number; fourChance: number; target: number }

export const RULES: Record<Level, BitRules> = {
  easy: { size: 4, fourChance: 0.1, target: 1024 },
  medium: { size: 4, fourChance: 0.1, target: 2048 },
  hard: { size: 4, fourChance: 0.3, target: 2048 },
}

export type Tile = { id: number; value: number; row: number; col: number }
export type Direction = 'up' | 'down' | 'left' | 'right'

/** What a move did: the tiles after it, the tiles that slid into a merge and are gone, the points won. */
export type Move = { tiles: Tile[]; merged: Tile[]; gone: Tile[]; gained: number; moved: boolean }

/** The cells of line [index] in the order the tiles slide towards: the first is the edge they slide to. */
function line(index: number, size: number, direction: Direction): [number, number][] {
  const cells: [number, number][] = []
  for (let step = 0; step < size; step++) {
    const along = direction === 'right' || direction === 'down' ? size - 1 - step : step
    cells.push(direction === 'left' || direction === 'right' ? [index, along] : [along, index])
  }
  return cells
}

/** Slides [tiles] towards [direction]; each tile merges at most once a move, the one nearer the edge first. */
export function slide(tiles: readonly Tile[], size: number, direction: Direction, newId: () => number): Move {
  const at = new Map(tiles.map((tile) => [tile.row * size + tile.col, tile]))
  const result: Tile[] = []
  const merged: Tile[] = []
  const gone: Tile[] = []
  let gained = 0
  let moved = false
  for (let index = 0; index < size; index++) {
    const cells = line(index, size, direction)
    const placed: { tile: Tile; fresh: boolean }[] = []
    for (const [row, col] of cells) {
      const tile = at.get(row * size + col)
      if (!tile) continue
      const last = placed[placed.length - 1]
      if (last && !last.fresh && last.tile.value === tile.value) {
        const [mergeRow, mergeCol] = cells[placed.length - 1]!
        const joined = { id: newId(), value: tile.value * 2, row: mergeRow, col: mergeCol }
        gone.push({ ...last.tile }, { ...tile, row: mergeRow, col: mergeCol })
        placed[placed.length - 1] = { tile: joined, fresh: true }
        merged.push(joined)
        gained += joined.value
        moved = true
        continue
      }
      const [toRow, toCol] = cells[placed.length]!
      if (toRow !== row || toCol !== col) moved = true
      placed.push({ tile: { ...tile, row: toRow, col: toCol }, fresh: false })
    }
    result.push(...placed.map((entry) => entry.tile))
  }
  return { tiles: result, merged, gone, gained, moved }
}

/** Whether any move is left: an empty cell, or two neighbours of the same size. */
export function canMove(tiles: readonly Tile[], size: number): boolean {
  if (tiles.length < size * size) return true
  const at = new Map(tiles.map((tile) => [tile.row * size + tile.col, tile.value]))
  return tiles.some((tile) =>
    (tile.col + 1 < size && at.get(tile.row * size + tile.col + 1) === tile.value) ||
    (tile.row + 1 < size && at.get((tile.row + 1) * size + tile.col) === tile.value))
}

/** A new tile in an empty cell, drawn from the game's [random], so the same seed and moves bring the same tiles. */
export function spawn(tiles: readonly Tile[], rules: BitRules, random: Random, id: number): Tile | undefined {
  const taken = new Set(tiles.map((tile) => tile.row * rules.size + tile.col))
  const empty = [...Array(rules.size * rules.size).keys()].filter((cell) => !taken.has(cell))
  if (!empty.length) return undefined
  const cell = empty[random.int(empty.length)]!
  const value = random.next() < rules.fourChance ? 4 : 2
  return { id, value, row: Math.floor(cell / rules.size), col: cell % rules.size }
}

/** A tile's size as computers count it: 2 … 512, then 1K, 2K … 512K, 1M. */
export function label(value: number): string {
  if (value >= 1024 ** 2) return `${value / 1024 ** 2}M`
  if (value >= 1024) return `${value / 1024}K`
  return String(value)
}

/** What a tile shows below its size: its bits while they fit, its power of two beyond. */
export function caption(value: number): string {
  return value <= 256 ? value.toString(2) : `2^${Math.log2(value)}`
}

/** The game's random draws, for [seed] and [level]. */
export function randomFor(seed: string, level: Level): Random {
  return new Random(seed, `bits|${level}`)
}
