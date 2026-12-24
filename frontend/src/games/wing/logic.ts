import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Comet Wing: a 3D shooter on rails. The ship flies on by itself, ever forward (towards −z), and the
 * player moves it about a box of air ahead of the camera: up, down, left, right. A tap of fire sends
 * bolts where its nose points; holding it charges a shot that locks on to the foe nearest the sights
 * and homes in on it when let go. It drops nova bombs, rolls to either side to dodge and bat bullets
 * away, and boosts. Six stages, each with a boss at its end: the Coral Sea (the Tidewalker), the Shard
 * Belt (the Hive Carrier), the Ember Citadel (the Overseer), the Storm Front (the Thunderhead), the
 * Frost Rings (the Rimeworm) and the Hollow Throne (the Sovereign). Rings mend the shield, gold ones
 * more, blue ones double the bolts. Now and then a wingmate has foes on its tail and calls for help.
 * Distances are in metres, time in seconds, stepped 60 times a second.
 */

export const DT = 1 / 60
export const STAGES = 6
export const BOX = { x: 24, low: 3, high: 26 }
export const SHIP_R = 1.6
export const SPEED = 40
export const BOSS_AHEAD = 78
/** Seconds fire is held before the charge builds, and how long it then takes to fill. */
export const CHARGE_DELAY = 0.22
export const CHARGE_TIME = 0.75

export type Look = 'sea' | 'space' | 'lava' | 'storm' | 'ice' | 'core'
export const STAGE_LOOKS: readonly Look[] = ['sea', 'space', 'lava', 'storm', 'ice', 'core']

/** The wingmates, in the order they call for help: one a stage. */
export const MATES = ['bix', 'sable', 'juno'] as const
export type MateName = (typeof MATES)[number]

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
  /** Whether fire was held the step before, how long it has been held, and the charge built (0 to 1). */
  fireHeld: boolean
  holdTime: number
  charge: number
  /** The foe the full charge is locked on to. */
  lock?: number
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
  /** Only a sight, or a danger that is not a body: shots pass through it and nothing locks on to it. */
  ghost?: boolean
  /** The boss this is a part of, and where on it. */
  owner?: number
  ox?: number
  oy?: number
  oz?: number
  dead?: boolean
  s: Record<string, number>
}

export type Shot = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; kind: 'bolt' | 'bomb' | 'foe' | 'ring' | 'charge'; r: number; target?: number }

/** What stands in the air or lies about: a box to fly round, or a ring to fly through. */
export type Thing = { kind: string; x: number; y: number; z: number; w: number; h: number; d: number; solid: boolean; taken?: boolean; phase?: number }

export type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; color: string }

export type Cue = { at: number; what: string; x?: number; y?: number; say?: string }

export type Stage = { look: Look; length: number; cues: Cue[]; things: Thing[] }

/** A wingmate in sight: chased (foes on its tail), saved (flying off ahead) or hit (falling back). */
export type Mate = { who: MateName; x: number; y: number; ahead: number; side: number; state: 'chased' | 'saved' | 'hit'; timer: number }

export type Event = { kind: string; x?: number; y?: number; z?: number; who?: string; what?: string }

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
  mates: Mate[]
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

export type Input = { x: number; y: number; fire: boolean; bomb: boolean; roll: boolean; rollLeft?: boolean; rollRight?: boolean; boost: boolean }

export const RULES: Record<Level, { lives: number; hurt: number; heat: number; rescue: number }> = {
  easy: { lives: 3, hurt: 0.6, heat: 0.7, rescue: 20 },
  medium: { lives: 3, hurt: 1, heat: 1, rescue: 16 },
  hard: { lives: 2, hurt: 1.4, heat: 1.3, rescue: 12 },
}

// ── Stages ───────────────────────────────────────────────────────────────────

const WAVES: Record<number, string[]> = {
  1: ['fighters', 'boats', 'fighters', 'chasers', 'mines'],
  2: ['fighters', 'rocks', 'chasers', 'mines', 'rocks'],
  3: ['fighters', 'turrets', 'chasers', 'turrets', 'mines'],
  4: ['fighters', 'swoopers', 'chasers', 'mines', 'swoopers'],
  5: ['fighters', 'ice', 'chasers', 'swoopers', 'ice', 'mines'],
  6: ['turrets', 'fighters', 'swoopers', 'chasers', 'mines', 'turrets'],
}

