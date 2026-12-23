import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Xiangqi, Chinese chess: nine files and ten ranks, a river across the middle, a palace of 3 × 3
 * at each end. Square = rank · 9 + file, rank 0 at the top (black's side), rank 9 at the bottom
 * (red's). Red pieces are positive, black negative: 1 general, 2 advisor, 3 elephant, 4 horse,
 * 5 chariot, 6 cannon, 7 soldier. Red moves first. A side left with no legal move (mated or
 * stalemated) loses; the two generals may never face each other on an open file.
 */
export const FILES = 9
export const RANKS = 10
export const GENERAL = 1
export const ADVISOR = 2
export const ELEPHANT = 3
export const HORSE = 4
export const CHARIOT = 5
export const CANNON = 6
export const SOLDIER = 7

export type Board = number[]
export type Move = { from: number; to: number }
export type Position = { board: Board; red: boolean; quiet: number }

/** Red's back rank, by file. */
const BACK = [CHARIOT, HORSE, ELEPHANT, ADVISOR, GENERAL, ADVISOR, ELEPHANT, HORSE, CHARIOT]

export function start(): Position {
  const board = new Array<number>(90).fill(0)
  BACK.forEach((piece, file) => {
    board[9 * 9 + file] = piece
    board[file] = -piece
  })
  for (const file of [1, 7]) {
    board[7 * 9 + file] = CANNON
    board[2 * 9 + file] = -CANNON
  }
  for (const file of [0, 2, 4, 6, 8]) {
    board[6 * 9 + file] = SOLDIER
    board[3 * 9 + file] = -SOLDIER
  }
  return { board, red: true, quiet: 0 }
}

const rankOf = (square: number) => Math.floor(square / 9)
const fileOf = (square: number) => square % 9
const at = (rank: number, file: number) => (rank >= 0 && rank < RANKS && file >= 0 && file < FILES ? rank * 9 + file : -1)
const inPalace = (rank: number, file: number, red: boolean) => file >= 3 && file <= 5 && (red ? rank >= 7 : rank <= 2)
const ownSide = (rank: number, red: boolean) => (red ? rank >= 5 : rank <= 4)
const isOwn = (piece: number, red: boolean) => (red ? piece > 0 : piece < 0)

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const
/** A horse goes one step straight (its leg, which must be free), then one on the slant outward. */
const HORSE_STEPS = [
  [-1, 0, -2, -1], [-1, 0, -2, 1], [1, 0, 2, -1], [1, 0, 2, 1],
  [0, -1, -1, -2], [0, -1, 1, -2], [0, 1, -1, 2], [0, 1, 1, 2],
] as const

/** Every move of the side to move that its pieces allow, before asking whether it leaves its general open. */
function pseudoMoves(board: Board, red: boolean): Move[] {
  const moves: Move[] = []
  const add = (from: number, to: number) => {
    if (to >= 0 && !isOwn(board[to]!, red)) moves.push({ from, to })
  }
  for (let from = 0; from < 90; from++) {
    const piece = board[from]!
    if (!piece || !isOwn(piece, red)) continue
    const kind = Math.abs(piece)
    const r = rankOf(from)
    const f = fileOf(from)
    if (kind === GENERAL) {
      for (const [dr, df] of ORTHO) if (inPalace(r + dr, f + df, red)) add(from, at(r + dr, f + df))
    } else if (kind === ADVISOR) {
      for (const [dr, df] of DIAG) if (inPalace(r + dr, f + df, red)) add(from, at(r + dr, f + df))
    } else if (kind === ELEPHANT) {
      for (const [dr, df] of DIAG) {
        const to = at(r + 2 * dr, f + 2 * df)
        if (to >= 0 && ownSide(r + 2 * dr, red) && !board[at(r + dr, f + df)]) add(from, to)
      }
    } else if (kind === HORSE) {
      for (const [lr, lf, dr, df] of HORSE_STEPS) {
        const leg = at(r + lr, f + lf)
        if (leg >= 0 && !board[leg]) add(from, at(r + dr, f + df))
      }
    } else if (kind === CHARIOT || kind === CANNON) {
      for (const [dr, df] of ORTHO) {
        let rr = r + dr
        let ff = f + df
        let screen = false
        while (at(rr, ff) >= 0) {
          const to = at(rr, ff)
          const there = board[to]!
          if (kind === CHARIOT) {
            add(from, to)
            if (there) break
          } else if (!screen) {
            if (there) screen = true
            else moves.push({ from, to })
          } else if (there) {
            if (!isOwn(there, red)) moves.push({ from, to })
            break
          }
          rr += dr
          ff += df
        }
      }
    } else {
      const forward = red ? -1 : 1
      add(from, at(r + forward, f))
      if (!ownSide(r, red)) {
        add(from, at(r, f - 1))
        add(from, at(r, f + 1))
      }
    }
  }
  return moves
}

const generalOf = (board: Board, red: boolean) => board.indexOf(red ? GENERAL : -GENERAL)

/** Whether [square] is attacked by the side [byRed], or (for a general) faced by the other general. */
function attacked(board: Board, square: number, byRed: boolean): boolean {
  const r = rankOf(square)
  const f = fileOf(square)
  const theirs = (kind: number) => (byRed ? kind : -kind)
  // Along the lines: chariot (or the general, facing) at the first piece, cannon at the second.
  for (const [dr, df] of ORTHO) {
    let rr = r + dr
    let ff = f + df
    let seen = 0
    while (at(rr, ff) >= 0) {
      const there = board[at(rr, ff)]!
      if (there) {
        if (seen === 0 && (there === theirs(CHARIOT) || (df === 0 && there === theirs(GENERAL)))) return true
        if (seen === 1) {
          if (there === theirs(CANNON)) return true
          break
        }
        seen++
      }
      rr += dr
      ff += df
    }
  }
  // Horses: from where a horse would reach this square, its leg next to the horse must be free.
  for (const [lr, lf, dr, df] of HORSE_STEPS) {
    const fromR = r - dr
    const fromF = f - df
    const from = at(fromR, fromF)
    if (from < 0 || board[from] !== theirs(HORSE)) continue
    const leg = at(fromR + lr, fromF + lf)
    if (leg >= 0 && !board[leg]) return true
  }
  // Soldiers: one ahead of it (as they move), or beside it once over the river.
  const forward = byRed ? -1 : 1
  const behind = at(r - forward, f)
  if (behind >= 0 && board[behind] === theirs(SOLDIER)) return true
  for (const side of [-1, 1]) {
    const beside = at(r, f + side)
    if (beside >= 0 && board[beside] === theirs(SOLDIER) && !ownSide(r, byRed)) return true
  }
  return false
}

export const inCheck = (board: Board, red: boolean) => {
  const general = generalOf(board, red)
  return general < 0 || attacked(board, general, !red)
}

function apply(board: Board, move: Move): Board {
  const next = [...board]
  next[move.to] = next[move.from]!
  next[move.from] = 0
  return next
}

export function legalMoves(position: Position): Move[] {
  return pseudoMoves(position.board, position.red).filter(move => !inCheck(apply(position.board, move), position.red))
}

export function play(position: Position, move: Move): Position {
  const captured = position.board[move.to] !== 0
  return { board: apply(position.board, move), red: !position.red, quiet: captured ? 0 : position.quiet + 1 }
}

/** How it stands: 'red' or 'black' when that side won, 'draw' after 120 moves without a capture, else undefined. */
export function outcome(position: Position): 'red' | 'black' | 'draw' | undefined {
  if (!legalMoves(position).length) return position.red ? 'black' : 'red'
  if (position.quiet >= 120) return 'draw'
  return undefined
}

const VALUE = [0, 10000, 20, 20, 40, 90, 45, 10]

/** A piece's worth where it stands, for red's view of it: soldiers grow over the river, horses and cannons like the middle. */
function worth(piece: number, square: number): number {
  const kind = Math.abs(piece)
  const red = piece > 0
  const r = rankOf(square)
  const f = fileOf(square)
  const advance = red ? 9 - r : r
  let value = VALUE[kind]!
  if (kind === SOLDIER) value += advance >= 5 ? 10 + (advance - 5) * 3 - Math.abs(f - 4) : 0
  if (kind === HORSE) value += 4 - Math.abs(f - 4) + Math.min(advance, 6)
  if (kind === CANNON && f === 4) value += 3
  if (kind === CHARIOT) value += Math.min(advance, 5)
  return red ? value : -value
}

function evaluate(board: Board): number {
  let score = 0
  for (let square = 0; square < 90; square++) if (board[square]) score += worth(board[square]!, square)
  return score
}

const MATE = 100000

function search(position: Position, depth: number, alpha: number, beta: number, ply: number, deadline: number, stats: { nodes: number; out: boolean }): number {
  stats.nodes++
  if ((stats.nodes & 1023) === 0 && performance.now() > deadline) stats.out = true
  if (stats.out) return 0
  const sign = position.red ? 1 : -1
  const moves = legalMoves(position)
  if (!moves.length) return -MATE + ply
  if (depth <= 0) {
    // Quiet enough: captures only, as long as they look good.
    const stand = sign * evaluate(position.board)
    if (stand >= beta || depth < -4) return stand
    alpha = Math.max(alpha, stand)
    const captures = moves.filter(move => position.board[move.to])
    order(position.board, captures)
    for (const move of captures) {
      const value = -search(play(position, move), depth - 1, -beta, -alpha, ply + 1, deadline, stats)
      if (value >= beta) return value
      alpha = Math.max(alpha, value)
    }
    return alpha
  }
  order(position.board, moves)
  let best = -Infinity
  for (const move of moves) {
    const value = -search(play(position, move), depth - 1, -beta, -alpha, ply + 1, deadline, stats)
    if (value > best) best = value
    if (value > alpha) alpha = value
    if (alpha >= beta) break
  }
  return best
}

/** Captures of big pieces by small ones first. */
function order(board: Board, moves: Move[]) {
  const key = (move: Move) => (board[move.to] ? VALUE[Math.abs(board[move.to]!)]! * 10 - VALUE[Math.abs(board[move.from]!)]! : 0)
  moves.sort((a, b) => key(b) - key(a))
}

/** The computer's move: on easy a shallow look with some chance, on medium three moves deep, on hard deeper as time allows. */
export function computerMove(position: Position, level: Level, random: Random): Move {
  const moves = random.shuffle(legalMoves(position))
  if (moves.length === 1) return moves[0]!
  const maxDepth = level === 'easy' ? 1 : level === 'medium' ? 3 : 5
  const deadline = performance.now() + (level === 'hard' ? 2500 : 1500)
  let choice = moves[0]!
  order(position.board, moves)
  for (let depth = 1; depth <= maxDepth; depth++) {
    const stats = { nodes: 0, out: false }
    let best = -Infinity
    let bestMove = choice
    // The best of the last depth first: it cuts the most.
    const sorted = [choice, ...moves.filter(move => move !== choice)]
    const scored: { move: Move; value: number }[] = []
    for (const move of sorted) {
      const value = -search(play(position, move), depth - 1, -Infinity, -best, 1, deadline, stats)
      if (stats.out) break
      scored.push({ move, value })
      if (value > best) {
        best = value
        bestMove = move
      }
    }
    if (stats.out) break
    choice = bestMove
    if (level === 'easy') {
      // Now and then a lesser move, but never one that throws away much.
      const fair = scored.filter(each => each.value >= best - 25)
      if (random.next() < 0.6) choice = random.pick(fair).move
    }
    if (best > MATE / 2) break
  }
  return choice
}
