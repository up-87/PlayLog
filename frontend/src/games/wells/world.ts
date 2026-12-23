import type { FoeId, Ground, WispId, ItemId } from './data'

/**
 * Wellsong's places, built by hand: each a grid of letters and what stands on it.
 *
 * Ground: `.` grass, `,` flowers, `:` path, `_` sand, `=` bridge or pier, `h` wooden floor, `r` rug,
 * `o` stone floor, `O` worn floor, `i` ice, `X` a plate, `S` stairs, `D` a door, `C` a cave mouth,
 * `n` low wood (the world map).
 * Blocking: `T` tree, `t` pine, `#` rock, `^` mountain, `~` deep water, `q` shallow water (frozen
 * by Chill into ice), `%` lava (a pillar shifted in cools it), `W` wall, `H` house wall, `Z` a
 * building drawn over it, `F` fence, `B` shelf, `b` bed, `k` counter, `c` barrel, `p` pot plant,
 * `L` lamp, `*` crystal, `R` rubble, `v` pit, `Y` a wellstone (rest and keep), `O`… see above,
 * `E` the Well itself.
 * Field arts: `P` pillar (Shift), `w` brambles (Kindle), `l` leaves or ash (Gust), `f` a pinwheel
 * (Gust), `u` an unlit brazier (Kindle; `U` lit).
 */

export type MapId = 'home' | 'hollin' | 'store' | 'forge' | 'sanctum' | 'world' | 'wood' | 'skyreach' | 'galeTower' | 'galeTop' | 'saltmere' | 'temple' | 'grotto' | 'cindral' | 'dunmere' | 'spire' | 'spireTop' | 'crown'

export type Theme = 'village' | 'interior' | 'cellar' | 'world' | 'forest' | 'town' | 'snow' | 'tower' | 'desert' | 'grotto' | 'volcano' | 'spire' | 'crown'

export type Dir = 'down' | 'up' | 'left' | 'right'

/** How a person or creature is drawn (see art.ts). */
export type LookId =
  | 'rowan' | 'brann' | 'kestrel' | 'mira' | 'tamsin' | 'nell' | 'hald' | 'edda' | 'pip' | 'man' | 'woman' | 'elder' | 'grunt' | 'saffra' | 'corvin' | 'ilvane'
  | 'oren' | 'sailor' | 'merchant' | 'priest' | 'girl' | 'fisher' | 'cat' | 'dog' | 'wispStone' | 'wispFlame' | 'wispGale' | 'wispTide' | 'thornmaw' | 'warden' | 'oriel'

export type Npc = {
  id: string
  x: number
  y: number
  look: LookId
  dir?: Dir
  wander?: boolean
  /** Lines said when spoken to (keys under `wells.lines.`), or a scene's name (see story.ts). */
  lines?: readonly string[]
  scene?: string
  /** What Kestrel hears of their thoughts with Listen (a key under `wells.thoughts.`). */
  thought?: string
  /** Shown only once this flag is set, or only until it is. */
  when?: string
  unless?: string
  shop?: ShopId
}

export type ShopId = 'hollin' | 'forge' | 'skyreach' | 'saltmere' | 'dunmere' | 'crown'
export const SHOPS: Record<ShopId, { items: readonly ItemId[]; weapon?: number; armor?: number }> = {
  hollin: { items: ['herb', 'antidote', 'smokeBall'] },
  forge: { items: [], weapon: 1, armor: 1 },
  saltmere: { items: ['herb', 'tonic', 'ether', 'antidote', 'phoenix', 'smokeBall'], weapon: 2, armor: 2 },
  skyreach: { items: ['herb', 'tonic', 'antidote', 'smokeBall'], weapon: 2, armor: 2 },
  dunmere: { items: ['tonic', 'ether', 'phoenix', 'antidote', 'smokeBall'], weapon: 3, armor: 3 },
  crown: { items: ['tonic', 'ether', 'elixir', 'phoenix', 'antidote'], weapon: 4, armor: 4 },
}

/** A building over `Z` tiles, its door a `D` in its bottom row; the roof's colour and its kind. */
export type Building = { x: number; y: number; w: number; h: number; roof: string; kind: 'house' | 'forge' | 'shrine' | 'store' | 'temple' | 'inn' | 'tower' }

export type Warp = { x: number; y: number; to: MapId; tx: number; ty: number; dir?: Dir }

export type Chest = { x: number; y: number; id: string; item?: ItemId; count?: number; gold?: number; wisp?: WispId; when?: string }

/** Where a place on the world map is, and what it looks like there. */
export type Place = { x: number; y: number; kind: 'village' | 'town' | 'peak' | 'oasis' | 'forest' | 'cave' | 'volcano' | 'spire' | 'crown' | 'gate'; map?: MapId; tx?: number; ty?: number; name: string; when?: string }

export type GameMap = {
  id: MapId
  tiles: readonly string[]
  theme: Theme
  ground: Ground
  /** Troops met at random, and how many steps (of a tile) on average between them. */
  troops?: readonly (readonly FoeId[])[]
  steps?: number
  buildings?: readonly Building[]
  warps: readonly Warp[]
  npcs: readonly Npc[]
  chests: readonly Chest[]
  /** Gates (tiles `G`) that stand open once their flag is set. */
  gates?: readonly { x: number; y: number; flag: string }[]
  /** Plates: when every plate of a flag has a pillar on it, the flag is set. */
  plates?: readonly { x: number; y: number; flag: string }[]
  /** Pinwheels: blown by Gust, they set their flag. */
  pinwheels?: readonly { x: number; y: number; flag: string }[]
  /** Braziers: when every brazier of a flag is lit, the flag is set. */
  braziers?: readonly { x: number; y: number; flag: string }[]
  /** Scenes that start when the hero steps into a box, once (their flag) and only when allowed. */
  triggers?: readonly { x: number; y: number; w: number; h: number; scene: string; when?: string; unless?: string }[]
  /** Tiles laid over the map once a flag is set (rubble after a fall, an opened way). */
  changes?: readonly { flag: string; x: number; y: number; tiles: readonly string[] }[]
}

// ── Hollin and its houses ───────────────────────────────────────────────────

