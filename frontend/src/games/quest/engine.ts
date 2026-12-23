import type { Level } from '../registry'
import type { SoundName } from '../retro/sound'
import { cine, stepCine, type Cine } from './cine'
import { ARCHETYPES } from './foes'

/**
 * The adventure engine Lantern Isle and Kernel Quest share: a world of tile maps seen from above,
 * the overworld scrolled freely with the hero, dungeons cut into rooms by their walls and doors
 * (the view slides from one room to the next), the hero's sword, shield and things found, the foes
 * and their ways, keys, doors and puzzles. Nothing is drawn here: each game gives its world, its
 * story and its look, and asks [step] for each 60th of a second.
 *
 * The tiles every world shares (a world adds solid decor of its own in [World.solid]):
 * . floor or grass  , decorated floor  ; tall grass (cut, hides things)  _ sand  p path  = bridge
 * a carpet  s shallow water  w deep water (swum with flippers)  ~ open sea (never swum)  v pit  ^ spikes
 * # wall or cliff  T tree  b bush (the sword cuts it)  r stone (lifted with the glove)  R cracked
 * boulder (a bomb breaks it)  k pot (lifted)  x thorns (fire burns them)  o post (the hook pulls to it)
 * S sign  Z statue  C chest  O open chest  Q chest that shows once the room is cleared
 * B brazier  l lit brazier  F torch  c cracked wall (a bomb opens it)  D doorway  L locked door
 * K the master's door  H shutter (shut while the room's foes live)  G gate (opens when the room's
 * puzzle is solved)  E a way in or out (see [AreaDef.warps])  X floor switch  M block to push
 * J crystal orb (a blow swaps the pegs)  P red peg  I blue peg  Y the master  1–9 foes by the area's legend.
 */
export const TILE = 16
/** Columns in view: 16 at the least, more on a wide screen (see setViewCols). */
export let VIEW_COLS = 16
export const VIEW_ROWS = 13
export let VIEW_W = VIEW_COLS * TILE
/** The columns of one screen of a map, as the map counts the screens it has seen. */
const SCREEN_COLS = 16

/** Shows [cols] columns: what a wide window has room for. The view follows at the next step. */
export function setViewCols(cols: number) {
  VIEW_COLS = Math.max(16, Math.round(cols))
  VIEW_W = VIEW_COLS * TILE
}
export const VIEW_H = VIEW_ROWS * TILE
export const DT = 1 / 60

export type Dir = 'down' | 'up' | 'left' | 'right'
export const VEC: Record<Dir, { x: number; y: number }> = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }
export const DIRS: Dir[] = ['down', 'up', 'left', 'right']
const BACK: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' }

export type Spot = { col: number; row: number }
export const key = (s: Spot) => `${s.col},${s.row}`
export const center = (s: Spot) => ({ x: s.col * TILE + TILE / 2, y: s.row * TILE + TILE / 2 })

/** What each thing found does; a world names its own things and says which kind each is. */
export type ItemKind = 'sword' | 'shield' | 'fire' | 'boomerang' | 'bomb' | 'hook' | 'glove' | 'flippers'
/** In a chest: a thing (by its id), or one of these. */
export type Treasure = string
export type Npc = { at: Spot; id: string; look: string; needs?: string; gone?: string }
export type Warp = { area: string; at: Spot; dir?: Dir }

export type AreaDef = {
  id: string
  tiles: string[]
  /** The foe each digit on the map stands for. */
  legend: Record<string, string>
  /** One open land the view follows the hero over (the overworld); otherwise rooms cut by walls and doors. */
  open?: boolean
  /** A dungeon: its own small keys, master key, map and compass. */
  dungeon?: boolean
  chests: Record<string, Treasure>
  npcs: Npc[]
  signs: Record<string, string>
  /** Where each way in or out leads, by its tile. */
  warps: Record<string, Warp>
  /** A tile inside each dark room. */
  dark?: Spot[]
  boss?: string
  /** What the master leaves besides a heart: a flame, a chip. */
  prize?: string
}

export type Attack = 'sword' | 'fire' | 'boomerang' | 'bomb' | 'hook' | 'beam' | 'thrown' | 'reflect'

export type FoeDef = {
  /** Its way of moving and fighting: see foes.ts. */
  kind: string
  hp: number
  damage: number
  half: number
  fly?: boolean
  ghost?: boolean
  boss?: boolean
  /** Not needed to clear a room (traps, turrets). */
  noCount?: boolean
  /** What does it no harm: a blow from these clinks off (or only knocks it back). */
  immune?: Attack[]
  /** What hurts it double. */
  weak?: Attack[]
  /** A shield held before it ('front'), or a shell that only a bomb, hook or boomerang turns over. */
  guard?: 'front' | 'shell'
  /** What it splits into when it falls. */
  split?: string
  speed?: number
}

export type Line = { key: string; values?: Record<string, string | number> }
export type Talk = { lines: Line[]; index: number; speaker?: string; choice?: { options: Line[]; pick: number; run: (g: Game, pick: number) => void }; then?: (g: Game) => void }

export type Story = {
  /** A new journey begins. */
  start(g: Game): void
  talk(g: Game, npc: Npc): void
  /** The attack button aimed at a tile: true when the story did something with it. */
  interact?(g: Game, at: Spot, char: string): boolean
  /** Walking into a tile that does not give way: true when the story said something. */
  bump?(g: Game, at: Spot, char: string): boolean
  /** Stepping on a way in or out: false keeps the hero here (the story says why). */
  warp?(g: Game, warp: Warp, at: Spot): boolean
  /** After a thing was found and held up. */
  got?(g: Game, treasure: Treasure): void
  bossDown?(g: Game, foe: Foe): void
  /** The master's prize taken. */
  prize?(g: Game, prize: string): void
  /** A scene playing with no one at the keys. */
  scene?(g: Game): void
  /** What the sword can do by now. */
  canSpin?(g: Game): boolean
  beam?(g: Game): boolean
  reflect?(g: Game): boolean
  power?(g: Game): number
  /** The last master fell a moment ago ([Game.ending] ran out). */
  ended?(g: Game): void
  /** Each step in play, for what the story watches. */
  tick?(g: Game): void
}

export type Rules = { hearts: number; extra: (damage: number) => number; drop: number; respawnHearts: number | 'all' }

export type World = {
  id: string
  areas: Record<string, AreaDef>
  /** The things there are, in the order the menu shows them. */
  items: Record<string, ItemKind>
  foes: Record<string, FoeDef>
  /** Solid decor of this world, besides the shared solid tiles. */
  solid: string
  start: { area: string; at: Spot; dir: Dir }
  rules: Record<Level, Rules>
  story: Story
}

export type Foe = {
  id: number
  kind: string
  def: FoeDef
  x: number
  y: number
  hp: number
  max: number
  dir: Dir
  t: number
  mode: string
  vx: number
  vy: number
  hurt: number
  kx: number
  ky: number
  knock: number
  air: number
  stun: number
  /** Burning (a muck-coated master set alight). */
  burn: number
  seed: number
  /** Where it was put, for foes of open land that come back. */
  spawn?: number
  home: { x: number; y: number }
  /** A count the foe's way keeps for itself: hops, shots, phases. */
  n: number
  gx: number
  gy: number
}

export type ShotKind = 'rock' | 'arrow' | 'bone' | 'spark' | 'feather' | 'orb' | 'flame' | 'beam' | 'rang' | 'thrown' | 'axe' | 'wave'
export type Shot = { x: number; y: number; vx: number; vy: number; kind: ShotKind; life: number; mine: boolean; t: number; carry?: string; back?: boolean; hit?: Set<number>; r?: number }
export type DropKind = 'heart' | 'shell' | 'shells5' | 'bombs' | 'container' | 'prize' | 'key'
export type Drop = { x: number; y: number; kind: DropKind; life: number; t: number; carried?: boolean }
export type EffectKind = 'poof' | 'burn' | 'blast' | 'sparkle' | 'splash' | 'clink' | 'leaves' | 'spin' | 'dust' | 'hit' | 'shatter' | 'ring' | 'rubble'
export type Effect = { x: number; y: number; kind: EffectKind; t: number; r?: number; color?: string }
export type Block = { col: number; row: number; home: Spot; slide: number; dx: number; dy: number }
export type Room = { id: number; c0: number; r0: number; c1: number; r1: number }

/** [attack] is the sword button just pressed, [hold] while it is held (a charged spin). */
export type Controls = { dx: number; dy: number; attack: boolean; item: boolean; next: boolean; up: boolean; down: boolean; hold?: boolean }

export type Save = {
  v: 3
  area: string
  x: number
  y: number
  dir: Dir
  hp: number
  maxHp: number
  pieces: number
  items: string[]
  selected: string | null
  bombs: number
  shells: number
  keys: Record<string, number>
  bossKeys: string[]
  maps: string[]
  compasses: string[]
  prizes: string[]
  beaten: string[]
  /** Tiles changed for good, as area:col,row → the tile now. */
  changed: Record<string, string>
  /** Rooms (and stretches of open land) seen, by area. */
  visited: Record<string, string[]>
  flags: string[]
  time: number
  deaths: number
  spawn: { area: string; x: number; y: number }
}

export type Phase = 'play' | 'talk' | 'shift' | 'fade' | 'dead' | 'won'

type Spawn = { col: number; row: number; kind: string; room: number; state: 'idle' | 'alive' | 'dead' }

export type Game = {
  world: World
  save: Save
  level: Level
  /** This game's number, so a drawing cache never mixes two games. */
  uid: number
  tiles: string[][]
  version: number
  /** A version for each 16 × 16 chunk of tiles, so a drawing of it knows when to draw anew. */
  chunks: Record<string, number>
  rooms: Room[]
  roomAt: Int16Array
  room: number
  camera: { x: number; y: number }
  shift?: { from: { x: number; y: number }; to: { x: number; y: number }; t: number; dx: number; dy: number; fromRoom?: number }
  phase: Phase
  fade: number
  fadeTo?: { area: string; x: number; y: number; dir?: Dir; then?: (g: Game) => void }
  /** Where the hero came into this room: a fall puts it back there. */
  entry: { x: number; y: number }
  foes: Foe[]
  spawns: Spawn[]
  shots: Shot[]
  bombsOut: { x: number; y: number; fuse: number }[]
  drops: Drop[]
  effects: Effect[]
  blocks: Block[]
  hook?: { x: number; y: number; dir: Dir; dist: number; back: boolean; pull?: { x: number; y: number }; grab?: Drop }
  /** What the hero carries over its head: a pot, a stone. */
  carry?: string
  lift: number
  swing: number
  swingHits: Set<number>
  hurt: number
  knock: { x: number; y: number; t: number }
  falling: number
  push: number
  itemCool: number
  walk: number
  swimming: boolean
  talk?: Talk
  sounds: SoundName[]
  dirty: boolean
  banner?: { key: string; t: number }
  shake: number
  nextId: number
  random: () => number
  dead: number
  ending: number
  scene?: { id: string; t: number }
  /** A little cut scene playing (quest/cine.ts). */
  cine?: Cine
  charge: number
  /** Foes came out in this room: once they are all down, it is cleared. */
  armed: boolean
  spin: number
  freeze: number
  holding?: string
  orbCool: number
  /** For tests: no foes anywhere. */
  quiet: boolean
}

