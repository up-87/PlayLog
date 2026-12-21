import { CodeReader, CodeWriter } from '../codes'
import { ALPHABET, Random } from '../random'
import type { Level } from '../registry'
import { LEVELS } from './levels'

/**
 * Bonbon Swap: a board of sweets; swap two side by side so three or more of a colour stand in a
 * line, and they go, the ones above falling into their place (round obstacles, aslant if they must)
 * and new ones dropping in from the top. Four in a line make a striped sweet (clears its row or
 * column when it goes), an L or a T a wrapped one (the 3 × 3 around it), five in a line a bomb
 * (swapped with a sweet, clears all of its colour), a square of four a fish (flies to an obstacle,
 * or anywhere, and takes it). Two specials swapped together go off together.
 *
 * The board has obstacles under and on its sweets: jelly under a sweet (one or two coats) goes as
 * the sweets on it do; a crate (one or two boards) fills a cell and breaks from a line beside it or
 * a blast; ice locks a sweet in its cell, so it cannot be swapped or fall, and breaks when the sweet
 * would go; gaps shape the board. Cherries cannot be matched: brought down to the bottom, they are
 * taken off.
 *
 * Games: the levels of the saga (each with its goals: a score, all jelly gone, cherries brought
 * down, sweets of a colour collected), endless play (a target after another, each further, with more
 * moves for every one reached), a board from the editor, or a plain game against a score.
 *
 * The board is [y][x], y = 0 the top row.
 */
export const SIZE = 8
export const BOMB = -1
export const CHERRY = -2

export type Special = 'row' | 'col' | 'wrap' | 'bomb' | 'fish'
/** A sweet: its colour (a bomb has none, -1; a cherry -2) and what special it is. */
export type Piece = { id: number; color: number; special?: Special }
export type Cell = { x: number; y: number }
export type Board = (Piece | null)[][]
/** What is under and on a cell besides its sweet. */
export type Tile = { gap?: boolean; jelly: number; crate: number; ice: number }

export type Goal = { kind: 'score' } | { kind: 'jelly' } | { kind: 'drop'; count: number } | { kind: 'collect'; color: number; count: number }
/** A level: its board ([layout], see [tilesOf]), moves, colours, the score for its first star, its goals. */
export type LevelSpec = { moves: number; colors: number; target: number; goals: Goal[]; layout?: readonly string[] }
export type Mode = { kind: 'level'; number: number } | { kind: 'endless' } | { kind: 'custom' } | { kind: 'classic' }

export const RULES: Record<Level, { colors: number; moves: number; target: number }> = {
  easy: { colors: 5, moves: 30, target: 6000 },
  medium: { colors: 6, moves: 25, target: 3000 },
  hard: { colors: 6, moves: 20, target: 3000 },
}
/** How the level of play changes a saga level: moves more or fewer. */
export const EXTRA_MOVES: Record<Level, number> = { easy: 5, medium: 0, hard: -3 }
/** Endless play: the first target, how much further each next one is, and the moves each brings. */
export const ENDLESS: Record<Level, { colors: number; moves: number; first: number; step: number; more: number }> = {
  easy: { colors: 5, moves: 22, first: 1500, step: 1200, more: 14 },
  medium: { colors: 5, moves: 20, first: 2000, step: 1500, more: 12 },
  hard: { colors: 6, moves: 18, first: 2000, step: 1800, more: 10 },
}

export type Game = {
  level: Level
  mode: Mode
  board: Board
  tiles: Tile[][]
  rng: Random
  colors: number
  score: number
  moves: number
  /** The score for the first star (or of the stage, in endless play). */
  target: number
  goals: Goal[]
  /** Cherries brought down, and sweets cleared, by colour. */
  dropped: number
  collected: number[]
  /** Cherries still to come in from the top. */
  cherriesToCome: number
  /** Endless play: which target is being played for. */
  stage: number
  /** The jelly there was at the start, for the goal's progress. */
  jellyTotal: number
  nextId: number
  /** Set once the game is over. */
  over?: 'WON' | 'LOST' | 'DONE'
}

