import type { Level } from '../registry'

/**
 * Pixel Pinball: one table of 192 × 320 pixels seen from above, tilted so the ball rolls down, laid
 * out as real tables are. The ball is shot from the lane on the right round the top arch; softly it
 * drops into three top lanes over three pop bumpers (the blinking lane is a skill shot). The left
 * orbit, with a spinner in it, takes the ball round the arch to the pops. A ramp from the middle
 * rises over the left side and brings the ball back on a wire to the left inlane. A scoop on the
 * left, a bank of three drop targets on the right; slingshots, inlanes and outlanes on both sides,
 * a kickback in the left outlane.
 *
 * The rules: the top lanes, all lit, raise the bonus multiplier and relight the kickback; the
 * flippers move the lit lanes. A bank of drop targets, or two orbits, light a lock at the scoop;
 * two balls locked start a three-ball multiball, when the ramp pays a jackpot that grows each time
 * and, after two, the scoop a super jackpot; the orbit adds a ball once. Every third bank of
 * targets lights an extra ball on the ramp. Thirty spins light a mystery award at the scoop. Three
 * ramps start a hurry-up the orbit collects; forty pops a pop frenzy. Multiball, hurry-up and
 * frenzy all played light Supernova at the scoop, the wizard mode. Shots made one right after
 * another are combos. When a ball drains, its bonus is counted, times the multiplier. Pixels and seconds throughout, in the table's own coordinates.
 */
export const WIDTH = 192
export const HEIGHT = 320
export const BALL_R = 4
const MAX_SPEED = 560

export type Vec = { x: number; y: number }
const v = (x: number, y: number): Vec => ({ x, y })

/** A wall: a capsule from [a] to [b], [r] thick; slingshots kick from it, the flap only stops balls coming from the table. */
export type Wall = { a: Vec; b: Vec; r: number; bounce: number; kind?: 'sling' | 'flap' | 'gate' }
export type Bumper = Vec & { r: number; lit: number }
export type Flipper = { side: 'left' | 'right'; pivot: Vec; length: number; rest: number; up: number; angle: number; omega: number; pressed: boolean }
export type Ball = {
  x: number; y: number; vx: number; vy: number
  inLane: boolean
  /** While on the ramp: how far along it, and how fast (forward positive). */
  ramp?: { s: number; u: number }
  /** Held in the scoop until then. */
  heldUntil?: number
  /** Where it was a while ago, to find it stuck. */
  still: { x: number; y: number; since: number }
  trail: Vec[]
}

// ---- The table ----

/** Points of an arc round a centre, from angle [from] to [to] in [steps]. */
function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): Vec[] {
  return Array.from({ length: steps + 1 }, (_, n) => {
    const angle = from + ((to - from) * n) / steps
    return v(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r)
  })
}
const chain = (points: Vec[], r = 1, bounce = 0.4): Wall[] => points.slice(1).map((point, n) => ({ a: points[n]!, b: point, r, bounce }))

export const ARCH = { x: 96, y: 96, r: 92 }
export const OUTER_ARC = arc(96, 96, 92, Math.PI, 2 * Math.PI, 44)
/** The left orbit's inner wall: up the left side and round under the top-left of the arch. */
export const INNER_ARC = [v(20, 182), ...arc(96, 96, 76, Math.PI, 1.42 * Math.PI, 26)]
export const LANE_X = 172
export const PLUNGER = v(180, 308)
export const FLAP = { a: v(172, 112), b: v(187, 82) }
/** The one-way gate at the top of the left orbit: a ball shot up the orbit passes, one coming round the arch from the right is turned back. */
export const GATE = { a: v(77, 23), b: v(73, 5) }
export const LEFT_WALL = [v(4, 96), v(4, 276), v(42, 318)]
export const RIGHT_WALL = [v(LANE_X, 276), v(134, 318)]
export const LEFT_GUIDE = [v(22, 224), v(22, 262), v(57, 276)]
export const RIGHT_GUIDE = [v(154, 224), v(154, 262), v(119, 276)]
export const LEFT_SLING = [v(38, 206), v(38, 246), v(52, 256)] as const
export const RIGHT_SLING = [v(138, 206), v(138, 246), v(124, 256)] as const
export const POSTS: readonly Vec[] = [v(22, 222), v(154, 222)]
export const LANE_POSTS = [112, 126, 140, 154]
export const POST_SPAN = [44, 60] as const
export const LANES: readonly Vec[] = [v(119, 54), v(133, 54), v(147, 54)]
export const TARGETS: readonly Vec[] = [v(160, 146), v(160, 159), v(160, 172)]
export const TARGET_LENGTH = 10
export const SCOOP = v(50, 132)
export const SPINNER_Y = 170
export const ORBIT_TOP = v(96, 9)
export const KICKBACK = { left: 4, right: 22, top: 240, bottom: 258 }
export const FLIPPER_Y = 288
/** The ramp: from its mouth in the middle up over the left side, then down a wire to the left inlane. */
export const RAMP: readonly Vec[] = [v(88, 178), v(87, 146), v(82, 118), v(71, 98), v(56, 88), v(42, 92), v(33, 106), v(30, 128), v(30, 160), v(30, 192), v(30, 230)]
const RAMP_LENGTHS = RAMP.slice(1).map((point, n) => Math.hypot(point.x - RAMP[n]!.x, point.y - RAMP[n]!.y))
export const RAMP_LENGTH = RAMP_LENGTHS.reduce((sum, each) => sum + each, 0)

