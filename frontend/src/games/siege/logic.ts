import { Random } from '../random'
import type { Level } from '../registry'
import { addBody, blast, calm, newWorld, removeBody, sleepAll, stepWorld, type Body, type Shape, type World } from './physics'

/**
 * Packet Sling: shots flung from a slingshot at forts of three materials, to knock out the targets
 * sheltering in them. Pull back and let go; some shots do more when tapped in the air. A fort is
 * cleared once every target is out, and shots left over score a bonus. A fort not cleared costs a
 * life and is tried again from its start; the game ends when the forts or the lives run out.
 *
 * The rules speak of the winter look (snowballs, ice, wood and stone, snowmen), a switch on the
 * title screen; the game's own look draws the same as data packets, glass, circuit boards and
 * steel, and bugs (see draw.ts). All in pixels of a [W] × [H] screen and seconds; the forts and
 * shots are dealt from the seed.
 */
export const W = 320
export const H = 180
export const GROUND = 160
/** Where the snowball sits in the slingshot's pouch, ready. */
export const SLING = { x: 46, y: 122 } as const
/** How far the pouch pulls back, and the speed a full pull flings at. */
export const MAX_PULL = 34
export const MAX_SPEED = 300
/** The physics' step: short, so quick snowballs do not pass through planks. */
const STEP = 1 / 120

export type Material = 'ice' | 'wood' | 'stone'
export const MATERIALS: Record<Material, { density: number; hp: number; points: number; friction: number }> = {
  ice: { density: 0.7, hp: 24, points: 50, friction: 0.5 },
  wood: { density: 0.9, hp: 55, points: 100, friction: 0.7 },
  stone: { density: 1.4, hp: 150, points: 150, friction: 0.8 },
}

/**
 * A plain snowball; one that splits into three when tapped; an iceball, heavy, that dashes ahead
 * when tapped and cracks ice; and one with a firecracker in it, which bursts when tapped or soon
 * after it lands.
 */
export type ShotKind = 'snow' | 'split' | 'ice' | 'boom'
export const SHOTS: Record<ShotKind, { r: number; density: number; hits: Record<Material, number> }> = {
  snow: { r: 4, density: 3.5, hits: { ice: 1, wood: 0.8, stone: 0.3 } },
  split: { r: 3.5, density: 3.5, hits: { ice: 1.4, wood: 0.6, stone: 0.25 } },
  ice: { r: 3.5, density: 6, hits: { ice: 2.5, wood: 0.7, stone: 0.35 } },
  boom: { r: 4.5, density: 3, hits: { ice: 0.8, wood: 0.6, stone: 0.3 } },
}
/** The three bits a split snowball breaks into. */
const SPLIT_R = 2.5
const HEAD = { r: 5, density: 0.8, hp: 20, points: 500 }
export const SHOT_BONUS = 1000
/** A hit slower than this does no harm, so a fort may settle and a snowman may roll. */
const HARMLESS = 85
/** Snowmen are softer: a smaller knock already hurts. */
const HEAD_HARMLESS = 45
/** Damage per unit of mass times speed over [HARMLESS]. */
const HARM = 1 / 30
const BLAST = { radius: 34, strength: 2200, damage: 110 }

export const RULES: Record<Level, { forts: number; lives: number; extra: number; storeys: number; heads: [number, number]; mix: Record<Material, number>; preview: number }> = {
  easy: { forts: 5, lives: 4, extra: 3, storeys: 2, heads: [2, 3], mix: { ice: 4, wood: 5, stone: 1 }, preview: 1.1 },
  medium: { forts: 6, lives: 3, extra: 2, storeys: 3, heads: [2, 4], mix: { ice: 3, wood: 5, stone: 2 }, preview: 0.6 },
  hard: { forts: 7, lives: 2, extra: 1, storeys: 4, heads: [3, 5], mix: { ice: 2, wood: 5, stone: 3 }, preview: 0.3 },
}

export type Role = 'ground' | 'block' | 'head' | 'ball'
export type Piece = {
  body: Body
  role: Role
  material?: Material
  shot?: ShotKind
  hp: number
  maxHp: number
  /** A firecracker's fuse, lit when it first lands: seconds left. */
  fuse?: number
}

/** What happened, for the screen to show: a block broken, a snowman out, a burst, the bonus. */
export type Event =
  | { kind: 'break'; x: number; y: number; material: Material; points: number }
  | { kind: 'head'; x: number; y: number; points: number }
  | { kind: 'boom'; x: number; y: number }
  | { kind: 'split' | 'dash' | 'launch' | 'thud'; x: number; y: number }
  | { kind: 'bonus'; points: number }

