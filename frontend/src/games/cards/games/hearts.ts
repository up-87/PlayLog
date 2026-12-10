import { mask, shuffle, standardDeck, type Card, type Rng, type Suit } from '../engine/card-engine'
import { checkedOptions, endByScore, nextSeat, note, type BaseState, type CardGame, type Difficulty, type Options } from '../engine/types'

export type HeartsState = BaseState & {
  options: Options
  hands: Card[][]
  phase: 'pass' | 'play' | 'trickDone' | 'handOver' | 'over'
  /** The cards each seat chose to pass, null while it has not. */
  passes: (number[] | null)[]
  trick: { seat: number; card: Card }[]
  current: number
  taken: Card[][]
  scores: number[]
  handScores: number[]
  broken: boolean
  tricks: number
  hand: number
  since: number
}

export type HeartsAction = { type: 'pass'; cards: number[] } | { type: 'play'; card: number } | { type: 'continue' }

const TRICK_PAUSE = 1400
const HAND_PAUSE = 6000
/** Passing to the left, right, across, then keeping; again from the left. */
export const PASS_DIRECTIONS = ['left', 'right', 'across', 'hold'] as const
export const passDirection = (state: HeartsState) => PASS_DIRECTIONS[(state.hand - 1) % 4]!
const isQueen = (card: Card) => card.suit === 'S' && card.rank === 12
const isJack = (card: Card) => card.suit === 'D' && card.rank === 11
const points = (card: Card) => (card.suit === 'H' ? 1 : isQueen(card) ? 13 : 0)

function deal(state: HeartsState, rng: Rng, now: number) {
  const deck = shuffle(standardDeck(), rng)
  state.hands = state.seats.map((_, seat) => deck.slice(seat * 13, seat * 13 + 13))
  for (const hand of state.hands) sortHand(hand)
  state.taken = state.seats.map(() => [])
  state.trick = []
  state.broken = false
  state.tricks = 0
  state.since = now
  state.passes = state.seats.map(() => null)
  if (passDirection(state) === 'hold') startPlay(state)
  else state.phase = 'pass'
}

function sortHand(hand: Card[]) {
  const order: Suit[] = ['C', 'D', 'S', 'H']
  hand.sort((a, b) => order.indexOf(a.suit!) - order.indexOf(b.suit!) || a.rank! - b.rank!)
}

function startPlay(state: HeartsState) {
  state.phase = 'play'
  state.current = state.hands.findIndex(hand => hand.some(card => card.suit === 'C' && card.rank === 2))
}

function receiver(state: HeartsState, seat: number) {
  const offset = { left: 1, right: 3, across: 2, hold: 0 }[passDirection(state)]
  return (seat + offset) % 4
}

/** The cards [seat] may play now: 2♣ to open, the led suit if it can, no points on the first trick, hearts led only once broken. */
export function legalCards(state: HeartsState, seat: number): Card[] {
  const hand = state.hands[seat]!
  if (state.phase !== 'play' || state.current !== seat) return []
  const first = state.tricks === 0
  if (state.trick.length === 0) {
    if (first) return hand.filter(card => card.suit === 'C' && card.rank === 2)
    const notHearts = hand.filter(card => card.suit !== 'H')
    return state.broken || notHearts.length === 0 ? hand : notHearts
  }
  const led = state.trick[0]!.card.suit
  const following = hand.filter(card => card.suit === led)
  if (following.length) return following
  if (first) {
    const harmless = hand.filter(card => points(card) === 0)
    if (harmless.length) return harmless
  }
  return hand
}

function completeTrick(state: HeartsState, rng: Rng, now: number) {
  const led = state.trick[0]!.card.suit
  const winner = state.trick.filter(play => play.card.suit === led).sort((a, b) => b.card.rank! - a.card.rank!)[0]!.seat
  state.taken[winner]!.push(...state.trick.map(play => play.card))
  state.tricks++
  state.current = winner
  state.trick = []
  if (state.tricks < 13) {
    state.phase = 'play'
    return
  }
  // The hand is over: hearts count one each, the queen of spades 13, the jack of diamonds -10 where it counts.
  const taken = state.taken.map(cards => cards.reduce((sum, card) => sum + points(card), 0))
  const jack = state.options.jackBonus === true
  const moon = taken.findIndex(total => total === 26)
  state.handScores = taken.map((total, seat) => {
    const bonus = jack && state.taken[seat]!.some(isJack) ? -10 : 0
    if (moon >= 0) return (seat === moon ? 0 : 26) + bonus
    return total + bonus
  })
  if (moon >= 0) note(state, 'cards.events.moon', { who: moon })
  state.handScores.forEach((score, seat) => { state.scores[seat]! += score })
  state.phase = state.scores.some(score => score >= Number(state.options.target)) ? 'over' : 'handOver'
  state.since = now
  void rng
}

