import type { Level } from '../registry'

/**
 * Pixel Pinball: one table of 120 × 200 pixels, seen from above, tilted so the ball rolls down.
 * Two flippers keep it in play; it is shot in from the lane on the right. Bumpers, slingshots,
 * three top lanes, a bank of drop targets and a saucer score; four missions, played in turn, lead
 * to multiball, when the saucer pays the jackpot. Pixels and seconds throughout.
 */
export const WIDTH = 120
export const HEIGHT = 200
export const BALL_R = 2.5
const MAX_SPEED = 430

type Vec = { x: number; y: number }
export type Segment = { a: Vec; b: Vec; bounce?: number; kick?: number; kind?: 'sling' }
export type Bumper = { x: number; y: number; r: number }
export type Target = { x: number; y: number; w: number; down: boolean }
export type Lane = { x: number; y: number; lit: boolean }
export type Ball = { x: number; y: number; vx: number; vy: number; inLane: boolean; held?: number }
export type Flipper = { pivot: Vec; length: number; rest: number; up: number; angle: number; speed: number; omega: number; side: 'left' | 'right' }

export type Mission = 'lanes' | 'targets' | 'bumpers' | 'slings'
export const MISSIONS: readonly Mission[] = ['lanes', 'targets', 'bumpers', 'slings']
const MISSION_GOAL: Record<Mission, number> = { lanes: 2, targets: 2, bumpers: 15, slings: 10 }

export const RULES: Record<Level, { balls: number; gravity: number; save: number }> = {
  easy: { balls: 5, gravity: 190, save: 12 },
  medium: { balls: 3, gravity: 220, save: 8 },
  hard: { balls: 3, gravity: 255, save: 4 },
}

const v = (x: number, y: number): Vec => ({ x, y })
/** A polyline of wall segments through [points]. */
const wall = (points: [number, number][], bounce = 0.45): Segment[] => points.slice(1).map((point, index) => ({ a: v(...points[index]!), b: v(...point), bounce }))

/** The top of the table: an arc from the left wall over to the right edge of the shooter lane. */
const ARC: [number, number][] = Array.from({ length: 19 }, (_, n) => {
  const angle = Math.PI + (n / 18) * Math.PI
  return [60 + Math.cos(angle) * 56, 58 + Math.sin(angle) * 56]
})

export const LANE_X = 107
export const GATE = { a: { x: 115.6, y: 46 }, b: { x: 107, y: 54 } }
export const PLUNGER = v(112, 190)

export function makeTable() {
  const segments: Segment[] = [
    ...wall(ARC),
    // The outer walls, the shooter lane's wall, and the guides down to the flippers.
    ...wall([[4, 58], [4, 140], [30, 170]]),
    // A deflector under the orbit, turning a ball coming round the top in towards the bumpers.
    ...wall([[4, 66], [18, 78]], 0.3),
    ...wall([[116, 58], [116, 198]]),
    ...wall([[LANE_X, 54], [LANE_X, 198]]),
    ...wall([[LANE_X, 140], [80, 170]]),
    // The slingshots: their inner edges kick.
    ...wall([[14, 122], [14, 140], [26, 150]], 0.5),
    { a: v(14, 122), b: v(26, 150), bounce: 0.5, kick: 130, kind: 'sling' },
    ...wall([[LANE_X - 11, 122], [LANE_X - 11, 140], [LANE_X - 23, 150]], 0.5),
    { a: v(LANE_X - 23, 150), b: v(LANE_X - 11, 122), bounce: 0.5, kick: 130, kind: 'sling' },
    // Posts between the top lanes.
    ...wall([[33, 18], [33, 28]]), ...wall([[48, 14], [48, 26]]), ...wall([[63, 14], [63, 26]]), ...wall([[78, 18], [78, 28]]),
  ]
  const bumpers: Bumper[] = [{ x: 40, y: 58, r: 6.5 }, { x: 70, y: 58, r: 6.5 }, { x: 55, y: 82, r: 6.5 }]
  const targets: Target[] = [{ x: 72, y: 108, w: 7, down: false }, { x: 81, y: 108, w: 7, down: false }, { x: 90, y: 108, w: 7, down: false }]
  const lanes: Lane[] = [{ x: 40.5, y: 22, lit: false }, { x: 55.5, y: 20, lit: false }, { x: 70.5, y: 22, lit: false }]
  const saucer = v(30, 108)
  const flippers: Flipper[] = [
    { pivot: v(30, 172), length: 19, rest: 0.5, up: -0.45, angle: 0.5, speed: 0, omega: 0, side: 'left' },
    { pivot: v(80, 172), length: 19, rest: Math.PI - 0.5, up: Math.PI + 0.45, angle: Math.PI - 0.5, speed: 0, omega: 0, side: 'right' },
  ]
  return { segments, bumpers, targets, lanes, saucer, flippers }
}