/** Things that switch on and off; off, they are no harm. */
const SWITCHING = new Set(['fence', 'lightning', 'piston'])

export function makeStage(n: number, seed: string): Stage {
  const rng = new Random(seed, `wing-stage-${n}`)
  const look = STAGE_LOOKS[n - 1] ?? 'sea'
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
  const waves = WAVES[n] ?? WAVES[1]!
  let k = 0
  for (let at = 120; at < length - 150; at += 110 + rng.int(70), k++) cues.push({ at, what: waves[k % waves.length]!, ...inBox() })
  if (n === 2) for (let at = 100; at < length - 100; at += 90) cues.push({ at, what: 'rocks', ...inBox() })
  // A wingmate in trouble, once a stage.
  cues.push({ at: n % 2 ? 1350 : 1600, what: 'rescue', x: rng.next() < 0.5 ? -1 : 1 })
  if (n === 1) cues.push({ at: 480, what: 'say', say: 'rollTip' })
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
  } else if (n === 3) {
    // Walls with a gate to fly through, towers, and fences of light that switch on and off.
    for (let at = 300; at < length - 100; at += 320 + rng.int(80)) gate(things, -at, rng)
    fences(things, rng, length, 140)
    for (let at = 100; at < length; at += 50 + rng.int(40)) {
      const side = rng.next() < 0.5 ? -1 : 1
      things.push({ kind: 'tower', x: side * (32 + rng.next() * 40), y: 0, z: -at, w: 6, h: 20 + rng.next() * 30, d: 6, solid: false })
    }
  } else if (n === 4) {
    // Pillars of lightning that strike now and then, and banks of cloud to fly through blind.
    for (let at = 220; at < length - 100; at += 150 + rng.int(90)) {
      const x = (rng.next() - 0.5) * BOX.x * 1.8
      things.push({ kind: 'lightning', x, y: 20, z: -at, w: 2.4, h: 44, d: 2.4, solid: true, phase: rng.next() * 3 })
    }
    for (let at = 0; at < length + 400; at += 45 + rng.int(40)) {
      const near = rng.next() < 0.3
      const side = rng.next() < 0.5 ? -1 : 1
      const w = 14 + rng.next() * 26
      things.push({ kind: 'cloud', x: near ? (rng.next() - 0.5) * 40 : side * (40 + rng.next() * 100), y: near ? 8 + rng.next() * 16 : 10 + rng.next() * 40, z: -at, w, h: w * 0.45, d: w * 0.8, solid: false })
    }
  } else if (n === 5) {
    // Bergs of ice adrift in the planet's rings.
    for (let at = 260; at < length - 100; at += 110 + rng.int(90)) {
      const { x, y } = inBox()
      const w = 5 + rng.next() * 5
      things.push({ kind: 'berg', x, y, z: -at, w, h: 4 + rng.next() * 5, d: w, solid: true, phase: rng.next() * 6 })
    }
  } else {
    // Inside the throne: walls and ribs, pistons that shut half the way, gates and fences of light.
    for (let at = 500; at < length - 100; at += 620 + rng.int(100)) gate(things, -at, rng)
    for (let at = 260, side = 1; at < length - 100; at += 170 + rng.int(80), side = -side) {
      if (things.some(thing => thing.kind === 'gate' && Math.abs(thing.z + at) < 40)) continue
      const reach = BOX.x + 10
      things.push({ kind: 'piston', x: side * (BOX.x + 12 - reach / 2), y: (BOX.high + 6) / 2, z: -at, w: reach, h: BOX.high + 6, d: 6, solid: true, phase: rng.next() * 3.5 })
    }
    fences(things, rng, length, 380)
    for (let at = 0; at < length + 400; at += 40) {
      things.push({ kind: 'rib', x: 0, y: BOX.high + 9, z: -at, w: BOX.x * 2 + 30, h: 3, d: 3, solid: false })
    }
  }
  return { look, length, cues, things }
}

