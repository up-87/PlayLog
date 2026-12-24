import { Random } from '../random'
import {
  ARMOR_GUARD, ARMOR_LIFE, type Attack, BEASTS, type BeastKind, BLOWS, type Looks, MOVES, QUARRY, RECIPES, REWARD, UNLOCK, type WeaponType, WEAPON_POWER, type ZoneId,
} from './data'
import { free, heightAt, lavaDepth, type Place, placeOf, poolDepth, WATER } from './world'

/**
 * Ashen Hunt's play, sixty steps a second: the hunter (walk, sprint, roll, the weapon's chain of
 * blows and its heavy blow, potions, carving), the beasts (roaming, noticing, choosing a blow by
 * where the hunters stand, winding up so it can be read, enraged at half life, limping off near
 * the end), and the hunt (won when the quarry falls, failed at the third faint).
 *
 * Online, the hunter who came first runs the beasts; the others send their blows to it, and each
 * works out for themselves whether a beast's blow, as it is shown, caught them.
 */

export const DT = 1 / 60
export const WALK = 4.2
export const SPRINT = 6.8
export const ROLL = 0.55

export type HunterSave = {
  v: 1
  looks: Looks
  weapon: WeaponType
  /** The tier of each weapon owned (absent: not owned). */
  weapons: Partial<Record<WeaponType, number>>
  armor: number
  mats: Record<string, number>
  marks: number
  kills: Record<string, number>
  potions: number
  hunts: number
}

export type HAct = '' | 'light' | 'heavy' | 'charge' | 'roll' | 'drink' | 'hurt' | 'down' | 'carve'
export type Hunter = {
  x: number; z: number; y: number; face: number; speed: number; walk: number
  hp: number; max: number; stam: number
  act: HAct; actT: number; combo: number; charge: number; queued: boolean
  inv: number; poison: number; knockX: number; knockZ: number; faints: number; heal: number
  sprinting: boolean
}

export type BAct = 'idle' | 'walk' | 'turn' | 'flinch' | 'stun' | 'dead' | 'flee' | Attack
export type BeastState = {
  id: number; kind: BeastKind; x: number; z: number; face: number; hp: number; max: number
  act: BAct; t: number; seq: number; tx: number; tz: number; aim: [number, number]; rage: boolean; aware: boolean
  head: number; tail: number; broke: { head?: boolean; tail?: boolean }; stun: number; hurt: number; cool: number; limped: boolean
  pools: [number, number, number][]; target: string; home: [number, number]
}

export type Ev =
  | { k: 'sound'; s: string; x?: number; z?: number }
  | { k: 'hitFx'; x: number; y: number; z: number; dmg: number; part: string; big: boolean }
  | { k: 'hurt'; dmg: number }
  | { k: 'blow'; id: number; dmg: number; part: 'head' | 'body' | 'tail'; stun: number }
  | { k: 'break'; id: number; part: 'head' | 'tail' }
  | { k: 'slain'; id: number; kind: BeastKind }
  | { k: 'won' }
  | { k: 'failed' }
  | { k: 'faint' }
  | { k: 'carved'; id: string }
  | { k: 'open'; what: 'forge' | 'board' | 'chest' | 'gate' }
  | { k: 'roar' }
  | { k: 'quake'; x: number; z: number; power: number }

export type Input = { x: number; y: number; sprint: boolean; light: boolean; heavy: boolean; heavyHeld: boolean; roll: boolean; drink: boolean; act: boolean; lock: boolean }

/** Another hunter here, as their last state said. */
export type Other = { name: string; x: number; z: number; hp: number }

export type World = {
  place: Place
  zone?: ZoneId
  hunter: Hunter
  save: HunterSave
  beasts: BeastState[]
  /** Whether this browser runs the beasts (offline, or the first hunter here). */
  runs: boolean
  others: Other[]
  events: Ev[]
  time: number
  rng: Random
  lock?: number
  hunt: { state: 'none' | 'on' | 'won' | 'failed'; started: number; carves: Record<number, number>; rewarded: boolean; reward: Record<string, number>; marks: number }
  /** Which of the beasts' blows already caught this hunter: "id:seq". */
  hitBy: Set<string>
  camYaw: number
  dirty: boolean
  /** How hard the beasts hit this hunter: by the level chosen (half on easy, more on hard). */
  harm: number
}

// ── Setting up ───────────────────────────────────────────────────────────────

export function newHunterSave(looks: Looks, weapon: WeaponType): HunterSave {
  return { v: 1, looks, weapon, weapons: { [weapon]: 0 }, armor: 0, mats: {}, marks: 400, kills: {}, potions: 5, hunts: 0 }
}

export const maxLife = (save: HunterSave) => 100 + ARMOR_LIFE[save.armor]!

function newHunter(save: HunterSave, at: [number, number], place: Place): Hunter {
  const max = maxLife(save)
  return { x: at[0], z: at[1], y: heightAt(place, at[0], at[1]), face: Math.PI, speed: 0, walk: 0, hp: max, max, stam: 100, act: '', actT: 0, combo: 0, charge: 0, queued: false, inv: 0, poison: 0, knockX: 0, knockZ: 0, faints: 0, heal: 0, sprinting: false }
}

/** The town, or a hunt in [zone]. */
export function newWorld(save: HunterSave, zone?: ZoneId, seed = String(Date.now())): World {
  const place = placeOf(zone ?? 'town')
  const w: World = {
    place, zone, save, hunter: newHunter(save, place.camp, place), beasts: [], runs: true, others: [], events: [], time: 0, rng: new Random(seed, 'ashen|live'),
    hunt: { state: zone ? 'on' : 'none', started: 0, carves: {}, rewarded: false, reward: {}, marks: 0 }, hitBy: new Set(), camYaw: Math.PI, dirty: false, harm: 1,
  }
  if (zone) w.beasts = beastsFor(place, zone)
  return w
}

