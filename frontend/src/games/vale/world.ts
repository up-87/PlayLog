/**
 * The two places of Ember Vale, as grids of tiles four metres across, each with a height: the vale
 * (the village of Emberford, the meadow and its hills, the river, the Highlands with the old quarry,
 * Watch Hill with its ruin, the grove with the great tree) and the Rootdeep Hollow beneath that
 * tree, a dungeon of rooms. Both are built here in code from rooms and features, so walls and doors
 * always meet. A tile is one letter:
 *
 *   .  ground          ,  tall grass (cut it)    =  path           ~  water
 *   #  tree / wall     r  rock                   f  fence          H  house
 *   S  counter         b  bridge                 T  the great tree E  the way into the Hollow
 *   <  the way out     t  torch                  p  pot            B  push block
 *   P  pressure plate  c  chest                  k  locked door    K  the big door
 *   2, 3  shutters (2 opened by the plate, 3 by the eye)            x  eye switch (in a wall)
 *   u  bush (cut it)   v  crops                  O  boulder (bomb it)  w  cracked rock (bomb it)
 *   R  rock wall       n  sign                   l  well           o  pit
 *
 * Every tile has a level, the height of its ground in metres. Where two levels meet, the lower tile
 * rises to the higher at its edge: a step of up to 1.3 m can be jumped, a higher one is a cliff.
 * People, foes, chests, signs and heart pieces are listed apart, by tile.
 */

export const TILE = 4
/** The ground is a mesh of corners this far apart: at every tile's corners, edges and middle. */
export const CELL = TILE / 2
/** Water stands this high over the bed of its tile. */
export const WATER_DEPTH = 1.5

export type AreaId = 'vale' | 'hollow'

export type Spot = { x: number; y: number }
export type Who = 'elder' | 'merchant' | 'kid' | 'fisher' | 'miner'
export type Person = Spot & { who: Who; face: number }
export type FoeKind = 'blob' | 'shell' | 'bat' | 'thorn' | 'mother' | 'boar'
export type FoeSpot = Spot & { kind: FoeKind }
export type Holds = 'key' | 'slingshot' | 'bigKey' | 'embers' | 'heart' | 'bombs' | 'boomerang' | 'piece'
export type ChestSpot = Spot & { id: string; holds: Holds }
export type Sign = Spot & { key: string }
/** A heart piece lying out in the open. */
export type Piece = Spot & { id: string }

export type Area = {
  id: AreaId
  w: number
  h: number
  rows: string[][]
  /** The ground's height on each tile, in metres. */
  level: number[][]
  /** The ground's corners, (2w + 1) × (2h + 1), CELL apart: only the vale's ground is a smooth mesh. */
  corners?: Float32Array
  people: Person[]
  foes: FoeSpot[]
  chests: ChestSpot[]
  signs: Sign[]
  pieces: Piece[]
  /** Where one arrives coming in from the other place, and which way one faces. */
  arrive: Spot & { face: number }
  /** For the dungeon: its rooms, to light and to fight in. */
  rooms: { x0: number; y0: number; x1: number; y1: number; name: string }[]
}

function grid<T>(w: number, h: number, fill: T): T[][] {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => fill))
}

function rect<T>(rows: T[][], x0: number, y0: number, x1: number, y1: number, value: T) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (rows[y]?.[x] !== undefined) rows[y]![x] = value
}

function set<T>(rows: T[][], x: number, y: number, value: T) {
  if (rows[y]?.[x] !== undefined) rows[y]![x] = value
}

export const hash = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return v - Math.floor(v)
}

/** Gentle rolling of the ground, about ±1.6 m, never steeper than about a quarter. */
export const roll = (x: number, z: number) => Math.sin(x * 0.09 + 1.3) * Math.cos(z * 0.07 + 0.4) * 0.9 + Math.sin(x * 0.21 + z * 0.13) * 0.4 + Math.sin(z * 0.17 - x * 0.05) * 0.35

/** A slight swell everywhere, about ±0.6 m, never steeper than about one in ten. */
const slight = (x: number, z: number) => Math.sin(x * 0.045 + 0.7) * Math.cos(z * 0.052 - 1.1) * 0.38 + Math.sin((x + z) * 0.09 + 2.1) * 0.16 + Math.sin(x * 0.19 - z * 0.15 + 0.4) * 0.07

