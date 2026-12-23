import type { Level } from '../registry'
import { Random } from '../random'
import {
  addBox, type Box, bumps, cast, floorAt, HALF, heightAt, makeWorld, PIECE, type Ramp, rampHeight, removeBox, slab, STOREY, type World,
} from './world'

/**
 * Last Isle, played: everyone jumps from a blimp crossing the island, lands, loots chests for
 * weapons, heals and shields, gathers wood and stone with a pickaxe and builds walls, floors and
 * ramps from them, while a haze closes in on a shrinking circle. The last one standing wins.
 */

// ── Weapons and things ───────────────────────────────────────────────────────

export type WeaponKind = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper'
export const WEAPON_KINDS: readonly WeaponKind[] = ['pistol', 'smg', 'rifle', 'shotgun', 'sniper']
export type WeaponStats = { damage: number; every: number; mag: number; reload: number; spread: number; range: number; pellets: number }
export const WEAPONS: Record<WeaponKind, WeaponStats> = {
  pistol: { damage: 23, every: 0.24, mag: 12, reload: 1.3, spread: 0.022, range: 75, pellets: 1 },
  smg: { damage: 15, every: 0.085, mag: 30, reload: 1.8, spread: 0.05, range: 50, pellets: 1 },
  rifle: { damage: 29, every: 0.16, mag: 30, reload: 2.1, spread: 0.026, range: 120, pellets: 1 },
  shotgun: { damage: 11, every: 0.9, mag: 5, reload: 3, spread: 0.1, range: 24, pellets: 9 },
  sniper: { damage: 105, every: 1.6, mag: 1, reload: 2.3, spread: 0.07, range: 260, pellets: 1 },
}
/** Rarity, grey to gold: a little more damage each. */
export const TIER_DAMAGE = [1, 1.08, 1.17, 1.27, 1.38]
export const TIER_COLORS = ['#b9bec4', '#5fd068', '#4aa8ff', '#b368ff', '#ffbf2e']
export type Weapon = { kind: WeaponKind; tier: number; ammo: number }

export type Item =
  | { type: 'weapon'; weapon: Weapon }
  | { type: 'bandage' | 'medkit' | 'shield'; count: number }
  | { type: 'wood' | 'stone'; count: number }

export type Loot = { id: number; x: number; y: number; z: number; item: Item; age: number }
export type Chest = { id: number; x: number; y: number; z: number; open: boolean }

export type PieceKind = 'wall' | 'floor' | 'ramp'
export const PIECE_COST = 10
export type Piece = { id: number; kind: PieceKind; mat: 'wood' | 'stone'; hp: number; max: number; box?: Box; ramp?: Ramp; /** The cell and level, to keep two pieces from one place. */ key: string; grow: number; x: number; y: number; z: number; dir: number }

export type Phase = 'blimp' | 'fall' | 'glide' | 'ground'
export const SLOTS = 5
export const MAX_HP = 100
export const MAX_SHIELD = 100
const RADIUS = 0.42
const HEIGHT = 1.8

export type Fighter = {
  id: number
  bot: boolean
  name: string
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  yaw: number
  pitch: number
  hp: number
  shield: number
  alive: boolean
  phase: Phase
  ground: boolean
  /** Slot 0 is the pickaxe; slots 1–4 weapons. */
  slots: (Weapon | null)[]
  held: number
  cooldown: number
  reloading: number
  wood: number
  stone: number
  bandages: number
  medkits: number
  shields: number
  healing?: { type: 'bandage' | 'medkit' | 'shield'; left: number }
  kills: number
  place: number
  fallFrom: number
  hitAt: number
  /** Who hit them last, for the kill. */
  lastBy?: number
  ai: Brain
  /** Where they look along the blimp's line to jump, from 0 to 1. */
  jumpAt: number
}

type Brain = {
  think: number
  target?: { x: number; z: number; kind: 'loot' | 'chest' | 'zone' | 'roam' | 'land'; id?: number }
  enemy?: number
  seen: number
  strafe: number
  strafeFor: number
  wallWait: number
  stuck: number
  detour: number
  aimError: number
  chop?: number
  chopFor: number
  chopped: number[]
}

export type Haze = { cx: number; cz: number; r: number; from: { cx: number; cz: number; r: number }; to: { cx: number; cz: number; r: number }; stage: number; clock: number; shrinking: boolean }

/** How the haze closes: each stage waits, then shrinks to the radius told over the time told; damage a second outside it. */
export const HAZE_STAGES = [
  { r: 200, wait: 60, shrink: 45, damage: 1 },
  { r: 125, wait: 45, shrink: 40, damage: 2 },
  { r: 72, wait: 40, shrink: 32, damage: 4 },
  { r: 36, wait: 30, shrink: 28, damage: 6 },
  { r: 14, wait: 25, shrink: 22, damage: 8 },
  { r: 0, wait: 20, shrink: 30, damage: 10 },
]

export type Tracer = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; age: number; color: string }

export type GameEvent =
  | { kind: 'shot'; weapon: WeaponKind; x: number; z: number; by: number }
  | { kind: 'hit'; by: number; to: number; damage: number; head: boolean; shield: boolean }
  | { kind: 'elim'; by?: number; to: number; weapon?: WeaponKind | 'pickaxe' | 'haze' | 'fall' }
  | { kind: 'build' | 'break' | 'harvest' | 'pickup' | 'chest' | 'reload' | 'heal' | 'jump' | 'glide' | 'land' | 'swing'; by: number; x?: number; z?: number }
  | { kind: 'haze'; stage: number }

export type Game = {
  seed: string
  level: Level
  world: World
  fighters: Fighter[]
  pieces: Piece[]
  chests: Chest[]
  loot: Loot[]
  haze: Haze
  blimp: { x0: number; z0: number; dx: number; dz: number; length: number; t: number }
  tracers: Tracer[]
  events: GameEvent[]
  clock: number
  random: Random
  nextId: number
  over: boolean
  feed: { by?: number; to: number; weapon?: string; at: number }[]
}

export const PLAYER = 0
const BOTS: Record<Level, number> = { easy: 15, medium: 24, hard: 35 }
const AIM_ERROR: Record<Level, number> = { easy: 0.1, medium: 0.055, hard: 0.03 }
const REACTION: Record<Level, number> = { easy: 0.7, medium: 0.4, hard: 0.22 }
const SIGHT: Record<Level, number> = { easy: 65, medium: 90, hard: 115 }
/** Bots shoot wider than the player's sights: worse on easier levels. */
const BOT_SPREAD: Record<Level, number> = { easy: 2.6, medium: 1.8, hard: 1.25 }
const NAMES = ['Mossy', 'Kettle', 'Bolt', 'Juniper', 'Sprocket', 'Nimbus', 'Pebble', 'Rook', 'Tango', 'Wisp', 'Cobalt', 'Fennel', 'Quill', 'Ziggy', 'Marlow', 'Pip', 'Saffron', 'Vex', 'Biscuit', 'Onyx', 'Clover', 'Dynamo', 'Echo', 'Gizmo', 'Halcyon', 'Ivy', 'Jinx', 'Kestrel', 'Lumen', 'Maple', 'Nova', 'Orbit', 'Pixel', 'Quasar', 'Ripley', 'Sable', 'Thistle', 'Umber', 'Vesper', 'Wren']

