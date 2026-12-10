import { maskAction, shuffle, type ActionCard, type BombKind, type Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

export type BombState = BaseState & {
  options: Options
  deck: ActionCard[]
  hands: ActionCard[][]
  discard: ActionCard[]
  alive: boolean[]
  /** Seats in the order they exploded. */
  out: number[]
  current: number
  /** How many turns the current player still has to take; an attack makes it two. */
  turns: number
  /** The top cards [seat] peeked at, as long as the deck has not changed since. */
  peek: { seat: number; cards: ActionCard[]; deck: number } | null
  /** A favor asked: [target] gives [from] a card of its choice. */
  favor: { from: number; target: number } | null
  /** A bomb defused by [seat], waiting to be put back into the deck. */
  defusing: { seat: number; card: ActionCard } | null
  /** Grows with every change of the deck's order, so a peek knows when it is stale. */
  deckVersion: number
  since: number
}

export type BombAction =
  | { type: 'play'; cards: number[]; target?: number }
  | { type: 'draw' }
  | { type: 'hide'; position: number }
  | { type: 'give'; card: number }

export const PAIR_KINDS: readonly BombKind[] = ['star', 'moon', 'sun', 'cloud']
const COUNTS: Partial<Record<BombKind, number>> = { skip: 4, attack: 4, peek: 5, shuffle: 4, favor: 4, star: 4, moon: 4, sun: 4, cloud: 4 }
const HAND = 4

const living = (state: BombState) => state.alive.map((alive, seat) => (alive ? seat : -1)).filter(seat => seat >= 0)

function nextAlive(state: BombState, seat: number) {
  let next = seat
  do next = nextSeat(next, state.seats.length)
  while (!state.alive[next])
  return next
}

/** Ends one of the current player's turns: with none left, the next living player is up. */
function endTurn(state: BombState, now: number, attackTurns = 0) {
  const seat = state.current
  if (attackTurns) {
    state.current = nextAlive(state, seat)
    state.turns = attackTurns
  } else if (state.turns > 1) state.turns--
  else {
    state.current = nextAlive(state, seat)
    state.turns = 1
  }
  state.since = now
}

function changed(state: BombState) {
  state.deckVersion++
  state.peek = null
}

function playCards(state: BombState, seat: number, action: Extract<BombAction, { type: 'play' }>, rng: Rng, now: number): string | undefined {
  if (state.current !== seat || state.favor || state.defusing) return 'cards.errors.notYourTurn'
  const hand = state.hands[seat]!
  const cards = action.cards.map(id => hand.find(card => card.id === id)).filter((card): card is ActionCard => !!card)
  if (cards.length === 0 || cards.length !== new Set(action.cards).size) return 'cards.errors.notYourCard'
  const kind = cards[0]!.kind!
  const target = action.target
  const validTarget = target !== undefined && target !== seat && state.alive[target] === true
  if (cards.length === 2) {
    if (state.options.pairSteal !== true || cards[1]!.kind !== kind || kind === 'defuse' || kind === 'bomb') return 'cards.errors.cannotPlay'
    if (!validTarget) return 'cards.errors.chooseTarget'
  } else if (cards.length !== 1 || PAIR_KINDS.includes(kind) || kind === 'defuse' || kind === 'bomb') return 'cards.errors.cannotPlay'
  if (kind === 'favor' && !validTarget) return 'cards.errors.chooseTarget'
  state.hands[seat] = hand.filter(card => !cards.includes(card))
  state.discard.push(...cards.map(card => ({ ...card, faceUp: true })))
  if (cards.length === 2) {
    const theirs = state.hands[target!]!
    if (theirs.length) {
      const [stolen] = theirs.splice(rng.int(theirs.length), 1)
      state.hands[seat]!.push(stolen!)
    }
    note(state, 'cards.events.stole', { who: seat, target })
    return undefined
  }
  note(state, `cards.events.bomb.${kind}`, { who: seat, target })
  switch (kind) {
    case 'skip':
      endTurn(state, now)
      break
    case 'attack':
      endTurn(state, now, state.turns > 1 ? state.turns + 1 : 2)
      break
    case 'shuffle':
      shuffle(state.deck, rng)
      changed(state)
      break
    case 'peek':
      state.peek = { seat, cards: state.deck.slice(-3).reverse().map(card => ({ ...card })), deck: state.deckVersion }
      break
    case 'favor':
      if (state.hands[target!]!.length) state.favor = { from: seat, target: target! }
      break
  }
  return undefined
}

function drawCard(state: BombState, seat: number, now: number): string | undefined {
  if (state.current !== seat || state.favor || state.defusing) return 'cards.errors.notYourTurn'
  const card = state.deck.pop()
  if (!card) {
    endTurn(state, now)
    return undefined
  }
  changed(state)
  if (card.kind !== 'bomb') {
    state.hands[seat]!.push(card)
    note(state, 'cards.events.drew', { who: seat, values: { count: 1 } })
    endTurn(state, now)
    return undefined
  }
  const defuse = state.hands[seat]!.findIndex(each => each.kind === 'defuse')
  if (defuse >= 0) {
    const [used] = state.hands[seat]!.splice(defuse, 1)
    state.discard.push({ ...used!, faceUp: true })
    state.defusing = { seat, card }
    note(state, 'cards.events.defused', { who: seat })
    return undefined
  }
  state.alive[seat] = false
  state.out.push(seat)
  state.discard.push({ ...card, faceUp: true }, ...state.hands[seat]!.map(each => ({ ...each, faceUp: true })))
  state.hands[seat] = []
  note(state, 'cards.events.exploded', { who: seat })
  if (living(state).length > 1) {
    state.turns = 1
    endTurn(state, now)
  }
  return undefined
}

export const bombDraw: CardGame<BombState, BombAction> = {
  id: 'bombdraw',
  icon: '💣',
  gambling: false,
  players: [2, 5],
  options: [
    { key: 'extraDefuses', values: [0, 1, 2], initial: 1 },
    { key: 'pairSteal', values: [true, false] },
    { key: 'turnTimer', values: [0, 15, 30] },
  ],

  setup(seats, options, { rng, now }) {
    const checked = checkedOptions(this.options, options)
    let id = 0
    const make = (kind: BombKind): ActionCard => ({ id: id++, kind, faceUp: false })
    const deck = shuffle(Object.entries(COUNTS).flatMap(([kind, count]) => Array.from({ length: count }, () => make(kind as BombKind))), rng)
    const hands = seats.map(() => [make('defuse'), ...deck.splice(-HAND)])
    for (let i = 0; i < seats.length - 1; i++) deck.push(make('bomb'))
    for (let i = 0; i < Number(checked.extraDefuses); i++) deck.push(make('defuse'))
    shuffle(deck, rng)
    return {
      seats, events: [], seq: 0,
      options: checked,
      deck, hands, discard: [],
      alive: seats.map(() => true),
      out: [],
      current: rng.int(seats.length),
      turns: 1,
      peek: null, favor: null, defusing: null,
      deckVersion: 0,
      since: now,
    }
  },

  act(state, seat, action, rng, now) {
    if (living(state).length <= 1) return 'cards.errors.over'
    switch (action.type) {
      case 'play':
        return playCards(state, seat, action, rng, now)
      case 'draw':
        return drawCard(state, seat, now)
      case 'hide': {
        if (!state.defusing || state.defusing.seat !== seat) return 'cards.errors.notNow'
        const position = Math.max(0, Math.min(state.deck.length, Math.round(action.position)))
        // Position 0 is the top of the deck, which is the end of the array.
        state.deck.splice(state.deck.length - position, 0, state.defusing.card)
        state.defusing = null
        changed(state)
        endTurn(state, now)
        return undefined
      }
      case 'give': {
        if (!state.favor || state.favor.target !== seat) return 'cards.errors.notNow'
        const index = state.hands[seat]!.findIndex(card => card.id === action.card)
        if (index < 0) return 'cards.errors.notYourCard'
        const [card] = state.hands[seat]!.splice(index, 1)
        state.hands[state.favor.from]!.push(card!)
        note(state, 'cards.events.gave', { who: seat, target: state.favor.from })
        state.favor = null
        state.since = now
        return undefined
      }
    }
  },

  view(state, seat) {
    const peek = state.peek && state.peek.seat === seat && state.peek.deck === state.deckVersion ? state.peek.cards : null
    return {
      hands: state.hands.map((cards, index) => maskAction(cards, index === seat)),
      counts: state.hands.map(cards => cards.length),
      deck: state.deck.length,
      bombs: state.deck.filter(card => card.kind === 'bomb').length,
      discardTop: state.discard[state.discard.length - 1] ?? null,
      alive: state.alive,
      out: state.out,
      current: state.current,
      turns: state.turns,
      peek,
      favor: state.favor,
      defusing: state.defusing ? state.defusing.seat : null,
      since: state.since,
      turnTimer: Number(state.options.turnTimer),
      pairSteal: state.options.pairSteal === true,
    }
  },

  waiting(state) {
    if (living(state).length <= 1) return []
    if (state.favor) return [state.favor.target]
    if (state.defusing) return [state.defusing.seat]
    return [state.current]
  },

  bot(state, seat, difficulty, rng) {
    return bombBot(state, seat, difficulty, rng)
  },

  ended(state) {
    return living(state).length <= 1 ? bombEnd(state) : undefined
  },

  finish(state) {
    return bombEnd(state)
  },

  deadline(state) {
    const seconds = Number(state.options.turnTimer)
    if (!seconds || living(state).length <= 1) return undefined
    const deadline = state.since + seconds * 1000
    if (state.favor) return { seat: state.favor.target, deadline, action: { type: 'give', card: state.hands[state.favor.target]![0]!.id } }
    if (state.defusing) return { seat: state.defusing.seat, deadline, action: { type: 'hide', position: Math.floor(state.deck.length / 2) } }
    return { seat: state.current, deadline, action: { type: 'draw' } }
  },
}

/** The last one standing wins; the others rank by how long they lasted. */
function bombEnd(state: BombState): GameEnd {
  const standing = living(state)
  const order = [...standing, ...[...state.out].reverse()]
  const ranking = order.map(seat => state.seats[seat]!.id)
  const winners = standing.length === 1 ? [state.seats[standing[0]!]!.id] : []
  return { winners, losers: ranking.filter(id => !winners.includes(id)), ranking }
}

/**
 * A Bomb Draw bot: the likelier a bomb on top, the more it wants to avoid drawing; it peeks, then
 * skips, attacks or shuffles away a bomb it knows of, and asks favors or steals in pairs to get a
 * defuse when it has none.
 */
export function bombBot(state: BombState, seat: number, difficulty: Difficulty, rng: Rng): BombAction | undefined {
  const hand = state.hands[seat]!
  if (state.favor?.target === seat) {
    const value = (card: ActionCard) => (card.kind === 'defuse' ? 10 : ['skip', 'attack'].includes(card.kind!) ? 5 : PAIR_KINDS.includes(card.kind!) ? 1 : 3)
    const give = difficulty === 'easy' ? hand[rng.int(hand.length)]! : [...hand].sort((a, b) => value(a) - value(b))[0]!
    return { type: 'give', card: give.id }
  }
  if (state.defusing?.seat === seat) {
    // On hard the bomb goes right on top, for the next player; otherwise somewhere at random.
    const position = difficulty === 'hard' && state.turns <= 1 ? 0 : rng.int(state.deck.length + 1)
    return { type: 'hide', position }
  }
  if (state.current !== seat || state.favor || state.defusing) return undefined
  const find = (kind: BombKind) => hand.find(card => card.kind === kind)
  const others = living(state).filter(other => other !== seat)
  const richest = [...others].sort((a, b) => state.hands[b]!.length - state.hands[a]!.length)[0]!
  const knows = state.peek && state.peek.seat === seat && state.peek.deck === state.deckVersion ? state.peek.cards : null
  const bombs = state.deck.filter(card => card.kind === 'bomb').length
  const risk = state.deck.length ? bombs / state.deck.length : 0
  const threshold = difficulty === 'hard' ? 0.15 : difficulty === 'medium' ? 0.25 : 0.2 + rng.next() * 0.5
  const hasDefuse = !!find('defuse')
  const escape = () => {
    const card = find('skip') ?? find('attack') ?? find('shuffle')
    return card ? { type: 'play' as const, cards: [card.id] } : undefined
  }
  if (knows) {
    if (knows[0]?.kind === 'bomb') return escape() ?? { type: 'draw' }
    return { type: 'draw' }
  }
  if (risk > threshold && difficulty !== 'easy') {
    const peek = find('peek')
    if (peek) return { type: 'play', cards: [peek.id] }
    if (!hasDefuse || difficulty === 'hard') {
      const away = escape()
      if (away && (!hasDefuse || risk > 0.35)) return away
    }
  }
  if (!hasDefuse && difficulty !== 'easy') {
    const favor = find('favor')
    if (favor && state.hands[richest]!.length) return { type: 'play', cards: [favor.id], target: richest }
    if (state.options.pairSteal === true) {
      const pair = PAIR_KINDS.map(kind => hand.filter(card => card.kind === kind)).find(cards => cards.length >= 2)
      if (pair && state.hands[richest]!.length) return { type: 'play', cards: [pair[0]!.id, pair[1]!.id], target: richest }
    }
  }
  if (difficulty === 'easy' && rng.next() < 0.25) {
    const any = hand.find(card => ['skip', 'shuffle', 'peek'].includes(card.kind!))
    if (any) return { type: 'play', cards: [any.id] }
  }
  return { type: 'draw' }
}
