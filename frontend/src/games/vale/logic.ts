import { Random } from '../random'
import type { Level } from '../registry'
import { type Area, type AreaId, AREAS, type ChestSpot, isSolid, type Person, TILE } from './world'

/**
 * Ember Vale: a 3D adventure with sword and shield. Rook lives in Emberford; the elder gives a
 * sword and a shield and sends Rook into the Rootdeep Hollow under the great tree for the Ember
 * Seed, which the Thornmother keeps. The hero walks where the stick points (as the camera looks),
 * slashes (three in a row; held and let go, a spin), raises the shield, rolls, locks on to a foe to
 * circle it, and later shoots a slingshot. Positions are in metres on the ground: x east, z south.
 */

export const DT = 1 / 60
export const HERO_R = 0.7
export const WALK = 7

/** What is kept between visits: where Rook is, what Rook has, and what has been done. */
export type Progress = {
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
  potion: boolean
  /** Chests opened, doors unlocked, shutters opened, the boss beaten, people talked to. */
  done: string[]
  deaths: number
  time: number
}

export type FoeKind = 'blob' | 'shell' | 'bat' | 'thorn' | 'mother'
export type Foe = {
  id: number
  kind: FoeKind
  x: number
  z: number
  y: number
  vx: number
  vz: number
  face: number
  hp: number
  max: number
  r: number
  state: string
  t: number
  flash: number
  homeX: number
  homeZ: number
  /** The swing that last hit it, so one swing hits once. */
  swing: number
  dead?: boolean
}

export type Shot = { x: number; z: number; y: number; vx: number; vy: number; vz: number; life: number; mine: boolean }
export type Pickup = { x: number; z: number; kind: 'heart' | 'ember' | 'bigEmber' | 'seeds' | 'seed' | 'container'; age: number }
export type Bubble = { who: string; key: string; until: number; x: number; z: number; y: number }
export type Event = { kind: string; x?: number; z?: number; text?: string }

export type Hero = {
  x: number
  z: number
  vx: number
  vz: number
  face: number
  act: 'idle' | 'slash' | 'spin' | 'roll' | 'hurt'
  actT: number
  combo: number
  swing: number
  charge: number
  held: boolean
  shield: boolean
  invuln: number
  walk: number
  push: number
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
  bubble?: Bubble
  events: Event[]
  camYaw: number
  lock?: number
  nextId: number
  /** The block in the east room, sliding: from where, to where, how far along. */
  block?: { fx: number; fz: number; tx: number; tz: number; t: number }
  /** Where Rook comes back after falling: the way into the room last entered. */
  respawn: { x: number; z: number; face: number }
  room?: string
  /** The boss's vine, sweeping round: its angle, or none. */
  vine?: { angle: number; t: number }
  phase: 'play' | 'won'
  wonT: number
}

export type Input = { x: number; y: number; sword: boolean; swordHeld: boolean; shield: boolean; lock: boolean; roll: boolean; item: boolean }

export const RULES: Record<Level, { hurt: number; foeHp: number; bossHp: number }> = {
  easy: { hurt: 0.5, foeHp: 0.75, bossHp: 7 },
  medium: { hurt: 1, foeHp: 1, bossHp: 10 },
  hard: { hurt: 2, foeHp: 1.25, bossHp: 13 },
}

const START = { x: 11.5 * TILE, z: 33.5 * TILE, face: Math.PI }

export function newProgress(): Progress {
  return { area: 'vale', x: START.x, z: START.z, face: START.face, hp: 6, max: 6, embers: 0, keys: 0, bigKey: false, sword: false, sling: false, seeds: 0, potion: false, done: [], deaths: 0, time: 0 }
}