/** What one round of clearing did: the sweets gone, the specials made in their place, the specials set off, the obstacles hit. */
export type Step = {
  cleared: { cell: Cell; piece: Piece }[]
  made: { cell: Cell; piece: Piece }[]
  blasts: { cell: Cell; special: Special; color: number; to?: Cell }[]
  hits: { cell: Cell; kind: 'jelly' | 'crate' | 'ice' }[]
  points: number
}

const key = (cell: Cell) => cell.y * SIZE + cell.x
const cellOf = (k: number): Cell => ({ x: k % SIZE, y: Math.floor(k / SIZE) })
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE
const allCells = () => Array.from({ length: SIZE * SIZE }, (_, k) => cellOf(k))

function piece(game: Game, color: number, special?: Special): Piece {
  return special ? { id: game.nextId++, color, special } : { id: game.nextId++, color }
}

// ---- Seeds: a level's, endless play's, an editor board's ----

/** Saga levels and endless play have seeds of their own: QQ, the level (A for endless), four more to deal the sweets. */
export function levelSeed(number: number, random = Math.random) {
  return `QQ${ALPHABET[number]}${Array.from({ length: 4 }, () => ALPHABET[Math.floor(random() * ALPHABET.length)]).join('')}`
}
export function modeOf(seed: string): Mode {
  if (seed.length === 7 && seed.startsWith('QQ')) {
    const number = ALPHABET.indexOf(seed[2]!)
    if (number === 0) return { kind: 'endless' }
    if (number >= 1 && number <= LEVELS.length) return { kind: 'level', number }
  }
  if (customLevel(seed)) return { kind: 'custom' }
  return { kind: 'classic' }
}

// ---- The editor's boards: mirrored left to right, four columns of four kinds, and the rules ----

export type EditorKind = 'plain' | 'gap' | 'jelly' | 'crate'
export const EDITOR_KINDS: readonly EditorKind[] = ['plain', 'gap', 'jelly', 'crate']
export type EditorBoard = { cells: EditorKind[]; moves: number; colors: number; cherries: number }
export const EDITOR_MOVES = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55]
export const emptyEditorBoard = (): EditorBoard => ({ cells: Array<EditorKind>(32).fill('plain'), moves: 25, colors: 5, cherries: 0 })
/** The kind at the left half's cell [x] (0–3), [y]; the right half mirrors it. */
export const editorIndex = (x: number, y: number) => y * 4 + (x < 4 ? x : 7 - x)

export function editorCode(board: EditorBoard): string {
  const writer = new CodeWriter()
  writer.write(EDITOR_MOVES.indexOf(board.moves), EDITOR_MOVES.length)
  writer.write(board.colors - 4, 3)
  writer.write(board.cherries, 4)
  for (const kind of board.cells) writer.write(EDITOR_KINDS.indexOf(kind), 4)
  return writer.code()
}
export function editorBoardOf(seed: string): EditorBoard | undefined {
  const reader = CodeReader.of(seed)
  if (!reader) return undefined
  const moves = EDITOR_MOVES[reader.read(EDITOR_MOVES.length)]!
  const colors = 4 + reader.read(3)
  const cherries = reader.read(4)
  const cells = Array.from({ length: 32 }, () => EDITOR_KINDS[reader.read(4)]!)
  return reader.done ? { cells, moves, colors, cherries } : undefined
}

/** The level an editor board makes: its goals what it has (jelly to clear, cherries to bring down), else a score. */
export function editorLevel(board: EditorBoard): LevelSpec {
  const layout = Array.from({ length: SIZE }, (_, y) => Array.from({ length: SIZE }, (_, x) => ({ plain: '.', gap: '#', jelly: 'j', crate: 'c' })[board.cells[editorIndex(x, y)]!]).join(''))
  if (board.cherries) layout[0] = layout[0]!.split('').map((char, x) => (char === '.' && (x === 3 || x === 4) && board.cherries > 0 ? 'n' : char)).join('')
  const goals: Goal[] = []
  if (board.cells.includes('jelly')) goals.push({ kind: 'jelly' })
  if (board.cherries) goals.push({ kind: 'drop', count: board.cherries })
  const perMove = board.colors === 4 ? 240 : board.colors === 5 ? 160 : 110
  if (!goals.length) goals.push({ kind: 'score' })
  return { moves: board.moves, colors: board.colors, target: board.moves * perMove, goals, layout }
}
function customLevel(seed: string): LevelSpec | undefined {
  const board = editorBoardOf(seed)
  return board && editorLevel(board)
}