export function beastsFor(place: Place, zone: ZoneId): BeastState[] {
  const make = (id: number, kind: BeastKind, at: [number, number]): BeastState => {
    const beast = BEASTS[kind]
    return {
      id, kind, x: at[0], z: at[1], face: 0, hp: beast.hp, max: beast.hp, act: 'idle', t: 0, seq: 0, tx: at[0], tz: at[1], aim: [at[0], at[1]], rage: false, aware: false,
      head: 0, tail: 0, broke: {}, stun: 0, hurt: 0, cool: 1.5, limped: false, pools: [], target: '', home: at,
    }
  }
  const out = [make(1, QUARRY[zone], place.lairs[0]!)]
  place.dens.forEach(([x, z], k) => {
    for (let n = 0; n < 2; n++) out.push(make(10 + k * 2 + n, 'gnasher', [x + n * 2.5, z + (k % 2) * 2]))
  })
  return out
}

/** Whether a hunting ground may be entered: the one before it won once. */
export function unlocked(save: HunterSave, zone: ZoneId) {
  const need = UNLOCK[zone]
  return !need || (save.kills[need] ?? 0) > 0
}

/** The hunter's rank: one for each hunt won, the first ten count one each, then every second. */
export const rankOf = (save: HunterSave) => {
  const won = Object.entries(save.kills).filter(([kind]) => kind !== 'gnasher').reduce((n, [, k]) => n + k, 0)
  return 1 + Math.min(10, won) + Math.floor(Math.max(0, won - 10) / 2)
}

// ── Forge and chest ──────────────────────────────────────────────────────────

export function canAfford(save: HunterSave, tier: number) {
  const recipe = RECIPES[tier]
  if (!recipe) return false
  return save.marks >= recipe.marks && Object.entries(recipe.mats).every(([id, n]) => (save.mats[id] ?? 0) >= n)
}

function pay(save: HunterSave, tier: number) {
  const recipe = RECIPES[tier]!
  save.marks -= recipe.marks
  for (const [id, n] of Object.entries(recipe.mats)) save.mats[id] = (save.mats[id] ?? 0) - n
}

/** Forges the next tier of the weapon in hand, or of the armour. */
export function forge(save: HunterSave, what: 'weapon' | 'armor'): boolean {
  const tier = (what === 'weapon' ? save.weapons[save.weapon] ?? 0 : save.armor) + 1
  if (!canAfford(save, tier)) return false
  pay(save, tier)
  if (what === 'weapon') save.weapons[save.weapon] = tier
  else save.armor = tier
  return true
}

export const NEW_WEAPON = 250
/** Takes up another kind of weapon: bought in iron the first time. */
export function takeWeapon(save: HunterSave, type: WeaponType): boolean {
  if (save.weapons[type] === undefined) {
    if (save.marks < NEW_WEAPON) return false
    save.marks -= NEW_WEAPON
    save.weapons[type] = 0
  }
  save.weapon = type
  return true
}

export const POTION_PRICE = 40
export const POTIONS_FREE = 5
export const POTIONS_MAX = 10
/** The supply chest: potions up to five for nothing, more for marks. */
export function restock(save: HunterSave) {
  if (save.potions < POTIONS_FREE) save.potions = POTIONS_FREE
}
export function buyPotion(save: HunterSave): boolean {
  if (save.potions >= POTIONS_MAX || save.marks < POTION_PRICE) return false
  save.marks -= POTION_PRICE
  save.potions++
  return true
}

// ── Each step ────────────────────────────────────────────────────────────────

const angleTo = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.x - from.x, to.z - from.z)
const diff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

export function step(w: World, input: Input) {
  w.events = []
  w.time += DT
  if (w.hunt.state === 'on') w.hunt.started += DT
  stepHunter(w, input)
  if (w.runs) for (const beast of w.beasts) thinkBeast(w, beast)
  else for (const beast of w.beasts) beast.t += DT
  for (const beast of w.beasts) blowsOf(w, beast)
  if (w.lock !== undefined) {
    const locked = w.beasts.find(beast => beast.id === w.lock)
    if (!locked || locked.act === 'dead' || Math.hypot(locked.x - w.hunter.x, locked.z - w.hunter.z) > 40) w.lock = undefined
  }
  // The camera follows: behind the hunter as they run, or framing the beast locked on.
  const hunter = w.hunter
  const locked = w.lock !== undefined ? w.beasts.find(beast => beast.id === w.lock) : undefined
  if (locked) w.camYaw += diff(angleTo(hunter, locked), w.camYaw) * Math.min(1, DT * 5)
  else if (hunter.speed > 1 && Math.abs(diff(hunter.face, w.camYaw)) < 2.3) w.camYaw += diff(hunter.face, w.camYaw) * Math.min(1, DT * 1.6)
}

