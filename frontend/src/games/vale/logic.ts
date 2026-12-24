import { Random } from '../random'
import type { Level } from '../registry'
import { type Area, type AreaId, AREAS, type ChestSpot, type FoeKind, groundOf, type Holds, isLow, isSolid, type Person, shapesOf, type Sign, solidAt, TILE } from './world'

/**
 * Ember Vale: a 3D adventure with sword and shield. Rook lives in Emberford; the elder gives a
 * sword and a shield and sends Rook into the Rootdeep Hollow under the great tree for the Ember
 * Seed, which the Thornmother keeps. A boulder bars the door in the tree's roots, so first Rook
 * climbs to the old quarry in the Highlands for its bombs. The hero walks where the stick points
 * (as the camera looks), jumps, rolls (and jumps out of a roll, far), slashes (three in a row; held
 * and let go, a spin), raises the shield, locks on to a foe to circle it, and uses an item: the
 * slingshot, bombs or the boomerang. Positions are in metres: x east, z south, y up.
 */

export const DT = 1 / 60
export const HERO_R = 0.7
export const WALK = 7
/** Rook's speed once a walk has become a run. */
export const RUN = 10.5
export const GRAVITY = 30
export const JUMP = 10
export const ROLL = 12.5
/** The steepest ground one walks up: rise over run. */
export const SLOPE = 0.55
/** The highest edge one steps up onto without a jump. */
export const STEP = 0.5
/** The save's layout; a save of another one starts afresh. */
export const SAVE_VERSION = 2

export type Item = 'sling' | 'bombs' | 'rang'
export const ITEMS: readonly Item[] = ['sling', 'bombs', 'rang']

/** What is kept between visits: where Rook is, what Rook has, and what has been done. */
export type Progress = {
  v: number
  area: AreaId
  x: number
  z: number
  face: number
  hp: number
  max: number
  embers: number
  keys: number
  bigKey: boolean
  sword: boolean
  sling: boolean
  seeds: number
  bombBag: boolean
  bombs: number
  rang: boolean
  /** The item at hand, used by the item button. */
  item?: Item
  pieces: number
  potion: boolean
  /** Chests opened, doors unlocked, walls blown, shutters opened, the boss beaten, people talked to. */
  done: string[]
  deaths: number
  time: number
}

export type Foe = {
  id: number
  kind: FoeKind
  x: number
  z: number
  /** Height over the ground (a hop, a bat's flight). */
  y: number
  /** The ground under it. */
  g: number
  vx: number
  vz: number
  face: number
  hp: number
  max: number
  r: number
  state: string
  t: number
  flash: number
  /** Seconds it stays dazed by the boomerang. */
  stun: number
  homeX: number
  homeZ: number
  /** The swing that last hit it, so one swing hits once. */
  swing: number
  dead?: boolean
}

export type Shot = { x: number; z: number; y: number; vx: number; vy: number; vz: number; life: number; mine: boolean }
export type PickupKind = 'heart' | 'ember' | 'bigEmber' | 'seeds' | 'bombs' | 'seed' | 'container' | 'piece'
export type Pickup = { x: number; z: number; y: number; vy: number; kind: PickupKind; age: number; id?: string; held?: boolean }
export type Bubble = { who: string; key: string; until: number; x: number; z: number; y: number }
export type Event = { kind: string; x?: number; z?: number; y?: number; text?: string }
export type Bomb = { x: number; z: number; y: number; vx: number; vy: number; vz: number; t: number }
export type Rang = { x: number; y: number; z: number; vx: number; vz: number; t: number; back: boolean; hit: Set<number> }

export type Hero = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  face: number
  act: 'idle' | 'slash' | 'spin' | 'roll' | 'hurt' | 'lift'
  actT: number
  combo: number
  swing: number
  charge: number
  held: boolean
  shield: boolean
  invuln: number
  walk: number
  push: number
  /** On the ground, or in the air. */
  ground: boolean
  /** Time since leaving the ground without a jump: a jump still counts for a moment. */
  air: number
  /** A jump asked for a moment before landing still happens on landing. */
  wantJump: number
  /** What Rook holds up after opening a chest. */
  lift?: Holds
  /** How hard the last landing was, for a puff of dust. */
  fell: number
  /** How far a walk has become a run, 0 to 1. */
  run: number
  /** How fast Rook is turning, radians a second, smoothed: the camera leans with it. */
  turn: number
}

export type World = {
  level: Level
  rng: Random
  p: Progress
  area: Area
  hero: Hero
  foes: Foe[]
  shots: Shot[]
  pickups: Pickup[]
  bombs: Bomb[]
  rang?: Rang
  bubble?: Bubble
  events: Event[]
  camYaw: number
  /** The camera's tilt down (radians) and how far it stands (1 is the usual). */
  camPitch: number
  camZoom: number
  /** Seconds the camera stays where it was turned by hand before following again. */
  camHold: number
  /** Aiming the slingshot or the boomerang by hand, with nothing locked on: which way, how far up. */
  aim?: { yaw: number; pitch: number }
  lock?: number
  nextId: number
  /** The block in the east room, sliding: from where, to where, how far along. */
  block?: { fx: number; fz: number; tx: number; tz: number; t: number }
  /** Where Rook comes back after fainting: the way into the room last entered. */
  respawn: { x: number; z: number; face: number }
  /** The last firm ground Rook stood on, to come back to after falling into a pit. */
  safe: { x: number; z: number; face: number }
  room?: string
  /** The boss's vine, sweeping round: its angle, or none. */
  vine?: { angle: number; t: number }
  phase: 'play' | 'won'
  wonT: number
}

export type Input = {
  x: number
  y: number
  sword: boolean
  swordHeld: boolean
  shield: boolean
  lock: boolean
  roll: boolean
  item: boolean
  /** The item button held down: aiming, until let go. */
  itemHeld?: boolean
  jump?: boolean
  swap?: boolean
  /** Turning the camera by keys: −1 left, 1 right. */
  turn?: number
}

export const RULES: Record<Level, { hurt: number; foeHp: number; bossHp: number }> = {
  easy: { hurt: 0.5, foeHp: 0.75, bossHp: 7 },
  medium: { hurt: 1, foeHp: 1, bossHp: 10 },
  hard: { hurt: 2, foeHp: 1.25, bossHp: 13 },
}

export const START = { x: 19.5 * TILE, z: 50.5 * TILE, face: Math.PI / 2 }
/** The row of the village fence: the kid keeps Rook south of it until Rook has a sword. */
const GATE_Z = 45.6 * TILE

export function newProgress(): Progress {
  return {
    v: SAVE_VERSION, area: 'vale', x: START.x, z: START.z, face: START.face, hp: 6, max: 6, embers: 0, keys: 0, bigKey: false, sword: false, sling: false, seeds: 0,
    bombBag: false, bombs: 0, rang: false, pieces: 0, potion: false, done: [], deaths: 0, time: 0,
  }
}

/** The world as [progress] left it: its area built afresh, with what was done applied. */
export function newWorld(seed: string, level: Level, progress?: Progress): World {
  const kept = progress && progress.v === SAVE_VERSION ? progress : newProgress()
  const p: Progress = { ...newProgress(), ...kept, done: [...kept.done] }
  const world: World = {
    level,
    rng: new Random(seed, `vale-${level}-${p.time.toFixed(0)}`),
    p,
    area: AREAS[p.area](),
    hero: newHero(p.x, 0, p.z, p.face),
    foes: [],
    shots: [],
    pickups: [],
    bombs: [],
    events: [],
    camYaw: p.face,
    camPitch: 0.36,
    camZoom: 1,
    camHold: 0,
    nextId: 1,
    respawn: { x: p.x, z: p.z, face: p.face },
    safe: { x: p.x, z: p.z, face: p.face },
    phase: 'play',
    wonT: 0,
  }
  enterArea(world, p.area, p.x, p.z, p.face)
  return world
}

function newHero(x: number, y: number, z: number, face: number): Hero {
  return { x, y, z, vx: 0, vy: 0, vz: 0, face, act: 'idle', actT: 0, combo: 0, swing: 0, charge: 0, held: false, shield: false, invuln: 0, walk: 0, push: 0, ground: true, air: 0, wantJump: 0, fell: 0, run: 0, turn: 0 }
}

const has = (w: World, mark: string) => w.p.done.includes(mark)
function mark(w: World, what: string) {
  if (!has(w, what)) w.p.done.push(what)
}

/** Builds [id] afresh and puts Rook at [x], [z]. */
function enterArea(w: World, id: AreaId, x: number, z: number, face: number) {
  w.p.area = id
  w.area = AREAS[id]()
  const rows = w.area.rows
  // Doors unlocked, walls blown, shutters opened, the block on its plate.
  for (const what of w.p.done) {
    const [kind, at] = what.split('@')
    if (!at || !kind) continue
    const [area, tx, ty] = at.split(',')
    if (area !== id) continue
    if (kind === 'door' || kind === 'blast') rows[Number(ty)]![Number(tx)] = '.'
  }
  if (id === 'hollow') {
    if (has(w, 'plate')) {
      rows[30]![27] = '.'
      rows[26]![31] = 'B'
      rows[23]![29] = '.'
    }
    if (has(w, 'eye')) rows[18]![11] = '.'
  }
  w.hero = newHero(x, groundOf(w.area, x, z), z, face)
  w.camYaw = face
  w.camHold = 0
  w.lock = undefined
  w.aim = undefined
  w.shots = []
  w.pickups = []
  w.bombs = []
  w.rang = undefined
  w.bubble = undefined
  w.vine = undefined
  w.block = undefined
  w.foes = []
  for (const spot of w.area.foes) {
    if (spot.kind === 'mother' && has(w, 'boss')) continue
    addFoe(w, spot.kind, (spot.x + 0.5) * TILE, (spot.y + 0.5) * TILE)
  }
  for (const piece of w.area.pieces) if (!has(w, `piece:${piece.id}`)) addPickup(w, (piece.x + 0.5) * TILE, (piece.y + 0.5) * TILE, 'piece', piece.id)
  if (id === 'hollow' && has(w, 'boss') && !has(w, 'seed')) addPickup(w, 17.5 * TILE, 5.5 * TILE, 'seed')
  w.respawn = { x, z, face }
  w.safe = { x, z, face }
  w.room = roomAt(w, x, z)
  w.p.x = x
  w.p.z = z
  w.p.face = face
  w.events.push({ kind: 'area', text: id })
}

