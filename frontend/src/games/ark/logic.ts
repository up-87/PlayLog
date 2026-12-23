import { Random } from '../random'
import type { Level } from '../registry'
import {
  ARK, CREW, CREW_KINDS, CREW_NAMES, EVENT_IDS, FOES, MAX_REACTOR, reactorCost, SECTOR_FOES, SYSTEMS, upgradeCost, WEAPON_IDS, WEAPON_SLOTS, WEAPONS,
  type CrewKind, type EventId, type FoeId, type HullPlan, type SystemId, type WeaponId,
} from './ships'

/**
 * Ark Runner: a seed ark flees a flaring sun through five sectors. Each sector is a map of beacons
 * from the start on the left to the exit on the right; every jump costs a unit of fuel, and the
 * flare front creeps in from the left a column a jump, scorching whoever it catches. At a beacon
 * waits a fight, a stranger thing, a store or nothing. Fights run in time (paused at will): power
 * from the reactor feeds the systems, weapons charge and fire at a room of the foe, shields stop
 * shots one layer at a time, engines and a manned helm dodge, hits break systems, start fires and
 * tear breaches that crew must mend. The last sector ends with the Warden's blockade. All luck
 * comes from the seed and a counter, so a kept run goes on the same.
 */
export const SECTORS = 5
export const COLUMNS = 7
/** Seconds of the fight's clock per step. The page steps it at this pace in real time. */
export const DT = 0.1

/** [want] is the power the captain set: it comes back by itself once broken bars are mended. */
export type Sys = { level: number; damage: number; power: number; want?: number }
export type Room = { system?: SystemId; fire: number; breach: boolean; o2: number; /** Progress of the mend in hand, 0–1. */ fix: number; /** Seconds a fire has burnt at its system. */ burn: number }
export type Crew = { id: number; name: string; kind: CrewKind; hp: number; room: number; path: number[]; step: number }
export type Gun = { id: WeaponId; on: boolean; charge: number; target?: number; want?: boolean }
export type Ship = {
  plan: 'ark' | FoeId
  hp: number
  maxHp: number
  reactor: number
  systems: Partial<Record<SystemId, Sys>>
  rooms: Room[]
  crew: Crew[]
  guns: Gun[]
  layers: number
  shieldCharge: number
  /** The jump drive's charge, 0–1. */
  ftl: number
  /** A foe without crew: its stations count as manned and its systems mend themselves. */
  auto?: boolean
  fleeing?: boolean
  angry?: boolean
}
export type Shot = { id: number; from: 'me' | 'foe'; weapon: WeaponId; room: number; t: number }
export type Fx = { id: number; side: 'me' | 'foe'; room: number; kind: 'miss' | 'hit' | 'shield' | 'fire' | 'breach' | 'death'; amount?: number; age: number }
export type Fight = {
  foe: Ship
  shots: Shot[]
  fx: Fx[]
  time: number
  ids: number
  end?: 'won' | 'crew' | 'escaped' | 'fled' | 'lost'
}

export type BeaconKind = 'start' | 'fight' | 'event' | 'empty' | 'store' | 'exit' | 'boss'
export type StoreItem = { kind: 'weapon'; id: WeaponId; price: number; sold: boolean } | { kind: 'crew'; crew: CrewKind; price: number; sold: boolean }
export type Store = { items: StoreItem[] }
export type Beacon = { col: number; x: number; y: number; kind: BeaconKind; links: number[]; visited: boolean; event?: EventId; store?: Store; foe?: FoeId }
export type Reward = { scrap: number; fuel: number; missiles: number; weapon?: WeaponId; how: 'won' | 'crew' | 'escaped' }
export type EventDone = { key: string; scrap?: number; fuel?: number; missiles?: number; hull?: number; crew?: CrewKind; weapon?: WeaponId; name?: string }

export type Run = {
  v: 1
  seed: string
  level: Level
  rolls: number
  sector: number
  beacons: Beacon[]
  at: number
  /** The flare front, in columns: a beacon at or left of it burns. */
  front: number
  ship: Ship
  fuel: number
  missiles: number
  scrap: number
  nextId: number
  screen:
    | { kind: 'map'; scorched?: number }
    | { kind: 'fight'; fight: Fight }
    | { kind: 'event'; event: EventId; done?: EventDone }
    | { kind: 'store' }
    | { kind: 'reward'; reward: Reward }
    | { kind: 'over'; won: boolean }
}

const SCALE: Record<Level, { hull: number; scrap: number; foeHp: number; foeCharge: number; front: number; foeLevel: number }> = {
  easy: { hull: 30, scrap: 30, foeHp: 0.8, foeCharge: 1.3, front: 0.75, foeLevel: -1 },
  medium: { hull: 30, scrap: 20, foeHp: 0.95, foeCharge: 1.2, front: 0.9, foeLevel: -1 },
  hard: { hull: 28, scrap: 10, foeHp: 1.05, foeCharge: 1.05, front: 1, foeLevel: 0 },
}

function luck(run: Run): Random {
  run.rolls++
  return new Random(run.seed, `ark|${run.level}|${run.rolls}`)
}
const roll = (run: Run) => luck(run).next()
const pick = <T>(run: Run, list: readonly T[]): T => list[luck(run).int(list.length)]!
const between = (run: Run, low: number, high: number) => low + luck(run).int(high - low + 1)

// ---- ships ----

