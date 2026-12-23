import type { Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type GameEnd, type Options } from '../engine/types'

/**
 * Snakes and Ladders (Leiterspiel): a board of 100 squares in rows that wind up from the bottom
 * left. In turn each rolls a die and moves on; the foot of a ladder carries a piece up to its top,
 * the head of a snake takes it down to its tail. Whoever reaches 100 first wins. How the last
 * squares are reached, and whether a six rolls again, are options; the board is the one of the
 * game or one dealt anew.
 */
export type Jump = { from: number; to: number }

/** The board of the game: ladders and snakes of our own placing. */
export const CLASSIC: readonly Jump[] = [
  { from: 3, to: 22 }, { from: 8, to: 30 }, { from: 21, to: 42 }, { from: 28, to: 76 }, { from: 36, to: 57 },
  { from: 50, to: 67 }, { from: 71, to: 92 }, { from: 80, to: 99 },
  { from: 17, to: 4 }, { from: 33, to: 10 }, { from: 47, to: 26 }, { from: 62, to: 18 }, { from: 64, to: 60 },
  { from: 87, to: 24 }, { from: 93, to: 73 }, { from: 95, to: 75 }, { from: 98, to: 79 },
]

export const SIZE = 100

/** A board dealt anew: eight ladders and nine snakes, none sharing a square, none ending where another starts. */
export function dealBoard(rng: Rng): Jump[] {
  const used = new Set<number>([1, SIZE])
  const jumps: Jump[] = []
  const row = (square: number) => Math.floor((square - 1) / 10)
  const place = (up: boolean) => {
    for (let tries = 0; tries < 400; tries++) {
      const a = 2 + rng.int(SIZE - 2)
      const b = 2 + rng.int(SIZE - 2)
      const from = up ? Math.min(a, b) : Math.max(a, b)
      const to = up ? Math.max(a, b) : Math.min(a, b)
      const length = Math.abs(to - from)
      if (row(from) === row(to) || length < 8 || length > 60 || used.has(from) || used.has(to)) continue
      used.add(from)
      used.add(to)
      jumps.push({ from, to })
      return
    }
  }
  for (let n = 0; n < 8; n++) place(true)
  for (let n = 0; n < 9; n++) place(false)
  return jumps
}

export type LaddersState = BaseState & {
  options: Options
  jumps: Jump[]
  /** Each seat's square, 0 before the board. */
  places: number[]
  current: number
  die: number
  rollId: number
  last?: { seat: number; from: number; walked: number; to: number; die: number }
  winner?: number
  phase: 'play' | 'over'
}

export type LaddersAction = { type: 'roll' }

/** Where a piece on [from] goes with [die]: the square it walks to, and where it ends after a ladder or snake. */
export function walk(state: Pick<LaddersState, 'options' | 'jumps'>, from: number, die: number): { walked: number; to: number } {
  let walked = from + die
  if (walked > SIZE) {
    const finish = state.options.finish
    if (finish === 'bounce') walked = SIZE - (walked - SIZE)
    else if (finish === 'exact') walked = from
    else walked = SIZE
  }
  const jump = state.jumps.find((each) => each.from === walked)
  return { walked, to: jump ? jump.to : walked }
}

function endOf(state: LaddersState): GameEnd {
  const order = state.seats.map((_, seat) => seat).sort((a, b) => (a === state.winner ? -1 : b === state.winner ? 1 : state.places[b]! - state.places[a]!))
  return {
    winners: [state.seats[order[0]!]!.id],
    losers: order.slice(1).map((seat) => state.seats[seat]!.id),
    ranking: order.map((seat) => state.seats[seat]!.id),
  }
}

/** Milliseconds per square a piece walks on the boards, so the bots wait for it. */
export const STEP_MS = 170

export const ladders: CardGame<LaddersState, LaddersAction> = {
  id: 'ladders',
  icon: '🪜',
  gambling: false,
  players: [1, 6],
  open: true,
  options: [
    { key: 'board', values: ['classic', 'dealt'] },
    { key: 'finish', values: ['bounce', 'exact', 'over'] },
    { key: 'sixAgain', values: [false, true] },
  ],

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    return { seats, events: [], seq: 0, options: checked, jumps: checked.board === 'dealt' ? dealBoard(rng) : CLASSIC.map((jump) => ({ ...jump })), places: seats.map(() => 0), current: rng.int(seats.length), die: 0, rollId: 0, phase: 'play' }
  },

  act(state, seat, action, rng) {
    if (state.phase !== 'play') return 'cards.errors.over'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    if (action?.type !== 'roll') return 'cards.errors.notAllowed'
    const die = 1 + rng.int(6)
    const from = state.places[seat]!
    const { walked, to } = walk(state, from, die)
    state.die = die
    state.rollId++
    state.places[seat] = to
    state.last = { seat, from, walked, to, die }
    state.seq++
    if (to > walked) note(state, 'ladders.events.ladder', { who: seat, values: { from: walked, to } })
    else if (to < walked) note(state, 'ladders.events.snake', { who: seat, values: { from: walked, to } })
    if (to === SIZE) {
      state.winner = seat
      state.phase = 'over'
      note(state, 'ladders.events.won', { who: seat })
      return undefined
    }
    if (!(die === 6 && state.options.sixAgain === true)) state.current = nextSeat(seat, state.seats.length)
    return undefined
  },

  view: (state) => state,
  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat) => (state.phase === 'play' && state.current === seat ? { type: 'roll' } : undefined),
  ended: (state) => (state.phase === 'over' ? endOf(state) : undefined),
  finish(state) {
    state.phase = 'over'
    return endOf(state)
  },
  // The piece walks and climbs or slides before the next roll.
  minThinkingMs: (state) => {
    const last = state.last
    if (!last) return 700
    return 900 + Math.abs(last.walked - last.from) * STEP_MS + (last.to !== last.walked ? 700 : 0)
  },
}
