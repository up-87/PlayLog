import type { Level } from '../registry'
import type { SoundName } from '../retro/sound'
import { AREAS, CHIPS, KERNEL_SEAL, key, ROOM_H, ROOM_W, START, type AreaId, type BossKind, type Chip, type Item, type Look, type Npc, type Spot, type Treasure } from './world'

/**
 * Kernel Quest's rules: Echo, a recovery program, its blade and the three tools found below, the
 * Grid one screen at a time, the sectors' doors, keys and puzzles, the foes and the four masters.
 * Nothing here is drawn: the game's component asks [step] for each 60th of a second and draws
 * what it finds.
 */
export const TILE = 16
export const VIEW_W = ROOM_W * TILE
export const VIEW_H = ROOM_H * TILE
const DT = 1 / 60

export type Dir = 'down' | 'up' | 'left' | 'right'
export const VEC: Record<Dir, { x: number; y: number }> = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }
const DIRS: Dir[] = ['down', 'up', 'left', 'right']

export type FoeKind = 'bug' | 'spam' | 'worm' | 'watcher' | 'virus' | 'mite' | 'glitch' | BossKind
const DIGIT_FOES: Record<string, FoeKind> = { 1: 'bug', 2: 'spam', 3: 'worm', 4: 'watcher', 5: 'virus', 6: 'glitch' }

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
  /** How high it is off the floor (a hop). */
  air: number
  stun: number
  /** A foe's own number for what differs between foes of a kind. */
  seed: number
  split?: boolean
}
export type ShotKind = 'packet' | 'laser' | 'orb' | 'web' | 'beam'
export type Shot = { x: number; y: number; vx: number; vy: number; kind: ShotKind; life: number; mine: boolean }
export type DropKind = 'heart' | 'bit' | 'bits5' | 'bombs' | 'container' | 'chip'
export type Drop = { x: number; y: number; kind: DropKind; life: number; t: number }
export type Effect = { x: number; y: number; kind: 'poof' | 'blast' | 'sparkle' | 'clink' | 'shred' | 'hit' | 'warp'; t: number }
export type Block = { col: number; row: number; home: Spot; slide: number; dx: number; dy: number }
export type Line = { key: string; values?: Record<string, string | number> }
export type Talk = { lines: Line[]; index: number; speaker?: string; choice?: { options: Line[]; pick: number; run: (g: Game, pick: number) => void }; then?: (g: Game) => void }

export type Controls = { dx: number; dy: number; attack: boolean; item: boolean; next: boolean; up: boolean; down: boolean }

/** What is kept between visits: where Echo is, what it carries, and what it changed. */
export type Save = {
  v: 1
  area: AreaId
  x: number
  y: number
  dir: Dir
  hp: number
  maxHp: number
  items: Item[]
  selected: Item | null
  bombs: number
  bits: number
  keys: Partial<Record<AreaId, number>>
  chips: Chip[]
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
  room: { cx: number; cy: number }
  from: { cx: number; cy: number }
  scroll: number
  fade: number
  fadeTo?: { area: AreaId; x: number; y: number; then?: (g: Game) => void }
  entry: { x: number; y: number }
  foes: Foe[]
  shots: Shot[]
  bombsOut: { x: number; y: number; fuse: number }[]
  drops: Drop[]
  effects: Effect[]
  blocks: Block[]
  ping?: { x: number; y: number; vx: number; vy: number; out: number; back: boolean }
  pointer?: { x: number; y: number; dir: Dir; dist: number; back: boolean; pull?: { x: number; y: number } }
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
  dirty: boolean
  banner?: { key: string; t: number }
  shake: number
  nextId: number
  random: () => number
  dead: number
  /** Counts down once Null is deleted, then the Grid reboots. */
  ending: number
  /** The reboot at the end, with no one at the keys. */
  reboot?: number
  spawns: Record<string, { col: number; row: number; kind: FoeKind }[]>
  roomHadFoes: boolean
  freeze: number
  /** What Echo holds up, just found. */
  holding?: Treasure | 'chip'
}

export const RULES: Record<Level, { hearts: number; extra: (damage: number) => number; drop: number; respawnHearts: number | 'all' }> = {
  easy: { hearts: 4, extra: d => Math.max(1, Math.ceil(d / 2)), drop: 0.5, respawnHearts: 'all' },
  medium: { hearts: 3, extra: d => d, drop: 0.35, respawnHearts: 6 },
  hard: { hearts: 3, extra: d => d + 1, drop: 0.22, respawnHearts: 6 },
}

const FOE_STATS: Record<FoeKind, { hp: number; damage: number; half: number }> = {
  bug: { hp: 1, damage: 1, half: 6 },
  spam: { hp: 1, damage: 1, half: 5 },
  worm: { hp: 3, damage: 2, half: 6 },
  watcher: { hp: 2, damage: 1, half: 6 },
  virus: { hp: 2, damage: 1, half: 6 },
  mite: { hp: 1, damage: 1, half: 4 },
  glitch: { hp: 2, damage: 2, half: 6 },
  overflow: { hp: 8, damage: 2, half: 12 },
  crawler: { hp: 8, damage: 2, half: 11 },
  rootkit: { hp: 6, damage: 2, half: 9 },
  null: { hp: 12, damage: 2, half: 12 },
}
export const isBoss = (kind: FoeKind): kind is BossKind => kind === 'overflow' || kind === 'crawler' || kind === 'rootkit' || kind === 'null'
export const foeHalf = (kind: FoeKind) => FOE_STATS[kind].half

export const HERO_HALF = 5
const HERO_SPEED = 80
const POINTER_SPEED = 260
const POINTER_RANGE = 7 * TILE
const PULL_SPEED = 210
const PING_SPEED = 190
const PING_RANGE = 6 * TILE
export const SWING = 0.22

// ── Starting and keeping ────────────────────────────────────────────────────

const center = (s: Spot) => ({ x: s.col * TILE + TILE / 2, y: s.row * TILE + TILE / 2 })

export function newSave(level: Level): Save {
  const at = center(START)
  return {
    v: 1, area: 'over', x: at.x, y: at.y, dir: 'up',
    hp: RULES[level].hearts * 2, maxHp: RULES[level].hearts * 2,
    items: [], selected: null, bombs: 0, bits: 0, keys: {}, chips: [], beaten: [],
    changed: {}, visited: {}, flags: [], time: 0, deaths: 0,
    spawn: { area: 'over', x: at.x, y: at.y },
  }
}

