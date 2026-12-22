/**
 * Lantern Isle's world, built by hand: the island above ground and four dungeons below it, each a
 * grid of rooms of 16 × 11 tiles that the camera shows one at a time.
 *
 * Above ground: . grass  , flowers  ; tall grass  T tree  b bush (the sword cuts it)  r rock
 * R cracked rock (a bomb breaks it)  w water  _ sand  = bridge  p path  # cliff  m roof  h wall
 * n door  x thorns (fire burns them)  o post (the hook pulls to it)  S sign  E a way down
 * y tower  L the lighthouse's door  F fence  W well  g grave  V windmill  k crops  u boat  J wreck
 * i lamp post  z market stall  B a grave's candle (fire lights it)  C chest.
 * The lantern room: q window  A the great lamp  d trapdoor.
 * Below: # wall  . floor  , carpet  v pit  w deep water  o post  M block to push  X switch
 * B brazier (fire lights it)  l lit brazier  F torch  Z statue  C chest  Q chest that shows once
 * the room is cleared  O open chest  c cracked wall  D doorway  L locked door  K the master's door
 * H shutter (shut while the room's foes live)  G gate (opens when the room's puzzle is solved)
 * S stairs up  Y where the master waits  ^ spikes.
 * A digit is a foe standing on floor: 1 slime  2 moth  3 crab  4 spitter  5 skeleton  7 ghost.
 */
export const ROOM_W = 16
export const ROOM_H = 11

export type AreaId = 'lamp' | 'over' | 'caves' | 'well' | 'shrine' | 'spire' | 'tower'
export type Item = 'sword' | 'lantern' | 'bombs' | 'hook'
export type Treasure = Item | 'key' | 'bosskey' | 'heart' | 'shells'
export type Flame = 'ember' | 'tide' | 'gale'
export type BossKind = 'mire' | 'sentinel' | 'hawk' | 'king'

export type Spot = { col: number; row: number }
export type Look = 'keeper' | 'baker' | 'kid' | 'gran' | 'merchant' | 'fisher' | 'miller' | 'cat' | 'seal'
/** A person (or a cat) standing about; [needs] a flag to be there, or is [gone] once a flag is set. */
export type Npc = { at: Spot; id: string; look: Look; needs?: string; gone?: string }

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
  /** Where the stairs up lead, above ground; [exits] for an area of rooms with ways up of their own. */
  exit?: Spot
  exits?: Record<string, Spot>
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

// ── Above ground: six screens wide, four high ───────────────────────────────

