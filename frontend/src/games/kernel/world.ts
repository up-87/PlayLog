/**
 * Kernel Quest's world, built by hand: the Grid above (five screens by three) and four sectors
 * below it, each a grid of rooms of 16 × 11 tiles that the camera shows one at a time.
 *
 * The Grid: . floor  , floor with a glyph  p trace  # wall  T data tower  b junk file (the blade
 * deletes it)  r chip  R corrupted chip (a fork bomb breaks it)  w data stream  o port (the pointer
 * pulls to it)  N node (a ping lights it, and the gates G of its screen open)  G gate  E a way down
 * S terminal  K the Kernel's seal (opens to all three chips)  C cache  O open cache.
 * Below: # wall  . floor  , panel  v void  w data stream  o port  M block to push  X switch
 * N node  n lit node  C cache  Q cache that shows once the room is clean  O open cache  D doorway
 * L locked door  c cracked wall (a fork bomb opens it)  H shutter (shut while the room's foes run)
 * G gate (opens when the room's nodes are lit, its switches held, or its foes deleted)  S stairs up
 * Y where the master waits  ^ live wires  Z monitor  F light pillar.
 * A digit is a foe standing on floor: 1 bug  2 spam  3 worm  4 watcher  5 virus  6 glitch.
 */
export const ROOM_W = 16
export const ROOM_H = 11

export type AreaId = 'over' | 'cache' | 'archive' | 'firewall' | 'kernel'
export type Item = 'blade' | 'ping' | 'bombs' | 'pointer'
export type Treasure = Item | 'key' | 'heart' | 'bits'
export type Chip = 'logic' | 'memory' | 'power'
export type BossKind = 'overflow' | 'crawler' | 'rootkit' | 'null'
export const CHIPS: readonly Chip[] = ['logic', 'memory', 'power']

export type Spot = { col: number; row: number }
export type Look = 'sudo' | 'vendor' | 'archivist'
export type Npc = { at: Spot; id: Look }

export type Area = {
  id: AreaId
  tiles: string[]
  cols: number
  rows: number
  /** What lies in each cache, by its tile. */
  chests: Record<string, Treasure>
  npcs: Npc[]
  signs: Record<string, string>
  /** Where a way down leads: from its tile to an area and the tile one arrives on. */
  warps: Record<string, { area: AreaId; at: Spot }>
  /** Where the stairs up lead, on the Grid. */
  exit?: Spot
  boss?: BossKind
  chip?: Chip
}

/** A tile given by its room and its place in that room. */
export const spot = (cx: number, cy: number, col: number, row: number): Spot => ({ col: cx * ROOM_W + col, row: cy * ROOM_H + row })
export const key = (s: Spot) => `${s.col},${s.row}`

// ── The Grid: five screens wide, three high ─────────────────────────────────

