import type { Level } from '../registry'
import type { SoundName } from '../retro/sound'
import { AREAS, BEACH_START, GRAVE_CANDLE, key, LAMP_SPOT, LIGHTHOUSE_DOOR, ROOM_H, ROOM_W, START, TOWER_START, type AreaId, type BossKind, type Flame, type Item, type Npc, type Spot, type Treasure } from './world'

/**
 * Lantern Isle's rules: Wren, the Wick (the lamp's own iron, which carries the flames home and
 * grows with each), three things found below, the rooms one at a time,
 * their doors, keys and puzzles, the foes and the four masters. Nothing here is drawn: the game's
 * component asks [step] for each 60th of a second and draws what it finds.
 */
export const TILE = 16
export const VIEW_W = ROOM_W * TILE
export const VIEW_H = ROOM_H * TILE
const DT = 1 / 60

export type Dir = 'down' | 'up' | 'left' | 'right'
export const VEC: Record<Dir, { x: number; y: number }> = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

export type FoeKind = 'slime' | 'moth' | 'crab' | 'spitter' | 'skeleton' | 'ghost' | BossKind
const DIGIT_FOES: Record<string, FoeKind> = { 1: 'slime', 2: 'moth', 3: 'crab', 4: 'spitter', 5: 'skeleton', 7: 'ghost' }

export type Foe = {
  id: number
  kind: FoeKind
  x: number
  y: number
  hp: number
  max: number
  dir: Dir
  /** Time in the current doing, and what that is. */
  t: number
  mode: string
  vx: number
  vy: number
  hurt: number
  kx: number
  ky: number
  knock: number
  /** How high it is off the ground (a hop, a flight). */
  air: number
  stun: number
  /** A foe's own number for what differs between foes of a kind: a hop's length, a turn. */
  seed: number
  split?: boolean
}
export type Shot = { x: number; y: number; vx: number; vy: number; kind: 'rock' | 'flame' | 'orb' | 'feather' | 'beam'; life: number; mine: boolean }
export type Drop = { x: number; y: number; kind: 'heart' | 'shell' | 'shells5' | 'bombs' | 'container' | 'flame'; life: number; t: number }
export type Effect = { x: number; y: number; kind: 'poof' | 'burn' | 'blast' | 'sparkle' | 'splash' | 'clink' | 'leaves' | 'spin' | 'dust' | 'hit'; t: number }
export type Block = { col: number; row: number; home: Spot; slide: number; dx: number; dy: number }
export type Line = { key: string; values?: Record<string, string | number> }
export type Talk = { lines: Line[]; index: number; speaker?: string; choice?: { options: Line[]; pick: number; run: (g: Game, pick: number) => void }; then?: (g: Game) => void }

/** [attack] is the sword button just pressed, [hold] while it is held (a charged spin, once the Wick holds the Ember). */
export type Controls = { dx: number; dy: number; attack: boolean; item: boolean; next: boolean; up: boolean; down: boolean; hold?: boolean }

/** What is kept between visits: where the hero is, what it carries, and what it changed. */
export type Save = {
  v: 2
  area: AreaId
  x: number
  y: number
  dir: Dir
  hp: number
  maxHp: number
  items: Item[]
  selected: Item | null
  bombs: number
  shells: number
  keys: Partial<Record<AreaId, number>>
  bossKeys: AreaId[]
  flames: Flame[]
  beaten: BossKind[]
  /** Tiles changed for good, as area:col,row → the tile now. */
  changed: Record<string, string>
  visited: Partial<Record<AreaId, string[]>>
  flags: string[]
  time: number
  deaths: number
  spawn: { area: AreaId; x: number; y: number }
}

export type Phase = 'play' | 'talk' | 'scroll' | 'fade' | 'dead' | 'won'

export type Game = {
  save: Save
  level: Level
  tiles: string[][]
  /** Counts changes to the tiles, so a drawing of them knows when to draw anew. */
  version: number
  phase: Phase
  /** The room shown, and the room left while the view scrolls. */
  room: { cx: number; cy: number }
  from: { cx: number; cy: number }
  scroll: number
  fade: number
  fadeTo?: { area: AreaId; x: number; y: number; then?: (g: Game) => void }
  /** Where the hero came into this room: a fall into a pit puts it back there. */
  entry: { x: number; y: number }
  foes: Foe[]
  shots: Shot[]
  bombsOut: { x: number; y: number; fuse: number }[]
  drops: Drop[]
  effects: Effect[]
  blocks: Block[]
  hook?: { x: number; y: number; dir: Dir; dist: number; back: boolean; pull?: { x: number; y: number } }
  swing: number
  swingHits: Set<number>
  hurt: number
  knock: { x: number; y: number; t: number }
  falling: number
  push: number
  itemCool: number
  walk: number
  talk?: Talk
  sounds: SoundName[]
  /** Set when the game has reached a point worth keeping. */
  dirty: boolean
  /** The master's name shown at the top for a while when its fight begins. */
  banner?: { key: string; t: number }
  shake: number
  nextId: number
  random: () => number
  dead: number
  ending: number
  /** Foes waiting to appear in this room, from the map's digits. */
  spawns: Record<string, { col: number; row: number; kind: FoeKind }[]>
  roomHadFoes: boolean
  /** A scene playing out with no one at the keys: the storm that starts it all, the light coming back. */
  scene?: { id: 'storm' | 'relight'; t: number }
  /** How long the sword has been held; [spin] the charged spin under way. */
  charge: number
  spin: number
  /** Steps held still after a blow lands, so it is felt. */
  freeze: number
  /** What Wren holds up, just found. */
  holding?: Treasure | 'flame'
}

export const RULES: Record<Level, { hearts: number; extra: (damage: number) => number; drop: number; respawnHearts: number | 'all' }> = {
  easy: { hearts: 4, extra: d => Math.max(1, Math.ceil(d / 2)), drop: 0.5, respawnHearts: 'all' },
  medium: { hearts: 3, extra: d => d, drop: 0.35, respawnHearts: 6 },
  hard: { hearts: 3, extra: d => d + 1, drop: 0.22, respawnHearts: 6 },
}

const FOE_STATS: Record<FoeKind, { hp: number; damage: number; half: number }> = {
  slime: { hp: 1, damage: 1, half: 6 },
  moth: { hp: 1, damage: 1, half: 5 },
  crab: { hp: 3, damage: 2, half: 6 },
  spitter: { hp: 2, damage: 1, half: 6 },
  skeleton: { hp: 2, damage: 2, half: 6 },
  ghost: { hp: 2, damage: 1, half: 6 },
  mire: { hp: 8, damage: 2, half: 12 },
  sentinel: { hp: 6, damage: 2, half: 11 },
  hawk: { hp: 6, damage: 2, half: 11 },
  king: { hp: 6, damage: 2, half: 10 },
}
export const isBoss = (kind: FoeKind): kind is BossKind => kind === 'mire' || kind === 'sentinel' || kind === 'hawk' || kind === 'king'
export const foeHalf = (kind: FoeKind) => FOE_STATS[kind].half

export const HERO_HALF = 5
const HERO_SPEED = 78
const HOOK_SPEED = 260
const HOOK_RANGE = 7 * TILE
const PULL_SPEED = 200
export const SWING = 0.24
export const SPIN = 0.38
export const CHARGE = 0.6

// ── Starting and keeping ────────────────────────────────────────────────────

export function newSave(level: Level): Save {
  const at = center(START.at)
  return {
    v: 2, area: START.area, x: at.x, y: at.y, dir: 'down',
    hp: RULES[level].hearts * 2, maxHp: RULES[level].hearts * 2,
    items: [], selected: null, bombs: 0, shells: 0, keys: {}, bossKeys: [], flames: [], beaten: [],
    changed: {}, visited: {}, flags: [], time: 0, deaths: 0,
    spawn: { area: START.area, x: at.x, y: at.y },
  }
}

export function newGame(level: Level, kept?: Save, seed = 1): Game {
  const save = kept && kept.v === 2 ? structuredClone(kept) : newSave(level)
  const g: Game = {
    save, level, tiles: [], version: 0, phase: 'play', room: { cx: 0, cy: 0 }, from: { cx: 0, cy: 0 }, scroll: 0, fade: 0,
    entry: { x: save.x, y: save.y }, foes: [], shots: [], bombsOut: [], drops: [], effects: [], blocks: [],
    swing: 0, swingHits: new Set(), hurt: 0, knock: { x: 0, y: 0, t: 0 }, falling: 0, push: 0, itemCool: 0, walk: 0,
    sounds: [], dirty: false, shake: 0, nextId: 1, random: stream(seed), dead: 0, ending: 0, spawns: {}, roomHadFoes: false,
    charge: 0, spin: 0, freeze: 0,
  }
  enterArea(g, save.area, save.x, save.y)
  if (!kept || kept.v !== 2) {
    g.save.dir = 'up'
    say(g, [{ key: 'intro.1' }, { key: 'intro.2' }], undefined, game => say(game, [{ key: 'moss.hello1' }, { key: 'moss.hello2' }, { key: 'moss.hello3' }], 'moss'))
  }
  return g
}