const GLADE = [
  'TTTTTTTTTTTTTTTT',
  'TT;;..T..T..TTTT',
  'T;;....WWW...,TT',
  'T.....,WEW..1..T',
  'T..T...W.W.....T',
  '...........b....',
  '.,..1.....bb....',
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
  '................',
  '..,....b.b......',
  'T....4.....,...T',
  'TT...;;.....T..T',
  'TTT...;....TTTTT',
  'TTTTTT....TTTTTT',
]
const VILLAGE = [
  'TTTTTT....TTTTTT',
  'Tmmmm.pppp..mmmT',
  'Thnhh.p..p..hnhT',
  'T.....p..p.....T',
  'T.....pppp..S..T',
  'pppppppppppppppp',
  'pppppp....pppppp',
  'T.mmmm.pp.F.F.FT',
  'T.hhnh.pp......T',
  'T......pp......T',
  'TTTTTT.pp.TTTTTT',
]
const CROSSROADS = [
  'TTTTTT....TTTTTT',
  'T.....pppp....TT',
  'T.mmmm.pp.zz.,.T',
  'T.hnhh.pp...5..T',
  'T......pp......T',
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
  '................',
  '......;;...1....',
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
  '____............',
  '_____...........',
  'ww____..........',
  'www_____.......T',
  'wwww_______....T',
  'wwwwww____wwwwww',
]
const SHORE = [
  'TTTTTT.pp.TTTTTT',
  'T.....pp.......T',
  'T..b..pp...,...T',
  'T.....pp....b..T',
  'T,....pp.......T',
  'pppppppppppppppp',
  '................',
  '______.....____T',
  'w______=_______T',
  'wwwwwww=wwwwwwww',
  'wwwwwww=wwwwwwww',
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


const GRAVEYARD = [
  'TTTTTTTTTTTTTTTT',
  'T;.######....;;T',
  'T..######.g.g..T',
  'T..###n##......T',
  'T.......,.g.g.gT',
  'T..g.g........B.',
  'T..g.g..........',
  'T.......;;..g..T',
  'T.g.g.g.;;..g..T',
  'TT.............T',
  'TTTTTT....TTTTTT',
]
const EYRIE = [
  '################',
  '#....,....######',
  '#..r.......#####',
  '#......;;...####',
  '##....;;;....xE#',
  '##...........###',
  '#...r.....,..###',
  '#..............#',
  '##..;;....r....#',
  '###...........##',
  '######....######',
]
const WINDMILL = [
  'TTTTTT....TTTTTT',
  'T.....pp.......T',
  'T.VV..pp..kkkk.T',
  'T.VV..pp..kkkk.T',
  'T.VV..pp..kkkk.T',
  'T.....pppppppppp',
  'T.mmm.pp........',
  'T.hnh.pp..kkkk.T',
  'T.....pp..kkkk.T',
  'T,....pp.......T',
  'TTTTTT.pp.TTTTTT',
]
const FENS = [
  'TTTTTT....TTTTTT',
  'T..ww..;;..ww..T',
  'T.www.;;;;.www.T',
  'T..w..;..;..w..T',
  'T....1........wT',
  '.......;;......T',
  '....;;...1.....T',
  'T.ww.....;;.ww.T',
  'T.www..1...www.T',
  'T..w........w..T',
  'TTTTTT....TTTTTT',
]
const WRECK = [
  'TTTTTT....TTTTTT',
  'T####.....;;...T',
  'T#E##..........T',
  'T#R##....,.....T',
  'T_.....JJJJ....T',
  'w_....JJJJJJ....',
  'w__....JJJJ.....',
  'ww___....3..___T',
  'www____.....___T',
  'wwww__________ww',
  'wwwwww____wwwwww',
]
const HARBOUR = [
  'TTTTTT.pp.TTTTTT',
  'T.mmm..pp..mmm.T',
  'T.hnh..pp..hnh.T',
  'T......pp......T',
  'T.F.F..pp..i...T',
  'pppppppppppppppp',
  '________________',
  '_______==_______',
  'wwuwwww==wwwwwww',
  'wwuwwww==wwwwwww',
  'wwwwwww==wwwwwww',
]
const DUNES = [
  'TTTTTTTTTTTTTTTT',
  'T__..;;____..__T',
  'T___..____;;___T',
  'T._r.____..___.T',
  'T___...__.r.___T',
  '________________',
  '________________',
  'T__;;.____..___T',
  'T___.._3__.;;__T',
  'T____.____...__T',
  'TTTTTT....TTTTTT',
]
const CLIFFS = [
  'TTTTTT....TTTTTT',
  'T....;;........#',
  'T..r.....,....##',
  'T.......;;...###',
  'T..S.........###',
  '............####',
  '...........#####',
  'T....r.....#####',
  'T##.......######',
  '###wwwwww#######',
  '################',
]
const TIDEPOOLS = [
  'wwwwww____wwwwww',
  'ww__________wwww',
  'w___ww___r____ww',
  'w__wwww___3____w',
  'w___ww_____ww__w',
  'w_________wwww__',
  'ww__C_____ww____',
  'www____3______ww',
  'wwww__ww_____www',
  'wwwww_____wwwwww',
  'wwwwwwwwwwwwwwww',
]
const SANDBAR = [
  'wwwwww____wwwwww',
  'wwww_______wwwww',
  'www___r_____wwww',
  'ww_____;;____www',
  'ww__3______S_www',
  '________________',
  '______wwww______',
  'ww____wwww___www',
  'www__wwwwww__www',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
]
const BREAKWATER = [
  'wwwwwww==wwwwwww',
  'wwwwwww==wwwwwww',
  'wwwwwww==wwwwwww',
  'wwwwwww==wwwwwww',
  'w######==######w',
  'pppppppppppppppp',
  'pppppppppppppppp',
  'w#############iw',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
]
const POINT = [
  'wwwwwww=wwwwwwww',
  'wwww___=___wwwww',
  'ww_____=_____www',
  'w__r__________ww',
  'w_____;;____r__w',
  'pppppppp________',
  'pppppppp________',
  'w___r_____3____w',
  'ww____________ww',
  'wwww______wwwwww',
  'wwwwwwwwwwwwwwww',
]

// ── Below the island: two caves found by those who look ─────────────────────

const SMUGGLERS = [
  '################',
  '#C............C#',
  '#..............#',
  '#..1...##...1..#',
  '#......##......#',
  '#..............#',
  '#.Z..........Z.#',
  '#..............#',
  '#..............#',
  '#F.....SS.....F#',
  '################',
]
const GROTTO = [
  '################',
  '#wwww......wwww#',
  '#ww..........ww#',
  '#w.....C......w#',
  '#w............w#',
  '#ww..........ww#',
  '#www........www#',
  '#..............#',
  '#..............#',
  '#F.....SS.....F#',
  '################',
]

// ── The lantern room at the top of the lighthouse, where it begins and ends ─

const LANTERN_ROOM = [
  '################',
  '#####qqqqqq#####',
  '###q........q###',
  '##q..........q##',
  '#q.....AA.....q#',
  '#q.....AA.....q#',
  '#q............q#',
  '##q..........q##',
  '###q........q###',
  '#####..dd..#####',
  '################',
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
  lamp: area('lamp', [[LANTERN_ROOM]], {
    chests: {},
    npcs: [{ at: spot(0, 0, 5, 7), id: 'moss', look: 'keeper' }],
    signs: {},
    warps: {},
  }),
  over: area('over', [
    [GRAVEYARD, GLADE, WOODS, FOOTHILLS, SPIRE, EYRIE],
    [WINDMILL, MEADOW, VILLAGE, CROSSROADS, MARSH, FENS],
    [WRECK, BEACH, HARBOUR, SHORE, DUNES, CLIFFS],
    [TIDEPOOLS, SANDBAR, BREAKWATER, POINT, COVE, ISLAND],
  ], {
    chests: { [key(spot(1, 1, 3, 3))]: 'heart', [key(spot(0, 3, 4, 6))]: 'shells' },
    npcs: [
      { at: spot(2, 1, 3, 3), id: 'baker', look: 'baker' },
      { at: spot(2, 1, 13, 3), id: 'kid', look: 'kid' },
      { at: spot(2, 1, 7, 6), id: 'gran', look: 'gran' },
      { at: spot(2, 1, 11, 8), id: 'cathome', look: 'cat', needs: 'cat' },
      { at: spot(0, 0, 4, 7), id: 'cat', look: 'cat', gone: 'cat' },
      { at: spot(3, 1, 3, 4), id: 'merchant', look: 'merchant' },
      { at: spot(2, 2, 10, 7), id: 'fisher', look: 'fisher' },
      { at: spot(0, 1, 5, 4), id: 'miller', look: 'miller' },
      { at: spot(2, 3, 11, 6), id: 'seal', look: 'seal' },
    ],
    signs: {
      [key(spot(2, 1, 12, 4))]: 'village',
      [key(spot(5, 2, 3, 4))]: 'lookout',
      [key(spot(1, 3, 11, 4))]: 'bottle',
    },
    warps: {
      [key(spot(1, 0, 8, 3))]: { area: 'well', at: spot(1, 2, 7, 8) },
      [key(spot(4, 1, 9, 2))]: { area: 'shrine', at: spot(1, 2, 7, 8) },
      [key(spot(4, 0, 7, 4))]: { area: 'spire', at: spot(1, 2, 7, 8) },
      [key(spot(0, 2, 2, 2))]: { area: 'caves', at: spot(0, 0, 7, 8) },
      [key(spot(5, 0, 14, 4))]: { area: 'caves', at: spot(1, 0, 7, 8) },
    },
  }),
  caves: area('caves', [[SMUGGLERS, GROTTO]], {
    chests: { [key(spot(0, 0, 1, 1))]: 'heart', [key(spot(0, 0, 14, 1))]: 'shells', [key(spot(1, 0, 7, 3))]: 'heart' },
    npcs: [],
    signs: {},
    warps: {},
    exits: { '0,0': spot(0, 2, 2, 3), '1,0': spot(5, 0, 13, 4) },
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
    exit: spot(1, 0, 8, 4),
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
    exit: spot(4, 1, 9, 3),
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
    exit: spot(4, 0, 7, 5),
    boss: 'hawk',
    flame: 'gale',
  }),
  tower: area('tower', [[TOWER_TOP], [TOWER_MID], [TOWER_FOOT]], {
    chests: {},
    npcs: [],
    signs: {},
    warps: {},
    exit: spot(5, 3, 7, 5),
    boss: 'king',
  }),
}

/** Where it begins: at the great lamp, the night of the storm. */
export const START: { area: AreaId; at: Spot } = { area: 'lamp', at: spot(0, 0, 9, 7) }
/** Where Wren wakes the morning after, washed up on the beach. */
export const BEACH_START: Spot = spot(1, 2, 4, 6)
/** The lighthouse's door, and where it leads once the three flames are back. */
export const LIGHTHOUSE_DOOR = spot(5, 3, 7, 4)
/** The candle on the grave of the first keeper, which Gran asks Wren to light. */
export const GRAVE_CANDLE = spot(0, 0, 14, 5)
/** Where Wren stands to set the Wick back in the lamp. */
export const LAMP_SPOT = spot(0, 0, 8, 7)
/** Which part of the island each screen above ground is. */
export const PLACES = [
  ['graveyard', 'glade', 'woods', 'foothills', 'spire', 'eyrie'],
  ['windmill', 'meadow', 'village', 'market', 'marsh', 'fens'],
  ['wreck', 'beach', 'harbour', 'shore', 'dunes', 'cliffs'],
  ['tidepools', 'sandbar', 'breakwater', 'point', 'cove', 'island'],
] as const
export type Place = (typeof PLACES)[number][number]
export const TOWER_START = spot(0, 2, 7, 8)
