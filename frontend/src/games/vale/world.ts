/**
 * The two places of Ember Vale, as grids of tiles four metres across: the vale itself (the
 * village of Emberford, a meadow, a river, the grove with the great tree) and the Rootdeep Hollow
 * beneath that tree, a dungeon of seven rooms. Both are built here in code from rooms and features,
 * so walls and doors always meet. A tile is one letter:
 *
 *   .  ground          ,  tall grass (cut it)    =  path           ~  water
 *   #  tree / wall     r  rock                   f  fence          H  house
 *   S  counter         b  bridge                 T  the great tree E  the way into the Hollow
 *   <  the way out     t  torch                  p  pot            B  push block
 *   P  pressure plate  c  chest                  k  locked door    K  the big door
 *   2, 3  shutters (2 opened by the plate, 3 by the eye)            x  eye switch (in a wall)
 *
 * People and foes are listed apart, by tile.
 */

export const TILE = 4

export type AreaId = 'vale' | 'hollow'

export type Spot = { x: number; y: number }
export type Person = Spot & { who: 'elder' | 'merchant' | 'kid' | 'fisher'; face: number }
export type FoeSpot = Spot & { kind: 'blob' | 'shell' | 'bat' | 'thorn' | 'mother' }
export type ChestSpot = Spot & { id: string; holds: 'key' | 'slingshot' | 'bigKey' | 'embers' | 'heart' }

export type Area = {
  id: AreaId
  w: number
  h: number
  rows: string[][]
  people: Person[]
  foes: FoeSpot[]
  chests: ChestSpot[]
  /** Where one arrives coming in from the other place, and which way one faces. */
  arrive: Spot & { face: number }
  /** For the dungeon: its rooms, to light and to fight in. */
  rooms: { x0: number; y0: number; x1: number; y1: number; name: string }[]
}

function grid(w: number, h: number, fill: string) {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => fill))
}

function rect(rows: string[][], x0: number, y0: number, x1: number, y1: number, tile: string) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (rows[y]?.[x] !== undefined) rows[y]![x] = tile
}

function set(rows: string[][], x: number, y: number, tile: string) {
  if (rows[y]?.[x] !== undefined) rows[y]![x] = tile
}

/** The vale: Emberford in the south, the river across, the meadow, the grove and its great tree in the north-east. */
function buildVale(): Area {
  const W = 40
  const H = 40
  const rows = grid(W, H, '.')
  // A border of woods.
  rect(rows, 0, 0, W - 1, 1, '#')
  rect(rows, 0, H - 2, W - 1, H - 1, '#')
  rect(rows, 0, 0, 1, H - 1, '#')
  rect(rows, W - 2, 0, W - 1, H - 1, '#')
  // The river, and the bridge over it.
  rect(rows, 2, 18, W - 3, 19, '~')
  rect(rows, 11, 18, 12, 19, 'b')
  // A pond in the west of the meadow.
  for (let y = 7; y <= 12; y++) for (let x = 3; x <= 9; x++) if ((x - 6) ** 2 / 9 + (y - 9.5) ** 2 / 6 < 1) set(rows, x, y, '~')
  // The grove: dense trees round a clearing, the great tree in it.
  for (let y = 2; y <= 16; y++) for (let x = 21; x <= 37; x++) {
    const inside = (x - 29.5) ** 2 / 40 + (y - 8) ** 2 / 26 < 1
    if (!inside && (x + y * 3) % 4 !== 0) set(rows, x, y, '#')
  }
  rect(rows, 28, 4, 31, 7, 'T')
  set(rows, 29, 8, 'E')
  set(rows, 30, 8, 'E')
  // Paths: from the village gate north over the bridge, through the meadow, east into the grove.
  rect(rows, 11, 20, 12, 25, '=')
  rect(rows, 11, 12, 12, 17, '=')
  rect(rows, 13, 12, 22, 13, '=')
  rect(rows, 21, 9, 28, 13, '=')
  rect(rows, 23, 9, 30, 10, '=')
  rect(rows, 29, 9, 30, 9, '=')
  // Tall grass in the meadow and by the river; rocks.
  const grass: [number, number, number, number][] = [[3, 13, 9, 16], [14, 5, 19, 10], [15, 14, 20, 16], [24, 20, 30, 23], [32, 22, 36, 25], [3, 21, 7, 23]]
  for (const [x0, y0, x1, y1] of grass) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (rows[y]![x] === '.' && (x * 7 + y * 3) % 5 !== 0) set(rows, x, y, ',')
  for (const [x, y] of [[16, 11], [8, 5], [18, 3], [26, 17], [33, 20], [4, 25], [22, 24], [36, 29]] as const) set(rows, x, y, 'r')
  // Emberford: a fence round it, a gate north, houses and the merchant's counter.
  for (let x = 2; x <= 22; x++) if (x < 10 || x > 13) set(rows, x, 25, 'f')
  for (let y = 26; y <= 37; y++) set(rows, 22, y, 'f')
  set(rows, 22, 31, '.')
  set(rows, 22, 32, '.')
  rect(rows, 4, 27, 8, 29, 'H')
  rect(rows, 15, 27, 19, 29, 'H')
  rect(rows, 4, 33, 8, 35, 'H')
  rect(rows, 15, 34, 18, 34, 'S')
  rect(rows, 10, 26, 13, 37, '=')
  rect(rows, 9, 31, 21, 32, '=')
  // East of the village, a field with a few trees.
  for (const [x, y] of [[26, 28], [30, 31], [34, 27], [28, 35], [33, 34], [25, 33]] as const) set(rows, x, y, '#')
  return {
    id: 'vale',
    w: W,
    h: H,
    rows: rows.map(row => row),
    people: [
      { who: 'elder', x: 9, y: 30, face: 0 },
      { who: 'merchant', x: 16, y: 35, face: Math.PI },
      { who: 'kid', x: 12, y: 24, face: 0 },
      { who: 'fisher', x: 13, y: 20, face: -Math.PI / 2 },
    ],
    foes: [
      { kind: 'blob', x: 15, y: 8 },
      { kind: 'blob', x: 7, y: 14 },
      { kind: 'blob', x: 18, y: 15 },
      { kind: 'thorn', x: 20, y: 7 },
      { kind: 'thorn', x: 26, y: 12 },
      { kind: 'blob', x: 28, y: 22 },
      { kind: 'thorn', x: 33, y: 24 },
      { kind: 'blob', x: 24, y: 11 },
    ],
    chests: [{ id: 'field', x: 35, y: 36, holds: 'embers' }],
    arrive: { x: 29.5, y: 9.5, face: 0 },
    rooms: [],
  }
}

