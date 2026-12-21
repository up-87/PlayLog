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
  /** The +2s and +4s stacked into [pending], as played, shown beside the deck until they are drawn. */
  stacked?: ColorCard[]
  /** The card the current player drew this turn, which alone it may still play. */
  drawn: number | null
  called: boolean[]
  /** A player down to one card without calling it, until the next player finishes a turn. */
  catchable: number | null
  /** Whose turn made [catchable] so (itself, or who swapped a single card to it): that turn ending does not end the catching. */
  catchFrom?: number
  winner: number | null
}

export type CmAction =
  | { type: 'play'; card: number; color?: ColorName; target?: number; /** The very same card besides, thrown with it. */ twin?: number }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'callLast' }
  | { type: 'catch'; target: number }

const PENALTY = 2
const on = (state: CmState, key: string) => state.options[key] === true
/** The least a bot waits by the pace chosen; auto is calm when the very same card may jump in, so a person has time to. */
const PACE_MS: Record<string, number> = { quick: 0, calm: 2200, slow: 3500 }

/** Whether the card [back] plays from the top changed the colour by the same number or sign (a red 5 on a blue 5). */
function sameSignSwitch(state: CmState, back: number): boolean {
  const at = (index: number) => {
    const card = state.discard[index]
    return card?.as ? { ...card, ...card.as } : card
  }
  const card = at(state.discard.length - 1 - back)
  const before = at(state.discard.length - 2 - back)
  return !!card && !!before && card.color !== 'wild' && before.color !== 'wild' && card.color !== before.color && card.symbol === before.symbol
}

/**
 * The human pace: calm and never the same twice; now and then quick to throw in, as a person
 * who spots the twin at once; slower at and just after a switch of colour by the same number,
 * where a person looks twice.
 */
function humanPace(state: CmState, seat: number | undefined, rng: Rng): number {
  const jumping = seat !== undefined && seat !== state.current
  let wait = jumping ? (rng.next() < 0.4 ? 350 + rng.next() * 500 : 900 + rng.next() * 1100) : 1300 + rng.next() * 1700
  // Owing a +2 or +4, it draws no quicker than it would play, and a moment later: time for the very same card to be thrown in.
  if (!jumping && state.pending > 0 && on(state, 'jumpIn')) wait += 700 + rng.next() * 800
  if (sameSignSwitch(state, 0)) wait += 900 + rng.next() * 900
  else if (sameSignSwitch(state, 1)) wait += 400 + rng.next() * 700
  return Math.round(wait)
}
/** The top card of the discards as it counts: a mirror card as the card it copied. */
const top = (state: CmState): ColorCard => {
  const card = state.discard[state.discard.length - 1]!
  return card.as ? { ...card, ...card.as } : card
}
/** [card] as it would count if played now: a mirror card is the very same card as the top one. */
const acting = (state: CmState, card: ColorCard): ColorCard => (card.symbol === 'mirror' ? { ...card, color: top(state).color, symbol: top(state).symbol } : card)
const identical = (a: ColorCard, b: ColorCard) => a.color === b.color && a.symbol === b.symbol

/** The card in [hand] that is the very same as [card], if throwing two at once is allowed. */
export function twinOf(state: CmState, hand: readonly ColorCard[], card: ColorCard): ColorCard | undefined {
  return on(state, 'doubles') ? hand.find(other => other.id !== card.id && identical(other, card)) : undefined
}

