import { Random } from '../random'
import type { Level } from '../registry'
import { chosenBy, DAYTIMES, PLACES, type Daytime, type Place } from './choices'

/**
 * Fowl Play: a shooting gallery over the countryside. Ducks fly across at three distances, the far
 * ones small, quick to miss and worth the most; the gun holds a few shells and must be reloaded;
 * the scene is wider than the screen and pans. A golden duck now and then is worth a lot, a balloon
 * brings more time, the animal on the ground costs points; the scenery hides a few surprises. Score as much as the time allows.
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

/** Where it is shot (a meadow with a windmill, a beach with a lighthouse, the roofs of a town), and when: chosen, and carried by the code. */
export { DAYTIMES, PLACES, type Daytime, type Place } from './choices'

/**
 * A duck, a golden one, a balloon, the animal on the ground that must not be hit (a sheep, a crab, a
 * cat, by the place), and two surprises: a saucer that crosses the sky once, if at all, and a shark
 * fin in the sea that is not what it seems.
 */
export type Kind = 'duck' | 'gold' | 'balloon' | 'critter' | 'ufo' | 'fin'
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
  /** The animal on the ground, shot at, runs off. */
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
  place: Place
  daytime: Daytime
  /** The easter eggs found, each once. */
  found: string[]
  /** When each spot of the scenery was last shot (by [Game.elapsed]), for the scene to answer. */
  spotHit: Record<string, number>
  /** Typed QUACK: the ducks wear party hats. */
  party: boolean
  /** When the saucer comes, or -1 if not in this game. */
  ufoAt: number
  /** Until the next fin in the sea, at the seaside. */
  finIn: number
  /** Carnage: a machine gun that never runs dry, and twice the ducks to aim it at. */
  carnage: boolean
}

export function newGame(seed: string, level: Level, carnage = false): Game {
  const rules = RULES[level]
  const game: Game = {
    level, rng: new Random(seed, `fowl|${level}`), time: TIME, elapsed: 0, view: PAN / 2, shells: rules.shells, maxShells: rules.shells, reloading: 0,
    score: 0, shots: 0, hits: 0, targets: [], spawnIn: 0.6, balloonIn: 0, nextId: 1, over: false, carnage,
    place: 'country', daytime: 'noon', found: [], spotHit: {}, party: false, ufoAt: -1, finIn: 0,
  }
  // A code that carries a place and time has them; one from before has them dealt.
  const chosen = chosenBy(seed)
  game.place = game.rng.pick(PLACES)
  game.daytime = game.rng.pick(DAYTIMES)
  if (chosen) [game.place, game.daytime] = [chosen.place, chosen.time]
  game.ufoAt = game.rng.next() < (game.daytime === 'night' ? 0.7 : 0.35) ? game.rng.between(15, 75) : -1
  game.finIn = game.rng.between(8, 16)
  game.balloonIn = game.rng.between(18, 28)
  for (let n = 0; n < 2; n++) addCritter(game)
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
  if (target.kind === 'critter') return { left: x - 8, top: target.y - 10, width: 16, height: 11 }
  if (target.kind === 'ufo') return { left: x - 9, top: target.y - 5, width: 18, height: 10 }
  if (target.kind === 'fin') return { left: x - 6, top: target.y - 7, width: 12, height: 8 }
  const scale = SCALE[target.depth]!
  const width = DUCK_W * scale + 2
  const height = DUCK_H * scale + 2
  return { left: x - width / 2, top: target.y - height / 2, width, height }
}