export function walls(): Wall[] {
  return [
    ...chain(OUTER_ARC, 1.2),
    ...chain(LEFT_WALL, 1.2),
    ...chain(RIGHT_WALL, 1.2),
    ...chain([v(188, 96), v(188, HEIGHT + 10)], 1.2),
    ...chain([v(LANE_X, FLAP.a.y), v(LANE_X, HEIGHT + 10)], 1.2),
    { a: FLAP.a, b: FLAP.b, r: 1, bounce: 0.3, kind: 'flap' },
    { a: GATE.a, b: GATE.b, r: 1, bounce: 0.25, kind: 'gate' },
    ...chain(INNER_ARC, 1.2),
    // The slingshots: back and bottom dead, the inner edge kicks.
    ...chain([LEFT_SLING[0], LEFT_SLING[1], LEFT_SLING[2]], 1.5, 0.3),
    { a: LEFT_SLING[0], b: LEFT_SLING[2], r: 1.5, bounce: 0.5, kind: 'sling' },
    ...chain([RIGHT_SLING[0], RIGHT_SLING[1], RIGHT_SLING[2]], 1.5, 0.3),
    { a: RIGHT_SLING[2], b: RIGHT_SLING[0], r: 1.5, bounce: 0.5, kind: 'sling' },
    // The guides from the inlanes to the flippers, and the rubber posts between inlane and outlane.
    ...chain(LEFT_GUIDE, 1.2),
    ...chain(RIGHT_GUIDE, 1.2),
    ...POSTS.map((post): Wall => ({ a: post, b: post, r: 2.5, bounce: 0.55 })),
    // Posts between the top lanes.
    ...LANE_POSTS.map((x): Wall => ({ a: v(x, POST_SPAN[0]), b: v(x, POST_SPAN[1]), r: 1.5, bounce: 0.4 })),
  ]
}

export function flippers(): Flipper[] {
  return [
    { side: 'left', pivot: v(54, FLIPPER_Y), length: 30, rest: 0.5, up: -0.45, angle: 0.5, omega: 0, pressed: false },
    { side: 'right', pivot: v(122, FLIPPER_Y), length: 30, rest: Math.PI - 0.5, up: Math.PI + 0.45, angle: Math.PI - 0.5, omega: 0, pressed: false },
  ]
}
export const tipOf = (flipper: Flipper) => v(flipper.pivot.x + Math.cos(flipper.angle) * flipper.length, flipper.pivot.y + Math.sin(flipper.angle) * flipper.length)
export const FLIPPER_R = { pivot: 5, tip: 2.5 }

// ---- The game ----

export const RULES: Record<Level, { balls: number; gravity: number; save: number }> = {
  easy: { balls: 5, gravity: 225, save: 12 },
  medium: { balls: 3, gravity: 255, save: 8 },
  hard: { balls: 3, gravity: 290, save: 5 },
}

/** Something that happened, for the screen to show: lights, sparks, words on the display. */
export type Event = { kind: string; x: number; y: number; points?: number; value?: number }

export type Tally = { ramps: number; orbits: number; lanes: number; targets: number; bumpers: number; spins: number }

