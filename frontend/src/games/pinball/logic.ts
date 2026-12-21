import type { Level } from '../registry'

/**
 * Pixel Pinball: one table of 160 × 256 pixels seen from above, tilted so the ball rolls down.
 *
 * The shots: an orbit round the top (in on the left, out on the right, or the other way), a ramp
 * from the centre over the table onto the left inlane, a scoop on the left, a bank of three drop
 * targets, three top lanes over three pop bumpers, slingshots above the flippers, and an outlane
 * on the right with a kickback. The ball is shot from the lane on the right: softly it drops into
 * the top lanes (where one blinks for the skill shot), hard it goes round the orbit.
 *
 * The rules: the top lanes, all lit, raise the bonus multiplier and light the kickback; the
 * flippers move the lit lanes. The drop targets light a lock at the scoop; two balls locked start
 * a three-ball multiball, when the ramp pays a jackpot that grows each time and, after two, the
 * scoop a super jackpot. Every third bank of targets lights an extra ball on the ramp. Shots made
 * one right after another are combos. When a ball drains, its bonus is counted, times the
 * multiplier. Pixels and seconds throughout; the table's own coordinates, the display above it
 * not counted.
 */
export const WIDTH = 160
export const HEIGHT = 256
export const BALL_R = 2.8
const MAX_SPEED = 720

export type Vec = { x: number; y: number }
const v = (x: number, y: number): Vec => ({ x, y })

/** A wall: a capsule from [a] to [b], [r] thick; slingshots kick from it, the flap only stops balls coming from the table. */
export type Wall = { a: Vec; b: Vec; r: number; bounce: number; kind?: 'sling' | 'flap' }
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

export const OUTER_ARC = arc(81.5, 76, 75.5, Math.PI, 2 * Math.PI, 36)
export const INNER_ARC = [v(18, 150), ...arc(81.5, 76, 63.5, Math.PI, 1.62 * Math.PI, 24)]
export const LANE_X = 143
export const PLUNGER = v(150, 248)
export const FLAP = { a: v(143, 100), b: v(156, 62) }
export const LEFT_WALL = [v(6, 76), v(6, 172), v(44, 220)]
export const RIGHT_GUIDE = [v(131, 182), v(131, 198), v(105, 221)]
export const LEFT_SLING = [v(30, 162), v(30, 188), v(42, 198)] as const
export const RIGHT_SLING = [v(119, 162), v(119, 188), v(107, 198)] as const
export const OUTLANE_POST = v(137, 169)
export const LANE_POSTS = [92, 105, 118, 131]
export const POST_SPAN = [42, 55] as const
export const LANES: readonly Vec[] = [v(98.5, 49), v(111.5, 49), v(124.5, 49)]
export const TARGETS: readonly Vec[] = [v(21, 104), v(21, 114), v(21, 124)]
export const TARGET_LENGTH = 7
export const SCOOP = v(40, 96)
export const SPINNER_Y = 136
export const ORBIT_TOP = v(81.5, 6.5)
export const KICKBACK_X = 131
/** The ramp: from its mouth in the middle up over the scoop and down the left side to the inlane. */
export const RAMP: readonly Vec[] = [v(60, 132), v(58, 110), v(53, 92), v(45, 77), v(34, 68), v(23, 70), v(15, 82), v(12, 100), v(12, 125), v(13, 150), v(16, 168), v(21, 180)]
const RAMP_LENGTHS = RAMP.slice(1).map((point, n) => Math.hypot(point.x - RAMP[n]!.x, point.y - RAMP[n]!.y))
export const RAMP_LENGTH = RAMP_LENGTHS.reduce((sum, each) => sum + each, 0)

export function walls(): Wall[] {
  return [
    ...chain(OUTER_ARC, 1.2),
    ...chain(LEFT_WALL, 1.2),
    ...chain([v(157, 76), v(157, 262)], 1.2),
    ...chain([v(LANE_X, 100), v(LANE_X, 262)], 1.2),
    { a: FLAP.a, b: FLAP.b, r: 1, bounce: 0.3, kind: 'flap' },
    ...chain(INNER_ARC, 1.2),
    // The slingshots: back and bottom dead, the inner edge kicks.
    ...chain([LEFT_SLING[0], LEFT_SLING[1], LEFT_SLING[2]], 1.5, 0.3),
    { a: LEFT_SLING[0], b: LEFT_SLING[2], r: 1.5, bounce: 0.5, kind: 'sling' },
    ...chain([RIGHT_SLING[0], RIGHT_SLING[1], RIGHT_SLING[2]], 1.5, 0.3),
    { a: RIGHT_SLING[2], b: RIGHT_SLING[0], r: 1.5, bounce: 0.5, kind: 'sling' },
    // The right outlane's post and the guide into the flipper.
    ...chain(RIGHT_GUIDE, 1.2),
    { a: OUTLANE_POST, b: OUTLANE_POST, r: 2, bounce: 0.5 },
    // Posts between the top lanes.
    ...LANE_POSTS.map((x): Wall => ({ a: v(x, POST_SPAN[0]), b: v(x, POST_SPAN[1]), r: 1.2, bounce: 0.4 })),
  ]
}

