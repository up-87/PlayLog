import { Random } from '../../random'
import * as chessAi from '../../chess/ai'
import * as chessRules from '../../chess/logic'
import * as fleetRules from '../../fleet/logic'
import * as fourRules from '../../four/logic'
import * as tttRules from '../../ttt/logic'
import type { Rng } from '../engine/card-engine'
import { note, type BaseState, type CardGame, type GameEnd, type Seat } from '../engine/types'

/**
 * The games of two that take turns, at the table: Tic Tac Toe, Four in a Row, Chess and Sea Battle,
 * played by the same rules and computer as on their own pages. Who moves first (in Chess: plays
 * White) is drawn at the start of each game.
 */

/** A generator for the games' own computer players, fed from the table's. */
const randomOf = (rng: Rng) => new Random(String(rng.next()), 'table')

/** How a game of two ended: [winner] the seat that won, none for a draw (then nobody wins or loses). */
function duelEnd(seats: Seat[], winner: number | undefined): GameEnd {
  const ids = seats.map(seat => seat.id)
  if (winner === undefined) return { winners: [], losers: [], ranking: ids }
  const loser = ids[1 - winner]!
  return { winners: [ids[winner]!], losers: [loser], ranking: [ids[winner]!, loser] }
}

type DuelState = BaseState & {
  /** The seat that moves first, player 0 of the game's own rules. */
  first: number
  /** The seat to move. */
  turn: number
  over: boolean
  winner?: number
}

/** The game's own player number (1 or 2, as its board holds it) of [seat]. */
const piece = (state: DuelState, seat: number) => (seat === state.first ? 1 : 2)
const seatOf = (state: DuelState, player: number) => (player === 1 ? state.first : 1 - state.first)

function duelBase(seats: Seat[], rng: Rng): DuelState {
  const first = rng.next() < 0.5 ? 0 : 1
  return { seats, events: [], seq: 0, first, turn: first, over: false }
}

const notYourTurn = (state: DuelState, seat: number) => (state.over ? 'cards.errors.over' : seat !== state.turn ? 'cards.errors.notYourTurn' : undefined)

function won(state: DuelState, seat: number | undefined) {
  state.over = true
  state.winner = seat
  if (seat === undefined) note(state, 'cards.events.draw')
  else note(state, 'cards.events.wins', { who: seat })
}

// ---- Tic Tac Toe and Four in a Row: a board of cells, each 0 or a player's number ----

export type GridState = DuelState & { board: number[]; last?: number; line?: number[] }

function gridGame(id: 'ttt' | 'four', icon: string, rules: {
  empty: () => number[]
  /** The cell a move fills, or -1 if it may not be made. */
  cell: (board: number[], move: number) => number
  winner: (board: readonly number[]) => { player: number; cells: readonly number[] } | undefined
  computerMove: (board: readonly number[], player: number, level: 'easy' | 'medium' | 'hard', random: Random) => number
}): CardGame<GridState, { move: number }> {
  return {
    id,
    icon,
    gambling: false,
    players: [2, 2],
    options: [],
    setup: (seats, _options, { rng }) => ({ ...duelBase(seats, rng), board: rules.empty() }),
    act(state, seat, action) {
      const problem = notYourTurn(state, seat)
      if (problem) return problem
      const cell = rules.cell(state.board, Number(action?.move))
      if (cell < 0) return 'cards.errors.notAllowed'
      state.board[cell] = piece(state, seat)
      state.last = cell
      state.seq++
      const line = rules.winner(state.board)
      if (line) {
        state.line = [...line.cells]
        won(state, seatOf(state, line.player))
      } else if (state.board.every(value => value)) won(state, undefined)
      else state.turn = 1 - seat
      return undefined
    },
    view: state => state,
    waiting: state => (state.over ? [] : [state.turn]),
    bot: (state, seat, level, rng) => ({ move: rules.computerMove(state.board, piece(state, seat), level, randomOf(rng)) }),
    ended: state => (state.over ? duelEnd(state.seats, state.winner) : undefined),
    finish: state => duelEnd(state.seats, state.over ? state.winner : undefined),
  }
}