export type Pinball = {
  level: Level
  walls: Wall[]
  flippers: Flipper[]
  bumpers: Bumper[]
  balls: Ball[]
  time: number
  score: number
  ball: number
  ballsLeft: number
  extraBalls: number
  bonusX: number
  lanes: boolean[]
  skillLane: number
  skillUntil: number
  targets: boolean[]
  banks: number
  lockLit: boolean
  locked: number
  multiball: boolean
  jackpot: number
  jackpots: number
  superLit: boolean
  extraLit: boolean
  kickback: boolean
  saveUntil: number
  saveArmed: boolean
  /** The modes: a hurry-up counting down until the orbit collects it, pop frenzy, double scoring, and Supernova, the wizard mode. */
  hurryValue: number
  hurryUntil: number
  frenzyUntil: number
  doubleUntil: number
  novaUntil: number
  novaLit: boolean
  mysteryLit: boolean
  /** Whether the orbit can still add a ball to this multiball. */
  addABall: boolean
  /** Counted towards the next mystery (spins), frenzy (pops), hurry-up (ramps), lock (orbits). */
  counts: { spins: number; pops: number; ramps: number; orbits: number }
  /** The modes played since the last Supernova: all three light it. */
  played: { multiball: boolean; hurry: boolean; frenzy: boolean }
  mysteries: number
  /** Balls still to come out of the scoop when multiball starts. */
  toEject: number
  nextEject: number
  lastShot: number
  combo: number
  /** What this ball counts towards its bonus. */
  tally: Tally
  /** The bonus being counted after a drain, until then. */
  bonusUntil: number
  charge: number
  charging: boolean
  spinner: number
  slingKick: { left: number; right: number }
  cooldowns: Record<string, number>
  events: Event[]
  over: boolean
}

const emptyTally = (): Tally => ({ ramps: 0, orbits: 0, lanes: 0, targets: 0, bumpers: 0, spins: 0 })
const newBall = (time: number): Ball => ({ x: PLUNGER.x, y: PLUNGER.y, vx: 0, vy: 0, inLane: true, still: { x: PLUNGER.x, y: PLUNGER.y, since: time }, trail: [] })

export function newPinball(level: Level): Pinball {
  return {
    level, walls: walls(), flippers: flippers(),
    bumpers: [{ x: 121, y: 88, r: 10, lit: 0 }, { x: 150, y: 86, r: 10, lit: 0 }, { x: 136, y: 112, r: 10, lit: 0 }],
    balls: [newBall(0)], time: 0, score: 0, ball: 1, ballsLeft: RULES[level].balls - 1, extraBalls: 0, bonusX: 1,
    lanes: [false, false, false], skillLane: 1, skillUntil: 0, targets: [true, true, true], banks: 0,
    lockLit: level === 'easy', locked: 0, multiball: false, jackpot: 50000, jackpots: 0, superLit: false, extraLit: false, kickback: true,
    hurryValue: 0, hurryUntil: 0, frenzyUntil: 0, doubleUntil: 0, novaUntil: 0, novaLit: false, mysteryLit: false, addABall: false,
    counts: { spins: 0, pops: 0, ramps: 0, orbits: 0 }, played: { multiball: false, hurry: false, frenzy: false }, mysteries: 0,
    saveUntil: 0, saveArmed: true, toEject: 0, nextEject: 0, lastShot: -10, combo: 0, tally: emptyTally(), bonusUntil: 0,
    charge: 0, charging: false, spinner: 0, slingKick: { left: 0, right: 0 }, cooldowns: {}, events: [], over: false,
  }
}

/** What every award is multiplied by now: double scoring, and Supernova. */
export const scoring = (game: Pinball) => (game.time < game.doubleUntil ? 2 : 1) * (game.time < game.novaUntil ? 2 : 1)
export const frenzy = (game: Pinball) => game.time < game.frenzyUntil
export const supernova = (game: Pinball) => game.time < game.novaUntil

function award(game: Pinball, kind: string, points: number, at: Vec) {
  points *= scoring(game)
  game.score += points
  game.events.push({ kind, x: at.x, y: at.y, points })
}
const say = (game: Pinball, kind: string, value?: number) => game.events.push({ kind, x: WIDTH / 2, y: HEIGHT / 2, value })

/** True once in [wait] seconds for [key]: a sensor touched again and again counts once. */
function ready(game: Pinball, key: string, wait: number) {
  if ((game.cooldowns[key] ?? -1) > game.time) return false
  game.cooldowns[key] = game.time + wait
  return true
}

/** A major shot (ramp, orbit, scoop): a combo if it follows another within three seconds. */
function shot(game: Pinball, at: Vec) {
  if (game.time - game.lastShot < 3) {
    game.combo++
    award(game, 'combo', 5000 * game.combo, at)
    say(game, 'comboSay', game.combo + 1)
  } else game.combo = 0
  game.lastShot = game.time
}

const waitingBall = (game: Pinball) => game.balls.find(ball => ball.inLane && ball.vy === 0 && ball.y >= PLUNGER.y - 1)
/** Whether the only ball waits at the plunger. */
export const ballWaiting = (game: Pinball) => !!waitingBall(game) && game.balls.length === 1

