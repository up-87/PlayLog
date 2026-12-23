import { at, join } from '../quest/build'
import type { AreaDef, FoeDef, ItemKind, Npc, Spot, Treasure, Warp } from '../quest/engine'
import { buildGrid, SPOTS } from './overworld'

/**
 * Kernel Quest's world: the Grid (overworld.ts), Sudo's booth and the Archivist's study, two
 * caves, and four sectors below, each cut into rooms of 16 × 13 tiles joined side by side (walls
 * and doors between them two tiles thick).
 *
 * Tiles of this world besides the shared ones (quest/engine.ts): m server roof  h server wall
 * n door  z stall  j desk  N rack  d sleep pod  & crate  q screen.
 */
export const SOLID = 'mhnzjNd&q'

export type AreaId = 'over' | 'inside' | 'caves' | 'cache' | 'archive' | 'firewall' | 'kernel'
export const SECTORS = ['cache', 'archive', 'firewall', 'kernel'] as const
export type Chip = 'logic' | 'memory' | 'power'
export const CHIPS: Chip[] = ['logic', 'memory', 'power']

export const ITEMS: Record<string, ItemKind> = {
  blade: 'sword', checksum: 'shield', ping: 'boomerang', bombs: 'bomb', pointer: 'hook', grip: 'glove', codec: 'flippers',
}

export const FOES: Record<string, FoeDef> = {
  bug: { kind: 'hopper', hp: 1, damage: 1, half: 6 },
  spam: { kind: 'flutter', hp: 1, damage: 1, half: 5, fly: true },
  worm: { kind: 'charger', hp: 3, damage: 2, half: 6, guard: 'front' },
  watcher: { kind: 'spitter', hp: 2, damage: 1, half: 6 },
  virus: { kind: 'knight', hp: 3, damage: 2, half: 6, guard: 'front' },
  trojan: { kind: 'knight', hp: 7, damage: 2, half: 8, guard: 'front', speed: 1.15 },
  spider: { kind: 'archer', hp: 2, damage: 1, half: 6 },
  zombie: { kind: 'skeleton', hp: 2, damage: 2, half: 6 },
  glitch: { kind: 'ghost', hp: 2, damage: 1, half: 6, ghost: true, immune: ['thrown', 'hook', 'bomb'], weak: ['beam'] },
  locker: { kind: 'shell', hp: 3, damage: 2, half: 6, guard: 'shell' },
  spark: { kind: 'wisp', hp: 2, damage: 1, half: 6, fly: true },
  turret: { kind: 'turret', hp: 99, damage: 1, half: 7, noCount: true },
  blade: { kind: 'blade', hp: 99, damage: 2, half: 7, noCount: true },
  overflow: { kind: 'sentinel', hp: 6, damage: 2, half: 12, boss: true },
  crawler: { kind: 'wyrm', hp: 6, damage: 2, half: 11, boss: true },
  rootkit: { kind: 'hawk', hp: 6, damage: 2, half: 11, boss: true, fly: true },
  null: { kind: 'king', hp: 9, damage: 2, half: 10, boss: true, fly: true, split: 'glitch' },
}

// ── Inside ──────────────────────────────────────────────────────────────────

const BOOTH = [
  '################', '################',
  '##qqqqNN..NNqq##',
  '##............##',
  '##..jjjj......##',
  '##............##',
  '##........d...##',
  '##........d...##',
  '##&..........&##',
  '##&&........&&##',
  '#######EE#######', '################', '################',
]
const STUDY = [
  '################', '################',
  '##NNNNqqqqNNNN##',
  '##............##',
  '##.N.N....N.N.##',
  '##.N.N....N.N.##',
  '##............##',
  '##....jjjj....##',
  '##............##',
  '##&..........&##',
  '#######EE#######', '################', '################',
]

// ── Caves ───────────────────────────────────────────────────────────────────

