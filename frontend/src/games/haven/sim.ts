import type { Level } from '../registry'
import { Random } from '../random'
import {
  aim, AIR, BLOCK_COUNT, BLOCKS, blockAt, type Body, COAL_ORE, COBBLE, D, FLOWER, GEM_ORE, GLASS, GOLD_ORE, GRASS, GRAVEL, groundAt, H, inWater,
  IRON_ORE, LAMP, lightAt, LOG, makeWorld, move, needsFloor, PALE_LOG, PLANKS, RED_WOOL, SAND, setBlock, STONE_BRICK, BRICK, TORCH, W, WATER, WOOL,
  YELLOW_WOOL, BLUE_WOOL, type World, LEAVES, type Aim, SEA, lightAll,
} from './world'

/**
 * Blockhaven, played: the player walks, digs and builds in the world; woolly critters graze by
 * day, shades come out at night (not on easy). Things broken drop and are picked up; recipes turn
 * them into planks, tools, torches and more. Goals along the way give the game a thread, but it
 * has no end: it is kept on the device.
 */

// ── Things carried ───────────────────────────────────────────────────────────

/** Items that are no blocks, numbered after the blocks. */
export const STICK = 100
export const COAL = 101
export const IRON = 102
export const GOLD = 103
export const GEM = 104
export const APPLE = 105
export const MUTTON = 106
export const WOOD_PICK = 110
export const STONE_PICK = 111
export const IRON_PICK = 112
export const WOOD_SWORD = 113
export const STONE_SWORD = 114
export const IRON_SWORD = 115

export const ITEM_NAMES: Record<number, string> = {
  [STICK]: 'stick', [COAL]: 'coal', [IRON]: 'iron', [GOLD]: 'gold', [GEM]: 'gem', [APPLE]: 'apple', [MUTTON]: 'mutton',
  [WOOD_PICK]: 'woodPick', [STONE_PICK]: 'stonePick', [IRON_PICK]: 'ironPick', [WOOD_SWORD]: 'woodSword', [STONE_SWORD]: 'stoneSword', [IRON_SWORD]: 'ironSword',
}
/** The name of any item: a block's or a thing's, for the texts under games.haven.items. */
export const itemName = (item: number) => (item < BLOCK_COUNT ? BLOCKS[item]!.name : ITEM_NAMES[item]!)
export const isBlock = (item: number) => item > 0 && item < BLOCK_COUNT
const isTool = (item: number) => item >= WOOD_PICK && item <= IRON_SWORD
const stackOf = (item: number) => (isTool(item) ? 1 : 64)
const PICK_TIER: Record<number, number> = { [WOOD_PICK]: 1, [STONE_PICK]: 2, [IRON_PICK]: 3 }
const PICK_SPEED: Record<number, number> = { [WOOD_PICK]: 2.5, [STONE_PICK]: 4, [IRON_PICK]: 6.5 }
const SWORD_HIT: Record<number, number> = { [WOOD_SWORD]: 4, [STONE_SWORD]: 5, [IRON_SWORD]: 7 }
const FOOD: Record<number, number> = { [APPLE]: 4, [MUTTON]: 6 }

export type Slot = { item: number; count: number } | null
export const SLOTS = 27
export const HOTBAR = 9

export type Recipe = { makes: number; count: number; needs: [number, number][] }

