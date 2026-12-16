import { shuffle, type Rng } from '../engine/card-engine'

/**
 * The cards of 90-ball Bingo. A bingo row (a ticket) holds 15 numbers in 3 lines of 9 columns, 5 a
 * line; the columns hold the decades (1–9, 10–19 … 80–90), sorted top to bottom. A big card is a
 * strip of 6 rows with every number from 1 to 90 exactly once; a small card is 3 rows of such a
 * strip, so no card ever has a number twice.
 */

/** A bingo row: 3 lines of 9 columns, 0 for an empty field. */
export type Ticket = number[][]
/** Own: a card the player typed in (the calculator), any number of rows. */
export type CardSize = 'small' | 'big' | 'own'
export type BingoCard = { id: number; size: CardSize; tickets: Ticket[] }

export const COLUMNS = 9
export const LINES = 3
export const BALLS = 90

/** The colours of the balls, one per block of 15: 1–15 red, 16–30 orange, 31–45 green, 46–60 blue, 61–75 yellow, 76–90 pink. */
export const BALL_COLORS = ['red', 'orange', 'green', 'blue', 'yellow', 'pink'] as const
export type BallColor = (typeof BALL_COLORS)[number]
export const BALL_HEX: Record<BallColor, string> = { red: '#e2262f', orange: '#f07c12', green: '#1f9d55', blue: '#1e63d6', yellow: '#f5c400', pink: '#e8458b' }
export const ballColor = (n: number): BallColor => BALL_COLORS[Math.min(5, Math.max(0, Math.floor((n - 1) / 15)))]!

/** Whether [n] may stand in [column]: 1–9 in the first, 80–90 in the last, the tens between. */
export const fitsColumn = (n: number, column: number) => Number.isInteger(n) && n >= 1 && n <= BALLS && columnOf(n) === column

/** The column a number belongs in: its tens, 90 with the eighties. */
export const columnOf = (n: number) => Math.min(8, Math.floor(n / 10))
const columnNumbers = (column: number) => {
  const from = column === 0 ? 1 : column * 10
  const to = column === 8 ? 90 : column * 10 + 9
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}

/** The numbers of a ticket, in reading order. */
export const ticketNumbers = (ticket: Ticket) => ticket.flat().filter(n => n > 0)

/** How many numbers each of the 6 tickets of a strip gets in each column: at least one, at most three, 15 a ticket. */
function columnCounts(rng: Rng): number[][] {
  for (;;) {
    const counts = Array.from({ length: 6 }, () => Array<number>(COLUMNS).fill(1))
    const left = Array<number>(6).fill(6)
    let ok = true
    // The fullest columns first, each extra number to a ticket with room left, the roomiest likelier.
    const extras = Array.from({ length: COLUMNS }, (_, c) => columnNumbers(c).length - 6)
    const order = shuffle(Array.from({ length: COLUMNS }, (_, c) => c), rng).sort((a, b) => extras[b]! - extras[a]!)
    for (const column of order) {
      for (let extra = 0; extra < extras[column]!; extra++) {
        const open = counts.map((_, t) => t).filter(t => left[t]! > 0 && counts[t]![column]! < 3)
        if (!open.length) { ok = false; break }
        const weights = open.map(t => left[t]! * left[t]!)
        let pick = rng.next() * weights.reduce((a, b) => a + b, 0)
        let chosen = open[open.length - 1]!
        for (let i = 0; i < open.length; i++) {
          pick -= weights[i]!
          if (pick < 0) { chosen = open[i]!; break }
        }
        counts[chosen]![column]!++
        left[chosen]!--
      }
      if (!ok) break
    }
    if (ok && left.every(each => each === 0)) return counts
  }
}