export const hearts: CardGame<HeartsState, HeartsAction> = {
  id: 'hearts',
  icon: '♥️',
  gambling: false,
  players: [4, 4],
  options: [
    { key: 'target', values: [50, 100], initial: 100 },
    { key: 'jackBonus', values: [false, true] },
    { key: 'queenBreaks', values: [true, false] },
  ],

  setup(seats, options, { rng, now }) {
    const state: HeartsState = {
      seats, events: [], seq: 0,
      options: checkedOptions(this.options, options),
      hands: [], phase: 'pass', passes: [], trick: [], current: 0, taken: [],
      scores: seats.map(() => 0), handScores: seats.map(() => 0),
      broken: false, tricks: 0, hand: 1, since: now,
    }
    deal(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    switch (action.type) {
      case 'pass': {
        if (state.phase !== 'pass' || state.passes[seat]) return 'cards.errors.notNow'
        const ids = [...new Set(action.cards)]
        if (ids.length !== 3 || !ids.every(id => state.hands[seat]!.some(card => card.id === id))) return 'cards.errors.passThree'
        state.passes[seat] = ids
        if (state.passes.every(Boolean)) {
          const passed = state.passes.map((chosen, from) => state.hands[from]!.filter(card => chosen!.includes(card.id)))
          state.hands = state.hands.map((hand, from) => hand.filter(card => !state.passes[from]!.includes(card.id)))
          passed.forEach((cards, from) => state.hands[receiver(state, from)]!.push(...cards))
          for (const hand of state.hands) sortHand(hand)
          note(state, 'cards.events.passed')
          startPlay(state)
        }
        return undefined
      }
      case 'continue':
        if (state.phase === 'trickDone') {
          completeTrick(state, rng, now)
          return undefined
        }
        if (state.phase === 'handOver') {
          state.hand++
          deal(state, rng, now)
          return undefined
        }
        return 'cards.errors.notNow'
      case 'play': {
        const card = legalCards(state, seat).find(each => each.id === action.card)
        if (!card) return state.current === seat ? 'cards.errors.cannotPlay' : 'cards.errors.notYourTurn'
        state.hands[seat] = state.hands[seat]!.filter(each => each.id !== card.id)
        state.trick.push({ seat, card: { ...card, faceUp: true } })
        if (card.suit === 'H' || (isQueen(card) && state.options.queenBreaks === true)) {
          if (!state.broken) note(state, 'cards.events.heartsBroken', { who: seat })
          state.broken = true
        }
        if (state.trick.length === 4) {
          state.phase = 'trickDone'
          state.since = now
          state.current = -1
        } else state.current = nextSeat(seat, 4)
        return undefined
      }
    }
  },

  view(state, seat) {
    const led = state.trick[0]?.card.suit
    const winner = state.phase === 'trickDone'
      ? state.trick.filter(play => play.card.suit === led).sort((a, b) => b.card.rank! - a.card.rank!)[0]!.seat
      : -1
    return {
      phase: state.phase,
      hands: state.hands.map((cards, index) => mask(cards, index === seat)),
      counts: state.hands.map(cards => cards.length),
      trick: state.trick,
      trickWinner: winner,
      current: state.current,
      passed: state.passes.map(Boolean),
      direction: passDirection(state),
      legal: seat >= 0 ? legalCards(state, seat).map(card => card.id) : [],
      taken: state.taken.map(cards => cards.reduce((sum, card) => sum + points(card), 0)),
      scores: state.scores,
      handScores: state.handScores,
      broken: state.broken,
      hand: state.hand,
      target: Number(state.options.target),
    }
  },

  waiting(state) {
    if (state.phase === 'pass') return state.seats.map((_, seat) => seat).filter(seat => !state.passes[seat])
    return state.phase === 'play' ? [state.current] : []
  },

  bot(state, seat, difficulty, rng) {
    return heartsBot(state, seat, difficulty, rng)
  },

  ended(state) {
    return state.phase === 'over' ? endByScore(state.seats, state.scores, false) : undefined
  },

  finish(state) {
    state.phase = 'over'
    return endByScore(state.seats, state.scores, false)
  },

  deadline(state) {
    if (state.phase === 'trickDone') return { seat: -1, deadline: state.since + TRICK_PAUSE, action: { type: 'continue' } }
    if (state.phase === 'handOver') return { seat: -1, deadline: state.since + HAND_PAUSE, action: { type: 'continue' } }
    return undefined
  },
}

/** Whether a hard bot goes for all the points: most hearts, the high ones, and the queen of spades covered. */
function shootsMoon(hand: Card[]) {
  const hearts = hand.filter(card => card.suit === 'H')
  const high = hearts.filter(card => card.rank! >= 12).length
  const spades = hand.filter(card => card.suit === 'S' && card.rank! >= 12).length
  return hearts.length >= 6 && high >= 3 && spades >= 1
}

/**
 * A Hearts bot: it passes its dangerous cards, dumps the queen of spades and high hearts once it
 * cannot follow, ducks under a trick that holds points, and on hard tries to shoot the moon with
 * a hand of high hearts and spades.
 */
export function heartsBot(state: HeartsState, seat: number, difficulty: Difficulty, rng: Rng): HeartsAction | undefined {
  const hand = state.hands[seat]!
  if (state.phase === 'pass') {
    if (state.passes[seat]) return undefined
    if (difficulty === 'easy') return { type: 'pass', cards: shuffle([...hand], rng).slice(0, 3).map(card => card.id) }
    const danger = (card: Card) => (isQueen(card) ? 100 : card.suit === 'S' && card.rank! > 12 ? 90 : card.suit === 'H' ? 40 + card.rank! : card.rank!)
    return { type: 'pass', cards: [...hand].sort((a, b) => danger(b) - danger(a)).slice(0, 3).map(card => card.id) }
  }
  if (state.phase !== 'play' || state.current !== seat) return undefined
  const legal = legalCards(state, seat)
  if (legal.length === 1 || difficulty === 'easy') return { type: 'play', card: legal[rng.int(legal.length)]!.id }
  const low = (cards: Card[]) => [...cards].sort((a, b) => a.rank! - b.rank!)
  const moon = difficulty === 'hard' && shootsMoon([...hand, ...state.taken[seat]!]) && state.taken.every((cards, other) => other === seat || cards.every(card => points(card) === 0))
  if (state.trick.length === 0) {
    if (moon) return { type: 'play', card: low(legal).pop()!.id }
    // Lead low, from a suit that is not hearts where possible, and never the queen of spades.
    const safe = legal.filter(card => !isQueen(card) && !(card.suit === 'S' && card.rank! > 12))
    return { type: 'play', card: low(safe.length ? safe : legal)[0]!.id }
  }
  const led = state.trick[0]!.card.suit
  const following = legal[0]!.suit === led
  const high = Math.max(...state.trick.filter(play => play.card.suit === led).map(play => play.card.rank!))
  const trickPoints = state.trick.reduce((sum, play) => sum + points(play.card), 0)
  if (!following) {
    if (moon) return { type: 'play', card: low(legal.filter(card => points(card) === 0).length ? legal.filter(card => points(card) === 0) : legal)[0]!.id }
    const queen = legal.find(isQueen)
    if (queen) return { type: 'play', card: queen.id }
    const heartsLeft = low(legal.filter(card => card.suit === 'H'))
    if (heartsLeft.length) return { type: 'play', card: heartsLeft.pop()!.id }
    return { type: 'play', card: low(legal).pop()!.id }
  }
  if (moon) return { type: 'play', card: low(legal).pop()!.id }
  const under = low(legal.filter(card => card.rank! < high))
  const last = state.trick.length === 3
  if (under.length && (trickPoints > 0 || !last || difficulty === 'hard')) {
    // The highest card that still loses the trick.
    return { type: 'play', card: under.pop()!.id }
  }
  // Taking the trick anyway: when last and it holds no points, with the highest card that is not the queen.
  if (last && trickPoints === 0) {
    const notQueen = legal.filter(card => !isQueen(card))
    return { type: 'play', card: low(notQueen.length ? notQueen : legal).pop()!.id }
  }
  return { type: 'play', card: low(legal)[0]!.id }
}
