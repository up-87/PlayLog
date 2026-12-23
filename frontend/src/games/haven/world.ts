import { Random } from '../random'

/**
 * Blockhaven's world: a square island of blocks dealt from the seed, 128 wide and 64 high, with
 * hills, beaches, woods, snowy tops, caves and ore, and the sea all round. It knows its blocks, its
 * light (the sky's and the torches'), and how things move and aim in it; it draws nothing.
 */

export const W = 128
export const D = 128
export const H = 64
export const SEA = 20

/** Blocks by number; 0 is air. */
export const AIR = 0
export const GRASS = 1
export const DIRT = 2
export const STONE = 3
export const COBBLE = 4
export const SAND = 5
export const WATER = 6
export const LOG = 7
export const LEAVES = 8
export const PLANKS = 9
export const GLASS = 10
export const COAL_ORE = 11
export const IRON_ORE = 12
export const GOLD_ORE = 13
export const GEM_ORE = 14
export const BEDROCK = 15
export const SNOW = 16
export const TORCH = 17
export const BRICK = 18
export const WOOL = 19
export const RED_WOOL = 20
export const BLUE_WOOL = 21
export const YELLOW_WOOL = 22
export const PALE_LOG = 23
export const PINE_LEAVES = 24
export const LAMP = 25
export const GRAVEL = 26
export const STONE_BRICK = 27
export const FLOWER = 28
export const TALL_GRASS = 29
export const BLOCK_COUNT = 30

/** How a block is drawn: a solid cube, a cube with holes (leaves, glass), water, a cross of two planes (flowers), or a torch. */
export type Shape = 'cube' | 'cutout' | 'water' | 'cross' | 'torch' | 'none'

export type BlockInfo = {
  name: string
  shape: Shape
  /** Whether one walks into it; water and plants are passed through. */
  solid: boolean
  /** Seconds to break by hand; Infinity for bedrock. */
  hardness: number
  /** The tool it wants: a pick for stone and ore, else none (an axe is not needed: hands do, slowly). */
  tool?: 'pick'
  /** The pick it needs at least to drop anything: 1 wood, 2 stone, 3 iron. */
  tier?: number
  /** What it gives when broken (item or block number); itself unless told, nothing for −1. */
  drops?: number
  /** Light it gives, 0–15. */
  light?: number
  /** Atlas tiles: top, sides, bottom. */
  tiles: readonly [number, number, number]
}

/** Atlas tiles, in the order textures.ts paints them. */
export const TILE = {
  grassTop: 0, grassSide: 1, dirt: 2, stone: 3, cobble: 4, sand: 5, water: 6, logSide: 7, logTop: 8, leaves: 9, planks: 10, glass: 11,
  coalOre: 12, ironOre: 13, goldOre: 14, gemOre: 15, bedrock: 16, snowTop: 17, snowSide: 18, torch: 19, brick: 20, wool: 21, redWool: 22,
  blueWool: 23, yellowWool: 24, paleSide: 25, paleTop: 26, pineLeaves: 27, lamp: 28, gravel: 29, stoneBrick: 30, flower: 31, tallGrass: 32,
  white: 33, crack0: 34,
} as const
export const TILE_COUNT = 44

const t3 = (n: number) => [n, n, n] as const

