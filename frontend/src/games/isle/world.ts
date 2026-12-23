import { Random } from '../random'

/**
 * Last Isle's island: hills dealt from the seed, sea all round, villages of little houses with
 * chests inside, woods and rocks to gather wood and stone from. It knows the ground's height, what
 * stands in the way, and whether a line of sight is clear; it draws nothing.
 */

export const SIZE = 560
export const HALF = SIZE / 2
/** The heightmap's cell, in metres. */
export const CELL = 2
const N = SIZE / CELL + 1

export type Box = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; /** What it is, for drawing and for what a shot or a pick does to it. */ kind: 'wall' | 'floor' | 'trunk' | 'rock' | 'piece' | 'crate'; id: number }

export type House = { x: number; z: number; w: number; d: number; y: number; /** The side of its door: 0 +x, 1 +z, 2 −x, 3 −z. */ door: number; roof: string; wall: string; id: number }

export type Tree = { x: number; z: number; y: number; r: number; tall: number; hp: number; id: number; kind: 'leafy' | 'pine' }
export type Rock = { x: number; z: number; y: number; r: number; hp: number; id: number }

export type Spot = { x: number; z: number; name: number }

export type World = {
  heights: Float32Array
  houses: House[]
  trees: Tree[]
  rocks: Rock[]
  /** Where chests stand, inside houses and out. */
  chests: { x: number; y: number; z: number; id: number }[]
  /** Where weapons lie about when the game starts. */
  floorLoot: { x: number; y: number; z: number }[]
  spots: Spot[]
  /** Dirt roads joining the villages, end to end. */
  roads: [number, number, number, number][]
  /** Everything one bumps into, and the hash that finds it near a point. */
  boxes: Map<number, Box>
  grid: Map<number, Set<number>>
  nextId: number
}

// ── Noise ────────────────────────────────────────────────────────────────────