export const RECIPES: readonly Recipe[] = [
  { makes: PLANKS, count: 4, needs: [[LOG, 1]] },
  { makes: PLANKS, count: 4, needs: [[PALE_LOG, 1]] },
  { makes: STICK, count: 4, needs: [[PLANKS, 2]] },
  { makes: TORCH, count: 4, needs: [[STICK, 1], [COAL, 1]] },
  { makes: WOOD_PICK, count: 1, needs: [[PLANKS, 3], [STICK, 2]] },
  { makes: WOOD_SWORD, count: 1, needs: [[PLANKS, 2], [STICK, 1]] },
  { makes: STONE_PICK, count: 1, needs: [[COBBLE, 3], [STICK, 2]] },
  { makes: STONE_SWORD, count: 1, needs: [[COBBLE, 2], [STICK, 1]] },
  { makes: IRON, count: 1, needs: [[IRON_ORE, 1], [COAL, 1]] },
  { makes: GOLD, count: 1, needs: [[GOLD_ORE, 1], [COAL, 1]] },
  { makes: IRON_PICK, count: 1, needs: [[IRON, 3], [STICK, 2]] },
  { makes: IRON_SWORD, count: 1, needs: [[IRON, 2], [STICK, 1]] },
  { makes: GLASS, count: 2, needs: [[SAND, 2], [COAL, 1]] },
  { makes: STONE_BRICK, count: 4, needs: [[COBBLE, 4]] },
  { makes: BRICK, count: 2, needs: [[GRAVEL, 1], [SAND, 1], [COAL, 1]] },
  { makes: LAMP, count: 2, needs: [[GOLD, 1], [GLASS, 1]] },
  { makes: RED_WOOL, count: 1, needs: [[WOOL, 1], [FLOWER, 1]] },
  { makes: YELLOW_WOOL, count: 1, needs: [[WOOL, 1], [SAND, 1]] },
  { makes: BLUE_WOOL, count: 1, needs: [[WOOL, 1], [COAL, 1]] },
]

/** The goals that lead through the game, in order. */
export const GOALS = ['wood', 'planks', 'pick', 'stone', 'torch', 'iron', 'night', 'gem'] as const
export type Goal = (typeof GOALS)[number]

// ── The state ────────────────────────────────────────────────────────────────

export type Critter = Body & { kind: 'woolie' | 'shade'; hp: number; yaw: number; wander: number; hurt: number; cooldown: number; wool: number; id: number }
export type Drop = Body & { item: number; count: number; age: number; id: number }
export type Puff = { x: number; y: number; z: number; age: number; color: readonly [number, number, number] }

export type Player = Body & { yaw: number; pitch: number; hp: number; hurt: number; calm: number; fall: number; dead: number; /** Seconds until the next heart comes back. */ regen: number }

export type Game = {
  seed: string
  level: Level
  world: World
  player: Player
  slots: Slot[]
  selected: number
  critters: Critter[]
  drops: Drop[]
  puffs: Puff[]
  /** Seconds since the world began; a day is DAY long, starting in the morning. */
  clock: number
  /** The block being broken and how far, 0 to 1. */
  breaking?: { x: number; y: number; z: number; done: number }
  goals: Goal[]
  /** Things that happened this step, for sounds and the view: cleared by whoever reads them. */
  events: GameEvent[]
  random: Random
  nextId: number
  /** Nights lived through. */
  nights: number
}

export type GameEvent =
  | { kind: 'break' | 'place' | 'pickup' | 'craft' | 'hurt' | 'hit' | 'kill' | 'eat' | 'dead' | 'step' | 'splash' | 'burn'; x?: number; y?: number; z?: number }
  | { kind: 'goal'; goal: Goal }
  | { kind: 'changed'; x: number; z: number }

export const DAY = 600
const NIGHT_FROM = 0.58
const NIGHT_TO = 0.95
export const MAX_HP = 20
const REACH = 5

/** How light the sky is, 0.15 at midnight to 1 at noon; [clock] in seconds. */
export function daylight(clock: number): number {
  const t = (clock / DAY) % 1
  // Dawn from 0.95 to 1.05, dusk from 0.5 to 0.62.
  if (t < 0.5) return 1
  if (t < 0.62) return 1 - ((t - 0.5) / 0.12) * 0.85
  if (t < 0.95) return 0.15
  return 0.15 + ((t - 0.95) / 0.05) * 0.85
}
export const isNight = (clock: number) => {
  const t = (clock / DAY) % 1
  return t > NIGHT_FROM && t < NIGHT_TO
}

export function newGame(seed: string, level: Level): Game {
  const world = makeWorld(seed)
  const { x, y, z } = world.spawn
  const game: Game = {
    seed,
    level,
    world,
    player: { x, y, z, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, ground: false, yaw: 0, pitch: -0.15, hp: MAX_HP, hurt: 0, calm: 0, fall: y, dead: 0, regen: 4 },
    slots: Array.from({ length: SLOTS }, () => null),
    selected: 0,
    critters: [],
    drops: [],
    puffs: [],
    clock: DAY * 0.05,
    goals: [],
    events: [],
    random: new Random(seed, 'haven:life'),
    nextId: 1,
    nights: 0,
  }
  for (let k = 0; k < 14; k++) spawnWoolie(game, true)
  return game
}