export const BLOCKS: readonly BlockInfo[] = [
  { name: 'air', shape: 'none', solid: false, hardness: 0, tiles: t3(0) },
  { name: 'grass', shape: 'cube', solid: true, hardness: 0.6, drops: DIRT, tiles: [TILE.grassTop, TILE.grassSide, TILE.dirt] },
  { name: 'dirt', shape: 'cube', solid: true, hardness: 0.5, tiles: t3(TILE.dirt) },
  { name: 'stone', shape: 'cube', solid: true, hardness: 5, tool: 'pick', tier: 1, drops: COBBLE, tiles: t3(TILE.stone) },
  { name: 'cobble', shape: 'cube', solid: true, hardness: 6, tool: 'pick', tier: 1, tiles: t3(TILE.cobble) },
  { name: 'sand', shape: 'cube', solid: true, hardness: 0.5, tiles: t3(TILE.sand) },
  { name: 'water', shape: 'water', solid: false, hardness: Infinity, drops: -1, tiles: t3(TILE.water) },
  { name: 'log', shape: 'cube', solid: true, hardness: 2.5, tiles: [TILE.logTop, TILE.logSide, TILE.logTop] },
  { name: 'leaves', shape: 'cutout', solid: true, hardness: 0.3, drops: -1, tiles: t3(TILE.leaves) },
  { name: 'planks', shape: 'cube', solid: true, hardness: 2, tiles: t3(TILE.planks) },
  { name: 'glass', shape: 'cutout', solid: true, hardness: 0.4, drops: -1, tiles: t3(TILE.glass) },
  { name: 'coalOre', shape: 'cube', solid: true, hardness: 6, tool: 'pick', tier: 1, tiles: t3(TILE.coalOre) },
  { name: 'ironOre', shape: 'cube', solid: true, hardness: 7, tool: 'pick', tier: 2, tiles: t3(TILE.ironOre) },
  { name: 'goldOre', shape: 'cube', solid: true, hardness: 7, tool: 'pick', tier: 3, tiles: t3(TILE.goldOre) },
  { name: 'gemOre', shape: 'cube', solid: true, hardness: 8, tool: 'pick', tier: 3, tiles: t3(TILE.gemOre) },
  { name: 'bedrock', shape: 'cube', solid: true, hardness: Infinity, drops: -1, tiles: t3(TILE.bedrock) },
  { name: 'snow', shape: 'cube', solid: true, hardness: 0.6, drops: DIRT, tiles: [TILE.snowTop, TILE.snowSide, TILE.dirt] },
  { name: 'torch', shape: 'torch', solid: false, hardness: 0, light: 14, tiles: t3(TILE.torch) },
  { name: 'brick', shape: 'cube', solid: true, hardness: 6, tool: 'pick', tier: 1, tiles: t3(TILE.brick) },
  { name: 'wool', shape: 'cube', solid: true, hardness: 0.8, tiles: t3(TILE.wool) },
  { name: 'redWool', shape: 'cube', solid: true, hardness: 0.8, tiles: t3(TILE.redWool) },
  { name: 'blueWool', shape: 'cube', solid: true, hardness: 0.8, tiles: t3(TILE.blueWool) },
  { name: 'yellowWool', shape: 'cube', solid: true, hardness: 0.8, tiles: t3(TILE.yellowWool) },
  { name: 'paleLog', shape: 'cube', solid: true, hardness: 2.5, tiles: [TILE.paleTop, TILE.paleSide, TILE.paleTop] },
  { name: 'pineLeaves', shape: 'cutout', solid: true, hardness: 0.3, drops: -1, tiles: t3(TILE.pineLeaves) },
  { name: 'lamp', shape: 'cube', solid: true, hardness: 1, light: 15, tiles: t3(TILE.lamp) },
  { name: 'gravel', shape: 'cube', solid: true, hardness: 0.7, tiles: t3(TILE.gravel) },
  { name: 'stoneBrick', shape: 'cube', solid: true, hardness: 6, tool: 'pick', tier: 1, tiles: t3(TILE.stoneBrick) },
  { name: 'flower', shape: 'cross', solid: false, hardness: 0, tiles: t3(TILE.flower) },
  { name: 'tallGrass', shape: 'cross', solid: false, hardness: 0, drops: -1, tiles: t3(TILE.tallGrass) },
]

/** Whether light and sight pass a block (and the faces beside it are drawn). */
export const clear = (block: number) => BLOCKS[block]!.shape !== 'cube'

export type World = {
  blocks: Uint8Array
  /** Sky light in the high four bits, torch light in the low four. */
  light: Uint8Array
  /** Where the player starts: on dry land near the middle. */
  spawn: { x: number; y: number; z: number }
  /** Blocks changed since the world was dealt, by index: what a save keeps. */
  edits: Map<number, number>
}

export const index = (x: number, y: number, z: number) => x + W * (z + D * y)
export const inside = (x: number, y: number, z: number) => x >= 0 && x < W && z >= 0 && z < D && y >= 0 && y < H

export function blockAt(world: World, x: number, y: number, z: number): number {
  if (y >= H) return AIR
  if (!inside(x, y, z)) return y < SEA - 4 ? STONE : y <= SEA ? WATER : AIR
  return world.blocks[index(x, y, z)]!
}

