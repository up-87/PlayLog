import type { Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

/**
 * Ludo, as families play it in many countries: four pieces each wait in a yard, come out on a six
 * onto the start square and race once round the board into their own home row; landing on someone
 * else's piece sends it back to its yard. The rules that differ from house to house are options,
 * and presets give whole sets of them (the German one, the Maltese one, …).
 *
 * Two boards: the cross of 40 squares with a home row of four (German), and the Ludo board of 52
 * squares with a home column of five and the middle (British, Maltese). A piece's place is counted
 * from its own start: -1 in the yard, 0 … track-1 on the track, then the home row.
 */
export type LudoBoard = 'cross' | 'ludo'
export type Safe = 'none' | 'starts' | 'stars'

export const BOARDS: Record<LudoBoard, { squares: number; track: number; home: number }> = {
  // The cross: 40 squares, a piece goes round 40 of them (0 … 39), then four home squares.
  cross: { squares: 40, track: 40, home: 4 },
  // The Ludo board: 52 squares, a piece goes round 51 of them (0 … 50), then five in its column and the middle.
  ludo: { squares: 52, track: 51, home: 6 },
}
export const PIECES = 4

export type LudoState = BaseState & {
  options: Options
  board: LudoBoard
  /** Each seat's colour, 0 … 3 round the board. */
  colors: number[]
  /** Each seat's four pieces, counted from that seat's start. */
  pieces: number[][]
  current: number
  /** The last roll, 0 before the first. */
  die: number
  /** Grows with every roll, so the die tumbles on every phone. */
  rollId: number
  /** Whether the roll waits for a piece to be chosen. */
  moving: boolean
  /** The pieces the roll may move, while [moving]. */
  movable: number[]
  /** Rolls made this turn without being able to move: three tries while nothing is on the board. */
  tries: number
  /** Sixes in a row this turn. */
  sixes: number
  /** Seats that brought every piece home, in order. */
  finished: number[]
  last?: { seat: number; piece: number; from: number; to: number; captured?: { seat: number; piece: number } }
  phase: 'play' | 'over'
}

export type LudoAction = { type: 'roll' } | { type: 'move'; piece: number }

const DEFAULTS = {
  board: ['cross', 'ludo'],
  enter: ['six', 'sixOne'],
  threeTries: [true, false],
  sixAgain: [true, false],
  threeSixes: [false, true],
  startPiece: [false, true],
  clearStart: [true, false],
  mustCapture: [true, false],
  blocks: [false, true],
  safe: ['none', 'starts', 'stars'],
  captureBonus: [false, true],
  homeBonus: [false, true],
  jumpHome: [false, true],
  end: ['first', 'all'],
} as const

const opt = (state: Pick<LudoState, 'options'>, key: keyof typeof DEFAULTS) => state.options[key]
const geometry = (state: Pick<LudoState, 'board'>) => BOARDS[state.board]
/** The last place a piece can reach: the end of its home row. */
export const goalOf = (board: LudoBoard) => BOARDS[board].track + BOARDS[board].home - 1

/** The board's square under a piece of colour [color] at [place], or -1 off the track. */
export function squareOf(board: LudoBoard, color: number, place: number): number {
  const { squares, track } = BOARDS[board]
  if (place < 0 || place >= track) return -1
  return (place + color * (squares / 4)) % squares
}

/** Whether the board's [square] is one where no piece is taken. */
export function isSafe(state: Pick<LudoState, 'board' | 'options'>, square: number): boolean {
  const safe = opt(state, 'safe') as Safe
  if (safe === 'none') return false
  const quarter = BOARDS[state.board].squares / 4
  return square % quarter === 0 || (safe === 'stars' && square % quarter === 8)
}

/** Whether own pieces may share a square (the Ludo board), and so build blocks. */
const stacks = (state: Pick<LudoState, 'board'>) => state.board === 'ludo'

/** Who stands on the board's [square]: seat and piece of each. */
function standing(state: LudoState, square: number): { seat: number; piece: number }[] {
  const found: { seat: number; piece: number }[] = []
  state.pieces.forEach((pieces, seat) => pieces.forEach((place, piece) => {
    if (squareOf(state.board, state.colors[seat]!, place) === square) found.push({ seat, piece })
  }))
  return found
}

/** Whether another seat than [seat] holds a block on [square]: two of its pieces there, with blocks played. */
function blockedFor(state: LudoState, seat: number, square: number): boolean {
  if (opt(state, 'blocks') !== true || !stacks(state)) return false
  const counts = new Map<number, number>()
  for (const each of standing(state, square)) if (each.seat !== seat) counts.set(each.seat, (counts.get(each.seat) ?? 0) + 1)
  return [...counts.values()].some((count) => count >= 2)
}

export type Move = { piece: number; from: number; to: number; captures?: { seat: number; piece: number } }

/** Where [piece] of [seat] would go with [die], if it may; the piece it would take. */
export function moveFor(state: LudoState, seat: number, piece: number, die: number): Move | undefined {
  const from = state.pieces[seat]![piece]!
  const color = state.colors[seat]!
  const { track } = geometry(state)
  const goal = goalOf(state.board)
  const own = state.pieces[seat]!
  let to: number
  if (from < 0) {
    const enters = die === 6 || (opt(state, 'enter') === 'sixOne' && die === 1)
    if (!enters) return undefined
    to = 0
  } else {
    to = from + die
    if (to > goal) return undefined
    // Every square passed: a block bars the way, and in the home row (German) no piece is jumped.
    for (let step = from + 1; step <= to; step++) {
      if (step < track) {
        if (blockedFor(state, seat, squareOf(state.board, color, step))) return undefined
      } else if (!stacks(state) && opt(state, 'jumpHome') !== true && step < to && own.includes(step)) return undefined
    }
  }
  // An own piece on the square: shared on the Ludo board, else no way there.
  if (!stacks(state) && own.some((place, other) => other !== piece && place === to)) return undefined
  if (to >= track) return { piece, from, to }
  const square = squareOf(state.board, color, to)
  if (from < 0 && blockedFor(state, seat, square)) return undefined
  const others = standing(state, square).filter((each) => each.seat !== seat)
  if (!others.length) return { piece, from, to }
  // A piece entering takes what stands on its start, safe or not; elsewhere a safe square is shared.
  if (from >= 0 && isSafe(state, square)) return { piece, from, to }
  return { piece, from, to, captures: others[0] }
}

/** The pieces [seat] may move with [die], the rules that force a move applied. */
export function legalMoves(state: LudoState, seat: number, die: number): Move[] {
  let moves = state.pieces[seat]!.map((_, piece) => moveFor(state, seat, piece, die)).filter((move): move is Move => !!move)
  // The same move twice (two pieces in the yard): one is enough.
  moves = moves.filter((move, index) => !(move.from < 0 && moves.findIndex((other) => other.from < 0) !== index))
  if (opt(state, 'clearStart') === true && state.pieces[seat]!.some((place) => place < 0)) {
    // Pieces wait in the yard: a six brings one out, and the start square is cleared first.
    const entering = moves.filter((move) => move.from < 0)
    if (entering.length) return entering
    const clearing = moves.filter((move) => move.from === 0)
    if (clearing.length) return clearing
  }
  if (opt(state, 'mustCapture') === true) {
    const taking = moves.filter((move) => move.captures)
    if (taking.length) return taking
  }
  return moves
}

/** Whether every piece of [seat] is home. */
export function isHome(state: LudoState, seat: number): boolean {
  const { track } = geometry(state)
  const goal = goalOf(state.board)
  return state.pieces[seat]!.every((place) => (stacks(state) ? place === goal : place >= track))
}

/** Whether [seat] has nothing it could move but by bringing a piece out: then it has three tries. */
function onlyYard(state: LudoState, seat: number): boolean {
  return [1, 2, 3, 4, 5, 6].every((die) => state.pieces[seat]!.every((place, piece) => place < 0 || !moveFor(state, seat, piece, die)))
}

function activeSeats(state: LudoState): number[] {
  return state.seats.map((_, seat) => seat).filter((seat) => !state.finished.includes(seat))
}

function passTurn(state: LudoState) {
  state.moving = false
  state.movable = []
  state.tries = 0
  state.sixes = 0
  let next = state.current
  do next = nextSeat(next, state.seats.length)
  while (state.finished.includes(next) && next !== state.current)
  state.current = next
}

/** How far each seat has come, for the places of those not home. */
function progressOf(state: LudoState, seat: number): number {
  return state.pieces[seat]!.reduce((sum, place) => sum + place + 1, 0)
}

function endOf(state: LudoState): GameEnd {
  const rest = activeSeats(state).sort((a, b) => progressOf(state, b) - progressOf(state, a))
  const order = [...state.finished, ...rest]
  const winners = state.finished.length ? [state.finished[0]!] : [order[0]!]
  return {
    winners: winners.map((seat) => state.seats[seat]!.id),
    losers: order.filter((seat) => !winners.includes(seat)).map((seat) => state.seats[seat]!.id),
    ranking: order.map((seat) => state.seats[seat]!.id),
  }
}

export const ludo: CardGame<LudoState, LudoAction> = {
  id: 'ludo',
  icon: '🟥',
  gambling: false,
  players: [2, 4],
  open: true,
  options: Object.entries(DEFAULTS).map(([key, values]) => ({ key, values })),
  irrelevant: (options) => (options.board === 'ludo' ? { options: ['jumpHome'] } : { options: ['blocks'] }),

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    const board = checked.board as LudoBoard
    // Two play across the board from each other.
    const colors = seats.length === 2 ? [0, 2] : seats.map((_, seat) => seat)
    const start = checked.startPiece === true ? 0 : -1
    return {
      seats, events: [], seq: 0, options: checked, board, colors,
      pieces: seats.map(() => [start, -1, -1, -1]),
      current: rng.int(seats.length), die: 0, rollId: 0, moving: false, movable: [], tries: 0, sixes: 0, finished: [], phase: 'play',
    }
  },

  act(state, seat, action, rng) {
    if (state.phase !== 'play') return 'cards.errors.over'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    if (action?.type === 'roll') {
      if (state.moving) return 'cards.errors.notAllowed'
      const die = 1 + rng.int(6)
      state.die = die
      state.rollId++
      state.seq++
      state.sixes = die === 6 ? state.sixes + 1 : 0
      if (opt(state, 'threeSixes') === true && state.sixes >= 3) {
        note(state, 'ludo.events.threeSixes', { who: seat })
        passTurn(state)
        return undefined
      }
      const moves = legalMoves(state, seat, die)
      if (moves.length) {
        state.moving = true
        state.movable = moves.map((move) => move.piece)
        return undefined
      }
      // Nothing to move: with only the yard to come out of, three tries; a six rolls again anyway.
      if (opt(state, 'threeTries') === true && onlyYard(state, seat) && state.tries < 2) {
        state.tries++
        return undefined
      }
      if (die === 6 && opt(state, 'sixAgain') === true) return undefined
      note(state, 'ludo.events.noMove', { who: seat, values: { die } })
      passTurn(state)
      return undefined
    }
    if (action?.type === 'move') {
      if (!state.moving) return 'cards.errors.notAllowed'
      const move = legalMoves(state, seat, state.die).find((each) => each.piece === Number(action.piece))
      if (!move) return 'cards.errors.notAllowed'
      state.pieces[seat]![move.piece] = move.to
      state.last = { seat, piece: move.piece, from: move.from, to: move.to, captured: move.captures }
      state.seq++
      state.moving = false
      state.movable = []
      state.tries = 0
      if (move.captures) {
        state.pieces[move.captures.seat]![move.captures.piece] = -1
        note(state, 'ludo.events.captured', { who: seat, target: move.captures.seat })
      } else if (move.from < 0) note(state, 'ludo.events.entered', { who: seat })
      const { track } = geometry(state)
      const reachedHome = move.from < track && move.to >= track
      if (isHome(state, seat)) {
        state.finished.push(seat)
        note(state, 'ludo.events.home', { who: seat, values: { place: state.finished.length } })
        if (opt(state, 'end') === 'first' || activeSeats(state).length <= 1) {
          state.phase = 'over'
          return undefined
        }
        passTurn(state)
        return undefined
      }
      const again = (state.die === 6 && opt(state, 'sixAgain') === true)
        || (!!move.captures && opt(state, 'captureBonus') === true)
        || (reachedHome && opt(state, 'homeBonus') === true)
      if (!again) passTurn(state)
      return undefined
    }
    return 'cards.errors.notAllowed'
  },

  view: (state) => state,
  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat, difficulty, rng) => ludoBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? endOf(state) : undefined),
  finish(state) {
    state.phase = 'over'
    return endOf(state)
  },
  minThinkingMs: (state) => (state.moving ? 700 : 600),
}