/** Tiles round which the ground stays as it is. */
const KEEP = new Set(['H', 'S', '~', 'b', 'o', 'T', 'E'])

/** Tiles the ground lies low under: water, bridges over it, pits. */
const LOW = new Set(['~', 'b', 'o'])
/** Tiles kept flat: paths, the village, the tree's roots. */
const FLAT = new Set(['=', 'H', 'S', 'b', 'f', 'l', 'T', 'E', 'O', 'n', '~', 'v', 'R', 'w'])

/** The bed of a low tile: a bridge's tile has its deck as its level and the water's bed below. */
const bedOf = (tile: string, level: number) => (tile === 'b' ? level - 2.3 : level)

/**
 * The corners of the vale's ground: each the highest level of the tiles round it (low tiles count
 * only where all round it are low), rolled where the ground is open, and rising into hills beyond
 * the edge of the map.
 */
function corners(rows: string[][], level: number[][], hills: { x: number; y: number; h: number; r: number }[]): Float32Array {
  const h = rows.length
  const w = rows[0]!.length
  // How far, in tiles, each tile lies from one kept flat or at a step: the rolling fades in over three tiles.
  const far = grid(w, h, 99)
  const todo: [number, number][] = []
  const edge = (x: number, y: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => level[y + dy!]?.[x + dx!] !== undefined && level[y + dy!]![x + dx!] !== level[y]![x])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (FLAT.has(rows[y]![x]!) || edge(x, y)) {
    far[y]![x] = 0
    todo.push([x, y])
  }
  for (let k = 0; k < todo.length; k++) {
    const [x, y] = todo[k]!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx
      const ny = y + dy
      if (far[ny]?.[nx] === undefined || far[ny]![nx]! <= far[y]![x]! + 1) continue
      far[ny]![nx] = far[y]![x]! + 1
      todo.push([nx, ny])
    }
  }
  // How far each tile lies from one that must stay as it is: houses, the stall, water, the great tree.
  const still = grid(w, h, 99)
  const queue: [number, number][] = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (KEEP.has(rows[y]![x]!)) {
    still[y]![x] = 0
    queue.push([x, y])
  }
  for (let k = 0; k < queue.length; k++) {
    const [x, y] = queue[k]!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      const nx = x + dx
      const ny = y + dy
      if (still[ny]?.[nx] === undefined || still[ny]![nx]! <= still[y]![x]! + 1) continue
      still[ny]![nx] = still[y]![x]! + 1
      queue.push([nx, ny])
    }
  }
  const keep = (xs: number[], ys: number[]) => Math.min(...ys.flatMap(ty => xs.map(tx => still[ty]?.[tx] ?? 99)))
  const cw = w * 2 + 1
  const ch = h * 2 + 1
  const out = new Float32Array(cw * ch)
  for (let gy = 0; gy < ch; gy++) {
    for (let gx = 0; gx < cw; gx++) {
      // The tiles this corner touches: one in a tile's middle, two on an edge, four at a corner.
      const xs = gx % 2 ? [(gx - 1) / 2] : [gx / 2 - 1, gx / 2]
      const ys = gy % 2 ? [(gy - 1) / 2] : [gy / 2 - 1, gy / 2]
      let high = -Infinity
      let low = Infinity
      let near = 99
      let levelOnly = true
      for (const ty of ys) for (const tx of xs) {
        const tile = rows[ty]?.[tx]
        if (tile === undefined) continue
        const at = level[ty]![tx]!
        if (LOW.has(tile)) low = Math.min(low, bedOf(tile, at))
        else high = Math.max(high, at)
        near = Math.min(near, far[ty]![tx]!)
        // Only where the tiles round it share one level does the ground roll: steps and cliffs stay sharp.
        if (at !== level[ys[0]!]?.[xs[0]!]) levelOnly = false
      }
      const x = gx * CELL
      const z = gy * CELL
      let height = high > -Infinity ? high : low
      // Everywhere but by houses, water and the great tree, the ground swells and dips a little.
      height += slight(x, z) * Math.max(0, Math.min(1, (keep(xs, ys) - 0.5) / 2))
      const fade = Math.max(0, Math.min(1, (near - 0.5) / 2.5))
      if (levelOnly) {
        let lift = roll(x, z)
        for (const hill of hills) {
          const d2 = (x - hill.x * TILE) ** 2 + (z - hill.y * TILE) ** 2
          lift += hill.h * Math.exp(-d2 / (2 * (hill.r * TILE) ** 2))
        }
        height += lift * fade
      }
      out[gy * cw + gx] = height
    }
  }
  return out
}