// ── Noise ────────────────────────────────────────────────────────────────────

/** Smooth value noise on a lattice of random values, wrapped at 256. */
function noise2(random: Random) {
  const grid = Float32Array.from({ length: 256 * 256 }, () => random.next())
  const at = (x: number, z: number) => grid[(x & 255) + (z & 255) * 256]!
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (x: number, z: number) => {
    const x0 = Math.floor(x)
    const z0 = Math.floor(z)
    const fx = ease(x - x0)
    const fz = ease(z - z0)
    const a = at(x0, z0) + (at(x0 + 1, z0) - at(x0, z0)) * fx
    const b = at(x0, z0 + 1) + (at(x0 + 1, z0 + 1) - at(x0, z0 + 1)) * fx
    return a + (b - a) * fz
  }
}

function noise3(random: Random) {
  const grid = Float32Array.from({ length: 32 * 32 * 32 }, () => random.next())
  const at = (x: number, y: number, z: number) => grid[(x & 31) + (y & 31) * 32 + (z & 31) * 1024]!
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number, z: number) => {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const z0 = Math.floor(z)
    const fx = ease(x - x0)
    const fy = ease(y - y0)
    const fz = ease(z - z0)
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t
    const plane = (yy: number) => lerp(lerp(at(x0, yy, z0), at(x0 + 1, yy, z0), fx), lerp(at(x0, yy, z0 + 1), at(x0 + 1, yy, z0 + 1), fx), fz)
    return lerp(plane(y0), plane(y0 + 1), fy)
  }
}

// ── Dealing ──────────────────────────────────────────────────────────────────

/** The world of [seed]: the same blocks on every device. */
export function makeWorld(seed: string): World {
  const random = new Random(seed, 'haven:world')
  const hills = noise2(random)
  const detail = noise2(random)
  const moist = noise2(random)
  const caves = noise3(random)
  const caves2 = noise3(random)
  const blocks = new Uint8Array(W * D * H)
  const heights = new Int16Array(W * D)
  const set = (x: number, y: number, z: number, block: number) => {
    if (inside(x, y, z)) blocks[index(x, y, z)] = block
  }

  for (let z = 0; z < D; z++) {
    for (let x = 0; x < W; x++) {
      // An island: high in the middle, under the sea at the edges.
      const dx = (x - W / 2) / (W / 2)
      const dz = (z - D / 2) / (D / 2)
      const edge = Math.max(0, Math.hypot(dx, dz) * 1.12 - 0.35)
      const big = hills(x / 38, z / 38)
      const ridge = 1 - Math.abs(hills(x / 19 + 50, z / 19 + 50) * 2 - 1)
      let h = SEA + 3 + big * 14 + ridge * ridge * 13 * big + detail(x / 9, z / 9) * 4 - edge * edge * 34
      h = Math.max(3, Math.min(H - 8, Math.round(h)))
      heights[x + z * W] = h
      const beach = h <= SEA + 1
      const high = h > SEA + 25
      for (let y = 0; y <= h; y++) {
        let block = STONE
        if (y === 0) block = BEDROCK
        else if (y === h) block = beach ? (h < SEA - 2 ? (detail(x / 4, z / 4) > 0.55 ? GRAVEL : SAND) : SAND) : high ? SNOW : GRASS
        else if (y > h - 4) block = beach ? SAND : DIRT
        blocks[index(x, y, z)] = block
      }
      for (let y = h + 1; y <= SEA; y++) blocks[index(x, y, z)] = WATER
    }
  }

  // Caves: winding hollows where two noises are both near their middle, never breaking into the sea.
  for (let y = 2; y < H - 6; y++) {
    for (let z = 1; z < D - 1; z++) {
      for (let x = 1; x < W - 1; x++) {
        const h = heights[x + z * W]!
        if (y > h - 3 || h <= SEA + 1) continue
        const a = caves(x / 11, y / 8, z / 11) - 0.5
        const b = caves2(x / 11, y / 8, z / 11) - 0.5
        if (a * a + b * b < 0.0042) blocks[index(x, y, z)] = AIR
      }
    }
  }

  // Ore in veins, rarer and better deeper down.
  const ores: [number, number, number, number][] = [
    [COAL_ORE, 150, SEA + 20, 6],
    [IRON_ORE, 90, SEA + 2, 5],
    [GOLD_ORE, 30, SEA - 6, 4],
    [GEM_ORE, 16, SEA - 10, 3],
  ]
  for (const [ore, count, top, size] of ores) {
    for (let n = 0; n < count; n++) {
      let x = random.int(W)
      let y = 1 + random.int(top)
      let z = random.int(D)
      for (let k = 0; k < size; k++) {
        if (inside(x, y, z) && blocks[index(x, y, z)] === STONE) blocks[index(x, y, z)] = ore
        x += random.int(3) - 1
        y += random.int(3) - 1
        z += random.int(3) - 1
      }
    }
  }

  // Trees, flowers and grass on the grass: oaks and pale trees in the lowland, pines up high.
  for (let z = 3; z < D - 3; z++) {
    for (let x = 3; x < W - 3; x++) {
      const h = heights[x + z * W]!
      const top = blocks[index(x, h, z)]
      if (top !== GRASS && top !== SNOW) continue
      if (blocks[index(x, h + 1, z)] !== AIR) continue
      const wood = moist(x / 16, z / 16)
      const roll = random.next()
      const chance = wood > 0.62 ? 0.07 : wood > 0.45 ? 0.018 : 0.004
      if (roll < chance) {
        if (h > SEA + 18) pine(set, x, h + 1, z, random)
        else if (random.next() < 0.25) tree(set, x, h + 1, z, random, PALE_LOG)
        else tree(set, x, h + 1, z, random, LOG)
      } else if (top === GRASS && roll < chance + 0.05) set(x, h + 1, z, TALL_GRASS)
      else if (top === GRASS && roll < chance + 0.058) set(x, h + 1, z, FLOWER)
    }
  }

  const world: World = { blocks, light: new Uint8Array(W * D * H), spawn: findSpawn(blocks, heights), edits: new Map() }
  lightAll(world)
  return world
}

