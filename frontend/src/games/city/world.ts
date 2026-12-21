import { Random } from '../random'

/**
 * Getaway City's map: a square grid of blocks with roads between them, dealt from the seed. Units
 * are metres, more or less; x runs east, z south. Roads have two lanes, traffic keeps right.
 */
export const BLOCKS = 9
export const ROAD = 12
export const BLOCK = 32
export const PITCH = BLOCK + ROAD
export const SIDEWALK = 3
/** How far a lane's middle is from its road's middle. */
export const LANE = 3
export const SIZE = BLOCKS * PITCH + ROAD

export type Vec = { x: number; z: number }
export type Rect = { x0: number; z0: number; x1: number; z1: number }
/** A gang's turf, or downtown, which belongs to nobody. */
export type Turf = 0 | 1 | 2
export const DOWNTOWN: Turf = 2

export type Building = Rect & { h: number; color: string; kind: 'house' | 'tree' | 'hospital' | 'police' | 'garage' | 'spray' }
export type Block = { i: number; j: number; rect: Rect; turf: Turf; park: boolean; buildings: Building[] }

export type World = {
  blocks: Block[]
  hospital: Vec
  station: Vec
  spray: Vec
  /** Where each of the three hands out jobs (the two gangs, then the fixer). */
  givers: [Vec, Vec, Vec]
  /** Where each of the three wants cars and packages brought. */
  garages: [Vec, Vec, Vec]
}

/** Which turf a column of blocks lies in: the west belongs to the first gang, the east to the second. */
export function turfOfColumn(i: number): Turf {
  return i < 3 ? 0 : i >= BLOCKS - 3 ? 1 : DOWNTOWN
}

export function turfAt(x: number, _z?: number): Turf {
  return turfOfColumn(Math.max(0, Math.min(BLOCKS - 1, Math.floor((x - ROAD) / PITCH))))
}

export function blockRect(i: number, j: number): Rect {
  const x0 = i * PITCH + ROAD
  const z0 = j * PITCH + ROAD
  return { x0, z0, x1: x0 + BLOCK, z1: z0 + BLOCK }
}

/** The middle of the crossing (i, j), 0 to [BLOCKS] each. */
export function node(i: number, j: number): Vec {
  return { x: i * PITCH + ROAD / 2, z: j * PITCH + ROAD / 2 }
}

export function nearestNode(x: number, z: number): [number, number] {
  const clamp = (v: number) => Math.max(0, Math.min(BLOCKS, Math.round(v)))
  return [clamp((x - ROAD / 2) / PITCH), clamp((z - ROAD / 2) / PITCH)]
}

/** Whether a point is on a road (not on a block). */
export function onRoad(x: number, z: number): boolean {
  const mx = ((x % PITCH) + PITCH) % PITCH
  const mz = ((z % PITCH) + PITCH) % PITCH
  return mx < ROAD || mz < ROAD
}

const PALETTES: Record<Turf, string[]> = {
  0: ['#a0522d', '#b5653a', '#8c3b2a', '#c2794a', '#7a4a3a', '#9e6b4f'],
  1: ['#5b4a7a', '#6e5a91', '#4a4560', '#7f6aa3', '#5d5470', '#8a7fa8'],
  2: ['#5f7f9a', '#6c8aa3', '#4e6b85', '#8aa0b3', '#3f5f7a', '#7895ab', '#9aa7b0'],
}

