import type { Level } from '../registry'
import type { HoleSpec } from './course'

/**
 * Pixel Putt: mini golf seen from above. A hole is a board of [COLS] × [ROWS] tiles of [TILE]
 * pixels; the ball rolls on it with friction, bounces off walls and sliding blocks, is pushed by
 * slopes, slowed by sand, and sinks when it reaches the cup slowly enough. Positions are pixels,
 * speeds pixels a second.
 */
export const COLS = 20
export const ROWS = 14
export const TILE = 8
export const WIDTH = COLS * TILE
export const HEIGHT = ROWS * TILE
export const BALL_R = 1.6
const CUP_R = 2.8
/** Faster than this the ball lips out of the cup. */
const CUP_SPEED = 75
export const MAX_POWER = 170
/** A hole given up at this many strokes counts them. */
export const STROKE_LIMIT = 10
export const TILE_CHARS = ' #.SH~:<>^v=I'

export type Mover = { horizontal: boolean; /** The rail's first tile. */ x: number; y: number; run: number; length: number }
export type Board = { tiles: string[]; tee: { x: number; y: number }; cup: { x: number; y: number }; movers: Mover[]; par: number }

/** The board of [spec], filled out to the full size and centred, its rails turned into sliding blocks. */
export function parseHole(spec: HoleSpec): Board {
  const height = spec.rows.length
  const top = Math.max(0, Math.floor((ROWS - height) / 2))
  const width = Math.max(...spec.rows.map(row => row.trimEnd().length))
  const left = Math.max(0, Math.floor((COLS - width) / 2))
  const tiles: string[] = []
  for (let y = 0; y < ROWS; y++) {
    const source = spec.rows[y - top] ?? ''
    let row = ''
    for (let x = 0; x < COLS; x++) {
      const char = source[x - left] ?? ' '
      row += TILE_CHARS.includes(char) ? char : ' '
    }
    tiles.push(row)
  }
  let tee = { x: WIDTH / 2, y: HEIGHT / 2 }
  let cup = { x: WIDTH / 2, y: HEIGHT / 2 }
  tiles.forEach((row, y) => [...row].forEach((char, x) => {
    if (char === 'S') tee = { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE }
    if (char === 'H') cup = { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE }
  }))
  return { tiles, tee, cup, movers: findMovers(tiles), par: spec.par }
}

function findMovers(tiles: readonly string[]): Mover[] {
  const movers: Mover[] = []
  const lengthFor = (run: number) => (run >= 8 ? 3 : run >= 4 ? 2 : 1)
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (tiles[y]![x] === '=' && tiles[y]![x - 1] !== '=') {
        let run = 0
        while (tiles[y]![x + run] === '=') run++
        movers.push({ horizontal: true, x, y, run, length: lengthFor(run) })
      }
      if (tiles[y]![x] === 'I' && tiles[y - 1]?.[x] !== 'I') {
        let run = 0
        while (tiles[y + run]?.[x] === 'I') run++
        movers.push({ horizontal: false, x, y, run, length: lengthFor(run) })
      }
    }
  }
  return movers
}

export const tileAt = (board: Board, px: number, py: number) => board.tiles[Math.floor(py / TILE)]?.[Math.floor(px / TILE)] ?? ' '
const solid = (char: string) => char === '#' || char === ' '

/** How fast the blocks slide, in pixels a second. */
export const MOVER_SPEED: Record<Level, number> = { easy: 14, medium: 20, hard: 30 }

/** Where [mover] is at [time]: its box in pixels, and how fast it goes now. */
export function moverBox(mover: Mover, time: number, speed: number) {
  const travel = (mover.run - mover.length) * TILE
  let offset = 0
  let velocity = 0
  if (travel > 0) {
    const cycle = (2 * travel) / speed
    const phase = (time % cycle) / cycle
    offset = phase < 0.5 ? phase * 2 * travel : (1 - phase) * 2 * travel
    velocity = phase < 0.5 ? speed : -speed
  }
  const x = mover.x * TILE + (mover.horizontal ? offset : 0)
  const y = mover.y * TILE + (mover.horizontal ? 0 : offset)
  return { x, y, w: (mover.horizontal ? mover.length : 1) * TILE, h: (mover.horizontal ? 1 : mover.length) * TILE, vx: mover.horizontal ? velocity : 0, vy: mover.horizontal ? 0 : velocity }
}

export type Ball = { x: number; y: number; vx: number; vy: number; still: number }
export type Event = 'wall' | 'water' | 'sunk' | 'lip' | undefined

/** Pushes the ball out of the box [x, y, w, h] if it overlaps, bouncing it; [vx], [vy] the box's own motion. */
function collideBox(ball: Ball, x: number, y: number, w: number, h: number, vx = 0, vy = 0): boolean {
  const nearX = Math.max(x, Math.min(ball.x, x + w))
  const nearY = Math.max(y, Math.min(ball.y, y + h))
  let dx = ball.x - nearX
  let dy = ball.y - nearY
  let distance = Math.hypot(dx, dy)
  if (distance >= BALL_R) return false
  if (distance === 0) {
    // The centre is inside: out by the nearest side.
    const sides = [ball.x - x, x + w - ball.x, ball.y - y, y + h - ball.y]
    const least = sides.indexOf(Math.min(...sides))
    dx = least === 0 ? -1 : least === 1 ? 1 : 0
    dy = least === 2 ? -1 : least === 3 ? 1 : 0
    distance = 0
    ball.x = least === 0 ? x - BALL_R : least === 1 ? x + w + BALL_R : ball.x
    ball.y = least === 2 ? y - BALL_R : least === 3 ? y + h + BALL_R : ball.y
  } else {
    dx /= distance
    dy /= distance
    ball.x = nearX + dx * BALL_R
    ball.y = nearY + dy * BALL_R
  }
  const relative = (ball.vx - vx) * dx + (ball.vy - vy) * dy
  if (relative < 0) {
    ball.vx -= 1.75 * relative * dx
    ball.vy -= 1.75 * relative * dy
  }
  return true
}

