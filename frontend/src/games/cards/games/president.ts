import { mask, shuffle, standardDeck, type Card, type Rng } from '../engine/card-engine'
import { checkedOptions, endByScore, nextSeat, note, type BaseState, type CardGame, type Difficulty, type Options } from '../engine/types'

export type PresidentState = BaseState & {
  options: Options
  hands: Card[][]
  /** The plays on the table since it was last cleared, the newest last. */
  pile: { seat: number; cards: Card[] }[]
  current: number
  passed: boolean[]
  /** Seats in the order they ran out of cards this round. */
  finished: number[]
  revolution: boolean
  round: number
  scores: number[]
  /** The places of the last round, best first, for the swap. */
  lastPlaces: number[]
  phase: 'play' | 'roundOver' | 'over'
  since: number
}

export type PresidentAction = { type: 'play'; cards: number[] } | { type: 'pass' } | { type: 'next' }

const PAUSE = 6000
/** How strong a rank is: 3 lowest, then up to the ace, and 2 above all; a revolution turns it round. */
export const power = (state: Pick<PresidentState, 'revolution'>, rank: number) => {
  const plain = rank === 2 ? 15 : rank
  return state.revolution ? 20 - plain : plain
}
const active = (state: PresidentState) => state.seats.map((_, seat) => seat).filter(seat => !state.finished.includes(seat))
const lastPlay = (state: PresidentState) => state.pile[state.pile.length - 1]

function deal(state: PresidentState, rng: Rng) {
  const deck = shuffle(standardDeck(), rng)
  state.hands = state.seats.map(() => [])
  deck.forEach((card, index) => state.hands[index % state.seats.length]!.push(card))
  state.pile = []
  state.passed = state.seats.map(() => false)
  state.finished = []
  state.revolution = false
  state.phase = 'play'
  for (const hand of state.hands) hand.sort((a, b) => power(state, a.rank!) - power(state, b.rank!))
  if (state.lastPlaces.length) {
    swapCards(state)
    // The last of the previous round opens.
    state.current = state.lastPlaces[state.lastPlaces.length - 1]!
  } else {
    state.current = state.hands.findIndex(hand => hand.some(card => card.rank === 3 && card.suit === 'C'))
  }
}

/** The worst places give their best cards to the best places, who give back their worst. */
function swapCards(state: PresidentState) {
  const places = state.lastPlaces
  const count = Number(state.options.swap)
  const pairs: [number, number, number][] = [[places[0]!, places[places.length - 1]!, count]]
  if (count === 2 && places.length >= 4) pairs.push([places[1]!, places[places.length - 2]!, 1])
  for (const [top, bottom, cards] of pairs) {
    const byPower = (hand: Card[]) => [...hand].sort((a, b) => power(state, a.rank!) - power(state, b.rank!))
    const best = byPower(state.hands[bottom]!).slice(-cards)
    const worst = byPower(state.hands[top]!).slice(0, cards)
    state.hands[bottom] = state.hands[bottom]!.filter(card => !best.includes(card)).concat(worst)
    state.hands[top] = state.hands[top]!.filter(card => !worst.includes(card)).concat(best)
    note(state, 'cards.events.swappedCards', { who: bottom, target: top, values: { count: cards } })
  }
  for (const hand of state.hands) hand.sort((a, b) => power(state, a.rank!) - power(state, b.rank!))
}

/** Whether [cards] may go on the pile now: one rank, as many as the play before, and higher (or equal, with equal-rank skip). */
export function presidentValid(state: PresidentState, cards: Card[]): boolean {
  if (cards.length === 0 || cards.some(card => card.rank !== cards[0]!.rank)) return false
  const last = lastPlay(state)
  if (!last) return true
  if (cards.length !== last.cards.length) return false
  const mine = power(state, cards[0]!.rank!)
  const theirs = power(state, last.cards[0]!.rank!)
  return mine > theirs || (mine === theirs && state.options.equalSkip === true)
}

/** The next seat still holding cards after [seat]. */
function nextActive(state: PresidentState, seat: number) {
  let next = seat
  do next = nextSeat(next, state.seats.length)
  while (state.finished.includes(next) && state.finished.length < state.seats.length)
  return next
}

function clearPile(state: PresidentState, leader: number) {
  state.pile = []
  state.passed.fill(false)
  state.current = state.finished.includes(leader) ? nextActive(state, leader) : leader
  note(state, 'cards.events.cleared', { who: leader })
}

function endRound(state: PresidentState, now: number) {
  const last = active(state)
  state.finished.push(...last)
  const count = state.seats.length
  state.finished.forEach((seat, place) => { state.scores[seat]! += count - 1 - place })
  state.lastPlaces = [...state.finished]
  note(state, 'cards.events.roundOver', { who: state.finished[0] })
  state.phase = state.round >= Number(state.options.rounds) ? 'over' : 'roundOver'
  state.since = now
}

