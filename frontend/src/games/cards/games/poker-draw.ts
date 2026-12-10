import { evaluateFive, shuffle, type Card, type Rng } from '../engine/card-engine'
import { live, startStreet, type BetAction } from '../engine/betting'
import { pokerBet, pokerEquity } from '../engine/ai-bots'
import { checkedOptions, note, type CardGame, type Difficulty } from '../engine/types'
import {
  beginHand, endHand, placeBet, pokerBase, pokerDeadline, pokerEnded, pokerFinish, pokerView, pokerWaiting, postAntes, postBlinds, seatAfter, tableAction,
  type PokerBase, type TableAction,
} from './poker-common'

export type DrawState = PokerBase & {
  /** The seat to draw, -1 outside the draw. */
  drawing: number
  /** How many cards each seat changed, which everyone sees. */
  changed: (number | null)[]
  muck: Card[]
}
export type DrawAction = BetAction | TableAction | { type: 'discard'; cards: number[] }

const maxDiscard = (state: DrawState) => Number(state.options.maxDiscard)

function start(state: DrawState, rng: Rng, now: number) {
  if (!beginHand(state, rng, now)) return
  state.muck = []
  state.changed = state.seats.map(() => null)
  state.drawing = -1
  for (let round = 0; round < 5; round++) {
    for (const seat of live(state.betting)) state.holes[seat]!.push(state.deck.pop()!)
  }
  state.phase = 'bet1'
  state.since = now
  if (state.options.forced === 'ante') postAntes(state)
  else postBlinds(state)
  progress(state, rng, now)
}

function progress(state: DrawState, rng: Rng, now: number) {
  if (live(state.betting).length === 1) return endHand(state, now)
  if (state.betting.current >= 0 || state.phase === 'draw') return
  if (state.phase === 'bet1') {
    state.phase = 'draw'
    state.drawing = seatAfter(state, state.dealer)
    state.since = now
    return
  }
  const scores: (number | undefined)[] = []
  const names: Record<number, string> = {}
  for (const seat of live(state.betting)) {
    const value = evaluateFive(state.holes[seat]!)
    scores[seat] = value.score
    names[seat] = value.hand
  }
  endHand(state, now, scores, names)
  void rng
}

function discard(state: DrawState, seat: number, ids: number[], rng: Rng, now: number): string | undefined {
  if (state.phase !== 'draw' || state.drawing !== seat) return 'cards.errors.notYourTurn'
  const hand = state.holes[seat]!
  const unique = [...new Set(ids)]
  if (unique.length > maxDiscard(state) || !unique.every(id => hand.some(card => card.id === id))) return 'cards.errors.discardRange'
  state.holes[seat] = hand.filter(card => !unique.includes(card.id))
  state.muck.push(...hand.filter(card => unique.includes(card.id)))
  for (let i = 0; i < unique.length; i++) {
    if (state.deck.length === 0) {
      state.deck = shuffle(state.muck, rng)
      state.muck = []
    }
    state.holes[seat]!.push(state.deck.pop()!)
  }
  state.changed[seat] = unique.length
  note(state, 'cards.events.drew', { who: seat, values: { count: unique.length } })
  // Every player still in draws once; then the second betting round starts left of the button.
  const next = seatAfter(state, seat)
  const first = seatAfter(state, state.dealer)
  if (next === first) {
    state.drawing = -1
    state.phase = 'bet2'
    const unit = state.betting.limit === 'fixed' ? state.betting.unit * 2 : state.betting.unit
    startStreet(state, first, unit)
    state.since = now
    progress(state, rng, now)
  } else {
    state.drawing = next
    state.since = now
  }
  return undefined
}

