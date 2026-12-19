import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Patience games for one: Klondike, FreeCell and Spider, dealt from the seed. Cards are built down
 * the columns (Klondike and FreeCell in alternating colours, Spider in any suit) and up the
 * foundations from the ace by suit; Spider lifts a whole run of a suit, king to ace, off at once.
 */
export type Variant = 'klondike' | 'freecell' | 'spider'
export type Suit = 'C' | 'D' | 'H' | 'S'
export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C']
/** Rank 1 is the ace, 13 the king. */
export type Card = { id: number; suit: Suit; rank: number; up: boolean }

export type Pile = 'stock' | 'waste' | `cell${number}` | `found${number}` | `col${number}`

export type Game = {
  variant: Variant
  columns: Card[][]
  foundations: Card[][]
  cells: (Card | null)[]
  stock: Card[]
  waste: Card[]
  /** Klondike: cards turned from the stock at once, and how often the waste may go back (Infinity: always). */
  draw: number
  passesLeft: number
  /** Spider: runs lifted off. */
  done: number
  moves: number
}

const red = (card: Card) => card.suit === 'H' || card.suit === 'D'

export const RULES: Record<Variant, Record<Level, { draw?: number; passes?: number; cells?: number; suits?: number }>> = {
  klondike: { easy: { draw: 1, passes: Infinity }, medium: { draw: 3, passes: Infinity }, hard: { draw: 3, passes: 3 } },
  freecell: { easy: { cells: 4 }, medium: { cells: 4 }, hard: { cells: 3 } },
  spider: { easy: { suits: 1 }, medium: { suits: 2 }, hard: { suits: 4 } },
}

function deck(random: Random, suits: readonly Suit[], copies: number): Card[] {
  const cards: Card[] = []
  for (let copy = 0; copy < copies; copy++) for (const suit of suits) for (let rank = 1; rank <= 13; rank++) cards.push({ id: cards.length, suit, rank, up: false })
  return random.shuffle(cards)
}

export function deal(variant: Variant, level: Level, seed: string): Game {
  const random = new Random(seed, `solitaire|${variant}|${level}`)
  const rules = RULES[variant][level]
  const game: Game = { variant, columns: [], foundations: [], cells: [], stock: [], waste: [], draw: rules.draw ?? 1, passesLeft: rules.passes ?? 0, done: 0, moves: 0 }
  if (variant === 'klondike') {
    const cards = deck(random, SUITS, 1)
    game.columns = Array.from({ length: 7 }, (_, col) => cards.splice(0, col + 1).map((card, index) => ({ ...card, up: index === col })))
    game.stock = cards
    game.foundations = [[], [], [], []]
  } else if (variant === 'freecell') {
    const cards = deck(random, SUITS, 1).map((card) => ({ ...card, up: true }))
    game.columns = Array.from({ length: 8 }, (_, col) => cards.filter((_, index) => index % 8 === col))
    game.cells = new Array(rules.cells).fill(null)
    game.foundations = [[], [], [], []]
  } else {
    const suits = SUITS.slice(0, rules.suits)
    const cards = deck(random, suits, 8 / suits.length)
    game.columns = Array.from({ length: 10 }, (_, col) => cards.splice(0, col < 4 ? 6 : 5))
    for (const column of game.columns) column[column.length - 1]!.up = true
    game.stock = cards
  }
  return game
}

/** The cards of [pile], top last. */
export function cardsOf(game: Game, pile: Pile): Card[] {
  if (pile === 'stock') return game.stock
  if (pile === 'waste') return game.waste
  if (pile.startsWith('cell')) {
    const card = game.cells[Number(pile.slice(4))]
    return card ? [card] : []
  }
  if (pile.startsWith('found')) return game.foundations[Number(pile.slice(5))]!
  return game.columns[Number(pile.slice(3))]!
}

/** Whether the cards from [index] on in a column hang together as one run that may be lifted. */
export function isRun(game: Game, cards: readonly Card[], index: number): boolean {
  for (let i = index; i < cards.length; i++) {
    const card = cards[i]!
    if (!card.up) return false
    if (i === index) continue
    const above = cards[i - 1]!
    if (above.rank !== card.rank + 1) return false
    if (game.variant === 'spider' ? above.suit !== card.suit : red(above) === red(card)) return false
  }
  return true
}

/** FreeCell: the most cards moved at once, by way of free cells and empty columns. */
export function moveLimit(game: Game, toEmptyColumn: boolean): number {
  if (game.variant !== 'freecell') return Infinity
  const cells = game.cells.filter((cell) => !cell).length
  const empty = game.columns.filter((column) => !column.length).length - (toEmptyColumn ? 1 : 0)
  return (cells + 1) * 2 ** Math.max(0, empty)
}

/** Whether [cards] (a run, its first card at the bottom) may go onto [pile]. */
export function canPlace(game: Game, cards: readonly Card[], pile: Pile): boolean {
  const first = cards[0]
  if (!first) return false
  if (pile === 'stock' || pile === 'waste') return false
  if (pile.startsWith('cell')) return cards.length === 1 && !game.cells[Number(pile.slice(4))]
  if (pile.startsWith('found')) {
    if (cards.length !== 1 || game.variant === 'spider') return false
    const foundation = game.foundations[Number(pile.slice(5))]!
    const top = foundation.at(-1)
    return top ? top.suit === first.suit && top.rank + 1 === first.rank : first.rank === 1
  }
  const column = game.columns[Number(pile.slice(3))]!
  const top = column.at(-1)
  if (!top) {
    if (game.variant === 'klondike' && first.rank !== 13) return false
    return cards.length <= moveLimit(game, true)
  }
  if (!top.up || top.rank !== first.rank + 1) return false
  if (game.variant !== 'spider' && red(top) === red(first)) return false
  return cards.length <= moveLimit(game, false)
}

