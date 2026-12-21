import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Bonbon Swap: a board of sweets; swap two side by side so three or more of a colour stand in a
 * line, and they go, the ones above falling into their place and new ones dropping in from the top.
 * Four in a line make a striped sweet (clears its row or column when it goes), an L or a T a
 * wrapped one (clears the 3 × 3 around it), five in a line a bomb (swapped with a sweet, clears all
 * of its colour). Two specials swapped together go off together. Score as much as the moves allow.
 *
 * The board is [y][x], y = 0 the top row.
 */
export const SIZE = 8

export type Special = 'row' | 'col' | 'wrap' | 'bomb'
/** A sweet: its colour (a bomb has none, -1) and what special it is. */
export type Piece = { id: number; color: number; special?: Special }
export type Cell = { x: number; y: number }
export type Board = (Piece | null)[][]

export const RULES: Record<Level, { colors: number; moves: number; target: number }> = {
  easy: { colors: 5, moves: 30, target: 6000 },
  medium: { colors: 6, moves: 25, target: 3000 },
  hard: { colors: 6, moves: 20, target: 3000 },
}

export type Game = {
  level: Level
  board: Board
  rng: Random
  colors: number
  score: number
  moves: number
  target: number
  nextId: number
  /** Set once the last move has run out. */
  over?: 'WON' | 'LOST'
}

/** What one round of clearing did: the sweets gone, the specials made in their place, the specials set off. */
export type Step = {
  cleared: { cell: Cell; piece: Piece }[]
  made: { cell: Cell; piece: Piece }[]
  blasts: { cell: Cell; special: Special; color: number }[]
  points: number
}

const key = (cell: Cell) => cell.y * SIZE + cell.x
const cellOf = (k: number): Cell => ({ x: k % SIZE, y: Math.floor(k / SIZE) })
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE

function piece(game: Game, color: number, special?: Special): Piece {
  return special ? { id: game.nextId++, color, special } : { id: game.nextId++, color }
}

export function newGame(seed: string, level: Level): Game {
  const rules = RULES[level]
  const game: Game = { level, board: [], rng: new Random(seed, `swap|${level}`), colors: rules.colors, score: 0, moves: rules.moves, target: rules.target, nextId: 1 }
  do {
    game.board = Array.from({ length: SIZE }, () => Array<Piece | null>(SIZE).fill(null))
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const banned = new Set<number>()
        const row = game.board[y]!
        if (x >= 2 && row[x - 1]!.color === row[x - 2]!.color) banned.add(row[x - 1]!.color)
        if (y >= 2 && game.board[y - 1]![x]!.color === game.board[y - 2]![x]!.color) banned.add(game.board[y - 1]![x]!.color)
        const allowed = Array.from({ length: game.colors }, (_, n) => n).filter(color => !banned.has(color))
        row[x] = piece(game, game.rng.pick(allowed))
      }
    }
  } while (!findMove(game.board))
  return game
}

type Run = { cells: Cell[]; horizontal: boolean }
type Group = { cells: Cell[]; color: number; runs: Run[] }

/** The lines of three or more of a colour on [board]. */
function runs(board: Board): Run[] {
  const found: Run[] = []
  for (const horizontal of [true, false]) {
    for (let a = 0; a < SIZE; a++) {
      let start = 0
      for (let b = 1; b <= SIZE; b++) {
        const at = (n: number) => (horizontal ? board[a]![n] : board[n]![a])
        const first = at(start)
        const here = b < SIZE ? at(b) : null
        if (here && first && here.color >= 0 && here.color === first.color) continue
        if (first && first.color >= 0 && b - start >= 3) {
          found.push({ horizontal, cells: Array.from({ length: b - start }, (_, n) => (horizontal ? { x: start + n, y: a } : { x: a, y: start + n })) })
        }
        start = b
      }
    }
  }
  return found
}