const hollin: GameMap = {
  id: 'hollin',
  theme: 'village',
  ground: 'plains',
  tiles: [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TtTTtTTTTtTTTTTTTTTTTTT~~~~~~~TT',
    'Tt..,.......,ZZZZZ..,..~~~~~~~TT',
    'T.ZZZZZ......ZZZZZ.....~~..~~~~T',
    'T.ZZZZZ..L...ZZZZZ..,.qqq..~~~~T',
    'T.ZZZZZ......ZZDZZ.....~~~~~~~~T',
    'T.ZZDZZ,.......:....L...~~~~~~~T',
    'T...:..........:.........~~~~~~T',
    'T...::::::::::::::::::...~~~~~~T',
    'T.F.......,....:..ZZZZZZ.~~~~~~T',
    'T.F..c.........:..ZZZZZZ.~~~~~~T',
    'T.F........Y...:..ZZZZZZ.~~~~~~T',
    'T.F..::::::::::::.ZZDZZZ.======:',
    'T.ZZZZZ:..........:::::::======:',
    'T.ZZZZZ:.....,......L....~~~~~~T',
    'T.ZZZZZ:..............,..~~~~~~T',
    'T.ZZDZZ::::::::..........~~~~~~T',
    'T........ZZZZZ..FFFFFFF..~~~~~~T',
    'T..,.....ZZZZZ..F,,,,,F..~~~~~~T',
    'T........ZZZZZ..F,,,,,F...~~~~~T',
    'T.p......ZZDZZ..FFF.FFF...~~~~~T',
    'TT.....................,..~~~~TT',
    'TTTt.....TTT.........tTT..~~~TTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTT~~~TTT',
  ],
  buildings: [
    { x: 2, y: 3, w: 5, h: 4, roof: '#b8432f', kind: 'house' },
    { x: 13, y: 2, w: 5, h: 4, roof: '#6a6e80', kind: 'shrine' },
    { x: 18, y: 9, w: 6, h: 4, roof: '#4a4048', kind: 'forge' },
    { x: 2, y: 13, w: 5, h: 4, roof: '#3a6ab0', kind: 'store' },
    { x: 9, y: 17, w: 5, h: 4, roof: '#4a8a3a', kind: 'house' },
  ],
  warps: [
    { x: 4, y: 6, to: 'home', tx: 5, ty: 6, dir: 'up' },
    { x: 15, y: 5, to: 'sanctum', tx: 10, ty: 16, dir: 'up' },
    { x: 20, y: 12, to: 'forge', tx: 5, ty: 6, dir: 'up' },
    { x: 4, y: 16, to: 'store', tx: 5, ty: 6, dir: 'up' },
    { x: 31, y: 12, to: 'world', tx: 7, ty: 9, dir: 'right' },
    { x: 31, y: 13, to: 'world', tx: 7, ty: 9, dir: 'right' },
  ],
  npcs: [
    { id: 'nellNight', x: 5, y: 7, look: 'nell', dir: 'up', scene: 'nellNight', when: 'woke', unless: 'sanctumDone' },
    { id: 'brannNight', x: 15, y: 7, look: 'brann', dir: 'down', scene: 'brannJoins', when: 'woke', unless: 'brann' },
    { id: 'nell', x: 6, y: 8, look: 'nell', dir: 'down', lines: ['nell1', 'nell2'], thought: 'nell', when: 'sanctumDone' },
    { id: 'tamsin', x: 12, y: 11, look: 'tamsin', dir: 'down', scene: 'tamsinDawn', thought: 'tamsin', when: 'sanctumDone' },
    { id: 'edda', x: 13, y: 21, look: 'edda', wander: true, lines: ['edda1'], thought: 'edda', when: 'sanctumDone' },
    { id: 'pip', x: 8, y: 14, look: 'pip', wander: true, lines: ['pip1'], thought: 'pip', when: 'sanctumDone' },
    { id: 'farmer', x: 19, y: 19, look: 'man', wander: true, lines: ['farmer1'], thought: 'farmer', when: 'sanctumDone' },
    { id: 'cat', x: 9, y: 9, look: 'cat', wander: true, lines: ['cat'], thought: 'cat' },
    { id: 'eddaNight', x: 11, y: 21, look: 'edda', dir: 'up', lines: ['eddaNight'], when: 'woke', unless: 'sanctumDone' },
  ],
  chests: [
    { x: 26, y: 3, id: 'hollinIsle', wisp: 'dew' },
    { x: 2, y: 21, id: 'hollinHerb', item: 'herb', count: 2 },
  ],
  triggers: [
    { x: 30, y: 12, w: 1, h: 2, scene: 'notYet', unless: 'sanctumDone' },
  ],
}

const home: GameMap = {
  id: 'home',
  theme: 'interior',
  ground: 'plains',
  tiles: [
    'HHHHHHHHHHHH',
    'HBBhhhhhhpbH',
    'HhhhhhhhhhbH',
    'HhhrrrrhhhhH',
    'HhhrkkrhhhhH',
    'HhhrrrrhhhcH',
    'HphhhhhhhhcH',
    'HHHHHDHHHHHH',
  ],
  warps: [{ x: 5, y: 7, to: 'hollin', tx: 4, ty: 7, dir: 'down' }],
  npcs: [
    { id: 'nellHome', x: 3, y: 5, look: 'nell', dir: 'right', lines: ['nellHome1', 'nellHome2'], thought: 'nell', when: 'sanctumDone' },
  ],
  chests: [{ x: 8, y: 1, id: 'homeHerb', item: 'herb', count: 3 }],
  triggers: [{ x: 1, y: 1, w: 10, h: 6, scene: 'wake', unless: 'woke' }],
}

const store: GameMap = {
  id: 'store',
  theme: 'interior',
  ground: 'plains',
  tiles: [
    'HHHHHHHHHHHH',
    'HBBhhhhhcccH',
    'HkkkkkhhhhhH',
    'HhhhhhhhhhhH',
    'HhhhrrrrhhhH',
    'HphhrrrrhhpH',
    'HhhhhhhhhhhH',
    'HHHHHDHHHHHH',
  ],
  warps: [{ x: 5, y: 7, to: 'hollin', tx: 4, ty: 17, dir: 'down' }],
  npcs: [{ id: 'grocer', x: 3, y: 1, look: 'merchant', dir: 'down', shop: 'hollin', thought: 'grocer' }],
  chests: [],
}

const forge: GameMap = {
  id: 'forge',
  theme: 'interior',
  ground: 'plains',
  tiles: [
    'HHHHHHHHHHHH',
    'HccUUhhhhccH',
    'HhhhhhhhhhhH',
    'HkkkkhhhhhhH',
    'HhhhhhhhhkhH',
    'HhhhhhhhhkhH',
    'HphhhhhhhhhH',
    'HHHHHDHHHHHH',
  ],
  warps: [{ x: 5, y: 7, to: 'hollin', tx: 20, ty: 13, dir: 'down' }],
  npcs: [{ id: 'hald', x: 2, y: 2, look: 'hald', dir: 'down', shop: 'forge', thought: 'hald' }],
  chests: [{ x: 10, y: 6, id: 'forgeGold', gold: 30 }],
}

// ── The Stone Sanctum under Hollin ─────────────────────────────────────────

