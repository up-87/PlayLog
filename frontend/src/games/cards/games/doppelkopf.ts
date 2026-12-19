import { mask, shuffle, type Card, type Rng, type Suit } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

/**
 * Doppelkopf for four: 48 cards (two of each 9 to ace), twelve each. Whoever holds a queen of clubs
 * plays "Re", the other two "Kontra"; who is with whom shows only as the queens fall (or are
 * announced). Trumps, highest first: the ten of hearts, the queens, the jacks (clubs, spades, hearts,
 * diamonds each), then diamonds ace, ten, king, nine. Of two equal cards the first played wins.
 * Re needs 121 of the 240 card points; Kontra wins with 120. Holding both queens of clubs, one plays
 * alone against three (a silent wedding) and scores three times.
 *
 * Game points: 1 for winning, 1 more for winning against the queens (Kontra), 1 each when the losers
 * stay under 90, 60, 30 or take no trick, 2 for each announcement (Re or Kontra, made before one's
 * second card). With extras on: catching a fox (an ace of diamonds of the other side), a
 * Doppelkopf (a trick of 40 points or more) and a Charlie (the last trick won with a jack of clubs)
 * score one each for the side that does it.
 */
export type DokoState = BaseState & {
  options: Options
  hands: Card[][]
  /** Re seats, known to the host from the start. */
  re: number[]
  phase: 'play' | 'trickDone' | 'handOver' | 'over'
  trick: { seat: number; card: Card }[]
  current: number
  leader: number
  dealer: number
  taken: Card[][]
  tricks: number
  announced: { re: number | null; kontra: number | null }
  /** Seats whose side everyone knows, by a queen of clubs played or an announcement. */
  revealed: boolean[]
  extras: { re: string[]; kontra: string[] }
  scores: number[]
  deal: number
  result?: DokoResult
  since: number
  /** The cards each seat has played this hand, to know when an announcement is still allowed. */
  played: number[]
}

export type DokoResult = { re: number[]; rePoints: number; winner: 're' | 'kontra'; points: number; parts: string[]; solo: boolean; perSeat: number[] }

export type DokoAction = { type: 'play'; card: number } | { type: 'announce' } | { type: 'continue' }

const TRICK_PAUSE = 1300
const HAND_PAUSE = 9000

export function dokoDeck(): Card[] {
  const cards: Card[] = []
  for (let copy = 0; copy < 2; copy++) for (const suit of ['C', 'S', 'H', 'D'] as const) for (const rank of [9, 10, 11, 12, 13, 14]) cards.push({ id: cards.length, suit, rank, faceUp: false })
  return cards
}

export const cardPoints = (card: Card) => ({ 14: 11, 10: 10, 13: 4, 12: 3, 11: 2 } as Record<number, number>)[card.rank!] ?? 0
const isQueenOfClubs = (card: Card) => card.suit === 'C' && card.rank === 12

/** Where a trump stands, highest 100 + …; undefined for a plain card. */
export function trumpPower(card: Card): number | undefined {
  if (card.suit === 'H' && card.rank === 10) return 120
  const order: Suit[] = ['C', 'S', 'H', 'D']
  if (card.rank === 12) return 110 - order.indexOf(card.suit!)
  if (card.rank === 11) return 105 - order.indexOf(card.suit!)
  if (card.suit === 'D') return ({ 14: 100, 10: 99, 13: 98, 9: 97 } as Record<number, number>)[card.rank!]
  return undefined
}
export const isTrump = (card: Card) => trumpPower(card) !== undefined
export const followSuit = (card: Card): Suit | 'T' => (isTrump(card) ? 'T' : card.suit!)
const plainPower = (card: Card) => ({ 14: 4, 10: 3, 13: 2, 9: 1 } as Record<number, number>)[card.rank!] ?? 0
export const power = (card: Card) => trumpPower(card) ?? plainPower(card)

export function trickWinner(trick: readonly { seat: number; card: Card }[]): number {
  let best = trick[0]!
  for (const play of trick.slice(1)) {
    const suit = followSuit(play.card)
    const bestSuit = followSuit(best.card)
    // Only a higher card wins: of two equal ones, the first played stays.
    if ((suit === 'T' && bestSuit !== 'T') || (suit === bestSuit && power(play.card) > power(best.card))) best = play
  }
  return best.seat
}

