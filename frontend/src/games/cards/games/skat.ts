import { mask, shuffle, type Card, type Rng, type Suit } from '../engine/card-engine'
import { checkedOptions, endByScore, nextSeat, note, type BaseState, type CardGame, type Difficulty, type Options } from '../engine/types'

/**
 * Skat for three: 32 cards (7 to ace), ten each and two in the skat. The bidding decides who plays
 * alone against the other two: middlehand bids to forehand, then rearhand to whoever is left. The
 * declarer may take up the skat and lay two cards away, or play "hand"; then names the game: a suit
 * (its cards and the four jacks are trumps), grand (the jacks alone) or null (no tricks at all).
 * A suit game or grand is won with 61 of the 120 card points. Its value is the suit's base times
 * the matadors ("with" or "without" so many top trumps) plus one for the game and one for each of
 * hand, schneider, schwarz and their announcements. A game worth less than the bid is lost.
 * Won games score their value, lost ones twice it, taken off.
 */
export type GameType = Suit | 'grand' | 'null'
export type Declaration = { game: GameType; hand: boolean; schneider?: boolean; schwarz?: boolean; ouvert?: boolean }

export const BASE: Record<Exclude<GameType, 'null'>, number> = { D: 9, H: 10, S: 11, C: 12, grand: 24 }
const JACK_ORDER: readonly Suit[] = ['C', 'S', 'H', 'D']
const SUIT_ORDER: readonly number[] = [14, 10, 13, 12, 9, 8, 7]

export function nullValue(declaration: Pick<Declaration, 'hand' | 'ouvert'>): number {
  return declaration.ouvert ? (declaration.hand ? 59 : 46) : declaration.hand ? 35 : 23
}

/** Every value a game can have, the bids in order. */
export const BIDS: readonly number[] = [...new Set([
  ...Object.values(BASE).flatMap((base) => Array.from({ length: 17 }, (_, n) => base * (n + 2))),
  23, 35, 46, 59,
])].filter((value) => value >= 18).sort((a, b) => a - b)

export function skatDeck(): Card[] {
  const cards: Card[] = []
  for (const suit of ['C', 'S', 'H', 'D'] as const) for (const rank of [7, 8, 9, 10, 11, 12, 13, 14]) cards.push({ id: cards.length, suit, rank, faceUp: false })
  return cards
}

export const cardPoints = (card: Card) => ({ 14: 11, 10: 10, 13: 4, 12: 3, 11: 2 } as Record<number, number>)[card.rank!] ?? 0

export function isTrump(card: Card, game: GameType): boolean {
  if (game === 'null') return false
  return card.rank === 11 || card.suit === game
}

/** The suit a card follows: trump for trumps, else its own. */
export const followSuit = (card: Card, game: GameType): Suit | 'T' => (isTrump(card, game) ? 'T' : card.suit!)

/** How strong a card is in [game] within what it follows: jacks above the trump suit's cards. */
export function power(card: Card, game: GameType): number {
  if (game === 'null') return card.rank!
  if (card.rank === 11) return 100 + (4 - JACK_ORDER.indexOf(card.suit!))
  return 20 - SUIT_ORDER.indexOf(card.rank!)
}

/** The seat whose card takes [trick]: the highest trump, else the highest of the suit led. */
export function trickWinner(trick: readonly { seat: number; card: Card }[], game: GameType): number {
  let best = trick[0]!
  for (const play of trick.slice(1)) {
    const suit = followSuit(play.card, game)
    const bestSuit = followSuit(best.card, game)
    if ((suit === 'T' && bestSuit !== 'T') || (suit === bestSuit && power(play.card, game) > power(best.card, game))) best = play
  }
  return best.seat
}

/** The cards of [hand] that may be played on [trick]: the suit led if one can. */
export function legalPlays(hand: readonly Card[], trick: readonly { card: Card }[], game: GameType): Card[] {
  if (!trick.length) return [...hand]
  const led = followSuit(trick[0]!.card, game)
  const following = hand.filter((card) => followSuit(card, game) === led)
  return following.length ? following : [...hand]
}