const sanctum: GameMap = {
  id: 'sanctum',
  theme: 'cellar',
  ground: 'cellar',
  troops: [['cellarRat'], ['cellarRat', 'cellarRat'], ['cavebeetle'], ['cellarRat', 'cavebeetle']],
  steps: 22,
  tiles: [
    'WWWWWWWWWWWWWWWWWWWWWW',
    'WWWWWWWooooooooWWWWWWW',
    'WWWWWWoo*oEEo*ooWWWWWW',
    'WWWWWWooooEEooooWWWWWW',
    'WWWWWWWoooooooooWWWSWW',
    'WWWWWWWWooOOooWWWWWoWW',
    'WWWWWWWWWWOOWWWWWWWoWW',
    'WWWWWWWWWWOOWWWWWWWoWW',
    'WWooooooooOOooooooWoWW',
    'WWoXooPoooOOooooPoWoWW',
    'WWooooooooOOoooooooGWW',
    'WWo*ooooooOOoooooXoWWW',
    'WWooooooooOOoooooo*WWW',
    'WWWWWWWWWWwwWWWWWWWWWW',
    'WWWWWWWWWoOOoWWWWWWWWW',
    'WWWWWWWWWoOOoWWWWWWWWW',
    'WWWWWWWWWWSSWWWWWWWWWW',
    'WWWWWWWWWWWWWWWWWWWWWW',
  ],
  warps: [
    { x: 10, y: 16, to: 'hollin', tx: 15, ty: 6, dir: 'down' },
    { x: 11, y: 16, to: 'hollin', tx: 15, ty: 6, dir: 'down' },
    { x: 19, y: 4, to: 'hollin', tx: 15, ty: 6, dir: 'down' },
  ],
  npcs: [
    { id: 'pebble', x: 5, y: 11, look: 'wispStone', scene: 'wispPebble', unless: 'wisp.pebble', when: 'shift' },
  ],
  chests: [
    { x: 2, y: 12, id: 'sanctumHerb', item: 'herb', count: 2 },
    { x: 2, y: 8, id: 'sanctumGold', gold: 40, when: 'shift' },
  ],
  gates: [{ x: 19, y: 10, flag: 'sanctumGate' }],
  plates: [{ x: 3, y: 9, flag: 'sanctumGate' }, { x: 17, y: 11, flag: 'sanctumGate' }],
  triggers: [
    { x: 7, y: 1, w: 9, h: 5, scene: 'sealScene', when: 'brann', unless: 'sealSeen' },
    { x: 19, y: 4, w: 1, h: 1, scene: 'sanctumExit', unless: 'sanctumDone' },
  ],
  changes: [
    // The way back falls in when Corvin strikes the floor; the old stair is the way out.
    { flag: 'sealSeen', x: 10, y: 13, tiles: ['RR', 'RR'] },
  ],
}

// ── The world ───────────────────────────────────────────────────────────────

const world: GameMap = {
  id: 'world',
  theme: 'world',
  ground: 'plains',
  steps: 26,
  tiles: [
    '~~~~~~~^^^^^^^^^^^^^^^^^^^^^^^~~^^^^^^^^^^^^^^^^',
    '~~~~~~^^^^^.^^^^^^^^^^^^^^^^^~~~^^^^^^^^^^^^^^^^',
    '~~~~~^^^^^^.^^^^^^^TTTT^^^^^^~~^^^^^^^^^^^^^^^^^',
    '~~~~~^^....l....,..TTTTT^^^^~~^^^^.......^^^^^^^',
    '~~~~^^...nnn.......TTTTT^^^^~~^^^....____..^^^^^',
    '~~~~^...nnnnn..,...TTTTTT^^^~~^^...._^^_...^^^^^',
    '~~~~^.....nn.......TTTTTT^^~~^^.....^^^^.....^^^',
    '~~~~^..............TTTTTT^^~~^.....__^^__....^^^',
    '~~~~^..::::::::::..TTTTTT^~~^^.....__..__.....^^',
    '~~~~^..:.......,::.TTTTTT~~^^....,.........nn.^^',
    '~~~~^..:..,.......:TTTTTT~~^.......nnnn...nnn..^',
    '~~~~^.:...........TTTTTTT~~.......nnnnnn........',
    '~~~~^.:....nn....TTTTTTTT~~.......nnnnn.....^^^^',
    '~~~~~^:...nnnn...TTTTTTT.~~..............^^^^^^^',
    '~~~~~^:....nn...TTTTTTT...~~.......,....^^^^^^^^',
    '~~~~~^^:.......TTTTTTT:....~~..........^^^^^^^^^',
    '~~~~~~^:......TTTTTTT.:,...~~...nn.....^^^^^^^^^',
    '~~~~~~^^:....TTTTTTT..:....~~..nnnn.....^^^^^^^^',
    '~~~~~~~^^...TTTTTTT...::::qqqq::::::.....^^^^^^^',
    '~~~~~~~~^^.TTTTTTT....:....qqqq.....:......^^^^^',
    '~~~~~~~~~^^TTTTTT..,..:....~~.......:.......G___',
    '~~~~~~~~~~^^TTTT......:.....~~......:.......^___',
    '~~~~~~~~~~~^^.........:.....~~......::......^___',
    '~~~~~~~~~~~~^^..nn....:.....~~.......^^^^^^^^___',
    '~~~~~~~~~~~~~^^.nnn...::....~~......^^^______^__',
    '~~~~~~~~~~~~~~~___..._.:____~~_____^^_______^^__',
    '~~~~~~~~~~~~~~~~____....____~~____^^____________',
    '~~~~~~~~~~~~~~~~~~___..____~~~___^^_____________',
    '~~~~~~~~~~~~~~~~~~~~__..__~~~~~__^^__________^^_',
    '~~~~~~~~~~~~~~~~~~~~~~==~~~~~~~~__^^_______^^^^_',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~^^^^^^^^^^^^^^^',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~^^^^^^^^^^^^^^^',
  ],
  warps: [],
  npcs: [],
  chests: [
    { x: 9, y: 4, id: 'worldHerb', item: 'herb', count: 2 },
    { x: 41, y: 4, id: 'worldEther', item: 'ether', count: 2 },
    { x: 33, y: 17, id: 'worldTonic', item: 'tonic', count: 2 },
  ],
  gates: [{ x: 44, y: 20, flag: 'emberGate' }],
}

/** The places on the world map; stepping on one goes in. */
export const PLACES: readonly Place[] = [
  { x: 6, y: 8, kind: 'village', map: 'hollin', tx: 30, ty: 12, name: 'hollin' },
  { x: 11, y: 1, kind: 'peak', map: 'skyreach', tx: 16, ty: 22, name: 'skyreach' },
  { x: 18, y: 10, kind: 'forest', map: 'wood', tx: 1, ty: 12, name: 'woodWest' },
  { x: 23, y: 14, kind: 'forest', map: 'wood', tx: 12, ty: 23, name: 'woodSouth' },
  { x: 22, y: 28, kind: 'town', map: 'saltmere', tx: 12, ty: 1, name: 'saltmere' },
  { x: 37, y: 8, kind: 'volcano', map: 'cindral', tx: 17, ty: 24, name: 'cindral' },
  { x: 38, y: 26, kind: 'oasis', map: 'dunmere', tx: 1, ty: 11, name: 'dunmere' },
  { x: 40, y: 28, kind: 'spire', map: 'spire', tx: 17, ty: 23, name: 'spire' },
  { x: 46, y: 26, kind: 'crown', map: 'crown', tx: 17, ty: 27, name: 'crown' },
]

/** Where the world map is entered from each place. */
export const WORLD_FROM: Partial<Record<string, { x: number; y: number }>> = {
  hollin: { x: 7, y: 9 },
  skyreach: { x: 11, y: 2 },
  woodWest: { x: 17, y: 10 },
  woodSouth: { x: 23, y: 15 },
  saltmere: { x: 22, y: 27 },
  cindral: { x: 37, y: 9 },
  dunmere: { x: 37, y: 26 },
  spire: { x: 40, y: 27 },
  crown: { x: 45, y: 26 },
}

/** Which troops roam the world map, by where you are. */
export function worldTroops(x: number, y: number): readonly (readonly FoeId[])[] {
  if (y <= 4 && x < 18) return [['frostWolf'], ['galeHarpy'], ['frostWolf', 'rimeImp']]
  if (x >= 31 && y >= 20) return [['wasteScorpion'], ['wasteScorpion', 'ridgeHarpy'], ['ashHarpy', 'wasteScorpion']]
  if (x >= 29) return [['ridgeHarpy'], ['coastCrab', 'ridgeHarpy'], ['emberImp'], ['plainsWolf', 'plainsWolf', 'ridgeHarpy']]
  if (x >= 18) return [['coastCrab'], ['coastCrab', 'fieldSlime'], ['plainsWolf', 'plainsWolf'], ['ridgeHarpy']]
  return [['fieldSlime'], ['fieldSlime', 'fieldSlime'], ['plainsWolf'], ['fieldSlime', 'plainsWolf']]
}