export function flippers(): Flipper[] {
  return [
    { side: 'left', pivot: v(47, 226), length: 25, rest: 0.52, up: -0.5, angle: 0.52, omega: 0, pressed: false },
    { side: 'right', pivot: v(102, 226), length: 25, rest: Math.PI - 0.52, up: Math.PI + 0.5, angle: Math.PI - 0.52, omega: 0, pressed: false },
  ]
}
export const tipOf = (flipper: Flipper) => v(flipper.pivot.x + Math.cos(flipper.angle) * flipper.length, flipper.pivot.y + Math.sin(flipper.angle) * flipper.length)
export const FLIPPER_R = { pivot: 3.5, tip: 1.6 }

// ---- The game ----

export const RULES: Record<Level, { balls: number; gravity: number; save: number }> = {
  easy: { balls: 5, gravity: 330, save: 12 },
  medium: { balls: 3, gravity: 380, save: 8 },
  hard: { balls: 3, gravity: 430, save: 5 },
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
    bumpers: [{ x: 99, y: 74, r: 8, lit: 0 }, { x: 125, y: 74, r: 8, lit: 0 }, { x: 112, y: 95, r: 8, lit: 0 }],
    balls: [newBall(0)], time: 0, score: 0, ball: 1, ballsLeft: RULES[level].balls - 1, extraBalls: 0, bonusX: 1,
    lanes: [false, false, false], skillLane: 1, skillUntil: 0, targets: [true, true, true], banks: 0,
    lockLit: false, locked: 0, multiball: false, jackpot: 50000, jackpots: 0, superLit: false, extraLit: false, kickback: true,
    saveUntil: 0, saveArmed: true, toEject: 0, nextEject: 0, lastShot: -10, combo: 0, tally: emptyTally(), bonusUntil: 0,
    charge: 0, charging: false, spinner: 0, slingKick: { left: 0, right: 0 }, cooldowns: {}, events: [], over: false,
  }
}

