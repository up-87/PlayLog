import { Random } from '../random'
import { BUGS, type Critter, FISH, FOSSILS, FRUITS, type Fruit, furniture, inHours, type Looks, priceOf, VILLAGERS } from './data'
import {
  BAG, buildPlaza, buildVillage, CELL, cellAt, heightAt, idx, type Island, isWater, type Item, newDay, type Obj, ROOM, type Save, standAt, surfaceOf, today, villagersOf,
} from './world'

/**
 * Clover Cove's play: walking about a village (one's own, someone else's, or the plaza), the
 * tools (hands, net, rod, shovel), trees to shake, flowers and shells to pick, critters and fish
 * to catch, fossils to dig, neighbours to talk to and give things, furniture to place outside
 * and in the house. Sixty steps a second; what the screen should show or say comes out as events.
 */

export const DT = 1 / 60
export const WALK = 3.6
export const RUN = 6.4
export const ROOM_CELL = 1.5

export type Tool = 'hand' | 'net' | 'rod' | 'shovel'
export const TOOLS: readonly Tool[] = ['hand', 'net', 'rod', 'shovel']
export type Mode = 'home' | 'visit' | 'plaza'
export type Area = 'out' | 'room'
export type Emote = 'wave' | 'happy' | 'heart' | 'sad' | 'dance' | 'sleepy' | 'surprise' | 'music'
export const EMOTES: readonly Emote[] = ['wave', 'happy', 'heart', 'dance', 'music', 'surprise', 'sad', 'sleepy']

export type Act = '' | 'shake' | 'pick' | 'net' | 'cast' | 'reel' | 'dig' | 'hit' | 'sit' | 'emote' | 'plant'
export type Me = { x: number; z: number; y: number; face: number; vx: number; vz: number; walk: number; speed: number; act: Act; actT: number; tool: Tool; emote?: Emote; seat?: number }

export type Bug = { id: number; kind: Critter; x: number; y: number; z: number; hx: number; hz: number; t: number; fled: boolean; life: number }
export type FishShadow = { id: number; kind: Critter; x: number; z: number; face: number; t: number; state: 'swim' | 'come' | 'nibble' | 'bite' | 'flee'; nibbles: number; life: number }
export type Walker = { id: string; looks: Looks; x: number; z: number; face: number; walk: number; speed: number; tx: number; tz: number; wait: number; home: [number, number]; talking: number; think?: string; thinkT: number }
export type Bobber = { x: number; z: number; y: number; t: number; dip: number; fish?: number; state: 'fly' | 'float' | 'bite' }

export type Ev =
  | { k: 'sound'; s: string }
  | { k: 'got'; id: string; n?: number }
  | { k: 'caught'; id: string; first: boolean }
  | { k: 'full' }
  | { k: 'talk'; who: string }
  | { k: 'open'; what: 'shop' | 'board' | 'dock' | 'house' | 'cafe' | 'fountain' | 'nohouse' }
  | { k: 'area'; area: Area }
  | { k: 'cell'; i: number; j: number; o: Obj | null }
  | { k: 'room' }
  | { k: 'say'; key: string }

export type Input = { x: number; y: number; run: boolean; act: boolean }

export type World = {
  mode: Mode
  /** Whose village this is (a name; '' one's own). */
  owner: string
  island: Island
  objs: (Obj | undefined)[]
  /** The player's own village and things. */
  save: Save
  /** The village shown when visiting: its owner's save (their house inside, their neighbours' friendship). */
  host: Save
  area: Area
  me: Me
  bugs: Bug[]
  fish: FishShadow[]
  folk: Walker[]
  bobber?: Bobber
  events: Ev[]
  time: number
  /** Milliseconds since 1970, for the day and the hour; the page's clock unless a test sets it. */
  clock: () => number
  rng: Random
  dirty: boolean
  nextId: number
  /** Where one came out of the house, to go back to. */
  door?: [number, number]
}

export const hourOf = (w: World) => {
  const now = new Date(w.clock())
  return now.getHours() + now.getMinutes() / 60
}

// ── Setting up ───────────────────────────────────────────────────────────────

function gridOf(island: Island, list: [number, number, Obj][]) {
  const objs: (Obj | undefined)[] = Array.from({ length: island.w * island.h })
  for (const [i, j, obj] of list) if (i >= 0 && j >= 0 && i < island.w && j < island.h) objs[idx(island, i, j)] = obj
  return objs
}

/** The world in [mode]: one's own village from [save], someone's from [host], or the plaza. */
export function newWorld(save: Save, mode: Mode = 'home', host?: Save, owner = '', clock: () => number = () => Date.now()): World {
  const shown = mode === 'visit' && host ? host : save
  const built = mode === 'plaza' ? buildPlaza() : buildVillage(shown.seed)
  if (mode === 'home') newDay(save, built.island, today(new Date(clock())), clock())
  const list = mode === 'plaza' ? built.objs : shown.objs
  const island = built.island
  const [sx, sz] = mode === 'visit' ? dockSpot(island) : island.spawn
  const w: World = {
    mode, owner, island, objs: gridOf(island, list), save, host: shown, area: 'out',
    me: { x: sx, z: sz, y: standAt(island, sx, sz), face: Math.PI, vx: 0, vz: 0, walk: 0, speed: 0, act: '', actT: 0, tool: 'hand' },
    bugs: [], fish: [], folk: [], events: [], time: 0, clock, rng: new Random(`${shown.seed}|${clock()}`, 'cove|live'), dirty: mode === 'home', nextId: 1,
  }
  if (mode !== 'plaza') w.folk = villagersOf(shown.seed).map(id => {
    const house = island.blds.find(b => b.id === `vh:${id}`)
    const hx = house ? (house.i + 1) * CELL : island.spawn[0]
    const hz = house ? (house.j + house.h + 0.6) * CELL : island.spawn[1]
    const looks = VILLAGERS.find(each => each.id === id)!.looks
    return { id, looks, x: hx, z: hz, face: 0, walk: 0, speed: 0, tx: hx, tz: hz, wait: 1 + w.rng.next() * 3, home: [hx, hz], talking: 0, thinkT: 0 }
  })
  return w
}

