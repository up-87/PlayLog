/**
 * Lantern Isle's world, built by hand: the island above ground and four dungeons below it, each a
 * grid of rooms of 16 × 11 tiles that the camera shows one at a time.
 *
 * Above ground: . grass  , flowers  ; tall grass  T tree  b bush (the sword cuts it)  r rock
 * R cracked rock (a bomb breaks it)  w water  _ sand  = bridge  p path  # cliff  m roof  h wall
 * n door  x thorns (fire burns them)  o post (the hook pulls to it)  S sign  E a way down
 * y tower  L the lighthouse's door  F fence  W well.
 * Below: # wall  . floor  , carpet  v pit  w deep water  o post  M block to push  X switch
 * B brazier (fire lights it)  l lit brazier  F torch  Z statue  C chest  Q chest that shows once
 * the room is cleared  O open chest  c cracked wall  D doorway  L locked door  K the master's door
 * H shutter (shut while the room's foes live)  G gate (opens when the room's puzzle is solved)
 * S stairs up  Y where the master waits  ^ spikes.
 * A digit is a foe standing on floor: 1 slime  2 moth  3 crab  4 spitter  5 skeleton  7 ghost.
 */
export const ROOM_W = 16
export const ROOM_H = 11

export type AreaId = 'over' | 'well' | 'shrine' | 'spire' | 'tower'
export type Item = 'sword' | 'lantern' | 'bombs' | 'hook'
export type Treasure = Item | 'key' | 'bosskey' | 'heart' | 'shells'
export type Flame = 'ember' | 'tide' | 'gale'
export type BossKind = 'mire' | 'sentinel' | 'hawk' | 'king'

export type Spot = { col: number; row: number }
export type Npc = { at: Spot; id: string; look: 'keeper' | 'baker' | 'kid' | 'gran' | 'merchant' | 'fisher' }

export type Area = {
  id: AreaId
  tiles: string[]
  cols: number
  rows: number
  /** What lies in each chest, by its tile. */
  chests: Record<string, Treasure>
  npcs: Npc[]
  signs: Record<string, string>
  /** Where a way down leads: from its tile to an area and the tile one arrives on. */
  warps: Record<string, { area: AreaId; at: Spot }>
  /** Where the stairs up lead, above ground. */
  exit?: Spot
  boss?: BossKind
  flame?: Flame
  /** Dark rooms: only what the lit braziers and the hero's own glow show. */
  dark?: string[]
}

const WALLS = Array.from({ length: ROOM_H }, () => '#'.repeat(ROOM_W))

/** Puts rooms side by side into one map; an empty place is solid wall. */
function join(grid: (readonly string[] | null)[][]): string[] {
  const rows: string[] = []
  for (const line of grid) {
    for (let y = 0; y < ROOM_H; y++) rows.push(line.map(room => (room ?? WALLS)[y]!).join(''))
  }
  return rows
}

/** A tile given by its room and its place in that room. */
export const spot = (cx: number, cy: number, col: number, row: number): Spot => ({ col: cx * ROOM_W + col, row: cy * ROOM_H + row })
export const key = (s: Spot) => `${s.col},${s.row}`

// ── Above ground: four screens wide, three high ─────────────────────────────

