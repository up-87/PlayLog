import type { Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

/**
 * Liar's Dice: everyone shakes five dice under a cup and looks only at their own. In turn each bids
 * how many dice of a face lie on the whole table, at least: more dice, or as many of a higher face.
 * Or calls the last bid a lie: the cups come up, and whoever was wrong loses a die. "Spot on" says
 * the bid is exact: right, and everyone else loses a die; wrong, and the caller does. With ones
 * wild (the default) a one counts as every face, and no one bids on ones. The last with dice wins.
 */
export type Bid = { seat: number; quantity: number; face: number }
export type Reveal = { kind: 'liar' | 'spot'; caller: number; bid: Bid; count: number; losers: number[] }

export type LiarsState = BaseState & {
  options: Options
  dice: number[][]
  phase: 'bid' | 'reveal' | 'over'
  current: number
  bid?: Bid
  /** Every bid of this round, oldest first, for the board's trail. */
  bids: Bid[]
  reveal?: Reveal
  round: number
  since: number
  /** The order seats ran out of dice, first out first. */
  out: number[]
}

export type LiarsAction = { type: 'bid'; quantity: number; face: number } | { type: 'liar' } | { type: 'spot' } | { type: 'continue' }

const REVEAL_MS = 5200
const wild = (state: LiarsState) => state.options.wild === true
const alive = (state: LiarsState) => state.dice.map((dice, seat) => (dice.length ? seat : -1)).filter((seat) => seat >= 0)
export const totalDice = (state: LiarsState) => state.dice.reduce((sum, dice) => sum + dice.length, 0)

/** How many dice on the table show [face], ones counting along when wild. */
export function countFace(state: LiarsState, face: number): number {
  return state.dice.flat().filter((die) => die === face || (wild(state) && die === 1 && face !== 1)).length
}

/** Whether [bid] is higher than [last]: more dice, or as many of a higher face. */
export function raises(bid: { quantity: number; face: number }, last: Bid | undefined, isWild: boolean): boolean {
  if (bid.face < (isWild ? 2 : 1) || bid.face > 6 || !Number.isInteger(bid.quantity) || bid.quantity < 1) return false
  if (!last) return true
  return bid.quantity > last.quantity || (bid.quantity === last.quantity && bid.face > last.face)
}

function roll(state: LiarsState, rng: Rng, now: number) {
  state.dice = state.dice.map((dice) => dice.map(() => 1 + rng.int(6)).sort())
  state.bid = undefined
  state.bids = []
  state.reveal = undefined
  state.phase = 'bid'
  state.round++
  state.since = now
}

function next(state: LiarsState, seat: number): number {
  let at = seat
  do at = nextSeat(at, state.seats.length)
  while (!state.dice[at]!.length && at !== seat)
  return at
}

function settle(state: LiarsState, kind: 'liar' | 'spot', caller: number, now: number) {
  const bid = state.bid!
  const count = countFace(state, bid.face)
  let losers: number[]
  if (kind === 'liar') losers = [count >= bid.quantity ? caller : bid.seat]
  else losers = count === bid.quantity ? alive(state).filter((seat) => seat !== caller) : [caller]
  state.reveal = { kind, caller, bid, count, losers }
  state.phase = 'reveal'
  state.since = now
  note(state, kind === 'liar' ? 'cards.events.callsLiar' : 'cards.events.callsSpot', { who: caller, target: bid.seat })
}

function afterReveal(state: LiarsState, rng: Rng, now: number) {
  const reveal = state.reveal!
  for (const loser of reveal.losers) {
    state.dice[loser]!.pop()
    if (!state.dice[loser]!.length) {
      state.out.push(loser)
      note(state, 'cards.events.eliminated', { who: loser })
    } else note(state, 'cards.events.losesDie', { who: loser })
  }
  if (alive(state).length <= 1) {
    state.phase = 'over'
    return
  }
  // The one who lost a die starts; out of dice, the next one on.
  const first = reveal.losers[0]!
  state.current = state.dice[first]!.length ? first : next(state, first)
  roll(state, rng, now)
}

function ending(state: LiarsState): GameEnd {
  const ids = state.seats.map((seat) => seat.id)
  const standing = alive(state).sort((a, b) => state.dice[b]!.length - state.dice[a]!.length)
  const ranking = [...standing, ...[...state.out].reverse()].map((seat) => ids[seat]!)
  const winners = standing.length === 1 ? [ids[standing[0]!]!] : []
  return { winners, losers: ids.filter((id) => !winners.includes(id)), ranking }
}

export const liarsDice: CardGame<LiarsState, LiarsAction> = {
  id: 'liarsdice',
  icon: '🎲',
  gambling: false,
  players: [2, 6],
  options: [
    { key: 'wild', values: [true, false] },
    { key: 'spotOn', values: [true, false] },
    { key: 'dice', values: [5, 3, 4, 6] },
  ],

  setup(seats, options, { rng, now }) {
    const checked = checkedOptions(this.options, options)
    const state: LiarsState = {
      seats, events: [], seq: 0, options: checked,
      dice: seats.map(() => new Array(Number(checked.dice)).fill(1)),
      phase: 'bid', current: rng.int(seats.length), bids: [], round: 0, since: now, out: [],
    }
    roll(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    if (action?.type === 'continue') {
      if (state.phase !== 'reveal') return 'cards.errors.notNow'
      afterReveal(state, rng, now)
      return undefined
    }
    if (state.phase !== 'bid') return 'cards.errors.notNow'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    if (action?.type === 'bid') {
      const bid = { seat, quantity: Number(action.quantity), face: Number(action.face) }
      if (!raises(bid, state.bid, wild(state)) || bid.quantity > totalDice(state)) return 'cards.errors.notAllowed'
      state.bid = bid
      state.bids.push(bid)
      note(state, 'cards.events.bids', { who: seat, values: { quantity: bid.quantity, face: bid.face } })
      state.current = next(state, seat)
      return undefined
    }
    if (action?.type === 'liar' || (action?.type === 'spot' && state.options.spotOn === true)) {
      if (!state.bid) return 'cards.errors.notNow'
      settle(state, action.type, seat, now)
      return undefined
    }
    return 'cards.errors.notAllowed'
  },

  view(state, seat) {
    const open = state.phase !== 'bid'
    return {
      phase: state.phase,
      dice: state.dice.map((dice, index) => (open || index === seat ? dice : dice.map(() => null))),
      counts: state.dice.map((dice) => dice.length),
      current: state.current,
      bid: state.bid,
      bids: state.bids,
      reveal: state.reveal,
      round: state.round,
      total: totalDice(state),
      wild: wild(state),
      spotOn: state.options.spotOn === true,
    }
  },

  waiting: (state) => (state.phase === 'bid' ? [state.current] : []),

  bot(state, seat, difficulty, rng) {
    return liarsBot(state, seat, difficulty, rng)
  },

  ended: (state) => (state.phase === 'over' ? ending(state) : undefined),

  finish(state) {
    state.phase = 'over'
    return ending(state)
  },

  deadline(state) {
    return state.phase === 'reveal' ? { seat: -1, deadline: state.since + REVEAL_MS, action: { type: 'continue' } } : undefined
  },

  minThinkingMs: () => 900,
}

/** The chance that at least [need] of [unknown] dice show a face, each with chance [p]. */
export function atLeast(need: number, unknown: number, p: number): number {
  if (need <= 0) return 1
  if (need > unknown) return 0
  let total = 0
  let term = Math.pow(1 - p, unknown)
  for (let k = 0; k <= unknown; k++) {
    if (k >= need) total += term
    term = (term * (unknown - k) * p) / ((k + 1) * (1 - p))
  }
  return Math.min(1, total)
}

/** The chance that exactly [need] of [unknown] dice show a face. */
function exactly(need: number, unknown: number, p: number): number {
  if (need < 0 || need > unknown) return 0
  return atLeast(need, unknown, p) - atLeast(need + 1, unknown, p)
}

/**
 * A bot: it weighs each bid by its own dice and the odds of the rest, calls a lie once the bid is
 * less likely than its nerve allows, says "spot on" when exactness is likely, and otherwise makes
 * the likeliest small raise, now and then a bluff on a face it does not hold. Easy bots misjudge.
 */
export function liarsBot(state: LiarsState, seat: number, difficulty: Difficulty, rng: Rng): LiarsAction | undefined {
  if (state.phase !== 'bid' || state.current !== seat) return undefined
  const mine = state.dice[seat]!
  const isWild = wild(state)
  const unknown = totalDice(state) - mine.length
  const p = isWild ? 1 / 3 : 1 / 6
  const held = (face: number) => mine.filter((die) => die === face || (isWild && die === 1 && face !== 1)).length
  const chance = (quantity: number, face: number) => atLeast(quantity - held(face), unknown, face === 1 && isWild ? 1 / 6 : p)
  const noise = difficulty === 'easy' ? 0.25 : difficulty === 'medium' ? 0.1 : 0.03
  const jitter = () => (rng.next() - 0.5) * noise * 2
  const last = state.bid
  if (last) {
    const truth = chance(last.quantity, last.face) + jitter()
    if (state.options.spotOn === true && difficulty !== 'easy') {
      const exact = exactly(last.quantity - held(last.face), unknown, p)
      if (exact > 0.38 && rng.next() < 0.6) return { type: 'spot' }
    }
    const nerve = difficulty === 'hard' ? 0.45 : 0.38
    if (truth < nerve) return { type: 'liar' }
  }
  // The smallest raise on each face, then the likeliest of them; a bluff now and then.
  const options: { quantity: number; face: number; odds: number }[] = []
  for (let face = isWild ? 2 : 1; face <= 6; face++) {
    let quantity = last ? (face > last.face ? last.quantity : last.quantity + 1) : Math.max(1, Math.round(unknown * p * 0.8) + held(face) - 1)
    quantity = Math.max(1, quantity)
    if (quantity > totalDice(state)) continue
    options.push({ quantity, face, odds: chance(quantity, face) + jitter() })
  }
  if (!options.length) return { type: 'liar' }
  options.sort((a, b) => b.odds - a.odds)
  const bluff = difficulty !== 'easy' && rng.next() < 0.12 && options.length > 1
  const pick = bluff ? options[1 + rng.int(Math.min(2, options.length - 1))]! : options[0]!
  if (last && pick.odds < 0.3 && rng.next() < 0.7) return { type: 'liar' }
  return { type: 'bid', quantity: pick.quantity, face: pick.face }
}