/** Where a visitor comes ashore: at the dock's landward end. */
function dockSpot(island: Island): [number, number] {
  const dock = island.blds.find(b => b.id === 'dock')
  if (!dock) return island.spawn
  return [(dock.i + 0.5) * CELL, (dock.j - 0.5) * CELL]
}

/** The village's things as a list again, for the save. */
export function listObjs(w: World): [number, number, Obj][] {
  const out: [number, number, Obj][] = []
  w.objs.forEach((obj, k) => obj && out.push([k % w.island.w, Math.floor(k / w.island.w), obj]))
  return out
}

/** The save as it should be kept now. */
export function saveOf(w: World): Save {
  if (w.mode === 'home') w.save.objs = listObjs(w)
  return w.save
}

/** Whether things here may be changed: only in one's own village. */
export const mine = (w: World) => w.mode === 'home'

// ── The bag ──────────────────────────────────────────────────────────────────

const STACKS = new Set(['apple', 'pear', 'peach', 'cherry', 'orange', 'coconut', 'shell', 'branch', 'stone', 'iron', 'weed'])
const stackOf = (id: string) => (STACKS.has(id) || id.startsWith('flower:') || id.startsWith('bulb:') ? 10 : 1)

/** Puts [id] in the bag; false when it is full. */
export function give(save: Save, id: string, n = 1): boolean {
  for (let left = n; left > 0; left--) {
    const stack = save.inv.find(item => item && item.id === id && item.n < stackOf(id))
    if (stack) {
      stack.n++
      continue
    }
    const empty = save.inv.findIndex(item => !item)
    if (empty < 0) return false
    save.inv[empty] = { id, n: 1 }
  }
  return true
}

/** Takes one of the bag's slot [slot] out; what it was. */
export function takeOne(save: Save, slot: number): string | undefined {
  const item = save.inv[slot]
  if (!item) return undefined
  item.n--
  if (item.n <= 0) save.inv[slot] = null
  return item.id
}

export const bagFull = (save: Save) => save.inv.every(item => item !== null)
const room = (save: Save) => save.inv.some(item => !item)

function receive(w: World, id: string, n = 1) {
  if (!give(w.save, id, n)) {
    w.events.push({ k: 'full' })
    return false
  }
  w.events.push({ k: 'got', id, n })
  w.dirty = true
  return true
}

/** Sells the whole of bag slot [slot] at Burl's: the clovers it fetched. */
export function sell(save: Save, slot: number): number {
  const item = save.inv[slot]
  if (!item) return 0
  const price = priceOf(item.id) * item.n
  save.inv[slot] = null
  save.clovers += price
  save.stats.sold = (save.stats.sold ?? 0) + price
  return price
}

/** Buys [id] (a bag id) for [price]; false when short of clovers or room. */
export function buy(save: Save, id: string, price: number): boolean {
  if (save.clovers < price || !room(save)) return false
  save.clovers -= price
  give(save, id)
  return true
}

// ── Where things are ─────────────────────────────────────────────────────────

/** The cell one faces: the one a step ahead. */
export function facing(w: World): [number, number] {
  const reach = w.area === 'room' ? ROOM_CELL * 0.8 : CELL * 0.75
  const size = w.area === 'room' ? ROOM_CELL : CELL
  return [Math.floor((w.me.x + Math.sin(w.me.face) * reach) / size), Math.floor((w.me.z + Math.cos(w.me.face) * reach) / size)]
}

export const objAt = (w: World, i: number, j: number) => (i >= 0 && j >= 0 && i < w.island.w && j < w.island.h ? w.objs[idx(w.island, i, j)] : undefined)

function setObj(w: World, i: number, j: number, obj: Obj | undefined) {
  w.objs[idx(w.island, i, j)] = obj
  w.dirty = true
  w.events.push({ k: 'cell', i, j, o: obj ?? null })
}

/** Takes a change another sent (the village's owner, while one visits). */
export function applyCell(w: World, i: number, j: number, obj: Obj | null) {
  if (i < 0 || j < 0 || i >= w.island.w || j >= w.island.h) return
  w.objs[idx(w.island, i, j)] = obj ?? undefined
}

const SOLID_OBJ = (obj: Obj | undefined) => !!obj && (obj.t === 'tree' || obj.t === 'rock' || (obj.t === 'f' && !furniture(obj.id)?.flat))

/** Whether one can stand at [x], [z] outside, coming from height [from]. */
export function walkable(w: World, x: number, z: number, from: number): boolean {
  const island = w.island
  const i = Math.floor(x / CELL)
  const j = Math.floor(z / CELL)
  const cell = cellAt(island, i, j)
  if (!cell) return false
  if (isWater(cell.k)) {
    // The dock and the pier stand in the sea.
    const b = island.bldAt[idx(island, i, j)]!
    return b >= 0 && island.blds[b]!.id === 'dock'
  }
  const b = island.bldAt[idx(island, i, j)]!
  if (b >= 0 && island.blds[b]!.id !== 'dock') return false
  if (SOLID_OBJ(w.objs[idx(island, i, j)])) {
    // Trees stand only at their trunk.
    const obj = w.objs[idx(island, i, j)]!
    const r = obj.t === 'tree' ? 0.55 : obj.t === 'rock' ? 0.75 : 0.7
    if (Math.hypot(x - (i + 0.5) * CELL, z - (j + 0.5) * CELL) < r) return false
  }
  return standAt(island, x, z) <= from + 0.55
}