const SLOPE: Record<string, [number, number]> = { '<': [-1, 0], '>': [1, 0], '^': [0, -1], 'v': [0, 1] }
const SLOPE_PUSH = 75

/** Moves the ball on by [dt] seconds at [time] since the hole began; what happened, if anything. */
export function roll(board: Board, ball: Ball, dt: number, time: number, moverSpeed: number): Event {
  let event: Event
  const steps = Math.max(1, Math.ceil((Math.hypot(ball.vx, ball.vy) * dt) / 0.6))
  const h = dt / steps
  for (let n = 0; n < steps; n++) {
    const ground = tileAt(board, ball.x, ball.y)
    const slope = SLOPE[ground]
    if (slope) {
      ball.vx += slope[0] * SLOPE_PUSH * h
      ball.vy += slope[1] * SLOPE_PUSH * h
    }
    // Friction: a share of the speed and a little more, much more in sand.
    const speed = Math.hypot(ball.vx, ball.vy)
    if (speed > 0) {
      const drag = ground === ':' ? 4.5 : 0.7
      const after = Math.max(0, speed * Math.exp(-drag * h) - (ground === ':' ? 40 : 14) * h)
      ball.vx *= after / speed
      ball.vy *= after / speed
    }
    ball.x += ball.vx * h
    ball.y += ball.vy * h
    const cx = Math.floor(ball.x / TILE)
    const cy = Math.floor(ball.y / TILE)
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        const char = board.tiles[y]?.[x] ?? ' '
        if (solid(char) && collideBox(ball, x * TILE, y * TILE, TILE, TILE)) event ??= 'wall'
      }
    }
    for (const mover of board.movers) {
      const box = moverBox(mover, time + n * h, moverSpeed)
      if (collideBox(ball, box.x, box.y, box.w, box.h, box.vx, box.vy)) event ??= 'wall'
    }
    // The cup: in if slow enough, else it rattles round the rim.
    const toCup = Math.hypot(ball.x - board.cup.x, ball.y - board.cup.y)
    if (toCup < CUP_R) {
      const now = Math.hypot(ball.vx, ball.vy)
      if (now < CUP_SPEED) {
        ball.x = board.cup.x
        ball.y = board.cup.y
        ball.vx = 0
        ball.vy = 0
        return 'sunk'
      }
      if (event !== 'lip') {
        // Pulled a little towards the cup and slowed.
        ball.vx = ball.vx * 0.8 + ((board.cup.x - ball.x) / CUP_R) * 12
        ball.vy = ball.vy * 0.8 + ((board.cup.y - ball.y) / CUP_R) * 12
        event = 'lip'
      }
    }
    if (tileAt(board, ball.x, ball.y) === '~') return 'water'
  }
  const moving = Math.hypot(ball.vx, ball.vy)
  ball.still = moving < 2.5 ? ball.still + dt : 0
  return event
}

/** Whether the ball has come to rest (on a slope it may creep against a wall a while). */
export const resting = (ball: Ball) => ball.still > 0.25

/** How far the aiming line reaches, in pixels at full power, by level. */
export const AIM_LENGTH: Record<Level, number> = { easy: 70, medium: 40, hard: 18 }

/** The holes a round plays at [level]: the front nine on easy, all 18 else. */
export const holesFor = (level: Level, total: number) => (level === 'easy' ? Math.min(9, total) : total)

// ---- Own holes, kept on the device and shared as text ----

/** A hole as text to share: PP1, its par, and its rows run-length coded (a run of more than two as char and count). */
export function holeCode(spec: HoleSpec): string {
  const body = spec.rows.map(row => row.replace(/ /g, '_').replace(/(.)\1{2,}/g, run => `${run[0]}${run.length}`)).join('/')
  return `PP1:${spec.par}:${body}`
}

export function parseHoleCode(code: string): HoleSpec | undefined {
  const match = /^PP1:(\d):(.+)$/.exec(code.trim())
  if (!match) return undefined
  const rows = match[2]!.split('/').map(row => row.replace(/(.)(\d+)/g, (_, char: string, count: string) => char.repeat(Math.min(COLS, Number(count)))).replace(/_/g, ' '))
  if (rows.length < 1 || rows.length > ROWS || rows.some(row => row.length > COLS || [...row].some(char => !TILE_CHARS.includes(char)))) return undefined
  const spec = { par: Number(match[1]), rows }
  return checkHole(spec) ? undefined : spec
}

/** What is wrong with a hole, as a text key; undefined when it can be played. */
export function checkHole(spec: HoleSpec): string | undefined {
  const all = spec.rows.join('')
  const count = (char: string) => [...all].filter(each => each === char).length
  if (count('S') !== 1) return 'tee'
  if (count('H') !== 1) return 'cup'
  // The cup must be reachable from the tee over open tiles.
  const board = parseHole(spec)
  const start = { x: Math.floor(board.tee.x / TILE), y: Math.floor(board.tee.y / TILE) }
  const seen = new Set([`${start.x},${start.y}`])
  const queue = [start]
  while (queue.length) {
    const { x, y } = queue.shift()!
    if (board.tiles[y]![x] === 'H') return undefined
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx
      const ny = y + dy
      const char = board.tiles[ny]?.[nx]
      if (char === undefined || solid(char) || seen.has(`${nx},${ny}`)) continue
      seen.add(`${nx},${ny}`)
      queue.push({ x: nx, y: ny })
    }
  }
  return 'unreachable'
}