type Setter = (x: number, y: number, z: number, block: number) => void

function tree(set: Setter, x: number, y: number, z: number, random: Random, log: number) {
  const tall = 4 + random.int(3)
  for (let dy = tall - 2; dy <= tall + 1; dy++) {
    const r = dy >= tall ? 1 : 2
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === tall + 1 || random.next() < 0.5)) continue
        set(x + dx, y + dy, z + dz, LEAVES)
      }
    }
  }
  for (let dy = 0; dy < tall; dy++) set(x, y + dy, z, log)
}

function pine(set: Setter, x: number, y: number, z: number, random: Random) {
  const tall = 6 + random.int(3)
  for (let dy = 2; dy <= tall + 1; dy++) {
    const r = dy > tall - 1 ? 0 : (tall - dy) % 2 === 0 ? 2 : 1
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > r + 1) continue
        set(x + dx, y + dy, z + dz, PINE_LEAVES)
      }
    }
  }
  for (let dy = 0; dy < tall; dy++) set(x, y + dy, z, LOG)
}

function findSpawn(blocks: Uint8Array, heights: Int16Array) {
  // Out from the middle in a square spiral to the first grass above the sea with air over it.
  for (let r = 0; r < W / 2; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
        const x = W / 2 + dx
        const z = D / 2 + dz
        const h = heights[x + z * W]!
        const top = blocks[index(x, h, z)]
        if ((top === GRASS || top === SAND) && h > SEA && blocks[index(x, h + 1, z)] === AIR && blocks[index(x, h + 2, z)] === AIR) return { x: x + 0.5, y: h + 1, z: z + 0.5 }
      }
    }
  }
  return { x: W / 2 + 0.5, y: H - 4, z: D / 2 + 0.5 }
}

// ── Light ────────────────────────────────────────────────────────────────────

/** How much light a block lets through: all for air and plants, some for leaves and water, none for the rest. */
function passes(block: number): boolean {
  const shape = BLOCKS[block]!.shape
  return shape !== 'cube'
}
const dims = (block: number) => (block === WATER || block === LEAVES || block === PINE_LEAVES ? 2 : 1)