function take(state: CmState, rng: Rng): ColorCard | undefined {
  if (state.pile.length === 0) {
    // The discards but the top one are shuffled into a new pile; a mirror card is a mirror again.
    const rest = state.discard.splice(0, state.discard.length - 1)
    state.pile = shuffle(rest.map(({ as: _, ...card }) => ({ ...card, faceUp: false })), rng)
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
  // A +2 on a +2 only of the same colour, under that rule.
  if (card.symbol === 'draw2' && rule === 'twosColor') return state.pendingType === 'draw2' && card.color === top(state).color
  if (card.symbol === 'draw2') return state.pendingType === 'draw2' || (rule === 'all' && state.pendingType === 'wild4' && !on(state, 'noTwoOnFour'))
  // A +4 on a +4 under every rule that stacks; on a +2 only when everything stacks.
  return card.symbol === 'wild4' && (state.pendingType === 'wild4' || rule === 'all')
}

/** Whether who drew the cards of a [hit] (+2 or +4) plays next, rather than losing the turn: a rule, after a +4 by default. */
function playsAfter(state: CmState, hit: 'draw2' | 'wild4' | null): boolean {
  const rule = state.options.playAfterDraw ?? 'four'
  return rule === 'both' || (rule === 'four' && hit === 'wild4')
}

/**
 * Whether [seat] may play [card] now, in its turn or jumping in: out of turn only the very same
 * card as the top one (a +4 on a +4 too, and while its cards are still owed, which then stack),
 * and a mirror card at any time.
 */
export function playable(state: CmState, seat: number, card: ColorCard): boolean {
  if (state.winner !== null) return false
  const last = top(state)
  const mirror = card.symbol === 'mirror'
  if (seat !== state.current) {
    if (!on(state, 'jumpIn')) return false
    return mirror || identical(card, last)
  }
  if (state.drawn !== null && card.id !== state.drawn) return false
  if (state.pending > 0) return stacks(state, acting(state, card))
  if (mirror) return true
  // No +2 on a +4: neither to pass the draw on nor as a match of the colour.
  if (card.symbol === 'draw2' && last.symbol === 'wild4' && on(state, 'noTwoOnFour')) return false
  if (card.color === 'wild') return true
  return card.color === state.color || card.symbol === last.symbol
}

/** The turn goes on [steps] seats from [seat]: one, or more past those skipped. */
function endTurn(state: CmState, seat: number, steps = 1): undefined {
  // The next player finished a turn: the one who forgot to call can no longer be caught.
  if (state.catchable !== null && seat !== (state.catchFrom ?? state.catchable)) state.catchable = null
  state.drawn = null
  state.current = nextSeat(seat, state.seats.length, state.direction * steps)
}

function checkWin(state: CmState): boolean {
  const winner = state.hands.findIndex(hand => hand.length === 0)
  if (winner < 0) return false
  state.winner = winner
  state.catchable = null
  note(state, 'cards.events.wins', { who: winner })
  return true
}

/**
 * After hands change places by [seat]'s card, whoever is left with a single card has to call it (a rule, on by default), as
 * after playing down to one: the first such player in turn after [seat] can be caught until the
 * next turn after this one ends; any other calls before playing, in its own turn.
 */
function afterExchange(state: CmState, seat: number) {
  state.catchable = null
  // Without that rule, a single card got in a swap counts as called: nobody is caught for a card they could not call.
  if (!on(state, 'callAfterSwap')) {
    state.called = state.hands.map(hand => hand.length === 1)
    return
  }
  state.called = state.hands.map(() => false)
  if (!on(state, 'lastCardPenalty')) return
  const count = state.seats.length
  for (let step = 1; step <= count; step++) {
    const each = nextSeat(seat, count, state.direction * step)
    if (state.hands[each]!.length === 1) {
      state.catchable = each
      state.catchFrom = seat
      return
    }
  }
}

/**
 * Plays a card, or two of the very same at once; a mirror card as a copy of the top card. Played
 * out of turn, the game goes on as if it had been the player's turn. Two cards at once are as one
 * thrown and then the other: two skips still skip only the next player, two reverses keep the
 * direction, two +2s draw four.
 */
function play(state: CmState, seat: number, action: Extract<CmAction, { type: 'play' }>, rng: Rng): string | undefined {
  const hand = state.hands[seat]!
  const card = hand.find(each => each.id === action.card)
  if (!card) return 'cards.errors.notYourCard'
  const twin = action.twin === undefined ? undefined : hand.find(each => each.id === action.twin)
  if (action.twin !== undefined && (!on(state, 'doubles') || !twin || twin.id === card.id || !identical(twin, card))) return 'cards.errors.cannotPlay'
  if (seat !== state.current && !(on(state, 'jumpIn') && playable(state, seat, card))) return 'cards.errors.notYourTurn'
  if (!playable(state, seat, card)) return 'cards.errors.cannotPlay'
  const last = top(state)
  const acts = acting(state, card)
  if (acts.color === 'wild' && !COLORS.includes(action.color as ColorName)) return 'cards.errors.chooseColor'
  const swaps = acts.symbol === '0' && on(state, 'zeroSwap') && state.seats.length > 1
  if (swaps && (action.target === undefined || action.target === seat || !state.seats[action.target])) return 'cards.errors.chooseTarget'
  if (seat !== state.current) {
    note(state, 'cards.events.jumpIn', { who: seat })
    state.current = seat
    state.drawn = null
  }
  const played = twin ? [card, twin] : [card]
  state.hands[seat] = hand.filter(each => !played.includes(each))
  for (const each of played) state.discard.push({ ...each, faceUp: true, ...(each.symbol === 'mirror' ? { as: { color: last.color!, symbol: last.symbol! } } : {}) })
  state.color = acts.color === 'wild' ? action.color! : acts.color as ColorName
  const name = `${acts.color}:${acts.symbol}`
  if (card.symbol === 'mirror') note(state, 'cards.events.mirrored', { who: seat, values: { card: name, count: played.length } })
  else note(state, played.length > 1 ? 'cards.events.playedTwo' : 'cards.events.played', { who: seat, values: { card: name } })
  if (state.hands[seat]!.length === 1 && !state.called[seat] && on(state, 'lastCardPenalty')) {
    state.catchable = seat
    state.catchFrom = seat
  }
  if (swaps) {
    const target = action.target!
    ;[state.hands[seat], state.hands[target]] = [state.hands[target]!, state.hands[seat]!]
    note(state, 'cards.events.swapped', { who: seat, target })
    afterExchange(state, seat)
  } else if (acts.symbol === '7' && on(state, 'sevenRotate')) {
    const count = state.seats.length
    const rotated: ColorCard[][] = Array.from({ length: count }, () => [])
    state.hands.forEach((cards, from) => { rotated[nextSeat(from, count, state.direction)] = cards })
    state.hands = rotated
    note(state, 'cards.events.rotated', { who: seat })
    afterExchange(state, seat)
  }
  if (checkWin(state)) return undefined
  const count = state.seats.length
  const times = played.length
  switch (acts.symbol) {
    case 'skip':
      note(state, 'cards.events.skipped', { target: nextSeat(seat, count, state.direction) })
      return endTurn(state, seat, 2)
    case 'reverse':
      for (let i = 0; i < times; i++) state.direction = state.direction === 1 ? -1 : 1
      note(state, 'cards.events.reversed', { who: seat })
      // Between two, a reverse skips the other.
      return endTurn(state, seat, count === 2 ? 2 : 1)
    case 'draw2':
    case 'wild4': {
      const amount = (acts.symbol === 'draw2' ? 2 : 4) * times
      if (state.options.stacking === 'off') {
        const victim = nextSeat(seat, count, state.direction)
        give(state, victim, amount, rng)
        note(state, 'cards.events.drawsPenalty', { target: victim, values: { count: amount } })
        return endTurn(state, seat, playsAfter(state, acts.symbol) ? 1 : 2)
      }
      state.pending += amount
      state.pendingType = acts.symbol
      state.stacked = [...(state.stacked ?? []), ...state.discard.slice(-played.length)]
      return endTurn(state, seat)
    }
  }
  return endTurn(state, seat)
}

function drawCard(state: CmState, seat: number, rng: Rng): string | undefined {
  if (seat !== state.current) return 'cards.errors.notYourTurn'
  if (state.pending > 0) {
    const owed = state.pending
    const hit = state.pendingType
    give(state, seat, owed, rng)
    state.pending = 0
    state.pendingType = null
    state.stacked = []
    note(state, 'cards.events.drawsPenalty', { target: seat, values: { count: owed } })
    // Under that rule, the cards drawn, the turn is the drawer's own: play, or draw as ever.
    if (playsAfter(state, hit)) state.drawn = null
    else endTurn(state, seat)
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
    { key: 'doubles', values: [false, true] },
    { key: 'mirrors', values: [0, 2, 4, 8], initial: 8 },
    { key: 'stacking', values: ['off', 'twos', 'twosColor', 'all'], initial: 'twosColor' },
    { key: 'drawUntilPlayable', values: [false, true] },
    { key: 'sevenRotate', values: [false, true] },
    { key: 'forcePlay', values: [false, true] },
    { key: 'lastCardPenalty', values: [true, false] },
    { key: 'callAfterSwap', values: [true, false] },
    { key: 'pace', values: ['human', 'auto', 'quick', 'calm', 'slow'] },
    // Last, so rules codes from before it keep their meaning: who drew a +2's or +4's cards plays next.
    { key: 'playAfterDraw', values: ['four', 'both', 'none'], initial: 'four' },
  ],
  // Calling after a swap matters only where hands change places.
  irrelevant: options => (options.zeroSwap !== true && options.sevenRotate !== true ? { options: ['callAfterSwap'] } : {}),

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    const pile = shuffle(colorDeck(Number(checked.mirrors)), rng)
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
      stacked: [],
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
        if (!on(state, 'lastCardPenalty') || state.hands[seat]!.length > callsAt(state, seat) || state.called[seat]) return 'cards.errors.notNow'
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
      stacked: state.pending > 0 ? state.stacked ?? [] : [],
      drawn: state.current === seat ? state.drawn : null,
      called: state.called,
      catchable: state.catchable,
      winner: state.winner,
      callAt: seat >= 0 ? callsAt(state, seat) : 2,
      playable: seat >= 0 ? state.hands[seat]!.filter(card => playable(state, seat, card)).map(card => card.id) : [],
      rules: { lastCard: on(state, 'lastCardPenalty'), zeroSwap: on(state, 'zeroSwap'), forcePlay: on(state, 'forcePlay'), jumpIn: on(state, 'jumpIn'), doubles: on(state, 'doubles') },
    }
  },

  waiting(state) {
    if (state.winner !== null) return []
    return [state.current, ...state.seats.map((_, seat) => seat).filter(seat => seat !== state.current)]
  },

  minThinkingMs(state, seat, rng) {
    const pace = state.options.pace ?? 'human'
    if (pace === 'human') return rng ? humanPace(state, seat, rng) : 1300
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

/** With how many cards [seat] may call its last card: two, or three when it holds a pair to throw at once. */
export function callsAt(state: CmState, seat: number): number {
  const hand = state.hands[seat]!
  return hand.some(card => twinOf(state, hand, card)) ? 3 : 2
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
 * always, easy now and then forgets), jumps in with an identical card (on hard a +2 or +4 on cards
 * owed mostly only once they are drawn), keeps its wilds and mirror
 * cards for when they matter on hard, throws a pair at once where it may, never wins with a 0 it
 * would have to hand over, and swaps with whoever has the fewest cards.
 */
export function colorMatchBot(state: CmState, seat: number, difficulty: Difficulty, rng: Rng): CmAction | undefined {
  if (state.winner !== null) return undefined
  const hand = state.hands[seat]!
  const sure = (chance: Record<Difficulty, number>) => rng.next() < chance[difficulty]
  if (state.catchable !== null && state.catchable !== seat && sure({ easy: 0.35, medium: 0.7, hard: 1 })) return { type: 'catch', target: state.catchable }
  const mustCall = on(state, 'lastCardPenalty') && !state.called[seat] && (hand.length === 1 || (hand.length <= callsAt(state, seat) && state.current === seat))
  if (mustCall && sure({ easy: 0.5, medium: 0.85, hard: 1 })) return { type: 'callLast' }
  if (seat !== state.current) {
    const twin = hand.find(card => card.symbol !== 'mirror' && playable(state, seat, card))
    if (twin && state.pending > 0 && difficulty === 'hard' && !quickThrowIn(state, seat)) return undefined
    if (twin) return sure({ easy: 0.2, medium: 0.5, hard: 0.9 }) ? playCard(state, seat, twin, difficulty, rng) : undefined
    // A mirror card jumps in to pass on an attack, or to go out.
    const mirror = hand.find(card => card.symbol === 'mirror' && playable(state, seat, card))
    const worth = ['draw2', 'wild4', 'skip'].includes(top(state).symbol!) || hand.length <= 2
    return mirror && worth && sure({ easy: 0.1, medium: 0.3, hard: 0.6 }) ? playCard(state, seat, mirror, difficulty, rng) : undefined
  }
  const options = hand.filter(card => playable(state, seat, card))
  if (state.drawn !== null) {
    const drawn = options.find(card => card.id === state.drawn)
    if (drawn && (on(state, 'forcePlay') || !losesByPlaying(state, hand, drawn, 1))) return playCard(state, seat, drawn, difficulty, rng)
    return on(state, 'forcePlay') && drawn ? playCard(state, seat, drawn, difficulty, rng) : { type: 'pass' }
  }
  // A 0 or a 7 as the last card would hand the win to someone else.
  const safe = options.filter(card => !losesByPlaying(state, hand, card, 1))
  if (safe.length === 0) return { type: 'draw' }
  let choice: ColorCard
  if (difficulty === 'easy') choice = safe[rng.int(safe.length)]!
  else {
    const next = nextSeat(seat, state.seats.length, state.direction)
    const threat = state.hands[next]!.length <= 2
    const score = (card: ColorCard) => {
      let value = 0
      const acts = acting(state, card)
      const action = ['skip', 'reverse', 'draw2', 'wild4'].includes(acts.symbol!)
      if (card.symbol === 'mirror') value -= difficulty === 'hard' && !(threat && action) && safe.length > 1 ? 20 : 3
      else if (card.color === 'wild') value -= difficulty === 'hard' && !threat && safe.some(other => other.color !== 'wild') ? 20 : 2
      if (action) value += threat ? 15 : difficulty === 'hard' ? -1 : 1
      if (card.color !== 'wild') value += hand.filter(other => other.color === card.color).length
      if (twinOf(state, hand, card)) value += 4
      if (/^[0-9]$/.test(acts.symbol!)) value += Number(acts.symbol) / 10
      // On hard a 0 is played when someone else holds very few cards, to take their hand.
      if (acts.symbol === '0' && on(state, 'zeroSwap') && difficulty === 'hard') value += fewest(state, seat).count < hand.length - 2 ? 10 : -5
      return value + rng.next() * (difficulty === 'medium' ? 3 : 0.5)
    }
    choice = [...safe].sort((a, b) => score(b) - score(a))[0]!
  }
  return playCard(state, seat, choice, difficulty, rng)
}

/**
 * Whether a hard bot throws its +2 or +4 in at once, on cards still owed: that lets the one who owes
 * off and puts it all on the player after the bot. Waiting until they are drawn and then throwing in
 * hits two players instead, so it does so only where the stack would land on the one who owes anyway
 * (two at the table), or the player after it is about to win and the one who owes is not.
 */
function quickThrowIn(state: CmState, seat: number): boolean {
  const owes = state.current
  const after = nextSeat(seat, state.seats.length, state.direction)
  if (after === owes) return true
  return state.hands[after]!.length <= 2 && state.hands[owes]!.length > 2
}

/** Whether playing [count] of [card] as the last cards would hand the win to someone else. */
function losesByPlaying(state: CmState, hand: ColorCard[], card: ColorCard, count: number) {
  const acts = acting(state, card)
  return hand.length === count && ((acts.symbol === '0' && on(state, 'zeroSwap')) || (acts.symbol === '7' && on(state, 'sevenRotate')))
}

function fewest(state: CmState, seat: number) {
  let best = { seat: -1, count: Infinity }
  state.hands.forEach((cards, other) => {
    if (other !== seat && cards.length < best.count) best = { seat: other, count: cards.length }
  })
  return best
}

function playCard(state: CmState, seat: number, card: ColorCard, difficulty: Difficulty, rng: Rng): CmAction {
  const all = state.hands[seat]!
  const pair = twinOf(state, all, card)
  // A pair goes out together, unless that would hand the win over; easy now and then forgets.
  const twin = pair && !losesByPlaying(state, all, card, 2) && (all.length === 2 || rng.next() < { easy: 0.5, medium: 0.9, hard: 1 }[difficulty]) ? pair : undefined
  const hand = all.filter(other => other.id !== card.id && other.id !== twin?.id)
  const acts = acting(state, card)
  return {
    type: 'play',
    card: card.id,
    twin: twin?.id,
    color: acts.color === 'wild' ? favourite(hand.length ? hand : all, rng) : undefined,
    target: acts.symbol === '0' && on(state, 'zeroSwap') ? fewest(state, seat).seat : undefined,
  }
}