const ARCHIVE_YARD = [
  '################',
  '#TT..#####..TTT#',
  '#T...#.E.#.....#',
  '#....#...#..www#',
  '#....##G##..wNw.',
  '#...........www.',
  '#..2............',
  '#T.............#',
  '#T....b....b...#',
  '#TT...b......TT#',
  '######....######',
]
const TOWERS = [
  '################',
  '#TTT..TT..TTT.T#',
  '#T....T....T...#',
  '#..T.....2.....#',
  '....TT....TT....',
  '.......,........',
  '...b....1....b..',
  '#.TT.......TT..#',
  '#......T.......#',
  '#T.b.........T.#',
  '######....######',
]
const KERNEL_ISLE = [
  '################',
  '#T.wwwwwwwwww.T#',
  '#..ww######ww..#',
  '#..ww#.E..#ww..#',
  '...ww#....#ww..#',
  '...ww#....#ww..#',
  '...ww#oKK##ww..#',
  '#..ww......ww..#',
  '#..wwwwwwwwww..#',
  '#T.............#',
  '######....o#####',
]
const FIREWALL_YARD = [
  '################',
  '#rr...T...T..rr#',
  '#r...........r.#',
  '#....3....r....#',
  '#..r.......3....',
  '#......,........',
  '#.r.....r.......',
  '#.....3......r.#',
  '#rr..........rr#',
  '#rr..RRRRRR..rr#',
  '######....######',
]
const FIREWALL_GATE = [
  '################',
  '#...########...#',
  '#...#..E...#...#',
  '#...#......#.r.#',
  '....##....##...#',
  '.......p.......#',
  '.....3.p..3....#',
  '#......p.......#',
  '#r.....p.....r.#',
  '#rr..RRRRRR..rr#',
  '######....######',
]
const JUNK_FIELDS = [
  '######....######',
  '#T..b......b..T#',
  '#..bb..1.......#',
  '#.........bb...#',
  '#..b............',
  '#.....bbb.......',
  '#..1..b.b.......',
  '#.......b...1..#',
  '#.bb........bb.#',
  '#T....b.......T#',
  '######....######',
]
const CROSSROADS = [
  '######....######',
  '#TT..........TT#',
  '#T....T..T.....#',
  '#...2.......T..#',
  '................',
  '......r..r......',
  '................',
  '#..T.......2...#',
  '#T....T..T....T#',
  '#TT..........TT#',
  '######....######',
]
const BOOT_PLAZA = [
  '######....######',
  '#T....pppp....T#',
  '#.####.pp......#',
  '#.#..#.pp...S..#',
  '..#..#.pp.......',
  '..##.#.pppppppp.',
  'pppp.pppp.......',
  '#......pp......#',
  '#T.....pp....T.#',
  '#TT....pp...TTT#',
  '######pppp######',
]
const EAST_TRACES = [
  '######....######',
  '#r...........rr#',
  '#..1....r......#',
  '#....pppppp....#',
  '.....p....p.....',
  'pppppp.r..pppppp',
  '.....p....p.....',
  '#....pppppp.1..#',
  '#..r...........#',
  '#rr..........rr#',
  '######....######',
]
const BAZAAR = [
  '######....######',
  '#..............#',
  '#.####....####.#',
  '#.#..#....#..#.#',
  '..#..#....#..#.#',
  'p.##.#....#.##.#',
  'pppp.pppppp....#',
  '#......pp......#',
  '#.S....pp......#',
  '#......pp....rr#',
  '######pppp######',
]
const LOST_SECTOR = [
  '######....######',
  '#rrrr......T..T#',
  '#r.Cr..........#',
  '#r..R....5.....#',
  '#rrrr...........',
  '#...............',
  '#....T....T.....',
  '#..............#',
  '#T....5.....T..#',
  '#TT..........TT#',
  '################',
]
const CACHE_GATE = [
  '######....######',
  '#T............T#',
  '#...########...#',
  '#...#..E...#...#',
  '....##....##....',
  '........p.......',
  '...1....p....1..',
  '#.......p......#',
  '#T..b...p...b.T#',
  '#TT..b..p..b.TT#',
  '################',
]
const STREAM_BED = [
  '######pppp######',
  '#T.....pp.....T#',
  '#..2...pp......#',
  '#......pp...2..#',
  '.......pppppppp.',
  'pppppppo........',
  '................',
  '#wwwwwwwwwwwwww#',
  '#wwwwww.Cwwwwww#',
  '#wwwwwwowwwwwww#',
  '################',
]
const SOUTH_FIELD = [
  '######....######',
  '#rr..........rr#',
  '#r...3.........#',
  '#......rr......#',
  '.......rr.......',
  '................',
  '....5......5....',
  '#......rr......#',
  '#r.............#',
  '#rr..........rr#',
  '################',
]
const SPRING = [
  '######pppp######',
  '#T.....pp....rr#',
  '#......pp....rC#',
  '#..www.pp....rG#',
  '...wNw.pp......#',
  '...www.pp......#',
  '..3....pp..3...#',
  '#......pp......#',
  '#T.....pp.....T#',
  '#TT..........TT#',
  '################',
]

/** Puts screens side by side into one map. */
function joinScreens(grid: readonly (readonly string[])[][]): string[] {
  const rows: string[] = []
  for (const line of grid) {
    for (let y = 0; y < ROOM_H; y++) rows.push(line.map(screen => screen[y]!).join(''))
  }
  return rows
}