/** Which lines of a ticket each column fills, so that every line has 5 numbers. */
function lineLayout(counts: number[], rng: Rng): boolean[][] {
  for (;;) {
    const used = Array.from({ length: LINES }, () => Array<boolean>(COLUMNS).fill(false))
    const room = Array<number>(LINES).fill(5)
    const order = shuffle(Array.from({ length: COLUMNS }, (_, c) => c), rng).sort((a, b) => counts[b]! - counts[a]!)
    let ok = true
    for (const column of order) {
      const lines = shuffle([0, 1, 2], rng).sort((a, b) => room[b]! - room[a]!).slice(0, counts[column]!)
      if (lines.some(line => room[line]! <= 0)) { ok = false; break }
      for (const line of lines) {
        used[line]![column] = true
        room[line]!--
      }
    }
    if (ok && room.every(each => each === 0)) return used
  }
}

/** Six tickets with every number from 1 to 90 exactly once. */
export function strip(rng: Rng): Ticket[] {
  const counts = columnCounts(rng)
  const pools = Array.from({ length: COLUMNS }, (_, c) => shuffle(columnNumbers(c), rng))
  return counts.map(ticketCounts => {
    const layout = lineLayout(ticketCounts, rng)
    const ticket: Ticket = Array.from({ length: LINES }, () => Array<number>(COLUMNS).fill(0))
    for (let column = 0; column < COLUMNS; column++) {
      const numbers = pools[column]!.splice(0, ticketCounts[column]!).sort((a, b) => a - b)
      for (let line = 0; line < LINES; line++) if (layout[line]![column]) ticket[line]![column] = numbers.shift()!
    }
    return ticket
  })
}

/** A card: a big one is a whole strip, a small one three of its rows. */
export function newCard(id: number, size: CardSize, rng: Rng): BingoCard {
  const tickets = strip(rng)
  return { id, size, tickets: size === 'big' ? tickets : shuffle(tickets, rng).slice(0, 3) }
}

// ---- Odds ----

/** The chance that [missing] numbers all come among the next [draws] of the [left] balls still in the drum. */
export function chanceWithin(missing: number, left: number, draws: number): number {
  if (missing <= 0) return 1
  if (draws < missing || left <= 0) return 0
  let chance = 1
  for (let i = 0; i < missing; i++) chance *= (draws - i) / (left - i)
  return Math.min(1, chance)
}

/** The ball by which a row with [missing] numbers left is a bingo with at least [expect] (0–1) chance, [drawn] balls being out. */
export function likelyBy(missing: number, drawn: number, expect: number): number {
  const left = BALLS - drawn
  for (let draws = missing; draws <= left; draws++) if (chanceWithin(missing, left, draws) >= expect) return drawn + draws
  return BALLS
}

/** The chance that at least one of [tickets] fresh rows is full by ball [limit]. */
export function hallChance(tickets: number, limit: number): number {
  const one = chanceWithin(15, BALLS, limit)
  return 1 - Math.pow(1 - one, tickets)
}

// ---- Bots' mistakes ----

/** Digits people mistake for each other when they hear or read a number in a hurry. */
const LOOKALIKE: Record<string, string[]> = { '6': ['8', '9'], '8': ['6', '3', '9'], '9': ['6', '8'], '3': ['8'], '1': ['7'], '7': ['1'] }

/**
 * A number a person might take [n] for: a digit read as its lookalike (6, 8, 9 and 3; 7 and 1) or
 * the digits swapped; one of the same colour likelier, as the ball's colour gives it away.
 */
export function mistakeFor(n: number, rng: Rng): number | undefined {
  const text = String(n)
  const found = new Set<number>()
  for (let i = 0; i < text.length; i++) {
    for (const other of LOOKALIKE[text[i]!] ?? []) found.add(Number(text.slice(0, i) + other + text.slice(i + 1)))
  }
  if (text.length === 2 && text[0] !== text[1]) found.add(Number(text[1]! + text[0]!))
  const candidates = [...found].filter(m => m >= 1 && m <= BALLS && m !== n)
  if (!candidates.length) return undefined
  const weights = candidates.map(m => (ballColor(m) === ballColor(n) ? 3 : 1))
  let pick = rng.next() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < candidates.length; i++) {
    pick -= weights[i]!
    if (pick < 0) return candidates[i]
  }
  return candidates[candidates.length - 1]
}