export const president: CardGame<PresidentState, PresidentAction> = {
  id: 'president',
  icon: '👑',
  gambling: false,
  players: [3, 8],
  options: [
    { key: 'rounds', values: [1, 3, 5], initial: 3 },
    { key: 'revolution', values: [true, false] },
    { key: 'twosClear', values: [true, false] },
    { key: 'equalSkip', values: [false, true] },
    { key: 'swap', values: [1, 2], initial: 2 },
  ],

  setup(seats, options, { rng, now }) {
    const state: PresidentState = {
      seats, events: [], seq: 0,
      options: checkedOptions(this.options, options),
      hands: [], pile: [], current: 0, passed: [], finished: [], revolution: false,
      round: 1, scores: seats.map(() => 0), lastPlaces: [], phase: 'play', since: now,
    }
    deal(state, rng)
    return state
  },

  act(state, seat, action, rng, now) {
    if (action.type === 'next') {
      if (state.phase !== 'roundOver') return 'cards.errors.notNow'
      state.round++
      deal(state, rng)
      return undefined
    }
    if (state.phase !== 'play' || state.current !== seat) return 'cards.errors.notYourTurn'
    if (action.type === 'pass') {
      if (!lastPlay(state)) return 'cards.errors.mustLead'
      state.passed[seat] = true
      note(state, 'cards.events.pass', { who: seat })
      const leader = lastPlay(state)!.seat
      // Once everyone else still in has passed, the last to play leads anew.
      const waiting = active(state).filter(other => other !== leader && !state.passed[other])
      if (waiting.length === 0) clearPile(state, leader)
      else state.current = nextActive(state, seat)
      return undefined
    }
    const hand = state.hands[seat]!
    const cards = action.cards.map(id => hand.find(card => card.id === id)).filter((card): card is Card => !!card)
    if (cards.length !== action.cards.length || new Set(action.cards).size !== cards.length) return 'cards.errors.notYourCard'
    if (!presidentValid(state, cards)) return 'cards.errors.cannotPlay'
    const previous = lastPlay(state)
    const equal = previous && power(state, previous.cards[0]!.rank!) === power(state, cards[0]!.rank!)
    state.hands[seat] = hand.filter(card => !cards.includes(card))
    state.pile.push({ seat, cards: cards.map(card => ({ ...card, faceUp: true })) })
    note(state, 'cards.events.playedSet', { who: seat, values: { count: cards.length } })
    if (cards.length === 4 && state.options.revolution === true) {
      state.revolution = !state.revolution
      for (const each of state.hands) each.sort((a, b) => power(state, a.rank!) - power(state, b.rank!))
      note(state, 'cards.events.revolution', { who: seat })
    }
    if (state.hands[seat]!.length === 0) {
      state.finished.push(seat)
      note(state, 'cards.events.finished', { who: seat, values: { place: state.finished.length } })
      if (active(state).length <= 1) {
        endRound(state, now)
        return undefined
      }
    }
    if (cards[0]!.rank === 2 && state.options.twosClear === true && !state.revolution) {
      clearPile(state, seat)
      return undefined
    }
    state.passed.fill(false)
    let next = nextActive(state, seat)
    if (equal && state.options.equalSkip === true) {
      note(state, 'cards.events.skipped', { target: next })
      next = nextActive(state, next)
    }
    state.current = next
    // Back at the one who played last: nobody could answer, so the pile clears for them.
    if (next === seat) clearPile(state, seat)
    return undefined
  },

  view(state, seat) {
    return {
      phase: state.phase,
      hands: state.hands.map((cards, index) => mask(cards, index === seat)),
      counts: state.hands.map(cards => cards.length),
      pile: state.pile,
      current: state.current,
      passed: state.passed,
      finished: state.finished,
      revolution: state.revolution,
      round: state.round,
      rounds: Number(state.options.rounds),
      scores: state.scores,
      lastPlaces: state.lastPlaces,
    }
  },

  waiting(state) {
    return state.phase === 'play' ? [state.current] : []
  },

  bot(state, seat, difficulty, rng) {
    if (state.phase !== 'play' || state.current !== seat) return undefined
    return presidentBot(state, seat, difficulty, rng)
  },

  ended(state) {
    return state.phase === 'over' ? endByScore(state.seats, state.scores) : undefined
  },

  finish(state) {
    state.phase = 'over'
    return endByScore(state.seats, state.scores)
  },

  deadline(state) {
    return state.phase === 'roundOver' ? { seat: -1, deadline: state.since + PAUSE, action: { type: 'next' } } : undefined
  },
}

/** A President bot: it plays its lowest set that beats the pile, keeps 2s (and on hard its sets) for later, and leads its lowest full set. */
export function presidentBot(state: PresidentState, seat: number, difficulty: Difficulty, rng: Rng): PresidentAction {
  const hand = state.hands[seat]!
  const groups = new Map<number, Card[]>()
  for (const card of hand) groups.set(card.rank!, [...(groups.get(card.rank!) ?? []), card])
  const last = lastPlay(state)
  const need = last?.cards.length
  const options: Card[][] = []
  for (const cards of groups.values()) {
    if (need === undefined) options.push(cards)
    else if (cards.length >= need) options.push(cards.slice(0, need))
  }
  const valid = options.filter(cards => presidentValid(state, cards)).sort((a, b) => power(state, a[0]!.rank!) - power(state, b[0]!.rank!))
  if (valid.length === 0) return { type: 'pass' }
  if (difficulty === 'easy') return { type: 'play', cards: valid[rng.int(valid.length)]!.map(card => card.id) }
  const endgame = hand.length <= 4
  const keeps = (cards: Card[]) => {
    const strong = power(state, cards[0]!.rank!) >= power(state, 14)
    const breaksSet = need !== undefined && groups.get(cards[0]!.rank!)!.length > need
    return !endgame && (strong || (difficulty === 'hard' && breaksSet))
  }
  const preferred = valid.find(cards => !keeps(cards))
  if (preferred) return { type: 'play', cards: preferred.map(card => card.id) }
  // Only strong cards left: lead them anyway; on an open pile hard bots wait for a better moment.
  if (!last || difficulty === 'medium' || rng.next() < 0.3) return { type: 'play', cards: valid[0]!.map(card => card.id) }
  return { type: 'pass' }
}