function addFoe(w: World, kind: FoeKind, x: number, z: number) {
  const rules = RULES[w.level]
  const base = { blob: 2, shell: 3, bat: 1, thorn: 2, mother: rules.bossHp, boar: 3 }[kind]
  const hp = kind === 'mother' ? base : Math.max(1, Math.round(base * rules.foeHp))
  const r = { blob: 0.8, shell: 0.9, bat: 0.6, thorn: 0.8, mother: 3, boar: 1 }[kind]
  w.foes.push({ id: w.nextId++, kind, x, z, y: kind === 'bat' ? 2.4 : 0, g: groundOf(w.area, x, z), vx: 0, vz: 0, face: 0, hp, max: hp, r, state: kind === 'mother' ? 'closed' : 'idle', t: w.rng.next() * 2, flash: 0, stun: 0, homeX: x, homeZ: z, swing: -1 })
}

function addPickup(w: World, x: number, z: number, kind: PickupKind, id?: string) {
  const g = groundOf(w.area, x, z)
  const pops = kind !== 'piece' && kind !== 'seed'
  w.pickups.push({ x, z, y: g + (pops ? 1 : 0.5), vy: pops ? 6 : 0, kind, age: 0, id })
}

export const tileAt = (w: World, x: number, z: number) => w.area.rows[Math.floor(z / TILE)]?.[Math.floor(x / TILE)]
export const groundAt = (w: World, x: number, z: number) => groundOf(w.area, x, z)

/** The ground Rook stands on: the highest under the middle of the feet, so one can stand at a pit's edge. */
function footing(w: World, x: number, z: number) {
  let top = groundOf(w.area, x, z)
  for (const [dx, dz] of [[0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]] as const) top = Math.max(top, groundOf(w.area, x + dx, z + dz))
  return top
}

/** Ground steeper than one in one, on the vale's mesh: a cliff. */
function steep(w: World, x: number, z: number) {
  if (!w.area.corners) return false
  const g = groundOf(w.area, x, z)
  return Math.max(Math.abs(groundOf(w.area, x + 0.3, z) - g), Math.abs(groundOf(w.area, x - 0.3, z) - g), Math.abs(groundOf(w.area, x, z + 0.3) - g), Math.abs(groundOf(w.area, x, z - 0.3) - g)) > 0.3
}

export function roomAt(w: World, x: number, z: number): string | undefined {
  const tx = x / TILE
  const tz = z / TILE
  return w.area.rooms.find(room => tx >= room.x0 && tx < room.x1 + 1 && tz >= room.y0 && tz < room.y1 + 1)?.name
}

/** Chests and people stand in the way too. */
function blockers(w: World): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = []
  for (const chest of w.area.chests) out.push({ x: (chest.x + 0.5) * TILE, z: (chest.y + 0.5) * TILE, r: 1 })
  for (const person of w.area.people) out.push({ x: (person.x + 0.5) * TILE, z: (person.y + 0.5) * TILE, r: 0.8 })
  return out
}

type MoveOptions = {
  /** The height of its feet, when it is in the air; on the ground, the ground it stands on counts. */
  feet?: number
  /** It walks; it will not step off a drop deeper than a metre. */
  careful?: boolean
  others?: boolean
  /** Rook: stands on its footing. */
  hero?: boolean
  onSolid?: (tx: number, ty: number, nx: number, nz: number) => void
}

/**
 * Moves a round body of radius [r] by [dx], [dz]: up the ground no steeper than [SLOPE] (or onto
 * ground no higher than its feet in the air), sliding along cliffs and solid tiles; [onSolid] hears
 * of each solid tile it pushes against (a locked door, a block). True when it was stopped.
 */
function move(w: World, body: { x: number; z: number }, dx: number, dz: number, r: number, options: MoveOptions = {}): boolean {
  let stopped = false
  const others = options.others ?? true
  const ground = (x: number, z: number) => (options.hero ? footing(w, x, z) : groundOf(w.area, x, z))
  const fits = (fromX: number, fromZ: number, toX: number, toZ: number) => {
    const to = ground(toX, toZ)
    const from = ground(fromX, fromZ)
    const base = options.feet ?? from
    const run = Math.hypot(toX - fromX, toZ - fromZ)
    // A low edge (a bridge's deck, a kerb) is stepped up on when the ground beyond it is level:
    // only a ramp too steep, or a ledge too high, needs a jump.
    const edge = run > 0 && to - base <= STEP && ground(toX + ((toX - fromX) / run) * 0.6, toZ + ((toZ - fromZ) / run) * 0.6) - to <= 0.6 * SLOPE
    if (to > base + Math.max(0.04, run * SLOPE) && !edge) return false
    // A cliff's face is no place to land: nothing goes up onto ground that steep, even jumping.
    if (to > from + 0.02 && !edge && steep(w, toX, toZ)) return false
    return !options.careful || to > from - 1
  }
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.3) || 1
  for (let s = 0; s < steps; s++) {
    const sx = dx / steps
    const sz = dz / steps
    // Up the ground, or along a cliff where it is too steep.
    if (fits(body.x, body.z, body.x + sx, body.z + sz)) {
      body.x += sx
      body.z += sz
    } else {
      stopped = true
      if (sx && fits(body.x, body.z, body.x + sx, body.z)) body.x += sx
      else if (sz && fits(body.x, body.z, body.x, body.z + sz)) body.z += sz
    }
    // Pushed out of what stands in the way, shaped as it is drawn (a tree's trunk spreads past its tile).
    const tx0 = Math.floor((body.x - r) / TILE) - 1
    const tx1 = Math.floor((body.x + r) / TILE) + 1
    const ty0 = Math.floor((body.z - r) / TILE) - 1
    const ty1 = Math.floor((body.z + r) / TILE) + 1
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const tile = w.area.rows[ty]?.[tx]
        const shapes = tile === 'p' ? [{ x0: tx * TILE, z0: ty * TILE, x1: (tx + 1) * TILE, z1: (ty + 1) * TILE }] : shapesOf(w.area, tx, ty)
        for (const shape of shapes) {
          if ('r' in shape) {
            const ox = body.x - shape.x
            const oz = body.z - shape.z
            const d = Math.hypot(ox, oz)
            if (d >= r + shape.r) continue
            stopped = true
            const [nx, nz] = d > 1e-6 ? [ox / d, oz / d] : [0, 1]
            body.x = shape.x + nx * (r + shape.r)
            body.z = shape.z + nz * (r + shape.r)
            options.onSolid?.(tx, ty, -nx, -nz)
            continue
          }
          const cx = Math.max(shape.x0, Math.min(body.x, shape.x1))
          const cz = Math.max(shape.z0, Math.min(body.z, shape.z1))
          const ox = body.x - cx
          const oz = body.z - cz
          const d = Math.hypot(ox, oz)
          if (d >= r) continue
          stopped = true
          if (d > 1e-6) {
            body.x = cx + (ox / d) * r
            body.z = cz + (oz / d) * r
            options.onSolid?.(tx, ty, -ox / d, -oz / d)
          } else {
            // Its middle inside the box: out by the nearest side.
            const sides = [[body.x - shape.x0, -1, 0], [shape.x1 - body.x, 1, 0], [body.z - shape.z0, 0, -1], [shape.z1 - body.z, 0, 1]] as const
            const [, sx2, sz2] = [...sides].sort((a, b) => a[0] - b[0])[0]!
            if (sx2) body.x = sx2 < 0 ? shape.x0 - r : shape.x1 + r
            else body.z = sz2 < 0 ? shape.z0 - r : shape.z1 + r
            options.onSolid?.(tx, ty, -sx2, -sz2)
          }
        }
      }
    }
    if (others) for (const b of blockers(w)) {
      const ox = body.x - b.x
      const oz = body.z - b.z
      const d = Math.hypot(ox, oz)
      if (d < r + b.r && d > 1e-6) {
        body.x = b.x + (ox / d) * (r + b.r)
        body.z = b.z + (oz / d) * (r + b.r)
        stopped = true
      }
    }
  }
  return stopped
}

const angleTo = (fromX: number, fromZ: number, toX: number, toZ: number) => Math.atan2(toX - fromX, toZ - fromZ)
const diff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

// ── The hero ─────────────────────────────────────────────────────────────────