/** The world as [progress] left it: its area built afresh, with what was done applied. */
export function newWorld(seed: string, level: Level, progress: Progress = newProgress()): World {
  const p: Progress = { ...progress, done: [...progress.done] }
  const world: World = {
    level,
    rng: new Random(seed, `vale-${level}-${p.time.toFixed(0)}`),
    p,
    area: AREAS[p.area](),
    hero: newHero(p.x, p.z, p.face),
    foes: [],
    shots: [],
    pickups: [],
    events: [],
    camYaw: p.face,
    nextId: 1,
    respawn: { x: p.x, z: p.z, face: p.face },
    phase: 'play',
    wonT: 0,
  }
  enterArea(world, p.area, p.x, p.z, p.face)
  return world
}

function newHero(x: number, z: number, face: number): Hero {
  return { x, z, vx: 0, vz: 0, face, act: 'idle', actT: 0, combo: 0, swing: 0, charge: 0, held: false, shield: false, invuln: 0, walk: 0, push: 0 }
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
  // Doors unlocked, shutters opened, the block on its plate.
  for (const what of w.p.done) {
    const [kind, at] = what.split('@')
    if (!at || !kind) continue
    const [area, tx, ty] = at.split(',')
    if (area !== id) continue
    if (kind === 'door') rows[Number(ty)]![Number(tx)] = '.'
  }
  if (id === 'hollow') {
    if (has(w, 'plate')) {
      rows[30]![27] = '.'
      rows[26]![31] = 'B'
      rows[23]![29] = '.'
    }
    if (has(w, 'eye')) rows[18]![11] = '.'
  }
  w.hero = newHero(x, z, face)
  w.camYaw = face
  w.lock = undefined
  w.shots = []
  w.pickups = []
  w.bubble = undefined
  w.vine = undefined
  w.block = undefined
  w.foes = []
  for (const spot of w.area.foes) {
    if (spot.kind === 'mother' && has(w, 'boss')) continue
    addFoe(w, spot.kind, (spot.x + 0.5) * TILE, (spot.y + 0.5) * TILE)
  }
  if (id === 'hollow' && has(w, 'boss') && !has(w, 'seed')) w.pickups.push({ x: 17.5 * TILE, z: 5.5 * TILE, kind: 'seed', age: 0 })
  w.respawn = { x, z, face }
  w.room = roomAt(w, x, z)
  w.p.x = x
  w.p.z = z
  w.p.face = face
  w.events.push({ kind: 'area', text: id })
}

function addFoe(w: World, kind: FoeKind, x: number, z: number) {
  const rules = RULES[w.level]
  const base = { blob: 2, shell: 3, bat: 1, thorn: 2, mother: rules.bossHp }[kind]
  const hp = kind === 'mother' ? base : Math.max(1, Math.round(base * rules.foeHp))
  const r = { blob: 0.8, shell: 0.9, bat: 0.6, thorn: 0.8, mother: 3 }[kind]
  w.foes.push({ id: w.nextId++, kind, x, z, y: kind === 'bat' ? 2.4 : 0, vx: 0, vz: 0, face: 0, hp, max: hp, r, state: kind === 'mother' ? 'closed' : 'idle', t: w.rng.next() * 2, flash: 0, homeX: x, homeZ: z, swing: -1 })
}

export const tileAt = (w: World, x: number, z: number) => w.area.rows[Math.floor(z / TILE)]?.[Math.floor(x / TILE)]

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

/**
 * Moves a round body of radius [r] by [dx], [dz], sliding along solid tiles; [onSolid] hears of
 * each solid tile it pushes against (a locked door, a block). True when it was stopped.
 */