export function newGame(level: Level, kept?: Save, seed = 1): Game {
  const fresh = !kept || kept.v !== 1
  const save = fresh ? newSave(level) : structuredClone(kept)
  const g: Game = {
    save, level, tiles: [], version: 0, phase: 'play', room: { cx: 0, cy: 0 }, from: { cx: 0, cy: 0 }, scroll: 0, fade: 0,
    entry: { x: save.x, y: save.y }, foes: [], shots: [], bombsOut: [], drops: [], effects: [], blocks: [],
    swing: 0, swingHits: new Set(), hurt: 0, knock: { x: 0, y: 0, t: 0 }, falling: 0, push: 0, itemCool: 0, walk: 0,
    sounds: [], dirty: false, shake: 0, nextId: 1, random: stream(seed), dead: 0, ending: 0, spawns: {}, roomHadFoes: false, freeze: 0,
  }
  enterArea(g, save.area, save.x, save.y)
  if (fresh) say(g, [{ key: 'intro.1' }, { key: 'intro.2' }, { key: 'intro.3' }])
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

const roomOf = (x: number, y: number) => ({ cx: Math.floor(x / VIEW_W), cy: Math.floor(y / VIEW_H) })
export const roomKey = (cx: number, cy: number) => `${cx},${cy}`

function enterArea(g: Game, area: AreaId, x: number, y: number) {
  const map = AREAS[area]
  g.save.area = area
  g.spawns = {}
  g.blocks = []
  g.tiles = map.tiles.map((line, row) => [...line].map((char, col) => {
    if (char in DIGIT_FOES || char === 'Y') {
      const room = roomKey(Math.floor(col / ROOM_W), Math.floor(row / ROOM_H))
      ;(g.spawns[room] ??= []).push({ col, row, kind: char === 'Y' ? map.boss! : DIGIT_FOES[char]! })
      return '.'
    }
    if (char === 'M') {
      g.blocks.push({ col, row, home: { col, row }, slide: 0, dx: 0, dy: 0 })
      return '.'
    }
    return g.save.changed[`${area}:${col},${row}`] ?? char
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

/** Every tile joined to [col], [row] that is the same as it: both halves of a door. */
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

const inRoom = (g: Game, col: number, row: number) => Math.floor(col / ROOM_W) === g.room.cx && Math.floor(row / ROOM_H) === g.room.cy

function roomTiles(g: Game): Spot[] {
  const out: Spot[] = []
  for (let row = g.room.cy * ROOM_H; row < (g.room.cy + 1) * ROOM_H; row++) {
    for (let col = g.room.cx * ROOM_W; col < (g.room.cx + 1) * ROOM_W; col++) out.push({ col, row })
  }
  return out
}

/** Tiles nothing walks through, wherever they are. */
export const SOLID_ALWAYS = new Set(['#', 'T', 'b', 'r', 'R', 'o', 'N', 'n', 'G', 'K', 'C', 'O', 'L', 'c', 'Z', 'F'])
/** Tiles a ping, a beam or a shot flies over. */
const LOW = new Set(['w', 'v', '^', '.', ',', 'p', 'D', 'X', 'Q', 'S', 'E', 'Y', 'H'])

type Mover = 'hero' | 'walker' | 'flyer'

function solidTile(g: Game, col: number, row: number, who: Mover): boolean {
  const char = tileAt(g, col, row)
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

function blocked(g: Game, x: number, y: number, half: number, who: Mover): boolean {
  const left = Math.floor((x - half) / TILE)
  const right = Math.floor((x + half - 0.01) / TILE)
  const top = Math.floor((y - half) / TILE)
  const bottom = Math.floor((y + half - 0.01) / TILE)
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) if (solidTile(g, col, row, who)) return true
  }
  if (who === 'hero') {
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
  g.pointer = undefined
  g.ping = undefined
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
  // A master's room once it is deleted: what it left, unless taken.
  const map = AREAS[g.save.area]
  if (map.boss && g.save.beaten.includes(map.boss) && (g.spawns[here] ?? []).some(s => isBoss(s.kind))) {
    const middle = { x: (g.room.cx + 0.5) * VIEW_W, y: (g.room.cy + 0.5) * VIEW_H }
    if (!g.save.flags.includes(`container:${map.id}`)) g.drops.push({ x: middle.x - 24, y: middle.y, kind: 'container', life: Infinity, t: 0 })
    if (map.chip && !g.save.chips.includes(map.chip)) g.drops.push({ x: middle.x + 24, y: middle.y, kind: 'chip', life: Infinity, t: 0 })
  }
  const boss = g.foes.find(foe => isBoss(foe.kind))
  if (boss) {
    g.banner = { key: `bosses.${boss.kind}`, t: 2.5 }
    g.sounds.push('boss')
    if (boss.kind === 'null' && !g.save.flags.includes('nullSpoke')) {
      g.save.flags.push('nullSpoke')
      say(g, [{ key: 'null.1' }, { key: 'null.2' }], 'null')
    }
  }
  g.dirty = true
}

function addFoe(g: Game, kind: FoeKind, x: number, y: number) {
  const stats = FOE_STATS[kind]
  const mode = kind === 'glitch' || kind === 'rootkit' ? 'hidden' : 'idle'
  g.foes.push({ id: g.nextId++, kind, x, y, hp: stats.hp, max: stats.hp, dir: 'down', t: g.random() * 1.2, mode, vx: 0, vy: 0, hurt: 0, kx: 0, ky: 0, knock: 0, air: 0, stun: 0, seed: g.random() })
}

function solved(g: Game): boolean {
  return g.save.flags.includes(`solved:${g.save.area}:${g.room.cx},${g.room.cy}`)
}

/** A room's gates open when its nodes are lit, else when its switches are held, else when its foes are deleted. */
function checkPuzzle(g: Game) {
  if (solved(g)) return
  const tiles = roomTiles(g)
  const gates = tiles.filter(s => tileAt(g, s.col, s.row) === 'G')
  if (!gates.length) return
  const nodes = tiles.filter(s => 'Nn'.includes(tileAt(g, s.col, s.row)))
  const switches = tiles.filter(s => tileAt(g, s.col, s.row) === 'X')
  let done: boolean
  if (nodes.length) done = nodes.every(s => tileAt(g, s.col, s.row) === 'n')
  else if (switches.length) done = switches.every(s => g.blocks.some(block => block.col === s.col && block.row === s.row && !block.slide))
  else done = !foesLeft(g)
  if (!done) return
  g.save.flags.push(`solved:${g.save.area}:${g.room.cx},${g.room.cy}`)
  for (const gate of gates) {
    for (const s of cluster(g, gate.col, gate.row)) {
      setTile(g, s.col, s.row, g.save.area === 'over' ? '.' : 'D')
      g.effects.push({ ...center(s), kind: 'sparkle', t: 0 })
    }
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

export function npcsHere(g: Game): Npc[] {
  return AREAS[g.save.area].npcs
}

/** What the Grid's people say, which changes with the chips brought back. */
function talkTo(g: Game, who: Look) {
  const s = g.save
  const lines = (...keys: string[]) => keys.map(k => ({ key: k }))
  const has = (item: Item) => s.items.includes(item)
  if (who === 'sudo') {
    if (!has('blade')) {
      return say(g, lines('sudo.first1', 'sudo.first2', 'sudo.first3'), 'sudo', game => give(game, 'blade'))
    }
    const next = s.chips.length >= 3 ? 'sudo.kernel' : has('pointer') ? 'sudo.pointer' : has('bombs') ? 'sudo.bombs' : has('ping') ? 'sudo.ping' : 'sudo.cache'
    return say(g, lines(next), 'sudo')
  }
  if (who === 'archivist') {
    const next = !has('ping') ? 'archivist.ping' : !has('bombs') ? 'archivist.bombs' : !has('pointer') ? 'archivist.pointer' : s.chips.length < 3 ? 'archivist.chips' : 'archivist.kernel'
    return say(g, lines('archivist.hello', next), 'archivist')
  }
  openShop(g)
}

const PRICES = { repair: 10, bombs: 20, cell: 150 }

function openShop(g: Game) {
  const offers: ('repair' | 'bombs' | 'cell' | 'leave')[] = ['repair']
  if (g.save.items.includes('bombs')) offers.push('bombs')
  if (!g.save.flags.includes('cell')) offers.push('cell')
  offers.push('leave')
  const options: Line[] = offers.map(offer => (offer === 'leave' ? { key: 'shop.leave' } : { key: `shop.${offer}`, values: { price: PRICES[offer] } }))
  say(g, [{ key: 'shop.hello', values: { bits: g.save.bits } }], 'vendor')
  g.talk!.choice = {
    options, pick: 0, run: (game, pick) => {
      const offer = offers[pick]!
      if (offer === 'leave') return say(game, [{ key: 'shop.bye' }], 'vendor')
      const price = PRICES[offer]
      if (game.save.bits < price) return say(game, [{ key: 'shop.poor' }], 'vendor')
      game.save.bits -= price
      game.sounds.push('coin')
      if (offer === 'repair') game.save.hp = game.save.maxHp
      if (offer === 'bombs') game.save.bombs = Math.min(20, game.save.bombs + 10)
      if (offer === 'cell') { game.save.flags.push('cell'); game.save.maxHp += 2; game.save.hp = game.save.maxHp }
      game.dirty = true
      say(game, [{ key: `shop.bought.${offer}` }], 'vendor')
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
  if (g.reboot !== undefined) return stepReboot(g)
  if (g.ending > 0) {
    g.ending -= DT
    if (g.ending <= 0) say(g, [{ key: 'ending.1' }], undefined, game => { game.reboot = 0 })
    return
  }
  stepHero(g, input)
  if (g.phase !== 'play') return
  stepFoes(g)
  stepPing(g)
  stepShots(g)
  stepBombs(g)
  stepDrops(g)
  stepBlocks(g)
  checkPuzzle(g)
  // A cache that waits for the room to be clean.
  if (g.roomHadFoes && !foesLeft(g)) {
    for (const s of roomTiles(g)) {
      if (tileAt(g, s.col, s.row) === 'Q') {
        setTile(g, s.col, s.row, 'C', false)
        g.effects.push({ ...center(s), kind: 'warp', t: 0 })
        g.sounds.push('secret')
      }
    }
    if (!bossAlive(g)) g.roomHadFoes = false
  }
}

/** The Grid reboots: the screen fills with light, line by line, and the words after. */
function stepReboot(g: Game) {
  const before = g.reboot!
  g.reboot = before + DT
  const at = (moment: number) => before < moment && g.reboot! >= moment
  if (at(0.3)) g.sounds.push('secret')
  if (at(1.5)) { g.sounds.push('boom'); g.shake = 0.4 }
  if (at(2.6)) g.sounds.push('item')
  if (g.reboot! < 4.2) return
  g.reboot = undefined
  g.save.flags.push('rebooted')
  say(g, [{ key: 'ending.2' }, { key: 'ending.3' }, { key: 'ending.4' }], undefined, last => { last.phase = 'won' })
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
  if (g.pointer) return stepPointer(g)
  if (g.knock.t > 0) {
    g.knock.t -= DT
    moveHero(g, g.knock.x * DT, g.knock.y * DT)
  } else if (g.swing > 0) {
    g.swing -= DT
    bladeHits(g)
  } else {
    let dx = input.dx
    let dy = input.dy
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2 }
    if (dx || dy) {
      if (dy && !(dx && (s.dir === 'left' || s.dir === 'right'))) s.dir = dy > 0 ? 'down' : 'up'
      if (dx && !(dy && (s.dir === 'up' || s.dir === 'down'))) s.dir = dx > 0 ? 'right' : 'left'
      if (!dy) s.dir = dx > 0 ? 'right' : 'left'
      if (!dx) s.dir = dy > 0 ? 'down' : 'up'
      g.walk += DT
      const before = { x: s.x, y: s.y }
      moveHero(g, dx * HERO_SPEED * DT, dy * HERO_SPEED * DT)
      const stuck = before.x === s.x && before.y === s.y
      if (stuck && (!dx || !dy)) bump(g)
      else g.push = 0
    } else g.push = 0
    if (input.attack) {
      if (!interact(g) && s.items.includes('blade')) {
        g.swing = SWING
        g.swingHits = new Set()
        g.sounds.push('swing')
        // At full strength the blade sends a beam ahead.
        if (s.hp >= s.maxHp && !g.shots.some(shot => shot.kind === 'beam')) {
          const v = VEC[s.dir]
          g.shots.push({ x: s.x + v.x * 12, y: s.y - 2 + v.y * 12, vx: v.x * 220, vy: v.y * 220, kind: 'beam', life: 1.1, mine: true })
          g.sounds.push('shot')
        }
        bladeHits(g)
      }
    } else if (input.item) useItem(g)
    if (input.next) {
      const owned = s.items.filter(item => item !== 'blade')
      if (owned.length) s.selected = owned[(owned.indexOf(s.selected as never) + 1) % owned.length] ?? null
    }
  }
  afterMove(g)
}

/** Moves Echo, sliding round corners that it only just catches, as through a doorway. */
function moveHero(g: Game, dx: number, dy: number) {
  const s = g.save
  const boss = bossAlive(g)
  for (const [ax, ay] of [[dx, 0], [0, dy]] as const) {
    if (!ax && !ay) continue
    let nx = s.x + ax
    let ny = s.y + ay
    if (boss) {
      nx = Math.max(g.room.cx * VIEW_W + TILE + HERO_HALF, Math.min((g.room.cx + 1) * VIEW_W - TILE - HERO_HALF, nx))
      ny = Math.max(g.room.cy * VIEW_H + TILE + HERO_HALF, Math.min((g.room.cy + 1) * VIEW_H - TILE - HERO_HALF, ny))
    }
    if (!blocked(g, nx, ny, HERO_HALF, 'hero')) {
      s.x = nx
      s.y = ny
      continue
    }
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

/** Walking against something: a locked door opens with a key, the seal with three chips, a block moves after a moment's push. */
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
  if (char === 'K') {
    g.push += DT
    if (g.push < 0.2) return
    g.push = 0
    if (s.chips.length < 3) return say(g, [{ key: 'seal.locked', values: { chips: s.chips.length } }])
    openCluster(g, front, '.')
    g.shake = 0.4
    g.sounds.push('secret')
    return say(g, [{ key: 'seal.open' }])
  }
  const block = g.blocks.find(b => b.col === front.col && b.row === front.row && !b.slide)
  if (block) {
    g.push += DT
    if (g.push > 0.3) {
      g.push = 0
      const v = VEC[s.dir]
      const to = { col: block.col + v.x, row: block.row + v.y }
      const there = tileAt(g, to.col, to.row)
      if (inRoom(g, to.col, to.row) && '.,X'.includes(there) && !g.blocks.some(b => b.col === to.col && b.row === to.row) && !g.foes.some(f => Math.floor(f.x / TILE) === to.col && Math.floor(f.y / TILE) === to.row)) {
        Object.assign(block, { col: to.col, row: to.row, dx: v.x, dy: v.y, slide: 1 })
        g.sounds.push('push')
      }
    }
  }
}

function openCluster(g: Game, at: Spot, to: string) {
  for (const s of cluster(g, at.col, at.row)) {
    setTile(g, s.col, s.row, to)
    g.effects.push({ ...center(s), kind: 'sparkle', t: 0 })
  }
  g.dirty = true
}

/** The blade's button aimed at a cache, a person or a terminal does that instead of a swing. */
function interact(g: Game): boolean {
  const s = g.save
  const front = frontTile(g, 10)
  const char = tileAt(g, front.col, front.row)
  if (char === 'C') {
    openChest(g, front)
    return true
  }
  if (char === 'S' && s.area === 'over') {
    say(g, [{ key: `signs.${AREAS.over.signs[key(front)] ?? 'plaza'}` }])
    return true
  }
  const v = VEC[s.dir]
  for (const npc of npcsHere(g)) {
    const at = center(npc.at)
    if (Math.abs(at.x - (s.x + v.x * 12)) < 12 && Math.abs(at.y - (s.y + v.y * 12)) < 12) {
      talkTo(g, npc.id)
      return true
    }
  }
  return false
}

function openChest(g: Game, at: Spot) {
  const treasure = AREAS[g.save.area].chests[key(at)] ?? 'bits'
  setTile(g, at.col, at.row, 'O')
  give(g, treasure)
}

function give(g: Game, treasure: Treasure) {
  const s = g.save
  const area = s.area
  switch (treasure) {
    case 'key': s.keys[area] = (s.keys[area] ?? 0) + 1; g.sounds.push('key'); break
    case 'heart': s.maxHp += 2; s.hp = s.maxHp; g.sounds.push('item'); break
    case 'bits': s.bits += 50; g.sounds.push('coin'); break
    default:
      if (!s.items.includes(treasure)) s.items.push(treasure)
      if (treasure !== 'blade') s.selected = treasure
      if (treasure === 'bombs') s.bombs = Math.max(s.bombs, 10)
      g.sounds.push('item')
  }
  g.dirty = true
  g.holding = treasure
  say(g, [{ key: `items.${treasure}` }])
}

// ── The blade and the tools found below ─────────────────────────────────────

/** The blade's angle now: it sweeps a half circle, from one side of Echo over the front to the other. */
export function bladeAngle(g: Game) {
  const v = VEC[g.save.dir]
  const progress = 1 - Math.max(0, g.swing) / SWING
  return Math.atan2(v.y, v.x) - Math.PI / 2 + Math.PI * Math.min(1, progress * 1.25)
}

/** Points along the blade, from the hilt to the tip. */
export function bladePoints(g: Game) {
  const s = g.save
  const a = bladeAngle(g)
  return [7, 12, 17, 21].map(r => ({ x: s.x + Math.cos(a) * r, y: s.y - 2 + Math.sin(a) * r }))
}

function shred(g: Game, col: number, row: number) {
  setTile(g, col, row, '.', false)
  g.effects.push({ ...center({ col, row }), kind: 'shred', t: 0 })
  maybeDrop(g, col * TILE + 8, row * TILE + 8, 0.6)
}

function bladeHits(g: Game) {
  const points = bladePoints(g)
  for (const p of points) {
    const col = Math.floor(p.x / TILE)
    const row = Math.floor(p.y / TILE)
    if (tileAt(g, col, row) === 'b') shred(g, col, row)
  }
  const touches = (x: number, y: number, half: number) => points.some(p => Math.abs(p.x - x) < half + 3 && Math.abs(p.y - y) < half + 3)
  for (const foe of g.foes) {
    if (foe.hp <= 0 || g.swingHits.has(foe.id) || !touches(foe.x, foe.y - foe.air, foeHalf(foe.kind))) continue
    g.swingHits.add(foe.id)
    const hp = foe.hp
    bladeOn(g, foe)
    g.effects.push({ x: foe.x, y: foe.y - foe.air, kind: 'hit', t: 0 })
    g.freeze = foe.hp < hp ? (isBoss(foe.kind) ? 6 : 4) : 2
  }
}

/** Whether a foe can be hurt now: hidden ones and shielded ones cannot. */
export function guarded(foe: Foe): boolean {
  if ((foe.kind === 'glitch' || foe.kind === 'rootkit') && (foe.mode === 'hidden' || foe.mode === 'appear')) return true
  if (foe.kind === 'null' && foe.mode === 'shield') return true
  if (foe.kind === 'overflow' && foe.air > 6) return true
  return false
}

function bladeOn(g: Game, foe: Foe) {
  const v = VEC[g.save.dir]
  if (guarded(foe)) {
    if (foe.mode === 'hidden') return
    g.effects.push({ x: foe.x, y: foe.y, kind: 'clink', t: 0 })
    g.sounds.push('hit')
    g.knock = { x: -v.x * 140, y: -v.y * 140, t: 0.12 }
    return
  }
  damageFoe(g, foe, 1, v.x, v.y)
}

function knockFoe(foe: Foe, x: number, y: number, speed: number) {
  if (isBoss(foe.kind) || foe.kind === 'watcher') return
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
  if (foe.kind === 'virus') {
    // A virus copies itself as it goes.
    addFoe(g, 'mite', foe.x - 6, foe.y)
    addFoe(g, 'mite', foe.x + 6, foe.y)
    return
  }
  maybeDrop(g, foe.x, foe.y, 1)
}

function maybeDrop(g: Game, x: number, y: number, odds: number) {
  if (g.random() > RULES[g.level].drop * odds) return
  const roll = g.random()
  const s = g.save
  const kind: DropKind = s.items.includes('bombs') && s.bombs < 4 && roll < 0.25 ? 'bombs' : roll < 0.45 ? 'heart' : roll < 0.9 ? 'bit' : 'bits5'
  g.drops.push({ x, y, kind, life: 8, t: 0 })
}

function bossDown(g: Game, foe: Foe) {
  g.save.beaten.push(foe.kind as BossKind)
  g.foes = g.foes.filter(other => other === foe)
  g.shots = []
  g.shake = 0.6
  g.sounds.push('boom')
  g.dirty = true
  if (foe.kind === 'null') {
    g.ending = 2
    return
  }
  const map = AREAS[g.save.area]
  const middle = { x: (g.room.cx + 0.5) * VIEW_W, y: (g.room.cy + 0.5) * VIEW_H }
  g.drops.push({ x: middle.x - 24, y: middle.y, kind: 'container', life: Infinity, t: 0 })
  if (map.chip) g.drops.push({ x: middle.x + 24, y: middle.y, kind: 'chip', life: Infinity, t: 0 })
}

function useItem(g: Game) {
  const s = g.save
  if (!s.selected || g.itemCool > 0) return
  const v = VEC[s.dir]
  if (s.selected === 'ping') {
    if (g.ping) return
    g.ping = { x: s.x + v.x * 6, y: s.y - 2 + v.y * 6, vx: v.x * PING_SPEED, vy: v.y * PING_SPEED, out: 0, back: false }
    g.sounds.push('hook')
  } else if (s.selected === 'bombs') {
    if (s.bombs <= 0 || g.bombsOut.length >= 2) return
    s.bombs--
    g.bombsOut.push({ x: s.x + v.x * 12, y: s.y + v.y * 12, fuse: 1.3 })
    g.itemCool = 0.3
  } else if (s.selected === 'pointer') {
    g.pointer = { x: s.x, y: s.y, dir: s.dir, dist: 0, back: false }
    g.itemCool = 0.3
    g.sounds.push('hook')
  }
}

/** The ping flies out, lights a node, dazes a foe, picks up what it passes, and comes back. */
function stepPing(g: Game) {
  const ping = g.ping
  if (!ping) return
  const s = g.save
  if (ping.back) {
    const dx = s.x - ping.x
    const dy = s.y - 2 - ping.y
    const d = Math.hypot(dx, dy)
    if (d < 8) {
      g.ping = undefined
      return
    }
    ping.x += (dx / d) * PING_SPEED * 1.1 * DT
    ping.y += (dy / d) * PING_SPEED * 1.1 * DT
  } else {
    ping.x += ping.vx * DT
    ping.y += ping.vy * DT
    ping.out += PING_SPEED * DT
    const col = Math.floor(ping.x / TILE)
    const row = Math.floor(ping.y / TILE)
    const char = tileAt(g, col, row)
    if (char === 'N') {
      setTile(g, col, row, 'n')
      g.effects.push({ ...center({ col, row }), kind: 'sparkle', t: 0 })
      g.sounds.push('key')
      ping.back = true
    } else if (ping.out >= PING_RANGE || !inRoom(g, col, row) || (!LOW.has(char) && char !== 'n') || g.blocks.some(b => b.col === col && b.row === row)) {
      if (!LOW.has(char)) g.effects.push({ x: ping.x, y: ping.y, kind: 'clink', t: 0 })
      ping.back = true
    }
    for (const foe of g.foes) {
      if (ping.back || foe.hp <= 0 || Math.abs(foe.x - ping.x) > foeHalf(foe.kind) + 3 || Math.abs(foe.y - foe.air - ping.y) > foeHalf(foe.kind) + 3) continue
      ping.back = true
      if (foe.kind === 'rootkit' && foe.mode !== 'hidden') {
        // A ping drags the rootkit into the open for a moment.
        foe.mode = 'linger'
        foe.t = -1
        g.sounds.push('hit')
      } else if (foe.kind === 'spam' || foe.kind === 'mite') damageFoe(g, foe, 1, Math.sign(ping.vx), Math.sign(ping.vy))
      else if (!isBoss(foe.kind) && !guarded(foe)) {
        foe.stun = 1.8
        g.sounds.push('hit')
      }
    }
  }
  for (const drop of g.drops) {
    if (drop.kind === 'chip' || drop.kind === 'container') continue
    if (Math.abs(drop.x - ping.x) < 8 && Math.abs(drop.y - ping.y) < 8) {
      drop.x = s.x
      drop.y = s.y
    }
  }
}

function stepPointer(g: Game) {
  const ptr = g.pointer!
  const s = g.save
  const v = VEC[ptr.dir]
  if (ptr.pull) {
    const dx = ptr.pull.x - s.x
    const dy = ptr.pull.y - s.y
    const d = Math.hypot(dx, dy)
    const move = PULL_SPEED * DT
    if (d <= move) {
      s.x = ptr.pull.x
      s.y = ptr.pull.y
      g.pointer = undefined
      afterMove(g)
      return
    }
    s.x += (dx / d) * move
    s.y += (dy / d) * move
    return
  }
  if (ptr.back) {
    ptr.dist -= POINTER_SPEED * DT
    if (ptr.dist <= 0) g.pointer = undefined
    else { ptr.x = s.x + v.x * ptr.dist; ptr.y = s.y + v.y * ptr.dist }
    return
  }
  ptr.dist += POINTER_SPEED * DT
  ptr.x = s.x + v.x * ptr.dist
  ptr.y = s.y + v.y * ptr.dist
  const col = Math.floor(ptr.x / TILE)
  const row = Math.floor(ptr.y / TILE)
  const char = tileAt(g, col, row)
  if (char === 'o') {
    ptr.pull = { x: col * TILE + TILE / 2 - v.x * TILE, y: row * TILE + TILE / 2 - v.y * TILE }
    g.sounds.push('hook')
    return
  }
  for (const foe of g.foes) {
    if (foe.hp <= 0 || Math.abs(foe.x - ptr.x) > foeHalf(foe.kind) + 3 || Math.abs(foe.y - foe.air - ptr.y) > foeHalf(foe.kind) + 3) continue
    if (!isBoss(foe.kind) && !guarded(foe)) {
      foe.stun = 1.2
      damageFoe(g, foe, 1, v.x, v.y)
    }
    ptr.back = true
    return
  }
  const solid = SOLID_ALWAYS.has(char) || (char === 'H' && solidTile(g, col, row, 'hero')) || !inRoom(g, col, row)
  if (solid || ptr.dist >= POINTER_RANGE) {
    ptr.back = true
    if (solid) g.effects.push({ x: ptr.x, y: ptr.y, kind: 'clink', t: 0 })
  }
}

/** After Echo moved: voids, live wires, ways down, stairs up, and the edge of the screen. */
function afterMove(g: Game) {
  const s = g.save
  const col = Math.floor(s.x / TILE)
  const row = Math.floor(s.y / TILE)
  const under = tileAt(g, col, row)
  if (under === 'v' && !g.pointer) {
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
    if (s.items.includes('blade')) return goTo(g, warp.area, center(warp.at))
    s.x -= VEC[s.dir].x * 10
    s.y -= VEC[s.dir].y * 10
    s.dir = (({ up: 'down', down: 'up', left: 'right', right: 'left' }) as const)[s.dir]
    say(g, [{ key: 'noBlade' }])
    return
  }
  if (under === 'S' && s.area !== 'over') return goTo(g, 'over', center(AREAS[s.area].exit!))
  const now = roomOf(s.x, s.y)
  if (now.cx !== g.room.cx || now.cy !== g.room.cy) {
    g.from = { ...g.room }
    g.room = now
    g.scroll = 0
    g.phase = 'scroll'
    g.foes = []
    g.shots = []
    g.bombsOut = []
    g.pointer = undefined
    g.ping = undefined
    g.swing = 0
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
    g.pointer = undefined
    g.ping = undefined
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

function moveFoe(g: Game, foe: Foe, dx: number, dy: number): boolean {
  const who: Mover = foe.kind === 'spam' || foe.kind === 'rootkit' || foe.kind === 'null' || foe.kind === 'glitch' ? 'flyer' : 'walker'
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

function shoot(g: Game, foe: Foe, angle: number, speed: number, kind: ShotKind) {
  g.shots.push({ x: foe.x, y: foe.y - foe.air, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, kind, life: 4, mine: false })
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
    const touchable = foe.air < 8 && !((foe.kind === 'glitch' || foe.kind === 'rootkit') && foe.mode === 'hidden')
    const half = foeHalf(foe.kind)
    if (touchable && Math.abs(foe.x - hero.x) < half + HERO_HALF - 1 && Math.abs(foe.y - hero.y) < half + HERO_HALF - 1) hurtHero(g, FOE_STATS[foe.kind].damage, foe.x, foe.y)
  }
  g.foes = g.foes.filter(foe => foe.hp > 0 || isBoss(foe.kind))
}

/** A free place near Echo for something to appear: not in a wall, not too close. */
function placeNear(g: Game, foe: Foe, hero: { x: number; y: number }, from: number, to: number) {
  for (let tries = 0; tries < 12; tries++) {
    const angle = g.random() * Math.PI * 2
    const far = from + g.random() * (to - from)
    const x = hero.x + Math.cos(angle) * far
    const y = hero.y + Math.sin(angle) * far
    const inside = x > g.room.cx * VIEW_W + TILE + 8 && x < (g.room.cx + 1) * VIEW_W - TILE - 8 && y > g.room.cy * VIEW_H + TILE + 8 && y < (g.room.cy + 1) * VIEW_H - TILE - 8
    if (inside && !blocked(g, x, y, foeHalf(foe.kind), 'walker')) {
      foe.x = x
      foe.y = y
      return
    }
  }
}

type Behaviour = (g: Game, foe: Foe, hero: { x: number; y: number }) => void

const BEHAVIOUR: Record<FoeKind, Behaviour> = {
  bug(g, foe, hero) {
    if (foe.mode !== 'aim') {
      const v = VEC[foe.dir]
      if (!moveFoe(g, foe, v.x * 30 * DT, v.y * 30 * DT)) foe.dir = DIRS[Math.floor(g.random() * 4)]!
      if (foe.t > 1.2 + foe.seed) { foe.mode = 'aim'; foe.t = 0; foe.dir = dirOf(hero.x - foe.x, hero.y - foe.y) }
    } else if (foe.t > 0.45) {
      const v = VEC[foe.dir]
      g.shots.push({ x: foe.x + v.x * 6, y: foe.y + v.y * 6, vx: v.x * 105, vy: v.y * 105, kind: 'packet', life: 2.5, mine: false })
      g.sounds.push('shot')
      foe.mode = 'walk'
      foe.t = 0
      foe.seed = g.random()
      foe.dir = DIRS[Math.floor(g.random() * 4)]!
    }
  },
  spam(g, foe, hero) {
    if (foe.t > 0.5) {
      foe.t = 0
      const way = g.random() < 0.4 ? toward(foe, hero) : { x: Math.cos(g.random() * 7), y: Math.sin(g.random() * 7) }
      foe.vx = way.x * 50
      foe.vy = way.y * 50
    }
    if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT)) { foe.vx *= -1; foe.vy *= -1 }
  },
  worm(g, foe, hero) {
    const v = VEC[foe.dir]
    if (foe.mode === 'charge') {
      if (!moveFoe(g, foe, v.x * 100 * DT, v.y * 100 * DT) || foe.t > 0.9) { foe.mode = 'walk'; foe.t = 0 }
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
  watcher(g, foe, hero) {
    // An eye on a stalk: it does not move, it watches, and it fires along its line.
    foe.dir = dirOf(hero.x - foe.x, hero.y - foe.y)
    const aligned = Math.abs(hero.x - foe.x) < 8 || Math.abs(hero.y - foe.y) < 8
    if (foe.mode === 'charge') {
      if (foe.t > 0.35) {
        const v = VEC[foe.dir]
        g.shots.push({ x: foe.x + v.x * 6, y: foe.y + v.y * 6, vx: v.x * 170, vy: v.y * 170, kind: 'laser', life: 2, mine: false })
        g.sounds.push('shot')
        foe.mode = 'idle'
        foe.t = 0
      }
    } else if (aligned && foe.t > 1.4) {
      foe.mode = 'charge'
      foe.t = 0
    }
  },
  virus(g, foe, hero) {
    if (foe.t > 0.4) {
      foe.t = 0
      const way = g.random() < 0.7 ? toward(foe, hero) : { x: Math.cos(g.random() * 7), y: Math.sin(g.random() * 7) }
      foe.vx = way.x * 36
      foe.vy = way.y * 36
    }
    moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
  },
  mite(g, foe, hero) {
    if (foe.t > 0.25) {
      foe.t = 0
      const way = g.random() < 0.6 ? toward(foe, hero) : { x: Math.cos(g.random() * 7), y: Math.sin(g.random() * 7) }
      foe.vx = way.x * 70
      foe.vy = way.y * 70
    }
    moveFoe(g, foe, foe.vx * DT, foe.vy * DT)
  },
  glitch(g, foe, hero) {
    // Gone, then here beside Echo, a shot, and gone again.
    if (foe.mode === 'hidden' && foe.t > 1.2 + foe.seed) {
      placeNear(g, foe, hero, 40, 70)
      foe.mode = 'appear'
      foe.t = 0
    } else if (foe.mode === 'appear' && foe.t > 0.35) {
      foe.mode = 'shown'
      foe.t = 0
    } else if (foe.mode === 'shown') {
      if (foe.t > 0.5 && foe.t - DT <= 0.5) {
        const aim = toward(foe, hero)
        shoot(g, foe, Math.atan2(aim.y, aim.x), 95, 'orb')
        g.sounds.push('shot')
      }
      if (foe.t > 1.5) { foe.mode = 'hidden'; foe.t = 0; foe.seed = g.random() }
    }
  },
  overflow(g, foe, hero) {
    if (!foe.split && foe.hp <= foe.max / 2) {
      foe.split = true
      addFoe(g, 'mite', foe.x - 20, foe.y)
      addFoe(g, 'mite', foe.x + 20, foe.y)
      addFoe(g, 'mite', foe.x, foe.y + 20)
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
        if (angry) for (let i = 0; i < 4; i++) shoot(g, foe, i * Math.PI / 2 + Math.PI / 4, 80, 'packet')
      }
    }
  },
  crawler(g, foe, hero) {
    const angry = foe.hp <= foe.max / 2
    if (foe.mode === 'stun') {
      if (foe.t > 1.2) { foe.mode = 'idle'; foe.t = 0 }
      return
    }
    if (foe.mode === 'dash') {
      if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT) || foe.t > 1) {
        foe.mode = 'stun'
        foe.t = 0
        g.shake = 0.25
        g.sounds.push('boom')
      }
      return
    }
    if (foe.mode === 'spit') {
      if (foe.t > 0.4) {
        const aim = toward(foe, hero)
        const base = Math.atan2(aim.y, aim.x)
        for (const spread of angry ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.35, 0, 0.35]) shoot(g, foe, base + spread, 90, 'web')
        g.sounds.push('shot')
        foe.mode = 'dashwait'
        foe.t = 0
      }
      return
    }
    if (foe.mode === 'dashwait') {
      if (foe.t > 0.6) {
        const aim = toward(foe, hero)
        foe.vx = aim.x * (angry ? 170 : 140)
        foe.vy = aim.y * (angry ? 170 : 140)
        foe.mode = 'dash'
        foe.t = 0
      }
      return
    }
    // Scuttles about sideways, then spits.
    if (foe.t > 0.5 + foe.seed * 0.6 || (!foe.vx && !foe.vy)) {
      foe.seed = g.random()
      const angle = g.random() * Math.PI * 2
      foe.vx = Math.cos(angle) * 60
      foe.vy = Math.sin(angle) * 60
      if (foe.t > 2.2) { foe.mode = 'spit'; foe.t = 0; return }
    }
    if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT)) { foe.vx *= -1; foe.vy *= -1 }
  },
  rootkit(g, foe, hero) {
    const angry = foe.hp <= foe.max / 2
    if (angry && !foe.split) {
      foe.split = true
      addFoe(g, 'glitch', foe.x - 40, foe.y + 20)
      addFoe(g, 'glitch', foe.x + 40, foe.y + 20)
    }
    if (foe.mode === 'hidden' && foe.t > 1) {
      placeNear(g, foe, hero, 50, 80)
      foe.mode = 'appear'
      foe.t = 0
    } else if (foe.mode === 'appear' && foe.t > 0.4) {
      foe.mode = 'cast'
      foe.t = 0
    } else if (foe.mode === 'cast' && foe.t > 0.5) {
      const aim = toward(foe, hero)
      const base = Math.atan2(aim.y, aim.x)
      for (const spread of angry ? [-0.4, -0.2, 0, 0.2, 0.4] : [-0.3, 0, 0.3]) shoot(g, foe, base + spread, angry ? 100 : 85, 'orb')
      g.sounds.push('fire')
      foe.mode = 'linger'
      foe.t = 0
    } else if (foe.mode === 'linger' && foe.t > (angry ? 0.9 : 1.3)) {
      foe.mode = 'hidden'
      foe.t = 0
    }
  },
  null(g, foe, hero) {
    const angry = foe.hp <= foe.max / 2
    if (angry && !foe.split) {
      foe.split = true
      addFoe(g, 'virus', foe.x - 40, foe.y + 20)
      addFoe(g, 'virus', foe.x + 40, foe.y + 20)
    }
    const middle = { x: (g.room.cx + 0.5) * VIEW_W, y: (g.room.cy + 0.5) * VIEW_H }
    if (foe.mode === 'shield') {
      // Behind its shield it rings the room with fire, twice, then drops it and dives.
      const rings = [0.5, 1.2]
      for (const at of rings) {
        if (foe.t >= at && foe.t - DT < at) {
          const count = angry ? 12 : 8
          for (let i = 0; i < count; i++) shoot(g, foe, (i / count) * Math.PI * 2 + (at === 0.5 ? 0 : Math.PI / count), 80, 'orb')
          g.sounds.push('fire')
        }
      }
      if (foe.t > 1.8) {
        const aim = toward(foe, hero)
        foe.vx = aim.x * (angry ? 150 : 120)
        foe.vy = aim.y * (angry ? 150 : 120)
        foe.mode = 'dive'
        foe.t = 0
      }
      return
    }
    if (foe.mode === 'dive') {
      if (!moveFoe(g, foe, foe.vx * DT, foe.vy * DT) || foe.t > 0.9) { foe.mode = 'idle'; foe.t = 0 }
      return
    }
    const angle = foe.t * 1.1 + foe.seed * 6
    const goal = { x: middle.x + Math.cos(angle) * 60, y: middle.y - 10 + Math.sin(angle * 2) * 24 }
    const way = toward(foe, goal)
    moveFoe(g, foe, way.x * Math.min(way.d * 3, 70) * DT, way.y * Math.min(way.d * 3, 70) * DT)
    if (foe.t > (angry ? 2.2 : 3)) { foe.mode = 'shield'; foe.t = 0 }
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
    if (shot.mine) {
      if (char === 'b') shred(g, col, row)
      for (const foe of g.foes) {
        if (foe.hp <= 0 || Math.abs(foe.x - shot.x) > foeHalf(foe.kind) + 3 || Math.abs(foe.y - foe.air - shot.y) > foeHalf(foe.kind) + 3) continue
        if (foe.mode === 'hidden') continue
        shot.life = 0
        if (guarded(foe)) { g.effects.push({ x: shot.x, y: shot.y, kind: 'clink', t: 0 }); break }
        damageFoe(g, foe, 1, Math.sign(shot.vx), Math.sign(shot.vy))
        break
      }
      if (shot.life <= 0) continue
    } else if (Math.abs(shot.x - s.x) < HERO_HALF + 3 && Math.abs(shot.y - (s.y - 2)) < HERO_HALF + 3) {
      // A blade swung at a packet or a web knocks it out of the air; orbs and lasers get through.
      if (g.swing > 0 && (shot.kind === 'packet' || shot.kind === 'web')) {
        g.effects.push({ x: shot.x, y: shot.y, kind: 'clink', t: 0 })
        g.sounds.push('hit')
      } else hurtHero(g, shot.kind === 'orb' || shot.kind === 'laser' ? 2 : 1, shot.x - shot.vx, shot.y - shot.vy)
      shot.life = 0
      continue
    }
    if (!LOW.has(char) && char !== 'n' && char !== 'b') shot.life = Math.min(shot.life, 0)
    if (!inRoom(g, col, row)) shot.life = 0
    if (shot.life <= 0 && shot.kind !== 'beam') g.effects.push({ x: shot.x, y: shot.y, kind: 'clink', t: 0 })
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
    for (const foe of g.foes) {
      if (foe.hp <= 0 || foe.mode === 'hidden' || Math.hypot(foe.x - bomb.x, foe.y - bomb.y) > 28 + foeHalf(foe.kind)) continue
      if (guarded(foe)) continue
      damageFoe(g, foe, 2, Math.sign(foe.x - bomb.x), Math.sign(foe.y - bomb.y))
    }
    const col0 = Math.floor(bomb.x / TILE)
    const row0 = Math.floor(bomb.y / TILE)
    for (let row = row0 - 1; row <= row0 + 1; row++) {
      for (let col = col0 - 1; col <= col0 + 1; col++) {
        const char = tileAt(g, col, row)
        if (char === 'c') { openCluster(g, { col, row }, 'D'); g.sounds.push('secret') }
        if (char === 'R') { setTile(g, col, row, '.'); g.effects.push({ ...center({ col, row }), kind: 'shred', t: 0 }); g.sounds.push('secret'); g.dirty = true }
        if (char === 'b') shred(g, col, row)
      }
    }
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
    switch (drop.kind) {
      case 'heart': s.hp = Math.min(s.maxHp, s.hp + 2); g.sounds.push('heart'); break
      case 'bit': s.bits = Math.min(999, s.bits + 1); g.sounds.push('coin'); break
      case 'bits5': s.bits = Math.min(999, s.bits + 5); g.sounds.push('coin'); break
      case 'bombs': s.bombs = Math.min(20, s.bombs + 4); g.sounds.push('coin'); break
      case 'container':
        s.maxHp += 2
        s.hp = s.maxHp
        s.flags.push(`container:${s.area}`)
        g.holding = 'heart'
        g.sounds.push('item')
        g.dirty = true
        say(g, [{ key: 'items.heart' }])
        break
      case 'chip': {
        const chip = AREAS[s.area].chip!
        if (!s.chips.includes(chip)) s.chips.push(chip)
        s.hp = s.maxHp
        g.holding = 'chip'
        g.sounds.push('item')
        g.dirty = true
        // The chip carries Echo back up to the Grid, as the sector shuts down behind it.
        say(g, [{ key: `chips.${chip}` }, { key: s.chips.length >= 3 ? 'chips.all' : 'chips.more', values: { left: 3 - s.chips.length } }], undefined, game => goTo(game, 'over', center(AREAS[game.save.area].exit!)))
        break
      }
    }
  }
  g.drops = g.drops.filter(drop => drop.life > 0)
}

function stepBlocks(g: Game) {
  for (const block of g.blocks) {
    if (block.slide > 0) block.slide = Math.max(0, block.slide - DT / 0.25)
  }
}

/** Whether every chip is home: the seal glows then. */
export const allChips = (g: Game) => CHIPS.every(chip => g.save.chips.includes(chip))
export { KERNEL_SEAL }