function stepHunter(w: World, input: Input) {
  const h = w.hunter
  const place = w.place
  h.inv = Math.max(0, h.inv - DT)
  if (h.act) h.actT += DT
  if (h.act === 'down') {
    if (h.actT > 3) {
      // Carried back to camp.
      Object.assign(h, { x: place.camp[0], z: place.camp[1], hp: h.max, act: '', actT: 0, poison: 0, inv: 2, stam: 100 })
      if (h.faints >= 3 && w.hunt.state === 'on') {
        w.hunt.state = 'failed'
        w.events.push({ k: 'failed' })
      }
    }
    return
  }
  // Poison, healing, lava.
  if (h.poison > 0) {
    h.poison -= DT
    h.hp -= DT * 3
  }
  if (h.heal > 0) {
    const part = Math.min(h.heal, DT * 20)
    h.heal -= part
    h.hp = Math.min(h.max, h.hp + part)
  }
  if (lavaDepth(place, h.x, h.z) > 0.3) hurt(w, DT * 14, 0, 0, false)
  if (h.hp <= 0) return faint(w)
  if (input.lock) {
    if (w.lock !== undefined) w.lock = undefined
    else {
      const near = w.beasts.filter(beast => beast.act !== 'dead').sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0]
      if (near && Math.hypot(near.x - h.x, near.z - h.z) < 35) w.lock = near.id
    }
  }
  const weapon = MOVES[w.save.weapon]
  const tier = w.save.weapons[w.save.weapon] ?? 0
  const locked = w.lock !== undefined ? w.beasts.find(beast => beast.id === w.lock) : undefined
  // The stick, as the camera looks.
  const len = Math.min(1, Math.hypot(input.x, input.y))
  const cy = w.camYaw
  const dirX = len > 0.15 ? (Math.sin(cy) * -input.y - Math.cos(cy) * input.x) / Math.max(1, Math.hypot(input.x, input.y)) : 0
  const dirZ = len > 0.15 ? (Math.cos(cy) * -input.y + Math.sin(cy) * input.x) / Math.max(1, Math.hypot(input.x, input.y)) : 0
  const wants = len > 0.15 ? Math.atan2(dirX, dirZ) : h.face
  // Starting things.
  const canChain = h.act === '' || (h.act === 'light' && h.actT > (weapon.light[h.combo]?.hit ?? 0) + 0.08)
  if (input.roll && h.stam >= 20 && h.act !== 'roll' && h.act !== 'hurt' && h.act !== 'drink' && (h.act === '' || h.act === 'light' || h.act === 'charge' || (h.act === 'heavy' && h.actT > 0.4))) {
    h.act = 'roll'
    h.actT = 0
    h.stam -= 22
    h.face = wants
    h.inv = 0.32
    h.queued = false
    w.events.push({ k: 'sound', s: 'dash' })
  } else if (input.drink && h.act === '' && w.save.potions > 0 && w.hunt.state !== 'none') {
    h.act = 'drink'
    h.actT = 0
    w.save.potions--
    w.dirty = true
  } else if (input.act && h.act === '' && w.hunt.state !== 'none') {
    const corpse = carvable(w)
    if (corpse) {
      h.act = 'carve'
      h.actT = 0
      h.face = angleTo(h, corpse)
    }
  } else if (input.act && h.act === '' && w.hunt.state === 'none') {
    const spot = spotNear(w)
    if (spot) w.events.push({ k: 'open', what: spot })
  } else if (input.light && w.hunt.state !== 'none' || (input.light && h.act === 'light')) {
    if (h.act === 'light' && !canChain) h.queued = true
    else if (canChain) startLight(w, locked, wants, len > 0.15)
  } else if (input.heavy && h.act === '' && w.hunt.state !== 'none') {
    if (weapon.heavy.stamina && h.stam < weapon.heavy.stamina) return
    if (weapon.charge) {
      h.act = 'charge'
      h.actT = 0
      h.charge = 0
    } else {
      h.act = 'heavy'
      h.actT = 0
      h.charge = 0
      h.stam -= weapon.heavy.stamina ?? 0
    }
    if (locked) h.face = angleTo(h, locked)
    else if (len > 0.15) h.face = wants
  }
  // Doing them.
  let speed = 0
  let moveFace = h.face
  switch (h.act) {
    case '': {
      h.sprinting = input.sprint && len > 0.15 && h.stam > 1
      if (len > 0.15) {
        h.face += diff(wants, h.face) * Math.min(1, DT * 12)
        speed = (h.sprinting ? SPRINT : WALK) * len
        if (poolDepth(w.place, h.x, h.z) > 0.3) speed *= 0.6
      }
      moveFace = h.face
      break
    }
    case 'roll':
      speed = 9 * Math.max(0, 1 - h.actT / ROLL) + 2
      if (h.actT >= ROLL) h.act = ''
      break
    case 'light': {
      const move = weapon.light[h.combo]!
      if (h.actT < move.hit) speed = (move.lunge ?? 0) * 3.2
      if (Math.abs(h.actT - move.hit) < DT / 2) swing(w, move, tier, 1)
      if (h.actT >= move.time) {
        if (h.queued && h.combo + 1 < weapon.light.length) {
          h.combo++
          h.actT = 0
          h.queued = false
          if (locked) h.face = angleTo(h, locked)
          else if (len > 0.15) h.face = wants
          w.events.push({ k: 'sound', s: 'swing' })
        } else {
          h.act = ''
          h.combo = 0
          h.queued = false
        }
      }
      break
    }
    case 'charge': {
      h.charge = Math.min(weapon.charge!, h.charge + DT)
      if (len > 0.15) h.face += diff(wants, h.face) * Math.min(1, DT * 2.5)
      if (!input.heavyHeld || h.charge >= weapon.charge! + 0.4) {
        h.act = 'heavy'
        h.actT = 0
        w.events.push({ k: 'sound', s: h.charge > weapon.charge! * 0.66 ? 'whip' : 'swing' })
      }
      break
    }
    case 'heavy': {
      const move = weapon.heavy
      if (h.actT < move.hit) speed = (move.lunge ?? 0) * 3
      const level = weapon.charge ? 1 + Math.min(2, Math.floor((h.charge / weapon.charge) * 3)) * 0.55 : 1
      if (move.hits) {
        // The twin blades' whirl: several cuts while it spins.
        const gap = (move.time - move.hit) / move.hits
        for (let k = 0; k < move.hits; k++) if (Math.abs(h.actT - (move.hit + k * gap)) < DT / 2) swing(w, move, tier, 1)
        h.face += DT * 14
      } else if (Math.abs(h.actT - move.hit) < DT / 2) swing(w, move, tier, level)
      if (h.actT >= move.time) h.act = ''
      break
    }
    case 'drink':
      speed = len > 0.15 ? 1.2 : 0
      if (len > 0.15) h.face += diff(wants, h.face) * Math.min(1, DT * 6)
      if (Math.abs(h.actT - 0.8) < DT / 2) {
        h.heal += 40
        h.poison = 0
        w.events.push({ k: 'sound', s: 'heart' })
      }
      if (h.actT >= 1.4) h.act = ''
      break
    case 'hurt':
      h.x += h.knockX * DT
      h.z += h.knockZ * DT
      h.knockX *= Math.exp(-DT * 5)
      h.knockZ *= Math.exp(-DT * 5)
      if (h.actT >= 0.7) h.act = ''
      break
    case 'carve':
      if (h.actT >= 1.1) {
        h.act = ''
        carve(w)
      }
      break
  }
  // Stamina: sprinting and the whirl use it, rest brings it back.
  if (h.act === '' && h.sprinting) h.stam = Math.max(0, h.stam - DT * 18)
  else if (h.act !== 'roll' && h.act !== 'heavy') h.stam = Math.min(100, h.stam + DT * 26)
  h.speed += (speed - h.speed) * Math.min(1, DT * (h.act === 'roll' ? 30 : 12))
  if (h.speed > 0.05) {
    const dx = Math.sin(moveFace) * h.speed * DT
    const dz = Math.cos(moveFace) * h.speed * DT
    if (free(w.place, h.x + dx, h.z + dz, 0.4, h.y) && !inBeast(w, h.x + dx, h.z + dz)) {
      h.x += dx
      h.z += dz
    } else if (free(w.place, h.x + dx, h.z, 0.4, h.y) && !inBeast(w, h.x + dx, h.z)) h.x += dx
    else if (free(w.place, h.x, h.z + dz, 0.4, h.y) && !inBeast(w, h.x, h.z + dz)) h.z += dz
  }
  h.walk += (h.speed * DT) / 1.1
  const ground = heightAt(w.place, h.x, h.z)
  h.y = h.y > ground + 0.05 ? Math.max(ground, h.y - DT * 12) : ground
  // In town, the gate leads out to the hunting grounds.
  if (w.hunt.state === 'none' && h.z > w.place.size - 4.5) {
    h.z = w.place.size - 5
    w.events.push({ k: 'open', what: 'gate' })
  }
}

