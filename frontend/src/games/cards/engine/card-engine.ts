/**
 * The cards of the card table: the standard 52-card deck (in shoes of one to eight decks), the bold
 * colour cards of Color Match and the action cards of Bomb Draw, a shuffle from the browser's own
 * randomness, the hand evaluators of poker and brag, and the masking that hides from each player
 * what is not theirs to see before the host sends them the table.
 */

export type Suit = 'C' | 'D' | 'H' | 'S'
export const SUITS: readonly Suit[] = ['C', 'D', 'H', 'S']
/** Ranks 2 to 10, J 11, Q 12, K 13, A 14. */
export const RANKS: readonly number[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]

/** A playing card; a hidden one has no suit and no rank (see [hidden]). */
export type Card = { id: number; suit: Suit | null; rank: number | null; faceUp: boolean }

export type ColorName = 'red' | 'yellow' | 'green' | 'blue'
export type ColorSymbol = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4' | 'mirror'
/** A card of Color Match; the wild ones have no colour of their own. */
/** [as]: on the discard pile, the card a mirror card copied, which it then is. */
export type ColorCard = { id: number; color: ColorName | 'wild' | null; symbol: ColorSymbol | null; faceUp: boolean; as?: { color: ColorName | 'wild'; symbol: ColorSymbol } }
export const COLORS: readonly ColorName[] = ['red', 'yellow', 'green', 'blue']

export type BombKind = 'bomb' | 'defuse' | 'skip' | 'attack' | 'peek' | 'shuffle' | 'favor' | 'star' | 'moon' | 'sun' | 'cloud'
/** A card of Bomb Draw; star, moon, sun and cloud do nothing alone and steal in pairs. */
export type ActionCard = { id: number; kind: BombKind | null; faceUp: boolean }

/** Where randomness comes from: the browser's on the host, a seeded generator in tests. */
export interface Rng {
  /** A number in [0, 1). */
  next(): number
  /** A whole number in [0, [below]). */
  int(below: number): number
}

/** The browser's cryptographic randomness, which the host deals with. */
export const cryptoRng: Rng = {
  next() {
    const value = new Uint32Array(1)
    crypto.getRandomValues(value)
    return value[0]! / 4294967296
  },
  int(below: number) {
    if (below <= 1) return 0
    // Rejection sampling, so no number is likelier than another.
    const limit = Math.floor(4294967296 / below) * below
    const value = new Uint32Array(1)
    do crypto.getRandomValues(value)
    while (value[0]! >= limit)
    return value[0]! % below
  },
}

/** Shuffles [items] in place (Fisher–Yates) and returns them. */
export function shuffle<T>(items: T[], rng: Rng = cryptoRng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

/** A shoe of [decks] standard decks, face down, each card with its own id. */
export function standardDeck(decks = 1): Card[] {
  const cards: Card[] = []
  for (let deck = 0; deck < decks; deck++) {
    for (const suit of SUITS) for (const rank of RANKS) cards.push({ id: cards.length, suit, rank, faceUp: false })
  }
  return cards
}

/** The 108 cards of Color Match: per colour one 0, two of 1–9, skip, reverse and +2; four wilds and four wild +4s; [mirrors] mirror cards besides. */
export function colorDeck(mirrors = 0): ColorCard[] {
  const cards: ColorCard[] = []
  const add = (color: ColorCard['color'], symbol: ColorSymbol) => cards.push({ id: cards.length, color, symbol, faceUp: false })
  for (const color of COLORS) {
    add(color, '0')
    for (const symbol of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'] as const) {
      add(color, symbol)
      add(color, symbol)
    }
  }
  for (let i = 0; i < 4; i++) {
    add('wild', 'wild')
    add('wild', 'wild4')
  }
  for (let i = 0; i < mirrors; i++) add('wild', 'mirror')
  return cards
}

/** A card as nobody but its holder sees it. */
export const hidden = (): Card => ({ id: -1, suit: null, rank: null, faceUp: false })
export const hiddenColor = (): ColorCard => ({ id: -1, color: null, symbol: null, faceUp: false })
export const hiddenAction = (): ActionCard => ({ id: -1, kind: null, faceUp: false })

/** [cards] as one who may see them ([visible]) or may not: then only their backs. */
export function mask(cards: readonly Card[], visible: boolean): Card[] {
  return cards.map(card => (visible || card.faceUp ? { ...card } : hidden()))
}

export function maskColor(cards: readonly ColorCard[], visible: boolean): ColorCard[] {
  return cards.map(card => (visible || card.faceUp ? { ...card } : hiddenColor()))
}

export function maskAction(cards: readonly ActionCard[], visible: boolean): ActionCard[] {
  return cards.map(card => (visible || card.faceUp ? { ...card } : hiddenAction()))
}

/** How a rank is printed on a card. */
export function rankLabel(rank: number | null): string {
  if (rank === null) return ''
  return ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' } as Record<number, string>)[rank] ?? String(rank)
}

export const SUIT_SIGNS: Record<Suit, string> = { C: '♣', D: '♦', H: '♥', S: '♠' }

/** A card as text, e.g. "Q♠". */
export function cardLabel(card: Card): string {
  return card.suit && card.rank ? `${rankLabel(card.rank)}${SUIT_SIGNS[card.suit]}` : '🂠'
}

// ---- Poker ----

/** The poker hands, weakest first; their names are in the texts under cards.hands. */
export const POKER_HANDS = ['high', 'pair', 'twoPair', 'trips', 'straight', 'flush', 'fullHouse', 'quads', 'straightFlush'] as const
export type PokerHand = (typeof POKER_HANDS)[number]

export type HandValue = { score: number; hand: PokerHand; cards: Card[] }

/** A number that orders hands: the category first, then the ranks that decide within it. */
function scoreOf(category: number, ranks: readonly number[]): number {
  let score = category
  for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] ?? 0)
  return score
}