export function legalPlays(hand: readonly Card[], trick: readonly { card: Card }[]): Card[] {
  if (!trick.length) return [...hand]
  const led = followSuit(trick[0]!.card)
  const following = hand.filter((card) => followSuit(card) === led)
  return following.length ? following : [...hand]
}

export function sortHand(cards: Card[]): Card[] {
  const order: Record<string, number> = { T: 0, C: 1, S: 2, H: 3 }
  return [...cards].sort((a, b) => order[followSuit(a)]! - order[followSuit(b)]! || power(b) - power(a))
}

function deal(state: DokoState, rng: Rng, now: number) {
  const deck = shuffle(dokoDeck(), rng)
  state.hands = [0, 1, 2, 3].map((seat) => sortHand(deck.slice(seat * 12, seat * 12 + 12)))
  state.re = state.hands.flatMap((hand, seat) => (hand.some(isQueenOfClubs) ? [seat] : []))
  state.phase = 'play'
  state.trick = []
  state.leader = nextSeat(state.dealer, 4)
  state.current = state.leader
  state.taken = [[], [], [], []]
  state.tricks = 0
  state.announced = { re: null, kontra: null }
  state.revealed = [false, false, false, false]
  state.extras = { re: [], kontra: [] }
  state.result = undefined
  state.played = [0, 0, 0, 0]
  state.since = now
}

const sideOf = (state: DokoState, seat: number): 're' | 'kontra' => (state.re.includes(seat) ? 're' : 'kontra')

function completeTrick(state: DokoState, now: number) {
  const winner = trickWinner(state.trick)
  const side = sideOf(state, winner)
  const points = state.trick.reduce((sum, play) => sum + cardPoints(play.card), 0)
  if (state.options.extras === true) {
    if (points >= 40) state.extras[side].push('doppelkopf')
    for (const play of state.trick) {
      if (play.card.suit === 'D' && play.card.rank === 14 && sideOf(state, play.seat) !== side) state.extras[side].push('fox')
    }
    if (state.tricks === 11) {
      const charlie = state.trick.find((play) => play.seat === winner)!.card
      if (charlie.suit === 'C' && charlie.rank === 11) state.extras[side].push('charlie')
    }
  }
  state.taken[winner]!.push(...state.trick.map((play) => play.card))
  state.tricks++
  state.trick = []
  state.current = winner
  state.leader = winner
  if (state.tricks === 12) endHand(state, now)
  else state.phase = 'play'
}

function endHand(state: DokoState, now: number) {
  const rePoints = state.re.reduce((sum, seat) => sum + state.taken[seat]!.reduce((total, card) => total + cardPoints(card), 0), 0)
  const reTricks = state.re.reduce((sum, seat) => sum + state.taken[seat]!.length / 4, 0)
  const winner: 're' | 'kontra' = rePoints >= 121 ? 're' : 'kontra'
  const loserPoints = winner === 're' ? 240 - rePoints : rePoints
  const loserTricks = winner === 're' ? 12 - reTricks : reTricks
  const parts: string[] = ['won']
  if (winner === 'kontra') parts.push('againstQueens')
  if (loserPoints < 90) parts.push('no90')
  if (loserPoints < 60) parts.push('no60')
  if (loserPoints < 30) parts.push('no30')
  if (loserTricks === 0) parts.push('schwarz')
  // Each announcement counts two.
  if (state.announced.re !== null) parts.push('re')
  if (state.announced.kontra !== null) parts.push('kontra')
  let points = parts.length + Number(state.announced.re !== null) + Number(state.announced.kontra !== null)
  // Extras go to the side that made them, whoever won.
  const own = winner === 're' ? state.extras.re : state.extras.kontra
  const theirs = winner === 're' ? state.extras.kontra : state.extras.re
  points += own.length - theirs.length
  const solo = state.re.length === 1
  const perSeat = [0, 1, 2, 3].map((seat) => {
    const mine = sideOf(state, seat) === winner ? 1 : -1
    return mine * points * (solo && state.re.includes(seat) ? 3 : 1)
  })
  perSeat.forEach((value, seat) => { state.scores[seat]! += value })
  state.result = { re: [...state.re], rePoints, winner, points, parts: [...parts, ...own.map((extra) => `+${extra}`), ...theirs.map((extra) => `-${extra}`)], solo, perSeat }
  note(state, winner === 're' ? 'cards.events.reWins' : 'cards.events.kontraWins', { values: { points: rePoints } })
  state.deal++
  state.phase = state.deal > Number(state.options.deals) ? 'over' : 'handOver'
  state.since = now
}