export const ttt = gridGame('ttt', '❌', {
  empty: () => new Array<number>(9).fill(0),
  cell: (board, move) => (Number.isInteger(move) && move >= 0 && move < 9 && !board[move] ? move : -1),
  winner: tttRules.winner,
  computerMove: tttRules.computerMove,
})

export const four = gridGame('four', '🟡', {
  empty: fourRules.emptyBoard,
  cell: (board, move) => {
    if (!Number.isInteger(move) || move < 0 || move >= fourRules.COLS) return -1
    const row = fourRules.landing(board, move)
    return row < 0 ? -1 : row * fourRules.COLS + move
  },
  winner: fourRules.winner,
  computerMove: (board, player, level, random) => fourRules.computerMove(board, player, level, random),
})

// ---- Chess ----

export type ChessState = DuelState & {
  position: chessRules.Position
  seen: Record<string, number>
  last?: chessRules.Move
  ending?: chessRules.Ending
  /** The pieces each side has taken, by kind: those White took are Black's. */
  captured: { white: number[]; black: number[] }
}
export type ChessMove = chessRules.Move

/** The seat playing [color]. */
const colorSeat = (state: ChessState, color: chessRules.Color) => (color === 1 ? state.first : 1 - state.first)

let chessWorker: Worker | undefined | null