function makeShip(plan: 'ark' | FoeId, hull: HullPlan, levels: Partial<Record<SystemId, number>>, hp: number, guns: WeaponId[]): Ship {
  const systems: Partial<Record<SystemId, Sys>> = {}
  for (const room of hull.rooms) if (room.system) systems[room.system] = { level: Math.max(room.system === 'shields' ? 0 : 1, levels[room.system] ?? 1), damage: 0, power: 0 }
  return {
    plan,
    hp,
    maxHp: hp,
    reactor: 8,
    systems,
    rooms: hull.rooms.map(room => ({ system: room.system, fire: 0, breach: false, o2: 100, fix: 0, burn: 0 })),
    crew: [],
    guns: guns.map(id => ({ id, on: false, charge: 0 })),
    layers: 0,
    shieldCharge: 0,
    ftl: 0,
  }
}
export const hullOf = (ship: Ship): HullPlan => (ship.plan === 'ark' ? ARK : FOES[ship.plan].hull)
export const roomOf = (ship: Ship, system: SystemId) => ship.rooms.findIndex(room => room.system === system)

function addCrew(run: Run, ship: Ship, kind: CrewKind, room: number) {
  const used = new Set(run.ship.crew.map(each => each.name))
  const free = CREW_NAMES.filter(name => !used.has(name))
  ship.crew.push({ id: run.nextId++, name: free.length ? pick(run, free) : `#${run.nextId}`, kind, hp: CREW[kind].hp, room, path: [], step: 0 })
}

export function newRun(seed: string, level: Level): Run {
  const ship = makeShip('ark', ARK, { shields: 2, engines: 2, weapons: 3, oxygen: 1, medbay: 1, helm: 1 }, SCALE[level].hull, ['burst', 'missile'])
  const run: Run = { v: 1, seed, level, rolls: 0, sector: 1, beacons: [], at: 0, front: -1, ship, fuel: 16, missiles: 8, scrap: SCALE[level].scrap, nextId: 1, screen: { kind: 'map' } }
  addCrew(run, ship, 'kin', roomOf(ship, 'helm'))
  addCrew(run, ship, 'kin', roomOf(ship, 'weapons'))
  addCrew(run, ship, pick(run, ['tinker', 'basalt', 'wisp'] as const), roomOf(ship, 'shields'))
  ship.systems.shields!.power = 2
  ship.systems.engines!.power = 1
  ship.systems.oxygen!.power = 1
  ship.systems.helm!.power = 1
  ship.guns.forEach(gun => (gun.on = gun.want = true))
  syncWeapons(ship)
  for (const sys of Object.values(ship.systems)) sys.want = sys.power
  run.beacons = makeSector(run)
  return run
}

// ---- power ----

export const capacity = (sys: Sys | undefined) => (sys ? Math.max(0, sys.level - sys.damage) : 0)
export const powerOf = (ship: Ship, system: SystemId) => ship.systems[system]?.power ?? 0
export const used = (ship: Ship) => Object.values(ship.systems).reduce((sum, sys) => sum + sys.power, 0)
export const freePower = (ship: Ship) => ship.reactor - used(ship)

function syncWeapons(ship: Ship) {
  const sys = ship.systems.weapons
  if (!sys) return
  let total = 0
  for (const gun of ship.guns) {
    if (!gun.on) continue
    if (total + WEAPONS[gun.id].power > capacity(sys)) {
      gun.on = false
      gun.charge = 0
      continue
    }
    total += WEAPONS[gun.id].power
  }
  sys.power = total
}

/** Clamps every system's power to what its undamaged bars and the reactor allow, and gives back what was wanted once it fits again. */
function clampPower(ship: Ship) {
  const systems = Object.entries(ship.systems) as [SystemId, Sys][]
  for (const [id, sys] of systems) if (id !== 'weapons') sys.power = Math.min(sys.power, capacity(sys))
  syncWeapons(ship)
  for (const [id, sys] of systems) {
    if (id === 'weapons') continue
    while (sys.power < Math.min(sys.want ?? sys.power, capacity(sys)) && freePower(ship) > 0) sys.power++
  }
  const weapons = ship.systems.weapons
  if (weapons) {
    for (const gun of ship.guns) {
      const need = WEAPONS[gun.id].power
      if (gun.want && !gun.on && weapons.power + need <= capacity(weapons) && freePower(ship) >= need) {
        gun.on = true
        syncWeapons(ship)
      }
    }
  }
  while (used(ship) > ship.reactor) {
    const on = [...ship.guns].reverse().find(gun => gun.on)
    if (on) {
      on.on = false
      on.charge = 0
      syncWeapons(ship)
      continue
    }
    const most = (Object.values(ship.systems) as Sys[]).filter(sys => sys.power > 0).sort((a, b) => b.power - a.power)[0]
    if (!most) break
    most.power--
  }
}

/** One bar more or less to [system]; false when there is none to give or take. */
export function setPower(ship: Ship, system: SystemId, delta: 1 | -1): boolean {
  const sys = ship.systems[system]
  if (!sys || system === 'weapons') return false
  if (delta > 0 && (sys.power >= capacity(sys) || freePower(ship) < 1)) return false
  if (delta < 0 && sys.power <= 0) return false
  sys.power += delta
  sys.want = sys.power
  return true
}

/** Turns a weapon on or off; false when it cannot be powered. */
export function toggleGun(ship: Ship, index: number): boolean {
  const gun = ship.guns[index]
  const sys = ship.systems.weapons
  if (!gun || !sys) return false
  if (gun.on) {
    gun.on = false
    gun.want = false
    gun.charge = 0
    syncWeapons(ship)
    return true
  }
  const need = WEAPONS[gun.id].power
  if (sys.power + need > capacity(sys) || freePower(ship) < need) return false
  gun.on = true
  gun.want = true
  syncWeapons(ship)
  return true
}