export type Table = ReturnType<typeof makeTable>

/** Something that scored, for the screen to flash: where and what. */
export type Hit = { kind: 'bumper' | 'sling' | 'target' | 'lane' | 'saucer' | 'jackpot' | 'mission' | 'saved' | 'drain' | 'multiball'; x: number; y: number; points: number }

export type Pinball = {
  level: Level
  table: Table
  balls: Ball[]
  ballsLeft: number
  score: number
  multiplier: number
  mission: number
  progress: number
  missionsDone: number
  multiball: boolean
  saveUntil: number
  /** Whether the next launch starts the ball save: once per ball, not again after a save. */
  saveArmed: boolean
  time: number
  charge: number
  charging: boolean
  hits: Hit[]
  over: boolean
}

export function newPinball(level: Level): Pinball {
  return { level, table: makeTable(), balls: [newBall()], ballsLeft: RULES[level].balls - 1, score: 0, multiplier: 1, mission: 0, progress: 0, missionsDone: 0, multiball: false, saveUntil: 0, saveArmed: true, time: 0, charge: 0, charging: false, hits: [], over: false }
}

const newBall = (): Ball => ({ x: PLUNGER.x, y: PLUNGER.y, vx: 0, vy: 0, inLane: true })

export const missionOf = (game: Pinball): Mission => MISSIONS[game.mission % MISSIONS.length]!
export const missionGoal = (game: Pinball) => MISSION_GOAL[missionOf(game)]

function score(game: Pinball, kind: Hit['kind'], points: number, at: Vec) {
  const total = points * game.multiplier
  game.score += total
  game.hits.push({ kind, x: at.x, y: at.y, points: total })
}

function advance(game: Pinball, mission: Mission, at: Vec) {
  if (game.multiball || missionOf(game) !== mission) return
  game.progress++
  if (game.progress < missionGoal(game)) return
  score(game, 'mission', 5000 * (game.missionsDone + 1), at)
  game.missionsDone++
  game.mission++
  game.progress = 0
  // Every third mission done starts multiball: two more balls from the saucer.
  if (game.missionsDone % 3 === 0) {
    game.multiball = true
    const { saucer } = game.table
    game.balls.push({ x: saucer.x, y: saucer.y + 6, vx: 60, vy: -160, inLane: false }, { x: saucer.x + 4, y: saucer.y + 6, vx: 120, vy: -120, inLane: false })
    game.saveUntil = game.time + 6
    game.hits.push({ kind: 'multiball', x: 55, y: 100, points: 0 })
  }
}

/** Pulls the plunger back (or lets it go) for the ball waiting in the shooter lane. */
export function setPlunger(game: Pinball, pulling: boolean) {
  const waiting = game.balls.find(ball => ball.inLane && ball.vy === 0 && ball.y >= PLUNGER.y - 1)
  if (pulling) {
    if (waiting) game.charging = true
    return
  }
  if (!game.charging) return
  game.charging = false
  if (waiting) {
    waiting.vy = -(230 + 230 * game.charge)
    if (game.saveArmed) game.saveUntil = game.time + RULES[game.level].save
    game.saveArmed = false
  }
  game.charge = 0
}

