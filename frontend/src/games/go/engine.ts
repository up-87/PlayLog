import type { Random } from '../random'

/**
 * Go on a board of [size] lines, kept for speed: a frame of border points round the board, so a
 * point p has the neighbours p±1 and p±stride; stones of a group joined in a union-find with a
 * count of pseudo-liberties (each stone's empty neighbours, counted again for each stone) at its
 * root, which is zero exactly when the group has no liberty left. Black is 1, white 2, the frame 3.
 */
export const BLACK = 1
export const WHITE = 2
const EDGE = 3
export const PASS = -1

export class GoBoard {
  readonly size: number
  readonly stride: number
  readonly cells: Int8Array
  private readonly parent: Int32Array
  private readonly libs: Int32Array
  private readonly next: Int32Array
  /** The point a single stone was just taken from, which may not be retaken at once; 0 for none. */
  ko = 0
  captured = [0, 0, 0]

  constructor(size: number, from?: GoBoard) {
    this.size = size
    this.stride = size + 2
    const total = this.stride * this.stride
    if (from) {
      this.cells = from.cells.slice()
      this.parent = from.parent.slice()
      this.libs = from.libs.slice()
      this.next = from.next.slice()
      this.ko = from.ko
      this.captured = [...from.captured]
    } else {
      this.cells = new Int8Array(total).fill(EDGE)
      this.parent = new Int32Array(total)
      this.libs = new Int32Array(total)
      this.next = new Int32Array(total)
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) this.cells[this.point(r, c)] = 0
    }
  }

  clone(): GoBoard {
    return new GoBoard(this.size, this)
  }

  point(row: number, col: number): number {
    return (row + 1) * this.stride + col + 1
  }
  rowOf(p: number) {
    return Math.floor(p / this.stride) - 1
  }
  colOf(p: number) {
    return (p % this.stride) - 1
  }
  /** Every point on the board, row by row. */
  points(): number[] {
    const all: number[] = []
    for (let r = 0; r < this.size; r++) for (let c = 0; c < this.size; c++) all.push(this.point(r, c))
    return all
  }

  find(p: number): number {
    const parent = this.parent
    while (parent[p] !== p) {
      parent[p] = parent[parent[p]!]!
      p = parent[p]!
    }
    return p
  }

  /** Whether [color] may play at [p]: on an empty point, not retaking a ko, and not killing itself unless it takes. */
  legal(p: number, color: number): boolean {
    if (this.cells[p] !== 0 || p === this.ko) return false
    const cells = this.cells
    const s = this.stride
    for (const q of [p - 1, p + 1, p - s, p + s]) if (cells[q] === 0) return true
    for (const q of [p - 1, p + 1, p - s, p + s]) {
      const value = cells[q]
      if (value !== BLACK && value !== WHITE) continue
      const root = this.find(q)
      const touching = this.touching(root, p)
      if (value === color ? this.libs[root]! > touching : this.libs[root] === touching) return true
    }
    return false
  }

  /** How many of [p]'s neighbours belong to the group of [root]. */
  private touching(root: number, p: number): number {
    const s = this.stride
    let count = 0
    for (const q of [p - 1, p + 1, p - s, p + s]) if ((this.cells[q] === BLACK || this.cells[q] === WHITE) && this.find(q) === root) count++
    return count
  }

  /** Plays [color] at [p] if legal, taking what dies; returns the stones taken, or -1 if not allowed. */
  play(p: number, color: number): number {
    if (p === PASS) {
      this.ko = 0
      return 0
    }
    if (!this.legal(p, color)) return -1
    const cells = this.cells
    const s = this.stride
    const around = [p - 1, p + 1, p - s, p + s]
    cells[p] = color
    this.parent[p] = p
    this.next[p] = p
    let libs = 0
    for (const q of around) {
      if (cells[q] === 0) libs++
      else if (cells[q] === BLACK || cells[q] === WHITE) this.libs[this.find(q)]!--
    }
    this.libs[p] = libs
    for (const q of around) if (cells[q] === color) this.join(p, q)
    const other = 3 - color
    let taken = 0
    let takenAt = 0
    for (const q of around) {
      if (cells[q] !== other) continue
      const root = this.find(q)
      if (this.libs[root] === 0) {
        const removed = this.remove(root)
        taken += removed
        takenAt = q
      }
    }
    this.captured[color]! += taken
    const root = this.find(p)
    this.ko = taken === 1 && this.next[root] === root && this.libs[root] === 1 ? takenAt : 0
    return taken
  }

  private join(a: number, b: number) {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra === rb) return
    this.parent[rb] = ra
    this.libs[ra]! += this.libs[rb]!
    // Splice the two rings of stones into one.
    const after = this.next[ra]!
    this.next[ra] = this.next[rb]!
    this.next[rb] = after
  }

  private remove(root: number): number {
    const stones: number[] = []
    let p = root
    do {
      stones.push(p)
      p = this.next[p]!
    } while (p !== root)
    for (const stone of stones) this.cells[stone] = 0
    const s = this.stride
    for (const stone of stones)
      for (const q of [stone - 1, stone + 1, stone - s, stone + s]) if (this.cells[q] === BLACK || this.cells[q] === WHITE) this.libs[this.find(q)]!++
    return stones.length
  }

  /** Up to [most] + 1 liberties of the group at [p] (enough to tell one from two). */
  liberties(p: number, most = 2): number[] {
    const found: number[] = []
    const s = this.stride
    const root = this.find(p)
    let at = root
    do {
      for (const q of [at - 1, at + 1, at - s, at + s])
        if (this.cells[q] === 0 && !found.includes(q)) {
          found.push(q)
          if (found.length > most) return found
        }
      at = this.next[at]!
    } while (at !== root)
    return found
  }

  /** A point that answers the move just made at [last] for [color]: taking a group of the other's left with one liberty, or saving one's own; 0 for none. */
  urgent(last: number, color: number): number {
    if (last <= 0) return 0
    const s = this.stride
    const other = 3 - color
    for (const q of [last, last - 1, last + 1, last - s, last + s]) {
      if (this.cells[q] !== other) continue
      const libs = this.liberties(q, 1)
      if (libs.length === 1 && this.legal(libs[0]!, color)) return libs[0]!
    }
    for (const q of [last - 1, last + 1, last - s, last + s]) {
      if (this.cells[q] !== color) continue
      const libs = this.liberties(q, 1)
      if (libs.length !== 1 || !this.legal(libs[0]!, color)) continue
      const copy = this.clone()
      copy.play(libs[0]!, color)
      if (copy.liberties(libs[0]!, 2).length >= 2) return libs[0]!
    }
    return 0
  }

  /** The stones of the group at [p]. */
  group(p: number): number[] {
    const root = this.find(p)
    const stones: number[] = []
    let at = root
    do {
      stones.push(at)
      at = this.next[at]!
    } while (at !== root)
    return stones
  }

  /** Whether [p] is an eye of [color]: all its neighbours theirs, and enough of its corners too. */
  isEye(p: number, color: number): boolean {
    const cells = this.cells
    const s = this.stride
    for (const q of [p - 1, p + 1, p - s, p + s]) if (cells[q] !== color && cells[q] !== EDGE) return false
    let bad = 0
    let edge = false
    for (const q of [p - s - 1, p - s + 1, p + s - 1, p + s + 1]) {
      if (cells[q] === EDGE) edge = true
      else if (cells[q] === 3 - color) bad++
    }
    return edge ? bad === 0 : bad <= 1
  }

  /** The board as text, to tell positions apart (for the rule that no position may come back). */
  key(): string {
    let text = ''
    for (let i = 0; i < this.cells.length; i++) text += this.cells[i]
    return text
  }

  /** Points by area: each side's stones and the empty points only its stones touch; [dead] stones count as empty. */
  area(dead: ReadonlySet<number> = new Set()): { black: number; white: number; owner: Int8Array } {
    const owner = new Int8Array(this.cells.length)
    const seen = new Uint8Array(this.cells.length)
    const s = this.stride
    const colorAt = (p: number) => (dead.has(p) ? 0 : this.cells[p]!)
    for (const p of this.points()) {
      const value = colorAt(p)
      if (value) {
        owner[p] = value
        continue
      }
      if (seen[p]) continue
      const region: number[] = []
      let touches = 0
      const stack = [p]
      seen[p] = 1
      while (stack.length) {
        const at = stack.pop()!
        region.push(at)
        for (const q of [at - 1, at + 1, at - s, at + s]) {
          if (this.cells[q] === EDGE) continue
          const v = colorAt(q)
          if (v) touches |= v
          else if (!seen[q]) {
            seen[q] = 1
            stack.push(q)
          }
        }
      }
      if (touches === BLACK || touches === WHITE) for (const at of region) owner[at] = touches
    }
    let black = 0
    let white = 0
    for (const p of this.points()) {
      if (owner[p] === BLACK) black++
      else if (owner[p] === WHITE) white++
    }
    return { black, white, owner }
  }
}