/** Whether an editor board can be played: enough cells, a top row to fill from, no cherry above a gap that never ends. */
export function playable(board: EditorBoard): boolean {
  const level = editorLevel(board)
  const tiles = tilesOf(level.layout!)
  const open = allCells().filter(cell => !tiles[cell.y]![cell.x]!.gap && !tiles[cell.y]![cell.x]!.crate)
  if (open.length < 20) return false
  return Array.from({ length: SIZE }, (_, x) => x).some(x => !tiles[0]![x]!.gap && !tiles[0]![x]!.crate)
}

// ---- Laying out a game ----

/**
 * The tiles of a layout, a row of eight characters for each row: . a cell, # a gap, j / J jelly of
 * one or two coats, c / C a crate of one or two boards, i ice, I ice on jelly, n a cherry at the
 * start.
 */
export function tilesOf(layout: readonly string[]): Tile[][] {
  return Array.from({ length: SIZE }, (_, y) => Array.from({ length: SIZE }, (_, x) => {
    const char = layout[y]?.[x] ?? '.'
    const tile: Tile = { jelly: 0, crate: 0, ice: 0 }
    if (char === '#') tile.gap = true
    if (char === 'j' || char === 'I') tile.jelly = 1
    if (char === 'J') tile.jelly = 2
    if (char === 'c') tile.crate = 1
    if (char === 'C') tile.crate = 2
    if (char === 'i' || char === 'I') tile.ice = 1
    return tile
  }))
}

const isOpen = (tiles: Tile[][], x: number, y: number) => inside(x, y) && !tiles[y]![x]!.gap && !tiles[y]![x]!.crate

export function newGame(seed: string, level: Level): Game {
  const mode = modeOf(seed)
  let spec: LevelSpec
  if (mode.kind === 'level') {
    const own = LEVELS[mode.number - 1]!
    spec = { ...own, moves: Math.max(8, own.moves + EXTRA_MOVES[level]) }
  } else if (mode.kind === 'custom') spec = customLevel(seed)!
  else if (mode.kind === 'endless') {
    const rules = ENDLESS[level]
    spec = { moves: rules.moves, colors: rules.colors, target: rules.first, goals: [{ kind: 'score' }] }
  } else spec = { ...RULES[level], goals: [{ kind: 'score' }] }
  const layout = spec.layout ?? Array<string>(SIZE).fill('........')
  const tiles = tilesOf(layout)
  const drops = spec.goals.find((goal): goal is Extract<Goal, { kind: 'drop' }> => goal.kind === 'drop')
  const startCherries = layout.join('').split('n').length - 1
  const game: Game = {
    level, mode, board: [], tiles, rng: new Random(seed, `swap|${level}`), colors: spec.colors, score: 0, moves: spec.moves, target: spec.target,
    goals: spec.goals, dropped: 0, collected: Array<number>(6).fill(0), cherriesToCome: Math.max(0, (drops?.count ?? 0) - startCherries), stage: 1, jellyTotal: 0, nextId: 1,
  }
  for (let tries = 0; ; tries++) {
    game.board = Array.from({ length: SIZE }, () => Array<Piece | null>(SIZE).fill(null))
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (!isOpen(tiles, x, y)) continue
        if (layout[y]![x] === 'n') {
          game.board[y]![x] = piece(game, CHERRY)
          continue
        }
        const at = (dx: number, dy: number) => (inside(x + dx, y + dy) ? game.board[y + dy]![x + dx]?.color : undefined)
        const banned = new Set<number>()
        if (at(-1, 0) !== undefined && at(-1, 0) === at(-2, 0)) banned.add(at(-1, 0)!)
        if (at(0, -1) !== undefined && at(0, -1) === at(0, -2)) banned.add(at(0, -1)!)
        if (at(-1, 0) !== undefined && at(-1, 0) === at(0, -1) && at(-1, 0) === at(-1, -1)) banned.add(at(-1, 0)!)
        const allowed = Array.from({ length: game.colors }, (_, n) => n).filter(color => !banned.has(color))
        game.board[y]![x] = piece(game, game.rng.pick(allowed))
      }
    }
    if (findMove(game) || tries > 30) break
  }
  game.jellyTotal = jellyLeft(game)
  return game
}