/** The value of exactly five cards. */
export function evaluateFive(cards: readonly Card[]): HandValue {
  const ranks = cards.map(card => card.rank!).sort((a, b) => b - a)
  const counts = new Map<number, number>()
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1)
  // Ranks ordered by how often they appear, then by height: the order hands are compared in.
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  const ordered = groups.flatMap(([rank, count]) => Array<number>(count).fill(rank))
  const flush = cards.every(card => card.suit === cards[0]!.suit)
  const distinct = [...counts.keys()].sort((a, b) => b - a)
  let straightHigh = 0
  if (distinct.length === 5) {
    if (distinct[0]! - distinct[4]! === 4) straightHigh = distinct[0]!
    else if (distinct.join() === '14,5,4,3,2') straightHigh = 5
  }
  const shape = groups.map(([, count]) => count).join('')
  let category: number
  let deciding = ordered
  if (straightHigh && flush) [category, deciding] = [8, [straightHigh]]
  else if (shape === '41') category = 7
  else if (shape === '32') category = 6
  else if (flush) category = 5
  else if (straightHigh) [category, deciding] = [4, [straightHigh]]
  else if (shape === '311') category = 3
  else if (shape === '221') category = 2
  else if (shape === '2111') category = 1
  else category = 0
  return { score: scoreOf(category, deciding), hand: POKER_HANDS[category]!, cards: [...cards] }
}

/** The best five of five to seven cards: every way of leaving out the rest. */
export function bestPokerHand(cards: readonly Card[]): HandValue {
  if (cards.length <= 5) return evaluateFive(cards)
  let best: HandValue | undefined
  const n = cards.length
  const five: Card[] = []
  const consider = () => {
    const value = evaluateFive(five)
    if (!best || value.score > best.score) best = value
  }
  if (n === 6) {
    for (let skip = 0; skip < 6; skip++) {
      five.length = 0
      for (let i = 0; i < 6; i++) if (i !== skip) five.push(cards[i]!)
      consider()
    }
  } else {
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        five.length = 0
        for (let i = 0; i < n && five.length < 5; i++) if (i !== a && i !== b) five.push(cards[i]!)
        consider()
      }
    }
  }
  return best!
}

// ---- Three-card brag ----

/** The brag hands, weakest first: a prial is three of a kind, a running flush a straight flush. */
export const BRAG_HANDS = ['high', 'pair', 'flush', 'run', 'runningFlush', 'prial'] as const
export type BragHand = (typeof BRAG_HANDS)[number]

/** The value of three cards in brag: threes are the best prial, A-2-3 the best run. */
export function evaluateBrag(cards: readonly Card[]): { score: number; hand: BragHand } {
  const ranks = cards.map(card => card.rank!).sort((a, b) => b - a)
  const flush = cards.every(card => card.suit === cards[0]!.suit)
  const key = ranks.join()
  // A-2-3 beats A-K-Q, which beats every other run.
  let runHigh = 0
  if (key === '14,3,2') runHigh = 16
  else if (ranks[0]! - ranks[1]! === 1 && ranks[1]! - ranks[2]! === 1) runHigh = ranks[0]! === 14 ? 15 : ranks[0]!
  let category: number
  let deciding: number[] = ranks
  if (ranks[0] === ranks[2]) [category, deciding] = [5, [ranks[0] === 3 ? 15 : ranks[0]!]]
  else if (runHigh && flush) [category, deciding] = [4, [runHigh]]
  else if (runHigh) [category, deciding] = [3, [runHigh]]
  else if (flush) category = 2
  else if (ranks[0] === ranks[1] || ranks[1] === ranks[2]) {
    const pair = ranks[1]!
    category = 1
    deciding = [pair, ranks[0] === pair ? ranks[2]! : ranks[0]!]
  } else category = 0
  return { score: scoreOf(category, deciding), hand: BRAG_HANDS[category]! }
}

/** The value of a blackjack hand: its total, and whether an ace still counts 11. */
export function blackjackTotal(cards: readonly Card[]): { total: number; soft: boolean } {
  let total = 0
  let aces = 0
  for (const card of cards) {
    if (card.rank === null) continue
    if (card.rank === 14) {
      aces++
      total += 11
    } else total += Math.min(card.rank, 10)
  }
  while (total > 21 && aces > 0) {
    total -= 10
    aces--
  }
  return { total, soft: aces > 0 }
}