/**
 * Plays [board] out at random from [color]'s move, never filling one's own eye, until neither can
 * move, and returns it; [record] gets each point first played by black and by white (for AMAF).
 */
function playout(board: GoBoard, color: number, random: Random, record?: Int8Array): void {
  const points = board.points()
  const limit = points.length * 3
  let passes = 0
  let last = 0
  for (let move = 0; move < limit && passes < 2; move++) {
    let played = false
    const answer = board.urgent(last, color)
    if (answer) {
      board.play(answer, color)
      if (record && record[answer] === 0) record[answer] = color
      last = answer
      passes = 0
      color = 3 - color
      continue
    }
    const start = random.int(points.length)
    for (let i = 0; i < points.length; i++) {
      const p = points[(start + i) % points.length]!
      if (board.cells[p] !== 0 || board.isEye(p, color) || !board.legal(p, color)) continue
      board.play(p, color)
      if (record && record[p] === 0) record[p] = color
      last = p
      played = true
      break
    }
    passes = played ? 0 : passes + 1
    if (!played) {
      board.ko = 0
      last = 0
    }
    color = 3 - color
  }
}

/** Who won the board as it stands once played out, and by how much for black (komi taken off). */
const blackMargin = (board: GoBoard, komi: number) => {
  const { black, white } = board.area()
  return black - white - komi
}