// ── Things carried ───────────────────────────────────────────────────────────

/** Puts [count] of [item] into the slots, the hotbar first; what does not fit is returned. */
export function give(game: Game, item: number, count: number): number {
  const stack = stackOf(item)
  for (const slot of game.slots) {
    if (count && slot && slot.item === item && slot.count < stack) {
      const add = Math.min(count, stack - slot.count)
      slot.count += add
      count -= add
    }
  }
  for (let i = 0; i < SLOTS && count; i++) {
    if (game.slots[i]) continue
    const add = Math.min(count, stack)
    game.slots[i] = { item, count: add }
    count -= add
  }
  noteGoals(game)
  return count
}

export function countOf(game: Game, item: number): number {
  return game.slots.reduce((sum, slot) => sum + (slot?.item === item ? slot.count : 0), 0)
}

function take(game: Game, item: number, count: number) {
  for (let i = SLOTS - 1; i >= 0 && count; i--) {
    const slot = game.slots[i]
    if (slot?.item !== item) continue
    const off = Math.min(count, slot.count)
    slot.count -= off
    count -= off
    if (!slot.count) game.slots[i] = null
  }
}

export const canCraft = (game: Game, recipe: Recipe) => recipe.needs.every(([item, count]) => countOf(game, item) >= count)

export function craft(game: Game, recipe: Recipe): boolean {
  if (!canCraft(game, recipe)) return false
  for (const [item, count] of recipe.needs) take(game, item, count)
  const left = give(game, recipe.makes, recipe.count)
  if (left) dropItem(game, recipe.makes, left, game.player.x, game.player.y + 1, game.player.z)
  game.events.push({ kind: 'craft' })
  return true
}

/** Swaps two slots, or merges them when they hold the same. */
export function moveSlot(game: Game, from: number, to: number) {
  if (from === to) return
  const a = game.slots[from]
  const b = game.slots[to]
  if (a && b && a.item === b.item && b.count < stackOf(b.item)) {
    const add = Math.min(a.count, stackOf(b.item) - b.count)
    b.count += add
    a.count -= add
    if (!a.count) game.slots[from] = null
    return
  }
  game.slots[from] = b ?? null
  game.slots[to] = a ?? null
}

const held = (game: Game) => game.slots[game.selected]?.item ?? 0

function noteGoals(game: Game) {
  const reached = (goal: Goal) => {
    if (game.goals.includes(goal)) return
    game.goals.push(goal)
    game.events.push({ kind: 'goal', goal })
  }
  if (countOf(game, LOG) + countOf(game, PALE_LOG) > 0) reached('wood')
  if (countOf(game, PLANKS) > 0) reached('planks')
  if (game.slots.some(slot => slot && PICK_TIER[slot.item])) reached('pick')
  if (countOf(game, COBBLE) > 0) reached('stone')
  if (countOf(game, TORCH) > 0) reached('torch')
  if (countOf(game, IRON) > 0) reached('iron')
  if (countOf(game, GEM) > 0) reached('gem')
  if (game.nights > 0) reached('night')
}

// ── Steps ────────────────────────────────────────────────────────────────────

export type Input = {
  /** Walking: forward −1..1 and to the right −1..1, as the player faces. */
  forward: number
  right: number
  jump: boolean
  sprint: boolean
  /** Held: breaking what is aimed at, or hitting a critter. */
  dig: boolean
  /** Pressed: putting the block held, or eating what is held. */
  use: boolean
}
export const IDLE: Input = { forward: 0, right: 0, jump: false, sprint: false, dig: false, use: false }

export const STEP = 1 / 60
const GRAVITY = 28

/** Where the eye is and which way it looks. */
export function eyeOf(game: Game) {
  const p = game.player
  return { x: p.x, y: p.y + 1.62, z: p.z, dx: Math.cos(p.pitch) * Math.cos(p.yaw), dy: Math.sin(p.pitch), dz: Math.cos(p.pitch) * Math.sin(p.yaw) }
}

/** The block aimed at, if it is nearer than any critter aimed at. */
export function aimed(game: Game): Aim | undefined {
  const eye = eyeOf(game)
  const block = aim(game.world, eye.x, eye.y, eye.z, eye.dx, eye.dy, eye.dz, REACH)
  const critter = aimedCritter(game)
  if (critter && (!block || critter.distance < block.distance)) return undefined
  return block
}