function valueNoise(random: Random) {
  const grid = Float32Array.from({ length: 128 * 128 }, () => random.next())
  const at = (x: number, z: number) => grid[(x & 127) + (z & 127) * 128]!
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

const ROOFS = ['#b5482f', '#3f6fa8', '#5d8a3a', '#8a5a9e', '#c98a2a', '#4a4a52']
const WALLS = ['#e9dcc2', '#d8c7a5', '#c9d3d8', '#efe6d0', '#d9b99a', '#bfc9b0']

export function makeWorld(seed: string): World {
  const random = new Random(seed, 'isle:world')
  const big = valueNoise(random)
  const small = valueNoise(random)
  const ridges = valueNoise(random)
  const heights = new Float32Array(N * N)
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = i * CELL - HALF
      const z = j * CELL - HALF
      const r = Math.hypot(x, z) / HALF
      // Wobbly coast.
      const coast = 0.8 + (big(x / 60 + 9, z / 60 + 9) - 0.5) * 0.3 + (small(x / 25 + 3, z / 25 + 3) - 0.5) * 0.06
      const land = 1 - smooth(coast - 0.15, coast + 0.05, r)
      const hills = big(x / 90, z / 90) * 16 + small(x / 26, z / 26) * 5 + small(x / 9 + 40, z / 9 + 40) * 0.8
      // A range of mountains where one broad noise is high: sharp ridges, snow on top.
      const range = smooth(0.55, 0.82, ridges(x / 130 + 17, z / 130 + 17)) * smooth(0.9, 0.5, r)
      const ridge = 1 - Math.abs(2 * ridges(x / 38, z / 38) - 1)
      heights[i + j * N] = -3 + land * (5 + hills + range * (6 + ridge * ridge * 26))
    }
  }
  const world: World = { heights, houses: [], trees: [], rocks: [], chests: [], floorLoot: [], spots: [], roads: [], boxes: new Map(), grid: new Map(), nextId: 1 }

  // Villages: spread out over the land, each a ring of houses round a square.
  const spots: Spot[] = []
  for (let tries = 0; tries < 800 && spots.length < 13; tries++) {
    const angle = random.next() * Math.PI * 2
    const r = random.next() * 0.66 * HALF
    const x = Math.cos(angle) * r
    const z = Math.sin(angle) * r
    const y = heightAt(world, x, z)
    if (y < 2 || y > 20) continue
    if (spots.some(spot => Math.hypot(spot.x - x, spot.z - z) < 80)) continue
    spots.push({ x, z, name: spots.length })
  }
  world.spots = spots
  // Roads: each village joined to the nearest one already joined.
  for (let k = 1; k < spots.length; k++) {
    let best = 0
    for (let o = 1; o < k; o++) if (Math.hypot(spots[o]!.x - spots[k]!.x, spots[o]!.z - spots[k]!.z) < Math.hypot(spots[best]!.x - spots[k]!.x, spots[best]!.z - spots[k]!.z)) best = o
    world.roads.push([spots[best]!.x, spots[best]!.z, spots[k]!.x, spots[k]!.z])
  }
  for (const spot of spots) {
    const count = 4 + random.int(4)
    for (let k = 0; k < count; k++) {
      const angle = (k / count) * Math.PI * 2 + random.next() * 0.4
      const r = 13 + random.next() * 7
      house(world, random, spot.x + Math.cos(angle) * r, spot.z + Math.sin(angle) * r, angle + Math.PI)
    }
  }
  // Lone houses and huts about the land.
  for (let tries = 0; tries < 300 && world.houses.length < spots.length * 6 + 18; tries++) {
    const x = (random.next() - 0.5) * SIZE * 0.8
    const z = (random.next() - 0.5) * SIZE * 0.8
    if (heightAt(world, x, z) < 2) continue
    house(world, random, x, z, random.next() * Math.PI * 2)
  }

  // Woods where one noise is high; rocks on the hills.
  const wood = valueNoise(random)
  for (let tries = 0; tries < 16000 && world.trees.length < 1300; tries++) {
    const x = (random.next() - 0.5) * SIZE
    const z = (random.next() - 0.5) * SIZE
    const y = heightAt(world, x, z)
    if (y < 1.5) continue
    if (y > 30) continue
    if (wood(x / 40, z / 40) < 0.5 && random.next() < 0.88) continue
    if (blocked(world, x, z, 3)) continue
    const tree: Tree = { x, z, y, r: 2 + random.next() * 1.5, tall: 6 + random.next() * 4, hp: 150, id: world.nextId++, kind: y > 16 || random.next() < 0.3 ? 'pine' : 'leafy' }
    world.trees.push(tree)
    addBox(world, { x0: x - 0.45, y0: y - 1, z0: z - 0.45, x1: x + 0.45, y1: y + tree.tall, z1: z + 0.45, kind: 'trunk', id: tree.id })
  }
  for (let tries = 0; tries < 9000 && world.rocks.length < 280; tries++) {
    const x = (random.next() - 0.5) * SIZE
    const z = (random.next() - 0.5) * SIZE
    const y = heightAt(world, x, z)
    if (y < 1) continue
    if (y < 8 && random.next() < 0.7) continue
    if (blocked(world, x, z, 3)) continue
    const rock: Rock = { x, z, y, r: 1 + random.next() * 1.4, hp: 200, id: world.nextId++ }
    world.rocks.push(rock)
    addBox(world, { x0: x - rock.r * 0.8, y0: y - 1, z0: z - rock.r * 0.8, x1: x + rock.r * 0.8, y1: y + rock.r * 1.1, z1: z + rock.r * 0.8, kind: 'rock', id: rock.id })
  }
  // Chests out in the open too, and weapons on the ground in the villages.
  for (let tries = 0; tries < 500 && world.chests.length < world.houses.length + 34; tries++) {
    const x = (random.next() - 0.5) * SIZE * 0.85
    const z = (random.next() - 0.5) * SIZE * 0.85
    const y = heightAt(world, x, z)
    if (y < 1.5 || blocked(world, x, z, 1.5)) continue
    world.chests.push({ x, y, z, id: world.nextId++ })
  }
  for (const spot of spots) {
    for (let k = 0; k < 4; k++) {
      const x = spot.x + (random.next() - 0.5) * 16
      const z = spot.z + (random.next() - 0.5) * 16
      if (!blocked(world, x, z, 0.8)) world.floorLoot.push({ x, y: heightAt(world, x, z), z })
    }
  }
  return world
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** A house: four walls with a door, a floor, a roof, a chest inside. The ground under it is made flat. */
function house(world: World, random: Random, x: number, z: number, facing: number) {
  const w = 8 + random.int(2) * 2
  const d = 8
  if (Math.abs(x) > HALF - 20 || Math.abs(z) > HALF - 20) return
  if (world.houses.some(h => Math.abs(h.x - x) < (h.w + w) / 2 + 3 && Math.abs(h.z - z) < (h.d + d) / 2 + 3)) return
  // Flat ground: the highest corner, levelled round the house.
  let y = -Infinity
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) y = Math.max(y, heightAt(world, x + (cx * w) / 2, z + (cz * d) / 2))
  if (y < 2 || y > 26) return
  if (Math.abs(heightAt(world, x, z) - y) > 4) return
  level(world, x, z, w / 2 + 2, d / 2 + 2, y)
  // Doors face the way told, at a right angle.
  const door = ((Math.round(facing / (Math.PI / 2)) % 4) + 4) % 4
  const h: House = { x, z, w, d, y, door, roof: random.pick(ROOFS), wall: random.pick(WALLS), id: world.nextId++ }
  world.houses.push(h)
  const t = 0.3
  const H = 3.4
  const wall = (x0: number, z0: number, x1: number, z1: number) => addBox(world, { x0, y0: y - 0.5, z0, x1, y1: y + H, z1, kind: 'wall', id: h.id })
  const gap = 0.9
  const sides: [number, number, number, number, boolean][] = [
    [x + w / 2 - t, z - d / 2, x + w / 2, z + d / 2, false],
    [x - w / 2, z + d / 2 - t, x + w / 2, z + d / 2, true],
    [x - w / 2, z - d / 2, x - w / 2 + t, z + d / 2, false],
    [x - w / 2, z - d / 2, x + w / 2, z - d / 2 + t, true],
  ]
  sides.forEach(([x0, z0, x1, z1, alongX], side) => {
    if (side !== door) return wall(x0, z0, x1, z1)
    // A doorway in the middle; above it the wall goes on.
    if (alongX) {
      wall(x0, z0, x - gap, z1)
      wall(x + gap, z0, x1, z1)
      addBox(world, { x0: x - gap, y0: y + 2.3, z0, x1: x + gap, y1: y + H, z1, kind: 'wall', id: h.id })
    } else {
      wall(x0, z0, x1, z - gap)
      wall(x0, z + gap, x1, z1)
      addBox(world, { x0, y0: y + 2.3, z0: z - gap, x1, y1: y + H, z1: z + gap, kind: 'wall', id: h.id })
    }
  })
  // The roof one stands on: a flat slab over the walls.
  addBox(world, { x0: x - w / 2, y0: y + H, z0: z - d / 2, x1: x + w / 2, y1: y + H + 0.3, z1: z + d / 2, kind: 'floor', id: h.id })
  // A chest in a back corner, away from the door.
  const back = (door + 2) % 4
  const cx = back === 0 ? x + w / 2 - 1.2 : back === 2 ? x - w / 2 + 1.2 : x + w / 4
  const cz = back === 1 ? z + d / 2 - 1.2 : back === 3 ? z - d / 2 + 1.2 : z + d / 4
  world.chests.push({ x: cx, y, z: cz, id: world.nextId++ })
}

