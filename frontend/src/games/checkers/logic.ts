import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Checkers on 8 × 8, the dark squares only: men step diagonally forward and jump forward over a
 * piece of the other's onto the free square behind, as many jumps in a row as they can; jumping is
 * a must. A man reaching the far row is crowned king and moves and jumps both ways. Who cannot move
 * loses; 40 moves in a row without a jump are a draw.
 *
 * The board: 64 cells, 0 empty, 1 and 2 a man of player 1 (at the bottom, moving up) or 2, 3 and 4
 * their kings. Player 1 moves first.
 */
export const SIZE = 8
export type Move = { from: number; path: number[]; captures: number[] }

export function startBoard(): number[] {
  const board = new Array<number>(64).fill(0)
  for (let cell = 0; cell < 64; cell++) {
    const row = Math.floor(cell / SIZE)
    if ((row + (cell % SIZE)) % 2 === 1) {
      if (row < 3) board[cell] = 2
      else if (row > 4) board[cell] = 1
    }
  }
  return board
}

export const ownerOf = (piece: number) => (piece === 0 ? 0 : piece % 2 === 1 ? 1 : 2)
export const isKing = (piece: number) => piece > 2
const rival = (player: number) => (player === 1 ? 2 : 1)

function directions(piece: number): [number, number][] {
  if (isKing(piece)) return [[-1, -1], [-1, 1], [1, -1], [1, 1]]
  return ownerOf(piece) === 1 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]]
}

const at = (row: number, col: number) => (row >= 0 && row < SIZE && col >= 0 && col < SIZE ? row * SIZE + col : -1)

/** Every jump sequence from [from], each as long as it can go; a man crowned stops there. */
function jumps(board: number[], from: number, piece: number, taken: number[]): Move[] {
  const row = Math.floor(from / SIZE)
  const col = from % SIZE
  const result: Move[] = []
  for (const [dr, dc] of directions(piece)) {
    const over = at(row + dr, col + dc)
    const land = at(row + 2 * dr, col + 2 * dc)
    if (over < 0 || land < 0 || board[land] !== 0 || ownerOf(board[over]!) !== rival(ownerOf(piece)) || taken.includes(over)) continue
    const crowned = !isKing(piece) && (Math.floor(land / SIZE) === 0 || Math.floor(land / SIZE) === SIZE - 1)
    const further = crowned ? [] : jumps(board, land, piece, [...taken, over])
    if (further.length) for (const rest of further) result.push({ from, path: [land, ...rest.path], captures: [over, ...rest.captures] })
    else result.push({ from, path: [land], captures: [over] })
  }
  return result
}

export function legalMoves(board: readonly number[], player: number): Move[] {
  const work = [...board]
  const captures: Move[] = []
  const steps: Move[] = []
  for (let cell = 0; cell < 64; cell++) {
    const piece = board[cell]!
    if (ownerOf(piece) !== player) continue
    // The piece leaves its square while it jumps, so it may jump back over where it stood.
    work[cell] = 0
    captures.push(...jumps(work, cell, piece, []))
    work[cell] = piece
    if (captures.length) continue
    const row = Math.floor(cell / SIZE)
    const col = cell % SIZE
    for (const [dr, dc] of directions(piece)) {
      const to = at(row + dr, col + dc)
      if (to >= 0 && board[to] === 0) steps.push({ from: cell, path: [to], captures: [] })
    }
  }
  return captures.length ? captures : steps
}

export function play(board: readonly number[], move: Move): number[] {
  const next = [...board]
  let piece = next[move.from]!
  next[move.from] = 0
  for (const cell of move.captures) next[cell] = 0
  const to = move.path.at(-1)!
  const row = Math.floor(to / SIZE)
  if (piece === 1 && row === 0) piece = 3
  if (piece === 2 && row === SIZE - 1) piece = 4
  next[to] = piece
  return next
}

export const sameMove = (a: Move, b: Move) => a.from === b.from && a.path.join() === b.path.join()

/** What a position is worth to [player]: kings more than men, men nearer the crown a little more. */
function evaluate(board: readonly number[], player: number): number {
  let score = 0
  for (let cell = 0; cell < 64; cell++) {
    const piece = board[cell]!
    if (!piece) continue
    const row = Math.floor(cell / SIZE)
    const col = cell % SIZE
    let value = isKing(piece) ? 175 : 100 + (ownerOf(piece) === 1 ? 7 - row : row) * 4
    if (col >= 2 && col <= 5 && row >= 2 && row <= 5) value += 6
    // Men on the back row guard against crowning.
    if (!isKing(piece) && ((ownerOf(piece) === 1 && row === 7) || (ownerOf(piece) === 2 && row === 0))) value += 8
    score += ownerOf(piece) === player ? value : -value
  }
  return score
}

function search(board: readonly number[], player: number, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(board, player)
  if (!moves.length) return -100000 - depth
  if (depth === 0) return evaluate(board, player)
  let best = -Infinity
  for (const move of moves) {
    // A jump is followed a step further, so the search does not stop in the middle of an exchange.
    const value = -search(play(board, move), rival(player), depth - 1 + (move.captures.length && depth === 1 ? 1 : 0), -beta, -alpha)
    if (value > best) best = value
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

/** The computer's move: on easy at random, on medium three moves ahead, on hard six. */
export function computerMove(board: readonly number[], player: number, level: Level, random: Random): Move | undefined {
  const moves = legalMoves(board, player)
  if (moves.length <= 1) return moves[0]
  if (level === 'easy') return random.next() < 0.7 ? random.pick(moves) : moves.reduce((best, move) => (move.captures.length > best.captures.length ? move : best))
  const depth = level === 'medium' ? 3 : 6
  let best = -Infinity
  let choices: Move[] = []
  for (const move of random.shuffle(moves)) {
    const value = -search(play(board, move), rival(player), depth - 1, -Infinity, Infinity)
    if (value > best) {
      best = value
      choices = [move]
    } else if (value === best) choices.push(move)
  }
  return random.pick(choices)
}

/** Moves without a jump before a draw. */
export const QUIET_LIMIT = 40