/** Powers a ship the way a sensible captain would: helm, shields, weapons, engines, air, then the medbay. */
export function autoPower(ship: Ship) {
  for (const sys of Object.values(ship.systems)) sys.power = 0
  for (const gun of ship.guns) gun.on = false
  const give = (system: SystemId, bars: number) => {
    const sys = ship.systems[system]
    if (!sys) return
    sys.power = Math.min(bars, capacity(sys), freePower(ship) + sys.power)
  }
  give('helm', 1)
  const shields = ship.systems.shields
  if (shields) give('shields', Math.floor(Math.min(capacity(shields), freePower(ship)) / 2) * 2)
  ship.guns.forEach((_, index) => toggleGun(ship, index))
  give('engines', 99)
  give('oxygen', 1)
  if (ship.crew.some(each => each.hp < CREW[each.kind].hp * 0.7)) give('medbay', 99)
  // Leftover bars go to the air, then the shields' odd bar is useless.
  give('oxygen', 99)
  for (const sys of Object.values(ship.systems)) sys.want = sys.power
}

// ---- crew ----

function neighbours(ship: Ship, room: number): number[] {
  return hullOf(ship).doors.flatMap(([a, b]) => (a === room ? [b] : b === room ? [a] : []))
}
export function pathTo(ship: Ship, from: number, to: number): number[] {
  const back = new Map<number, number>([[from, from]])
  const queue = [from]
  while (queue.length) {
    const room = queue.shift()!
    if (room === to) break
    for (const next of neighbours(ship, room)) if (!back.has(next)) back.set(next, room), queue.push(next)
  }
  if (!back.has(to)) return []
  const path: number[] = []
  for (let room = to; room !== from; room = back.get(room)!) path.unshift(room)
  return path
}
const tiles = (ship: Ship, room: number) => {
  const plan = hullOf(ship).rooms[room]!
  return plan.w * plan.h
}
/** Where a crew member is headed, or is. */
export const goal = (crew: Crew) => crew.path.at(-1) ?? crew.room
export const crewIn = (ship: Ship, room: number) => ship.crew.filter(each => each.room === room && each.path.length === 0)

/** Sends a crew member to [room]; false when it is full or out of reach. */
export function order(ship: Ship, id: number, room: number): boolean {
  const crew = ship.crew.find(each => each.id === id)
  if (!crew || room < 0 || room >= ship.rooms.length) return false
  if (goal(crew) === room) return true
  if (ship.crew.filter(each => each !== crew && goal(each) === room).length >= tiles(ship, room)) return false
  // A crew member halfway through a door finishes the step first.
  const midway = crew.path.length > 0 && crew.step > 0
  const start = midway ? crew.path[0]! : crew.room
  const path = start === room ? [] : pathTo(ship, start, room)
  if (start !== room && !path.length) return false
  if (midway) crew.path = [start, ...path]
  else {
    crew.path = path
    crew.step = 0
  }
  return true
}

const needsWork = (room: Room, sys: Sys | undefined) => room.fire > 0 || room.breach || (sys !== undefined && sys.damage > 0)
export function manned(ship: Ship, system: SystemId): boolean {
  if (ship.auto) return capacity(ship.systems[system]) > 0
  const index = roomOf(ship, system)
  if (index < 0) return false
  const room = ship.rooms[index]!
  return !needsWork(room, ship.systems[system]) && crewIn(ship, index).length > 0
}

/** Sends crew where they are needed most: fires and breaches, broken systems, then the stations. */
export function crewAi(ship: Ship) {
  if (!ship.crew.length) return
  const busy = new Set<number>()
  const want: number[] = []
  ship.rooms.forEach((room, index) => {
    if (needsWork(room, room.system ? ship.systems[room.system] : undefined)) want.push(index)
  })
  want.sort((a, b) => urgency(ship, b) - urgency(ship, a))
  for (const room of want) {
    const already = ship.crew.filter(each => goal(each) === room)
    already.forEach(each => busy.add(each.id))
    if (already.length >= (ship.rooms[room]!.fire > 0.4 ? 2 : 1)) continue
    const free = ship.crew.filter(each => !busy.has(each.id))
    const nearest = free.sort((a, b) => pathTo(ship, goal(a), room).length - pathTo(ship, goal(b), room).length)[0]
    if (nearest && order(ship, nearest.id, room)) busy.add(nearest.id)
  }
  for (const system of ['helm', 'weapons', 'shields', 'engines'] as const) {
    const index = roomOf(ship, system)
    if (index < 0) continue
    if (ship.crew.some(each => goal(each) === index)) {
      ship.crew.filter(each => goal(each) === index).forEach(each => busy.add(each.id))
      continue
    }
    const free = ship.crew.filter(each => !busy.has(each.id))
    const nearest = free.sort((a, b) => pathTo(ship, goal(a), index).length - pathTo(ship, goal(b), index).length)[0]
    if (nearest && order(ship, nearest.id, index)) busy.add(nearest.id)
  }
  // Someone badly hurt goes to the medbay when nothing burns.
  const med = roomOf(ship, 'medbay')
  if (med >= 0 && powerOf(ship, 'medbay') > 0 && !want.length) {
    for (const each of ship.crew) if (each.hp < CREW[each.kind].hp * 0.4 && goal(each) !== med) order(ship, each.id, med)
  }
}
function urgency(ship: Ship, index: number) {
  const room = ship.rooms[index]!
  const weight: Partial<Record<SystemId, number>> = { shields: 5, weapons: 4, helm: 3, oxygen: 3, engines: 2, medbay: 1 }
  return room.fire * 6 + (room.breach ? 4 : 0) + (room.system ? weight[room.system] ?? 0 : 0)
}

