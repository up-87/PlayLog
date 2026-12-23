import type { Level } from '../../registry'
import type { Rng } from './card-engine'

/** The games of the card table; each is logged under its id (see games.json). */
/** The games of the table, in the lobby's order: the card games, then the games of two that take turns. */
export const CARD_GAME_IDS = ['blackjack', 'holdem', 'draw', 'brag', 'colormatch', 'president', 'palace', 'hearts', 'bombdraw', 'bingo', 'skat', 'doppelkopf', 'liarsdice', 'fivedice', 'dots', 'sketch', 'ludo', 'ladders', 'bunny', 'resort', 'estate', 'life', 'four', 'chess', 'fleet', 'ttt', 'checkers', 'reversi', 'mill', 'backgammon'] as const
export type CardGameId = (typeof CARD_GAME_IDS)[number]

export type Difficulty = Level

/** A seat at a game: a person (by their lasting player id) or a bot of the host's. */
export type Seat = { id: string; name: string; bot: boolean }

/** Something that happened, for the toasts: a text key and its values; `who` and `target` are seat numbers. */
export type TableEvent = { seq: number; key: string; who?: number; target?: number; values?: Record<string, string | number> }

/** What every game's state carries. */
export type BaseState = { seats: Seat[]; events: TableEvent[]; seq: number }

/** How a game ended: who won and who lost, the order of places, points or tokens where it keeps them. */
export type GameEnd = {
  winners: string[]
  losers: string[]
  /** Seat ids, best first. */
  ranking: string[]
  points?: Record<string, number>
  /** A gambling game's final stacks, and how often each bought back in. */
  tokens?: Record<string, number>
  rebuys?: Record<string, number>
}

/** A setting a game offers, as the rules panel shows it: its values in order, the first the default unless [initial] says otherwise. */
export type OptionSpec = { key: string; values: readonly (string | number | boolean)[]; initial?: string | number | boolean }
export type Options = Record<string, string | number | boolean>

/** A turn that runs out: the host plays [action] for [seat] when [deadline] (ms since 1970) has passed. */
export type Deadline<A> = { seat: number; deadline: number; action: A }

/** What a game is dealt with besides its seats and options. */
/** [botLevel] and [botSpeed]: the table's bots' settings, for a game whose bots play inside it (Bingo's hall). */
export type SetupContext = { rng: Rng; tokens?: TokenStart; now: number; botLevel?: Difficulty; botSpeed?: 'slow' | 'normal' | 'fast' }

/** How many tokens each seat starts a gambling game with, and the rules for busting out. */
export type TokenStart = { stacks: number[]; start: number; rebuys: RebuyPolicy }
/** None: busting out ends one's game; a number: that many rebuys; unlimited: as many as wanted. */
export type RebuyPolicy = 'none' | 1 | 2 | 3 | 'unlimited'

/**
 * A game of the card table, played on the host alone: it deals, checks every action against its
 * rules and answers each seat with only what that seat may see. A bot asks the same rules for its
 * move, so it plays by them as people do.
 */
export interface CardGame<S extends BaseState = BaseState, A = unknown> {
  id: CardGameId
  icon: string
  gambling: boolean
  players: readonly [min: number, max: number]
  /**
   * Bots without a name or a seat play inside the game (Bingo's hall), as many as its option `crowd`
   * says: solo then seats no bots of the table, and the top bar counts the crowd.
   */
  crowd?: boolean
  /** Nothing is hidden from anyone: several people may take turns on one device. */
  open?: boolean
  options: readonly OptionSpec[]
  /**
   * What means nothing under [options], so the panels leave it out: options by key, the tokens'
   * settings, the bots' (Bingo's calculator has neither tokens nor bots).
   */
  irrelevant?(options: Options): Irrelevant
  setup(seats: Seat[], options: Options, context: SetupContext): S
  /** Applies [action] by [seat]; the key of the reason when it is not allowed. */
  act(state: S, seat: number, action: A, rng: Rng, now: number): string | undefined | void
  /** The table as [seat] sees it; -1 sees no hand at all. */
  view(state: S, seat: number): unknown
  /** The seats whose move the game waits for, including those that may act out of turn now. */
  waiting(state: S): number[]
  /** The computer's move for [seat]; a game that thinks long (Chess) may answer later. */
  bot(state: S, seat: number, difficulty: Difficulty, rng: Rng): A | undefined | Promise<A | undefined>
  ended(state: S): GameEnd | undefined
  /** Ends the game where it stands, as the host asks. */
  finish(state: S): GameEnd
  deadline?(state: S): Deadline<A> | undefined
  /**
   * The least a bot at [seat] waits before it moves, so people can still act in between (Color
   * Match's throw-in); with [rng], it may vary as a person's would.
   */
  minThinkingMs?(state: S, seat?: number, rng?: Rng): number | undefined
}

/** How long a pile just cleared or burned stays in sight before a bot plays on, so all see who cleared it. */
export const CLEARED_MS = 2200

/** Notes [key] in the state's events, which the toasts show; only the last few are kept. */
export function note(state: BaseState, key: string, extra: Omit<TableEvent, 'seq' | 'key'> = {}) {
  state.seq++
  state.events.push({ seq: state.seq, key, ...extra })
  if (state.events.length > 8) state.events.splice(0, state.events.length - 8)
}

export type Irrelevant = { options?: readonly string[]; tokens?: boolean; bots?: boolean }

/** What [game] leaves out under [options]: nothing, unless it says otherwise. */
export function irrelevantOf(game: { irrelevant?(options: Options): Irrelevant }, options: Options): Irrelevant {
  return game.irrelevant?.(options) ?? {}
}

/** The defaults of [specs]. */
export function defaultOptions(specs: readonly OptionSpec[]): Options {
  return Object.fromEntries(specs.map(spec => [spec.key, spec.initial ?? spec.values[0]!]))
}

/** [options] with every unknown or missing value replaced by its default. */
export function checkedOptions(specs: readonly OptionSpec[], options: Options | undefined): Options {
  const result = defaultOptions(specs)
  for (const spec of specs) {
    const value = options?.[spec.key]
    if (value !== undefined && spec.values.includes(value)) result[spec.key] = value
  }
  return result
}

/** The seat after [seat] going [direction] around [count] seats. */
export const nextSeat = (seat: number, count: number, direction = 1) => (seat + direction + count) % count

/** Seat ids of a game end ranked by [score], highest first, with the first ones ([winners]) winning. */
export function endByScore(seats: Seat[], scores: number[], higherWins = true): GameEnd {
  const order = seats.map((_, index) => index).sort((a, b) => (higherWins ? scores[b]! - scores[a]! : scores[a]! - scores[b]!))
  const best = scores[order[0]!]
  const winners = order.filter(index => scores[index] === best).map(index => seats[index]!.id)
  return {
    winners,
    losers: seats.map(seat => seat.id).filter(id => !winners.includes(id)),
    ranking: order.map(index => seats[index]!.id),
    points: Object.fromEntries(seats.map((seat, index) => [seat.id, scores[index]!])),
  }
}
