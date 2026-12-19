import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Mine Field: uncover every cell without a mine; a number tells how many of the eight around hold
 * one. The mines are laid after the first tap, never on it nor next to it, from the seed and that
 * cell, so a shared seed opened at the same cell is the same field.
 */
export type Rules = { cols: number; rows: number; mines: number }
/** Taller than wide, for a phone held upright. */
export const RULES: Record<Level, Rules> = {
  easy: { cols: 8, rows: 10, mines: 10 },
  medium: { cols: 10, rows: 14, mines: 24 },
  hard: { cols: 12, rows: 18, mines: 45 },
}

export type Field = { cols: number; rows: number; mines: boolean[]; counts: number[] }

export function neighbours(cols: number, rows: number, cell: number): number[] {
  const x = cell % cols
  const y = Math.floor(cell / cols)
  const result: number[] = []
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) result.push(ny * cols + nx)
    }
  }
  return result
}

/** The field for [seed], opened first at [first]: that cell and its neighbours are free. */
export function layField(rules: Rules, seed: string, level: Level, first: number): Field {
  const random = new Random(seed, `mines|${level}|${first}`)
  const total = rules.cols * rules.rows
  const keepFree = new Set([first, ...neighbours(rules.cols, rules.rows, first)])
  const candidates = random.shuffle([...Array(total).keys()].filter((cell) => !keepFree.has(cell)))
  const mines = new Array<boolean>(total).fill(false)
  for (const cell of candidates.slice(0, rules.mines)) mines[cell] = true
  const counts = mines.map((_, cell) => neighbours(rules.cols, rules.rows, cell).filter((other) => mines[other]).length)
  return { cols: rules.cols, rows: rules.rows, mines, counts }
}

/** The cells opened by opening [cell]: a zero opens its neighbours too, and theirs. */
export function flood(field: Field, open: readonly boolean[], flags: readonly boolean[], cell: number): number[] {
  const opened: number[] = []
  const seen = new Set<number>()
  const stack = [cell]
  while (stack.length) {
    const next = stack.pop()!
    if (seen.has(next) || open[next] || flags[next]) continue
    seen.add(next)
    opened.push(next)
    if (!field.mines[next] && field.counts[next] === 0) stack.push(...neighbours(field.cols, field.rows, next))
  }
  return opened
}

/** Whether every free cell is open. */
export const cleared = (field: Field, open: readonly boolean[]) => field.mines.every((mine, cell) => mine || open[cell])
