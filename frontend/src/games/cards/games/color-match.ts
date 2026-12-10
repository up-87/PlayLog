import { colorDeck, COLORS, maskColor, shuffle, type ColorCard, type ColorName, type Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

export type CmState = BaseState & {
  options: Options
  hands: ColorCard[][]
  pile: ColorCard[]
  discard: ColorCard[]
  color: ColorName
  direction: 1 | -1
  current: number
  /** Cards the current player owes from stacked +2s and +4s, which it may pass on by stacking. */
  pending: number
  pendingType: 'draw2' | 'wild4' | null
  /** The card the current player drew this turn, which alone it may still play. */
  drawn: number | null
  called: boolean[]
  /** A player down to one card without calling it, until the next player finishes a turn. */
  catchable: number | null
  winner: number | null
}

export type CmAction =
  | { type: 'play'; card: number; color?: ColorName; target?: number }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'callLast' }
  | { type: 'catch'; target: number }

const PENALTY = 2
const on = (state: CmState, key: string) => state.options[key] === true
/** The least a bot waits by the pace chosen; auto is calm when the very same card may jump in, so a person has time to. */
const PACE_MS: Record<string, number> = { quick: 0, calm: 2200, slow: 3500 }
const top = (state: CmState) => state.discard[state.discard.length - 1]!

function take(state: CmState, rng: Rng): ColorCard | undefined {
  if (state.pile.length === 0) {
    // The discards but the top one are shuffled into a new pile.
    const rest = state.discard.splice(0, state.discard.length - 1)
    state.pile = shuffle(rest.map(card => ({ ...card, faceUp: false })), rng)
    if (rest.length) note(state, 'cards.events.shuffled')
  }
  return state.pile.pop()
}

function give(state: CmState, seat: number, count: number, rng: Rng) {
  for (let i = 0; i < count; i++) {
    const card = take(state, rng)
    if (card) state.hands[seat]!.push(card)
  }
  if (state.hands[seat]!.length >= 2) state.called[seat] = false
  if (state.catchable === seat) state.catchable = null
}

/** Whether a stacked draw may be answered with [card]. */
function stacks(state: CmState, card: ColorCard): boolean {
  const rule = state.options.stacking
  if (rule === 'off') return false
  if (card.symbol === 'draw2') return state.pendingType === 'draw2' || (rule === 'all' && state.pendingType === 'wild4' && !on(state, 'noTwoOnFour'))
  return rule === 'all' && card.symbol === 'wild4'
}

/** Whether [seat] may play [card] now, in its turn or jumping in. */
export function playable(state: CmState, seat: number, card: ColorCard): boolean {
  if (state.winner !== null) return false
  const last = top(state)
  if (seat !== state.current) {
    return on(state, 'jumpIn') && state.pending === 0 && last.color !== 'wild' && card.color === last.color && card.symbol === last.symbol
  }
  if (state.drawn !== null && card.id !== state.drawn) return false
  if (state.pending > 0) return stacks(state, card)
  // No +2 on a +4: neither to pass the draw on nor as a match of the colour.
  if (card.symbol === 'draw2' && last.symbol === 'wild4' && on(state, 'noTwoOnFour')) return false
  if (card.color === 'wild') return true
  return card.color === state.color || card.symbol === last.symbol
}

function endTurn(state: CmState, seat: number, skip = false): undefined {
  // The next player finished a turn: the one who forgot to call can no longer be caught.
  if (state.catchable !== null && state.catchable !== seat) state.catchable = null
  state.drawn = null
  state.current = nextSeat(seat, state.seats.length, state.direction * (skip ? 2 : 1))
}

function checkWin(state: CmState): boolean {
  const winner = state.hands.findIndex(hand => hand.length === 0)
  if (winner < 0) return false
  state.winner = winner
  state.catchable = null
  note(state, 'cards.events.wins', { who: winner })
  return true
}

/** After hands change places, nobody can be caught for a single card they could not call. */
function afterExchange(state: CmState) {
  state.called = state.hands.map(hand => hand.length === 1)
  state.catchable = null
}