export const STEP = 1 / 60
const GRAVITY = 24

export function newGame(seed: string, level: Level): Game {
  const world = makeWorld(seed)
  const random = new Random(seed, `isle:${level}`)
  // The blimp crosses the island in a straight line, from the sea to the sea.
  const angle = random.next() * Math.PI * 2
  const off = (random.next() - 0.5) * HALF * 0.6
  const dx = Math.cos(angle)
  const dz = Math.sin(angle)
  const x0 = -dx * HALF * 1.05 - dz * off
  const z0 = -dz * HALF * 1.05 + dx * off
  const game: Game = {
    seed,
    level,
    world,
    fighters: [],
    pieces: [],
    chests: world.chests.map(c => ({ ...c, open: false })),
    loot: [],
    haze: { cx: 0, cz: 0, r: HALF * 1.3, from: { cx: 0, cz: 0, r: HALF * 1.3 }, to: { cx: 0, cz: 0, r: HAZE_STAGES[0]!.r }, stage: 0, clock: 0, shrinking: false },
    blimp: { x0, z0, dx, dz, length: HALF * 2.1, t: 0 },
    tracers: [],
    events: [],
    clock: 0,
    random,
    nextId: world.nextId + 1,
    over: false,
    feed: [],
  }
  // The first circle: somewhere on the land, inside the island.
  game.haze.to = nextCircle(game, game.haze.from, HAZE_STAGES[0]!.r)
  const names = random.shuffle(NAMES)
  for (let k = 0; k <= BOTS[level]; k++) {
    const bot = k !== PLAYER
    game.fighters.push({
      id: k, bot, name: bot ? names[k - 1]! : '', x: x0, y: 60, z: z0, vx: 0, vy: 0, vz: 0, yaw: angle, pitch: -0.2, hp: MAX_HP, shield: 0, alive: true, phase: 'blimp', ground: false,
      slots: [null, null, null, null, null], held: 0, cooldown: 0, reloading: 0, wood: 0, stone: 0, bandages: 0, medkits: 0, shields: 0, kills: 0, place: 0, fallFrom: 60, hitAt: -99,
      ai: { think: random.next() * 0.2, seen: 0, strafe: 1, strafeFor: 0, wallWait: 0, stuck: 0, detour: 0, aimError: AIM_ERROR[level], chopFor: 0, chopped: [] },
      jumpAt: 0.12 + random.next() * 0.76,
    })
  }
  // Weapons lying about.
  for (const at of world.floorLoot) addLoot(game, at.x, at.y, at.z, { type: 'weapon', weapon: rollWeapon(game) })
  return game
}

function nextCircle(game: Game, from: { cx: number; cz: number; r: number }, r: number) {
  for (let tries = 0; tries < 60; tries++) {
    const angle = game.random.next() * Math.PI * 2
    const d = game.random.next() * Math.max(0, Math.min(from.r, HALF * 0.75) - r) * 0.8
    const cx = from.cx + Math.cos(angle) * d
    const cz = from.cz + Math.sin(angle) * d
    if (r < 1 || heightAt(game.world, cx, cz) > 1) return { cx, cz, r }
  }
  return { cx: from.cx, cz: from.cz, r }
}

function rollWeapon(game: Game, best = false): Weapon {
  const kind = game.random.pick(['pistol', 'pistol', 'smg', 'smg', 'rifle', 'rifle', 'rifle', 'shotgun', 'shotgun', 'sniper'] as const)
  const roll = game.random.next() * 100 + (best ? 25 : 0)
  const tier = roll < 40 ? 0 : roll < 70 ? 1 : roll < 88 ? 2 : roll < 97 ? 3 : 4
  return { kind, tier, ammo: WEAPONS[kind].mag }
}

function addLoot(game: Game, x: number, y: number, z: number, item: Item) {
  game.loot.push({ id: game.nextId++, x, y, z, item, age: 0 })
}

// ── Input ────────────────────────────────────────────────────────────────────

export type Input = {
  forward: number
  right: number
  jump: boolean
  fire: boolean
  aim: boolean
  reload: boolean
  /** A slot to hold, or −1. */
  slot: number
  /** Opens a chest or swaps for the weapon on the ground. */
  use: boolean
  build?: PieceKind
  heal: boolean
  /** Where shots come from: the camera, so they go where the cross points. */
  from?: { x: number; y: number; z: number }
}
export const IDLE: Input = { forward: 0, right: 0, jump: false, fire: false, aim: false, reload: false, slot: -1, use: false, heal: false }

// ── The step ─────────────────────────────────────────────────────────────────

export function step(game: Game, playerInput: Input) {
  if (game.over) return
  game.clock += STEP
  blimpStep(game)
  hazeStep(game)
  for (const f of game.fighters) {
    if (!f.alive) continue
    const input = f.bot ? think(game, f) : playerInput
    act(game, f, input)
  }
  for (const piece of game.pieces) piece.grow = Math.min(1, piece.grow + STEP * 2.5)
  for (const tracer of game.tracers) tracer.age += STEP
  game.tracers = game.tracers.filter(t => t.age < 0.12)
  for (const loot of game.loot) loot.age += STEP
  const alive = game.fighters.filter(f => f.alive)
  if (alive.length <= 1 || !game.fighters[PLAYER]!.alive) {
    if (alive.length === 1) alive[0]!.place = 1
    game.over = true
  }
}

function blimpStep(game: Game) {
  const b = game.blimp
  b.t = Math.min(1, b.t + (STEP * 40) / b.length)
}
export const blimpAt = (game: Game) => ({ x: game.blimp.x0 + game.blimp.dx * game.blimp.length * game.blimp.t, z: game.blimp.z0 + game.blimp.dz * game.blimp.length * game.blimp.t, y: 84 })