export const isBoss = (foe: Foe) => !!foe.def.boss
export const HERO_HALF = 5
const HERO_SPEED = 82
const HOOK_SPEED = 280
const HOOK_RANGE = 7 * TILE
const PULL_SPEED = 210
const RANG_RANGE = 6 * TILE
export const SWING = 0.24
export const SPIN = 0.4
export const CHARGE = 0.6

let games = 0

// ── Starting and keeping ────────────────────────────────────────────────────

export function newSave(world: World, level: Level): Save {
  const at = center(world.start.at)
  const hearts = world.rules[level].hearts * 2
  return {
    v: 3, area: world.start.area, x: at.x, y: at.y, dir: world.start.dir, hp: hearts, maxHp: hearts, pieces: 0,
    items: [], selected: null, bombs: 0, shells: 0, keys: {}, bossKeys: [], maps: [], compasses: [], prizes: [], beaten: [],
    changed: {}, visited: {}, flags: [], time: 0, deaths: 0, spawn: { area: world.start.area, x: at.x, y: at.y },
  }
}

export function newGame(world: World, level: Level, kept?: Save, seed = 1, options: { quiet?: boolean } = {}): Game {
  const fresh = !kept || kept.v !== 3 || !world.areas[kept.area]
  const save = fresh ? newSave(world, level) : structuredClone(kept)
  const g: Game = {
    world, save, level, uid: ++games, tiles: [], version: 0, chunks: {}, rooms: [], roomAt: new Int16Array(0), room: 0, camera: { x: 0, y: 0 },
    phase: 'play', fade: 0, entry: { x: save.x, y: save.y }, foes: [], spawns: [], shots: [], bombsOut: [], drops: [], effects: [], blocks: [], armed: false,
    lift: 0, swing: 0, swingHits: new Set(), hurt: 0, knock: { x: 0, y: 0, t: 0 }, falling: 0, push: 0, itemCool: 0, walk: 0, swimming: false,
    sounds: [], dirty: false, shake: 0, nextId: 1, random: stream(seed), dead: 0, ending: 0, charge: 0, spin: 0, freeze: 0, orbCool: 0,
    quiet: !!options.quiet,
  }
  enterArea(g, save.area, save.x, save.y)
  if (fresh) world.story.start(g)
  return g
}

export const snapshot = (g: Game): Save => structuredClone(g.save)

function stream(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

// ── The map ─────────────────────────────────────────────────────────────────

export const area = (g: Game) => g.world.areas[g.save.area]!
export const has = (g: Game, kind: ItemKind) => g.save.items.some(item => g.world.items[item] === kind)
export const flag = (g: Game, name: string) => g.save.flags.includes(name)
export function mark(g: Game, name: string) {
  if (!flag(g, name)) g.save.flags.push(name)
  g.dirty = true
}

const DOORS = 'DLKHG'
const WALLISH = '#c'

/** Cuts an area into rooms: floor joined up without passing a wall or a door. Open land is one room. */
export function cutRooms(def: AreaDef): { rooms: Room[]; roomAt: Int16Array } {
  const rows = def.tiles.length
  const cols = def.tiles[0]!.length
  const roomAt = new Int16Array(cols * rows).fill(-1)
  if (def.open) {
    roomAt.fill(0)
    return { rooms: [{ id: 0, c0: 0, r0: 0, c1: cols - 1, r1: rows - 1 }], roomAt }
  }
  const rooms: Room[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const char = def.tiles[row]![col]!
      if (roomAt[row * cols + col] !== -1 || WALLISH.includes(char) || DOORS.includes(char)) continue
      const room: Room = { id: rooms.length, c0: col, r0: row, c1: col, r1: row }
      const queue = [col, row]
      while (queue.length) {
        const r = queue.pop()!
        const c = queue.pop()!
        if (c < 0 || r < 0 || c >= cols || r >= rows || roomAt[r * cols + c] !== -1) continue
        const ch = def.tiles[r]![c]!
        if (WALLISH.includes(ch) || DOORS.includes(ch)) continue
        roomAt[r * cols + c] = room.id
        room.c0 = Math.min(room.c0, c); room.c1 = Math.max(room.c1, c)
        room.r0 = Math.min(room.r0, r); room.r1 = Math.max(room.r1, r)
        queue.push(c + 1, r, c - 1, r, c, r + 1, c, r - 1)
      }
      // Its walls belong to its view.
      room.c0 = Math.max(0, room.c0 - 1); room.r0 = Math.max(0, room.r0 - 1)
      room.c1 = Math.min(cols - 1, room.c1 + 1); room.r1 = Math.min(rows - 1, room.r1 + 1)
      rooms.push(room)
    }
  }
  return { rooms, roomAt }
}

const cutCache = new WeakMap<AreaDef, ReturnType<typeof cutRooms>>()
export function roomsOf(def: AreaDef) {
  let cut = cutCache.get(def)
  if (!cut) cutCache.set(def, (cut = cutRooms(def)))
  return cut
}

export function roomAtSpot(g: Game, col: number, row: number): number {
  const cols = g.tiles[0]?.length ?? 0
  if (col < 0 || row < 0 || col >= cols || row >= g.tiles.length) return -1
  return g.roomAt[row * cols + col]!
}

function enterArea(g: Game, id: string, x: number, y: number) {
  const def = g.world.areas[id]!
  g.save.area = id
  g.spawns = []
  g.blocks = []
  const cut = roomsOf(def)
  g.rooms = cut.rooms
  g.roomAt = cut.roomAt
  g.tiles = def.tiles.map((line, row) => [...line].map((char, col) => {
    if (/[1-9]/.test(char) || char === 'Y') {
      const kind = char === 'Y' ? def.boss! : def.legend[char]
      if (kind) g.spawns.push({ col, row, kind, room: g.roomAt[row * line.length + col]!, state: 'idle' })
      return '.'
    }
    if (char === 'M') {
      g.blocks.push({ col, row, home: { col, row }, slide: 0, dx: 0, dy: 0 })
      return '.'
    }
    return g.save.changed[`${id}:${col},${row}`] ?? char
  }))
  g.version++
  g.chunks = {}
  g.save.x = x
  g.save.y = y
  g.entry = { x, y }
  g.carry = undefined
  if (def.dungeon) g.save.spawn = { area: id, x, y }
  const here = roomAtSpot(g, Math.floor(x / TILE), Math.floor(y / TILE))
  g.room = here >= 0 ? here : 0
  enterRoom(g)
  g.camera = cameraFor(g, g.room, x, y)
}

export function tileAt(g: Game, col: number, row: number): string {
  return g.tiles[row]?.[col] ?? '#'
}

export function setTile(g: Game, col: number, row: number, char: string, keep = true) {
  if (!g.tiles[row] || col < 0 || col >= g.tiles[row]!.length) return
  g.tiles[row]![col] = char
  g.version++
  // The tiles round it may look different now too.
  for (const [dc, dr] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const k = `${Math.floor((col + dc) / 16)},${Math.floor((row + dr) / 16)}`
    g.chunks[k] = (g.chunks[k] ?? 0) + 1
  }
  if (keep) g.save.changed[`${g.save.area}:${col},${row}`] = char
}

/** Every tile joined to [col], [row] that is the same as it: both halves of a door, a wall's cracks. */
function cluster(g: Game, col: number, row: number): Spot[] {
  const char = tileAt(g, col, row)
  const seen = new Set<string>()
  const out: Spot[] = []
  const queue: Spot[] = [{ col, row }]
  while (queue.length) {
    const s = queue.pop()!
    const k = key(s)
    if (seen.has(k) || tileAt(g, s.col, s.row) !== char) continue
    seen.add(k)
    out.push(s)
    for (const d of Object.values(VEC)) queue.push({ col: s.col + d.x, row: s.row + d.y })
  }
  return out
}

function roomTiles(g: Game, room = g.room): Spot[] {
  const r = g.rooms[room]
  if (!r || area(g).open) return []
  const out: Spot[] = []
  for (let row = r.r0; row <= r.r1; row++) {
    for (let col = r.c0; col <= r.c1; col++) {
      if (roomAtSpot(g, col, row) === room || isEdgeOf(g, col, row, room)) out.push({ col, row })
    }
  }
  return out
}

/** A door or wall tile next to [room]'s floor. */
function isEdgeOf(g: Game, col: number, row: number, room: number) {
  if (roomAtSpot(g, col, row) !== -1) return false
  return DIRS.some(d => roomAtSpot(g, col + VEC[d].x, row + VEC[d].y) === room)
}

const SOLID = new Set([...'#TbrRkxoSZCOBlFcLKGJ'])
type Mover = 'hero' | 'walker' | 'flyer' | 'ghost'

/** Whether the red pegs are up (otherwise the blue ones are). */
export const redUp = (g: Game) => !flag(g, `blue:${g.save.area}`)

export function solidTile(g: Game, col: number, row: number, who: Mover): boolean {
  if (who === 'ghost') return false
  const char = tileAt(g, col, row)
  if (area(g).warps[`${col},${row}`]) return who !== 'hero'
  if (char === 'Q') return false
  if (char === 'H') return who !== 'hero' || (roomAtSpot(g, col, row) === -1 && isEdgeOf(g, col, row, g.room) && foesLeft(g) && g.phase === 'play')
  if (char === 'P') return redUp(g)
  if (char === 'I') return !redUp(g)
  if (char === 'D') return who !== 'hero' && area(g).dungeon === true
  if (SOLID.has(char) || g.world.solid.includes(char)) return true
  if (char === 'w') return who === 'walker' || (who === 'hero' && !has(g, 'flippers'))
  if (char === '~') return who !== 'flyer'
  if (char === 'v') return who === 'walker'
  if (g.blocks.some(block => block.col === col && block.row === row)) return true
  return false
}