const GLADE = [
  'TTTTTTTTTTTTTTTT',
  'TT;;..T..T..TTTT',
  'T;;....WWW...,TT',
  'T.....,WEW..1..T',
  'T..T...W.W.....T',
  'T..........b....',
  'T,..1.....bb....',
  'TT.....T.......T',
  'T...;;.....1..TT',
  'TT..;;.....T.TTT',
  'TTTTTT....TTTTTT',
]
const WOODS = [
  'TTTTTTTTTTTTTTTT',
  'TTT.TT..;;.TTTTT',
  'TT.....2.....TTT',
  'T..TT......TT..T',
  'T..T...,,.....TT',
  '...........2....',
  '................',
  'T.TT..T....T...T',
  'T.....;;......TT',
  'TT.T......T..TTT',
  'TTTTTT....TTTTTT',
]
const FOOTHILLS = [
  '################',
  '##....#####...##',
  '#..r.....##..r.#',
  '#.....3.......##',
  '#..rr.....r....#',
  '.........#.....R',
  '.....r...#.....R',
  '#........##....#',
  '#.r....3.....r.#',
  '##....r.....####',
  '######....######',
]
const SPIRE = [
  '################',
  '#....#yyyy#....#',
  '#.....yyyy.....#',
  '#..r..yyyy..r..#',
  '#.....yEyy.....#',
  '.......p.......#',
  '.......p..3....#',
  '#..3...p.......#',
  '#.r....p....r..#',
  '##.....p......##',
  '################',
]
const MEADOW = [
  'TTTTTT....TTTTTT',
  'T..,.....4....TT',
  'T.rrr.........,T',
  'T.rCR....;;....T',
  'T.rrr...;;;..4.T',
  'T...............',
  'T.,....b.b......',
  'T....4.....,...T',
  'TT...;;.....T..T',
  'TTT...;....TTTTT',
  'TTTTTT....TTTTTT',
]
const VILLAGE = [
  'TTTTTT....TTTTTT',
  'Tmmmm.pppp..mmmT',
  'Thnhh.p..p..hnhT',
  'T..N..p..p...N.T',
  'T.....pppp..S..T',
  'pppppppppppppppp',
  'pppppp.N..pppppp',
  'T.mmmm.pp.F.F.FT',
  'T.hhnh.pp......T',
  'T......pp....N.T',
  'TTTTTT.pp.TTTTTT',
]
const CROSSROADS = [
  'TTTTTT....TTTTTT',
  'T.....pppp....TT',
  'T.mmmm.pp..,...T',
  'T.hnhh.pp...5..T',
  'T..N...pp......T',
  'pppppppppppppppp',
  'pppppppppppppppp',
  'T......pp..5...T',
  'T.,....pp...;;.T',
  'TT.....pp..;;;TT',
  'TTTTTT.pp.TTTTTT',
]
const MARSH = [
  'TTTTTTTTTTTTTTTT',
  'T.ww....yyyy...T',
  'T.www...yEyy.w.T',
  'T..w....xxx.ww.T',
  'T...1...xxx..w.T',
  '..............wT',
  '......;;...1..wT',
  'T..ww.;;;......T',
  'T.www.....1..w.T',
  'TT.w.....;;..wTT',
  'TTTTTTTTTTTTTTTT',
]
const BEACH = [
  'TTTTTT....TTTTTT',
  'T.....;;.......T',
  'T..,......b....T',
  'T_.....,.......T',
  'T__............T',
  'w___............',
  'ww___...........',
  'www____........T',
  'wwww_____......T',
  'wwwwww_______..T',
  'wwwwwwwwwwwwwwww',
]
const SHORE = [
  'TTTTTT.pp.TTTTTT',
  'T.....pp.......T',
  'T..b..pp...,...T',
  'T.....pp....b..T',
  'T,....pp.......T',
  'pppppppppppppppp',
  '................',
  '______..N..____T',
  '_______=_______T',
  'wwwwwww=wwwwwwww',
  'wwwwwwwwwwwwwwww',
]
const COVE = [
  'TTTTTT....TTTTTT',
  'T.......wwww..TT',
  'T..r....wwww...T',
  'T.......wwww...T',
  'T..5....wwww...T',
  '......o.wwww.o..',
  '........wwww....',
  'T..r....wwww...T',
  'T.......wwww...T',
  'T_______wwww___T',
  'wwwwwwwwwwwwwwww',
]
const ISLAND = [
  'wwwwwwwwwwwwwwww',
  'www___yyyy___www',
  'ww____yyyy____ww',
  'w_____yyyy_____w',
  'w_..._yLyy_..._w',
  '.......p.......w',
  '.......p.......w',
  'w__....p....__ww',
  'ww___..p..___www',
  'wwww_______wwwww',
  'wwwwwwwwwwwwwwww',
]