function play(state: CmState, seat: number, action: Extract<CmAction, { type: 'play' }>, rng: Rng): string | undefined {
  const hand = state.hands[seat]!
  const index = hand.findIndex(card => card.id === action.card)
  if (index < 0) return 'cards.errors.notYourCard'
  const card = hand[index]!
  if (seat !== state.current && !(on(state, 'jumpIn') && playable(state, seat, card))) return 'cards.errors.notYourTurn'
  if (!playable(state, seat, card)) return 'cards.errors.cannotPlay'
  if (card.color === 'wild' && !COLORS.includes(action.color as ColorName)) return 'cards.errors.chooseColor'
  const swaps = card.symbol === '0' && on(state, 'zeroSwap') && state.seats.length > 1
  if (swaps && (action.target === undefined || action.target === seat || !state.seats[action.target])) return 'cards.errors.chooseTarget'
  if (seat !== state.current) {
    note(state, 'cards.events.jumpIn', { who: seat })
    state.current = seat
    state.drawn = null
  }
  hand.splice(index, 1)
  state.discard.push({ ...card, faceUp: true })
  state.color = card.color === 'wild' ? action.color! : card.color as ColorName
  note(state, 'cards.events.played', { who: seat, values: { card: `${card.color}:${card.symbol}` } })
  if (hand.length === 1 && !state.called[seat] && on(state, 'lastCardPenalty')) state.catchable = seat
  if (swaps) {
    const target = action.target!
    ;[state.hands[seat], state.hands[target]] = [state.hands[target]!, state.hands[seat]!]
    note(state, 'cards.events.swapped', { who: seat, target })
    afterExchange(state)
  } else if (card.symbol === '7' && on(state, 'sevenRotate')) {
    const count = state.seats.length
    const rotated: ColorCard[][] = Array.from({ length: count }, () => [])
    state.hands.forEach((cards, from) => { rotated[nextSeat(from, count, state.direction)] = cards })
    state.hands = rotated
    note(state, 'cards.events.rotated', { who: seat })
    afterExchange(state)
  }
  if (checkWin(state)) return undefined
  const count = state.seats.length
  switch (card.symbol) {
    case 'skip':
      note(state, 'cards.events.skipped', { target: nextSeat(seat, count, state.direction) })
      return endTurn(state, seat, true)
    case 'reverse':
      state.direction = state.direction === 1 ? -1 : 1
      note(state, 'cards.events.reversed', { who: seat })
      return endTurn(state, seat, count === 2)
    case 'draw2':
    case 'wild4': {
      const amount = card.symbol === 'draw2' ? 2 : 4
      if (state.options.stacking === 'off') {
        const victim = nextSeat(seat, count, state.direction)
        give(state, victim, amount, rng)
        note(state, 'cards.events.drawsPenalty', { target: victim, values: { count: amount } })
        return endTurn(state, seat, true)
      }
      state.pending += amount
      state.pendingType = card.symbol
      return endTurn(state, seat)
    }
  }
  return endTurn(state, seat)
}

function drawCard(state: CmState, seat: number, rng: Rng): string | undefined {
  if (seat !== state.current) return 'cards.errors.notYourTurn'
  if (state.pending > 0) {
    const owed = state.pending
    give(state, seat, owed, rng)
    state.pending = 0
    state.pendingType = null
    note(state, 'cards.events.drawsPenalty', { target: seat, values: { count: owed } })
    endTurn(state, seat)
    return undefined
  }
  if (state.drawn !== null) return 'cards.errors.alreadyDrew'
  let card: ColorCard | undefined
  let count = 0
  do {
    card = take(state, rng)
    if (!card) break
    state.hands[seat]!.push(card)
    count++
  } while (on(state, 'drawUntilPlayable') && !playable(state, seat, card))
  if (state.hands[seat]!.length >= 2) state.called[seat] = false
  if (state.catchable === seat) state.catchable = null
  note(state, 'cards.events.drew', { who: seat, values: { count } })
  if (card && playable(state, seat, card)) state.drawn = card.id
  else endTurn(state, seat)
  return undefined
}