function hurtHero(w: World, halves: number, fromX: number, fromZ: number) {
  const hero = w.hero
  if (hero.invuln > 0 || hero.act === 'roll' || w.phase !== 'play') return
  const amount = Math.max(1, Math.round(halves * RULES[w.level].hurt))
  w.p.hp -= amount
  hero.invuln = 1.1
  hero.act = 'hurt'
  hero.actT = 0
  hero.held = false
  hero.charge = 0
  const a = angleTo(fromX, fromZ, hero.x, hero.z)
  hero.vx = Math.sin(a) * 9
  hero.vz = Math.cos(a) * 9
  if (hero.ground) {
    hero.vy = 4
    hero.ground = false
  }
  w.events.push({ kind: 'hurt', x: hero.x, z: hero.z, y: hero.y })
  if (w.p.hp <= 0) faint(w)
}

function faint(w: World) {
  if (w.p.potion) {
    w.p.potion = false
    w.p.hp = w.p.max
    w.events.push({ kind: 'potion' })
    return
  }
  w.p.deaths++
  w.p.hp = w.p.max
  w.events.push({ kind: 'faint' })
  const back = w.respawn
  enterArea(w, w.p.area, back.x, back.z, back.face)
}

/** Within [range] of Rook, about the way Rook faces. */
function before(w: World, x: number, z: number, range: number, width = 1) {
  const hero = w.hero
  return Math.hypot(x - hero.x, z - hero.z) < range && Math.abs(diff(angleTo(hero.x, hero.z, x, z), hero.face)) < width
}

/** The person Rook faces, near enough to talk to. */
function facingPerson(w: World): Person | undefined {
  return w.area.people.find(person => before(w, (person.x + 0.5) * TILE, (person.y + 0.5) * TILE, person.who === 'merchant' ? 9.5 : 3.6))
}

function facingChest(w: World): ChestSpot | undefined {
  return w.area.chests.find(chest => !has(w, `chest:${chest.id}`) && before(w, (chest.x + 0.5) * TILE, (chest.y + 0.5) * TILE, 3, 1.1))
}

function facingSign(w: World): Sign | undefined {
  return w.area.signs.find(sign => before(w, (sign.x + 0.5) * TILE, (sign.y + 0.5) * TILE, 3.4, 1.1))
}

/** What A would do now: talk, read, open, or swing. */
export function actionOf(w: World): 'talk' | 'read' | 'open' | 'sword' | undefined {
  if (!w.hero.ground) return w.p.sword ? 'sword' : undefined
  if (facingPerson(w)) return 'talk'
  if (facingSign(w)) return 'read'
  if (facingChest(w)) return 'open'
  return w.p.sword ? 'sword' : undefined
}

/** The items Rook has, in the order the swap button goes through them. */
export function itemsOf(p: Progress): Item[] {
  return ITEMS.filter(item => (item === 'sling' ? p.sling : item === 'bombs' ? p.bombBag : p.rang))
}

function say(w: World, who: string, key: string, x: number, z: number, y = 1.7) {
  w.bubble = { who, key, until: w.p.time + 4.5, x, z, y: y + groundOf(w.area, x, z) }
  w.events.push({ kind: 'talk', text: key })
}

function talk(w: World, person: Person) {
  const x = (person.x + 0.5) * TILE
  const z = (person.y + 0.5) * TILE
  const p = w.p
  switch (person.who) {
    case 'elder':
      if (!p.sword) {
        p.sword = true
        say(w, 'elder', 'elder.give', x, z)
        w.events.push({ kind: 'item', text: 'sword' })
        w.hero.act = 'lift'
        w.hero.actT = 0
        w.hero.lift = 'heart'
      } else if (has(w, 'boss')) say(w, 'elder', 'elder.thanks', x, z)
      else if (!p.bombBag) say(w, 'elder', 'elder.hint', x, z)
      else say(w, 'elder', p.sling ? 'elder.sling' : 'elder.tree', x, z)
      break
    case 'merchant':
      if (!p.potion && p.embers >= 30) {
        p.embers -= 30
        p.potion = true
        say(w, 'merchant', 'merchant.potion', x, z)
        w.events.push({ kind: 'buy' })
      } else if (p.bombBag && p.bombs < 12 && p.embers >= 10) {
        p.embers -= 10
        p.bombs = Math.min(20, p.bombs + 8)
        say(w, 'merchant', 'merchant.bombs', x, z)
        w.events.push({ kind: 'buy' })
      } else if (p.sling && p.seeds < 30 && p.embers >= 5) {
        p.embers -= 5
        p.seeds = Math.min(40, p.seeds + 15)
        say(w, 'merchant', 'merchant.seeds', x, z)
        w.events.push({ kind: 'buy' })
      } else say(w, 'merchant', p.potion ? 'merchant.hello' : 'merchant.poor', x, z)
      break
    case 'kid':
      say(w, 'kid', p.sword ? 'kid.go' : 'kid.stop', x, z, 1.9)
      break
    case 'fisher':
      say(w, 'fisher', 'fisher.chat', x, z)
      break
    case 'miner':
      say(w, 'miner', p.bombBag ? 'miner.bombs' : 'miner.hint', x, z)
      break
  }
  mark(w, `talk:${person.who}`)
}

function read(w: World, sign: Sign) {
  say(w, 'sign', `sign.${sign.key}`, (sign.x + 0.5) * TILE, (sign.y + 0.5) * TILE, 2.4)
  w.events.push({ kind: 'read' })
}

function openChest(w: World, chest: ChestSpot) {
  mark(w, `chest:${chest.id}`)
  const p = w.p
  switch (chest.holds) {
    case 'key':
      p.keys++
      break
    case 'bigKey':
      p.bigKey = true
      break
    case 'slingshot':
      p.sling = true
      p.seeds = Math.max(p.seeds, 20)
      p.item = 'sling'
      break
    case 'bombs':
      p.bombBag = true
      p.bombs = Math.max(p.bombs, 10)
      p.item = 'bombs'
      break
    case 'boomerang':
      p.rang = true
      p.item = 'rang'
      break
    case 'embers':
      p.embers += 20
      break
    case 'heart':
      p.max += 2
      p.hp = p.max
      break
    case 'piece':
      gainPiece(w)
      break
  }
  w.events.push({ kind: 'chest', text: chest.holds === 'piece' ? (p.pieces % 4 === 0 ? 'pieceWhole' : 'piece') : chest.holds })
  const hero = w.hero
  hero.act = 'lift'
  hero.actT = 0
  hero.lift = chest.holds
  hero.vx = hero.vz = 0
  save(w)
}

/** A heart piece: four make a heart more. */
function gainPiece(w: World) {
  const p = w.p
  p.pieces++
  if (p.pieces % 4 === 0) {
    p.max += 2
    p.hp = p.max
  } else p.hp = Math.min(p.max, p.hp + 2)
}

function save(w: World) {
  w.p.x = w.hero.ground ? w.hero.x : w.safe.x
  w.p.z = w.hero.ground ? w.hero.z : w.safe.z
  w.p.face = w.hero.face
  w.events.push({ kind: 'save' })
}

/** The stick as a direction on the ground, as the camera looks; its length 0 to 1. */
function stickOf(w: World, input: Input) {
  const cy = w.camYaw
  const len = Math.hypot(input.x, input.y)
  const k = len > 1 ? 1 / len : 1
  return { x: (Math.sin(cy) * -input.y - Math.cos(cy) * input.x) * k, z: (Math.cos(cy) * -input.y + Math.sin(cy) * input.x) * k }
}