export function setPlunger(game: Pinball, pulling: boolean) {
  if (pulling) {
    if (waitingBall(game)) game.charging = true
    return
  }
  if (!game.charging) return
  game.charging = false
  const ball = waitingBall(game)
  if (ball) {
    ball.vy = -(250 + 360 * game.charge)
    if (game.saveArmed) {
      game.saveUntil = game.time + RULES[game.level].save
      game.saveArmed = false
      game.skillUntil = game.time + 5
    }
  }
  game.charge = 0
}

export function setFlipper(game: Pinball, side: 'left' | 'right', pressed: boolean) {
  const flipper = game.flippers.find(each => each.side === side)!
  if (pressed && !flipper.pressed) {
    // Lane change: the lit lanes (and the skill lane, before the launch) move with the flipper.
    const shift = side === 'left' ? 1 : 2
    game.lanes = game.lanes.map((_, n) => game.lanes[(n + shift) % 3]!)
    if (ballWaiting(game)) game.skillLane = (game.skillLane + (side === 'left' ? 2 : 1)) % 3
  }
  flipper.pressed = pressed
}

// ---- Physics ----

/** Pushes the ball out of a capsule from [a] (radius [ra]) to [b] ([rb]), bouncing it against the surface's own motion. The normal, if it touched. */
function collideCapsule(ball: Ball, a: Vec, b: Vec, ra: number, rb: number, bounce: number, surface?: (p: Vec) => Vec): Vec | undefined {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const length2 = abx * abx + aby * aby
  const t = length2 ? Math.max(0, Math.min(1, ((ball.x - a.x) * abx + (ball.y - a.y) * aby) / length2)) : 0
  const px = a.x + abx * t
  const py = a.y + aby * t
  const reach = BALL_R + ra + (rb - ra) * t
  let dx = ball.x - px
  let dy = ball.y - py
  const distance = Math.hypot(dx, dy)
  if (distance >= reach) return undefined
  if (distance < 1e-6) {
    dx = -aby || 0
    dy = abx || -1
  }
  const norm = Math.hypot(dx, dy)
  dx /= norm
  dy /= norm
  ball.x = px + dx * reach
  ball.y = py + dy * reach
  const s = surface?.(v(px, py)) ?? v(0, 0)
  const relative = (ball.vx - s.x) * dx + (ball.vy - s.y) * dy
  if (relative < 0) {
    ball.vx -= (1 + bounce) * relative * dx
    ball.vy -= (1 + bounce) * relative * dy
  }
  return v(dx, dy)
}

function rampPoint(s: number): { at: Vec; dir: Vec } {
  let left = Math.max(0, Math.min(RAMP_LENGTH, s))
  for (let n = 0; n < RAMP_LENGTHS.length; n++) {
    const length = RAMP_LENGTHS[n]!
    if (left <= length || n === RAMP_LENGTHS.length - 1) {
      const a = RAMP[n]!
      const b = RAMP[n + 1]!
      const t = Math.min(1, left / length)
      return { at: v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t), dir: v((b.x - a.x) / length, (b.y - a.y) / length) }
    }
    left -= length
  }
  return { at: RAMP[0]!, dir: v(0, -1) }
}

/** Moves the table on by [dt] seconds. */
export function step(game: Pinball, dt: number) {
  if (game.over) return
  game.time += dt
  game.events = []
  if (game.charging) game.charge = Math.min(1, game.charge + dt * 1.1)
  game.spinner = Math.max(0, game.spinner - dt * 0.8)
  game.slingKick.left = Math.max(0, game.slingKick.left - dt)
  game.slingKick.right = Math.max(0, game.slingKick.right - dt)
  for (const bumper of game.bumpers) bumper.lit = Math.max(0, bumper.lit - dt)
  if (game.bonusUntil) {
    if (game.time >= game.bonusUntil) nextBall(game)
    return
  }
  const rules = RULES[game.level]
  const steps = 14
  const h = dt / steps
  for (let n = 0; n < steps; n++) {
    for (const flipper of game.flippers) {
      const target = flipper.pressed ? flipper.up : flipper.rest
      const turn = (flipper.pressed ? 21 : 13) * h
      const before = flipper.angle
      flipper.angle = Math.abs(target - flipper.angle) <= turn ? target : flipper.angle + Math.sign(target - flipper.angle) * turn
      flipper.omega = (flipper.angle - before) / h
    }
    for (const ball of [...game.balls]) moveBall(game, ball, h, rules.gravity)
  }
  for (const ball of game.balls) {
    ball.trail.unshift(v(ball.x, ball.y))
    ball.trail.length = Math.min(ball.trail.length, 4)
    if (ball.heldUntil !== undefined && game.time >= ball.heldUntil) kickOut(game, ball)
    searchIfStuck(game, ball)
  }
  timeModes(game, dt)
  // Multiball: the balls come out of the scoop one by one.
  if (game.toEject && game.time >= game.nextEject) {
    game.toEject--
    game.nextEject = game.time + 0.45
    const ball = newBall(game.time)
    ball.inLane = false
    kickOut(game, ball)
    game.balls.push(ball)
  }
  drain(game)
}

