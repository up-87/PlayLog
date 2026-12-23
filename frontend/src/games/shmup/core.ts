import { Random } from '../random'
import type { Level } from '../registry'

/**
 * What the side-scrolling shooters share (Void Lance, Teacup Squadron): a screen that scrolls to
 * the right through a stage, foes that fly in by one of a few ways of moving and shoot by one of a
 * few patterns, the foes' bullets, walls above and below that may close in, a stage script of
 * waves by distance, and sparks. Each game brings its own ship, weapons, pick-ups, bosses and art.
 * Everything is in screen pixels and seconds, stepped 60 times a second; the world's x is the
 * screen's x plus how far it has scrolled.
 */

export const W = 320
export const H = 180
export const DT = 1 / 60

export type Shot = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  dmg: number
  kind: string
  /** Goes on through what it hits (each foe once). */
  pierce: boolean
  life: number
  hits?: number[]
  /** Turns towards the nearest foe. */
  homing?: number
  /** Bounces off walls this many more times. */
  bounce?: number
}

export type Move =
  /** Straight on at its speed. */
  | { kind: 'line' }
  /** Along a wave about [base]. */
  | { kind: 'sine'; base: number; amp: number; freq: number; phase?: number }
  /** In from the right, round in a curve to [toY] at [turnX], and back out where it came from. */
  | { kind: 'swoop'; turnX: number; toY: number }
  /** To [x], [y]; it stays there [stay] seconds, then leaves to the left. */
  | { kind: 'hover'; x: number; y: number; stay: number }
  /** After the ship, turning at most [turn] a second. */
  | { kind: 'chase'; speed: number; turn: number }
  /** Stuck to the wall above (−1) or below (1), going by with it. */
  | { kind: 'mount'; side: -1 | 1 }
  /** Walking along the wall below, now and then hopping. */
  | { kind: 'walk'; speed: number }
  /** Moved by its game alone (a boss). */
  | { kind: 'script' }

export type Pattern = 'aimed' | 'ring' | 'spread' | 'left' | 'burst'
export type Gun = { every: number; pattern: Pattern; speed: number; count?: number; spread?: number; wait: number; kind?: string; from?: number }

export type Foe = {
  id: number
  kind: string
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  max: number
  r: number
  age: number
  score: number
  move: Move
  gun?: Gun
  boss?: boolean
  /** Shown white for a moment after a hit. */
  flash: number
  /** Dropped when killed. */
  drop?: string
  /** The wave it came with: killing the whole wave drops the wave's prize. */
  wave?: number
  /** Not hurt by shots (a shield, a rock). */
  armored?: boolean
  dead?: boolean
  /** Where it has been, newest first (x, y, x, y, …): for a body that follows its head. */
  path?: number[]
  /** Its game's own numbers. */
  s: Record<string, number>
}

export type FoeShot = { x: number; y: number; vx: number; vy: number; r: number; kind: string; life: number }
export type Bit = { x: number; y: number; vx: number; vy: number; life: number; size: number; color: string }
export type Pickup = { x: number; y: number; vx: number; vy: number; kind: string; age: number }

/** The walls: for each 8-pixel column of the world, how far down the ceiling reaches and how far up the floor does (0 is none). */
export type Walls = { top: number[]; bottom: number[] }
export const COLUMN = 8

/** One line of a stage's script: at [at] pixels scrolled, the game's wave [wave]. */
export type Cue = { at: number; wave: string; y?: number; n?: number; prize?: string }

export type Event = { kind: string; x?: number; y?: number; text?: string }

export type Stage = { length: number; speed: number; cues: Cue[]; walls?: Walls }

/** What every run of these shooters has; the games add their own fields. */
export type Core = {
  level: Level
  rng: Random
  time: number
  /** How far the screen has scrolled into the stage, in pixels. */
  scroll: number
  speed: number
  stage: Stage
  cue: number
  foes: Foe[]
  foeShots: FoeShot[]
  shots: Shot[]
  bits: Bit[]
  pickups: Pickup[]
  events: Event[]
  nextId: number
  nextWave: number
  /** The waves still flying: how many of each are left and what the last one drops. */
  waves: Record<number, { left: number; killed: number; size: number; prize?: string }>
  score: number
  /** Where the ship is, for aiming. */
  ship: { x: number; y: number }
  /** Bullets faster and more of them with the level. */
  heat: number
}