function aimedCritter(game: Game): { critter: Critter; distance: number } | undefined {
  const eye = eyeOf(game)
  let best: { critter: Critter; distance: number } | undefined
  for (const critter of game.critters) {
    const r = critter.w / 2 + 0.1
    // Ray against the critter's box, slab by slab.
    let near = 0
    let far = 3.6
    for (const [o, d, lo, hi] of [[eye.x, eye.dx, critter.x - r, critter.x + r], [eye.y, eye.dy, critter.y, critter.y + critter.h], [eye.z, eye.dz, critter.z - r, critter.z + r]] as const) {
      if (Math.abs(d) < 1e-6) {
        if (o < lo || o > hi) far = -1
        continue
      }
      let a = (lo - o) / d
      let b = (hi - o) / d
      if (a > b) [a, b] = [b, a]
      near = Math.max(near, a)
      far = Math.min(far, b)
    }
    if (near <= far && (!best || near < best.distance)) best = { critter, distance: near }
  }
  return best
}

export function step(game: Game, input: Input) {
  const p = game.player
  game.clock += STEP
  const wasNight = isNight(game.clock - STEP)
  if (wasNight && !isNight(game.clock)) {
    game.nights++
    noteGoals(game)
  }

  if (p.dead > 0) {
    p.dead -= STEP
    if (p.dead <= 0) respawn(game)
    lifeStep(game)
    return
  }

  walk(game, input)
  if (input.dig) dig(game)
  else game.breaking = undefined
  if (input.use) use(game)
  hitPlayerStep(game)
  lifeStep(game)
}

function walk(game: Game, input: Input) {
  const p = game.player
  const swimming = inWater(game.world, p)
  const speed = (input.sprint && input.forward > 0 ? 5.8 : 4.3) * (swimming ? 0.55 : 1)
  const fx = Math.cos(p.yaw)
  const fz = Math.sin(p.yaw)
  let mx = fx * input.forward - fz * input.right
  let mz = fz * input.forward + fx * input.right
  const length = Math.hypot(mx, mz)
  if (length > 1) {
    mx /= length
    mz /= length
  }
  // Quick to get going on the ground, slower to turn in the air.
  const grip = p.ground ? 0.35 : 0.08
  p.vx += (mx * speed - p.vx) * grip
  p.vz += (mz * speed - p.vz) * grip
  if (swimming) {
    p.vy -= GRAVITY * 0.25 * STEP
    if (input.jump) p.vy = Math.min(p.vy + 0.9, 3.2)
    p.vy = Math.max(p.vy, -3)
    p.fall = p.y
  } else {
    p.vy -= GRAVITY * STEP
    if (input.jump && p.ground) {
      p.vy = 8.6
      game.events.push({ kind: 'step' })
    }
  }
  p.vy = Math.max(p.vy, -40)
  const before = p.y
  const wasOnGround = p.ground
  move(game.world, p, STEP)
  if (p.ground) {
    const fell = p.fall - p.y
    if (fell > 3.5 && !swimming) hurt(game, Math.floor(fell - 3) * 2)
    p.fall = p.y
    if (!wasOnGround && fell > 0.6) game.events.push({ kind: 'step' })
  } else if (p.vy > 0 || before < p.y) p.fall = Math.max(p.fall, p.y)
  else p.fall = Math.max(p.fall, before)
}

function dig(game: Game) {
  const target = aimedCritter(game)
  const block = aim(game.world, ...xyz(eyeOf(game)), ...dxyz(eyeOf(game)), REACH)
  if (target && (!block || target.distance < block.distance)) {
    game.breaking = undefined
    if (game.player.calm <= 0) attack(game, target.critter)
    return
  }
  if (!block) {
    game.breaking = undefined
    return
  }
  const info = BLOCKS[block.block]!
  if (info.hardness === Infinity) return
  const b = game.breaking
  if (!b || b.x !== block.x || b.y !== block.y || b.z !== block.z) game.breaking = { x: block.x, y: block.y, z: block.z, done: 0 }
  const tool = held(game)
  let speed = 1
  if (info.tool === 'pick') speed = PICK_SPEED[tool] ?? 0.35
  const seconds = Math.max(0.05, info.hardness / speed)
  game.breaking!.done += STEP / seconds
  if (game.breaking!.done >= 1) {
    breakBlock(game, block.x, block.y, block.z, tool)
    game.breaking = undefined
  }
}