/** The lines on [board] joined where they share a sweet (an L, a T, a cross). */
function groups(board: Board): Group[] {
  const all = runs(board)
  const joined: Group[] = []
  for (const run of all) {
    const keys = new Set(run.cells.map(key))
    const touching = joined.filter(group => group.cells.some(cell => keys.has(key(cell))))
    const group: Group = { cells: [...run.cells], color: board[run.cells[0]!.y]![run.cells[0]!.x]!.color, runs: [run] }
    for (const other of touching) {
      joined.splice(joined.indexOf(other), 1)
      group.runs.push(...other.runs)
      for (const cell of other.cells) if (!group.cells.some(mine => key(mine) === key(cell))) group.cells.push(cell)
    }
    joined.push(group)
  }
  return joined
}

export function hasMatch(board: Board): boolean {
  return runs(board).length > 0
}

/** What a group makes in its place: five in a line a bomb, an L or T wrapped, four striped. */
function specialFor(group: Group): Special | undefined {
  const longest = Math.max(...group.runs.map(run => run.cells.length))
  if (longest >= 5) return 'bomb'
  if (group.runs.some(run => run.horizontal) && group.runs.some(run => !run.horizontal)) return 'wrap'
  if (longest === 4) return group.runs[0]!.horizontal ? 'col' : 'row'
  return undefined
}

/** Where a group's special goes: where a sweet was swapped to, else where its lines cross, else its middle. */
function placeFor(group: Group, prefer: readonly Cell[]): Cell {
  const keys = new Set(group.cells.map(key))
  const swapped = prefer.find(cell => keys.has(key(cell)))
  if (swapped) return swapped
  if (group.runs.length > 1) {
    const counts = new Map<number, number>()
    for (const run of group.runs) for (const cell of run.cells) counts.set(key(cell), (counts.get(key(cell)) ?? 0) + 1)
    const cross = [...counts].find(([, count]) => count > 1)
    if (cross) return cellOf(cross[0])
  }
  const run = group.runs[0]!
  return run.cells[Math.floor(run.cells.length / 2)]!
}

/** The cells a special takes with it when it goes. */
function reach(board: Board, cell: Cell, special: Special): number[] {
  const cells: number[] = []
  if (special === 'row') for (let x = 0; x < SIZE; x++) cells.push(key({ x, y: cell.y }))
  else if (special === 'col') for (let y = 0; y < SIZE; y++) cells.push(key({ x: cell.x, y }))
  else if (special === 'wrap') {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inside(cell.x + dx, cell.y + dy)) cells.push(key({ x: cell.x + dx, y: cell.y + dy }))
  } else {
    // A bomb set off by another: the colour most on the board.
    const color = commonest(board)
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (board[y]![x]?.color === color) cells.push(key({ x, y }))
  }
  return cells
}

function commonest(board: Board): number {
  const counts = new Map<number, number>()
  for (const row of board) for (const sweet of row) if (sweet && sweet.color >= 0) counts.set(sweet.color, (counts.get(sweet.color) ?? 0) + 1)
  let best = 0
  let most = -1
  for (const [color, count] of counts) if (count > most || (count === most && color < best)) [best, most] = [color, count]
  return best
}

/**
 * Clears [start] from the board, and with it whatever the specials among them reach, and theirs in
 * turn; then puts [made] in place. Points: 10 a sweet, times [chain] (the round of a cascade).
 */
function clear(game: Game, start: Iterable<number>, made: Step['made'], chain: number, blasts: Step['blasts'] = []): Step {
  const gone = new Set<number>()
  const queue = [...start]
  while (queue.length) {
    const k = queue.shift()!
    if (gone.has(k)) continue
    const cell = cellOf(k)
    const sweet = game.board[cell.y]![cell.x]
    if (!sweet) continue
    gone.add(k)
    if (sweet.special) {
      blasts.push({ cell, special: sweet.special, color: sweet.color })
      queue.push(...reach(game.board, cell, sweet.special))
    }
  }
  const cleared: Step['cleared'] = [...gone].map(k => {
    const cell = cellOf(k)
    return { cell, piece: game.board[cell.y]![cell.x]! }
  })
  for (const { cell } of cleared) game.board[cell.y]![cell.x] = null
  for (const { cell, piece: sweet } of made) game.board[cell.y]![cell.x] = sweet
  const bonus = made.reduce((sum, { piece: sweet }) => sum + (sweet.special === 'bomb' ? 120 : sweet.special === 'wrap' ? 80 : 50), 0)
  const points = (cleared.length * 10 + bonus) * chain
  game.score += points
  return { cleared, made, blasts, points }
}