function startLight(w: World, locked: BeastState | undefined, wants: number, steering: boolean) {
  const h = w.hunter
  h.act = 'light'
  h.actT = 0
  h.combo = 0
  h.queued = false
  if (locked) h.face = angleTo(h, locked)
  else if (steering) h.face = wants
  w.events.push({ k: 'sound', s: 'swing' })
}

const inBeast = (w: World, x: number, z: number) => w.beasts.some(beast => beast.act !== 'dead' && Math.hypot(beast.x - x, beast.z - z) < BEASTS[beast.kind].size * 0.9 + 0.3)

/** Where the beast's head and tail are. */
export function partsOf(beast: BeastState) {
  const size = BEASTS[beast.kind].size
  const fx = Math.sin(beast.face)
  const fz = Math.cos(beast.face)
  return {
    head: { x: beast.x + fx * size * 1.6, z: beast.z + fz * size * 1.6 },
    body: { x: beast.x, z: beast.z },
    tail: { x: beast.x - fx * size * 2.4, z: beast.z - fz * size * 2.4 },
  }
}

/** A blow of the hunter's: every beast it reaches takes it, on the part nearest its edge. */
function swing(w: World, move: (typeof MOVES)['blade']['heavy'], tier: number, level: number) {
  const h = w.hunter
  const fx = Math.sin(h.face)
  const fz = Math.cos(h.face)
  let landed = false
  for (const beast of w.beasts) {
    if (beast.act === 'dead') continue
    const parts = partsOf(beast)
    const size = BEASTS[beast.kind].size
    let best: { part: 'head' | 'body' | 'tail'; d: number } | undefined
    for (const part of ['head', 'body', 'tail'] as const) {
      const p = parts[part]
      const dx = p.x - h.x
      const dz = p.z - h.z
      const d = Math.hypot(dx, dz)
      const r = part === 'body' ? size * 1.1 : size * 0.7
      if (d - r > move.reach) continue
      const angle = Math.abs(diff(Math.atan2(dx, dz), h.face))
      if (angle > move.arc / 2 + Math.atan2(r, Math.max(0.1, d))) continue
      if (!best || d < best.d) best = { part, d }
    }
    if (!best) continue
    const factor = best.part === 'head' ? 1.25 : best.part === 'tail' ? 1.05 : 0.9
    const dmg = Math.round(move.dmg * WEAPON_POWER[tier]! * level * factor * (0.9 + w.rng.next() * 0.2))
    const stun = best.part === 'head' ? (move.stun ?? 0) * level : 0
    const p = parts[best.part]
    w.events.push({ k: 'hitFx', x: p.x - fx * 0.3, y: heightAt(w.place, p.x, p.z) + size * (best.part === 'head' ? 1.3 : 1), z: p.z - fz * 0.3, dmg, part: best.part, big: level > 1.5 || dmg > 60 })
    if (w.runs) blow(w, beast, dmg, best.part, stun)
    else w.events.push({ k: 'blow', id: beast.id, dmg, part: best.part, stun })
    landed = true
  }
  if (landed) w.events.push({ k: 'sound', s: 'hit' })
}