export const colorMatch: CardGame<CmState, CmAction> = {
  id: 'colormatch',
  icon: '🌈',
  gambling: false,
  players: [2, 8],
  options: [
    { key: 'handSize', values: [5, 7, 10], initial: 7 },
    { key: 'zeroSwap', values: [true, false] },
    { key: 'noTwoOnFour', values: [true, false] },
    { key: 'jumpIn', values: [false, true] },
    { key: 'stacking', values: ['off', 'twos', 'all'] },
    { key: 'drawUntilPlayable', values: [false, true] },
    { key: 'sevenRotate', values: [false, true] },
    { key: 'forcePlay', values: [false, true] },
    { key: 'lastCardPenalty', values: [true, false] },
    { key: 'pace', values: ['auto', 'quick', 'calm', 'slow'] },
  ],

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    const pile = shuffle(colorDeck(), rng)
    const hands = seats.map(() => pile.splice(-Number(checked.handSize)))
    // The game opens on a number card.
    let first = pile.findIndex(card => /^[0-9]$/.test(card.symbol!))
    if (first < 0) first = 0
    const [opening] = pile.splice(first, 1)
    return {
      seats, events: [], seq: 0,
      options: checked,
      hands,
      pile,
      discard: [{ ...opening!, faceUp: true }],
      color: opening!.color as ColorName,
      direction: 1,
      current: rng.int(seats.length),
      pending: 0,
      pendingType: null,
      drawn: null,
      called: seats.map(() => false),
      catchable: null,
      winner: null,
    }
  },

  act(state, seat, action, rng) {
    if (state.winner !== null) return 'cards.errors.over'
    switch (action.type) {
      case 'play':
        return play(state, seat, action, rng)
      case 'draw':
        return drawCard(state, seat, rng)
      case 'pass':
        if (seat !== state.current || state.drawn === null) return 'cards.errors.notNow'
        if (on(state, 'forcePlay')) return 'cards.errors.mustPlayDrawn'
        endTurn(state, seat)
        return undefined
      case 'callLast':
        if (!on(state, 'lastCardPenalty') || state.hands[seat]!.length > 2 || state.called[seat]) return 'cards.errors.notNow'
        state.called[seat] = true
        if (state.catchable === seat) state.catchable = null
        note(state, 'cards.events.lastCard', { who: seat })
        return undefined
      case 'catch':
        if (state.catchable === null || state.catchable !== action.target || seat === action.target) return 'cards.errors.nobodyToCatch'
        note(state, 'cards.events.caught', { who: seat, target: action.target })
        give(state, action.target, PENALTY, rng)
        state.catchable = null
        return undefined
    }
  },

  view(state, seat) {
    return {
      hands: state.hands.map((cards, index) => maskColor(cards, index === seat)),
      counts: state.hands.map(cards => cards.length),
      top: top(state),
      /** The last few cards played, the top one last, for the pile on the table. */
      recent: state.discard.slice(-4),
      pile: state.pile.length,
      color: state.color,
      direction: state.direction,
      current: state.current,
      pending: state.pending,
      drawn: state.current === seat ? state.drawn : null,
      called: state.called,
      catchable: state.catchable,
      winner: state.winner,
      playable: seat >= 0 ? state.hands[seat]!.filter(card => playable(state, seat, card)).map(card => card.id) : [],
      rules: { lastCard: on(state, 'lastCardPenalty'), zeroSwap: on(state, 'zeroSwap'), forcePlay: on(state, 'forcePlay'), jumpIn: on(state, 'jumpIn') },
    }
  },

  waiting(state) {
    if (state.winner !== null) return []
    return [state.current, ...state.seats.map((_, seat) => seat).filter(seat => seat !== state.current)]
  },

  minThinkingMs(state) {
    const pace = state.options.pace ?? 'auto'
    return PACE_MS[pace === 'auto' ? (on(state, 'jumpIn') ? 'calm' : 'quick') : String(pace)]
  },

  bot(state, seat, difficulty, rng) {
    return colorMatchBot(state, seat, difficulty, rng)
  },

  ended(state) {
    return state.winner === null ? undefined : cmEnd(state)
  },

  finish(state) {
    return cmEnd(state)
  },
}

function cmEnd(state: CmState): GameEnd {
  const order = state.seats.map((_, seat) => seat).sort((a, b) => state.hands[a]!.length - state.hands[b]!.length)
  const winner = state.winner ?? order[0]!
  const ranking = [winner, ...order.filter(seat => seat !== winner)].map(seat => state.seats[seat]!.id)
  return {
    winners: [state.seats[winner]!.id],
    losers: ranking.slice(1),
    ranking,
    points: Object.fromEntries(state.seats.map((each, seat) => [each.id, state.hands[seat]!.length])),
  }
}

