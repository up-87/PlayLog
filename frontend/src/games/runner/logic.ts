import { Random } from '../random'
import type { Level } from '../registry'

/** The world in its own units: 600 wide, the ground at 130. */
export const WORLD = { width: 600, height: 150, ground: 130 }

/** How fast a level starts and speeds up (units a second, and per second), and whether drones fly. */
export const SPEEDS: Record<Level, { start: number; gain: number; max: number; drones: boolean }> = {
  easy: { start: 240, gain: 3, max: 480, drones: false },
  medium: { start: 300, gain: 5, max: 620, drones: true },
  hard: { start: 360, gain: 7, max: 760, drones: true },
}

/** Something in the way: a block on the ground to jump, or a drone to jump (low) or duck under (high). */
export type Obstacle = { at: number; width: number; height: number; lift: number; kind: 'block' | 'drone' }

/**
 * The course of [seed] and [level], laid out by distance rather than time, so the same seed brings
 * the same obstacles in the same places however fast a device draws. Obstacles are made as far as
 * they are needed, [until] the distance asked for.
 */
export class Course {
  private random: Random
  private next = 700
  readonly obstacles: Obstacle[] = []

  private level: Level

  constructor(seed: string, level: Level) {
    this.level = level
    this.random = new Random(seed, `runner|${level}`)
  }

  until(distance: number): Obstacle[] {
    while (this.next < distance) {
      // Gaps grow with the distance, as the speed does, so every gap can still be jumped.
      const speed = Math.min(SPEEDS[this.level].max, SPEEDS[this.level].start + this.next / 60)
      this.obstacles.push(this.make(this.next))
      this.next += speed * (0.9 + this.random.next() * 1.1) + 120
    }
    return this.obstacles
  }

  private make(at: number): Obstacle {
    if (SPEEDS[this.level].drones && at > 2500 && this.random.next() < 0.25) {
      const high = this.random.next() < 0.5
      return { at, width: 34, height: 18, lift: high ? 46 : 14, kind: 'drone' }
    }
    const blocks = this.random.between(1, at > 4000 ? 3 : 2)
    return { at, width: 16 * blocks + 4, height: this.random.between(24, 42), lift: 0, kind: 'block' }
  }
}

/** The runner: standing 40 high, ducking 22, 24 wide, at x 60. */
export const RUNNER = { x: 60, width: 24, height: 40, duckHeight: 22 }
export const GRAVITY = 2400
export const JUMP_SPEED = 760

/** Whether the runner, its feet [feet] above the ground, standing or ducking, touches [obstacle] at [distance]. */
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