// ── Whisperwood ─────────────────────────────────────────────────────────────

const wood: GameMap = {
  id: 'wood',
  theme: 'forest',
  ground: 'forest',
  troops: [['mossSlime'], ['thornling'], ['duskBat', 'duskBat'], ['greyWolf'], ['capshroom', 'mossSlime'], ['thornling', 'duskBat']],
  steps: 20,
  tiles: [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT...,..TTTTTTTTTTTTTTTTTTTTTT...TTT',
    'TT.TT...TTTTTTTTTTTTTTTTTTTTTT...TTT',
    'TT.TT...wT,,,.......TTTT..TTTTTTlTTT',
    'TT......TT..........TTTT..........TT',
    'TTTTTT..TT...TTTT...ww....TTTTTT..TT',
    'TTTTTT..TT...T..T...TT....TT......TT',
    'TT,.....TT...T..T...TT....TT..TTTTTT',
    'TT..TTTTTT...TTTT...TT....TT......TT',
    'TT..T..........,....TTTTTTTTTTTT..TT',
    'TT..T...TTTTTTTTTT..TTTTTTTTTTTT..TT',
    '....w...TT,,,,,,TT..............f.TT',
    'TT..T...TT,....,TT..TTTTTTTTTTTTTTTT',
    'TT..T...TT,....,TT..TTTTTTTTTTTTTTTT',
    'TT..TTTTTT,,,,,,TT..TT.......,....TT',
    'TT......TTTT..TTTT..TT..TTTTTTTT..TT',
    'TT,.....TTTT..TTTT..TT..T......T..TT',
    'TTTTTT..TT..............T..f...T..TT',
    'TTTTTT..TT......TTTTTTTTT......T..TT',
    'TT......TT..,...TT.....TTTTllTTT..TT',
    'TT..TTTTTTTTGTTTTT.,...........l..TT',
    'TT..T..,TTTT:TTTTTTTTTTTTTTTTTTTTTTT',
    'TT......TTTT:TTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT:TTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT:TTTTTTTTTTTTTTTTTTTTTTT',
  ],
  warps: [
    { x: 0, y: 12, to: 'world', tx: 17, ty: 10, dir: 'left' },
    { x: 12, y: 25, to: 'world', tx: 23, ty: 15, dir: 'down' },
  ],
  npcs: [
    { id: 'kestrelTrapped', x: 12, y: 13, look: 'kestrel', dir: 'down', scene: 'thornmaw', unless: 'kestrel' },
    { id: 'thornmaw', x: 12, y: 15, look: 'thornmaw', scene: 'thornmaw', unless: 'kestrel' },
    { id: 'moss', x: 3, y: 17, look: 'wispStone', scene: 'wispMoss', unless: 'wisp.moss' },
    { id: 'zephyr', x: 32, y: 2, look: 'wispGale', scene: 'wispZephyr', unless: 'wisp.zephyr' },
    { id: 'hermit', x: 22, y: 15, look: 'elder', dir: 'down', lines: ['hermit1', 'hermit2'], thought: 'hermit' },
  ],
  chests: [
    { x: 2, y: 2, id: 'woodHerb', item: 'herb', count: 3 },
    { x: 2, y: 8, id: 'woodGold', gold: 80 },
    { x: 15, y: 4, id: 'woodTonic', item: 'tonic' },
    { x: 25, y: 17, id: 'woodPhoenix', item: 'phoenix' },
    { x: 33, y: 7, id: 'woodEther', item: 'ether' },
    { x: 7, y: 22, id: 'woodAntidote', item: 'antidote', count: 2 },
  ],
  gates: [{ x: 12, y: 21, flag: 'woodGate' }],
  pinwheels: [{ x: 32, y: 12, flag: 'woodGate' }, { x: 27, y: 18, flag: 'woodGate' }],
  triggers: [{ x: 10, y: 16, w: 6, h: 2, scene: 'thornmaw', when: 'brann', unless: 'kestrel' }],
}

// ── Skyreach and the Gale Tower ─────────────────────────────────────────────

const skyreach: GameMap = {
  id: 'skyreach',
  theme: 'snow',
  ground: 'peak',
  tiles: [
    '################SS################',
    '##############......##############',
    '##############......##############',
    '##############......##############',
    '#tt.............::.............tt#',
    '#t..............::..............t#',
    '#..ZZZZZ........::......ZZZZZ....#',
    '#..ZZZZZ.c...L..::..L...ZZZZZ....#',
    '#..ZZZZZ........::......ZZZZZ....#',
    '#..ZZDZZ........::......ZZDZZ....#',
    '#....::::::::::::::::::::::::....#',
    '#...............::...............#',
    '#.....t.........::.Y.......t.,...#',
    '#..........FFF..::...cc...t......#',
    '#..........F.F..::...............#',
    '#...ZZZZZ.......::.....ZZZZZZ....#',
    '#...ZZZZZ.,.....::.....ZZZZZZ....#',
    '#...ZZZZZ.......::...,.ZZZZZZ....#',
    '#...ZZDZZ.......::.....ZZDZZZ....#',
    '#.....::::::::::::::::::::::.....#',
    '#........t..,...::......t........#',
    '#t..............::..............t#',
    '#tt.............::.............tt#',
    '################::################',
  ],
  buildings: [
    { x: 3, y: 6, w: 5, h: 4, roof: '#5a6a86', kind: 'house' },
    { x: 24, y: 6, w: 5, h: 4, roof: '#6a5a7a', kind: 'store' },
    { x: 4, y: 15, w: 5, h: 4, roof: '#4a6a7a', kind: 'house' },
    { x: 23, y: 15, w: 6, h: 4, roof: '#7a5a5a', kind: 'inn' },
  ],
  warps: [
    { x: 16, y: 23, to: 'world', tx: 11, ty: 2, dir: 'down' },
    { x: 17, y: 23, to: 'world', tx: 11, ty: 2, dir: 'down' },
    { x: 16, y: 0, to: 'galeTower', tx: 17, ty: 23, dir: 'up' },
    { x: 17, y: 0, to: 'galeTower', tx: 18, ty: 23, dir: 'up' },
  ],
  npcs: [
    { id: 'oriel', x: 7, y: 11, look: 'oriel', dir: 'down', scene: 'oriel', thought: 'oriel' },
    { id: 'skyWoman', x: 22, y: 11, look: 'woman', dir: 'left', lines: ['sky1', 'sky2'], thought: 'skyWoman' },
    { id: 'skyBoy', x: 12, y: 16, look: 'pip', wander: true, lines: ['sky3'], thought: 'skyBoy' },
    { id: 'skyMan', x: 20, y: 20, look: 'man', dir: 'up', lines: ['sky4'], thought: 'skyMan' },
    { id: 'skyMerchant', x: 26, y: 11, look: 'merchant', dir: 'down', shop: 'skyreach', thought: 'skyMerchant' },
    { id: 'skyDog', x: 12, y: 14, look: 'dog', wander: true, lines: ['dog'] },
  ],
  chests: [
    { x: 31, y: 7, id: 'skyHerbs', item: 'herb', count: 3 },
    { x: 2, y: 13, id: 'skyGold', gold: 120 },
  ],
  triggers: [{ x: 14, y: 20, w: 6, h: 2, scene: 'skyArrive', unless: 'skyArrive' }],
}