// ── Below: rooms of 14 × 9 inside their walls, joined by doors ──────────────

type Door = 'D' | 'L' | 'G' | 'H' | 'c'
/** A room by its place in the sector and what is inside its walls (14 × 9), with what its cache holds. */
type RoomSpec = { at: [number, number]; inside: string[]; chest?: Treasure }
/** A door from the room at [0], [1] to its neighbour east ('e') or north ('n'). */
type Link = [number, number, 'e' | 'n', Door]

const WALLS = Array.from({ length: ROOM_H }, () => '#'.repeat(ROOM_W))

/** The rooms as specified, each inside its walls: for checking that every room has the size it should. */
export const ROOM_SPECS: Record<string, RoomSpec[]> = {}

function sector(id: AreaId, cols: number, rows: number, rooms: RoomSpec[], links: Link[]): { tiles: string[]; chests: Record<string, Treasure> } {
  ROOM_SPECS[id] = rooms
  const grid: string[][] = []
  for (let row = 0; row < rows * ROOM_H; row++) grid.push([...WALLS[0]!.repeat(cols)])
  const chests: Record<string, Treasure> = {}
  for (const room of rooms) {
    const [cx, cy] = room.at
    room.inside.forEach((line, y) => {
      ;[...line].forEach((char, x) => {
        const s = spot(cx, cy, x + 1, y + 1)
        grid[s.row]![s.col] = char
        if ((char === 'C' || char === 'Q') && room.chest) chests[key(s)] = room.chest
      })
    })
  }
  const put = (s: Spot, char: string) => { grid[s.row]![s.col] = char }
  for (const [cx, cy, side, door] of links) {
    if (side === 'e') {
      put(spot(cx, cy, 15, 5), door)
      put(spot(cx + 1, cy, 0, 5), door)
    } else {
      for (const col of [7, 8]) {
        put(spot(cx, cy, col, 0), door)
        put(spot(cx, cy - 1, col, 10), door)
      }
    }
  }
  return { tiles: grid.map(line => line.join('')), chests }
}

const BOSS_ROOM = [
  '..............',
  '..............',
  '.F..........F.',
  '..............',
  '......Y.......',
  '..............',
  '.F..........F.',
  '..............',
  '..............',
]

const CACHE = sector('cache', 3, 3, [
  { at: [1, 2], inside: [
    '..............',
    '.FS.........F.',
    '..............',
    '...1......1...',
    '..............',
    '..............',
    '..............',
    '.F..........F.',
    '..............',
  ] },
  { at: [0, 2], chest: 'key', inside: [
    '..............',
    '..#........#..',
    '..............',
    '...1......1...',
    '.......Q......',
    '..............',
    '.....1........',
    '..#........#..',
    '..............',
  ] },
  { at: [2, 2], chest: 'ping', inside: [
    '..............',
    '..............',
    '.........vvvv.',
    '..2......vvNv.',
    '.........vvvv.',
    '..............',
    '...C......2...',
    '..............',
    '..............',
  ] },
  { at: [2, 1], chest: 'key', inside: [
    '..............',
    '.F..........F.',
    '.....2....2...',
    '..............',
    '......C.......',
    '..............',
    '...1......1...',
    '.F..........F.',
    '..............',
  ] },
  { at: [1, 1], chest: 'bits', inside: [
    '..............',
    '..^^......^^..',
    '..^^......^^..',
    '.....1..1.....',
    '.......Q......',
    '......2.......',
    '..^^......^^..',
    '..^^......^^..',
    '..............',
  ] },
  { at: [2, 0], inside: BOSS_ROOM },
], [
  [1, 2, 'n', 'D'],
  [0, 2, 'e', 'D'],
  [1, 2, 'e', 'L'],
  [2, 2, 'n', 'G'],
  [2, 1, 'n', 'L'],
])