function stepHero(w: World, input: Input) {
  const hero = w.hero
  const p = w.p
  hero.invuln = Math.max(0, hero.invuln - DT)
  hero.actT += DT
  hero.wantJump = input.jump ? 0.14 : Math.max(0, hero.wantJump - DT)
  const locked = w.lock !== undefined ? w.foes.find(foe => foe.id === w.lock && !foe.dead) : undefined
  if (w.lock !== undefined && (!locked || Math.hypot(locked.x - hero.x, locked.z - hero.z) > 22)) w.lock = undefined
  const stick = stickOf(w, input)
  const moving = Math.hypot(stick.x, stick.z) > 0.1
  // The camera, turned by hand.
  if (input.turn) {
    w.camYaw -= input.turn * DT * 2.6
    w.camHold = 1.4
  } else w.camHold = Math.max(0, w.camHold - DT)
  // Lock on, or let go; with nothing near, the camera turns behind.
  if (input.lock) {
    if (w.lock !== undefined) w.lock = undefined
    else {
      const near = w.foes.filter(foe => !foe.dead && Math.hypot(foe.x - hero.x, foe.z - hero.z) < 16).sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z))[0]
      if (near) {
        w.lock = near.id
        w.events.push({ kind: 'lock' })
      } else {
        w.camYaw = hero.face
        w.camHold = 0
      }
    }
  }
  // Switching the item at hand.
  if (input.swap) {
    const owned = itemsOf(p)
    if (owned.length) {
      p.item = owned[(owned.indexOf(p.item!) + 1) % owned.length]
      w.events.push({ kind: 'swap', text: p.item })
    }
  }
  if (p.item && !itemsOf(p).includes(p.item)) p.item = itemsOf(p)[0]
  if (!p.item) p.item = itemsOf(p)[0]
  hero.shield = p.sword && input.shield && hero.ground && hero.act !== 'roll' && hero.act !== 'spin' && hero.act !== 'lift'
  const act = () => {
    // Holding up what came out of a chest.
    if (hero.act === 'lift') {
      hero.vx = hero.vz = 0
      if (hero.actT > 1.3) {
        hero.act = 'idle'
        hero.lift = undefined
      }
      return
    }
    // Knocked back.
    if (hero.act === 'hurt') {
      hero.vx *= 0.88
      hero.vz *= 0.88
      if (hero.actT > 0.3) hero.act = 'idle'
      return
    }
    if (hero.act === 'roll') {
      if (hero.wantJump > 0 && hero.actT > 0.06) {
        // Out of a roll, a long jump: the roll's speed carries on through the air.
        jump(w, 'longJump')
        hero.act = 'idle'
        return
      }
      hero.vx = Math.sin(hero.face) * ROLL
      hero.vz = Math.cos(hero.face) * ROLL
      if (hero.actT > 0.45 || !hero.ground) hero.act = 'idle'
      return
    }
    if (hero.act === 'slash' || hero.act === 'spin') {
      swordHits(w)
      const lunge = hero.act === 'slash' && hero.actT < 0.12 && hero.ground ? 4 : 0
      if (hero.ground) {
        hero.vx = Math.sin(hero.face) * lunge
        hero.vz = Math.cos(hero.face) * lunge
      }
      if (hero.actT > (hero.act === 'spin' ? 0.5 : 0.28)) hero.act = 'idle'
      else return
    }
    // Aiming: Rook stands, the stick swings the aim; letting go shoots along it.
    if (w.aim) {
      if (locked || input.sword || input.roll || input.jump || !hero.ground || !aimed(p.item)) {
        w.aim = undefined
      } else {
        hero.vx = hero.vz = 0
        hero.run = 0
        w.aim.yaw -= input.x * DT * 1.9
        const [low, high] = aimRange(p.item)
        w.aim.pitch = Math.max(low, Math.min(high, w.aim.pitch - input.y * DT * 1.1))
        hero.face = w.aim.yaw
        w.camYaw = w.aim.yaw
        w.camHold = 0
        if (!input.itemHeld) {
          useItem(w, undefined, w.aim)
          w.aim = undefined
        }
        return
      }
    }
    // A: talk, read, open, or swing; held long and let go, a spin.
    if (input.sword) {
      const person = hero.ground ? facingPerson(w) : undefined
      const sign = hero.ground && !person ? facingSign(w) : undefined
      const chest = hero.ground && !person && !sign ? facingChest(w) : undefined
      if (w.bubble && w.p.time < w.bubble.until && (person || chest || sign)) w.bubble = undefined
      if (person) return talk(w, person)
      if (sign) return read(w, sign)
      if (chest) return openChest(w, chest)
      if (p.sword) {
        hero.combo = hero.actT < 0.45 && hero.combo < 3 ? hero.combo + 1 : 1
        hero.act = 'slash'
        hero.actT = 0
        hero.swing++
        hero.held = true
        hero.charge = 0
        w.events.push({ kind: 'swing' })
        return
      }
    }
    if (hero.held) {
      if (input.swordHeld) hero.charge += DT
      else {
        if (hero.charge > 0.55 && hero.ground) {
          hero.act = 'spin'
          hero.actT = 0
          hero.swing++
          w.events.push({ kind: 'spin' })
        }
        hero.held = false
        hero.charge = 0
        if (hero.act === 'spin') return
      }
    }
    if (hero.wantJump > 0 && (hero.ground || hero.air < 0.1) && hero.vy <= 0) {
      jump(w, 'jump')
    }
    if (input.roll && moving && hero.ground) {
      hero.face = Math.atan2(stick.x, stick.z)
      hero.act = 'roll'
      hero.actT = 0
      hero.held = false
      hero.charge = 0
      hero.invuln = Math.max(hero.invuln, 0.3)
      hero.vx = Math.sin(hero.face) * ROLL
      hero.vz = Math.cos(hero.face) * ROLL
      w.events.push({ kind: 'roll', x: hero.x, z: hero.z, y: hero.y })
      return
    }
    if (input.item) {
      // With nothing locked on, the slingshot and the boomerang are aimed first.
      const ready = p.item === 'sling' ? p.seeds > 0 : p.item === 'rang' ? !w.rang : p.bombs > 0 && w.bombs.length < 2
      if (!locked && aimed(p.item) && hero.ground && ready) {
        w.aim = { yaw: hero.face, pitch: p.item === 'bombs' ? 0.3 : 0.1 }
        w.events.push({ kind: 'aim' })
        return
      }
      useItem(w, locked)
    }
    // Walking, and running once Rook keeps going: quick to speed up and to stop on the ground, but
    // not at once; slowly turned in the air.
    const slow = hero.shield || hero.charge > 0.2
    const speed = slow ? 3 : WALK + (RUN - WALK) * hero.run
    const wantX = moving ? stick.x * speed : 0
    const wantZ = moving ? stick.z * speed : 0
    if (hero.ground) {
      const now = Math.hypot(hero.vx, hero.vz)
      // Turned sharply about at a run: a skid, and the run is lost.
      if (moving && hero.run > 0.6 && now > 8 && (hero.vx * stick.x + hero.vz * stick.z) / now < -0.4) {
        hero.run = 0
        w.events.push({ kind: 'skid', x: hero.x, z: hero.z, y: hero.y })
      }
      const k = Math.min(1, DT * (moving ? 13 : 18))
      hero.vx += (wantX - hero.vx) * k
      hero.vz += (wantZ - hero.vz) * k
      hero.run = moving && !slow ? Math.min(1, hero.run + DT * 1.5) : Math.max(0, hero.run - DT * 5)
    } else {
      const k = Math.min(1, DT * (moving ? 3 : 1.2))
      hero.vx += (wantX - hero.vx) * k
      hero.vz += (wantZ - hero.vz) * k
    }
    if (locked) hero.face = angleTo(hero.x, hero.z, locked.x, locked.z)
    else if (moving && !hero.shield) hero.face += diff(Math.atan2(stick.x, stick.z), hero.face) * Math.min(1, DT * (hero.ground ? 16 : 6))
    const stride = Math.floor(hero.walk / 1.43)
    hero.walk += hero.ground ? DT * Math.hypot(hero.vx, hero.vz) : 0
    // A footfall at a run kicks up a little dust.
    if (hero.ground && hero.run > 0.5 && Math.floor(hero.walk / 1.43) !== stride) w.events.push({ kind: 'step', x: hero.x - Math.sin(hero.face) * 0.3, z: hero.z - Math.cos(hero.face) * 0.3, y: hero.y })
  }
  const was = hero.face
  act()
  hero.turn += (Math.max(-6, Math.min(6, diff(hero.face, was) / DT)) - hero.turn) * Math.min(1, DT * 5)
  if (hero.act === 'hurt' || hero.act === 'lift') hero.run = 0
  // Moving, then falling or standing.
  const from = { x: hero.x, z: hero.z }
  move(w, hero, hero.vx * DT, hero.vz * DT, HERO_R, { hero: true, feet: hero.ground ? undefined : hero.y, onSolid: (tx, ty, nx, nz) => pushAgainst(w, tx, ty, nx, nz) })
  if (w.area.id === 'vale' && !p.sword && hero.z < GATE_Z && from.z >= GATE_Z) {
    // The kid will not let Rook out of the village without a sword.
    hero.z = GATE_Z + 0.05
    const kid = w.area.people.find(person => person.who === 'kid')!
    if (!w.bubble || w.bubble.key !== 'kid.stop') say(w, 'kid', 'kid.stop', (kid.x + 0.5) * TILE, (kid.y + 0.5) * TILE, 1.9)
  }
  if (!moving) hero.push = 0
  const g = footing(w, hero.x, hero.z)
  if (hero.ground) {
    if (g < hero.y - 0.55) {
      hero.ground = false
      hero.air = 0
      hero.vy = 0
    } else hero.y = g
  }
  if (!hero.ground) {
    hero.air += DT
    hero.vy -= GRAVITY * DT
    hero.y += hero.vy * DT
    if (hero.y <= g) {
      hero.fell = -hero.vy
      hero.y = g
      hero.vy = 0
      hero.ground = true
      if (hero.fell > 7) w.events.push({ kind: 'land', x: hero.x, z: hero.z, y: g, text: hero.fell > 14 ? 'hard' : '' })
    }
  }
  // Into a pit: back to the last firm ground, half a heart the poorer.
  if (tileAt(w, hero.x, hero.z) === 'o' && hero.y < -3) {
    w.events.push({ kind: 'fall' })
    const back = w.safe
    hero.x = back.x
    hero.z = back.z
    hero.y = footing(w, back.x, back.z)
    hero.vx = hero.vy = hero.vz = 0
    hero.ground = true
    hero.face = back.face
    w.p.hp -= 1
    hero.invuln = 1
    if (w.p.hp <= 0) faint(w)
  } else if (hero.ground && hero.act !== 'roll') {
    const firm = [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].every(([dx, dz]) => tileAt(w, hero.x + dx!, hero.z + dz!) !== 'o')
    if (firm) w.safe = { x: hero.x, z: hero.z, face: hero.face }
  }
  // The camera swings round behind as Rook walks, quickly behind the shield, not while turned by hand.
  if (locked) {
    const want = angleTo(hero.x, hero.z, locked.x, locked.z)
    w.camYaw += diff(want, w.camYaw) * Math.min(1, DT * 4)
  } else if (w.camHold > 0) {
    // Left as turned.
  } else if (hero.shield) w.camYaw += diff(hero.face, w.camYaw) * Math.min(1, DT * 8)
  else if (moving && Math.abs(diff(hero.face, w.camYaw)) < 2.4) w.camYaw += diff(hero.face, w.camYaw) * Math.min(1, DT * (1.5 + hero.run * 1.2))
}

function jump(w: World, kind: 'jump' | 'longJump') {
  const hero = w.hero
  hero.vy = JUMP
  hero.ground = false
  hero.air = 0.2
  hero.wantJump = 0
  hero.held = false
  hero.charge = 0
  w.events.push({ kind, x: hero.x, z: hero.z, y: hero.y })
}