/**
 * A search for [color]'s move by Monte Carlo: each candidate tried by playing on at random many
 * times, picked by how often it won (UCB), helped early on by how games went where [color] played
 * there at any time (AMAF). It runs in slices so the page stays alive.
 */
export class Search {
  readonly candidates: number[]
  private readonly wins: Float64Array
  private readonly visits: Float64Array
  private readonly amafWins: Float64Array
  private readonly amafVisits: Float64Array
  private readonly index = new Map<number, number>()
  readonly ownership: Float64Array
  playouts = 0

  private readonly board: GoBoard
  private readonly color: number
  private readonly komi: number
  private readonly random: Random

  constructor(board: GoBoard, color: number, komi: number, random: Random, forbidden: (p: number) => boolean = () => false) {
    this.board = board
    this.color = color
    this.komi = komi
    this.random = random
    this.candidates = board.points().filter(p => board.legal(p, color) && !board.isEye(p, color) && !forbidden(p))
    this.candidates.forEach((p, i) => this.index.set(p, i))
    const n = this.candidates.length
    this.wins = new Float64Array(n)
    this.visits = new Float64Array(n)
    this.amafWins = new Float64Array(n)
    this.amafVisits = new Float64Array(n)
    this.ownership = new Float64Array(board.cells.length)
    this.candidates.forEach((p, i) => {
      const [wins, visits] = this.prior(p)
      this.wins[i] = wins
      this.visits[i] = visits
    })
  }

