import { mask, shuffle, standardDeck, type Card, type Rng } from '../engine/card-engine'
import { CLEARED_MS, checkedOptions, endByScore, nextSeat, note, type BaseState, type CardGame, type Difficulty, type Options } from '../engine/types'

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
  /** The cards changing hands before a round: each giver confirms theirs, and they change hands once all have. */
  trades: Trade[]
  /** The ids each seat got in the swap, marked in its hand until it first plays. */
  received: number[][]
  /** What each seat gave and got in this round's swap, for it to look back on. */
  swapped?: { gave: Card[]; got: Card[] }[]
  /** The pile last cleared, and why: it stays in sight until the next play, so all see who cleared it (a 2, or everyone passing). */
  cleared: { plays: { seat: number; cards: Card[] }[]; by: number; why: 'two' | 'passed' } | null
  phase: 'swap' | 'play' | 'roundOver' | 'over'
  since: number
}

/**
 * One way of a swap: the giver hands [count] cards to the taker. The lower place must give its best
 * cards ([forced], chosen for it); the higher place chooses which to give back.
 */
export type Trade = { giver: number; taker: number; count: number; cards: number[]; forced: boolean; ready: boolean }

export type PresidentAction = { type: 'play'; cards: number[] } | { type: 'pass' } | { type: 'next' } | { type: 'give'; cards: number[] }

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
  state.cleared = null
  state.received = state.seats.map(() => [])
  state.swapped = state.seats.map(() => ({ gave: [], got: [] }))
  state.trades = []
  state.phase = 'play'
  sortHands(state)
  if (state.lastPlaces.length) {
    openTrades(state)
    // The last of the previous round opens.
    state.current = state.lastPlaces[state.lastPlaces.length - 1]!
  } else {
    state.current = state.hands.findIndex(hand => hand.some(card => card.rank === 3 && card.suit === 'C'))
  }
}

const sortHands = (state: PresidentState) => { for (const hand of state.hands) hand.sort((a, b) => power(state, a.rank!) - power(state, b.rank!)) }
const byPower = (state: PresidentState, hand: Card[]) => [...hand].sort((a, b) => power(state, a.rank!) - power(state, b.rank!))

/**
 * The swap before a round: the worst places must give their best cards to the best places, who give
 * back cards of their choice (their worst, unless they choose others). Nothing changes hands until
 * every giver has confirmed, so each sees what goes.
 */
function openTrades(state: PresidentState) {
  const places = state.lastPlaces
  const count = Number(state.options.swap)
  const pairs: [number, number, number][] = [[places[0]!, places[places.length - 1]!, count]]
  if (count === 2 && places.length >= 4) pairs.push([places[1]!, places[places.length - 2]!, 1])
  for (const [top, bottom, cards] of pairs) {
    const best = byPower(state, state.hands[bottom]!).slice(-cards).map(card => card.id)
    const worst = byPower(state, state.hands[top]!).slice(0, cards).map(card => card.id)
    state.trades.push({ giver: bottom, taker: top, count: cards, cards: best, forced: true, ready: false })
    state.trades.push({ giver: top, taker: bottom, count: cards, cards: worst, forced: false, ready: false })
  }
  state.phase = 'swap'
}

/** Every giver has confirmed: the cards change hands and the round begins. */
function closeTrades(state: PresidentState) {
  for (const trade of state.trades) {
    const giving = state.hands[trade.giver]!.filter(card => trade.cards.includes(card.id))
    state.hands[trade.giver] = state.hands[trade.giver]!.filter(card => !trade.cards.includes(card.id))
    state.hands[trade.taker]!.push(...giving)
    state.received[trade.taker] = giving.map(card => card.id)
    state.swapped![trade.giver]!.gave = giving
    state.swapped![trade.taker]!.got = giving
    note(state, 'cards.events.swappedCards', { who: trade.giver, target: trade.taker, values: { count: trade.count } })
  }
  sortHands(state)
  state.phase = 'play'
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

function clearPile(state: PresidentState, leader: number, why: 'two' | 'passed') {
  state.cleared = { plays: state.pile, by: leader, why }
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
      round: 1, scores: seats.map(() => 0), lastPlaces: [], trades: [], received: seats.map(() => []), cleared: null, phase: 'play', since: now,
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
    if (action.type === 'give') {
      const trade = state.trades.find(each => each.giver === seat && !each.ready)
      if (state.phase !== 'swap' || !trade) return 'cards.errors.notNow'
      const hand = state.hands[seat]!
      const ids = [...new Set(action.cards)]
      if (ids.length !== trade.count || ids.some(id => !hand.some(card => card.id === id))) return 'cards.errors.notYourCard'
      // The lower place gives its best cards: others of the very same strength will do.
      if (trade.forced) {
        const strengths = (list: number[]) => list.map(id => power(state, hand.find(card => card.id === id)!.rank!)).sort().join()
        if (strengths(ids) !== strengths(trade.cards)) return 'cards.errors.cannotPlay'
      }
      trade.cards = ids
      trade.ready = true
      if (state.trades.every(each => each.ready)) closeTrades(state)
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
      if (waiting.length === 0) clearPile(state, leader, 'passed')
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
    state.cleared = null
    state.received[seat] = []
    state.pile.push({ seat, cards: cards.map(card => ({ ...card, faceUp: true })) })
    note(state, 'cards.events.playedSet', { who: seat, values: { count: cards.length } })
    if (cards.length === 4 && state.options.revolution === true) {
      state.revolution = !state.revolution
      sortHands(state)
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
      clearPile(state, seat, 'two')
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
    if (next === seat) clearPile(state, seat, 'passed')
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
      equalSkip: state.options.equalSkip === true,
      round: state.round,
      rounds: Number(state.options.rounds),
      scores: state.scores,
      lastPlaces: state.lastPlaces,
      cleared: state.cleared,
      received: seat >= 0 ? state.received[seat] ?? [] : [],
      swapped: seat >= 0 ? state.swapped?.[seat] ?? null : null,
      // Which cards a giver gives is seen by the giver alone; the others see how many.
      trades: state.trades.map(trade => ({ ...trade, cards: trade.giver === seat ? trade.cards : [] })),
    }
  },

  waiting(state) {
    if (state.phase === 'swap') return state.trades.filter(trade => !trade.ready).map(trade => trade.giver)
    return state.phase === 'play' ? [state.current] : []
  },

  bot(state, seat, difficulty, rng) {
    if (state.phase === 'swap') {
      const trade = state.trades.find(each => each.giver === seat && !each.ready)
      return trade ? { type: 'give', cards: trade.forced ? trade.cards : giveBack(state, seat, trade.count) } : undefined
    }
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

  /** A pile just cleared stays in sight a while before a bot leads anew. */
  minThinkingMs(state) {
    return state.phase === 'play' && state.pile.length === 0 && state.cleared ? CLEARED_MS : undefined
  },

  deadline(state) {
    return state.phase === 'roundOver' ? { seat: -1, deadline: state.since + PAUSE, action: { type: 'next' } } : undefined
  },
}

/** What a bot gives back in the swap: its lowest cards, singles before breaking up a set. */
function giveBack(state: PresidentState, seat: number, count: number): number[] {
  const hand = state.hands[seat]!
  const size = (card: Card) => hand.filter(other => other.rank === card.rank).length
  const cost = (card: Card) => power(state, card.rank!) + (size(card) > 1 ? 4 : 0)
  return [...hand].sort((a, b) => cost(a) - cost(b)).slice(0, count).map(card => card.id)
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