/** Items aimed by hand when nothing is locked on. */
const aimed = (item: Item | undefined) => item === 'sling' || item === 'rang' || item === 'bombs'

/** How far down and up each item is aimed: a seed straight, the boomerang about flat, a bomb lobbed. */
export const aimRange = (item: Item | undefined): [number, number] => (item === 'bombs' ? [0.05, 0.78] : item === 'sling' ? [-0.45, 0.75] : [-0.45, 0.3])

/** A bomb's throw: this fast out of Rook's hand, at the angle aimed. */
const BOMB_THROW = 14

/** Where a bomb leaves Rook's hand, and how fast, thrown along [yaw] at [pitch]. */
function bombThrow(hero: Hero, yaw: number, pitch: number): Bomb {
  return { x: hero.x + Math.sin(yaw) * 0.6, z: hero.z + Math.cos(yaw) * 0.6, y: hero.y + 1.4, vx: Math.sin(yaw) * Math.cos(pitch) * BOMB_THROW, vy: Math.sin(pitch) * BOMB_THROW, vz: Math.cos(yaw) * Math.cos(pitch) * BOMB_THROW, t: 0 }
}

/** A bomb in flight for one step: through the air, stopped by what stands high in its way, bouncing and rolling to a stop. */
function flyBomb(w: World, bomb: Bomb) {
  const nx = bomb.x + bomb.vx * DT
  const nz = bomb.z + bomb.vz * DT
  const tile = tileAt(w, nx, nz)
  const over = isLow(tile) && bomb.y > groundOf(w.area, nx, nz) + 1.6
  if (solidAt(w.area, nx, nz, 0.4) && !over) {
    // Against a wall, a trunk, a boulder: it drops where it is.
    bomb.vx *= -0.15
    bomb.vz *= -0.15
  } else {
    bomb.x = nx
    bomb.z = nz
  }
  bomb.vy -= GRAVITY * DT
  bomb.y += bomb.vy * DT
  const g = groundOf(w.area, bomb.x, bomb.z)
  if (bomb.y <= g) {
    bomb.y = g
    bomb.vy = bomb.vy < -6 ? -bomb.vy * 0.25 : 0
    bomb.vx *= 0.3
    bomb.vz *= 0.3
  }
  if (bomb.y === g && bomb.vy === 0) {
    bomb.vx *= Math.exp(-DT * 9)
    bomb.vz *= Math.exp(-DT * 9)
  }
}

/** Where a shot aimed by hand would go: from Rook's hand along the aim to what it first meets. */
export function aimPath(w: World): { points: [number, number, number][]; end: [number, number, number]; foe: boolean } | undefined {
  const aim = w.aim
  if (!aim) return undefined
  const hero = w.hero
  if (w.p.item === 'bombs') {
    // The arc of the throw, to where the bomb comes down.
    const bomb = bombThrow(hero, aim.yaw, aim.pitch)
    const points: [number, number, number][] = []
    for (let k = 1; k < 150; k++) {
      flyBomb(w, bomb)
      if (k % 3 === 0) points.push([bomb.x, bomb.y + 0.3, bomb.z])
      if (bomb.vy === 0 && bomb.y === groundOf(w.area, bomb.x, bomb.z)) break
    }
    const foe = w.foes.some(f => !f.dead && Math.hypot(f.x - bomb.x, f.z - bomb.z) < 3.6 + f.r)
    return { points, end: [bomb.x, bomb.y + 0.1, bomb.z], foe }
  }
  const sling = w.p.item === 'sling'
  const dx = Math.sin(aim.yaw) * Math.cos(sling ? aim.pitch : 0)
  const dz = Math.cos(aim.yaw) * Math.cos(sling ? aim.pitch : 0)
  const dy = sling ? Math.sin(aim.pitch) : 0
  const reach = sling ? 27 : 12
  const points: [number, number, number][] = []
  let at: [number, number, number] = [hero.x + Math.sin(aim.yaw) * 0.8, hero.y + 1.2, hero.z + Math.cos(aim.yaw) * 0.8]
  for (let d = 0; d <= reach; d += 0.25) {
    const x = hero.x + Math.sin(aim.yaw) * 0.8 + dx * d
    const z = hero.z + Math.cos(aim.yaw) * 0.8 + dz * d
    const y = hero.y + 1.2 + dy * d
    at = [x, y, z]
    if (Math.round(d * 4) % 6 === 0 && d > 0.5) points.push(at)
    const tile = tileAt(w, x, z)
    if ((isSolid(tile) && tile !== '~' && tile !== 'f' && solidAt(w.area, x, z)) || groundOf(w.area, x, z) > y) return { points, end: at, foe: false }
    if (w.foes.some(foe => !foe.dead && Math.hypot(foe.x - x, foe.z - z) < 1.1 && y > foe.g - 0.3 && y < foe.g + foe.y + (foe.kind === 'mother' ? 5 : 2))) return { points, end: at, foe: true }
  }
  return { points, end: at, foe: false }
}

function useItem(w: World, locked: Foe | undefined, byHand?: { yaw: number; pitch: number }) {
  const hero = w.hero
  const p = w.p
  const aim = locked ? angleTo(hero.x, hero.z, locked.x, locked.z) : byHand ? byHand.yaw : hero.face
  switch (p.item) {
    case 'sling': {
      if (p.seeds <= 0) return w.events.push({ kind: 'empty' })
      p.seeds--
      const lockY = locked ? locked.g + locked.y + 0.6 : 0
      const up = locked ? Math.max(-0.4, Math.min(0.6, (lockY - hero.y - 1.2) / Math.max(1, Math.hypot(locked.x - hero.x, locked.z - hero.z)))) : byHand ? Math.tan(byHand.pitch) : 0.1
      // Thirty metres a second along the aim, however steep.
      const flat = 30 / Math.hypot(1, up)
      w.shots.push({ x: hero.x + Math.sin(aim) * 0.8, z: hero.z + Math.cos(aim) * 0.8, y: hero.y + 1.2, vx: Math.sin(aim) * flat, vy: up * flat, vz: Math.cos(aim) * flat, life: 0.9, mine: true })
      hero.face = aim
      w.events.push({ kind: 'sling' })
      return
    }
    case 'bombs': {
      if (p.bombs <= 0) return w.events.push({ kind: 'empty' })
      if (w.bombs.length >= 2) return
      p.bombs--
      // Thrown: along the aim, or lobbed to fall on the foe locked on.
      let pitch = byHand?.pitch ?? 0.3
      if (locked) pitch = 0.5 * Math.asin(Math.min(1, (Math.hypot(locked.x - hero.x, locked.z - hero.z) * GRAVITY) / BOMB_THROW ** 2))
      w.bombs.push(bombThrow(hero, aim, pitch))
      hero.face = aim
      w.events.push({ kind: 'fuse' })
      w.events.push({ kind: 'throw' })
      return
    }
    case 'rang': {
      if (w.rang) return
      w.rang = { x: hero.x + Math.sin(aim) * 0.8, y: hero.y + 1.2, z: hero.z + Math.cos(aim) * 0.8, vx: Math.sin(aim) * 20, vz: Math.cos(aim) * 20, t: 0, back: false, hit: new Set() }
      hero.face = aim
      w.events.push({ kind: 'rang' })
    }
  }
}

/** Rook leans on a solid tile: a locked door opens with a key, a block is pushed after a moment. */
function pushAgainst(w: World, tx: number, ty: number, nx: number, nz: number) {
  const rows = w.area.rows
  const tile = rows[ty]?.[tx]
  const p = w.p
  if (tile === 'k' && p.keys > 0) {
    p.keys--
    rows[ty]![tx] = '.'
    mark(w, `door@${w.area.id},${tx},${ty}`)
    w.events.push({ kind: 'unlock' })
    save(w)
  } else if (tile === 'K' && p.bigKey) {
    rows[ty]![tx] = '.'
    mark(w, `door@${w.area.id},${tx},${ty}`)
    w.events.push({ kind: 'bigDoor' })
    save(w)
  } else if ((tile === 'k' || tile === 'K' || tile === 'O' || tile === 'w') && !w.bubble) {
    const key = tile === 'k' ? 'rook.locked' : tile === 'K' ? 'rook.bigLocked' : tile === 'O' ? 'rook.boulder' : 'rook.cracked'
    w.bubble = { who: 'rook', key, until: p.time + 2.5, x: w.hero.x, z: w.hero.z, y: w.hero.y + 1.5 }
  } else if (tile === 'B' && !w.block && w.hero.ground) {
    // Only straight on: the strongest of the two directions.
    const dx = Math.abs(nx) > Math.abs(nz) ? Math.sign(nx) : 0
    const dy = dx === 0 ? Math.sign(nz) : 0
    w.hero.push += DT
    if (w.hero.push < 0.35) return
    w.hero.push = 0
    const target = rows[ty + dy]?.[tx + dx]
    if (target !== '.' && target !== 'P') return
    rows[ty]![tx] = '.'
    rows[ty + dy]![tx + dx] = 'B'
    w.block = { fx: tx, fz: ty, tx: tx + dx, tz: ty + dy, t: 0 }
    w.events.push({ kind: 'push' })
    if (target === 'P') {
      mark(w, 'plate')
      rows[23]![29] = '.'
      w.events.push({ kind: 'plate' })
      w.events.push({ kind: 'shutter' })
      save(w)
    }
  }
}