const ARCHIVE = sector('archive', 3, 3, [
  { at: [1, 2], inside: [
    '..............',
    '.ZS........Z..',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..Z........Z..',
    '..............',
  ] },
  { at: [2, 2], chest: 'key', inside: [
    '..............',
    '..............',
    '...3......3...',
    '..............',
    '..##......##..',
    '..............',
    '.......Q......',
    '...3..........',
    '..............',
  ] },
  { at: [1, 1], inside: [
    '..............',
    '..............',
    '...2......2...',
    '..............',
    '..............',
    '.vvvv.........',
    '.vNvv.....5...',
    '.vvvv.........',
    '..............',
  ] },
  { at: [0, 1], chest: 'bombs', inside: [
    '..............',
    '.#####........',
    '.#.C.#...M....',
    '.#...#........',
    '.##G##....X...',
    '..............',
    '..............',
    '..............',
    '..............',
  ] },
  { at: [0, 2], chest: 'bits', inside: [
    '..............',
    '..1........1..',
    '..............',
    '.....C........',
    '..............',
    '..............',
    '...1......1...',
    '..............',
    '..............',
  ] },
  { at: [2, 1], chest: 'bits', inside: [
    '..............',
    '..F......F....',
    '..............',
    '....5....5....',
    '......C.......',
    '..............',
    '..F......F....',
    '..............',
    '..............',
  ] },
  { at: [1, 0], inside: [
    '..............',
    '..3........3..',
    '..............',
    '..............',
    '..............',
    '...2......2...',
    '..............',
    '..^^^....^^^..',
    '..............',
  ] },
  { at: [0, 0], inside: BOSS_ROOM },
], [
  [1, 2, 'n', 'D'],
  [1, 2, 'e', 'D'],
  [0, 2, 'e', 'c'],
  [0, 1, 'e', 'L'],
  [1, 1, 'n', 'G'],
  [1, 1, 'e', 'c'],
  [0, 2, 'n', 'D'],
  [0, 0, 'e', 'c'],
])

const FIREWALL = sector('firewall', 3, 3, [
  { at: [1, 2], inside: [
    '..............',
    '..S...........',
    '..............',
    '...1.....1....',
    '..............',
    '..............',
    '..Z........Z..',
    '..............',
    '..............',
  ] },
  { at: [2, 2], chest: 'key', inside: [
    '..............',
    '..F.......F...',
    '....4.....4...',
    '..............',
    '.......Q......',
    '..............',
    '...6......6...',
    '..F.......F...',
    '..............',
  ] },
  { at: [1, 1], inside: [
    '..............',
    '.vvv..^^..vvv.',
    '.vvv......vvv.',
    '......2.......',
    '..............',
    '.vvv......vvv.',
    '.vvv..6...vvv.',
    '..............',
    '..............',
  ] },
  { at: [0, 1], chest: 'pointer', inside: [
    '..............',
    '.#####..vvv...',
    '.#.C.#..vNv...',
    '.#...#..vvv...',
    '.##G##........',
    '..............',
    '...6......4...',
    '..............',
    '..............',
  ] },
  { at: [1, 0], chest: 'key', inside: [
    '........www...',
    '........www...',
    '........www..o',
    '........www...',
    '..6.....www...',
    '........www.4.',
    '....o...www.C.',
    '........www...',
    '........www...',
  ] },
  { at: [2, 0], inside: BOSS_ROOM },
], [
  [1, 2, 'n', 'D'],
  [1, 2, 'e', 'D'],
  [0, 1, 'e', 'L'],
  [1, 1, 'n', 'c'],
  [1, 0, 'e', 'L'],
])

