import { shuffle, type Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

/**
 * Bunny Hill: a path winds up a hill to the clover on top, and under the hill digs a mole. In turn
 * each turns up a card: one, two or three hops for a bunny of their own (a new one from the meadow,
 * or one on the path), squares with a bunny on them not counted; or the mole, which digs to another
 * of the hill's burrows and opens it. A bunny on an open burrow tumbles in and is out of the game
 * (or, with the setting, back in the meadow), as is one that hops onto it. A bunny whose hop ends
 * on the slope slides down it. Every mole also flips the hill: the drawbridge goes up and the slope
 * shuts, or the bridge comes down and the slope opens. No bunny hops past a raised bridge. The
 * first bunny on top wins.
 */
export const PATH = 60
/** The squares the mole can open. */
export const BURROWS = [5, 9, 13, 17, 23, 27, 31, 35, 39, 45, 48, 52, 56] as const
/** The slope: a bunny whose hop ends here slides down to SLIDE_TO, or the next free stone below. */
export const SLIDE = 43
export const SLIDE_TO = 10
/** The drawbridge, over a gully between this stone and the next. */
export const BRIDGE = 33
export type BunnyCard = 1 | 2 | 3 | 'mole'

const DECKS: Record<string, Record<string, number>> = {
  normal: { 1: 8, 2: 7, 3: 5, mole: 6 },
  wild: { 1: 7, 2: 6, 3: 5, mole: 9 },
}

export type BunnyState = BaseState & {
  options: Options
  /** Each seat's bunnies: -1 in the meadow, 1 … PATH on the path, PATH + 1 on top, -2 fallen. */
  bunnies: number[][]
  deck: BunnyCard[]
  /** The card turned up this turn, while a bunny is to be chosen; else the last one. */
  card?: BunnyCard
  /** Grows with every card turned up. */
  cardId: number
  /** Whether the card waits for a bunny to be chosen. */
  choosing: boolean
  /** The burrows open now. */
  open: number[]
  /** Flipped by every mole: true while the drawbridge is up and the slope shut. */
  switched?: boolean
  current: number
  /** to is where the bunny ended; slid the slope it reached first, when it slid down. */
  last?: { seat: number; bunny?: number; from?: number; to?: number; slid?: number; fell?: { seat: number; bunny: number }[] }
  winner?: number
  phase: 'play' | 'over'
}

export type BunnyAction = { type: 'draw' } | { type: 'hop'; bunny: number }

export const TOP = PATH + 1

function newDeck(kind: string, rng: Rng): BunnyCard[] {
  const counts = DECKS[kind] ?? DECKS.normal!
  const cards: BunnyCard[] = []
  for (const [card, count] of Object.entries(counts)) for (let n = 0; n < count; n++) cards.push(card === 'mole' ? 'mole' : (Number(card) as 1 | 2 | 3))
  return shuffle(cards, rng)
}

type Hill = Pick<BunnyState, 'bunnies' | 'switched'>

/**
 * Where a bunny on [from] lands with [hops], squares taken not counted. A raised bridge stops it at
 * the last free stone before it; [from] itself when it cannot move at all.
 */
export function hopTo(state: Hill, from: number, hops: number): number {
  const taken = new Set(state.bunnies.flat().filter((place) => place >= 1 && place <= PATH))
  const start = Math.max(from, 0)
  let at = start
  let free = start
  let left = hops
  while (left > 0 && at < TOP) {
    if (state.switched && at === BRIDGE) return free === start ? from : free
    at++
    if (at === TOP || !taken.has(at)) {
      left--
      free = at
    }
  }
  return at
}

/** Where a bunny on [from] ends after [hops]: [to], and [slid], the slope, when it slides down from there. */
export function landing(state: Hill, from: number, hops: number): { to: number; slid?: number } {
  const to = hopTo(state, from, hops)
  if (to !== SLIDE || state.switched) return { to }
  const taken = new Set(state.bunnies.flat())
  let below = SLIDE_TO
  while (below >= 1 && taken.has(below)) below--
  return { to: below >= 1 ? below : -1, slid: SLIDE }
}

/** The bunnies [seat] may move: one on the path each, and one from the meadow; with a card turned up, those it moves. */
export function hoppers(state: BunnyState, seat: number): number[] {
  const own = state.bunnies[seat]!
  const meadow = own.findIndex((place) => place === -1)
  const card = state.card
  return own.flatMap((place, bunny) => (((place >= 1 && place <= PATH) || bunny === meadow) && (typeof card !== 'number' || hopTo(state, place, card) !== place) ? [bunny] : []))
}

function tumble(state: BunnyState): { seat: number; bunny: number }[] {
  const fell: { seat: number; bunny: number }[] = []
  state.bunnies.forEach((bunnies, seat) => bunnies.forEach((place, bunny) => {
    if (state.open.includes(place)) {
      bunnies[bunny] = state.options.fallen === 'back' ? -1 : -2
      fell.push({ seat, bunny })
    }
  }))
  return fell
}

function endOf(state: BunnyState): GameEnd {
  const best = (seat: number) => Math.max(...state.bunnies[seat]!) * 10 + state.bunnies[seat]!.filter((place) => place !== -2).length
  const order = state.seats.map((_, seat) => seat).sort((a, b) => (a === state.winner ? -1 : b === state.winner ? 1 : best(b) - best(a)))
  return { winners: [state.seats[order[0]!]!.id], losers: order.slice(1).map((seat) => state.seats[seat]!.id), ranking: order.map((seat) => state.seats[seat]!.id) }
}

const alive = (state: BunnyState, seat: number) => state.bunnies[seat]!.some((place) => place !== -2)

function passTurn(state: BunnyState) {
  state.choosing = false
  let next = state.current
  do next = nextSeat(next, state.seats.length)
  while (!alive(state, next) && next !== state.current)
  state.current = next
}

export const bunny: CardGame<BunnyState, BunnyAction> = {
  id: 'bunny',
  icon: '🐰',
  gambling: false,
  players: [2, 4],
  open: true,
  options: [
    { key: 'bunnies', values: [4, 3, 2] },
    { key: 'burrows', values: [1, 2] },
    { key: 'deck', values: ['normal', 'wild'] },
    { key: 'fallen', values: ['gone', 'back'] },
  ],

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    const count = Number(checked.bunnies)
    return {
      seats, events: [], seq: 0, options: checked,
      bunnies: seats.map(() => new Array(count).fill(-1)),
      deck: newDeck(String(checked.deck), rng), cardId: 0, choosing: false,
      open: [BURROWS[rng.int(BURROWS.length)]!].slice(0, Number(checked.burrows)), switched: false,
      current: rng.int(seats.length), phase: 'play',
    }
  },

  act(state, seat, action, rng) {
    if (state.phase !== 'play') return 'cards.errors.over'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    if (action?.type === 'draw') {
      if (state.choosing) return 'cards.errors.notAllowed'
      if (!state.deck.length) state.deck = newDeck(String(state.options.deck), rng)
      const card = state.deck.pop()!
      state.card = card
      state.cardId++
      state.seq++
      if (card === 'mole') {
        // The mole digs on: one burrow opens, and with two open the older one closes.
        const closed = BURROWS.filter((burrow) => !state.open.includes(burrow))
        const opened = closed[rng.int(closed.length)]!
        state.open = [...state.open, opened].slice(-Number(state.options.burrows))
        state.switched = !state.switched
        const fell = tumble(state)
        state.last = { seat, fell }
        note(state, 'bunny.events.mole', { who: seat, values: { count: fell.length } })
        for (const each of fell) note(state, 'bunny.events.fell', { target: each.seat })
        if (!state.bunnies.some((_, other) => alive(state, other))) state.phase = 'over'
        else passTurn(state)
        return undefined
      }
      if (!hoppers(state, seat).length) {
        state.last = { seat }
        passTurn(state)
        return undefined
      }
      state.choosing = true
      return undefined
    }
    if (action?.type === 'hop') {
      if (!state.choosing || typeof state.card !== 'number') return 'cards.errors.notAllowed'
      const which = Number(action.bunny)
      if (!hoppers(state, seat).includes(which)) return 'cards.errors.notAllowed'
      const from = state.bunnies[seat]![which]!
      const { to, slid } = landing(state, from, state.card)
      state.bunnies[seat]![which] = to
      state.seq++
      const fell = tumble(state)
      state.last = { seat, bunny: which, from, to, slid, fell }
      if (slid) note(state, 'bunny.events.slide', { who: seat })
      for (const each of fell) note(state, 'bunny.events.fell', { target: each.seat })
      if (to === TOP) {
        state.winner = seat
        state.phase = 'over'
        note(state, 'bunny.events.top', { who: seat })
        return undefined
      }
      if (!state.bunnies.some((_, other) => alive(state, other))) {
        state.phase = 'over'
        return undefined
      }
      passTurn(state)
      return undefined
    }
    return 'cards.errors.notAllowed'
  },

  view: (state) => ({ ...state, deck: undefined, left: state.deck.length }),
  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat, difficulty, rng) => bunnyBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? endOf(state) : undefined),
  finish(state) {
    state.phase = 'over'
    return endOf(state)
  },
  minThinkingMs: (state) => (state.choosing ? 800 : 900),
}