// ── The Old Well: the Ember flame, the lantern ──────────────────────────────

const WELL_ENTRY = [
  '#######DD#######',
  '#..............#',
  '#.F..........F.#',
  '#......1.......#',
  '#..1........1..#',
  'D..............L',
  '#..............#',
  '#..Z........Z..#',
  '#..............#',
  '#.F....SS....F.#',
  '################',
]
const WELL_BLOCK = [
  '################',
  '#.C.#..........#',
  '#...#...2......#',
  '#...#..........#',
  '##G##..........#',
  '#.......M......D',
  '#..........##..#',
  '#...####...#X..#',
  '#...#......##..#',
  '#...#....2.....#',
  '################',
]
const WELL_HUB = [
  '#######KK#######',
  '#..............#',
  '#.2...........2#',
  '#...vv....vv...#',
  '#...vv....vv...#',
  'L..............D',
  '#...vv....vv...#',
  '#...vv....vv...#',
  '#..2........2..#',
  '#..............#',
  '#######DD#######',
]
const WELL_CRABS = [
  '################',
  '#..............#',
  '#.##........##.#',
  '#.#..3....3..#.#',
  '#......Q.......#',
  'H..............#',
  '#..............#',
  '#.#..3.......#.#',
  '#.##........##.#',
  '#..............#',
  '################',
]
const WELL_LANTERN = [
  '################',
  '#F............F#',
  '#..vv......vv..#',
  '#..vv..1...vv..#',
  '#..............#',
  '#.C...ZZZZ.....L',
  '#..............#',
  '#..vv...1..vv..#',
  '#..vv......vv..#',
  '#F............F#',
  '################',
]
const WELL_DARK = [
  '################',
  '#B............B#',
  '#..............#',
  '#....######....#',
  '#....#.C..#....#',
  'L....#....#....#',
  '#....##GG##....#',
  '#..7........7..#',
  '#..............#',
  '#B............B#',
  '################',
]
const WELL_BOSS = [
  '################',
  '#F............F#',
  '#..............#',
  '#..............#',
  '#......Y.......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#F............F#',
  '#######KK#######',
]

// ── The Sunken Shrine: the Tide flame, the bombs ────────────────────────────

const SHRINE_ENTRY = [
  '#######DD#######',
  '#ww..........ww#',
  '#w............w#',
  '#...4......4...#',
  '#..............#',
  '#..............D',
  '#..ww......ww..#',
  '#..ww......ww..#',
  '#..............#',
  '#F.....SS.....F#',
  '################',
]
const SHRINE_SWITCH = [
  '################',
  '#www........www#',
  '#w....3........#',
  '#..............#',
  '#...ww....ww...#',
  'H...ww.Q..ww...#',
  '#...ww....ww...#',
  '#..............#',
  '#w.......3....w#',
  '#www........www#',
  '################',
]
const SHRINE_HUB = [
  '#######KK#######',
  '#ww..........ww#',
  '#w....w..w....w#',
  '#..4..........4#',
  '#....ww..ww....#',
  'c..............L',
  '#....ww..ww....#',
  '#..............#',
  '#w....w..w....w#',
  '#ww..........ww#',
  '#######DD#######',
]
const SHRINE_BOMBS = [
  '################',
  '#..............#',
  '#.ZZ........ZZ.#',
  '#.Z....4.....Z.#',
  '#..............#',
  'L......C.......#',
  '#..............#',
  '#.Z..3.......Z.#',
  '#.ZZ........ZZ.#',
  '#..............#',
  '################',
]
const SHRINE_WATER = [
  '#######LL#######',
  '#..............#',
  '#.wwww.ww.wwww.#',
  '#.w..w.ww.w..w.#',
  '#.w.Cc....w..w.#',
  '#.wwww....wwww.c',
  '#..............#',
  '#.ww..1..1..ww.#',
  '#.ww........ww.#',
  '#..............#',
  '################',
]
const SHRINE_KEY = [
  '################',
  '#....#....#....#',
  '#.C..c....#....#',
  '#....#..5.#....#',
  '######....######',
  '#..............#',
  '#..5...........#',
  '#....##....##..#',
  '#....##....##..#',
  '#..............#',
  '#######LL#######',
]
const SHRINE_BOSS = [
  '################',
  '#..............#',
  '#.Z..........Z.#',
  '#..............#',
  '#......Y.......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#.Z..........Z.#',
  '#..............#',
  '#######KK#######',
]