function award(game: Pinball, kind: string, points: number, at: Vec) {
  game.score += points
  game.events.push({ kind, x: at.x, y: at.y, points })
}
const say = (game: Pinball, kind: string, value?: number) => game.events.push({ kind, x: 80, y: 120, value })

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
    ball.vy = -(330 + 430 * game.charge)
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
      const turn = (flipper.pressed ? 32 : 18) * h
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
  ball.x = SCOOP.x + 4
  ball.y = SCOOP.y + 3
  ball.vx = 120 + Math.sin(game.time * 7) * 25
  ball.vy = 60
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
  const cradled = game.flippers.some(flipper => flipper.pressed && Math.hypot(ball.x - flipper.pivot.x, ball.y - flipper.pivot.y) < flipper.length + 6)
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
    const normal = collideCapsule(ball, wall.a, wall.b, wall.r, wall.r, wall.bounce)
    if (normal && wall.kind === 'sling') {
      const left = wall.a === LEFT_SLING[0]
      if (ready(game, left ? 'slingL' : 'slingR', 0.12)) {
        ball.vx += normal.x * 210
        ball.vy += normal.y * 210
        game.slingKick[left ? 'left' : 'right'] = 0.12
        award(game, 'sling', 30, ball)
      }
    }
  }
  for (const flipper of game.flippers) {
    const omega = flipper.omega
    collideCapsule(ball, flipper.pivot, tipOf(flipper), FLIPPER_R.pivot, FLIPPER_R.tip, 0.2, p => v(-omega * (p.y - flipper.pivot.y), omega * (p.x - flipper.pivot.x)))
  }
  game.bumpers.forEach((bumper, index) => {
    const normal = collideCapsule(ball, bumper, bumper, bumper.r, bumper.r, 0.5)
    if (!normal) return
    const out = ball.vx * normal.x + ball.vy * normal.y
    if (out < 230) {
      ball.vx += normal.x * (230 - out)
      ball.vy += normal.y * (230 - out)
    }
    if (ready(game, `bumper${index}`, 0.06)) {
      bumper.lit = 0.18
      game.tally.bumpers++
      award(game, 'bumper', 100, bumper)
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
  if (ball.x > LANE_X && ball.y > 100) ball.inLane = true
  else if (ball.y < 60) ball.inLane = false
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
  if (ball.vy < -110 && Math.abs(ball.x - mouth.x) < 6 && Math.abs(ball.y - mouth.y) < 4) {
    ball.ramp = { s: 0, u: Math.hypot(ball.vx, ball.vy) * 0.92 }
    game.events.push({ kind: 'rampIn', x: mouth.x, y: mouth.y })
    return
  }
  LANES.forEach((lane, index) => {
    if (Math.hypot(ball.x - lane.x, ball.y - lane.y) > 4.5 || !ready(game, `lane${index}`, 0.5)) return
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
  if (ball.x < 18 && (py - SPINNER_Y) * (ball.y - SPINNER_Y) <= 0 && py !== ball.y) {
    const spins = Math.max(1, Math.floor(Math.abs(ball.vy) / 35))
    game.spinner = Math.min(4, game.spinner + spins / 4)
    game.tally.spins += spins
    award(game, 'spinner', 50 * spins, v(12, SPINNER_Y))
  }
  if (Math.hypot(ball.x - ORBIT_TOP.x, ball.y - ORBIT_TOP.y) < 7 && ready(game, 'orbit', 1.2)) {
    game.tally.orbits++
    award(game, 'orbit', 2500, ORBIT_TOP)
    shot(game, ORBIT_TOP)
  }
  if (Math.hypot(ball.x - SCOOP.x, ball.y - SCOOP.y) < 4 && Math.hypot(ball.vx, ball.vy) < 420) scoop(game, ball)
  // The kickback sends a ball in the right outlane back up.
  if (game.kickback && ball.x > KICKBACK_X + 2 && ball.x < LANE_X && ball.y > 210 && ball.y < 222 && ball.vy > 0) {
    game.kickback = false
    ball.vx = -15
    ball.vy = -560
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
  if (game.multiball) {
    if (game.superLit) {
      game.superLit = false
      award(game, 'super', game.jackpot * 3, SCOOP)
      say(game, 'superSay', game.jackpot * 3)
    } else award(game, 'scoop', 2000, SCOOP)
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
      ball.heldUntil = game.time + 1.6
      game.toEject = 2
      game.nextEject = game.time + 2.1
      game.saveUntil = game.time + 12
      say(game, 'multiball')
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
  const slope = share < 0.35 ? -330 : share < 0.5 ? 0 : 190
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
    ball.y = RAMP[0]!.y + 5
    game.events.push({ kind: 'rampBack', x: ball.x, y: ball.y })
    return
  }
  if (ramp.s >= RAMP_LENGTH) {
    ball.ramp = undefined
    const speed = Math.min(300, ramp.u)
    ball.vx = dir.x * speed
    ball.vy = dir.y * speed
    rampMade(game)
  }
}

function rampMade(game: Pinball) {
  const at = RAMP[RAMP.length - 1]!
  game.tally.ramps++
  shot(game, RAMP[3]!)
  if (game.multiball) {
    award(game, 'jackpot', game.jackpot, at)
    say(game, 'jackpotSay', game.jackpot)
    game.jackpot += 10000
    game.jackpots++
    if (game.jackpots % 2 === 0) game.superLit = true
  } else award(game, 'ramp', 5000, at)
  if (game.extraLit) {
    game.extraLit = false
    game.extraBalls++
    say(game, 'extraBall')
  }
}

function drain(game: Pinball) {
  const lost = game.balls.filter(ball => ball.y > HEIGHT + 8 && !ball.ramp)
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
    say(game, 'multiballOver')
  }
  if (game.balls.length || game.toEject) return
  // The ball is over: count its bonus first.
  const tally = game.tally
  const bonus = (tally.ramps * 2000 + tally.orbits * 1500 + tally.lanes * 1000 + tally.targets * 300 + tally.bumpers * 20 + tally.spins * 10) * game.bonusX
  game.events.push({ kind: 'bonus', x: 80, y: 120, value: bonus, points: game.bonusX })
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