function kickOut(game: Pinball, ball: Ball) {
  ball.heldUntil = undefined
  ball.x = SCOOP.x + 6
  ball.y = SCOOP.y + 4
  ball.vx = 95 + Math.sin(game.time * 7) * 20
  ball.vy = 40
  ball.still = { x: ball.x, y: ball.y, since: game.time }
  game.events.push({ kind: 'kickout', x: SCOOP.x, y: SCOOP.y })
}

/** A ball that has not moved for a while (wedged somewhere) is given a kick, as a real machine's ball search does. */
function searchIfStuck(game: Pinball, ball: Ball) {
  if (ball.heldUntil !== undefined || ball.ramp || (ball.inLane && ball.vy === 0)) {
    ball.still = { x: ball.x, y: ball.y, since: game.time }
    return
  }
  if (Math.hypot(ball.x - ball.still.x, ball.y - ball.still.y) > 3) {
    ball.still = { x: ball.x, y: ball.y, since: game.time }
    return
  }
  const cradled = game.flippers.some(flipper => flipper.pressed && Math.hypot(ball.x - flipper.pivot.x, ball.y - flipper.pivot.y) < flipper.length + 8)
  if (!cradled && game.time - ball.still.since > 4) {
    ball.vx += (Math.sin(game.time * 13) > 0 ? 1 : -1) * 120
    ball.vy -= 200
    ball.still = { x: ball.x, y: ball.y, since: game.time }
    game.events.push({ kind: 'search', x: ball.x, y: ball.y })
  }
}

function moveBall(game: Pinball, ball: Ball, h: number, gravity: number) {
  if (ball.heldUntil !== undefined) return
  if (ball.inLane && ball.vy === 0) return
  if (ball.ramp) return rideRamp(game, ball, h)
  const px = ball.x
  const py = ball.y
  ball.vy += gravity * h
  ball.x += ball.vx * h
  ball.y += ball.vy * h

  for (const wall of game.walls) {
    if (wall.kind === 'flap' && ball.inLane) continue
    if (wall.kind === 'gate' && ball.vx > 0) continue
    const normal = collideCapsule(ball, wall.a, wall.b, wall.r, wall.r, wall.bounce)
    if (normal && wall.kind === 'sling') {
      const left = wall.a === LEFT_SLING[0]
      if (ready(game, left ? 'slingL' : 'slingR', 0.12)) {
        ball.vx += normal.x * 150
        ball.vy += normal.y * 150
        game.slingKick[left ? 'left' : 'right'] = 0.12
        award(game, 'sling', frenzy(game) ? 1000 : 30, ball)
      }
    }
  }
  for (const flipper of game.flippers) {
    const omega = flipper.omega
    collideCapsule(ball, flipper.pivot, tipOf(flipper), FLIPPER_R.pivot, FLIPPER_R.tip, 0.15, p => v(-omega * (p.y - flipper.pivot.y), omega * (p.x - flipper.pivot.x)))
  }
  game.bumpers.forEach((bumper, index) => {
    const normal = collideCapsule(ball, bumper, bumper, bumper.r, bumper.r, 0.5)
    if (!normal) return
    const out = ball.vx * normal.x + ball.vy * normal.y
    if (out < 175) {
      ball.vx += normal.x * (175 - out)
      ball.vy += normal.y * (175 - out)
    }
    if (ready(game, `bumper${index}`, 0.06)) {
      bumper.lit = 0.18
      game.tally.bumpers++
      award(game, 'bumper', frenzy(game) ? 2500 : 100, bumper)
      if (!frenzy(game) && !game.multiball && ++game.counts.pops >= 40) startFrenzy(game)
    }
  })
  TARGETS.forEach((target, index) => {
    if (game.targets[index] && collideCapsule(ball, target, v(target.x, target.y + TARGET_LENGTH), 1, 1, 0.3)) hitTarget(game, index)
  })
  sensors(game, ball, py)
  void px

  const speed = Math.hypot(ball.vx, ball.vy)
  if (speed > MAX_SPEED) {
    ball.vx *= MAX_SPEED / speed
    ball.vy *= MAX_SPEED / speed
  }
  if (ball.x > LANE_X && ball.y > FLAP.a.y) ball.inLane = true
  else if (ball.y < 70) ball.inLane = false
  if (ball.inLane && ball.y >= PLUNGER.y && ball.vy > 0) {
    ball.x = PLUNGER.x
    ball.y = PLUNGER.y
    ball.vx = 0
    ball.vy = 0
  }
}