const xyz = (e: { x: number; y: number; z: number }) => [e.x, e.y, e.z] as const
const dxyz = (e: { dx: number; dy: number; dz: number }) => [e.dx, e.dy, e.dz] as const

/** Breaks a block, dropping what it gives for the tool held, and whatever stood on it. */
export function breakBlock(game: Game, x: number, y: number, z: number, tool = held(game)) {
  const block = blockAt(game.world, x, y, z)
  const info = BLOCKS[block]!
  if (!setBlock(game.world, x, y, z, AIR)) return
  // Water beside flows into the hole, so no wall of sea hangs in the air.
  if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => blockAt(game.world, x + dx!, y, z + dz!) === WATER) || blockAt(game.world, x, y + 1, z) === WATER) setBlock(game.world, x, y, z, WATER)
  game.events.push({ kind: 'break', x, y, z }, { kind: 'changed', x, z })
  const tier = PICK_TIER[tool] ?? 0
  let drop = info.drops ?? block
  if (info.tier && tier < info.tier) drop = -1
  if (block === COAL_ORE) drop = tier ? COAL : -1
  if (block === GEM_ORE) drop = tier >= 3 ? GEM : -1
  if ((block === LEAVES) && game.random.next() < 0.08) drop = APPLE
  if (drop > 0) dropItem(game, drop, 1, x + 0.5, y + 0.3, z + 0.5)
  const above = blockAt(game.world, x, y + 1, z)
  if (needsFloor(above) && above !== TORCH) breakBlock(game, x, y + 1, z, tool)
  // A torch with nothing left round it falls too.
  for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const) {
    if (blockAt(game.world, x + dx, y + dy, z + dz) === TORCH && !torchHolds(game.world, x + dx, y + dy, z + dz)) breakBlock(game, x + dx, y + dy, z + dz, tool)
  }
}

function torchHolds(world: World, x: number, y: number, z: number) {
  return [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => BLOCKS[blockAt(world, x + dx!, y + dy!, z + dz!)]!.shape === 'cube')
}

function use(game: Game) {
  const slot = game.slots[game.selected]
  if (!slot) return
  if (FOOD[slot.item]) {
    if (game.player.hp >= MAX_HP) return
    game.player.hp = Math.min(MAX_HP, game.player.hp + FOOD[slot.item]!)
    take(game, slot.item, 1)
    game.events.push({ kind: 'eat' })
    return
  }
  if (!isBlock(slot.item)) return
  const target = aimed(game)
  if (!target) return
  placeBlock(game, target.px, target.py, target.pz, slot.item)
}

/** Puts [item] at a cell from the selected slot, if it may go there. */
export function placeBlock(game: Game, x: number, y: number, z: number, item: number): boolean {
  const here = blockAt(game.world, x, y, z)
  if (here !== AIR && here !== WATER && BLOCKS[here]!.shape !== 'cross') return false
  if (y >= H || y < 1) return false
  const info = BLOCKS[item]!
  if (info.shape === 'cross' && !BLOCKS[blockAt(game.world, x, y - 1, z)]!.solid) return false
  if (item === TORCH && !torchHolds(game.world, x, y, z)) return false
  if (info.solid) {
    // Not into anyone.
    const p = game.player
    const overlaps = (b: Body) => x + 1 > b.x - b.w / 2 && x < b.x + b.w / 2 && z + 1 > b.z - b.w / 2 && z < b.z + b.w / 2 && y + 1 > b.y && y < b.y + b.h
    if (overlaps(p) || game.critters.some(overlaps)) return false
  }
  if (!setBlock(game.world, x, y, z, item)) return false
  take(game, item, 1)
  game.events.push({ kind: 'place', x, y, z }, { kind: 'changed', x, z })
  return true
}