  /**
   * What is known of [p] before any playout, as games won of games tried: taking stones and saving
   * a group in danger look good, putting one's own group in danger bad, the edge poor early on.
   */
  private prior(p: number): [number, number] {
    const board = this.board
    const color = this.color
    const s = board.stride
    let takes = false
    let saves = false
    for (const q of [p - 1, p + 1, p - s, p + s]) {
      const value = board.cells[q]
      if (value !== BLACK && value !== WHITE) continue
      if (board.liberties(q, 1).length === 1) value === color ? (saves = true) : (takes = true)
    }
    const after = board.clone()
    after.play(p, color)
    const libs = after.liberties(p, 2).length
    if (takes) return [24, 24]
    if (libs === 1) return [0, 20]
    if (saves && libs >= 2) return [18, 20]
    const row = board.rowOf(p)
    const col = board.colOf(p)
    const edge = Math.min(row, col, board.size - 1 - row, board.size - 1 - col)
    const stones = board.points().reduce((sum, q) => sum + (board.cells[q] ? 1 : 0), 0)
    if (edge === 0 && stones < board.size * 2) return [1, 10]
    return [5, 10]
  }

  /** Runs playouts for [ms] milliseconds, or [count] of them, whichever ends first. */
  run(ms: number, count = Infinity) {
    if (!this.candidates.length) return
    const until = performance.now() + ms
    let done = 0
    while (done < count && (done % 16 !== 0 || performance.now() < until)) {
      this.once()
      done++
    }
  }

  private once() {
    const i = this.choose()
    const board = this.board.clone()
    board.play(this.candidates[i]!, this.color)
    const record = new Int8Array(board.cells.length)
    playout(board, 3 - this.color, this.random, record)
    const margin = blackMargin(board, this.komi)
    const won = (margin > 0) === (this.color === BLACK) ? 1 : 0
    this.playouts++
    this.visits[i]!++
    this.wins[i]! += won
    for (let k = 0; k < this.candidates.length; k++) {
      if (record[this.candidates[k]!] === this.color) {
        this.amafVisits[k]!++
        this.amafWins[k]! += won
      }
    }
    const { owner } = board.area()
    for (const p of board.points()) this.ownership[p]! += owner[p] === BLACK ? 1 : owner[p] === WHITE ? -1 : 0
  }

  private choose(): number {
    const total = Math.log(this.playouts + 1)
    let best = -Infinity
    let choice = 0
    for (let i = 0; i < this.candidates.length; i++) {
      const n = this.visits[i]!
      const amafN = this.amafVisits[i]!
      const beta = amafN / (amafN + n + (n * amafN) / 600 + 1e-9)
      const mean = n ? this.wins[i]! / n : 0.5
      const amaf = amafN ? this.amafWins[i]! / amafN : 0.5
      const value = (1 - beta) * mean + beta * amaf + 0.45 * Math.sqrt(total / (n + 1)) + this.random.next() * 1e-6
      if (value > best) {
        best = value
        choice = i
      }
    }
    return choice
  }

  /** The candidates by visits, most first, with how often each won. */
  ranking(): { point: number; rate: number; visits: number }[] {
    return this.candidates
      .map((point, i) => ({ point, rate: this.visits[i] ? this.wins[i]! / this.visits[i]! : 0, visits: this.visits[i]! }))
      .sort((a, b) => b.visits - a.visits)
  }

  /** How sure the playouts are that [p] ends up black (+1) or white (−1). */
  owned(p: number): number {
    return this.playouts ? this.ownership[p]! / this.playouts : 0
  }
}

/**
 * Which stones are dead as the board stands: played out at random [count] times from here, a group
 * whose points mostly end up the other side's.
 */
export function deadStones(board: GoBoard, toMove: number, random: Random, count = 300): Set<number> {
  const ownership = new Float64Array(board.cells.length)
  for (let k = 0; k < count; k++) {
    const copy = board.clone()
    copy.ko = 0
    playout(copy, k % 2 ? toMove : 3 - toMove, random)
    const { owner } = copy.area()
    for (const p of board.points()) ownership[p]! += owner[p] === BLACK ? 1 : owner[p] === WHITE ? -1 : 0
  }
  const dead = new Set<number>()
  const seen = new Set<number>()
  for (const p of board.points()) {
    const color = board.cells[p]!
    if (!color || seen.has(p)) continue
    const stones = board.group(p)
    stones.forEach(stone => seen.add(stone))
    const mean = stones.reduce((sum, stone) => sum + ownership[stone]!, 0) / stones.length / count
    if (color === BLACK ? mean < -0.2 : mean > 0.2) stones.forEach(stone => dead.add(stone))
  }
  return dead
}