// ---- the sector map ----

function makeSector(run: Run): Beacon[] {
  const beacons: Beacon[] = []
  const byCol: number[][] = []
  for (let col = 0; col < COLUMNS; col++) {
    const count = col === 0 || col === COLUMNS - 1 ? 1 : 2 + (roll(run) < 0.55 ? 1 : 0)
    byCol.push([])
    for (let i = 0; i < count; i++) {
      const y = count === 1 ? 0.5 : 0.12 + (0.76 * (i + 0.15 + roll(run) * 0.7)) / count
      const x = (col + (col === 0 || col === COLUMNS - 1 ? 0 : (roll(run) - 0.5) * 0.4)) / (COLUMNS - 1)
      byCol[col]!.push(beacons.length)
      beacons.push({ col, x: 0.06 + x * 0.88, y, kind: 'empty', links: [], visited: false })
    }
  }
  const link = (a: number, b: number) => {
    if (a === b || beacons[a]!.links.includes(b)) return
    beacons[a]!.links.push(b)
    beacons[b]!.links.push(a)
  }
  for (let col = 0; col < COLUMNS - 1; col++) {
    const here = byCol[col]!
    const there = byCol[col + 1]!
    for (const a of here) {
      const sorted = [...there].sort((p, q) => Math.abs(beacons[p]!.y - beacons[a]!.y) - Math.abs(beacons[q]!.y - beacons[a]!.y))
      link(a, sorted[0]!)
      if (sorted[1] !== undefined && roll(run) < 0.4) link(a, sorted[1])
    }
    for (const b of there) {
      if (beacons[b]!.links.some(other => beacons[other]!.col === col)) continue
      const nearest = [...here].sort((p, q) => Math.abs(beacons[p]!.y - beacons[b]!.y) - Math.abs(beacons[q]!.y - beacons[b]!.y))[0]!
      link(nearest, b)
    }
    if (here.length > 1) for (let i = 0; i + 1 < here.length; i++) if (roll(run) < 0.35) link(here[i]!, here[i + 1]!)
  }
  const middle = beacons.map((_, i) => i).filter(i => beacons[i]!.col > 0 && beacons[i]!.col < COLUMNS - 1)
  for (const index of middle) {
    const r = roll(run)
    beacons[index]!.kind = r < 0.47 ? 'fight' : r < 0.85 ? 'event' : 'empty'
  }
  const storeAt = pick(run, middle.filter(i => beacons[i]!.col >= 2 && beacons[i]!.col <= 4))
  beacons[storeAt]!.kind = 'store'
  if (run.sector >= 2 && roll(run) < 0.5) {
    const other = middle.filter(i => beacons[i]!.kind !== 'store' && Math.abs(beacons[i]!.col - beacons[storeAt]!.col) >= 2)
    if (other.length) beacons[pick(run, other)]!.kind = 'store'
  }
  beacons[0]!.kind = 'start'
  beacons[0]!.visited = true
  beacons[beacons.length - 1]!.kind = run.sector === SECTORS ? 'boss' : 'exit'
  return beacons
}

export const caught = (run: Run, index: number) => run.beacons[index]!.col <= run.front
export const canJump = (run: Run, index: number) => run.screen.kind === 'map' && run.beacons[run.at]!.links.includes(index)

/** Jumps to a linked beacon: a unit of fuel (or two of hull when the tanks are dry), the front creeps on, and what waits there begins. */
export function jump(run: Run, index: number): boolean {
  if (!canJump(run, index)) return false
  if (run.fuel > 0) run.fuel--
  else run.ship.hp -= 2
  run.front += SCALE[run.level].front
  run.at = index
  const beacon = run.beacons[index]!
  const first = !beacon.visited
  beacon.visited = true
  let scorched = 0
  if (caught(run, index)) {
    scorched = 2
    run.ship.hp -= scorched
  }
  // Rest mends the crew a little on every jump.
  for (const each of run.ship.crew) each.hp = Math.min(CREW[each.kind].hp, each.hp + 10)
  if (run.ship.hp <= 0) {
    run.screen = { kind: 'over', won: false }
    return true
  }
  run.screen = { kind: 'map', scorched: scorched || undefined }
  if (!first && beacon.kind !== 'store' && beacon.kind !== 'exit' && beacon.kind !== 'boss') {
    // A beacon visited before is quiet, unless the flare has brought raiders.
    if (scorched && roll(run) < 0.5) startFight(run, pick(run, SECTOR_FOES[run.sector - 1]!))
    return true
  }
  if (beacon.kind === 'fight' || (scorched && beacon.kind === 'empty')) startFight(run, beacon.foe ?? pick(run, SECTOR_FOES[run.sector - 1]!))
  else if (beacon.kind === 'boss') startFight(run, 'warden')
  else if (beacon.kind === 'event') run.screen = { kind: 'event', event: (beacon.event ??= pick(run, EVENT_IDS)) }
  else if (beacon.kind === 'store') openStore(run)
  return true
}

/** On to the next sector from its exit, without fuel. */
export function nextSector(run: Run): boolean {
  if (run.screen.kind !== 'map' || run.beacons[run.at]!.kind !== 'exit') return false
  run.sector++
  run.front = -1
  run.beacons = makeSector(run)
  run.at = 0
  run.screen = { kind: 'map' }
  return true
}

// ---- fights ----