export const foesLeft = (g: Game) => g.foes.some(foe => foe.hp > 0 && !foe.def.noCount)
const bossAlive = (g: Game) => g.foes.some(foe => isBoss(foe) && foe.hp > 0)

/** Whether a box of half size [half] at [x], [y] runs into anything [who] cannot pass. */
function blocked(g: Game, x: number, y: number, half: number, who: Mover, from?: { x: number; y: number }): boolean {
  const left = Math.floor((x - half) / TILE)
  const right = Math.floor((x + half - 0.01) / TILE)
  const top = Math.floor((y - half) / TILE)
  const bottom = Math.floor((y + half - 0.01) / TILE)
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) {
      if (!solidTile(g, col, row, who)) continue
      // A peg that rose under the hero lets it walk off.
      const char = tileAt(g, col, row)
      if (from && (char === 'P' || char === 'I') && overlaps(from, half, col, row)) continue
      return true
    }
  }
  if (who === 'hero') {
    for (const npc of npcsHere(g)) {
      const at = center(npc.at)
      if (Math.abs(at.x - x) < half + 6 && Math.abs(at.y - y) < half + 6) return true
    }
  }
  return false
}

const overlaps = (p: { x: number; y: number }, half: number, col: number, row: number) =>
  p.x + half > col * TILE && p.x - half < (col + 1) * TILE && p.y + half > row * TILE && p.y - half < (row + 1) * TILE

// ── Rooms and the view ──────────────────────────────────────────────────────

/**
 * Where the view stands to show [x], [y] in [room]: on the hero, kept inside the room. A room
 * smaller than the view that is already all in sight (a closet off a hall) leaves the view where it is.
 */
export function cameraFor(g: Game, room: number, x: number, y: number, keep?: { x: number; y: number }) {
  const r = g.rooms[room] ?? g.rooms[0]!
  // A map narrower or lower than the view is always shown in the middle.
  const small = (g.tiles[0]?.length ?? 0) * TILE <= VIEW_W || g.tiles.length * TILE <= VIEW_H
  if (keep && !small && (r.c1 - r.c0 + 1) * TILE <= VIEW_W && (r.r1 - r.r0 + 1) * TILE <= VIEW_H
    && r.c0 * TILE >= keep.x && (r.c1 + 1) * TILE <= keep.x + VIEW_W && r.r0 * TILE >= keep.y && (r.r1 + 1) * TILE <= keep.y + VIEW_H) return { ...keep }
  const fit = (at: number, from: number, to: number, size: number) => {
    const min = from * TILE
    const max = (to + 1) * TILE - size
    if (max <= min) return Math.round((min + max) / 2)
    return Math.round(Math.max(min, Math.min(max, at - size / 2)))
  }
  return { x: fit(x, r.c0, r.c1, VIEW_W), y: fit(y, r.r0, r.r1, VIEW_H) }
}

function enterRoom(g: Game) {
  g.foes = []
  g.shots = []
  g.bombsOut = []
  g.drops = []
  g.hook = undefined
  const def = area(g)
  for (const block of g.blocks) {
    if (roomAtSpot(g, block.home.col, block.home.row) !== g.room) continue
    if (!solved(g)) Object.assign(block, { col: block.home.col, row: block.home.row, slide: 0 })
  }
  markVisited(g)
  for (const spawn of g.spawns) spawn.state = 'idle'
  g.armed = false
  if (!def.open && !g.quiet && !flag(g, `clear:${def.id}:${g.room}`)) {
    for (const [index, spawn] of g.spawns.entries()) {
      if (spawn.room !== g.room) continue
      if (g.world.foes[spawn.kind]?.boss && g.save.beaten.includes(spawn.kind)) continue
      addFoe(g, spawn.kind, spawn.col * TILE + TILE / 2, spawn.row * TILE + TILE / 2, index)
      spawn.state = 'alive'
    }
    g.armed = g.foes.some(foe => !foe.def.noCount && !foe.def.boss)
  }
  if (def.open) activateSpawns(g, true)
  // A master's room, once beaten: its prize waits, unless taken.
  if (def.boss && g.save.beaten.includes(def.boss) && g.spawns.some(s => s.kind === def.boss && s.room === g.room)) {
    const at = bossSpot(g)
    if (!flag(g, `container:${def.id}`)) g.drops.push({ x: at.x - 24, y: at.y, kind: 'container', life: Infinity, t: 0 })
    if (def.prize && !g.save.prizes.includes(def.prize)) g.drops.push({ x: at.x + 24, y: at.y, kind: 'prize', life: Infinity, t: 0 })
  }
  const boss = g.foes.find(isBoss)
  if (boss && !g.quiet && !flag(g, `met:${boss.kind}`)) {
    // The first meeting: the view goes over to the master, it shows itself, its name comes up.
    mark(g, `met:${boss.kind}`)
    const at = { x: boss.x, y: boss.y }
    cine(g, [
      { wait: 0.3 },
      { pan: at, time: 0.9 },
      { all: [{ shake: 0.6 }, { sound: 'boss' }, { effect: 'ring', at }] },
      { wait: 0.4 },
      { run: game => { game.banner = { key: `bosses.${boss.kind}`, t: 2 } } },
      { wait: 1.3 },
      { pan: 'hero', time: 0.6 },
    ])
  } else if (boss) {
    g.banner = { key: `bosses.${boss.kind}`, t: 2.5 }
    g.sounds.push('boss')
  }
  g.dirty = true
}

function bossSpot(g: Game) {
  const spawn = g.spawns.find(s => s.kind === area(g).boss)
  return spawn ? center(spawn) : { x: g.save.x, y: g.save.y - 32 }
}

function markVisited(g: Game) {
  const def = area(g)
  const list = (g.save.visited[def.id] ??= [])
  const here = def.open ? `${Math.floor(g.save.x / (SCREEN_COLS * TILE))},${Math.floor(g.save.y / VIEW_H)}` : String(g.room)
  if (!list.includes(here)) {
    list.push(here)
    g.dirty = true
  }
}

/** On open land the foes come as their places come into view, and go (and come back) when left far behind. */
function activateSpawns(g: Game, all = false) {
  if (g.quiet) return
  const cam = g.camera
  const near = (x: number, y: number, margin: number) => x > cam.x - margin && x < cam.x + VIEW_W + margin && y > cam.y - margin && y < cam.y + VIEW_H + margin
  for (const [index, spawn] of g.spawns.entries()) {
    const at = center(spawn)
    if (spawn.state === 'idle' && near(at.x, at.y, all ? -8 : 24) && Math.hypot(at.x - g.save.x, at.y - g.save.y) > 56) {
      addFoe(g, spawn.kind, at.x, at.y, index)
      spawn.state = 'alive'
    } else if (spawn.state === 'dead' && !near(at.x, at.y, VIEW_W)) spawn.state = 'idle'
  }
  for (const foe of g.foes) {
    if (foe.spawn === undefined || foe.hp <= 0) continue
    if (!near(foe.x, foe.y, 96) && !near(foe.home.x, foe.home.y, 96)) {
      foe.hp = 0
      g.spawns[foe.spawn]!.state = 'idle'
    }
  }
  g.foes = g.foes.filter(foe => foe.hp > 0 || isBoss(foe))
}

export function addFoe(g: Game, kind: string, x: number, y: number, spawn?: number): Foe {
  const def = g.world.foes[kind]!
  const foe: Foe = {
    id: g.nextId++, kind, def, x, y, hp: def.hp, max: def.hp, dir: 'down', t: g.random() * 1.2, mode: 'idle', vx: 0, vy: 0, hurt: 0, kx: 0, ky: 0,
    knock: 0, air: 0, stun: 0, burn: 0, seed: g.random(), spawn, home: { x, y }, n: 0, gx: x, gy: y,
  }
  ARCHETYPES[def.kind]?.init?.(g, foe)
  g.foes.push(foe)
  return foe
}

function solved(g: Game): boolean {
  return flag(g, `solved:${g.save.area}:${g.room}`)
}

/** A room's puzzle: braziers all lit, or switches all held, or (with nothing else) its foes all gone. */
function checkPuzzle(g: Game) {
  if (area(g).open || solved(g)) return
  const tiles = roomTiles(g)
  const gates = tiles.filter(s => tileAt(g, s.col, s.row) === 'G')
  if (!gates.length) return
  const braziers = tiles.filter(s => 'Bl'.includes(tileAt(g, s.col, s.row)) && roomAtSpot(g, s.col, s.row) === g.room)
  const switches = tiles.filter(s => tileAt(g, s.col, s.row) === 'X')
  let done = false
  if (braziers.length) done = braziers.every(s => tileAt(g, s.col, s.row) === 'l')
  else if (switches.length) {
    const hero = { col: Math.floor(g.save.x / TILE), row: Math.floor(g.save.y / TILE) }
    const blocksHere = g.blocks.some(block => roomAtSpot(g, block.home.col, block.home.row) === g.room)
    done = switches.every(s => g.blocks.some(block => block.col === s.col && block.row === s.row && !block.slide) || (!blocksHere && hero.col === s.col && hero.row === s.row))
  } else done = !foesLeft(g) && g.spawns.some(s => s.room === g.room)
  if (!done) return
  mark(g, `solved:${g.save.area}:${g.room}`)
  for (const s of gates) {
    for (const part of cluster(g, s.col, s.row)) setTile(g, part.col, part.row, 'D')
    g.effects.push({ ...center(s), kind: 'poof', t: 0 })
  }
  g.sounds.push('secret')
}

// ── Talking ─────────────────────────────────────────────────────────────────

export function say(g: Game, lines: Line[], speaker?: string, then?: (g: Game) => void) {
  g.talk = { lines, index: 0, speaker, then }
  g.phase = 'talk'
}

/** Says [lines] and then offers [options]; [run] gets the pick. */
export function ask(g: Game, lines: Line[], speaker: string | undefined, options: Line[], run: (g: Game, pick: number) => void) {
  say(g, lines, speaker)
  g.talk!.choice = { options, pick: 0, run }
}

