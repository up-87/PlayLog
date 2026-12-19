import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Reversi: discs that are one colour on each side. A disc placed so that it shuts a line of the
 * other's discs between itself and one of its own turns them all over; a move must turn at least
 * one. Who cannot move passes; when neither can, the most discs win. Cells hold 0, 1 or 2.
 */
export const SIZE = 8
const DIRECTIONS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const

export function startBoard(): number[] {
  const board = new Array<number>(SIZE * SIZE).fill(0)
  board[27] = 2
  board[28] = 1
  board[35] = 1
  board[36] = 2
  return board
}

const rival = (player: number) => (player === 1 ? 2 : 1)

/** The discs placing at [cell] would turn. */
export function flips(board: readonly number[], player: number, cell: number): number[] {
  if (board[cell]) return []
  const row = Math.floor(cell / SIZE)
  const col = cell % SIZE
  const turned: number[] = []
  for (const [dr, dc] of DIRECTIONS) {
    const line: number[] = []
    let r = row + dr
    let c = col + dc
    while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r * SIZE + c] === rival(player)) {
      line.push(r * SIZE + c)
      r += dr
      c += dc
    }
    if (line.length && r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r * SIZE + c] === player) turned.push(...line)
  }
  return turned
}

export function legalMoves(board: readonly number[], player: number): number[] {
  const moves: number[] = []
  for (let cell = 0; cell < SIZE * SIZE; cell++) if (!board[cell] && flips(board, player, cell).length) moves.push(cell)
  return moves
}

export function play(board: readonly number[], player: number, cell: number): number[] {
  const next = [...board]
  for (const each of flips(board, player, cell)) next[each] = player
  next[cell] = player
  return next
}

export const count = (board: readonly number[], player: number) => board.filter((cell) => cell === player).length

/** Whose move follows [player]'s: the other's, or again [player]'s when the other must pass; none when the game is over. */
export function nextPlayer(board: readonly number[], player: number): number | undefined {
  if (legalMoves(board, rival(player)).length) return rival(player)
  if (legalMoves(board, player).length) return player
  return undefined
}

/** The winner by discs, 0 for a draw. */
export function winner(board: readonly number[]): number {
  const one = count(board, 1)
  const two = count(board, 2)
  return one === two ? 0 : one > two ? 1 : 2
}

/** What each cell is worth to hold: corners most, the cells next to them least. */
const WEIGHTS = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5,
  5, -2, 1, 0, 0, 1, -2, 5,
  10, -2, 1, 1, 1, 1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
]

function evaluate(board: readonly number[], player: number): number {
  const empty = board.filter((cell) => !cell).length
  if (empty === 0) return (count(board, player) - count(board, rival(player))) * 1000
  let score = 0
  for (let cell = 0; cell < board.length; cell++) {
    if (board[cell] === player) score += WEIGHTS[cell]!
    else if (board[cell]) score -= WEIGHTS[cell]!
  }
  const mobility = legalMoves(board, player).length - legalMoves(board, rival(player)).length
  return score + mobility * 5 + (empty < 12 ? (count(board, player) - count(board, rival(player))) * 4 : 0)
}

function search(board: readonly number[], player: number, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(board, player)
  if (depth === 0) return evaluate(board, player)
  if (!moves.length) {
    if (!legalMoves(board, rival(player)).length) return (count(board, player) - count(board, rival(player))) * 1000
    return -search(board, rival(player), depth - 1, -beta, -alpha)
  }
  let best = -Infinity
  for (const move of moves) {
    const value = -search(play(board, player, move), rival(player), depth - 1, -beta, -alpha)
    if (value > best) best = value
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

/** The computer's move: on easy mostly at random, on medium by the worth of cells, on hard looking five moves ahead. */
export function computerMove(board: readonly number[], player: number, level: Level, random: Random): number {
  const moves = legalMoves(board, player)
  if (moves.length <= 1) return moves[0] ?? -1
  if (level === 'easy') return random.next() < 0.6 ? random.pick(moves) : moves.reduce((best, move) => (flips(board, player, move).length > flips(board, player, best).length ? move : best))
  const depth = level === 'medium' ? 1 : 5
  let best = -Infinity
  let choices: number[] = []
  for (const move of random.shuffle(moves)) {
    const value = -search(play(board, player, move), rival(player), depth - 1, -Infinity, Infinity)
    if (value > best) {
      best = value
      choices = [move]
    } else if (value === best) choices.push(move)
  }
  return random.pick(choices)
}
