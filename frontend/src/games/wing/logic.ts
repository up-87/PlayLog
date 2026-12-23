import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Comet Wing: a 3D shooter on rails. The ship flies on by itself, ever forward (towards −z), and the
 * player moves it about a box of air ahead of the camera: up, down, left, right. It fires bolts where
 * its nose points, drops nova bombs, rolls to bat bullets away and boosts. Three stages, each with a
 * boss at its end: the Coral Sea (the Tidewalker, a crab of iron), the Shard Belt (the Hive Carrier)
 * and the Ember Citadel (the Overseer). Rings mend the shield, gold ones more, blue ones double the
 * bolts. Distances are in metres, time in seconds, stepped 60 times a second.
 */

export const DT = 1 / 60
export const STAGES = 3
export const BOX = { x: 24, low: 3, high: 26 }
export const SHIP_R = 1.6
export const SPEED = 40
export const BOSS_AHEAD = 78

export type Look = 'sea' | 'space' | 'lava'

export type Ship = {
  x: number
  y: number
  vx: number
  vy: number
  shield: number
  /** Leaning into a turn, for the picture. */
  bank: number
  /** Time left of a roll, and which way. */
  rolling: number
  rollDir: number
  rollCool: number
  energy: number
  boosting: boolean
  cool: number
  laser: 1 | 2 | 3
  bombs: number
  invuln: number
}

export type Foe = {
  id: number
  kind: string
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  hp: number
  max: number
  r: number
  age: number
  score: number
  flash: number
  boss?: boolean
  /** Not hurt until its guard is down. */
  armored?: boolean
  /** The boss this is a part of, and where on it. */
  owner?: number
  ox?: number
  oy?: number
  oz?: number
  dead?: boolean
  s: Record<string, number>
}

export type Shot = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; kind: 'bolt' | 'bomb' | 'foe' | 'ring'; r: number }

/** What stands in the air or lies about: a box to fly round, or a ring to fly through. */
export type Thing = { kind: string; x: number; y: number; z: number; w: number; h: number; d: number; solid: boolean; taken?: boolean; phase?: number }

export type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; color: string }

export type Cue = { at: number; what: string; x?: number; y?: number }

export type Stage = { look: Look; length: number; cues: Cue[]; things: Thing[] }

export type Event = { kind: string; x?: number; y?: number; z?: number }

export type Run = {
  level: Level
  rng: Random
  seed: string
  stageNo: number
  stage: Stage
  /** How far the ship has flown into the stage: it is at z = −dist. */
  dist: number
  speed: number
  time: number
  ship: Ship
  foes: Foe[]
  shots: Shot[]
  sparks: Spark[]
  cue: number
  events: Event[]
  score: number
  lives: number
  kills: number
  hits: number
  phase: 'play' | 'dying' | 'clear' | 'over' | 'won'
  timer: number
  bossUp: boolean
  nextId: number
  checkpoint: number
}

export type Input = { x: number; y: number; fire: boolean; bomb: boolean; roll: boolean; boost: boolean }

export const RULES: Record<Level, { lives: number; hurt: number; heat: number }> = {
  easy: { lives: 3, hurt: 0.6, heat: 0.7 },
  medium: { lives: 3, hurt: 1, heat: 1 },
  hard: { lives: 2, hurt: 1.4, heat: 1.3 },
}

// ── Stages ───────────────────────────────────────────────────────────────────