function foeShip(run: Run, id: FoeId): Ship {
  const plan = FOES[id]
  const s = run.sector - 1
  const scale = SCALE[run.level]
  const levels: Partial<Record<SystemId, number>> = { ...plan.systems }
  if (!plan.boss) {
    const extra = Math.max(0, s + scale.foeLevel)
    levels.weapons = Math.min(7, (levels.weapons ?? 1) + Math.ceil(extra / 2))
    levels.engines = Math.min(6, (levels.engines ?? 1) + Math.floor(extra / 2))
  } else if (run.level !== 'hard') levels.shields = 4
  const guns = plan.boss && run.level !== 'hard' ? plan.weapons.slice(0, 3) : [...plan.weapons]
  if (!plan.boss && s >= 3 && roll(run) < (run.level === 'hard' ? 0.6 : 0.35)) guns.push(pick(run, ['pulse', 'heavy', 'missile'] as const))
  const hp = Math.round((plan.hp + (plan.boss ? 0 : s * 2)) * (plan.boss ? { easy: 0.85, medium: 0.95, hard: 1 }[run.level] : scale.foeHp))
  const ship = makeShip(id, plan.hull, levels, hp, guns)
  ship.reactor = 99
  if (id === 'drone') ship.auto = true
  else {
    const crew = Math.min(ship.rooms.length, 2 + Math.floor((s + 1) / 2) + (plan.boss ? 3 : 0))
    const kinds: CrewKind[] = id === 'tithe' || id === 'warden' ? ['kin', 'basalt'] : ['kin', 'kin', 'wisp']
    const stations = (['helm', 'weapons', 'shields', 'engines', 'oxygen', 'medbay'] as const).map(system => roomOf(ship, system)).filter(room => room >= 0)
    for (let i = 0; i < crew; i++) ship.crew.push({ id: 1000 + i, name: '', kind: pick(run, kinds), hp: 0, room: stations[i % stations.length]!, path: [], step: 0 })
    ship.crew.forEach(each => (each.hp = CREW[each.kind].hp))
  }
  autoPower(ship)
  return ship
}

function startFight(run: Run, id: FoeId) {
  const ship = run.ship
  for (const gun of ship.guns) {
    gun.charge = 0
    gun.target = undefined
  }
  ship.ftl = 0
  ship.layers = Math.floor(powerOf(ship, 'shields') / 2)
  ship.shieldCharge = 0
  for (const room of ship.rooms) {
    room.fire = 0
    room.breach = false
    room.o2 = 100
  }
  const foe = foeShip(run, id)
  foe.layers = Math.floor(powerOf(foe, 'shields') / 2)
  run.screen = { kind: 'fight', fight: { foe, shots: [], fx: [], time: 0, ids: 1 } }
}

export function evasion(ship: Ship): number {
  if (powerOf(ship, 'helm') <= 0 || !manned(ship, 'helm') || powerOf(ship, 'engines') <= 0) return 0
  const value = powerOf(ship, 'engines') * 5 + (manned(ship, 'engines') ? 5 : 0) + 5 + (capacity(ship.systems.helm) - 1) * 3
  return Math.min(60, value) / 100
}
/** Seconds a jump away needs at the ship's power; the drive charges only with helm and engines working. */
const ftlRate = (ship: Ship) => (powerOf(ship, 'helm') > 0 && manned(ship, 'helm') && powerOf(ship, 'engines') > 0 ? (1 + powerOf(ship, 'engines') * 0.2) / 30 : 0)

/** Aims a weapon at a room of the foe, or nowhere. */
export function aim(run: Run, gun: number, room: number | undefined) {
  if (run.screen.kind !== 'fight') return
  const each = run.ship.guns[gun]
  if (!each) return
  each.target = room === undefined || room < 0 || room >= run.screen.fight.foe.rooms.length ? undefined : room
}

/** Jumps away from a fight once the drive is charged: no spoils, but alive. */
export function flee(run: Run): boolean {
  if (run.screen.kind !== 'fight' || run.ship.ftl < 1 || run.screen.fight.end) return false
  run.screen.fight.end = 'fled'
  finishFight(run, run.screen.fight)
  return true
}

/** Runs the fight's clock one step. */
export function step(run: Run) {
  if (run.screen.kind !== 'fight') return
  const fight = run.screen.fight
  if (fight.end) return
  fight.time += DT
  const me = run.ship
  const foe = fight.foe
  for (const fx of fight.fx) fx.age += DT
  fight.fx = fight.fx.filter(fx => fx.age < 1.4)
  if (Math.round(fight.time / DT) % 10 === 0) {
    clampPower(foe)
    if (!foe.auto) crewAi(foe)
    foeThinks(run, fight)
  }
  runShip(run, fight, me, foe, 'me')
  runShip(run, fight, foe, me, 'foe')
  for (const shot of fight.shots) shot.t -= DT
  const landed = fight.shots.filter(shot => shot.t <= 0)
  fight.shots = fight.shots.filter(shot => shot.t > 0)
  for (const shot of landed) land(run, fight, shot)
  if (foe.fleeing && foe.ftl >= 1) fight.end = 'escaped'
  if (!foe.auto && foe.crew.length === 0) fight.end = 'crew'
  if (foe.hp <= 0) fight.end = 'won'
  if (me.hp <= 0 || me.crew.length === 0) fight.end = 'lost'
  if (fight.end) finishFight(run, fight)
}

function foeThinks(run: Run, fight: Fight) {
  const foe = fight.foe
  const plan = FOES[foe.plan as FoeId]
  if (plan.flees && !foe.fleeing && foe.hp <= foe.maxHp * 0.3 && roll(run) < 0.35) foe.fleeing = true
  if (plan.boss && !foe.angry && foe.hp <= foe.maxHp / 2) {
    foe.angry = true
    for (const sys of Object.values(foe.systems)) sys.damage = 0
    for (const room of foe.rooms) room.fire = 0, room.breach = false
  }
  autoPower(foe)
}