function roomWalkable(w: World, x: number, z: number): boolean {
  const size = ROOM * ROOM_CELL
  if (x < 0.35 || z < 0.5 || x > size - 0.35) return false
  if (z > size - 0.35) return Math.abs(x - size / 2) < ROOM_CELL
  const i = Math.floor(x / ROOM_CELL)
  const j = Math.floor(z / ROOM_CELL)
  const owner = w.mode === 'visit' ? w.host : w.save
  return !owner.room.items.some(([fi, fj, id]) => fi === i && fj === j && !furniture(id)?.flat)
}

// ── Each step ────────────────────────────────────────────────────────────────

export function step(w: World, input: Input, yaw: number) {
  w.events = []
  w.time += DT
  const me = w.me
  if (me.actT > 0) me.actT -= DT
  if (me.actT <= 0 && me.act !== 'sit' && me.act !== 'cast' && me.act !== 'emote') me.act = ''
  if (me.act === 'emote' && me.actT <= 0) {
    me.act = ''
    me.emote = undefined
  }
  // Walking, the stick turned by the camera.
  const len = Math.min(1, Math.hypot(input.x, input.y))
  const busy = me.act === 'net' || me.act === 'dig' || me.act === 'hit' || me.act === 'shake' || me.act === 'pick' || me.act === 'reel' || me.act === 'plant'
  let speed = 0
  if (len > 0.15 && !busy) {
    if (me.act === 'sit' || me.act === 'cast' || me.act === 'emote') {
      if (me.act === 'cast') reelIn(w, false)
      me.act = ''
      me.emote = undefined
    }
    const sx = input.x / Math.max(1, len)
    const sy = input.y / Math.max(1, len)
    // The camera looks along (sin yaw, cos yaw); its right is (−cos yaw, sin yaw).
    const dx = Math.sin(yaw) * -sy - Math.cos(yaw) * sx
    const dz = Math.cos(yaw) * -sy + Math.sin(yaw) * sx
    const want = Math.atan2(dx, dz)
    let turn = want - me.face
    turn = Math.atan2(Math.sin(turn), Math.cos(turn))
    me.face += turn * Math.min(1, DT * 14)
    speed = (input.run ? RUN : WALK) * len
  }
  me.speed += (speed - me.speed) * Math.min(1, DT * 10)
  me.vx = Math.sin(me.face) * me.speed
  me.vz = Math.cos(me.face) * me.speed
  if (me.speed > 0.05) move(w, me.vx * DT, me.vz * DT)
  me.walk += (me.speed * DT) / 0.9
  if (w.area === 'out') {
    const ground = standAt(w.island, me.x, me.z)
    me.y = ground < me.y - 0.05 ? Math.max(ground, me.y - DT * 9) : ground
  } else me.y = 0
  if (input.act) act(w)
  if (me.act === 'net' && Math.abs(me.actT - 0.22) < DT / 2) netSwing(w)
  if (me.act === 'dig' && Math.abs(me.actT - 0.2) < DT / 2) digHit(w)
  if (me.act === 'hit' && Math.abs(me.actT - 0.2) < DT / 2) rockHit(w)
  if (w.area === 'out') {
    stepBugs(w)
    stepFish(w)
    stepBobber(w)
    stepFolk(w)
  } else stepFolk(w)
}

function move(w: World, dx: number, dz: number) {
  const me = w.me
  const ok = (x: number, z: number) => {
    if (w.area === 'room') return roomWalkable(w, x, z)
    const r = 0.32
    return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([ox, oz]) => walkable(w, x + ox!, z + oz!, me.y))
  }
  if (ok(me.x + dx, me.z + dz)) {
    me.x += dx
    me.z += dz
  } else if (ok(me.x + dx, me.z)) me.x += dx
  else if (ok(me.x, me.z + dz)) me.z += dz
  if (w.area === 'room' && me.z > ROOM * ROOM_CELL - 0.4) leaveRoom(w)
  // Neighbours are not walked through.
  if (w.area === 'out') for (const each of w.folk) {
    const d = Math.hypot(me.x - each.x, me.z - each.z)
    if (d < 0.7 && d > 0.001) {
      me.x += ((me.x - each.x) / d) * (0.7 - d)
      me.z += ((me.z - each.z) / d) * (0.7 - d)
    }
  }
}

// ── Doing things ─────────────────────────────────────────────────────────────

/** What the act button would do now, for its label: talk, open, shake, pick, … */
export function actionOf(w: World): string | undefined {
  const me = w.me
  if (me.act === 'cast') return w.bobber?.state === 'bite' ? 'reel' : 'reelIn'
  if (w.area === 'room') {
    const [i, j] = facing(w)
    const item = roomItem(w, i, j)
    if (item) return furniture(item[2])?.sit ? 'sit' : mine(w) ? 'pickUp' : undefined
    return undefined
  }
  const walker = folkAhead(w)
  if (walker) return 'talk'
  const [i, j] = facing(w)
  const b = bldAhead(w, i, j)
  if (b) return b.id === 'board' ? 'read' : b.id === 'dock' ? 'sail' : b.id === 'fountain' ? 'wish' : 'enter'
  const obj = objAt(w, i, j)
  switch (me.tool) {
    case 'net': return 'swing'
    case 'rod': return waterAhead(w) ? 'cast' : undefined
    case 'shovel': return obj?.t === 'rock' ? 'hit' : obj?.t === 'hole' ? 'fill' : !obj || obj.t === 'crack' ? 'dig' : undefined
  }
  if (!obj) return undefined
  if (obj.t === 'tree') return 'shake'
  if (obj.t === 'f') return furniture(obj.id)?.sit ? 'sit' : mine(w) ? 'pickUp' : undefined
  if (obj.t === 'flower' || obj.t === 'weed' || obj.t === 'shell') return mine(w) ? 'pick' : undefined
  return undefined
}

