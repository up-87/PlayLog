import { at, join } from '../quest/build'
import type { AreaDef, FoeDef, ItemKind, Npc, Spot, Treasure, Warp } from '../quest/engine'
import { buildOver, SPOTS } from './overworld'

/**
 * Lantern Isle's world: the island (overworld.ts), the houses of Driftwick, six caves, five
 * dungeons and the lantern room at the top of the lighthouse, where it begins and ends.
 * Rooms below are 16 × 13 tiles, joined side by side; a wall between two rooms is two tiles thick,
 * and so are its doors.
 *
 * Tiles of this world besides the shared ones (see quest/engine.ts): m roof  h wall  n door  y tower
 * W well  V windmill  g grave  f fence  z stall  u boat  e crops  i lamp post  U wreck  A the great
 * lamp  q window  d bed  j table  N shelf  % hearth  & barrel.
 */
export const SOLID = 'mhnyWVgfzueiUAqdjN%&'

export type AreaId = 'lamp' | 'over' | 'inside' | 'caves' | 'well' | 'shrine' | 'mine' | 'spire' | 'tower'
export const DUNGEONS = ['well', 'shrine', 'mine', 'spire', 'tower'] as const
export type Flame = 'ember' | 'tide' | 'stone' | 'gale'
export const FLAMES: Flame[] = ['ember', 'tide', 'stone', 'gale']

export const ITEMS: Record<string, ItemKind> = {
  sword: 'sword', shield: 'shield', lantern: 'fire', boomerang: 'boomerang', bombs: 'bomb', hook: 'hook', glove: 'glove', flippers: 'flippers',
}

export const FOES: Record<string, FoeDef> = {
  slime: { kind: 'hopper', hp: 1, damage: 1, half: 6 },
  jelly: { kind: 'hopper', hp: 3, damage: 2, half: 7, split: 'slime', speed: 0.8 },
  moth: { kind: 'flutter', hp: 1, damage: 1, half: 5, fly: true },
  crab: { kind: 'charger', hp: 3, damage: 2, half: 6, guard: 'front' },
  spitter: { kind: 'spitter', hp: 2, damage: 1, half: 6 },
  rustguard: { kind: 'knight', hp: 3, damage: 2, half: 6, guard: 'front' },
  captain: { kind: 'knight', hp: 7, damage: 2, half: 8, guard: 'front', speed: 1.15 },
  archer: { kind: 'archer', hp: 2, damage: 1, half: 6 },
  skeleton: { kind: 'skeleton', hp: 2, damage: 2, half: 6 },
  ghost: { kind: 'ghost', hp: 2, damage: 1, half: 6, ghost: true, immune: ['sword', 'thrown', 'hook', 'bomb', 'reflect'], weak: ['fire'] },
  shellback: { kind: 'shell', hp: 3, damage: 2, half: 6, guard: 'shell' },
  mole: { kind: 'burrower', hp: 2, damage: 1, half: 6 },
  wisp: { kind: 'wisp', hp: 2, damage: 1, half: 6, fly: true },
  turret: { kind: 'turret', hp: 99, damage: 1, half: 7, noCount: true },
  blade: { kind: 'blade', hp: 99, damage: 2, half: 7, noCount: true },
  mire: { kind: 'mire', hp: 10, damage: 2, half: 14, boss: true, split: 'slime' },
  sentinel: { kind: 'sentinel', hp: 6, damage: 2, half: 12, boss: true },
  wyrm: { kind: 'wyrm', hp: 6, damage: 2, half: 11, boss: true },
  hawk: { kind: 'hawk', hp: 6, damage: 2, half: 11, boss: true, fly: true },
  king: { kind: 'king', hp: 9, damage: 2, half: 10, boss: true, fly: true, split: 'ghost' },
}

// ── The lantern room ────────────────────────────────────────────────────────

const LAMP_ROOM = [
  '################',
  '#####qqqqqq#####',
  '###q........q###',
  '##q..........q##',
  '#q............q#',
  '#q.....AA.....q#',
  '#q.....AA.....q#',
  '#q............q#',
  '##q..........q##',
  '###q........q###',
  '#####......#####',
  '################',
  '################',
]

// ── Inside the houses ───────────────────────────────────────────────────────