/** A bot's bunny: easy ones hop any; the others reach the top when they can and keep off burrows. */
export function bunnyBot(state: BunnyState, seat: number, difficulty: Difficulty, rng: Rng): BunnyAction | undefined {
  if (state.phase !== 'play' || state.current !== seat) return undefined
  if (!state.choosing) return { type: 'draw' }
  const choices = hoppers(state, seat)
  if (!choices.length || typeof state.card !== 'number') return undefined
  if (difficulty === 'easy') return { type: 'hop', bunny: choices[rng.int(choices.length)]! }
  let best = choices[0]!
  let bestValue = -Infinity
  for (const which of choices) {
    const from = state.bunnies[seat]![which]!
    const { to } = landing(state, from, state.card)
    let value = to === TOP ? 1000 : to
    if (state.open.includes(to)) value -= 500
    else if ((BURROWS as readonly number[]).includes(to)) value -= difficulty === 'hard' ? 9 : 4
    if ((BURROWS as readonly number[]).includes(from)) value += difficulty === 'hard' ? 7 : 3
    // Hard bots keep a second bunny coming rather than one alone up front.
    if (difficulty === 'hard' && from < 0 && state.bunnies[seat]!.filter((place) => place >= 1).length < 2) value += 4
    value += rng.next()
    if (value > bestValue) {
      bestValue = value
      best = which
    }
  }
  return { type: 'hop', bunny: best }
}