/** Fences of light across, every [every] metres or so, kept clear of gates and pistons. */
function fences(things: Thing[], rng: Random, length: number, every: number) {
  for (let at = 160; at < length - 100; at += every + rng.int(60)) {
    const z = -at
    if (things.some(thing => (thing.kind === 'gate' || thing.kind === 'piston') && Math.abs(thing.z - z) < 30)) continue
    things.push({ kind: 'fence', x: 0, y: BOX.low + 2 + rng.next() * 16, z, w: BOX.x * 2 + 8, h: 1.2, d: 1.2, solid: true, phase: rng.next() * 3 })
  }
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
    mates: [],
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
  return { x: 0, y: 12, vx: 0, vy: 0, shield: 100, bank: 0, rolling: 0, rollDir: 1, rollCool: 0, energy: 1, boosting: false, cool: 0, laser: 1, bombs: 3, invuln: 1.5, fireHeld: false, holdTime: 0, charge: 0 }
}

/**
 * Whether a thing that switches is on: a fence of light two seconds in every three and a half, a
 * pillar of lightning one second in every three, a piston shut two in every three and a half.
 */
export function fenceOn(thing: Thing, time: number) {
  const t = time + (thing.phase ?? 0)
  return thing.kind === 'lightning' ? t % 3 < 1 : t % 3.5 < 2
}

/** Whether a solid thing hurts now: one that switches only while on. */
export const isOn = (thing: Thing, time: number) => !SWITCHING.has(thing.kind) || fenceOn(thing, time)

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
    case 'swoopers': {
      // Four sweep across from one side in a line, each firing once as it crosses the ship's path.
      const side = r.next() < 0.5 ? -1 : 1
      for (let k = 0; k < 4; k++) addFoe(run, { kind: 'swooper', x: side * (52 + k * 9), y: y + (r.next() - 0.5) * 6, z: shipZ(run) - 95 - k * 10, vx: -side * 24, hp: 2, r: 2, score: 150, s: { gun: 1, phase: k } })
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
    case 'ice':
      for (let k = 0; k < 7; k++) {
        const size = 1.5 + r.next() * 3
        addFoe(run, { kind: cue.what === 'ice' ? 'ice' : 'rock', x: (r.next() - 0.5) * BOX.x * 2.2, y: BOX.low + r.next() * (BOX.high - BOX.low), z: z + r.next() * 60, vx: (r.next() - 0.5) * 3, vy: (r.next() - 0.5) * 2, hp: Math.ceil(size), r: size, score: 50, s: { spin: r.next() * 6, size } })
      }
      break
    case 'rescue':
      rescue(run, cue.x ?? 1)
      break
    case 'say':
      run.events.push({ kind: 'say', what: cue.say })
      break
    case 'boss':
      spawnBoss(run)
      break
  }
}