/** The matadors of [cards] in [game]: with (positive) or without (negative) so many top trumps in a row. */
export function matadors(cards: readonly Card[], game: Exclude<GameType, 'null'>): number {
  const order: [Suit, number][] = JACK_ORDER.map((suit): [Suit, number] => [suit, 11])
  if (game !== 'grand') for (const rank of SUIT_ORDER) order.push([game, rank])
  const has = (suit: Suit, rank: number) => cards.some((card) => card.suit === suit && card.rank === rank)
  const with_ = has(order[0]![0], order[0]![1])
  let count = 0
  for (const [suit, rank] of order) {
    if (has(suit, rank) !== with_) break
    count++
  }
  return with_ ? count : -count
}

/** What a suit game or grand is worth with [cards] (the declarer's twelve), before schneider or schwarz are known. */
export function baseValue(cards: readonly Card[], declaration: Declaration, reached: { schneider?: boolean; schwarz?: boolean } = {}): number {
  if (declaration.game === 'null') return nullValue(declaration)
  let multiplier = Math.abs(matadors(cards, declaration.game)) + 1
  if (declaration.hand) multiplier++
  if (reached.schneider || declaration.schneider) multiplier++
  if (declaration.schneider) multiplier++
  if (reached.schwarz || declaration.schwarz) multiplier++
  if (declaration.schwarz) multiplier++
  if (declaration.ouvert) multiplier++
  return BASE[declaration.game] * multiplier
}

/** Whether [declaration] may be made: announcements need a hand game, each the one before it. */
export function validDeclaration(declaration: Declaration): boolean {
  const { game, hand, schneider, schwarz, ouvert } = declaration
  if (!['C', 'S', 'H', 'D', 'grand', 'null'].includes(game)) return false
  if (game === 'null') return !schneider && !schwarz
  if ((schneider || schwarz || ouvert) && !hand) return false
  if (schwarz && !schneider) return false
  if (ouvert && !schwarz) return false
  return true
}

export type HandResult = {
  declarer: number
  declaration: Declaration
  bid: number
  points: number
  won: boolean
  value: number
  score: number
  schneider: boolean
  schwarz: boolean
  overbid: boolean
  matadors: number
  skat: Card[]
}

export type SkatState = BaseState & {
  options: Options
  hands: Card[][]
  skat: Card[]
  dealer: number
  phase: 'bid' | 'skat' | 'discard' | 'declare' | 'play' | 'trickDone' | 'handOver' | 'over'
  bidding: { stage: 1 | 2; asker: number; listener: number; value: number; turn: 'asker' | 'listener' | 'last'; out: number[] }
  declarer: number
  bid: number
  declaration?: Declaration
  /** The declarer's twelve cards when the game was named, for the matadors. */
  twelve: Card[]
  put: Card[]
  trick: { seat: number; card: Card }[]
  current: number
  taken: Card[][]
  tricksWon: number[]
  scores: number[]
  deal: number
  result?: HandResult
  since: number
}

export type SkatAction =
  | { type: 'bid'; value: number } | { type: 'hold' } | { type: 'pass' }
  | { type: 'pickup' } | { type: 'hand' } | { type: 'discard'; cards: number[] }
  | { type: 'declare'; declaration: Declaration }
  | { type: 'play'; card: number } | { type: 'continue' }

const TRICK_PAUSE = 1300
const HAND_PAUSE = 9000
const forehand = (state: SkatState) => nextSeat(state.dealer, 3)
const middlehand = (state: SkatState) => nextSeat(state.dealer, 3, 2)

/** Cards in the order a hand is shown in [game]: trumps first, highest first, then the suits. */
export function sortForGame(cards: Card[], game: GameType | undefined): Card[] {
  const g = game ?? 'grand'
  const suitRank: Record<string, number> = { T: 0, C: 1, S: 2, H: 3, D: 4 }
  return [...cards].sort((a, b) => suitRank[followSuit(a, g)]! - suitRank[followSuit(b, g)]! || power(b, g) - power(a, g))
}

