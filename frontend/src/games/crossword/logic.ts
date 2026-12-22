import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Crosswords: a grid laid from the clues of the reader's language, dealt from the seed. Words are
 * placed across and down, each new one crossing those there; no two run side by side, so every
 * line of white cells is a word with a clue. The level sets the grid's size and how many words.
 */
export type Entry = { answer: string; clue: string }
export type Direction = 'across' | 'down'
export type Word = Entry & { row: number; col: number; direction: Direction; number: number }
export type Puzzle = { rows: number; cols: number; words: Word[]; /** Each cell's letter, or '' where it is black. */ grid: string[][] }

export const SIZE: Record<Level, { size: number; words: number }> = {
  easy: { size: 9, words: 13 },
  medium: { size: 12, words: 24 },
  hard: { size: 15, words: 36 },
}

export function parseClues(text: string): Entry[] {
  const seen = new Set<string>()
  return text.split('\n').flatMap(line => {
    const [answer, clue] = line.split('|')
    const word = answer?.trim().toUpperCase()
    if (!word || !clue || !/^[A-Z]+$/.test(word) || seen.has(word)) return []
    seen.add(word)
    return [{ answer: word, clue: clue.trim() }]
  })
}

type Placed = Entry & { row: number; col: number; direction: Direction }

/** Lays out up to [target] words of [entries] on a [size] × [size] board; deals the same from the same random. */
export function generate(entries: readonly Entry[], level: Level, random: Random): Puzzle {
  const { size, words: target } = SIZE[level]
  let best: Placed[] = []
  // A few tries, keeping the fullest grid; more for a big one, which fills less readily.
  const attempts = size >= 15 ? 16 : 10
  for (let attempt = 0; attempt < attempts && best.length < target; attempt++) {
    const pool = random.shuffle(entries.filter(entry => entry.answer.length >= 3 && entry.answer.length <= size))
    const placed = layOut(pool, size, target, random)
    if (placed.length > best.length) best = placed
  }
  return finish(best)
}

function layOut(pool: readonly Entry[], size: number, target: number, random: Random): Placed[] {
  const board: string[][] = Array.from({ length: size }, () => new Array<string>(size).fill(''))
  const placed: Placed[] = []
  const used = new Set<string>()
  const put = (entry: Entry, row: number, col: number, direction: Direction) => {
    for (let n = 0; n < entry.answer.length; n++) {
      const r = direction === 'down' ? row + n : row
      const c = direction === 'across' ? col + n : col
      board[r]![c] = entry.answer[n]!
    }
    placed.push({ ...entry, row, col, direction })
    used.add(entry.answer)
  }
  // The first word across the middle, as long as fits well.
  const first = pool.find(entry => entry.answer.length >= Math.min(6, size - 2)) ?? pool[0]
  if (!first) return placed
  put(first, Math.floor(size / 2), Math.floor((size - first.answer.length) / 2), 'across')
  for (let round = 0; round < 3 && placed.length < target; round++) {
    for (const entry of pool) {
      if (placed.length >= target) break
      if (used.has(entry.answer)) continue
      const options: { row: number; col: number; direction: Direction; crossings: number }[] = []
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          for (const direction of ['across', 'down'] as const) {
            const crossings = fits(board, entry.answer, row, col, direction)
            if (crossings > 0) options.push({ row, col, direction, crossings })
          }
        }
      }
      if (!options.length) continue
      const most = Math.max(...options.map(option => option.crossings))
      const chosen = random.pick(options.filter(option => option.crossings === most))
      put(entry, chosen.row, chosen.col, chosen.direction)
    }
  }
  return placed
}

/** How many letters [word] would share placed here, or 0 if it may not go here (it must cross at least once). */
function fits(board: string[][], word: string, row: number, col: number, direction: Direction): number {
  const size = board.length
  const dr = direction === 'down' ? 1 : 0
  const dc = direction === 'across' ? 1 : 0
  const endRow = row + dr * (word.length - 1)
  const endCol = col + dc * (word.length - 1)
  if (endRow >= size || endCol >= size) return 0
  const at = (r: number, c: number) => (r < 0 || c < 0 || r >= size || c >= size ? '' : board[r]![c]!)
  // Nothing right before or after the word on its line.
  if (at(row - dr, col - dc) || at(endRow + dr, endCol + dc)) return 0
  let crossings = 0
  for (let n = 0; n < word.length; n++) {
    const r = row + dr * n
    const c = col + dc * n
    const here = at(r, c)
    if (here) {
      if (here !== word[n]) return 0
      // Two letters there in a row would be a word on this line already, swallowed into this one.
      if (n > 0 && at(r - dr, c - dc)) return 0
      crossings++
      continue
    }
    // A new letter may not touch another at its sides, or two words would run alongside.
    if (at(r + dc, c + dr) || at(r - dc, c - dr)) return 0
  }
  return crossings === word.length ? 0 : crossings
}

/** Crops the board to the words, numbers them as crosswords do, row by row. */
function finish(placed: readonly Placed[]): Puzzle {
  if (!placed.length) return { rows: 0, cols: 0, words: [], grid: [] }
  const top = Math.min(...placed.map(word => word.row))
  const left = Math.min(...placed.map(word => word.col))
  const bottom = Math.max(...placed.map(word => word.row + (word.direction === 'down' ? word.answer.length - 1 : 0)))
  const right = Math.max(...placed.map(word => word.col + (word.direction === 'across' ? word.answer.length - 1 : 0)))
  const rows = bottom - top + 1
  const cols = right - left + 1
  const grid = Array.from({ length: rows }, () => new Array<string>(cols).fill(''))
  const shifted = placed.map(word => ({ ...word, row: word.row - top, col: word.col - left }))
  for (const word of shifted) {
    for (let n = 0; n < word.answer.length; n++) {
      grid[word.row + (word.direction === 'down' ? n : 0)]![word.col + (word.direction === 'across' ? n : 0)] = word.answer[n]!
    }
  }
  const starts = [...new Set(shifted.map(word => word.row * cols + word.col))].sort((a, b) => a - b)
  const words = shifted
    .map(word => ({ ...word, number: starts.indexOf(word.row * cols + word.col) + 1 }))
    .sort((a, b) => a.number - b.number || (a.direction === 'across' ? -1 : 1))
  return { rows, cols, words, grid }
}

/** The cells of [word], in order. */
export const cellsOf = (word: Word) => Array.from({ length: word.answer.length }, (_, n) => ({ row: word.row + (word.direction === 'down' ? n : 0), col: word.col + (word.direction === 'across' ? n : 0) }))

/** The word through a cell in [direction], if any. */
export const wordAt = (puzzle: Puzzle, row: number, col: number, direction: Direction) => puzzle.words.find(word => word.direction === direction && cellsOf(word).some(cell => cell.row === row && cell.col === col))

/** The clues of each language, loaded when first needed. */
export const CLUE_FILES: Record<string, () => Promise<{ default: string }>> = {
  en: () => import('./clues.en'),
  de: () => import('./clues.de'),
}
