import type { Level } from '../registry'
import type { SoundName } from '../retro/sound'
import { settle, startBattle, tickBattle, wispHolders, type Battle, type Member } from './battle'
import { HERO_DATA, ITEM_DATA, RULES, statsAt, WISP_DATA, type Ground, type HeroId, type ItemId, type WispId, type FoeId } from './data'
import { MAPS, PLACES, SOLID, START, worldTroops, type Dir, type GameMap, type LookId, type MapId, type Npc, type ShopId } from './world'
import { SCENES, type Cmd } from './story'

/**
 * Wellsong in the field: walking about a place, talking, opening chests, the heroes' field arts on
 * pillars, brambles, leaves, pinwheels, braziers and water, the troops met on the way, and the
 * scenes of the story. The journey is kept on the device (see [Save]).
 */

export const TILE = 16
export const VIEW_W = 320
export const VIEW_H = 192

export const VEC: Record<Dir, { x: number; y: number }> = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

/** The heroes' arts in the field, each with who has it. */
export type FieldArt = 'shift' | 'kindle' | 'gust' | 'chill' | 'listen'
export const FIELD_ARTS: Record<FieldArt, HeroId> = { shift: 'rowan', kindle: 'brann', gust: 'kestrel', listen: 'kestrel', chill: 'mira' }

export type Line = { key: string; values?: Record<string, string | number> }

export type Save = {
  v: 1
  map: MapId
  x: number
  y: number
  dir: Dir
  party: Member[]
  wisps: WispId[]
  items: Partial<Record<ItemId, number>>
  gold: number
  flags: Record<string, true>
  opened: string[]
  /** Tiles changed by the heroes (pillars shifted, brambles burnt …), by place and "x,y". */
  changes: Partial<Record<MapId, Record<string, string>>>
  rest: { map: MapId; x: number; y: number }
  time: number
  art: FieldArt
}

export type Actor = { id: string; look: LookId; x: number; y: number; dir: Dir; walk: number; npc?: Npc; hidden?: boolean; path?: { dir: Dir; left: number }[]; timer: number; bubble?: { text: string; t: number }; float?: boolean }

export type Phase = 'field' | 'talk' | 'scene' | 'battle' | 'fade' | 'over' | 'won'

export type Talk = { lines: Line[]; index: number; speaker?: LookId; thought?: boolean; choice?: { options: Line[]; pick: number; run: (g: Game, pick: number) => void } }

export type Effect = { kind: 'shift' | 'kindle' | 'gust' | 'chill' | 'listen' | 'sparkle' | 'smoke' | 'burst' | 'heal' | 'wispJoin' | 'glint' | 'blow'; x: number; y: number; dir: Dir; t: number; life: number; color?: string }

export type Controls = { dx: number; dy: number; a: boolean; b: boolean; c: boolean; up: boolean; down: boolean; left: boolean; right: boolean }

export type Game = {
  level: Level
  save: Save
  map: GameMap
  hero: Actor
  /** The heroes behind the leader, walking where the leader walked. */
  trail: { x: number; y: number; dir: Dir }[]
  actors: Actor[]
  phase: Phase
  talk?: Talk
  scene?: { cmds: readonly Cmd[]; index: number; wait: number; started: boolean; name: string }
  battle?: Battle
  /** The troop and how it ends: a story fight goes on with its scene; a lost one is the end. */
  battleInfo?: { story: boolean }
  fade?: { t: number; length: number; kind: 'out' | 'in' | 'battle' | 'swap'; then?: (g: Game) => void; color: string }
  /** How dark the screen is between fades (1 black). */
  dark: number
  effects: Effect[]
  sounds: SoundName[]
  dirty: boolean
  shake: number
  flash: number
  random: () => number
  /** Steps of a tile left before the next troop. */
  encounterIn: number
  shop?: ShopId
  /** A word over the screen for a moment (a place's name, a gate opening). */
  banner?: { key: string; t: number; values?: Record<string, string | number> }
  /** What was found or learnt, shown in a box. */
  notice?: { key: string; values?: Record<string, string | number>; t: number }
  /** The heroes' field art being cast, frozen in place meanwhile. */
  casting: number
  time: number
  /** The menu is open: the field stands still. */
  menu: boolean
  lastTile: string
  /** Seconds of the ending shown. */
  ending: number
  /** The flags as they were when the scene running began: a story battle lost puts them back, so the scene can be played again. */
  sceneFlags?: Record<string, true>
  /** Pillars moving after a Shift, still to be seen arriving (where to, from which way, how far along). */
  slides: Slide[]
}

/** A pillar on its way to [x], [y], coming from [dx], [dy] back; [under] is what is drawn beneath it meanwhile. */
export type Slide = { x: number; y: number; dx: number; dy: number; t: number; time: number; under: string; sink: boolean; char: string }
export const SLIDE_TIME = 0.3

// ── New journeys and kept ones ─────────────────────────────────────────────

export function newMember(id: HeroId, level = 1): Member {
  const stats = statsAt(id, level)
  return { id, level, xp: xpTo(level), hp: stats.hp, ap: stats.ap, poison: false, weapon: 0, armor: 0 }
}
const xpTo = (level: number) => Math.round(12 * (level - 1) ** 2.15 + 18 * (level - 1))