function deal(state: SkatState, rng: Rng, now: number) {
  const deck = shuffle(skatDeck(), rng)
  state.hands = [0, 1, 2].map((seat) => sortForGame(deck.slice(seat * 10, seat * 10 + 10), undefined))
  state.skat = deck.slice(30)
  state.phase = 'bid'
  state.bidding = { stage: 1, asker: middlehand(state), listener: forehand(state), value: 0, turn: 'asker', out: [] }
  state.declarer = -1
  state.bid = 0
  state.declaration = undefined
  state.twelve = []
  state.put = []
  state.trick = []
  state.taken = [[], [], []]
  state.tricksWon = [0, 0, 0]
  state.result = undefined
  state.since = now
}

/** The bidding goes on: the second round, or the declarer found, or all passed (dealt again). */
function afterPass(state: SkatState, passer: number, rng: Rng, now: number) {
  const b = state.bidding
  b.out.push(passer)
  if (b.stage === 1) {
    const stays = passer === b.asker ? b.listener : b.asker
    state.bidding = { ...b, stage: 2, asker: state.dealer, listener: stays, turn: 'asker' }
    return
  }
  if (b.turn === 'last') {
    note(state, 'cards.events.allPassed')
    state.dealer = nextSeat(state.dealer, 3)
    deal(state, rng, now)
    return
  }
  const winner = passer === b.asker ? b.listener : b.asker
  if (b.value === 0) {
    // Nobody bid: the one left may still play for 18.
    state.bidding = { ...b, turn: 'last' }
    return
  }
  startDeclarer(state, winner, b.value)
}

function startDeclarer(state: SkatState, seat: number, bid: number) {
  state.declarer = seat
  state.bid = bid
  state.phase = 'skat'
  note(state, 'cards.events.wonBid', { who: seat, values: { value: bid } })
}

function endHand(state: SkatState, now: number) {
  const declarer = state.declarer
  const declaration = state.declaration!
  const own = [...state.taken[declarer]!, ...state.put]
  const points = own.reduce((sum, card) => sum + cardPoints(card), 0)
  const tricks = state.tricksWon[declarer]!
  let won: boolean
  let value: number
  let schneider = false
  let schwarz = false
  let overbid = false
  const mats = declaration.game === 'null' ? 0 : matadors(state.twelve, declaration.game)
  if (declaration.game === 'null') {
    won = tricks === 0
    value = nullValue(declaration)
    if (value < state.bid) {
      overbid = true
      won = false
    }
  } else {
    schneider = points >= 90 || points <= 30
    schwarz = tricks === 10 || tricks === 0
    won = points >= 61
    if (declaration.schneider && points < 90) won = false
    if (declaration.schwarz && tricks < 10) won = false
    value = baseValue(state.twelve, declaration, { schneider, schwarz })
    if (value < state.bid) {
      overbid = true
      won = false
      value = BASE[declaration.game] * Math.ceil(state.bid / BASE[declaration.game])
    }
  }
  const score = won ? value : -2 * value
  state.scores[declarer]! += score
  state.result = { declarer, declaration, bid: state.bid, points, won, value, score, schneider, schwarz, overbid, matadors: mats, skat: state.put.map((card) => ({ ...card, faceUp: true })) }
  note(state, won ? 'cards.events.declarerWon' : 'cards.events.declarerLost', { who: declarer, values: { value } })
  state.deal++
  state.phase = state.deal > Number(state.options.deals) ? 'over' : 'handOver'
  state.since = now
}