/** A blow taken by a beast (from this hunter or another): its life, its parts, its stagger. */
export function blow(w: World, beast: BeastState, dmg: number, part: 'head' | 'body' | 'tail', stun: number) {
  if (beast.act === 'dead') return
  const kind = BEASTS[beast.kind]
  beast.hp -= dmg
  beast.hurt += dmg
  beast.aware = true
  if (part === 'head') beast.head += dmg
  if (part === 'tail') beast.tail += dmg
  beast.stun += stun
  for (const which of ['head', 'tail'] as const) {
    if (!kind.breaks[which] || beast.broke[which]) continue
    if (beast[which] >= beast.max * (which === 'head' ? 0.2 : 0.25)) {
      beast.broke[which] = true
      startAct(beast, 'flinch')
      w.events.push({ k: 'break', id: beast.id, part: which }, { k: 'sound', s: 'secret' })
    }
  }
  if (beast.hp <= 0) {
    beast.hp = 0
    startAct(beast, 'dead')
    w.events.push({ k: 'slain', id: beast.id, kind: beast.kind }, { k: 'sound', s: beast.kind === 'gnasher' ? 'kill' : 'boss' })
    return
  }
  if (beast.stun >= 100 && beast.act !== 'stun') {
    beast.stun = 0
    startAct(beast, 'stun')
    w.events.push({ k: 'sound', s: 'power' })
  } else if (beast.hurt >= beast.max * (beast.kind === 'gnasher' ? 0.3 : 0.12) && beast.act !== 'stun') {
    beast.hurt = 0
    startAct(beast, 'flinch')
  }
}

function startAct(beast: BeastState, act: BAct) {
  beast.act = act
  beast.t = 0
  beast.seq++
}

// ── The beasts ───────────────────────────────────────────────────────────────

type Hunted = { name: string; x: number; z: number; hp: number }

function huntersHere(w: World): Hunted[] {
  const h = w.hunter
  const me = h.act === 'down' ? [] : [{ name: '', x: h.x, z: h.z, hp: h.hp }]
  return [...me, ...w.others.filter(other => other.hp > 0)]
}

/** Scales the quarry's life with the party: half again for each hunter past the first. */
export function scaleParty(w: World, hunters: number) {
  for (const beast of w.beasts) {
    if (beast.kind === 'gnasher' || beast.act === 'dead') continue
    const want = Math.round(BEASTS[beast.kind].hp * (1 + 0.5 * (Math.min(4, hunters) - 1)))
    if (want === beast.max) continue
    beast.hp = Math.round((beast.hp / beast.max) * want)
    beast.max = want
  }
}

function thinkBeast(w: World, beast: BeastState) {
  const kind = BEASTS[beast.kind]
  beast.t += DT
  beast.pools = beast.pools.filter(pool => pool[2] > w.time)
  if (beast.act === 'dead') return
  const rage = beast.rage ? 1.25 : 1
  const hunters = huntersHere(w)
  // Notice hunters near, or anyone who hits it.
  const nearest = hunters.slice().sort((a, b) => Math.hypot(a.x - beast.x, a.z - beast.z) - Math.hypot(b.x - beast.x, b.z - beast.z))[0]
  const dist = nearest ? Math.hypot(nearest.x - beast.x, nearest.z - beast.z) : 999
  if (!beast.aware && dist < (beast.kind === 'gnasher' ? 13 : 24)) {
    beast.aware = true
    if (beast.kind !== 'gnasher') {
      startAct(beast, 'roar')
      w.events.push({ k: 'roar' })
      return
    }
  }
  if (!beast.rage && beast.kind !== 'gnasher' && beast.hp < beast.max * 0.5) {
    beast.rage = true
    startAct(beast, 'roar')
    w.events.push({ k: 'roar' })
    return
  }
  const act = beast.act
  // Blows run their course.
  if (act in BLOWS) {
    const b = BLOWS[act as Attack]
    if (act === 'charge' && beast.t > b.windup && beast.t < b.windup + b.active) {
      const speed = kind.speed * 2.3 * rage
      const nx = beast.x + Math.sin(beast.face) * speed * DT
      const nz = beast.z + Math.cos(beast.face) * speed * DT
      // It keeps on a little after the one it charged at, turning slightly.
      const target = hunters.find(each => each.name === beast.target) ?? nearest
      if (target && beast.t < b.windup + 0.6) beast.face += diff(angleTo(beast, target), beast.face) * Math.min(1, DT * 1.8)
      if (free(w.place, nx, nz, kind.size * 0.8)) {
        beast.x = nx
        beast.z = nz
      } else {
        beast.t = b.windup + b.active
        w.events.push({ k: 'quake', x: beast.x, z: beast.z, power: 0.6 }, { k: 'sound', s: 'boom', x: beast.x, z: beast.z })
      }
    }
    if (act === 'leap' && beast.t > b.windup && beast.t < b.windup + b.active) {
      const k = Math.min(1, DT / Math.max(DT, b.windup + b.active - beast.t + DT))
      beast.x += (beast.aim[0] - beast.x) * k
      beast.z += (beast.aim[1] - beast.z) * k
    }
    if (act === 'spit' && Math.abs(beast.t - (b.windup + b.active)) < DT / 2) beast.pools.push([beast.aim[0], beast.aim[1], w.time + 7])
    if ((act === 'stomp' && Math.abs(beast.t - b.windup) < DT / 2) || (act === 'leap' && Math.abs(beast.t - (b.windup + b.active)) < DT / 2)) {
      w.events.push({ k: 'quake', x: beast.x, z: beast.z, power: 1 }, { k: 'sound', s: 'boom', x: beast.x, z: beast.z })
    }
    if (act === 'breath' && beast.t > b.windup) beast.face += Math.sin(beast.t * 2.4) * DT * 0.5
    if (beast.t >= (b.windup + b.active + b.recover) / rage) {
      beast.act = 'walk'
      beast.cool = (beast.kind === 'gnasher' ? 0.8 : 0.5 + w.rng.next() * 1.2) / rage
    }
    return
  }
  if (act === 'flinch') {
    if (beast.t > 0.9) beast.act = 'walk'
    return
  }
  if (act === 'stun') {
    if (beast.t > 4.5) beast.act = 'walk'
    return
  }
  // Near its end, it limps off to another lair once.
  if (!beast.limped && beast.kind !== 'gnasher' && beast.hp < beast.max * 0.22) {
    beast.limped = true
    const lairs = w.place.lairs.slice().sort((a, b) => Math.hypot(b[0] - beast.x, b[1] - beast.z) - Math.hypot(a[0] - beast.x, a[1] - beast.z))
    ;[beast.tx, beast.tz] = lairs[0]!
    startAct(beast, 'flee')
  }
  if (act === 'flee') {
    walkTo(w, beast, beast.tx, beast.tz, kind.speed * 0.55)
    if (Math.hypot(beast.tx - beast.x, beast.tz - beast.z) < 3 || beast.t > 14) beast.act = 'walk'
    return
  }
  if (!beast.aware || !nearest) {
    // Roaming between its lairs, or round its den.
    if (Math.hypot(beast.tx - beast.x, beast.tz - beast.z) < 2) {
      if (beast.t > 4) {
        if (beast.kind === 'gnasher') [beast.tx, beast.tz] = [beast.home[0] + (w.rng.next() - 0.5) * 10, beast.home[1] + (w.rng.next() - 0.5) * 10]
        else [beast.tx, beast.tz] = w.rng.pick(w.place.lairs)
        beast.t = 0
      }
      beast.act = 'idle'
    } else {
      beast.act = 'walk'
      walkTo(w, beast, beast.tx, beast.tz, kind.speed * 0.35)
    }
    return
  }
  // Hunting: the nearest hunter, mostly; a blow when it is in reach and has rested.
  const target = beast.target && hunters.find(each => each.name === beast.target) && w.rng.next() > DT * 0.3 ? hunters.find(each => each.name === beast.target)! : nearest
  beast.target = target.name
  const d = Math.hypot(target.x - beast.x, target.z - beast.z)
  const angle = Math.abs(diff(angleTo(beast, target), beast.face))
  beast.cool -= DT
  if (beast.cool <= 0) {
    const choice = chooseBlow(w, beast, d, angle)
    if (choice) {
      startAct(beast, choice)
      beast.aim = [target.x, target.z]
      if (choice === 'leap') {
        // Lands short of where they stood.
        const a = angleTo(beast, target)
        beast.aim = [target.x - Math.sin(a) * 1.2, target.z - Math.cos(a) * 1.2]
      }
      if (choice !== 'tail' && choice !== 'stomp' && choice !== 'roar') beast.face = beast.face + diff(angleTo(beast, target), beast.face) * 0.7
      if (choice === 'roar') w.events.push({ k: 'roar' })
      return
    }
  }
  beast.act = 'walk'
  const keep = beast.kind === 'gnasher' ? 1.6 : kind.size * 2.2
  if (d > keep) walkTo(w, beast, target.x, target.z, kind.speed * rage * (d > 12 ? 1 : 0.7))
  else beast.face += diff(angleTo(beast, target), beast.face) * Math.min(1, DT * 2.5 * rage)
}