// ---- Lines and squares ----

type Run = { cells: Cell[]; horizontal: boolean; square?: boolean }
type Group = { cells: Cell[]; color: number; runs: Run[] }

const colorAt = (board: Board, x: number, y: number) => {
  const sweet = inside(x, y) ? board[y]![x] : null
  return sweet && sweet.color >= 0 ? sweet.color : undefined
}

/** The lines of three or more of a colour on [board], and its squares of four. */
function runs(board: Board): Run[] {
  const found: Run[] = []
  for (const horizontal of [true, false]) {
    for (let a = 0; a < SIZE; a++) {
      let start = 0
      for (let b = 1; b <= SIZE; b++) {
        const at = (n: number) => (horizontal ? colorAt(board, n, a) : colorAt(board, a, n))
        if (b < SIZE && at(b) !== undefined && at(b) === at(start)) continue
        if (at(start) !== undefined && b - start >= 3) {
          found.push({ horizontal, cells: Array.from({ length: b - start }, (_, n) => (horizontal ? { x: start + n, y: a } : { x: a, y: start + n })) })
        }
        start = b
      }
    }
  }
  for (let y = 0; y < SIZE - 1; y++) {
    for (let x = 0; x < SIZE - 1; x++) {
      const color = colorAt(board, x, y)
      if (color !== undefined && colorAt(board, x + 1, y) === color && colorAt(board, x, y + 1) === color && colorAt(board, x + 1, y + 1) === color) {
        found.push({ horizontal: true, square: true, cells: [{ x, y }, { x: x + 1, y }, { x, y: y + 1 }, { x: x + 1, y: y + 1 }] })
      }
    }
  }
  return found
}