/** One round of a cascade: clears every line on the board, making specials; undefined if there is none. */
export function resolve(game: Game, chain = 1, prefer: readonly Cell[] = []): Step | undefined {
  const found = groups(game.board)
  if (!found.length) return undefined
  const start: number[] = []
  const made: Step['made'] = []
  for (const group of found) {
    start.push(...group.cells.map(key))
    const special = specialFor(group)
    if (special) {
      const cell = placeFor(group, prefer)
      // Not made over another special made this round.
      if (!made.some(other => key(other.cell) === key(cell))) made.push({ cell, piece: piece(game, special === 'bomb' ? -1 : group.color, special) })
    }
  }
  return clear(game, start, made, chain)
}

export const adjacent = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1

/** Whether two sweets swapped together go off as a pair (a bomb, or two specials) rather than by lines. */
function isCombo(first: Piece | null, second: Piece | null) {
  return !!first && !!second && (first.special === 'bomb' || second.special === 'bomb' || (!!first.special && !!second.special))
}

function swapCells(board: Board, a: Cell, b: Cell) {
  const held = board[a.y]![a.x]!
  board[a.y]![a.x] = board[b.y]![b.x]!
  board[b.y]![b.x] = held
}

/** Whether swapping [a] and [b] would do something. */
export function canSwap(board: Board, a: Cell, b: Cell): boolean {
  if (!adjacent(a, b) || !inside(a.x, a.y) || !inside(b.x, b.y)) return false
  if (isCombo(board[a.y]![a.x]!, board[b.y]![b.x]!)) return true
  swapCells(board, a, b)
  const works = hasMatch(board)
  swapCells(board, a, b)
  return works
}

/** A swap that would do something, if the board has one. */
export function findMove(board: Board): [Cell, Cell] | undefined {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        const a = { x, y }
        const b = { x: x + dx, y: y + dy }
        if (inside(b.x, b.y) && canSwap(board, a, b)) return [a, b]
      }
    }
  }
  return undefined
}

/**
 * Swaps [a] (the sweet moved) and [b], using a move, if it does something; then sets off a pair of
 * specials or a bomb, if that is what was swapped. Returns false for a swap that does nothing, else
 * what the pair did (undefined for an ordinary swap, whose lines [resolve] then clears).
 */
export function swap(game: Game, a: Cell, b: Cell): false | { combo?: Step } {
  if (game.over || game.moves <= 0 || !canSwap(game.board, a, b)) return false
  game.moves--
  swapCells(game.board, a, b)
  // After the swap the moved sweet is at b, the other at a.
  const moved = game.board[b.y]![b.x]!
  const other = game.board[a.y]![a.x]!
  if (!isCombo(moved, other)) return {}
  return { combo: combo(game, b, moved, a, other) }
}