function hazeStep(game: Game) {
  const h = game.haze
  const stage = HAZE_STAGES[Math.min(h.stage, HAZE_STAGES.length - 1)]!
  h.clock += STEP
  if (!h.shrinking && h.clock >= stage.wait) {
    h.shrinking = true
    h.clock = 0
    game.events.push({ kind: 'haze', stage: h.stage })
  } else if (h.shrinking) {
    const t = Math.min(1, h.clock / stage.shrink)
    h.cx = h.from.cx + (h.to.cx - h.from.cx) * t
    h.cz = h.from.cz + (h.to.cz - h.from.cz) * t
    h.r = h.from.r + (h.to.r - h.from.r) * t
    if (t >= 1 && h.stage < HAZE_STAGES.length - 1) {
      h.stage++
      h.shrinking = false
      h.clock = 0
      h.from = { cx: h.cx, cz: h.cz, r: h.r }
      h.to = nextCircle(game, h.from, HAZE_STAGES[h.stage]!.r)
    }
  }
  // Inside the haze it hurts, once a second.
  if (Math.floor(game.clock) !== Math.floor(game.clock - STEP)) {
    for (const f of game.fighters) {
      if (!f.alive || f.phase === 'blimp') continue
      if (Math.hypot(f.x - h.cx, f.z - h.cz) > h.r) damage(game, f, stage.damage, undefined, false, 'haze', true)
    }
  }
}
/** The seconds until the haze moves next, or while it moves, until it stops. */
export function hazeTimer(game: Game) {
  const h = game.haze
  const stage = HAZE_STAGES[Math.min(h.stage, HAZE_STAGES.length - 1)]!
  return Math.max(0, (h.shrinking ? stage.shrink : stage.wait) - h.clock)
}

function act(game: Game, f: Fighter, input: Input) {
  f.cooldown -= STEP
  f.ai.wallWait -= STEP
  if (input.slot >= 0 && input.slot < SLOTS && (input.slot === 0 || f.slots[input.slot]) && input.slot !== f.held) {
    f.held = input.slot
    f.reloading = 0
    f.cooldown = Math.max(f.cooldown, 0.25)
  }
  if (f.phase === 'blimp') {
    const at = blimpAt(game)
    f.x = at.x
    f.y = at.y - 3
    f.z = at.z
    if ((f.bot ? game.blimp.t >= f.jumpAt : input.jump) || game.blimp.t >= 1) {
      f.phase = 'fall'
      f.vy = 0
      f.fallFrom = f.y
      game.events.push({ kind: 'jump', by: f.id })
    }
    return
  }
  move(game, f, input)
  if (f.phase !== 'ground') return
  // Reloading, by hand or when the magazine is empty.
  const weapon = f.held ? f.slots[f.held] : null
  if (weapon) {
    const stats = WEAPONS[weapon.kind]
    if (f.reloading > 0) {
      f.reloading -= STEP
      if (f.reloading <= 0) weapon.ammo = stats.mag
    } else if ((input.reload && weapon.ammo < stats.mag) || weapon.ammo <= 0) {
      f.reloading = stats.reload
      game.events.push({ kind: 'reload', by: f.id })
    }
  }
  if (f.healing) {
    if (input.fire) f.healing = undefined
    else {
      f.healing.left -= STEP
      if (f.healing.left <= 0) finishHeal(game, f)
    }
  } else if (input.heal) startHeal(f)
  if (input.build) build(game, f, input.build)
  if (input.use) use(game, f)
  if (input.fire && f.cooldown <= 0 && !f.healing) {
    if (!weapon) swing(game, f, input)
    else if (f.reloading <= 0 && weapon.ammo > 0) fire(game, f, weapon, input)
  }
  pickUp(game, f)
}

function move(game: Game, f: Fighter, input: Input) {
  const world = game.world
  const ramps = rampsNear(game, f.x, f.z)
  const fx = Math.cos(f.yaw)
  const fz = Math.sin(f.yaw)
  let mx = fx * input.forward - fz * input.right
  let mz = fz * input.forward + fx * input.right
  const length = Math.hypot(mx, mz)
  if (length > 1) {
    mx /= length
    mz /= length
  }
  if (f.phase === 'fall' || f.phase === 'glide') {
    const speed = f.phase === 'fall' ? 24 : 17
    f.vx += (mx * speed - f.vx) * 0.06
    f.vz += (mz * speed - f.vz) * 0.06
    const sink = f.phase === 'fall' ? 36 : 7
    f.vy += (-sink - f.vy) * 0.08
    f.x += f.vx * STEP
    f.z += f.vz * STEP
    f.y += f.vy * STEP
    const below = floorAt(world, ramps, f.x, f.y, f.z, RADIUS, 0)
    if (f.phase === 'fall' && f.y - below < 26) {
      f.phase = 'glide'
      game.events.push({ kind: 'glide', by: f.id })
    }
    if (f.y <= below + 0.05) {
      f.y = Math.max(below, swimLevel(world, f.x, f.z))
      f.phase = 'ground'
      f.vy = 0
      f.fallFrom = f.y
      game.events.push({ kind: 'land', by: f.id, x: f.x, z: f.z })
    }
    keepOnMap(f)
    return
  }
  const aiming = input.aim && f.held > 0
  const inSea = heightAt(world, f.x, f.z) < -0.4
  // Running straight ahead is a sprint.
  const sprint = !aiming && !f.healing && input.forward > 0.6 && Math.abs(input.right) < 0.5 ? 1.25 : 1
  const speed = (aiming ? 4.4 : 7.4) * sprint * (inSea ? 0.55 : 1) * (f.healing ? 0.5 : 1)
  const grip = f.ground ? 0.3 : 0.06
  f.vx += (mx * speed - f.vx) * grip
  f.vz += (mz * speed - f.vz) * grip
  if (input.jump && f.ground && !inSea) {
    f.vy = 8.8
    f.ground = false
  }
  f.vy = Math.max(-40, f.vy - GRAVITY * STEP)
  // Sideways one axis at a time; a step up a low thing is taken in stride. Something already
  // stood in (landed in a tree, a wall built round one) does not hold one fast.
  const inside = bumps(world, f.x, f.y, f.z, RADIUS, HEIGHT)
  for (const axis of ['x', 'z'] as const) {
    const d = (axis === 'x' ? f.vx : f.vz) * STEP
    if (!d) continue
    const nx = axis === 'x' ? f.x + d : f.x
    const nz = axis === 'z' ? f.z + d : f.z
    const bump = bumps(world, nx, f.y, nz, RADIUS, HEIGHT)
    if (!bump || bump === inside) {
      f.x = nx
      f.z = nz
    } else if (axis === 'x') f.vx = 0
    else f.vz = 0
  }
  keepOnMap(f)
  f.y += f.vy * STEP
  // Never through a ceiling.
  if (f.vy > 0) {
    const head = bumps(world, f.x, f.y + 0.1, f.z, RADIUS * 0.8, HEIGHT - 0.1, 0)
    if (head && head.y0 > f.y + 0.5) {
      f.y = head.y0 - HEIGHT - 0.01
      f.vy = 0
    }
  }
  const floor = Math.max(floorAt(world, ramps, f.x, f.y, f.z, RADIUS), swimLevel(world, f.x, f.z))
  if (f.y <= floor + 0.02 || (f.ground && f.y - floor < 0.45 && f.vy <= 0)) {
    if (!f.ground && f.fallFrom - floor > 9) damage(game, f, Math.round((f.fallFrom - floor - 9) * 7), undefined, false, 'fall', true)
    f.y = floor
    f.vy = 0
    f.ground = true
    f.fallFrom = f.y
  } else {
    f.ground = false
    f.fallFrom = Math.max(f.fallFrom, f.y)
  }
}