export function setFlipper(game: Pinball, side: 'left' | 'right', up: boolean) {
  const flipper = game.table.flippers.find(each => each.side === side)!
  flipper.speed = up ? 1 : -1
}

/** Pushes [ball] out of segment [a]–[b] (thickness [thick]) if it touches, bouncing; [surface] the segment's own velocity at the touch. */
function collideSegment(ball: Ball, a: Vec, b: Vec, thick: number, bounce: number, surface?: (p: Vec) => Vec): Vec | undefined {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const t = Math.max(0, Math.min(1, ((ball.x - a.x) * abx + (ball.y - a.y) * aby) / (abx * abx + aby * aby)))
  const p = v(a.x + abx * t, a.y + aby * t)
  let dx = ball.x - p.x
  let dy = ball.y - p.y
  const distance = Math.hypot(dx, dy)
  const reach = BALL_R + thick
  if (distance >= reach || distance === 0) return undefined
  dx /= distance
  dy /= distance
  ball.x = p.x + dx * reach
  ball.y = p.y + dy * reach
  const s = surface?.(p) ?? v(0, 0)
  const relative = (ball.vx - s.x) * dx + (ball.vy - s.y) * dy
  if (relative < 0) {
    ball.vx -= (1 + bounce) * relative * dx
    ball.vy -= (1 + bounce) * relative * dy
  }
  return v(dx, dy)
}

const flipperTip = (flipper: Flipper) => v(flipper.pivot.x + Math.cos(flipper.angle) * flipper.length, flipper.pivot.y + Math.sin(flipper.angle) * flipper.length)