function advanceTalk(g: Game, input: Controls) {
  const talk = g.talk!
  const last = talk.index >= talk.lines.length - 1
  if (last && talk.choice) {
    if (input.up) talk.choice.pick = (talk.choice.pick + talk.choice.options.length - 1) % talk.choice.options.length
    if (input.down) talk.choice.pick = (talk.choice.pick + 1) % talk.choice.options.length
    if (input.attack || input.item) {
      const choice = talk.choice
      g.talk = undefined
      g.phase = 'play'
      choice.run(g, choice.pick)
    }
    return
  }
  if (!(input.attack || input.item)) return
  g.sounds.push('talk')
  if (!last) {
    talk.index++
    return
  }
  g.talk = undefined
  g.holding = undefined
  if (g.phase === 'talk') g.phase = 'play'
  talk.then?.(g)
}

/** The people about now: some come and go with what has happened. */
export function npcsHere(g: Game): Npc[] {
  const flags = g.save.flags
  return area(g).npcs.filter(npc => (!npc.needs || flags.includes(npc.needs)) && (!npc.gone || !flags.includes(npc.gone)))
}

// ── A step of the game ──────────────────────────────────────────────────────

export function step(g: Game, input: Controls) {
  if (g.freeze > 0) {
    g.freeze--
    return
  }
  if (g.banner && (g.banner.t -= DT) <= 0) g.banner = undefined
  if (g.shake > 0) g.shake -= DT
  for (const effect of g.effects) effect.t += DT
  g.effects = g.effects.filter(effect => effect.t < (effect.kind === 'ring' ? 0.9 : 0.5))
  switch (g.phase) {
    case 'talk': return advanceTalk(g, input)
    case 'shift': return stepShift(g)
    case 'fade': return stepFade(g)
    case 'dead': return stepDead(g)
    case 'won': return
  }
  g.save.time += DT
  if (g.cine) {
    stepCine(g, { w: VIEW_W, h: VIEW_H }, DT)
    // The scene over: the view goes back to the hero.
    if (!g.cine && g.phase === 'play') g.camera = area(g).open ? cameraFor(g, 0, g.save.x, g.save.y) : cameraFor(g, g.room, g.save.x, g.save.y)
    return
  }
  if (g.scene) return g.world.story.scene?.(g)
  if (g.ending > 0) {
    g.ending -= DT
    if (g.ending <= 0) g.world.story.ended?.(g)
    return
  }
  stepHero(g, input)
  if (g.phase !== 'play') return
  if (area(g).open && Math.floor(g.save.time * 60) % 6 === 0) activateSpawns(g)
  stepFoes(g)
  stepShots(g)
  stepBombs(g)
  stepDrops(g)
  stepBlocks(g)
  checkPuzzle(g)
  if (g.orbCool > 0) g.orbCool -= DT
  // Cleared: shutters open, hidden chests show, and the room stays cleared.
  if (!area(g).open && g.armed && !foesLeft(g)) {
    g.armed = false
    for (const s of g.spawns) if (s.room === g.room && s.state === 'alive') s.state = 'dead'
    let shown = false
    for (const s of roomTiles(g)) {
      if (tileAt(g, s.col, s.row) === 'Q') {
        setTile(g, s.col, s.row, 'C')
        g.effects.push({ ...center(s), kind: 'poof', t: 0 })
        shown = true
      }
    }
    const shutters = roomTiles(g).some(s => tileAt(g, s.col, s.row) === 'H')
    if (shown || shutters) {
      g.sounds.push('secret')
      if (!g.foes.some(isBoss)) mark(g, `clear:${g.save.area}:${g.room}`)
    }
  }
  g.world.story.tick?.(g)
  if (g.phase === 'play' && area(g).open) {
    g.camera = cameraFor(g, 0, g.save.x, g.save.y)
    markVisited(g)
  } else if (g.phase === 'play') g.camera = cameraFor(g, g.room, g.save.x, g.save.y, g.camera)
}

/** The charged spin: all round; with fire in the sword it burns thorns and lights braziers near. */
function startSpin(g: Game) {
  const s = g.save
  g.spin = SPIN
  g.swing = 0
  g.swingHits = new Set()
  g.sounds.push('swing')
  g.effects.push({ x: s.x, y: s.y, kind: 'spin', t: 0 })
  if (!g.world.story.canSpin?.(g)) return
  const col0 = Math.floor(s.x / TILE)
  const row0 = Math.floor(s.y / TILE)
  for (let row = row0 - 2; row <= row0 + 2; row++) {
    for (let col = col0 - 2; col <= col0 + 2; col++) {
      if (Math.hypot(col * TILE + 8 - s.x, row * TILE + 8 - s.y) > 30) continue
      const char = tileAt(g, col, row)
      if (char === 'B') { setTile(g, col, row, 'l'); g.sounds.push('fire') }
      if (char === 'x') burnThorns(g, col, row)
    }
  }
}

/** Fire runs through a whole hedge of thorns. */
function burnThorns(g: Game, col: number, row: number) {
  for (const s of cluster(g, col, row)) {
    setTile(g, s.col, s.row, groundOf(g, s))
    g.effects.push({ ...center(s), kind: 'burn', t: 0 })
  }
  g.sounds.push('fire')
}

function stepHero(g: Game, input: Controls) {
  const s = g.save
  if (g.hurt > 0) g.hurt -= DT
  if (g.itemCool > 0) g.itemCool -= DT
  if (g.lift > 0) g.lift -= DT
  if (g.falling > 0) {
    g.falling -= DT
    if (g.falling <= 0) {
      s.x = g.entry.x
      s.y = g.entry.y
      hurtHero(g, 1, s.x, s.y, false)
    }
    return
  }
  if (g.hook) return stepHook(g)
  g.swimming = tileAt(g, Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === 'w'
  const canCharge = has(g, 'sword') && !g.carry && !g.swimming
  if (canCharge && input.hold && g.spin <= 0 && g.knock.t <= 0 && (g.charge > 0 || g.swing <= 0)) {
    const was = g.charge
    g.charge += DT
    if (was < CHARGE && g.charge >= CHARGE) g.sounds.push('talk')
  } else if (g.charge > 0) {
    const ready = g.charge >= CHARGE
    g.charge = 0
    if (ready && canCharge && g.knock.t <= 0) startSpin(g)
  }
  if (g.spin > 0) {
    g.spin -= DT
    swordHits(g)
  } else if (g.knock.t > 0) {
    g.knock.t -= DT
    moveHero(g, g.knock.x * DT, g.knock.y * DT)
  } else if (g.swing > 0) {
    g.swing -= DT
    swordHits(g)
  } else {
    let dx = input.dx
    let dy = input.dy
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2 }
    if (dx || dy) {
      const charging = g.charge > 0.12
      if (!charging) {
        if (!dy) s.dir = dx > 0 ? 'right' : 'left'
        else if (!dx) s.dir = dy > 0 ? 'down' : 'up'
        else if ((s.dir === 'up' || s.dir === 'down') !== true && (s.dir === 'left' || s.dir === 'right')) s.dir = dx > 0 ? 'right' : 'left'
        else s.dir = dy > 0 ? 'down' : 'up'
      }
      const stepBefore = Math.floor(g.walk * 3.5)
      g.walk += DT
      if (Math.floor(g.walk * 3.5) !== stepBefore) {
        const under = tileAt(g, Math.floor(s.x / TILE), Math.floor(s.y / TILE))
        g.effects.push({ x: s.x - VEC[s.dir].x * 4, y: s.y + 6, kind: under === 's' || under === 'w' ? 'splash' : 'dust', t: 0 })
      }
      const before = { x: s.x, y: s.y }
      const under = tileAt(g, Math.floor(s.x / TILE), Math.floor(s.y / TILE))
      const slow = charging ? 0.55 : g.swimming ? 0.6 : under === 's' || under === ';' ? 0.75 : g.carry ? 0.85 : 1
      moveHero(g, dx * HERO_SPEED * slow * DT, dy * HERO_SPEED * slow * DT)
      const stuck = before.x === s.x && before.y === s.y
      if (stuck && (!dx || !dy)) bump(g)
      else g.push = 0
    } else g.push = 0
    if (input.attack) {
      if (g.carry) throwCarried(g)
      else if (!interact(g) && !lift(g) && has(g, 'sword') && !g.swimming) {
        g.swing = SWING
        g.swingHits = new Set()
        g.sounds.push('swing')
        if (g.world.story.beam?.(g) && s.hp >= s.maxHp && !g.shots.some(shot => shot.kind === 'beam')) {
          const v = VEC[s.dir]
          g.shots.push({ x: s.x + v.x * 12, y: s.y - 2 + v.y * 12, vx: v.x * 220, vy: v.y * 220, kind: 'beam', life: 1.1, mine: true, t: 0 })
        }
        swordHits(g)
      }
    } else if (input.item) {
      if (g.carry) throwCarried(g)
      else if (!g.swimming) useItem(g)
    }
    if (input.next) {
      const owned = usable(g)
      if (owned.length) s.selected = owned[(owned.indexOf(s.selected ?? '') + 1) % owned.length] ?? null
    }
  }
  afterMove(g)
}

/** The things the B button can use, in the world's order. */
export function usable(g: Game): string[] {
  const kinds: ItemKind[] = ['fire', 'boomerang', 'bomb', 'hook']
  return Object.keys(g.world.items).filter(item => g.save.items.includes(item) && kinds.includes(g.world.items[item]!))
}

/** Moves the hero, sliding round corners it only just catches, as through a doorway. */
function moveHero(g: Game, dx: number, dy: number) {
  const s = g.save
  const boss = bossAlive(g)
  const from = { x: s.x, y: s.y }
  for (const [ax, ay] of [[dx, 0], [0, dy]] as const) {
    if (!ax && !ay) continue
    let nx = s.x + ax
    let ny = s.y + ay
    if (boss) {
      const r = g.rooms[g.room]!
      nx = Math.max((r.c0 + 1) * TILE + HERO_HALF, Math.min(r.c1 * TILE - HERO_HALF, nx))
      ny = Math.max((r.r0 + 1) * TILE + HERO_HALF, Math.min(r.r1 * TILE - HERO_HALF, ny))
    }
    if (!blocked(g, nx, ny, HERO_HALF, 'hero', from)) {
      s.x = nx
      s.y = ny
      continue
    }
    for (const shift of [1, 2, 3, 4, 5, 6, 7]) {
      let slid = false
      for (const sign of [1, -1]) {
        const ox = ay ? sign * shift : 0
        const oy = ax ? sign * shift : 0
        if (!blocked(g, nx + ox, ny + oy, HERO_HALF, 'hero', from) && !blocked(g, s.x + ox, s.y + oy, HERO_HALF, 'hero', from)) {
          s.x += Math.sign(ox) * Math.min(1, Math.abs(ox))
          s.y += Math.sign(oy) * Math.min(1, Math.abs(oy))
          slid = true
          break
        }
      }
      if (slid) break
    }
  }
}