/** How many other pieces could reach the board's [square] with one roll (a rough danger). */
function threats(state: LudoState, seat: number, square: number): number {
  if (square < 0 || isSafe(state, square)) return 0
  const { squares } = geometry(state)
  let count = 0
  state.pieces.forEach((pieces, other) => {
    if (other === seat) return
    for (const place of pieces) {
      const at = squareOf(state.board, state.colors[other]!, place)
      if (at < 0) continue
      const gap = (square - at + squares) % squares
      if (gap >= 1 && gap <= 6) count++
    }
  })
  return count
}

/** A bot's move: easy ones take what comes; the others weigh taking, safety and progress. */
export function ludoBot(state: LudoState, seat: number, difficulty: Difficulty, rng: Rng): LudoAction | undefined {
  if (state.phase !== 'play' || state.current !== seat) return undefined
  if (!state.moving) return { type: 'roll' }
  const moves = legalMoves(state, seat, state.die)
  if (!moves.length) return undefined
  if (difficulty === 'easy' && rng.next() < 0.5) return { type: 'move', piece: moves[rng.int(moves.length)]!.piece }
  const { track } = geometry(state)
  const color = state.colors[seat]!
  let best = moves[0]!
  let bestValue = -Infinity
  for (const move of moves) {
    let value = move.to - Math.max(move.from, 0) * 0.05
    if (move.captures) value += 30 + progressOf(state, move.captures.seat) * 0.1
    if (move.from < 0) value += 18
    if (move.to >= track && move.from < track) value += 22
    if (difficulty !== 'easy') {
      const fromSquare = squareOf(state.board, color, move.from)
      const toSquare = squareOf(state.board, color, move.to)
      value += threats(state, seat, fromSquare) * (difficulty === 'hard' ? 9 : 5)
      value -= threats(state, seat, toSquare) * (difficulty === 'hard' ? 12 : 6)
    }
    value += rng.next()
    if (value > bestValue) {
      bestValue = value
      best = move
    }
  }
  return { type: 'move', piece: best.piece }
}