export type Phase = 'aim' | 'flying' | 'cleared' | 'failed' | 'over'

export type Game = {
  seed: string
  level: Level
  rules: (typeof RULES)[Level]
  /** The fort being played, from 0. */
  fort: number
  lives: number
  score: number
  /** The score when this fort began: a fort failed goes back to it. */
  fortStart: number
  world: World
  pieces: Map<number, Piece>
  /** The snowballs still to fling at this fort, the next first. */
  queue: ShotKind[]
  phase: Phase
  /** The snowball in the air (or its bits), and whether its trick is used or it has hit anything. */
  flying: Piece[]
  used: boolean
  landed: boolean
  /** Seconds since the fling, and since the last snowman went out. */
  since: number
  emptyFor: number
  /** Seconds left before the next fort, or the same fort again. */
  wait: number
  /** Where the snowball flew: this fling's and the last one's, as dots. */
  trail: { x: number; y: number }[]
  lastTrail: { x: number; y: number }[]
  won: boolean
  events: Event[]
  /** Physics time not yet stepped. */
  owed: number
  /** For the screen: the fort's own look, dealt with it. */
  scenery: number
}

export function newGame(seed: string, level: Level): Game {
  const rules = RULES[level]
  const game: Game = {
    seed, level, rules, fort: 0, lives: rules.lives, score: 0, fortStart: 0, world: newWorld(), pieces: new Map(), queue: [], phase: 'aim',
    flying: [], used: false, landed: false, since: 0, emptyFor: 0, wait: 0, trail: [], lastTrail: [], won: false, events: [], owed: 0, scenery: 0,
  }
  buildFort(game)
  return game
}

export const headsLeft = (game: Game) => [...game.pieces.values()].filter(piece => piece.role === 'head').length

function add(game: Game, role: Role, shape: Shape, x: number, y: number, extra: Partial<Piece> & { density: number; friction?: number; bounce?: number }) {
  const body = addBody(game.world, shape, x, y, extra.density, { friction: extra.friction, bounce: extra.bounce })
  const piece: Piece = { body, role, hp: extra.hp ?? 1, maxHp: extra.hp ?? 1, material: extra.material, shot: extra.shot }
  game.pieces.set(body.id, piece)
  return piece
}

type Plan = { kind: 'block'; x: number; y: number; hw: number; hh: number; material: Material } | { kind: 'head'; x: number; y: number }

/** A material, by the level's mix, a little harder in later forts. */
function material(random: Random, game: Game): Material {
  const mix = { ...game.rules.mix, stone: game.rules.mix.stone + game.fort * 0.4 }
  let roll = random.next() * (mix.ice + mix.wood + mix.stone)
  for (const name of ['ice', 'wood', 'stone'] as const) {
    roll -= mix[name]
    if (roll < 0) return name
  }
  return 'wood'
}

/**
 * Lays out the fort [game.fort] from the seed, the same each time it is tried: towers of storeys
 * (two posts and a plank, a snowman sheltering between), piles of blocks, sometimes on a rock; then
 * lets it settle and fall asleep.
 */