function chooseBlow(w: World, beast: BeastState, d: number, angle: number): Attack | undefined {
  const kind = BEASTS[beast.kind]
  const has = (a: Attack) => kind.attacks.includes(a)
  const r = w.rng.next()
  const size = kind.size
  if (beast.kind === 'gnasher') return d < 2.2 && angle < 0.7 ? 'bite' : undefined
  if (d < size * 2.6 && angle > 1.6 && has('tail')) return 'tail'
  if (d < size * 2.8 && has('stomp') && r < 0.25) return 'stomp'
  if (d < size * 2.6 + 1 && angle < 0.6 && has('bite')) return r < 0.85 ? 'bite' : has('tail') ? 'tail' : 'bite'
  if (d < size * 2.6 && has('tail') && r < 0.4) return 'tail'
  if (d > 5 && d < 9 && angle < 0.5 && has('breath') && r < 0.5) return 'breath'
  if (d > 6 && d < 16 && has('spit') && r < 0.45) return 'spit'
  if (d > 6 && d < 13 && has('leap') && r < 0.4) return 'leap'
  if (d > 8 && d < 26 && angle < 0.5 && has('charge') && r < (beast.rage ? 0.7 : 0.5)) return 'charge'
  if (has('roar') && r < 0.03) return 'roar'
  return undefined
}

function walkTo(w: World, beast: BeastState, x: number, z: number, speed: number) {
  const kind = BEASTS[beast.kind]
  const want = Math.atan2(x - beast.x, z - beast.z)
  beast.face += diff(want, beast.face) * Math.min(1, DT * (beast.kind === 'gnasher' ? 6 : 2.6))
  const nx = beast.x + Math.sin(beast.face) * speed * DT
  const nz = beast.z + Math.cos(beast.face) * speed * DT
  if (free(w.place, nx, nz, kind.size * 0.8)) {
    beast.x = nx
    beast.z = nz
  } else {
    // Round the obstacle: try a little to each side.
    for (const turn of [0.6, -0.6, 1.2, -1.2]) {
      const ax = beast.x + Math.sin(beast.face + turn) * speed * DT
      const az = beast.z + Math.cos(beast.face + turn) * speed * DT
      if (free(w.place, ax, az, kind.size * 0.8)) {
        beast.x = ax
        beast.z = az
        beast.face += turn * DT * 4
        break
      }
    }
  }
}

/**
 * Whether a beast's blow, as it stands now, catches this hunter: every hunter works it out for
 * themselves from what they see, so a blow seen dodged was dodged.
 */
