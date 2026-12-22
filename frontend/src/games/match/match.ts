import { backgammon, checkers, chess, fleet, four, mill, reversi, ttt } from '../cards/games/duels'
import { defaultOptions, type BaseState, type CardGame, type Seat } from '../cards/engine/types'
import type { MatchView } from '../cards/protocol'
import { Random } from '../random'

/**
 * Games of two by correspondence: the server keeps a game's seed and its moves; each browser replays
 * them by the table's own rules of that game, so both always see the same board, and works out
 * itself whether a move may be made, what the game waits for after it and how it ended.
 */

export const MATCH_GAMES = ['chess', 'four', 'checkers', 'reversi', 'mill', 'backgammon', 'fleet', 'ttt'] as const
export type MatchGameId = (typeof MATCH_GAMES)[number]
export const isMatchGame = (id: unknown): id is MatchGameId => typeof id === 'string' && (MATCH_GAMES as readonly string[]).includes(id)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ENGINES: Record<MatchGameId, CardGame<any, any>> = { chess, four, checkers, reversi, mill, backgammon, fleet, ttt }

export type MatchStatus = 'OPEN' | 'ACTIVE' | 'FINISHED' | 'DECLINED'
export type Move = { seat: number; action: unknown; at: number }

/** A game in the reader's list; [you] their seat (0 the host's), -1 for someone who may take the open seat. */
export type Summary = {
  id: string
  game: MatchGameId
  status: MatchStatus
  you: number
  opponent: string | null
  invited: boolean
  yourTurn: boolean
  waiting: number[]
  winner: number | null
  resigned: number | null
  ply: number
  updatedAt: string
}
export type Detail = { summary: Summary; seed: string; names: (string | null)[]; moves: Move[]; createdAt: string }
export type MatchList = { matches: Summary[]; opponents: string[] }

/** How a game ended, for the one looking: won, lost, a draw, or declined (an invitation not taken). */
export function outcomeOf(summary: Summary): 'WON' | 'LOST' | 'DRAW' | 'DECLINED' | undefined {
  if (summary.status === 'DECLINED') return 'DECLINED'
  if (summary.status !== 'FINISHED') return undefined
  if (summary.winner === null) return 'DRAW'
  return summary.winner === summary.you ? 'WON' : 'LOST'
}

/** The seats, named; an open seat by [open]. Their ids are the seat numbers, as the game's end names its winners. */
const seatsOf = (names: readonly (string | null)[], open: string): Seat[] => [0, 1].map(seat => ({ id: String(seat), name: names[seat] ?? open, bot: false }))

export type Replayed = { state: BaseState; engine: CardGame<BaseState, unknown> }

/**
 * The game as its moves left it: dealt from [seed] and every move made again in turn, randomness
 * (Backgammon's dice, who starts) drawn from one generator in the same order everywhere. [broken]:
 * the first move the rules would not take, if any (then the state is as before it).
 */
export function replay(game: MatchGameId, seed: string, names: readonly (string | null)[], moves: readonly Move[], open = '…'): Replayed & { broken?: number; problem?: string } {
  const engine = ENGINES[game] as CardGame<BaseState, unknown>
  const rng = new Random(seed, `match|${game}`)
  const state = engine.setup(seatsOf(names, open), defaultOptions(engine.options), { rng, now: 0 })
  for (let index = 0; index < moves.length; index++) {
    const move = moves[index]!
    // A move tried on a copy first, so one the rules refuse leaves the game as it was.
    const trial = structuredClone(state)
    const problem = engine.act(trial, move.seat, move.action, rng, move.at)
    if (problem) return { state, engine, broken: index, problem }
    Object.assign(state, trial)
  }
  return { state, engine }
}

/** The seats [game] waits for when dealt from [seed], before any move: for the server, at the start. */
export function firstWaiting(game: MatchGameId, seed: string): number[] {
  const { state, engine } = replay(game, seed, [null, null], [])
  return engine.waiting(state)
}

export type Outcome = { waiting: number[]; over: boolean; winner: number | null }

/**
 * [action] by [seat] after [moves]: the reason the rules refuse it, or what the game waits for after
 * it and whether it ended (and who won, none for a draw), as the server is told with the move.
 */
export function tryMove(game: MatchGameId, seed: string, names: readonly (string | null)[], moves: readonly Move[], seat: number, action: unknown): { problem: string } | Outcome & { move: Move } {
  const move: Move = { seat, action, at: Date.now() }
  const result = replay(game, seed, names, [...moves, move])
  if (result.broken !== undefined) return { problem: result.problem ?? 'cards.errors.notAllowed' }
  const end = result.engine.ended(result.state)
  const winner = end?.winners.length === 1 ? Number(end.winners[0]) : null
  return { move, waiting: end ? [] : result.engine.waiting(result.state), over: !!end, winner }
}

/** What a table board shows of [state] for the seat [you], as the table would send it. */
export function boardView(game: MatchGameId, replayed: Replayed, you: number, startedAt: number): MatchView {
  return {
    game,
    seats: replayed.state.seats,
    you,
    view: replayed.engine.view(replayed.state, you),
    events: replayed.state.events,
    startedAt,
    deadline: null,
    autopilot: [],
    paused: [],
  }
}