export function newCore(seed: string, salt: string, level: Level, stage: Stage): Core {
  return {
    level,
    rng: new Random(seed, salt),
    time: 0,
    scroll: 0,
    speed: stage.speed,
    stage,
    cue: 0,
    foes: [],
    foeShots: [],
    shots: [],
    bits: [],
    pickups: [],
    events: [],
    nextId: 1,
    nextWave: 1,
    waves: {},
    score: 0,
    ship: { x: 60, y: H / 2 },
    heat: level === 'easy' ? 0.75 : level === 'medium' ? 1 : 1.3,
  }
}

export function addFoe(core: Core, foe: Omit<Foe, 'id' | 'age' | 'flash' | 's' | 'max'> & { s?: Record<string, number> }): Foe {
  const made: Foe = { ...foe, id: core.nextId++, age: 0, flash: 0, max: foe.hp, s: foe.s ?? {} }
  core.foes.push(made)
  if (made.wave !== undefined) {
    const wave = core.waves[made.wave]
    if (wave) {
      wave.left++
      wave.size++
    }
  }
  return made
}

/** A wave of foes that drops [prize] when all of it is shot down. */
export function openWave(core: Core, prize?: string): number {
  const id = core.nextWave++
  core.waves[id] = { left: 0, killed: 0, size: 0, prize }
  return id
}

/** The walls' reach at world x [wx]: [top, bottom] in screen y (0 and H where there is none). */
export function wallsAt(core: Core, wx: number): [number, number] {
  const walls = core.stage.walls
  if (!walls) return [0, H]
  const k = Math.floor(wx / COLUMN)
  const top = walls.top[k] ?? 0
  const bottom = walls.bottom[k] ?? 0
  return [top, H - bottom]
}

/** Whether a round thing at screen [x], [y] of radius [r] touches a wall. */
export function hitsWall(core: Core, x: number, y: number, r: number): boolean {
  if (!core.stage.walls) return false
  for (const dx of [-r, 0, r]) {
    const [top, bottom] = wallsAt(core, core.scroll + x + dx)
    if (y - r < top || y + r > bottom) return true
  }
  return false
}

/** Runs the script up to where the screen has scrolled, through the game's [spawn]. */
export function runCues(core: Core, spawn: (cue: Cue) => void) {
  const cues = core.stage.cues
  while (core.cue < cues.length && cues[core.cue]!.at <= core.scroll) spawn(cues[core.cue++]!)
}

/** A foe's bullets as its gun says, from its middle (or [from] pixels ahead of it). */
export function fire(core: Core, foe: Foe, gun: Gun) {
  const speed = gun.speed * (0.85 + 0.15 * core.heat)
  const x = foe.x - (gun.from ?? 0)
  const y = foe.y
  const aim = Math.atan2(core.ship.y - y, core.ship.x - x)
  const kind = gun.kind ?? 'pellet'
  const put = (angle: number, s = speed) => core.foeShots.push({ x, y, vx: Math.cos(angle) * s, vy: Math.sin(angle) * s, r: 2, kind, life: 6 })
  const count = Math.max(1, Math.round((gun.count ?? 1) * (core.heat > 1 ? 1.25 : core.heat < 0.9 ? 0.75 : 1)))
  switch (gun.pattern) {
    case 'aimed':
      put(aim)
      break
    case 'left':
      put(Math.PI)
      break
    case 'spread': {
      const spread = gun.spread ?? 0.5
      for (let k = 0; k < count; k++) put(aim + (count === 1 ? 0 : -spread / 2 + (spread * k) / (count - 1)))
      break
    }
    case 'ring': {
      const turn = core.rng.next() * Math.PI
      for (let k = 0; k < count; k++) put(turn + (k / count) * Math.PI * 2)
      break
    }
    case 'burst':
      for (let k = 0; k < count; k++) put(aim + (core.rng.next() - 0.5) * (gun.spread ?? 0.4), speed * (0.7 + core.rng.next() * 0.5))
      break
  }
  core.events.push({ kind: 'foeFire', x, y })
}