/** What to keep now. */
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

export const center = (s: Spot) => ({ x: s.col * TILE + TILE / 2, y: s.row * TILE + TILE / 2 })
const roomOf = (x: number, y: number) => ({ cx: Math.floor(x / VIEW_W), cy: Math.floor(y / VIEW_H) })
const roomKey = (cx: number, cy: number) => `${cx},${cy}`

function enterArea(g: Game, area: AreaId, x: number, y: number) {
  const map = AREAS[area]
  g.save.area = area
  g.spawns = {}
  g.blocks = []
  g.tiles = map.tiles.map((line, row) => [...line].map((char, col) => {
    const changed = g.save.changed[`${area}:${col},${row}`]
    if (char in DIGIT_FOES || char === 'Y') {
      const room = roomKey(Math.floor(col / ROOM_W), Math.floor(row / ROOM_H))
      ;(g.spawns[room] ??= []).push({ col, row, kind: char === 'Y' ? map.boss! : DIGIT_FOES[char]! })
      return '.'
    }
    if (char === 'M') {
      g.blocks.push({ col, row, home: { col, row }, slide: 0, dx: 0, dy: 0 })
      return '.'
    }
    return changed ?? char
  }))
  g.version++
  g.save.x = x
  g.save.y = y
  g.room = roomOf(x, y)
  g.entry = { x, y }
  if (area !== 'over') g.save.spawn = { area, x, y }
  enterRoom(g)
}

export function tileAt(g: Game, col: number, row: number): string {
  return g.tiles[row]?.[col] ?? '#'
}

function setTile(g: Game, col: number, row: number, char: string, keep = true) {
  if (!g.tiles[row]) return
  g.tiles[row]![col] = char
  g.version++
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

const onRoomEdge = (s: Spot) => s.col % ROOM_W === 0 || s.col % ROOM_W === ROOM_W - 1 || s.row % ROOM_H === 0 || s.row % ROOM_H === ROOM_H - 1
const inRoom = (g: Game, col: number, row: number) => Math.floor(col / ROOM_W) === g.room.cx && Math.floor(row / ROOM_H) === g.room.cy

function roomTiles(g: Game): Spot[] {
  const out: Spot[] = []
  for (let row = g.room.cy * ROOM_H; row < (g.room.cy + 1) * ROOM_H; row++) {
    for (let col = g.room.cx * ROOM_W; col < (g.room.cx + 1) * ROOM_W; col++) out.push({ col, row })
  }
  return out
}

const SOLID_ALWAYS = new Set(['#', 'T', 'b', 'r', 'R', 'h', 'm', 'n', 'x', 'o', 'S', 'B', 'l', 'F', 'Z', 'C', 'O', 'c', 'L', 'K', 'G', 'y', 'W', 'Q', 'A', 'q', 'd', 'g', 'V', 'u', 'J', 'i', 'z'])

type Mover = 'hero' | 'walker' | 'flyer' | 'ghost'

/** Whether [who] cannot stand on the tile at [col], [row]. */
function solidTile(g: Game, col: number, row: number, who: Mover): boolean {
  const char = tileAt(g, col, row)
  if (who === 'ghost') return false
  // A chest still to show is only floor until then.
  if (char === 'Q') return false
  if (char === 'S') return g.save.area === 'over'
  if (SOLID_ALWAYS.has(char)) return true
  if (char === 'H') return who !== 'hero' || (inRoom(g, col, row) && foesLeft(g) && g.phase === 'play')
  if (char === 'w') return who !== 'flyer'
  if (char === 'v') return who === 'walker'
  if (g.blocks.some(block => block.col === col && block.row === row)) return true
  return false
}

const foesLeft = (g: Game) => g.foes.some(foe => foe.hp > 0)
const bossAlive = (g: Game) => g.foes.some(foe => isBoss(foe.kind) && foe.hp > 0)

/** Whether a box of half size [half] at [x], [y] runs into anything [who] cannot pass. */
function blocked(g: Game, x: number, y: number, half: number, who: Mover): boolean {
  const left = Math.floor((x - half) / TILE)
  const right = Math.floor((x + half - 0.01) / TILE)
  const top = Math.floor((y - half) / TILE)
  const bottom = Math.floor((y + half - 0.01) / TILE)
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) if (solidTile(g, col, row, who)) return true
  }
  if (who === 'hero') {
    // People are in the way too.
    for (const npc of npcsHere(g)) {
      const at = center(npc.at)
      if (Math.abs(at.x - x) < half + 6 && Math.abs(at.y - y) < half + 6) return true
    }
  }
  return false
}

// ── Rooms ───────────────────────────────────────────────────────────────────

function enterRoom(g: Game) {
  g.foes = []
  g.shots = []
  g.bombsOut = []
  g.drops = []
  g.effects = []
  g.hook = undefined
  for (const block of g.blocks) {
    if (Math.floor(block.home.col / ROOM_W) !== g.room.cx || Math.floor(block.home.row / ROOM_H) !== g.room.cy) continue
    if (!solved(g)) Object.assign(block, { col: block.home.col, row: block.home.row, slide: 0 })
  }
  const here = roomKey(g.room.cx, g.room.cy)
  const visited = (g.save.visited[g.save.area] ??= [])
  if (!visited.includes(here)) visited.push(here)
  for (const spawn of g.spawns[here] ?? []) {
    if (isBoss(spawn.kind) && g.save.beaten.includes(spawn.kind)) continue
    addFoe(g, spawn.kind, spawn.col * TILE + TILE / 2, spawn.row * TILE + TILE / 2)
  }
  g.roomHadFoes = g.foes.length > 0
  // The masters' rooms: once beaten, its prize waits, unless taken.
  const map = AREAS[g.save.area]
  if (map.boss && g.save.beaten.includes(map.boss) && (g.spawns[here] ?? []).some(s => isBoss(s.kind))) {
    const middle = { x: (g.room.cx + 0.5) * VIEW_W, y: (g.room.cy + 0.5) * VIEW_H }
    if (!g.save.flags.includes(`container:${map.id}`)) g.drops.push({ x: middle.x - 24, y: middle.y, kind: 'container', life: Infinity, t: 0 })
    if (map.flame && !g.save.flames.includes(map.flame)) g.drops.push({ x: middle.x + 24, y: middle.y, kind: 'flame', life: Infinity, t: 0 })
  }
  const boss = g.foes.find(foe => isBoss(foe.kind))
  if (boss) {
    g.banner = { key: `bosses.${boss.kind}`, t: 2.5 }
    g.sounds.push('boss')
    if (boss.kind === 'king' && !g.save.flags.includes('kingSpoke')) {
      g.save.flags.push('kingSpoke')
      say(g, [{ key: 'king.1' }, { key: 'king.2' }], 'king')
    }
  }
  g.dirty = true
}

function addFoe(g: Game, kind: FoeKind, x: number, y: number) {
  const stats = FOE_STATS[kind]
  g.foes.push({ id: g.nextId++, kind, x, y, hp: stats.hp, max: stats.hp, dir: 'down', t: g.random() * 1.2, mode: 'idle', vx: 0, vy: 0, hurt: 0, kx: 0, ky: 0, knock: 0, air: kind === 'hawk' ? 24 : 0, stun: 0, seed: g.random() })
}

/** Whether this room's puzzle is solved: its braziers lit, its switches held, or it was solved before. */
function solved(g: Game): boolean {
  return g.save.flags.includes(`solved:${g.save.area}:${g.room.cx},${g.room.cy}`)
}

function checkPuzzle(g: Game) {
  if (solved(g)) return
  const tiles = roomTiles(g)
  const gates = tiles.filter(s => tileAt(g, s.col, s.row) === 'G')
  if (!gates.length) return
  const braziers = tiles.filter(s => 'Bl'.includes(tileAt(g, s.col, s.row)))
  const switches = tiles.filter(s => tileAt(g, s.col, s.row) === 'X')
  let done = false
  if (braziers.length) done = braziers.every(s => tileAt(g, s.col, s.row) === 'l')
  else if (switches.length) {
    // Where there are blocks to push, only a block holds a switch down; elsewhere the hero may stand on it.
    const hero = { col: Math.floor(g.save.x / TILE), row: Math.floor(g.save.y / TILE) }
    const blocksHere = g.blocks.some(block => inRoom(g, block.home.col, block.home.row))
    done = switches.every(s => g.blocks.some(block => block.col === s.col && block.row === s.row && !block.slide) || (!blocksHere && hero.col === s.col && hero.row === s.row))
  }
  if (!done) return
  g.save.flags.push(`solved:${g.save.area}:${g.room.cx},${g.room.cy}`)
  for (const s of gates) {
    setTile(g, s.col, s.row, '.')
    g.effects.push({ ...center(s), kind: 'poof', t: 0 })
  }
  g.sounds.push('secret')
  g.dirty = true
}