function addCritter(game: Game) {
  const span = spanOf(0)
  game.targets.push({ id: game.nextId++, kind: 'critter', depth: 0, x: game.rng.between(30, span - 30), y: game.rng.between(game.place === 'city' ? 125 : 118, 130), vx: (game.rng.next() < 0.5 ? -1 : 1) * 6, base: 0, age: 0 })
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
      if (target.kind === 'fin') target.down = (target.down ?? 0) + dt
      else if (target.down === undefined) {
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
    if (target.kind === 'critter') {
      const span = spanOf(0)
      target.x += target.vx * dt * (target.fleeing ? 10 : 1)
      if (!target.fleeing && (target.x < 16 || target.x > span - 16)) target.vx = -target.vx
    } else if (target.kind === 'fin') {
      target.x += target.vx * dt
      target.y = target.base + Math.round(Math.sin(target.age * 2))
    } else if (target.kind === 'balloon') {
      target.x += target.vx * dt
      target.y -= 9 * dt
    } else {
      target.x += target.vx * dt
      target.y = target.base + Math.sin(target.age * 3) * (4 * SCALE[target.depth]!)
    }
  }
  if (game.ufoAt >= 0 && game.elapsed >= game.ufoAt) {
    game.ufoAt = -1
    const fromLeft = game.rng.next() < 0.5
    game.targets.push({ id: game.nextId++, kind: 'ufo', depth: 2, x: fromLeft ? -20 : spanOf(2) + 20, y: 12, vx: fromLeft ? 75 : -75, base: 12, age: 0 })
  }
  if (game.place === 'seaside') {
    game.finIn -= dt
    if (game.finIn <= 0) {
      game.finIn = game.rng.between(14, 24)
      const fromLeft = game.rng.next() < 0.5
      game.targets.push({ id: game.nextId++, kind: 'fin', depth: 1, x: fromLeft ? -10 : spanOf(1) + 10, y: SEA_Y, vx: fromLeft ? 14 : -14, base: SEA_Y, age: 0 })
    }
  }
  const before = game.targets.filter(target => target.kind === 'critter').length
  game.targets = game.targets.filter(target => {
    if (target.down !== undefined) return target.down < 1.6
    if (target.kind === 'balloon') return target.y > -40
    const span = spanOf(target.depth)
    return target.x > -40 && target.x < span + 40
  })
  const critters = game.targets.filter(target => target.kind === 'critter').length
  for (let n = critters; n < Math.min(2, before); n++) addCritter(game)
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

/** What a shot did: nothing to shoot with, a miss, what it hit and the points (less than none for the animal on the ground), or a spot of the scenery hit, and whether it was found just now. */
export type Shot =
  | { result: 'empty' | 'busy' | 'miss' }
  | { result: 'hit'; target: Target; points: number; seconds?: number; egg?: boolean }
  | { result: 'spot'; spot: Spot; points: number; egg: boolean }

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
  if (!hit) {
    const spot = spotsOf(game).find(spot => {
      const left = spot.x - game.view * spot.parallax - spot.w / 2
      return x >= left && x <= left + spot.w && y >= spot.y - spot.h / 2 && y <= spot.y + spot.h / 2
    })
    if (!spot) return { result: 'miss' }
    game.hits++
    game.spotHit[spot.name] = game.elapsed
    const egg = find(game, spot.name)
    const points = egg ? spot.points : 0
    game.score += points
    return { result: 'spot', spot, points, egg }
  }
  if (hit.kind === 'critter') {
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
  if (hit.kind === 'ufo' || hit.kind === 'fin') {
    const points = hit.kind === 'ufo' ? 300 : 77
    game.score += points
    return { result: 'hit', target: hit, points, egg: find(game, hit.kind) }
  }
  const points = hit.kind === 'gold' ? 100 : POINTS[hit.depth]!
  game.score += points
  return { result: 'hit', target: hit, points }
}

/** Where the sea meets the beach at the mid depth: where the fin swims. */
export const SEA_Y = 94

/** A spot of the scenery that answers a shot: a sun, a windmill, a clock. Its x is on a layer moving by [parallax]; x, y its middle. */
export type Spot = { name: string; parallax: number; x: number; y: number; w: number; h: number; points: number }
/** The sky moves slowest of all. */
export const SKY_PARALLAX = 0.1
/** Where the sun stands at each time of day, and the moon at night. */
export const SKY_BODY: Record<Daytime, { x: number; y: number }> = {
  morning: { x: 50, y: 50 },
  noon: { x: 150, y: 18 },
  evening: { x: 236, y: 60 },
  night: { x: 196, y: 22 },
}

/** The spots of [game]'s scenery that answer a shot. */
export function spotsOf(game: Game): Spot[] {
  const body = SKY_BODY[game.daytime]
  const spots: Spot[] = [{ name: game.daytime === 'night' ? 'moon' : 'sun', parallax: SKY_PARALLAX, x: body.x, y: body.y, w: 14, h: 14, points: 10 }]
  const mid = (share: number) => Math.round(spanOf(1) * share)
  const near = (share: number) => Math.round(spanOf(0) * share)
  if (game.place === 'country') {
    spots.push({ name: 'mill', parallax: PARALLAX[1]!, x: mid(0.62), y: 62, w: 10, h: 10, points: 15 })
    spots.push({ name: 'scarecrow', parallax: 1, x: near(0.42), y: 98, w: 10, h: 14, points: 15 })
  } else if (game.place === 'seaside') {
    spots.push({ name: 'lighthouse', parallax: PARALLAX[1]!, x: mid(0.7), y: 42, w: 9, h: 8, points: 15 })
    spots.push({ name: 'castle', parallax: 1, x: near(0.35), y: 116, w: 16, h: 12, points: 15 })
  } else {
    spots.push({ name: 'clock', parallax: PARALLAX[1]!, x: mid(0.3), y: 46, w: 10, h: 10, points: 15 })
    spots.push({ name: 'billboard', parallax: PARALLAX[1]!, x: mid(0.75), y: 66, w: 34, h: 16, points: 15 })
  }
  return spots
}

/** Notes the easter egg [name] found; true if it was not found before. */
function find(game: Game, name: string): boolean {
  if (game.found.includes(name)) return false
  game.found.push(name)
  return true
}

/** Typed QUACK: party hats for every duck, once a game. */
export function quack(game: Game): boolean {
  if (game.party || game.over) return false
  game.party = true
  find(game, 'quack')
  game.score += 50
  return true
}
