import type { Level } from '../registry'
import { moveBody, TILE, touchingWall, type Body } from '../retro/platform'
import type { SoundName } from '../retro/sound'
import { buildMap, roomAt, ROOMS, SCREEN_COLS, SCREEN_ROWS, type BossKind, type Room, type Upgrade } from './world'

/**
 * Signal Deep's rules: the probe K-7 running, jumping and shooting through a station lost under
 * the ice; what it finds lets it go further. Nothing here is drawn.
 */
export const VIEW_W = SCREEN_COLS * TILE
export const VIEW_H = SCREEN_ROWS * TILE
const DT = 1 / 60
const GRAVITY = 980
const JUMP = 335
const RUN = 100
const DASH = 270
const MAX_FALL = 420

/** [up]/[down] held aim; [use] is up just pressed (a save station, a terminal); [confirm] closes a message. */
export type Controls = { x: number; up: boolean; down: boolean; use: boolean; jump: boolean; jumpHeld: boolean; fire: boolean; toggle: boolean; dash: boolean; confirm: boolean }

export type FoeKind = 'crawler' | 'drone' | 'sentry' | 'hopper' | 'pod' | 'armored' | BossKind
const DIGITS: Record<string, FoeKind> = { 1: 'crawler', 2: 'drone', 3: 'sentry', 4: 'hopper', 5: 'pod', 6: 'armored' }
const STATS: Record<FoeKind, { hp: number; hit: number; hw: number; h: number }> = {
  crawler: { hp: 2, hit: 10, hw: 7, h: 12 },
  drone: { hp: 2, hit: 12, hw: 7, h: 12 },
  sentry: { hp: 3, hit: 10, hw: 7, h: 14 },
  hopper: { hp: 3, hit: 15, hw: 7, h: 14 },
  pod: { hp: 4, hit: 8, hw: 8, h: 16 },
  armored: { hp: 4, hit: 15, hw: 8, h: 12 },
  warden: { hp: 26, hit: 20, hw: 22, h: 34 },
  wyrm: { hp: 30, hit: 20, hw: 9, h: 18 },
  heart: { hp: 40, hit: 20, hw: 22, h: 60 },
}
export const isBoss = (kind: FoeKind): kind is BossKind => kind === 'warden' || kind === 'wyrm' || kind === 'heart'
export const foeStats = (kind: FoeKind) => STATS[kind]

export type Foe = Body & { id: number; kind: FoeKind; hp: number; max: number; t: number; mode: string; dir: number; hurt: number; seed: number; trail?: { x: number; y: number }[]; homeX: number; homeY: number }
export type Shot = { x: number; y: number; vx: number; vy: number; kind: 'beam' | 'rocket' | 'bolt' | 'spore' | 'shard'; life: number; mine: boolean }
export type Drop = { x: number; y: number; kind: 'energy' | 'rocket' | Upgrade; life: number }
export type Effect = { x: number; y: number; kind: 'spark' | 'boom' | 'dust'; t: number }

export type Save = {
  v: 1
  x: number
  y: number
  energy: number
  maxEnergy: number
  rockets: number
  maxRockets: number
  items: Upgrade[]
  /** Pickups taken, by their tile. */
  taken: string[]
  bosses: BossKind[]
  logs: string[]
  explored: string[]
  time: number
  deaths: number
  /** Seconds left to reach the ship, once the reactor is going up. */
  escape?: number
}

export type Message = { key: string; values?: Record<string, string | number>; log?: boolean }

export type Game = {
  save: Save
  /** The state to go back to on falling: the last save station, or the start of the escape. */
  checkpoint: Save
  level: Level
  map: string[][]
  version: number
  room: Room
  cam: { x: number; y: number }
  body: Body
  facing: 1 | -1
  aim: 'side' | 'up' | 'down'
  armed: boolean
  jumps: number
  lock: number
  dash: number
  dashCool: number
  airDash: boolean
  hurt: number
  cool: number
  run: number
  foes: Foe[]
  shots: Shot[]
  drops: Drop[]
  effects: Effect[]
  message?: Message
  phase: 'play' | 'message' | 'dead' | 'won'
  dead: number
  sounds: SoundName[]
  dirty: boolean
  shake: number
  nextId: number
  random: () => number
  banner?: { key: string; t: number }
  ending: number
}

export const RULES: Record<Level, { hurt: number; escape: number; drop: number }> = {
  easy: { hurt: 0.5, escape: 210, drop: 0.6 },
  medium: { hurt: 1, escape: 150, drop: 0.4 },
  hard: { hurt: 1.5, escape: 110, drop: 0.25 },
}

const START = ROOMS[0]!

