import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Four in a Row: two players drop chips into seven columns of six; four of one in a line, across,
 * down or diagonal, wins. A board is 42 cells, row 0 at the top: 0 empty, 1 or 2 a player's chip.
 */
export const COLS = 7
export const ROWS = 6

/** The computer: how many moves ahead it looks, and how often it plays a move at random instead. */
export const STRENGTH: Record<Level, { depth: number; blunder: number }> = {
  easy: { depth: 2, blunder: 0.35 },
  medium: { depth: 4, blunder: 0.08 },
  hard: { depth: 8, blunder: 0 },
}

export const emptyBoard = () => new Array<number>(COLS * ROWS).fill(0)

/** The row a chip dropped into [col] lands in, or -1 when the column is full. */
export function landing(board: readonly number[], col: number): number {
  for (let row = ROWS - 1; row >= 0; row--) if (!board[row * COLS + col]) return row
  return -1
}

export const openColumns = (board: readonly number[]) => [...Array(COLS).keys()].filter((col) => !board[col])

const LINES: number[][] = (() => {
  const lines: number[][] = []
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
        const cells = [0, 1, 2, 3].map((step) => [row + dr * step, col + dc * step] as const)
        if (cells.every(([r, c]) => r >= 0 && r < ROWS && c >= 0 && c < COLS)) lines.push(cells.map(([r, c]) => r * COLS + c))
      }
    }
  }
  return lines
})()

/** The four cells of a won line, and whose they are; undefined while nobody has four. */
export function winner(board: readonly number[]): { player: number; cells: number[] } | undefined {
  for (const line of LINES) {
    const first = board[line[0]!]
    if (first && line.every((cell) => board[cell] === first)) return { player: first, cells: line }
  }
  return undefined
}

export const full = (board: readonly number[]) => board.every((cell) => cell)

/** How good [board] looks for [player]: lines with chips of one side only count, the more the better; the middle column a little. */
function score(board: readonly number[], player: number): number {
  const rival = player === 1 ? 2 : 1
  let total = 0
  for (const line of LINES) {
    let mine = 0
    let theirs = 0
    for (const cell of line) {
      if (board[cell] === player) mine++
      else if (board[cell] === rival) theirs++
    }
    if (mine && !theirs) total += mine === 3 ? 50 : mine === 2 ? 5 : 1
    else if (theirs && !mine) total -= theirs === 3 ? 60 : theirs === 2 ? 5 : 1
  }
  for (let row = 0; row < ROWS; row++) {
    const middle = board[row * COLS + 3]
    if (middle === player) total += 3
    else if (middle === rival) total -= 3
  }
  return total
}

const ORDER = [3, 2, 4, 1, 5, 0, 6]
const WIN = 1_000_000

function search(board: number[], depth: number, alpha: number, beta: number, player: number): number {
  const rival = player === 1 ? 2 : 1
  const won = winner(board)
  if (won) return won.player === player ? WIN + depth : -WIN - depth
  if (full(board)) return 0
  if (!depth) return score(board, player)
  let best = -Infinity
  for (const col of ORDER) {
    const row = landing(board, col)
    if (row < 0) continue
    board[row * COLS + col] = player
    const value = -search(board, depth - 1, -beta, -alpha, rival)
    board[row * COLS + col] = 0
    if (value > best) best = value
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

/** The computer's column for [player] (1 or 2): the best it sees at its strength, among equals one by chance. */
export function computerMove(board: readonly number[], player: number, level: Level, random: Random): number {
  const columns = openColumns(board)
  const { depth, blunder } = STRENGTH[level]
  if (random.next() < blunder) return random.pick(columns)
  const work = [...board]
  const rival = player === 1 ? 2 : 1
  let best = -Infinity
  let choices: number[] = []
  for (const col of ORDER) {
    const row = landing(work, col)
    if (row < 0) continue
    work[row * COLS + col] = player
    const value = -search(work, depth - 1, -Infinity, Infinity, rival)
    work[row * COLS + col] = 0
    if (value > best) {
      best = value
      choices = [col]
    } else if (value === best) choices.push(col)
  }
  return random.pick(choices)
}
