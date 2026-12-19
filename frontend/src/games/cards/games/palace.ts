import { mask, shuffle, standardDeck, type Card, type Rng } from '../engine/card-engine'
import { CLEARED_MS, checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

export type PalaceState = BaseState & {
  options: Options
  deck: Card[]
  hands: Card[][]
  /** The three cards face up on the table before each player, over the three face down. */
  up: Card[][]
  down: Card[][]
  pile: Card[]
  /** The pile last burned, and by whom: it stays in sight until the next play, so all see what burned it. */
  burnt?: { cards: Card[]; by: number } | null
  burned: number
  current: number
  finished: number[]
  ready: boolean[]
  phase: 'swap' | 'play' | 'over'
}

export type PalaceAction =
  | { type: 'swap'; hand: number; up: number }
  | { type: 'ready' }
  | { type: 'play'; cards: number[] }
  | { type: 'flip'; index: number }
  | { type: 'pickUp' }

const on = (state: PalaceState, key: string) => state.options[key] === true
const isReset = (state: PalaceState, rank: number) => rank === 2 && on(state, 'twoReset')
const isBurn = (state: PalaceState, rank: number) => rank === 10 && on(state, 'tenBurn')
const hasCards = (state: PalaceState, seat: number) => state.hands[seat]!.length + state.up[seat]!.length + state.down[seat]!.length > 0

/** Where [seat] plays from: its hand, then its face-up cards, then blind from its face-down ones. */
export function source(state: PalaceState, seat: number): 'hand' | 'up' | 'down' | 'none' {
  if (state.hands[seat]!.length) return 'hand'
  if (state.up[seat]!.length) return 'up'
  if (state.down[seat]!.length) return 'down'
  return 'none'
}

/** Whether a card of [rank] may go on the pile: on an empty pile anything, 2 and 10 on anything, under a 7 only 7 or lower, else as high or higher. */
export function palaceAllows(state: PalaceState, rank: number): boolean {
  const top = state.pile[state.pile.length - 1]
  if (!top || isReset(state, rank) || isBurn(state, rank)) return true
  if (top.rank === 7 && on(state, 'sevenLower')) return rank <= 7
  return rank >= top.rank!
}

function fourOnTop(state: PalaceState) {
  const top = state.pile.slice(-4)
  return top.length === 4 && top.every(card => card.rank === top[0]!.rank)
}

function refill(state: PalaceState, seat: number) {
  while (state.hands[seat]!.length < 3 && state.deck.length) state.hands[seat]!.push(state.deck.pop()!)
}

/** Puts [cards] on the pile for [seat]: a 10 or four of a kind burns it and the player goes again. */
function place(state: PalaceState, seat: number, cards: Card[]) {
  state.burnt = null
  state.pile.push(...cards.map(card => ({ ...card, faceUp: true })))
  refill(state, seat)
  const rank = cards[0]!.rank!
  const burns = isBurn(state, rank) || (on(state, 'fourBurn') && fourOnTop(state))
  note(state, 'cards.events.playedSet', { who: seat, values: { count: cards.length } })
  if (burns) {
    state.burned += state.pile.length
    state.burnt = { cards: state.pile, by: seat }
    state.pile = []
    note(state, 'cards.events.burned', { who: seat })
  }
  if (!hasCards(state, seat)) {
    state.finished.push(seat)
    note(state, 'cards.events.finished', { who: seat, values: { place: state.finished.length } })
    const left = state.seats.map((_, other) => other).filter(other => !state.finished.includes(other))
    if (left.length <= 1) {
      state.finished.push(...left)
      state.phase = 'over'
      return
    }
    return advance(state, seat)
  }
  if (!burns) advance(state, seat)
}

function advance(state: PalaceState, seat: number) {
  let next = seat
  do next = nextSeat(next, state.seats.length)
  while (state.finished.includes(next))
  state.current = next
}

function pickUp(state: PalaceState, seat: number, extra: Card[] = []) {
  state.burnt = null
  state.hands[seat]!.push(...state.pile, ...extra)
  note(state, 'cards.events.pickedUp', { who: seat, values: { count: state.pile.length + extra.length } })
  state.pile = []
  advance(state, seat)
}

function startPlay(state: PalaceState) {
  state.phase = 'play'
  // Whoever holds the lowest ordinary card begins.
  let best = { seat: 0, rank: 99 }
  state.hands.forEach((hand, seat) => {
    for (const card of hand) {
      if (!isReset(state, card.rank!) && !isBurn(state, card.rank!) && card.rank! < best.rank) best = { seat, rank: card.rank! }
    }
  })
  state.current = best.seat
}

export const palace: CardGame<PalaceState, PalaceAction> = {
  id: 'palace',
  icon: '🏰',
  gambling: false,
  players: [2, 5],
  options: [
    { key: 'twoReset', values: [true, false] },
    { key: 'sevenLower', values: [true, false] },
    { key: 'tenBurn', values: [true, false] },
    { key: 'fourBurn', values: [true, false] },
    { key: 'tableSwap', values: [true, false] },
  ],

  setup(seats, options, { rng }) {
    const deck = shuffle(standardDeck(), rng)
    const deal = () => seats.map(() => deck.splice(-3))
    const down = deal()
    const up = deal().map(cards => cards.map(card => ({ ...card, faceUp: true })))
    const hands = deal()
    const state: PalaceState = {
      seats, events: [], seq: 0,
      options: checkedOptions(this.options, options),
      deck, hands, up, down, pile: [], burned: 0, current: 0, finished: [],
      ready: seats.map(() => false),
      phase: 'swap',
    }
    if (!on(state, 'tableSwap')) startPlay(state)
    return state
  },

  act(state, seat, action) {
    if (state.phase === 'swap') {
      if (action.type === 'swap') {
        const hand = state.hands[seat]!.findIndex(card => card.id === action.hand)
        const up = state.up[seat]!.findIndex(card => card.id === action.up)
        if (hand < 0 || up < 0 || state.ready[seat]) return 'cards.errors.notYourCard'
        const [fromHand, fromUp] = [state.hands[seat]![hand]!, state.up[seat]![up]!]
        state.hands[seat]![hand] = { ...fromUp, faceUp: false }
        state.up[seat]![up] = { ...fromHand, faceUp: true }
        return undefined
      }
      if (action.type === 'ready') {
        state.ready[seat] = true
        if (state.ready.every(Boolean)) startPlay(state)
        return undefined
      }
      return 'cards.errors.notNow'
    }
    if (state.phase !== 'play' || state.current !== seat) return 'cards.errors.notYourTurn'
    const from = source(state, seat)
    switch (action.type) {
      case 'pickUp':
        if (state.pile.length === 0) return 'cards.errors.nothingToPickUp'
        pickUp(state, seat)
        return undefined
      case 'flip': {
        if (from !== 'down') return 'cards.errors.notNow'
        const [card] = state.down[seat]!.splice(action.index, 1)
        if (!card) return 'cards.errors.notYourCard'
        if (palaceAllows(state, card.rank!)) place(state, seat, [card])
        else {
          note(state, 'cards.events.flippedMiss', { who: seat })
          pickUp(state, seat, [{ ...card, faceUp: false }])
        }
        return undefined
      }
      case 'play': {
        if (from !== 'hand' && from !== 'up') return 'cards.errors.notNow'
        const row = from === 'hand' ? state.hands[seat]! : state.up[seat]!
        const cards = action.cards.map(id => row.find(card => card.id === id)).filter((card): card is Card => !!card)
        if (cards.length === 0 || cards.length !== new Set(action.cards).size || cards.some(card => card.rank !== cards[0]!.rank)) return 'cards.errors.notYourCard'
        if (!palaceAllows(state, cards[0]!.rank!)) return 'cards.errors.cannotPlay'
        if (from === 'hand') state.hands[seat] = row.filter(card => !cards.includes(card))
        else state.up[seat] = row.filter(card => !cards.includes(card))
        place(state, seat, cards)
        return undefined
      }
    }
    return 'cards.errors.notNow'
  },

  view(state, seat) {
    return {
      phase: state.phase,
      hands: state.hands.map((cards, index) => mask(cards, index === seat)),
      counts: state.hands.map(cards => cards.length),
      up: state.up,
      down: state.down.map(cards => mask(cards, false)),
      pile: state.pile,
      burnt: state.burnt ?? null,
      deck: state.deck.length,
      burned: state.burned,
      current: state.current,
      finished: state.finished,
      ready: state.ready,
      source: seat >= 0 ? source(state, seat) : 'none',
      rules: { twoReset: on(state, 'twoReset'), sevenLower: on(state, 'sevenLower'), tenBurn: on(state, 'tenBurn') },
    }
  },

  waiting(state) {
    if (state.phase === 'swap') return state.seats.map((_, seat) => seat).filter(seat => !state.ready[seat])
    return state.phase === 'play' ? [state.current] : []
  },

  bot(state, seat, difficulty, rng) {
    return palaceBot(state, seat, difficulty, rng)
  },

  /** A pile just burned stays in sight a while before a bot plays on. */
  minThinkingMs(state) {
    return state.phase === 'play' && state.pile.length === 0 && state.burnt ? CLEARED_MS : undefined
  },

  ended(state) {
    return state.phase === 'over' ? palaceEnd(state) : undefined
  },

  finish(state) {
    const left = state.seats.map((_, seat) => seat).filter(seat => !state.finished.includes(seat))
      .sort((a, b) => cardsLeft(state, a) - cardsLeft(state, b))
    state.finished.push(...left)
    state.phase = 'over'
    return palaceEnd(state)
  },
}

const cardsLeft = (state: PalaceState, seat: number) => state.hands[seat]!.length + state.up[seat]!.length + state.down[seat]!.length

/** The first out wins; the last one holding cards is the palace's loser, as is everyone between. */
function palaceEnd(state: PalaceState): GameEnd {
  const ranking = state.finished.map(seat => state.seats[seat]!.id)
  return { winners: ranking.slice(0, 1), losers: ranking.slice(1), ranking }
}

/** A Palace bot: it lays its strongest cards face up, plays its lowest playable set, and saves 2s and 10s for a high pile. */
export function palaceBot(state: PalaceState, seat: number, difficulty: Difficulty, rng: Rng): PalaceAction | undefined {
  const special = (card: Card) => isReset(state, card.rank!) || isBurn(state, card.rank!)
  const worth = (card: Card) => (special(card) ? 20 : card.rank!)
  if (state.phase === 'swap') {
    if (state.ready[seat]) return undefined
    if (difficulty !== 'easy') {
      const weakestUp = [...state.up[seat]!].sort((a, b) => worth(a) - worth(b))[0]!
      const strongestHand = [...state.hands[seat]!].sort((a, b) => worth(b) - worth(a))[0]!
      if (worth(strongestHand) > worth(weakestUp)) return { type: 'swap', hand: strongestHand.id, up: weakestUp.id }
    }
    return { type: 'ready' }
  }
  if (state.phase !== 'play' || state.current !== seat) return undefined
  const from = source(state, seat)
  if (from === 'down') return { type: 'flip', index: rng.int(state.down[seat]!.length) }
  const row = from === 'hand' ? state.hands[seat]! : state.up[seat]!
  const playable = row.filter(card => palaceAllows(state, card.rank!))
  if (playable.length === 0) return { type: 'pickUp' }
  let choice: Card
  if (difficulty === 'easy') choice = playable[rng.int(playable.length)]!
  else {
    const ordinary = playable.filter(card => !special(card)).sort((a, b) => a.rank! - b.rank!)
    // A 2 or a 10 is kept until nothing else goes, or the pile is worth burning.
    const bigPile = state.pile.length >= (difficulty === 'hard' ? 6 : 4)
    choice = ordinary[0] ?? [...playable].sort((a, b) => (bigPile ? Number(isBurn(state, b.rank!)) - Number(isBurn(state, a.rank!)) : worth(a) - worth(b)))[0]!
    if (bigPile && difficulty === 'hard') choice = playable.find(card => isBurn(state, card.rank!)) ?? choice
  }
  return { type: 'play', cards: row.filter(card => card.rank === choice.rank).map(card => card.id) }
}