/**
 * The vale: Emberford in the south behind its fence; the river across, falling from the Highlands
 * in the west; the meadow and its hills; the stair of ledges up to the Highlands and the old quarry;
 * Watch Hill in the east, terrace on terrace, the ruin on top; the rock with a cracked face; the
 * grove in the north and its great tree, a boulder before the door in its roots; a field east of
 * the village with a stack of stumps.
 */
function buildVale(): Area {
  const W = 64
  const H = 60
  const rows = grid(W, H, '.')
  const level = grid(W, H, 0)
  // A border of woods, ragged on its inside.
  rect(rows, 0, 0, W - 1, 1, '#')
  rect(rows, 0, H - 2, W - 1, H - 1, '#')
  rect(rows, 0, 0, 1, H - 1, '#')
  rect(rows, W - 2, 0, W - 1, H - 1, '#')
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const edge = Math.min(x - 2, y - 2, W - 3 - x, H - 3 - y)
    if (edge === 0 && hash(x, y) < 0.55) set(rows, x, y, '#')
  }
  // The Highlands, 6.5 m up, and the stair of ledges up to them, 1.3 m a step.
  rect(level, 2, 2, 16, 37, 6.5)
  for (const [x, h] of [[17, 5.2], [18, 3.9], [19, 2.6], [20, 1.3]] as const) rect(level, x, 24, x, 27, h)
  for (let y = 24; y <= 27; y++) for (let x = 17; x <= 20; x++) set(rows, x, y, '.')
  // The old quarry, dug 3 m into them, and the ramp down into it.
  rect(level, 5, 10, 12, 19, 3.4)
  for (const [y, h] of [[20, 4.2], [21, 5.0], [22, 5.8]] as const) rect(level, 8, y, 9, y, h)
  // Trees and rocks on the Highlands, none in the quarry or on its ramp.
  for (let y = 3; y <= 36; y++) for (let x = 3; x <= 15; x++) {
    if (x >= 4 && x <= 13 && y >= 9 && y <= 23) continue
    if (x >= 5 && x <= 8 && y >= 23) continue
    if (x >= 13 && y >= 21 && y <= 29) continue
    const h = hash(x * 3, y * 7)
    if (h < 0.16) set(rows, x, y, '#')
    else if (h > 0.93) set(rows, x, y, 'r')
    else if (h > 0.82) set(rows, x, y, ',')
  }
  for (const [x, y] of [[6, 12], [11, 16], [10, 11], [6, 18]] as const) set(rows, x, y, 'r')
  rect(rows, 9, 13, 10, 13, 'O')
  // The stream on the Highlands, falling over their edge into the river.
  rect(rows, 6, 24, 7, 37, '~')
  rect(level, 6, 24, 7, 37, 4.9)
  rect(rows, 6, 30, 7, 30, 'b')
  rect(level, 6, 30, 7, 30, 6.5)
  rect(rows, 6, 38, 7, 40, '~')
  rect(level, 6, 38, 7, 40, -2.3)
  // The river, and the bridge over it.
  for (let x = 4; x <= W - 3; x++) {
    // It winds a little, and widens here and there; it runs straight under the bridge.
    const middle = 40.5 + Math.round(Math.sin((x - 25.5) * 0.21) * Math.min(1, Math.abs(x - 25.5) / 3))
    const wide = Math.sin(x * 0.5 + 1) > 0.55 && (x < 22 || (x > 29 && x < 46)) ? 1 : 0
    for (let y = Math.floor(middle - 0.5) - wide; y <= Math.floor(middle - 0.5) + 1; y++) {
      set(rows, x, y, '~')
      set(level, x, y, -2.3)
    }
  }
  // A ford south of the Highlands, so the strip under their cliff leads back into the meadow.
  rect(rows, 14, 38, 15, 38, '.')
  rect(level, 14, 38, 15, 38, 0)
  rect(rows, 25, 40, 26, 41, 'b')
  rect(level, 25, 40, 26, 41, 0)
  // The pond in the meadow, with an island.
  for (let y = 22; y <= 28; y++) for (let x = 29; x <= 37; x++) if ((x - 33) ** 2 / 14 + (y - 25) ** 2 / 7 < 1) {
    set(rows, x, y, '~')
    set(level, x, y, -2)
  }
  set(rows, 33, 25, '.')
  set(level, 33, 25, 0.3)
  // Watch Hill: a terrace 2.6 m up with a ramp, one 5.2 m up, the top at 7.8 m with the ruin.
  rect(level, 50, 24, 61, 38, 2.6)
  // A step up out of the strip of shore under the terrace's south edge.
  set(level, 57, 39, 1.3)
  for (const [x, h] of [[47, 0.65], [48, 1.3], [49, 1.95]] as const) rect(level, x, 30, x, 31, h)
  rect(level, 53, 27, 59, 35, 5.2)
  set(level, 55, 36, 3.9)
  rect(level, 55, 29, 58, 33, 7.8)
  set(level, 56, 34, 6.5)
  for (let y = 29; y <= 33; y++) for (let x = 55; x <= 58; x++) if ((x === 55 || x === 58 || y === 29 || y === 33) && !(y === 33 && (x === 56 || x === 57))) set(rows, x, y, 'R')
  for (const [x, y] of [[51, 26], [59, 25], [52, 37], [60, 36], [54, 28]] as const) set(rows, x, y, '#')
  for (const [x, y] of [[57, 26], [51, 33], [59, 37]] as const) set(rows, x, y, 'r')
  // The rock north of the hill, hollow inside, its south face cracked.
  rect(rows, 50, 19, 54, 22, 'R')
  rect(rows, 51, 20, 53, 21, '.')
  set(rows, 52, 22, 'w')
  // The grove: dense trees round a clearing, the great tree in it, a boulder before its door.
  for (let y = 2; y <= 19; y++) for (let x = 39; x <= 61; x++) {
    const inside = (x - 48.5) ** 2 / 52 + (y - 10) ** 2 / 44 < 1
    if (!inside && rows[y]![x] === '.' && (x + y * 3) % 4 !== 0) set(rows, x, y, '#')
  }
  rect(rows, 47, 5, 50, 8, 'T')
  rect(rows, 48, 9, 49, 9, 'E')
  rect(rows, 46, 9, 47, 9, 'T')
  rect(rows, 50, 9, 51, 9, 'T')
  rect(rows, 48, 10, 49, 10, 'O')
  // Paths: the village street north over the bridge to a fork; west to the ledges, east to the
  // hill, north and east to the grove.
  rect(rows, 25, 42, 26, 57, '=')
  rect(rows, 25, 20, 26, 39, '=')
  rect(rows, 21, 28, 24, 29, '=')
  rect(rows, 27, 30, 46, 31, '=')
  rect(rows, 27, 20, 46, 21, '=')
  rect(rows, 47, 11, 48, 21, '=')
  rect(rows, 49, 11, 49, 12, '=')
  // A wood in the north-west of the meadow, thick in its corner under the Highlands.
  rect(rows, 17, 2, 19, 5, '#')
  for (let y = 3; y <= 15; y++) for (let x = 17; x <= 38; x++) if (rows[y]![x] === '.' && hash(x * 5, y * 2) < 0.38 - (y - 3) * 0.015) set(rows, x, y, '#')
  // Tall grass and bushes in the meadow and by the river; rocks; a few trees.
  const grass: [number, number, number, number][] = [[18, 32, 23, 37], [28, 33, 34, 38], [38, 23, 44, 27], [36, 33, 44, 38], [20, 21, 23, 25], [52, 39, 60, 39], [44, 14, 46, 18]]
  for (const [x0, y0, x1, y1] of grass) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (rows[y]![x] === '.' && (x * 7 + y * 3) % 5 !== 0) set(rows, x, y, ',')
  for (const [x, y] of [[23, 31], [35, 29], [41, 29], [28, 26], [44, 34], [21, 38], [39, 18]] as const) set(rows, x, y, 'u')
  for (const [x, y] of [[29, 36], [19, 22], [41, 35], [37, 21], [45, 26], [22, 34], [33, 32]] as const) set(rows, x, y, 'r')
  for (const [x, y] of [[30, 33], [39, 37], [43, 24], [21, 20], [36, 19], [46, 36], [19, 30], [40, 26], [31, 38]] as const) set(rows, x, y, '#')
  // Emberford: a fence round it with a gate north and a way east, houses, the counter, the well.
  for (let x = 15; x <= 37; x++) if (x < 25 || x > 26) set(rows, x, 45, 'f')
  for (let y = 45; y <= 57; y++) {
    set(rows, 15, y, 'f')
    if (y < 51 || y > 52) set(rows, 37, y, 'f')
  }
  rect(rows, 17, 47, 21, 49, 'H')
  rect(rows, 30, 47, 34, 49, 'H')
  rect(rows, 17, 53, 21, 55, 'H')
  rect(rows, 29, 55, 32, 55, 'S')
  rect(rows, 21, 50, 30, 52, '=')
  rect(rows, 31, 51, 37, 52, '=')
  set(rows, 23, 51, 'l')
  // The field east of the village: crops, a stack of stumps with a heart piece on top.
  for (let y = 47; y <= 55; y += 2) for (let x = 40; x <= 50; x++) set(rows, x, y, 'v')
  for (const [x, h] of [[54, 1.3], [55, 2.6], [56, 3.9]] as const) set(level, x, 46, h)
  for (const [x, y] of [[44, 44], [58, 52], [52, 56], [39, 56], [60, 44]] as const) set(rows, x, y, '#')
  // Signs.
  const signs: Sign[] = [
    { x: 27, y: 27, key: 'fork' },
    { x: 21, y: 27, key: 'ledges' },
    { x: 27, y: 44, key: 'village' },
    { x: 46, y: 22, key: 'grove' },
  ]
  for (const sign of signs) set(rows, sign.x, sign.y, 'n')
  return {
    id: 'vale',
    w: W,
    h: H,
    rows,
    level,
    corners: corners(rows, level, [
      { x: 37, y: 35, h: 3, r: 3 },
      { x: 42, y: 25, h: 2.6, r: 2.6 },
      { x: 31, y: 34, h: 1.8, r: 2.2 },
      { x: 21, y: 34, h: 2.2, r: 2.4 },
      { x: 45, y: 37, h: 2, r: 2.2 },
      { x: 55, y: 50, h: 1.4, r: 3 },
    ]),
    people: [
      { who: 'elder', x: 23, y: 48, face: 0 },
      { who: 'merchant', x: 30, y: 56, face: Math.PI },
      { who: 'kid', x: 24, y: 46, face: Math.PI },
      { who: 'fisher', x: 28, y: 39, face: 0 },
      { who: 'miner', x: 22, y: 25, face: -Math.PI / 2 },
    ],
    foes: [
      { kind: 'blob', x: 23, y: 33 },
      { kind: 'blob', x: 31, y: 35 },
      { kind: 'blob', x: 39, y: 24 },
      { kind: 'blob', x: 20, y: 36 },
      { kind: 'blob', x: 42, y: 33 },
      { kind: 'thorn', x: 44, y: 23 },
      { kind: 'thorn', x: 45, y: 13 },
      { kind: 'thorn', x: 52, y: 12 },
      { kind: 'thorn', x: 58, y: 34 },
      { kind: 'thorn', x: 10, y: 15 },
      { kind: 'blob', x: 7, y: 16 },
      { kind: 'blob', x: 11, y: 18 },
      { kind: 'boar', x: 44, y: 51 },
      { kind: 'boar', x: 52, y: 54 },
      { kind: 'boar', x: 52, y: 28 },
      { kind: 'boar', x: 12, y: 30 },
    ],
    chests: [
      { id: 'bombs', x: 6, y: 11, holds: 'bombs' },
      { id: 'boomerang', x: 57, y: 30, holds: 'boomerang' },
      { id: 'rockPiece', x: 52, y: 20, holds: 'piece' },
      { id: 'field', x: 59, y: 56, holds: 'embers' },
      { id: 'highland', x: 3, y: 34, holds: 'embers' },
    ],
    signs,
    pieces: [
      { id: 'stumps', x: 56, y: 46 },
      { id: 'island', x: 33, y: 25 },
    ],
    arrive: { x: 48.5, y: 10.6, face: 0 },
    rooms: [],
  }
}