function hitTarget(game: Pinball, index: number) {
  game.targets[index] = false
  game.tally.targets++
  award(game, 'target', 500, TARGETS[index]!)
  if (game.targets.some(Boolean)) return
  game.banks++
  award(game, 'bank', 2500, TARGETS[1]!)
  game.targets = [true, true, true]
  if (!game.multiball && game.locked < 2 && !game.lockLit) {
    game.lockLit = true
    say(game, 'lockLit')
  }
  if (game.banks % 3 === 0 && !game.extraLit) {
    game.extraLit = true
    say(game, 'extraLit')
  }
}

function sensors(game: Pinball, ball: Ball, py: number) {
  // The ramp's mouth: a ball going up it fast enough rides up.
  const mouth = RAMP[0]!
  if (ball.vy < -100 && Math.abs(ball.x - mouth.x) < 8 && Math.abs(ball.y - mouth.y) < 5) {
    ball.ramp = { s: 0, u: Math.hypot(ball.vx, ball.vy) * 0.9 }
    game.events.push({ kind: 'rampIn', x: mouth.x, y: mouth.y })
    return
  }
  LANES.forEach((lane, index) => {
    if (Math.hypot(ball.x - lane.x, ball.y - lane.y) > 6 || !ready(game, `lane${index}`, 0.5)) return
    if (game.time < game.skillUntil && index === game.skillLane) {
      game.skillUntil = 0
      award(game, 'skill', 20000, lane)
      say(game, 'skillSay')
    }
    if (!game.lanes[index]) {
      game.lanes[index] = true
      award(game, 'lane', 300, lane)
    } else award(game, 'laneAgain', 50, lane)
    if (game.lanes.every(Boolean)) {
      game.lanes = [false, false, false]
      game.tally.lanes++
      game.bonusX = Math.min(5, game.bonusX + 1)
      award(game, 'lanes', 1000, lane)
      say(game, 'bonusX', game.bonusX)
      if (!game.kickback) {
        game.kickback = true
        say(game, 'kickbackLit')
      }
    }
  })
  // The spinner across the orbit spins as long as the ball was fast.
  if (ball.x < 20 && (py - SPINNER_Y) * (ball.y - SPINNER_Y) <= 0 && py !== ball.y) {
    const spins = Math.max(1, Math.floor(Math.abs(ball.vy) / 30))
    game.spinner = Math.min(4, game.spinner + spins / 4)
    game.tally.spins += spins
    award(game, 'spinner', (frenzy(game) ? 500 : 50) * spins, v(12, SPINNER_Y))
    game.counts.spins += spins
    if (!game.mysteryLit && game.counts.spins >= 30) {
      game.counts.spins = 0
      game.mysteryLit = true
      say(game, 'mysteryLit')
    }
  }
  if (Math.hypot(ball.x - ORBIT_TOP.x, ball.y - ORBIT_TOP.y) < 9 && ready(game, 'orbit', 1.2)) {
    game.tally.orbits++
    award(game, 'orbit', 2500, ORBIT_TOP)
    shot(game, ORBIT_TOP)
    orbitMade(game)
  }
  if (Math.hypot(ball.x - SCOOP.x, ball.y - SCOOP.y) < 5 && Math.hypot(ball.vx, ball.vy) < 360) scoop(game, ball)
  // The kickback sends a ball in the left outlane back up.
  if (game.kickback && ball.x > KICKBACK.left && ball.x < KICKBACK.right && ball.y > KICKBACK.top && ball.y < KICKBACK.bottom && ball.vy > 0) {
    game.kickback = false
    ball.vx = 10
    ball.vy = -470
    say(game, 'kickback')
    game.events.push({ kind: 'kick', x: ball.x, y: ball.y })
  }
}