function completeTrick(state: SkatState, now: number) {
  const winner = trickWinner(state.trick, state.declaration!.game)
  state.taken[winner]!.push(...state.trick.map((play) => play.card))
  state.tricksWon[winner]!++
  state.trick = []
  state.current = winner
  const played = state.tricksWon.reduce((sum, count) => sum + count, 0)
  // Null is lost with the declarer's first trick: no need to play on.
  if (played === 10 || (state.declaration!.game === 'null' && winner === state.declarer)) endHand(state, now)
  else state.phase = 'play'
}

export const skat: CardGame<SkatState, SkatAction> = {
  id: 'skat',
  icon: '♣️',
  gambling: false,
  players: [3, 3],
  options: [{ key: 'deals', values: [6, 3, 9, 12, 18] }],

  setup(seats, options, { rng, now }) {
    const state = {
      seats, events: [], seq: 0, options: checkedOptions(this.options, options),
      dealer: rng.int(3), scores: [0, 0, 0], deal: 1, current: 0,
    } as unknown as SkatState
    deal(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    const b = state.bidding
    switch (action?.type) {
      case 'bid': {
        if (state.phase !== 'bid' || b.turn !== 'asker' || seat !== b.asker) return 'cards.errors.notYourTurn'
        const value = Number(action.value)
        if (!BIDS.includes(value) || value <= b.value) return 'cards.errors.notAllowed'
        b.value = value
        b.turn = 'listener'
        note(state, 'cards.events.bidValue', { who: seat, values: { value } })
        return undefined
      }
      case 'hold': {
        if (state.phase !== 'bid') return 'cards.errors.notNow'
        if (b.turn === 'last' && seat === b.listener) {
          startDeclarer(state, seat, 18)
          return undefined
        }
        if (b.turn !== 'listener' || seat !== b.listener) return 'cards.errors.notYourTurn'
        b.turn = 'asker'
        note(state, 'cards.events.holds', { who: seat, values: { value: b.value } })
        return undefined
      }
      case 'pass': {
        if (state.phase !== 'bid') return 'cards.errors.notNow'
        const whose = b.turn === 'asker' ? b.asker : b.listener
        if (seat !== whose) return 'cards.errors.notYourTurn'
        note(state, 'cards.events.pass', { who: seat })
        afterPass(state, seat, rng, now)
        return undefined
      }
      case 'pickup':
        if (state.phase !== 'skat' || seat !== state.declarer) return 'cards.errors.notNow'
        state.hands[seat] = sortForGame([...state.hands[seat]!, ...state.skat.map((card) => ({ ...card }))], undefined)
        state.skat = []
        state.phase = 'discard'
        note(state, 'cards.events.pickedSkat', { who: seat })
        return undefined
      case 'hand':
        if (state.phase !== 'skat' || seat !== state.declarer) return 'cards.errors.notNow'
        state.phase = 'declare'
        state.put = state.skat
        state.skat = []
        state.declaration = { game: 'grand', hand: true }
        return undefined
      case 'discard': {
        if (state.phase !== 'discard' || seat !== state.declarer) return 'cards.errors.notNow'
        const ids = [...new Set(action.cards)]
        const hand = state.hands[seat]!
        if (ids.length !== 2 || !ids.every((id) => hand.some((card) => card.id === id))) return 'cards.errors.passTwo'
        state.put = hand.filter((card) => ids.includes(card.id))
        state.hands[seat] = hand.filter((card) => !ids.includes(card.id))
        state.phase = 'declare'
        state.declaration = { game: 'grand', hand: false }
        return undefined
      }
      case 'declare': {
        if (state.phase !== 'declare' || seat !== state.declarer) return 'cards.errors.notNow'
        const hand = state.declaration?.hand === true
        const d = action.declaration
        const declaration: Declaration = { game: d?.game, hand, schneider: !!d?.schneider, schwarz: !!d?.schwarz, ouvert: !!d?.ouvert }
        if (!validDeclaration(declaration)) return 'cards.errors.notAllowed'
        state.declaration = declaration
        state.twelve = [...state.hands[seat]!, ...state.put]
        state.hands = state.hands.map((cards) => sortForGame(cards, declaration.game))
        state.phase = 'play'
        state.current = forehand(state)
        note(state, 'cards.events.declared', { who: seat, values: { game: declaration.game } })
        return undefined
      }
      case 'play': {
        if (state.phase !== 'play' || seat !== state.current) return 'cards.errors.notYourTurn'
        const card = legalPlays(state.hands[seat]!, state.trick, state.declaration!.game).find((each) => each.id === action.card)
        if (!card) return 'cards.errors.cannotPlay'
        state.hands[seat] = state.hands[seat]!.filter((each) => each.id !== card.id)
        state.trick.push({ seat, card: { ...card, faceUp: true } })
        if (state.trick.length === 3) {
          state.phase = 'trickDone'
          state.current = -1
          state.since = now
        } else state.current = nextSeat(seat, 3)
        return undefined
      }
      case 'continue':
        if (state.phase === 'trickDone') {
          completeTrick(state, now)
          return undefined
        }
        if (state.phase === 'handOver') {
          state.dealer = nextSeat(state.dealer, 3)
          deal(state, rng, now)
          return undefined
        }
        return 'cards.errors.notNow'
    }
    return 'cards.errors.notAllowed'
  },

  view(state, seat) {
    const open = state.declaration?.ouvert && state.phase !== 'declare'
    const winner = state.phase === 'trickDone' ? trickWinner(state.trick, state.declaration!.game) : -1
    return {
      phase: state.phase,
      hands: state.hands.map((cards, index) => mask(cards, index === seat || (open === true && index === state.declarer) || state.phase === 'handOver' || state.phase === 'over')),
      counts: state.hands.map((cards) => cards.length),
      skatCount: state.skat.length,
      put: seat === state.declarer || state.phase === 'handOver' || state.phase === 'over' ? state.put : state.put.map(() => ({ id: -1, suit: null, rank: null, faceUp: false })),
      dealer: state.dealer,
      forehand: forehand(state),
      bidding: state.bidding,
      declarer: state.declarer,
      bid: state.bid,
      declaration: state.declaration,
      trick: state.trick,
      trickWinner: winner,
      current: state.current,
      legal: seat >= 0 && state.phase === 'play' && state.current === seat ? legalPlays(state.hands[seat]!, state.trick, state.declaration!.game).map((card) => card.id) : [],
      tricksWon: state.tricksWon,
      scores: state.scores,
      deal: state.deal,
      deals: Number(state.options.deals),
      result: state.result,
    }
  },

  waiting(state) {
    const b = state.bidding
    if (state.phase === 'bid') return [b.turn === 'asker' ? b.asker : b.listener]
    if (state.phase === 'skat' || state.phase === 'discard' || state.phase === 'declare') return [state.declarer]
    return state.phase === 'play' ? [state.current] : []
  },

  bot: (state, seat, difficulty, rng) => skatBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? endByScore(state.seats, state.scores) : undefined),
  finish(state) {
    state.phase = 'over'
    return endByScore(state.seats, state.scores)
  },
  deadline(state) {
    if (state.phase === 'trickDone') return { seat: -1, deadline: state.since + TRICK_PAUSE, action: { type: 'continue' } }
    if (state.phase === 'handOver') return { seat: -1, deadline: state.since + HAND_PAUSE, action: { type: 'continue' } }
    return undefined
  },
}