// ── Talking ─────────────────────────────────────────────────────────────────

export function say(g: Game, lines: Line[], speaker?: string, then?: (g: Game) => void) {
  g.talk = { lines, index: 0, speaker, then }
  g.phase = 'talk'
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

/** The people (and the cat) about now: some come and go with what has happened. */
export function npcsHere(g: Game): Npc[] {
  const flags = g.save.flags
  return AREAS[g.save.area].npcs.filter(npc => (!npc.needs || flags.includes(npc.needs)) && (!npc.gone || !flags.includes(npc.gone)))
}

/** What the islanders say, which changes as the flames come back; some have something to ask. */
function talkTo(g: Game, npc: Npc) {
  const s = g.save
  const f = s.flames.length
  const has = (item: Item) => s.items.includes(item)
  const flag = (name: string) => s.flags.includes(name)
  const mark = (name: string) => { if (!flag(name)) { s.flags.push(name); g.dirty = true } }
  const lines = (...keys: string[]) => keys.map(k => ({ key: k }))
  switch (npc.id) {
    case 'moss':
      if (flag('relit')) return say(g, lines('moss.free'), 'moss')
      if (flag('storm')) return say(g, lines('moss.stone'))
      return say(g, lines('moss.chat'), 'moss')
    case 'gran': {
      const guide = ['gran.ember', 'gran.tide', 'gran.gale', 'gran.lighthouse'][Math.min(3, f)]!
      const first = flag('metGran') ? [] : lines('gran.first1', 'gran.first2')
      mark('metGran')
      const graveLit = s.changed[`over:${key(GRAVE_CANDLE)}`] === 'l'
      if (graveLit && !flag('grave')) {
        mark('grave')
        return say(g, [...first, ...lines('gran.grave')], 'gran', game => give(game, 'shells'))
      }
      return say(g, [...first, { key: guide }, ...(flag('grave') || !has('lantern') ? [] : lines('gran.askGrave'))], 'gran')
    }
    case 'kid':
      if (flag('cat') && !flag('catThanks')) {
        mark('catThanks')
        return say(g, lines('kid.thanks'), 'kid', game => give(game, 'heart'))
      }
      return say(g, lines(flag('cat') ? 'kid.later' : 'kid.lost'), 'kid')
    case 'cat':
      return say(g, lines('cat.found'), 'cat', game => {
        mark('cat')
        game.sounds.push('secret')
        say(game, lines('cat.home'))
      })
    case 'cathome': return say(g, lines('cat.purr'), 'cat')
    case 'baker': return say(g, lines(f >= 2 ? 'baker.later' : f >= 1 ? 'baker.middle' : 'baker.first'), 'baker')
    case 'fisher': return say(g, lines(has('hook') ? 'fisher.hook' : f >= 1 ? 'fisher.middle' : 'fisher.first'), 'fisher')
    case 'miller': return say(g, lines(s.flames.includes('gale') ? 'miller.turning' : 'miller.still'), 'miller')
    case 'seal': return say(g, lines(f >= 3 ? 'seal.happy' : 'seal.orp'), 'seal')
    case 'merchant': return openShop(g)
  }
}

const PRICES = { bread: 10, bombs: 20, charm: 120 }

function openShop(g: Game) {
  const options: Line[] = [{ key: 'shop.bread', values: { price: PRICES.bread } }]
  const offers: ('bread' | 'bombs' | 'charm' | 'leave')[] = ['bread']
  if (g.save.items.includes('bombs')) { options.push({ key: 'shop.bombs', values: { price: PRICES.bombs } }); offers.push('bombs') }
  if (!g.save.flags.includes('charm')) { options.push({ key: 'shop.charm', values: { price: PRICES.charm } }); offers.push('charm') }
  options.push({ key: 'shop.leave' })
  offers.push('leave')
  say(g, [{ key: 'shop.hello', values: { shells: g.save.shells } }], 'merchant')
  g.talk!.choice = {
    options, pick: 0, run: (game, pick) => {
      const offer = offers[pick]!
      if (offer === 'leave') return say(game, [{ key: 'shop.bye' }], 'merchant')
      const price = PRICES[offer]
      if (game.save.shells < price) return say(game, [{ key: 'shop.poor' }], 'merchant')
      game.save.shells -= price
      game.sounds.push('coin')
      if (offer === 'bread') game.save.hp = game.save.maxHp
      if (offer === 'bombs') game.save.bombs = Math.min(20, game.save.bombs + 10)
      if (offer === 'charm') { game.save.flags.push('charm'); game.save.maxHp += 2; game.save.hp = game.save.maxHp }
      game.dirty = true
      say(game, [{ key: `shop.bought.${offer}` }], 'merchant')
    },
  }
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
  g.effects = g.effects.filter(effect => effect.t < 0.5)
  switch (g.phase) {
    case 'talk': return advanceTalk(g, input)
    case 'scroll': return stepScroll(g)
    case 'fade': return stepFade(g)
    case 'dead': return stepDead(g)
    case 'won': return
  }
  g.save.time += DT
  if (g.scene) return stepScene(g)
  if (g.ending > 0) {
    g.ending -= DT
    if (g.ending <= 0) {
      say(g, [{ key: 'ending.1' }], undefined, game => goTo(game, 'lamp', center(LAMP_SPOT), after => {
        after.save.dir = 'up'
        after.scene = { id: 'relight', t: 0 }
      }))
    }
    return
  }
  stepHero(g, input)
  if (g.phase !== 'play') return
  stepFoes(g)
  stepShots(g)
  stepBombs(g)
  stepDrops(g)
  stepBlocks(g)
  checkPuzzle(g)
  // A chest that waits for the room to be cleared.
  if (g.roomHadFoes && !foesLeft(g)) {
    for (const s of roomTiles(g)) {
      if (tileAt(g, s.col, s.row) === 'Q') {
        setTile(g, s.col, s.row, 'C', false)
        g.effects.push({ ...center(s), kind: 'poof', t: 0 })
        g.sounds.push('secret')
      }
    }
    if (!bossAlive(g)) g.roomHadFoes = false
  }
}

/** The scenes: what happens at which moment, then the words after. */
function stepScene(g: Game) {
  const scene = g.scene!
  const before = scene.t
  scene.t += DT
  const at = (moment: number) => before < moment && scene.t >= moment
  const s = g.save
  if (scene.id === 'storm') {
    if (at(0.2)) { g.sounds.push('boom'); g.shake = 0.5 }
    if (at(1.2)) { g.sounds.push('boss'); g.shake = 0.3 }
    if (at(2.4)) { g.sounds.push('fire'); g.shake = 0.4 }
    if (at(3.2)) g.sounds.push('secret')
    if (at(4.6)) { g.sounds.push('boom'); g.shake = 0.6 }
    if (scene.t < 5.6) return
    g.scene = undefined
    s.flags.push('storm')
    say(g, [{ key: 'storm.king' }], 'king', game => say(game, [{ key: 'moss.last1' }, { key: 'moss.last2' }], 'moss', after => {
      after.save.flags.push('stone')
      after.save.items.unshift('sword')
      after.holding = 'sword'
      after.sounds.push('item')
      say(after, [{ key: 'items.sword' }], undefined, last => goTo(last, 'over', center(BEACH_START), dawn => {
        dawn.dirty = true
        say(dawn, [{ key: 'dawn.1' }, { key: 'dawn.2' }, { key: 'dawn.3' }])
      }))
    }))
    return
  }
  // The light comes back: the flames leave the Wick for the lamp, and the stone lets Moss go.
  if (at(0.4)) g.sounds.push('fire')
  if (at(1.0)) g.sounds.push('fire')
  if (at(1.6)) g.sounds.push('fire')
  if (at(2.4)) { g.sounds.push('secret'); g.shake = 0.3 }
  if (at(3.4)) { g.sounds.push('heart'); s.flags.push('relit') }
  if (scene.t < 4.6) return
  g.scene = undefined
  say(g, [{ key: 'moss.after1' }, { key: 'moss.after2' }], 'moss', game => say(game, [{ key: 'ending.2' }, { key: 'ending.3' }, { key: 'ending.4' }], undefined, last => { last.phase = 'won' }))
}

/** The charged spin: all round, and the Ember in the Wick burns thorns and lights braziers near. */
function startSpin(g: Game) {
  const s = g.save
  g.spin = SPIN
  g.swing = 0
  g.swingHits = new Set()
  g.sounds.push('swing')
  g.effects.push({ x: s.x, y: s.y, kind: 'spin', t: 0 })
  const col0 = Math.floor(s.x / TILE)
  const row0 = Math.floor(s.y / TILE)
  for (let row = row0 - 2; row <= row0 + 2; row++) {
    for (let col = col0 - 2; col <= col0 + 2; col++) {
      if (Math.hypot(col * TILE + 8 - s.x, row * TILE + 8 - s.y) > 30) continue
      const char = tileAt(g, col, row)
      if (char === 'B') { setTile(g, col, row, 'l'); g.sounds.push('fire') }
      if (char === 'x') { setTile(g, col, row, '.'); g.effects.push({ ...center({ col, row }), kind: 'burn', t: 0 }); g.sounds.push('fire') }
    }
  }
}

function stepHero(g: Game, input: Controls) {
  const s = g.save
  if (g.hurt > 0) g.hurt -= DT
  if (g.itemCool > 0) g.itemCool -= DT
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
  const canSpin = s.items.includes('sword') && s.flames.includes('ember')
  if (canSpin && input.hold && g.spin <= 0 && g.knock.t <= 0) {
    const was = g.charge
    g.charge += DT
    if (was < CHARGE && g.charge >= CHARGE) g.sounds.push('talk')
  } else if (g.charge > 0) {
    const ready = g.charge >= CHARGE
    g.charge = 0
    if (ready && canSpin && g.knock.t <= 0) startSpin(g)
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
      // Facing follows the key pressed last along the way one is going; a charging sword holds it.
      const charging = g.charge > 0.12
      if (!charging) {
        if (dy && !(dx && (s.dir === 'left' || s.dir === 'right'))) s.dir = dy > 0 ? 'down' : 'up'
        if (dx && !(dy && (s.dir === 'up' || s.dir === 'down'))) s.dir = dx > 0 ? 'right' : 'left'
        if (!dy) s.dir = dx > 0 ? 'right' : 'left'
        if (!dx) s.dir = dy > 0 ? 'down' : 'up'
      }
      const stepBefore = Math.floor(g.walk * 3.5)
      g.walk += DT
      if (Math.floor(g.walk * 3.5) !== stepBefore) g.effects.push({ x: s.x - VEC[s.dir].x * 4, y: s.y + 6, kind: 'dust', t: 0 })
      const before = { x: s.x, y: s.y }
      const speed = HERO_SPEED * (charging ? 0.55 : 1)
      moveHero(g, dx * speed * DT, dy * speed * DT)
      const stuck = before.x === s.x && before.y === s.y
      if (stuck && (!dx || !dy)) bump(g)
      else g.push = 0
    } else g.push = 0
    if (input.attack) {
      if (!interact(g) && s.items.includes('sword')) {
        g.swing = SWING
        g.swingHits = new Set()
        g.sounds.push('swing')
        // With the Gale in it, the Wick at full strength throws its light ahead.
        if (s.flames.includes('gale') && s.hp >= s.maxHp && !g.shots.some(shot => shot.kind === 'beam')) {
          const v = VEC[s.dir]
          g.shots.push({ x: s.x + v.x * 12, y: s.y - 2 + v.y * 12, vx: v.x * 210, vy: v.y * 210, kind: 'beam', life: 1.1, mine: true })
        }
        swordHits(g)
      }
    } else if (input.item) useItem(g)
    if (input.next && s.items.length > 1) {
      const owned = s.items.filter(item => item !== 'sword')
      s.selected = owned[(owned.indexOf(s.selected as never) + 1) % owned.length] ?? null
    }
  }
  afterMove(g)
}