function scoop(game: Pinball, ball: Ball) {
  ball.x = SCOOP.x
  ball.y = SCOOP.y
  ball.vx = 0
  ball.vy = 0
  ball.heldUntil = game.time + 1
  shot(game, SCOOP)
  if (supernova(game)) {
    award(game, 'jackpot', 100000, SCOOP)
    say(game, 'novaShot')
    return
  }
  if (game.novaLit && !game.multiball) {
    startNova(game, ball)
    return
  }
  if (game.multiball) {
    if (game.superLit) {
      game.superLit = false
      award(game, 'super', game.jackpot * 3, SCOOP)
      say(game, 'superSay', game.jackpot * 3)
    } else award(game, 'scoop', 2000, SCOOP)
    return
  }
  if (game.mysteryLit) {
    mystery(game)
    return
  }
  if (game.lockLit) {
    game.lockLit = false
    game.locked++
    award(game, 'lock', 5000, SCOOP)
    if (game.locked >= 2) {
      // Multiball: this ball and the two locked come out one after another.
      game.locked = 0
      game.multiball = true
      game.jackpot = 50000
      game.jackpots = 0
      game.addABall = true
      game.played.multiball = true
      ball.heldUntil = game.time + 1.6
      game.toEject = 2
      game.nextEject = game.time + 2.1
      game.saveUntil = game.time + 12
      say(game, 'multiball')
      checkNova(game)
    } else {
      // The ball stays locked; a new one comes to the plunger.
      game.balls = game.balls.filter(each => each !== ball)
      game.balls.push(newBall(game.time))
      say(game, 'locked', game.locked)
    }
    return
  }
  award(game, 'scoop', 2000, SCOOP)
}

function rideRamp(game: Pinball, ball: Ball, h: number) {
  const ramp = ball.ramp!
  const share = ramp.s / RAMP_LENGTH
  const slope = share < 0.4 ? -230 : share < 0.55 ? 0 : 150
  ramp.u += (slope - 25 * Math.sign(ramp.u)) * h
  ramp.s += ramp.u * h
  const { at, dir } = rampPoint(ramp.s)
  ball.x = at.x
  ball.y = at.y
  if (ramp.s <= 0) {
    // Not fast enough: back down out of the mouth.
    ball.ramp = undefined
    ball.vx = dir.x * ramp.u
    ball.vy = Math.abs(dir.y * ramp.u) + 20
    ball.y = RAMP[0]!.y + 7
    game.events.push({ kind: 'rampBack', x: ball.x, y: ball.y })
    return
  }
  if (ramp.s >= RAMP_LENGTH) {
    ball.ramp = undefined
    const speed = Math.min(220, ramp.u)
    ball.vx = dir.x * speed
    ball.vy = dir.y * speed
    rampMade(game)
  }
}

function rampMade(game: Pinball) {
  const at = RAMP[RAMP.length - 1]!
  game.tally.ramps++
  shot(game, RAMP[4]!)
  if (supernova(game)) {
    award(game, 'jackpot', 100000, at)
    say(game, 'novaShot')
  } else if (game.multiball) {
    award(game, 'jackpot', game.jackpot, at)
    say(game, 'jackpotSay', game.jackpot)
    game.jackpot += 10000
    game.jackpots++
    if (game.jackpots % 2 === 0) game.superLit = true
  } else {
    award(game, 'ramp', 5000, at)
    if (!game.hurryValue && ++game.counts.ramps >= 3) startHurry(game)
  }
  if (game.extraLit) {
    game.extraLit = false
    game.extraBalls++
    say(game, 'extraBall')
  }
}

function drain(game: Pinball) {
  const lost = game.balls.filter(ball => ball.y > HEIGHT + 10 && !ball.ramp)
  if (!lost.length) return
  game.balls = game.balls.filter(ball => !lost.includes(ball))
  for (const ball of lost) {
    if (game.time < game.saveUntil) {
      say(game, 'saved')
      game.balls.push(newBall(game.time))
      if (!game.multiball) game.saveUntil = 0
      continue
    }
    game.events.push({ kind: 'drain', x: ball.x, y: HEIGHT })
  }
  if (game.multiball && game.balls.length + game.toEject <= 1) {
    game.multiball = false
    game.superLit = false
    game.addABall = false
    if (supernova(game)) game.novaUntil = game.time
    say(game, 'multiballOver')
  }
  if (game.balls.length || game.toEject) return
  game.hurryValue = 0
  game.frenzyUntil = Math.min(game.frenzyUntil, game.time)
  game.doubleUntil = Math.min(game.doubleUntil, game.time)
  game.novaUntil = Math.min(game.novaUntil, game.time)
  // The ball is over: count its bonus first.
  const tally = game.tally
  const bonus = (tally.ramps * 2000 + tally.orbits * 1500 + tally.lanes * 1000 + tally.targets * 300 + tally.bumpers * 20 + tally.spins * 10) * game.bonusX
  game.events.push({ kind: 'bonus', x: WIDTH / 2, y: HEIGHT / 2, value: bonus, points: game.bonusX })
  game.score += bonus
  game.bonusUntil = game.time + 2.4
}

