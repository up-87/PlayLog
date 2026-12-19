import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Pixel Logic: a hidden picture of pixels, and for each row and column the runs of filled pixels in
 * order. Every picture is drawn from the seed and kept only if it can be solved by logic alone, line
 * by line, without guessing, so it has one answer.
 */
export const SIZES: Record<Level, number> = { easy: 5, medium: 10, hard: 12 }

/** The runs of filled cells in [line], e.g. [1, 1, 0, 1, 1, 1] → [2, 3]; an empty line → []. */
export function runs(line: readonly boolean[]): number[] {
  const result: number[] = []
  let run = 0
  for (const cell of line) {
    if (cell) run++
    else if (run) {
      result.push(run)
      run = 0
    }
  }
  if (run) result.push(run)
  return result
}

export type Clues = { rows: number[][]; cols: number[][] }

export function cluesOf(picture: readonly boolean[], size: number): Clues {
  const rows = Array.from({ length: size }, (_, y) => runs(picture.slice(y * size, y * size + size)))
  const cols = Array.from({ length: size }, (_, x) => runs(Array.from({ length: size }, (_, y) => picture[y * size + x]!)))
  return { rows, cols }
}

/** A cell as known while solving: unknown, empty or filled. */
type Known = -1 | 0 | 1

/**
 * What can be told of one line with [clues] from what is known of it: each cell filled in every way
 * the runs fit, empty in every way, or still open; undefined when the runs do not fit at all.
 */
export function solveLine(clues: readonly number[], known: readonly Known[]): Known[] | undefined {
  const n = known.length
  const k = clues.length
  const blockFits = (start: number, length: number) => {
    if (start + length > n) return false
    for (let i = start; i < start + length; i++) if (known[i] === 0) return false
    return start + length === n || known[start + length] !== 1
  }
  // prefix[i][j]: the first i cells can hold the first j runs, each run followed by its gap.
  const prefix = Array.from({ length: n + 2 }, () => new Array<boolean>(k + 1).fill(false))
  prefix[0]![0] = true
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      if (!prefix[i]![j]) continue
      if (i < n && known[i] !== 1) prefix[i + 1]![j] = true
      if (j < k && blockFits(i, clues[j]!)) {
        const end = i + clues[j]!
        prefix[Math.min(n, end + 1)]![j + 1] = true
      }
    }
  }
  // suffix[i][j]: the cells from i on can hold the runs from j on.
  const suffix = Array.from({ length: n + 2 }, () => new Array<boolean>(k + 1).fill(false))
  suffix[n]![k] = true
  suffix[n + 1]![k] = true
  for (let i = n - 1; i >= 0; i--) {
    for (let j = k; j >= 0; j--) {
      let ok = known[i] !== 1 && suffix[i + 1]![j]!
      if (!ok && j < k && blockFits(i, clues[j]!)) ok = suffix[Math.min(n, i + clues[j]! + 1)]![j + 1]!
      suffix[i]![j] = ok
    }
  }
  if (!suffix[0]![0]) return undefined
  const canEmpty = new Array<boolean>(n).fill(false)
  const canFill = new Array<boolean>(n).fill(false)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= k; j++) {
      if (prefix[i]![j] && known[i] !== 1 && suffix[i + 1]![j]) canEmpty[i] = true
      if (j < k && prefix[i]![j] && blockFits(i, clues[j]!) && suffix[Math.min(n, i + clues[j]! + 1)]![j + 1]) {
        for (let c = i; c < i + clues[j]!; c++) canFill[c] = true
        if (i + clues[j]! < n) canEmpty[i + clues[j]!] = true
      }
    }
  }
  return known.map((_, i) => (canFill[i] && !canEmpty[i] ? 1 : canEmpty[i] && !canFill[i] ? 0 : -1))
}

/** Whether [clues] can be solved line by line alone, to the end. */
export function solvable(clues: Clues, size: number): boolean {
  const grid: Known[] = new Array(size * size).fill(-1)
  let changed = true
  while (changed) {
    changed = false
    for (let y = 0; y < size; y++) {
      const line = grid.slice(y * size, y * size + size)
      const result = solveLine(clues.rows[y]!, line)
      if (!result) return false
      result.forEach((value, x) => {
        if (value !== -1 && grid[y * size + x] === -1) {
          grid[y * size + x] = value
          changed = true
        }
      })
    }
    for (let x = 0; x < size; x++) {
      const line = Array.from({ length: size }, (_, y) => grid[y * size + x]!)
      const result = solveLine(clues.cols[x]!, line)
      if (!result) return false
      result.forEach((value, y) => {
        if (value !== -1 && grid[y * size + x] === -1) {
          grid[y * size + x] = value
          changed = true
        }
      })
    }
  }
  return grid.every((value) => value !== -1)
}

/** A picture: random pixels, smoothed into blobs, until one solves by logic. */
export function makePicture(seed: string, level: Level): { size: number; picture: boolean[]; clues: Clues } {
  const random = new Random(seed, `nonogram|${level}`)
  const size = SIZES[level]
  for (let attempt = 0; ; attempt++) {
    const density = 0.55 + Math.min(0.2, attempt * 0.004)
    let picture = Array.from({ length: size * size }, () => random.next() < density)
    // One round of smoothing: a cell follows most of its neighbours, so pictures have shapes.
    picture = picture.map((filled, cell) => {
      const x = cell % size
      const y = Math.floor(cell / size)
      let around = 0
      let count = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
        count++
        if (picture[ny * size + nx]) around++
      }
      return around * 2 > count ? true : around * 2 < count ? false : filled
    })
    if (!picture.some(Boolean)) continue
    const clues = cluesOf(picture, size)
    if (solvable(clues, size)) return { size, picture, clues }
  }
}

/** Whether the cells filled so far give every row's and column's runs. */
export function matches(filled: readonly boolean[], clues: Clues, size: number): boolean {
  const mine = cluesOf(filled, size)
  return mine.rows.every((row, y) => row.join() === clues.rows[y]!.join()) && mine.cols.every((col, x) => col.join() === clues.cols[x]!.join())
}