/** Lights the whole world from scratch: the sky down every column, torches round about, both spread through the open. */
export function lightAll(world: World) {
  relight(world, 0, 0, W - 1, D - 1)
}

/**
 * Lights the columns from [x0, z0] to [x1, z1] anew, taking what lies outside them as it is: after
 * a block is changed, the box 15 round it is enough.
 */
export function relight(world: World, x0: number, z0: number, x1: number, z1: number) {
  x0 = Math.max(0, x0)
  z0 = Math.max(0, z0)
  x1 = Math.min(W - 1, x1)
  z1 = Math.min(D - 1, z1)
  const { blocks, light } = world
  const sky: number[] = []
  const lamp: number[] = []
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      let open = 15
      for (let y = H - 1; y >= 0; y--) {
        const i = index(x, y, z)
        const block = blocks[i]!
        if (!passes(block)) open = 0
        else if (block !== AIR && BLOCKS[block]!.shape !== 'cross' && BLOCKS[block]!.shape !== 'torch') open = Math.max(0, open - dims(block) * 2)
        const glow = BLOCKS[block]!.light ?? 0
        light[i] = (open << 4) | glow
        if (open > 1) sky.push(i)
        if (glow > 1) lamp.push(i)
      }
    }
  }
  // Light from just outside the box flows in.
  const edge = (x: number, z: number) => {
    if (x < 0 || x >= W || z < 0 || z >= D) return
    for (let y = 0; y < H; y++) {
      const i = index(x, y, z)
      if (light[i]! >> 4 > 1) sky.push(i)
      if ((light[i]! & 15) > 1) lamp.push(i)
    }
  }
  for (let x = x0; x <= x1; x++) {
    edge(x, z0 - 1)
    edge(x, z1 + 1)
  }
  for (let z = z0; z <= z1; z++) {
    edge(x0 - 1, z)
    edge(x1 + 1, z)
  }
  spread(world, sky, 4, x0, z0, x1, z1)
  spread(world, lamp, 0, x0, z0, x1, z1)
}

const STEPS = [1, -1, W, -W, W * D, -W * D]

function spread(world: World, queue: number[], shift: number, x0: number, z0: number, x1: number, z1: number) {
  const { blocks, light } = world
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!
    const level = (light[i]! >> shift) & 15
    if (level <= 1) continue
    const x = i % W
    const z = Math.floor(i / W) % D
    const y = Math.floor(i / (W * D))
    for (let k = 0; k < 6; k++) {
      if ((k === 0 && x === W - 1) || (k === 1 && x === 0) || (k === 2 && z === D - 1) || (k === 3 && z === 0) || (k === 4 && y === H - 1) || (k === 5 && y === 0)) continue
      const j = i + STEPS[k]!
      const nx = j % W
      const nz = Math.floor(j / W) % D
      if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue
      const block = blocks[j]!
      if (!passes(block)) continue
      const next = level - dims(block)
      if (((light[j]! >> shift) & 15) >= next) continue
      light[j] = (light[j]! & ~(15 << shift)) | (next << shift)
      queue.push(j)
    }
  }
}

/** Sky light (0–15) and torch light (0–15) at a cell; full sky outside the world. */
export function lightAt(world: World, x: number, y: number, z: number): [number, number] {
  if (y >= H) return [15, 0]
  if (!inside(x, y, z)) return [y > SEA ? 15 : 8, 0]
  const value = world.light[index(x, y, z)]!
  return [value >> 4, value & 15]
}

/** Puts [block] at a cell and lights round it anew; false where it may not go. */
export function setBlock(world: World, x: number, y: number, z: number, block: number): boolean {
  if (!inside(x, y, z) || y === 0) return false
  const i = index(x, y, z)
  if (world.blocks[i] === block) return false
  world.blocks[i] = block
  world.edits.set(i, block)
  relight(world, x - 15, z - 15, x + 15, z + 15)
  return true
}

/** Plants and torches stand on something: they drop when what was under them goes. */
export const needsFloor = (block: number) => BLOCKS[block]!.shape === 'cross' || block === TORCH

// ── Moving and aiming ────────────────────────────────────────────────────────

export type Body = { x: number; y: number; z: number; vx: number; vy: number; vz: number; w: number; h: number; ground: boolean }