function move(w: World, body: { x: number; z: number }, dx: number, dz: number, r: number, others = true, onSolid?: (tx: number, ty: number, nx: number, nz: number) => void): boolean {
  let stopped = false
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.3) || 1
  for (let s = 0; s < steps; s++) {
    body.x += dx / steps
    body.z += dz / steps
    const tx0 = Math.floor((body.x - r) / TILE)
    const tx1 = Math.floor((body.x + r) / TILE)
    const ty0 = Math.floor((body.z - r) / TILE)
    const ty1 = Math.floor((body.z + r) / TILE)
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (!isSolid(w.area.rows[ty]?.[tx]) && w.area.rows[ty]?.[tx] !== 'p') continue
        const cx = Math.max(tx * TILE, Math.min(body.x, (tx + 1) * TILE))
        const cz = Math.max(ty * TILE, Math.min(body.z, (ty + 1) * TILE))
        const ox = body.x - cx
        const oz = body.z - cz
        const d = Math.hypot(ox, oz)
        if (d >= r) continue
        stopped = true
        if (d > 1e-6) {
          body.x = cx + (ox / d) * r
          body.z = cz + (oz / d) * r
        } else body.z -= r
        onSolid?.(tx, ty, d > 1e-6 ? -ox / d : 0, d > 1e-6 ? -oz / d : 0)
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
  const a = angleTo(fromX, fromZ, hero.x, hero.z)
  hero.vx = Math.sin(a) * 9
  hero.vz = Math.cos(a) * 9
  w.events.push({ kind: 'hurt' })
  if (w.p.hp <= 0) {
    if (w.p.potion) {
      w.p.potion = false
      w.p.hp = w.p.max
      w.events.push({ kind: 'potion' })
    } else {
      w.p.deaths++
      w.p.hp = w.p.max
      w.events.push({ kind: 'faint' })
      const back = w.respawn
      enterArea(w, w.p.area, back.x, back.z, back.face)
    }
  }
}

/** The person Rook faces, near enough to talk to. */
function facingPerson(w: World): Person | undefined {
  const hero = w.hero
  return w.area.people.find(person => {
    const px = (person.x + 0.5) * TILE
    const pz = (person.y + 0.5) * TILE
    const d = Math.hypot(px - hero.x, pz - hero.z)
    return d < (person.who === 'merchant' ? 9.5 : 3.6) && Math.abs(diff(angleTo(hero.x, hero.z, px, pz), hero.face)) < 1
  })
}

function facingChest(w: World): ChestSpot | undefined {
  const hero = w.hero
  return w.area.chests.find(chest => {
    if (has(w, `chest:${chest.id}`)) return false
    const cx = (chest.x + 0.5) * TILE
    const cz = (chest.y + 0.5) * TILE
    return Math.hypot(cx - hero.x, cz - hero.z) < 3 && Math.abs(diff(angleTo(hero.x, hero.z, cx, cz), hero.face)) < 1.1
  })
}

/** What A would do now: talk, open, or swing. */
export function actionOf(w: World): 'talk' | 'open' | 'sword' | undefined {
  if (facingPerson(w)) return 'talk'
  if (facingChest(w)) return 'open'
  return w.p.sword ? 'sword' : undefined
}

function say(w: World, who: string, key: string, x: number, z: number, y = 2.6) {
  w.bubble = { who, key, until: w.p.time + 4.5, x, z, y }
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
      } else if (has(w, 'boss')) say(w, 'elder', 'elder.thanks', x, z)
      else say(w, 'elder', p.sling ? 'elder.sling' : 'elder.hint', x, z)
      break
    case 'merchant':
      if (!p.potion && p.embers >= 30) {
        p.embers -= 30
        p.potion = true
        say(w, 'merchant', 'merchant.potion', x, z)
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
  }
  mark(w, `talk:${person.who}`)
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
      break
    case 'embers':
      p.embers += 20
      break
    case 'heart':
      p.max += 2
      p.hp = p.max
      break
  }
  w.events.push({ kind: 'chest', text: chest.holds })
  save(w)
}

function save(w: World) {
  w.p.x = w.hero.x
  w.p.z = w.hero.z
  w.p.face = w.hero.face
  w.events.push({ kind: 'save' })
}