/** One swims at the sea's top, not on its floor. */
const swimLevel = (world: World, x: number, z: number) => (heightAt(world, x, z) < -0.4 ? -0.9 : -99)

function keepOnMap(f: Fighter) {
  const limit = HALF - 2
  f.x = Math.max(-limit, Math.min(limit, f.x))
  f.z = Math.max(-limit, Math.min(limit, f.z))
}

function rampsNear(game: Game, x: number, z: number): Ramp[] {
  const out: Ramp[] = []
  for (const piece of game.pieces) if (piece.ramp && Math.abs(piece.x - x) < 6 && Math.abs(piece.z - z) < 6) out.push(piece.ramp)
  return out
}

// ── Building and gathering ───────────────────────────────────────────────────

/** The way one faces, to the nearest of four: 0 +x, 1 +z, 2 −x, 3 −z. */
const facing = (yaw: number) => ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const

/** Where [kind] would go for [f] now: its cell, level and way. */
export function placement(game: Game, f: Fighter, kind: PieceKind) {
  const dir = facing(f.yaw)
  const [dx, dz] = DIRS[dir]!
  const ci = Math.floor(f.x / PIECE)
  const cj = Math.floor(f.z / PIECE)
  // Standing on a ramp's upper half, the next piece goes a storey up.
  let base = f.y - 0.05
  const on = game.pieces.find(p => p.ramp && rampHeight(p.ramp, f.x, f.z) !== undefined && Math.abs(rampHeight(p.ramp, f.x, f.z)! - f.y) < 0.4)
  if (on?.ramp) base = on.ramp.y + (f.y - on.ramp.y > STOREY * 0.45 ? STOREY : 0)
  const onFloor = game.pieces.find(p => p.kind === 'floor' && p.box && Math.abs(p.box.y1 - f.y) < 0.2 && f.x >= p.box.x0 && f.x <= p.box.x1 && f.z >= p.box.z0 && f.z <= p.box.z1)
  if (onFloor?.box) base = onFloor.box.y1
  if (kind === 'wall') return { ci, cj, dir, base }
  return { ci: ci + dx, cj: cj + dz, dir, base }
}

function build(game: Game, f: Fighter, kind: PieceKind) {
  const mat = f.wood >= PIECE_COST ? 'wood' : f.stone >= PIECE_COST ? 'stone' : undefined
  if (!mat) return
  const { ci, cj, dir, base } = placement(game, f, kind)
  const key = `${kind}:${ci}:${cj}:${kind === 'ramp' ? 0 : dir}:${Math.round(base * 2)}`
  // A wall on a cell's edge is the same wall as the one on the next cell's facing edge.
  const wallKey = kind === 'wall' ? wallKeyOf(ci, cj, dir, base) : key
  if (game.pieces.some(p => p.key === wallKey)) return
  const x0 = ci * PIECE
  const z0 = cj * PIECE
  const max = mat === 'wood' ? 150 : 260
  const piece: Piece = { id: game.nextId++, kind, mat, hp: max, max, key: wallKey, grow: 0, x: x0 + PIECE / 2, y: base, z: z0 + PIECE / 2, dir }
  const t = 0.25
  if (kind === 'wall') {
    const [dx, dz] = DIRS[dir]!
    const ex = dx > 0 ? x0 + PIECE : dx < 0 ? x0 : undefined
    const ez = dz > 0 ? z0 + PIECE : dz < 0 ? z0 : undefined
    const box = ex !== undefined
      ? { x0: ex - t / 2, z0, x1: ex + t / 2, z1: z0 + PIECE }
      : { x0, z0: ez! - t / 2, x1: x0 + PIECE, z1: ez! + t / 2 }
    // Not on top of anyone.
    if (game.fighters.some(o => o.alive && o.phase === 'ground' && o.x + RADIUS > box.x0 && o.x - RADIUS < box.x1 && o.z + RADIUS > box.z0 && o.z - RADIUS < box.z1 && o.y < base + STOREY && o.y + HEIGHT > base)) return
    piece.box = addBox(game.world, { ...box, y0: base, y1: base + STOREY, kind: 'piece', id: piece.id })
    piece.x = (box.x0 + box.x1) / 2
    piece.z = (box.z0 + box.z1) / 2
  } else if (kind === 'floor') {
    piece.box = addBox(game.world, { x0, z0, x1: x0 + PIECE, z1: z0 + PIECE, y0: base - 0.2, y1: base, kind: 'piece', id: piece.id })
  } else {
    piece.ramp = { x0, z0, y: base, dir, id: piece.id }
  }
  if (mat === 'wood') f.wood -= PIECE_COST
  else f.stone -= PIECE_COST
  game.pieces.push(piece)
  game.events.push({ kind: 'build', by: f.id, x: piece.x, z: piece.z })
}

function wallKeyOf(ci: number, cj: number, dir: number, base: number) {
  // Name the edge by its lower-left cell and its axis.
  const [dx, dz] = DIRS[dir]!
  const i = dx > 0 ? ci + 1 : ci
  const j = dz > 0 ? cj + 1 : cj
  return `wall:${i}:${j}:${dx ? 'x' : 'z'}:${Math.round(base * 2)}`
}

function breakPiece(game: Game, piece: Piece) {
  if (piece.box) removeBox(game.world, piece.box)
  game.pieces = game.pieces.filter(p => p !== piece)
  game.events.push({ kind: 'break', by: -1, x: piece.x, z: piece.z })
}