const clone = (game: Game): Game => ({
  ...game,
  columns: game.columns.map((column) => column.map((card) => ({ ...card }))),
  foundations: game.foundations.map((pile) => [...pile]),
  cells: [...game.cells],
  stock: [...game.stock],
  waste: [...game.waste],
})

/** [game] after moving the cards from [index] of [from] onto [to], or undefined if that is not allowed. */
export function move(game: Game, from: Pile, index: number, to: Pile): Game | undefined {
  if (from === to) return undefined
  const source = cardsOf(game, from)
  if (index < 0 || index >= source.length) return undefined
  if ((from === 'waste' || from.startsWith('found') || from.startsWith('cell')) && index !== source.length - 1) return undefined
  if (from.startsWith('col') && !isRun(game, source, index)) return undefined
  const cards = source.slice(index)
  if (!canPlace(game, cards, to)) return undefined
  const next = clone(game)
  const lifted = cardsOf(next, from).splice(index)
  if (from.startsWith('cell')) next.cells[Number(from.slice(4))] = null
  if (to.startsWith('cell')) next.cells[Number(to.slice(4))] = lifted[0]!
  else cardsOf(next, to).push(...lifted)
  next.moves++
  return settle(next)
}

/** After a move: the card left on top of a column turns up; Spider lifts off whole runs. */
function settle(game: Game): Game {
  for (const column of game.columns) {
    if (game.variant === 'spider' && column.length >= 13) {
      const start = column.length - 13
      if (column[start]!.rank === 13 && isRun(game, column, start)) {
        column.splice(start)
        game.done++
      }
    }
    const top = column.at(-1)
    if (top && !top.up) top.up = true
  }
  return game
}

/** The stock tapped: Klondike turns cards to the waste (or the waste back), Spider deals a card to each column. */
export function drawStock(game: Game): Game | undefined {
  const next = clone(game)
  if (game.variant === 'klondike') {
    if (next.stock.length) {
      const turned = next.stock.splice(-Math.min(next.draw, next.stock.length)).reverse()
      next.waste.push(...turned.map((card) => ({ ...card, up: true })))
    } else {
      if (!next.waste.length || next.passesLeft <= 1) return undefined
      next.passesLeft--
      next.stock = next.waste.reverse().map((card) => ({ ...card, up: false }))
      next.waste = []
    }
    next.moves++
    return next
  }
  if (game.variant === 'spider') {
    if (!next.stock.length || next.columns.some((column) => !column.length)) return undefined
    for (const column of next.columns) column.push({ ...next.stock.pop()!, up: true })
    next.moves++
    return settle(next)
  }
  return undefined
}

/** Where a card tapped goes by itself: up to a foundation, else onto a column (one with cards first), else into a free cell. */
export function autoTarget(game: Game, from: Pile, index: number): Pile | undefined {
  const source = cardsOf(game, from)
  const cards = source.slice(index)
  const tries: Pile[] = []
  if (cards.length === 1 && !from.startsWith('found')) game.foundations.forEach((_, n) => tries.push(`found${n}`))
  const columns = game.columns.map((column, n) => ({ n, empty: !column.length, same: column.at(-1)?.suit === cards[0]?.suit }))
  // Spider likes a column of the same suit best; an empty column comes last, and not for a run that is a whole column already.
  columns.sort((a, b) => Number(a.empty) - Number(b.empty) || Number(b.same) - Number(a.same))
  for (const column of columns) {
    if (column.empty && from.startsWith('col') && index === 0) continue
    tries.push(`col${column.n}`)
  }
  if (cards.length === 1 && !from.startsWith('cell')) game.cells.forEach((_, n) => tries.push(`cell${n}`))
  return tries.find((pile) => pile !== from && canPlace(game, cards, pile))
}

export const won = (game: Game) => (game.variant === 'spider' ? game.done === 8 : game.foundations.every((pile) => pile.length === 13))

/** Whether every card is in sight, so the rest can go up by itself. */
export const allOpen = (game: Game) => game.variant !== 'spider' && !game.stock.length && !game.waste.length && game.columns.every((column) => column.every((card) => card.up))

/** One card up to a foundation, the lowest first, or undefined when none can go. */
export function autoStep(game: Game): Game | undefined {
  const piles: Pile[] = [...game.columns.map((_, n): Pile => `col${n}`), ...game.cells.map((_, n): Pile => `cell${n}`), 'waste']
  const candidates = piles
    .map((pile) => ({ pile, cards: cardsOf(game, pile) }))
    .filter(({ cards }) => cards.length)
    .sort((a, b) => a.cards.at(-1)!.rank - b.cards.at(-1)!.rank)
  for (const { pile, cards } of candidates) {
    for (let n = 0; n < game.foundations.length; n++) {
      const next = move(game, pile, cards.length - 1, `found${n}`)
      if (next) return next
    }
  }
  return undefined
}