function attack(game: Game, critter: Critter) {
  const p = game.player
  const damage = SWORD_HIT[held(game)] ?? (PICK_TIER[held(game)] ? 2 : 1)
  critter.hp -= damage
  critter.hurt = 0.35
  const away = Math.atan2(critter.z - p.z, critter.x - p.x)
  critter.vx = Math.cos(away) * 6
  critter.vz = Math.sin(away) * 6
  critter.vy = 5
  if (critter.kind === 'woolie') critter.wander = 0
  p.calm = 0.4
  game.events.push({ kind: 'hit', x: critter.x, y: critter.y, z: critter.z })
  if (critter.hp <= 0) {
    game.critters = game.critters.filter(c => c !== critter)
    puff(game, critter, critter.kind === 'shade' ? [0.35, 0.1, 0.45] : [1, 1, 1])
    game.events.push({ kind: 'kill', x: critter.x, y: critter.y, z: critter.z })
    if (critter.kind === 'woolie') {
      dropItem(game, critter.wool, 1, critter.x, critter.y + 0.5, critter.z)
      dropItem(game, MUTTON, 1, critter.x, critter.y + 0.5, critter.z)
    } else if (game.random.next() < 0.5) dropItem(game, COAL, 1 + game.random.int(2), critter.x, critter.y + 0.5, critter.z)
  }
}

function hurt(game: Game, amount: number) {
  const p = game.player
  if (amount <= 0 || p.dead > 0) return
  p.hp -= amount
  p.hurt = 0.4
  p.calm = Math.max(p.calm, 0)
  game.events.push({ kind: 'hurt' })
  p.regen = 6
  if (p.hp <= 0) {
    p.hp = 0
    p.dead = 2.5
    game.events.push({ kind: 'dead' })
    // What is carried is dropped where the player fell, but for the hotbar (kind to a game of a few minutes).
    for (let i = HOTBAR; i < SLOTS; i++) {
      const slot = game.slots[i]
      if (!slot) continue
      dropItem(game, slot.item, slot.count, p.x, p.y + 1, p.z)
      game.slots[i] = null
    }
  }
}

function respawn(game: Game) {
  const p = game.player
  const { x, y, z } = game.world.spawn
  const top = groundAt(game.world, Math.floor(x), Math.floor(z))
  Object.assign(p, { x, y: Math.max(y, top + 1), z, vx: 0, vy: 0, vz: 0, hp: MAX_HP, dead: 0, fall: Math.max(y, top + 1) })
}

function hitPlayerStep(game: Game) {
  const p = game.player
  p.calm -= STEP
  p.hurt = Math.max(0, p.hurt - STEP)
  p.regen -= STEP
  if (p.regen <= 0 && p.hp < MAX_HP) {
    p.hp++
    p.regen = 4
  }
}

// ── Life ─────────────────────────────────────────────────────────────────────

const SHADES: Record<Level, number> = { easy: 0, medium: 5, hard: 9 }
const SHADE_HIT: Record<Level, number> = { easy: 0, medium: 3, hard: 4 }

function spawnWoolie(game: Game, anywhere: boolean) {
  const p = game.player
  for (let tries = 0; tries < 30; tries++) {
    const angle = game.random.next() * Math.PI * 2
    const r = anywhere ? 6 + game.random.next() * 40 : 30 + game.random.next() * 20
    const x = Math.floor(p.x + Math.cos(angle) * r)
    const z = Math.floor(p.z + Math.sin(angle) * r)
    if (x < 2 || z < 2 || x > W - 3 || z > D - 3) continue
    const y = groundAt(game.world, x, z)
    if (blockAt(game.world, x, y, z) !== GRASS) continue
    const roll = game.random.next()
    const wool = roll < 0.75 ? WOOL : roll < 0.85 ? YELLOW_WOOL : roll < 0.93 ? RED_WOOL : BLUE_WOOL
    game.critters.push({ kind: 'woolie', x: x + 0.5, y: y + 1, z: z + 0.5, vx: 0, vy: 0, vz: 0, w: 0.8, h: 1.1, ground: false, hp: 6, yaw: game.random.next() * 6.28, wander: 0, hurt: 0, cooldown: 0, wool, id: game.nextId++ })
    return
  }
}