const GRAN_HOUSE = [
  '################', '################',
  '##NN%%....d.dN##',
  '##............##',
  '##............##',
  '##...jj.......##',
  '##...jj.......##',
  '##............##',
  '##&...........##',
  '##&..........&##',
  '#######EE#######', '################', '################',
]
const BAKERY = [
  '################', '################',
  '##%%%NNNN..&&&##',
  '##............##',
  '##jjjjjjj.....##',
  '##............##',
  '##............##',
  '##.....jj.....##',
  '##.....jj.....##',
  '##&...........##',
  '#######EE#######', '################', '################',
]
const SHOP = [
  '################', '################',
  '##NNNN&&NNNN&&##',
  '##............##',
  '##.jjjjjjjjjj.##',
  '##............##',
  '##............##',
  '##............##',
  '##&&.......&&.##',
  '##............##',
  '#######EE#######', '################', '################',
]
const FISHER_HUT = [
  '################', '################',
  '##&&NN%...d...##',
  '##............##',
  '##...jj.......##',
  '##...jj.......##',
  '##............##',
  '##..........&&##',
  '##............##',
  '##&...........##',
  '#######EE#######', '################', '################',
]
const MILL_HOUSE = [
  '################', '################',
  '##&&&&%%NN.d..##',
  '##............##',
  '##..jj........##',
  '##..jj........##',
  '##............##',
  '##........&&&&##',
  '##............##',
  '##&&..........##',
  '#######EE#######', '################', '################',
]
const CHAPEL = [
  '################', '################',
  '##NN..FZZF..NN##',
  '##............##',
  '##.jj.jjjj.jj.##',
  '##............##',
  '##.jj.jjjj.jj.##',
  '##............##',
  '##.jj.....jj..##',
  '##............##',
  '#######EE#######', '################', '################',
]

// ── Six caves under the island, for those who look ──────────────────────────