/** Moves the hero, sliding round corners that it only just catches, as through a doorway. */
function moveHero(g: Game, dx: number, dy: number) {
  const s = g.save
  const boss = bossAlive(g)
  for (const [ax, ay] of [[dx, 0], [0, dy]] as const) {
    if (!ax && !ay) continue
    let nx = s.x + ax
    let ny = s.y + ay
    if (boss) {
      // Shut in with the master.
      nx = Math.max(g.room.cx * VIEW_W + TILE + HERO_HALF, Math.min((g.room.cx + 1) * VIEW_W - TILE - HERO_HALF, nx))
      ny = Math.max(g.room.cy * VIEW_H + TILE + HERO_HALF, Math.min((g.room.cy + 1) * VIEW_H - TILE - HERO_HALF, ny))
    }
    if (!blocked(g, nx, ny, HERO_HALF, 'hero')) {
      s.x = nx
      s.y = ny
      continue
    }
    // Round the corner: try a few pixels to either side.
    for (const shift of [1, 2, 3, 4, 5, 6, 7]) {
      let slid = false
      for (const sign of [1, -1]) {
        const ox = ay ? sign * shift : 0
        const oy = ax ? sign * shift : 0
        if (!blocked(g, nx + ox, ny + oy, HERO_HALF, 'hero') && !blocked(g, s.x + ox, s.y + oy, HERO_HALF, 'hero')) {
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

function frontTile(g: Game, reach = 9): Spot {
  const s = g.save
  const v = VEC[s.dir]
  return { col: Math.floor((s.x + v.x * reach) / TILE), row: Math.floor((s.y + v.y * reach) / TILE) }
}

/** Walking against something: a locked door opens with a key, a block moves after a moment's push. */
function bump(g: Game) {
  const s = g.save
  const front = frontTile(g)
  const char = tileAt(g, front.col, front.row)
  const area = s.area
  if (area !== 'over' && char === 'L' && (s.keys[area] ?? 0) > 0) {
    s.keys[area] = (s.keys[area] ?? 0) - 1
    openCluster(g, front, 'D')
    g.sounds.push('door')
    return
  }
  if (char === 'K' && s.bossKeys.includes(area)) {
    openCluster(g, front, 'D')
    g.sounds.push('door')
    return
  }
  if (area === 'over' && front.col === LIGHTHOUSE_DOOR.col && front.row === LIGHTHOUSE_DOOR.row) {
    if (s.flames.length < 3) return say(g, [{ key: 'signs.lighthouse' }])
    return say(g, [{ key: 'lighthouse.open' }], undefined, game => goTo(game, 'tower', center(TOWER_START)))
  }
  const block = g.blocks.find(b => b.col === front.col && b.row === front.row && !b.slide)
  if (block) {
    g.push += DT
    if (g.push > 0.3) {
      g.push = 0
      const v = VEC[s.dir]
      const to = { col: block.col + v.x, row: block.row + v.y }
      const char2 = tileAt(g, to.col, to.row)
      if (inRoom(g, to.col, to.row) && '.,X'.includes(char2) && !g.blocks.some(b => b.col === to.col && b.row === to.row) && !g.foes.some(f => Math.floor(f.x / TILE) === to.col && Math.floor(f.y / TILE) === to.row)) {
        Object.assign(block, { col: to.col, row: to.row, dx: v.x, dy: v.y, slide: 1 })
        g.sounds.push('push')
      }
    }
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
  if (char === 'S' && g.save.area === 'over') {
    say(g, [{ key: `signs.${AREAS.over.signs[key(front)] ?? 'village'}` }])
    return true
  }
  if (char === 'A' && s.area === 'lamp') {
    if (s.flags.includes('storm')) say(g, [{ key: 'lamp.cold' }])
    else {
      g.scene = { id: 'storm', t: 0 }
      s.dir = 'up'
    }
    return true
  }
  const v = VEC[s.dir]
  for (const npc of npcsHere(g)) {
    const at = center(npc.at)
    if (Math.abs(at.x - (s.x + v.x * 12)) < 12 && Math.abs(at.y - (s.y + v.y * 12)) < 12) {
      talkTo(g, npc)
      return true
    }
  }
  return false
}

function openChest(g: Game, at: Spot) {
  const treasure = AREAS[g.save.area].chests[key(at)] ?? 'shells'
  setTile(g, at.col, at.row, 'O')
  give(g, treasure)
}

function give(g: Game, treasure: Treasure) {
  const s = g.save
  const area = s.area
  switch (treasure) {
    case 'key': s.keys[area] = (s.keys[area] ?? 0) + 1; g.sounds.push('key'); break
    case 'bosskey': s.bossKeys.push(area); g.sounds.push('key'); break
    case 'heart': s.maxHp += 2; s.hp = s.maxHp; g.sounds.push('item'); break
    case 'shells': s.shells += 50; g.sounds.push('coin'); break
    default:
      if (!s.items.includes(treasure)) s.items.push(treasure)
      if (treasure !== 'sword') s.selected = treasure
      if (treasure === 'bombs') s.bombs = Math.max(s.bombs, 10)
      g.sounds.push('item')
  }
  g.dirty = true
  g.holding = treasure
  say(g, [{ key: `items.${treasure}` }])
}

// ── The sword and the things found below ────────────────────────────────────

/** The blade's angle now: it sweeps a half circle, from one side of the hero over the front to the other. */
export function swordAngle(g: Game) {
  const v = VEC[g.save.dir]
  const progress = 1 - Math.max(0, g.swing) / SWING
  return Math.atan2(v.y, v.x) - Math.PI / 2 + Math.PI * Math.min(1, progress * 1.25)
}

/** The blade's angle in a charged spin: once all the way round. */
export function bladeAngle(g: Game) {
  if (g.spin <= 0) return swordAngle(g)
  const v = VEC[g.save.dir]
  return Math.atan2(v.y, v.x) + Math.PI * 2 * (1 - g.spin / SPIN)
}

/** Points along the blade, from the hilt to the tip. */
export function swordPoints(g: Game) {
  const s = g.save
  const a = bladeAngle(g)
  return [7, 12, 17, 21].map(r => ({ x: s.x + Math.cos(a) * r, y: s.y - 2 + Math.sin(a) * r }))
}

function swordHits(g: Game) {
  const points = swordPoints(g)
  // Bushes fall to the sword.
  for (const p of points) {
    const col = Math.floor(p.x / TILE)
    const row = Math.floor(p.y / TILE)
    const char = tileAt(g, col, row)
    if (char === 'b' || char === ';') {
      // Bushes fall, and tall grass is mown, with whatever hid in it.
      setTile(g, col, row, '.', false)
      g.effects.push({ ...center({ col, row }), kind: 'leaves', t: 0 })
      maybeDrop(g, col * TILE + 8, row * TILE + 8, char === 'b' ? 0.6 : 0.3)
    }
  }
  const touches = (x: number, y: number, half: number) => points.some(p => Math.abs(p.x - x) < half + 3 && Math.abs(p.y - y) < half + 3)
  for (const foe of g.foes) {
    if (foe.hp <= 0 || g.swingHits.has(foe.id) || !touches(foe.x, foe.y, foeHalf(foe.kind))) continue
    g.swingHits.add(foe.id)
    const hp = foe.hp
    swordOn(g, foe)
    g.effects.push({ x: foe.x, y: foe.y - foe.air, kind: 'hit', t: 0 })
    g.freeze = foe.hp < hp ? (isBoss(foe.kind) ? 6 : 4) : 2
  }
  // With the Tide in it, the Wick turns back what is thrown at Wren.
  if (g.save.flames.includes('tide')) {
    for (const shot of g.shots) {
      if (shot.mine || (shot.kind !== 'rock' && shot.kind !== 'feather') || !touches(shot.x, shot.y, 4)) continue
      shot.vx *= -1.3
      shot.vy *= -1.3
      shot.mine = true
      shot.life = 2
      g.sounds.push('hit')
      g.effects.push({ x: shot.x, y: shot.y, kind: 'sparkle', t: 0 })
    }
  }
  // Batting the king's dark fire back at him.
  for (const shot of g.shots) {
    if (shot.kind !== 'orb' || shot.mine || !touches(shot.x, shot.y, 4)) continue
    const king = g.foes.find(foe => foe.kind === 'king')
    const target = king ?? { x: shot.x - shot.vx, y: shot.y - shot.vy }
    const speed = Math.hypot(shot.vx, shot.vy) + 30
    const d = Math.hypot(target.x - shot.x, target.y - shot.y) || 1
    shot.vx = ((target.x - shot.x) / d) * speed
    shot.vy = ((target.y - shot.y) / d) * speed
    shot.mine = true
    shot.life = 3
    g.sounds.push('hit')
    g.effects.push({ x: shot.x, y: shot.y, kind: 'sparkle', t: 0 })
  }
}

function swordOn(g: Game, foe: Foe) {
  const s = g.save
  const v = VEC[s.dir]
  if (foe.kind === 'ghost') return knockFoe(foe, v.x, v.y, 120)
  if (foe.kind === 'sentinel' && foe.mode !== 'stun') {
    g.effects.push({ x: foe.x, y: foe.y, kind: 'clink', t: 0 })
    g.sounds.push('hit')
    g.knock = { x: -v.x * 140, y: -v.y * 140, t: 0.12 }
    return
  }
  if (foe.kind === 'hawk' && foe.mode !== 'down') return
  if (foe.kind === 'king' && foe.mode !== 'stun') {
    g.effects.push({ x: foe.x, y: foe.y, kind: 'clink', t: 0 })
    g.sounds.push('hit')
    return
  }
  if (foe.kind === 'mire' && foe.air > 6) return
  damageFoe(g, foe, 1, v.x, v.y)
}

function knockFoe(foe: Foe, x: number, y: number, speed: number) {
  if (isBoss(foe.kind)) return
  foe.kx = x * speed
  foe.ky = y * speed
  foe.knock = 0.14
}

function damageFoe(g: Game, foe: Foe, amount: number, dx: number, dy: number) {
  if (foe.hurt > 0 || foe.hp <= 0) return
  foe.hp -= amount
  foe.hurt = isBoss(foe.kind) ? 0.6 : 0.3
  knockFoe(foe, dx, dy, 180)
  g.sounds.push('hit')
  if (foe.hp > 0) return
  g.sounds.push('kill')
  g.effects.push({ x: foe.x, y: foe.y, kind: 'poof', t: 0 })
  if (isBoss(foe.kind)) return bossDown(g, foe)
  maybeDrop(g, foe.x, foe.y, 1)
}

function maybeDrop(g: Game, x: number, y: number, odds: number) {
  if (g.random() > RULES[g.level].drop * odds) return
  const roll = g.random()
  const s = g.save
  const kind: Drop['kind'] = s.items.includes('bombs') && s.bombs < 4 && roll < 0.25 ? 'bombs' : roll < 0.45 ? 'heart' : roll < 0.9 ? 'shell' : 'shells5'
  g.drops.push({ x, y, kind, life: 8, t: 0 })
}

function bossDown(g: Game, foe: Foe) {
  g.save.beaten.push(foe.kind as BossKind)
  g.foes = g.foes.filter(other => other === foe)
  g.shots = []
  g.shake = 0.6
  g.sounds.push('boom')
  g.dirty = true
  if (foe.kind === 'king') {
    g.ending = 2
    return
  }
  const map = AREAS[g.save.area]
  const middle = { x: (g.room.cx + 0.5) * VIEW_W, y: (g.room.cy + 0.5) * VIEW_H }
  g.drops.push({ x: middle.x - 24, y: middle.y, kind: 'container', life: Infinity, t: 0 })
  if (map.flame) g.drops.push({ x: middle.x + 24, y: middle.y, kind: 'flame', life: Infinity, t: 0 })
}

function useItem(g: Game) {
  const s = g.save
  if (!s.selected || g.itemCool > 0) return
  const v = VEC[s.dir]
  if (s.selected === 'lantern') {
    g.shots.push({ x: s.x + v.x * 8, y: s.y + v.y * 8, vx: v.x * 130, vy: v.y * 130, kind: 'flame', life: 0.55, mine: true })
    g.itemCool = 0.45
    g.sounds.push('fire')
  } else if (s.selected === 'bombs') {
    if (s.bombs <= 0 || g.bombsOut.length >= 2) return
    s.bombs--
    g.bombsOut.push({ x: s.x + v.x * 12, y: s.y + v.y * 12, fuse: 1.4 })
    g.itemCool = 0.3
  } else if (s.selected === 'hook') {
    g.hook = { x: s.x, y: s.y, dir: s.dir, dist: 0, back: false }
    g.itemCool = 0.3
    g.sounds.push('hook')
  }
}

function stepHook(g: Game) {
  const hook = g.hook!
  const s = g.save
  const v = VEC[hook.dir]
  if (hook.pull) {
    const dx = hook.pull.x - s.x
    const dy = hook.pull.y - s.y
    const d = Math.hypot(dx, dy)
    const move = PULL_SPEED * DT
    if (d <= move) {
      s.x = hook.pull.x
      s.y = hook.pull.y
      g.hook = undefined
      afterMove(g)
      return
    }
    s.x += (dx / d) * move
    s.y += (dy / d) * move
    return
  }
  if (hook.back) {
    hook.dist -= HOOK_SPEED * DT
    if (hook.dist <= 0) g.hook = undefined
    else { hook.x = s.x + v.x * hook.dist; hook.y = s.y + v.y * hook.dist }
    return
  }
  hook.dist += HOOK_SPEED * DT
  hook.x = s.x + v.x * hook.dist
  hook.y = s.y + v.y * hook.dist
  const col = Math.floor(hook.x / TILE)
  const row = Math.floor(hook.y / TILE)
  const char = tileAt(g, col, row)
  if (char === 'o') {
    const land = { x: col * TILE + TILE / 2 - v.x * TILE, y: row * TILE + TILE / 2 - v.y * TILE }
    // Land square on the post's row or column.
    hook.pull = land
    g.sounds.push('hook')
    return
  }
  for (const foe of g.foes) {
    if (foe.hp <= 0 || Math.abs(foe.x - hook.x) > foeHalf(foe.kind) + 3 || Math.abs(foe.y - foe.air - hook.y) > foeHalf(foe.kind) + 3) continue
    if (foe.kind === 'hawk') {
      if (foe.mode !== 'down') { foe.mode = 'down'; foe.t = 0; foe.air = 0; g.sounds.push('hit'); g.shake = 0.2 }
    } else if (foe.kind !== 'ghost' && foe.kind !== 'sentinel' && foe.kind !== 'king') {
      foe.stun = 1.2
      damageFoe(g, foe, 1, v.x, v.y)
    }
    hook.back = true
    return
  }
  const solid = SOLID_ALWAYS.has(char) || (char === 'H' && solidTile(g, col, row, 'hero')) || !inRoom(g, col, row)
  if (solid || hook.dist >= HOOK_RANGE) {
    hook.back = true
    if (solid) g.effects.push({ x: hook.x, y: hook.y, kind: 'clink', t: 0 })
  }
}

/** After the hero moved: pits, spikes, ways down, things to pick up, and the edge of the room. */
function afterMove(g: Game) {
  const s = g.save
  const col = Math.floor(s.x / TILE)
  const row = Math.floor(s.y / TILE)
  const under = tileAt(g, col, row)
  if (under === 'v' && !g.hook) {
    // Over a pit only when the middle is over it.
    const inside = Math.abs(s.x - (col * TILE + 8)) < 6 && Math.abs(s.y - (row * TILE + 8)) < 6
    if (inside && g.falling <= 0) {
      g.falling = 0.5
      g.sounds.push('fall')
      return
    }
  }
  if (under === '^' && g.hurt <= 0) hurtHero(g, 1, s.x - VEC[s.dir].x * 10, s.y - VEC[s.dir].y * 10)
  const warp = AREAS[s.area].warps[key({ col, row })]
  if (warp && under === 'E') {
    if (s.items.includes('sword')) return goTo(g, warp.area, center(warp.at))
    s.x -= VEC[s.dir].x * 10
    s.y -= VEC[s.dir].y * 10
    s.dir = (({ up: 'down', down: 'up', left: 'right', right: 'left' }) as const)[s.dir]
    say(g, [{ key: 'noSword' }])
    return
  }
  if (under === 'S' && s.area !== 'over') return goTo(g, 'over', center(AREAS[s.area].exits?.[roomKey(g.room.cx, g.room.cy)] ?? AREAS[s.area].exit!))
  const now = roomOf(s.x, s.y)
  if (now.cx !== g.room.cx || now.cy !== g.room.cy) {
    g.from = { ...g.room }
    g.room = now
    g.scroll = 0
    g.phase = 'scroll'
    g.foes = []
    g.shots = []
    g.bombsOut = []
    g.hook = undefined
    g.swing = 0
    g.spin = 0
  }
}

function goTo(g: Game, area: AreaId, at: { x: number; y: number }, then?: (g: Game) => void) {
  g.phase = 'fade'
  g.fade = 0
  g.fadeTo = { area, x: at.x, y: at.y, then }
  g.sounds.push('door')
}

function stepFade(g: Game) {
  const before = g.fade
  g.fade += DT / 0.7
  if (before < 0.5 && g.fade >= 0.5 && g.fadeTo) {
    const to = g.fadeTo
    enterArea(g, to.area, to.x, to.y)
    g.save.dir = to.area === 'over' ? 'down' : 'up'
    if (to.area === 'over') g.save.spawn = { area: 'over', x: to.x, y: to.y }
  }
  if (g.fade >= 1) {
    g.phase = 'play'
    const then = g.fadeTo?.then
    g.fadeTo = undefined
    then?.(g)
  }
}

function stepScroll(g: Game) {
  g.scroll += DT / 0.6
  const s = g.save
  // The hero walks a little way in while the view slides over.
  const dx = g.room.cx - g.from.cx
  const dy = g.room.cy - g.from.cy
  s.x += dx * 22 * DT / 0.6
  s.y += dy * 26 * DT / 0.6
  if (g.scroll >= 1) {
    g.scroll = 1
    g.phase = 'play'
    g.entry = { x: s.x, y: s.y }
    enterRoom(g)
  }
}

function stepDead(g: Game) {
  g.dead += DT
  if (g.dead < 1.6) return
  const s = g.save
  s.deaths++
  const back = RULES[g.level].respawnHearts
  s.hp = back === 'all' ? s.maxHp : Math.min(s.maxHp, back)
  g.dead = 0
  g.phase = 'play'
  g.hurt = 1
  g.knock.t = 0
  enterArea(g, s.spawn.area, s.spawn.x, s.spawn.y)
  say(g, [{ key: 'again' }])
}

export function hurtHero(g: Game, base: number, fromX: number, fromY: number, knock = true) {
  if (g.hurt > 0 || g.phase !== 'play' || g.ending > 0) return
  const s = g.save
  s.hp -= RULES[g.level].extra(base)
  g.hurt = 1
  g.sounds.push('hurt')
  g.swing = 0
  if (knock) {
    const dx = s.x - fromX
    const dy = s.y - fromY
    const d = Math.hypot(dx, dy) || 1
    g.knock = { x: (dx / d) * 170, y: (dy / d) * 170, t: 0.16 }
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

const toward = (from: { x: number; y: number }, to: { x: number; y: number }) => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const d = Math.hypot(dx, dy) || 1
  return { x: dx / d, y: dy / d, d }
}
const dirOf = (x: number, y: number): Dir => (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up')
const DIRS: Dir[] = ['down', 'up', 'left', 'right']

function moveFoe(g: Game, foe: Foe, dx: number, dy: number): boolean {
  const who: Mover = foe.kind === 'ghost' ? 'ghost' : foe.kind === 'moth' || foe.kind === 'hawk' ? 'flyer' : 'walker'
  const half = foeHalf(foe.kind)
  let moved = true
  const minX = g.room.cx * VIEW_W + TILE + half
  const maxX = (g.room.cx + 1) * VIEW_W - TILE - half
  const minY = g.room.cy * VIEW_H + TILE + half
  const maxY = (g.room.cy + 1) * VIEW_H - TILE - half
  const nx = Math.max(minX, Math.min(maxX, foe.x + dx))
  if (nx !== foe.x + dx) moved = false
  if (!blocked(g, nx, foe.y, half - 1, who)) foe.x = nx
  else moved = false
  const ny = Math.max(minY, Math.min(maxY, foe.y + dy))
  if (ny !== foe.y + dy) moved = false
  if (!blocked(g, foe.x, ny, half - 1, who)) foe.y = ny
  else moved = false
  return moved
}

function stepFoes(g: Game) {
  const hero = { x: g.save.x, y: g.save.y }
  for (const foe of g.foes) {
    if (foe.hp <= 0) continue
    if (foe.hurt > 0) foe.hurt -= DT
    if (foe.knock > 0) {
      foe.knock -= DT
      moveFoe(g, foe, foe.kx * DT, foe.ky * DT)
      continue
    }
    if (foe.stun > 0 && !isBoss(foe.kind)) {
      foe.stun -= DT
      continue
    }
    foe.t += DT
    BEHAVIOUR[foe.kind](g, foe, hero)
    // Touching the hero hurts it, unless the foe is up in the air or dazed.
    const touchable = foe.air < 8 && !(foe.kind === 'sentinel' && foe.mode === 'stun') && !(foe.kind === 'hawk' && foe.mode === 'down') && !(foe.kind === 'king' && foe.mode === 'stun')
    const half = foeHalf(foe.kind)
    if (touchable && Math.abs(foe.x - hero.x) < half + HERO_HALF - 1 && Math.abs(foe.y - hero.y) < half + HERO_HALF - 1) hurtHero(g, FOE_STATS[foe.kind].damage, foe.x, foe.y)
  }
  g.foes = g.foes.filter(foe => foe.hp > 0 || isBoss(foe.kind))
}

type Behaviour = (g: Game, foe: Foe, hero: { x: number; y: number }) => void

const BEHAVIOUR: Record<FoeKind, Behaviour> = {
  slime(g, foe, hero) {
    if (foe.mode === 'idle' && foe.t > 0.7 + foe.seed * 0.8) {
      const way = g.random() < 0.55 ? toward(foe, hero) : { x: Math.cos(g.random() * 7), y: Math.sin(g.random() * 7) }
      foe.vx = way.x * 34
      foe.vy = way.y * 34
      foe.mode = 'move'
      foe.t = 0
    } else if (foe.mode === 'move') {
      moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
      if (foe.t > 0.5) { foe.mode = 'idle'; foe.t = 0; foe.seed = g.random() }
    }
  },
  moth(g, foe, hero) {
    if (foe.t > 0.5) {
      foe.t = 0
      const way = g.random() < 0.4 ? toward(foe, hero) : { x: Math.cos(g.random() * 7), y: Math.sin(g.random() * 7) }
      foe.vx = way.x * 48
      foe.vy = way.y * 48
    }
    if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT)) { foe.vx *= -1; foe.vy *= -1 }
  },
  crab(g, foe, hero) {
    const v = VEC[foe.dir]
    if (foe.mode === 'charge') {
      if (!moveFoe(g, foe, v.x * 95 * DT, v.y * 95 * DT) || foe.t > 0.9) { foe.mode = 'walk'; foe.t = 0 }
      return
    }
    const aligned = (Math.abs(hero.x - foe.x) < 8 && Math.abs(hero.y - foe.y) < 96) || (Math.abs(hero.y - foe.y) < 8 && Math.abs(hero.x - foe.x) < 96)
    if (aligned && foe.t > 0.6) {
      foe.dir = dirOf(hero.x - foe.x, hero.y - foe.y)
      foe.mode = 'charge'
      foe.t = 0
      return
    }
    if (!moveFoe(g, foe, v.x * 32 * DT, v.y * 32 * DT) || foe.t > 1.6 + foe.seed) {
      foe.dir = DIRS[Math.floor(g.random() * 4)]!
      foe.t = 0
      foe.seed = g.random()
    }
  },
  spitter(g, foe, hero) {
    if (foe.mode !== 'aim') {
      const v = VEC[foe.dir]
      if (!moveFoe(g, foe, v.x * 30 * DT, v.y * 30 * DT)) foe.dir = DIRS[Math.floor(g.random() * 4)]!
      if (foe.t > 1.1 + foe.seed) { foe.mode = 'aim'; foe.t = 0; foe.dir = dirOf(hero.x - foe.x, hero.y - foe.y) }
    } else if (foe.t > 0.5) {
      const v = VEC[foe.dir]
      g.shots.push({ x: foe.x + v.x * 6, y: foe.y + v.y * 6, vx: v.x * 105, vy: v.y * 105, kind: 'rock', life: 2.5, mine: false })
      g.sounds.push('shot')
      foe.mode = 'walk'
      foe.t = 0
      foe.seed = g.random()
      foe.dir = DIRS[Math.floor(g.random() * 4)]!
    }
  },
  skeleton(g, foe, hero) {
    const near = toward(foe, hero)
    if (g.swing > 0 && near.d < 40 && foe.mode !== 'dodge') {
      foe.mode = 'dodge'
      foe.t = 0
      foe.vx = -near.x * 120
      foe.vy = -near.y * 120
    }
    if (foe.mode === 'dodge') {
      moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
      if (foe.t > 0.2) { foe.mode = 'walk'; foe.t = 0 }
      return
    }
    if (foe.t > 0.6 + foe.seed * 0.5) {
      foe.t = 0
      foe.seed = g.random()
      const way = g.random() < 0.6 ? near : { x: Math.cos(g.random() * 7), y: Math.sin(g.random() * 7) }
      foe.dir = dirOf(way.x, way.y)
    }
    const v = VEC[foe.dir]
    if (!moveFoe(g, foe, v.x * 52 * DT, v.y * 52 * DT)) foe.dir = DIRS[Math.floor(g.random() * 4)]!
  },
  ghost(g, foe, hero) {
    const way = toward(foe, hero)
    const wobble = Math.sin(foe.t * 3 + foe.seed * 6)
    moveFoe(g, foe, (way.x * 20 + -way.y * wobble * 14) * DT, (way.y * 20 + way.x * wobble * 14) * DT)
  },
  mire(g, foe, hero) {
    if (!foe.split && foe.hp <= foe.max / 2) {
      foe.split = true
      addFoe(g, 'slime', foe.x - 20, foe.y)
      addFoe(g, 'slime', foe.x + 20, foe.y)
    }
    const angry = foe.hp <= foe.max / 2
    if (foe.mode === 'idle' && foe.t > (angry ? 0.45 : 0.8)) {
      const way = toward(foe, hero)
      const length = Math.min(way.d, angry ? 80 : 60)
      foe.vx = way.x * length / 0.6
      foe.vy = way.y * length / 0.6
      foe.mode = 'hop'
      foe.t = 0
    } else if (foe.mode === 'hop') {
      moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
      foe.air = Math.sin(Math.min(1, foe.t / 0.6) * Math.PI) * 22
      if (foe.t >= 0.6) {
        foe.air = 0
        foe.mode = 'idle'
        foe.t = 0
        g.shake = 0.12
        g.sounds.push('push')
      }
    }
  },
  sentinel(g, foe, hero) {
    if (foe.mode === 'stun') {
      if (foe.t > 1.6) { foe.mode = 'idle'; foe.t = 0 }
      return
    }
    if (foe.mode === 'charge') {
      const v = VEC[foe.dir]
      const speed = foe.hp <= 3 ? 150 : 120
      if (!moveFoe(g, foe, v.x * speed * DT, v.y * speed * DT)) {
        foe.mode = 'stun'
        foe.t = 0
        g.shake = 0.3
        g.sounds.push('boom')
      }
      return
    }
    const way = toward(foe, hero)
    moveFoe(g, foe, way.x * 22 * DT, way.y * 22 * DT)
    foe.dir = dirOf(way.x, way.y)
    if (foe.t > (foe.hp <= 3 ? 1.6 : 2.4)) {
      foe.mode = 'charge'
      foe.t = 0
    }
  },
  hawk(g, foe, hero) {
    const middle = { x: (g.room.cx + 0.5) * VIEW_W, y: (g.room.cy + 0.5) * VIEW_H }
    if (foe.mode === 'down') {
      foe.air = 0
      if (foe.t > 2.4) { foe.mode = 'idle'; foe.t = 0 }
      return
    }
    foe.air = Math.min(24, foe.air + 40 * DT)
    if (foe.mode === 'swoop') {
      moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
      foe.air = Math.max(4, 24 - Math.sin(Math.min(1, foe.t / 1.1) * Math.PI) * 22)
      if (foe.t > 1.1) { foe.mode = 'idle'; foe.t = 0 }
      return
    }
    const angle = foe.t * 1.4 + foe.seed * 6
    const goal = { x: middle.x + Math.cos(angle) * 70, y: middle.y + Math.sin(angle) * 36 }
    const way = toward(foe, goal)
    moveFoe(g, foe, way.x * Math.min(way.d * 3, 90) * DT, way.y * Math.min(way.d * 3, 90) * DT)
    if (foe.hp <= 3 && Math.floor(foe.t * 60) % 110 === 60) {
      const aim = toward(foe, hero)
      for (const spread of [-0.3, 0, 0.3]) {
        const c = Math.cos(spread)
        const s2 = Math.sin(spread)
        g.shots.push({ x: foe.x, y: foe.y - foe.air, vx: (aim.x * c - aim.y * s2) * 90, vy: (aim.x * s2 + aim.y * c) * 90, kind: 'feather', life: 3, mine: false })
      }
      g.sounds.push('shot')
    }
    if (foe.t > 2.6) {
      const way2 = toward(foe, hero)
      foe.vx = way2.x * Math.min(150, way2.d / 1.1 + 20)
      foe.vy = way2.y * Math.min(150, way2.d / 1.1 + 20)
      foe.mode = 'swoop'
      foe.t = 0
    }
  },
  king(g, foe, hero) {
    const angry = foe.hp <= foe.max / 2
    if (foe.mode === 'stun') {
      foe.air = Math.max(0, foe.air - 40 * DT)
      if (foe.t > 2.2) { foe.mode = 'idle'; foe.t = 0 }
      return
    }
    foe.air = 6 + Math.sin(foe.t * 3) * 3
    if (angry && !foe.split) {
      foe.split = true
      addFoe(g, 'ghost', foe.x - 40, foe.y + 20)
      addFoe(g, 'ghost', foe.x + 40, foe.y + 20)
    }
    if (foe.mode === 'idle' && foe.t > 0.8) {
      // A new place to float to, away from the hero.
      const middle = { x: (g.room.cx + 0.5) * VIEW_W, y: (g.room.cy + 0.5) * VIEW_H }
      const spots = [{ x: -70, y: -40 }, { x: 70, y: -40 }, { x: -80, y: 20 }, { x: 80, y: 20 }, { x: 0, y: -50 }]
      const pick = spots[Math.floor(g.random() * spots.length)]!
      foe.vx = middle.x + pick.x
      foe.vy = middle.y + pick.y
      foe.mode = 'glide'
      foe.t = 0
    } else if (foe.mode === 'glide') {
      const way = toward(foe, { x: foe.vx, y: foe.vy })
      moveFoe(g, foe, way.x * Math.min(way.d * 4, 110) * DT, way.y * Math.min(way.d * 4, 110) * DT)
      if (way.d < 2 || foe.t > 1.4) { foe.mode = 'cast'; foe.t = 0 }
    } else if (foe.mode === 'cast' && foe.t > 0.7) {
      const aim = toward(foe, hero)
      g.shots.push({ x: foe.x, y: foe.y - foe.air, vx: aim.x * (angry ? 95 : 80), vy: aim.y * (angry ? 95 : 80), kind: 'orb', life: 5, mine: false })
      g.sounds.push('fire')
      foe.mode = 'wait'
      foe.t = 0
    } else if (foe.mode === 'wait' && foe.t > (angry ? 2 : 2.6) && !g.shots.some(shot => shot.kind === 'orb')) {
      foe.mode = 'idle'
      foe.t = 0
    }
  },
}

// ── Shots, bombs, drops, blocks ─────────────────────────────────────────────

function stepShots(g: Game) {
  const s = g.save
  for (const shot of g.shots) {
    shot.life -= DT
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    const col = Math.floor(shot.x / TILE)
    const row = Math.floor(shot.y / TILE)
    const char = tileAt(g, col, row)
    if (shot.kind === 'flame') {
      if (char === 'B') {
        setTile(g, col, row, 'l')
        g.sounds.push('fire')
        shot.life = 0
        continue
      }
      if (char === 'x') {
        setTile(g, col, row, '.')
        g.effects.push({ ...center({ col, row }), kind: 'burn', t: 0 })
        g.sounds.push('fire')
        shot.life = 0
        continue
      }
      for (const foe of g.foes) {
        if (foe.hp <= 0 || Math.abs(foe.x - shot.x) > foeHalf(foe.kind) + 3 || Math.abs(foe.y - foe.air - shot.y) > foeHalf(foe.kind) + 3) continue
        if (isBoss(foe.kind)) { shot.life = 0; break }
        damageFoe(g, foe, foe.kind === 'ghost' ? 2 : 1, Math.sign(shot.vx), Math.sign(shot.vy))
        shot.life = 0
        break
      }
    } else if (shot.mine && shot.kind !== 'orb') {
      // The Wick's beam, and stones and feathers turned back.
      if (shot.kind === 'beam' && (char === 'b' || char === ';')) {
        setTile(g, col, row, '.', false)
        g.effects.push({ ...center({ col, row }), kind: 'leaves', t: 0 })
      }
      for (const foe of g.foes) {
        if (foe.hp <= 0 || Math.abs(foe.x - shot.x) > foeHalf(foe.kind) + 3 || Math.abs(foe.y - foe.air - shot.y) > foeHalf(foe.kind) + 3) continue
        shot.life = 0
        if (foe.kind === 'hawk' && foe.mode !== 'down') { foe.mode = 'down'; foe.t = 0; foe.air = 0; g.shake = 0.2; g.sounds.push('hit'); break }
        if (isBoss(foe.kind) || foe.kind === 'ghost') break
        damageFoe(g, foe, 1, Math.sign(shot.vx), Math.sign(shot.vy))
        break
      }
      if (shot.life <= 0) continue
    } else if (shot.kind === 'orb' && shot.mine) {
      const king = g.foes.find(foe => foe.kind === 'king' && foe.hp > 0)
      if (king && Math.hypot(king.x - shot.x, king.y - king.air - shot.y) < 12) {
        // In anger the king sometimes bats it back.
        if (king.hp <= king.max / 2 && king.mode !== 'stun' && g.random() < 0.45) {
          const aim = toward(shot, s)
          const speed = Math.hypot(shot.vx, shot.vy) + 15
          shot.vx = aim.x * speed
          shot.vy = aim.y * speed
          shot.mine = false
          g.sounds.push('hit')
        } else {
          king.mode = 'stun'
          king.t = 0
          shot.life = 0
          g.shake = 0.25
          g.sounds.push('boom')
        }
        continue
      }
    } else if (!shot.mine && Math.abs(shot.x - s.x) < HERO_HALF + 3 && Math.abs(shot.y - s.y) < HERO_HALF + 3) {
      hurtHero(g, shot.kind === 'orb' ? 2 : 1, shot.x - shot.vx, shot.y - shot.vy)
      shot.life = 0
      continue
    }
    if (shot.kind !== 'orb' && SOLID_ALWAYS.has(char) && char !== 'w') shot.life = 0
    if (!inRoom(g, col, row)) shot.life = 0
  }
  g.shots = g.shots.filter(shot => shot.life > 0)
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
          for (const s of cluster(g, col, row)) setTile(g, s.col, s.row, char === 'c' && onRoomEdge(s) ? 'D' : '.')
          secret = true
        } else if (char === 'b') setTile(g, col, row, '.', false)
      }
    }
    if (secret) { g.sounds.push('secret'); g.dirty = true }
    for (const foe of g.foes) {
      if (foe.hp <= 0 || Math.hypot(foe.x - bomb.x, foe.y - bomb.y) > reach + foeHalf(foe.kind)) continue
      if (foe.kind === 'ghost' || foe.kind === 'king' || (foe.kind === 'hawk' && foe.mode !== 'down')) continue
      const way = toward(bomb, foe)
      damageFoe(g, foe, 2, way.x, way.y)
    }
    if (Math.hypot(g.save.x - bomb.x, g.save.y - bomb.y) < reach + HERO_HALF) hurtHero(g, 1, bomb.x, bomb.y)
  }
  g.bombsOut = g.bombsOut.filter(bomb => bomb.fuse > 0)
}

function stepDrops(g: Game) {
  const s = g.save
  for (const drop of g.drops) {
    drop.t += DT
    drop.life -= DT
    if (Math.abs(drop.x - s.x) > 10 || Math.abs(drop.y - s.y) > 10) continue
    drop.life = 0
    if (drop.kind === 'heart') { s.hp = Math.min(s.maxHp, s.hp + 2); g.sounds.push('heart') }
    if (drop.kind === 'shell') { s.shells++; g.sounds.push('coin') }
    if (drop.kind === 'shells5') { s.shells += 5; g.sounds.push('coin') }
    if (drop.kind === 'bombs') { s.bombs = Math.min(20, s.bombs + 4); g.sounds.push('coin') }
    if (drop.kind === 'container') {
      s.flags.push(`container:${s.area}`)
      s.maxHp += 2
      s.hp = s.maxHp
      g.sounds.push('item')
      say(g, [{ key: 'items.heart' }])
    }
    if (drop.kind === 'flame') {
      const flame = AREAS[s.area].flame!
      s.flames.push(flame)
      g.holding = 'flame'
      g.sounds.push('item')
      g.dirty = true
      say(g, [{ key: `flames.${flame}` }, { key: s.flames.length >= 3 ? 'flames.all' : 'flames.next' }], undefined, game => goTo(game, 'over', center(AREAS[game.save.area].exit!)))
    }
  }
  g.drops = g.drops.filter(drop => drop.life > 0)
}

function stepBlocks(g: Game) {
  for (const block of g.blocks) {
    if (!block.slide) continue
    block.slide = Math.max(0, block.slide - DT / 0.25)
  }
}

/** The hero's state, for drawing: where it stands, which way, and what it is doing. */
export function heroPose(g: Game) {
  return { x: g.save.x, y: g.save.y, dir: g.save.dir, walking: g.walk, swing: g.swing, hurt: g.hurt, falling: g.falling, hook: g.hook }
}

/** Whether the room shown is dark (its braziers not all lit). */
export function darkRoom(g: Game): boolean {
  const map = AREAS[g.save.area]
  if (!map.dark?.includes(roomKey(g.room.cx, g.room.cy))) return false
  return roomTiles(g).some(s => tileAt(g, s.col, s.row) === 'B')
}

export { roomKey }