export function makeStage(n: number, seed: string): Stage {
  const rng = new Random(seed, `wing-stage-${n}`)
  const look: Look = n === 1 ? 'sea' : n === 2 ? 'space' : 'lava'
  const length = 3600
  const cues: Cue[] = []
  const things: Thing[] = []
  const inBox = () => ({ x: (rng.next() - 0.5) * BOX.x * 1.6, y: BOX.low + 3 + rng.next() * (BOX.high - BOX.low - 6) })
  const ring = (z: number, kind: string) => {
    const { x, y } = inBox()
    things.push({ kind, x, y, z: -z, w: 5, h: 5, d: 1, solid: false })
  }
  // Rings along the way: silver often, gold now and then, blue twice, a bomb ring three times.
  for (let at = 250; at < length - 200; at += 260 + rng.int(120)) ring(at, rng.next() < 0.2 ? 'gold' : 'silver')
  ring(600, 'blue')
  ring(2000, 'blue')
  for (const at of [900, 1700, 2700]) ring(at, 'bombRing')
  const waves = n === 1 ? ['fighters', 'boats', 'fighters', 'chasers', 'mines'] : n === 2 ? ['fighters', 'rocks', 'chasers', 'mines', 'rocks'] : ['fighters', 'turrets', 'chasers', 'turrets', 'mines']
  let k = 0
  for (let at = 120; at < length - 150; at += 110 + rng.int(70), k++) cues.push({ at, what: waves[k % waves.length]!, ...inBox() })
  if (n === 2) for (let at = 100; at < length - 100; at += 90) cues.push({ at, what: 'rocks', ...inBox() })
  cues.push({ at: length, what: 'boss' })
  cues.sort((a, b) => a.at - b.at)
  if (n === 1) {
    // Sea stacks in the way, rock arches over it, islands far off.
    for (let at = 200; at < length - 100; at += 70 + rng.int(90)) {
      const w = 4 + rng.next() * 4
      things.push({ kind: 'stack', x: (rng.next() - 0.5) * 44, y: 14, z: -at, w, h: 28 + rng.next() * 8, d: w, solid: true })
    }
    for (const at of [700, 1500, 2300, 3100]) arch(things, -at, rng)
    for (let at = 0; at < length + 400; at += 60) {
      const side = rng.next() < 0.5 ? -1 : 1
      const w = 20 + rng.next() * 40
      things.push({ kind: 'island', x: side * (60 + rng.next() * 120), y: 0, z: -at, w, h: 6 + rng.next() * 30, d: w, solid: false })
    }
  } else if (n === 2) {
    // Wreckage of a station drifting in the belt.
    for (let at = 300; at < length - 100; at += 180 + rng.int(120)) {
      const { x, y } = inBox()
      things.push({ kind: 'hull', x, y, z: -at, w: 6 + rng.next() * 8, h: 3 + rng.next() * 4, d: 10 + rng.next() * 10, solid: true })
    }
  } else {
    // Walls with a gate to fly through, towers, and fences of light that switch on and off.
    for (let at = 300; at < length - 100; at += 320 + rng.int(80)) gate(things, -at, rng)
    for (let at = 160; at < length - 100; at += 140 + rng.int(60)) {
      const z = -at
      if (things.some(thing => thing.kind === 'gate' && Math.abs(thing.z - z) < 30)) continue
      things.push({ kind: 'fence', x: 0, y: BOX.low + 2 + rng.next() * 16, z, w: BOX.x * 2 + 8, h: 1.2, d: 1.2, solid: true, phase: rng.next() * 3 })
    }
    for (let at = 100; at < length; at += 50 + rng.int(40)) {
      const side = rng.next() < 0.5 ? -1 : 1
      things.push({ kind: 'tower', x: side * (32 + rng.next() * 40), y: 0, z: -at, w: 6, h: 20 + rng.next() * 30, d: 6, solid: false })
    }
  }
  return { look, length, cues, things }
}

/** An arch of rock over the way: two legs and a lintel; flying through it is worth a gold ring. */
function arch(things: Thing[], z: number, rng: Random) {
  const mid = (rng.next() - 0.5) * 20
  const half = 7
  things.push({ kind: 'arch', x: mid - half - 4, y: 15, z, w: 8, h: 30, d: 6, solid: true })
  things.push({ kind: 'arch', x: mid + half + 4, y: 15, z, w: 8, h: 30, d: 6, solid: true })
  things.push({ kind: 'arch', x: mid, y: 24, z, w: half * 2 + 16, h: 6, d: 6, solid: true })
  things.push({ kind: 'gold', x: mid, y: 12, z, w: 5, h: 5, d: 1, solid: false })
}

/** A wall right across, with one hole in it. */
function gate(things: Thing[], z: number, rng: Random) {
  const hw = 7
  const hh = 5.5
  const cx = (rng.next() - 0.5) * (BOX.x * 2 - 2 * hw - 6)
  const cy = BOX.low + hh + 2 + rng.next() * (BOX.high - BOX.low - 2 * hh - 4)
  const L = -BOX.x - 12
  const R = BOX.x + 12
  const T = BOX.high + 8
  const add = (x0: number, x1: number, y0: number, y1: number) => things.push({ kind: 'gate', x: (x0 + x1) / 2, y: (y0 + y1) / 2, z, w: x1 - x0, h: y1 - y0, d: 3, solid: true })
  add(L, cx - hw, 0, T)
  add(cx + hw, R, 0, T)
  add(cx - hw, cx + hw, 0, cy - hh)
  add(cx - hw, cx + hw, cy + hh, T)
}