// ── The Gale Spire: the Gale flame, the hook ────────────────────────────────

const SPIRE_ENTRY = [
  '#######DD#######',
  '#F............F#',
  '#..............#',
  '#..5........5..#',
  '#......ZZ......#',
  'D......ZZ......#',
  '#..............#',
  '#..2........2..#',
  '#..............#',
  '#F.....SS.....F#',
  '################',
]
const SPIRE_PITS = [
  '################',
  '#..............#',
  '#.vv...vv...vv.#',
  '#.vv...vv...vv.#',
  '#......5.......#',
  '#..2.......Q...H',
  '#......5.......#',
  '#.vv...vv...vv.#',
  '#.vv...vv...vv.#',
  '#..............#',
  '################',
]
const SPIRE_HUB = [
  '#######KK#######',
  '#..............#',
  '#.vvvv....vvvv.#',
  '#.v..........v.#',
  '#.v...2..2...v.#',
  'L..............D',
  '#.v..........v.#',
  '#.v...3......v.#',
  '#.vvvv....vvvv.#',
  '#..............#',
  '#######DD#######',
]
const SPIRE_HOOK = [
  '#######LL#######',
  '#......o.......#',
  '#vvvvvv..vvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#..............#',
  '#..C...o.......L',
  '#..............#',
  '#..1........1..#',
  '#...F......F...#',
  '#..............#',
  '################',
]
const SPIRE_GAP = [
  '################',
  '#...vvvvvvvv...#',
  '#...vvvvvvvv.C.#',
  '#...vvvvvvvv...#',
  '#...vvvvvvvv...#',
  'D.o.vvv.ovvv...#',
  '#...vvo.vvvv.o.#',
  '#...vvvvvvvv...#',
  '#.2.vvvvvvvv...#',
  '#...vvvvvvvv...#',
  '################',
]
const SPIRE_KEY = [
  '################',
  '#.C..v.........#',
  '#o...v.o...2...#',
  '#....v.........#',
  '#vvvvv.........#',
  '#..............#',
  '#...5......5...#',
  '#..............#',
  '#..ZZ......ZZ..#',
  '#..............#',
  '#######LL#######',
]
const SPIRE_BOSS = [
  '################',
  '#o............o#',
  '#..............#',
  '#..............#',
  '#......Y.......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#o............o#',
  '#..............#',
  '#######KK#######',
]

// ── The lighthouse: up to the lamp, and what took its fire ──────────────────

const TOWER_TOP = [
  '################',
  '#F............F#',
  '#..............#',
  '#..............#',
  '#......Y.......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#F............F#',
  '#######DD#######',
]
const TOWER_MID = [
  '#######HH#######',
  '#..............#',
  '#.vv..5...5.vv.#',
  '#.vv........vv.#',
  '#......3.......#',
  '#..7........7..#',
  '#......3.......#',
  '#.vv........vv.#',
  '#.vv..4...4.vv.#',
  '#..............#',
  '#######DD#######',
]
const TOWER_FOOT = [
  '#######DD#######',
  '#F............F#',
  '#..............#',
  '#...Z......Z...#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#...Z......Z...#',
  '#..............#',
  '#F.....SS.....F#',
  '################',
]

function area(id: AreaId, grid: (readonly string[] | null)[][], rest: Omit<Area, 'id' | 'tiles' | 'cols' | 'rows'>): Area {
  const tiles = join(grid)
  return { id, tiles, cols: tiles[0]!.length, rows: tiles.length, ...rest }
}

