/**
 * Chess. Squares 0–63 from a8 to h1 (row 0 is Black's back rank); a piece is a number, positive for
 * White and negative for Black: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king.
 */
export const PAWN = 1
export const KNIGHT = 2
export const BISHOP = 3
export const ROOK = 4
export const QUEEN = 5
export const KING = 6

export type Color = 1 | -1
export type Position = {
  board: number[]
  turn: Color
  /** Castling still allowed: White king side, White queen side, Black king side, Black queen side. */
  castling: [boolean, boolean, boolean, boolean]
  /** The square a pawn passed over in the last move, where it may be taken en passant; -1 if none. */
  passant: number
  /** Moves since the last capture or pawn move, by each side: at 100 it is a draw. */
  quiet: number
}
export type Move = { from: number; to: number; promotion?: number }

const row = (square: number) => square >> 3
const col = (square: number) => square & 7
const at = (r: number, c: number) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1)

export function start(): Position {
  const back = [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK]
  const board = new Array<number>(64).fill(0)
  back.forEach((piece, c) => {
    board[c] = -piece
    board[56 + c] = piece
    board[8 + c] = -PAWN
    board[48 + c] = PAWN
  })
  return { board, turn: 1, castling: [true, true, true, true], passant: -1, quiet: 0 }
}

const KNIGHT_STEPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as const
const KING_STEPS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const
const DIAGONALS = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const
const LINES = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const

/** Whether [square] is attacked by a piece of [by]. */
export function attacked(board: readonly number[], square: number, by: Color): boolean {
  const r = row(square)
  const c = col(square)
  // Pawns of [by] attack forwards: White's up the board (towards row 0).
  for (const dc of [-1, 1]) {
    const from = at(r + by, c + dc)
    if (from >= 0 && board[from] === by * PAWN) return true
  }
  for (const [dr, dc] of KNIGHT_STEPS) {
    const from = at(r + dr, c + dc)
    if (from >= 0 && board[from] === by * KNIGHT) return true
  }
  for (const [dr, dc] of KING_STEPS) {
    const from = at(r + dr, c + dc)
    if (from >= 0 && board[from] === by * KING) return true
  }
  for (const [steps, pieces] of [[DIAGONALS, [BISHOP, QUEEN]], [LINES, [ROOK, QUEEN]]] as const) {
    for (const [dr, dc] of steps) {
      for (let n = 1; ; n++) {
        const from = at(r + dr * n, c + dc * n)
        if (from < 0) break
        const piece = board[from]!
        if (!piece) continue
        if (Math.sign(piece) === by && (pieces as readonly number[]).includes(Math.abs(piece))) return true
        break
      }
    }
  }
  return false
}

export const kingOf = (board: readonly number[], color: Color) => board.indexOf(color * KING)
export const inCheck = (position: Position, color: Color = position.turn) => attacked(position.board, kingOf(position.board, color), -color as Color)

/** The moves of the side to move, without regard to its own king. */
function pseudoMoves(position: Position): Move[] {
  const { board, turn } = position
  const moves: Move[] = []
  for (let from = 0; from < 64; from++) {
    const piece = board[from]!
    if (Math.sign(piece) !== turn) continue
    const kind = Math.abs(piece)
    const r = row(from)
    const c = col(from)
    const add = (to: number) => {
      if (kind === PAWN && (row(to) === 0 || row(to) === 7)) for (const promotion of [QUEEN, ROOK, BISHOP, KNIGHT]) moves.push({ from, to, promotion })
      else moves.push({ from, to })
    }
    if (kind === PAWN) {
      const ahead = at(r - turn, c)
      if (ahead >= 0 && !board[ahead]) {
        add(ahead)
        const home = turn === 1 ? 6 : 1
        const two = at(r - 2 * turn, c)
        if (r === home && !board[two]) add(two)
      }
      for (const dc of [-1, 1]) {
        const to = at(r - turn, c + dc)
        if (to < 0) continue
        if (Math.sign(board[to]!) === -turn || to === position.passant) add(to)
      }
    } else if (kind === KNIGHT || kind === KING) {
      for (const [dr, dc] of kind === KNIGHT ? KNIGHT_STEPS : KING_STEPS) {
        const to = at(r + dr, c + dc)
        if (to >= 0 && Math.sign(board[to]!) !== turn) add(to)
      }
      if (kind === KING) {
        const [kingSide, queenSide] = turn === 1 ? [position.castling[0], position.castling[1]] : [position.castling[2], position.castling[3]]
        const home = turn === 1 ? 60 : 4
        const rival = -turn as Color
        if (from === home && !attacked(board, home, rival)) {
          if (kingSide && !board[home + 1] && !board[home + 2] && board[home + 3] === turn * ROOK && !attacked(board, home + 1, rival)) add(home + 2)
          if (queenSide && !board[home - 1] && !board[home - 2] && !board[home - 3] && board[home - 4] === turn * ROOK && !attacked(board, home - 1, rival)) add(home - 2)
        }
      }
    } else {
      const steps = kind === BISHOP ? DIAGONALS : kind === ROOK ? LINES : [...DIAGONALS, ...LINES]
      for (const [dr, dc] of steps) {
        for (let n = 1; ; n++) {
          const to = at(r + dr * n, c + dc * n)
          if (to < 0) break
          if (Math.sign(board[to]!) === turn) break
          add(to)
          if (board[to]) break
        }
      }
    }
  }
  return moves
}