const galeTower: GameMap = {
  id: 'galeTower',
  theme: 'tower',
  ground: 'peak',
  troops: [['galeHarpy'], ['stormSprite'], ['rimeImp', 'galeHarpy'], ['stormSprite', 'stormSprite'], ['unsealerScout'], ['frostWolf', 'rimeImp']],
  steps: 18,
  tiles: [
    '####################################',
    '####################################',
    '#################SS#################',
    '################oooo################',
    '################Yooo################',
    '################oooo################',
    '################GGGG################',
    '####o*f*ooooooo#oooo#ooooo*f*ooo####',
    '####olllooooooo#uoou#ooooooPoooo####',
    '####ooooooooooo#oooo#ooooooooooo####',
    '####ooooooooooo#oooo#ooooooooooo####',
    '####ooooooooooo#GGGG#ooooooooooo####',
    '####vvvvvvAvVvvvoooovvvVvAvvvvvv####',
    '####vvvvvvAvVvvvoooovvvVvAvvvvvv####',
    '####vvvvvvAvVvvvoooovvvVvAvvvvvv####',
    '####vvvvvvAvVvvvoooovvvVvAvvvvvv####',
    '####*oooooooooooooooooooooooooo*####',
    '####oooooooooooooooooooooooooooo####',
    '####oooooooooooooooooooooooooooo####',
    '####oooooooooooooooooooooooooooo####',
    '####oooooooooooooooooooooooooooo####',
    '####oooooooooooooooooooooooooooo####',
    '####oooooooooooooooooooooooooooo####',
    '####*oooooooooooooooooooooooooo*####',
    '#################SS#################',
    '####################################',
  ],
  warps: [
    { x: 17, y: 24, to: 'skyreach', tx: 16, ty: 1, dir: 'down' },
    { x: 18, y: 24, to: 'skyreach', tx: 17, ty: 1, dir: 'down' },
    { x: 17, y: 2, to: 'galeTop', tx: 11, ty: 13, dir: 'up' },
    { x: 18, y: 2, to: 'galeTop', tx: 12, ty: 13, dir: 'up' },
  ],
  npcs: [{ id: 'pinion', x: 30, y: 10, look: 'wispGale', scene: 'wispPinion', unless: 'wisp.pinion' }],
  chests: [
    { x: 13, y: 7, id: 'towerTonic', item: 'tonic', count: 2 },
    { x: 31, y: 11, id: 'towerGold', gold: 160 },
    { x: 5, y: 22, id: 'towerHerbs', item: 'herb', count: 4 },
    { x: 19, y: 4, id: 'towerEther', item: 'ether' },
  ],
  gates: [
    ...[16, 17, 18, 19].map(x => ({ x, y: 11, flag: 'galeGate' })),
    ...[16, 17, 18, 19].map(x => ({ x, y: 6, flag: 'galeGate2' })),
  ],
  pinwheels: [{ x: 6, y: 7, flag: 'galeGate' }, { x: 27, y: 7, flag: 'galeGate' }],
  braziers: [{ x: 16, y: 8, flag: 'galeGate2' }, { x: 19, y: 8, flag: 'galeGate2' }],
  triggers: [{ x: 15, y: 21, w: 6, h: 2, scene: 'towerEnter', unless: 'towerEnter' }],
}

const galeTop: GameMap = {
  id: 'galeTop',
  theme: 'tower',
  ground: 'peak',
  tiles: [
    '########################',
    '########################',
    '###*oooooooooooooooo*###',
    '###oooooooooooooooooo###',
    '###oooooooEEEEooooooo###',
    '###oooooooEEEEooooooo###',
    '###oooooooooooooooooo###',
    '###oooooooooooooooooo###',
    '###oooooooooooooooooo###',
    '###oooooooooooooooooo###',
    '###oooooooooooooooooo###',
    '###oooooooooooooooooo###',
    '###oooooooooooooooooo###',
    '###*oooooooooooooooo*###',
    '###########SS###########',
    '########################',
  ],
  warps: [
    { x: 11, y: 14, to: 'galeTower', tx: 17, ty: 3, dir: 'down' },
    { x: 12, y: 14, to: 'galeTower', tx: 18, ty: 3, dir: 'down' },
  ],
  npcs: [],
  chests: [{ x: 19, y: 3, id: 'topElixir', item: 'elixir', when: 'skyreachDone' }],
  triggers: [{ x: 4, y: 9, w: 16, h: 2, scene: 'rocFight', unless: 'skyreachDone' }],
}

// ── Saltmere ───────────────────────────────────────────────────────────────

const saltmere: GameMap = {
  id: 'saltmere',
  theme: 'town',
  ground: 'coast',
  tiles: [
    '######.....:::....######################',
    '######.....:::.....#####################',
    '##..ZZZZZ..:::..ZZZZZZZ.......ZZZZZ..###',
    '##..ZZZZZ..:::..ZZZZZZZ...L...ZZZZZ..###',
    '##..ZZZZZ..:::..ZZZZZZZ.......ZZZZZ..###',
    '##..ZZDZZ..:::..ZZZDZZZ.......ZZDZZ..###',
    '##.........:::......:...........:....###',
    '##.:::::::::::::::::::::::::::::::::.###',
    '##.:.,..........:.........kk.....,.:.###',
    '##.:..qqqqqq....:...Y..............:..C#',
    '##.:..q~~~~q....:..................:::##',
    '##.:..qq~~qq.L..:....ccc...........:.###',
    '##.:...q~~q.....::::::::::::::::::::.###',
    '##.:...qqqq.........:..............qq###',
    '##.:................:.........qqqqqq.###',
    '##::::::::::::::::::::::::qqqqq~~~~q.###',
    '##..ccc.....c..L.......qqqq~~~~~~~~qq###',
    '##__________________qqq~~~~~~~~~~~~~~###',
    '##____=======______qq~~~~~~~~~~~~~~~~###',
    '#~~~~~=~~~~~=~~~~~~~~~~~~~~~~~~~~~~~~~~#',
    '#~~~~~=~~~~~=~~~~~~~~~~~~~~~~~~~~~~~~~~#',
    '#~~~~~===~===~~~~~~~~~~~~~~~~~~~~~~~~~~#',
    '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
    '########################################',
  ],
  buildings: [
    { x: 4, y: 2, w: 5, h: 4, roof: '#2a8a9a', kind: 'house' },
    { x: 16, y: 2, w: 7, h: 4, roof: '#e8e0d0', kind: 'temple' },
    { x: 31, y: 2, w: 5, h: 4, roof: '#c86a3a', kind: 'inn' },
  ],
  warps: [
    { x: 11, y: 0, to: 'world', tx: 22, ty: 27, dir: 'up' },
    { x: 12, y: 0, to: 'world', tx: 22, ty: 27, dir: 'up' },
    { x: 13, y: 0, to: 'world', tx: 22, ty: 27, dir: 'up' },
    { x: 19, y: 5, to: 'temple', tx: 7, ty: 8, dir: 'up' },
    { x: 38, y: 9, to: 'grotto', tx: 2, ty: 13, dir: 'right' },
  ],
  npcs: [
    { id: 'saltFisher', x: 8, y: 17, look: 'fisher', dir: 'down', lines: ['fisher1', 'fisher2'], thought: 'fisher' },
    { id: 'saltSailor', x: 12, y: 19, look: 'sailor', wander: false, dir: 'up', lines: ['sailor1'], thought: 'sailor' },
    { id: 'saltGirl', x: 24, y: 13, look: 'girl', wander: true, lines: ['saltGirl1'], thought: 'saltGirl' },
    { id: 'saltMerchant', x: 26, y: 7, look: 'merchant', dir: 'down', shop: 'saltmere', thought: 'saltMerchant' },
    { id: 'saltWoman', x: 33, y: 7, look: 'woman', wander: true, lines: ['saltWoman1'], thought: 'saltWoman' },
    { id: 'saltDog', x: 6, y: 14, look: 'dog', wander: true, lines: ['dog'] },
    { id: 'innkeeper', x: 32, y: 6, look: 'man', dir: 'down', lines: ['inn1'], thought: 'innkeeper' },
    { id: 'brine', x: 9, y: 11, look: 'wispTide', scene: 'wispBrine', unless: 'wisp.brine' },
    { id: 'grottoGuard', x: 37, y: 9, look: 'priest', dir: 'left', lines: ['grottoGuard'], unless: 'mira' },
  ],
  chests: [
    { x: 36, y: 15, id: 'saltIce', item: 'elixir' },
    { x: 2, y: 16, id: 'saltGold', gold: 120 },
  ],
}