const KERNEL = sector('kernel', 2, 3, [
  { at: [0, 2], inside: [
    '..............',
    '..S...........',
    '..............',
    '.F..........F.',
    '..............',
    '.F..........F.',
    '..............',
    '.F..........F.',
    '..............',
  ] },
  { at: [0, 1], inside: [
    '..............',
    '..5........5..',
    '..............',
    '....6....6....',
    '..............',
    '..3........3..',
    '..............',
    '..............',
    '..............',
  ] },
  { at: [0, 0], inside: [
    '...........vvv',
    '...o.......vNv',
    '...........vvv',
    '..............',
    '..............',
    'wwwwwwwwwwwwww',
    'wwwwwwwwwwwwww',
    '..............',
    '..........o...',
  ] },
  { at: [1, 0], chest: 'key', inside: [
    '..............',
    '..4........4..',
    '..............',
    '....5....5....',
    '.......Q......',
    '..............',
    '...3......3...',
    '..............',
    '..............',
  ] },
  { at: [1, 1], inside: BOSS_ROOM },
], [
  [0, 2, 'n', 'D'],
  [0, 1, 'n', 'H'],
  [0, 0, 'e', 'G'],
  [1, 1, 'n', 'L'],
])

export const AREAS: Record<AreaId, Area> = {
  over: {
    id: 'over',
    tiles: joinScreens([
      [ARCHIVE_YARD, TOWERS, KERNEL_ISLE, FIREWALL_YARD, FIREWALL_GATE],
      [JUNK_FIELDS, CROSSROADS, BOOT_PLAZA, EAST_TRACES, BAZAAR],
      [LOST_SECTOR, CACHE_GATE, STREAM_BED, SOUTH_FIELD, SPRING],
    ]),
    cols: 5 * ROOM_W,
    rows: 3 * ROOM_H,
    chests: {
      [key(spot(0, 2, 3, 2))]: 'heart',
      [key(spot(2, 2, 8, 8))]: 'heart',
      [key(spot(4, 2, 14, 2))]: 'bits',
    },
    npcs: [
      { at: spot(2, 1, 3, 3), id: 'sudo' },
      { at: spot(4, 1, 3, 3), id: 'vendor' },
      { at: spot(4, 1, 11, 3), id: 'archivist' },
    ],
    signs: { [key(spot(2, 1, 12, 3))]: 'plaza', [key(spot(4, 1, 2, 8))]: 'bazaar' },
    warps: {
      [key(spot(1, 2, 7, 3))]: { area: 'cache', at: spot(1, 2, 3, 3) },
      [key(spot(0, 0, 7, 2))]: { area: 'archive', at: spot(1, 2, 3, 3) },
      [key(spot(4, 0, 7, 2))]: { area: 'firewall', at: spot(1, 2, 3, 3) },
      [key(spot(2, 0, 7, 3))]: { area: 'kernel', at: spot(0, 2, 3, 3) },
    },
  },
  cache: { id: 'cache', ...CACHE, cols: 3 * ROOM_W, rows: 3 * ROOM_H, npcs: [], signs: {}, warps: {}, exit: spot(1, 2, 7, 4), boss: 'overflow', chip: 'logic' },
  archive: { id: 'archive', ...ARCHIVE, cols: 3 * ROOM_W, rows: 3 * ROOM_H, npcs: [], signs: {}, warps: {}, exit: spot(0, 0, 7, 3), boss: 'crawler', chip: 'memory' },
  firewall: { id: 'firewall', ...FIREWALL, cols: 3 * ROOM_W, rows: 3 * ROOM_H, npcs: [], signs: {}, warps: {}, exit: spot(4, 0, 7, 3), boss: 'rootkit', chip: 'power' },
  kernel: { id: 'kernel', ...KERNEL, cols: 2 * ROOM_W, rows: 3 * ROOM_H, npcs: [], signs: {}, warps: {}, exit: spot(2, 0, 7, 4), boss: 'null' },
}

/** Where it begins: in the Boot Plaza, beside Sudo's booth. */
export const START: Spot = spot(2, 1, 8, 7)
/** The Kernel's seal, which opens to the three chips. */
export const KERNEL_SEAL = spot(2, 0, 7, 6)
/** Which part of the Grid each screen is. */
export const PLACES = [
  ['archiveYard', 'towers', 'kernelIsle', 'firewallYard', 'firewallGate'],
  ['junk', 'crossroads', 'plaza', 'traces', 'bazaar'],
  ['lost', 'cacheGate', 'stream', 'southField', 'spring'],
] as const
export type Place = (typeof PLACES)[number][number]