export function frontTile(g: Game, reach = 9): Spot {
  const s = g.save
  const v = VEC[s.dir]
  return { col: Math.floor((s.x + v.x * reach) / TILE), row: Math.floor((s.y + v.y * reach) / TILE) }
}

/** Walking against something: a locked door opens with a key, a block moves after a moment's push, the story may say what it is. */
function bump(g: Game) {
  const s = g.save
  const front = frontTile(g)
  const char = tileAt(g, front.col, front.row)
  const def = area(g)
  if (def.dungeon && char === 'L' && (s.keys[def.id] ?? 0) > 0) {
    s.keys[def.id] = (s.keys[def.id] ?? 0) - 1
    openCluster(g, front, 'D')
    g.sounds.push('door')
    return
  }
  if (def.dungeon && char === 'K' && s.bossKeys.includes(def.id)) {
    openCluster(g, front, 'D')
    g.sounds.push('door')
    return
  }
  const block = g.blocks.find(b => b.col === front.col && b.row === front.row && !b.slide)
  if (block) {
    g.push += DT
    if (g.push > 0.3) {
      g.push = 0
      const v = VEC[s.dir]
      const to = { col: block.col + v.x, row: block.row + v.y }
      const char2 = tileAt(g, to.col, to.row)
      if (roomAtSpot(g, to.col, to.row) === g.room && '.,aX_p'.includes(char2) && !g.blocks.some(b => b.col === to.col && b.row === to.row) && !g.foes.some(f => f.hp > 0 && Math.floor(f.x / TILE) === to.col && Math.floor(f.y / TILE) === to.row)) {
        Object.assign(block, { col: to.col, row: to.row, dx: v.x, dy: v.y, slide: 1 })
        g.sounds.push('push')
      }
    }
    return
  }
  g.push += DT
  if (g.push > 0.25) {
    g.push = -1.5
    if (!g.world.story.bump?.(g, front, char) && def.dungeon && (char === 'L' || char === 'K')) say(g, [{ key: char === 'L' ? 'locked' : 'bossLocked' }])
  }
}

function openCluster(g: Game, at: Spot, to: string) {
  for (const s of cluster(g, at.col, at.row)) setTile(g, s.col, s.row, to)
  g.dirty = true
}

/** The attack button aimed at a chest, a person or a sign does that instead of a swing. */
function interact(g: Game): boolean {
  const s = g.save
  const front = frontTile(g, 10)
  const char = tileAt(g, front.col, front.row)
  if (char === 'C') {
    openChest(g, front)
    return true
  }
  if (g.world.story.interact?.(g, front, char)) return true
  if (char === 'S') {
    say(g, [{ key: `signs.${area(g).signs[key(front)] ?? 'none'}` }])
    return true
  }
  const v = VEC[s.dir]
  for (const npc of npcsHere(g)) {
    const at = center(npc.at)
    if (Math.abs(at.x - (s.x + v.x * 12)) < 12 && Math.abs(at.y - (s.y + v.y * 12)) < 12) {
      g.world.story.talk(g, npc)
      return true
    }
  }
  return false
}

/** Lifting a pot, or a stone with the glove. */
function lift(g: Game): boolean {
  const front = frontTile(g, 10)
  const char = tileAt(g, front.col, front.row)
  if (char !== 'k' && !(char === 'r' && has(g, 'glove'))) return false
  setTile(g, front.col, front.row, groundOf(g, front), char === 'r')
  g.carry = char
  g.lift = 0.2
  g.sounds.push('push')
  if (char === 'k') maybeDrop(g, front.col * TILE + 8, front.row * TILE + 8, 0.6)
  return true
}

/** What lies under a thing taken away: sand by the sea, floor or grass elsewhere. */
function groundOf(g: Game, at: Spot) {
  const around = DIRS.map(d => tileAt(g, at.col + VEC[d].x, at.row + VEC[d].y))
  if (around.filter(c => c === '_').length >= 2) return '_'
  if (around.filter(c => c === 'p').length >= 2) return 'p'
  return '.'
}

function throwCarried(g: Game) {
  const s = g.save
  const v = VEC[s.dir]
  g.shots.push({ x: s.x + v.x * 6, y: s.y - 12, vx: v.x * 170, vy: v.y * 170, kind: 'thrown', life: 0.42, mine: true, t: 0, carry: g.carry })
  g.carry = undefined
  g.sounds.push('swing')
}

function openChest(g: Game, at: Spot) {
  const treasure = area(g).chests[key(at)] ?? 'shells'
  setTile(g, at.col, at.row, 'O')
  give(g, treasure)
}

export function give(g: Game, treasure: Treasure, quiet = false) {
  const s = g.save
  const id = s.area
  switch (treasure) {
    case 'key': s.keys[id] = (s.keys[id] ?? 0) + 1; g.sounds.push('key'); break
    case 'bosskey': s.bossKeys.push(id); g.sounds.push('key'); break
    case 'map': s.maps.push(id); g.sounds.push('item'); break
    case 'compass': s.compasses.push(id); g.sounds.push('item'); break
    case 'heart': s.maxHp += 2; s.hp = s.maxHp; g.sounds.push('item'); break
    case 'piece':
      s.pieces++
      if (s.pieces >= 4) { s.pieces = 0; s.maxHp += 2; s.hp = s.maxHp }
      g.sounds.push('item')
      break
    case 'shells': s.shells += 50; g.sounds.push('coin'); break
    case 'shells20': s.shells += 20; g.sounds.push('coin'); break
    case 'bombs10': s.bombs = Math.min(30, s.bombs + 10); g.sounds.push('coin'); break
    default:
      if (!s.items.includes(treasure)) s.items.push(treasure)
      if (usable(g).includes(treasure)) s.selected = treasure
      if (g.world.items[treasure] === 'bomb') s.bombs = Math.max(s.bombs, 10)
      g.sounds.push('item')
  }
  g.dirty = true
  if (quiet) return
  g.holding = treasure
  const extra = treasure === 'piece' ? [{ key: s.pieces === 0 ? 'items.pieceFull' : 'items.pieceCount', values: { n: s.pieces } }] : []
  say(g, [{ key: `items.${treasure}` }, ...extra], undefined, game => game.world.story.got?.(game, treasure))
}

// ── The sword ───────────────────────────────────────────────────────────────

/** The blade's angle now: it sweeps a half circle, from one side of the hero over the front to the other. */
export function swordAngle(g: Game) {
  const v = VEC[g.save.dir]
  const progress = 1 - Math.max(0, g.swing) / SWING
  return Math.atan2(v.y, v.x) - Math.PI / 2 + Math.PI * Math.min(1, progress * 1.25)
}

export function bladeAngle(g: Game) {
  if (g.spin <= 0) return swordAngle(g)
  const v = VEC[g.save.dir]
  return Math.atan2(v.y, v.x) + Math.PI * 2 * (1 - g.spin / SPIN)
}

export function swordPoints(g: Game) {
  const s = g.save
  const a = bladeAngle(g)
  return [7, 12, 17, 21].map(r => ({ x: s.x + Math.cos(a) * r, y: s.y - 2 + Math.sin(a) * r }))
}

function swordHits(g: Game) {
  const points = swordPoints(g)
  for (const p of points) {
    const col = Math.floor(p.x / TILE)
    const row = Math.floor(p.y / TILE)
    const char = tileAt(g, col, row)
    if (char === 'b' || char === ';') {
      setTile(g, col, row, groundOf(g, { col, row }), false)
      g.effects.push({ ...center({ col, row }), kind: 'leaves', t: 0 })
      maybeDrop(g, col * TILE + 8, row * TILE + 8, char === 'b' ? 0.6 : 0.3)
    }
    if (char === 'J') hitOrb(g, col, row)
  }
  const touches = (x: number, y: number, half: number) => points.some(p => Math.abs(p.x - x) < half + 3 && Math.abs(p.y - y) < half + 3)
  for (const foe of g.foes) {
    if (foe.hp <= 0 || g.swingHits.has(foe.id) || !touches(foe.x, foe.y - foe.air, foe.def.half)) continue
    g.swingHits.add(foe.id)
    const v = toward(g.save, foe)
    const outcome = hitFoe(g, foe, 'sword', v.x, v.y, g.world.story.power?.(g) ?? 1)
    g.effects.push({ x: foe.x, y: foe.y - foe.air, kind: outcome === 'clink' ? 'clink' : 'hit', t: 0 })
    if (outcome === 'damage') g.freeze = isBoss(foe) ? 6 : 4
    else if (outcome === 'clink') {
      g.knock = { x: -v.x * 150, y: -v.y * 150, t: 0.12 }
      g.swing = 0
      g.spin = 0
    }
  }
  const reflect = g.world.story.reflect?.(g)
  for (const shot of g.shots) {
    if (shot.mine || !touches(shot.x, shot.y, 4)) continue
    if (shot.kind === 'orb') {
      // Batting a master's dark fire back at it.
      const boss = g.foes.find(foe => isBoss(foe) && foe.hp > 0)
      const target = boss ?? { x: shot.x - shot.vx, y: shot.y - shot.vy }
      const speed = Math.hypot(shot.vx, shot.vy) + 30
      const d = toward(shot, { x: target.x, y: target.y - (boss?.air ?? 0) })
      shot.vx = d.x * speed
      shot.vy = d.y * speed
    } else if (reflect && (shot.kind === 'rock' || shot.kind === 'feather' || shot.kind === 'arrow' || shot.kind === 'bone' || shot.kind === 'spark')) {
      shot.vx *= -1.3
      shot.vy *= -1.3
    } else continue
    shot.mine = true
    shot.life = 3
    g.sounds.push('hit')
    g.effects.push({ x: shot.x, y: shot.y, kind: 'sparkle', t: 0 })
  }
}

function hitOrb(g: Game, col: number, row: number) {
  if (g.orbCool > 0) return
  g.orbCool = 0.4
  if (flag(g, `blue:${g.save.area}`)) g.save.flags = g.save.flags.filter(f => f !== `blue:${g.save.area}`)
  else g.save.flags.push(`blue:${g.save.area}`)
  g.dirty = true
  g.version++
  g.sounds.push('click')
  g.effects.push({ ...center({ col, row }), kind: 'sparkle', t: 0 })
}