const temple: GameMap = {
  id: 'temple',
  theme: 'interior',
  ground: 'coast',
  tiles: [
    'HHHHHHHHHHHHHH',
    'HBBhhh**hhhBBH',
    'Hhhhhh**hhhhhH',
    'HphhhhhhhhhhpH',
    'HhhrrrrrrrrhhH',
    'HhhrhhhhhhrhhH',
    'HhhrhhhhhhrhhH',
    'HphrrrrrrrrhpH',
    'HhhhhhhhhhhhhH',
    'HHHHHHHDHHHHHH',
  ],
  warps: [{ x: 7, y: 9, to: 'saltmere', tx: 19, ty: 6, dir: 'down' }],
  npcs: [
    { id: 'mira', x: 6, y: 3, look: 'mira', dir: 'down', scene: 'miraMeets', unless: 'mira' },
    { id: 'oren', x: 8, y: 2, look: 'oren', dir: 'down', scene: 'oren', thought: 'oren' },
    { id: 'acolyte', x: 11, y: 6, look: 'priest', wander: true, lines: ['acolyte1'], thought: 'acolyte' },
  ],
  chests: [{ x: 10, y: 1, id: 'templeEther', item: 'ether', count: 2 }],
}

// ── The Tide Grotto ────────────────────────────────────────────────────────

const grotto: GameMap = {
  id: 'grotto',
  theme: 'grotto',
  ground: 'grotto',
  troops: [['reefCrab'], ['brineEel'], ['tideSlime', 'tideSlime'], ['drownedOne'], ['reefCrab', 'tideSlime'], ['brineEel', 'drownedOne']],
  steps: 20,
  tiles: [
    '##################################',
    '#############oooooooo#############',
    '#############o*oEEo*o#############',
    '#############oooEEooo#############',
    '#############oooOOooo#############',
    '################OO################',
    '################OO################',
    '#ooooo*#########GG########ooooooo#',
    '#oooooo########OOOO#######ooofooo#',
    '#oooooo########OOOO#######ooooooo#',
    '#oooooo########OOOO#######*oooooo#',
    '###q############OO###########q####',
    '#ooooo*ooooo*oooooooooooooo*ooooo#',
    'ooooooooooooooooooooPoooooooooooo#',
    '#oooooooooooooooooooooooXoooooooo#',
    '#~~~~~~~q~~~~~~~~~~~~~~~~q~~~~~~~#',
    '#~~~~~~~q~~~~~~~~~~~~~~~~q~~~~~~~#',
    '#~~~~~~~q~~~~~~~~~~~~~~~~q~~~~~~~#',
    '#~~~~~~~q~~~~~~~~~~~~~~~~q~~~~~~~#',
    '##*oooooooooooooooooooooooooooo*##',
    '##oooooooooooPooXooooooooooooooo##',
    '##oooooooooooooooooooooooooooooo##',
    '##oooooooq~~~~~~~~~~~~~qoooooooo##',
    '##oooooooq~~~~~~~~~~~~~qoooooooo##',
    '##################################',
    '##################################',
  ],
  warps: [{ x: 0, y: 13, to: 'saltmere', tx: 37, ty: 9, dir: 'left' }],
  npcs: [
    { id: 'squall', x: 3, y: 8, look: 'wispGale', scene: 'wispSquall', unless: 'wisp.squall' },
    { id: 'corvinBoss', x: 16, y: 4, look: 'corvin', dir: 'down', scene: 'corvinFight', unless: 'grottoDone' },
  ],
  chests: [
    { x: 31, y: 7, id: 'grottoTonic', item: 'tonic', count: 2 },
    { x: 3, y: 22, id: 'grottoEther', item: 'ether', count: 2 },
    { x: 5, y: 9, id: 'grottoGold', gold: 260 },
    { x: 30, y: 22, id: 'grottoPhoenix', item: 'phoenix' },
  ],
  gates: [{ x: 16, y: 7, flag: 'grottoDeep' }, { x: 17, y: 7, flag: 'grottoDeep' }],
  plates: [{ x: 24, y: 14, flag: 'grottoDeep' }, { x: 16, y: 20, flag: 'grottoDeep' }],
  pinwheels: [{ x: 29, y: 8, flag: 'grottoDeep' }],
  triggers: [
    { x: 1, y: 12, w: 2, h: 3, scene: 'grottoEcho', unless: 'grottoEcho' },
    { x: 16, y: 5, w: 2, h: 2, scene: 'corvinFight', unless: 'grottoDone' },
  ],
}

// ── Cindral, the Ember Peak ────────────────────────────────────────────────

