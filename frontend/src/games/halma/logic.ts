import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Star Halma: a six-pointed star of 121 holes, each point a home of ten pieces. Everyone races
 * their pieces into the point straight across. A piece steps to an empty hole next to it, or jumps
 * over one piece (anyone's) next to it onto the empty hole behind, and may go on jumping as far as
 * it can; pieces are never taken. Holes are kept in axial hex coordinates (q, r), s = −q − r.
 */
export type Hole = { q: number; r: number }
/** The six points, clockwise from the top: top, upper right, lower right, bottom, lower left, upper left. */
export const ARMS = 6

/** Which point [hole] lies in, or −1 for the middle. */
export function armOf({ q, r }: Hole): number {
  const s = -q - r
  if (r < -4) return 0
  if (q > 4) return 1
  if (s < -4) return 2
  if (r > 4) return 3
  if (q < -4) return 4
  if (s > 4) return 5
  return -1
}

export const HOLES: readonly Hole[] = (() => {
  const holes: Hole[] = []
  for (let r = -8; r <= 8; r++)
    for (let q = -8; q <= 8; q++) {
      const s = -q - r
      if (s < -8 || s > 8) continue
      const up = q <= 4 && r <= 4 && s <= 4
      const down = q >= -4 && r >= -4 && s >= -4
      if (up || down) holes.push({ q, r })
    }
  return holes
})()

const indexOf = new Map(HOLES.map((hole, i) => [`${hole.q},${hole.r}`, i]))
export const holeAt = (q: number, r: number) => indexOf.get(`${q},${r}`)
const DIRECTIONS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const
/** For each hole, per direction: the hole next to it and the one beyond, if on the board. */
const STEPS: readonly (readonly { next?: number; beyond?: number }[])[] = HOLES.map(({ q, r }) =>
  DIRECTIONS.map(([dq, dr]) => ({ next: holeAt(q + dq, r + dr), beyond: holeAt(q + 2 * dq, r + 2 * dr) })),
)
export const ARM_HOLES: readonly number[][] = Array.from({ length: ARMS }, (_, arm) => HOLES.flatMap((hole, i) => (armOf(hole) === arm ? [i] : [])))
/** The tip of each point, the hole farthest out. */
const TIPS = [holeAt(4, -8)!, holeAt(8, -4)!, holeAt(4, 4)!, holeAt(-4, 8)!, holeAt(-8, 4)!, holeAt(-4, -4)!]
export const opposite = (arm: number) => (arm + 3) % ARMS

const distance = (a: number, b: number) => {
  const x = HOLES[a]!
  const y = HOLES[b]!
  return (Math.abs(x.q - y.q) + Math.abs(x.r - y.r) + Math.abs(x.q + x.r - y.q - y.r)) / 2
}

/** The points each seat starts in, by how many play: across from each other where they can be. */
export const SEATS: Record<number, number[]> = { 2: [3, 0], 3: [3, 5, 1], 4: [2, 3, 5, 0], 6: [3, 4, 5, 0, 1, 2] }

export type Position = { board: number[]; arms: number[]; turn: number }

/** The board with every seat's ten pieces in its point; board[hole] is a seat + 1, or 0. */
export function start(players: number): Position {
  const arms = SEATS[players]!
  const board = new Array<number>(HOLES.length).fill(0)
  arms.forEach((arm, seat) => ARM_HOLES[arm]!.forEach(hole => (board[hole] = seat + 1)))
  return { board, arms, turn: 0 }
}

export type Move = { from: number; to: number; path: number[] }

/** Where the piece at [from] can go: a step, or a chain of jumps (each place reached once, by its shortest chain). */
export function movesFrom(board: readonly number[], from: number): Move[] {
  const moves: Move[] = []
  for (const { next } of STEPS[from]!) if (next !== undefined && !board[next]) moves.push({ from, to: next, path: [next] })
  const reached = new Map<number, number[]>([[from, []]])
  const queue = [from]
  while (queue.length) {
    const at = queue.shift()!
    for (const { next, beyond } of STEPS[at]!) {
      if (next === undefined || beyond === undefined || !board[next] || (board[beyond] && beyond !== from) || reached.has(beyond)) continue
      const path = [...reached.get(at)!, beyond]
      reached.set(beyond, path)
      queue.push(beyond)
      moves.push({ from, to: beyond, path })
    }
  }
  return moves
}

export function movesOf(position: Position, seat = position.turn): Move[] {
  return position.board.flatMap((value, hole) => (value === seat + 1 ? movesFrom(position.board, hole) : []))
}

export function play(position: Position, move: Move): Position {
  const board = [...position.board]
  board[move.to] = board[move.from]!
  board[move.from] = 0
  return { board, arms: position.arms, turn: (position.turn + 1) % position.arms.length }
}

/**
 * Whether [seat] is home: all its pieces in the point across, or that point full with at least
 * one of them (so pieces left there by another can't block a win forever).
 */
export function isHome(position: Position, seat: number): boolean {
  const target = ARM_HOLES[opposite(position.arms[seat]!)]!
  const full = target.every(hole => position.board[hole])
  return full && target.some(hole => position.board[hole] === seat + 1)
}

/** How far [seat] still has to go: each piece's distance to the far tip, the stragglers weighing more. */
export function remaining(board: readonly number[], arms: readonly number[], seat: number): number {
  const tip = TIPS[opposite(arms[seat]!)]!
  let total = 0
  for (let hole = 0; hole < board.length; hole++) if (board[hole] === seat + 1) total += distance(hole, tip)
  return total
}

function worth(board: readonly number[], arms: readonly number[], seat: number, level: Level): number {
  const tip = TIPS[opposite(arms[seat]!)]!
  let total = 0
  let farthest = 0
  for (let hole = 0; hole < board.length; hole++) {
    if (board[hole] !== seat + 1) continue
    const d = distance(hole, tip)
    total += d
    if (d > farthest) farthest = d
  }
  return -total - (level === 'easy' ? 0 : farthest * 0.6)
}

/** The computer's move for the seat to move: on easy the farthest single hop, often at random; on medium the best by how far all its pieces have to go; on hard also its best next move after. */
export function computerMove(position: Position, level: Level, random: Random): Move {
  const seat = position.turn
  const moves = random.shuffle(movesOf(position))
  if (level === 'easy' && random.next() < 0.3) return random.pick(moves)
  let best = -Infinity
  let choice = moves[0]!
  for (const move of moves) {
    const after = play(position, move)
    let value = worth(after.board, after.arms, seat, level)
    if (level === 'hard') {
      let next = -Infinity
      for (const follow of movesOf(after, seat)) next = Math.max(next, worth(play(after, follow).board, after.arms, seat, level))
      value = value * 0.4 + next * 0.6
    }
    if (isHome(after, seat)) value += 1000
    if (value > best) {
      best = value
      choice = move
    }
  }
  return choice
}
