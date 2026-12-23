import type { Random } from '../random'
import type { Level } from '../registry'
import { BLACK, deadStones, GoBoard, PASS, Search, WHITE } from './engine'

export { BLACK, PASS, WHITE }

/**
 * A game of Go: black moves first, a stone may not be placed where it would have no liberty unless
 * it takes, and no move may bring back a position seen before (so a ko can't be retaken at once).
 * Two passes in a row end it; then the dead stones are agreed and it is counted by area (stones on
 * the board and the empty points they surround), white getting 7.5 points of komi for moving second.
 */
export const KOMI = 7.5

export type GoState = { board: GoBoard; toMove: number; seen: Set<string>; passes: number; last?: number; moves: number }

export function startGame(size: number): GoState {
  const board = new GoBoard(size)
  return { board, toMove: BLACK, seen: new Set([board.key()]), passes: 0, moves: 0 }
}

/** The board after [p], or undefined when not allowed (no liberty, or a position again). */
function tryBoard(state: GoState, p: number): GoBoard | undefined {
  const board = state.board.clone()
  if (board.play(p, state.toMove) < 0) return undefined
  if (state.seen.has(board.key())) return undefined
  return board
}

export const canPlay = (state: GoState, p: number) => state.board.cells[p] === 0 && tryBoard(state, p) !== undefined

/** [state] after the side to move plays [p] or passes; undefined when not allowed. */
export function play(state: GoState, p: number): GoState | undefined {
  if (p === PASS) {
    const board = state.board.clone()
    board.play(PASS, state.toMove)
    return { board, toMove: 3 - state.toMove, seen: state.seen, passes: state.passes + 1, last: PASS, moves: state.moves + 1 }
  }
  const board = tryBoard(state, p)
  if (!board) return undefined
  const seen = new Set(state.seen)
  seen.add(board.key())
  return { board, toMove: 3 - state.toMove, seen, passes: 0, last: p, moves: state.moves + 1 }
}

export const ended = (state: GoState) => state.passes >= 2

/** The count: each side's area, with [dead] stones taken off, and who won (black 1, white 2). */
export function score(state: GoState, dead: ReadonlySet<number>) {
  const { black, white, owner } = state.board.area(dead)
  const margin = black - white - KOMI
  return { black, white: white + KOMI, owner, winner: margin > 0 ? BLACK : WHITE, margin: Math.abs(margin) }
}

/** The stones the computer thinks dead once both have passed: the count starts from them, and players may change it. */
export const guessDead = (state: GoState, random: Random) => deadStones(state.board, state.toMove, random)

/** How long the computer thinks, by level: the playouts it aims at and the time it may take for them. */
export const BUDGET: Record<Level, { playouts: number; ms: number }> = {
  easy: { playouts: 400, ms: 500 },
  medium: { playouts: 6000, ms: 2500 },
  hard: { playouts: 25000, ms: 5000 },
}

/** A search for the side to move in [state], never towards a position seen before. */
export function newSearch(state: GoState, random: Random): Search {
  const forbidden = (p: number) => tryBoard(state, p) === undefined
  return new Search(state.board, state.toMove, KOMI, random, forbidden)
}

/**
 * What the computer plays once [search] has run: the move tried most, or (on easy) one of the best
 * few. It passes when nothing is left to play, when all the open points are clearly someone's, or
 * when the other passed and it is ahead.
 */
export function chooseMove(state: GoState, search: Search, level: Level, random: Random): number {
  const ranking = search.ranking()
  if (!ranking.length) return PASS
  const me = state.toMove
  const settled = search.candidates.every(p => Math.abs(search.owned(p)) > 0.8)
  if (settled && state.moves > state.board.size * 2) return PASS
  if (state.passes === 1) {
    const counted = score(state, guessDead(state, random))
    if (counted.winner === me) return PASS
  }
  if (level === 'easy') {
    const few = ranking.slice(0, 5).filter(entry => entry.visits > 0)
    return random.pick(few.length ? few : ranking).point
  }
  return ranking[0]!.point
}