/**
 * The Rootdeep Hollow: the hall where one comes in (a cracked wall in its south side), a west room
 * across a pit (a key, shellbacks), an east room (a block to push onto a plate), the slingshot room
 * north of it, a great hall with an eye high on its wall and the big door, the big key's room west
 * of it, and the Thornmother's den.
 */
function buildHollow(): Area {
  const W = 35
  const H = 38
  const rows = grid(W, H, '#')
  const level = grid(W, H, 0)
  const rooms = [
    { name: 'den', x0: 12, y0: 1, x1: 22, y1: 11 },
    { name: 'hall', x0: 12, y0: 14, x1: 22, y1: 22 },
    { name: 'vault', x0: 1, y0: 14, x1: 9, y1: 22 },
    { name: 'sling', x0: 25, y0: 14, x1: 33, y1: 22 },
    { name: 'entry', x0: 12, y0: 25, x1: 22, y1: 33 },
    { name: 'west', x0: 1, y0: 25, x1: 9, y1: 33 },
    { name: 'east', x0: 25, y0: 25, x1: 33, y1: 33 },
  ]
  for (const room of rooms) rect(rows, room.x0, room.y0, room.x1, room.y1, '.')
  // Openings, doors and shutters.
  set(rows, 10, 29, '.'); set(rows, 11, 29, '.')
  set(rows, 23, 29, '.'); set(rows, 24, 29, '.')
  set(rows, 17, 23, 'k'); set(rows, 17, 24, '.')
  set(rows, 29, 23, '2'); set(rows, 29, 24, '.')
  set(rows, 11, 18, '3'); set(rows, 10, 18, '.')
  set(rows, 17, 13, 'K'); set(rows, 17, 12, '.')
  set(rows, 17, 34, '<')
  // The entry hall, and a nook behind its cracked south wall.
  for (const [x, y] of [[13, 26], [21, 26], [13, 33], [21, 33]] as const) set(rows, x, y, 't')
  for (const [x, y] of [[20, 32], [12, 31]] as const) set(rows, x, y, 'p')
  set(rows, 14, 34, 'w')
  rect(rows, 13, 35, 15, 36, '.')
  // The west room: a pit across it to jump, pillars, pots.
  rect(rows, 6, 25, 6, 33, 'o')
  rect(level, 6, 25, 6, 33, -14)
  for (const [x, y] of [[4, 28], [3, 31]] as const) set(rows, x, y, '#')
  for (const [x, y] of [[8, 32], [2, 33], [8, 26]] as const) set(rows, x, y, 'p')
  // A ledge 1.3 m up in the west room's corner.
  rect(level, 1, 32, 2, 33, 1.3)
  // The east room: a block and a plate.
  set(rows, 27, 30, 'B')
  set(rows, 31, 26, 'P')
  for (const [x, y] of [[33, 33], [25, 33]] as const) set(rows, x, y, 'p')
  for (const [x, y] of [[26, 26], [32, 32]] as const) set(rows, x, y, 't')
  // The slingshot room: a moat of water round the chest's island, a way over on the left.
  rect(rows, 27, 15, 31, 18, '~')
  rect(level, 27, 15, 31, 18, -2)
  rect(rows, 28, 16, 30, 17, '.')
  rect(level, 28, 16, 30, 17, 0)
  set(rows, 27, 17, '.')
  set(level, 27, 17, 0)
  // The great hall: torches, pots, a dais, the eye high on the north wall.
  for (const [x, y] of [[12, 14], [22, 14], [12, 22], [22, 22]] as const) set(rows, x, y, 't')
  for (const [x, y] of [[13, 21], [21, 21], [21, 15]] as const) set(rows, x, y, 'p')
  rect(level, 15, 15, 19, 15, 0.6)
  set(rows, 14, 13, 'x')
  // The big key's room: pits between it and the door, pots, pillars.
  for (const [x, y] of [[2, 21], [8, 21], [2, 15]] as const) set(rows, x, y, 'p')
  for (const [x, y] of [[4, 18], [4, 21]] as const) set(rows, x, y, '#')
  rect(rows, 7, 14, 7, 22, 'o')
  rect(level, 7, 14, 7, 22, -14)
  // The den.
  for (const [x, y] of [[12, 1], [22, 1], [12, 11], [22, 11]] as const) set(rows, x, y, 't')
  return {
    id: 'hollow',
    w: W,
    h: H,
    rows,
    level,
    people: [],
    foes: [
      { kind: 'blob', x: 15, y: 28 },
      { kind: 'blob', x: 19, y: 28 },
      { kind: 'blob', x: 17, y: 30 },
      { kind: 'shell', x: 4, y: 26 },
      { kind: 'shell', x: 3, y: 29 },
      { kind: 'bat', x: 8, y: 28 },
      { kind: 'blob', x: 30, y: 31 },
      { kind: 'bat', x: 26, y: 20 },
      { kind: 'bat', x: 32, y: 15 },
      { kind: 'bat', x: 32, y: 21 },
      { kind: 'blob', x: 15, y: 17 },
      { kind: 'blob', x: 19, y: 19 },
      { kind: 'shell', x: 17, y: 16 },
      { kind: 'bat', x: 5, y: 16 },
      { kind: 'shell', x: 3, y: 19 },
      { kind: 'mother', x: 17, y: 5 },
    ],
    chests: [
      { id: 'westKey', x: 2, y: 26, holds: 'key' },
      { id: 'sling', x: 29, y: 16, holds: 'slingshot' },
      { id: 'bigKey', x: 5, y: 15, holds: 'bigKey' },
      { id: 'eastEmbers', x: 33, y: 25, holds: 'embers' },
      { id: 'nook', x: 14, y: 36, holds: 'piece' },
    ],
    signs: [],
    pieces: [],
    arrive: { x: 17.5, y: 32.5, face: Math.PI },
    rooms,
  }
}

