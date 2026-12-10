import { Random } from '../random'
import type { Level } from '../registry'

/** The world in its own units: 600 wide, the ground at 130. */
export const WORLD = { width: 600, height: 150, ground: 130 }

/**
 * How fast a level starts and speeds up (units a second, and per second), whether drones fly and the
 * runner can duck, and whether marks show where to jump: on easy there is only jumping, and it is shown.
 */
export const SPEEDS: Record<Level, { start: number; gain: number; max: number; drones: boolean; duck: boolean; marks: boolean }> = {
  easy: { start: 240, gain: 3, max: 480, drones: false, duck: false, marks: true },
  medium: { start: 300, gain: 5, max: 620, drones: true, duck: true, marks: false },
  hard: { start: 360, gain: 7, max: 760, drones: true, duck: true, marks: false },
}

/** Something in the way: a stack of databases on the ground to jump, or a drone to jump (low) or duck under (high). */
export type Obstacle = { at: number; width: number; height: number; lift: number; kind: 'block' | 'drone' }

/** A coin to collect, for [COIN_POINTS] more: [lift] is the height of its middle above the road. */
export type Coin = { at: number; lift: number }
export const COIN_SIZE = 10
export const COIN_POINTS = 20

/**
 * The course of [seed] and [level], laid out by distance rather than time, so the same seed brings
 * the same obstacles in the same places however fast a device draws. Obstacles are made as far as
 * they are needed, [until] the distance asked for.
 */
export class Course {
  private random: Random
  /** The coins have their own draws, so that they leave the obstacles where they are. */
  private coinRandom: Random
  private next = 700
  readonly obstacles: Obstacle[] = []
  readonly coins: Coin[] = []

  private level: Level

  constructor(seed: string, level: Level) {
    this.level = level
    this.random = new Random(seed, `runner|${level}`)
    this.coinRandom = new Random(seed, `runner-coins|${level}`)
  }

  until(distance: number): Obstacle[] {
    while (this.next < distance) {
      // Gaps grow with the distance, as the speed does, so every gap can still be jumped.
      const speed = Math.min(SPEEDS[this.level].max, SPEEDS[this.level].start + this.next / 60)
      const obstacle = this.make(this.next)
      this.obstacles.push(obstacle)
      this.layCoins(obstacle, speed)
      this.next += speed * (0.9 + this.random.next() * 1.1) + 120
    }
    return this.obstacles
  }

  /**
   * Now and then coins: an arc along the jump over a stack, or a row after an obstacle, on the road
   * or high enough to jump for. Never inside an obstacle; the next comes 330 or more further on.
   */
  private layCoins(obstacle: Obstacle, speed: number) {
    const roll = this.coinRandom.next()
    if (roll < 0.3 && obstacle.kind === 'block') {
      const start = takeOff(obstacle, speed)
      const air = (2 * JUMP_SPEED) / GRAVITY
      for (let coin = 1; coin <= 5; coin++) {
        const time = (air * coin) / 6
        const feet = JUMP_SPEED * time - (GRAVITY * time * time) / 2
        this.coins.push({ at: Math.round(start + speed * time + RUNNER.x + RUNNER.width / 2 - COIN_SIZE / 2), lift: Math.round(feet + RUNNER.height / 2) })
      }
    } else if (roll < 0.65) {
      const count = this.coinRandom.between(3, 5)
      const lift = this.coinRandom.next() < 0.5 ? 12 : 72
      const from = obstacle.at + obstacle.width + 70
      for (let coin = 0; coin < count; coin++) this.coins.push({ at: from + coin * 18, lift })
    }
  }

  private make(at: number): Obstacle {
    if (SPEEDS[this.level].drones && at > 2500 && this.random.next() < 0.25) {
      const high = this.random.next() < 0.5
      return { at, width: 34, height: 18, lift: high ? 46 : 14, kind: 'drone' }
    }
    const databases = this.random.between(1, at > 4000 ? 3 : 2)
    return { at, width: DATABASE_WIDTH * databases, height: this.random.between(24, 42), lift: 0, kind: 'block' }
  }
}

/** One database of a stack, in units. */
export const DATABASE_WIDTH = 20

/** The runner: standing 40 high, ducking 22, 24 wide, at x 60. */
export const RUNNER = { x: 60, width: 24, height: 40, duckHeight: 22 }
export const GRAVITY = 2400
/** As fast as clears the highest stack with room, and no faster: the runner stays inside the picture. */
export const JUMP_SPEED = 620

/**
 * Where to jump for [obstacle] at [speed]: the distance at which a jump puts the top of its arc right
 * above the obstacle's middle. The runner is there when the distance run reaches it.
 */
export function takeOff(obstacle: Obstacle, speed: number): number {
  const toTop = JUMP_SPEED / GRAVITY
  return obstacle.at + obstacle.width / 2 - (RUNNER.x + RUNNER.width / 2) - speed * toTop
}

/** How high a jump lifts the runner's feet. */
export function jumpHeight(): number {
  return JUMP_SPEED ** 2 / (2 * GRAVITY)
}

/** Whether the runner, its feet [feet] above the ground, standing or ducking, touches [obstacle] at [distance]. */
/** Whether the runner touches [coin]. */
export function collects(coin: Coin, distance: number, feet: number, ducking: boolean): boolean {
  const left = coin.at - distance
  if (left > RUNNER.x + RUNNER.width || left + COIN_SIZE < RUNNER.x) return false
  const height = ducking && feet === 0 ? RUNNER.duckHeight : RUNNER.height
  return coin.lift - COIN_SIZE / 2 < feet + height && coin.lift + COIN_SIZE / 2 > feet
}

export function hits(obstacle: Obstacle, distance: number, feet: number, ducking: boolean): boolean {
  const left = obstacle.at - distance
  if (left > RUNNER.x + RUNNER.width - 4 || left + obstacle.width < RUNNER.x + 4) return false
  const height = ducking && feet === 0 ? RUNNER.duckHeight : RUNNER.height
  const runnerBottom = feet
  const runnerTop = feet + height
  const obstacleBottom = obstacle.lift
  const obstacleTop = obstacle.lift + obstacle.height
  return runnerBottom < obstacleTop - 2 && runnerTop > obstacleBottom + 2
}