function combo(game: Game, at: Cell, first: Piece, otherAt: Cell, second: Piece): Step {
  const all = (test: (sweet: Piece) => boolean) => {
    const cells: number[] = []
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (game.board[y]![x] && test(game.board[y]![x]!)) cells.push(key({ x, y }))
    return cells
  }
  const blasts: Step['blasts'] = []
  const specials = [first.special!, second.special].filter(Boolean)
  // The pair go off by the rules below, not by their own.
  delete first.special
  delete second.special
  let start: number[]
  if (specials.filter(special => special === 'bomb').length === 2) {
    blasts.push({ cell: at, special: 'bomb', color: -1 })
    start = all(() => true)
  } else if (specials.includes('bomb')) {
    const partner = first.color === -1 ? second : first
    const partnerSpecial = specials.find(special => special !== 'bomb')
    blasts.push({ cell: at, special: 'bomb', color: partner.color })
    if (partnerSpecial) {
      // Every sweet of that colour turns into the partner's kind, then they all go.
      let n = 0
      for (const sweet of game.board.flat()) {
        if (sweet && sweet.color === partner.color && sweet !== partner) sweet.special = partnerSpecial === 'wrap' ? 'wrap' : n++ % 2 ? 'row' : 'col'
      }
    }
    start = [...all(sweet => sweet.color === partner.color), key(at), key(otherAt)]
  } else {
    const wraps = specials.filter(special => special === 'wrap').length
    start = [key(at), key(otherAt)]
    if (wraps === 2) {
      blasts.push({ cell: at, special: 'wrap', color: first.color })
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inside(at.x + dx, at.y + dy)) start.push(key({ x: at.x + dx, y: at.y + dy }))
    } else {
      const width = wraps === 1 ? 1 : 0
      for (let d = -width; d <= width; d++) {
        if (inside(0, at.y + d)) {
          blasts.push({ cell: { x: at.x, y: at.y + d }, special: 'row', color: first.color })
          start.push(...reach(game.board, { x: at.x, y: at.y + d }, 'row'))
        }
        if (inside(at.x + d, 0)) {
          blasts.push({ cell: { x: at.x + d, y: at.y }, special: 'col', color: first.color })
          start.push(...reach(game.board, { x: at.x + d, y: at.y }, 'col'))
        }
      }
    }
  }
  return clear(game, start, [], 1, blasts)
}

/** Lets the sweets fall into the gaps and new ones drop in at the top; each one moved, with the row it came from (above the board for new ones). */
export function collapse(game: Game): { piece: Piece; x: number; from: number; to: number }[] {
  const falls: { piece: Piece; x: number; from: number; to: number }[] = []
  for (let x = 0; x < SIZE; x++) {
    let to = SIZE - 1
    for (let y = SIZE - 1; y >= 0; y--) {
      const sweet = game.board[y]![x]
      if (!sweet) continue
      if (y !== to) {
        game.board[to]![x] = sweet
        game.board[y]![x] = null
        falls.push({ piece: sweet, x, from: y, to })
      }
      to--
    }
    for (let y = to, n = 1; y >= 0; y--, n++) {
      const sweet = piece(game, game.rng.int(game.colors))
      game.board[y]![x] = sweet
      falls.push({ piece: sweet, x, from: -n, to: y })
    }
  }
  return falls
}

/** Mixes the sweets until there is a move and no line standing. */
export function shuffle(game: Game) {
  for (let tries = 0; ; tries++) {
    const sweets = game.rng.shuffle(game.board.flat().filter((sweet): sweet is Piece => !!sweet))
    if (tries > 50) for (const sweet of sweets) if (!sweet.special) sweet.color = game.rng.int(game.colors)
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) game.board[y]![x] = sweets[y * SIZE + x]!
    if (!hasMatch(game.board) && findMove(game.board)) return
  }
}

/**
 * Plays a swap to its end at once: the pair, the cascade, a shuffle if no move is left, and the end
 * once the moves are used. For tests and the board's state; the page plays the same steps one by one.
 */
export function playMove(game: Game, a: Cell, b: Cell): boolean {
  const done = swap(game, a, b)
  if (!done) return false
  let chain = 1
  if (done.combo) {
    collapse(game)
    chain = 2
  }
  for (let step = resolve(game, chain, [b, a]); step; step = resolve(game, ++chain)) collapse(game)
  settle(game)
  return true
}

/** After a cascade: shuffles a board with no move left, and ends the game once the moves are used. */
export function settle(game: Game) {
  if (!findMove(game.board)) shuffle(game)
  if (game.moves <= 0) game.over = game.score >= game.target ? 'WON' : 'LOST'
}