export function newRun(seed: string, level: Level): Run {
  return {
    level,
    rng: new Random(seed, `wing-${level}`),
    seed,
    stageNo: 1,
    stage: makeStage(1, seed),
    dist: 0,
    speed: SPEED,
    time: 0,
    ship: newShip(),
    foes: [],
    shots: [],
    sparks: [],
    cue: 0,
    events: [],
    score: 0,
    lives: RULES[level].lives,
    kills: 0,
    hits: 0,
    phase: 'play',
    timer: 0,
    bossUp: false,
    nextId: 1,
    checkpoint: 0,
  }
}

function newShip(): Ship {
  return { x: 0, y: 12, vx: 0, vy: 0, shield: 100, bank: 0, rolling: 0, rollDir: 1, rollCool: 0, energy: 1, boosting: false, cool: 0, laser: 1, bombs: 3, invuln: 1.5 }
}

// ── Foes ─────────────────────────────────────────────────────────────────────

function addFoe(run: Run, foe: Omit<Foe, 'id' | 'age' | 'flash' | 's' | 'max' | 'vx' | 'vy' | 'vz'> & Partial<Pick<Foe, 'vx' | 'vy' | 'vz' | 's'>>): Foe {
  const made: Foe = { vx: 0, vy: 0, vz: 0, ...foe, id: run.nextId++, age: 0, flash: 0, max: foe.hp, s: foe.s ?? {} }
  run.foes.push(made)
  return made
}

const shipZ = (run: Run) => -run.dist

function spawn(run: Run, cue: Cue) {
  const r = run.rng
  const z = shipZ(run) - 220
  const x = cue.x ?? 0
  const y = cue.y ?? 12
  switch (cue.what) {
    case 'fighters': {
      // A V of five coming head on, weaving.
      for (let k = 0; k < 5; k++) {
        const side = k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2)
        addFoe(run, { kind: 'fighter', x: x + side * 5, y: y + Math.abs(side) * 1.5, z: z - Math.abs(side) * 6, vz: 26, hp: 2, r: 2, score: 100, s: { phase: k, gun: 1 + r.next() * 2 } })
      }
      break
    }
    case 'chasers': {
      // Three come up from behind, pass and turn to fight a while ahead.
      for (let k = 0; k < 3; k++) addFoe(run, { kind: 'chaser', x: (k - 1) * 10, y: y, z: shipZ(run) + 30 + k * 6, vz: -(run.speed + 30), hp: 3, r: 2.2, score: 200, s: { gun: 1.5 + k * 0.5 } })
      run.events.push({ kind: 'behind' })
      break
    }
    case 'boats':
      for (let k = 0; k < 3; k++) addFoe(run, { kind: 'boat', x: -20 + k * 20 + (r.next() - 0.5) * 6, y: 1, z: z + k * 25, vx: (r.next() - 0.5) * 6, hp: 4, r: 3, score: 250, s: { gun: 1 + k * 0.6 } })
      break
    case 'turrets':
      for (let k = 0; k < 3; k++) addFoe(run, { kind: 'turret', x: -18 + k * 18 + (r.next() - 0.5) * 6, y: 1.5, z: z + k * 30, hp: 4, r: 2.6, score: 250, s: { gun: 0.8 + k * 0.5 } })
      break
    case 'mines':
      for (let k = 0; k < 6; k++) addFoe(run, { kind: 'mine', x: (r.next() - 0.5) * BOX.x * 1.8, y: BOX.low + 2 + r.next() * (BOX.high - BOX.low - 4), z: z + k * 18, hp: 1, r: 1.8, score: 80 })
      break
    case 'rocks':
      for (let k = 0; k < 7; k++) {
        const size = 1.5 + r.next() * 3
        addFoe(run, { kind: 'rock', x: (r.next() - 0.5) * BOX.x * 2.2, y: BOX.low + r.next() * (BOX.high - BOX.low), z: z + r.next() * 60, vx: (r.next() - 0.5) * 3, vy: (r.next() - 0.5) * 2, hp: Math.ceil(size), r: size, score: 50, s: { spin: r.next() * 6, size } })
      }
      break
    case 'boss':
      spawnBoss(run)
      break
  }
}

