import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Hedge Run: a 9 × 9 field, a pawn each in the middle of the near row, ten hedges each. On a turn,
 * either step the pawn one cell straight (over the other pawn if it stands in the way, or beside it
 * when a hedge or the edge is behind it), or plant a hedge two cells long in the grooves between
 * cells. Hedges never cross or overlap, and never shut anyone off from their goal. First to reach
 * the far row wins. Cells are r·9+c; a hedge sits at the corner (r, c) of 8 × 8, below and right of
 * cell (r, c): lying ('h') it blocks between rows r and r+1, standing ('v') between columns c and c+1.
 */
export const N = 9
export const HEDGES = 10

export type Hedge = { r: number; c: number; dir: 'h' | 'v' }
export type Position = { pawns: [number, number]; hedges: Hedge[]; left: [number, number]; turn: 0 | 1 }
export type Move = { kind: 'step'; to: number } | { kind: 'hedge'; hedge: Hedge }

export const start = (): Position => ({ pawns: [8 * N + 4, 4], hedges: [], left: [HEDGES, HEDGES], turn: 0 })
/** Player 0 (yellow) goes for row 0, player 1 (blue) for row 8. */
export const goalRow = (player: 0 | 1) => (player === 0 ? 0 : N - 1)

/** The hedges as two grids of 8 × 8 for quick lookups. */
type Grid = { h: Uint8Array; v: Uint8Array }
function grid(hedges: readonly Hedge[]): Grid {
  const h = new Uint8Array(64)
  const v = new Uint8Array(64)
  for (const hedge of hedges) (hedge.dir === 'h' ? h : v)[hedge.r * 8 + hedge.c] = 1
  return { h, v }
}
const H = (g: Grid, r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8 && g.h[r * 8 + c] === 1
const V = (g: Grid, r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8 && g.v[r * 8 + c] === 1

/** Whether a hedge stands between neighbouring cells [a] and [b] (or [b] is off the field). */
function blocked(g: Grid, a: number, dr: number, dc: number): boolean {
  const r = Math.floor(a / N)
  const c = a % N
  const rr = r + dr
  const cc = c + dc
  if (rr < 0 || rr >= N || cc < 0 || cc >= N) return true
  if (dr === 1) return H(g, r, c) || H(g, r, c - 1)
  if (dr === -1) return H(g, r - 1, c) || H(g, r - 1, c - 1)
  if (dc === 1) return V(g, r, c) || V(g, r - 1, c)
  return V(g, r, c - 1) || V(g, r - 1, c - 1)
}

const STEPS = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const

/** The fewest steps from [from] to row [goal], ignoring pawns; Infinity when shut off. */
function distance(g: Grid, from: number, goal: number): number {
  const seen = new Int16Array(N * N).fill(-1)
  seen[from] = 0
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]!
    if (Math.floor(at / N) === goal) return seen[at]!
    for (const [dr, dc] of STEPS) {
      if (blocked(g, at, dr, dc)) continue
      const next = at + dr * N + dc
      if (seen[next]! >= 0) continue
      seen[next] = seen[at]! + 1
      queue.push(next)
    }
  }
  return Infinity
}

/** A shortest way from [from] to row [goal], as the cells along it. */
function shortestPath(g: Grid, from: number, goal: number): number[] {
  const back = new Int16Array(N * N).fill(-2)
  back[from] = -1
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]!
    if (Math.floor(at / N) === goal) {
      const path = [at]
      let step = back[at]!
      while (step >= 0) {
        path.unshift(step)
        step = back[step]!
      }
      return path
    }
    for (const [dr, dc] of STEPS) {
      if (blocked(g, at, dr, dc)) continue
      const next = at + dr * N + dc
      if (back[next] !== -2) continue
      back[next] = at
      queue.push(next)
    }
  }
  return [from]
}

export const pathLength = (position: Position, player: 0 | 1) => distance(grid(position.hedges), position.pawns[player], goalRow(player))

/** Where the pawn of the side to move may step. */
export function steps(position: Position): number[] {
  const g = grid(position.hedges)
  const me = position.pawns[position.turn]
  const other = position.pawns[1 - position.turn]!
  const to: number[] = []
  for (const [dr, dc] of STEPS) {
    if (blocked(g, me, dr, dc)) continue
    const next = me + dr * N + dc
    if (next !== other) {
      to.push(next)
      continue
    }
    // The other pawn: over it, or (a hedge or the edge behind it) beside it.
    if (!blocked(g, next, dr, dc)) to.push(next + dr * N + dc)
    else
      for (const [sr, sc] of dr ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
        if (!blocked(g, next, sr!, sc!)) to.push(next + sr! * N + sc!)
      }
  }
  return to
}