/** The pickaxe: gathers from trees and rocks, breaks pieces, and hits whoever is in reach. */
function swing(game: Game, f: Fighter, input: Input) {
  f.cooldown = 0.45
  game.events.push({ kind: 'swing', by: f.id })
  const { ox, oy, oz, dx, dy, dz } = aimRay(f, input)
  const reach = 2.6 + (input.from ? Math.hypot(input.from.x - f.x, input.from.z - f.z) : 0)
  const target = nearest(game, f, ox, oy, oz, dx, dy, dz, reach)
  if (!target) return
  if (target.fighter) return damage(game, target.fighter, 20, f.id, false, 'pickaxe')
  const box = target.box
  if (!box && target.piece) return hurtPiece(game, target.piece, 50)
  if (!box) return
  if (box.kind === 'trunk') {
    const tree = game.world.trees.find(t => t.id === box.id)
    if (!tree) return
    tree.hp -= 50
    f.wood = Math.min(999, f.wood + 10)
    game.events.push({ kind: 'harvest', by: f.id, x: tree.x, z: tree.z })
    if (tree.hp <= 0) {
      removeBox(game.world, box)
      game.world.trees = game.world.trees.filter(t => t !== tree)
    }
  } else if (box.kind === 'rock') {
    const rock = game.world.rocks.find(r => r.id === box.id)
    if (!rock) return
    rock.hp -= 50
    f.stone = Math.min(999, f.stone + 10)
    game.events.push({ kind: 'harvest', by: f.id, x: rock.x, z: rock.z })
    if (rock.hp <= 0) {
      removeBox(game.world, box)
      game.world.rocks = game.world.rocks.filter(r => r !== rock)
    }
  } else if (box.kind === 'piece') {
    const piece = game.pieces.find(p => p.id === box.id)
    if (piece) hurtPiece(game, piece, 50)
  }
}

function hurtPiece(game: Game, piece: Piece, amount: number) {
  piece.hp -= amount
  if (piece.hp <= 0) breakPiece(game, piece)
}

// ── Shooting ─────────────────────────────────────────────────────────────────

function aimRay(f: Fighter, input: Input) {
  const dx = Math.cos(f.pitch) * Math.cos(f.yaw)
  const dy = Math.sin(f.pitch)
  const dz = Math.cos(f.pitch) * Math.sin(f.yaw)
  if (input.from) {
    // From the camera, but starting level with the fighter, so nothing behind them is hit.
    const back = Math.max(0, (f.x - input.from.x) * dx + (f.y + 1.5 - input.from.y) * dy + (f.z - input.from.z) * dz)
    return { ox: input.from.x + dx * back, oy: input.from.y + dy * back, oz: input.from.z + dz * back, dx, dy, dz }
  }
  return { ox: f.x, oy: f.y + 1.5, oz: f.z, dx, dy, dz }
}

type Hit = { distance: number; fighter?: Fighter; head?: boolean; box?: Box; piece?: Piece }

/** What a ray meets first: a fighter, a piece (ramps too), a box or the ground. */
function nearest(game: Game, by: Fighter, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): Hit | undefined {
  const world = cast(game.world, ox, oy, oz, dx, dy, dz, far)
  let best: Hit | undefined = world.distance < far ? { distance: world.distance, box: world.box } : undefined
  if (best?.box?.kind === 'piece') best.piece = game.pieces.find(p => p.id === best!.box!.id)
  for (const piece of game.pieces) {
    if (!piece.ramp) continue
    const r = piece.ramp
    // A ramp is hit about where its slope is: as the box under its middle height.
    const d = slab({ x0: r.x0, y0: r.y, z0: r.z0, x1: r.x0 + PIECE, y1: r.y + STOREY * 0.5, z1: r.z0 + PIECE }, ox, oy, oz, dx, dy, dz)
    if (d !== undefined && d < (best?.distance ?? far)) best = { distance: d, piece }
  }
  for (const o of game.fighters) {
    if (o === by || !o.alive || o.phase === 'blimp') continue
    const d = slab({ x0: o.x - RADIUS, y0: o.y, z0: o.z - RADIUS, x1: o.x + RADIUS, y1: o.y + HEIGHT, z1: o.z + RADIUS }, ox, oy, oz, dx, dy, dz)
    if (d !== undefined && d < (best?.distance ?? far)) best = { distance: d, fighter: o, head: oy + dy * d > o.y + 1.45 }
  }
  return best
}

function fire(game: Game, f: Fighter, weapon: Weapon, input: Input) {
  const stats = WEAPONS[weapon.kind]
  f.cooldown = stats.every
  weapon.ammo--
  f.healing = undefined
  const { ox, oy, oz, dx, dy, dz } = aimRay(f, input)
  const moving = Math.hypot(f.vx, f.vz) > 1 || !f.ground
  let spread = stats.spread * (input.aim ? (weapon.kind === 'sniper' ? 0.02 : 0.45) : 1) * (moving ? 1.5 : 1)
  if (f.bot) spread = Math.max(spread * BOT_SPREAD[game.level], 0.006)
  game.events.push({ kind: 'shot', weapon: weapon.kind, x: f.x, z: f.z, by: f.id })
  for (let k = 0; k < stats.pellets; k++) {
    // A direction within the spread, round the aim.
    const a = game.random.next() * Math.PI * 2
    const s = Math.sqrt(game.random.next()) * spread
    const ux = -dz
    const uz = dx
    const ny = Math.hypot(dx, dz)
    const vx = -dx * dy / Math.max(ny, 1e-6)
    const vy = ny
    const vz = -dz * dy / Math.max(ny, 1e-6)
    let rx = dx + (ux * Math.cos(a) + vx * Math.sin(a)) * s
    let ry = dy + vy * Math.sin(a) * s
    let rz = dz + (uz * Math.cos(a) + vz * Math.sin(a)) * s
    const len = Math.hypot(rx, ry, rz)
    rx /= len
    ry /= len
    rz /= len
    const hit = nearest(game, f, ox, oy, oz, rx, ry, rz, stats.range)
    const d = hit?.distance ?? stats.range
    const from = { x: f.x + Math.cos(f.yaw) * 0.5, y: f.y + 1.35, z: f.z + Math.sin(f.yaw) * 0.5 }
    game.tracers.push({ x0: from.x, y0: from.y, z0: from.z, x1: ox + rx * d, y1: oy + ry * d, z1: oz + rz * d, age: 0, color: TIER_COLORS[weapon.tier]! })
    if (!hit) continue
    const amount = stats.damage * TIER_DAMAGE[weapon.tier]!
    if (hit.fighter) damage(game, hit.fighter, Math.round(amount * (hit.head ? (weapon.kind === 'shotgun' ? 1.4 : 1.75) : 1)), f.id, !!hit.head, weapon.kind)
    else if (hit.piece) hurtPiece(game, hit.piece, amount)
  }
}

function damage(game: Game, to: Fighter, amount: number, by: number | undefined, head: boolean, weapon: WeaponKind | 'pickaxe' | 'haze' | 'fall', skipShield = false) {
  if (!to.alive || amount <= 0) return
  const onShield = !skipShield && to.shield > 0
  if (!skipShield) {
    const off = Math.min(to.shield, amount)
    to.shield -= off
    amount -= off
  }
  to.hp -= amount
  to.hitAt = game.clock
  to.healing = undefined
  if (by !== undefined) to.lastBy = by
  game.events.push({ kind: 'hit', by: by ?? -1, to: to.id, damage: Math.round(amount), head, shield: onShield })
  if (to.hp <= 0) eliminate(game, to, by ?? (weapon === 'haze' || weapon === 'fall' ? to.lastBy : undefined), weapon)
}