export const AREAS: Record<AreaId, () => Area> = { vale: buildVale, hollow: buildHollow }

/** Tiles nothing walks through. */
const SOLID = new Set(['#', '~', 'r', 'f', 'H', 'S', 'T', 't', 'k', 'K', '2', '3', 'x', 'B', 'u', 'O', 'w', 'R', 'n', 'l'])
export const isSolid = (tile: string | undefined) => tile === undefined || SOLID.has(tile)
/** Solid tiles low enough to see and shoot over. */
/** Where a tree stands on its tile: not at the middle, so a wood does not grow in rows. */
export const treeSpot = (x: number, y: number): [number, number] => [(x + 0.5 + (hash(x, y) - 0.5) * 0.3) * TILE, (y + 0.5 + (hash(y, x) - 0.5) * 0.3) * TILE]

/** What stands in the way on a solid tile: a round thing (a trunk, a rock, a post), or a box. */
export type Shape = { x: number; z: number; r: number } | { x0: number; z0: number; x1: number; z1: number }

/**
 * The shapes of what stands on a solid tile, as big as it is drawn, so there are no walls one
 * cannot see: in the vale a lone tree is its trunk, trees in a wood touch, a rock, a bush, a well
 * and a sign are round, a fence is its posts and rails, the counter its own depth. Everything else fills its tile.
 */