export function newSave(): Save {
  return {
    v: 1, map: START.map, x: START.x * TILE + 8, y: START.y * TILE + 10, dir: START.dir,
    party: [newMember('rowan')], wisps: [], items: { herb: 2 }, gold: 30, flags: {}, opened: [], changes: {},
    rest: { map: 'home', x: 9, y: 3 }, time: 0, art: 'listen',
  }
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

export function newGame(level: Level, kept?: Save, seed = 1): Game {
  const save = kept && kept.v === 1 ? structuredClone(kept) : newSave()
  // Journeys saved before Dunmere and the Spire were added: past the Crown's stair already, the ward stays down.
  if (save.flags.saffraJoined || save.flags.crownDone) save.flags.dunmereMet = save.flags.wardDown = save.flags.wardSeenOnce = true
  const g: Game = {
    level, save, map: MAPS[save.map], hero: { id: 'hero', look: 'rowan', x: save.x, y: save.y, dir: save.dir, walk: 0, timer: 0 }, trail: [], actors: [],
    phase: 'field', dark: 0, effects: [], sounds: [], dirty: false, shake: 0, flash: 0, random: stream(seed * 2654435761 + 17), encounterIn: 0, casting: 0, time: 0, menu: false, lastTile: '', ending: 0, slides: [],
  }
  enterMap(g, save.map, save.x, save.y, save.dir)
  g.dark = 1
  fadeIn(g)
  return g
}

export const snapshot = (g: Game): Save => {
  g.save.x = Math.round(g.hero.x)
  g.save.y = Math.round(g.hero.y)
  g.save.dir = g.hero.dir
  return structuredClone(g.save)
}

export const has = (g: Game, flag: string) => !!g.save.flags[flag]
export function setFlag(g: Game, flag: string) {
  if (g.save.flags[flag]) return
  g.save.flags[flag] = true
  g.dirty = true
}
export const inParty = (g: Game, hero: HeroId) => g.save.party.some(m => m.id === hero)

/** The field arts the party has now, in the order C goes through them. */
export function fieldArts(g: Game): FieldArt[] {
  const arts: FieldArt[] = []
  if (has(g, 'shift')) arts.push('shift')
  if (inParty(g, 'brann')) arts.push('kindle')
  if (inParty(g, 'kestrel')) arts.push('gust', 'listen')
  if (inParty(g, 'mira')) arts.push('chill')
  return arts
}

// ── Tiles ──────────────────────────────────────────────────────────────────

export function floorOf(map: GameMap): string {
  if (map.theme === 'interior') return 'h'
  if (map.theme === 'village' || map.theme === 'world' || map.theme === 'forest' || map.theme === 'town' || map.theme === 'desert' || map.theme === 'snow') return '.'
  return 'o'
}

export function tileAt(g: Game, x: number, y: number, map: GameMap = g.map): string {
  const row = map.tiles[y]
  if (!row || x < 0 || x >= row.length) return map.theme === 'world' ? '~' : '#'
  const changed = g.save.changes[map.id]?.[`${x},${y}`]
  if (changed) return changed
  for (const change of map.changes ?? []) {
    if (!has(g, change.flag)) continue
    const c = change.tiles[y - change.y]?.[x - change.x]
    if (c && c !== ' ') return c
  }
  return row[x]!
}

function setTile(g: Game, x: number, y: number, char: string) {
  const map = (g.save.changes[g.map.id] ??= {})
  map[`${x},${y}`] = char
  g.dirty = true
}

export function gateOpen(g: Game, x: number, y: number) {
  const gate = g.map.gates?.find(each => each.x === x && each.y === y)
  return !!gate && has(g, gate.flag)
}

export const pinwheelSpun = (g: Game, x: number, y: number) => has(g, `pin.${g.map.id}.${x},${y}`)

/** Whether a tile stops a walker (the hero, a follower, an actor). */
export function blocked(g: Game, x: number, y: number): boolean {
  const c = tileAt(g, x, y)
  if (c === 'G') return !gateOpen(g, x, y)
  if (c === 'Q') return true
  if (SOLID.has(c)) return true
  if (g.map.chests.some(chest => chest.x === x && chest.y === y && chestShown(g, chest))) return true
  return false
}

export const chestShown = (g: Game, chest: GameMap['chests'][number]) => !chest.when || has(g, chest.when)

// ── Entering places ────────────────────────────────────────────────────────

export function npcShown(g: Game, npc: Npc) {
  if (npc.when && !has(g, npc.when)) return false
  if (npc.unless && has(g, npc.unless)) return false
  return true
}

function enterMap(g: Game, id: MapId, x: number, y: number, dir: Dir) {
  g.map = MAPS[id]
  g.save.map = id
  g.hero.x = x
  g.hero.y = y
  g.hero.dir = dir
  g.hero.look = g.save.party[0]!.id
  g.trail = trailBehind(g, x, y, dir)
  g.actors = g.map.npcs.filter(npc => npcShown(g, npc)).map(npc => ({ id: npc.id, look: npc.look, x: npc.x * TILE + 8, y: npc.y * TILE + 10, dir: npc.dir ?? 'down', walk: 0, npc, timer: 1 + g.random() * 3, float: npc.look.startsWith('wisp') }))
  g.lastTile = `${Math.floor(x / TILE)},${Math.floor(y / TILE)}`
  resetEncounter(g)
  g.dirty = true
}

/** Where the heroes behind the leader stand on arriving: a step back each, the way the leader came, if there is room. */
function trailBehind(g: Game, x: number, y: number, dir: Dir) {
  const v = VEC[dir]
  const trail: Game['trail'] = []
  let px = x
  let py = y
  for (let i = 0; i < 40; i++) {
    const nx = px - v.x * SPEED
    const ny = py - v.y * SPEED
    if (!blocked(g, Math.floor(nx / TILE), Math.floor((ny - 2) / TILE))) px = nx, py = ny
    trail.push({ x: px, y: py, dir })
  }
  return trail
}

function resetEncounter(g: Game) {
  const steps = (g.map.steps ?? 0) / RULES[g.level].encounters
  g.encounterIn = steps ? steps * (0.6 + g.random() * 0.9) : Infinity
}

export function warpTo(g: Game, id: MapId, tx: number, ty: number, dir: Dir, fade = true) {
  const go = () => {
    enterMap(g, id, tx * TILE + 8, ty * TILE + 10, dir)
    g.sounds.push('door')
    const name = placeName(id)
    if (name) g.banner = { key: name, t: 2.4 }
  }
  if (!fade) return go()
  fadeOut(g, () => {
    go()
    fadeIn(g)
  })
}

function placeName(id: MapId): string | undefined {
  if (id === 'home' || id === 'store' || id === 'forge' || id === 'temple') return undefined
  return `places.${id}`
}

export function fadeOut(g: Game, then?: (g: Game) => void, length = 0.35, color = '#000') {
  g.fade = { t: 0, length, kind: 'out', then, color }
}
export function fadeIn(g: Game, length = 0.35) {
  g.fade = { t: 0, length, kind: 'in', color: '#000' }
}

// ── Talking ────────────────────────────────────────────────────────────────

export function say(g: Game, keys: readonly string[] | Line[], speaker?: LookId, thought = false) {
  const lines = keys.map(k => (typeof k === 'string' ? { key: k } : k))
  if (!lines.length) return
  g.talk = { lines, index: 0, speaker, thought }
  g.sounds.push('talk')
}

function advanceTalk(g: Game, input: Controls) {
  const talk = g.talk!
  const last = talk.index >= talk.lines.length - 1
  if (last && talk.choice) {
    if (input.up || input.left) talk.choice.pick = (talk.choice.pick + talk.choice.options.length - 1) % talk.choice.options.length
    if (input.down || input.right) talk.choice.pick = (talk.choice.pick + 1) % talk.choice.options.length
    if (input.a) {
      const { run, pick } = talk.choice
      g.talk = undefined
      run(g, pick)
    }
    if (input.b) {
      const { run, options } = talk.choice
      g.talk = undefined
      run(g, options.length - 1)
    }
    return
  }
  if (input.a || input.b) {
    if (last) g.talk = undefined
    else {
      talk.index++
      g.sounds.push('talk')
    }
  }
}

// ── Each step ──────────────────────────────────────────────────────────────

const DT = 1 / 60
const SPEED = 1.45

export function step(g: Game, input: Controls) {
  g.time += DT
  g.save.time += DT
  g.shake = Math.max(0, g.shake - DT)
  g.flash = Math.max(0, g.flash - DT * 2)
  if (g.banner && (g.banner.t -= DT) <= 0) g.banner = undefined
  for (const effect of g.effects) effect.t += DT
  g.effects = g.effects.filter(e => e.t < e.life)
  for (const actor of [g.hero, ...g.actors]) if (actor.bubble && (actor.bubble.t -= DT) <= 0) actor.bubble = undefined

  for (const slide of g.slides) slide.t += DT
  if (g.slides.length && g.slides.every(slide => slide.t >= slide.time)) g.slides = []
  if (g.fade) {
    g.fade.t += DT
    const k = Math.min(1, g.fade.t / g.fade.length)
    g.dark = g.fade.kind === 'in' ? 1 - k : k
    if (k >= 1) {
      const then = g.fade.then
      g.fade = undefined
      then?.(g)
    }
    if (g.fade || g.phase === 'fade') return
  }
  if (g.phase === 'won') {
    g.ending += DT
    return
  }
  if (g.phase === 'over' || g.phase === 'battle') return
  if (g.notice) {
    g.notice.t += DT
    if (g.notice.t > 0.3 && (input.a || input.b)) g.notice = undefined
    return
  }
  if (g.talk) {
    advanceTalk(g, input)
    return
  }
  if (g.scene) {
    runScene(g)
    moveActors(g, true)
    return
  }
  if (g.shop || g.menu) return
  if (g.casting > 0) {
    g.casting -= DT
    moveActors(g, false)
    return
  }
  if (carry(g)) {
    moveActors(g, false)
    return
  }
  walkHero(g, input)
  moveActors(g, false)
  if (input.a) interact(g)
  else if (input.b) castFieldArt(g)
  else if (input.c) {
    const arts = fieldArts(g)
    if (arts.length) {
      g.save.art = arts[(arts.indexOf(g.save.art) + 1) % arts.length]!
      g.sounds.push('talk')
    }
  }
}

// ── Walking ────────────────────────────────────────────────────────────────

const HALF_W = 5
function boxFree(g: Game, x: number, y: number, ignore?: Actor) {
  const points = [[x - HALF_W, y - 3], [x + HALF_W, y - 3], [x - HALF_W, y + 4], [x + HALF_W, y + 4]] as const
  for (const [px, py] of points) if (blocked(g, Math.floor(px / TILE), Math.floor(py / TILE))) return false
  for (const actor of g.actors) {
    if (actor === ignore || actor.hidden) continue
    if (Math.abs(actor.x - x) < 13 && Math.abs(actor.y - y) < 12) return false
  }
  return true
}

function walkHero(g: Game, input: Controls) {
  const hero = g.hero
  let dx = input.dx
  let dy = input.dy
  if (!dx && !dy) {
    hero.walk = 0
    return
  }
  if (dx && dy) {
    dx *= Math.SQRT1_2
    dy *= Math.SQRT1_2
  }
  hero.dir = input.dx && !input.dy ? (input.dx > 0 ? 'right' : 'left') : input.dy && !input.dx ? (input.dy > 0 ? 'down' : 'up') : (Math.abs(input.dx) > 0 && hero.dir !== (input.dy > 0 ? 'down' : 'up') && hero.dir !== (input.dx > 0 ? 'right' : 'left') ? (input.dy > 0 ? 'down' : 'up') : hero.dir)
  const speed = SPEED * (g.map.theme === 'world' ? 0.85 : 1)
  const before = { x: hero.x, y: hero.y }
  const nx = hero.x + dx * speed
  if (boxFree(g, nx, hero.y)) hero.x = nx
  else if (!dy) slide(g, 'x', Math.sign(dx), speed)
  const ny = hero.y + dy * speed
  if (boxFree(g, hero.x, ny)) hero.y = ny
  else if (!dx) slide(g, 'y', Math.sign(dy), speed)
  const moved = Math.hypot(hero.x - before.x, hero.y - before.y)
  if (moved > 0.01) {
    hero.walk += moved
    g.trail.unshift({ x: hero.x, y: hero.y, dir: hero.dir })
    if (g.trail.length > 80) g.trail.length = 80
    afterMove(g, moved)
  } else hero.walk = 0
}

/** Wind currents in the Gale Tower: tiles that carry whoever steps on them. */
export const WIND: Record<string, Dir> = { A: 'up', V: 'down', '<': 'left', '>': 'right' }

/** On a current, the hero is carried along it until something stops them; true while carried. */
function carry(g: Game) {
  const hero = g.hero
  const tx = Math.floor(hero.x / TILE)
  const ty = Math.floor(hero.y / TILE)
  const dir = WIND[tileAt(g, tx, ty)]
  if (!dir) return false
  const v = VEC[dir]
  // Drawn to the middle of the current.
  if (v.x === 0) hero.x += Math.max(-1, Math.min(1, tx * TILE + 8 - hero.x))
  else hero.y += Math.max(-1, Math.min(1, ty * TILE + 10 - hero.y))
  const speed = 2.4
  const nx = hero.x + v.x * speed
  const ny = hero.y + v.y * speed
  if (!boxFree(g, nx, ny)) return false
  hero.x = nx
  hero.y = ny
  hero.walk = 0
  g.trail.unshift({ x: hero.x, y: hero.y, dir: hero.dir })
  if (g.trail.length > 80) g.trail.length = 80
  if (!WIND[tileAt(g, Math.floor((nx - v.x * 8) / TILE), Math.floor((ny - v.y * 8) / TILE))]) g.sounds.push('dash')
  afterMove(g, speed)
  return true
}

/** Round a corner: walking into a wall near its edge eases the hero past it. */
function slide(g: Game, axis: 'x' | 'y', sign: number, speed: number) {
  const hero = g.hero
  for (const offset of [1, -1]) {
    for (let d = 1; d <= 6; d++) {
      const sx = axis === 'x' ? hero.x + sign * speed : hero.x + offset * d
      const sy = axis === 'y' ? hero.y + sign * speed : hero.y + offset * d
      if (boxFree(g, sx, sy)) {
        if (axis === 'x') hero.y += offset * Math.min(speed, 1)
        else hero.x += offset * Math.min(speed, 1)
        return
      }
    }
  }
}

function afterMove(g: Game, moved: number) {
  const tx = Math.floor(g.hero.x / TILE)
  const ty = Math.floor(g.hero.y / TILE)
  const key = `${tx},${ty}`
  if (key === g.lastTile) {
    countSteps(g, moved)
    return
  }
  g.lastTile = key
  // Warps and places first, then the scenes a step may start.
  const warp = g.map.warps.find(w => w.x === tx && w.y === ty)
  if (warp) {
    const trigger = g.map.triggers?.find(t => tx >= t.x && tx < t.x + t.w && ty >= t.y && ty < t.y + t.h && triggerAllowed(g, t))
    if (trigger) return startScene(g, trigger.scene)
    return warpTo(g, warp.to, warp.tx, warp.ty, warp.dir ?? g.hero.dir)
  }
  if (g.map.id === 'world') {
    const place = PLACES.find(p => p.x === tx && p.y === ty)
    if (place?.map) return warpTo(g, place.map, place.tx!, place.ty!, 'up')
  }
  const trigger = g.map.triggers?.find(t => tx >= t.x && tx < t.x + t.w && ty >= t.y && ty < t.y + t.h && triggerAllowed(g, t))
  if (trigger) return startScene(g, trigger.scene)
  countSteps(g, moved)
}

const triggerAllowed = (g: Game, t: { scene: string; when?: string; unless?: string }) => (!t.when || has(g, t.when)) && (!t.unless || !has(g, t.unless))

function countSteps(g: Game, moved: number) {
  g.encounterIn -= moved / TILE
  if (g.encounterIn > 0) return
  resetEncounter(g)
  let troops = g.map.troops
  if (g.map.id === 'world') {
    const tx = Math.floor(g.hero.x / TILE)
    const ty = Math.floor(g.hero.y / TILE)
    if (PLACES.some(p => Math.abs(p.x - tx) <= 1 && Math.abs(p.y - ty) <= 1)) return
    troops = worldTroops(tx, ty)
  }
  if (!troops?.length) return
  const troop = troops[Math.floor(g.random() * troops.length)]!
  const ground: Ground = g.map.id === 'world' ? (Math.floor(g.hero.x / TILE) >= 31 && Math.floor(g.hero.y / TILE) >= 20 ? 'waste' : 'plains') : g.map.ground
  beginBattle(g, troop, ground, false)
}

// ── Actors ─────────────────────────────────────────────────────────────────

function moveActors(g: Game, scene: boolean) {
  for (const actor of g.actors) {
    if (actor.hidden) continue
    if (actor.path?.length) {
      const leg = actor.path[0]!
      actor.dir = leg.dir
      const v = VEC[leg.dir]
      const d = Math.min(1.2, leg.left)
      actor.x += v.x * d
      actor.y += v.y * d
      actor.walk += d
      leg.left -= d
      if (leg.left <= 0) actor.path.shift()
      if (!actor.path.length) actor.walk = 0
      continue
    }
    if (scene || !actor.npc?.wander) continue
    actor.timer -= DT
    if (actor.timer > 0) continue
    actor.timer = 1.5 + g.random() * 3
    const dirs: Dir[] = ['down', 'up', 'left', 'right']
    const dir = dirs[Math.floor(g.random() * 4)]!
    const home = { x: actor.npc.x * TILE + 8, y: actor.npc.y * TILE + 10 }
    const tx = actor.x + VEC[dir].x * TILE
    const ty = actor.y + VEC[dir].y * TILE
    actor.dir = dir
    if (Math.abs(tx - home.x) > TILE * 2 || Math.abs(ty - home.y) > TILE * 2) continue
    if (blocked(g, Math.floor(tx / TILE), Math.floor(ty / TILE))) continue
    if (Math.abs(g.hero.x - tx) < 14 && Math.abs(g.hero.y - ty) < 14) continue
    if (g.actors.some(other => other !== actor && Math.abs(other.x - tx) < 14 && Math.abs(other.y - ty) < 14)) continue
    actor.path = [{ dir, left: TILE }]
  }
}

// ── Doing things ───────────────────────────────────────────────────────────

/** The tile in front of the hero, [d] tiles away. */
export function ahead(g: Game, d = 1) {
  const v = VEC[g.hero.dir]
  return { x: Math.floor(g.hero.x / TILE) + v.x * d, y: Math.floor((g.hero.y) / TILE) + v.y * d }
}

function actorAt(g: Game, x: number, y: number): Actor | undefined {
  return g.actors.find(a => !a.hidden && Math.floor(a.x / TILE) === x && Math.floor(a.y / TILE) === y) ??
    g.actors.find(a => !a.hidden && Math.abs(a.x - (x * TILE + 8)) < 12 && Math.abs(a.y - (y * TILE + 10)) < 12)
}

/** Who stands just before the hero: forgiving, so the hero need not stand square to them. */
function actorBefore(g: Game, reach = 13): Actor | undefined {
  const v = VEC[g.hero.dir]
  const px = g.hero.x + v.x * reach
  const py = g.hero.y - 2 + v.y * reach
  let best: Actor | undefined
  let bestD = Infinity
  for (const a of g.actors) {
    if (a.hidden) continue
    const dx = Math.abs(a.x - px)
    const dy = Math.abs(a.y - 2 - py)
    if (dx > 12 || dy > 12) continue
    if (dx + dy < bestD) best = a, bestD = dx + dy
  }
  return best
}

function interact(g: Game) {
  let actor = actorBefore(g)
  let spot = ahead(g)
  const v = VEC[g.hero.dir]
  const probe = { x: Math.floor((g.hero.x + v.x * 12) / TILE), y: Math.floor((g.hero.y - 2 + v.y * 12) / TILE) }
  // The tile before the hero; off the grid, the one the hero leans into, if that one holds something.
  if (!tileUsable(g, spot.x, spot.y) && tileUsable(g, probe.x, probe.y)) spot = probe
  if (!actor && tileAt(g, spot.x, spot.y) === 'k') {
    // Over a counter.
    actor = actorBefore(g, 29)
  }
  if (actor?.npc) return talkTo(g, actor)
  const chest = g.map.chests.find(c => c.x === spot.x && c.y === spot.y && chestShown(g, c))
  if (chest) return openChest(g, chest)
  const tile = tileAt(g, spot.x, spot.y)
  if (tile === 'Y') return restAtWellstone(g)
  if (tile === 'D' && !g.map.warps.some(w => w.x === spot.x && w.y === spot.y)) return say(g, ['locked'])
  if (tile === 'E') return say(g, ['wellHums'])
  if (tile === 'B' && g.map.id === 'spireTop') return startScene(g, 'journal')
  if (tile === 'k' && g.map.id === 'spireTop') return startScene(g, 'journal')
  if (tile === 'B') return say(g, [`shelf${(spot.x + spot.y) % 3}`])
  if (tile === 'G' && !gateOpen(g, spot.x, spot.y)) return say(g, [g.map.id === 'crown' && spot.y === 25 ? 'wardBlock' : 'gateShut'])
  if (tile === 'P' || tile === 'Q') return say(g, [has(g, 'shift') ? 'pillarHint' : 'pillarHeavy'])
  if (tile === 'w') return say(g, [inParty(g, 'brann') ? 'brambleHint' : 'brambleBlock'])
  if (tile === 'l') return say(g, [inParty(g, 'kestrel') ? 'leavesHint' : 'leavesBlock'])
  if (tile === 'q') return say(g, [inParty(g, 'mira') ? 'waterHint' : 'waterBlock'])
  if (tile === 'f') return say(g, [inParty(g, 'kestrel') ? 'pinwheelHint' : 'pinwheelBlock'])
  if (tile === 'u') return say(g, [inParty(g, 'brann') ? 'brazierHint' : 'brazierBlock'])
}

/** Whether pressing A at a tile does anything. */
function tileUsable(g: Game, x: number, y: number) {
  if (g.map.chests.some(c => c.x === x && c.y === y && chestShown(g, c))) return true
  return 'YDEBGPQwlqfuk'.includes(tileAt(g, x, y))
}

function talkTo(g: Game, actor: Actor) {
  const npc = actor.npc!
  // They turn to the hero.
  const opposite: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' }
  if (!actor.float && npc.look !== 'thornmaw' && npc.look !== 'warden') actor.dir = opposite[g.hero.dir]
  if (npc.shop) {
    g.shop = npc.shop
    g.sounds.push('talk')
    return
  }
  if (npc.scene) return startScene(g, npc.scene, actor)
  if (npc.lines) say(g, npc.lines.map(key => `lines.${key}`), npc.look)
}

function openChest(g: Game, chest: GameMap['chests'][number]) {
  if (g.save.opened.includes(chest.id)) return say(g, ['chestEmpty'])
  g.save.opened.push(chest.id)
  g.dirty = true
  if (chest.gold) {
    g.save.gold += chest.gold
    g.notice = { key: 'foundGold', values: { gold: chest.gold }, t: 0 }
    g.sounds.push('coin')
  } else if (chest.item) {
    g.save.items[chest.item] = (g.save.items[chest.item] ?? 0) + (chest.count ?? 1)
    g.notice = { key: 'foundItem', values: { item: chest.item, count: chest.count ?? 1 }, t: 0 }
    g.sounds.push('item')
  } else if (chest.wisp) {
    joinWisp(g, chest.wisp)
  }
}

export function joinWisp(g: Game, wisp: WispId) {
  if (g.save.wisps.includes(wisp)) return
  g.save.wisps.push(wisp)
  setFlag(g, `wisp.${wisp}`)
  g.notice = { key: 'wispJoined', values: { wisp }, t: 0 }
  g.sounds.push('item')
  g.effects.push({ kind: 'wispJoin', x: g.hero.x, y: g.hero.y - 10, dir: 'down', t: 0, life: 1.2 })
  g.dirty = true
}

export function healParty(g: Game) {
  for (const member of g.save.party) {
    const stats = memberMax(g, member)
    member.hp = stats.hp
    member.ap = stats.ap
    member.poison = false
  }
}

/** A hero's health and aether at most, with gear and wisps. */
export function memberMax(g: Game, member: Member) {
  const stats = statsAt(member.id, member.level)
  const holders = wispHolderMap(g)
  for (const wisp of g.save.wisps) {
    if (holders.get(wisp) !== member.id) continue
    const bonus = WISP_BONUS[wisp]
    stats.hp += bonus.hp ?? 0
    stats.ap += bonus.ap ?? 0
  }
  return stats
}

const WISP_BONUS = Object.fromEntries(Object.entries(WISP_DATA).map(([id, data]) => [id, data.bonus])) as Record<WispId, { hp?: number; ap?: number }>
export const wispHolderMap = (g: Game) => wispHolders(g.save.party, g.save.wisps.map(id => ({ id })))

function restAtWellstone(g: Game) {
  healParty(g)
  const spot = { x: Math.floor(g.hero.x / TILE), y: Math.floor(g.hero.y / TILE) }
  g.save.rest = { map: g.map.id, x: spot.x, y: spot.y }
  g.effects.push({ kind: 'heal', x: g.hero.x, y: g.hero.y, dir: 'down', t: 0, life: 1.2 })
  g.sounds.push('save')
  g.dirty = true
  say(g, ['wellstone'])
}

// ── Field arts ─────────────────────────────────────────────────────────────

function castFieldArt(g: Game) {
  const arts = fieldArts(g)
  if (!arts.length) return say(g, ['noArts'])
  if (!arts.includes(g.save.art)) g.save.art = arts[0]!
  const art = g.save.art
  const v = VEC[g.hero.dir]
  g.casting = 0.45
  g.effects.push({ kind: art, x: g.hero.x, y: g.hero.y, dir: g.hero.dir, t: 0, life: 0.6 })
  g.sounds.push(art === 'kindle' ? 'fire' : art === 'gust' ? 'dash' : art === 'chill' ? 'heart' : art === 'shift' ? 'push' : 'talk')
  const hx = Math.floor(g.hero.x / TILE)
  const hy = Math.floor(g.hero.y / TILE)
  for (let d = 1; d <= 3; d++) {
    const x = hx + v.x * d
    const y = hy + v.y * d
    const tile = tileAt(g, x, y)
    const actor = actorAt(g, x, y)
    if (art === 'listen') {
      if (actor?.npc) {
        g.casting = 0.3
        if (actor.npc.thought) say(g, [`thoughts.${actor.npc.thought}`], actor.npc.look, true)
        else say(g, ['noThought'], actor.npc.look, true)
        return
      }
      if (blocked(g, x, y)) break
      continue
    }
    if (art === 'shift' && (tile === 'P' || tile === 'Q')) return shiftPillar(g, x, y, v)
    if (art === 'kindle' && tile === 'w') {
      burst(g, x, y, 'burst', '#ff7a2a')
      burst(g, x, y, 'smoke', '#5a4a3a')
      setTile(g, x, y, floorOf(g.map))
      return
    }
    if (art === 'kindle' && tile === 'u') {
      burst(g, x, y, 'burst', '#ffb03a')
      setTile(g, x, y, 'U')
      checkPuzzles(g)
      return
    }
    if (art === 'gust' && tile === 'l') {
      g.effects.push({ kind: 'blow', x: x * TILE + 8, y: y * TILE + 8, dir: g.hero.dir, t: 0, life: 0.9, color: g.map.theme === 'forest' ? 'leaves' : 'ash' })
      setTile(g, x, y, floorOf(g.map))
      return
    }
    if (art === 'gust' && tile === 'f') {
      if (!pinwheelSpun(g, x, y)) {
        setFlag(g, `pin.${g.map.id}.${x},${y}`)
        checkPuzzles(g)
      }
      burst(g, x, y, 'sparkle', '#d8c8ff')
      return
    }
    if (art === 'chill' && tile === 'q') {
      burst(g, x, y, 'sparkle', '#bff4ff')
      setTile(g, x, y, 'i')
      return
    }
    if (actor || blocked(g, x, y)) break
  }
}

function burst(g: Game, x: number, y: number, kind: Effect['kind'], color: string) {
  g.effects.push({ kind, x: x * TILE + 8, y: y * TILE + 8, dir: g.hero.dir, t: 0, life: 0.8, color })
}

function shiftPillar(g: Game, x: number, y: number, v: { x: number; y: number }) {
  const nx = x + v.x
  const ny = y + v.y
  const to = tileAt(g, nx, ny)
  const from = tileAt(g, x, y)
  const free = (to === '%' || to === 'X' || !blocked(g, nx, ny)) && !actorAt(g, nx, ny) && !(Math.floor(g.hero.x / TILE) === nx && Math.floor(g.hero.y / TILE) === ny)
  if (!free || to === 'v' || to === '~' || to === 'q') {
    g.sounds.push('hit')
    burst(g, x, y, 'glint', '#e0a040')
    return
  }
  setTile(g, x, y, from === 'Q' ? 'X' : floorOf(g.map))
  // On ice the stone slides on until something stops it (a plate catches it).
  let dist = 1
  let tx = nx
  let ty = ny
  let lands = to
  while (lands === 'i') {
    const ax = tx + v.x
    const ay = ty + v.y
    const ahead = tileAt(g, ax, ay)
    const heroThere = Math.floor(g.hero.x / TILE) === ax && Math.floor(g.hero.y / TILE) === ay
    if (!(ahead === 'X' || ahead === 'i' || (!blocked(g, ax, ay) && ahead !== 'v')) || actorAt(g, ax, ay) || heroThere) break
    tx = ax
    ty = ay
    lands = ahead
    dist++
  }
  if (dist > 1) {
    g.sounds.push('dash')
    return slidePillar(g, tx, ty, v, dist, lands)
  }
  g.slides.push({ x: nx, y: ny, dx: v.x, dy: v.y, t: 0, time: SLIDE_TIME, under: to === 'X' ? 'X' : to === '%' ? '%' : tileAt(g, nx, ny), sink: to === '%', char: to === 'X' ? 'Q' : 'P' })
  if (to === '%') {
    // Into the lava: the stone sinks and cools into a step.
    setTile(g, nx, ny, 'O')
    burst(g, nx, ny, 'smoke', '#ff6a2a')
    g.sounds.push('boom')
  } else {
    setTile(g, nx, ny, to === 'X' ? 'Q' : 'P')
    burst(g, nx, ny, 'smoke', '#c8b8a0')
  }
  g.shake = 0.15
  checkPuzzles(g)
}

/** A pillar that slid over ice to [x], [y], [dist] tiles from where it stood. */
function slidePillar(g: Game, x: number, y: number, v: { x: number; y: number }, dist: number, lands: string) {
  g.slides.push({ x, y, dx: v.x * dist, dy: v.y * dist, t: 0, time: SLIDE_TIME * (0.6 + dist * 0.25), under: lands === 'X' ? 'X' : lands, sink: false, char: lands === 'X' ? 'Q' : 'P' })
  setTile(g, x, y, lands === 'X' ? 'Q' : 'P')
  burst(g, x, y, 'smoke', '#d8f4ff')
  g.shake = 0.25
  checkPuzzles(g)
}

/** Sets each flag whose plates, pinwheels and braziers on this map are all done. */
export function checkPuzzles(g: Game) {
  const flags = new Set<string>()
  for (const list of [g.map.plates, g.map.pinwheels, g.map.braziers]) for (const each of list ?? []) flags.add(each.flag)
  for (const flag of flags) {
    if (has(g, flag)) continue
    const plates = (g.map.plates ?? []).filter(p => p.flag === flag).every(p => tileAt(g, p.x, p.y) === 'Q')
    const wheels = (g.map.pinwheels ?? []).filter(p => p.flag === flag).every(p => pinwheelSpun(g, p.x, p.y))
    const fires = (g.map.braziers ?? []).filter(p => p.flag === flag).every(p => tileAt(g, p.x, p.y) === 'U')
    if (plates && wheels && fires) {
      setFlag(g, flag)
      g.sounds.push('secret')
      g.shake = 0.4
      g.banner = { key: 'gateOpens', t: 2 }
    }
  }
}

// ── Battles ────────────────────────────────────────────────────────────────

export function beginBattle(g: Game, troop: readonly FoeId[], ground: Ground, story: boolean, ally?: 'saffra') {
  g.battleInfo = { story }
  g.sounds.push(story ? 'boss' : 'alarm')
  g.phase = 'fade'
  g.fade = {
    t: 0, length: 0.7, kind: 'battle', color: '#fff',
    then: () => {
      g.battle = startBattle({ party: g.save.party, wisps: g.save.wisps.map(id => ({ id })), troop, ground, level: g.level, items: g.save.items, random: g.random, ally, noFlee: story })
      g.phase = 'battle'
      g.dark = 0
    },
  }
}

/** Moves a battle on; once it is over and its last words read, the field again. */
export function stepBattle(g: Game, dt: number) {
  if (g.battle && g.phase === 'battle') tickBattle(g.battle, dt)
}

/** Ends the battle shown: called once its outcome has been seen. */
export function leaveBattle(g: Game) {
  const b = g.battle
  if (!b?.end) return
  const gold = { value: g.save.gold }
  settle(b, g.save.party, gold, g.save.items)
  g.save.gold = gold.value
  g.battle = undefined
  g.dirty = true
  if (b.end === 'lost') {
    g.phase = 'over'
    return
  }
  g.phase = g.scene ? 'scene' : 'field'
  if (g.scene) g.scene.wait = 0.2
  g.dark = 1
  fadeIn(g, 0.5)
}

/** After a lost battle: wake at the last wellstone, healed, with half the coins. */
export function wakeAgain(g: Game) {
  // A story battle lost: what its scene had done so far is undone, to be played again.
  if (g.scene && g.sceneFlags) g.save.flags = { ...g.sceneFlags }
  g.sceneFlags = undefined
  g.save.gold = Math.floor(g.save.gold / 2)
  healParty(g)
  g.scene = undefined
  g.talk = undefined
  g.phase = 'field'
  const rest = g.save.rest
  enterMap(g, rest.map, rest.x * TILE + 8, rest.y * TILE + 10 + (MAPS[rest.map].tiles[rest.y]?.[rest.x] === 'Y' ? TILE : 0), 'down')
  g.dark = 1
  fadeIn(g, 0.8)
  say(g, ['wokeAgain'])
}

// ── Shops and things ───────────────────────────────────────────────────────

export function buyItem(g: Game, item: ItemId): boolean {
  const price = ITEM_DATA[item].price
  if (g.save.gold < price) return false
  g.save.gold -= price
  g.save.items[item] = (g.save.items[item] ?? 0) + 1
  g.sounds.push('coin')
  g.dirty = true
  return true
}

export function useItemInField(g: Game, item: ItemId, hero: number): boolean {
  const data = ITEM_DATA[item]
  const member = g.save.party[hero]
  if (!member || !(g.save.items[item]! > 0) || data.flee) return false
  const max = memberMax(g, member)
  if (data.revive) {
    if (member.hp > 0) return false
    member.hp = Math.round(max.hp * data.revive)
  } else {
    if (member.hp <= 0) return false
    if (data.heal) member.hp = Math.min(max.hp, member.hp + data.heal)
    if (data.ap) member.ap = Math.min(max.ap, member.ap + data.ap)
    if (data.cure) member.poison = false
  }
  g.save.items[item]! -= 1
  g.sounds.push('heart')
  g.dirty = true
  return true
}

// ── Scenes ─────────────────────────────────────────────────────────────────

export function startScene(g: Game, name: string, actor?: Actor) {
  if (name.startsWith('wisp') && actor) {
    // A wisp met: it bobs, chimes and joins.
    const id = actor.id as WispId
    g.scene = { name, index: 0, wait: 0, started: false, cmds: [{ say: ['wispMeet'], who: actor.look }, { wisp: id }, { remove: actor.id }, { flag: `wisp.${id}` }] }
    g.phase = 'scene'
    return
  }
  const cmds = SCENES[name]
  if (!cmds) return
  g.sceneFlags = { ...g.save.flags }
  g.scene = { name, cmds, index: 0, wait: 0, started: false }
  g.phase = 'scene'
}

function actorById(g: Game, id: string): Actor | undefined {
  if (id === 'hero') return g.hero
  return g.actors.find(a => a.id === id)
}

function runScene(g: Game) {
  const scene = g.scene!
  if (scene.wait > 0) {
    scene.wait -= DT
    return
  }
  // Actors still walking hold the scene.
  if (g.actors.some(a => a.path?.length) || g.hero.path?.length) {
    moveHeroAlongPath(g)
    return
  }
  while (scene.index < scene.cmds.length) {
    const cmd = scene.cmds[scene.index++]!
    if (!doCmd(g, cmd)) return
    if (g.talk || g.fade || g.phase === 'battle' || g.phase === 'fade' || g.notice || scene.wait > 0) return
  }
  if (g.scene === scene) {
    g.scene = undefined
    if (g.phase === 'scene') g.phase = 'field'
    g.dirty = true
  }
}

function moveHeroAlongPath(g: Game) {
  const hero = g.hero
  const leg = hero.path?.[0]
  if (!leg) return
  hero.dir = leg.dir
  const v = VEC[leg.dir]
  const d = Math.min(1.2, leg.left)
  hero.x += v.x * d
  hero.y += v.y * d
  hero.walk += d
  leg.left -= d
  g.trail.unshift({ x: hero.x, y: hero.y, dir: hero.dir })
  if (g.trail.length > 80) g.trail.length = 80
  if (leg.left <= 0) hero.path!.shift()
  if (!hero.path!.length) hero.walk = 0
}

/** Carries out one step of a scene; false when it must wait first. */
function doCmd(g: Game, cmd: Cmd): boolean {
  if ('say' in cmd) {
    say(g, cmd.say.map(key => `story.${key}`.replace('story.wispMeet', 'wispMeet')), cmd.who)
    return true
  }
  if ('move' in cmd) {
    const actor = actorById(g, cmd.move)
    if (actor) actor.path = cmd.path.map(([dir, n]) => ({ dir, left: n * TILE }))
    return true
  }
  if ('face' in cmd) {
    const actor = actorById(g, cmd.face)
    if (actor) actor.dir = cmd.dir
    return true
  }
  if ('wait' in cmd) {
    g.scene!.wait = cmd.wait
    return true
  }
  if ('spawn' in cmd) {
    g.actors = g.actors.filter(a => a.id !== cmd.spawn)
    g.actors.push({ id: cmd.spawn, look: cmd.look, x: cmd.x * TILE + 8, y: cmd.y * TILE + 10, dir: cmd.dir ?? 'down', walk: 0, timer: 0, float: cmd.look.startsWith('wisp') })
    return true
  }
  if ('remove' in cmd) {
    g.actors = g.actors.filter(a => a.id !== cmd.remove)
    return true
  }
  if ('flag' in cmd) {
    setFlag(g, cmd.flag)
    return true
  }
  if ('join' in cmd) {
    if (!inParty(g, cmd.join)) {
      const level = Math.max(1, Math.round(g.save.party.reduce((s, m) => s + m.level, 0) / g.save.party.length) + (cmd.join === 'mira' ? 0 : 0))
      const member = newMember(cmd.join, level)
      member.weapon = Math.max(0, ...g.save.party.map(m => m.weapon))
      member.armor = Math.max(0, ...g.save.party.map(m => m.armor))
      g.save.party.push(member)
      setFlag(g, cmd.join)
      g.notice = { key: 'heroJoined', values: { hero: cmd.join }, t: 0 }
      g.sounds.push('item')
    }
    return true
  }
  if ('wisp' in cmd) {
    joinWisp(g, cmd.wisp)
    return true
  }
  if ('battle' in cmd) {
    beginBattle(g, cmd.battle, cmd.ground ?? g.map.ground, true, cmd.ally)
    return true
  }
  if ('shake' in cmd) {
    g.shake = cmd.shake
    g.sounds.push('boom')
    return true
  }
  if ('flash' in cmd) {
    g.flash = cmd.flash
    return true
  }
  if ('sound' in cmd) {
    g.sounds.push(cmd.sound)
    return true
  }
  if ('fx' in cmd) {
    const actor = actorById(g, cmd.at)
    if (actor) g.effects.push({ kind: cmd.fx, x: actor.x, y: actor.y - 8, dir: 'down', t: 0, life: 1.2, color: cmd.color })
    return true
  }
  if ('bubble' in cmd) {
    const actor = actorById(g, cmd.at)
    if (actor) actor.bubble = { text: cmd.bubble, t: 1.4 }
    return true
  }
  if ('warp' in cmd) {
    const [map, x, y, dir] = cmd.warp
    fadeOut(g, () => {
      enterMap(g, map, x * TILE + 8, y * TILE + 10, dir)
      fadeIn(g, 0.6)
    }, 0.6)
    return true
  }
  if ('place' in cmd) {
    const [x, y, dir] = cmd.place
    g.hero.x = x * TILE + 8
    g.hero.y = y * TILE + 10
    g.hero.dir = dir
    g.trail = trailBehind(g, g.hero.x, g.hero.y, dir)
    return true
  }
  if ('heal' in cmd) {
    healParty(g)
    return true
  }
  if ('notice' in cmd) {
    g.notice = { key: cmd.notice, t: 0 }
    g.sounds.push('item')
    return true
  }
  if ('rest' in cmd) {
    g.save.rest = { map: g.map.id, x: cmd.rest[0], y: cmd.rest[1] }
    return true
  }
  if ('if' in cmd) {
    const scene = g.scene!
    const branch = has(g, cmd.if) ? cmd.then : cmd.else ?? []
    scene.cmds = [...scene.cmds.slice(0, scene.index), ...branch, ...scene.cmds.slice(scene.index)]
    return true
  }
  if ('gold' in cmd) {
    g.save.gold += cmd.gold
    return true
  }
  if ('item' in cmd) {
    g.save.items[cmd.item] = (g.save.items[cmd.item] ?? 0) + cmd.count
    return true
  }
  if ('end' in cmd) {
    g.phase = 'won'
    g.scene = undefined
    g.dirty = true
    return false
  }
  if ('push' in cmd) {
    // The hero steps back off a trigger.
    g.hero.path = [{ dir: cmd.push, left: TILE * 0.8 }]
    return true
  }
  return true
}

/** The heroes walking behind the leader, where they are drawn: none on the world map. */
export function followers(g: Game): { look: LookId; x: number; y: number; dir: Dir; walk: number }[] {
  if (g.map.theme === 'world') return []
  return g.save.party.slice(1).map((member, i) => {
    const at = g.trail[Math.min(g.trail.length - 1, (i + 1) * 11)]
    if (!at) return { look: member.id, x: g.hero.x, y: g.hero.y, dir: g.hero.dir, walk: 0, hidden: true }
    return { look: member.id, x: at.x, y: at.y, dir: at.dir, walk: g.hero.walk }
  }).filter(f => !(f as { hidden?: boolean }).hidden)
}

/** Night lies over Hollin until the Sanctum's night is over. */
export const isNight = (g: Game) => !has(g, 'sanctumDone') && (g.map.id === 'hollin' || g.map.id === 'home' || g.map.id === 'store' || g.map.id === 'forge')

export const heroElement = (hero: HeroId) => HERO_DATA[hero].element