function level(world: World, x: number, z: number, rx: number, rz: number, y: number) {
  const i0 = Math.max(0, Math.floor((x - rx - 9 + HALF) / CELL))
  const i1 = Math.min(N - 1, Math.ceil((x + rx + 9 + HALF) / CELL))
  const j0 = Math.max(0, Math.floor((z - rz - 9 + HALF) / CELL))
  const j1 = Math.min(N - 1, Math.ceil((z + rz + 9 + HALF) / CELL))
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = i * CELL - HALF
      const pz = j * CELL - HALF
      const dx = Math.max(0, Math.abs(px - x) - rx)
      const dz = Math.max(0, Math.abs(pz - z) - rz)
      const out = Math.hypot(dx, dz)
      if (out > 8) continue
      const k = i + j * N
      const t = smooth(0, 8, out)
      world.heights[k] = y * (1 - t) + world.heights[k]! * t
    }
  }
}

function blocked(world: World, x: number, z: number, r: number) {
  for (const box of near(world, x, z, r + 1)) if (x + r > box.x0 && x - r < box.x1 && z + r > box.z0 && z - r < box.z1) return true
  return world.houses.some(h => Math.abs(h.x - x) < h.w / 2 + r + 1 && Math.abs(h.z - z) < h.d / 2 + r + 1)
}