const CRYPT = [
  '################',
  '#F..g..g..g...F#',
  '#..............#',
  '#..7........7..#',
  '#..............#',
  '#....ZZ..ZZ....#',
  '#....Z....Z....#',
  '#....Z.C..Z....#',
  '#....ZZ..ZZ....#',
  '#.....1........#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]
const FARM_CAVE = [
  '################',
  '################',
  '####........####',
  '###..........###',
  '###.r..C...r.###',
  '###..........###',
  '###...2......###',
  '###..........###',
  '####........####',
  '#####......#####',
  '#####......#####',
  '#####......#####',
  '#######EE#######',
]
const SMUGGLERS = [
  '################',
  '#&&..........&&#',
  '#&............C#',
  '#..1........1..#',
  '#......##......#',
  '#..k...##...k..#',
  '#..............#',
  '#.Z..........Z.#',
  '#......C.......#',
  '#..............#',
  '#k............k#',
  '#kk..........kk#',
  '#######EE#######',
]
const HOLLOW = [
  '################',
  '#ww..........ww#',
  '#w.....C......w#',
  '#..............#',
  '#...8......8...#',
  '#..............#',
  '#ww....ss....ww#',
  '#www..ssss..www#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]
const LOOKOUT_CAVE = [
  '################',
  '#..............#',
  '#....o....C....#',
  '#..............#',
  '#vvvvvvvvvvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#..............#',
  '#..............#',
  '#..2...........#',
  '#.....o........#',
  '#F............F#',
  '#######EE#######',
]
const MARROW_HUT = [
  '################',
  '################',
  '###&&NN%....d###',
  '###.........d###',
  '###..........###',
  '###...jj.....###',
  '###...jj.....###',
  '###..........###',
  '###&.........###',
  '####........####',
  '#####......#####',
  '#####......#####',
  '#######EE#######',
]

// ── The Old Well: the Ember, the lantern ────────────────────────────────────
// Foes: 1 slime 2 moth 3 crab 4 skeleton 6 blade 7 spitter.

const WELL_ENTRY = [
  '#######DD#######',
  '#F............F#',
  '#..............#',
  '#...1......1...#',
  '#..............#',
  '#..Z........Z..D',
  '#..............D',
  '#..............#',
  '#....kk..kk....#',
  '#..............#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]
const WELL_MAP = [
  '################',
  '#k.....#......k#',
  '#......#...1...#',
  '#..1...#.......#',
  '#......###..####',
  'D..............#',
  'D.......S......#',
  '#.....1........#',
  '#..####.....C..#',
  '#..#k.......#..#',
  '#..#k...1...#..#',
  '#k.##########.k#',
  '################',
]
const WELL_HUB = [
  '#######DD#######',
  '#..............#',
  '#.vv........vv.#',
  '#.vv...2....vv.#',
  '#..............#',
  'D......vv......L',
  'D......vv......L',
  '#..............#',
  '#.vv........vv.#',
  '#.vv..2.....vv.#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const WELL_BLOCK = [
  '################',
  '#....#.....2...#',
  '#.C..G.........#',
  '#....#.........#',
  '######...M.....#',
  '#..............D',
  '#..............D',
  '#..............#',
  '#.....#X#......#',
  '#.....###...1..#',
  '#..............#',
  '#..............#',
  '################',
]
const WELL_CRABS = [
  '#######DD#######',
  '#..............#',
  '#.##........##.#',
  '#.#..3....3..#.#',
  '#..............#',
  'L.......Q......#',
  'L..............#',
  '#..............#',
  '#.#..3.......#.#',
  '#.##........##.#',
  '#..............#',
  '#..............#',
  '################',
]
const WELL_HALL = [
  '#######KK#######',
  '#F............F#',
  '#..............#',
  '#...^^....^^...#',
  '#...^^....^^...#',
  'L......4.......D',
  'L..............D',
  '#...^^....^^...#',
  '#...^^....^^...#',
  '#..............#',
  '#.......S......#',
  '#F............F#',
  '#######DD#######',
]
const WELL_DARK = [
  '################',
  '#B............B#',
  '#..............#',
  '#....######....#',
  '#....#..C.#....#',
  'D....#....#....#',
  'D....##GG##....#',
  '#..............#',
  '#.2..........2.#',
  '#C.............#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const WELL_LANTERN = [
  '################',
  '#F............F#',
  '#..............#',
  '#..ZZ......ZZ..#',
  '#..............#',
  '#.....4..4.....L',
  '#..............L',
  '#.......Q......#',
  '#..ZZ......ZZ..#',
  '#.....4........#',
  '#..............#',
  '#F............F#',
  '################',
]
const WELL_BOSS = [
  '################',
  '#F............F#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#.......Y......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#F............F#',
  '#######KK#######',
]

// ── The Sunken Shrine: the Tide, the boomerang ──────────────────────────────
// Foes: 1 slime 2 spitter 3 crab 4 shellback 5 rustguard 6 blade 7 turret 8 archer.

const SHRINE_ENTRY = [
  '#######DD#######',
  '#ww..........ww#',
  '#w............w#',
  '#...2......2...#',
  '#..............#',
  'D..............D',
  'D..............D',
  '#..ss......ss..#',
  '#..ss......ss..#',
  '#..............#',
  '#w............w#',
  '#ww..........ww#',
  '#######EE#######',
]
const SHRINE_POOLS = [
  '################',
  '#C..wwwwwwww...#',
  '#...wwwwwwww...#',
  '#...ww....ww.2.#',
  '#.....ssss.....#',
  '#...ww....ww...D',
  '#...ww.1..ww...D',
  '#...wwwwwwww...#',
  '#...wwwwwwww...#',
  '#..2.ssssss....#',
  '#....wwwwww..C.#',
  '#..............#',
  '################',
]
const SHRINE_GUARD = [
  '################',
  '#7............7#',
  '#..............#',
  '#...5......5...#',
  '#..............#',
  'H.....ZZZZ.....#',
  'H.....Z..Z.....#',
  '#.....ZQ.Z.....#',
  '#.....Z..Z.....#',
  '#..............#',
  '#..............#',
  '#7............7#',
  '################',
]
const SHRINE_HUB = [
  '#######KK#######',
  '#ww..........ww#',
  '#w....w..w....w#',
  '#..8..........8#',
  '#....ww..ww....#',
  'L..............L',
  'L..............L',
  '#....ww..ww....#',
  '#..............#',
  '#w....w.Sw....w#',
  '#ww..........ww#',
  '#..............#',
  '#######DD#######',
]
const SHRINE_RANG = [
  '################',
  '#..............#',
  '#..J...........#',
  '#.......########',
  '#.......P......#',
  'L.......P..C...#',
  'L.......P......#',
  '#.......########',
  '#..............#',
  '#..5........5..#',
  '#..............#',
  '#..............#',
  '################',
]
const SHRINE_ORBS = [
  '#######DD#######',
  '#######..#######',
  '#######II#######',
  '#######..PP....#',
  '#wwwwwwwwwww...#',
  '#w.........w...L',
  '#w.....J...w...L',
  '#w.........w...#',
  '#wwwwwwwwwww...#',
  '#..............#',
  '#6............6#',
  '#..............#',
  '################',
]
const SHRINE_KEY = [
  '################',
  '#6............6#',
  '#..............#',
  '#..##......##..#',
  '#..#C......C#..#',
  '#..##......##..#',
  '#..............#',
  '#......ZZ......#',
  '#..............#',
  '#..1........1..#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const SHRINE_BOSS = [
  '################',
  '#..............#',
  '#.Z..........Z.#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#.......Y......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#.Z..........Z.#',
  '#..............#',
  '#######KK#######',
]

// ── The Rockfall Mine: the Stone flame, the bombs ───────────────────────────
// Foes: 1 mole 2 moth 3 rustguard 4 spitter 5 shellback 6 blade 7 skeleton 8 wisp 9 jelly.

const MINE_ENTRY = [
  '#######DD#######',
  '#F............F#',
  '#..............#',
  '#..r........r..#',
  '#......1.......#',
  'D..............D',
  'D..............D',
  '#..............#',
  '#..kk......kk..#',
  '#..............#',
  '#......1.......#',
  '#F............F#',
  '#######EE#######',
]
const MINE_STORE = [
  '################',
  '#..C...........#',
  '#..............#',
  '#....M.....4...#',
  '#..............#',
  '#####G######...D',
  '#......#.......D',
  '#.C....#.....X.#',
  '#......#.......#',
  '#......#....5..#',
  '#......#.......#',
  '#k....k#k.....k#',
  '################',
]
const MINE_CART = [
  '################',
  '#..............#',
  '#.===========..#',
  '#..............#',
  '#...3......3...#',
  'H..............#',
  'H......Q.......#',
  '#..............#',
  '#.===========..#',
  '#.....4........#',
  '#..............#',
  '#..............#',
  '################',
]
const MINE_HUB = [
  '#######cc#######',
  '#..............#',
  '#.##........##.#',
  '#.#....7.....#.#',
  '#..............#',
  'L......vv......L',
  'L......vv......L',
  '#..............#',
  '#.#..........#.#',
  '#.##...S....##.#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const MINE_BOMBS = [
  '#######cc#######',
  '#..............#',
  '#..k........k..#',
  '#....7....7....#',
  '#..............#',
  '#......Q.......L',
  '#..............L',
  '#....8.........#',
  '#..............#',
  '#..k........k..#',
  '#..............#',
  '#..............#',
  '################',
]
const MINE_DEEP = [
  '################',
  '#B............B#',
  '#..............#',
  '#...1......1...#',
  '#..............#',
  'L.....####.....#',
  'L.....#C.G.....#',
  '#.....####.....#',
  '#..............#',
  '#......9.......#',
  '#..............#',
  '#B............B#',
  '################',
]
const MINE_UPPER = [
  '################',
  '#..............#',
  '#..vvvv..vvvv..#',
  '#..v..v..v..v..#',
  '#..vvvv..vvvv..#',
  'D..............K',
  'D......2.......K',
  '#..vvvv..vvvv..#',
  '#..v..v..v..v..#',
  '#..vvvv..vvvv..#',
  '#..............#',
  '#..............#',
  '#######cc#######',
]
const MINE_KEY = [
  '################',
  '#..............#',
  '#.6..........6.#',
  '#..............#',
  '#....######....#',
  '#....#.C..#....D',
  '#....#....#....D',
  '#....##..##....#',
  '#..............#',
  '#..5........5..#',
  '#..............#',
  '#..............#',
  '#######cc#######',
]
const MINE_BOSS = [
  '################',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  'K..............#',
  'K......Y.......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '################',
]

// ── The Gale Spire: the Gale, the hook ──────────────────────────────────────
// Foes: 1 moth 2 archer 3 rustguard 4 wisp 5 skeleton 6 blade 7 turret 8 ghost.

const SPIRE_ENTRY = [
  '#######DD#######',
  '#F............F#',
  '#..............#',
  '#...1......1...#',
  '#..............#',
  'D......ZZ......c',
  'D......ZZ......c',
  '#..............#',
  '#..............#',
  '#..2........2..#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]
const SPIRE_PITS = [
  '################',
  '#C.vvvvvvvvvv..#',
  '#..v........v..#',
  '#v.v.vvvvvv.v..#',
  '#v...v....v.v..#',
  '#vvvvv.vv.v....D',
  '#......vv.vvv..D',
  '#.vvvvvvv...v..#',
  '#.v.......v.v..#',
  '#.v.vvvvv.v.v..#',
  '#...v...1.v....#',
  '#vvvv.........v#',
  '################',
]
const SPIRE_ARMORY = [
  '################',
  '#..............#',
  '#.ZZ........ZZ.#',
  '#..............#',
  '#....3....3....#',
  'c..............#',
  'c......Q.......#',
  '#..............#',
  '#..2........2..#',
  '#..............#',
  '#.ZZ........ZZ.#',
  '#..............#',
  '################',
]
const SPIRE_HUB = [
  '#######KK#######',
  '#..............#',
  '#.vv........vv.#',
  '#.vv..1..1..vv.#',
  '#..............#',
  'L..............L',
  'L..............L',
  '#......S.......#',
  '#.vv........vv.#',
  '#.vv........vv.#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const SPIRE_HOOK = [
  '#######DD#######',
  '#..............#',
  '#..ZZ......ZZ..#',
  '#..............#',
  '#....4....5....#',
  '#..............L',
  '#......Q.......L',
  '#..............#',
  '#....8.........#',
  '#..ZZ......ZZ..#',
  '#..............#',
  '#..............#',
  '################',
]
const SPIRE_GAP = [
  '################',
  '#....vvvvv....C#',
  '#....vvvvv.....#',
  '#....vvvvv.o...#',
  '#....vvvvv.....#',
  'L....vvvvv.....#',
  'L....vvvvv.....#',
  '#....vvvvv.....#',
  '#..o.vvvvv.....#',
  '#....vvvvv.....#',
  '#C...vvvvv.....#',
  '#....vvvvv..1..#',
  '################',
]
const SPIRE_MAP = [
  '################',
  '#7............7#',
  '#..............#',
  '#....ZZ..ZZ....#',
  '#....Z.C..Z....#',
  '#....Z....Z....#',
  '#..............#',
  '#......S.......#',
  '#..............#',
  '#..2........2..#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const SPIRE_BOSS = [
  '################',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#.......Y......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#######KK#######',
]

// ── The lighthouse: everything found, and the Drowned King at the top ───────
// Foes: 1 ghost 2 rustguard 3 wisp 4 archer 5 skeleton 6 blade 7 turret 8 shellback 9 captain.

const TOWER_FOOT = [
  '#######LL#######',
  '#F............F#',
  '#..............#',
  '#...Z......Z...#',
  '#..............#',
  'D..............D',
  'D..............D',
  '#..............#',
  '#...Z......Z...#',
  '#....S.........#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]
const TOWER_ARMS = [
  '################',
  '#7............7#',
  '#..............#',
  '#....2....2....#',
  '#..............#',
  '#..............H',
  '#......9.......H',
  '#..............#',
  '#......Q.......#',
  '#..............#',
  '#..............#',
  '#7............7#',
  '################',
]
const TOWER_STORE = [
  '################',
  '#k.k.k....k.k.k#',
  '#..............#',
  '#...8......8...#',
  '#..............#',
  'D......C.......#',
  'D..............#',
  '#..............#',
  '#....8.........#',
  '#..............#',
  '#k............k#',
  '#kk..........kk#',
  '################',
]
const TOWER_MID = [
  '#######KK#######',
  '######.........#',
  '###vJvv........#',
  '###vvvv........#',
  '###vvvv........#',
  'DP.............c',
  'DP.............c',
  '#..............#',
  '#....3....3....#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#######LL#######',
]
const TOWER_DARK = [
  '################',
  '#B............B#',
  '#..............#',
  '#....######....#',
  '#....#.C..#....#',
  '#....#....#....D',
  '#....##GG##....D',
  '#..1........1..#',
  '#..............#',
  '#......5.......#',
  '#..............#',
  '#B............B#',
  '################',
]
const TOWER_GALLERY = [
  '################',
  '#....vvvvv....6#',
  '#....vvvvv.....#',
  '#....vvvvv.....#',
  '#....vvvvv..C..#',
  'c....vvvvv.....#',
  'c....vvvvv.o...#',
  '#....vvvvv.....#',
  '#..o.vvvvv.....#',
  '#....vvvvv.....#',
  '#....vvvvv.....#',
  '#6...vvvvv.....#',
  '################',
]
const TOWER_TOP = [
  '################',
  '#F............F#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#.......Y......#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#F............F#',
  '#######KK#######',
]

// ── Putting it together ─────────────────────────────────────────────────────

const k = (s: Spot) => `${s.col},${s.row}`
const below = (s: Spot): Spot => ({ col: s.col, row: s.row + 1 })

/** Both tiles of a way out at the foot of the room [cx], [cy] lead to [to]. */
function exitOf(cx: number, cy: number, to: Warp, row = 12): Record<string, Warp> {
  return { [k(at(cx, cy, 7, row))]: to, [k(at(cx, cy, 8, row))]: to }
}
const out = (s: Spot): Warp => ({ area: 'over', at: below(s), dir: 'down' })
const into = (area: AreaId, cx: number, cy: number): Warp => ({ area, at: at(cx, cy, 7, 10), dir: 'up' })
const houseIn = (cx: number): Warp => ({ area: 'inside', at: at(cx, 0, 7, 9), dir: 'up' })

function area(id: AreaId, tiles: string[], rest: Partial<AreaDef> = {}): AreaDef {
  return { id, tiles, legend: {}, chests: {}, npcs: [], signs: {}, warps: {}, ...rest }
}
const chests = (list: [Spot, Treasure][]) => Object.fromEntries(list.map(([s, t]) => [k(s), t]))

const D = SPOTS.doors
const npc = (id: string, s: Spot, look = id, more: Partial<Npc> = {}): Npc => ({ at: s, id, look, ...more })

export const AREAS: Record<AreaId, AreaDef> = {
  lamp: area('lamp', join([[LAMP_ROOM]]), { npcs: [npc('moss', at(0, 0, 5, 8), 'keeper')] }),
  over: area('over', buildOver(), {
    open: true,
    legend: { 1: 'slime', 2: 'moth', 3: 'crab', 4: 'spitter', 5: 'rustguard', 6: 'archer', 7: 'skeleton', 8: 'shellback', 9: 'mole' },
    chests: chests([[{ col: 56, row: 24 }, 'piece']]),
    npcs: [
      npc('pip', { col: 60, row: 43 }, 'kid'),
      npc('brann', { col: 63, row: 54 }, 'fisher'),
      npc('fennick', { col: 52, row: 31 }, 'angler'),
      npc('wynn', { col: 106, row: 50 }, 'lookout'),
      npc('seal', { col: 44, row: 55 }, 'seal'),
      npc('cat', { col: 25, row: 18 }, 'cat', { gone: 'cat' }),
      npc('cathome', { col: 54, row: 43 }, 'cat', { needs: 'cat' }),
      npc('alder', { col: 23, row: 10 }, 'spirit', { needs: 'grave', gone: 'alderGone' }),
      npc('guard', { col: 77, row: 43 }, 'watch', { gone: 'thornsBurnt' }),
    ],
    signs: {
      [k({ col: 60, row: 38 })]: 'village',
      [k({ col: 86, row: 43 })]: 'murk',
      [k({ col: 109, row: 49 })]: 'lookout',
    },
    warps: {
      [k(SPOTS.wellDoor)]: into('well', 1, 3),
      [k(SPOTS.shrineDoor)]: into('shrine', 1, 2),
      [k(SPOTS.mineDoor)]: into('mine', 1, 2),
      [k(SPOTS.spireDoor)]: into('spire', 1, 2),
      [k(SPOTS.crypt)]: into('caves', 0, 0),
      [k(SPOTS.farmCave)]: into('caves', 1, 0),
      [k(SPOTS.smugglers)]: into('caves', 2, 0),
      [k(SPOTS.hollow)]: into('caves', 3, 0),
      [k(SPOTS.lookout)]: into('caves', 4, 0),
      [k(SPOTS.marrow)]: into('caves', 5, 0),
      [k(D.gran)]: houseIn(0),
      [k(D.bakery)]: houseIn(1),
      [k(D.shop)]: houseIn(2),
      [k(D.fisher)]: houseIn(3),
      [k(D.miller)]: houseIn(4),
      [k(D.chapel)]: houseIn(5),
    },
  }),
  inside: area('inside', join([[GRAN_HOUSE, BAKERY, SHOP, FISHER_HUT, MILL_HOUSE, CHAPEL]]), {
    npcs: [
      npc('gran', at(0, 0, 9, 5)),
      npc('hazel', at(1, 0, 5, 3), 'baker'),
      npc('tamsin', at(2, 0, 7, 3), 'merchant'),
      npc('nell', at(3, 0, 10, 5), 'netmaker'),
      npc('ansel', at(4, 0, 9, 4), 'miller'),
      npc('ilse', at(5, 0, 7, 3), 'sister'),
    ],
    warps: {
      ...exitOf(0, 0, out(D.gran), 10), ...exitOf(1, 0, out(D.bakery), 10), ...exitOf(2, 0, out(D.shop), 10),
      ...exitOf(3, 0, out(D.fisher), 10), ...exitOf(4, 0, out(D.miller), 10), ...exitOf(5, 0, out(D.chapel), 10),
    },
  }),
  caves: area('caves', join([[CRYPT, FARM_CAVE, SMUGGLERS, HOLLOW, LOOKOUT_CAVE, MARROW_HUT]]), {
    legend: { 1: 'ghost', 2: 'moth', 7: 'skeleton', 8: 'shellback' },
    chests: chests([
      [at(0, 0, 7, 7), 'piece'], [at(1, 0, 7, 4), 'piece'], [at(2, 0, 14, 2), 'shells'], [at(2, 0, 7, 8), 'piece'],
      [at(3, 0, 7, 2), 'piece'], [at(4, 0, 10, 2), 'piece'],
    ]),
    npcs: [npc('marrow', at(5, 0, 9, 4), 'hermit')],
    warps: {
      ...exitOf(0, 0, out(SPOTS.crypt)), ...exitOf(1, 0, out(SPOTS.farmCave)), ...exitOf(2, 0, out(SPOTS.smugglers)),
      ...exitOf(3, 0, out(SPOTS.hollow)), ...exitOf(4, 0, out(SPOTS.lookout)), ...exitOf(5, 0, out(SPOTS.marrow)),
    },
    dark: [at(0, 0, 3, 3)],
  }),
  well: area('well', join([
    [null, WELL_BOSS, null],
    [WELL_LANTERN, WELL_HALL, WELL_DARK],
    [WELL_BLOCK, WELL_HUB, WELL_CRABS],
    [null, WELL_ENTRY, WELL_MAP],
  ]), {
    dungeon: true,
    legend: { 1: 'slime', 2: 'moth', 3: 'crab', 4: 'skeleton', 6: 'blade', 7: 'spitter' },
    chests: chests([[at(2, 3, 12, 8), 'map'], [at(0, 2, 2, 2), 'key'], [at(2, 1, 1, 9), 'key'], [at(2, 2, 8, 5), 'compass'], [at(0, 1, 8, 7), 'lantern'], [at(2, 1, 8, 4), 'bosskey']]),
    signs: { [k(at(2, 3, 8, 6))]: 'well1', [k(at(1, 1, 8, 10))]: 'well2' },
    warps: exitOf(1, 3, out(SPOTS.wellDoor)),
    dark: [at(2, 1, 3, 9)],
    boss: 'mire',
    prize: 'ember',
  }),
  shrine: area('shrine', join([
    [SHRINE_KEY, SHRINE_BOSS, null],
    [SHRINE_ORBS, SHRINE_HUB, SHRINE_RANG],
    [SHRINE_POOLS, SHRINE_ENTRY, SHRINE_GUARD],
  ]), {
    dungeon: true,
    legend: { 1: 'slime', 2: 'spitter', 3: 'crab', 4: 'shellback', 5: 'rustguard', 6: 'blade', 7: 'turret', 8: 'archer' },
    chests: chests([[at(0, 2, 1, 1), 'map'], [at(0, 2, 13, 10), 'key'], [at(2, 2, 7, 7), 'key'], [at(2, 1, 11, 5), 'boomerang'], [at(0, 0, 4, 4), 'bosskey'], [at(0, 0, 11, 4), 'compass']]),
    signs: { [k(at(1, 1, 8, 9))]: 'shrine1' },
    warps: exitOf(1, 2, out(SPOTS.shrineDoor)),
    boss: 'sentinel',
    prize: 'tide',
  }),
  mine: area('mine', join([
    [MINE_KEY, MINE_UPPER, MINE_BOSS],
    [MINE_BOMBS, MINE_HUB, MINE_DEEP],
    [MINE_STORE, MINE_ENTRY, MINE_CART],
  ]), {
    dungeon: true,
    legend: { 1: 'mole', 2: 'moth', 3: 'rustguard', 4: 'spitter', 5: 'shellback', 6: 'blade', 7: 'skeleton', 8: 'wisp', 9: 'jelly' },
    chests: chests([[at(0, 2, 3, 1), 'map'], [at(0, 2, 2, 7), 'key'], [at(2, 2, 7, 6), 'key'], [at(0, 1, 7, 5), 'bombs'], [at(2, 1, 7, 6), 'compass'], [at(0, 0, 7, 5), 'bosskey']]),
    signs: { [k(at(1, 1, 7, 9))]: 'mine1' },
    warps: exitOf(1, 2, out(SPOTS.mineDoor)),
    dark: [at(2, 1, 3, 3)],
    boss: 'wyrm',
    prize: 'stone',
  }),
  spire: area('spire', join([
    [SPIRE_MAP, SPIRE_BOSS, null],
    [SPIRE_HOOK, SPIRE_HUB, SPIRE_GAP],
    [SPIRE_PITS, SPIRE_ENTRY, SPIRE_ARMORY],
  ]), {
    dungeon: true,
    legend: { 1: 'moth', 2: 'archer', 3: 'rustguard', 4: 'wisp', 5: 'skeleton', 6: 'blade', 7: 'turret', 8: 'ghost' },
    chests: chests([[at(0, 2, 1, 1), 'key'], [at(2, 2, 7, 6), 'key'], [at(0, 1, 7, 6), 'hook'], [at(2, 1, 14, 1), 'bosskey'], [at(2, 1, 1, 10), 'compass'], [at(0, 0, 7, 4), 'map']]),
    signs: { [k(at(1, 1, 7, 7))]: 'spire1', [k(at(0, 0, 7, 7))]: 'spire2' },
    warps: exitOf(1, 2, out(SPOTS.spireDoor)),
    boss: 'hawk',
    prize: 'gale',
  }),
  tower: area('tower', join([
    [null, TOWER_TOP, null],
    [TOWER_DARK, TOWER_MID, TOWER_GALLERY],
    [TOWER_ARMS, TOWER_FOOT, TOWER_STORE],
  ]), {
    dungeon: true,
    legend: { 1: 'ghost', 2: 'rustguard', 3: 'wisp', 4: 'archer', 5: 'skeleton', 6: 'blade', 7: 'turret', 8: 'shellback', 9: 'captain' },
    chests: chests([[at(0, 2, 7, 8), 'key'], [at(2, 2, 7, 5), 'map'], [at(0, 1, 7, 4), 'compass'], [at(2, 1, 12, 4), 'bosskey']]),
    signs: { [k(at(1, 2, 5, 9))]: 'tower1' },
    warps: exitOf(1, 2, out(SPOTS.lighthouseDoor)),
    dark: [at(0, 1, 3, 8)],
    boss: 'king',
  }),
}

/** Where it begins: at the great lamp, the night of the storm. */
export const START = { area: 'lamp' as const, at: at(0, 0, 9, 8), dir: 'up' as const }
export const BEACH_START = SPOTS.beach
export const LAMP_SPOT = at(0, 0, 8, 7)
export const TOWER_START = into('tower', 1, 2)

/** Which part of the island a tile above ground lies in, for the name shown on arrival. */
export function placeOf(col: number, row: number): string {
  if (col >= 83 && row >= 20 && row <= 46) return 'murk'
  if (col >= 84 && row < 20) return 'crags'
  if (col >= 51 && col < 84 && row < 20) return 'foothills'
  if (col >= 79 && row >= 47) return row >= 57 || col >= 112 && row >= 53 ? 'lighthouse' : 'cove'
  if (col < 28 && row < 21) return 'graveyard'
  if (col < 28 && row < 47) return 'farm'
  if (col < 28) return 'wreck'
  if (col < 47 && row < 28) return 'glade'
  if (col >= 46 && col < 67 && row >= 20 && row < 31) return 'lake'
  if (row >= 48 && col < 48) return 'beach'
  if (row >= 49) return 'harbour'
  return 'village'
}