export function buildFort(game: Game) {
  const random = new Random(game.seed, `siege|${game.level}|${game.fort}`)
  game.world = newWorld()
  game.pieces = new Map()
  game.flying = []
  game.trail = []
  game.lastTrail = []
  game.scenery = random.int(1000)
  add(game, 'ground', { kind: 'box', hw: W, hh: 40 }, W / 2, GROUND + 40, { density: 0, friction: 0.9 })
  // A rock to build on, now and then.
  let rock: { from: number; to: number; top: number } | undefined
  if (game.fort > 0 && random.next() < 0.4) {
    const from = 200 + random.int(40)
    const to = Math.min(306, from + 50 + random.int(50))
    const height = 8 + random.int(4) * 5
    rock = { from, to, top: GROUND - height }
    add(game, 'ground', { kind: 'box', hw: (to - from) / 2, hh: height / 2 + 20 }, (from + to) / 2, GROUND - height / 2 + 20, { density: 0, friction: 0.9 })
  }
  const plans: Plan[] = []
  const roofs: { x: number; y: number }[] = []
  let x = 168 + random.int(20)
  const storeyMost = Math.min(game.rules.storeys, 1 + Math.ceil((game.fort + 1) / 2))
  while (x < 290) {
    const kind = random.next() < 0.7 ? 'tower' : 'pile'
    const width = kind === 'tower' ? 30 + random.int(4) * 4 : 26
    if (x + width > 312) break
    let base = GROUND
    if (rock && x + width > rock.from && x < rock.to) {
      if (x >= rock.from && x + width <= rock.to) base = rock.top
      else {
        // Never half on the rock: up onto it, or on past it.
        x = x < rock.from ? rock.from : rock.to + 3
        continue
      }
    }
    if (kind === 'tower') tower(random, game, plans, roofs, x, width, base, 1 + random.int(storeyMost))
    else pile(random, game, plans, roofs, x, base)
    x += width + 3 + random.int(9)
  }
  // As many snowmen as the level wants: on roofs where too few, the extra ones taken away.
  const [least, most] = game.rules.heads
  let heads = plans.filter(plan => plan.kind === 'head')
  const free = [...roofs]
  while (heads.length < least && free.length) {
    const roof = free.splice(random.int(free.length), 1)[0]!
    plans.push({ kind: 'head', x: roof.x, y: roof.y - HEAD.r })
    heads = plans.filter(plan => plan.kind === 'head')
  }
  while (heads.length > most) {
    const gone = heads.splice(random.int(heads.length), 1)[0]!
    plans.splice(plans.indexOf(gone), 1)
  }
  for (const plan of plans) {
    if (plan.kind === 'head') add(game, 'head', { kind: 'circle', r: HEAD.r }, plan.x, plan.y, { density: HEAD.density, hp: HEAD.hp, friction: 0.6 })
    else {
      const look = MATERIALS[plan.material]
      add(game, 'block', { kind: 'box', hw: plan.hw, hh: plan.hh }, plan.x, plan.y, { density: look.density, hp: look.hp, material: plan.material, friction: look.friction })
    }
  }
  // Let it settle, harmlessly, then hold still until hit.
  for (let n = 0; n < 240; n++) stepWorld(game.world, STEP)
  sleepAll(game.world)
  // The snowballs: one for each snowman and a few spare, the first a plain one.
  const count = headsLeft(game) + game.rules.extra
  const stones = plans.filter(plan => plan.kind === 'block' && plan.material === 'stone').length
  const ices = plans.filter(plan => plan.kind === 'block' && plan.material === 'ice').length
  const weights: Record<ShotKind, number> = { snow: 3, split: 2, ice: 1 + ices * 0.3, boom: 1 + stones * 0.4 }
  game.queue = ['snow']
  while (game.queue.length < count) {
    let roll = random.next() * (weights.snow + weights.split + weights.ice + weights.boom)
    for (const name of ['snow', 'split', 'ice', 'boom'] as const) {
      roll -= weights[name]
      if (roll < 0) {
        game.queue.push(game.fort === 0 && name !== 'split' ? 'snow' : name)
        break
      }
    }
  }
  game.phase = 'aim'
  game.fortStart = game.score
}

function tower(random: Random, game: Game, plans: Plan[], roofs: { x: number; y: number }[], left: number, width: number, base: number, storeys: number) {
  const middle = left + width / 2
  let gap = width - 16
  for (let storey = 0; storey < storeys; storey++) {
    const height = 14 + random.int(2) * 4
    const stuff = material(random, game)
    const post = gap / 2 + 3
    plans.push({ kind: 'block', x: middle - post, y: base - height / 2, hw: 3, hh: height / 2, material: stuff })
    plans.push({ kind: 'block', x: middle + post, y: base - height / 2, hw: 3, hh: height / 2, material: stuff })
    if (random.next() < 0.6) plans.push({ kind: 'head', x: middle, y: base - HEAD.r })
    const roof = material(random, game)
    plans.push({ kind: 'block', x: middle, y: base - height - 2, hw: (gap + 16) / 2, hh: 2, material: roof })
    base -= height + 4
    // Higher storeys may be narrower.
    if (gap >= 22 && random.next() < 0.5) gap -= 8
  }
  // A block on top, or room for a snowman.
  if (random.next() < 0.3) plans.push({ kind: 'block', x: middle, y: base - 4, hw: 4, hh: 4, material: material(random, game) })
  else roofs.push({ x: middle, y: base })
}

function pile(random: Random, game: Game, plans: Plan[], roofs: { x: number; y: number }[], left: number, base: number) {
  const stuff = material(random, game)
  const rows = 2 + random.int(2)
  for (let row = 0; row < rows; row++) {
    const count = 3 - row
    if (count <= 0) break
    for (let n = 0; n < count; n++) plans.push({ kind: 'block', x: left + 5 + row * 4.5 + n * 9 + 4, y: base - row * 8 - 4, hw: 4, hh: 4, material: row === 0 ? stuff : material(random, game) })
  }
  roofs.push({ x: left + 18, y: base - rows * 8 })
}