/** The ground's height at (x, z): the heightmap's, smoothly between its points. */
export function heightAt(world: World, x: number, z: number): number {
  const fx = Math.max(0, Math.min(N - 1.001, (x + HALF) / CELL))
  const fz = Math.max(0, Math.min(N - 1.001, (z + HALF) / CELL))
  const i = Math.floor(fx)
  const j = Math.floor(fz)
  const u = fx - i
  const v = fz - j
  const h = world.heights
  const a = h[i + j * N]! + (h[i + 1 + j * N]! - h[i + j * N]!) * u
  const b = h[i + (j + 1) * N]! + (h[i + 1 + (j + 1) * N]! - h[i + (j + 1) * N]!) * u
  return a + (b - a) * v
}
export const GRID_N = N

// ── What stands in the way ───────────────────────────────────────────────────

const BUCKET = 8
const bucketKey = (bx: number, bz: number) => (bx + 100) * 1000 + bz + 100

export function addBox(world: World, box: Omit<Box, 'id'> & { id?: number }): Box {
  const full = { ...box, id: box.id ?? world.nextId++ } as Box
  const key = world.nextId++
  world.boxes.set(key, full)
  for (let bz = Math.floor(full.z0 / BUCKET); bz <= Math.floor(full.z1 / BUCKET); bz++) {
    for (let bx = Math.floor(full.x0 / BUCKET); bx <= Math.floor(full.x1 / BUCKET); bx++) {
      const k = bucketKey(bx, bz)
      let set = world.grid.get(k)
      if (!set) world.grid.set(k, (set = new Set()))
      set.add(key)
    }
  }
  ;(full as Box & { key: number }).key = key
  return full
}

export function removeBox(world: World, box: Box) {
  const key = (box as Box & { key: number }).key
  world.boxes.delete(key)
  for (let bz = Math.floor(box.z0 / BUCKET); bz <= Math.floor(box.z1 / BUCKET); bz++) {
    for (let bx = Math.floor(box.x0 / BUCKET); bx <= Math.floor(box.x1 / BUCKET); bx++) world.grid.get(bucketKey(bx, bz))?.delete(key)
  }
}

/** Every box within [r] of (x, z), roughly (by bucket). */
export function near(world: World, x: number, z: number, r: number): Box[] {
  const found = new Set<number>()
  for (let bz = Math.floor((z - r) / BUCKET); bz <= Math.floor((z + r) / BUCKET); bz++) {
    for (let bx = Math.floor((x - r) / BUCKET); bx <= Math.floor((x + r) / BUCKET); bx++) {
      const set = world.grid.get(bucketKey(bx, bz))
      if (set) for (const key of set) found.add(key)
    }
  }
  return [...found].map(key => world.boxes.get(key)!).filter(Boolean)
}

/** A ramp: rising 3 m over a 4 m cell toward [dir] (0 +x, 1 +z, 2 −x, 3 −z) from its bottom at [y]. */
export type Ramp = { x0: number; z0: number; y: number; dir: number; id: number }
export const PIECE = 4
export const STOREY = 3