function spawnShade(game: Game) {
  const p = game.player
  for (let tries = 0; tries < 20; tries++) {
    const angle = game.random.next() * Math.PI * 2
    const r = 14 + game.random.next() * 18
    const x = Math.floor(p.x + Math.cos(angle) * r)
    const z = Math.floor(p.z + Math.sin(angle) * r)
    if (x < 1 || z < 1 || x > W - 2 || z > D - 2) continue
    const y = groundAt(game.world, x, z)
    const top = blockAt(game.world, x, y, z)
    if (top === WATER || y <= SEA) continue
    const [, lamp] = lightAt(game.world, x, y + 1, z)
    // Torches keep them away.
    if (lamp > 6) continue
    game.critters.push({ kind: 'shade', x: x + 0.5, y: y + 1, z: z + 0.5, vx: 0, vy: 0, vz: 0, w: 0.7, h: 1.5, ground: false, hp: 10, yaw: 0, wander: 0, hurt: 0, cooldown: 1, wool: 0, id: game.nextId++ })
    return
  }
}

function lifeStep(game: Game) {
  const p = game.player
  const night = isNight(game.clock)
  const woolies = game.critters.filter(c => c.kind === 'woolie').length
  const shades = game.critters.filter(c => c.kind === 'shade').length
  if (!night && woolies < 10 && game.random.next() < 0.004) spawnWoolie(game, false)
  if (night && shades < SHADES[game.level] && game.random.next() < 0.01) spawnShade(game)

  for (const c of [...game.critters]) {
    c.hurt = Math.max(0, c.hurt - STEP)
    c.cooldown -= STEP
    const dx = p.x - c.x
    const dz = p.z - c.z
    const far = Math.hypot(dx, dz)
    let want = { x: 0, z: 0 }
    let speed = 0
    if (c.kind === 'woolie') {
      c.wander -= STEP
      if (c.wander <= 0) {
        c.wander = 2 + game.random.next() * 5
        c.yaw = game.random.next() < 0.4 ? c.yaw : game.random.next() * Math.PI * 2
        c.cooldown = game.random.next() < 0.45 ? c.wander : 0
      }
      if (c.cooldown <= 0) speed = c.hurt > 0 ? 4 : 1.3
      want = { x: Math.cos(c.yaw), z: Math.sin(c.yaw) }
      // Never walks into the sea on purpose.
      const ahead = blockAt(game.world, Math.floor(c.x + want.x), Math.floor(c.y - 1), Math.floor(c.z + want.z))
      if (ahead === WATER || ahead === AIR) {
        c.yaw += Math.PI
        speed = 0
      }
      if (far > 90) game.critters = game.critters.filter(x => x !== c)
    } else {
      // Shades fade away in the morning light.
      if (!night) {
        game.critters = game.critters.filter(x => x !== c)
        puff(game, c, [0.4, 0.1, 0.5])
        game.events.push({ kind: 'burn', x: c.x, y: c.y, z: c.z })
        continue
      }
      if (far < 26 && p.dead <= 0) {
        c.yaw = Math.atan2(dz, dx)
        speed = 2.6 + (game.level === 'hard' ? 0.8 : 0)
        want = { x: dx / Math.max(far, 0.1), z: dz / Math.max(far, 0.1) }
      } else {
        c.wander -= STEP
        if (c.wander <= 0) {
          c.wander = 3
          c.yaw = game.random.next() * Math.PI * 2
        }
        want = { x: Math.cos(c.yaw), z: Math.sin(c.yaw) }
        speed = 0.8
      }
      const dy = p.y - c.y
      if (far < 0.9 && dy > -1.2 && dy < 1.6 && c.cooldown <= 0 && p.dead <= 0) {
        c.cooldown = 1.1
        hurt(game, SHADE_HIT[game.level])
        p.vx += (dx / Math.max(far, 0.1)) * 7
        p.vz += (dz / Math.max(far, 0.1)) * 7
        p.vy = Math.max(p.vy, 4.5)
      }
    }
    if (c.hurt <= 0.2 || c.ground) {
      const grip = c.ground ? 0.25 : 0.04
      c.vx += (want.x * speed - c.vx) * grip
      c.vz += (want.z * speed - c.vz) * grip
    }
    c.vy -= GRAVITY * STEP
    if (inWater(game.world, c)) c.vy = Math.max(c.vy, 1.5)
    const bx = c.x
    const bz = c.z
    move(game.world, c, STEP)
    // Hops up a step it walked into.
    if (c.ground && speed > 0 && Math.hypot(c.x - bx, c.z - bz) < speed * STEP * 0.3) c.vy = 7.8
    if (c.y < 2) game.critters = game.critters.filter(x => x !== c)
  }

  for (const drop of [...game.drops]) {
    drop.age += STEP
    drop.vy -= GRAVITY * 0.6 * STEP
    drop.vx *= 0.94
    drop.vz *= 0.94
    const dx = p.x - drop.x
    const dy = p.y + 0.8 - drop.y
    const dz = p.z - drop.z
    const near = Math.hypot(dx, dy, dz)
    if (near < 2.2 && drop.age > 0.5 && p.dead <= 0) {
      // Drawn to the player, then taken.
      drop.vx = (dx / near) * 6
      drop.vz = (dz / near) * 6
      drop.vy = (dy / near) * 6
      if (near < 0.7) {
        const left = give(game, drop.item, drop.count)
        if (left < drop.count) game.events.push({ kind: 'pickup' })
        drop.count = left
        if (!left) game.drops = game.drops.filter(d => d !== drop)
        continue
      }
    }
    move(game.world, drop, STEP)
    if (drop.age > 300) game.drops = game.drops.filter(d => d !== drop)
  }
  for (const puff of game.puffs) puff.age += STEP
  game.puffs = game.puffs.filter(puff => puff.age < 0.8)
}