function runShip(run: Run, fight: Fight, ship: Ship, other: Ship, side: 'me' | 'foe') {
  clampPower(ship)
  // Shields come back one layer at a time.
  const most = Math.floor(powerOf(ship, 'shields') / 2)
  if (ship.layers > most) ship.layers = most
  if (ship.layers < most) {
    ship.shieldCharge += DT * (manned(ship, 'shields') ? 1.25 : 1) / 2
    if (ship.shieldCharge >= 1) {
      ship.layers++
      ship.shieldCharge = 0
    }
  } else ship.shieldCharge = 0
  // Weapons charge and fire at their room.
  const pace = (manned(ship, 'weapons') ? 1.1 : 1) * (side === 'foe' ? 1 / SCALE[run.level].foeCharge * (ship.angry ? 1.3 : 1) : 1)
  ship.guns.forEach(gun => {
    if (!gun.on) return
    const weapon = WEAPONS[gun.id]
    gun.charge = Math.min(weapon.charge, gun.charge + DT * pace)
    if (gun.charge < weapon.charge) return
    if (side === 'foe' && gun.target === undefined) gun.target = foeTarget(run, other)
    if (gun.target === undefined || other.hp <= 0) return
    if (weapon.missile && side === 'me') {
      if (run.missiles <= 0) return
      run.missiles--
    }
    for (let i = 0; i < weapon.shots; i++) fight.shots.push({ id: fight.ids++, from: side, weapon: gun.id, room: gun.target, t: (weapon.beam ? 0.5 : 1.1) + i * 0.18 })
    gun.charge = 0
    if (side === 'foe') gun.target = undefined
  })
  // The jump drive.
  if (side === 'me' || ship.fleeing) ship.ftl = Math.min(1, ship.ftl + DT * ftlRate(ship))
  // Crew walk, then work where they stand.
  for (const crew of ship.crew) {
    if (!crew.path.length) continue
    crew.step += DT / CREW[crew.kind].walk
    if (crew.step >= 1) {
      crew.room = crew.path.shift()!
      crew.step = 0
    }
  }
  ship.rooms.forEach((room, index) => {
    const sys = room.system ? ship.systems[room.system] : undefined
    const hands = crewIn(ship, index)
    const work = hands.reduce((sum, each) => sum + CREW[each.kind].repair, 0)
    if (room.fire > 0) {
      room.fire = Math.max(0, room.fire - DT * 0.3 * hands.reduce((sum, each) => sum + (CREW[each.kind].fireproof ? 2 : 1), 0))
      if (room.o2 < 5) room.fire = 0
      room.o2 = Math.max(0, room.o2 - DT * 5)
      for (const each of hands) if (!CREW[each.kind].fireproof) each.hp -= DT * 3.5
      if (sys) {
        room.burn += DT
        if (room.burn >= 8) {
          room.burn = 0
          sys.damage = Math.min(sys.level, sys.damage + 1)
        }
      }
      if (room.fire > 0) for (const next of neighbours(ship, index)) if (ship.rooms[next]!.fire === 0 && ship.rooms[next]!.o2 > 20 && roll(run) < DT * 0.025) ship.rooms[next]!.fire = 1
    } else if (room.breach) {
      room.o2 = Math.max(0, room.o2 - DT * 15)
      room.fix += DT * work / 8
      if (room.fix >= 1) {
        room.breach = false
        room.fix = 0
      }
    } else if (sys && sys.damage > 0) {
      room.fix += DT * (ship.auto ? 0.6 : work) / 5
      if (room.fix >= 1) {
        sys.damage--
        room.fix = 0
      }
    } else room.fix = 0
    if (!(room.fire > 0) && !room.breach) room.burn = 0
    // Air.
    const air = powerOf(ship, 'oxygen')
    room.o2 = air > 0 ? Math.min(100, room.o2 + DT * air * 3) : Math.max(0, room.o2 - DT * 1.2)
    for (const each of hands) if (room.o2 < 15 && !CREW[each.kind].breathless) each.hp -= DT * 4
    if (room.system === 'medbay' && powerOf(ship, 'medbay') > 0) for (const each of hands) each.hp = Math.min(CREW[each.kind].hp, each.hp + DT * 6 * powerOf(ship, 'medbay'))
  })
  for (const [a, b] of hullOf(ship).doors) {
    const ra = ship.rooms[a]!
    const rb = ship.rooms[b]!
    const flow = (ra.o2 - rb.o2) * DT * 0.4
    ra.o2 -= flow
    rb.o2 += flow
  }
  const dead = ship.crew.filter(each => each.hp <= 0)
  for (const each of dead) fight.fx.push({ id: fight.ids++, side, room: goal(each), kind: 'death', age: 0 })
  ship.crew = ship.crew.filter(each => each.hp > 0)
}

function foeTarget(run: Run, me: Ship): number {
  const weights = me.rooms.map(room => (room.system === 'weapons' || room.system === 'shields' ? 4 : room.system ? 2 : 1))
  let r = roll(run) * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!
    if (r <= 0) return i
  }
  return 0
}