/** Where the pouch is, pulled by [dx], [dy] from its rest: no further than [MAX_PULL]. */
export function pouch(dx: number, dy: number) {
  const length = Math.hypot(dx, dy)
  const k = length > MAX_PULL ? MAX_PULL / length : 1
  return { x: SLING.x + dx * k, y: SLING.y + dy * k }
}

/** The speed a pull flings at: away from the pull, the stronger the further; none for a short one. */
export function flingSpeed(dx: number, dy: number): { vx: number; vy: number } | undefined {
  const length = Math.hypot(dx, dy)
  if (length < 5) return undefined
  const k = Math.min(1, length / MAX_PULL) * MAX_SPEED
  return { vx: (-dx / length) * k, vy: (-dy / length) * k }
}

/** Where a snowball flung by this pull would be over the first [seconds], as dots. */
export function preview(dx: number, dy: number, seconds: number) {
  const speed = flingSpeed(dx, dy)
  if (!speed) return []
  const from = pouch(dx, dy)
  const dots: { x: number; y: number }[] = []
  for (let t = 0.06; t <= seconds; t += 0.06) dots.push({ x: from.x + speed.vx * t, y: from.y + speed.vy * t + (300 * t * t) / 2 })
  return dots
}

/** Flings the next snowball by the pull [dx], [dy]; false if it cannot be now. */
export function fling(game: Game, dx: number, dy: number): boolean {
  if (game.phase !== 'aim' || !game.queue.length) return false
  const speed = flingSpeed(dx, dy)
  if (!speed) return false
  // The snowballs of the shot before melt away.
  for (const piece of [...game.pieces.values()]) if (piece.role === 'ball') take(game, piece)
  const kind = game.queue.shift()!
  const from = pouch(dx, dy)
  const shot = SHOTS[kind]
  const ball = add(game, 'ball', { kind: 'circle', r: shot.r }, from.x, from.y, { density: shot.density, shot: kind, friction: 0.5, bounce: 0.25 })
  ball.body.vx = speed.vx
  ball.body.vy = speed.vy
  game.flying = [ball]
  game.used = false
  game.landed = false
  game.since = 0
  game.emptyFor = 0
  game.lastTrail = game.trail
  game.trail = []
  game.phase = 'flying'
  game.events.push({ kind: 'launch', x: from.x, y: from.y })
  return true
}

/** Whether the snowball in the air has a trick left to do. */
export function canTrick(game: Game) {
  const ball = game.flying[0]
  if (game.phase !== 'flying' || game.used || !ball || !game.pieces.has(ball.body.id)) return false
  if (ball.shot === 'boom') return true
  return (ball.shot === 'split' || ball.shot === 'ice') && !game.landed
}

/** The snowball's trick, on a tap: split, dash or burst. */
export function trick(game: Game): boolean {
  if (!canTrick(game)) return false
  const ball = game.flying[0]!
  const { x, y, vx, vy } = ball.body
  game.used = true
  if (ball.shot === 'split') {
    take(game, ball)
    game.flying = [-0.22, 0, 0.22].map(turn => {
      const bit = add(game, 'ball', { kind: 'circle', r: SPLIT_R }, x + Math.sin(turn) * 4, y - Math.cos(turn) * 0, { density: SHOTS.split.density, shot: 'split', friction: 0.5, bounce: 0.25 })
      const c = Math.cos(turn)
      const s = Math.sin(turn)
      bit.body.vx = vx * c - vy * s
      bit.body.vy = vx * s + vy * c
      return bit
    })
    game.events.push({ kind: 'split', x, y })
  } else if (ball.shot === 'ice') {
    ball.body.vx = vx * 1.8
    ball.body.vy = vy * 1.8
    game.events.push({ kind: 'dash', x, y })
  } else burst(game, ball)
  return true
}

function burst(game: Game, ball: Piece) {
  const { x, y } = ball.body
  take(game, ball)
  game.used = true
  game.events.push({ kind: 'boom', x, y })
  for (const { body, share } of blast(game.world, x, y, BLAST.radius, BLAST.strength)) {
    const piece = game.pieces.get(body.id)
    if (piece) hurt(game, piece, BLAST.damage * share * (piece.material === 'stone' ? 0.7 : 1))
  }
}

/** Takes a piece out of the fort without a word. */
function take(game: Game, piece: Piece) {
  removeBody(game.world, piece.body)
  game.pieces.delete(piece.body.id)
}

function hurt(game: Game, piece: Piece, damage: number) {
  if (piece.role !== 'block' && piece.role !== 'head') return
  if (!game.pieces.has(piece.body.id) || damage <= 0) return
  piece.hp -= damage
  if (piece.hp > 0) return
  knockOut(game, piece)
}