function dropItem(game: Game, item: number, count: number, x: number, y: number, z: number) {
  game.drops.push({ item, count, x, y, z, vx: (game.random.next() - 0.5) * 2, vy: 3, vz: (game.random.next() - 0.5) * 2, w: 0.25, h: 0.25, ground: false, age: 0, id: game.nextId++ })
}

function puff(game: Game, at: { x: number; y: number; z: number }, color: readonly [number, number, number]) {
  for (let k = 0; k < 8; k++) game.puffs.push({ x: at.x + (game.random.next() - 0.5), y: at.y + game.random.next() * 1.2, z: at.z + (game.random.next() - 0.5), age: game.random.next() * 0.2, color })
}

// ── Keeping ──────────────────────────────────────────────────────────────────

export type Saved = {
  v: 1
  seed: string
  level: Level
  /** Changed blocks: index and block in base 36, "i:b" joined by commas. */
  edits: string
  player: { x: number; y: number; z: number; yaw: number; pitch: number; hp: number }
  slots: Slot[]
  selected: number
  clock: number
  goals: Goal[]
  nights: number
}

export function saveOf(game: Game): Saved {
  const p = game.player
  const round = (n: number) => Math.round(n * 100) / 100
  return {
    v: 1,
    seed: game.seed,
    level: game.level,
    edits: [...game.world.edits].map(([i, b]) => `${i.toString(36)}:${b.toString(36)}`).join(','),
    player: { x: round(p.x), y: round(p.y), z: round(p.z), yaw: round(p.yaw), pitch: round(p.pitch), hp: p.dead > 0 ? MAX_HP : p.hp },
    slots: game.slots.map(slot => (slot ? { ...slot } : null)),
    selected: game.selected,
    clock: Math.round(game.clock),
    goals: [...game.goals],
    nights: game.nights,
  }
}

/** The game [saved] keeps, its world dealt again and its changes put back. */
export function loadGame(saved: Saved): Game {
  const game = newGame(saved.seed, saved.level)
  const { world } = game
  if (saved.edits) {
    for (const pair of saved.edits.split(',')) {
      const [i, b] = pair.split(':')
      const at = parseInt(i!, 36)
      const block = parseInt(b!, 36)
      if (at >= 0 && at < world.blocks.length && block >= 0 && block < BLOCK_COUNT) {
        world.blocks[at] = block
        world.edits.set(at, block)
      }
    }
    // The light, from scratch, over the blocks as they are now.
    world.light.fill(0)
    lightAll(world)
  }
  Object.assign(game.player, saved.player, { fall: saved.player.y })
  game.slots = saved.slots.map(slot => (slot ? { ...slot } : null))
  game.selected = saved.selected
  game.clock = saved.clock
  game.goals = [...saved.goals]
  game.nights = saved.nights
  return game
}

/** A game for [seed] and [level]: the one kept, when it is of this seed, else a new one. */
export function startGame(seed: string, level: Level, kept: Saved | undefined): Game {
  if (kept && kept.v === 1 && kept.seed === seed) {
    try {
      return loadGame(kept)
    } catch {
      // Then a new world.
    }
  }
  return newGame(seed, level)
}