function blowsOf(w: World, beast: BeastState) {
  const h = w.hunter
  if (h.act === 'down') return
  const kind = BEASTS[beast.kind]
  // The mire's poison pools.
  for (const [px, pz] of beast.pools) if (Math.hypot(h.x - px, h.z - pz) < 2.4 && h.poison < 4) h.poison = 6
  if (!(beast.act in BLOWS) || beast.act === 'dead') return
  const act = beast.act as Attack
  const b = BLOWS[act]
  const rage = beast.rage ? 1.25 : 1
  const t = beast.t
  const id = `${beast.id}:${beast.seq}`
  if (t < b.windup || t > b.windup + b.active) return
  const parts = partsOf(beast)
  const dx = h.x - beast.x
  const dz = h.z - beast.z
  const d = Math.hypot(dx, dz)
  const angle = Math.abs(diff(Math.atan2(dx, dz), beast.face))
  const size = kind.size
  let caught = false
  let dmg = b.dmg * (beast.rage ? 1.2 : 1) * (beast.kind === 'gnasher' ? 0.45 : 1)
  switch (act) {
    case 'bite':
      caught = Math.hypot(h.x - parts.head.x, h.z - parts.head.z) < (beast.kind === 'gnasher' ? 1.3 : size * 1.2 + 0.6)
      break
    case 'tail':
      caught = d < b.reach * size * 0.9 && angle > 0.9
      break
    case 'charge':
      caught = d < size * 1.3 + 0.5 || Math.hypot(h.x - parts.head.x, h.z - parts.head.z) < size
      break
    case 'roar':
      if (d < b.reach && h.act !== 'roll' && h.inv <= 0 && !w.hitBy.has(id)) {
        w.hitBy.add(id)
        h.act = 'hurt'
        h.actT = 0.2
        h.knockX = h.knockZ = 0
      }
      return
    case 'stomp':
      caught = d < b.reach * (size / 1.5) && t - b.windup < 0.15
      break
    case 'leap':
      caught = t > b.windup + b.active - 0.12 && d < b.reach
      break
    case 'spit':
      return
    case 'breath': {
      const hx = h.x - parts.head.x
      const hz = h.z - parts.head.z
      const hd = Math.hypot(hx, hz)
      const ha = Math.abs(diff(Math.atan2(hx, hz), beast.face))
      if (hd < b.reach && ha < b.arc) {
        // Fire burns again every quarter second.
        const tick = `${id}:${Math.floor((t - b.windup) * 4)}`
        if (!w.hitBy.has(tick) && h.inv <= 0) {
          w.hitBy.add(tick)
          hurt(w, dmg, 0, 0, false)
        }
      }
      return
    }
  }
  if (!caught || w.hitBy.has(id) || h.inv > 0) return
  w.hitBy.add(id)
  dmg *= rage > 1 ? 1 : 1
  const away = Math.atan2(dx, dz)
  const knock = act === 'charge' || act === 'leap' || act === 'stomp' ? 9 : 5
  hurt(w, dmg, Math.sin(away) * knock, Math.cos(away) * knock, true)
  if (w.hitBy.size > 400) w.hitBy = new Set([...w.hitBy].slice(-200))
}

function hurt(w: World, dmg: number, kx: number, kz: number, stagger: boolean) {
  const h = w.hunter
  const taken = dmg * w.harm * (1 - ARMOR_GUARD[w.save.armor]!)
  h.hp -= taken
  if (stagger) {
    h.act = 'hurt'
    h.actT = 0
    h.knockX = kx
    h.knockZ = kz
    h.inv = 0.6
    h.combo = 0
    w.events.push({ k: 'hurt', dmg: taken }, { k: 'sound', s: 'hurt' })
  }
  if (h.hp <= 0) faint(w)
}

function faint(w: World) {
  const h = w.hunter
  if (h.act === 'down') return
  h.hp = 0
  h.act = 'down'
  h.actT = 0
  h.faints++
  w.lock = undefined
  w.events.push({ k: 'faint' }, { k: 'sound', s: 'fall' })
}

// ── Carving and the end of a hunt ────────────────────────────────────────────

function carvable(w: World): BeastState | undefined {
  const h = w.hunter
  return w.beasts.find(beast => beast.act === 'dead' && (w.hunt.carves[beast.id] ?? 0) < BEASTS[beast.kind].carves && Math.hypot(beast.x - h.x, beast.z - h.z) < BEASTS[beast.kind].size * 2.2 + 1)
}

function carve(w: World) {
  const beast = carvable(w)
  if (!beast) return
  w.hunt.carves[beast.id] = (w.hunt.carves[beast.id] ?? 0) + 1
  const drop = pickDrop(w, beast.kind)
  w.save.mats[drop] = (w.save.mats[drop] ?? 0) + 1
  w.dirty = true
  w.events.push({ k: 'carved', id: drop }, { k: 'sound', s: 'item' })
}

function pickDrop(w: World, kind: BeastKind) {
  const drops = BEASTS[kind].drops
  let roll = w.rng.next() * drops.reduce((n, d) => n + d.weight, 0)
  for (const d of drops) if ((roll -= d.weight) <= 0) return d.id
  return drops[0]!.id
}

