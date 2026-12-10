import { Random } from '../random'
import type { Level } from '../registry'
import { BISHOP, inCheck, KING, KNIGHT, legalMoves, PAWN, play, QUEEN, ROOK, type Move, type Position } from './logic'

/**
 * The computer: an alpha-beta search over the moves, captures followed to the end, a position
 * valued by its material and where the pieces stand. The level sets how deep it looks, how long it
 * may take, and how much chance blurs its judgement.
 */
export const STRENGTH: Record<Level, { depth: number; millis: number; noise: number }> = {
  easy: { depth: 1, millis: 300, noise: 180 },
  medium: { depth: 2, millis: 900, noise: 25 },
  hard: { depth: 4, millis: 2500, noise: 0 },
}

const VALUE = [0, 100, 320, 330, 500, 900, 0]

// Where each piece stands well, for White from a8 (index 0) to h1; Black's read mirrored.
const TABLES: Record<number, number[]> = {
  [PAWN]: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [KNIGHT]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [BISHOP]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [ROOK]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [QUEEN]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [KING]: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
}

/** The position's worth for the side to move. */
export function evaluate(position: Position): number {
  let score = 0
  position.board.forEach((piece, square) => {
    if (!piece) return
    const kind = Math.abs(piece)
    const value = VALUE[kind]! + TABLES[kind]![piece > 0 ? square : square ^ 56]!
    score += piece > 0 ? value : -value
  })
  return score * position.turn
}

const MATE = 100_000

/** Likely good moves first: captures of much by little, promotions. */
function ordered(position: Position, moves: Move[]): Move[] {
  const rank = (move: Move) => {
    const taken = Math.abs(position.board[move.to]!)
    return (taken ? 10 * VALUE[taken]! - VALUE[Math.abs(position.board[move.from]!)]! : 0) + (move.promotion ? VALUE[move.promotion]! : 0)
  }
  return moves.map((move) => [rank(move), move] as const).sort((a, b) => b[0] - a[0]).map(([, move]) => move)
}

class OutOfTime extends Error {}

function quiesce(position: Position, alpha: number, beta: number, deadline: number, depth = 0): number {
  const standing = evaluate(position)
  if (standing >= beta) return beta
  if (standing > alpha) alpha = standing
  if (depth > 6) return alpha
  const captures = legalMoves(position).filter((move) => position.board[move.to] || move.promotion)
  for (const move of ordered(position, captures)) {
    const value = -quiesce(play(position, move), -beta, -alpha, deadline, depth + 1)
    if (value >= beta) return beta
    if (value > alpha) alpha = value
  }
  return alpha
}

function search(position: Position, depth: number, alpha: number, beta: number, deadline: number, ply: number): number {
  if (performance.now() > deadline) throw new OutOfTime()
  const moves = legalMoves(position)
  if (!moves.length) return inCheck(position) ? -MATE + ply : 0
  if (position.quiet >= 100) return 0
  if (depth <= 0) return quiesce(position, alpha, beta, deadline)
  for (const move of ordered(position, moves)) {
    const value = -search(play(position, move), depth - 1, -beta, -alpha, deadline, ply + 1)
    if (value >= beta) return beta
    if (value > alpha) alpha = value
  }
  return alpha
}

/**
 * The computer's move: searched one level deeper at a time while there is time, the last finished
 * depth's best kept; at the weaker levels with chance added to each move's worth.
 */
export function computerMove(position: Position, level: Level, seed: string): Move {
  const { depth, millis, noise } = STRENGTH[level]
  const random = new Random(seed, `chess|${position.board.join('')}`)
  const deadline = performance.now() + millis
  const moves = ordered(position, legalMoves(position))
  let best = moves[0]!
  for (let current = 1; current <= depth; current++) {
    try {
      let bestValue = -Infinity
      let bestMove = best
      // The best of the last depth first, for the cuts it allows.
      for (const move of [best, ...moves.filter((m) => m !== best)]) {
        const value = -search(play(position, move), current - 1, -Infinity, -bestValue + noise, deadline, 1) + (noise ? (random.next() - 0.5) * 2 * noise : 0)
        if (value > bestValue) {
          bestValue = value
          bestMove = move
        }
      }
      best = bestMove
    } catch (error) {
      if (error instanceof OutOfTime) break
      throw error
    }
  }
  return best
}