// ── Foes taking blows ───────────────────────────────────────────────────────

export type Outcome = 'damage' | 'clink' | 'stun' | 'knock' | 'miss'

/** A blow of [by] on [foe], coming along [dx], [dy]: what it does depends on the foe's guard and ways. */
export function hitFoe(g: Game, foe: Foe, by: Attack, dx: number, dy: number, amount = 1): Outcome {
  if (foe.hp <= 0 || foe.hurt > 0) return 'miss'
  const way = ARCHETYPES[foe.def.kind]
  if (way?.intangible?.(foe)) return 'miss'
  const own = way?.hit?.(g, foe, by, dx, dy)
  if (own === 'miss' || own === 'clink' || own === 'stun' || own === 'knock') {
    if (own === 'clink') clink(g, foe)
    if (own === 'knock') knockFoe(foe, dx, dy, 140)
    return own
  }
  const def = foe.def
  const dazed = foe.stun > 0 || foe.mode === 'flipped' || foe.mode === 'stun'
  if (own !== 'damage') {
    if (def.immune?.includes(by)) {
      if (by === 'sword' || by === 'thrown') knockFoe(foe, dx, dy, 140)
      clink(g, foe)
      return by === 'sword' && def.ghost ? 'knock' : 'clink'
    }
    if (def.guard === 'shell' && !dazed) {
      if (by === 'bomb' || by === 'hook' || by === 'boomerang') {
        foe.mode = 'flipped'
        foe.t = 0
        g.sounds.push('hit')
        if (by !== 'bomb') return 'stun'
      } else {
        clink(g, foe)
        ARCHETYPES[def.kind]?.clinked?.(g, foe)
        return 'clink'
      }
    }
    if (def.guard === 'front' && !dazed && (by === 'sword' || by === 'thrown' || by === 'fire' || by === 'beam')) {
      const facing = VEC[foe.dir]
      if (facing.x * -dx + facing.y * -dy > 0.5) {
        clink(g, foe)
        knockFoe(foe, dx, dy, 90)
        return 'clink'
      }
    }
    if (by === 'boomerang' || (by === 'hook' && !(def.hp <= 1 && !def.boss))) {
      if (def.boss) return 'miss'
      if (def.hp <= 1 && by === 'boomerang') return damageFoe(g, foe, 1, dx, dy)
      foe.stun = by === 'boomerang' ? 2.2 : 1.6
      g.sounds.push('hit')
      g.effects.push({ x: foe.x, y: foe.y - 10, kind: 'sparkle', t: 0 })
      return 'stun'
    }
  }
  const weak = def.weak?.includes(by) ? 2 : 1
  const power = by === 'bomb' ? 2 : amount
  return damageFoe(g, foe, power * weak, dx, dy)
}

function clink(g: Game, foe: Foe) {
  g.effects.push({ x: foe.x, y: foe.y - foe.air - 4, kind: 'clink', t: 0 })
  g.sounds.push('hit')
}

export function knockFoe(foe: Foe, x: number, y: number, speed: number) {
  if (isBoss(foe)) return
  foe.kx = x * speed
  foe.ky = y * speed
  foe.knock = 0.14
}

export function damageFoe(g: Game, foe: Foe, amount: number, dx: number, dy: number): Outcome {
  if (foe.hurt > 0 || foe.hp <= 0) return 'miss'
  foe.hp -= amount
  foe.hurt = isBoss(foe) ? 0.7 : 0.3
  knockFoe(foe, dx, dy, 180)
  g.sounds.push('hit')
  if (foe.hp > 0) {
    ARCHETYPES[foe.def.kind]?.hurt?.(g, foe)
    return 'damage'
  }
  g.sounds.push('kill')
  g.effects.push({ x: foe.x, y: foe.y - foe.air, kind: 'poof', t: 0 })
  if (foe.spawn !== undefined && g.spawns[foe.spawn]) g.spawns[foe.spawn]!.state = 'dead'
  if (foe.def.split && !isBoss(foe)) for (const side of [-1, 1]) addFoe(g, foe.def.split, foe.x + side * 8, foe.y).hurt = 0.3
  if (isBoss(foe)) bossDown(g, foe)
  else maybeDrop(g, foe.x, foe.y, 1)
  return 'damage'
}

export function maybeDrop(g: Game, x: number, y: number, odds: number) {
  if (g.random() > g.world.rules[g.level].drop * odds) return
  const roll = g.random()
  const s = g.save
  const kind: DropKind = has(g, 'bomb') && s.bombs < 5 && roll < 0.25 ? 'bombs' : roll < 0.45 ? 'heart' : roll < 0.9 ? 'shell' : 'shells5'
  g.drops.push({ x, y, kind, life: 8, t: 0 })
}

function bossDown(g: Game, foe: Foe) {
  g.save.beaten.push(foe.kind)
  g.foes = g.foes.filter(other => other === foe)
  g.shots = []
  g.shake = 0.6
  g.sounds.push('boom')
  g.dirty = true
  mark(g, `solved:${g.save.area}:${g.room}`)
  for (const s of roomTiles(g)) if (tileAt(g, s.col, s.row) === 'H') setTile(g, s.col, s.row, 'D')
  g.world.story.bossDown?.(g, foe)
  if (g.ending > 0) return
  const at = bossSpot(g)
  g.drops.push({ x: at.x - 24, y: at.y, kind: 'container', life: Infinity, t: 0 })
  if (area(g).prize) g.drops.push({ x: at.x + 24, y: at.y, kind: 'prize', life: Infinity, t: 0 })
}

// ── Things found below ──────────────────────────────────────────────────────

function useItem(g: Game) {
  const s = g.save
  if (!s.selected || g.itemCool > 0) return
  const kind = g.world.items[s.selected]
  const v = VEC[s.dir]
  if (kind === 'fire') {
    g.shots.push({ x: s.x + v.x * 8, y: s.y - 2 + v.y * 8, vx: v.x * 140, vy: v.y * 140, kind: 'flame', life: 0.55, mine: true, t: 0 })
    g.itemCool = 0.4
    g.sounds.push('fire')
  } else if (kind === 'bomb') {
    if (s.bombs <= 0 || g.bombsOut.length >= 2) return
    s.bombs--
    g.bombsOut.push({ x: s.x + v.x * 12, y: s.y + v.y * 12, fuse: 1.4 })
    g.itemCool = 0.3
    g.sounds.push('place')
  } else if (kind === 'hook') {
    g.hook = { x: s.x, y: s.y, dir: s.dir, dist: 0, back: false }
    g.itemCool = 0.3
    g.sounds.push('hook')
  } else if (kind === 'boomerang') {
    if (g.shots.some(shot => shot.kind === 'rang')) return
    // Thrown the way the hero is going, slanting if two keys are held is left out: straight, and back.
    g.shots.push({ x: s.x, y: s.y - 2, vx: v.x * 200, vy: v.y * 200, kind: 'rang', life: 4, mine: true, t: 0, hit: new Set() })
    g.itemCool = 0.25
    g.sounds.push('whip')
  }
}

function stepHook(g: Game) {
  const hook = g.hook!
  const s = g.save
  const v = VEC[hook.dir]
  if (hook.pull) {
    const d = toward(s, hook.pull)
    const move = PULL_SPEED * DT
    if (d.d <= move) {
      s.x = hook.pull.x
      s.y = hook.pull.y
      g.hook = undefined
      afterMove(g)
      return
    }
    s.x += d.x * move
    s.y += d.y * move
    return
  }
  if (hook.back) {
    hook.dist -= HOOK_SPEED * DT
    if (hook.grab) { hook.grab.x = hook.x; hook.grab.y = hook.y }
    if (hook.dist <= 0) g.hook = undefined
    else { hook.x = s.x + v.x * hook.dist; hook.y = s.y - 2 + v.y * hook.dist }
    return
  }
  hook.dist += HOOK_SPEED * DT
  hook.x = s.x + v.x * hook.dist
  hook.y = s.y - 2 + v.y * hook.dist
  const col = Math.floor(hook.x / TILE)
  const row = Math.floor(hook.y / TILE)
  const char = tileAt(g, col, row)
  if (char === 'o' || char === 'C' || char === 'O' || char === 'Z' || char === 'k') {
    // Pulled to a post, a chest, a statue: square on its row or column, a tile short of it.
    const land = { x: col * TILE + TILE / 2 - v.x * TILE, y: row * TILE + TILE / 2 - v.y * TILE }
    if (hook.dist > TILE * 1.2 && !blocked(g, land.x, land.y, HERO_HALF, 'hero')) {
      hook.pull = land
      g.sounds.push('hook')
      return
    }
  }
  if (char === 'J') hitOrb(g, col, row)
  for (const drop of g.drops) {
    if (drop.life === Infinity || Math.abs(drop.x - hook.x) > 8 || Math.abs(drop.y - hook.y) > 8) continue
    hook.grab = drop
    hook.back = true
    return
  }
  for (const foe of g.foes) {
    if (foe.hp <= 0 || Math.abs(foe.x - hook.x) > foe.def.half + 3 || Math.abs(foe.y - foe.air - hook.y) > foe.def.half + 3) continue
    hitFoe(g, foe, 'hook', v.x, v.y)
    hook.back = true
    return
  }
  const solid = (SOLID.has(char) || g.world.solid.includes(char) || (char === 'H' && solidTile(g, col, row, 'hero')) || (char === 'P' && redUp(g)) || (char === 'I' && !redUp(g))) && char !== 'x'
  const outside = !area(g).open && roomAtSpot(g, col, row) !== g.room && !isEdgeOf(g, col, row, g.room)
  if (solid || outside || hook.dist >= HOOK_RANGE) {
    hook.back = true
    if (solid) g.effects.push({ x: hook.x, y: hook.y, kind: 'clink', t: 0 })
  }
}