function ending(state: DokoState): GameEnd {
  const ids = state.seats.map((seat) => seat.id)
  const order = [0, 1, 2, 3].sort((a, b) => state.scores[b]! - state.scores[a]!)
  const best = state.scores[order[0]!]
  const winners = order.filter((seat) => state.scores[seat] === best).map((seat) => ids[seat]!)
  return { winners, losers: ids.filter((id) => !winners.includes(id)), ranking: order.map((seat) => ids[seat]!), points: Object.fromEntries(ids.map((id, seat) => [id, state.scores[seat]!])) }
}

/** Whether [seat] may still announce: before its second card, once per side. */
export function mayAnnounce(state: DokoState, seat: number): boolean {
  if (state.phase !== 'play' && state.phase !== 'trickDone') return false
  if (state.played[seat]! > 1) return false
  return state.announced[sideOf(state, seat)] === null
}

export const doppelkopf: CardGame<DokoState, DokoAction> = {
  id: 'doppelkopf',
  icon: '👸',
  gambling: false,
  players: [4, 4],
  options: [
    { key: 'deals', values: [8, 4, 12, 16, 24] },
    { key: 'extras', values: [true, false] },
  ],

  setup(seats, options, { rng, now }) {
    const state = { seats, events: [], seq: 0, options: checkedOptions(this.options, options), dealer: rng.int(4), scores: [0, 0, 0, 0], deal: 1 } as unknown as DokoState
    deal(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    switch (action?.type) {
      case 'announce': {
        if (!mayAnnounce(state, seat)) return 'cards.errors.notNow'
        const side = sideOf(state, seat)
        state.announced[side] = seat
        state.revealed[seat] = true
        note(state, side === 're' ? 'cards.events.announceRe' : 'cards.events.announceKontra', { who: seat })
        return undefined
      }
      case 'play': {
        if (state.phase !== 'play' || seat !== state.current) return 'cards.errors.notYourTurn'
        const card = legalPlays(state.hands[seat]!, state.trick).find((each) => each.id === action.card)
        if (!card) return 'cards.errors.cannotPlay'
        state.hands[seat] = state.hands[seat]!.filter((each) => each.id !== card.id)
        state.trick.push({ seat, card: { ...card, faceUp: true } })
        state.played[seat]!++
        // A queen of clubs shows its player as Re (unless one plays alone in silence).
        if (isQueenOfClubs(card) && state.re.length === 2) state.revealed[seat] = true
        if (state.trick.length === 4) {
          state.phase = 'trickDone'
          state.current = -1
          state.since = now
        } else state.current = nextSeat(seat, 4)
        return undefined
      }
      case 'continue':
        if (state.phase === 'trickDone') {
          completeTrick(state, now)
          return undefined
        }
        if (state.phase === 'handOver') {
          state.dealer = nextSeat(state.dealer, 4)
          deal(state, rng, now)
          return undefined
        }
        return 'cards.errors.notNow'
    }
    return 'cards.errors.notAllowed'
  },

  view(state, seat) {
    const over = state.phase === 'handOver' || state.phase === 'over'
    // Once both Re players are known, the other two are Kontra; the same the other way round.
    const knownRe = state.re.filter((each) => state.revealed[each])
    const knownKontra = [0, 1, 2, 3].filter((each) => !state.re.includes(each) && state.revealed[each])
    const sides = [0, 1, 2, 3].map((each): 're' | 'kontra' | null => {
      if (over || each === seat) return sideOf(state, each)
      if (state.revealed[each]) return sideOf(state, each)
      if (knownRe.length === 2 || knownKontra.length === 2) return sideOf(state, each)
      return null
    })
    return {
      phase: state.phase,
      hands: state.hands.map((cards, index) => mask(cards, index === seat || over)),
      counts: state.hands.map((cards) => cards.length),
      trick: state.trick,
      trickWinner: state.phase === 'trickDone' ? trickWinner(state.trick) : -1,
      current: state.current,
      dealer: state.dealer,
      legal: seat >= 0 && state.phase === 'play' && state.current === seat ? legalPlays(state.hands[seat]!, state.trick).map((card) => card.id) : [],
      sides,
      announced: state.announced,
      mayAnnounce: seat >= 0 && mayAnnounce(state, seat),
      takenPoints: over ? state.taken.map((cards) => cards.reduce((sum, card) => sum + cardPoints(card), 0)) : null,
      tricks: state.taken.map((cards) => cards.length / 4),
      scores: state.scores,
      deal: state.deal,
      deals: Number(state.options.deals),
      result: state.result,
      silent: seat >= 0 && state.re.length === 1 && state.re[0] === seat,
    }
  },

  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat, difficulty, rng) => dokoBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? ending(state) : undefined),
  finish(state) {
    state.phase = 'over'
    return ending(state)
  },
  deadline(state) {
    if (state.phase === 'trickDone') return { seat: -1, deadline: state.since + TRICK_PAUSE, action: { type: 'continue' } }
    if (state.phase === 'handOver') return { seat: -1, deadline: state.since + HAND_PAUSE, action: { type: 'continue' } }
    return undefined
  },
}