/** Whether [hedge] may be planted: on the field, clear of others, and leaving both a way. */
export function canPlant(position: Position, hedge: Hedge): boolean {
  if (position.left[position.turn] <= 0) return false
  const { r, c, dir } = hedge
  if (r < 0 || r > 7 || c < 0 || c > 7) return false
  const g = grid(position.hedges)
  if (H(g, r, c) || V(g, r, c)) return false
  if (dir === 'h' && (H(g, r, c - 1) || H(g, r, c + 1))) return false
  if (dir === 'v' && (V(g, r - 1, c) || V(g, r + 1, c))) return false
  const after = grid([...position.hedges, hedge])
  return distance(after, position.pawns[0], goalRow(0)) < Infinity && distance(after, position.pawns[1], goalRow(1)) < Infinity
}

export function play(position: Position, move: Move): Position {
  const next: Position = { pawns: [...position.pawns], hedges: position.hedges, left: [...position.left], turn: (1 - position.turn) as 0 | 1 }
  if (move.kind === 'step') next.pawns[position.turn] = move.to
  else {
    next.hedges = [...position.hedges, move.hedge]
    next.left[position.turn]--
  }
  return next
}

export const winner = (position: Position): 0 | 1 | undefined =>
  Math.floor(position.pawns[0] / N) === goalRow(0) ? 0 : Math.floor(position.pawns[1] / N) === goalRow(1) ? 1 : undefined

/** For [player]: how much shorter its way is than the other's, a hedge in hand worth a little. */
function evaluate(position: Position, player: 0 | 1): number {
  const won = winner(position)
  if (won !== undefined) return won === player ? 1000 : -1000
  const g = grid(position.hedges)
  const mine = distance(g, position.pawns[player], goalRow(player))
  const theirs = distance(g, position.pawns[1 - player]!, goalRow((1 - player) as 0 | 1))
  // Whoever moves next is half a step ahead.
  const tempo = position.turn === player ? 0.5 : -0.5
  return theirs - mine + tempo + (position.left[player] - position.left[1 - player]!) * 0.15
}

/** The hedges worth thinking about: those that cut the other's shortest way, near where it runs. */
function hedgeCandidates(position: Position, against: 0 | 1): Hedge[] {
  const g = grid(position.hedges)
  const path = shortestPath(g, position.pawns[against], goalRow(against))
  const found = new Map<string, Hedge>()
  for (let i = 0; i + 1 < path.length && i < 4; i++) {
    const a = path[i]!
    const b = path[i + 1]!
    const r = Math.floor(Math.min(a, b) / N)
    const c = Math.min(a, b) % N
    const options: Hedge[] =
      Math.abs(a - b) === N
        ? [{ r, c, dir: 'h' }, { r, c: c - 1, dir: 'h' }]
        : [{ r, c, dir: 'v' }, { r: r - 1, c, dir: 'v' }]
    for (const hedge of options) if (canPlant(position, hedge)) found.set(`${hedge.r},${hedge.c},${hedge.dir}`, hedge)
  }
  return [...found.values()]
}

export function movesFor(position: Position, wide = false): Move[] {
  const moves: Move[] = steps(position).map(to => ({ kind: 'step', to }))
  if (position.left[position.turn] > 0) {
    const hedges = wide ? allHedges(position) : hedgeCandidates(position, (1 - position.turn) as 0 | 1)
    for (const hedge of hedges) moves.push({ kind: 'hedge', hedge })
  }
  return moves
}

function allHedges(position: Position): Hedge[] {
  const hedges: Hedge[] = []
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) for (const dir of ['h', 'v'] as const) if (canPlant(position, { r, c, dir })) hedges.push({ r, c, dir })
  return hedges
}

function search(position: Position, player: 0 | 1, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || winner(position) !== undefined) return evaluate(position, player)
  const maximizing = position.turn === player
  let best = maximizing ? -Infinity : Infinity
  for (const move of movesFor(position)) {
    const value = search(play(position, move), player, depth - 1, alpha, beta)
    if (maximizing) {
      best = Math.max(best, value)
      alpha = Math.max(alpha, value)
    } else {
      best = Math.min(best, value)
      beta = Math.min(beta, value)
    }
    if (alpha >= beta) break
  }
  return best
}

/** The computer's move: on easy mostly along its way, a hedge now and then; on medium two moves deep; on hard three. */
export function computerMove(position: Position, level: Level, random: Random): Move {
  const player = position.turn
  if (level === 'easy') {
    const path = shortestPath(grid(position.hedges), position.pawns[player], goalRow(player))
    const hedges = hedgeCandidates(position, (1 - player) as 0 | 1)
    if (hedges.length && position.left[player] > 0 && random.next() < 0.25) return { kind: 'hedge', hedge: random.pick(hedges) }
    const allowed = steps(position)
    const along = allowed.find(to => to === path[1])
    return { kind: 'step', to: along ?? random.pick(allowed) }
  }
  const depth = level === 'medium' ? 2 : 3
  let best = -Infinity
  let choices: Move[] = []
  for (const move of random.shuffle(movesFor(position))) {
    const value = search(play(position, move), player, depth - 1, -Infinity, Infinity)
    if (value > best + 1e-9) {
      best = value
      choices = [move]
    } else if (Math.abs(value - best) < 1e-9) choices.push(move)
  }
  // Equal: step rather than spend a hedge.
  const step = choices.find(move => move.kind === 'step')
  return step ?? random.pick(choices)
}
