import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Hex: a rhombus of hexagons. Yellow (1) joins the top and bottom edges, blue (2) the left and
 * right; each in turn places a stone on any empty cell. Stones never move or go, and the board can
 * never fill without one of them joined, so there are no draws. Cells are numbered row by row;
 * cell r·n+c has neighbours left and right, and two above and two below, leaning to the right.
 */
export type Board = { size: number; cells: number[] }

export const sizeFor = (level: Level) => (level === 'easy' ? 7 : level === 'medium' ? 9 : 11)
export const empty = (size: number): Board => ({ size, cells: new Array<number>(size * size).fill(0) })
export const rival = (player: number) => (player === 1 ? 2 : 1)

const neighbourCache = new Map<number, number[][]>()
export function neighbours(size: number): number[][] {
  let cached = neighbourCache.get(size)
  if (!cached) {
    cached = []
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++) {
        const list: number[] = []
        for (const [dr, dc] of [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0]] as const) {
          const rr = r + dr
          const cc = c + dc
          if (rr >= 0 && rr < size && cc >= 0 && cc < size) list.push(rr * size + cc)
        }
        cached.push(list)
      }
    neighbourCache.set(size, cached)
  }
  return cached
}

/** Whether [cell] touches [player]'s first edge (top, or left), or the second (bottom, or right). */
function onEdge(size: number, player: number, cell: number, second: boolean): boolean {
  const r = Math.floor(cell / size)
  const c = cell % size
  return player === 1 ? r === (second ? size - 1 : 0) : c === (second ? size - 1 : 0)
}

export function play(board: Board, player: number, cell: number): Board {
  const cells = [...board.cells]
  cells[cell] = player
  return { size: board.size, cells }
}

/** The chain of [player]'s stones joining their edges, if there is one. */
export function winningPath(board: Board, player: number): number[] | undefined {
  const { size, cells } = board
  const near = neighbours(size)
  const from = new Map<number, number>()
  const queue: number[] = []
  for (let cell = 0; cell < cells.length; cell++)
    if (cells[cell] === player && onEdge(size, player, cell, false)) {
      from.set(cell, -1)
      queue.push(cell)
    }
  while (queue.length) {
    const cell = queue.shift()!
    if (onEdge(size, player, cell, true)) {
      const path = [cell]
      let at = from.get(cell)!
      while (at !== -1) {
        path.push(at)
        at = from.get(at)!
      }
      return path
    }
    for (const next of near[cell]!)
      if (cells[next] === player && !from.has(next)) {
        from.set(next, cell)
        queue.push(next)
      }
  }
  return undefined
}

export function winner(board: Board): number {
  return winningPath(board, 1) ? 1 : winningPath(board, 2) ? 2 : 0
}

/**
 * The two-distance from one of [player]'s edges to every cell: through their own stones for
 * nothing, onto an empty cell one more than its second-nearest neighbour. Taking the second, not
 * the nearest, counts how hard a way is to cut: the other can always block the best one.
 */
function twoDistance(board: Board, player: number, second: boolean): number[] {
  const { size, cells } = board
  const near = neighbours(size)
  const distance = new Array<number>(cells.length).fill(Infinity)
  let changed = true
  for (let round = 0; changed && round < cells.length; round++) {
    changed = false
    for (let cell = 0; cell < cells.length; cell++) {
      if (cells[cell] === rival(player)) continue
      let best = Infinity
      let next = Infinity
      if (onEdge(size, player, cell, second)) best = next = 0
      for (const other of near[cell]!) {
        const value = distance[other]!
        if (value < best) {
          next = best
          best = value
        } else if (value < next) next = value
      }
      const value = cells[cell] === player ? best : next + 1
      if (value < distance[cell]!) {
        distance[cell] = value
        changed = true
      }
    }
  }
  return distance
}

/** How far [player] is from joining their edges: the fewest more stones a way still needs, by two-distance. */
export function potential(board: Board, player: number): number {
  const a = twoDistance(board, player, false)
  const b = twoDistance(board, player, true)
  let best = Infinity
  for (let cell = 0; cell < board.cells.length; cell++) {
    if (board.cells[cell] === rival(player)) continue
    const total = a[cell]! + b[cell]! - (board.cells[cell] === player ? 0 : 1)
    if (total < best) best = total
  }
  return best
}

/** How good [board] is for [player]: the other's way longer than one's own. */
function evaluate(board: Board, player: number): number {
  if (winningPath(board, player)) return 1000
  if (winningPath(board, rival(player))) return -1000
  const mine = potential(board, player)
  const theirs = potential(board, rival(player))
  return (Number.isFinite(theirs) ? theirs : 99) - (Number.isFinite(mine) ? mine : 99)
}

const free = (board: Board) => board.cells.flatMap((value, cell) => (value ? [] : [cell]))

/** Cells ranked best first for [player], each by the board after it, a little towards the middle when equal. */
function ranked(board: Board, player: number, random: Random): { cell: number; value: number }[] {
  const middle = (board.size - 1) / 2
  return random
    .shuffle(free(board))
    .map((cell) => {
      const r = Math.floor(cell / board.size)
      const c = cell % board.size
      const centre = -(Math.abs(r - middle) + Math.abs(c - middle) + Math.abs(r + c - 2 * middle)) / 100
      return { cell, value: evaluate(play(board, player, cell), player) + centre }
    })
    .sort((a, b) => b.value - a.value)
}

/** The computer's stone: on easy often near at random, on medium the best by two-distance, on hard the best two moves deep. */
export function computerMove(board: Board, player: number, level: Level, random: Random): number {
  const cells = free(board)
  if (cells.length === board.cells.length) {
    // The first stone: near the middle.
    const middle = Math.floor(board.size / 2)
    return middle * board.size + middle - (level === 'hard' ? 0 : random.int(2))
  }
  if (level === 'easy' && random.next() < 0.45) {
    const near = neighbours(board.size)
    const touching = cells.filter((cell) => near[cell]!.some((other) => board.cells[other]))
    return random.pick(touching.length ? touching : cells)
  }
  const first = ranked(board, player, random)
  if (level !== 'hard' || first[0]!.value >= 1000) return first[0]!.cell
  let best = -Infinity
  let choice = first[0]!.cell
  for (const { cell } of first.slice(0, 10)) {
    const after = play(board, player, cell)
    if (winningPath(after, player)) return cell
    // The other's best answers to it, and how they leave it.
    let worst = Infinity
    for (const reply of ranked(after, rival(player), random).slice(0, 8)) {
      worst = Math.min(worst, evaluate(play(after, rival(player), reply.cell), player))
      if (worst <= best) break
    }
    if (worst > best) {
      best = worst
      choice = cell
    }
  }
  return choice
}