export function rampHeight(ramp: Ramp, x: number, z: number): number | undefined {
  if (x < ramp.x0 || x > ramp.x0 + PIECE || z < ramp.z0 || z > ramp.z0 + PIECE) return undefined
  const u = ramp.dir === 0 ? (x - ramp.x0) / PIECE : ramp.dir === 2 ? (ramp.x0 + PIECE - x) / PIECE : ramp.dir === 1 ? (z - ramp.z0) / PIECE : (ramp.z0 + PIECE - z) / PIECE
  return ramp.y + u * STOREY
}

/**
 * Where one standing at (x, z) with feet near [y] stands: the highest ground, floor, box top or
 * ramp under them that is no more than [step] above their feet.
 */
export function floorAt(world: World, ramps: Iterable<Ramp>, x: number, y: number, z: number, r: number, step = 0.6): number {
  let best = heightAt(world, x, z)
  for (const box of near(world, x, z, r + 1)) {
    if (x + r * 0.7 <= box.x0 || x - r * 0.7 >= box.x1 || z + r * 0.7 <= box.z0 || z - r * 0.7 >= box.z1) continue
    if (box.y1 <= y + step && box.y1 > best) best = box.y1
  }
  for (const ramp of ramps) {
    const h = rampHeight(ramp, x, z)
    if (h !== undefined && h <= y + step + 0.4 && h > best) best = h
  }
  return best
}

/** Whether a body of radius [r] from [y] to [y + h] at (x, z) runs into a box (one it could step onto does not count). */
export function bumps(world: World, x: number, y: number, z: number, r: number, h: number, step = 0.6): Box | undefined {
  for (const box of near(world, x, z, r + 1)) {
    if (x + r <= box.x0 || x - r >= box.x1 || z + r <= box.z0 || z - r >= box.z1) continue
    if (box.y1 <= y + step || box.y0 >= y + h) continue
    return box
  }
  return undefined
}

/**
 * The first thing the ray from (ox, oy, oz) along unit (dx, dy, dz) hits within [far]: a box, or
 * the ground; its distance.
 */
export function cast(world: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, passInside = false): { distance: number; box?: Box } {
  let best = far
  let hit: Box | undefined
  // Boxes, bucket by bucket along the ray.
  const seen = new Set<Box>()
  const steps = Math.ceil(far / (BUCKET / 2))
  for (let s = 0; s <= steps; s++) {
    const t = Math.min(far, s * (BUCKET / 2))
    if (t > best) break
    for (const box of near(world, ox + dx * t, oz + dz * t, BUCKET / 2)) {
      if (seen.has(box)) continue
      seen.add(box)
      const d = slab(box, ox, oy, oz, dx, dy, dz)
      // For the camera, a box the ray starts inside (one stands in a rock) does not stop it.
      if (d !== undefined && d < best && !(passInside && d === 0)) {
        best = d
        hit = box
      }
    }
  }
  // The ground, in steps of a metre, then finer.
  for (let t = 0.5; t < best; t += 1) {
    if (oy + dy * t < heightAt(world, ox + dx * t, oz + dz * t)) {
      let lo = t - 1
      let hi = t
      for (let k = 0; k < 6; k++) {
        const mid = (lo + hi) / 2
        if (oy + dy * mid < heightAt(world, ox + dx * mid, oz + dz * mid)) hi = mid
        else lo = mid
      }
      return { distance: Math.max(0, lo) }
    }
  }
  return { distance: best, box: hit }
}

/** Where a ray enters an upright box, if it does. */
export function slab(box: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number | undefined {
  let near = 0
  let far = Infinity
  for (const [o, d, lo, hi] of [[ox, dx, box.x0, box.x1], [oy, dy, box.y0, box.y1], [oz, dz, box.z0, box.z1]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return undefined
      continue
    }
    let a = (lo - o) / d
    let b = (hi - o) / d
    if (a > b) [a, b] = [b, a]
    near = Math.max(near, a)
    far = Math.min(far, b)
    if (near > far) return undefined
  }
  return near
}