function spawnBoss(run: Run) {
  run.bossUp = true
  run.events.push({ kind: 'boss' })
  const hp = { easy: 0.7, medium: 1, hard: 1.3 }[run.level]
  const z = shipZ(run) - BOSS_AHEAD - 120
  const n = run.stageNo
  if (n === 1) {
    const body = addFoe(run, { kind: 'tidewalker', x: 0, y: 10, z, hp: Math.round(60 * hp), r: 7, score: 8000, boss: true, armored: true })
    for (const side of [-1, 1]) addFoe(run, { kind: 'claw', x: side * 14, y: 9, z, hp: Math.round(30 * hp), r: 4, score: 1500, owner: body.id, ox: side * 14, oy: -1, oz: 4, s: { side } })
  } else if (n === 2) {
    const hull = addFoe(run, { kind: 'carrier', x: 0, y: 14, z, hp: Math.round(70 * hp), r: 5, score: 10000, boss: true, armored: true })
    for (let k = 0; k < 4; k++) addFoe(run, { kind: 'engine', x: 0, y: 14, z, hp: Math.round(22 * hp), r: 3, score: 1200, owner: hull.id, ox: (k % 2 ? 1 : -1) * 15, oy: (k < 2 ? -1 : 1) * 4, oz: 10, s: { k } })
  } else {
    const core = addFoe(run, { kind: 'overseer', x: 0, y: 14, z, hp: Math.round(110 * hp), r: 5.5, score: 15000, boss: true, armored: true })
    for (let k = 0; k < 6; k++) addFoe(run, { kind: 'panel', x: 0, y: 14, z, hp: Math.round(14 * hp), r: 2.8, score: 800, owner: core.id, ox: 0, oy: 0, oz: 0, s: { k } })
  }
}

/** A foe's bullet aimed where the ship is, at [speed] towards it as the ship sees it. */
function fireAt(run: Run, foe: Foe, speed = 55, spread = 0) {
  const ship = run.ship
  const dx = ship.x - foe.x + (run.rng.next() - 0.5) * spread
  const dy = ship.y - foe.y + (run.rng.next() - 0.5) * spread
  const dz = shipZ(run) - foe.z
  const d = Math.hypot(dx, dy, dz) || 1
  const s = speed * RULES[run.level].heat
  run.shots.push({ x: foe.x, y: foe.y, z: foe.z + 1, vx: (dx / d) * s, vy: (dy / d) * s, vz: (dz / d) * s - run.speed, life: 6, dmg: 8, kind: 'foe', r: 0.9 })
  run.events.push({ kind: 'foeFire', x: foe.x, y: foe.y, z: foe.z })
}

/** A ring of bullets in the ship's plane, opening as it comes, a gap left at [gap]. */
function fireRing(run: Run, foe: Foe, count: number, gap?: number) {
  const s = 18 * RULES[run.level].heat
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2
    if (gap !== undefined && Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))) < 0.5) continue
    run.shots.push({ x: foe.x, y: foe.y, z: foe.z + 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, vz: 40 * RULES[run.level].heat - run.speed, life: 6, dmg: 8, kind: 'ring', r: 1 })
  }
}

function stepFoe(run: Run, foe: Foe) {
  const ship = run.ship
  const ahead = shipZ(run) - foe.z
  foe.age += DT
  if (foe.flash > 0) foe.flash -= DT
  const gunReady = () => {
    foe.s.gun = (foe.s.gun ?? 1) - DT * RULES[run.level].heat
    if (foe.s.gun > 0) return false
    return true
  }
  switch (foe.kind) {
    case 'fighter':
      foe.x += Math.sin(foe.age * 2 + (foe.s.phase ?? 0)) * 6 * DT
      foe.z += foe.vz * DT
      if (ahead > 40 && ahead < 170 && gunReady()) {
        foe.s.gun = 2.2
        fireAt(run, foe)
      }
      break
    case 'chaser': {
      // Past the ship, it slows to keep 60 m ahead, fights, then leaves upwards.
      if (ahead < 60) foe.z += foe.vz * DT
      else {
        foe.z = shipZ(run) - 60
        foe.s.stay = (foe.s.stay ?? 0) + DT
        foe.x += (ship.x + Math.sin(foe.age + foe.id) * 10 - foe.x) * DT
        foe.y += (ship.y + 3 - foe.y) * DT
        if (gunReady()) {
          foe.s.gun = 1.6
          fireAt(run, foe)
        }
        if (foe.s.stay > 6) {
          foe.y += 20 * DT * foe.s.stay
          if (foe.y > 60) foe.dead = true
        }
      }
      break
    }
    case 'boat':
      foe.x += foe.vx * DT
      if (ahead > 30 && ahead < 150 && gunReady()) {
        foe.s.gun = 2
        fireAt(run, foe, 50, 3)
      }
      break
    case 'turret':
      if (ahead > 30 && ahead < 160 && gunReady()) {
        foe.s.gun = 1.7
        fireAt(run, foe, 55)
      }
      break
    case 'mine':
      foe.y += Math.sin(foe.age * 2 + foe.id) * 0.5 * DT
      break
    case 'rock':
      foe.x += foe.vx * DT
      foe.y += foe.vy * DT
      break
    default:
      stepBoss(run, foe)
  }
  // Everything that is not a boss part goes when the ship has passed it.
  if (!foe.boss && foe.owner === undefined && foe.z > shipZ(run) + 20) foe.dead = true
}