function knockOut(game: Game, piece: Piece) {
  const { x, y } = piece.body
  take(game, piece)
  if (piece.role === 'head') {
    game.score += HEAD.points
    game.events.push({ kind: 'head', x, y, points: HEAD.points })
  } else if (piece.material) {
    const points = MATERIALS[piece.material].points
    game.score += points
    game.events.push({ kind: 'break', x, y, material: piece.material, points })
  }
}

/** What a hit by [other] does to [piece]: a snowball by its kind against the material. */
function harm(piece: Piece, other: Piece | undefined, speed: number, mass: number) {
  const over = speed - (piece.role === 'head' ? HEAD_HARMLESS : HARMLESS)
  if (over <= 0) return 0
  let damage = mass * over * HARM
  if (other?.role === 'ball' && other.shot && piece.material) damage *= SHOTS[other.shot].hits[piece.material]
  return damage
}

function substep(game: Game) {
  stepWorld(game.world, STEP)
  // The hardest hit between each two, once.
  const hits = new Map<string, { a: Body; b: Body; speed: number; mass: number }>()
  for (const impact of game.world.impacts) {
    const key = `${impact.a.id}:${impact.b.id}`
    const before = hits.get(key)
    if (!before || before.speed * before.mass < impact.speed * impact.mass) hits.set(key, impact)
  }
  for (const { a, b, speed, mass } of hits.values()) {
    const pa = game.pieces.get(a.id)
    const pb = game.pieces.get(b.id)
    for (const [piece, other] of [[pa, pb], [pb, pa]] as const) {
      if (!piece) continue
      if (piece.role === 'ball' && game.flying.includes(piece) && other?.role !== 'ball') {
        if (!game.landed && speed > 40) game.events.push({ kind: 'thud', x: piece.body.x, y: piece.body.y })
        game.landed = true
        if (piece.shot === 'boom' && piece.fuse === undefined && !game.used) piece.fuse = 1.2
      }
      hurt(game, piece, harm(piece, other, speed, mass))
    }
  }
  // What falls off the screen is out.
  for (const piece of [...game.pieces.values()]) {
    const { x, y } = piece.body
    if (x > -30 && x < W + 30 && y < H + 30) continue
    if (piece.role === 'head' || piece.role === 'block') knockOut(game, piece)
    else take(game, piece)
  }
}

/** Runs the game on by [dt] seconds. */
export function step(game: Game, dt: number) {
  if (game.phase === 'over') return
  game.owed = Math.min(game.owed + dt, 0.1)
  while (game.owed >= STEP) {
    game.owed -= STEP
    substep(game)
    for (const ball of game.flying) {
      if (ball.fuse === undefined || !game.pieces.has(ball.body.id)) continue
      ball.fuse -= STEP
      if (ball.fuse <= 0 && !game.used) burst(game, ball)
    }
  }
  const lead = game.flying.find(ball => game.pieces.has(ball.body.id))
  if (game.phase === 'flying') {
    game.since += dt
    if (lead && !game.landed) {
      const last = game.trail[game.trail.length - 1]
      if (!last || Math.hypot(lead.body.x - last.x, lead.body.y - last.y) > 6) game.trail.push({ x: lead.body.x, y: lead.body.y })
    }
    const heads = headsLeft(game)
    if (heads === 0) game.emptyFor += dt
    const pendingFuse = game.flying.some(ball => ball.fuse !== undefined && !game.used && game.pieces.has(ball.body.id))
    if ((heads === 0 && (game.emptyFor > 1.6 || calm(game.world))) || (!pendingFuse && game.since > 0.8 && calm(game.world)) || game.since > 10) settle(game)
  } else if (game.phase === 'cleared' || game.phase === 'failed') {
    game.wait -= dt
    if (game.wait > 0) return
    if (game.phase === 'cleared') {
      game.fort++
      if (game.fort >= game.rules.forts) {
        game.won = true
        game.phase = 'over'
        return
      }
    } else {
      game.lives--
      if (game.lives <= 0) {
        game.phase = 'over'
        return
      }
      game.score = game.fortStart
    }
    buildFort(game)
  }
}

/** The fling is over: the fort cleared, failed, or the next snowball. */
function settle(game: Game) {
  game.flying = []
  if (headsLeft(game) === 0) {
    const bonus = game.queue.length * SHOT_BONUS
    game.score += bonus
    if (bonus) game.events.push({ kind: 'bonus', points: bonus })
    game.phase = 'cleared'
    game.wait = 2.2
  } else if (!game.queue.length) {
    game.phase = 'failed'
    game.wait = 2.2
  } else game.phase = 'aim'
}
