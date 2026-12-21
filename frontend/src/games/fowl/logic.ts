import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Fowl Play: a shooting gallery over the countryside. Ducks fly across at three distances, the far
 * ones small, quick to miss and worth the most; the gun holds a few shells and must be reloaded;
 * the scene is wider than the screen and pans. A golden duck now and then is worth a lot, a balloon
 * brings more time, the sheep on the meadow cost points. Score as much as the time allows.
 *
 * All in screen pixels of a [VIEW_W] × [VIEW_H] screen and seconds. A thing at depth d sits at an x
 * of its layer, which moves by [PARALLAX][d] of the view's pan, so the near meadow slides past
 * quicker than the far hills.
 */
export const VIEW_W = 240
export const VIEW_H = 135
/** How far the view pans, at the near layer. */
export const PAN = 240
export const TIME = 90

export type Depth = 0 | 1 | 2
export const PARALLAX: readonly number[] = [1, 0.65, 0.4]
/** How large a duck is drawn at each depth, by the mid one. */
export const SCALE: readonly number[] = [2, 1, 0.5]
/** Where the ground is at each depth: what a duck shot falls onto. */
export const GROUND: readonly number[] = [124, 102, 84]
export const POINTS: readonly number[] = [5, 10, 25]
/** The duck's size at the mid depth (its sprite's), larger or smaller by [SCALE]. */
export const DUCK_W = 16
export const DUCK_H = 10

export type Kind = 'duck' | 'gold' | 'balloon' | 'sheep'
export type Target = {
  id: number
  kind: Kind
  depth: Depth
  x: number
  y: number
  vx: number
  /** The height it flies at, which it bobs about. */
  base: number
  age: number
  /** Shot and falling, with its speed down; on the ground once [GROUND] is reached. */
  falling?: number
  down?: number
  /** A sheep shot at runs off. */
  fleeing?: boolean
}

export const RULES: Record<Level, { shells: number; speed: number; every: number }> = {
  easy: { shells: 10, speed: 0.8, every: 0.85 },
  medium: { shells: 8, speed: 1, every: 0.7 },
  hard: { shells: 6, speed: 1.3, every: 0.55 },
}
export const RELOAD = 0.8
export const BALLOON_TIME = 10

export type Game = {
  level: Level
  rng: Random
  time: number
  elapsed: number
  /** How far the view is panned, 0 to [PAN]. */
  view: number
  shells: number
  maxShells: number
  /** Time left of a reload under way. */
  reloading: number
  score: number
  shots: number
  hits: number
  targets: Target[]
  spawnIn: number
  balloonIn: number
  nextId: number
  over: boolean
  /** Carnage: a machine gun that never runs dry, and twice the ducks to aim it at. */
  carnage: boolean
}

export function newGame(seed: string, level: Level, carnage = false): Game {
  const rules = RULES[level]
  const game: Game = {
    level, rng: new Random(seed, `fowl|${level}`), time: TIME, elapsed: 0, view: PAN / 2, shells: rules.shells, maxShells: rules.shells, reloading: 0,
    score: 0, shots: 0, hits: 0, targets: [], spawnIn: 0.6, balloonIn: 0, nextId: 1, over: false, carnage,
  }
  game.balloonIn = game.rng.between(18, 28)
  for (let n = 0; n < 2; n++) addSheep(game)
  return game
}

/** How wide a layer is: the screen and as much as it pans. */
export const spanOf = (depth: Depth) => VIEW_W + PAN * PARALLAX[depth]!
/** How many shots a second the machine gun fires in carnage. */
export const FIRE_RATE = 12
/** Where on the screen [target] is now. */
export const screenX = (game: Game, target: Target) => target.x - game.view * PARALLAX[target.depth]!

/** Its box on the screen, a little larger than it is drawn so a near miss counts. */
export function boxOf(game: Game, target: Target): { left: number; top: number; width: number; height: number } {
  const x = screenX(game, target)
  if (target.kind === 'balloon') {
    const size = target.depth === 0 ? 2 : 1
    return { left: x - 7 * size, top: target.y - 9 * size, width: 14 * size, height: 22 * size }
  }
  if (target.kind === 'sheep') return { left: x - 8, top: target.y - 10, width: 16, height: 11 }
  const scale = SCALE[target.depth]!
  const width = DUCK_W * scale + 2
  const height = DUCK_H * scale + 2
  return { left: x - width / 2, top: target.y - height / 2, width, height }
}

function addSheep(game: Game) {
  const span = spanOf(0)
  game.targets.push({ id: game.nextId++, kind: 'sheep', depth: 0, x: game.rng.between(30, span - 30), y: game.rng.between(118, 130), vx: (game.rng.next() < 0.5 ? -1 : 1) * 6, base: 0, age: 0 })
}