function nextBall(game: Pinball) {
  game.bonusUntil = 0
  game.tally = emptyTally()
  game.bonusX = 1
  game.combo = 0
  if (game.extraBalls > 0) {
    game.extraBalls--
    say(game, 'shootAgain')
  } else if (game.ballsLeft <= 0) {
    game.over = true
    say(game, 'gameOver')
    return
  } else {
    game.ballsLeft--
    game.ball++
  }
  game.saveArmed = true
  if (game.level === 'easy') game.kickback = true
  game.balls = [newBall(game.time)]
}

// ---- The modes ----

function timeModes(game: Pinball, dt: number) {
  if (game.hurryValue) {
    // The hurry-up counts down from 150,000 to 30,000, and is gone after 20 seconds.
    game.hurryValue = Math.max(30000, game.hurryValue - dt * 6000)
    if (game.time >= game.hurryUntil) {
      game.hurryValue = 0
      say(game, 'hurryOver')
    }
  }
  const ended = (until: number) => until > 0 && game.time >= until && game.time - dt < until
  if (ended(game.frenzyUntil)) say(game, 'frenzyOver')
  if (ended(game.doubleUntil)) say(game, 'doubleOver')
  if (ended(game.novaUntil)) {
    game.novaLit = false
    say(game, 'novaOver')
  }
}

function startHurry(game: Pinball) {
  game.counts.ramps = 0
  game.hurryValue = 150000
  game.hurryUntil = game.time + 20
  game.played.hurry = true
  say(game, 'hurry')
  checkNova(game)
}

function startFrenzy(game: Pinball) {
  game.counts.pops = 0
  game.frenzyUntil = game.time + 20
  game.played.frenzy = true
  say(game, 'frenzy')
  checkNova(game)
}

/** All three modes played light Supernova at the scoop. */
function checkNova(game: Pinball) {
  const { multiball, hurry, frenzy: frenzied } = game.played
  if (!multiball || !hurry || !frenzied || game.novaLit) return
  game.novaLit = true
  say(game, 'novaLit')
}

/** Supernova: four balls, everything scoring double, every major shot 100,000, for 40 seconds. */
function startNova(game: Pinball, ball: Ball) {
  game.novaLit = false
  game.played = { multiball: false, hurry: false, frenzy: false }
  game.novaUntil = game.time + 40
  game.multiball = true
  game.jackpot = 50000
  game.jackpots = 0
  game.addABall = true
  ball.heldUntil = game.time + 2
  game.toEject = 3
  game.nextEject = game.time + 2.4
  game.saveUntil = game.time + 20
  award(game, 'super', 50000, SCOOP)
  say(game, 'nova')
}

function orbitMade(game: Pinball) {
  if (supernova(game)) {
    award(game, 'jackpot', 100000, ORBIT_TOP)
    say(game, 'novaShot')
  }
  if (game.hurryValue) {
    const value = Math.round(game.hurryValue / 1000) * 1000
    game.hurryValue = 0
    award(game, 'jackpot', value, ORBIT_TOP)
    say(game, 'hurrySay', value * scoring(game))
  }
  if (game.multiball && game.addABall) {
    // Add-a-ball: one more out of the scoop.
    game.addABall = false
    game.toEject++
    game.nextEject = Math.max(game.nextEject, game.time + 0.6)
    game.saveUntil = Math.max(game.saveUntil, game.time + 5)
    say(game, 'addBall')
  }
  // Two orbits light the lock too, as a bank of targets does.
  if (!game.multiball && !game.lockLit && game.locked < 2 && ++game.counts.orbits >= 2) {
    game.counts.orbits = 0
    game.lockLit = true
    say(game, 'lockLit')
  }
}

/** The mystery award at the scoop, a different one each time. */
export const MYSTERIES = ['points', 'kickback', 'bonusX', 'lock', 'double', 'frenzy', 'hurry', 'extra'] as const
function mystery(game: Pinball) {
  game.mysteryLit = false
  const choices = MYSTERIES.filter(kind => kind !== 'extra' || game.mysteries % 4 === 3)
  const kind = choices[(game.mysteries * 5 + Math.floor(game.score / 10) + 3) % choices.length]!
  game.mysteries++
  game.events.push({ kind: 'mystery', x: SCOOP.x, y: SCOOP.y })
  say(game, `mystery_${kind}`)
  if (kind === 'points') award(game, 'scoop', 25000, SCOOP)
  else if (kind === 'kickback') game.kickback = true
  else if (kind === 'bonusX') game.bonusX = Math.min(5, game.bonusX + 1)
  else if (kind === 'lock') game.lockLit = true
  else if (kind === 'double') game.doubleUntil = game.time + 25
  else if (kind === 'frenzy') startFrenzy(game)
  else if (kind === 'hurry') startHurry(game)
  else game.extraLit = true
}