/** After the hero moved: pits, spikes, ways in and out, and the edge of the room. */
function afterMove(g: Game) {
  const s = g.save
  const col = Math.floor(s.x / TILE)
  const row = Math.floor(s.y / TILE)
  const under = tileAt(g, col, row)
  if (under === 'v' && !g.hook) {
    const inside = Math.abs(s.x - (col * TILE + 8)) < 6 && Math.abs(s.y - (row * TILE + 8)) < 6
    if (inside && g.falling <= 0) {
      g.falling = 0.5
      g.carry = undefined
      g.sounds.push('fall')
      return
    }
  }
  if (under === '^' && g.hurt <= 0) hurtHero(g, 1, s.x - VEC[s.dir].x * 10, s.y - VEC[s.dir].y * 10)
  const warp = area(g).warps[`${col},${row}`]
  if (warp) {
    if (g.world.story.warp && !g.world.story.warp(g, warp, { col, row })) {
      s.x -= VEC[s.dir].x * 8
      s.y -= VEC[s.dir].y * 8
      s.dir = BACK[s.dir]
      return
    }
    return goTo(g, warp.area, center(warp.at), warp.dir)
  }
  const now = roomAtSpot(g, col, row)
  if (now >= 0 && now !== g.room && !area(g).open) startShift(g, now)
}

/** Into the next room: the view slides over while the hero walks clear of the doorway. */
function startShift(g: Game, room: number) {
  const s = g.save
  const v = VEC[s.dir]
  const from = { ...g.camera }
  const fromRoom = g.room
  g.room = room
  g.shift = { from, to: cameraFor(g, room, s.x + v.x * 20, s.y + v.y * 20, from), t: 0, dx: v.x, dy: v.y, fromRoom }
  g.phase = 'shift'
  g.foes = []
  g.shots = []
  g.bombsOut = []
  g.hook = undefined
  g.swing = 0
  g.spin = 0
  g.charge = 0
}

function stepShift(g: Game) {
  const shift = g.shift!
  const s = g.save
  shift.t += DT / 0.5
  // The hero walks a little way in, round anything there.
  moveHero(g, shift.dx * 40 * DT, shift.dy * 40 * DT)
  const k = Math.min(1, shift.t)
  const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
  g.camera = { x: Math.round(shift.from.x + (shift.to.x - shift.from.x) * e), y: Math.round(shift.from.y + (shift.to.y - shift.from.y) * e) }
  if (shift.t >= 1) {
    g.shift = undefined
    g.phase = 'play'
    g.entry = { x: s.x, y: s.y }
    enterRoom(g)
    g.camera = cameraFor(g, g.room, s.x, s.y, g.camera)
  }
}

export function goTo(g: Game, to: string, at: { x: number; y: number }, dir?: Dir, then?: (g: Game) => void) {
  g.phase = 'fade'
  g.fade = 0
  g.fadeTo = { area: to, x: at.x, y: at.y, dir, then }
  g.sounds.push('door')
}

function stepFade(g: Game) {
  const before = g.fade
  g.fade += DT / 0.7
  if (before < 0.5 && g.fade >= 0.5 && g.fadeTo) {
    const to = g.fadeTo
    enterArea(g, to.area, to.x, to.y)
    g.save.dir = to.dir ?? (g.world.areas[to.area]!.open ? 'down' : 'up')
    if (g.world.areas[to.area]!.open) g.save.spawn = { area: to.area, x: to.x, y: to.y }
    g.dirty = true
  }
  if (g.fade >= 1) {
    g.phase = 'play'
    const then = g.fadeTo?.then
    g.fadeTo = undefined
    // The first steps into a dungeon: black bars, a breath, its name over the door.
    const def = area(g)
    if (def.dungeon && !g.quiet && !flag(g, `entered:${def.id}`)) {
      mark(g, `entered:${def.id}`)
      cine(g, [{ sound: 'secret' }, { wait: 1.6 }], then)
      return
    }
    then?.(g)
  }
}

function stepDead(g: Game) {
  g.dead += DT
  if (g.dead < 1.6) return
  const s = g.save
  s.deaths++
  const back = g.world.rules[g.level].respawnHearts
  s.hp = back === 'all' ? s.maxHp : Math.min(s.maxHp, back)
  g.dead = 0
  g.phase = 'play'
  g.hurt = 1
  g.knock.t = 0
  enterArea(g, s.spawn.area, s.spawn.x, s.spawn.y)
  say(g, [{ key: 'again' }])
}

export function hurtHero(g: Game, base: number, fromX: number, fromY: number, knock = true) {
  if (g.hurt > 0 || g.phase !== 'play' || g.ending > 0 || g.scene) return
  const s = g.save
  s.hp -= g.world.rules[g.level].extra(base)
  g.hurt = 1
  g.sounds.push('hurt')
  g.swing = 0
  g.charge = 0
  if (g.carry) {
    g.effects.push({ x: s.x, y: s.y - 14, kind: 'shatter', t: 0 })
    g.carry = undefined
  }
  if (knock) {
    const d = toward({ x: fromX, y: fromY }, s)
    g.knock = { x: d.x * 170, y: d.y * 170, t: 0.16 }
  }
  if (s.hp <= 0) {
    s.hp = 0
    g.phase = 'dead'
    g.dead = 0
    g.hook = undefined
    g.sounds.push('fall')
  }
}

// ── Foes ────────────────────────────────────────────────────────────────────

