import { Random } from '../random'
import type { Level } from '../registry'

/** The world in its own units: 600 wide (more is seen on a wide screen), the ground at 150. */
export const WORLD = { width: 600, height: 180, ground: 150 }
/** Runner 2's world is taller: ledges climb in tiers above the road. */
export const WORLD2 = { width: 600, height: 300, ground: 270 }
export const worldOf = (terrain: boolean) => (terrain ? WORLD2 : WORLD)
/** The highest a ledge of Runner 2 rises: a jump from it stays inside the picture. */
export const MAX_LIFT = 140

/**
 * How fast a level starts and speeds up (units a second, and per second), whether drones fly and the
 * runner can duck, and whether marks show where to jump: on easy there is only jumping, and it is shown.
 */
export const SPEEDS: Record<Level, { start: number; gain: number; max: number; drones: boolean; duck: boolean; marks: boolean }> = {
  easy: { start: 240, gain: 3, max: 480, drones: false, duck: false, marks: true },
  medium: { start: 300, gain: 5, max: 620, drones: true, duck: true, marks: false },
  hard: { start: 360, gain: 7, max: 760, drones: true, duck: true, marks: false },
}

/**
 * Something in the way: a stack of databases on the ground to jump, a drone to jump (low) or duck
 * under (high), or in Runner 2 a firewall hanging over the road, only to be ducked under.
 */
export type Obstacle = { at: number; width: number; height: number; lift: number; kind: 'block' | 'drone' | 'wall' }

/** A coin to collect, for [COIN_POINTS] more: [lift] is the height of its middle above the road. */
export type Coin = { at: number; lift: number }
export const COIN_SIZE = 10

/**
 * Runner 2's road: a gap where it is missing, and a ledge [lift] above the road to land and run on,
 * jumped onto from [from]: the road (0) or the ledge before it, a tier lower.
 */
export type Hole = { at: number; width: number }
export type Ledge = { at: number; width: number; lift: number; from: number }
/**
 * A hill on Runner 2's road: a slope [rise] long up to [lift] above the road, a flat top [top] long,
 * and a slope [fall] long back down. The runner runs up and down it without jumping.
 */