/** The lines and squares on [board] joined where they share a sweet (an L, a T, a cross). */
function groups(board: Board): Group[] {
  const joined: Group[] = []
  for (const run of runs(board)) {
    const keys = new Set(run.cells.map(key))
    const touching = joined.filter(group => group.cells.some(cell => keys.has(key(cell))))
    const group: Group = { cells: [...run.cells], color: colorAt(board, run.cells[0]!.x, run.cells[0]!.y)!, runs: [run] }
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

/** What a group makes in its place: five in a line a bomb, an L or T wrapped, four striped, a square a fish. */
function specialFor(group: Group): Special | undefined {
  const lines = group.runs.filter(run => !run.square)
  const longest = Math.max(0, ...lines.map(run => run.cells.length))
  if (longest >= 5) return 'bomb'
  if (lines.some(run => run.horizontal) && lines.some(run => !run.horizontal)) return 'wrap'
  if (longest === 4) return lines.find(run => run.cells.length === 4)!.horizontal ? 'col' : 'row'
  if (group.runs.some(run => run.square)) return 'fish'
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

/** Where a fish flies: to an obstacle the goals want gone (jelly, a crate, ice), else to any sweet. */
function fishTarget(game: Game, from: Cell, taken: Set<number>): Cell | undefined {
  const free = (cell: Cell) => !taken.has(key(cell)) && key(cell) !== key(from)
  const tile = (cell: Cell) => game.tiles[cell.y]![cell.x]!
  const cells = allCells().filter(cell => !tile(cell).gap && free(cell))
  const wanted = cells.filter(cell => tile(cell).jelly > 0 || tile(cell).crate > 0 || tile(cell).ice > 0)
  const sweets = cells.filter(cell => (game.board[cell.y]![cell.x]?.color ?? -9) >= 0)
  const pool = wanted.length ? wanted : sweets
  return pool.length ? game.rng.pick(pool) : undefined
}

/** The cells a special takes with it when it goes. */
function reach(game: Game, cell: Cell, special: Special, blasts: Step['blasts'], taken: Set<number>): number[] {
  const cells: number[] = []
  if (special === 'row') for (let x = 0; x < SIZE; x++) cells.push(key({ x, y: cell.y }))
  else if (special === 'col') for (let y = 0; y < SIZE; y++) cells.push(key({ x: cell.x, y }))
  else if (special === 'wrap') {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inside(cell.x + dx, cell.y + dy)) cells.push(key({ x: cell.x + dx, y: cell.y + dy }))
  } else if (special === 'fish') {
    const to = fishTarget(game, cell, taken)
    if (to) {
      cells.push(key(to))
      taken.add(key(to))
      const blast = blasts.at(-1)
      if (blast && blast.special === 'fish' && key(blast.cell) === key(cell)) blast.to = to
    }
  } else {
    // A bomb set off by another: the colour most on the board.
    const color = commonest(game.board)
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (game.board[y]![x]?.color === color) cells.push(key({ x, y }))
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
 * turn; then puts [made] in place. Ice breaks instead of its sweet going; a crate takes a knock
 * from a blast, and from a line cleared beside it ([matched]); jelly goes a coat with the sweet on
 * it. Points: 10 a sweet, 20 an obstacle hit, times [chain] (the round of a cascade).
 */
function clear(game: Game, start: Iterable<number>, made: Step['made'], chain: number, blasts: Step['blasts'] = [], matched: readonly number[] = []): Step {
  const gone = new Set<number>()
  const seen = new Set<number>()
  const hits: Step['hits'] = []
  const taken = new Set<number>()
  const knock = (k: number) => {
    const cell = cellOf(k)
    const tile = game.tiles[cell.y]![cell.x]!
    if (tile.crate > 0) {
      tile.crate--
      hits.push({ cell, kind: 'crate' })
      return true
    }
    return false
  }
  const queue = [...start]
  while (queue.length) {
    const k = queue.shift()!
    if (seen.has(k)) continue
    seen.add(k)
    const cell = cellOf(k)
    const tile = game.tiles[cell.y]![cell.x]!
    if (tile.gap) continue
    if (knock(k)) continue
    const sweet = game.board[cell.y]![cell.x]
    if (!sweet || sweet.color === CHERRY) continue
    if (tile.ice > 0) {
      tile.ice--
      hits.push({ cell, kind: 'ice' })
      continue
    }
    gone.add(k)
    if (sweet.special) {
      blasts.push({ cell, special: sweet.special, color: sweet.color })
      queue.push(...reach(game, cell, sweet.special, blasts, taken))
    }
  }
  // A line cleared knocks the crates beside it, each once.
  const besides = new Set<number>()
  for (const k of matched) {
    const cell = cellOf(k)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (inside(cell.x + dx, cell.y + dy)) besides.add(key({ x: cell.x + dx, y: cell.y + dy }))
  }
  for (const k of besides) if (!seen.has(k)) knock(k)
  const cleared: Step['cleared'] = [...gone].map(k => {
    const cell = cellOf(k)
    return { cell, piece: game.board[cell.y]![cell.x]! }
  })
  for (const { cell, piece: sweet } of cleared) {
    game.board[cell.y]![cell.x] = null
    const tile = game.tiles[cell.y]![cell.x]!
    if (tile.jelly > 0) {
      tile.jelly--
      hits.push({ cell, kind: 'jelly' })
    }
    if (sweet.color >= 0) game.collected[sweet.color] = (game.collected[sweet.color] ?? 0) + 1
  }
  for (const { cell, piece: sweet } of made) game.board[cell.y]![cell.x] = sweet
  const bonus = made.reduce((sum, { piece: sweet }) => sum + (sweet.special === 'bomb' ? 120 : sweet.special === 'wrap' ? 80 : 50), 0)
  const points = (cleared.length * 10 + hits.length * 20 + bonus) * chain
  game.score += points
  return { cleared, made, blasts, hits, points }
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
      // Not made over another special made this round, nor where ice holds a sweet.
      if (!made.some(other => key(other.cell) === key(cell)) && !game.tiles[cell.y]![cell.x]!.ice) made.push({ cell, piece: piece(game, special === 'bomb' ? BOMB : group.color, special) })
    }
  }
  return clear(game, start, made, chain, [], start)
}

export const adjacent = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1

/** Whether two sweets swapped together go off as a pair (a bomb, or two specials) rather than by lines. */
function isCombo(first: Piece | null, second: Piece | null) {
  if (!first || !second || first.color === CHERRY || second.color === CHERRY) return false
  return first.special === 'bomb' || second.special === 'bomb' || (!!first.special && !!second.special)
}

function swapCells(board: Board, a: Cell, b: Cell) {
  const held = board[a.y]![a.x]!
  board[a.y]![a.x] = board[b.y]![b.x]!
  board[b.y]![b.x] = held
}

/** Whether the sweet at [cell] can be moved: there, not under ice. */
const movable = (game: Game, cell: Cell) => inside(cell.x, cell.y) && !!game.board[cell.y]![cell.x] && !game.tiles[cell.y]![cell.x]!.ice

/** Whether swapping [a] and [b] would do something. */
export function canSwap(game: Game, a: Cell, b: Cell): boolean {
  if (!adjacent(a, b) || !movable(game, a) || !movable(game, b)) return false
  const board = game.board
  if (isCombo(board[a.y]![a.x]!, board[b.y]![b.x]!)) return true
  swapCells(board, a, b)
  const works = hasMatch(board)
  swapCells(board, a, b)
  return works
}

/** A swap that would do something, if the board has one. */
export function findMove(game: Game): [Cell, Cell] | undefined {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        const a = { x, y }
        const b = { x: x + dx, y: y + dy }
        if (inside(b.x, b.y) && canSwap(game, a, b)) return [a, b]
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
  if (game.over || game.moves <= 0 || !canSwap(game, a, b)) return false
  game.moves--
  swapCells(game.board, a, b)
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
  const specials = [first.special!, second.special].filter(Boolean) as Special[]
  // A fish with another special (not a bomb): both go off by their own.
  if (specials.includes('fish') && !specials.includes('bomb')) return clear(game, [key(at), key(otherAt)], [], 1, blasts, [])
  // The pair go off by the rules below, not by their own.
  delete first.special
  delete second.special
  let start: number[]
  if (specials.filter(special => special === 'bomb').length === 2) {
    blasts.push({ cell: at, special: 'bomb', color: -1 })
    start = all(sweet => sweet.color !== CHERRY)
  } else if (specials.includes('bomb')) {
    const partner = first.color === BOMB ? second : first
    const partnerSpecial = specials.find(special => special !== 'bomb')
    blasts.push({ cell: at, special: 'bomb', color: partner.color })
    if (partnerSpecial) {
      // Every sweet of that colour turns into the partner's kind, then they all go.
      let n = 0
      for (const sweet of game.board.flat()) {
        if (sweet && sweet.color === partner.color && sweet !== partner) sweet.special = partnerSpecial === 'wrap' || partnerSpecial === 'fish' ? partnerSpecial : n++ % 2 ? 'row' : 'col'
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
          for (let x = 0; x < SIZE; x++) start.push(key({ x, y: at.y + d }))
        }
        if (inside(at.x + d, 0)) {
          blasts.push({ cell: { x: at.x + d, y: at.y }, special: 'col', color: first.color })
          for (let y = 0; y < SIZE; y++) start.push(key({ x: at.x + d, y }))
        }
      }
    }
  }
  return clear(game, start, [], 1, blasts, [])
}

// ---- Falling ----

export type Fall = { piece: Piece; fromX: number; fromY: number; x: number; y: number }

/** Whether a cell is where sweets come in: open, with nothing open above it in its column. */
function spawns(game: Game, x: number, y: number) {
  for (let above = y - 1; above >= 0; above--) if (!game.tiles[above]![x]!.gap) return false
  return true
}
/** Whether a cherry at [cell] has reached the bottom: nothing open below it in its column. */
function atBottom(game: Game, x: number, y: number) {
  for (let below = y + 1; below < SIZE; below++) if (!game.tiles[below]![x]!.gap) return false
  return true
}

/**
 * Lets the sweets fall into the gaps (straight down; aslant from beside, where something fixed is
 * above), new ones dropping in at the top, and takes off cherries at the bottom. Each one moved, with
 * where it came from (above the board for new ones), and the cherries taken off.
 */
export function collapse(game: Game): { falls: Fall[]; exits: { piece: Piece; cell: Cell }[] } {
  const first = new Map<number, { x: number; y: number }>()
  const moved = new Map<number, Piece>()
  const exits: { piece: Piece; cell: Cell }[] = []
  const free = (x: number, y: number) => isOpen(game.tiles, x, y) && !game.board[y]![x]
  const loose = (x: number, y: number) => isOpen(game.tiles, x, y) && !!game.board[y]![x] && !game.tiles[y]![x]!.ice
  const move = (fx: number, fy: number, x: number, y: number) => {
    const sweet = game.board[fy]![fx]!
    if (!first.has(sweet.id)) first.set(sweet.id, { x: fx, y: fy })
    moved.set(sweet.id, sweet)
    game.board[y]![x] = sweet
    game.board[fy]![fx] = null
  }
  let cherriesThisTime = 0
  for (let rounds = 0; rounds < 200; rounds++) {
    let changed = false
    for (let y = SIZE - 1; y >= 0; y--) {
      for (let x = 0; x < SIZE; x++) {
        if (!free(x, y)) continue
        if (loose(x, y - 1)) {
          move(x, y - 1, x, y)
          changed = true
        } else if (spawns(game, x, y)) {
          const cherry = game.cherriesToCome > 0 && cherriesThisTime === 0 && !game.board.flat().some(sweet => sweet?.color === CHERRY) || (game.cherriesToCome > 0 && game.rng.next() < 0.06)
          const sweet = piece(game, cherry ? CHERRY : game.rng.int(game.colors))
          if (cherry) {
            game.cherriesToCome--
            cherriesThisTime++
          }
          game.board[y]![x] = sweet
          first.set(sweet.id, { x, y: y - 1 - [...first.values()].filter(at => at.x === x && at.y < 0).length })
          moved.set(sweet.id, sweet)
          changed = true
        } else if (!free(x, y - 1)) {
          // Something fixed above: a sweet from beside slides in aslant, if it would not fall straight itself.
          for (const dx of [-1, 1]) {
            if (loose(x + dx, y - 1) && !free(x + dx, y)) {
              move(x + dx, y - 1, x, y)
              changed = true
              break
            }
          }
        }
      }
    }
    if (changed) continue
    // Settled: cherries at the bottom are taken off, and the rest falls again.
    for (let x = 0; x < SIZE; x++) {
      for (let y = 0; y < SIZE; y++) {
        const sweet = game.board[y]![x]
        if (sweet?.color === CHERRY && atBottom(game, x, y)) {
          exits.push({ piece: sweet, cell: { x, y } })
          game.board[y]![x] = null
          game.dropped++
          game.score += 1000
          moved.delete(sweet.id)
          changed = true
        }
      }
    }
    if (!changed) break
  }
  const falls: Fall[] = []
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const sweet = game.board[y]![x]
      if (!sweet || !moved.has(sweet.id)) continue
      const from = first.get(sweet.id)!
      falls.push({ piece: sweet, fromX: from.x, fromY: from.y, x, y })
    }
  }
  return { falls, exits }
}