function folkAhead(w: World): Walker | undefined {
  const me = w.me
  if (w.area !== 'out') return undefined
  let best: Walker | undefined
  let bestD = 2.1
  for (const each of w.folk) {
    const d = Math.hypot(each.x - me.x, each.z - me.z)
    const ahead = (each.x - me.x) * Math.sin(me.face) + (each.z - me.z) * Math.cos(me.face)
    if (d < bestD && ahead > -0.2) {
      best = each
      bestD = d
    }
  }
  return best
}

function bldAhead(w: World, i: number, j: number) {
  const k = cellAt(w.island, i, j) ? w.island.bldAt[idx(w.island, i, j)]! : -1
  if (k < 0) return undefined
  const b = w.island.blds[k]!
  // Houses are entered from the front only.
  if (b.id === 'house' || b.id.startsWith('vh:') || b.id === 'shop' || b.id === 'stall' || b.id === 'cafe') return j === b.j + b.h - 1 && w.me.z > (b.j + b.h) * CELL - 0.2 ? b : undefined
  if (b.id === 'dock') return w.me.z < (b.j + 0.5) * CELL + 1.5 || w.island.kind === 'plaza' ? b : undefined
  return b
}

function waterAhead(w: World): [number, number] | undefined {
  const me = w.me
  for (let d = 2; d <= 5.5; d += 0.5) {
    const x = me.x + Math.sin(me.face) * d
    const z = me.z + Math.cos(me.face) * d
    const cell = cellAt(w.island, Math.floor(x / CELL), Math.floor(z / CELL))
    if (cell && isWater(cell.k)) {
      const b = w.island.bldAt[idx(w.island, Math.floor(x / CELL), Math.floor(z / CELL))]!
      if (b < 0) return [x, z]
    }
  }
  return undefined
}

function act(w: World) {
  const me = w.me
  if (me.act === 'cast') {
    reelIn(w, true)
    return
  }
  if (me.act && me.act !== 'sit' && me.act !== 'emote') return
  if (me.act === 'sit') {
    me.act = ''
    return
  }
  if (w.area === 'room') return roomAct(w)
  const walker = folkAhead(w)
  if (walker) {
    walker.talking = 4
    walker.face = Math.atan2(me.x - walker.x, me.z - walker.z)
    me.face = Math.atan2(walker.x - me.x, walker.z - me.z)
    w.events.push({ k: 'talk', who: walker.id })
    return
  }
  const [i, j] = facing(w)
  const b = bldAhead(w, i, j)
  if (b) {
    if (b.id === 'house') {
      enterRoom(w)
      return
    }
    if (b.id.startsWith('vh:')) {
      w.events.push({ k: 'say', key: 'notHome' })
      return
    }
    const what = b.id === 'shop' || b.id === 'stall' ? 'shop' : b.id === 'board' ? 'board' : b.id === 'dock' ? 'dock' : b.id === 'cafe' ? 'cafe' : b.id === 'fountain' ? 'fountain' : undefined
    if (what) w.events.push({ k: 'open', what })
    return
  }
  const obj = objAt(w, i, j)
  switch (me.tool) {
    case 'net':
      me.act = 'net'
      me.actT = 0.45
      w.events.push({ k: 'sound', s: 'swing' })
      return
    case 'rod': {
      const spot = waterAhead(w)
      if (!spot) return
      me.act = 'cast'
      me.actT = 0
      w.bobber = { x: spot[0], z: spot[1], y: me.y + 1.6, t: 0, dip: 0, state: 'fly' }
      w.events.push({ k: 'sound', s: 'whip' })
      return
    }
    case 'shovel':
      if (obj?.t === 'rock') {
        me.act = 'hit'
        me.actT = 0.4
        return
      }
      if (obj && obj.t !== 'crack' && obj.t !== 'hole') return
      me.act = 'dig'
      me.actT = 0.4
      return
  }
  if (!obj) return
  if (obj.t === 'tree') {
    me.act = 'shake'
    me.actT = 0.6
    shake(w, i, j, obj)
    return
  }
  if (obj.t === 'f' && furniture(obj.id)?.sit) {
    me.act = 'sit'
    me.x = (i + 0.5) * CELL
    me.z = (j + 0.5) * CELL
    me.face = (obj.r * Math.PI) / 2
    return
  }
  if (!mine(w)) return
  if (obj.t === 'flower' || obj.t === 'weed' || obj.t === 'shell' || obj.t === 'f') {
    const id = obj.t === 'flower' ? `flower:${obj.c}` : obj.t === 'f' ? `f:${obj.id}` : obj.t
    if (!room(w.save) && !(obj.t !== 'f' && w.save.inv.some(item => item?.id === id && item.n < 10))) {
      w.events.push({ k: 'full' })
      return
    }
    me.act = 'pick'
    me.actT = 0.3
    setObj(w, i, j, undefined)
    receive(w, id)
    w.save.stats[obj.t] = (w.save.stats[obj.t] ?? 0) + 1
    w.events.push({ k: 'sound', s: 'pop' })
  }
}