const JUNK_CAVE = [
  '################',
  '#&&..........&&#',
  '#&.....C......&#',
  '#..1........1..#',
  '#..............#',
  '#..kk......kk..#',
  '#..............#',
  '#......2.......#',
  '#..............#',
  '#k............k#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]
const LOST_CAVE = [
  '################',
  '#F............F#',
  '#....o......C..#',
  '#..............#',
  '#vvvvvvvvvvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#..............#',
  '#..1.......o...#',
  '#..............#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]

// ── Sector 1, the Cache: the ping ───────────────────────────────────────────
// Foes: 1 bug 2 spam 3 worm 4 watcher 6 blade 7 turret.

const CACHE_ENTRY = [
  '#######DD#######',
  '#F............F#',
  '#..............#',
  '#..Z...1....Z..#',
  '#..............#',
  'D..............L',
  'D..............L',
  '#..............#',
  '#...k......k...#',
  '#..............#',
  '#..........1...#',
  '#F............F#',
  '#######EE#######',
]
const CACHE_MAP = [
  '################',
  '#C.....#.......#',
  '#......#.......#',
  '#......#...M...#',
  '####G###.......#',
  '#..............D',
  '#..............D',
  '#..............#',
  '#..........X...#',
  '#..............#',
  '#..C...4.......#',
  '#..............#',
  '################',
]
const CACHE_PING = [
  '################',
  '#7............7#',
  '#..............#',
  '#...3......3...#',
  '#..............#',
  'H.....ZZZZ.....#',
  'H.....Z..Z.....#',
  '#.....ZQ.Z.....#',
  '#.....Z..Z.....#',
  '#..............#',
  '#......3.......#',
  '#7............7#',
  '################',
]
const CACHE_HUB = [
  '#######KK#######',
  '#..............#',
  '#.vv..^^^^..vv.#',
  '#.vv........vv.#',
  '#......2.......#',
  'D..............D',
  'D..............D',
  '#..............#',
  '#.vv........vv.#',
  '#.vv...S....vv.#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const CACHE_ORB = [
  '#######LL#######',
  '#....#.........#',
  '#.C..P.........#',
  '#....#.........#',
  '######.........#',
  '#..............D',
  '#..............D',
  '#..............#',
  '#.........J....#',
  '#..2........2..#',
  '#..............#',
  '#6............6#',
  '################',
]
const CACHE_DARK = [
  '################',
  '#B............B#',
  '#..............#',
  '#....######....#',
  '#....#.C..#....#',
  'D....#....#....#',
  'D....##GG##....#',
  '#..............#',
  '#.1..........1.#',
  '#..............#',
  '#B............B#',
  '#..............#',
  '################',
]
const CACHE_KEYROOM = [
  '################',
  '#6............6#',
  '#..............#',
  '#..##......##..#',
  '#..#C......C#..#',
  '#..##......##..#',
  '#..............#',
  '#......ZZ......#',
  '#..............#',
  '#..4........4..#',
  '#..............#',
  '#..............#',
  '#######LL#######',
]
const CACHE_BOSS = [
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

// ── Sector 2, the Archive: fork bombs ───────────────────────────────────────
// Foes: 1 bug 2 spider 3 virus 4 locker 5 zombie 6 blade 7 turret 8 glitch.

const ARCHIVE_ENTRY = [
  '#######DD#######',
  '#F............F#',
  '#..............#',
  '#..N..N..N..N..#',
  '#..N..N..N..N..#',
  'D..............D',
  'D..............D',
  '#..N..N..N..N..#',
  '#..N..N..N..N..#',
  '#..............#',
  '#..........1...#',
  '#F............F#',
  '#######EE#######',
]
const ARCHIVE_STACKS = [
  '################',
  '#....v....v..C.#',
  '#.vv.v.vv.v.vv.#',
  '#.......v......#',
  '#vv.vvvvvvvvvvv#',
  '#......v.......D',
  '#..v...v...v...D',
  '#.vvvvvvvvvvvv.#',
  '#..............#',
  '#vvvvvvvvvvvv..#',
  '#....v....v....#',
  '#.1..v.........#',
  '################',
]
const ARCHIVE_ORBS = [
  '################',
  '#..............#',
  '#.....J........#',
  '#..............#',
  '#####IIII#######',
  'D..............#',
  'D......2.......#',
  '#..............#',
  '#####PPPP#######',
  '#..............#',
  '#.....C...C....#',
  '#..............#',
  '################',
]
const ARCHIVE_HUB = [
  '#######KK#######',
  '#..............#',
  '#.NN........NN.#',
  '#.NN..5..5..NN.#',
  '#..............#',
  'L..............L',
  'L..............L',
  '#......S.......#',
  '#.NN........NN.#',
  '#.NN........NN.#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const ARCHIVE_BOMBS = [
  '#######cc#######',
  '#..............#',
  '#..k........k..#',
  '#....5....5....#',
  '#..............#',
  'H......Q.......#',
  'H..............#',
  '#....8.........#',
  '#..............#',
  '#..k........k..#',
  '#..............#',
  '#..............#',
  '################',
]
const ARCHIVE_GALLERY = [
  '################',
  '#7............7#',
  '#..............#',
  '#...##....##...#',
  '#...#C....C#...#',
  '#...##....##...#',
  '#..............#',
  '#..............#',
  '#....4....4....#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#######cc#######',
]
const ARCHIVE_SHELVES = [
  '#######DD#######',
  '#..............#',
  '#.NNNN....NNNN.#',
  '#..............#',
  '#.NNNN.C..NNNN.#',
  '#..............L',
  '#.NNNN....NNNN.L',
  '#..............#',
  '#....8....2....#',
  '#..............#',
  '#.NNNN....NNNN.#',
  '#..............#',
  '################',
]
const ARCHIVE_KEYROOM = [
  '################',
  '#..............#',
  '#..C...........#',
  '#..............#',
  '####G######....#',
  '#..........#...#',
  '#....M.....#...#',
  '#..........#...#',
  '#..........#...#',
  '#....X.........#',
  '#..........2...#',
  '#..............#',
  '#######DD#######',
]
const ARCHIVE_BOSS = [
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

// ── Sector 3, the Firewall: the pointer ─────────────────────────────────────
// Foes: 1 spark 2 spider 3 virus 4 watcher 5 zombie 6 blade 7 turret 8 glitch 9 trojan.

const FIRE_ENTRY = [
  '#######LL#######',
  '#F............F#',
  '#..............#',
  '#..^^......^^..#',
  '#..............#',
  'D..............D',
  'D..............D',
  '#..............#',
  '#..^^......^^..#',
  '#..............#',
  '#..........1...#',
  '#F............F#',
  '#######EE#######',
]
const FIRE_GUARD = [
  '################',
  '#7............7#',
  '#..............#',
  '#....3....3....#',
  '#..............#',
  'H..............#',
  'H......9.......#',
  '#..............#',
  '#......Q.......#',
  '#..............#',
  '#..............#',
  '#7............7#',
  '################',
]
const FIRE_PORTS = [
  '################',
  '#^^^^^^^^^^^^^^#',
  '#..............#',
  '#.C............#',
  '#..............#',
  '#....^^^^^^....D',
  '#....^....^....D',
  '#....^.4..^....#',
  '#....^....^....#',
  '#..............#',
  '#..............#',
  '#^^^^^^^^^^^^^^#',
  '################',
]
const FIRE_HUB = [
  '#######KK#######',
  '#..............#',
  '#.^^........^^.#',
  '#.^^..1..1..^^.#',
  '#..............#',
  'D..............L',
  'D..............L',
  '#......S.......#',
  '#.^^........^^.#',
  '#.^^........^^.#',
  '#..............#',
  '#..............#',
  '#######LL#######',
]
const FIRE_PITS = [
  '#######DD#######',
  '#..............#',
  '#.######.......#',
  '#.#..C.c.......#',
  '#.######.......#',
  '#..............D',
  '#vvvvvvvvvvvvv.D',
  '#vvvvvvvvvvvvv.#',
  '#vvvvvvvvvvvvv.#',
  '#..............#',
  '#.Q.....o......#',
  '#......5.......#',
  '################',
]
const FIRE_WIRES = [
  '#######DD#######',
  '#..............#',
  '#..^^^^..^^^^..#',
  '#..............#',
  '#....4....4....#',
  'L..............#',
  'L..............#',
  '#..^^^^..^^^^..#',
  '#..............#',
  '#......8.......#',
  '#..............#',
  '#..............#',
  '################',
]
const FIRE_KEYROOM = [
  '################',
  '#.............C#',
  '#..o...........#',
  '#..............#',
  '#vvvvvvvvvvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#vvvvvvvvvvvvvv#',
  '#..............#',
  '#C..........o..#',
  '#..............#',
  '#......2.......#',
  '#######DD#######',
]
const FIRE_MAP = [
  '################',
  '#7............7#',
  '#..............#',
  '#....ZZ..ZZ....#',
  '#....Z.C..Z....#',
  '#....Z....Z....#',
  '#..............#',
  '#..............#',
  '#..2........2..#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#######DD#######',
]
const FIRE_BOSS = [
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

// ── The Kernel: everything found, and Null at the core ──────────────────────
// Foes: 1 glitch 2 virus 3 spark 4 spider 5 zombie 6 blade 7 turret 8 locker 9 trojan.

const CORE_FOOT = [
  '#######LL#######',
  '#F............F#',
  '#..............#',
  '#...Z......Z...#',
  '#..............#',
  'H..............D',
  'H..............D',
  '#..............#',
  '#...Z......Z...#',
  '#....S.........#',
  '#..............#',
  '#F............F#',
  '#######EE#######',
]
const CORE_ARMS = [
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
const CORE_STORE = [
  '################',
  '#&.&.&....&.&.&#',
  '#..............#',
  '#...8......8...#',
  '#..............#',
  'D......C.......#',
  'D..............#',
  '#..............#',
  '#....8.........#',
  '#..............#',
  '#&............&#',
  '#&&..........&&#',
  '################',
]
const CORE_MID = [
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
const CORE_NODES = [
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
const CORE_GAP = [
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
const CORE_TOP = [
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

function exitOf(cx: number, cy: number, to: Warp, row = 12): Record<string, Warp> {
  return { [k(at(cx, cy, 7, row))]: to, [k(at(cx, cy, 8, row))]: to }
}
const out = (s: Spot): Warp => ({ area: 'over', at: below(s), dir: 'down' })
const into = (area: AreaId, cx: number, cy: number): Warp => ({ area, at: at(cx, cy, 7, 10), dir: 'up' })
const roomIn = (cx: number): Warp => ({ area: 'inside', at: at(cx, 0, 7, 9), dir: 'up' })

function area(id: AreaId, tiles: string[], rest: Partial<AreaDef> = {}): AreaDef {
  return { id, tiles, legend: {}, chests: {}, npcs: [], signs: {}, warps: {}, ...rest }
}
const chests = (list: [Spot, Treasure][]) => Object.fromEntries(list.map(([s, t]) => [k(s), t]))
const npc = (id: string, s: Spot, look = id, more: Partial<Npc> = {}): Npc => ({ at: s, id, look, ...more })

export const AREAS: Record<AreaId, AreaDef> = {
  over: area('over', buildGrid(), {
    open: true,
    legend: { 1: 'bug', 2: 'spam', 3: 'worm', 4: 'watcher', 5: 'virus', 6: 'glitch' },
    chests: chests([[SPOTS.poolChest, 'piece'], [SPOTS.ledgeChest, 'piece']]),
    npcs: [
      npc('vendor', { col: 66, row: 34 }),
      npc('cron', { col: 45, row: 36 }),
      npc('fork', { col: 57, row: 38 }),
      npc('mouse', { col: 20, row: 15 }, 'mouse', { gone: 'mouse' }),
      npc('mousehome', { col: 58, row: 39 }, 'mouse', { needs: 'mouse' }),
      npc('kilo', { col: 74, row: 27 }),
      npc('defrag', { col: 45, row: 18 }),
      npc('porter', { col: 16, row: 24 }, 'porter', { gone: 'blue:over' }),
    ],
    signs: { [k({ col: 47, row: 30 })]: 'plaza', [k({ col: 66, row: 36 })]: 'bazaar', [k({ col: 44, row: 38 })]: 'south' },
    warps: {
      [k(SPOTS.cacheDoor)]: into('cache', 1, 2),
      [k(SPOTS.archiveDoor)]: into('archive', 1, 2),
      [k(SPOTS.firewallDoor)]: into('firewall', 1, 2),
      [k(SPOTS.junkCave)]: into('caves', 0, 0),
      [k(SPOTS.lostCave)]: into('caves', 1, 0),
      [k(SPOTS.sudoDoor)]: roomIn(0),
      [k(SPOTS.studyDoor)]: roomIn(1),
    },
  }),
  inside: area('inside', join([[BOOTH, STUDY]]), {
    npcs: [npc('sudo', at(0, 0, 7, 5)), npc('archivist', at(1, 0, 7, 3))],
    warps: { ...exitOf(0, 0, out(SPOTS.sudoDoor), 10), ...exitOf(1, 0, out(SPOTS.studyDoor), 10) },
  }),
  caves: area('caves', join([[JUNK_CAVE, LOST_CAVE]]), {
    legend: { 1: 'bug', 2: 'spam' },
    chests: chests([[at(0, 0, 7, 2), 'piece'], [at(1, 0, 12, 2), 'piece']]),
    warps: { ...exitOf(0, 0, out(SPOTS.junkCave)), ...exitOf(1, 0, out(SPOTS.lostCave)) },
  }),
  cache: area('cache', join([
    [CACHE_KEYROOM, CACHE_BOSS, null],
    [CACHE_ORB, CACHE_HUB, CACHE_DARK],
    [CACHE_MAP, CACHE_ENTRY, CACHE_PING],
  ]), {
    dungeon: true,
    legend: { 1: 'bug', 2: 'spam', 3: 'worm', 4: 'watcher', 6: 'blade', 7: 'turret' },
    chests: chests([[at(0, 2, 1, 1), 'key'], [at(0, 2, 3, 10), 'map'], [at(2, 2, 7, 7), 'ping'], [at(0, 1, 2, 2), 'key'], [at(2, 1, 7, 4), 'bosskey'], [at(0, 0, 4, 4), 'compass'], [at(0, 0, 11, 4), 'piece']]),
    signs: { [k(at(1, 1, 7, 9))]: 'cache1' },
    warps: exitOf(1, 2, out(SPOTS.cacheDoor)),
    dark: [at(2, 1, 3, 8)],
    boss: 'overflow',
    prize: 'logic',
  }),
  archive: area('archive', join([
    [ARCHIVE_KEYROOM, ARCHIVE_BOSS, ARCHIVE_GALLERY],
    [ARCHIVE_SHELVES, ARCHIVE_HUB, ARCHIVE_BOMBS],
    [ARCHIVE_STACKS, ARCHIVE_ENTRY, ARCHIVE_ORBS],
  ]), {
    dungeon: true,
    legend: { 1: 'bug', 2: 'spider', 3: 'virus', 4: 'locker', 5: 'zombie', 6: 'blade', 7: 'turret', 8: 'glitch' },
    chests: chests([[at(0, 2, 13, 1), 'key'], [at(2, 2, 6, 10), 'key'], [at(2, 2, 10, 10), 'shells'], [at(2, 1, 7, 5), 'bombs'], [at(2, 0, 5, 4), 'bosskey'], [at(2, 0, 10, 4), 'piece'], [at(0, 1, 7, 4), 'map'], [at(0, 0, 3, 2), 'compass']]),
    signs: { [k(at(1, 1, 7, 7))]: 'archive1' },
    warps: exitOf(1, 2, out(SPOTS.archiveDoor)),
    dark: [at(0, 1, 7, 8)],
    boss: 'crawler',
    prize: 'memory',
  }),
  firewall: area('firewall', join([
    [FIRE_MAP, FIRE_BOSS, FIRE_KEYROOM],
    [FIRE_PITS, FIRE_HUB, FIRE_WIRES],
    [FIRE_PORTS, FIRE_ENTRY, FIRE_GUARD],
  ]), {
    dungeon: true,
    legend: { 1: 'spark', 2: 'spider', 3: 'virus', 4: 'watcher', 5: 'zombie', 6: 'blade', 7: 'turret', 8: 'glitch', 9: 'trojan' },
    chests: chests([[at(2, 2, 7, 8), 'key'], [at(0, 2, 2, 3), 'map'], [at(0, 1, 2, 10), 'pointer'], [at(0, 1, 5, 3), 'key'], [at(2, 0, 14, 1), 'bosskey'], [at(2, 0, 1, 9), 'piece'], [at(0, 0, 7, 4), 'compass']]),
    signs: { [k(at(1, 1, 7, 7))]: 'firewall1' },
    warps: exitOf(1, 2, out(SPOTS.firewallDoor)),
    boss: 'rootkit',
    prize: 'power',
  }),
  kernel: area('kernel', join([
    [null, CORE_TOP, null],
    [CORE_NODES, CORE_MID, CORE_GAP],
    [CORE_ARMS, CORE_FOOT, CORE_STORE],
  ]), {
    dungeon: true,
    legend: { 1: 'glitch', 2: 'virus', 3: 'spark', 4: 'spider', 5: 'zombie', 6: 'blade', 7: 'turret', 8: 'locker', 9: 'trojan' },
    chests: chests([[at(0, 2, 7, 8), 'key'], [at(2, 2, 7, 5), 'map'], [at(0, 1, 7, 4), 'compass'], [at(2, 1, 12, 4), 'bosskey']]),
    signs: { [k(at(1, 2, 5, 9))]: 'kernel1' },
    warps: exitOf(1, 2, out(SPOTS.kernelDoor)),
    dark: [at(0, 1, 3, 8)],
    boss: 'null',
  }),
}

export const START = { area: 'over' as const, at: SPOTS.start, dir: 'up' as const }
export const KERNEL_START = into('kernel', 1, 2)

/** Which part of the Grid a tile lies in, for the name shown on arrival. */
export function placeOf(col: number, row: number): string {
  if (col >= 34 && col <= 61 && row < 17) return 'isle'
  if (col < 34 && row < 22) return 'archiveYard'
  if (col >= 62 && row < 26) return 'burnt'
  if (col < 17 && row >= 22 && row < 36) return 'spring'
  if (col < 30 && row >= 36) return 'junk'
  if (col >= 60 && row >= 26 && row < 42) return 'bazaar'
  if (col >= 60) return 'lost'
  if (row < 30) return 'traces'
  return 'plaza'
}