export function shapesOf(area: Area, tx: number, ty: number): Shape[] {
  const tile = area.rows[ty]?.[tx]
  if (!isSolid(tile)) return []
  const full = [{ x0: tx * TILE, z0: ty * TILE, x1: (tx + 1) * TILE, z1: (ty + 1) * TILE }]
  if (!area.corners) return full
  const cx = (tx + 0.5) * TILE
  const cz = (ty + 0.5) * TILE
  const around = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
  switch (tile) {
    case '#': {
      const [x, z] = treeSpot(tx, ty)
      const wood = around.some(([dx, dy]) => { const t = area.rows[ty + dy]?.[tx + dx]; return t === undefined || t === '#' })
      return [{ x, z, r: wood ? 2.3 : 0.8 }]
    }
    case 'r':
      return [{ x: cx + 0.3, z: cz + 0.2, r: 1.8 }]
    case 'u':
      return [{ x: cx, z: cz, r: 1.6 }]
    case 'l':
      return [{ x: cx, z: cz, r: 1.35 }]
    case 'n':
      return [{ x: cx, z: cz, r: 0.5 }]
    case 'S':
      // The counter, and the post of its awning behind.
      return [{ x0: tx * TILE, z0: cz - 0.9, x1: (tx + 1) * TILE, z1: cz + 0.9 }, { x: cx + 1, z: cz - 1.6, r: 0.55 }]
    case 'f': {
      const out: Shape[] = [{ x: cx, z: cz, r: 0.25 }]
      for (const [dx, dy] of around) {
        const t = area.rows[ty + dy]?.[tx + dx]
        // Rails run to the next post, or on into the wall, house or wood the fence meets.
        if (t !== 'f' && !(isSolid(t) && !isLow(t))) continue
        const ex = cx + (dx * TILE) / 2
        const ez = cz + (dy * TILE) / 2
        out.push({ x0: Math.min(cx, ex) - 0.15, z0: Math.min(cz, ez) - 0.15, x1: Math.max(cx, ex) + 0.15, z1: Math.max(cz, ez) + 0.15 })
      }
      return out
    }
    default:
      return full
  }
}