function stepBoss(run: Run, foe: Foe) {
  const ship = run.ship
  const owner = foe.owner !== undefined ? run.foes.find(other => other.id === foe.owner && !other.dead) : undefined
  if (foe.owner !== undefined && !owner) {
    foe.dead = true
    return
  }
  const t = foe.age
  const want = shipZ(run) - BOSS_AHEAD
  const gun = (seconds: number) => {
    foe.s.gun = (foe.s.gun ?? seconds) - DT * RULES[run.level].heat
    if (foe.s.gun > 0) return false
    foe.s.gun = seconds
    return true
  }
  // The boss glides in to its place ahead and keeps it.
  if (foe.boss) foe.z += (want - foe.z) * Math.min(1, DT * 1.5)
  switch (foe.kind) {
    case 'tidewalker': {
      foe.x = Math.sin(t * 0.5) * 8
      foe.y = 10 + Math.sin(t * 1.3) * 1.5
      const claws = run.foes.filter(other => other.owner === foe.id && !other.dead).length
      foe.armored = claws > 0
      if (!foe.armored && gun(1.6)) fireRing(run, foe, 14, run.rng.next() * Math.PI * 2)
      if (foe.armored && gun(2.4)) fireAt(run, foe, 50, 2)
      break
    }
    case 'claw': {
      // It swings out towards the ship and snaps.
      const side = foe.s.side ?? 1
      const reach = Math.max(0, Math.sin(t * 1.2 + (side > 0 ? 0 : Math.PI)))
      foe.x = owner!.x + side * 14 + (ship.x - owner!.x - side * 14) * reach * 0.5
      foe.y = owner!.y - 1 + (ship.y - owner!.y) * reach * 0.4
      foe.z = owner!.z + 4 + reach * 30
      if (reach > 0.95 && gun(1.4)) fireAt(run, foe, 60, 4)
      break
    }
    case 'carrier': {
      foe.x = Math.sin(t * 0.35) * 6
      foe.y = 14 + Math.sin(t * 0.7) * 2
      const engines = run.foes.filter(other => other.owner === foe.id && !other.dead).length
      foe.armored = engines > 0
      // Fighters out of the hangar.
      foe.s.hangar = (foe.s.hangar ?? 2) - DT
      if (foe.s.hangar <= 0) {
        foe.s.hangar = engines > 0 ? 4.5 : 3
        for (const side of [-1, 1]) addFoe(run, { kind: 'fighter', x: foe.x + side * 4, y: foe.y - 3, z: foe.z + 8, vz: 30, hp: 2, r: 2, score: 100, s: { phase: side, gun: 1.5 } })
      }
      if (!foe.armored && gun(1.2)) for (let k = 0; k < 3; k++) fireAt(run, foe, 60, 6)
      break
    }
    case 'engine': {
      foe.x = owner!.x + foe.ox!
      foe.y = owner!.y + foe.oy!
      foe.z = owner!.z + foe.oz!
      if (gun(2.6 + (foe.s.k ?? 0) * 0.3)) fireAt(run, foe, 55, 2)
      break
    }
    case 'overseer': {
      foe.x = Math.sin(t * 0.6) * 10
      foe.y = 14 + Math.cos(t * 0.45) * 5
      const panels = run.foes.filter(other => other.owner === foe.id && !other.dead).length
      foe.armored = panels > 0
      if (gun(foe.armored ? 2.6 : 1.5)) fireRing(run, foe, foe.armored ? 12 : 18, Math.atan2(ship.y - foe.y, ship.x - foe.x) + Math.PI)
      if (!foe.armored && Math.floor(t * 60) % 50 === 0) fireAt(run, foe, 65)
      break
    }
    case 'panel': {
      const a = t * 1.1 + ((foe.s.k ?? 0) / 6) * Math.PI * 2
      foe.x = owner!.x + Math.cos(a) * 11
      foe.y = owner!.y + Math.sin(a) * 8
      foe.z = owner!.z + 3
      if (gun(3 + (foe.s.k ?? 0) * 0.4)) fireAt(run, foe, 50)
      break
    }
  }
}

// ── The ship ─────────────────────────────────────────────────────────────────

/** Where the bolts go: the nose leans with the ship's sway. */
export function aim(ship: Ship): [number, number, number] {
  const ax = (ship.vx / 26) * 0.22
  const ay = (ship.vy / 26) * 0.18
  const d = Math.hypot(ax, ay, 1)
  return [ax / d, ay / d, -1 / d]
}