/** The colour [hand] holds most of. */
function favourite(hand: ColorCard[], rng: Rng): ColorName {
  const counts = COLORS.map(color => hand.filter(card => card.color === color).length)
  const best = Math.max(...counts)
  const choices = COLORS.filter((_, index) => counts[index] === best)
  return choices[rng.int(choices.length)]!
}

/**
 * A Color Match bot: it catches an opponent who forgot to call, calls its own last card (hard
 * always, easy now and then forgets), jumps in with an identical card, keeps its wilds for when
 * they matter on hard, never wins with a 0 it would have to hand over, and swaps with whoever has
 * the fewest cards.
 */
export function colorMatchBot(state: CmState, seat: number, difficulty: Difficulty, rng: Rng): CmAction | undefined {
  if (state.winner !== null) return undefined
  const hand = state.hands[seat]!
  const sure = (chance: Record<Difficulty, number>) => rng.next() < chance[difficulty]
  if (state.catchable !== null && state.catchable !== seat && sure({ easy: 0.35, medium: 0.7, hard: 1 })) return { type: 'catch', target: state.catchable }
  const mustCall = on(state, 'lastCardPenalty') && !state.called[seat] && (hand.length === 1 || (hand.length === 2 && state.current === seat))
  if (mustCall && sure({ easy: 0.5, medium: 0.85, hard: 1 })) return { type: 'callLast' }
  if (seat !== state.current) {
    const twin = hand.find(card => playable(state, seat, card))
    return twin && sure({ easy: 0.2, medium: 0.5, hard: 0.9 }) ? playCard(state, seat, twin, rng) : undefined
  }
  const options = hand.filter(card => playable(state, seat, card))
  if (state.drawn !== null) {
    const drawn = options.find(card => card.id === state.drawn)
    if (drawn && (on(state, 'forcePlay') || !losesByPlaying(state, hand, drawn))) return playCard(state, seat, drawn, rng)
    return on(state, 'forcePlay') && drawn ? playCard(state, seat, drawn, rng) : { type: 'pass' }
  }
  // A 0 or a 7 as the last card would hand the win to someone else.
  const safe = options.filter(card => !losesByPlaying(state, hand, card))
  if (safe.length === 0) return { type: 'draw' }
  let choice: ColorCard
  if (difficulty === 'easy') choice = safe[rng.int(safe.length)]!
  else {
    const next = nextSeat(seat, state.seats.length, state.direction)
    const threat = state.hands[next]!.length <= 2
    const score = (card: ColorCard) => {
      let value = 0
      const action = ['skip', 'reverse', 'draw2', 'wild4'].includes(card.symbol!)
      if (card.color === 'wild') value -= difficulty === 'hard' && !threat && safe.some(other => other.color !== 'wild') ? 20 : 2
      if (action) value += threat ? 15 : difficulty === 'hard' ? -1 : 1
      if (card.color !== 'wild') value += hand.filter(other => other.color === card.color).length
      if (/^[0-9]$/.test(card.symbol!)) value += Number(card.symbol) / 10
      // On hard a 0 is played when someone else holds very few cards, to take their hand.
      if (card.symbol === '0' && on(state, 'zeroSwap') && difficulty === 'hard') value += fewest(state, seat).count < hand.length - 2 ? 10 : -5
      return value + rng.next() * (difficulty === 'medium' ? 3 : 0.5)
    }
    choice = [...safe].sort((a, b) => score(b) - score(a))[0]!
  }
  return playCard(state, seat, choice, rng)
}

function losesByPlaying(state: CmState, hand: ColorCard[], card: ColorCard) {
  return hand.length === 1 && ((card.symbol === '0' && on(state, 'zeroSwap')) || (card.symbol === '7' && on(state, 'sevenRotate')))
}

function fewest(state: CmState, seat: number) {
  let best = { seat: -1, count: Infinity }
  state.hands.forEach((cards, other) => {
    if (other !== seat && cards.length < best.count) best = { seat: other, count: cards.length }
  })
  return best
}

function playCard(state: CmState, seat: number, card: ColorCard, rng: Rng): CmAction {
  const hand = state.hands[seat]!.filter(other => other.id !== card.id)
  return {
    type: 'play',
    card: card.id,
    color: card.color === 'wild' ? favourite(hand.length ? hand : state.hands[seat]!, rng) : undefined,
    target: card.symbol === '0' && on(state, 'zeroSwap') ? fewest(state, seat).seat : undefined,
  }
}