function stepHero(w: World, input: Input) {
  const hero = w.hero
  const p = w.p
  hero.invuln = Math.max(0, hero.invuln - DT)
  hero.actT += DT
  const locked = w.lock !== undefined ? w.foes.find(foe => foe.id === w.lock && !foe.dead) : undefined
  if (w.lock !== undefined && (!locked || Math.hypot(locked.x - hero.x, locked.z - hero.z) > 22)) w.lock = undefined
  // Which way the stick points, as the camera looks.
  const cy = w.camYaw
  const len = Math.hypot(input.x, input.y)
  const k = len > 1 ? 1 / len : 1
  const fx = Math.sin(cy)
  const fz = Math.cos(cy)
  let mx = (fx * -input.y + -Math.cos(cy) * input.x) * k
  let mz = (fz * -input.y + Math.sin(cy) * input.x) * k
  const moving = Math.hypot(mx, mz) > 0.1
  // Lock on, or let go.
  if (input.lock) {
    if (w.lock !== undefined) w.lock = undefined
    else {
      const near = w.foes.filter(foe => !foe.dead && Math.hypot(foe.x - hero.x, foe.z - hero.z) < 16).sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z))[0]
      if (near) {
        w.lock = near.id
        w.events.push({ kind: 'lock' })
      } else w.camYaw = hero.face
    }
  }
  hero.shield = p.sword && input.shield && hero.act !== 'roll' && hero.act !== 'spin'
  // Doing something: a swing, a roll, being knocked back.
  if (hero.act === 'hurt') {
    move(w, hero, hero.vx * DT, hero.vz * DT, HERO_R)
    hero.vx *= 0.88
    hero.vz *= 0.88
    if (hero.actT > 0.3) hero.act = 'idle'
    return
  }
  if (hero.act === 'roll') {
    move(w, hero, Math.sin(hero.face) * 13 * DT, Math.cos(hero.face) * 13 * DT, HERO_R)
    if (hero.actT > 0.42) hero.act = 'idle'
    return
  }
  if (hero.act === 'slash' || hero.act === 'spin') {
    swordHits(w)
    if (hero.act === 'slash' && hero.actT < 0.12) move(w, hero, Math.sin(hero.face) * 4 * DT, Math.cos(hero.face) * 4 * DT, HERO_R)
    if (hero.actT > (hero.act === 'spin' ? 0.5 : 0.28)) hero.act = 'idle'
    else return
  }
  // A: talk, open, or swing; held long and let go, a spin.
  if (input.sword) {
    const person = facingPerson(w)
    const chest = person ? undefined : facingChest(w)
    if (w.bubble && w.p.time < w.bubble.until && (person || chest)) w.bubble = undefined
    if (person) {
      talk(w, person)
      return
    }
    if (chest) {
      openChest(w, chest)
      return
    }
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
      if (hero.charge > 0.55) {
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
  if (input.roll && moving) {
    hero.face = Math.atan2(mx, mz)
    hero.act = 'roll'
    hero.actT = 0
    hero.invuln = Math.max(hero.invuln, 0.3)
    w.events.push({ kind: 'roll' })
    return
  }
  // The slingshot, straight ahead (or at the foe locked on).
  if (input.item && p.sling && p.seeds > 0) {
    p.seeds--
    const a = locked ? angleTo(hero.x, hero.z, locked.x, locked.z) : hero.face
    const up = locked ? Math.max(-0.4, Math.min(0.6, (locked.y + 0.6 - 1.2) / Math.max(1, Math.hypot(locked.x - hero.x, locked.z - hero.z)))) : 0.1
    w.shots.push({ x: hero.x + Math.sin(a) * 0.8, z: hero.z + Math.cos(a) * 0.8, y: 1.2, vx: Math.sin(a) * 30, vy: up * 30, vz: Math.cos(a) * 30, life: 0.9, mine: true })
    hero.face = a
    w.events.push({ kind: 'sling' })
  }
  // Walking.
  const speed = hero.shield || hero.charge > 0.2 ? 3 : WALK
  if (!moving) {
    mx = 0
    mz = 0
  }
  if (locked) hero.face = angleTo(hero.x, hero.z, locked.x, locked.z)
  else if (moving && !hero.shield) {
    const want = Math.atan2(mx, mz)
    hero.face += diff(want, hero.face) * Math.min(1, DT * 16)
  }
  hero.walk += moving ? DT * speed : 0
  // The kid will not let Rook out of the village without a sword.
  const before = { x: hero.x, z: hero.z }
  move(w, hero, mx * speed * DT, mz * speed * DT, HERO_R, true, (tx, ty, nx, nz) => pushAgainst(w, tx, ty, nx, nz))
  if (w.area.id === 'vale' && !p.sword && hero.z < 24.6 * TILE && before.z >= 24.6 * TILE) {
    hero.z = 24.6 * TILE + 0.05
    const kid = w.area.people.find(person => person.who === 'kid')!
    if (!w.bubble || w.bubble.key !== 'kid.stop') say(w, 'kid', 'kid.stop', (kid.x + 0.5) * TILE, (kid.y + 0.5) * TILE, 1.9)
  }
  if (!moving) hero.push = 0
  // The camera swings round behind as Rook walks, quickly behind the shield.
  if (locked) {
    const want = angleTo(hero.x, hero.z, locked.x, locked.z)
    w.camYaw += diff(want, w.camYaw) * Math.min(1, DT * 4)
  } else if (hero.shield) w.camYaw += diff(hero.face, w.camYaw) * Math.min(1, DT * 8)
  else if (moving && Math.abs(diff(hero.face, w.camYaw)) < 2.4) w.camYaw += diff(hero.face, w.camYaw) * Math.min(1, DT * 1.3)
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
  } else if ((tile === 'k' || tile === 'K') && !w.bubble) {
    w.bubble = { who: 'rook', key: tile === 'k' ? 'rook.locked' : 'rook.bigLocked', until: p.time + 2.5, x: w.hero.x, z: w.hero.z, y: 2.2 }
  } else if (tile === 'B' && !w.block) {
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

/** What the sword reaches now: foes, grass, pots. */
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
    if (foe.kind === 'bat' && foe.y > 1.9) continue
    foe.swing = hero.swing
    hurtFoe(w, foe, spin ? 2 : 1)
  }
  // Grass and pots within reach.
  const tiles = spin ? 1 : 1
  const hx = Math.floor(hero.x / TILE)
  const hz = Math.floor(hero.z / TILE)
  for (let ty = hz - tiles; ty <= hz + tiles; ty++) {
    for (let tx = hx - tiles; tx <= hx + tiles; tx++) {
      const tile = w.area.rows[ty]?.[tx]
      if (tile !== ',' && tile !== 'p') continue
      const cx = (tx + 0.5) * TILE
      const cz = (ty + 0.5) * TILE
      const d = Math.hypot(cx - hero.x, cz - hero.z)
      if (d > reach + 1.6) continue
      if (!spin && Math.abs(diff(angleTo(hero.x, hero.z, cx, cz), hero.face)) > 1.1) continue
      w.area.rows[ty]![tx] = '.'
      w.events.push({ kind: tile === ',' ? 'cut' : 'pot', x: cx, z: cz })
      drop(w, cx, cz, tile === ',' ? 0.3 : 0.7)
    }
  }
}

