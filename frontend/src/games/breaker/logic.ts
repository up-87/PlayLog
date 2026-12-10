import { ALPHABET, Random } from '../random'
import type { Level } from '../registry'

/**
 * Byte Breaker: a ball bounces off the walls and a paddle and clears the bricks it hits. Each row
 * of bricks is a byte: a 1 is a brick, a 0 a gap. Everything is in pixels of the 160 × 200 screen,
 * speeds in pixels a second.
 */
export const SCREEN = { width: 160, height: 200 }
export const BRICK = { width: 17, height: 6, gap: 2, top: 26, left: 5 }
export const PADDLE_Y = 184
export const BALL = 3
export const LIVES = 3

/** Per level: the rows and the bricks a row has (its 1 bits), the paddle, the ball's speed, the share of armoured bricks. */
export const RULES: Record<Level, { rows: number; ones: [number, number]; paddle: number; speed: number; maxSpeed: number; armored: number }> = {
  easy: { rows: 4, ones: [2, 4], paddle: 36, speed: 85, maxSpeed: 130, armored: 0 },
  medium: { rows: 6, ones: [3, 6], paddle: 28, speed: 105, maxSpeed: 160, armored: 0.15 },
  hard: { rows: 8, ones: [5, 8], paddle: 22, speed: 125, maxSpeed: 190, armored: 0.3 },
}

/** The most rows a wall can have, as laid in the editor. */
export const MAX_ROWS = 8

/**
 * A wall of one's own as a code: X and 13 characters of the seed alphabet, holding the 8 rows' 64
 * bits. It plays the same wall on every device and level; the level sets paddle and speed.
 */
export function layoutCode(bytes: readonly number[]): string {
  let value = 0n
  for (let row = 0; row < MAX_ROWS; row++) value = (value << 8n) | BigInt(bytes[row] ?? 0)
  let code = ''
  for (let char = 0; char < 13; char++) {
    code = ALPHABET[Number(value % 31n)]! + code
    value /= 31n
  }
  return `X${code}`
}

/** The rows of a wall's code, empty rows at the bottom left off; undefined for a seed that is no wall's code. */
export function layoutOf(seed: string): number[] | undefined {
  if (seed.length !== 14 || seed[0] !== 'X') return undefined
  let value = 0n
  for (const char of seed.slice(1)) value = value * 31n + BigInt(ALPHABET.indexOf(char))
  if (value >= 1n << 64n || value === 0n) return undefined
  const bytes = [...Array(MAX_ROWS)].map((_, row) => Number((value >> BigInt(8 * (MAX_ROWS - 1 - row))) & 0xffn))
  while (!bytes[bytes.length - 1]) bytes.pop()
  return bytes
}

export type Brick = { row: number; col: number; x: number; y: number; hits: number }

/**
 * The rows as bytes, each with as many bits set as the level asks, and the bricks they make;
 * armoured ones take two hits. A wall's own code (see [layoutCode]) gives its rows instead, unarmoured.
 */
export function wall(seed: string, level: Level): { bytes: number[]; bricks: Brick[] } {
  const random = new Random(seed, `breaker|${level}`)
  const rules = RULES[level]
  const own = layoutOf(seed)
  const bytes: number[] = own ?? []
  while (!own && bytes.length < rules.rows) {
    const byte = random.int(256)
    const ones = byte.toString(2).split('1').length - 1
    if (ones >= rules.ones[0] && ones <= rules.ones[1]) bytes.push(byte)
  }
  const bricks: Brick[] = []
  bytes.forEach((byte, row) => {
    for (let col = 0; col < 8; col++) {
      if (!(byte & (0x80 >> col))) continue
      bricks.push({
        row,
        col,
        x: BRICK.left + col * (BRICK.width + BRICK.gap),
        y: BRICK.top + row * (BRICK.height + BRICK.gap),
        hits: !own && random.next() < rules.armored ? 2 : 1,
      })
    }
  })
  return { bytes, bricks }
}

/** Points for a brick: more the higher its row. */
export const points = (brick: Brick, rows: number) => Math.max(1, rows - brick.row) * 5 + 5

export type Ball = { x: number; y: number; vx: number; vy: number }

/** The ball leaving the paddle at [paddle] (its middle): the farther from the middle, the flatter. */
export function bounce(ball: Ball, paddle: number, width: number): Ball {
  const speed = Math.hypot(ball.vx, ball.vy)
  const off = Math.max(-1, Math.min(1, (ball.x + BALL / 2 - paddle) / (width / 2)))
  const angle = off * (Math.PI / 3)
  return { ...ball, y: PADDLE_Y - BALL, vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) }
}

/**
 * Moves the ball for [seconds], in steps of at most a pixel: off the walls, the paddle and the
 * bricks it hits, which lose a hit. Returns what happened: bricks hit, or the ball lost below.
 */
export function advance(ball: Ball, seconds: number, paddle: number, paddleWidth: number, bricks: Brick[]): { ball: Ball; hit: Brick[]; lost: boolean } {
  const hit: Brick[] = []
  const speed = Math.hypot(ball.vx, ball.vy)
  const steps = Math.max(1, Math.ceil(speed * seconds))
  let { x, y, vx, vy } = ball
  for (let step = 0; step < steps; step++) {
    const dt = seconds / steps
    const nx = x + vx * dt
    const ny = y + vy * dt
    if (nx < 0 || nx + BALL > SCREEN.width) { vx = -vx; continue }
    if (ny < 0) { vy = -vy; continue }
    if (ny > SCREEN.height) return { ball: { x: nx, y: ny, vx, vy }, hit, lost: true }
    if (vy > 0 && y + BALL <= PADDLE_Y && ny + BALL > PADDLE_Y && nx + BALL > paddle - paddleWidth / 2 && nx < paddle + paddleWidth / 2) {
      const after = bounce({ x: nx, y: ny, vx, vy }, paddle, paddleWidth)
      ;({ x, y, vx, vy } = after)
      continue
    }
    const brick = bricks.find((b) => b.hits > 0 && nx + BALL > b.x && nx < b.x + BRICK.width && ny + BALL > b.y && ny < b.y + BRICK.height)
    if (brick) {
      brick.hits--
      hit.push(brick)
      // From the side if it was beside the brick before the step, else from above or below.
      if (x + BALL <= brick.x || x >= brick.x + BRICK.width) vx = -vx
      else vy = -vy
      continue
    }
    x = nx
    y = ny
  }
  return { ball: { x, y, vx, vy }, hit, lost: false }
}