// ---- The bots ----

/** How good [cards] are for [game]: a rough count of tricks and control, and whether a bot would play it. */
export function judge(cards: readonly Card[], game: GameType, difficulty: Difficulty): { playable: boolean; strength: number } {
  const jacks = cards.filter((card) => card.rank === 11)
  if (game === 'null') {
    // Every suit low enough: its highest card covered by low ones beneath it.
    const bySuit = (['C', 'S', 'H', 'D'] as const).map((suit) => cards.filter((card) => card.suit === suit).map((card) => card.rank!).sort((a, b) => a - b))
    let danger = 0
    for (const ranks of bySuit) {
      ranks.forEach((rank, index) => {
        // The n-th lowest card is safe when n lower cards stand below it.
        const lowestPossible = 7 + index
        if (rank > lowestPossible + 1) danger += rank - lowestPossible - 1
      })
    }
    return { playable: danger <= (difficulty === 'hard' ? 1 : 0), strength: 10 - danger }
  }
  const trumps = cards.filter((card) => isTrump(card, game))
  const aces = cards.filter((card) => card.rank === 14 && !isTrump(card, game)).length
  const tens = cards.filter((card) => card.rank === 10 && !isTrump(card, game) && cards.some((other) => other.suit === card.suit && other.rank === 14)).length
  const topJacks = jacks.filter((card) => card.suit === 'C' || card.suit === 'S').length
  const strength = trumps.length * 1.1 + topJacks * 0.8 + jacks.length * 0.4 + aces * 1.2 + tens * 0.6
  const scale = cards.length / 10
  if (game === 'grand') return { playable: jacks.length >= 2 && topJacks >= 1 && aces >= 2 && strength >= 9 * scale, strength }
  const need = difficulty === 'easy' ? 7.5 : difficulty === 'medium' ? 8.5 : 8.8
  return { playable: trumps.length >= 5 && strength >= need * scale, strength }
}