function fireBolts(run: Run) {
  const ship = run.ship
  const [ax, ay, az] = aim(ship)
  const speed = 180
  const z = shipZ(run) - 2
  const put = (dx: number) => run.shots.push({ x: ship.x + dx, y: ship.y, z, vx: ax * speed, vy: ay * speed, vz: az * speed - run.speed, life: 1.4, dmg: ship.laser === 3 ? 2 : 1, kind: 'bolt', r: 0.8 })
  if (ship.laser === 1) put(0)
  else {
    put(-1.4)
    put(1.4)
  }
  run.events.push({ kind: 'bolt' })
}

function stepShip(run: Run, input: Input) {
  const ship = run.ship
  const len = Math.hypot(input.x, input.y)
  const k = len > 1 ? 1 / len : 1
  const top = (ship.rolling > 0 ? 38 : 26)
  ship.vx += (input.x * k * top - ship.vx) * Math.min(1, DT * 6)
  ship.vy += (input.y * k * top - ship.vy) * Math.min(1, DT * 6)
  ship.x = Math.max(-BOX.x, Math.min(BOX.x, ship.x + ship.vx * DT))
  ship.y = Math.max(BOX.low, Math.min(BOX.high, ship.y + ship.vy * DT))
  ship.bank += (ship.vx / 26 * 0.7 - ship.bank) * Math.min(1, DT * 8)
  ship.invuln = Math.max(0, ship.invuln - DT)
  // A roll bats bullets away for a moment.
  ship.rollCool -= DT
  if (input.roll && ship.rollCool <= 0) {
    ship.rolling = 0.6
    ship.rollDir = input.x < 0 ? -1 : 1
    ship.rollCool = 1
    run.events.push({ kind: 'roll' })
  }
  ship.rolling = Math.max(0, ship.rolling - DT)
  // Boost while there is energy.
  ship.boosting = input.boost && ship.energy > 0.05
  ship.energy = Math.max(0, Math.min(1, ship.energy + (ship.boosting ? -0.7 : 0.22) * DT))
  run.speed += ((ship.boosting ? SPEED * 1.7 : SPEED) - run.speed) * Math.min(1, DT * 3)
  ship.cool -= DT
  if (input.fire && ship.cool <= 0) {
    fireBolts(run)
    ship.cool = 0.13
  }
  if (input.bomb && ship.bombs > 0 && !run.shots.some(shot => shot.kind === 'bomb')) {
    ship.bombs--
    const [ax, ay, az] = aim(ship)
    run.shots.push({ x: ship.x, y: ship.y - 0.5, z: shipZ(run) - 2, vx: ax * 70, vy: ay * 70, vz: az * 70 - run.speed, life: 0.9, dmg: 0, kind: 'bomb', r: 1.2 })
    run.events.push({ kind: 'bombOut' })
  }
}

function hurtShip(run: Run, amount: number, x?: number, y?: number, z?: number) {
  const ship = run.ship
  if (ship.invuln > 0 || run.phase !== 'play') return
  ship.shield -= amount * RULES[run.level].hurt
  ship.invuln = 0.8
  run.hits++
  run.events.push({ kind: 'hurt', x, y, z })
  if (ship.shield <= 0) {
    ship.shield = 0
    run.phase = 'dying'
    run.timer = 0
    explode(run, ship.x, ship.y, shipZ(run), 3, 40)
    run.events.push({ kind: 'lost' })
  }
}

function explode(run: Run, x: number, y: number, z: number, size: number, n = 14) {
  const colors = ['#fff6c0', '#ffb030', '#ff6a20', '#ffe070']
  for (let k = 0; k < n; k++) {
    const a = run.rng.next() * Math.PI * 2
    const b = (run.rng.next() - 0.5) * Math.PI
    const s = (4 + run.rng.next() * 10) * size * 0.5
    const life = 0.4 + run.rng.next() * 0.5
    run.sparks.push({ x, y, z, vx: Math.cos(a) * Math.cos(b) * s, vy: Math.sin(b) * s, vz: Math.sin(a) * Math.cos(b) * s - run.speed * 0.6, life, max: life, size: size * (0.3 + run.rng.next() * 0.5), color: colors[k % colors.length]! })
  }
}