const cindral: GameMap = {
  id: 'cindral',
  theme: 'volcano',
  ground: 'volcano',
  troops: [['emberImp'], ['emberImp', 'emberImp'], ['magmaSlug'], ['ashHarpy'], ['basaltGolem'], ['emberImp', 'ashHarpy'], ['magmaSlug', 'emberImp']],
  steps: 19,
  tiles: [
    '####################################',
    '#############oooooooooo#############',
    '#############o*ooEEoo*o#############',
    '#############oooooooooo#############',
    '###oooooooo##oooooooooo##oooooooo###',
    '###ouoooooo##oooooooooo##oooooouo###',
    '###ooo%%ooo#####OOOO#####ooo%%ooo###',
    '###ooo%%ooo######OO######ooo%%ooo###',
    '###oooooooo######OO######oooooooo###',
    '#######oo########OO########oo#######',
    '#######oo########OO########oo#######',
    '#######ll########OO########ww#######',
    '#######oo########GG########oo#######',
    '######*oooooooooooooooooooooo*######',
    '######oooouoooooooooooooouoooo######',
    '######oooooooooooooooooooooooo######',
    '######%%%%oooooooooooooooo%%%%######',
    '######%%%%oooooooooooooooo%%%%######',
    '######%%%%oooooooooooooooo%%%%######',
    '#####%%%%%%%%%%%%%%%%%%%%%%%%%%#####',
    '############oooooooooooo############',
    '############oooooooooooo############',
    '############oooooPoooooo############',
    '############oooooooooooo############',
    '################oooo################',
    '################SSSS################',
  ],
  warps: [16, 17, 18, 19].map(x => ({ x, y: 25, to: 'world' as const, tx: 37, ty: 9, dir: 'down' as const })),
  npcs: [
    { id: 'cinder', x: 5, y: 7, look: 'wispFlame', scene: 'wispCinder', unless: 'wisp.cinder' },
    { id: 'glow', x: 30, y: 7, look: 'wispFlame', scene: 'wispGlow', unless: 'wisp.glow' },
    { id: 'warden', x: 17, y: 9, look: 'warden', scene: 'wardenFight', unless: 'warden' },
    { id: 'saffraBoss', x: 18, y: 3, look: 'saffra', dir: 'down', scene: 'saffraFight', unless: 'cindralDone' },
    { id: 'corvinCindral', x: 16, y: 2, look: 'corvin', dir: 'down', unless: 'cindralDone', when: 'grottoDone', lines: ['corvinWaits'] },
  ],
  chests: [
    { x: 7, y: 15, id: 'cindralTonic', item: 'tonic', count: 3 },
    { x: 28, y: 15, id: 'cindralEther', item: 'ether', count: 2 },
    { x: 9, y: 4, id: 'cindralElixir', item: 'elixir' },
    { x: 26, y: 4, id: 'cindralGold', gold: 500 },
  ],
  gates: [{ x: 17, y: 12, flag: 'cindralGate' }, { x: 18, y: 12, flag: 'cindralGate' }],
  braziers: [{ x: 4, y: 5, flag: 'cindralGate' }, { x: 31, y: 5, flag: 'cindralGate' }, { x: 10, y: 14, flag: 'cindralGate' }, { x: 25, y: 14, flag: 'cindralGate' }],
  triggers: [
    { x: 17, y: 9, w: 2, h: 2, scene: 'wardenFight', unless: 'warden' },
    { x: 13, y: 4, w: 10, h: 2, scene: 'saffraFight', unless: 'cindralDone' },
  ],
}

// ── Dunmere, Saffra's home in the Waste ──────────────────────────────────────

const dunmere: GameMap = {
  id: 'dunmere',
  theme: 'desert',
  ground: 'waste',
  tiles: [
    '####################################',
    '#.TT........ZZZZZ.......ZZZZZ....TT#',
    '#T..ZZZZ....ZZZZZ.......ZZZZZ.....T#',
    '#...ZZZZ....ZZZZZ...L...ZZZZZ......#',
    '#...ZZZZ....ZZDZZ.......ZZDZZ.c....#',
    '#...ZZDZ......:...........:..ccc...#',
    '#.....:.......:...........:........#',
    '#..:::::::::::::::::::::::::::::...#',
    '#..:..........:...........:....:...#',
    '#..:...c...,..:..vvvv.....:..,.:...#',
    '#..:..........:..vvvv.....:....:...#',
    ':::::::::::::::::vvvv:::::::::::...#',
    '#..:..........:..vvvv.....:....:...#',
    '#..:.....kk...:...Y...cc..:....:...#',
    '#..:..........:...........:....:...#',
    '#..:::::::::::::::::::::::::::::...#',
    '#..ZZZZZ:..........ZZZZZZ:..ZZZZ...#',
    '#..ZZZZZ......T....ZZZZZZ...ZZZZ...#',
    '#..ZZZZZ...........ZZZZZZ...ZZZZ...#',
    '#..ZZDZZ...,....,..ZZDZZZ...ZZDZ...#',
    '#TT..............................TT#',
    '####################################',
  ],
  buildings: [
    { x: 4, y: 2, w: 4, h: 4, roof: '#b8643a', kind: 'house' },
    { x: 12, y: 1, w: 5, h: 4, roof: '#c8843a', kind: 'inn' },
    { x: 24, y: 1, w: 5, h: 4, roof: '#a8563a', kind: 'house' },
    { x: 3, y: 16, w: 5, h: 4, roof: '#c8743a', kind: 'house' },
    { x: 19, y: 16, w: 6, h: 4, roof: '#9a5a3a', kind: 'store' },
    { x: 28, y: 16, w: 4, h: 4, roof: '#b8643a', kind: 'house' },
  ],
  warps: [{ x: 0, y: 11, to: 'world', tx: 37, ty: 26, dir: 'left' }],
  npcs: [
    { id: 'saffraHome', x: 21, y: 13, look: 'saffra', dir: 'up', scene: 'saffraHome', unless: 'dunmereMet' },
    { id: 'saffraWaits', x: 21, y: 13, look: 'saffra', dir: 'down', scene: 'saffraWait', when: 'dunmereMet', unless: 'wardDown' },
    { id: 'corvinRests', x: 8, y: 9, look: 'corvin', dir: 'down', lines: ['corvinD1', 'corvinD2'], thought: 'corvin' },
    { id: 'ama', x: 6, y: 6, look: 'edda', dir: 'down', lines: ['ama1', 'ama2'], thought: 'ama' },
    { id: 'tobi', x: 24, y: 9, look: 'girl', wander: true, lines: ['tobi1'], thought: 'tobi' },
    { id: 'carrier', x: 29, y: 12, look: 'man', dir: 'left', lines: ['carrier1'], thought: 'carrier' },
    { id: 'dunMerchant', x: 10, y: 12, look: 'merchant', dir: 'down', shop: 'dunmere', thought: 'dunMerchant' },
    { id: 'dunCat', x: 27, y: 6, look: 'cat', wander: true, lines: ['cat'] },
  ],
  chests: [
    { x: 33, y: 3, id: 'dunPhoenix', item: 'phoenix' },
    { x: 2, y: 19, id: 'dunGold', gold: 200 },
  ],
  triggers: [{ x: 15, y: 8, w: 8, h: 7, scene: 'saffraHome', unless: 'dunmereMet' }],
}

// ── The Glass Spire, Ilvane's tower in the dunes ──────────────────────────────