export function newSave(): Save {
  return {
    v: 1, x: (START.x * SCREEN_COLS + 6) * TILE, y: (START.y * SCREEN_ROWS + 5) * TILE, energy: 99, maxEnergy: 99, rockets: 0, maxRockets: 0,
    items: [], taken: [], bosses: [], logs: [], explored: [], time: 0, deaths: 0,
  }
}

export function newGame(level: Level, kept?: Save, seed = 1): Game {
  const save = kept && kept.v === 1 ? structuredClone(kept) : newSave()
  const g = {
    save, checkpoint: structuredClone(save), level, map: buildMap(), version: 0, room: START, cam: { x: 0, y: 0 },
    body: { x: save.x, y: save.y, hw: 5, h: 22, vx: 0, vy: 0, ground: false, wall: 0, ceiling: false } as Body,
    facing: 1 as 1 | -1, aim: 'side' as const, armed: false, jumps: 0, lock: 0, dash: 0, dashCool: 0, airDash: true, hurt: 0, cool: 0, run: 0,
    foes: [], shots: [], drops: [], effects: [], phase: 'play' as const, dead: 0, sounds: [], dirty: false, shake: 0, nextId: 1, random: stream(seed), ending: 0,
  } satisfies Partial<Game> as unknown as Game
  prepareMap(g)
  enterRoom(g, roomAt(Math.floor(save.x / TILE), Math.floor((save.y - 8) / TILE)) ?? START)
  snapCamera(g)
  if (!kept) show(g, { key: 'intro' })
  return g
}

export const snapshot = (g: Game): Save => {
  g.save.x = g.body.x
  g.save.y = g.body.y
  return structuredClone(g.save)
}