/** A wingmate flies in ahead with two hunters on its tail. */
function rescue(run: Run, side: number) {
  const who = MATES[(run.stageNo - 1) % MATES.length]!
  run.mates.push({ who, x: side * 30, y: 14, ahead: 130, side, state: 'chased', timer: 0 })
  const index = run.mates.length - 1
  for (let k = 0; k < 2; k++) addFoe(run, { kind: 'hunter', x: side * 30, y: 15, z: shipZ(run) - 120, hp: 3, r: 2, score: 300, s: { mate: index, k, gun: 3 + k } })
  run.events.push({ kind: 'rescue', who })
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
  } else if (n === 3) {
    const core = addFoe(run, { kind: 'overseer', x: 0, y: 14, z, hp: Math.round(110 * hp), r: 5.5, score: 15000, boss: true, armored: true })
    for (let k = 0; k < 6; k++) addFoe(run, { kind: 'panel', x: 0, y: 14, z, hp: Math.round(14 * hp), r: 2.8, score: 800, owner: core.id, ox: 0, oy: 0, oz: 0, s: { k } })
  } else if (n === 4) {
    const cloud = addFoe(run, { kind: 'thunderhead', x: 0, y: 16, z, hp: Math.round(90 * hp), r: 6, score: 18000, boss: true, armored: true })
    for (let k = 0; k < 4; k++) addFoe(run, { kind: 'rod', x: 0, y: 16, z, hp: Math.round(18 * hp), r: 2.2, score: 1000, owner: cloud.id, s: { k } })
  } else if (n === 5) {
    const head = addFoe(run, { kind: 'rimeworm', x: 0, y: 14, z, hp: Math.round(100 * hp), r: 4, score: 20000, boss: true, armored: true })
    // Its body: segments to look at, and three glowing hearts to shoot.
    for (let k = 1; k <= 9; k++) {
      const heart = k % 3 === 0
      addFoe(run, { kind: heart ? 'node' : 'segment', x: 0, y: 14, z, hp: heart ? Math.round(18 * hp) : 1, r: heart ? 3 : 2.6, score: heart ? 1500 : 0, owner: head.id, ghost: !heart, s: { k } })
    }
  } else {
    const throne = addFoe(run, { kind: 'sovereign', x: 0, y: 15, z, hp: Math.round(140 * hp), r: 5, score: 30000, boss: true, armored: true })
    for (const side of [-1, 1]) addFoe(run, { kind: 'eye', x: 0, y: 15, z, hp: Math.round(20 * hp), r: 2, score: 2000, owner: throne.id, s: { side } })
    for (const side of [-1, 1]) addFoe(run, { kind: 'hand', x: side * 13, y: 11, z, hp: Math.round(26 * hp), r: 3.5, score: 2000, owner: throne.id, s: { side } })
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

/** A bolt of lightning called down at [x]: it glows a moment first, then strikes from sky to sea. */
function strike(run: Run, owner: Foe, x: number) {
  addFoe(run, { kind: 'strike', x: Math.max(-BOX.x, Math.min(BOX.x, x)), y: 14, z: shipZ(run) - 5, hp: 1, r: 0, score: 0, ghost: true, owner: owner.id, s: { warn: 1.1 / Math.sqrt(RULES[run.level].heat) } })
}

/** Counts a foe's timer [key] down; true when it runs out, which sets it to [seconds] again. */
function every(run: Run, foe: Foe, key: string, seconds: number) {
  foe.s[key] = (foe.s[key] ?? seconds) - DT * RULES[run.level].heat
  if (foe.s[key]! > 0) return false
  foe.s[key] = seconds
  return true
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
    case 'swooper':
      // Keeps its distance ahead, sweeping across; fires once when over the ship's path.
      foe.z -= run.speed * DT * 0.85
      foe.x += foe.vx * DT
      foe.y += Math.sin(foe.age * 3 + (foe.s.phase ?? 0)) * 4 * DT
      if (foe.s.gun! > 0 && Math.abs(foe.x - ship.x) < 8) {
        foe.s.gun = 0
        fireAt(run, foe, 50)
      }
      if (Math.abs(foe.x) > 80) foe.dead = true
      break
    case 'hunter': {
      const mate = run.mates[foe.s.mate ?? 0]
      if (!mate || mate.state !== 'chased' || foe.s.flee) {
        // Off it goes, upwards, once the chase is over.
        foe.s.flee = 1
        foe.y += 30 * DT
        foe.z = shipZ(run) - (mate?.ahead ?? 60) + 10
        if (foe.y > 70) foe.dead = true
        break
      }
      const k = foe.s.k ?? 0
      foe.x += (mate.x + (k ? 3 : -3) + Math.sin(foe.age * 2 + k) * 2 - foe.x) * Math.min(1, DT * 3)
      foe.y += (mate.y + 1 + Math.cos(foe.age * 1.7 + k) * 1.5 - foe.y) * Math.min(1, DT * 3)
      foe.z = shipZ(run) - mate.ahead + 9 + k * 5
      if (gunReady()) {
        foe.s.gun = 3.2
        fireAt(run, foe, 45, 4)
      }
      break
    }
    case 'strike': {
      const owner = run.foes.find(other => other.id === foe.owner && !other.dead)
      foe.z = shipZ(run) - 5
      foe.s.warn = (foe.s.warn ?? 0) - DT
      if (!owner && foe.s.warn > 0) foe.dead = true
      if (foe.s.warn <= 0 && !foe.s.struck) {
        foe.s.struck = 1
        run.events.push({ kind: 'thunder', x: foe.x, y: foe.y, z: foe.z })
      }
      if (foe.s.struck && Math.abs(ship.x - foe.x) < 2.6) hurtShip(run, 14, foe.x, ship.y, foe.z)
      if (foe.s.warn < -0.35) foe.dead = true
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
    case 'ice':
      foe.x += foe.vx * DT
      foe.y += foe.vy * DT
      break
    default:
      stepBoss(run, foe)
  }
  // Everything that is not a boss part goes when the ship has passed it.
  if (!foe.boss && foe.owner === undefined && foe.z > shipZ(run) + 20) foe.dead = true
}

/** Where the Rimeworm's head is at [t] seconds of its life: its body follows the same way, later. */
export function wormPath(t: number): [number, number] {
  return [Math.sin(t * 0.55) * 13, 14 + Math.sin(t * 0.9 + 1) * 7]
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
  const gun = (seconds: number) => every(run, foe, 'gun', seconds)
  const parts = () => run.foes.filter(other => other.owner === foe.id && !other.dead && !other.ghost).length
  // The boss glides in to its place ahead and keeps it.
  if (foe.boss) foe.z += (want - foe.z) * Math.min(1, DT * 1.5)
  switch (foe.kind) {
    case 'tidewalker': {
      foe.x = Math.sin(t * 0.5) * 8
      foe.y = 10 + Math.sin(t * 1.3) * 1.5
      foe.armored = parts() > 0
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
      const engines = parts()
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
      foe.armored = parts() > 0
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
    case 'thunderhead': {
      // A storm with a ship inside: its rods guard it; lightning comes down where the ship flies.
      foe.x = Math.sin(t * 0.4) * 9
      foe.y = 16 + Math.sin(t * 0.9) * 2
      foe.armored = parts() > 0
      if (every(run, foe, 'bolt', foe.armored ? 4 : 2.6)) {
        strike(run, foe, ship.x)
        if (!foe.armored) strike(run, foe, ship.x + (run.rng.next() < 0.5 ? -9 : 9))
      }
      if (!foe.armored && gun(2.2)) fireRing(run, foe, 16, Math.atan2(ship.y - foe.y, ship.x - foe.x) + Math.PI)
      break
    }
    case 'rod': {
      const a = t * 0.6 + ((foe.s.k ?? 0) * Math.PI) / 2
      foe.x = owner!.x + Math.cos(a) * 11
      foe.y = owner!.y + Math.sin(a) * 6
      foe.z = owner!.z + 6
      if (gun(2.8 + (foe.s.k ?? 0) * 0.3)) fireAt(run, foe, 55, 2)
      break
    }
    case 'rimeworm': {
      ;[foe.x, foe.y] = wormPath(t)
      foe.armored = parts() > 0
      if (foe.armored && gun(1.8)) fireAt(run, foe, 50, 3)
      if (!foe.armored && gun(1.3)) {
        fireRing(run, foe, 14, Math.atan2(ship.y - foe.y, ship.x - foe.x) + Math.PI)
        fireAt(run, foe, 60)
      }
      break
    }
    case 'segment':
    case 'node': {
      const k = foe.s.k ?? 1
      ;[foe.x, foe.y] = wormPath(owner!.age - k * 0.38)
      foe.z = owner!.z - k * 3.2
      if (foe.kind === 'node' && gun(3 + k * 0.2)) fireAt(run, foe, 50)
      break
    }
    case 'sovereign': {
      foe.x = Math.sin(t * 0.35) * 7
      foe.y = 15 + Math.sin(t * 0.6) * 3
      foe.armored = parts() > 0
      if (foe.armored) {
        if (every(run, foe, 'bolt', 5)) strike(run, foe, ship.x)
      } else {
        // Its true face: rings, aimed bursts and lightning all at once.
        if (gun(1.8)) fireRing(run, foe, 18, Math.atan2(ship.y - foe.y, ship.x - foe.x) + Math.PI)
        if (every(run, foe, 'burst', 2.5)) for (let k = 0; k < 3; k++) fireAt(run, foe, 62, 5)
        if (every(run, foe, 'bolt', 3.5)) strike(run, foe, ship.x)
      }
      break
    }
    case 'eye': {
      const side = foe.s.side ?? 1
      foe.x = owner!.x + side * 4
      foe.y = owner!.y + 2.5
      foe.z = owner!.z + 7
      if (gun(2.2 + (side > 0 ? 0.5 : 0))) fireAt(run, foe, 65)
      break
    }
    case 'hand': {
      // It reaches for the ship, and fires a fan when it gets there.
      const side = foe.s.side ?? 1
      const reach = Math.max(0, Math.sin(t * 1.0 + (side > 0 ? 0 : Math.PI)))
      foe.x = owner!.x + side * 13 + (ship.x - owner!.x - side * 13) * reach * 0.6
      foe.y = owner!.y - 4 + (ship.y - owner!.y + 4) * reach * 0.5
      foe.z = owner!.z + 5 + reach * 35
      if (reach > 0.95 && gun(1.2)) for (let k = 0; k < 2; k++) fireAt(run, foe, 58, 6)
      break
    }
  }
  // What the radio hears: the guard down, and the boss nearly done.
  if (foe.boss && !foe.armored) {
    if (!foe.s.down) {
      foe.s.down = 1
      run.events.push({ kind: 'armorDown' })
    }
    if (!foe.s.low && foe.hp / foe.max < 0.35) {
      foe.s.low = 1
      run.events.push({ kind: 'bossLow' })
    }
  }
}

/** The wingmates: weaving ahead while chased, then off ahead when saved, or falling back when hit. */
function stepMates(run: Run) {
  for (let index = 0; index < run.mates.length; index++) {
    const mate = run.mates[index]!
    mate.timer += DT
    if (mate.state === 'chased') {
      mate.ahead += (55 - mate.ahead) * Math.min(1, DT * 0.8)
      mate.x += (mate.side * 10 + Math.sin(mate.timer * 1.3) * 7 - mate.x) * Math.min(1, DT * 2)
      mate.y += (13 + Math.sin(mate.timer * 0.9) * 4 - mate.y) * Math.min(1, DT * 2)
      const hunters = run.foes.filter(foe => foe.kind === 'hunter' && foe.s.mate === index && !foe.dead && !foe.s.flee).length
      if (hunters === 0) {
        mate.state = 'saved'
        mate.timer = 0
        run.score += 1000
        // A ring left behind as thanks.
        run.stage.things.push({ kind: 'silver', x: mate.x, y: mate.y, z: shipZ(run) - mate.ahead + 20, w: 5, h: 5, d: 1, solid: false })
        run.events.push({ kind: 'saved', who: mate.who })
      } else if (mate.timer > RULES[run.level].rescue) {
        mate.state = 'hit'
        mate.timer = 0
        explode(run, mate.x, mate.y, shipZ(run) - mate.ahead, 1.5, 10)
        run.events.push({ kind: 'mateHit', who: mate.who })
      }
    } else if (mate.state === 'saved') {
      mate.ahead += 60 * DT * Math.min(3, 1 + mate.timer)
      mate.y += 3 * DT
    } else {
      mate.ahead -= 25 * DT
      mate.y -= 4 * DT
      mate.x += mate.side * 6 * DT
    }
  }
  run.mates = run.mates.filter(mate => mate.ahead < 450 && mate.ahead > -30 && mate.y > -5)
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

/** Whether a foe can be locked on to or homed in on: a body, not yet gone. */
const lockable = (foe: Foe) => !foe.dead && !foe.ghost

/**
 * With the charge full, the sights lock on to the foe nearest them ahead (one that can be hurt
 * before one behind armour), and keep it while it lives and stays ahead.
 */
function lockOn(run: Run) {
  const ship = run.ship
  const z = shipZ(run)
  const held = ship.lock !== undefined ? run.foes.find(foe => foe.id === ship.lock && lockable(foe)) : undefined
  if (held && z - held.z > 4 && z - held.z < 260) return
  const [ax, ay, az] = aim(ship)
  let best: Foe | undefined
  let bestScore = Infinity
  for (const foe of run.foes) {
    if (!lockable(foe)) continue
    const ahead = z - foe.z
    if (ahead < 8 || ahead > 240) continue
    const along = ahead / -az
    const off = Math.hypot(foe.x - (ship.x + ax * along), foe.y - (ship.y + ay * along))
    const allow = 6 + ahead * 0.12 + foe.r
    if (off > allow) continue
    const score = off / allow + (foe.armored ? 1 : 0) + ahead / 1000
    if (score < bestScore) {
      bestScore = score
      best = foe
    }
  }
  const before = ship.lock
  ship.lock = best?.id
  if (best && best.id !== before) run.events.push({ kind: 'lock', x: best.x, y: best.y, z: best.z })
}

function fireCharge(run: Run) {
  const ship = run.ship
  const [ax, ay, az] = aim(ship)
  const speed = 110
  run.shots.push({ x: ship.x, y: ship.y, z: shipZ(run) - 2.5, vx: ax * speed, vy: ay * speed, vz: az * speed - run.speed, life: 2.6, dmg: 10, kind: 'charge', r: 1.6, target: ship.lock })
  run.events.push({ kind: 'chargeShot' })
}

function stepShip(run: Run, input: Input) {
  const ship = run.ship
  const len = Math.hypot(input.x, input.y)
  const k = len > 1 ? 1 / len : 1
  const top = (ship.rolling > 0 ? 38 : 26)
  ship.vx += (input.x * k * top - ship.vx) * Math.min(1, DT * 6)
  ship.vy += (input.y * k * top - ship.vy) * Math.min(1, DT * 6)
  // A roll bats bullets away for a moment and throws the ship aside, the way it turns.
  ship.rollCool -= DT
  const rollTo = input.rollLeft ? -1 : input.rollRight ? 1 : input.roll ? (input.x < 0 ? -1 : 1) : 0
  if (rollTo && ship.rollCool <= 0) {
    ship.rolling = 0.6
    ship.rollDir = rollTo
    ship.rollCool = 0.9
    run.events.push({ kind: 'roll' })
  }
  const dash = ship.rolling > 0 ? ship.rollDir * 22 * (ship.rolling / 0.6) : 0
  ship.x = Math.max(-BOX.x, Math.min(BOX.x, ship.x + (ship.vx + dash) * DT))
  ship.y = Math.max(BOX.low, Math.min(BOX.high, ship.y + ship.vy * DT))
  ship.bank += (ship.vx / 26 * 0.7 - ship.bank) * Math.min(1, DT * 8)
  ship.invuln = Math.max(0, ship.invuln - DT)
  ship.rolling = Math.max(0, ship.rolling - DT)
  // Boost while there is energy.
  ship.boosting = input.boost && ship.energy > 0.05
  ship.energy = Math.max(0, Math.min(1, ship.energy + (ship.boosting ? -0.7 : 0.22) * DT))
  run.speed += ((ship.boosting ? SPEED * 1.7 : SPEED) - run.speed) * Math.min(1, DT * 3)
  // Fire: each press sends bolts; held, it charges, and the full charge locks on and goes when let go.
  ship.cool -= DT
  if (input.fire && !ship.fireHeld && ship.cool <= 0) {
    fireBolts(run)
    ship.cool = 0.1
  }
  if (input.fire) {
    ship.holdTime += DT
    if (ship.holdTime > CHARGE_DELAY && ship.charge < 1) {
      ship.charge = Math.min(1, ship.charge + DT / CHARGE_TIME)
      if (ship.charge >= 1) run.events.push({ kind: 'charged' })
    }
    if (ship.charge >= 1) lockOn(run)
  } else if (ship.fireHeld) {
    if (ship.charge >= 1) fireCharge(run)
    ship.charge = 0
    ship.holdTime = 0
    ship.lock = undefined
  }
  ship.fireHeld = input.fire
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
  const before = ship.shield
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
  } else if (before >= 35 && ship.shield < 35) run.events.push({ kind: 'lowShield' })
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
  if (foe.dead || foe.ghost) return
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
      if (!part.ghost || part.kind === 'segment') explode(run, part.x, part.y, part.z, 3)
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

/** The charged shot bursts on [hit]: hard on it, and a little on all near it. */
function chargeBurst(run: Run, shot: Shot, hit: Foe) {
  shot.life = 0
  explode(run, shot.x, shot.y, shot.z, 3.5, 24)
  run.events.push({ kind: 'chargeHit', x: shot.x, y: shot.y, z: shot.z })
  hurtFoe(run, hit, shot.dmg)
  const killed = hit.dead
  for (const foe of run.foes) if (foe !== hit && !foe.dead && Math.hypot(foe.x - shot.x, foe.y - shot.y, foe.z - shot.z) < 9 + foe.r) hurtFoe(run, foe, 4)
  if (killed) run.events.push({ kind: 'chargeKill' })
}

/** Whether a ball at [x], [y], [z] of radius [r] touches the box [thing]. */
export function touches(thing: Thing, x: number, y: number, z: number, r: number) {
  const dx = Math.max(Math.abs(x - thing.x) - thing.w / 2, 0)
  const dy = Math.max(Math.abs(y - thing.y) - thing.h / 2, 0)
  const dz = Math.max(Math.abs(z - thing.z) - thing.d / 2, 0)
  return dx * dx + dy * dy + dz * dz < r * r
}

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
  run.mates = []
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
  run.mates = []
  run.bossUp = false
  const ship = run.ship
  ship.shield = Math.min(100, ship.shield + 40)
  ship.bombs = Math.max(ship.bombs, 3)
  ship.x = 0
  ship.y = 12
  ship.invuln = 2
  ship.charge = 0
  ship.holdTime = 0
  ship.lock = undefined
  run.phase = 'play'
  run.events.push({ kind: 'stage' })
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
  stepMates(run)
  const z = shipZ(run)
  // Shots.
  for (const shot of run.shots) {
    if (shot.kind === 'charge') {
      // Homing in on the foe locked on to, turning hard; straight on without one.
      const target = shot.target !== undefined ? run.foes.find(foe => foe.id === shot.target && lockable(foe)) : undefined
      if (target) {
        const dx = target.x - shot.x
        const dy = target.y - shot.y
        const dz = target.z - shot.z
        const d = Math.hypot(dx, dy, dz) || 1
        const speed = 120
        const turn = Math.min(1, DT * 9)
        shot.vx += ((dx / d) * speed - shot.vx) * turn
        shot.vy += ((dy / d) * speed - shot.vy) * turn
        shot.vz += ((dz / d) * speed - run.speed * 0 - shot.vz) * turn
      }
    }
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    shot.z += shot.vz * DT
    shot.life -= DT
    if (shot.kind === 'bomb') {
      if (shot.life <= 0 || run.foes.some(foe => lockable(foe) && Math.hypot(foe.x - shot.x, foe.y - shot.y, foe.z - shot.z) < foe.r + 3)) {
        shot.life = 0
        boom(run, shot)
      }
      continue
    }
    if (shot.kind === 'charge') {
      for (const foe of run.foes) {
        if (!lockable(foe) || Math.abs(foe.z - shot.z) > foe.r + 4) continue
        if (Math.hypot(foe.x - shot.x, foe.y - shot.y, foe.z - shot.z) < foe.r + shot.r + 0.8) {
          chargeBurst(run, shot, foe)
          break
        }
      }
      continue
    }
    if (shot.kind === 'bolt') {
      for (const foe of run.foes) {
        if (!lockable(foe) || Math.abs(foe.z - shot.z) > foe.r + 3) continue
        if (Math.hypot(foe.x - shot.x, foe.y - shot.y, foe.z - shot.z) < foe.r + shot.r + 0.6) {
          hurtFoe(run, foe, shot.dmg)
          shot.life = 0
          break
        }
      }
      if (shot.life > 0) for (const thing of run.stage.things) {
        if (thing.solid && Math.abs(thing.z - shot.z) < thing.d / 2 + 2 && touches(thing, shot.x, shot.y, shot.z, 0.3) && isOn(thing, run.time)) {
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
      if (!lockable(foe) || Math.abs(foe.z - z) > foe.r + 2) continue
      if (Math.hypot(foe.x - ship.x, foe.y - ship.y, foe.z - z) < foe.r + SHIP_R) {
        hurtShip(run, foe.kind === 'mine' ? 20 : 15, foe.x, foe.y, foe.z)
        if (!foe.boss && foe.owner === undefined) hurtFoe(run, foe, 99)
      }
    }
    for (const thing of run.stage.things) {
      if (Math.abs(thing.z - z) > thing.d / 2 + 3) continue
      if (thing.solid) {
        if (touches(thing, ship.x, ship.y, z, SHIP_R) && isOn(thing, run.time)) {
          const switching = SWITCHING.has(thing.kind)
          hurtShip(run, switching ? 12 : 20)
          // Pushed out sideways, so one bump is not three.
          if (!switching) ship.x += ship.x >= thing.x ? 1.5 : -1.5
        }
      } else if (!thing.taken && ['silver', 'gold', 'blue', 'bombRing'].includes(thing.kind) && Math.hypot(thing.x - ship.x, thing.y - ship.y) < 4 && Math.abs(thing.z - z) < 2) {
        thing.taken = true
        run.score += thing.kind === 'gold' ? 500 : 100
        if (thing.kind === 'silver') ship.shield = Math.min(100, ship.shield + 20)
        if (thing.kind === 'gold') ship.shield = Math.min(100, ship.shield + 40)
        if (thing.kind === 'blue') ship.laser = Math.min(3, ship.laser + 1) as 1 | 2 | 3
        if (thing.kind === 'bombRing') ship.bombs = Math.min(9, ship.bombs + 1)
        run.events.push({ kind: 'ring', x: thing.x, y: thing.y, z: thing.z, what: thing.kind })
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