export const toward = (from: { x: number; y: number }, to: { x: number; y: number }) => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const d = Math.hypot(dx, dy) || 1
  return { x: dx / d, y: dy / d, d }
}
export const dirOf = (x: number, y: number): Dir => (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up')

/** Moves a foe, kept inside its room (or the land); false when something stopped it. */
export function moveFoe(g: Game, foe: Foe, dx: number, dy: number): boolean {
  const def = foe.def
  const who: Mover = def.ghost ? 'ghost' : def.fly ? 'flyer' : 'walker'
  const half = def.half
  const r = area(g).open ? g.rooms[0]! : g.rooms[g.room]!
  let moved = true
  const minX = (r.c0 + 1) * TILE + half
  const maxX = r.c1 * TILE - half
  const minY = (r.r0 + 1) * TILE + half
  const maxY = r.r1 * TILE - half
  const nx = Math.max(minX, Math.min(maxX, foe.x + dx))
  if (nx !== foe.x + dx) moved = false
  if (!blocked(g, nx, foe.y, half - 1, who) && !standsOnDoor(g, nx, foe.y, half)) foe.x = nx
  else moved = false
  const ny = Math.max(minY, Math.min(maxY, foe.y + dy))
  if (ny !== foe.y + dy) moved = false
  if (!blocked(g, foe.x, ny, half - 1, who) && !standsOnDoor(g, foe.x, ny, half)) foe.y = ny
  else moved = false
  return moved
}

/** Foes keep out of doorways and off the ways in, so they never block the hero's way out. */
function standsOnDoor(g: Game, x: number, y: number, half: number) {
  if (area(g).open) {
    const col = Math.floor(x / TILE)
    const row = Math.floor(y / TILE)
    return !!area(g).warps[`${col},${row}`]
  }
  for (const [px, py] of [[x - half, y - half], [x + half - 1, y - half], [x - half, y + half - 1], [x + half - 1, y + half - 1]] as const) {
    if (roomAtSpot(g, Math.floor(px / TILE), Math.floor(py / TILE)) === -1) return true
  }
  return false
}

export function shoot(g: Game, foe: Foe, angle: number, speed: number, kind: ShotKind, life = 3) {
  g.shots.push({ x: foe.x + Math.cos(angle) * 6, y: foe.y - foe.air - 2 + Math.sin(angle) * 6, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, kind, life, mine: false, t: 0 })
}

/** Whether nothing solid stands on the straight line from [a] to [b]. */
export function clearLine(g: Game, a: { x: number; y: number }, b: { x: number; y: number }) {
  const d = toward(a, b)
  for (let t = 8; t < d.d; t += 6) {
    const col = Math.floor((a.x + d.x * t) / TILE)
    const row = Math.floor((a.y + d.y * t) / TILE)
    const char = tileAt(g, col, row)
    if (char !== 'w' && char !== 'v' && solidTile(g, col, row, 'flyer')) return false
  }
  return true
}

function stepFoes(g: Game) {
  const hero = { x: g.save.x, y: g.save.y }
  for (const foe of g.foes) {
    if (foe.hp <= 0) continue
    if (foe.hurt > 0) foe.hurt -= DT
    if (foe.burn > 0) foe.burn -= DT
    if (foe.knock > 0) {
      foe.knock -= DT
      moveFoe(g, foe, foe.kx * DT, foe.ky * DT)
      continue
    }
    const way = ARCHETYPES[foe.def.kind]
    if (foe.stun > 0 && !isBoss(foe)) {
      foe.stun -= DT
      continue
    }
    foe.t += DT
    way?.step(g, foe, hero)
    const touchable = foe.air < 8 && foe.stun <= 0 && (way?.touchable?.(foe) ?? true) && !way?.intangible?.(foe)
    const half = foe.def.half
    if (touchable && Math.abs(foe.x - hero.x) < half + HERO_HALF - 1 && Math.abs(foe.y - hero.y) < half + HERO_HALF - 1) hurtHero(g, foe.def.damage, foe.x, foe.y)
  }
  g.foes = g.foes.filter(foe => foe.hp > 0 || isBoss(foe))
}

// ── Shots, bombs, drops, blocks ─────────────────────────────────────────────

const BLOCKABLE: ShotKind[] = ['rock', 'arrow', 'bone', 'spark', 'feather', 'axe']

function stepShots(g: Game) {
  const s = g.save
  for (const shot of g.shots) {
    shot.life -= DT
    shot.t += DT
    if (shot.kind === 'rang') { stepRang(g, shot); continue }
    if (shot.kind === 'wave') {
      // A ring along the ground from a master's landing: it hurts where it passes.
      shot.r = (shot.r ?? 0) + 110 * DT
      const d = Math.hypot(s.x - shot.x, s.y - shot.y)
      if (Math.abs(d - shot.r) < 6) hurtHero(g, 1, shot.x, shot.y)
      continue
    }
    if (shot.kind === 'bone' || shot.kind === 'axe') {
      // Turning in the air and curving back a little.
      shot.vx -= shot.vx * 0.6 * DT
      shot.vy -= shot.vy * 0.6 * DT
    }
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    const col = Math.floor(shot.x / TILE)
    const row = Math.floor(shot.y / TILE)
    const char = tileAt(g, col, row)
    if (shot.kind === 'flame') {
      if (char === 'B') { setTile(g, col, row, 'l'); g.sounds.push('fire'); shot.life = 0; continue }
      if (char === 'x') { burnThorns(g, col, row); shot.life = 0; continue }
      if (char === ';' || char === 'b') { setTile(g, col, row, groundOf(g, { col, row }), false); g.effects.push({ x: shot.x, y: shot.y, kind: 'burn', t: 0 }) }
      for (const foe of g.foes) {
        if (!touchFoe(foe, shot)) continue
        hitFoe(g, foe, 'fire', Math.sign(shot.vx), Math.sign(shot.vy))
        shot.life = 0
        break
      }
    } else if (shot.mine) {
      if (shot.kind === 'beam' && (char === 'b' || char === ';')) {
        setTile(g, col, row, groundOf(g, { col, row }), false)
        g.effects.push({ ...center({ col, row }), kind: 'leaves', t: 0 })
      }
      if (char === 'J' && (shot.kind === 'beam' || shot.kind === 'thrown')) hitOrb(g, col, row)
      for (const foe of g.foes) {
        if (!touchFoe(foe, shot)) continue
        if (shot.kind === 'orb') continue
        const by: Attack = shot.kind === 'beam' ? 'beam' : shot.kind === 'thrown' ? 'thrown' : 'reflect'
        hitFoe(g, foe, by, Math.sign(shot.vx), Math.sign(shot.vy), shot.carry === 'r' ? 2 : 1)
        shot.life = 0
        break
      }
      if (shot.kind === 'thrown' && shot.life <= 0) {
        g.effects.push({ x: shot.x, y: shot.y, kind: 'shatter', t: 0, color: shot.carry })
        g.sounds.push('kill')
      }
      if (shot.life <= 0) continue
    } else if (Math.abs(shot.x - s.x) < HERO_HALF + 3 && Math.abs(shot.y - s.y + 2) < HERO_HALF + 4) {
      // The shield takes what comes from the front, unless the hero is busy swinging.
      const facing = VEC[s.dir]
      const front = -(shot.vx * facing.x + shot.vy * facing.y) / (Math.hypot(shot.vx, shot.vy) || 1)
      if (has(g, 'shield') && BLOCKABLE.includes(shot.kind) && front > 0.6 && g.swing <= 0 && g.spin <= 0 && !g.carry) {
        g.effects.push({ x: shot.x, y: shot.y, kind: 'clink', t: 0 })
        g.sounds.push('hit')
        shot.life = 0
        continue
      }
      hurtHero(g, shot.kind === 'orb' ? 2 : 1, shot.x - shot.vx, shot.y - shot.vy)
      shot.life = 0
      continue
    }
    const stops = (SOLID.has(char) || g.world.solid.includes(char)) && char !== 'x'
    if (shot.kind !== 'orb' && shot.kind !== 'feather' && stops) {
      if (shot.kind === 'thrown') { g.effects.push({ x: shot.x, y: shot.y, kind: 'shatter', t: 0, color: shot.carry }); g.sounds.push('kill') }
      shot.life = 0
    }
    if (!onView(g, shot.x, shot.y, 8)) shot.life = 0
  }
  g.shots = g.shots.filter(shot => shot.life > 0)
}

const touchFoe = (foe: Foe, p: { x: number; y: number }) => foe.hp > 0 && Math.abs(foe.x - p.x) < foe.def.half + 3 && Math.abs(foe.y - foe.air - p.y) < foe.def.half + 4

export function onView(g: Game, x: number, y: number, margin = 0) {
  return x > g.camera.x - margin && x < g.camera.x + VIEW_W + margin && y > g.camera.y - margin && y < g.camera.y + VIEW_H + margin
}

/** The boomerang: out to its reach or the first thing in the way, then home to the hero's hand. */
function stepRang(g: Game, shot: Shot) {
  const s = g.save
  const start = Math.hypot(shot.vx, shot.vy)
  if (!shot.back) {
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    const col = Math.floor(shot.x / TILE)
    const row = Math.floor(shot.y / TILE)
    const char = tileAt(g, col, row)
    if (char === 'J') { hitOrb(g, col, row); shot.back = true }
    if (char === 'B' && flag(g, 'rangFire')) setTile(g, col, row, 'l')
    const solid = (SOLID.has(char) || g.world.solid.includes(char) || (char === 'P' && redUp(g)) || (char === 'I' && !redUp(g)) || char === 'H' && solidTile(g, col, row, 'hero')) && char !== 'x'
    if (solid) { shot.back = true; g.effects.push({ x: shot.x, y: shot.y, kind: 'clink', t: 0 }) }
    if (shot.t * start >= RANG_RANGE || !onView(g, shot.x, shot.y, -4)) shot.back = true
  } else {
    const d = toward(shot, { x: s.x, y: s.y - 2 })
    const speed = Math.max(start, 200)
    shot.x += d.x * speed * DT
    shot.y += d.y * speed * DT
    if (d.d < 8) {
      shot.life = 0
      for (const drop of g.drops) if (drop.carried) { drop.x = s.x; drop.y = s.y; drop.carried = false }
      return
    }
  }
  for (const foe of g.foes) {
    if (shot.hit!.has(foe.id) || !touchFoe(foe, shot)) continue
    shot.hit!.add(foe.id)
    hitFoe(g, foe, 'boomerang', Math.sign(shot.vx), Math.sign(shot.vy))
    shot.back = true
  }
  for (const drop of g.drops) {
    if (drop.life === Infinity || drop.kind === 'prize' || Math.abs(drop.x - shot.x) > 8 || Math.abs(drop.y - shot.y) > 8) continue
    drop.carried = true
    shot.back = true
  }
  for (const drop of g.drops) if (drop.carried) { drop.x = shot.x; drop.y = shot.y }
  if (Math.floor(shot.t * 12) !== Math.floor((shot.t - DT) * 12)) g.sounds.push('tick')
}

function stepBombs(g: Game) {
  for (const bomb of g.bombsOut) {
    bomb.fuse -= DT
    if (bomb.fuse > 0) continue
    g.effects.push({ x: bomb.x, y: bomb.y, kind: 'blast', t: 0 })
    g.sounds.push('boom')
    g.shake = 0.25
    const reach = 26
    let secret = false
    for (let row = Math.floor((bomb.y - reach) / TILE); row <= Math.floor((bomb.y + reach) / TILE); row++) {
      for (let col = Math.floor((bomb.x - reach) / TILE); col <= Math.floor((bomb.x + reach) / TILE); col++) {
        const char = tileAt(g, col, row)
        const c = center({ col, row })
        if (Math.hypot(c.x - bomb.x, c.y - bomb.y) > reach + 6) continue
        if (char === 'c' || char === 'R') {
          for (const spot of cluster(g, col, row)) setTile(g, spot.col, spot.row, char === 'c' ? 'D' : groundOf(g, spot))
          g.effects.push({ ...c, kind: 'rubble', t: 0 })
          secret = true
        } else if (char === 'b' || char === 'k') {
          setTile(g, col, row, groundOf(g, { col, row }), false)
          g.effects.push({ ...c, kind: char === 'b' ? 'leaves' : 'shatter', t: 0 })
        } else if (char === 'J') hitOrb(g, col, row)
      }
    }
    if (secret) { g.sounds.push('secret'); g.dirty = true }
    for (const foe of g.foes) {
      if (foe.hp <= 0 || Math.hypot(foe.x - bomb.x, foe.y - bomb.y) > reach + foe.def.half || foe.air > 10) continue
      const way = toward(bomb, foe)
      hitFoe(g, foe, 'bomb', way.x, way.y)
      ARCHETYPES[foe.def.kind]?.blasted?.(g, foe)
    }
    if (Math.hypot(g.save.x - bomb.x, g.save.y - bomb.y) < reach + HERO_HALF) hurtHero(g, 1, bomb.x, bomb.y)
  }
  g.bombsOut = g.bombsOut.filter(bomb => bomb.fuse > 0)
}

function stepDrops(g: Game) {
  const s = g.save
  for (const drop of g.drops) {
    drop.t += DT
    if (!drop.carried) drop.life -= DT
    if (Math.abs(drop.x - s.x) > 10 || Math.abs(drop.y - s.y) > 10) continue
    drop.life = 0
    if (drop.kind === 'heart') { s.hp = Math.min(s.maxHp, s.hp + 2); g.sounds.push('heart') }
    if (drop.kind === 'shell') { s.shells++; g.sounds.push('coin') }
    if (drop.kind === 'shells5') { s.shells += 5; g.sounds.push('coin') }
    if (drop.kind === 'bombs') { s.bombs = Math.min(30, s.bombs + 4); g.sounds.push('coin') }
    if (drop.kind === 'key') give(g, 'key')
    if (drop.kind === 'container') {
      mark(g, `container:${s.area}`)
      s.maxHp += 2
      s.hp = s.maxHp
      g.sounds.push('item')
      g.holding = 'heart'
      say(g, [{ key: 'items.heart' }])
    }
    if (drop.kind === 'prize') {
      const prize = area(g).prize!
      // The way home opens with the prize: a heart left lying is taken along.
      const box = g.drops.find(other => other.kind === 'container' && other.life > 0)
      if (box) {
        box.life = 0
        mark(g, `container:${s.area}`)
        s.maxHp += 2
      }
      s.hp = s.maxHp
      s.prizes.push(prize)
      g.dirty = true
      // The prize rises, circles the hero closer and closer, and goes into the blade.
      const from = { x: drop.x, y: drop.y }
      cine(g, [
        { add: { id: 'prize', look: `icon:${prize}`, x: from.x, y: from.y, dir: 'down', z: 0 } },
        { all: [{ move: 'prize', to: { x: s.x + 22, y: s.y - 10 }, time: 0.7, arc: 18 }, { face: 'hero', dir: 'down' }, { sound: 'secret' }] },
        { orbit: 'prize', around: 'hero', from: 22, to: 2, turns: 2.5, time: 1.6 },
        { remove: 'prize' },
        { all: [{ flash: 0.9 }, { sound: 'item' }, { effect: 'ring', at: 'hero' }, { run: game => { game.holding = 'prize' } }] },
        { wait: 0.4 },
      ], game => game.world.story.prize?.(game, prize))
    }
  }
  g.drops = g.drops.filter(drop => drop.life > 0)
}

function stepBlocks(g: Game) {
  for (const block of g.blocks) if (block.slide) block.slide = Math.max(0, block.slide - DT / 0.25)
}

/** Whether the room shown is dark (its braziers not all lit). */
export function darkRoom(g: Game): boolean {
  const def = area(g)
  if (!def.dark?.some(s => roomAtSpot(g, s.col, s.row) === g.room)) return false
  const braziers = roomTiles(g).filter(s => 'Bl'.includes(tileAt(g, s.col, s.row)))
  return !braziers.length || braziers.some(s => tileAt(g, s.col, s.row) === 'B')
}