const solidAt = (world: World, x: number, y: number, z: number) => BLOCKS[blockAt(world, x, y, z)]!.solid

/** Whether a body's box at (x, y, z) overlaps a solid block. [y] is its feet. */
export function hits(world: World, x: number, y: number, z: number, w: number, h: number): boolean {
  const r = w / 2
  for (let by = Math.floor(y); by <= Math.floor(y + h - 0.001); by++) {
    for (let bz = Math.floor(z - r); bz <= Math.floor(z + r - 0.001); bz++) {
      for (let bx = Math.floor(x - r); bx <= Math.floor(x + r - 0.001); bx++) {
        if (solidAt(world, bx, by, bz)) return true
      }
    }
  }
  return false
}

/** Moves [body] by its speed over [dt], one axis at a time, stopping at blocks; [step] lets it climb half a block (and whole ones when it jumps). */
export function move(world: World, body: Body, dt: number) {
  body.ground = false
  const dy = body.vy * dt
  if (!hits(world, body.x, body.y + dy, body.z, body.w, body.h)) body.y += dy
  else {
    if (body.vy < 0) {
      body.ground = true
      body.y = Math.floor(body.y + dy) + 1
      if (hits(world, body.x, body.y, body.z, body.w, body.h)) body.y = Math.ceil(body.y + dy)
    }
    body.vy = 0
  }
  for (const axis of ['x', 'z'] as const) {
    const d = (axis === 'x' ? body.vx : body.vz) * dt
    if (!d) continue
    const nx = axis === 'x' ? body.x + d : body.x
    const nz = axis === 'z' ? body.z + d : body.z
    if (!hits(world, nx, body.y, nz, body.w, body.h)) {
      body.x = nx
      body.z = nz
    } else if (axis === 'x') body.vx = 0
    else body.vz = 0
  }
  // Never out of the world sideways, never below its floor.
  body.x = Math.max(0.4, Math.min(W - 0.4, body.x))
  body.z = Math.max(0.4, Math.min(D - 0.4, body.z))
  if (body.y < 1) {
    body.y = 1
    body.vy = 0
  }
}

/** Whether a body stands in water up to its middle. */
export const inWater = (world: World, body: Body) => blockAt(world, Math.floor(body.x), Math.floor(body.y + body.h * 0.4), Math.floor(body.z)) === WATER

export type Aim = { x: number; y: number; z: number; block: number; /** The cell before it: where a block put goes. */ px: number; py: number; pz: number; distance: number }

/** The first block (not air or water) along the ray from (ox, oy, oz) in direction (dx, dy, dz), within [reach]; voxel by voxel. */
export function aim(world: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach = 5): Aim | undefined {
  let x = Math.floor(ox)
  let y = Math.floor(oy)
  let z = Math.floor(oz)
  const sx = Math.sign(dx)
  const sy = Math.sign(dy)
  const sz = Math.sign(dz)
  const tx = dx ? Math.abs(1 / dx) : Infinity
  const ty = dy ? Math.abs(1 / dy) : Infinity
  const tz = dz ? Math.abs(1 / dz) : Infinity
  let nx = dx ? (sx > 0 ? x + 1 - ox : ox - x) * tx : Infinity
  let ny = dy ? (sy > 0 ? y + 1 - oy : oy - y) * ty : Infinity
  let nz = dz ? (sz > 0 ? z + 1 - oz : oz - z) * tz : Infinity
  let px = x
  let py = y
  let pz = z
  let distance = 0
  while (distance <= reach) {
    const block = blockAt(world, x, y, z)
    if (block !== AIR && block !== WATER && inside(x, y, z)) return { x, y, z, block, px, py, pz, distance }
    px = x
    py = y
    pz = z
    if (nx < ny && nx < nz) {
      x += sx
      distance = nx
      nx += tx
    } else if (ny < nz) {
      y += sy
      distance = ny
      ny += ty
    } else {
      z += sz
      distance = nz
      nz += tz
    }
  }
  return undefined
}

/** The highest block one could stand on in a column, or 0. */
export function groundAt(world: World, x: number, z: number): number {
  for (let y = H - 1; y > 0; y--) if (BLOCKS[blockAt(world, x, y, z)]!.solid || blockAt(world, x, y, z) === WATER) return y
  return 0
}