/** The hunt's reward, once the quarry has fallen: marks, a few parts, and what the broken parts gave. */
export function rewardHunt(w: World) {
  if (w.hunt.rewarded || !w.zone) return
  const quarry = w.beasts.find(beast => beast.kind === QUARRY[w.zone!])
  if (!quarry || quarry.act !== 'dead') return
  w.hunt.rewarded = true
  w.hunt.state = 'won'
  const kind = BEASTS[quarry.kind]
  const reward: Record<string, number> = {}
  const add = (id: string) => (reward[id] = (reward[id] ?? 0) + 1)
  for (let k = 0; k < 2; k++) add(pickDrop(w, quarry.kind))
  if (quarry.broke.head && kind.breaks.head) add(kind.breaks.head)
  if (quarry.broke.tail && kind.breaks.tail) add(kind.breaks.tail)
  for (const [id, n] of Object.entries(reward)) w.save.mats[id] = (w.save.mats[id] ?? 0) + n
  w.hunt.reward = reward
  w.hunt.marks = REWARD[quarry.kind] - w.hunter.faints * Math.round(REWARD[quarry.kind] / 6)
  w.save.marks += w.hunt.marks
  w.save.kills[quarry.kind] = (w.save.kills[quarry.kind] ?? 0) + 1
  w.save.hunts++
  w.dirty = true
  w.events.push({ k: 'won' }, { k: 'sound', s: 'win' })
}

/** What J does here, for its label. */
export function actionOf(w: World): string | undefined {
  const h = w.hunter
  if (w.hunt.state !== 'none') return carvable(w) && h.act === '' ? 'carve' : undefined
  return spotNear(w)
}

export type Spot = 'forge' | 'board' | 'chest' | 'gate'
/** The town's places to use, and where one stands to use them. */
export function spotsOf(place: Place): Record<Spot, [number, number]> {
  const s = place.size
  const c = s / 2
  return { forge: [17.5, c - 2], board: [c, 17.5], chest: [s - 17.5, c - 4], gate: [c, s - 6] }
}

function spotNear(w: World): Spot | undefined {
  const h = w.hunter
  const spots = spotsOf(w.place)
  for (const name of ['forge', 'board', 'chest', 'gate'] as const) {
    const [x, z] = spots[name]
    if (Math.hypot(h.x - x, h.z - z) < (name === 'gate' ? 3.5 : 3)) return name
  }
  return undefined
}

/** Applies the beasts as the hunter who runs them sees them, moving smoothly towards it. */
export function takeBeasts(w: World, states: BeastState[]) {
  for (const state of states) {
    const beast = w.beasts.find(each => each.id === state.id)
    if (!beast) {
      w.beasts.push({ ...state })
      continue
    }
    const jump = Math.hypot(state.x - beast.x, state.z - beast.z) > 8
    const k = jump ? 1 : 0.25
    beast.x += (state.x - beast.x) * k
    beast.z += (state.z - beast.z) * k
    beast.face += diff(state.face, beast.face) * (jump ? 1 : 0.3)
    if (state.seq !== beast.seq || state.act !== beast.act) {
      beast.act = state.act
      beast.t = state.t
      beast.seq = state.seq
    } else if (Math.abs(state.t - beast.t) > 0.25) beast.t = state.t
    if (beast.hp > 0 && state.hp <= 0) w.events.push({ k: 'slain', id: beast.id, kind: beast.kind })
    Object.assign(beast, { hp: state.hp, max: state.max, rage: state.rage, aware: state.aware, broke: state.broke, aim: state.aim, pools: state.pools, target: state.target })
  }
}

/** A beast as sent to the others: rounded, small. */
export function packBeast(beast: BeastState): BeastState {
  const r = (n: number) => Math.round(n * 100) / 100
  return { ...beast, x: r(beast.x), z: r(beast.z), face: r(beast.face), t: r(beast.t), hp: Math.round(beast.hp), aim: [r(beast.aim[0]), r(beast.aim[1])], pools: beast.pools.map(([x, z, until]) => [r(x), r(z), r(until)]) }
}

export { maxLife as lifeOf, WATER }
export const recipeFor = (tier: number) => RECIPES[tier]

// ── Beasts packed small, for the others ──────────────────────────────────────

const KINDS: BeastKind[] = ['gorehorn', 'mirewyrm', 'ashmaw', 'gnasher']
const ACTS: BAct[] = ['idle', 'walk', 'turn', 'flinch', 'stun', 'dead', 'flee', 'bite', 'tail', 'charge', 'roar', 'stomp', 'spit', 'breath', 'leap']
const r2 = (n: number) => Math.round(n * 100) / 100

/** The beasts as short rows of numbers: what the hunter who runs them sends with their state. */
export function packBeasts(beasts: BeastState[]): (number | string | number[][])[][] {
  return beasts.map(b => [
    b.id, KINDS.indexOf(b.kind), r2(b.x), r2(b.z), r2(b.face), Math.round(b.hp), b.max, ACTS.indexOf(b.act), r2(b.t), b.seq, (b.rage ? 1 : 0) | (b.aware ? 2 : 0) | (b.broke.head ? 4 : 0) | (b.broke.tail ? 8 : 0),
    r2(b.aim[0]), r2(b.aim[1]), b.target, b.pools.map(([x, z]) => [r2(x), r2(z)]),
  ])
}

export function unpackBeasts(rows: unknown): BeastState[] {
  if (!Array.isArray(rows)) return []
  return rows.flatMap(row => {
    if (!Array.isArray(row) || row.length < 15) return []
    const [id, kind, x, z, face, hp, max, act, t, seq, flags, ax, az, target, pools] = row as [number, number, number, number, number, number, number, number, number, number, number, number, number, string, [number, number][]]
    const k = KINDS[kind]
    if (!k) return []
    return [{
      id, kind: k, x, z, face, hp, max, act: ACTS[act] ?? 'idle', t, seq, tx: x, tz: z, aim: [ax, az] as [number, number], rage: !!(flags & 1), aware: !!(flags & 2),
      head: 0, tail: 0, broke: { head: !!(flags & 4), tail: !!(flags & 8) }, stun: 0, hurt: 0, cool: 0, limped: false,
      pools: (Array.isArray(pools) ? pools : []).map(([px, pz]) => [px, pz, Infinity] as [number, number, number]), target: String(target ?? ''), home: [x, z] as [number, number],
    }]
  })
}