/** The highest bid a bot goes to with [cards], and the game it has in mind. */
export function maxBid(cards: readonly Card[], difficulty: Difficulty): { value: number; game?: GameType } {
  let best: { value: number; game?: GameType } = { value: 0 }
  for (const game of ['C', 'S', 'H', 'D', 'grand', 'null'] as const) {
    const { playable } = judge(cards, game, difficulty)
    if (!playable) continue
    // With the skat to come, a matador or two more may turn up: bid on what is held.
    const value = game === 'null' ? 23 : BASE[game] * (Math.abs(matadors(cards, game)) + 1)
    if (value > best.value) best = { value, game }
  }
  return best
}

/** The best game for the declarer's cards now, the one worth at least the bid if any. */
function chooseGame(cards: readonly Card[], bid: number, hand: boolean, difficulty: Difficulty): Declaration {
  const options = (['C', 'S', 'H', 'D', 'grand', 'null'] as const).map((game) => {
    const declaration: Declaration = { game, hand }
    const { playable, strength } = judge(cards, game, difficulty)
    const value = baseValue(cards, declaration)
    return { declaration, playable, strength, value }
  })
  const fit = options.filter((option) => option.value >= bid && (option.playable || option.declaration.game !== 'null'))
  const pool = fit.length ? fit : options.filter((option) => option.declaration.game !== 'null')
  pool.sort((a, b) => Number(b.playable) - Number(a.playable) || b.strength - a.strength)
  return pool[0]!.declaration
}

/** The two cards a bot lays away: high points from short suits it cannot hold, never trumps or aces. */
function discards(cards: readonly Card[], game: GameType): number[] {
  if (game === 'null') return [...cards].sort((a, b) => b.rank! - a.rank!).slice(0, 2).map((card) => card.id)
  const count = (suit: Suit) => cards.filter((card) => !isTrump(card, game) && card.suit === suit).length
  const score = (card: Card) => {
    if (isTrump(card, game)) return -100
    if (card.rank === 14) return -50
    const hasAce = cards.some((other) => other.suit === card.suit && other.rank === 14)
    return (card.rank === 10 && !hasAce ? 30 : 0) + cardPoints(card) + (4 - count(card.suit!)) * 6
  }
  return [...cards].sort((a, b) => score(b) - score(a)).slice(0, 2).map((card) => card.id)
}