function land(run: Run, fight: Fight, shot: Shot) {
  const target = shot.from === 'me' ? fight.foe : run.ship
  const side = shot.from === 'me' ? 'foe' : 'me'
  const weapon = WEAPONS[shot.weapon]
  if (target.hp <= 0) return
  if (!weapon.beam && roll(run) < evasion(target)) {
    fight.fx.push({ id: fight.ids++, side, room: shot.room, kind: 'miss', age: 0 })
    return
  }
  let damage = weapon.damage
  if (weapon.beam) damage -= target.layers
  else if (!weapon.missile && target.layers > 0) {
    target.layers--
    target.shieldCharge = 0
    fight.fx.push({ id: fight.ids++, side, room: shot.room, kind: 'shield', age: 0 })
    return
  }
  if (damage <= 0) {
    fight.fx.push({ id: fight.ids++, side, room: shot.room, kind: 'shield', age: 0 })
    return
  }
  target.hp -= damage
  const room = target.rooms[shot.room]!
  const sys = room.system ? target.systems[room.system] : undefined
  if (sys) sys.damage = Math.min(sys.level, sys.damage + damage)
  for (const each of crewIn(target, shot.room)) each.hp -= 15 * damage
  fight.fx.push({ id: fight.ids++, side, room: shot.room, kind: 'hit', amount: damage, age: 0 })
  if (weapon.fire && room.o2 > 10 && roll(run) < weapon.fire) {
    room.fire = 1
    fight.fx.push({ id: fight.ids++, side, room: shot.room, kind: 'fire', age: 0 })
  }
  if (weapon.breach && roll(run) < weapon.breach) {
    room.breach = true
    fight.fx.push({ id: fight.ids++, side, room: shot.room, kind: 'breach', age: 0 })
  }
}

function finishFight(run: Run, fight: Fight) {
  const ship = run.ship
  if (fight.end === 'lost') {
    run.screen = { kind: 'over', won: false }
    return
  }
  // The fight is over: fires go out and breaches are sealed by the time the next jump is made.
  for (const room of ship.rooms) room.fire = 0, room.breach = false, room.o2 = 100, room.fix = 0
  for (const sys of Object.values(ship.systems)) sys.damage = 0
  for (const gun of ship.guns) gun.charge = 0
  ship.layers = 0
  if (fight.foe.plan === 'warden' && (fight.end === 'won' || fight.end === 'crew')) {
    run.screen = { kind: 'over', won: true }
    return
  }
  if (fight.end === 'fled') {
    run.screen = { kind: 'map' }
    return
  }
  const plan = FOES[fight.foe.plan as FoeId]
  const how = fight.end as Reward['how']
  const base = plan.scrap * (2.2 + 0.5 * (run.sector - 1))
  const reward: Reward = {
    how,
    scrap: how === 'escaped' ? 0 : Math.round(base * (0.85 + roll(run) * 0.3) * (how === 'crew' ? 1.4 : 1)),
    fuel: how === 'escaped' ? 0 : roll(run) < 0.65 ? between(run, 1, 3) : 0,
    missiles: how === 'escaped' ? 0 : roll(run) < 0.45 ? between(run, 1, 3) : 0,
  }
  if (how !== 'escaped' && roll(run) < (how === 'crew' ? 0.3 : 0.1)) reward.weapon = pick(run, WEAPON_IDS)
  run.scrap += reward.scrap
  run.fuel += reward.fuel
  run.missiles += reward.missiles
  if (reward.weapon) gainWeapon(run, reward.weapon)
  run.screen = { kind: 'reward', reward }
}

function gainWeapon(run: Run, id: WeaponId) {
  if (run.ship.guns.length < WEAPON_SLOTS) run.ship.guns.push({ id, on: false, charge: 0 })
  else run.scrap += Math.round(WEAPONS[id].price / 2)
}

export function leave(run: Run) {
  if (run.screen.kind === 'reward' || run.screen.kind === 'store' || (run.screen.kind === 'event' && run.screen.done)) run.screen = { kind: 'map' }
}

// ---- events ----

const FIGHT_EVENT = 'fight'
/** Answers an event: [first] the bold choice, else the careful one. */
export function answer(run: Run, first: boolean) {
  if (run.screen.kind !== 'event' || run.screen.done) return
  const event = run.screen.event
  const done = resolve(run, event, first)
  if (done.key === FIGHT_EVENT) {
    startFight(run, pick(run, SECTOR_FOES[run.sector - 1]!))
    return
  }
  run.scrap = Math.max(0, run.scrap + (done.scrap ?? 0))
  run.fuel = Math.max(0, run.fuel + (done.fuel ?? 0))
  run.missiles = Math.max(0, run.missiles + (done.missiles ?? 0))
  run.ship.hp = Math.min(run.ship.maxHp, run.ship.hp + (done.hull ?? 0))
  if (done.crew) {
    addCrew(run, run.ship, done.crew, freeRoom(run.ship))
    done.name = run.ship.crew.at(-1)!.name
  }
  if (done.weapon) gainWeapon(run, done.weapon)
  run.screen = { kind: 'event', event, done }
  if (run.ship.hp <= 0) run.screen = { kind: 'over', won: false }
}
function freeRoom(ship: Ship) {
  const index = ship.rooms.findIndex((_, i) => ship.crew.filter(each => goal(each) === i).length < tiles(ship, i))
  return index < 0 ? 2 : index
}