/** Grass, bushes, crops and pots cut or broken at tile [tx], [ty]. */
function cutTile(w: World, tx: number, ty: number) {
  const tile = w.area.rows[ty]?.[tx]
  if (tile !== ',' && tile !== 'p' && tile !== 'u' && tile !== 'v') return false
  const cx = (tx + 0.5) * TILE
  const cz = (ty + 0.5) * TILE
  w.area.rows[ty]![tx] = '.'
  w.events.push({ kind: tile === 'p' ? 'pot' : tile === 'u' ? 'bush' : 'cut', x: cx, z: cz, y: groundOf(w.area, cx, cz), text: tile })
  drop(w, cx, cz, tile === ',' || tile === 'v' ? 0.3 : tile === 'u' ? 0.45 : 0.7)
  return true
}

/** What the sword reaches now: foes, grass, bushes, pots. */
function swordHits(w: World) {
  const hero = w.hero
  const spin = hero.act === 'spin'
  const live = spin ? hero.actT < 0.45 : hero.actT > 0.04 && hero.actT < 0.2
  if (!live) return
  const reach = spin ? 3.4 : 2.9
  for (const foe of w.foes) {
    if (foe.dead || foe.swing === hero.swing) continue
    const d = Math.hypot(foe.x - hero.x, foe.z - hero.z)
    if (d > reach + foe.r) continue
    if (!spin && Math.abs(diff(angleTo(hero.x, hero.z, foe.x, foe.z), hero.face)) > 1.25 && d > foe.r + 0.5) continue
    const foeY = foe.g + foe.y
    if (foe.kind === 'bat' ? foeY > hero.y + 1.9 : Math.abs(foeY - hero.y) > (foe.kind === 'mother' ? 4 : 1.8)) continue
    foe.swing = hero.swing
    hurtFoe(w, foe, spin ? 2 : 1)
  }
  // Grass, bushes and pots within reach.
  const hx = Math.floor(hero.x / TILE)
  const hz = Math.floor(hero.z / TILE)
  for (let ty = hz - 1; ty <= hz + 1; ty++) {
    for (let tx = hx - 1; tx <= hx + 1; tx++) {
      const cx = (tx + 0.5) * TILE
      const cz = (ty + 0.5) * TILE
      const d = Math.hypot(cx - hero.x, cz - hero.z)
      if (d > reach + 1.6) continue
      if (!spin && Math.abs(diff(angleTo(hero.x, hero.z, cx, cz), hero.face)) > 1.1) continue
      if (Math.abs(groundOf(w.area, cx, cz) - hero.y) > 1.6) continue
      cutTile(w, tx, ty)
    }
  }
}

function drop(w: World, x: number, z: number, chance: number) {
  if (w.rng.next() > chance) return
  const p = w.p
  const roll = w.rng.next()
  const kind: PickupKind =
    p.hp < p.max && roll < 0.35 ? 'heart' : p.sling && p.seeds < 20 && roll < 0.5 ? 'seeds' : p.bombBag && p.bombs < 8 && roll < 0.62 ? 'bombs' : roll < 0.92 ? 'ember' : 'bigEmber'
  addPickup(w, x, z, kind)
}

function hurtFoe(w: World, foe: Foe, dmg: number, from = w.hero as { x: number; z: number }) {
  // A shellback's shell turns a blade, unless it lies on its back.
  if (foe.kind === 'shell' && foe.state !== 'flipped') {
    w.events.push({ kind: 'clink', x: foe.x, z: foe.z, y: foe.g + 1 })
    const a = angleTo(from.x, from.z, foe.x, foe.z)
    move(w, foe, Math.sin(a) * 1.2, Math.cos(a) * 1.2, foe.r, { others: false, careful: true })
    return
  }
  if (foe.kind === 'mother' && foe.state !== 'stunned') {
    w.events.push({ kind: 'clink', x: foe.x, z: foe.z, y: foe.g + 3 })
    return
  }
  foe.hp -= dmg
  foe.flash = 0.15
  if (foe.kind !== 'mother') {
    const a = angleTo(from.x, from.z, foe.x, foe.z)
    foe.vx = Math.sin(a) * 8
    foe.vz = Math.cos(a) * 8
  }
  if (foe.hp > 0) {
    w.events.push({ kind: 'hit', x: foe.x, z: foe.z, y: foe.g + foe.y + 0.8 })
    return
  }
  killFoe(w, foe)
}

function killFoe(w: World, foe: Foe, fell = false) {
  foe.dead = true
  w.events.push({ kind: foe.kind === 'mother' ? 'bossDown' : 'poof', x: foe.x, z: foe.z, y: foe.g + foe.y, text: foe.kind })
  if (w.lock === foe.id) w.lock = undefined
  if (foe.kind === 'mother') {
    mark(w, 'boss')
    w.vine = undefined
    w.shots = w.shots.filter(shot => shot.mine)
    for (const other of w.foes) other.dead = true
    addPickup(w, foe.x, foe.z, 'seed')
    addPickup(w, foe.x + 3, foe.z + 3, 'container')
    save(w)
  } else if (!fell) drop(w, foe.x, foe.z, foe.kind === 'boar' ? 0.8 : 0.5)
}

// ── Bombs and the boomerang ──────────────────────────────────────────────────

function stepBombs(w: World) {
  for (const bomb of w.bombs) {
    bomb.t += DT
    flyBomb(w, bomb)
    if (bomb.t >= 2.2) explode(w, bomb)
  }
  w.bombs = w.bombs.filter(bomb => bomb.t < 2.2)
}

function explode(w: World, bomb: Bomb) {
  w.events.push({ kind: 'boom', x: bomb.x, z: bomb.z, y: bomb.y })
  const rows = w.area.rows
  const bx = Math.floor(bomb.x / TILE)
  const bz = Math.floor(bomb.z / TILE)
  for (let ty = bz - 1; ty <= bz + 1; ty++) {
    for (let tx = bx - 1; tx <= bx + 1; tx++) {
      const cx = (tx + 0.5) * TILE
      const cz = (ty + 0.5) * TILE
      if (Math.hypot(cx - bomb.x, cz - bomb.z) > 5.2) continue
      const tile = rows[ty]?.[tx]
      if (tile === 'O' || tile === 'w') {
        rows[ty]![tx] = '.'
        mark(w, `blast@${w.area.id},${tx},${ty}`)
        w.events.push({ kind: 'rubble', x: cx, z: cz, y: groundOf(w.area, cx, cz), text: tile })
        if (tile === 'w') w.events.push({ kind: 'shutter' })
        save(w)
      } else cutTile(w, tx, ty)
    }
  }
  for (const foe of w.foes) {
    if (foe.dead || Math.hypot(foe.x - bomb.x, foe.z - bomb.z) > 3.6 + foe.r) continue
    if (foe.kind === 'shell' && foe.state !== 'flipped') {
      foe.state = 'flipped'
      foe.t = 0
    }
    hurtFoe(w, foe, 2, bomb)
  }
  const hero = w.hero
  if (Math.hypot(hero.x - bomb.x, hero.z - bomb.z) < 2.8 && Math.abs(hero.y - bomb.y) < 2) hurtHero(w, 2, bomb.x, bomb.z)
}

/** Out along the throw, then back to Rook: it dazes foes, cuts grass, and brings back what it touches. */
function stepRang(w: World) {
  const rang = w.rang
  if (!rang) return
  const hero = w.hero
  rang.t += DT
  if (rang.back) {
    const tx = hero.x - rang.x
    const ty = hero.y + 1.2 - rang.y
    const tz = hero.z - rang.z
    const d = Math.hypot(tx, ty, tz)
    if (d < 1.2) {
      w.rang = undefined
      for (const pickup of w.pickups) if (pickup.held) {
        pickup.held = false
        pickup.x = hero.x
        pickup.z = hero.z
        pickup.y = hero.y + 0.5
        pickup.age = Math.max(pickup.age, 0.3)
      }
      w.events.push({ kind: 'rangCatch' })
      return
    }
    const speed = Math.min(d / DT, 22)
    rang.x += (tx / d) * speed * DT
    rang.y += (ty / d) * speed * DT
    rang.z += (tz / d) * speed * DT
  } else {
    const nx = rang.x + rang.vx * DT
    const nz = rang.z + rang.vz * DT
    const tile = tileAt(w, nx, nz)
    if ((isSolid(tile) && !isLow(tile) && solidAt(w.area, nx, nz)) || groundOf(w.area, nx, nz) > rang.y - 0.3 || rang.t > 0.6) {
      rang.back = true
      if (rang.t <= 0.6) w.events.push({ kind: 'thud', x: rang.x, z: rang.z, y: rang.y })
    } else {
      rang.x = nx
      rang.z = nz
    }
  }
  // What it passes.
  const rx = Math.floor(rang.x / TILE)
  const rz = Math.floor(rang.z / TILE)
  const tile = w.area.rows[rz]?.[rx]
  if ((tile === ',' || tile === 'v') && Math.abs(groundOf(w.area, rang.x, rang.z) + 0.8 - rang.y) < 1.2) cutTile(w, rx, rz)
  for (const foe of w.foes) {
    if (foe.dead || rang.hit.has(foe.id)) continue
    if (Math.hypot(foe.x - rang.x, foe.z - rang.z) > foe.r + 0.6 || Math.abs(foe.g + foe.y + 0.6 - rang.y) > 1.6) continue
    rang.hit.add(foe.id)
    rang.back = true
    if (foe.kind === 'mother') {
      w.events.push({ kind: 'clink', x: rang.x, z: rang.z, y: rang.y })
      continue
    }
    if (foe.kind === 'bat') hurtFoe(w, foe, 1, rang)
    else {
      foe.stun = 2.6
      foe.flash = 0.12
      if (foe.state === 'charge' || foe.state === 'aim') foe.state = 'idle'
      w.events.push({ kind: 'stunFoe', x: foe.x, z: foe.z, y: foe.g + foe.y + 1.4 })
    }
  }
  for (const pickup of w.pickups) {
    if (pickup.held || pickup.kind === 'seed' || pickup.kind === 'container') continue
    if (Math.hypot(pickup.x - rang.x, pickup.z - rang.z) < 1.2 && Math.abs(pickup.y - rang.y) < 1.5) pickup.held = true
  }
  for (const pickup of w.pickups) if (pickup.held) {
    pickup.x = rang.x
    pickup.y = rang.y - 0.3
    pickup.z = rang.z
  }
}