export const AREAS: Record<AreaId, Area> = {
  over: area('over', [[GLADE, WOODS, FOOTHILLS, SPIRE], [MEADOW, VILLAGE, CROSSROADS, MARSH], [BEACH, SHORE, COVE, ISLAND]], {
    chests: { [key(spot(0, 1, 3, 3))]: 'heart' },
    npcs: [
      { at: spot(1, 1, 3, 3), id: 'baker', look: 'baker' },
      { at: spot(1, 1, 13, 3), id: 'kid', look: 'kid' },
      { at: spot(1, 1, 7, 6), id: 'keeper', look: 'keeper' },
      { at: spot(1, 1, 13, 9), id: 'gran', look: 'gran' },
      { at: spot(2, 1, 3, 4), id: 'merchant', look: 'merchant' },
      { at: spot(1, 2, 8, 7), id: 'fisher', look: 'fisher' },
    ],
    signs: { [key(spot(1, 1, 12, 4))]: 'village' },
    warps: {
      [key(spot(0, 0, 8, 3))]: { area: 'well', at: spot(1, 2, 7, 8) },
      [key(spot(3, 1, 9, 2))]: { area: 'shrine', at: spot(1, 2, 7, 8) },
      [key(spot(3, 0, 7, 4))]: { area: 'spire', at: spot(1, 2, 7, 8) },
    },
  }),
  well: area('well', [[null, WELL_BOSS, null], [WELL_LANTERN, WELL_HUB, WELL_CRABS], [WELL_BLOCK, WELL_ENTRY, WELL_DARK]], {
    chests: {
      [key(spot(0, 2, 2, 1))]: 'key',
      [key(spot(2, 1, 7, 4))]: 'key',
      [key(spot(0, 1, 2, 5))]: 'lantern',
      [key(spot(2, 2, 7, 4))]: 'bosskey',
    },
    npcs: [],
    signs: {},
    warps: {},
    exit: spot(0, 0, 8, 4),
    boss: 'mire',
    flame: 'ember',
    dark: ['2,2'],
  }),
  shrine: area('shrine', [[SHRINE_KEY, SHRINE_BOSS, null], [SHRINE_WATER, SHRINE_HUB, SHRINE_BOMBS], [null, SHRINE_ENTRY, SHRINE_SWITCH]], {
    chests: {
      [key(spot(2, 2, 7, 5))]: 'key',
      [key(spot(2, 1, 7, 5))]: 'bombs',
      [key(spot(0, 1, 4, 4))]: 'key',
      [key(spot(0, 0, 2, 2))]: 'bosskey',
    },
    npcs: [],
    signs: {},
    warps: {},
    exit: spot(3, 1, 9, 3),
    boss: 'sentinel',
    flame: 'tide',
  }),
  spire: area('spire', [[SPIRE_KEY, SPIRE_BOSS, null], [SPIRE_HOOK, SPIRE_HUB, SPIRE_GAP], [SPIRE_PITS, SPIRE_ENTRY, null]], {
    chests: {
      [key(spot(0, 2, 11, 5))]: 'key',
      [key(spot(0, 1, 3, 5))]: 'hook',
      [key(spot(2, 1, 13, 2))]: 'key',
      [key(spot(0, 0, 2, 1))]: 'bosskey',
    },
    npcs: [],
    signs: {},
    warps: {},
    exit: spot(3, 0, 7, 5),
    boss: 'hawk',
    flame: 'gale',
  }),
  tower: area('tower', [[TOWER_TOP], [TOWER_MID], [TOWER_FOOT]], {
    chests: {},
    npcs: [],
    signs: {},
    warps: {},
    exit: spot(3, 2, 7, 5),
    boss: 'king',
  }),
}

/** Where the hero wakes, on the beach. */
export const START: { area: AreaId; at: Spot } = { area: 'over', at: spot(0, 2, 8, 4) }
/** The lighthouse's door, and where it leads once the three flames are back. */
export const LIGHTHOUSE_DOOR = spot(3, 2, 7, 4)
export const TOWER_START = spot(0, 2, 7, 8)