export function makeWorld(seed: string): World {
  const random = new Random(seed, 'city|world')
  const blocks: Block[] = []
  // The special places, each in a block of its own; the rest is houses and some parks.
  const all: [number, number][] = []
  for (let j = 0; j < BLOCKS; j++) for (let i = 0; i < BLOCKS; i++) all.push([i, j])
  const inTurf = (turf: Turf) => random.shuffle(all.filter(([i, j]) => turfOfColumn(i) === turf && j > 0 && j < BLOCKS - 1))
  const taken = new Set<string>()
  const take = (choices: [number, number][]) => {
    const found = choices.find(([i, j]) => !taken.has(`${i},${j}`))!
    taken.add(`${found[0]},${found[1]}`)
    return found
  }
  const rust = inTurf(0)
  const velvet = inTurf(1)
  const downtown = inTurf(DOWNTOWN)
  const special = {
    giver0: take(rust), garage0: take(rust),
    giver1: take(velvet), garage1: take(velvet),
    giver2: take(downtown), garage2: take(downtown),
    hospital: take(downtown), police: take(downtown), spray: take(random.shuffle([...rust.slice(2), ...velvet.slice(2)])),
  }
  const kindAt = new Map<string, keyof typeof special>()
  for (const [name, [i, j]] of Object.entries(special) as [keyof typeof special, [number, number]][]) kindAt.set(`${i},${j}`, name)

  /** In front of a block: on its sidewalk, the middle of its south side. */
  const front = ([i, j]: [number, number]): Vec => ({ x: blockRect(i, j).x0 + BLOCK / 2, z: blockRect(i, j).z1 - SIDEWALK / 2 })

  for (const [i, j] of all) {
    const rect = blockRect(i, j)
    const turf = turfOfColumn(i)
    const kind = kindAt.get(`${i},${j}`)
    const park = !kind && random.next() < 0.1
    const buildings: Building[] = []
    const inner: Rect = { x0: rect.x0 + SIDEWALK, z0: rect.z0 + SIDEWALK, x1: rect.x1 - SIDEWALK, z1: rect.z1 - SIDEWALK }
    if (park) {
      for (let k = random.between(5, 9); k > 0; k--) {
        const x = inner.x0 + 2 + random.next() * (inner.x1 - inner.x0 - 4)
        const z = inner.z0 + 2 + random.next() * (inner.z1 - inner.z0 - 4)
        buildings.push({ x0: x - 0.5, z0: z - 0.5, x1: x + 0.5, z1: z + 0.5, h: 4 + random.next() * 3, color: random.pick(['#2f8f46', '#3a9e52', '#277a3c']), kind: 'tree' })
      }
    } else if (kind === 'hospital' || kind === 'police' || kind === 'spray' || kind?.startsWith('garage')) {
      // One wide building, set back so the place in front of it has room.
      const own = kind === 'hospital' ? 'hospital' : kind === 'police' ? 'police' : kind === 'spray' ? 'spray' : 'garage'
      const colors = { hospital: '#e8e4dc', police: '#3d5a99', spray: '#2bb3a8', garage: '#6b6b6b' }
      buildings.push({ x0: inner.x0 + 2, z0: inner.z0 + 1, x1: inner.x1 - 2, z1: inner.z1 - 6, h: own === 'hospital' ? 14 : 7, color: colors[own], kind: own })
    } else {
      // The block cut into lots, each with a house.
      const lots: Rect[] = [inner]
      for (let cut = random.between(1, 3); cut > 0; cut--) {
        const lot = lots.shift()!
        const wide = lot.x1 - lot.x0 >= lot.z1 - lot.z0
        const at = 0.35 + random.next() * 0.3
        if (wide) {
          const x = lot.x0 + (lot.x1 - lot.x0) * at
          lots.push({ ...lot, x1: x }, { ...lot, x0: x })
        } else {
          const z = lot.z0 + (lot.z1 - lot.z0) * at
          lots.push({ ...lot, z1: z }, { ...lot, z0: z })
        }
      }
      const tall = turf === DOWNTOWN ? 1 : 0
      const middle = 1 - (Math.abs(i - (BLOCKS - 1) / 2) + Math.abs(j - (BLOCKS - 1) / 2)) / BLOCKS
      for (const lot of lots) {
        // Low enough that the camera above always sees over them.
        const h = tall ? 9 + random.next() * 14 * middle + random.next() * 6 : 4 + random.next() * 9
        buildings.push({ x0: lot.x0 + 0.8, z0: lot.z0 + 0.8, x1: lot.x1 - 0.8, z1: lot.z1 - 0.8, h, color: random.pick(PALETTES[turf]), kind: 'house' })
      }
    }
    blocks.push({ i, j, rect, turf, park, buildings })
  }
  return {
    blocks,
    hospital: front(special.hospital),
    station: front(special.police),
    spray: front(special.spray),
    givers: [front(special.giver0), front(special.giver1), front(special.giver2)],
    garages: [front(special.garage0), front(special.garage1), front(special.garage2)],
  }
}

export function blockAt(world: World, i: number, j: number): Block | undefined {
  if (i < 0 || j < 0 || i >= BLOCKS || j >= BLOCKS) return undefined
  return world.blocks[j * BLOCKS + i]
}

/** The block a point lies on or next to. */
export function blockIndex(x: number, z: number): [number, number] {
  return [Math.floor((x - ROAD) / PITCH), Math.floor((z - ROAD) / PITCH)]
}

export type Push = { x: number; z: number; nx: number; nz: number; hit: boolean }

/**
 * A circle of radius [r] at (x, z) pushed out of every building and the city's edge it overlaps:
 * where it ends up, and the direction it was pushed in (the wall's normal) if it was.
 */