/** A tree shaken: its fruit falls (in one's own village), now and then a branch. */
function shake(w: World, i: number, j: number, obj: Extract<Obj, { t: 'tree' }>) {
  w.events.push({ k: 'sound', s: 'bounce' })
  if (!mine(w)) return
  const now = w.clock()
  const fruit = obj.f === 'palm' ? 'coconut' : (FRUITS as readonly string[]).includes(obj.f) ? obj.f : undefined
  if (fruit && (!obj.at || obj.at < now)) {
    obj.at = now + 86_400_000
    setObj(w, i, j, obj)
    receive(w, fruit, 3)
    w.save.stats.fruit = (w.save.stats.fruit ?? 0) + 3
  } else if (w.rng.next() < 0.25) receive(w, 'branch')
}

function netSwing(w: World) {
  const me = w.me
  for (const bug of w.bugs) {
    const dx = bug.x - me.x
    const dz = bug.z - me.z
    const d = Math.hypot(dx, dz)
    const ahead = (dx * Math.sin(me.face) + dz * Math.cos(me.face)) / Math.max(0.01, d)
    if (d < 2.4 && ahead > 0.3 && bug.y - me.y < 3) {
      w.bugs = w.bugs.filter(each => each !== bug)
      catchIt(w, `bug:${bug.kind.id}`)
      return
    }
  }
  w.events.push({ k: 'sound', s: 'whip' })
}

function catchIt(w: World, id: string) {
  if (!give(w.save, id)) {
    w.events.push({ k: 'full' })
    return
  }
  const first = !w.save.book.includes(id)
  if (first) w.save.book.push(id)
  w.save.stats[id.split(':')[0]!] = (w.save.stats[id.split(':')[0]!] ?? 0) + 1
  w.dirty = true
  w.events.push({ k: 'caught', id, first }, { k: 'sound', s: first ? 'secret' : 'item' })
}

function digHit(w: World) {
  const [i, j] = facing(w)
  const cell = cellAt(w.island, i, j)
  if (!cell || isWater(cell.k) || cell.k === 'ramp' || cell.k === 'bridge' || cell.k === 'paved' || w.island.bldAt[idx(w.island, i, j)]! >= 0) return
  const obj = objAt(w, i, j)
  w.events.push({ k: 'sound', s: 'drop' })
  if (!mine(w)) return
  if (obj?.t === 'crack') {
    if (!give(w.save, `fossil:${obj.fossil}`)) {
      w.events.push({ k: 'full' })
      return
    }
    const first = !w.save.book.includes(`fossil:${obj.fossil}`)
    if (first) w.save.book.push(`fossil:${obj.fossil}`)
    w.events.push({ k: 'caught', id: `fossil:${obj.fossil}`, first })
    setObj(w, i, j, { t: 'hole', at: w.clock() })
  } else if (obj?.t === 'hole') setObj(w, i, j, undefined)
  else if (!obj) setObj(w, i, j, { t: 'hole', at: w.clock() })
}

function rockHit(w: World) {
  const [i, j] = facing(w)
  const obj = objAt(w, i, j)
  if (obj?.t !== 'rock') return
  w.events.push({ k: 'sound', s: 'hit' })
  if (!mine(w) || obj.hits >= 3) return
  obj.hits++
  setObj(w, i, j, obj)
  const roll = w.rng.next()
  if (roll < 0.15) {
    w.save.clovers += 100 * obj.hits
    w.events.push({ k: 'got', id: 'clovers', n: 100 * obj.hits })
  } else receive(w, roll < 0.4 ? 'iron' : 'stone')
}

/** Puts bag slot [slot] down in front: furniture, a flower, a sapling (a fruit grows a tree), a bulb. */
export function placeFromBag(w: World, slot: number): boolean {
  const item = w.save.inv[slot]
  if (!item || !mine(w)) return false
  const [i, j] = facing(w)
  if (w.area === 'room') {
    if (!item.id.startsWith('f:') || i < 0 || j < 0 || i >= ROOM || j >= ROOM) return false
    if (roomItem(w, i, j)) return false
    const id = takeOne(w.save, slot)!
    w.save.room.items.push([i, j, id.slice(2), Math.round(((w.me.face + Math.PI) / (Math.PI / 2)) % 4 + 4) % 4])
    w.dirty = true
    w.events.push({ k: 'room' }, { k: 'sound', s: 'place' })
    return true
  }
  const cell = cellAt(w.island, i, j)
  const obj = objAt(w, i, j)
  if (!cell || isWater(cell.k) || cell.k === 'ramp' || cell.k === 'bridge' || w.island.bldAt[idx(w.island, i, j)]! >= 0) return false
  if (obj && obj.t !== 'hole') return false
  if (Math.hypot(w.me.x - (i + 0.5) * CELL, w.me.z - (j + 0.5) * CELL) < 0.9) return false
  const id = item.id
  let made: Obj | undefined
  if (id.startsWith('f:')) made = { t: 'f', id: id.slice(2), r: Math.round(((w.me.face + Math.PI) / (Math.PI / 2)) % 4 + 4) % 4 }
  else if (id.startsWith('flower:')) made = { t: 'flower', c: Number(id.slice(7)) || 0 }
  else if (id.startsWith('bulb:')) made = { t: 'bulb', c: Number(id.slice(5)) || 0, at: w.clock() }
  else if ((FRUITS as readonly string[]).includes(id) || id === 'sapling') made = { t: 'sapling', f: (id === 'sapling' ? 'apple' : id) as Fruit, at: w.clock() }
  else if (id === 'coconut' && cell.k === 'sand') made = { t: 'sapling', f: 'coconut' as Fruit, at: w.clock() }
  if (!made) return false
  takeOne(w.save, slot)
  setObj(w, i, j, made)
  w.me.act = 'plant'
  w.me.actT = 0.3
  w.events.push({ k: 'sound', s: 'place' })
  return true
}