/** The position after [move], which must be one of [legalMoves]. */
export function play(position: Position, move: Move): Position {
  const board = [...position.board]
  const piece = board[move.from]!
  const kind = Math.abs(piece)
  const turn = position.turn
  const captured = board[move.to]!
  board[move.to] = move.promotion ? turn * move.promotion : piece
  board[move.from] = 0
  if (kind === PAWN && move.to === position.passant) board[move.to + 8 * turn] = 0
  if (kind === KING && Math.abs(move.to - move.from) === 2) {
    const kingSide = move.to > move.from
    board[kingSide ? move.to - 1 : move.to + 1] = board[kingSide ? move.to + 1 : move.to - 2]!
    board[kingSide ? move.to + 1 : move.to - 2] = 0
  }
  const castling = [...position.castling] as Position['castling']
  for (const square of [move.from, move.to]) {
    if (square === 60) castling[0] = castling[1] = false
    if (square === 4) castling[2] = castling[3] = false
    if (square === 63) castling[0] = false
    if (square === 56) castling[1] = false
    if (square === 7) castling[2] = false
    if (square === 0) castling[3] = false
  }
  return {
    board,
    turn: -turn as Color,
    castling,
    passant: kind === PAWN && Math.abs(move.to - move.from) === 16 ? (move.from + move.to) / 2 : -1,
    quiet: kind === PAWN || captured ? 0 : position.quiet + 1,
  }
}

export function legalMoves(position: Position): Move[] {
  return pseudoMoves(position).filter((move) => !inCheck(play(position, move), position.turn))
}

/** A position as it counts for repetition: pieces, side to move, castling and en passant. */
export const key = (position: Position) => `${position.board.join(',')}|${position.turn}|${position.castling.join('')}|${position.passant}`

export type Ending = { kind: 'mate'; winner: Color } | { kind: 'stalemate' | 'material' | 'fifty' | 'repetition' }

/** Too little left to mate: kings alone, or with one knight or bishop. */
function tooLittle(board: readonly number[]): boolean {
  const rest = board.filter((piece) => piece && Math.abs(piece) !== KING)
  return rest.length === 0 || (rest.length === 1 && [KNIGHT, BISHOP].includes(Math.abs(rest[0]!)))
}

/** How the game has ended at [position], [seen] counting the positions so far by [key]; undefined while it goes on. */
export function ending(position: Position, seen: ReadonlyMap<string, number>): Ending | undefined {
  if (!legalMoves(position).length) return inCheck(position) ? { kind: 'mate', winner: -position.turn as Color } : { kind: 'stalemate' }
  if (tooLittle(position.board)) return { kind: 'material' }
  if (position.quiet >= 100) return { kind: 'fifty' }
  if ((seen.get(key(position)) ?? 0) >= 3) return { kind: 'repetition' }
  return undefined
}

/** A move in long algebraic notation, e.g. e2e4 or e7e8q. */
export function notation(move: Move): string {
  const name = (square: number) => 'abcdefgh'[col(square)]! + (8 - row(square))
  return name(move.from) + name(move.to) + (move.promotion ? ' pnbrqk'[move.promotion] : '')
}

/** A position from Forsyth–Edwards notation, e.g. for tests and puzzles. */
export function fromFen(fen: string): Position {
  const [placement, turn, castling, passant, quiet] = fen.split(' ')
  const board: number[] = []
  for (const char of placement!.replace(/\//g, '')) {
    if (/\d/.test(char)) board.push(...new Array<number>(Number(char)).fill(0))
    else board.push(('pnbrqk'.indexOf(char.toLowerCase()) + 1) * (char === char.toUpperCase() ? 1 : -1))
  }
  const square = passant && passant !== '-' ? (8 - Number(passant[1])) * 8 + 'abcdefgh'.indexOf(passant[0]!) : -1
  return {
    board,
    turn: turn === 'b' ? -1 : 1,
    castling: ['K', 'Q', 'k', 'q'].map((side) => castling!.includes(side)) as Position['castling'],
    passant: square,
    quiet: Number(quiet ?? 0),
  }
}