/** Moves the table on by [dt] seconds. */
export function step(game: Pinball, dt: number) {
  if (game.over) return
  game.time += dt
  if (game.charging) game.charge = Math.min(1, game.charge + dt * 1.2)
  const rules = RULES[game.level]
  const { table } = game
  const steps = 8
  const h = dt / steps
  for (let n = 0; n < steps; n++) {
    for (const flipper of table.flippers) {
      const target = flipper.speed > 0 ? flipper.up : flipper.rest
      const turn = (flipper.speed > 0 ? 22 : 12) * h
      const before = flipper.angle
      const towards = Math.sign(target - flipper.angle)
      flipper.angle = Math.abs(target - flipper.angle) <= turn ? target : flipper.angle + towards * turn
      flipper.omega = (flipper.angle - before) / h
    }
    for (const ball of game.balls) {
      if (ball.held !== undefined) continue
      if (ball.inLane && ball.vy === 0) continue
      ball.vy += rules.gravity * h
      ball.x += ball.vx * h
      ball.y += ball.vy * h
      // The gate at the top of the shooter lane lets a ball out, never back in.
      if (!ball.inLane && ball.vy > 0) collideSegment(ball, GATE.a, GATE.b, 0.5, 0.3)
      for (const segment of table.segments) {
        const normal = collideSegment(ball, segment.a, segment.b, 0.5, segment.bounce ?? 0.45)
        if (normal && segment.kick) {
          ball.vx += normal.x * segment.kick
          ball.vy += normal.y * segment.kick
          score(game, 'sling', 50, ball)
          advance(game, 'slings', ball)
        }
      }
      for (const flipper of table.flippers) {
        const omega = flipper.omega
        collideSegment(ball, flipper.pivot, flipperTip(flipper), 1.8, 0.25, p => v(-omega * (p.y - flipper.pivot.y), omega * (p.x - flipper.pivot.x)))
      }
      for (const bumper of table.bumpers) {
        const dx = ball.x - bumper.x
        const dy = ball.y - bumper.y
        const distance = Math.hypot(dx, dy)
        if (distance < bumper.r + BALL_R && distance > 0) {
          const nx = dx / distance
          const ny = dy / distance
          ball.x = bumper.x + nx * (bumper.r + BALL_R)
          ball.y = bumper.y + ny * (bumper.r + BALL_R)
          const along = ball.vx * nx + ball.vy * ny
          ball.vx -= 2 * Math.min(0, along) * nx
          ball.vy -= 2 * Math.min(0, along) * ny
          ball.vx += nx * 150
          ball.vy += ny * 150
          score(game, 'bumper', 100, bumper)
          advance(game, 'bumpers', bumper)
        }
      }
      for (const target of table.targets) {
        if (target.down) continue
        if (collideSegment(ball, v(target.x - target.w / 2, target.y), v(target.x + target.w / 2, target.y), 1.5, 0.4)) {
          target.down = true
          score(game, 'target', 500, target)
          if (table.targets.every(each => each.down)) {
            for (const each of table.targets) each.down = false
            score(game, 'target', 2500, target)
            advance(game, 'targets', target)
          }
        }
      }
      for (const lane of table.lanes) {
        if (!lane.lit && Math.hypot(ball.x - lane.x, ball.y - lane.y) < 4.5) {
          lane.lit = true
          score(game, 'lane', 300, lane)
          if (table.lanes.every(each => each.lit)) {
            for (const each of table.lanes) each.lit = false
            game.multiplier = Math.min(5, game.multiplier + 1)
            score(game, 'lane', 1000, lane)
            advance(game, 'lanes', lane)
          }
        }
      }
      // The saucer: catches a slow enough ball for a moment, then kicks it out.
      if (Math.hypot(ball.x - table.saucer.x, ball.y - table.saucer.y) < 3.5 && Math.hypot(ball.vx, ball.vy) < 260) {
        ball.held = game.time + 0.8
        ball.x = table.saucer.x
        ball.y = table.saucer.y
        ball.vx = 0
        ball.vy = 0
        if (game.multiball) score(game, 'jackpot', 25000, table.saucer)
        else score(game, 'saucer', 1000, table.saucer)
      }
      const speed = Math.hypot(ball.vx, ball.vy)
      if (speed > MAX_SPEED) {
        ball.vx *= MAX_SPEED / speed
        ball.vy *= MAX_SPEED / speed
      }
      // Into the shooter lane, or out of it onto the table.
      if (ball.x > LANE_X && ball.y > 54) ball.inLane = true
      else if (ball.y < 42) ball.inLane = false
      if (ball.inLane && ball.y >= PLUNGER.y && ball.vy > 0) {
        ball.y = PLUNGER.y
        ball.x = PLUNGER.x
        ball.vx = 0
        ball.vy = 0
      }
    }
  }
  for (const ball of game.balls) {
    if (ball.held !== undefined && game.time >= ball.held) {
      ball.held = undefined
      ball.vx = 130
      ball.vy = 90
      ball.y += 4
    }
  }
  drain(game)
}

function drain(game: Pinball) {
  const lost = game.balls.filter(ball => ball.y > HEIGHT + 6)
  if (!lost.length) return
  game.balls = game.balls.filter(ball => !lost.includes(ball))
  for (const ball of lost) {
    if (game.time < game.saveUntil) {
      game.hits.push({ kind: 'saved', x: 55, y: 150, points: 0 })
      game.balls.push(newBall())
      continue
    }
    game.hits.push({ kind: 'drain', x: ball.x, y: HEIGHT - 4, points: 0 })
  }
  if (game.balls.length === 1 && game.multiball) game.multiball = false
  if (game.balls.length) return
  game.multiball = false
  if (game.ballsLeft <= 0) {
    game.over = true
    return
  }
  game.ballsLeft--
  game.multiplier = 1
  game.saveArmed = true
  game.balls.push(newBall())
}

export const tipOf = flipperTip