/** One step of a foe's way of moving and its gun. */
export function stepFoe(core: Core, foe: Foe) {
  foe.age += DT
  if (foe.flash > 0) foe.flash -= DT
  const m = foe.move
  switch (m.kind) {
    case 'line':
      foe.x += foe.vx * DT
      foe.y += foe.vy * DT
      break
    case 'sine':
      foe.x += foe.vx * DT
      foe.y = m.base + Math.sin(foe.age * m.freq + (m.phase ?? 0)) * m.amp
      break
    case 'swoop': {
      if (!foe.s.turned && foe.x <= m.turnX) foe.s.turned = 1
      if (!foe.s.turned) {
        foe.x += foe.vx * DT
        foe.y += (m.toY - foe.y) * Math.min(1, DT * 2.2)
      } else {
        foe.vx = Math.min(foe.vx + 260 * DT, 140)
        foe.x += foe.vx * DT
        foe.y += (m.toY < H / 2 ? -1 : 1) * 30 * DT
      }
      break
    }
    case 'hover': {
      if (foe.age < 30 && (foe.s.stayed ?? 0) < m.stay) {
        const dx = m.x - foe.x
        const dy = m.y - foe.y
        foe.x += dx * Math.min(1, DT * 2.5)
        foe.y += dy * Math.min(1, DT * 2.5)
        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) foe.s.stayed = (foe.s.stayed ?? 0) + DT
      } else {
        foe.vx = Math.max(foe.vx - 180 * DT, -150)
        foe.x += foe.vx * DT
      }
      break
    }
    case 'chase': {
      const want = Math.atan2(core.ship.y - foe.y, core.ship.x - foe.x)
      let heading = foe.s.heading ?? Math.atan2(foe.vy, foe.vx)
      let turn = want - heading
      while (turn > Math.PI) turn -= Math.PI * 2
      while (turn < -Math.PI) turn += Math.PI * 2
      // It gives up turning once past the ship, and flies on.
      if (foe.x > core.ship.x - 10) heading += Math.max(-m.turn * DT, Math.min(m.turn * DT, turn))
      foe.s.heading = heading
      foe.vx = Math.cos(heading) * m.speed
      foe.vy = Math.sin(heading) * m.speed
      foe.x += foe.vx * DT
      foe.y += foe.vy * DT
      break
    }
    case 'mount': {
      foe.x -= core.speed * DT
      const [top, bottom] = wallsAt(core, core.scroll + foe.x)
      foe.y = m.side < 0 ? top + foe.r : bottom - foe.r
      break
    }
    case 'walk': {
      foe.x += (foe.vx - core.speed) * DT
      const [, bottom] = wallsAt(core, core.scroll + foe.x)
      foe.vy += 400 * DT
      foe.y += foe.vy * DT
      if (foe.y + foe.r >= bottom) {
        foe.y = bottom - foe.r
        foe.vy = core.rng.next() < 0.01 ? -170 : 0
      }
      break
    }
    case 'script':
      break
  }
  const gun = foe.gun
  if (gun && foe.x < W - 8 && foe.x > 16) {
    foe.s.gun = (foe.s.gun ?? gun.wait) - DT * core.heat
    if (foe.s.gun <= 0) {
      foe.s.gun = gun.every
      fire(core, foe, gun)
    }
  }
}

/** Gone off the screen for good (behind the ship, or far above or below). */
export const offScreen = (foe: Foe) => foe.x < -40 || foe.x > W + 120 || foe.y < -60 || foe.y > H + 60

/** Sparks flying from [x], [y]. */
export function burst(core: Core, x: number, y: number, colors: readonly string[], n = 12, speed = 70) {
  for (let k = 0; k < n; k++) {
    const a = core.rng.next() * Math.PI * 2
    const s = speed * (0.3 + core.rng.next() * 0.7)
    core.bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3 + core.rng.next() * 0.5, size: core.rng.next() < 0.3 ? 2 : 1, color: colors[k % colors.length]! })
  }
}

/** Hurts [foe] by [dmg]; true when that kills it (then it is marked dead, scored and its wave counted). */
export function hurt(core: Core, foe: Foe, dmg: number): boolean {
  if (foe.dead || foe.armored) return false
  foe.hp -= dmg
  foe.flash = 0.08
  if (foe.hp > 0) return false
  foe.dead = true
  core.score += foe.score
  if (foe.wave !== undefined) {
    const wave = core.waves[foe.wave]
    if (wave) {
      wave.killed++
      wave.left--
      if (wave.left <= 0 && wave.killed === wave.size && wave.prize) core.pickups.push({ x: foe.x, y: foe.y, vx: -20, vy: 0, kind: wave.prize, age: 0 })
    }
  }
  if (foe.drop) core.pickups.push({ x: foe.x, y: foe.y, vx: -20, vy: 0, kind: foe.drop, age: 0 })
  return true
}

/** Forgets a foe that left the screen; its wave can no longer be shot down whole. */
function leave(core: Core, foe: Foe) {
  if (foe.wave !== undefined) {
    const wave = core.waves[foe.wave]
    if (wave) wave.left--
  }
}

/**
 * The shared part of a step: scrolling, the script, foes moving and shooting, all bullets moving,
 * shots hitting foes (through [onKill] for the game's own explosion), sparks and pick-ups drifting.
 * The ship's side (being hit, picking up) is the game's.
 */