/** The bot's card in a trick, by a few sound rules of play. */
function playCard(state: SkatState, seat: number, difficulty: Difficulty, rng: Rng): number {
  const game = state.declaration!.game
  const hand = state.hands[seat]!
  const legal = legalPlays(hand, state.trick, game)
  if (legal.length === 1) return legal[0]!.id
  if (difficulty === 'easy' && rng.next() < 0.45) return legal[rng.int(legal.length)]!.id
  const declarer = seat === state.declarer
  const byPower = (cards: Card[]) => [...cards].sort((a, b) => power(a, game) - power(b, game))
  const cheap = (cards: Card[]) => [...cards].sort((a, b) => cardPoints(a) - cardPoints(b) || power(a, game) - power(b, game))
  if (game === 'null') {
    if (declarer) {
      if (!state.trick.length) return byPower(legal)[0]!.id
      const winning = state.trick.length ? trickWinner(state.trick, game) : -1
      const top = state.trick.find((play) => play.seat === winning)!.card
      const under = legal.filter((card) => followSuit(card, game) !== followSuit(top, game) || card.rank! < top.rank!)
      return (under.length ? byPower(under).at(-1)! : byPower(legal).at(-1)!).id
    }
    return byPower(legal)[0]!.id
  }
  if (!state.trick.length) {
    const trumps = hand.filter((card) => isTrump(card, game))
    if (declarer && trumps.length >= 3) return byPower(trumps).at(-1)!.id
    const aces = hand.filter((card) => card.rank === 14 && !isTrump(card, game))
    if (aces.length) return aces[0]!.id
    const plain = hand.filter((card) => !isTrump(card, game))
    return cheap(plain.length ? plain : hand)[0]!.id
  }
  const winner = trickWinner(state.trick, game)
  const partnerWins = !declarer && winner !== state.declarer
  const last = state.trick.length === 2
  const pointsIn = state.trick.reduce((sum, play) => sum + cardPoints(play.card), 0)
  if (partnerWins) {
    // The partner takes it: last to play, give points (but not a trump); else the declarer may still come over it.
    if (!last) return cheap(legal)[0]!.id
    const smear = legal.filter((card) => !isTrump(card, game))
    return [...(smear.length ? smear : legal)].sort((a, b) => cardPoints(b) - cardPoints(a))[0]!.id
  }
  const beats = legal.filter((card) => trickWinner([...state.trick, { seat, card }], game) === seat)
  if (beats.length && (pointsIn >= 10 || last || declarer)) return cheap(beats)[0]!.id
  return cheap(legal)[0]!.id
}

export function skatBot(state: SkatState, seat: number, difficulty: Difficulty, rng: Rng): SkatAction | undefined {
  const b = state.bidding
  const hand = state.hands[seat]!
  switch (state.phase) {
    case 'bid': {
      const limit = maxBid(hand, difficulty).value + (difficulty === 'easy' && rng.next() < 0.3 ? 12 : 0)
      if (b.turn === 'asker' && seat === b.asker) {
        const next = BIDS.find((value) => value > b.value)!
        return next <= limit ? { type: 'bid', value: next } : { type: 'pass' }
      }
      if (seat !== b.listener) return undefined
      if (b.turn === 'last') return limit >= 18 ? { type: 'hold' } : { type: 'pass' }
      return b.value <= limit ? { type: 'hold' } : { type: 'pass' }
    }
    case 'skat': {
      if (seat !== state.declarer) return undefined
      const { strength } = judge(hand, maxBid(hand, difficulty).game ?? 'grand', difficulty)
      return difficulty === 'hard' && strength >= 12.5 ? { type: 'hand' } : { type: 'pickup' }
    }
    case 'discard': {
      if (seat !== state.declarer) return undefined
      return { type: 'discard', cards: discards(hand, chooseGame(hand, state.bid, false, difficulty).game) }
    }
    case 'declare':
      if (seat !== state.declarer) return undefined
      // Playing hand, the skat is not known to the declarer either.
      return { type: 'declare', declaration: chooseGame(state.declaration?.hand ? hand : [...hand, ...state.put], state.bid, state.declaration?.hand === true, difficulty) }
    case 'play':
      return state.current === seat ? { type: 'play', card: playCard(state, seat, difficulty, rng) } : undefined
  }
  return undefined
}