function resolve(run: Run, event: EventId, first: boolean): EventDone {
  const s = run.sector
  switch (event) {
    case 'derelict': {
      if (!first) return { key: 'left' }
      const r = roll(run)
      return r < 0.6 ? { key: 'salvage', scrap: between(run, 12, 22) + s * 3 } : r < 0.85 ? { key: FIGHT_EVENT } : { key: 'trap', hull: -3 }
    }
    case 'refugees': {
      if (!first) return { key: 'left' }
      return roll(run) < 0.7 ? { key: 'joined', crew: pick(run, CREW_KINDS) } : { key: 'sabotage', hull: -4, fuel: -2 }
    }
    case 'asteroids': {
      if (!first) return run.fuel > 0 ? { key: 'around', fuel: -1 } : { key: 'scraped', hull: -2 }
      return capacity(run.ship.systems.engines) >= 4 ? { key: 'mined', scrap: 15 + s * 2 } : { key: 'battered', hull: -between(run, 2, 4), scrap: 10 + s * 2 }
    }
    case 'trader': {
      if (first) return run.scrap >= 12 ? { key: 'boughtFuel', scrap: -12, fuel: 4 } : { key: 'poor' }
      return run.missiles >= 2 ? { key: 'soldMissiles', missiles: -2, scrap: 14 } : { key: 'poor' }
    }
    case 'distress': {
      if (!first) return { key: 'left' }
      const r = roll(run)
      return r < 0.5 ? { key: 'thanks', scrap: 10 + s * 3, fuel: 2 } : r < 0.8 ? { key: FIGHT_EVENT } : { key: 'gift', weapon: pick(run, WEAPON_IDS) }
    }
    case 'nebula': {
      if (!first) return { key: 'left' }
      run.front -= 1
      return { key: 'hidden' }
    }
    case 'probe': {
      if (!first) return { key: 'left' }
      return roll(run) < 0.7 ? { key: 'missiles', missiles: between(run, 2, 4) } : { key: 'blast', hull: -3 }
    }
    case 'shrine': {
      if (!first) return { key: 'left' }
      if (run.scrap < 15) return { key: 'poor' }
      for (const each of run.ship.crew) each.hp = CREW[each.kind].hp
      return { key: 'blessed', scrap: -15, hull: 6 }
    }
    case 'smugglers': {
      if (first) return { key: FIGHT_EVENT }
      return run.scrap >= 10 ? { key: 'paid', scrap: -10 } : { key: FIGHT_EVENT }
    }
    case 'wreckfield': {
      if (!first) return { key: 'left' }
      return roll(run) < 0.6 ? { key: 'salvage', scrap: between(run, 10, 18) + s * 2 } : { key: 'battered', hull: -2, scrap: between(run, 8, 14) }
    }
  }
}

// ---- the store and the shipyard ----

export const FUEL_PRICE = 3
export const MISSILE_PRICE = 6
export const REPAIR_PRICE = 2
export const CREW_PRICE = 45

function openStore(run: Run) {
  const beacon = run.beacons[run.at]!
  if (!beacon.store) {
    const items: StoreItem[] = []
    const weapons = [...WEAPON_IDS]
    for (let i = 0; i < 3; i++) {
      const id = weapons.splice(luck(run).int(weapons.length), 1)[0]!
      items.push({ kind: 'weapon', id, price: WEAPONS[id].price + run.sector * 3, sold: false })
    }
    items.push({ kind: 'crew', crew: pick(run, CREW_KINDS), price: CREW_PRICE + run.sector * 3, sold: false })
    beacon.store = { items }
  }
  run.screen = { kind: 'store' }
}
export const storeOf = (run: Run) => (run.screen.kind === 'store' ? run.beacons[run.at]!.store : undefined)

export function buyStuff(run: Run, what: 'fuel' | 'missiles' | 'repair'): boolean {
  if (run.screen.kind !== 'store') return false
  const price = what === 'fuel' ? FUEL_PRICE : what === 'missiles' ? MISSILE_PRICE : REPAIR_PRICE
  if (run.scrap < price || (what === 'repair' && run.ship.hp >= run.ship.maxHp)) return false
  run.scrap -= price
  if (what === 'fuel') run.fuel++
  else if (what === 'missiles') run.missiles++
  else run.ship.hp++
  return true
}
export function buyItem(run: Run, index: number): boolean {
  const item = storeOf(run)?.items[index]
  if (!item || item.sold || run.scrap < item.price) return false
  if (item.kind === 'weapon' && run.ship.guns.length >= WEAPON_SLOTS) return false
  if (item.kind === 'crew' && run.ship.crew.length >= 8) return false
  run.scrap -= item.price
  item.sold = true
  if (item.kind === 'weapon') gainWeapon(run, item.id)
  else addCrew(run, run.ship, item.crew, freeRoom(run.ship))
  return true
}
/** Sells a weapon for half its price, in a store. */
export function sellGun(run: Run, index: number): boolean {
  const gun = run.ship.guns[index]
  if (run.screen.kind !== 'store' || !gun || run.ship.guns.length <= 1) return false
  run.ship.guns.splice(index, 1)
  run.scrap += Math.round(WEAPONS[gun.id].price / 2)
  syncWeapons(run.ship)
  return true
}

/** The shipyard works anywhere but in a fight. */
const atRest = (run: Run) => run.screen.kind !== 'fight' && run.screen.kind !== 'over'
export function upgrade(run: Run, system: SystemId): boolean {
  const sys = run.ship.systems[system]
  if (!atRest(run) || !sys || sys.level >= SYSTEMS[system].max) return false
  const cost = upgradeCost(system, sys.level)
  if (run.scrap < cost) return false
  run.scrap -= cost
  sys.level++
  return true
}
export function upgradeReactor(run: Run): boolean {
  if (!atRest(run) || run.ship.reactor >= MAX_REACTOR || run.scrap < reactorCost(run.ship.reactor)) return false
  run.scrap -= reactorCost(run.ship.reactor)
  run.ship.reactor++
  return true
}