function hurtFoe(run: Run, foe: Foe, dmg: number) {
  if (foe.dead) return
  if (foe.armored) {
    run.events.push({ kind: 'clink', x: foe.x, y: foe.y, z: foe.z })
    return
  }
  foe.hp -= dmg
  foe.flash = 0.1
  if (foe.hp > 0) {
    run.events.push({ kind: 'hit' })
    return
  }
  foe.dead = true
  run.kills++
  run.score += foe.score
  explode(run, foe.x, foe.y, foe.z, foe.boss ? 6 : foe.r, foe.boss ? 50 : 14)
  run.events.push({ kind: foe.boss ? 'bigBoom' : 'boom', x: foe.x, y: foe.y, z: foe.z })
  if (foe.boss) {
    for (const part of run.foes) if (part.owner === foe.id && !part.dead) {
      part.dead = true
      explode(run, part.x, part.y, part.z, 3)
    }
    run.shots = run.shots.filter(shot => shot.kind === 'bolt')
    run.phase = 'clear'
    run.timer = 0
    // A bonus for the shield kept.
    run.score += Math.round(run.ship.shield) * 20
    run.events.push({ kind: 'clear' })
  }
}

function boom(run: Run, shot: Shot) {
  explode(run, shot.x, shot.y, shot.z, 7, 40)
  run.events.push({ kind: 'nova', x: shot.x, y: shot.y, z: shot.z })
  for (const foe of run.foes) if (!foe.dead && Math.hypot(foe.x - shot.x, foe.y - shot.y, foe.z - shot.z) < 26 + foe.r) hurtFoe(run, foe, foe.boss || foe.owner !== undefined ? 12 : 20)
  run.shots = run.shots.filter(other => (other.kind !== 'foe' && other.kind !== 'ring') || Math.hypot(other.x - shot.x, other.y - shot.y, other.z - shot.z) > 30)
}

/** Whether a ball at [x], [y], [z] of radius [r] touches the box [thing]. */
export function touches(thing: Thing, x: number, y: number, z: number, r: number) {
  const dx = Math.max(Math.abs(x - thing.x) - thing.w / 2, 0)
  const dy = Math.max(Math.abs(y - thing.y) - thing.h / 2, 0)
  const dz = Math.max(Math.abs(z - thing.z) - thing.d / 2, 0)
  return dx * dx + dy * dy + dz * dz < r * r
}

/** A fence of light is on two seconds in every three and a half. */
export const fenceOn = (thing: Thing, time: number) => ((time + (thing.phase ?? 0)) % 3.5) < 2

function respawn(run: Run) {
  run.lives--
  if (run.lives <= 0) {
    run.phase = 'over'
    run.events.push({ kind: 'over' })
    return
  }
  const L = run.stage.length
  run.checkpoint = run.dist >= L ? L - 150 : run.dist >= L / 2 ? L / 2 : 0
  run.dist = run.checkpoint
  run.cue = run.stage.cues.findIndex(cue => cue.at > run.checkpoint)
  if (run.cue < 0) run.cue = run.stage.cues.length
  run.foes = []
  run.shots = []
  run.bossUp = false
  for (const thing of run.stage.things) if (-thing.z > run.checkpoint) thing.taken = false
  const laser = run.ship.laser
  run.ship = newShip()
  run.ship.laser = Math.max(1, laser - 1) as 1 | 2 | 3
  run.ship.invuln = 2.5
  run.phase = 'play'
}

function nextStage(run: Run) {
  if (run.stageNo >= STAGES) {
    run.phase = 'won'
    run.events.push({ kind: 'won' })
    return
  }
  run.stageNo++
  run.stage = makeStage(run.stageNo, run.seed)
  run.dist = 0
  run.cue = 0
  run.checkpoint = 0
  run.foes = []
  run.shots = []
  run.bossUp = false
  const ship = run.ship
  ship.shield = Math.min(100, ship.shield + 40)
  ship.bombs = Math.max(ship.bombs, 3)
  ship.x = 0
  ship.y = 12
  ship.invuln = 2
  run.phase = 'play'
}