function spawn(game: Game) {
  const rules = RULES[game.level]
  const flying = game.targets.filter(target => target.kind === 'duck' && target.falling === undefined).length
  if (flying >= (game.carnage ? 24 : 12)) return
  const gold = game.rng.next() < 0.04
  const roll = game.rng.next()
  const depth: Depth = gold ? 1 : roll < 0.3 ? 0 : roll < 0.7 ? 1 : 2
  const speeds = [[45, 70], [30, 50], [18, 30]][depth]!
  const fromLeft = game.rng.next() < 0.5
  const speed = game.rng.between(speeds[0]!, speeds[1]!) * rules.speed * (gold ? 2.4 : 1)
  const base = [game.rng.between(14, 80), game.rng.between(14, 74), game.rng.between(16, 64)][depth]!
  game.targets.push({
    id: game.nextId++, kind: gold ? 'gold' : 'duck', depth, x: fromLeft ? -20 : spanOf(depth) + 20, y: base, vx: fromLeft ? speed : -speed, base, age: game.rng.next() * 6,
  })
}

export function step(game: Game, dt: number) {
  if (game.over) return
  game.time -= dt
  game.elapsed += dt
  if (game.reloading > 0) {
    game.reloading -= dt
    if (game.reloading <= 0) {
      game.reloading = 0
      game.shells = game.maxShells
    }
  }
  game.spawnIn -= dt
  if (game.spawnIn <= 0) {
    spawn(game)
    const every = RULES[game.level].every
    game.spawnIn = every * (0.5 + game.rng.next()) * (game.carnage ? 0.5 : 1)
  }
  game.balloonIn -= dt
  if (game.balloonIn <= 0) {
    game.balloonIn = game.rng.between(20, 30)
    const fromLeft = game.rng.next() < 0.5
    game.targets.push({ id: game.nextId++, kind: 'balloon', depth: 1, x: game.rng.between(40, spanOf(1) - 40), y: VIEW_H - 30, vx: fromLeft ? 8 : -8, base: 0, age: 0 })
  }
  for (const target of game.targets) {
    target.age += dt
    if (target.falling !== undefined) {
      if (target.down === undefined) {
        target.falling += 260 * dt
        target.y += target.falling * dt
        target.x += target.vx * 0.3 * dt
        if (target.y >= GROUND[target.depth]!) {
          target.y = GROUND[target.depth]!
          target.down = 0
        }
      } else target.down += dt
      continue
    }
    if (target.kind === 'sheep') {
      const span = spanOf(0)
      target.x += target.vx * dt * (target.fleeing ? 10 : 1)
      if (!target.fleeing && (target.x < 16 || target.x > span - 16)) target.vx = -target.vx
    } else if (target.kind === 'balloon') {
      target.x += target.vx * dt
      target.y -= 9 * dt
    } else {
      target.x += target.vx * dt
      target.y = target.base + Math.sin(target.age * 3) * (4 * SCALE[target.depth]!)
    }
  }
  const before = game.targets.filter(target => target.kind === 'sheep').length
  game.targets = game.targets.filter(target => {
    if (target.down !== undefined) return target.down < 1.6
    if (target.kind === 'balloon') return target.y > -40
    const span = spanOf(target.depth)
    return target.x > -40 && target.x < span + 40
  })
  const sheep = game.targets.filter(target => target.kind === 'sheep').length
  for (let n = sheep; n < Math.min(2, before); n++) addSheep(game)
  if (game.time <= 0) {
    game.time = 0
    game.over = true
  }
}

export function pan(game: Game, by: number) {
  game.view = Math.max(0, Math.min(PAN, game.view + by))
}

export function reload(game: Game): boolean {
  if (game.over || game.carnage || game.reloading > 0 || game.shells === game.maxShells) return false
  game.reloading = RELOAD
  return true
}

/** What a shot did: nothing to shoot with, a miss, or what it hit and the points (less than none for a sheep). */
export type Shot = { result: 'empty' | 'busy' | 'miss' } | { result: 'hit'; target: Target; points: number; seconds?: number }

/** A shot at [x], [y] on the screen: the nearest thing there is hit. */
export function shoot(game: Game, x: number, y: number): Shot {
  if (game.over || game.reloading > 0) return { result: 'busy' }
  if (!game.carnage && game.shells <= 0) return { result: 'empty' }
  if (!game.carnage) game.shells--
  game.shots++
  const hit = game.targets
    .filter(target => target.falling === undefined && !target.fleeing)
    .filter(target => {
      const box = boxOf(game, target)
      return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
    })
    .sort((a, b) => a.depth - b.depth || b.id - a.id)[0]
  if (!hit) return { result: 'miss' }
  if (hit.kind === 'sheep') {
    hit.fleeing = true
    hit.vx = Math.sign(screenX(game, hit) - x || 1) * Math.abs(hit.vx)
    game.score = Math.max(0, game.score - 25)
    return { result: 'hit', target: hit, points: -25 }
  }
  game.hits++
  hit.falling = 0
  if (hit.kind === 'balloon') {
    game.time += BALLOON_TIME
    game.score += 20
    return { result: 'hit', target: hit, points: 20, seconds: BALLOON_TIME }
  }
  const points = hit.kind === 'gold' ? 100 : POINTS[hit.depth]!
  game.score += points
  return { result: 'hit', target: hit, points }
}