// ── Fishing ──────────────────────────────────────────────────────────────────

function stepBobber(w: World) {
  const b = w.bobber
  if (!b) return
  b.t += DT
  const cell = cellAt(w.island, Math.floor(b.x / CELL), Math.floor(b.z / CELL))
  const surface = surfaceOf(cell) ?? 0
  if (b.state === 'fly') {
    b.y += (surface - b.y) * Math.min(1, DT * 8)
    if (b.t > 0.35) {
      b.state = 'float'
      b.y = surface
      w.events.push({ k: 'sound', s: 'drop' })
    }
    return
  }
  b.y = surface
  b.dip *= Math.exp(-DT * 6)
  if (b.state === 'bite' && b.t > 0.75) {
    // Too slow: it got away.
    const fish = w.fish.find(each => each.id === b.fish)
    if (fish) fish.state = 'flee'
    b.state = 'float'
    b.fish = undefined
    b.t = 0
  }
}

function reelIn(w: World, pressed: boolean) {
  const b = w.bobber
  const me = w.me
  if (b && pressed && b.state === 'bite') {
    const fish = w.fish.find(each => each.id === b.fish)
    if (fish) {
      w.fish = w.fish.filter(each => each !== fish)
      catchIt(w, `fish:${fish.kind.id}`)
    }
  } else if (b) {
    const fish = w.fish.find(each => each.id === b.fish || (each.state !== 'swim' && each.state !== 'flee'))
    if (fish) fish.state = 'flee'
  }
  w.bobber = undefined
  me.act = 'reel'
  me.actT = 0.3
}

// ── Critters and fish ────────────────────────────────────────────────────────

const habitatOf = (w: World, x: number, z: number): 'sea' | 'river' | 'pond' | undefined => {
  const cell = cellAt(w.island, Math.floor(x / CELL), Math.floor(z / CELL))
  if (!cell) return 'sea'
  if (cell.k === 'sea') return 'sea'
  if (cell.k === 'river' || cell.k === 'bridge') return 'river'
  if (cell.k === 'pond') return 'pond'
  return undefined
}

function pickCritter(w: World, list: readonly Critter[], where: (c: Critter) => boolean): Critter | undefined {
  const hour = Math.floor(hourOf(w))
  const can = list.filter(c => inHours(hour, c.hours) && where(c))
  if (!can.length) return undefined
  const weights = can.map(c => [8, 4, 2, 0.7][c.rare - 1]!)
  let roll = w.rng.next() * weights.reduce((a, b) => a + b, 0)
  for (let k = 0; k < can.length; k++) {
    roll -= weights[k]!
    if (roll <= 0) return can[k]
  }
  return can[0]
}

function stepBugs(w: World) {
  const me = w.me
  if (w.bugs.length < 6 && w.rng.next() < DT * 0.6) {
    // A spot round the player: by a flower, a tree, in the air or on the ground.
    const a = w.rng.next() * Math.PI * 2
    const r = 7 + w.rng.next() * 12
    const x = me.x + Math.cos(a) * r
    const z = me.z + Math.sin(a) * r
    const i = Math.floor(x / CELL)
    const j = Math.floor(z / CELL)
    const cell = cellAt(w.island, i, j)
    const obj = objAt(w, i, j)
    if (cell && !isWater(cell.k)) {
      const where = obj?.t === 'flower' ? 'flower' : obj?.t === 'tree' && obj.f !== 'palm' ? 'tree' : !obj ? (w.rng.next() < 0.5 ? 'air' : 'ground') : undefined
      const kind = where && pickCritter(w, BUGS, c => c.where === where)
      if (kind) {
        const g = heightAt(w.island, x, z)
        w.bugs.push({ id: w.nextId++, kind, x: (i + 0.5) * CELL, y: g + (where === 'tree' ? 1.6 : where === 'ground' ? 0.1 : 0.9), z: (j + 0.5) * CELL + (where === 'tree' ? 0.5 : 0), hx: (i + 0.5) * CELL, hz: (j + 0.5) * CELL, t: w.rng.next() * 9, fled: false, life: 50 + w.rng.next() * 60 })
      }
    }
  }
  for (const bug of w.bugs) {
    bug.t += DT
    bug.life -= DT
    const d = Math.hypot(bug.x - me.x, bug.z - me.z)
    // Running near frightens them off; a careful walk does not.
    if (d < 3.6 && me.speed > WALK * 0.75 && bug.kind.where !== 'tree') bug.fled = true
    if (bug.fled) {
      bug.x += ((bug.x - me.x) / Math.max(0.1, d)) * DT * 6
      bug.z += ((bug.z - me.z) / Math.max(0.1, d)) * DT * 6
      bug.y += DT * 3
      bug.life = Math.min(bug.life, 2)
      continue
    }
    const where = bug.kind.where
    if (where === 'air' || where === 'flower') {
      const range = where === 'air' ? 2.5 : 0.6
      const g = heightAt(w.island, bug.hx, bug.hz)
      bug.x = bug.hx + Math.sin(bug.t * 0.7 + bug.id) * range
      bug.z = bug.hz + Math.cos(bug.t * 0.53 + bug.id * 2) * range
      bug.y = g + (where === 'flower' ? 0.45 + Math.abs(Math.sin(bug.t * 1.3)) * 0.5 : 1 + Math.sin(bug.t * 1.1) * 0.5)
    } else if (where === 'ground') {
      if (Math.floor(bug.t * 0.7) !== Math.floor((bug.t - DT) * 0.7)) {
        bug.hx += (w.rng.next() - 0.5) * 1.2
        bug.hz += (w.rng.next() - 0.5) * 1.2
      }
      bug.x += (bug.hx - bug.x) * DT * 3
      bug.z += (bug.hz - bug.z) * DT * 3
      bug.y = heightAt(w.island, bug.x, bug.z) + 0.05
    }
  }
  w.bugs = w.bugs.filter(bug => bug.life > 0 && Math.hypot(bug.x - me.x, bug.z - me.z) < 36)
}