function eliminate(game: Game, f: Fighter, by: number | undefined, weapon: string) {
  f.alive = false
  f.hp = 0
  f.place = game.fighters.filter(o => o.alive).length + 1
  const killer = by !== undefined && by !== f.id ? game.fighters[by] : undefined
  if (killer) killer.kills++
  game.events.push({ kind: 'elim', by: killer?.id, to: f.id, weapon: weapon as WeaponKind })
  game.feed.push({ by: killer?.id, to: f.id, weapon, at: game.clock })
  // Everything carried falls where they fell.
  const spill = (item: Item) => addLoot(game, f.x + (game.random.next() - 0.5) * 2.5, f.y, f.z + (game.random.next() - 0.5) * 2.5, item)
  for (const weapon of f.slots) if (weapon) spill({ type: 'weapon', weapon })
  if (f.bandages) spill({ type: 'bandage', count: f.bandages })
  if (f.medkits) spill({ type: 'medkit', count: f.medkits })
  if (f.shields) spill({ type: 'shield', count: f.shields })
  if (f.wood) spill({ type: 'wood', count: f.wood })
  if (f.stone) spill({ type: 'stone', count: f.stone })
}

// ── Healing, chests and picking up ───────────────────────────────────────────

const HEAL_TIME = { bandage: 3, medkit: 6, shield: 3.5 }

/** What a heal now would use: shields over 50 health first, else bandages up to 75, else a medkit. */
export function healChoice(f: Fighter): 'bandage' | 'medkit' | 'shield' | undefined {
  if (f.shields && f.shield < MAX_SHIELD && f.hp >= 50) return 'shield'
  if (f.hp < 75 && f.bandages && (f.hp >= 50 || !f.medkits)) return 'bandage'
  if (f.hp < MAX_HP && f.medkits) return 'medkit'
  if (f.shields && f.shield < MAX_SHIELD) return 'shield'
  return undefined
}

function startHeal(f: Fighter) {
  const type = healChoice(f)
  if (type) f.healing = { type, left: HEAL_TIME[type] }
}

function finishHeal(game: Game, f: Fighter) {
  const type = f.healing!.type
  f.healing = undefined
  if (type === 'bandage' && f.bandages) {
    f.bandages--
    f.hp = Math.max(f.hp, Math.min(75, f.hp + 20))
  } else if (type === 'medkit' && f.medkits) {
    f.medkits--
    f.hp = MAX_HP
  } else if (type === 'shield' && f.shields) {
    f.shields--
    f.shield = Math.min(MAX_SHIELD, f.shield + 50)
  }
  game.events.push({ kind: 'heal', by: f.id })
}

const REACH = 2.6

function use(game: Game, f: Fighter) {
  const chest = game.chests.find(c => !c.open && Math.hypot(c.x - f.x, c.z - f.z) < REACH && Math.abs(c.y - f.y) < 2)
  if (chest) return openChest(game, chest)
  // Swap the held weapon for one on the ground.
  const lying = nearestLoot(game, f, item => item.type === 'weapon')
  if (!lying || lying.item.type !== 'weapon') return
  const free = f.slots.findIndex((s, k) => k > 0 && !s)
  const slot = free > 0 ? free : f.held > 0 ? f.held : 1
  const old = f.slots[slot]
  f.slots[slot] = lying.item.weapon
  f.held = slot
  game.loot = game.loot.filter(l => l !== lying)
  if (old) addLoot(game, f.x, f.y, f.z, { type: 'weapon', weapon: old })
  game.events.push({ kind: 'pickup', by: f.id })
}

export function nearestLoot(game: Game, f: Fighter, accept: (item: Item) => boolean = () => true) {
  let best: Loot | undefined
  let bestD = REACH
  for (const loot of game.loot) {
    const d = Math.hypot(loot.x - f.x, loot.z - f.z)
    if (d < bestD && Math.abs(loot.y - f.y) < 2 && accept(loot.item)) {
      best = loot
      bestD = d
    }
  }
  return best
}
export const chestNear = (game: Game, f: Fighter) => game.chests.find(c => !c.open && Math.hypot(c.x - f.x, c.z - f.z) < REACH && Math.abs(c.y - f.y) < 2)

function openChest(game: Game, chest: Chest) {
  chest.open = true
  const around = (k: number) => ({ x: chest.x + Math.cos(k * 2.1) * 0.9, z: chest.z + Math.sin(k * 2.1) * 0.9 })
  const a = around(0)
  addLoot(game, a.x, chest.y, a.z, { type: 'weapon', weapon: rollWeapon(game, true) })
  const b = around(1)
  const heal = game.random.pick(['bandage', 'bandage', 'medkit', 'shield', 'shield'] as const)
  addLoot(game, b.x, chest.y, b.z, { type: heal, count: heal === 'bandage' ? 3 : heal === 'shield' ? 2 : 1 })
  const c = around(2)
  addLoot(game, c.x, chest.y, c.z, { type: game.random.next() < 0.6 ? 'wood' : 'stone', count: 30 })
  game.events.push({ kind: 'chest', by: -1, x: chest.x, z: chest.z })
}

/** Things walked over are taken: heals and materials always, a weapon into a free slot. */
function pickUp(game: Game, f: Fighter) {
  for (const loot of [...game.loot]) {
    if (loot.age < 0.6) continue
    if (Math.hypot(loot.x - f.x, loot.z - f.z) > 1.3 || Math.abs(loot.y - f.y) > 1.6) continue
    const item = loot.item
    if (item.type === 'weapon') {
      const free = f.slots.findIndex((s, k) => k > 0 && !s)
      if (free < 0) continue
      f.slots[free] = item.weapon
      if (f.held === 0) f.held = free
    } else if (item.type === 'bandage') f.bandages = Math.min(15, f.bandages + item.count)
    else if (item.type === 'medkit') f.medkits = Math.min(3, f.medkits + item.count)
    else if (item.type === 'shield') f.shields = Math.min(6, f.shields + item.count)
    else if (item.type === 'wood') f.wood = Math.min(999, f.wood + item.count)
    else f.stone = Math.min(999, f.stone + item.count)
    game.loot = game.loot.filter(l => l !== loot)
    game.events.push({ kind: 'pickup', by: f.id })
  }
}

// ── Bots ─────────────────────────────────────────────────────────────────────

