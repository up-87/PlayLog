import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Mancala (the Kalah way): two rows of six pits with four seeds each and a store at each end.
 * Player 1 owns pits 0–5 (the near row, left to right) and store 6; player 2 owns pits 7–12 (the
 * far row, right to left) and store 13. A move takes all seeds of one's own pit and sows them one
 * by one counter-clockwise, skipping the other's store. Ending in one's own store moves again;
 * ending in an empty pit of one's own takes that seed and those opposite into the store. When one
 * row is empty the game ends, and each keeps what is left on their side. Most seeds win.
 */
export const PITS = 6
export const SEEDS = 4
export const STORE = [6, 13] as const

export type Position = { pits: number[]; turn: 1 | 2 }

export function start(): Position {
  const pits = new Array<number>(14).fill(SEEDS)
  pits[6] = 0
  pits[13] = 0
  return { pits, turn: 1 }
}

export const storeOf = (player: 1 | 2) => STORE[player - 1]
export const rival = (player: 1 | 2): 1 | 2 => (player === 1 ? 2 : 1)
/** The pits [player] owns, in sowing order. */
export const pitsOf = (player: 1 | 2): number[] => Array.from({ length: PITS }, (_, i) => (player === 1 ? i : 7 + i))
export const opposite = (pit: number) => 12 - pit
const owns = (player: 1 | 2, pit: number) => (player === 1 ? pit >= 0 && pit < 6 : pit >= 7 && pit < 13)

export function legalMoves(position: Position): number[] {
  return pitsOf(position.turn).filter(pit => position.pits[pit]! > 0)
}

/** What a move did, step by step, for the board to show: each pit a seed fell into, and what was taken at the end. */
export type Sowing = { from: number; path: number[]; captured?: { pit: number; from: number; seeds: number }; again: boolean; swept: boolean }

/** [position] after sowing [pit], and how it went. */
export function play(position: Position, pit: number): { position: Position; sowing: Sowing } {
  const pits = [...position.pits]
  const player = position.turn
  let seeds = pits[pit]!
  pits[pit] = 0
  const path: number[] = []
  let at = pit
  while (seeds > 0) {
    at = (at + 1) % 14
    if (at === storeOf(rival(player))) continue
    pits[at]!++
    path.push(at)
    seeds--
  }
  let captured: Sowing['captured']
  if (owns(player, at) && pits[at] === 1 && pits[opposite(at)]! > 0) {
    const taken = pits[opposite(at)]! + 1
    captured = { pit: at, from: opposite(at), seeds: taken }
    pits[storeOf(player)]! += taken
    pits[at] = 0
    pits[opposite(at)] = 0
  }
  const again = at === storeOf(player)
  let swept = false
  if (pitsOf(1).every(p => pits[p] === 0) || pitsOf(2).every(p => pits[p] === 0)) {
    for (const side of [1, 2] as const)
      for (const p of pitsOf(side)) {
        if (pits[p]) swept = true
        pits[storeOf(side)]! += pits[p]!
        pits[p] = 0
      }
  }
  return { position: { pits, turn: again ? player : rival(player) }, sowing: { from: pit, path, captured, again, swept } }
}

export const over = (position: Position) => pitsOf(1).every(p => position.pits[p] === 0) && pitsOf(2).every(p => position.pits[p] === 0)

/** The winner by seeds in store, 0 for a draw. */
export function winner(position: Position): 0 | 1 | 2 {
  const [one, two] = [position.pits[6]!, position.pits[13]!]
  return one === two ? 0 : one > two ? 1 : 2
}

function evaluate(position: Position, player: 1 | 2): number {
  const mine = position.pits[storeOf(player)]!
  const theirs = position.pits[storeOf(rival(player))]!
  if (over(position)) return (mine - theirs) * 1000
  // Seeds still on one's side will mostly come home too, at the end.
  const onSide = (side: 1 | 2) => pitsOf(side).reduce((sum, p) => sum + position.pits[p]!, 0)
  return (mine - theirs) * 10 + (onSide(player) - onSide(rival(player)))
}

function search(position: Position, player: 1 | 2, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || over(position)) return evaluate(position, player)
  const moves = legalMoves(position)
  const maximizing = position.turn === player
  let best = maximizing ? -Infinity : Infinity
  // Moves that end in one's own store first: they cut more off.
  const home = (pit: number) => Number(storeOf(position.turn) - pit === position.pits[pit])
  moves.sort((a, b) => home(b) - home(a))
  for (const move of moves) {
    const next = play(position, move).position
    const value = search(next, player, depth - 1, alpha, beta)
    if (maximizing) {
      best = Math.max(best, value)
      alpha = Math.max(alpha, value)
    } else {
      best = Math.min(best, value)
      beta = Math.min(beta, value)
    }
    if (alpha >= beta) break
  }
  return best
}

/** The computer's move: on easy often a random pit, on medium four moves ahead, on hard nine (a move again counts as one). */
export function computerMove(position: Position, level: Level, random: Random): number {
  const moves = legalMoves(position)
  if (moves.length <= 1) return moves[0] ?? -1
  if (level === 'easy' && random.next() < 0.5) return random.pick(moves)
  const depth = level === 'easy' ? 1 : level === 'medium' ? 4 : 9
  let best = -Infinity
  let choices: number[] = []
  for (const move of moves) {
    const next = play(position, move).position
    const value = search(next, position.turn, depth - 1, -Infinity, Infinity)
    if (value > best) {
      best = value
      choices = [move]
    } else if (value === best) choices.push(move)
  }
  return random.pick(choices)
}
