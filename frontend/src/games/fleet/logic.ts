import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Sea Battle: each side hides a fleet on a 10 × 10 sea and shoots at the other's, a shot a turn.
 * Ships lie across or down and never touch, not even at a corner; so once one is sunk, the water
 * round it is known, and marked.
 */
export const SIZE = 10
export const FLEET = [5, 4, 3, 3, 2] as const

export type Ship = { size: number; row: number; col: number; across: boolean }
/** What a side knows of a cell of the other's sea: not shot yet, water, a hit, a ship sunk there. */
export type Mark = 'unknown' | 'miss' | 'hit' | 'sunk'

export function shipCells(ship: Ship): number[] {
  return [...Array(ship.size).keys()].map((step) => ship.across ? ship.row * SIZE + ship.col + step : (ship.row + step) * SIZE + ship.col)
}

/** The cells round [cells], the cells themselves left out. */
export function around(cells: readonly number[]): number[] {
  const near = new Set<number>()
  for (const cell of cells) {
    const row = Math.floor(cell / SIZE)
    const col = cell % SIZE
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const r = row + dr
        const c = col + dc
        if (r >= 0 && c >= 0 && r < SIZE && c < SIZE) near.add(r * SIZE + c)
      }
    }
  }
  for (const cell of cells) near.delete(cell)
  return [...near]
}

/** Whether [ship] lies within the sea, apart from all of [fleet] but the one at [except]. */
export function fits(fleet: readonly Ship[], ship: Ship, except = -1): boolean {
  const end = ship.across ? ship.col + ship.size : ship.row + ship.size
  if (ship.row < 0 || ship.col < 0 || end > SIZE || (ship.across ? ship.row : ship.col) >= SIZE) return false
  const taken = new Set(fleet.flatMap((other, index) => index === except ? [] : [...shipCells(other), ...around(shipCells(other))]))
  return shipCells(ship).every((cell) => !taken.has(cell))
}

/** A whole fleet at random places. */
export function randomFleet(random: Random): Ship[] {
  for (;;) {
    const fleet: Ship[] = []
    for (const size of FLEET) {
      for (let tries = 0; tries < 200; tries++) {
        const across = random.next() < 0.5
        const ship = { size, across, row: random.int(across ? SIZE : SIZE - size + 1), col: random.int(across ? SIZE - size + 1 : SIZE) }
        if (fits(fleet, ship)) {
          fleet.push(ship)
          break
        }
      }
    }
    if (fleet.length === FLEET.length) return fleet
  }
}

export const freshMarks = (): Mark[] => new Array<Mark>(SIZE * SIZE).fill('unknown')

/**
 * A shot at [cell] of [fleet]'s sea, [marks] what the shooter knew: the marks after it, and what
 * it did. Sinking a ship marks it sunk and the water round it.
 */
export function shoot(fleet: readonly Ship[], marks: readonly Mark[], cell: number): { marks: Mark[]; result: 'miss' | 'hit' | 'sunk'; ship?: Ship } {
  const next = [...marks]
  const ship = fleet.find((s) => shipCells(s).includes(cell))
  if (!ship) {
    next[cell] = 'miss'
    return { marks: next, result: 'miss' }
  }
  next[cell] = 'hit'
  const cells = shipCells(ship)
  if (!cells.every((c) => next[c] === 'hit' || next[c] === 'sunk')) return { marks: next, result: 'hit', ship }
  for (const c of cells) next[c] = 'sunk'
  for (const c of around(cells)) if (next[c] === 'unknown') next[c] = 'miss'
  return { marks: next, result: 'sunk', ship }
}

export const allSunk = (fleet: readonly Ship[], marks: readonly Mark[]) => fleet.every((ship) => shipCells(ship).every((cell) => marks[cell] === 'sunk'))

/** The ships of [fleet] not sunk yet, by their sizes: what the shooter may know. */
export function afloat(fleet: readonly Ship[], marks: readonly Mark[]): number[] {
  return fleet.filter((ship) => !shipCells(ship).every((cell) => marks[cell] === 'sunk')).map((ship) => ship.size)
}

const neighbours = (cell: number) => {
  const row = Math.floor(cell / SIZE)
  const col = cell % SIZE
  return [[row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]].filter(([r, c]) => r! >= 0 && c! >= 0 && r! < SIZE && c! < SIZE).map(([r, c]) => r! * SIZE + c!)
}

/** Where a ship hit but not sunk may go on: along its line once two hits show it, else beside the hit. */
function targets(marks: readonly Mark[]): number[] {
  const hits = marks.flatMap((mark, cell) => mark === 'hit' ? [cell] : [])
  if (!hits.length) return []
  const first = hits[0]!
  const line = hits.filter((cell) => Math.floor(cell / SIZE) === Math.floor(first / SIZE))
  const column = hits.filter((cell) => cell % SIZE === first % SIZE)
  const along = line.length > 1 ? line : column.length > 1 ? column : undefined
  const open = (cell: number) => marks[cell] === 'unknown'
  if (along) {
    const sorted = [...along].sort((a, b) => a - b)
    const step = line.length > 1 ? 1 : SIZE
    const ends = [sorted[0]! - step, sorted[sorted.length - 1]! + step].filter((cell) =>
      cell >= 0 && cell < SIZE * SIZE && (step === SIZE || Math.floor(cell / SIZE) === Math.floor(first / SIZE)))
    const free = ends.filter(open)
    if (free.length) return free
  }
  return neighbours(first).filter(open)
}

/** How many ways the ships still afloat could cover each cell, hits drawing them on: where the hard computer aims. */
export function density(marks: readonly Mark[], sizes: readonly number[]): number[] {
  const weight = new Array<number>(SIZE * SIZE).fill(0)
  for (const size of sizes) {
    for (const across of [true, false]) {
      for (let row = 0; row < (across ? SIZE : SIZE - size + 1); row++) {
        for (let col = 0; col < (across ? SIZE - size + 1 : SIZE); col++) {
          const cells = shipCells({ size, row, col, across })
          if (cells.some((cell) => marks[cell] === 'miss' || marks[cell] === 'sunk')) continue
          const hits = cells.filter((cell) => marks[cell] === 'hit').length
          for (const cell of cells) if (marks[cell] === 'unknown') weight[cell]! += hits ? 25 * hits : 1
        }
      }
    }
  }
  return weight
}

/** The computer's shot at a sea it knows [marks] of, [sizes] the ships still afloat there. */
export function computerShot(marks: readonly Mark[], sizes: readonly number[], level: Level, random: Random): number {
  const unknown = marks.flatMap((mark, cell) => mark === 'unknown' ? [cell] : [])
  if (level === 'hard') {
    const weight = density(marks, sizes)
    const best = Math.max(...unknown.map((cell) => weight[cell]!))
    return random.pick(unknown.filter((cell) => weight[cell] === best))
  }
  const follow = targets(marks)
  if (follow.length && (level === 'medium' || random.next() < 0.5)) return random.pick(follow)
  if (level === 'medium') {
    // A checkerboard: the smallest ship covers two cells, so every other cell will find each.
    const parity = unknown.filter((cell) => (Math.floor(cell / SIZE) + (cell % SIZE)) % 2 === 0)
    return random.pick(parity.length ? parity : unknown)
  }
  return random.pick(unknown)
}