function drop(w: World, x: number, z: number, chance: number) {
  if (w.rng.next() > chance) return
  const p = w.p
  const roll = w.rng.next()
  const kind: Pickup['kind'] = p.hp < p.max && roll < 0.35 ? 'heart' : p.sling && p.seeds < 20 && roll < 0.55 ? 'seeds' : roll < 0.92 ? 'ember' : 'bigEmber'
  w.pickups.push({ x, z, kind, age: 0 })
}

function hurtFoe(w: World, foe: Foe, dmg: number) {
  const hero = w.hero
  // A shellback's shell turns a blade, unless it lies on its back.
  if (foe.kind === 'shell' && foe.state !== 'flipped') {
    w.events.push({ kind: 'clink', x: foe.x, z: foe.z })
    const a = angleTo(hero.x, hero.z, foe.x, foe.z)
    move(w, foe, Math.sin(a) * 1.2, Math.cos(a) * 1.2, foe.r, false)
    return
  }
  if (foe.kind === 'mother' && foe.state !== 'stunned') {
    w.events.push({ kind: 'clink', x: foe.x, z: foe.z })
    return
  }
  foe.hp -= dmg
  foe.flash = 0.15
  if (foe.kind !== 'mother') {
    const a = angleTo(hero.x, hero.z, foe.x, foe.z)
    foe.vx = Math.sin(a) * 8
    foe.vz = Math.cos(a) * 8
  }
  if (foe.hp > 0) {
    w.events.push({ kind: 'hit', x: foe.x, z: foe.z })
    return
  }
  foe.dead = true
  w.events.push({ kind: foe.kind === 'mother' ? 'bossDown' : 'poof', x: foe.x, z: foe.z })
  if (w.lock === foe.id) w.lock = undefined
  if (foe.kind === 'mother') {
    mark(w, 'boss')
    w.vine = undefined
    w.shots = w.shots.filter(shot => shot.mine)
    for (const other of w.foes) other.dead = true
    w.pickups.push({ x: foe.x, z: foe.z, kind: 'seed', age: 0 })
    w.pickups.push({ x: foe.x + 3, z: foe.z + 3, kind: 'container', age: 0 })
    save(w)
  } else drop(w, foe.x, foe.z, 0.5)
}