// ── Foes ─────────────────────────────────────────────────────────────────────

function stepFoe(w: World, foe: Foe) {
  const hero = w.hero
  foe.t += DT
  if (foe.flash > 0) foe.flash -= DT
  const d = Math.hypot(hero.x - foe.x, hero.z - foe.z)
  const toHero = angleTo(foe.x, foe.z, hero.x, hero.z)
  // In the dungeon a foe wakes only when Rook is in its room; in the vale, when Rook is near and not far above or below.
  const awake = w.area.id === 'vale' ? d < 16 && Math.abs(hero.y - foe.g) < 4 : roomAt(w, foe.homeX, foe.homeZ) === w.room
  // Knocked back, perhaps over an edge.
  if (Math.hypot(foe.vx, foe.vz) > 0.5 && foe.kind !== 'shell' && foe.kind !== 'mother') {
    move(w, foe, foe.vx * DT, foe.vz * DT, foe.r, { others: false })
    foe.vx *= 0.85
    foe.vz *= 0.85
  }
  const walk = (speed: number, angle = foe.face) => move(w, foe, Math.sin(angle) * speed * DT, Math.cos(angle) * speed * DT, foe.r, { others: false, careful: true })
  if (foe.stun > 0) {
    foe.stun -= DT
    if (foe.kind === 'bat') foe.y += (0.5 - foe.y) * DT * 4
    else foe.y = 0
  } else switch (foe.kind) {
    case 'blob': {
      // Hops after Rook.
      if (!awake || d > 11) break
      if (foe.state === 'idle' && foe.t > 0.9) {
        foe.state = 'hop'
        foe.t = 0
        foe.face = toHero
      }
      if (foe.state === 'hop') {
        foe.y = Math.sin(Math.min(1, foe.t / 0.45) * Math.PI) * 1.1
        walk(5)
        if (foe.t > 0.45) {
          foe.state = 'idle'
          foe.t = 0
          foe.y = 0
        }
      }
      break
    }
    case 'thorn': {
      // Rooted; it spits a seed at Rook now and then.
      foe.face += diff(toHero, foe.face) * Math.min(1, DT * 3)
      if (awake && d < 13 && foe.t > 2.4) {
        foe.t = 0
        const up = Math.max(-0.5, Math.min(0.5, (hero.y + 0.9 - (foe.g + 1)) / Math.max(1, d)))
        w.shots.push({ x: foe.x + Math.sin(foe.face), z: foe.z + Math.cos(foe.face), y: foe.g + 1, vx: Math.sin(foe.face) * 11, vy: up * 11, vz: Math.cos(foe.face) * 11, life: 2, mine: false })
        w.events.push({ kind: 'spit', x: foe.x, z: foe.z })
      }
      break
    }
    case 'boar': {
      // Roots about near home; seeing Rook it paws the ground, then charges, and is dazed by what it runs into.
      if (foe.state === 'idle') {
        if (awake && d < 12 && foe.t > 1) {
          foe.state = 'aim'
          foe.t = 0
          w.events.push({ kind: 'snort', x: foe.x, z: foe.z })
        } else {
          const home = angleTo(foe.x, foe.z, foe.homeX, foe.homeZ)
          const wander = Math.hypot(foe.homeX - foe.x, foe.homeZ - foe.z) > 6 ? home : foe.face + Math.sin(foe.t * 0.7 + foe.id) * 0.03
          foe.face += diff(wander, foe.face) * Math.min(1, DT * 2)
          walk(1.6)
        }
      } else if (foe.state === 'aim') {
        foe.face += diff(toHero, foe.face) * Math.min(1, DT * 6)
        if (foe.t > 0.7) {
          foe.state = 'charge'
          foe.t = 0
          w.events.push({ kind: 'charge', x: foe.x, z: foe.z })
        }
      } else if (foe.state === 'charge') {
        const hit = walk(12)
        const blocked = hero.shield && d < foe.r + HERO_R + 0.7 && Math.abs(diff(angleTo(hero.x, hero.z, foe.x, foe.z), hero.face)) < 0.9
        if (hit || blocked) {
          foe.state = 'dazed'
          foe.t = 0
          w.events.push({ kind: blocked ? 'block' : 'thud', x: foe.x, z: foe.z, y: foe.g + 1 })
        } else if (foe.t > 1.4) {
          foe.state = 'idle'
          foe.t = 0
        }
      } else if (foe.t > 1.3) {
        foe.state = 'idle'
        foe.t = 0
      }
      break
    }
    case 'shell': {
      if (!awake) break
      if (foe.state === 'flipped') {
        if (foe.t > 2.6) {
          foe.state = 'idle'
          foe.t = 0
        }
        break
      }
      if (foe.state === 'idle') {
        foe.face += diff(toHero, foe.face) * Math.min(1, DT * 2)
        walk(1.2)
        if (d < 11 && foe.t > 1.6 && Math.abs(diff(toHero, foe.face)) < 0.3) {
          foe.state = 'charge'
          foe.t = 0
          w.events.push({ kind: 'charge', x: foe.x, z: foe.z })
        }
      } else if (foe.state === 'charge') {
        const hit = walk(10)
        // Into the wall, or into the shield: over it goes.
        const blocked = hero.shield && d < foe.r + HERO_R + 0.6 && Math.abs(diff(angleTo(hero.x, hero.z, foe.x, foe.z), hero.face)) < 0.9
        if (hit || blocked) {
          foe.state = 'flipped'
          foe.t = 0
          w.events.push({ kind: blocked ? 'block' : 'thud', x: foe.x, z: foe.z, y: foe.g + 1 })
        } else if (foe.t > 1.8) {
          foe.state = 'idle'
          foe.t = 0
        }
      }
      break
    }
    case 'bat': {
      if (!awake) {
        foe.y = 2.4
        break
      }
      if (foe.state === 'idle') {
        const a = foe.t * 1.4
        const tx = foe.homeX + Math.cos(a) * 3
        const tz = foe.homeZ + Math.sin(a) * 3
        foe.x += (tx - foe.x) * DT * 2
        foe.z += (tz - foe.z) * DT * 2
        foe.y += (2.4 - foe.y) * DT * 2
        if (d < 9 && foe.t > 2.5) {
          foe.state = 'dive'
          foe.t = 0
          foe.face = toHero
        }
      } else {
        // Down at Rook and back up.
        foe.x += Math.sin(foe.face) * 7 * DT
        foe.z += Math.cos(foe.face) * 7 * DT
        foe.y = 2.4 - Math.sin(Math.min(1, foe.t / 1.1) * Math.PI) * 1.6
        if (foe.t > 1.1) {
          foe.state = 'idle'
          foe.t = 0
          foe.homeX = foe.x
          foe.homeZ = foe.z
        }
      }
      break
    }
    case 'mother':
      stepMother(w, foe, awake)
      break
  }
  if (foe.kind === 'bat') foe.g = Math.max(0, groundOf(w.area, foe.x, foe.z))
  else foe.g = groundOf(w.area, foe.x, foe.z)
  // Knocked into a pit: gone.
  if (tileAt(w, foe.x, foe.z) === 'o' && foe.kind !== 'bat') {
    const tx = Math.floor(foe.x / TILE)
    const tz = Math.floor(foe.z / TILE)
    const inside = Math.min(foe.x - tx * TILE, (tx + 1) * TILE - foe.x, foe.z - tz * TILE, (tz + 1) * TILE - foe.z)
    if (inside > 0.6) return killFoe(w, foe, true)
  }
  // Touching Rook hurts (not a flipped shell, nor a bat up high, nor anything dazed, nor what Rook jumps over).
  const reach = foe.r + HERO_R
  const height = foe.kind === 'mother' ? 6 : 1.3
  const over = hero.y > foe.g + foe.y + height || hero.y + 1.8 < foe.g + foe.y
  const harmless = foe.stun > 0 || over || (foe.kind === 'shell' && foe.state === 'flipped') || (foe.kind === 'boar' && foe.state === 'dazed') || (foe.kind === 'bat' && foe.y > 1.9) || (foe.kind === 'mother' && foe.state === 'stunned')
  if (!harmless && d < reach) {
    const shielded = hero.shield && Math.abs(diff(angleTo(hero.x, hero.z, foe.x, foe.z), hero.face)) < 0.9
    if (shielded && foe.kind !== 'mother') {
      foe.vx = Math.sin(toHero + Math.PI) * 9
      foe.vz = Math.cos(toHero + Math.PI) * 9
      w.events.push({ kind: 'block', x: foe.x, z: foe.z, y: foe.g + 1 })
    } else hurtHero(w, (foe.kind === 'shell' || foe.kind === 'boar') && foe.state === 'charge' ? 2 : foe.kind === 'mother' ? 2 : 1, foe.x, foe.z)
  }
}