export function step(run: Run, input: Input) {
  run.events.length = 0
  if (run.phase === 'over' || run.phase === 'won') return
  run.time += DT
  run.timer += DT
  const ship = run.ship
  if (run.phase === 'dying') {
    stepSparks(run)
    if (run.timer > 2.2) respawn(run)
    return
  }
  stepShip(run, run.phase === 'clear' ? { x: -ship.x / 20, y: (14 - ship.y) / 20, fire: false, bomb: false, roll: false, boost: run.timer > 2 } : input)
  // Onwards; during a boss fight the stage does not end, but the ship flies on.
  run.dist += run.speed * DT
  if (!run.bossUp && run.phase === 'play') run.dist = Math.min(run.dist, run.stage.length)
  const cues = run.stage.cues
  while (run.phase === 'play' && run.cue < cues.length && cues[run.cue]!.at <= run.dist) spawn(run, cues[run.cue++]!)
  for (const foe of run.foes) if (!foe.dead) stepFoe(run, foe)
  const z = shipZ(run)
  // Shots.
  for (const shot of run.shots) {
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    shot.z += shot.vz * DT
    shot.life -= DT
    if (shot.kind === 'bomb') {
      if (shot.life <= 0 || run.foes.some(foe => !foe.dead && Math.hypot(foe.x - shot.x, foe.y - shot.y, foe.z - shot.z) < foe.r + 3)) {
        shot.life = 0
        boom(run, shot)
      }
      continue
    }
    if (shot.kind === 'bolt') {
      for (const foe of run.foes) {
        if (foe.dead || Math.abs(foe.z - shot.z) > foe.r + 3) continue
        if (Math.hypot(foe.x - shot.x, foe.y - shot.y, foe.z - shot.z) < foe.r + shot.r + 0.6) {
          hurtFoe(run, foe, shot.dmg)
          shot.life = 0
          break
        }
      }
      if (shot.life > 0) for (const thing of run.stage.things) {
        if (thing.solid && Math.abs(thing.z - shot.z) < thing.d / 2 + 2 && touches(thing, shot.x, shot.y, shot.z, 0.3) && (thing.kind !== 'fence' || fenceOn(thing, run.time))) {
          shot.life = 0
          run.events.push({ kind: 'spark', x: shot.x, y: shot.y, z: shot.z })
          break
        }
      }
      continue
    }
    // The foes' bullets: batted away by a roll, else they hurt.
    const d = Math.hypot(shot.x - ship.x, shot.y - ship.y, shot.z - z)
    if (ship.rolling > 0 && d < 4.5) {
      shot.life = 0
      run.events.push({ kind: 'deflect', x: shot.x, y: shot.y, z: shot.z })
    } else if (d < SHIP_R + shot.r) {
      shot.life = 0
      hurtShip(run, shot.dmg, shot.x, shot.y, shot.z)
    }
  }
  run.shots = run.shots.filter(shot => shot.life > 0 && shot.z < z + 15)
  if (run.phase === 'play') {
    // Bumping into foes, things; flying through rings.
    for (const foe of run.foes) {
      if (foe.dead || Math.abs(foe.z - z) > foe.r + 2) continue
      if (Math.hypot(foe.x - ship.x, foe.y - ship.y, foe.z - z) < foe.r + SHIP_R) {
        hurtShip(run, foe.kind === 'mine' ? 20 : 15, foe.x, foe.y, foe.z)
        if (!foe.boss && foe.owner === undefined) hurtFoe(run, foe, 99)
      }
    }
    for (const thing of run.stage.things) {
      if (Math.abs(thing.z - z) > thing.d / 2 + 3) continue
      if (thing.solid) {
        if (touches(thing, ship.x, ship.y, z, SHIP_R) && (thing.kind !== 'fence' || fenceOn(thing, run.time))) {
          hurtShip(run, thing.kind === 'fence' ? 12 : 20)
          // Pushed out sideways, so one bump is not three.
          if (thing.kind !== 'fence') ship.x += ship.x >= thing.x ? 1.5 : -1.5
        }
      } else if (!thing.taken && ['silver', 'gold', 'blue', 'bombRing'].includes(thing.kind) && Math.hypot(thing.x - ship.x, thing.y - ship.y) < 4 && Math.abs(thing.z - z) < 2) {
        thing.taken = true
        run.score += thing.kind === 'gold' ? 500 : 100
        if (thing.kind === 'silver') ship.shield = Math.min(100, ship.shield + 20)
        if (thing.kind === 'gold') ship.shield = Math.min(100, ship.shield + 40)
        if (thing.kind === 'blue') ship.laser = Math.min(3, ship.laser + 1) as 1 | 2 | 3
        if (thing.kind === 'bombRing') ship.bombs = Math.min(9, ship.bombs + 1)
        run.events.push({ kind: 'ring', x: thing.x, y: thing.y, z: thing.z })
      }
    }
  }
  run.foes = run.foes.filter(foe => !foe.dead)
  stepSparks(run)
  if (run.phase === 'clear' && run.timer > 4.5) nextStage(run)
}

function stepSparks(run: Run) {
  for (const spark of run.sparks) {
    spark.x += spark.vx * DT
    spark.y += spark.vy * DT
    spark.z += spark.vz * DT
    spark.vx *= 0.96
    spark.vy *= 0.96
    spark.life -= DT
  }
  run.sparks = run.sparks.filter(spark => spark.life > 0)
}