// ── Foes ─────────────────────────────────────────────────────────────────────

function stepFoe(w: World, foe: Foe) {
  const hero = w.hero
  foe.t += DT
  if (foe.flash > 0) foe.flash -= DT
  const d = Math.hypot(hero.x - foe.x, hero.z - foe.z)
  const toHero = angleTo(foe.x, foe.z, hero.x, hero.z)
  // In the dungeon a foe wakes only when Rook is in its room.
  const awake = w.area.id === 'vale' ? d < 16 : roomAt(w, foe.homeX, foe.homeZ) === w.room
  // Knocked back.
  if (Math.hypot(foe.vx, foe.vz) > 0.5 && foe.kind !== 'shell' && foe.kind !== 'mother') {
    move(w, foe, foe.vx * DT, foe.vz * DT, foe.r, false)
    foe.vx *= 0.85
    foe.vz *= 0.85
  }
  switch (foe.kind) {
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
        move(w, foe, Math.sin(foe.face) * 5 * DT, Math.cos(foe.face) * 5 * DT, foe.r, false)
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
        w.shots.push({ x: foe.x + Math.sin(foe.face), z: foe.z + Math.cos(foe.face), y: 1, vx: Math.sin(foe.face) * 11, vy: 0, vz: Math.cos(foe.face) * 11, life: 2, mine: false })
        w.events.push({ kind: 'spit', x: foe.x, z: foe.z })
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
        move(w, foe, Math.sin(foe.face) * 1.2 * DT, Math.cos(foe.face) * 1.2 * DT, foe.r, false)
        if (d < 11 && foe.t > 1.6 && Math.abs(diff(toHero, foe.face)) < 0.3) {
          foe.state = 'charge'
          foe.t = 0
          w.events.push({ kind: 'charge', x: foe.x, z: foe.z })
        }
      } else if (foe.state === 'charge') {
        const hit = move(w, foe, Math.sin(foe.face) * 10 * DT, Math.cos(foe.face) * 10 * DT, foe.r, false)
        // Into the wall, or into the shield: over it goes.
        const blocked = hero.shield && d < foe.r + HERO_R + 0.6 && Math.abs(diff(angleTo(hero.x, hero.z, foe.x, foe.z), hero.face)) < 0.9
        if (hit || blocked) {
          foe.state = 'flipped'
          foe.t = 0
          w.events.push({ kind: blocked ? 'block' : 'thud', x: foe.x, z: foe.z })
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
  // Touching Rook hurts (not a flipped shell, nor a bat up high).
  const reach = foe.r + HERO_R
  const harmless = (foe.kind === 'shell' && foe.state === 'flipped') || (foe.kind === 'bat' && foe.y > 1.9) || (foe.kind === 'mother' && foe.state === 'stunned')
  if (!harmless && d < reach) {
    const shielded = hero.shield && Math.abs(diff(angleTo(hero.x, hero.z, foe.x, foe.z), hero.face)) < 0.9
    if (shielded && foe.kind !== 'mother') {
      foe.vx = Math.sin(toHero + Math.PI) * 9
      foe.vz = Math.cos(toHero + Math.PI) * 9
      w.events.push({ kind: 'block', x: foe.x, z: foe.z })
    } else hurtHero(w, foe.kind === 'shell' && foe.state === 'charge' ? 2 : foe.kind === 'mother' ? 2 : 1, foe.x, foe.z)
  }
}

/**
 * The Thornmother: a great bulb on roots, closed and armoured. Every few seconds her eye opens on
 * top; a seed from the slingshot in it stuns her, she droops, and then the sword gets through.
 * Closed, she spits seeds and sweeps a vine round her; she calls up blobs now and then.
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
          w.shots.push({ x: foe.x + Math.sin(a) * 3, z: foe.z + Math.cos(a) * 3, y: 1.4, vx: Math.sin(a) * 10, vy: 0, vz: Math.cos(a) * 10, life: 2.4, mine: false })
        }
        w.events.push({ kind: 'spit', x: foe.x, z: foe.z })
      }
      break
    case 'sweep': {
      // The vine goes round once, a little faster when she is angry; a roll or distance escapes it.
      const vine = w.vine!
      vine.t += DT
      if (vine.t > 0.7) vine.angle += DT * (angry ? 3.4 : 2.6)
      const d = Math.hypot(hero.x - foe.x, hero.z - foe.z)
      if (vine.t > 0.7 && d > 2.5 && d < 11 && Math.abs(diff(toHero, vine.angle)) < 0.22) hurtHero(w, 2, foe.x, foe.z)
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
    if (isSolid(tile) && tile !== '~' && tile !== 'f') {
      shot.life = 0
      w.events.push({ kind: 'thud', x: shot.x, z: shot.z })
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
              w.events.push({ kind: 'stun', x: foe.x, z: foe.z })
            } else w.events.push({ kind: 'clink', x: shot.x, z: shot.z })
          }
          continue
        }
        if (Math.hypot(foe.x - shot.x, foe.z - shot.z) < foe.r + 0.4 && Math.abs(foe.y + 0.5 - shot.y) < 1.6) {
          shot.life = 0
          if (foe.kind === 'shell' && foe.state !== 'flipped') w.events.push({ kind: 'clink', x: foe.x, z: foe.z })
          else hurtFoe(w, foe, 1)
          break
        }
      }
    } else if (Math.hypot(hero.x - shot.x, hero.z - shot.z) < HERO_R + 0.4) {
      shot.life = 0
      const shielded = hero.shield && Math.abs(diff(Math.atan2(-shot.vx, -shot.vz), hero.face)) < 1
      if (shielded) w.events.push({ kind: 'block', x: shot.x, z: shot.z })
      else hurtHero(w, 1, shot.x - shot.vx, shot.z - shot.vz)
    }
  }
  w.shots = w.shots.filter(shot => shot.life > 0)
}

function stepPickups(w: World) {
  const hero = w.hero
  const p = w.p
  for (const pickup of w.pickups) pickup.age += DT
  w.pickups = w.pickups.filter(pickup => {
    if (pickup.age > 14 && pickup.kind !== 'seed' && pickup.kind !== 'container') return false
    if (Math.hypot(pickup.x - hero.x, pickup.z - hero.z) > 1.4 || pickup.age < 0.3) return true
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
      case 'container':
        p.max += 2
        p.hp = p.max
        mark(w, 'container')
        break
      case 'seed':
        mark(w, 'seed')
        w.phase = 'won'
        w.wonT = 0
        save(w)
        break
    }
    w.events.push({ kind: 'pick', text: pickup.kind })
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