function stepFish(w: World) {
  const me = w.me
  if (w.fish.length < 7 && w.rng.next() < DT * 0.8) {
    const a = w.rng.next() * Math.PI * 2
    const r = 5 + w.rng.next() * 16
    const x = me.x + Math.cos(a) * r
    const z = me.z + Math.sin(a) * r
    const where = habitatOf(w, x, z)
    const cell = cellAt(w.island, Math.floor(x / CELL), Math.floor(z / CELL))
    const deep = where === 'sea' ? heightAt(w.island, x, z) < -0.8 : true
    if (where && deep && cell?.k !== 'bridge' && w.island.bldAt[idx(w.island, Math.floor(x / CELL), Math.floor(z / CELL))]! < 0) {
      const kind = pickCritter(w, FISH, c => c.where === where)
      if (kind) w.fish.push({ id: w.nextId++, kind, x, z, face: w.rng.next() * 6.28, t: 0, state: 'swim', nibbles: 0, life: 60 + w.rng.next() * 60 })
    }
  }
  const b = w.bobber
  for (const fish of w.fish) {
    fish.t += DT
    fish.life -= DT
    const home = habitatOf(w, fish.x, fish.z)
    let speed = 0.6
    if (fish.state === 'swim') {
      fish.face += Math.sin(fish.t * 0.8 + fish.id) * DT * 0.9
      if (b && b.state === 'float' && !b.fish && Math.hypot(b.x - fish.x, b.z - fish.z) < 5.5 && w.rng.next() < DT * 1.2) {
        fish.state = 'come'
        b.fish = fish.id
      }
    } else if (fish.state === 'come' && b) {
      const want = Math.atan2(b.x - fish.x, b.z - fish.z)
      fish.face += Math.atan2(Math.sin(want - fish.face), Math.cos(want - fish.face)) * Math.min(1, DT * 4)
      speed = 0.9
      const d = Math.hypot(b.x - fish.x, b.z - fish.z)
      if (d < 0.35 + (fish.kind.size ?? 2) * 0.12) {
        fish.state = 'nibble'
        fish.t = 0
        fish.nibbles = 1 + w.rng.int(3)
      }
    } else if (fish.state === 'nibble' && b) {
      speed = 0
      if (fish.t > 1.1) {
        fish.t = 0
        if (fish.nibbles-- > 0) {
          b.dip = 0.12
          w.events.push({ k: 'sound', s: 'tick' })
        } else {
          fish.state = 'bite'
          b.state = 'bite'
          b.t = 0
          b.dip = 0.5
          w.events.push({ k: 'sound', s: 'pop' })
        }
      }
    } else if (fish.state === 'bite') speed = 0
    else if (fish.state === 'flee') {
      speed = 4
      fish.life = Math.min(fish.life, 1.5)
    }
    if ((fish.state === 'come' || fish.state === 'nibble' || fish.state === 'bite') && (!b || b.fish !== fish.id)) fish.state = 'flee'
    const nx = fish.x + Math.sin(fish.face) * speed * DT
    const nz = fish.z + Math.cos(fish.face) * speed * DT
    if (habitatOf(w, nx, nz) === home && (home !== 'sea' || heightAt(w.island, nx, nz) < -0.6)) {
      fish.x = nx
      fish.z = nz
    } else fish.face += Math.PI * 0.7
  }
  w.fish = w.fish.filter(fish => fish.life > 0 && Math.hypot(fish.x - me.x, fish.z - me.z) < 40)
}

// ── Neighbours ───────────────────────────────────────────────────────────────

function stepFolk(w: World) {
  for (const each of w.folk) {
    if (each.thinkT > 0) each.thinkT -= DT
    else if (w.rng.next() < DT * 0.05) {
      each.think = w.rng.pick(['music', 'happy', 'sleepy', 'heart'])
      each.thinkT = 3
    }
    if (each.talking > 0) {
      each.talking -= DT
      each.speed = 0
      continue
    }
    const d = Math.hypot(each.tx - each.x, each.tz - each.z)
    if (d < 0.3) {
      each.speed = 0
      each.wait -= DT
      if (each.wait <= 0) {
        // A new spot to stroll to, not far from home; asleep at home at night.
        const night = hourOf(w) < 6 || hourOf(w) >= 22
        const r = night ? 0.5 : 9
        each.tx = each.home[0] + (w.rng.next() - 0.5) * 2 * r
        each.tz = each.home[1] + (w.rng.next() - 0.2) * 2 * r * 0.8
        each.wait = 2 + w.rng.next() * 6
        if (!walkable(w, each.tx, each.tz, heightAt(w.island, each.x, each.z) + 0.2)) {
          each.tx = each.x
          each.tz = each.z
        }
      }
    } else {
      const want = Math.atan2(each.tx - each.x, each.tz - each.z)
      each.face += Math.atan2(Math.sin(want - each.face), Math.cos(want - each.face)) * Math.min(1, DT * 6)
      each.speed = 2
      const nx = each.x + Math.sin(each.face) * each.speed * DT
      const nz = each.z + Math.cos(each.face) * each.speed * DT
      const from = heightAt(w.island, each.x, each.z)
      if (walkable(w, nx, nz, from) && Math.hypot(nx - w.me.x, nz - w.me.z) > 0.7) {
        each.x = nx
        each.z = nz
      } else {
        each.tx = each.x
        each.tz = each.z
      }
    }
    each.walk += (each.speed * DT) / 0.7
  }
}