/** Whether [a] can see [b]: nothing in the way between their heads. */
export function sees(game: Game, a: Fighter, b: Fighter, far: number) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const d = Math.hypot(dx, dy, dz)
  if (d > far) return false
  const hit = cast(game.world, a.x, a.y + 1.5, a.z, dx / d, dy / d, dz / d, d)
  if (hit.distance < d - 0.5) return false
  for (const piece of game.pieces) {
    if (!piece.ramp) continue
    const r = piece.ramp
    const t = slab({ x0: r.x0, y0: r.y, z0: r.z0, x1: r.x0 + PIECE, y1: r.y + STOREY * 0.5, z1: r.z0 + PIECE }, a.x, a.y + 1.5, a.z, dx / d, dy / d, dz / d)
    if (t !== undefined && t < d - 0.5) return false
  }
  return true
}

const bestFor = (f: Fighter, distance: number): number => {
  // The weapon that suits the distance best, by its range and damage.
  let best = 0
  let score = -Infinity
  f.slots.forEach((w, k) => {
    if (!w || k === 0) return
    const s = WEAPONS[w.kind]
    if (distance > s.range * 0.9) return
    const fit = (s.damage * s.pellets * TIER_DAMAGE[w.tier]!) / s.every / (1 + distance * s.spread * 3)
    if (fit > score) {
      score = fit
      best = k
    }
  })
  return best
}

function think(game: Game, f: Fighter): Input {
  const ai = f.ai
  const input: Input = { ...IDLE }
  if (f.phase === 'blimp') return input
  if (f.phase === 'fall' || f.phase === 'glide') {
    // Glide toward a chest near where they jumped.
    if (!ai.target) {
      // Any chest within a long glide, so not everyone lands on the same one.
      const reachable = game.chests.filter(c => !c.open && Math.hypot(c.x - f.x, c.z - f.z) < 110)
      const chest = reachable.length ? game.random.pick(reachable) : undefined
      ai.target = chest ? { x: chest.x, z: chest.z, kind: 'land' } : { x: f.x, z: f.z, kind: 'land' }
    }
    steerTo(f, ai.target.x, ai.target.z, input)
    return input
  }
  ai.think -= STEP
  ai.strafeFor -= STEP
  if (ai.think <= 0) {
    ai.think = 0.25
    // Looks for the nearest one in sight.
    const others = game.fighters.filter(o => o !== f && o.alive && o.phase === 'ground').sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))
    const seen = others.slice(0, 3).find(o => sees(game, f, o, SIGHT[game.level]))
    if (seen) {
      if (ai.enemy !== seen.id) ai.seen = game.clock
      ai.enemy = seen.id
    } else if (ai.enemy !== undefined && game.clock - ai.seen > 4) ai.enemy = undefined
    pickTarget(game, f)
  }
  const armed = f.slots.some((w, k) => k > 0 && w)
  let enemy = ai.enemy !== undefined ? game.fighters[ai.enemy] : undefined
  // Without a gun they only fight what is right beside them, and loot first.
  if (enemy && !armed && Math.hypot(enemy.x - f.x, enemy.z - f.z) > 5) enemy = undefined
  if (enemy?.alive) {
    const dx = enemy.x - f.x
    const dz = enemy.z - f.z
    const d = Math.hypot(dx, dz)
    const slot = bestFor(f, d)
    if (slot !== f.held) input.slot = slot
    // Turns toward them, a little off.
    const want = Math.atan2(dz, dx) + Math.sin(game.clock * 1.7 + f.id) * ai.aimError
    const off = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw))
    f.yaw += off * 0.18
    f.pitch = Math.atan2(enemy.y + 1.1 - (f.y + 1.5), d) + Math.cos(game.clock * 1.3 + f.id) * ai.aimError * 0.5
    const weapon = f.slots[f.held]
    const range = weapon ? WEAPONS[weapon.kind].range * 0.8 : 2
    // Strafing from side to side, closing in when out of reach.
    if (ai.strafeFor <= 0) {
      ai.strafe = game.random.next() < 0.5 ? -1 : 1
      ai.strafeFor = 0.8 + game.random.next() * 1.4
    }
    input.right = ai.strafe * (game.level === 'easy' ? 0.4 : 0.8)
    input.forward = d > range ? 1 : d < (weapon?.kind === 'shotgun' || !weapon ? 2 : 8) ? -0.5 : 0
    if (!weapon && d > 2) input.forward = 1
    input.fire = game.clock - ai.seen > REACTION[game.level] && Math.abs(off) < 0.25 && d < range * 1.2
    input.jump = game.level === 'hard' && game.random.next() < 0.01
    // Under fire: a wall in between.
    if (game.level !== 'easy' && game.clock - f.hitAt < 0.5 && ai.wallWait <= 0 && f.wood + f.stone >= PIECE_COST && d > 4) {
      ai.wallWait = game.level === 'hard' ? 3.5 : 6
      input.build = 'wall'
      input.fire = false
    }
    // In the haze, getting out comes first: back toward the middle, still firing.
    const h = game.haze
    if (Math.hypot(f.x - h.cx, f.z - h.cz) > h.r - 3) {
      const via = waypoint(game, f, h.cx, h.cz)
      const toward = Math.atan2(via.z - f.z, via.x - f.x) - f.yaw
      input.forward = Math.cos(toward)
      input.right = Math.sin(toward)
    }
    if (f.hp + f.shield < 60 && d > 30 && healChoice(f) && !f.healing) input.heal = true
    if (f.healing) input.fire = false
    return input
  }
  if (healChoice(f) && (f.hp < 80 || f.shield < 50) && game.clock - f.hitAt > 3) {
    input.heal = !f.healing
    if (f.healing) return input
  }
  if (ai.target) {
    const via = waypoint(game, f, ai.target.x, ai.target.z)
    steerTo(f, via.x, via.z, input)
    // Stuck on a wall: sidestep for a moment.
    if (Math.hypot(f.vx, f.vz) < 0.6 && input.forward) ai.stuck += STEP
    else ai.stuck = Math.max(0, ai.stuck - STEP)
    if (ai.stuck > 0.6) {
      ai.detour = 0.9
      ai.stuck = 0
      ai.strafe = game.random.next() < 0.5 ? -1 : 1
    }
    if (ai.detour > 0) {
      ai.detour -= STEP
      input.right = ai.strafe
      input.forward = 0.3
      if (f.ground && game.random.next() < 0.05) input.jump = true
    }
    const d = Math.hypot(ai.target.x - f.x, ai.target.z - f.z)
    if (d < 2 && ai.target.kind === 'chest') input.use = true
    if (d < 1.5 && ai.target.kind !== 'zone') ai.target = undefined
    // Gathers from a tree on the way when short of wood.
    if (game.level !== 'easy' && f.wood < 30 && !input.use && ai.target?.kind !== 'zone') {
      const tree = game.world.trees.find(t => Math.hypot(t.x - f.x, t.z - f.z) < 2.4 && !ai.chopped.includes(t.id))
      if (tree && ai.chop !== tree.id) {
        ai.chop = tree.id
        ai.chopFor = 0
      }
      if (tree) ai.chopFor += STEP
      // Not for ever at one tree, whatever happens.
      if (tree && ai.chopFor > 2.5) ai.chopped.push(tree.id)
      else if (tree) {
        input.slot = 0
        f.yaw = Math.atan2(tree.z - f.z, tree.x - f.x)
        f.pitch = 0
        input.fire = true
        input.forward = 0
      }
    }
  }
  return input
}