/** Mixes the loose sweets among their cells until there is a move and no line standing. */
export function shuffle(game: Game) {
  const cells = allCells().filter(cell => movable(game, cell) && game.board[cell.y]![cell.x]!.color !== CHERRY)
  for (let tries = 0; tries < 200; tries++) {
    const sweets = game.rng.shuffle(cells.map(cell => game.board[cell.y]![cell.x]!))
    if (tries > 50) for (const sweet of sweets) if (!sweet.special) sweet.color = game.rng.int(game.colors)
    cells.forEach((cell, n) => (game.board[cell.y]![cell.x] = sweets[n]!))
    if (!hasMatch(game.board) && findMove(game)) return
  }
}

// ---- Goals and the end ----

export const jellyLeft = (game: Game) => game.tiles.flat().reduce((sum, tile) => sum + tile.jelly, 0)

/** How far each goal is: done of needed. */
export function goalProgress(game: Game, goal: Goal): { done: number; needed: number } {
  if (goal.kind === 'score') return { done: Math.min(game.score, game.target), needed: game.target }
  if (goal.kind === 'jelly') {
    return { done: game.jellyTotal - jellyLeft(game), needed: game.jellyTotal }
  }
  if (goal.kind === 'drop') return { done: Math.min(game.dropped, goal.count), needed: goal.count }
  return { done: Math.min(game.collected[goal.color] ?? 0, goal.count), needed: goal.count }
}
export const goalsMet = (game: Game) => game.goals.every(goal => {
  const { done, needed } = goalProgress(game, goal)
  return done >= needed
})