export function collide(world: World, x: number, z: number, r: number): Push {
  let nx = 0
  let nz = 0
  let hit = false
  const [bi, bj] = blockIndex(x, z)
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const block = blockAt(world, bi + di, bj + dj)
      if (!block) continue
      const { rect } = block
      if (x + r < rect.x0 || x - r > rect.x1 || z + r < rect.z0 || z - r > rect.z1) continue
      for (const b of block.buildings) {
        const cx = Math.max(b.x0, Math.min(b.x1, x))
        const cz = Math.max(b.z0, Math.min(b.z1, z))
        const dx = x - cx
        const dz = z - cz
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        hit = true
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2)
          x = cx + (dx / d) * r
          z = cz + (dz / d) * r
          nx += dx / d
          nz += dz / d
        } else {
          // The middle inside: out by the nearest side.
          const sides = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z]
          const least = Math.min(...sides)
          const side = sides.indexOf(least)
          if (side === 0) { x = b.x0 - r; nx -= 1 } else if (side === 1) { x = b.x1 + r; nx += 1 } else if (side === 2) { z = b.z0 - r; nz -= 1 } else { z = b.z1 + r; nz += 1 }
        }
      }
    }
  }
  if (x < r) { x = r; nx += 1; hit = true }
  if (z < r) { z = r; nz += 1; hit = true }
  if (x > SIZE - r) { x = SIZE - r; nx -= 1; hit = true }
  if (z > SIZE - r) { z = SIZE - r; nz -= 1; hit = true }
  const length = Math.hypot(nx, nz) || 1
  return { x, z, nx: nx / length, nz: nz / length, hit }
}

/** Whether a straight line from a to b runs clear of buildings (sampled every couple of metres). */
export function clearLine(world: World, a: Vec, b: Vec): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2)
  for (let s = 1; s < steps; s++) {
    const x = a.x + ((b.x - a.x) * s) / steps
    const z = a.z + ((b.z - a.z) * s) / steps
    if (onRoad(x, z)) continue
    const [i, j] = blockIndex(x, z)
    const block = blockAt(world, i, j)
    if (block?.buildings.some(bd => bd.kind !== 'tree' && x > bd.x0 && x < bd.x1 && z > bd.z0 && z < bd.z1)) return false
  }
  return true
}

/** A free point on a road lane near [near], at least [min] and at most [max] away; heading along the lane. */
export function lanePoint(random: Random, near: Vec, min: number, max: number): { x: number; z: number; a: number; from: [number, number]; to: [number, number] } {
  for (let attempt = 0; attempt < 40; attempt++) {
    const i = random.int(BLOCKS + 1)
    const j = random.int(BLOCKS + 1)
    const dirs = DIRECTIONS.filter(([di, dj]) => i + di >= 0 && i + di <= BLOCKS && j + dj >= 0 && j + dj <= BLOCKS)
    const [di, dj] = random.pick(dirs)
    const from = node(i, j)
    const t = 10 + random.next() * (PITCH - 20)
    const x = from.x + di * t - dj * LANE
    const z = from.z + dj * t + di * LANE
    const d = Math.hypot(x - near.x, z - near.z)
    if (d >= min && d <= max) return { x, z, a: Math.atan2(dj, di), from: [i, j], to: [i + di, j + dj] }
  }
  const [i, j] = nearestNode(near.x, near.z)
  const at = node(i, j)
  return { x: at.x, z: at.z + LANE, a: 0, from: [i, j], to: [Math.min(BLOCKS, i + 1), j] }
}

export const DIRECTIONS: readonly [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]]

/** A spot on some block's sidewalk, at least [min] and at most [max] from [near], in [turf] if given. */
export function sidewalkPoint(world: World, random: Random, near: Vec, min: number, max: number, turf?: Turf): Vec {
  let best: Vec | undefined
  for (let attempt = 0; attempt < 60; attempt++) {
    const block = random.pick(world.blocks)
    if (turf !== undefined && block.turf !== turf) continue
    const { rect } = block
    const side = random.int(4)
    const t = 2 + random.next() * (BLOCK - 4)
    const edge = SIDEWALK / 2
    const point = side === 0 ? { x: rect.x0 + t, z: rect.z0 + edge } : side === 1 ? { x: rect.x1 - edge, z: rect.z0 + t } : side === 2 ? { x: rect.x0 + t, z: rect.z1 - edge } : { x: rect.x0 + edge, z: rect.z0 + t }
    const d = Math.hypot(point.x - near.x, point.z - near.z)
    if (d >= min && d <= max) return point
    best ??= point
  }
  return best ?? { x: SIZE / 2, z: SIZE / 2 }
}