export type Hill = { at: number; rise: number; top: number; fall: number; lift: number }
/** The steepest a hill's slope gets: so much does the road rise or fall per unit run. */
export const MAX_SLOPE = 0.4
/** How far above the floor a firewall hangs: a ducking runner passes under it, a standing one does not. */
export const WALL_CLEARANCE = 27
/** How thick a ledge is drawn; only its top carries the runner, from below it is passed through. */
export const LEDGE_HEIGHT = 8
/** How far the runner falls into a gap before the run is over. */
export const FALL_DEPTH = 26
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
  readonly holes: Hole[] = []
  readonly ledges: Ledge[] = []
  readonly hills: Hill[] = []

  private level: Level
  private terrain: boolean

  /** With [terrain] (Runner 2), the road also has gaps to jump and ledges to run along. */
  constructor(seed: string, level: Level, terrain = false) {
    this.level = level
    this.terrain = terrain
    const game = terrain ? 'runner2' : 'runner'
    this.random = new Random(seed, `${game}|${level}`)
    this.coinRandom = new Random(seed, `${game}-coins|${level}`)
  }

  until(distance: number): Obstacle[] {
    while (this.next < distance) {
      // Gaps grow with the distance, as the speed does, so every gap can still be jumped.
      const speed = Math.min(SPEEDS[this.level].max, SPEEDS[this.level].start + this.next / 60)
      let end = this.next
      if (this.terrain && this.next > 1200 && this.random.next() < 0.5) {
        end = this.layTerrain(this.next, speed)
      } else {
        const obstacle = this.make(this.next)
        this.obstacles.push(obstacle)
        this.layCoins(obstacle, speed)
      }
      this.next = end + speed * (0.9 + this.random.next() * 1.1) + 120
    }
    return this.obstacles
  }

  /**
   * A gap in the road, no wider than a jump at [speed] clears with room; or a ledge over a gap too
   * wide to jump, to be jumped onto and run along. Where it ends.
   */
  private layTerrain(at: number, speed: number): number {
    const air = (2 * JUMP_SPEED) / GRAVITY
    // Where the runner cannot duck, the firewalls' share goes to the others.
    const duck = SPEEDS[this.level].duck
    const roll = this.random.next() * (duck ? 1 : 0.78)
    if (roll < 0.28) {
      const width = Math.min(this.random.between(40, 90), Math.floor(speed * air - 36))
      const hole = { at, width }
      this.holes.push(hole)
      if (this.coinRandom.next() < 0.4) this.layArc(hole, speed)
      return at + width
    }
    if (duck && roll < 0.5) return this.layWall(at)
    if (roll < (duck ? 0.72 : 0.47)) return this.layHill(at, speed)
    return this.layClimb(at, speed)
  }

  /**
   * Ledges in tiers over a gap: the first jumped onto from the road, each next one higher and a
   * little further, jumped onto from the one before; further on, up to three. Faster, the ledges are
   * longer, so that a jump from the lower one does not fly over the higher one. The gap starts once
   * the runner had a fair chance to get up, and ends before the last ledge does, to drop back down.
   */
  private layClimb(at: number, speed: number): number {
    const tiers = this.random.between(1, at > 3000 ? 3 : 2)
    let x = at
    let from = 0
    for (let tier = 0; tier < tiers; tier++) {
      const lift = Math.min(MAX_LIFT, from + (tier === 0 ? this.random.between(30, 52) : this.random.between(26, 44)))
      const width = this.random.between(110, 180) + (tiers > 1 ? Math.round(speed * 0.25) : 0)
      this.ledges.push({ at: x, width, lift, from })
      if (this.coinRandom.next() < 0.5) {
        for (let coin = x + 30; coin < x + width - 24; coin += 20) this.coins.push({ at: coin, lift: lift + 14 })
      }
      from = lift
      x += width + (tier < tiers - 1 ? this.random.between(0, 30) : 0)
    }
    this.holes.push({ at: at + 26, width: x - at - 32 })
    return x
  }

  /**
   * A hill: up a slope, along its top, down again. On a long top now and then a stack of databases
   * to jump, coins in an arc over it; else now and then coins along the slopes and the top.
   */
  private layHill(at: number, speed: number): number {
    const lift = this.random.between(24, 56)
    const rise = Math.ceil(lift / MAX_SLOPE) + this.random.between(0, 60)
    const top = this.random.between(110, 260)
    const fall = Math.ceil(lift / MAX_SLOPE) + this.random.between(0, 60)
    const hill = { at, rise, top, fall, lift }
    this.hills.push(hill)
    if (top >= 180 && this.random.next() < 0.5) {
      const width = DATABASE_WIDTH * this.random.between(1, 2)
      const block: Obstacle = { at: at + rise + Math.round((top - width) / 2), width, height: this.random.between(24, 34), lift, kind: 'block' }
      this.obstacles.push(block)
      if (this.coinRandom.next() < 0.4) this.layArc(block, speed, lift)
    } else if (this.coinRandom.next() < 0.5) {
      for (let coin = at + 20; coin < at + rise + top + fall - 20; coin += 22) {
        this.coins.push({ at: coin, lift: Math.round(roadAt([hill], coin + COIN_SIZE / 2)) + 12 })
      }
    }
    return at + rise + top + fall
  }

  /** A firewall hanging low over the road, to run under ducking; coins low under it now and then. */
  private layWall(at: number): number {
    const width = this.random.between(70, 150)
    this.obstacles.push({ at, width, height: 400, lift: WALL_CLEARANCE, kind: 'wall' })
    if (this.coinRandom.next() < 0.5) {
      for (let coin = at + 16; coin < at + width - 12; coin += 18) this.coins.push({ at: coin, lift: 8 })
    }
    return at + width
  }

  /** Coins along the arc of the jump over [thing], from a road [base] high. */
  private layArc(thing: { at: number; width: number }, speed: number, base = 0) {
    const start = takeOff(thing, speed)
    const air = (2 * JUMP_SPEED) / GRAVITY
    for (let coin = 1; coin <= 5; coin++) {
      const time = (air * coin) / 6
      const feet = JUMP_SPEED * time - (GRAVITY * time * time) / 2
      this.coins.push({ at: Math.round(start + speed * time + RUNNER.x + RUNNER.width / 2 - COIN_SIZE / 2), lift: Math.round(base + feet + RUNNER.height / 2) })
    }
  }

  /**
   * Now and then coins: an arc along the jump over a stack, or a row after an obstacle, on the road
   * or high enough to jump for. Never inside an obstacle; the next comes 330 or more further on.
   */
  private layCoins(obstacle: Obstacle, speed: number) {
    const roll = this.coinRandom.next()
    if (roll < 0.3 && obstacle.kind === 'block') {
      this.layArc(obstacle, speed)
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
export function takeOff(obstacle: { at: number; width: number }, speed: number): number {
  const toTop = JUMP_SPEED / GRAVITY
  return obstacle.at + obstacle.width / 2 - (RUNNER.x + RUNNER.width / 2) - speed * toTop
}

/** How high a jump lifts the runner's feet. */
export function jumpHeight(): number {
  return JUMP_SPEED ** 2 / (2 * GRAVITY)
}

/** Whether the runner, its feet [feet] above the road and [low] when ducking on what carries it, touches [coin]. */
export function collects(coin: Coin, distance: number, feet: number, low: boolean): boolean {
  const left = coin.at - distance
  if (left > RUNNER.x + RUNNER.width || left + COIN_SIZE < RUNNER.x) return false
  const height = low ? RUNNER.duckHeight : RUNNER.height
  return coin.lift - COIN_SIZE / 2 < feet + height && coin.lift + COIN_SIZE / 2 > feet
}

/** Whether the runner, its feet [feet] above the road and [low] when ducking on what carries it, touches [obstacle] at [distance]. */
export function hits(obstacle: Obstacle, distance: number, feet: number, low: boolean): boolean {
  const left = obstacle.at - distance
  if (left > RUNNER.x + RUNNER.width - 4 || left + obstacle.width < RUNNER.x + 4) return false
  const height = low ? RUNNER.duckHeight : RUNNER.height
  const runnerBottom = feet
  const runnerTop = feet + height
  const obstacleBottom = obstacle.lift
  const obstacleTop = obstacle.lift + obstacle.height
  return runnerBottom < obstacleTop - 2 && runnerTop > obstacleBottom + 2
}

/** How high the road is at [x]: 0, or up a hill's slope, on its top, down its slope. */
export function roadAt(hills: readonly Hill[], x: number): number {
  for (const hill of hills) {
    const into = x - hill.at
    if (into <= 0 || into >= hill.rise + hill.top + hill.fall) continue
    if (into < hill.rise) return (hill.lift * into) / hill.rise
    if (into <= hill.rise + hill.top) return hill.lift
    return (hill.lift * (hill.rise + hill.top + hill.fall - into)) / hill.fall
  }
  return 0
}

/**
 * What carries the runner at [distance], its feet [before] high a moment ago: the highest ledge top
 * under it that it was not below, else the road (up a hill as high as it is under the runner's
 * middle), unless its feet are all over a gap; there nothing (-Infinity), and it falls.
 */
export function floorUnder(course: { holes: readonly Hole[]; ledges: readonly Ledge[]; hills?: readonly Hill[] }, distance: number, before: number): number {
  const left = distance + RUNNER.x + 6
  const right = distance + RUNNER.x + RUNNER.width - 6
  const road = course.hills ? roadAt(course.hills, distance + RUNNER.x + RUNNER.width / 2) : 0
  let floor = before >= 0 && !course.holes.some((hole) => left >= hole.at && right <= hole.at + hole.width) ? road : -Infinity
  for (const ledge of course.ledges) {
    if (right > ledge.at && left < ledge.at + ledge.width && ledge.lift <= before + 0.5 && ledge.lift > floor) floor = ledge.lift
  }
  return floor
}

/**
 * Where the runner's feet are after a step, [feet] high where [floor] carries it: running down a
 * slope, the runner that stood a moment ago ([wasGrounded]) and is not jumping ([rising] ≤ 0) keeps
 * to the road rather than leaping off it, as long as the road drops no more than a slope does in
 * [run] units. Off a ledge's end it falls.
 */
export function keepToSlope(feet: number, floor: number, wasGrounded: boolean, rising: number, run: number): number {
  if (!wasGrounded || rising > 0 || !Number.isFinite(floor) || feet <= floor) return feet
  return feet - floor <= run * MAX_SLOPE + 1 ? floor : feet
}