/** Stars for a level won: one for winning, two at its target score (or half again for a score level), three at twice that. */
export function starsOf(game: Game): number {
  if (game.over !== 'WON') return 0
  const scoreLevel = game.goals.some(goal => goal.kind === 'score')
  const two = scoreLevel ? game.target * 1.5 : game.target
  const three = scoreLevel ? game.target * 2 : game.target * 1.6
  return game.score >= three ? 3 : game.score >= two ? 2 : 1
}

/** Endless play: the target after the current one. */
export const nextTarget = (game: Game) => game.target + ENDLESS[game.level].step + (game.stage - 1) * 400

/**
 * After a cascade: shuffles a board with no move left; then, in endless play, a target reached
 * brings the next with more moves; a level whose goals are met is won (its moves left are played
 * out by [finale]); out of moves, the game is over.
 */
export function settle(game: Game): 'stage' | undefined {
  if (!findMove(game)) shuffle(game)
  if (game.mode.kind === 'endless') {
    if (game.score >= game.target) {
      game.stage++
      game.moves += ENDLESS[game.level].more
      game.target = nextTarget(game)
      return 'stage'
    }
    if (game.moves <= 0) game.over = 'DONE'
    return undefined
  }
  // A level for a score is played to its last move; one with other goals is won once they are met.
  const forScore = game.goals.every(goal => goal.kind === 'score')
  if (!forScore && goalsMet(game)) game.over = 'WON'
  else if (game.moves <= 0) game.over = goalsMet(game) ? 'WON' : 'LOST'
  return undefined
}

/**
 * A level won with moves left: each move left turns a sweet striped, worth 250, and all specials on
 * the board go off. Undefined when there is nothing to play out.
 */
export function finale(game: Game): Step | undefined {
  const plain = game.rng.shuffle(allCells().filter(cell => {
    const sweet = game.board[cell.y]![cell.x]
    return sweet && sweet.color >= 0 && !sweet.special && !game.tiles[cell.y]![cell.x]!.ice
  }))
  const turned = plain.slice(0, Math.min(game.moves, 15))
  turned.forEach((cell, n) => (game.board[cell.y]![cell.x]!.special = n % 2 ? 'row' : 'col'))
  game.score += game.moves * 250
  game.moves = 0
  const specials = allCells().filter(cell => game.board[cell.y]![cell.x]?.special).map(key)
  return specials.length ? clear(game, specials, [], 1) : undefined
}

/**
 * Plays a swap to its end at once: the pair, the cascade, a shuffle if no move is left, and the end
 * once the goals are met or the moves used. For tests and bots; the page plays the same steps one by one.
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
  if (game.over === 'WON' && game.moves > 0) {
    finale(game)
    collapse(game)
    for (let step = resolve(game, 2); step; step = resolve(game, 2)) collapse(game)
  }
  return true
}
