import { bestPokerHand, mask, type Card, type Rng } from '../engine/card-engine'
import { live, startStreet, type BetAction } from '../engine/betting'
import { pokerBet, pokerEquity } from '../engine/ai-bots'
import { checkedOptions, type CardGame } from '../engine/types'
import {
  beginHand, endHand, placeBet, pokerBase, pokerDeadline, pokerEnded, pokerFinish, pokerView, pokerWaiting, postBlinds, seatAfter, tableAction,
  type PokerBase, type TableAction,
} from './poker-common'

export type HoldemState = PokerBase & { community: Card[] }
export type HoldemAction = BetAction | TableAction

const STREETS = ['preflop', 'flop', 'turn', 'river'] as const

function start(state: HoldemState, rng: Rng, now: number) {
  if (!beginHand(state, rng, now)) return
  state.community = []
  for (let round = 0; round < 2; round++) {
    for (const seat of live(state.betting)) state.holes[seat]!.push(state.deck.pop()!)
  }
  state.phase = 'preflop'
  state.since = now
  postBlinds(state)
  progress(state, now)
}

/** After a bet: the next street when this one is done, the showdown after the river, or the pot to the last one in. */
function progress(state: HoldemState, now: number) {
  const players = live(state.betting)
  if (players.length === 1) return endHand(state, now)
  while (state.betting.current < 0) {
    const street = STREETS.indexOf(state.phase as (typeof STREETS)[number])
    if (street === 3) return showdown(state, now)
    state.phase = STREETS[street + 1]!
    state.deck.pop() // The burn card.
    const count = street === 0 ? 3 : 1
    for (let i = 0; i < count; i++) state.community.push({ ...state.deck.pop()!, faceUp: true })
    // Fixed limit doubles the bet on the turn and the river.
    const unit = state.betting.limit === 'fixed' && street >= 1 ? state.big * 2 : state.big
    startStreet(state, seatAfter(state, state.dealer), unit)
  }
}

function showdown(state: HoldemState, now: number) {
  const scores: (number | undefined)[] = []
  const names: Record<number, string> = {}
  for (const seat of live(state.betting)) {
    const value = bestPokerHand([...state.holes[seat]!, ...state.community])
    scores[seat] = value.score
    names[seat] = value.hand
  }
  endHand(state, now, scores, names)
}

export const holdem: CardGame<HoldemState, HoldemAction> = {
  id: 'holdem',
  icon: '♠️',
  gambling: true,
  players: [2, 8],
  options: [
    { key: 'limit', values: ['nolimit', 'potlimit', 'fixed'] },
    { key: 'blinds', values: ['5/10', '10/20', '25/50', '50/100'], initial: '10/20' },
    { key: 'blindTimer', values: [0, 5, 10, 15] },
    { key: 'turnTimer', values: [0, 15, 30] },
  ],

  setup(seats, options, { rng, tokens, now }) {
    const checked = checkedOptions(this.options, options)
    const [small, big] = String(checked.blinds).split('/').map(Number) as [number, number]
    const state: HoldemState = { ...pokerBase(seats, checked, tokens, now, { small, big, ante: 0 }), community: [] }
    start(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    const table = tableAction(state, seat, action, () => start(state, rng, now))
    if (table !== false) return table
    const error = placeBet(state, seat, action as BetAction, now)
    if (!error) progress(state, now)
    return error
  },

  view(state, seat) {
    return { ...pokerView(state, seat), community: mask(state.community, true) }
  },

  waiting: pokerWaiting,

  bot(state, seat, difficulty, rng) {
    if (state.bank.busted[seat]) return { type: 'rebuy' }
    if (state.betting.current !== seat) return undefined
    const opponents = live(state.betting).length - 1
    const equity = pokerEquity(state.holes[seat]!, state.community, opponents, rng, difficulty === 'hard' ? 220 : 100)
    return pokerBet(state, seat, equity, difficulty, rng)
  },

  ended: pokerEnded,
  finish: pokerFinish,
  deadline: pokerDeadline,
}