/** A gift to neighbour [who] from bag slot [slot]: what they thought of it, and anything they gave back. */
export function giftTo(w: World, who: string, slot: number): { liked: 'love' | 'like' | 'meh'; back?: string } | undefined {
  const id = takeOne(w.save, slot)
  if (!id) return undefined
  const price = priceOf(id)
  const liked = id.startsWith('f:') || price >= 800 ? 'love' : price >= 150 ? 'like' : 'meh'
  const key = w.mode === 'home' ? who : `${w.owner}:${who}`
  const before = w.save.friends[key] ?? 0
  w.save.friends[key] = before + (liked === 'love' ? 3 : liked === 'like' ? 2 : 1)
  w.dirty = true
  // Every few gifts, something back: furniture not sold in the shop now and then.
  let back: string | undefined
  if (Math.floor(w.save.friends[key]! / 6) > Math.floor(before / 6)) {
    const rare = ['tank', 'snowman', 'hammock', 'telescope', 'pinwheel']
    back = `f:${w.rng.next() < 0.5 ? w.rng.pick(rare) : w.rng.pick(['chair', 'lamp', 'clock', 'plant', 'stool'])}`
    if (!give(w.save, back)) back = undefined
  }
  return { liked, back }
}

/** How a neighbour feels about the player: 0 (strangers) to 4 (best friends). */
export function friendship(w: World, who: string): number {
  const key = w.mode === 'home' ? who : `${w.owner}:${who}`
  const n = w.save.friends[key] ?? 0
  return n >= 30 ? 4 : n >= 16 ? 3 : n >= 7 ? 2 : n >= 2 ? 1 : 0
}

/** Talking counts once a day towards friendship. */
export function talkedTo(w: World, who: string) {
  const key = w.mode === 'home' ? who : `${w.owner}:${who}`
  const day = today(new Date(w.clock()))
  if (w.save.talked[key] === day) return
  w.save.talked[key] = day
  w.save.friends[key] = (w.save.friends[key] ?? 0) + 1
  w.dirty = true
}

// ── The house ────────────────────────────────────────────────────────────────

function enterRoom(w: World) {
  w.door = [w.me.x, w.me.z]
  w.area = 'room'
  w.me.x = (ROOM * ROOM_CELL) / 2
  w.me.z = ROOM * ROOM_CELL - 1
  w.me.face = Math.PI
  w.bobber = undefined
  w.events.push({ k: 'area', area: 'room' }, { k: 'sound', s: 'door' })
}

export function leaveRoom(w: World) {
  const house = w.island.blds.find(b => b.id === 'house')!
  w.area = 'out'
  const [x, z] = w.door ?? [(house.i + 1) * CELL, (house.j + house.h + 0.5) * CELL]
  w.me.x = x
  w.me.z = Math.max(z, (house.j + house.h) * CELL + 0.6)
  w.me.face = 0
  w.events.push({ k: 'area', area: 'out' }, { k: 'sound', s: 'door' })
}

function roomItem(w: World, i: number, j: number) {
  const owner = w.mode === 'visit' ? w.host : w.save
  return owner.room.items.find(([fi, fj]) => fi === i && fj === j)
}

function roomAct(w: World) {
  const [i, j] = facing(w)
  const item = roomItem(w, i, j)
  if (!item) return
  if (furniture(item[2])?.sit) {
    w.me.act = 'sit'
    w.me.x = (i + 0.5) * ROOM_CELL
    w.me.z = (j + 0.5) * ROOM_CELL
    w.me.face = (item[3] * Math.PI) / 2
    return
  }
  if (!mine(w)) return
  if (!give(w.save, `f:${item[2]}`)) {
    w.events.push({ k: 'full' })
    return
  }
  w.save.room.items = w.save.room.items.filter(each => each !== item)
  w.dirty = true
  w.events.push({ k: 'room' }, { k: 'got', id: `f:${item[2]}` }, { k: 'sound', s: 'pop' })
}

/** Starts emote [emote]: shown over the head a few seconds. */
export function emote(w: World, which: Emote) {
  if (w.me.act === 'cast') reelIn(w, false)
  w.me.act = 'emote'
  w.me.emote = which
  w.me.actT = which === 'dance' ? 4 : 2.2
}

/** What the fossils, fish and critters list holds, for the field book. */
export const BOOK = { bug: BUGS.map(b => b.id), fish: FISH.map(f => f.id), fossil: FOSSILS.map(f => f.id) }

/** Applies a gift another player sent: into the bag, if there is room. */
export function receiveGift(w: World, id: string): boolean {
  if (!give(w.save, id)) return false
  w.dirty = true
  return true
}

export { BAG }
export type { Item }

/** Hangs wallpaper or lays a floor from bag slot [slot], in one's own house; the old one goes into the bag. */
export function decorate(w: World, slot: number): boolean {
  const item = w.save.inv[slot]
  if (!item || !mine(w) || w.area !== 'room') return false
  const [kind, n] = item.id.split(':') as [string, string]
  if (kind !== 'wall' && kind !== 'floor') return false
  takeOne(w.save, slot)
  const old = w.save.room[kind]
  w.save.room[kind] = Number(n) || 0
  give(w.save, `${kind}:${old}`)
  w.dirty = true
  w.events.push({ k: 'room' }, { k: 'sound', s: 'place' })
  return true
}