function stream(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

function show(g: Game, message: Message) {
  g.message = message
  g.phase = 'message'
}

// ── Tiles ───────────────────────────────────────────────────────────────────

export const tileAt = (g: Game, col: number, row: number) => g.map[row]?.[col] ?? '#'
const inRoom = (room: Room, col: number, row: number) => col >= room.x * SCREEN_COLS && col < (room.x + room.w) * SCREEN_COLS && row >= room.y * SCREEN_ROWS && row < (room.y + room.h) * SCREEN_ROWS
const bossAlive = (g: Game) => g.foes.some(foe => isBoss(foe.kind) && foe.hp > 0)

/** Whether the tile stops the probe: rock, metal, crystal, shut hatches, and opened hatches while a master holds the room shut. */
export function solid(g: Game, col: number, row: number): boolean {
  const char = tileAt(g, col, row)
  if (char === '_') return bossAlive(g) && inRoom(g.room, col, row)
  return '#=DRxz^'.includes(char)
}
const ledge = (g: Game, col: number, row: number) => tileAt(g, col, row) === '-'

function setTiles(g: Game, spots: { col: number; row: number }[], char: string) {
  for (const s of spots) g.map[s.row]![s.col] = char
  g.version++
}

function cluster(g: Game, col: number, row: number) {
  const char = tileAt(g, col, row)
  const out: { col: number; row: number }[] = []
  const seen = new Set<string>()
  const queue = [{ col, row }]
  while (queue.length) {
    const s = queue.pop()!
    const k = `${s.col},${s.row}`
    if (seen.has(k) || tileAt(g, s.col, s.row) !== char) continue
    seen.add(k)
    out.push(s)
    queue.push({ col: s.col + 1, row: s.row }, { col: s.col - 1, row: s.row }, { col: s.col, row: s.row + 1 }, { col: s.col, row: s.row - 1 })
  }
  return out
}

// ── Rooms and the camera ────────────────────────────────────────────────────

function enterRoom(g: Game, room: Room) {
  g.room = room
  g.foes = []
  g.shots = g.shots.filter(shot => shot.mine)
  g.drops = []
  room.tiles.forEach((line, r) => [...line].forEach((char, c) => {
    const col = room.x * SCREEN_COLS + c
    const row = room.y * SCREEN_ROWS + r
    if (char in DIGITS) addFoe(g, DIGITS[char]!, col * TILE + 8, row * TILE + 16)
    if (char === 'Y' && room.boss && !g.save.bosses.includes(room.boss)) addFoe(g, room.boss, col * TILE + 8, row * TILE + 16)
    if (char === 'Y' && room.boss && g.save.bosses.includes(room.boss) && room.upgrade && !g.save.items.includes(room.upgrade)) {
      g.drops.push({ x: col * TILE + 8, y: row * TILE + 8, kind: room.upgrade, life: Infinity })
    }
  }))
  const boss = g.foes.find(foe => isBoss(foe.kind))
  if (boss) {
    g.banner = { key: `bosses.${boss.kind}`, t: 2.5 }
    g.sounds.push('boss')
  }
}

function addFoe(g: Game, kind: FoeKind, x: number, y: number) {
  const s = STATS[kind]
  const foe: Foe = { id: g.nextId++, kind, x, y, hw: s.hw, h: s.h, vx: 0, vy: 0, ground: false, wall: 0, ceiling: false, hp: s.hp, max: s.hp, t: g.random(), mode: 'idle', dir: g.random() < 0.5 ? -1 : 1, hurt: 0, seed: g.random(), homeX: x, homeY: y }
  if (kind === 'heart') { foe.x = (g.room.x + g.room.w) * VIEW_W - 44; foe.y = g.room.y * VIEW_H + 150; foe.homeX = foe.x; foe.homeY = foe.y }
  if (kind === 'wyrm') { foe.mode = 'hide'; foe.trail = [] }
  if (kind === 'drone' || kind === 'pod' || kind === 'sentry') foe.y -= 4
  g.foes.push(foe)
}

function roomBounds(room: Room) {
  return { left: room.x * VIEW_W, top: room.y * VIEW_H, right: (room.x + room.w) * VIEW_W, bottom: (room.y + room.h) * VIEW_H }
}

function cameraGoal(g: Game) {
  const b = roomBounds(g.room)
  return {
    x: Math.max(b.left, Math.min(b.right - VIEW_W, g.body.x - VIEW_W / 2 + g.facing * 16)),
    y: Math.max(b.top, Math.min(b.bottom - VIEW_H, g.body.y - VIEW_H * 0.58)),
  }
}
function snapCamera(g: Game) {
  g.cam = cameraGoal(g)
}

// ── A step ──────────────────────────────────────────────────────────────────

export function step(g: Game, input: Controls) {
  for (const e of g.effects) e.t += DT
  g.effects = g.effects.filter(e => e.t < 0.45)
  if (g.banner && (g.banner.t -= DT) <= 0) g.banner = undefined
  if (g.shake > 0) g.shake -= DT
  if (g.phase === 'message') {
    if (input.confirm) {
      g.sounds.push('talk')
      g.message = undefined
      g.phase = g.ending > 0 ? 'won' : 'play'
    }
    return
  }
  if (g.phase === 'won') return
  if (g.phase === 'dead') {
    g.dead += DT
    if (g.dead > 1.8) respawn(g)
    return
  }
  g.save.time += DT
  if (g.save.escape !== undefined) {
    g.save.escape -= DT
    if (Math.floor(g.save.escape * 2) !== Math.floor((g.save.escape + DT) * 2)) {
      g.sounds.push('alarm')
      g.shake = 0.15
      g.effects.push({ x: g.cam.x + g.random() * VIEW_W, y: g.cam.y + g.random() * VIEW_H, kind: 'boom', t: 0 })
    }
    if (g.save.escape <= 0) {
      g.save.escape = 0
      die(g)
      return
    }
  }
  stepProbe(g, input)
  if (g.phase !== 'play') return
  stepFoes(g)
  stepShots(g)
  stepDrops(g)
  // A new room once the middle of the probe is in it.
  const col = Math.floor(g.body.x / TILE)
  const row = Math.floor((g.body.y - 11) / TILE)
  const here = roomAt(col, row)
  if (here && here !== g.room) enterRoom(g, here)
  const explored = `${Math.floor(col / SCREEN_COLS)},${Math.floor(row / SCREEN_ROWS)}`
  if (!g.save.explored.includes(explored)) g.save.explored.push(explored)
  const goal = cameraGoal(g)
  g.cam.x += (goal.x - g.cam.x) * 0.25
  g.cam.y += (goal.y - g.cam.y) * 0.25
  if (Math.abs(goal.x - g.cam.x) < 0.5) g.cam.x = goal.x
  if (Math.abs(goal.y - g.cam.y) < 0.5) g.cam.y = goal.y
}

function stepProbe(g: Game, input: Controls) {
  const b = g.body
  const s = g.save
  const has = (item: Upgrade) => s.items.includes(item)
  const isSolid = (col: number, row: number) => solid(g, col, row)
  if (g.hurt > 0) g.hurt -= DT
  if (g.cool > 0) g.cool -= DT
  if (g.lock > 0) g.lock -= DT
  if (g.dashCool > 0) g.dashCool -= DT
  if (input.toggle && has('rockets')) { g.armed = !g.armed; g.sounds.push('talk') }
  g.aim = input.up ? 'up' : input.down && !b.ground ? 'down' : 'side'
  if (input.x) g.facing = input.x > 0 ? 1 : -1
  // Running, unless a wall jump has the probe flying off for a moment.
  if (g.dash > 0) {
    g.dash -= DT
    b.vx = g.facing * DASH
    b.vy = 0
    breakCrystal(g)
  } else if (g.lock <= 0) {
    const target = input.x * RUN
    b.vx += (target - b.vx) * (b.ground ? 0.5 : 0.25)
    if (Math.abs(b.vx) < 1) b.vx = 0
  }
  if (b.ground) { g.jumps = 0; g.airDash = true }
  if (input.jump) {
    const wallSide: -1 | 0 | 1 = touchingWall(b, -1, isSolid) ? -1 : touchingWall(b, 1, isSolid) ? 1 : 0
    if (b.ground) {
      b.vy = -JUMP
      g.jumps = 1
      g.sounds.push('jump')
    } else if (has('grip') && wallSide) {
      b.vy = -JUMP * 0.92
      b.vx = -wallSide * 135
      g.facing = (-wallSide) as 1 | -1
      g.lock = 0.13
      g.jumps = 1
      g.sounds.push('jump')
      g.effects.push({ x: b.x + wallSide * 6, y: b.y - 6, kind: 'dust', t: 0 })
    } else if (has('thruster') && g.jumps < 2) {
      b.vy = -JUMP * 0.9
      g.jumps = 2
      g.sounds.push('jump')
      g.effects.push({ x: b.x, y: b.y, kind: 'dust', t: 0 })
    }
  }
  // Let go of jump early for a short hop.
  if (!input.jumpHeld && b.vy < -120 && g.dash <= 0) b.vy = -120
  if (input.dash && has('surge') && g.dashCool <= 0 && (b.ground || g.airDash)) {
    g.dash = 0.24
    g.dashCool = 0.45
    if (!b.ground) g.airDash = false
    g.sounds.push('dash')
  }
  if (g.dash <= 0) b.vy = Math.min(MAX_FALL, b.vy + GRAVITY * DT)
  moveBody(b, DT, isSolid, (col, row) => ledge(g, col, row))
  if (b.ground || Math.abs(b.vx) < 5) g.run = b.ground && Math.abs(b.vx) > 5 ? g.run + DT : 0
  else g.run += DT
  // Spikes underfoot, acid around.
  const feetRow = Math.floor((b.y + 1) / TILE)
  const under = [Math.floor((b.x - 4) / TILE), Math.floor((b.x + 4) / TILE)].map(col => tileAt(g, col, feetRow))
  if (b.ground && under.includes('^')) {
    hurt(g, 18, b.x, b.y + 10)
    b.vy = -260
  }
  if (tileAt(g, Math.floor(b.x / TILE), Math.floor((b.y - 4) / TILE)) === '~') hurt(g, 6, b.x, b.y, false)
  if (input.fire && g.cool <= 0) fire(g)
  // Pressing up at a save station, a terminal or the ship.
  const standing = tileAt(g, Math.floor(b.x / TILE), Math.floor((b.y - 4) / TILE))
  if (input.use && b.ground) {
    if (standing === 'S' && s.escape === undefined) saveHere(g)
    else if (standing === 'T') readLog(g)
  }
  if (s.escape !== undefined && standing === 'H') win(g)
  if (s.escape === undefined && standing === 'H' && input.use && b.ground) show(g, { key: 'notYet' })
  pickUps(g)
}

function breakCrystal(g: Game) {
  const b = g.body
  const col = Math.floor((b.x + g.facing * (b.hw + 3)) / TILE)
  for (let row = Math.floor((b.y - b.h) / TILE); row <= Math.floor((b.y - 1) / TILE); row++) {
    if (tileAt(g, col, row) !== 'z') continue
    for (const s of cluster(g, col, row)) g.effects.push({ x: s.col * TILE + 8, y: s.row * TILE + 8, kind: 'spark', t: 0 })
    setTiles(g, cluster(g, col, row), '.')
    g.sounds.push('kill')
    g.shake = 0.15
  }
}

function fire(g: Game) {
  const b = g.body
  const rocket = g.armed && g.save.rockets > 0
  if (g.armed && g.save.rockets <= 0) g.armed = false
  const speed = rocket ? 280 : 320
  const out = g.aim === 'up' ? { x: 0, y: -1 } : g.aim === 'down' ? { x: 0, y: 1 } : { x: g.facing, y: 0 }
  const from = g.aim === 'up' ? { x: b.x + g.facing * 2, y: b.y - b.h - 2 } : g.aim === 'down' ? { x: b.x, y: b.y + 2 } : { x: b.x + g.facing * 10, y: b.y - 14 }
  g.shots.push({ ...from, vx: out.x * speed, vy: out.y * speed, kind: rocket ? 'rocket' : 'beam', life: rocket ? 1.2 : 0.55, mine: true })
  if (rocket) g.save.rockets--
  g.cool = rocket ? 0.35 : 0.2
  g.sounds.push(rocket ? 'rocket' : 'shot')
}

function saveHere(g: Game) {
  const s = g.save
  s.energy = s.maxEnergy
  s.rockets = s.maxRockets
  const kept = snapshot(g)
  g.checkpoint = kept
  g.dirty = true
  g.sounds.push('save')
  show(g, { key: 'saved' })
}

function readLog(g: Game) {
  const col = Math.floor(g.body.x / TILE)
  const row = Math.floor((g.body.y - 4) / TILE)
  const terminals: string[] = []
  for (const room of ROOMS) room.tiles.forEach((line, r) => [...line].forEach((char, c) => { if (char === 'T') terminals.push(`${room.x * SCREEN_COLS + c},${room.y * SCREEN_ROWS + r}`) }))
  const index = terminals.indexOf(`${col},${row}`)
  const key = `log${index + 1}`
  if (!g.save.logs.includes(key)) g.save.logs.push(key)
  g.sounds.push('talk')
  show(g, { key: `logs.${key}`, log: true })
}

function pickUps(g: Game) {
  const b = g.body
  const s = g.save
  for (let row = Math.floor((b.y - b.h) / TILE); row <= Math.floor((b.y - 1) / TILE); row++) {
    for (let col = Math.floor((b.x - b.hw) / TILE); col <= Math.floor((b.x + b.hw - 1) / TILE); col++) {
      const char = tileAt(g, col, row)
      const k = `${col},${row}`
      if (!'UEP'.includes(char) || s.taken.includes(k)) continue
      s.taken.push(k)
      g.map[row]![col] = '.'
      g.version++
      if (char === 'E') { s.maxEnergy += 50; s.energy = s.maxEnergy; show(g, { key: 'found.tank' }) }
      if (char === 'P') { s.maxRockets += 5; s.rockets += 5; show(g, { key: 'found.pack' }) }
      if (char === 'U') gainUpgrade(g, roomAt(col, row)!.upgrade!)
      g.sounds.push('item')
      g.dirty = true
    }
  }
}

function gainUpgrade(g: Game, upgrade: Upgrade) {
  const s = g.save
  if (!s.items.includes(upgrade)) s.items.push(upgrade)
  if (upgrade === 'rockets') { s.maxRockets += 5; s.rockets = s.maxRockets; g.armed = true }
  s.energy = s.maxEnergy
  show(g, { key: `found.${upgrade}` })
  g.dirty = true
}

export function hurt(g: Game, amount: number, fromX: number, fromY: number, knock = true) {
  if (g.hurt > 0 || g.phase !== 'play') return
  const s = g.save
  s.energy -= Math.max(1, Math.round(amount * RULES[g.level].hurt))
  g.hurt = knock ? 0.9 : 0.25
  g.sounds.push('hurt')
  if (knock) {
    g.body.vx = (g.body.x < fromX ? -1 : 1) * 150
    g.body.vy = -170
    g.lock = 0.18
    g.dash = 0
  }
  void fromY
  if (s.energy <= 0) die(g)
}

function die(g: Game) {
  g.save.energy = 0
  g.phase = 'dead'
  g.dead = 0
  g.sounds.push('fall')
  g.effects.push({ x: g.body.x, y: g.body.y - 10, kind: 'boom', t: 0 })
}

function respawn(g: Game) {
  const deaths = g.save.deaths + 1
  const time = g.save.time
  const explored = g.save.explored
  const logs = g.save.logs
  const back = structuredClone(g.checkpoint)
  g.save = { ...back, deaths, time, explored: [...new Set([...back.explored, ...explored])], logs: [...new Set([...back.logs, ...logs])] }
  if (g.save.escape !== undefined) g.save.escape = RULES[g.level].escape
  g.save.energy = g.save.maxEnergy
  prepareMap(g)
  g.body = { ...g.body, x: g.save.x, y: g.save.y, vx: 0, vy: 0 }
  g.phase = 'play'
  g.hurt = 1
  g.shots = []
  enterRoom(g, roomAt(Math.floor(g.body.x / TILE), Math.floor((g.body.y - 8) / TILE)) ?? START)
  snapCamera(g)
  g.dirty = true
}

/** The station as it is for this save: pickups taken are gone, and after the Heart every way is open. */
function prepareMap(g: Game) {
  g.map = buildMap()
  for (const k of g.save.taken) {
    const [c, r] = k.split(',').map(Number)
    g.map[r!]![c!] = '.'
  }
  if (g.save.escape !== undefined) openAll(g)
  g.version++
}

function openAll(g: Game) {
  for (let row = 0; row < g.map.length; row++) for (let col = 0; col < g.map[row]!.length; col++) if ('DRz'.includes(g.map[row]![col]!)) g.map[row]![col] = g.map[row]![col] === 'z' ? '.' : '_'
}

function win(g: Game) {
  g.ending = 1
  delete g.save.escape
  g.dirty = true
  g.sounds.push('item')
  show(g, { key: 'ending' })
}

// ── Shots ───────────────────────────────────────────────────────────────────

function stepShots(g: Game) {
  const b = g.body
  for (const shot of g.shots) {
    shot.life -= DT
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    if (shot.kind === 'spore') {
      // Spores drift after the probe.
      const dx = b.x - shot.x
      const dy = b.y - 12 - shot.y
      const d = Math.hypot(dx, dy) || 1
      shot.vx += (dx / d) * 60 * DT
      shot.vy += (dy / d) * 60 * DT
    }
    const col = Math.floor(shot.x / TILE)
    const row = Math.floor(shot.y / TILE)
    const char = tileAt(g, col, row)
    if (shot.mine) {
      if (char === 'D' || (char === 'R' && shot.kind === 'rocket') || char === 'x') {
        setTiles(g, cluster(g, col, row), char === 'x' ? '.' : '_')
        g.sounds.push(char === 'x' ? 'kill' : 'door')
        shot.life = 0
      } else if (char === 'R') {
        g.effects.push({ x: shot.x, y: shot.y, kind: 'spark', t: 0 })
        shot.life = 0
      }
      for (const foe of g.foes) {
        if (foe.hp <= 0 || shot.life <= 0) continue
        if (foe.kind === 'wyrm' && foe.trail && foe.mode !== 'hide') {
          // The body takes the shot; only the head can be hurt.
          if (foe.trail.slice(4).some((p, i) => i % 4 === 0 && Math.hypot(p.x - shot.x, p.y - shot.y) < 9)) {
            shot.life = 0
            g.effects.push({ x: shot.x, y: shot.y, kind: 'spark', t: 0 })
            break
          }
        }
        if (Math.abs(foe.x - shot.x) > foe.hw + 2 || shot.y < foe.y - foe.h - 2 || shot.y > foe.y + 2) continue
        shot.life = 0
        hitFoe(g, foe, shot.kind === 'rocket' ? 4 : 1, shot.kind === 'rocket')
        break
      }
    } else if (Math.abs(shot.x - b.x) < b.hw + 2 && shot.y > b.y - b.h && shot.y < b.y) {
      hurt(g, shot.kind === 'spore' ? 8 : 12, shot.x, shot.y)
      shot.life = 0
    }
    if (shot.life > 0 && '#=DRxz^'.includes(char) && !(shot.kind === 'spore')) {
      shot.life = 0
      g.effects.push({ x: shot.x, y: shot.y, kind: shot.kind === 'rocket' ? 'boom' : 'spark', t: 0 })
      if (shot.kind === 'rocket') g.sounds.push('hit')
    }
  }
  g.shots = g.shots.filter(shot => shot.life > 0)
}

function hitFoe(g: Game, foe: Foe, damage: number, rocket: boolean) {
  const shielded =
    (foe.kind === 'armored' && !rocket) ||
    (foe.kind === 'warden' && foe.mode !== 'open') ||
    (foe.kind === 'heart' && foe.mode !== 'open') ||
    (foe.kind === 'wyrm' && foe.mode === 'hide')
  g.effects.push({ x: foe.x, y: foe.y - foe.h / 2, kind: 'spark', t: 0 })
  if (shielded) {
    g.sounds.push('hit')
    return
  }
  foe.hp -= damage
  foe.hurt = 0.12
  g.sounds.push('hit')
  if (foe.hp > 0) return
  g.sounds.push('kill')
  g.effects.push({ x: foe.x, y: foe.y - foe.h / 2, kind: 'boom', t: 0 })
  if (isBoss(foe.kind)) return bossDown(g, foe)
  if (g.random() < RULES[g.level].drop) {
    const s = g.save
    const kind = s.maxRockets && s.rockets < s.maxRockets && g.random() < 0.4 ? 'rocket' : 'energy'
    g.drops.push({ x: foe.x, y: foe.y - 6, kind, life: 7 })
  }
}

function bossDown(g: Game, foe: Foe) {
  const kind = foe.kind as BossKind
  g.save.bosses.push(kind)
  g.shake = 0.8
  g.sounds.push('boom')
  g.shots = g.shots.filter(shot => shot.mine)
  for (let i = 0; i < 6; i++) g.effects.push({ x: foe.x + (g.random() - 0.5) * 50, y: foe.y - foe.h / 2 + (g.random() - 0.5) * 40, kind: 'boom', t: -i * 0.08 })
  g.foes = g.foes.filter(other => other === foe)
  if (kind === 'heart') {
    g.save.escape = RULES[g.level].escape
    openAll(g)
    g.version++
    g.checkpoint = snapshot(g)
    g.dirty = true
    show(g, { key: 'critical', values: { seconds: RULES[g.level].escape } })
    return
  }
  const upgrade = g.room.upgrade
  if (upgrade) g.drops.push({ x: foe.homeX, y: foe.homeY - 10, kind: upgrade, life: Infinity })
  g.dirty = true
}

function stepDrops(g: Game) {
  const b = g.body
  const s = g.save
  for (const drop of g.drops) {
    drop.life -= DT
    if (Math.abs(drop.x - b.x) > 10 || drop.y < b.y - b.h - 6 || drop.y > b.y + 4) continue
    drop.life = 0
    if (drop.kind === 'energy') { s.energy = Math.min(s.maxEnergy, s.energy + 12); g.sounds.push('heart') }
    else if (drop.kind === 'rocket') { s.rockets = Math.min(s.maxRockets, s.rockets + 2); g.sounds.push('coin') }
    else { g.sounds.push('item'); gainUpgrade(g, drop.kind) }
  }
  g.drops = g.drops.filter(drop => drop.life > 0)
}

// ── Foes ────────────────────────────────────────────────────────────────────

function stepFoes(g: Game) {
  const b = g.body
  const isSolid = (col: number, row: number) => solid(g, col, row)
  for (const foe of g.foes) {
    if (foe.hp <= 0) continue
    foe.t += DT
    if (foe.hurt > 0) foe.hurt -= DT
    MOVES[foe.kind](g, foe, isSolid)
    // Touch hurts.
    const touching = Math.abs(foe.x - b.x) < foe.hw + b.hw - 2 && foe.y - foe.h < b.y - 2 && foe.y > b.y - b.h + 2
    if (touching && !(foe.kind === 'wyrm' && foe.mode === 'hide')) hurt(g, STATS[foe.kind].hit, foe.x, foe.y)
    if (foe.kind === 'wyrm' && foe.trail && foe.mode !== 'hide' && foe.trail.some((p, i) => i % 4 === 0 && Math.abs(p.x - b.x) < 10 && p.y > b.y - b.h - 6 && p.y < b.y + 6)) hurt(g, 15, foe.x, foe.y)
  }
  g.foes = g.foes.filter(foe => foe.hp > 0 || isBoss(foe.kind))
}

type Move = (g: Game, foe: Foe, isSolid: (col: number, row: number) => boolean) => void

const MOVES: Record<FoeKind, Move> = {
  crawler: (g, foe, isSolid) => walk(g, foe, isSolid, 32),
  armored: (g, foe, isSolid) => walk(g, foe, isSolid, 24),
  drone(g, foe) {
    const b = g.body
    const dx = b.x - foe.x
    const dy = b.y - 14 - foe.y
    if (foe.mode === 'idle' && Math.abs(dx) < 110 && Math.abs(dy) < 90) foe.mode = 'chase'
    if (foe.mode === 'chase') {
      const d = Math.hypot(dx, dy) || 1
      foe.vx += ((dx / d) * 60 - foe.vx) * 0.04
      foe.vy += ((dy / d) * 60 - foe.vy) * 0.04
    } else {
      foe.vx = Math.cos(foe.t * 1.5 + foe.seed * 6) * 20
      foe.vy = Math.sin(foe.t * 2 + foe.seed * 6) * 15
    }
    flyWithin(g, foe)
  },
  sentry(g, foe) {
    foe.y = foe.homeY + Math.sin(foe.t * 2 + foe.seed * 6) * 4
    if (foe.t > 1.8) {
      foe.t = 0
      const b = g.body
      const dx = b.x - foe.x
      const dy = b.y - 12 - (foe.y - 7)
      const d = Math.hypot(dx, dy) || 1
      if (d < 200) {
        g.shots.push({ x: foe.x, y: foe.y - 7, vx: (dx / d) * 120, vy: (dy / d) * 120, kind: 'bolt', life: 2.5, mine: false })
        g.sounds.push('shot')
      }
    }
  },
  hopper(g, foe, isSolid) {
    foe.vy = Math.min(MAX_FALL, foe.vy + GRAVITY * DT)
    if (foe.ground) {
      foe.vx = 0
      if (foe.t > 0.9 + foe.seed * 0.6) {
        foe.t = 0
        foe.seed = g.random()
        foe.dir = g.body.x < foe.x ? -1 : 1
        foe.vx = foe.dir * 75
        foe.vy = -300
      }
    }
    moveBody(foe, DT, isSolid, (col, row) => ledge(g, col, row))
  },
  pod(g, foe) {
    if (foe.t > 2.6) {
      foe.t = 0
      if (Math.abs(g.body.x - foe.x) < 220) {
        g.shots.push({ x: foe.x, y: foe.y - 14, vx: (g.random() - 0.5) * 40, vy: -50, kind: 'spore', life: 4, mine: false })
        g.sounds.push('shot')
      }
    }
  },
  warden(g, foe, isSolid) {
    const angry = foe.hp <= foe.max / 2
    foe.vy = Math.min(MAX_FALL, foe.vy + GRAVITY * DT)
    if (foe.mode === 'idle' || foe.mode === 'walk') {
      foe.mode = 'walk'
      foe.dir = g.body.x < foe.x ? -1 : 1
      foe.vx = foe.dir * (angry ? 55 : 38)
      if (foe.t > (angry ? 1.6 : 2.2)) { foe.mode = 'fire'; foe.t = 0; foe.vx = 0 }
    } else if (foe.mode === 'fire') {
      foe.vx = 0
      if (foe.t > 0.4) {
        for (const angle of angry ? [-0.9, -0.55, -0.2, 0.2] : [-0.8, -0.4, 0]) {
          const a = foe.dir > 0 ? angle : Math.PI - angle
          g.shots.push({ x: foe.x + foe.dir * 18, y: foe.y - 26, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130, kind: 'bolt', life: 2.5, mine: false })
        }
        g.sounds.push('shot')
        foe.mode = 'open'
        foe.t = 0
      }
    } else if (foe.mode === 'open') {
      foe.vx = 0
      if (foe.t > 1.6) { foe.mode = 'walk'; foe.t = 0 }
    }
    moveBody(foe, DT, isSolid)
  },
  wyrm(g, foe) {
    const angry = foe.hp <= foe.max / 2
    const room = roomBounds(g.room)
    const trail = foe.trail!
    if (foe.mode === 'hide') {
      trail.length = 0
      foe.x = room.left - 200
      if (foe.t > (angry ? 0.9 : 1.4)) {
        foe.mode = 'swim'
        foe.t = 0
        foe.dir = g.random() < 0.5 ? -1 : 1
        foe.homeY = room.top + 40 + g.random() * 110
        foe.x = foe.dir > 0 ? room.left + 4 : room.right - 4
        g.sounds.push('boss')
        if (angry) {
          for (const v of [-1, 0, 1]) g.shots.push({ x: foe.x, y: foe.homeY, vx: foe.dir * 110, vy: v * 70, kind: 'shard', life: 2.5, mine: false })
        }
      }
      return
    }
    const across = (room.right - room.left) / (angry ? 2.3 : 3)
    foe.x += foe.dir * across * DT
    foe.y = foe.homeY + Math.sin(foe.t * 3.2) * 46 + foe.h / 2
    trail.unshift({ x: foe.x, y: foe.y - foe.h / 2 })
    if (trail.length > 40) trail.pop()
    if ((foe.dir > 0 && foe.x > room.right + 60) || (foe.dir < 0 && foe.x < room.left - 60)) { foe.mode = 'hide'; foe.t = 0 }
  },
  heart(g, foe) {
    const angry = foe.hp <= foe.max / 2
    foe.y = foe.homeY + Math.sin(foe.t * 1.2) * 6
    if (foe.mode === 'idle' || foe.mode === 'closed') {
      foe.mode = 'closed'
      if (foe.t > (angry ? 2 : 2.8)) {
        foe.mode = 'open'
        foe.t = 0
        const n = angry ? 10 : 7
        for (let i = 0; i < n; i++) {
          const a = Math.PI / 2 + (i / (n - 1)) * Math.PI
          g.shots.push({ x: foe.x - 10, y: foe.y - 30, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, kind: 'bolt', life: 3, mine: false })
        }
        g.sounds.push('fire')
      }
    } else if (foe.mode === 'open' && foe.t > 2.2) {
      foe.mode = 'closed'
      foe.t = 0
      if (g.foes.filter(other => other.kind === 'drone' && other.hp > 0).length < (angry ? 3 : 2)) addFoe(g, 'drone', foe.x - 40, foe.y - 70)
      g.shots.push({ x: foe.x - 20, y: foe.y - 40, vx: -40, vy: -30, kind: 'spore', life: 4, mine: false })
    }
  },
}

function walk(g: Game, foe: Foe, isSolid: (col: number, row: number) => boolean, speed: number) {
  foe.vy = Math.min(MAX_FALL, foe.vy + GRAVITY * DT)
  foe.vx = foe.dir * speed
  // Turn at walls and at edges.
  const ahead = Math.floor((foe.x + foe.dir * (foe.hw + 2)) / TILE)
  const below = Math.floor((foe.y + 2) / TILE)
  if (foe.ground && !isSolid(ahead, below) && !ledge(g, ahead, below)) foe.dir *= -1
  moveBody(foe, DT, isSolid, (col, row) => ledge(g, col, row))
  if (foe.wall) foe.dir *= -1
}

function flyWithin(g: Game, foe: Foe) {
  const r = roomBounds(g.room)
  const nx = foe.x + foe.vx * DT
  const ny = foe.y + foe.vy * DT
  const col = Math.floor(nx / TILE)
  const row = Math.floor((ny - foe.h / 2) / TILE)
  if (!solid(g, col, row) && nx > r.left + 8 && nx < r.right - 8) foe.x = nx
  else foe.vx *= -1
  if (!solid(g, Math.floor(foe.x / TILE), row) && ny > r.top + 16 && ny < r.bottom - 4) foe.y = ny
  else foe.vy *= -1
}

export { roomBounds }