/** Which cards a bot throws away: it keeps a made hand, four to a flush or a straight, else its pairs or high cards. */
export function drawDiscards(hand: Card[], limit: number, difficulty: Difficulty, rng: Rng): number[] {
  const value = evaluateFive(hand)
  if (['straight', 'flush', 'fullHouse', 'quads', 'straightFlush'].includes(value.hand)) return []
  const counts = new Map<number, number>()
  for (const card of hand) counts.set(card.rank!, (counts.get(card.rank!) ?? 0) + 1)
  let keep = hand.filter(card => counts.get(card.rank!)! >= 2)
  if (keep.length === 0 && difficulty !== 'easy') {
    const suits = new Map<string, Card[]>()
    for (const card of hand) suits.set(card.suit!, [...(suits.get(card.suit!) ?? []), card])
    const flushDraw = [...suits.values()].find(cards => cards.length === 4)
    if (flushDraw) keep = flushDraw
    else {
      const ranks = [...new Set(hand.map(card => card.rank!))].sort((a, b) => a - b)
      for (let low = 0; low + 3 < ranks.length; low++) {
        if (ranks[low + 3]! - ranks[low]! === 3) keep = hand.filter(card => card.rank! >= ranks[low]! && card.rank! <= ranks[low + 3]!)
      }
    }
  }
  if (keep.length === 0) {
    const high = [...hand].sort((a, b) => b.rank! - a.rank!)
    keep = high.slice(0, difficulty === 'easy' ? 1 + rng.int(3) : high[1]!.rank! >= 13 ? 2 : 1)
  }
  return hand.filter(card => !keep.includes(card)).slice(0, limit).map(card => card.id)
}

export const draw: CardGame<DrawState, DrawAction> = {
  id: 'draw',
  icon: '🎴',
  gambling: true,
  players: [2, 6],
  options: [
    { key: 'limit', values: ['nolimit', 'potlimit', 'fixed'] },
    { key: 'forced', values: ['ante', 'blinds'] },
    { key: 'stakes', values: ['5/10', '10/20', '25/50', '50/100'], initial: '10/20' },
    { key: 'maxDiscard', values: [3, 5] },
    { key: 'turnTimer', values: [0, 15, 30] },
  ],

  setup(seats, options, { rng, tokens, now }) {
    const checked = checkedOptions(this.options, options)
    const [small, big] = String(checked.stakes).split('/').map(Number) as [number, number]
    const blinds = checked.forced === 'ante' ? { small: 0, big: 0, ante: small } : { small, big, ante: 0 }
    const state: DrawState = { ...pokerBase(seats, checked, tokens, now, blinds), drawing: -1, changed: [], muck: [] }
    if (checked.forced === 'ante') state.big = 0
    start(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    const table = tableAction(state, seat, action, () => start(state, rng, now))
    if (table !== false) return table
    if (action.type === 'discard') return discard(state, seat, action.cards, rng, now)
    const error = placeBet(state, seat, action as BetAction, now)
    if (!error) progress(state, rng, now)
    return error
  },

  view(state, seat) {
    return { ...pokerView(state, seat), drawing: state.drawing, changed: state.changed, maxDiscard: maxDiscard(state) }
  },

  waiting(state) {
    return state.phase === 'draw' ? [state.drawing] : pokerWaiting(state)
  },

  bot(state, seat, difficulty, rng) {
    if (state.bank.busted[seat]) return { type: 'rebuy' }
    if (state.phase === 'draw') {
      return state.drawing === seat ? { type: 'discard', cards: drawDiscards(state.holes[seat]!, maxDiscard(state), difficulty, rng) } : undefined
    }
    if (state.betting.current !== seat) return undefined
    const opponents = live(state.betting).length - 1
    // Before the draw a hand is worth what it may become: the equity of a hand of five is pessimistic, so it is lifted a little.
    let equity = pokerEquity(state.holes[seat]!, [], opponents, rng, difficulty === 'hard' ? 200 : 90, 0)
    if (state.phase === 'bet1') equity = Math.min(1, equity * 1.15)
    return pokerBet(state, seat, equity, difficulty, rng)
  },

  ended: pokerEnded,
  finish: pokerFinish,

  deadline(state) {
    if (state.phase === 'draw') {
      const seconds = Number(state.options.turnTimer)
      return seconds ? { seat: state.drawing, deadline: state.since + seconds * 1000, action: { type: 'discard', cards: [] } } : undefined
    }
    return pokerDeadline(state)
  },
}