export function stepCore(core: Core, spawn: (cue: Cue) => void, onKill: (foe: Foe) => void, holdScroll = false) {
  core.time += DT
  if (!holdScroll) core.scroll = Math.min(core.stage.length, core.scroll + core.speed * DT)
  runCues(core, spawn)
  for (const foe of core.foes) if (!foe.dead) stepFoe(core, foe)
  // Shots.
  for (const shot of core.shots) {
    if (shot.homing) {
      let best: Foe | undefined
      let near = Infinity
      for (const foe of core.foes) {
        if (foe.dead || foe.armored || foe.x < shot.x - 10) continue
        const d = Math.hypot(foe.x - shot.x, foe.y - shot.y)
        if (d < near) [best, near] = [foe, d]
      }
      if (best) {
        const speed = Math.hypot(shot.vx, shot.vy)
        const want = Math.atan2(best.y - shot.y, best.x - shot.x)
        let angle = Math.atan2(shot.vy, shot.vx)
        let turn = want - angle
        while (turn > Math.PI) turn -= Math.PI * 2
        while (turn < -Math.PI) turn += Math.PI * 2
        angle += Math.max(-shot.homing * DT, Math.min(shot.homing * DT, turn))
        shot.vx = Math.cos(angle) * speed
        shot.vy = Math.sin(angle) * speed
      }
    }
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    shot.life -= DT
    if (core.stage.walls && hitsWall(core, shot.x, shot.y, 1)) {
      if (shot.bounce && shot.bounce > 0) {
        shot.bounce--
        shot.vy = -shot.vy
        shot.y += shot.vy * DT * 2
      } else if (!shot.pierce || shot.r < 6) shot.life = 0
    }
    if (shot.life <= 0) continue
    for (const foe of core.foes) {
      if (foe.dead) continue
      if (Math.abs(foe.x - shot.x) > foe.r + shot.r || Math.abs(foe.y - shot.y) > foe.r + shot.r) continue
      if (Math.hypot(foe.x - shot.x, foe.y - shot.y) > foe.r + shot.r) continue
      if (shot.pierce) {
        if (shot.hits?.includes(foe.id)) continue
        ;(shot.hits ??= []).push(foe.id)
      }
      if (foe.armored) {
        if (!shot.pierce) shot.life = 0
        core.events.push({ kind: 'clink', x: shot.x, y: shot.y })
        if (!shot.pierce) break
        continue
      }
      if (hurt(core, foe, shot.dmg)) onKill(foe)
      else core.events.push({ kind: 'hit', x: shot.x, y: shot.y })
      if (!shot.pierce) {
        shot.life = 0
        break
      }
    }
  }
  core.shots = core.shots.filter(shot => shot.life > 0 && shot.x < W + 20 && shot.x > -20 && shot.y > -20 && shot.y < H + 20)
  for (const shot of core.foeShots) {
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    shot.life -= DT
    if (core.stage.walls && hitsWall(core, shot.x, shot.y, 1)) shot.life = 0
  }
  core.foeShots = core.foeShots.filter(shot => shot.life > 0 && shot.x > -10 && shot.x < W + 10 && shot.y > -10 && shot.y < H + 10)
  for (const foe of core.foes) if (!foe.dead && offScreen(foe) && !foe.boss) {
    foe.dead = true
    leave(core, foe)
  }
  core.foes = core.foes.filter(foe => !foe.dead)
  for (const bit of core.bits) {
    bit.x += bit.vx * DT
    bit.y += bit.vy * DT
    bit.vx *= 0.97
    bit.vy *= 0.97
    bit.life -= DT
  }
  core.bits = core.bits.filter(bit => bit.life > 0)
  for (const pickup of core.pickups) {
    pickup.age += DT
    pickup.x += pickup.vx * DT
    pickup.y += Math.sin(pickup.age * 3) * 12 * DT
  }
  core.pickups = core.pickups.filter(pickup => pickup.x > -12)
}

/** Builds walls column by column from [shape] (world x → [ceiling, floor] heights), smooth. */
export function makeWalls(length: number, shape: (wx: number) => [number, number]): Walls {
  const n = Math.ceil((length + W * 2) / COLUMN)
  const top: number[] = []
  const bottom: number[] = []
  for (let k = 0; k < n; k++) {
    const [t, b] = shape(k * COLUMN)
    top.push(Math.max(0, Math.round(t)))
    bottom.push(Math.max(0, Math.round(b)))
  }
  return { top, bottom }
}
