import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Mill (Nine Men's Morris): each player places nine pieces on the 24 points of three squares, then
 * moves them along the lines to a free neighbour. Three in a row on a line (a mill) take a piece of
 * the other's that is not in a mill (unless all are). With three left a player may jump anywhere.
 * Fewer than three, or no move, loses; 50 moves without taking anything are a draw.
 */
export const POINTS = 24
/** Where each point lies on a 7 × 7 grid: outer ring 0–7, middle 8–15, inner 16–23, each clockwise from the top left. */
export const COORDS: readonly [number, number][] = [0, 1, 2].flatMap((ring) => {
  const lo = ring
  const hi = 6 - ring
  const mid = 3
  return [[lo, lo], [mid, lo], [hi, lo], [hi, mid], [hi, hi], [mid, hi], [lo, hi], [lo, mid]] as [number, number][]
})

export const NEIGHBOURS: readonly number[][] = Array.from({ length: POINTS }, (_, point) => {
  const ring = Math.floor(point / 8)
  const k = point % 8
  const result = [ring * 8 + ((k + 1) % 8), ring * 8 + ((k + 7) % 8)]
  if (k % 2 === 1) {
    if (ring > 0) result.push(point - 8)
    if (ring < 2) result.push(point + 8)
  }
  return result
})

export const MILLS: readonly [number, number, number][] = [
  ...[0, 1, 2].flatMap((ring) => [0, 2, 4, 6].map((k): [number, number, number] => [ring * 8 + k, ring * 8 + k + 1, ring * 8 + ((k + 2) % 8)])),
  ...[1, 3, 5, 7].map((k): [number, number, number] => [k, k + 8, k + 16]),
]

export type Position = { board: number[]; hand: [number, number]; turn: number; quiet: number }
export type Move = { from?: number; to: number; remove?: number }

export const QUIET_LIMIT = 50
export const start = (): Position => ({ board: new Array<number>(POINTS).fill(0), hand: [9, 9], turn: 1, quiet: 0 })
const rival = (player: number) => (player === 1 ? 2 : 1)
export const onBoard = (position: Position, player: number) => position.board.filter((cell) => cell === player).length
export const piecesOf = (position: Position, player: number) => onBoard(position, player) + position.hand[player - 1]!

export function inMill(board: readonly number[], point: number): boolean {
  const player = board[point]
  return !!player && MILLS.some((mill) => mill.includes(point) && mill.every((each) => board[each] === player))
}

/** The pieces of [player] that may be taken: those outside mills, or any when all are in mills. */
export function removable(board: readonly number[], player: number): number[] {
  const pieces = board.flatMap((cell, point) => (cell === player ? [point] : []))
  const free = pieces.filter((point) => !inMill(board, point))
  return free.length ? free : pieces
}

/** What [player] does now: place from the hand, move along a line, or jump with three left. */
export function phaseOf(position: Position, player: number, flying = true): 'place' | 'move' | 'fly' {
  if (position.hand[player - 1]! > 0) return 'place'
  return flying && onBoard(position, player) === 3 ? 'fly' : 'move'
}

export function legalMoves(position: Position, flying = true): Move[] {
  const player = position.turn
  const { board } = position
  const phase = phaseOf(position, player, flying)
  const base: { from?: number; to: number }[] = []
  const empty = board.flatMap((cell, point) => (cell ? [] : [point]))
  if (phase === 'place') for (const to of empty) base.push({ to })
  else {
    for (let from = 0; from < POINTS; from++) {
      if (board[from] !== player) continue
      for (const to of phase === 'fly' ? empty : NEIGHBOURS[from]!.filter((point) => !board[point])) base.push({ from, to })
    }
  }
  const moves: Move[] = []
  for (const move of base) {
    const after = [...board]
    if (move.from !== undefined) after[move.from] = 0
    after[move.to] = player
    if (inMill(after, move.to)) for (const remove of removable(after, rival(player))) moves.push({ ...move, remove })
    else moves.push(move)
  }
  return moves
}

export function play(position: Position, move: Move): Position {
  const board = [...position.board]
  const hand: [number, number] = [...position.hand]
  const player = position.turn
  if (move.from === undefined) hand[player - 1]!--
  else board[move.from] = 0
  board[move.to] = player
  if (move.remove !== undefined) board[move.remove] = 0
  const placing = hand[0] + hand[1] > 0
  return { board, hand, turn: rival(player), quiet: move.remove !== undefined || placing ? 0 : position.quiet + 1 }
}

export const sameMove = (a: Move, b: Move) => a.from === b.from && a.to === b.to && a.remove === b.remove

/** How it stands: the winner when the player to move has lost, 0 for a draw, undefined while it goes on. */
export function outcome(position: Position, flying = true): number | undefined {
  const player = position.turn
  if (piecesOf(position, player) < 3) return rival(player)
  if (!legalMoves(position, flying).length) return rival(player)
  if (position.quiet >= QUIET_LIMIT) return 0
  return undefined
}

function evaluate(position: Position, player: number): number {
  const other = rival(player)
  let score = (piecesOf(position, player) - piecesOf(position, other)) * 100
  for (const mill of MILLS) {
    const mine = mill.filter((point) => position.board[point] === player).length
    const theirs = mill.filter((point) => position.board[point] === other).length
    if (mine === 3) score += 12
    if (theirs === 3) score -= 12
    // Two in a line with the third free: a mill waiting to close.
    if (mine === 2 && !theirs) score += 9
    if (theirs === 2 && !mine) score -= 9
  }
  const mobility = (who: number) => position.board.reduce((sum, cell, point) => sum + (cell === who ? NEIGHBOURS[point]!.filter((each) => !position.board[each]).length : 0), 0)
  return score + (mobility(player) - mobility(other)) * 2
}

function search(position: Position, depth: number, alpha: number, beta: number, flying: boolean): number {
  const result = outcome(position, flying)
  if (result !== undefined) return result === 0 ? 0 : result === position.turn ? 100000 + depth : -100000 - depth
  if (depth === 0) return evaluate(position, position.turn)
  let best = -Infinity
  // Taking first: those moves cut the search short soonest.
  const moves = legalMoves(position, flying).sort((a, b) => Number(b.remove !== undefined) - Number(a.remove !== undefined))
  for (const move of moves) {
    const value = -search(play(position, move), depth - 1, -beta, -alpha, flying)
    if (value > best) best = value
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

/** The computer's move: on easy mostly at random (but it closes a mill it sees), on medium three moves ahead, on hard five. */
export function computerMove(position: Position, level: Level, random: Random, flying = true): Move | undefined {
  const moves = legalMoves(position, flying)
  if (moves.length <= 1) return moves[0]
  if (level === 'easy') {
    const taking = moves.filter((move) => move.remove !== undefined)
    return taking.length && random.next() < 0.6 ? random.pick(taking) : random.pick(moves)
  }
  const anyFlying = phaseOf(position, 1, flying) === 'fly' || phaseOf(position, 2, flying) === 'fly'
  const depth = level === 'medium' ? 3 : anyFlying ? 3 : 5
  let best = -Infinity
  let choices: Move[] = []
  for (const move of random.shuffle(moves)) {
    const value = -search(play(position, move), depth - 1, -Infinity, -best + 1, flying)
    if (value > best) {
      best = value
      choices = [move]
    } else if (value === best) choices.push(move)
  }
  return random.pick(choices)
}