/**
 * A bot: it announces with a strong hand of high trumps; it gives points to a partner it knows is
 * taking the trick, takes a trick worth having with its cheapest winning card, and otherwise
 * plays low. It leads plain aces first, then trumps.
 */
export function dokoBot(state: DokoState, seat: number, difficulty: Difficulty, rng: Rng): DokoAction | undefined {
  if (state.phase !== 'play' || state.current !== seat) return undefined
  const hand = state.hands[seat]!
  const mySide = sideOf(state, seat)
  if (difficulty !== 'easy' && mayAnnounce(state, seat) && state.played[seat] === 0) {
    const high = hand.filter((card) => (trumpPower(card) ?? 0) >= 105).length
    const trumps = hand.filter(isTrump).length
    if (high >= 4 && trumps >= 7 && rng.next() < 0.8) return { type: 'announce' }
  }
  const legal = legalPlays(hand, state.trick)
  const play = (card: Card): DokoAction => ({ type: 'play', card: card.id })
  if (legal.length === 1) return play(legal[0]!)
  if (difficulty === 'easy' && rng.next() < 0.45) return play(legal[rng.int(legal.length)]!)
  const cheap = (cards: Card[]) => [...cards].sort((a, b) => cardPoints(a) - cardPoints(b) || power(a) - power(b))
  // Who is a partner, as far as this seat can tell (it knows its own side, and what is revealed).
  const partner = (other: number) => other !== seat && sideOf(state, other) === mySide && (state.revealed[other] || (mySide === 're' && state.re.length === 2 && state.revealed.some((shown, each) => shown && each !== seat && sideOf(state, each) === 're')) || (mySide === 'kontra' && state.re.every((each) => state.revealed[each])))
  if (!state.trick.length) {
    const aces = hand.filter((card) => !isTrump(card) && card.rank === 14)
    if (aces.length && state.tricks < 4) return play(aces[0]!)
    const trumps = hand.filter(isTrump)
    if (trumps.length >= 5) return play([...trumps].sort((a, b) => power(a) - power(b))[Math.floor(trumps.length / 2)]!)
    return play(cheap(legal)[0]!)
  }
  const winner = trickWinner(state.trick)
  const last = state.trick.length === 3
  const pointsIn = state.trick.reduce((sum, each) => sum + cardPoints(each.card), 0)
  if (partner(winner)) {
    if (last) return play([...legal].sort((a, b) => cardPoints(b) - cardPoints(a) || power(a) - power(b))[0]!)
    return play(cheap(legal)[0]!)
  }
  const beats = legal.filter((card) => trickWinner([...state.trick, { seat, card }]) === seat)
  if (beats.length && (pointsIn >= 10 || last || difficulty === 'hard')) return play(cheap(beats)[0]!)
  return play(cheap(legal)[0]!)
}