/**
 * The Rootdeep Hollow: the hall where one comes in, a west room (a key, shellbacks), an east room
 * (a block to push onto a plate), the slingshot room north of it, a great hall with an eye high on
 * its wall and the big door, the big key's room west of it, and the Thornmother's den.
 */
function buildHollow(): Area {
  const W = 35
  const H = 35
  const rows = grid(W, H, '#')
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
  // The entry hall.
  for (const [x, y] of [[13, 26], [21, 26], [13, 22 + 11], [21, 33]] as const) set(rows, x, y, 't')
  for (const [x, y] of [[14, 32], [20, 32], [12, 31]] as const) set(rows, x, y, 'p')
  // The west room: pillars, pots.
  for (const [x, y] of [[4, 28], [6, 30]] as const) set(rows, x, y, '#')
  for (const [x, y] of [[8, 32], [2, 32], [8, 26]] as const) set(rows, x, y, 'p')
  // The east room: a block and a plate.
  set(rows, 27, 30, 'B')
  set(rows, 31, 26, 'P')
  for (const [x, y] of [[33, 33], [25, 33]] as const) set(rows, x, y, 'p')
  for (const [x, y] of [[26, 26], [32, 32]] as const) set(rows, x, y, 't')
  // The slingshot room: a moat of water round the chest's island, a way over on the left.
  rect(rows, 27, 15, 31, 18, '~')
  rect(rows, 28, 16, 30, 17, '.')
  set(rows, 27, 17, '.')
  // The great hall: torches, pots, the eye high on the north wall.
  for (const [x, y] of [[12, 14], [22, 14], [12, 22], [22, 22]] as const) set(rows, x, y, 't')
  for (const [x, y] of [[13, 21], [21, 21], [21, 15]] as const) set(rows, x, y, 'p')
  set(rows, 14, 13, 'x')
  // The big key's room.
  for (const [x, y] of [[2, 21], [8, 21], [2, 15]] as const) set(rows, x, y, 'p')
  for (const [x, y] of [[4, 18], [6, 18]] as const) set(rows, x, y, '#')
  // The den.
  for (const [x, y] of [[12, 1], [22, 1], [12, 11], [22, 11]] as const) set(rows, x, y, 't')
  return {
    id: 'hollow',
    w: W,
    h: H,
    rows,
    people: [],
    foes: [
      { kind: 'blob', x: 15, y: 28 },
      { kind: 'blob', x: 19, y: 28 },
      { kind: 'blob', x: 17, y: 30 },
      { kind: 'shell', x: 5, y: 27 },
      { kind: 'shell', x: 3, y: 31 },
      { kind: 'bat', x: 7, y: 27 },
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
    ],
    arrive: { x: 17.5, y: 32.5, face: Math.PI },
    rooms,
  }
}

export const AREAS: Record<AreaId, () => Area> = { vale: buildVale, hollow: buildHollow }

/** Tiles nothing walks through. */
const SOLID = new Set(['#', '~', 'r', 'f', 'H', 'S', 'T', 't', 'k', 'K', '2', '3', 'x', 'B'])
export const isSolid = (tile: string | undefined) => tile === undefined || SOLID.has(tile)
