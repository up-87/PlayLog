import { CodeReader, CodeWriter } from '../codes'
import type { Level } from '../registry'

/**
 * Bug Swarm: waves of bugs march to and fro and down, dropping bombs; the byte below shoots them,
 * one shot at a time, behind firewalls the bombs and shots wear away. Pixels of a 160 × 200 screen.
 */
export const SCREEN = { width: 160, height: 200 }
export const BUG = { width: 9, height: 7, across: 14, down: 11 }
export const PLAYER = { y: 184, width: 9, height: 8 }
export const WALL = { y: 160, cell: 2, cols: 10, rows: 4 }
export const LIVES = 3
/** Where a bug lands: on the byte's line the swarm has won. */
export const LANDING = PLAYER.y - 2

export const RULES: Record<Level, { rows: number; waves: number; beat: number; bombs: number; bombSpeed: number }> = {
  easy: { rows: 3, waves: 2, beat: 0.7, bombs: 0.5, bombSpeed: 55 },
  medium: { rows: 4, waves: 3, beat: 0.55, bombs: 0.9, bombSpeed: 70 },
  hard: { rows: 5, waves: 4, beat: 0.45, bombs: 1.3, bombSpeed: 85 },
}

export type Bug = { x: number; y: number; kind: number; alive: boolean }

/** A swarm of one's own: its rows of eight, a bit for each bug, and how many waves of it come. */
export type Pattern = { rows: number[]; waves: number }
export const MAX_ROWS = 5
export const MAX_WAVES = 4

/** The swarm a level sends: every place of its rows taken. */
export const levelPattern = (level: Level): Pattern => ({ rows: new Array<number>(RULES[level].rows).fill(0xff), waves: RULES[level].waves })

export function patternCode(pattern: Pattern): string {
  const writer = new CodeWriter()
  writer.write(pattern.rows.length - 1, MAX_ROWS)
  writer.write(pattern.waves - 1, MAX_WAVES)
  for (const row of pattern.rows) for (let col = 0; col < 8; col++) writer.write(row & (0x80 >> col) ? 1 : 0, 2)
  return writer.code()
}

/** The swarm of a code from the editor, or undefined for any other seed. */
export function patternOf(seed: string): Pattern | undefined {
  const reader = CodeReader.of(seed)
  if (!reader) return undefined
  const count = reader.read(MAX_ROWS) + 1
  const waves = reader.read(MAX_WAVES) + 1
  const rows = [...Array(count)].map(() => {
    let row = 0
    for (let col = 0; col < 8; col++) if (reader.read(2)) row |= 0x80 >> col
    return row
  })
  return reader.done && rows.some(Boolean) ? { rows, waves } : undefined
}

/** A wave: eight columns of bugs where the pattern has them, each wave starting a little lower. Kind 0 is the top row's, worth most. */
export function formation(level: Level, wave: number, pattern: Pattern = levelPattern(level)): Bug[] {
  const bugs: Bug[] = []
  for (let row = 0; row < pattern.rows.length; row++) {
    for (let col = 0; col < 8; col++) {
      if (!(pattern.rows[row]! & (0x80 >> col))) continue
      bugs.push({ x: 18 + col * BUG.across, y: 22 + wave * 6 + row * BUG.down, kind: row === 0 ? 0 : row < 3 ? 1 : 2, alive: true })
    }
  }
  return bugs
}

export const worth = (bug: Bug) => [30, 20, 10][bug.kind]!

/**
 * One beat of the march: all bugs a step to the side, or, where the next step would leave the
 * screen, a row down and the other way. Returns the direction for the next beat.
 */
export function march(bugs: Bug[], direction: 1 | -1): 1 | -1 {
  const alive = bugs.filter((bug) => bug.alive)
  const step = 2 * direction
  const outside = alive.some((bug) => bug.x + step < 3 || bug.x + BUG.width + step > SCREEN.width - 3)
  for (const bug of alive) {
    if (outside) bug.y += 4
    else bug.x += step
  }
  return outside ? (-direction as 1 | -1) : direction
}

/** How long a beat lasts: shorter as the swarm thins. */
export function beat(level: Level, alive: number, total: number): number {
  return Math.max(0.05, RULES[level].beat * (0.15 + 0.85 * (alive / total)))
}

export const overlaps = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by

/** The firewalls: three, each a grid of cells that a hit wears away one at a time. */
export function firewalls(): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = []
  for (const left of [22, 71, 120]) {
    for (let row = 0; row < WALL.rows; row++) {
      for (let col = 0; col < WALL.cols; col++) {
        // The bottom middle is open, as an arch.
        if (row === WALL.rows - 1 && col >= 3 && col <= 6) continue
        if (row === 0 && (col === 0 || col === WALL.cols - 1)) continue
        cells.push({ x: left + col * WALL.cell, y: WALL.y + row * WALL.cell })
      }
    }
  }
  return cells
}