/** The computer's move: in a worker where there is one, so the host's page stays smooth while it thinks. */
function chessBot(position: chessRules.Position, level: 'easy' | 'medium' | 'hard', seed: string): ChessMove | Promise<ChessMove> {
  if (chessWorker === undefined) {
    try {
      chessWorker = typeof Worker === 'undefined' ? null : new Worker(new URL('../../chess/ai.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      chessWorker = null
    }
  }
  const worker = chessWorker
  if (!worker) return chessAi.computerMove(position, level, seed)
  return new Promise(resolve => {
    worker.addEventListener('message', (event: MessageEvent<ChessMove>) => resolve(event.data), { once: true })
    worker.postMessage({ position: JSON.parse(JSON.stringify(position)), level, seed })
  })
}

export const chess: CardGame<ChessState, ChessMove> = {
  id: 'chess',
  icon: '♟️',
  gambling: false,
  players: [2, 2],
  options: [],
  setup(seats, _options, { rng }) {
    const position = chessRules.start()
    return { ...duelBase(seats, rng), position, seen: { [chessRules.key(position)]: 1 }, captured: { white: [], black: [] } }
  },
  act(state, seat, action) {
    const problem = notYourTurn(state, seat)
    if (problem) return problem
    const before = state.position
    const move = chessRules.legalMoves(before).find(each => each.from === action?.from && each.to === action?.to && (each.promotion ?? 0) === (action?.promotion ?? (each.promotion ? -1 : 0)))
    if (!move) return 'cards.errors.notAllowed'
    const board = before.board
    const taken = board[move.to] ? move.to : Math.abs(board[move.from]!) === chessRules.PAWN && move.to === before.passant ? move.to + 8 * before.turn : -1
    if (taken >= 0) {
      const kind = Math.abs(board[taken]!)
      if (board[taken]! > 0) state.captured.white.push(kind)
      else state.captured.black.push(kind)
    }
    state.position = chessRules.play(before, move)
    state.last = move
    state.seq++
    const id = chessRules.key(state.position)
    state.seen[id] = (state.seen[id] ?? 0) + 1
    const ending = chessRules.ending(state.position, new Map(Object.entries(state.seen)))
    if (ending) {
      state.ending = ending
      won(state, ending.kind === 'mate' ? colorSeat(state, ending.winner) : undefined)
    } else {
      state.turn = 1 - seat
      if (chessRules.inCheck(state.position)) note(state, 'cards.events.inCheck', { target: state.turn })
    }
    return undefined
  },
  view: state => ({ ...state, seen: undefined }),
  waiting: state => (state.over ? [] : [state.turn]),
  bot: (state, _seat, level, rng) => chessBot(state.position, level, String(rng.next())),
  ended: state => (state.over ? duelEnd(state.seats, state.winner) : undefined),
  finish: state => duelEnd(state.seats, state.over ? state.winner : undefined),
}

// ---- Sea Battle ----

export type FleetState = DuelState & {
  phase: 'place' | 'battle'
  fleets: (fleetRules.Ship[] | null)[]
  /** What each seat knows of the other's sea: its shots and what they did. */
  marks: fleetRules.Mark[][]
  /** The last shot: by whom, where. */
  shot?: { seat: number; cell: number }
}
export type FleetAction = { type: 'place'; fleet: fleetRules.Ship[] } | { type: 'shoot'; cell: number }

/** The sea as [seat] sees it: its own fleet, the other's only where sunk. */
export type FleetView = Omit<FleetState, 'fleets'> & { fleets: (fleetRules.Ship[] | null)[]; ready: boolean[] }

function placed(fleet: unknown): fleetRules.Ship[] | undefined {
  if (!Array.isArray(fleet) || fleet.length !== fleetRules.FLEET.length) return undefined
  const ships = fleet.map(ship => ({ size: Number(ship?.size), row: Number(ship?.row), col: Number(ship?.col), across: !!ship?.across }))
  const sizes = ships.map(ship => ship.size).sort().join()
  if (sizes !== [...fleetRules.FLEET].sort().join()) return undefined
  return ships.every((ship, index) => Number.isInteger(ship.row) && Number.isInteger(ship.col) && fleetRules.fits(ships, ship, index)) ? ships : undefined
}

export const fleet: CardGame<FleetState, FleetAction> = {
  id: 'fleet',
  icon: '🚢',
  gambling: false,
  players: [2, 2],
  options: [],
  setup: (seats, _options, { rng }) => ({ ...duelBase(seats, rng), phase: 'place', fleets: [null, null], marks: [fleetRules.freshMarks(), fleetRules.freshMarks()] }),
  act(state, seat, action) {
    if (state.over) return 'cards.errors.over'
    if (action?.type === 'place') {
      if (state.phase !== 'place' || state.fleets[seat]) return 'cards.errors.notNow'
      const ships = placed(action.fleet)
      if (!ships) return 'cards.errors.notAllowed'
      state.fleets[seat] = ships
      state.seq++
      if (state.fleets.every(Boolean)) state.phase = 'battle'
      return undefined
    }
    if (action?.type !== 'shoot') return 'cards.errors.notAllowed'
    if (state.phase !== 'battle') return 'cards.errors.notNow'
    if (seat !== state.turn) return 'cards.errors.notYourTurn'
    const cell = Number(action.cell)
    const known = state.marks[seat]!
    if (!Number.isInteger(cell) || cell < 0 || cell >= known.length || known[cell] !== 'unknown') return 'cards.errors.notAllowed'
    const target = state.fleets[1 - seat]!
    const outcome = fleetRules.shoot(target, known, cell)
    state.marks[seat] = outcome.marks
    state.shot = { seat, cell }
    state.seq++
    if (outcome.result === 'sunk') note(state, 'cards.events.sunk', { who: seat, target: 1 - seat, values: { size: outcome.ship!.size } })
    if (fleetRules.allSunk(target, outcome.marks)) won(state, seat)
    else state.turn = 1 - seat
    return undefined
  },
  view(state, seat): FleetView {
    const fleets = state.fleets.map((ships, owner) => {
      if (!ships) return null
      if (owner === seat) return ships
      // The other's ships show once sunk, as the shooter's marks tell.
      const marks = state.marks[1 - owner]!
      return ships.filter(ship => fleetRules.shipCells(ship).every(cell => marks[cell] === 'sunk'))
    })
    return { ...state, fleets, ready: state.fleets.map(Boolean) }
  },
  waiting: state => (state.over ? [] : state.phase === 'place' ? [0, 1].filter(seat => !state.fleets[seat]) : [state.turn]),
  bot(state, seat, level, rng) {
    const random = randomOf(rng)
    if (state.phase === 'place') return { type: 'place', fleet: fleetRules.randomFleet(random) }
    const marks = state.marks[seat]!
    return { type: 'shoot', cell: fleetRules.computerShot(marks, fleetRules.afloat(state.fleets[1 - seat]!, marks), level, random) }
  },
  ended: state => (state.over ? duelEnd(state.seats, state.winner) : undefined),
  finish: state => duelEnd(state.seats, state.over ? state.winner : undefined),
}