function pickTarget(game: Game, f: Fighter) {
  const h = game.haze
  const safe = h.shrinking || HAZE_STAGES[h.stage]!.wait - h.clock < 20 ? h.to : { cx: h.cx, cz: h.cz, r: h.r }
  const out = Math.hypot(f.x - safe.cx, f.z - safe.cz) > safe.r * 0.85
  if (out) {
    f.ai.target = { x: safe.cx + (f.x - safe.cx) * 0.2, z: safe.cz + (f.z - safe.cz) * 0.2, kind: 'zone' }
    return
  }
  if (f.ai.target && f.ai.target.kind !== 'zone' && f.ai.target.kind !== 'land') return
  const free = f.slots.some((s, k) => k > 0 && !s)
  const inZone = (x: number, z: number) => Math.hypot(x - safe.cx, z - safe.cz) < safe.r * 0.9
  let best: { x: number; z: number; kind: 'loot' | 'chest'; d: number } | undefined
  for (const chest of game.chests) {
    if (chest.open || !inZone(chest.x, chest.z)) continue
    const d = Math.hypot(chest.x - f.x, chest.z - f.z)
    if (d < 70 && (!best || d < best.d)) best = { x: chest.x, z: chest.z, kind: 'chest', d }
  }
  for (const loot of game.loot) {
    if (loot.item.type === 'weapon' && !free) continue
    const d = Math.hypot(loot.x - f.x, loot.z - f.z)
    if (d < 40 && (!best || d < best.d * 0.8)) best = { x: loot.x, z: loot.z, kind: 'loot', d }
  }
  if (best) f.ai.target = { x: best.x, z: best.z, kind: best.kind }
  else {
    const angle = game.random.next() * Math.PI * 2
    const r = game.random.next() * safe.r * 0.6
    f.ai.target = { x: safe.cx + Math.cos(angle) * r, z: safe.cz + Math.sin(angle) * r, kind: 'roam' }
  }
}

/** Where to head for on the way to (x, z): out by the door, in by the door, or round a house in the way. */
export function waypoint(game: Game, f: Fighter, x: number, z: number): { x: number; z: number } {
  const insideOf = (h: World['houses'][number], px: number, pz: number, pad = 0) => Math.abs(px - h.x) < h.w / 2 + pad && Math.abs(pz - h.z) < h.d / 2 + pad
  for (const h of game.world.houses) {
    const meIn = insideOf(h, f.x, f.z)
    const itIn = insideOf(h, x, z)
    if (meIn === itIn) continue
    const [nx, nz] = DIRS[h.door]!
    const half = nx ? h.w / 2 : h.d / 2
    const inner = { x: h.x + nx * (half - 1.3), z: h.z + nz * (half - 1.3) }
    const outer = { x: h.x + nx * (half + 1.8), z: h.z + nz * (half + 1.8) }
    // Lined up with the doorway yet?
    const across = nx ? Math.abs(f.z - h.z) : Math.abs(f.x - h.x)
    const at = (p: { x: number; z: number }) => Math.hypot(p.x - f.x, p.z - f.z) < 1.2
    if (meIn) return across < 0.6 || at(inner) ? outer : inner
    return (across < 0.6 && insideOf(h, f.x, f.z, 2.2)) || at(outer) ? inner : outer
  }
  // A house straight in the way: round its nearer corner.
  const dx = x - f.x
  const dz = z - f.z
  const d = Math.hypot(dx, dz)
  for (const h of game.world.houses) {
    if (Math.hypot(h.x - f.x, h.z - f.z) > d + 8) continue
    const box = { x0: h.x - h.w / 2 - 0.8, x1: h.x + h.w / 2 + 0.8, z0: h.z - h.d / 2 - 0.8, z1: h.z + h.d / 2 + 0.8, y0: -1, y1: 1 }
    const t = slab(box, f.x, 0, f.z, dx / d, 0, dz / d)
    if (t === undefined || t > d || insideOf(h, f.x, f.z)) continue
    const core = { x0: h.x - h.w / 2 - 0.3, x1: h.x + h.w / 2 + 0.3, z0: h.z - h.d / 2 - 0.3, z1: h.z + h.d / 2 + 0.3, y0: -1, y1: 1 }
    const clear = (cx: number, cz: number) => {
      const len = Math.hypot(cx - f.x, cz - f.z)
      const hit = slab(core, f.x, 0, f.z, (cx - f.x) / len, 0, (cz - f.z) / len)
      return hit === undefined || hit > len
    }
    const corners = [[box.x0 - 0.6, box.z0 - 0.6], [box.x1 + 0.6, box.z0 - 0.6], [box.x0 - 0.6, box.z1 + 0.6], [box.x1 + 0.6, box.z1 + 0.6]] as const
    let best = corners[0]
    let cost = Infinity
    for (const c of corners) {
      if (!clear(c[0], c[1])) continue
      const k = Math.hypot(c[0] - f.x, c[1] - f.z) + Math.hypot(x - c[0], z - c[1])
      if (k < cost) {
        cost = k
        best = c
      }
    }
    return { x: best[0], z: best[1] }
  }
  return { x, z }
}

function steerTo(f: Fighter, x: number, z: number, input: Input) {
  const want = Math.atan2(z - f.z, x - f.x)
  const off = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw))
  f.yaw += off * 0.12
  f.pitch *= 0.9
  input.forward = Math.hypot(x - f.x, z - f.z) > 0.8 ? (Math.abs(off) < 1.2 ? 1 : 0.2) : 0
}

/** Points for a game: by place, more for each one knocked out, and a bonus for winning. */
export function scoreOf(game: Game) {
  const me = game.fighters[PLAYER]!
  const place = me.alive ? game.fighters.filter(f => f.alive).length : me.place
  return Math.max(0, (game.fighters.length - place) * 10) + me.kills * 50 + (place === 1 ? 300 : 0)
}
export const placeOf = (game: Game) => {
  const me = game.fighters[PLAYER]!
  return me.alive ? game.fighters.filter(f => f.alive).length : me.place
}

export { HALF as ISLAND_HALF, heightAt }
