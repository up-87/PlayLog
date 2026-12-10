import { Random } from '../random'
import type { Level } from '../registry'

/** 81 cells, row by row; 0 is empty. */
export type Grid = number[]

/** How many numbers a level leaves given; fewer cannot always be removed while the solution stays unique. */
export const CLUES: Record<Level, number> = { easy: 40, medium: 32, hard: 26 }

const box = (cell: number) => Math.floor(Math.floor(cell / 9) / 3) * 3 + Math.floor((cell % 9) / 3)

/** The cells that share a row, a column or a box with [cell]. */
export const PEERS: readonly number[][] = Array.from({ length: 81 }, (_, cell) =>
  Array.from({ length: 81 }, (_, other) => other).filter(other => other !== cell
    && (Math.floor(other / 9) === Math.floor(cell / 9) || other % 9 === cell % 9 || box(other) === box(cell))))

function candidates(grid: Grid, cell: number): number[] {
  const used = new Set(PEERS[cell]!.map(peer => grid[peer]))
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(value => !used.has(value))
}

/** The empty cell with the fewest candidates, and those; undefined when the grid is full. */
function mostConstrained(grid: Grid): { cell: number; values: number[] } | undefined {
  let best: { cell: number; values: number[] } | undefined
  for (let cell = 0; cell < 81; cell++) {
    if (grid[cell]) continue
    const values = candidates(grid, cell)
    if (!best || values.length < best.values.length) best = { cell, values }
    if (values.length <= 1) break
  }
  return best
}

/** Fills [grid] in place with a solution, trying values in [order]'s order; false when there is none. */
function fill(grid: Grid, order: (values: number[]) => number[]): boolean {
  const next = mostConstrained(grid)
  if (!next) return true
  for (const value of order(next.values)) {
    grid[next.cell] = value
    if (fill(grid, order)) return true
  }
  grid[next.cell] = 0
  return false
}

/** How many solutions [grid] has, counting no further than [limit]. */
export function countSolutions(grid: Grid, limit = 2): number {
  const work = [...grid]
  let found = 0
  const search = (): void => {
    const next = mostConstrained(work)
    if (!next) {
      found++
      return
    }
    for (const value of next.values) {
      work[next.cell] = value
      search()
      if (found >= limit) break
    }
    work[next.cell] = 0
  }
  search()
  return found
}

/** A puzzle and its only solution, dealt by [seed] and [level]. */
export function dealSudoku(seed: string, level: Level): { puzzle: Grid; solution: Grid } {
  const random = new Random(seed, `sudoku|${level}`)
  const solution: Grid = Array(81).fill(0)
  fill(solution, values => random.shuffle(values))
  const puzzle = [...solution]
  let given = 81
  // Cells are emptied in a random order, each in pairs mirrored through the centre, as long as the solution stays unique.
  for (const cell of random.shuffle([...Array(41).keys()])) {
    if (given <= CLUES[level]) break
    const mirror = 80 - cell
    const kept = [puzzle[cell]!, puzzle[mirror]!]
    puzzle[cell] = 0
    puzzle[mirror] = 0
    if (countSolutions(puzzle) === 1) {
      given -= cell === mirror ? 1 : 2
    } else {
      puzzle[cell] = kept[0]!
      puzzle[mirror] = kept[1]!
    }
  }
  return { puzzle, solution }
}

/** The cells whose value a peer holds as well. */
export function conflicts(grid: Grid): Set<number> {
  const found = new Set<number>()
  grid.forEach((value, cell) => {
    if (value && PEERS[cell]!.some(peer => grid[peer] === value)) found.add(cell)
  })
  return found
}