/**
 * The Thornmother: a great bulb on roots, closed and armoured. Every few seconds her eye opens on
 * top; a seed from the slingshot in it stuns her, she droops, and then the sword gets through.
 * Closed, she spits seeds and sweeps a vine round her (jump it, or roll through); she calls up
 * blobs now and then.
 */
function stepMother(w: World, foe: Foe, awake: boolean) {
  if (!awake) return
  const hero = w.hero
  const angry = foe.hp <= foe.max / 2
  const toHero = angleTo(foe.x, foe.z, hero.x, hero.z)
  foe.face += diff(toHero, foe.face) * Math.min(1, DT * 1.5)
  switch (foe.state) {
    case 'closed':
      if (foe.t > (angry ? 2.2 : 3)) {
        foe.state = Math.floor(foe.t * 10) % 2 && !w.vine ? 'sweep' : 'open'
        foe.t = 0
        if (foe.state === 'sweep') w.vine = { angle: toHero - 2.2, t: 0 }
        if (foe.state === 'open') w.events.push({ kind: 'eyeOpen' })
      } else if (Math.floor(foe.t * 60) % (angry ? 50 : 70) === 0) {
        for (const spread of [-0.35, 0, 0.35]) {
          const a = foe.face + spread
          w.shots.push({ x: foe.x + Math.sin(a) * 3, z: foe.z + Math.cos(a) * 3, y: foe.g + 1.4, vx: Math.sin(a) * 10, vy: 0, vz: Math.cos(a) * 10, life: 2.4, mine: false })
        }
        w.events.push({ kind: 'spit', x: foe.x, z: foe.z })
      }
      break
    case 'sweep': {
      // The vine goes round once, a little faster when she is angry; a jump, a roll or distance escapes it.
      const vine = w.vine!
      vine.t += DT
      if (vine.t > 0.7) vine.angle += DT * (angry ? 3.4 : 2.6)
      const d = Math.hypot(hero.x - foe.x, hero.z - foe.z)
      if (vine.t > 0.7 && d > 2.5 && d < 11 && hero.y < foe.g + 1 && Math.abs(diff(toHero, vine.angle)) < 0.22) hurtHero(w, 2, foe.x, foe.z)
      if (vine.t > 0.7 + (Math.PI * 2) / (angry ? 3.4 : 2.6)) {
        w.vine = undefined
        foe.state = 'closed'
        foe.t = 0
      }
      break
    }
    case 'open':
      if (foe.t > 2.6) {
        foe.state = 'closed'
        foe.t = 0
        w.events.push({ kind: 'eyeShut' })
      }
      break
    case 'stunned':
      if (foe.t > (angry ? 3.5 : 4.5)) {
        foe.state = 'closed'
        foe.t = 0
        // She wakes with blobs about her.
        for (const a of [0, Math.PI]) addFoe(w, 'blob', foe.x + Math.sin(foe.face + a + 1.5) * 6, foe.z + Math.cos(foe.face + a + 1.5) * 6)
        w.events.push({ kind: 'roar', x: foe.x, z: foe.z })
      }
      break
  }
}

/** Seeds: Rook's at foes and the eye in the wall; the foes' at Rook, stopped by the shield. */
function stepShots(w: World) {
  const hero = w.hero
  for (const shot of w.shots) {
    shot.x += shot.vx * DT
    shot.z += shot.vz * DT
    shot.y += shot.vy * DT
    shot.life -= DT
    const tile = tileAt(w, shot.x, shot.z)
    if (tile === 'x' && shot.mine) {
      shot.life = 0
      if (!has(w, 'eye')) {
        mark(w, 'eye')
        w.area.rows[18]![11] = '.'
        w.events.push({ kind: 'eyeHit' })
        w.events.push({ kind: 'shutter' })
        save(w)
      }
      continue
    }
    if ((isSolid(tile) && tile !== '~' && tile !== 'f' && solidAt(w.area, shot.x, shot.z)) || groundOf(w.area, shot.x, shot.z) > shot.y) {
      shot.life = 0
      w.events.push({ kind: 'thud', x: shot.x, z: shot.z, y: shot.y })
      continue
    }
    if (shot.mine) {
      for (const foe of w.foes) {
        if (foe.dead) continue
        if (foe.kind === 'mother') {
          // Only the open eye, up on top, takes a seed.
          if (Math.hypot(foe.x - shot.x, foe.z - shot.z) < 3.2) {
            shot.life = 0
            if (foe.state === 'open') {
              foe.state = 'stunned'
              foe.t = 0
              foe.flash = 0.3
              w.events.push({ kind: 'stun', x: foe.x, z: foe.z, y: foe.g + 6 })
            } else w.events.push({ kind: 'clink', x: shot.x, z: shot.z, y: shot.y })
          }
          continue
        }
        if (Math.hypot(foe.x - shot.x, foe.z - shot.z) < foe.r + 0.4 && Math.abs(foe.g + foe.y + 0.5 - shot.y) < 1.6) {
          shot.life = 0
          if (foe.kind === 'shell' && foe.state !== 'flipped') w.events.push({ kind: 'clink', x: foe.x, z: foe.z, y: shot.y })
          else hurtFoe(w, foe, 1)
          break
        }
      }
    } else if (Math.hypot(hero.x - shot.x, hero.z - shot.z) < HERO_R + 0.4 && Math.abs(hero.y + 1 - shot.y) < 1.2) {
      shot.life = 0
      const shielded = hero.shield && Math.abs(diff(Math.atan2(-shot.vx, -shot.vz), hero.face)) < 1
      if (shielded) w.events.push({ kind: 'block', x: shot.x, z: shot.z, y: shot.y })
      else hurtHero(w, 1, shot.x - shot.vx, shot.z - shot.vz)
    }
  }
  w.shots = w.shots.filter(shot => shot.life > 0)
}

function stepPickups(w: World) {
  const hero = w.hero
  const p = w.p
  for (const pickup of w.pickups) {
    pickup.age += DT
    if (pickup.held) continue
    const rest = groundOf(w.area, pickup.x, pickup.z) + 0.5
    if (pickup.y > rest || pickup.vy > 0) {
      pickup.vy -= GRAVITY * 0.8 * DT
      pickup.y = Math.max(rest, pickup.y + pickup.vy * DT)
      if (pickup.y === rest) pickup.vy = 0
    } else pickup.y = rest
  }
  w.pickups = w.pickups.filter(pickup => {
    if (pickup.held) return true
    const lasting = pickup.kind === 'seed' || pickup.kind === 'container' || pickup.kind === 'piece'
    if (pickup.age > 14 && !lasting) return false
    if (Math.hypot(pickup.x - hero.x, pickup.z - hero.z) > 1.4 || Math.abs(pickup.y - (hero.y + 0.8)) > 1.8 || pickup.age < 0.3) return true
    switch (pickup.kind) {
      case 'heart':
        p.hp = Math.min(p.max, p.hp + 2)
        break
      case 'ember':
        p.embers += 1
        break
      case 'bigEmber':
        p.embers += 5
        break
      case 'seeds':
        p.seeds = Math.min(40, p.seeds + 5)
        break
      case 'bombs':
        p.bombs = Math.min(20, p.bombs + 3)
        break
      case 'container':
        p.max += 2
        p.hp = p.max
        mark(w, 'container')
        break
      case 'piece':
        mark(w, `piece:${pickup.id}`)
        gainPiece(w)
        save(w)
        break
      case 'seed':
        mark(w, 'seed')
        w.phase = 'won'
        w.wonT = 0
        save(w)
        break
    }
    w.events.push({ kind: 'pick', text: pickup.kind === 'piece' ? (p.pieces % 4 === 0 ? 'pieceWhole' : 'piece') : pickup.kind, x: pickup.x, z: pickup.z, y: pickup.y })
    return false
  })
}

export function step(w: World, input: Input) {
  w.events.length = 0
  w.p.time += DT
  if (w.phase === 'won') {
    w.wonT += DT
    return
  }
  if (w.bubble && w.p.time > w.bubble.until) w.bubble = undefined
  stepHero(w, input)
  for (const foe of w.foes) if (!foe.dead) stepFoe(w, foe)
  w.foes = w.foes.filter(foe => !foe.dead)
  stepShots(w)
  stepBombs(w)
  stepRang(w)
  stepPickups(w)
  if (w.block) {
    w.block.t += DT * 2.5
    if (w.block.t >= 1) w.block = undefined
  }
  const hero = w.hero
  // The block goes back where it was when Rook leaves the room with it out of place.
  const room = roomAt(w, hero.x, hero.z)
  if (w.area.id === 'hollow' && room !== 'east' && w.room === 'east' && !has(w, 'plate')) {
    const rows = w.area.rows
    for (let y = 25; y <= 33; y++) for (let x = 25; x <= 33; x++) if (rows[y]![x] === 'B') rows[y]![x] = '.'
    rows[30]![27] = 'B'
  }
  if (room && room !== w.room) {
    w.room = room
    w.respawn = { x: hero.x, z: hero.z, face: hero.face }
    w.events.push({ kind: 'room', text: room })
  }
  // Ways between the vale and the Hollow.
  const tile = tileAt(w, hero.x, hero.z)
  if (tile === 'E') {
    const arrive = AREAS.hollow().arrive
    enterArea(w, 'hollow', arrive.x * TILE, arrive.y * TILE, arrive.face)
    save(w)
  } else if (tile === '<') {
    const arrive = AREAS.vale().arrive
    enterArea(w, 'vale', arrive.x * TILE, arrive.y * TILE, arrive.face)
    save(w)
  }
}