/** Whether a point, [r] round it, is inside something solid. */
export function solidAt(area: Area, x: number, z: number, r = 0): boolean {
  const tx = Math.floor(x / TILE)
  const tz = Math.floor(z / TILE)
  for (let ty = tz - 1; ty <= tz + 1; ty++) for (let t = tx - 1; t <= tx + 1; t++) {
    for (const s of shapesOf(area, t, ty)) {
      if ('r' in s ? Math.hypot(x - s.x, z - s.z) < s.r + r : x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) return true
    }
  }
  return false
}

export const isLow = (tile: string | undefined) => tile === '~' || tile === 'f' || tile === 'S' || tile === 'r' || tile === 'B' || tile === 't' || tile === 'u' || tile === 'n' || tile === 'l' || tile === 'O' || tile === 'p'

/** The height of the ground at [x], [z]: smooth over the vale's mesh, by tile in the Hollow, a bridge's deck over its water. */
export function groundOf(area: Area, x: number, z: number): number {
  const tx = Math.floor(x / TILE)
  const tz = Math.floor(z / TILE)
  const tile = area.rows[tz]?.[tx]
  if (tile === undefined) return 0
  if (tile === 'b') return area.level[tz]![tx]! + 0.3
  const c = area.corners
  if (!c) return area.level[tz]![tx]!
  const cw = area.w * 2 + 1
  const fx = x / CELL
  const fz = z / CELL
  const gx = Math.max(0, Math.min(area.w * 2 - 1, Math.floor(fx)))
  const gz = Math.max(0, Math.min(area.h * 2 - 1, Math.floor(fz)))
  const u = Math.max(0, Math.min(1, fx - gx))
  const v = Math.max(0, Math.min(1, fz - gz))
  const a = c[gz * cw + gx]!
  const b = c[gz * cw + gx + 1]!
  const d = c[(gz + 1) * cw + gx]!
  const e = c[(gz + 1) * cw + gx + 1]!
  // The two triangles of the cell, split as the mesh is split (alternating diagonals).
  if ((gx + gz) % 2 === 0) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v)
  return u >= v ? a + (b - a) * u + (e - b) * v : a + (e - d) * u + (d - a) * v
}

/** The water's surface on a water tile (or under a bridge). */
export function waterOf(area: Area, tx: number, tz: number): number {
  const tile = area.rows[tz]?.[tx]
  const at = area.level[tz]?.[tx] ?? 0
  return bedOf(tile ?? '~', at) + WATER_DEPTH
}