const spire: GameMap = {
  id: 'spire',
  theme: 'spire',
  ground: 'spire',
  troops: [['dustShade'], ['brassGolem'], ['mirrorAdept', 'glassBat'], ['glassBat', 'glassBat'], ['dustShade', 'mirrorAdept'], ['brassGolem', 'glassBat']],
  steps: 18,
  tiles: [
    '####################################',
    '####################################',
    '#################SS#################',
    '###############oooooo###############',
    '###############oYoooo###############',
    '###############*oooo*###############',
    '###############oooooo###############',
    '################GGGG################',
    '###############oooooo###############',
    '###############oooooo###############',
    '################GGGG################',
    '###*oooooooo*##oooooo##*ooooooooo###',
    '###oooooooooo##oooooo##ouoooooouo###',
    '###ooooXooooo##oooooo##oooooooooo###',
    '###oqqqqqqqqo##oooooo##llllllllll###',
    '###oqqqqqqqqo##oooooo##oooooooooo###',
    '###oqqqqqqqqo##oooooo##oooooooooo###',
    '###oqqqqqqqqo##oooooo##oooooooooo###',
    '###ooooPooooo##oooooo##oooooooooo###',
    '###oooooooooo##oooooo##oooooooooo###',
    '###ooooooooooooooooooooooooooooo*###',
    '###############oooooo###############',
    '###############oooooo###############',
    '###############oooooo###############',
    '#################SS#################',
    '####################################',
  ],
  warps: [
    { x: 17, y: 24, to: 'world', tx: 40, ty: 27, dir: 'down' },
    { x: 18, y: 24, to: 'world', tx: 40, ty: 27, dir: 'down' },
    { x: 17, y: 2, to: 'spireTop', tx: 11, ty: 13, dir: 'up' },
    { x: 18, y: 2, to: 'spireTop', tx: 12, ty: 13, dir: 'up' },
  ],
  npcs: [{ id: 'mirage', x: 31, y: 18, look: 'wispGale', scene: 'wispMirage', unless: 'wisp.mirage' }],
  chests: [
    { x: 11, y: 12, id: 'spireElixir', item: 'elixir' },
    { x: 28, y: 12, id: 'spireEther', item: 'ether', count: 3 },
    { x: 4, y: 19, id: 'spireGold', gold: 260 },
    { x: 19, y: 8, id: 'spireTonic', item: 'tonic', count: 3 },
  ],
  gates: [
    ...[16, 17, 18, 19].map(x => ({ x, y: 10, flag: 'spireWest' })),
    ...[16, 17, 18, 19].map(x => ({ x, y: 7, flag: 'spireEast' })),
  ],
  plates: [{ x: 7, y: 13, flag: 'spireWest' }],
  braziers: [{ x: 24, y: 12, flag: 'spireEast' }, { x: 31, y: 12, flag: 'spireEast' }],
  triggers: [{ x: 15, y: 21, w: 6, h: 2, scene: 'spireEnter', unless: 'spireEnter' }],
}

const spireTop: GameMap = {
  id: 'spireTop',
  theme: 'spire',
  ground: 'spire',
  tiles: [
    '########################',
    '########################',
    '########################',
    '####oBBooooooooooBBo####',
    '####oooookkooooooooo####',
    '####oooooooooooooooo####',
    '####oooo*oooooo*oooo####',
    '####oooooooooooooooo####',
    '####*oooooooooooooo*####',
    '####oooooooooooooooo####',
    '####oooooooooooooooo####',
    '####oooooooooooooooo####',
    '####oooooooooooooooo####',
    '####*oooooooooooooo*####',
    '###########SS###########',
    '########################',
  ],
  warps: [
    { x: 11, y: 14, to: 'spire', tx: 17, ty: 3, dir: 'down' },
    { x: 12, y: 14, to: 'spire', tx: 18, ty: 3, dir: 'down' },
  ],
  npcs: [{ id: 'prism', x: 11, y: 6, look: 'warden', dir: 'down', scene: 'prismFight', unless: 'wardDown' }],
  chests: [{ x: 19, y: 4, id: 'spirePhoenix', item: 'phoenix', count: 2 }],
  triggers: [{ x: 6, y: 8, w: 12, h: 2, scene: 'prismFight', unless: 'wardDown' }],
}

// ── The Crown ──────────────────────────────────────────────────────────────

const crown: GameMap = {
  id: 'crown',
  theme: 'crown',
  ground: 'crown',
  troops: [['hollowWraith'], ['crownKnight'], ['choirMage', 'hollowWraith'], ['sandScorpion', 'sandScorpion'], ['crownKnight', 'choirMage'], ['hollowWraith', 'hollowWraith', 'sandScorpion']],
  steps: 18,
  tiles: [
    '####################################',
    '############oooooooooooo############',
    '############o*ooEEEEoo*o############',
    '############oooooooooooo############',
    '############oooooooooooo############',
    '###############OOOOOO###############',
    '###############OOOOOO###############',
    '#####*oooooo###OOOOOO###oooooo*#####',
    '#####ooouooo####GGGG####ooofooo#####',
    '#####ooooooo#ooXooooooo#ooooooo#####',
    '#####ooooooo#ooPooooPoo#ooooooo#####',
    '#####ooooooo#oooooooXoo#ooooooo#####',
    '#####ooooooo#qqqqqqqqqq#ooooooo#####',
    '########oo####oooooooo####oo########',
    '########ww####oooooooo####ll########',
    '########oo####oooooooo####oo########',
    '#####oooooooooooooooooooooooooo#####',
    '#####oo*oooooooooooooooooooo*oo#####',
    '#####ooooooooooooYooooooooooooo#####',
    '#####oooooooooooooooooooooooooo#####',
    '#####oooooooooooooooooooooooooo#####',
    '############oooooooooooo############',
    '#############oooooooooo#############',
    '##############oooooooo##############',
    '###############oooooo###############',
    '################GGGG################',
    '################oooo################',
    '#################oo#################',
    '#################SS#################',
    '####################################',
  ],
  warps: [
    { x: 17, y: 28, to: 'world', tx: 45, ty: 26, dir: 'down' },
    { x: 18, y: 28, to: 'world', tx: 45, ty: 26, dir: 'down' },
  ],
  npcs: [
    { id: 'saffraCrown', x: 18, y: 21, look: 'saffra', dir: 'down', scene: 'saffraCrown', unless: 'saffraJoined' },
    { id: 'crownMerchant', x: 7, y: 19, look: 'merchant', dir: 'right', shop: 'crown', thought: 'crownMerchant' },
    { id: 'ilvaneBoss', x: 17, y: 3, look: 'ilvane', dir: 'down', scene: 'ilvaneFight', unless: 'crownDone' },
  ],
  chests: [
    { x: 6, y: 11, id: 'crownElixir', item: 'elixir', count: 2 },
    { x: 29, y: 11, id: 'crownPhoenix', item: 'phoenix', count: 2 },
    { x: 14, y: 15, id: 'crownTonic', item: 'tonic', count: 4 },
    { x: 21, y: 15, id: 'crownEther', item: 'ether', count: 3 },
  ],
  gates: [...[16, 17, 18, 19].map(x => ({ x, y: 8, flag: 'crownGate' })), ...[16, 17, 18, 19].map(x => ({ x, y: 25, flag: 'wardDown' }))],
  plates: [{ x: 15, y: 9, flag: 'crownGate' }, { x: 20, y: 11, flag: 'crownGate' }],
  pinwheels: [{ x: 27, y: 8, flag: 'crownGate' }],
  braziers: [{ x: 8, y: 8, flag: 'crownGate' }],
  triggers: [
    { x: 13, y: 22, w: 10, h: 2, scene: 'saffraCrown', unless: 'saffraJoined' },
    { x: 15, y: 5, w: 6, h: 2, scene: 'ilvaneFight', unless: 'crownDone' },
    { x: 16, y: 26, w: 4, h: 1, scene: 'wardSeen', unless: 'wardDown' },
  ],
}

export const MAPS: Record<MapId, GameMap> = { home, hollin, store, forge, sanctum, world, wood, skyreach, galeTower, galeTop, saltmere, temple, grotto, cindral, dunmere, spire, spireTop, crown }

/** Where a new journey begins: in Rowan's bed, on the night of the storm. */
export const START = { map: 'home' as MapId, x: 9, y: 2, dir: 'right' as Dir }

/** What blocks the way whatever happens. */
export const SOLID = new Set([...'T t#^~q%WHZFBbkcpL*RvYEPwlfuUG'.replace(' ', '')])
