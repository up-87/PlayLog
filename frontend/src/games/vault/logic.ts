import type { Level } from '../registry'

/*
 * Snug Vault: a burrow of round little critters under a hill, and a dangerous place to keep.
 *
 * Rooms make power (a hamster wheel), water (a pump), berries (a garden), bandages (an infirmary),
 * slingshots (a workshop) and hats (a knitting room); a lounge cheers everyone up; beds house them
 * and let the ones without work nap and heal. Everyone eats and drinks all the time, and the rooms
 * need power. A room fills a batch and waits to be tapped (with acorns on top); left long enough,
 * its workers gather it without them.
 *
 * Building needs twigs and pebbles besides acorns. They come from outside: critters sent out on an
 * expedition bring home what they find, for as long as they stay out, but every minute out there
 * hurts, and one who falls out there is lost with all they carried. Digging a new floor brings
 * pebbles, and sometimes breaks into a nest of gnawers.
 *
 * Dangers: fires break out (most in the power rooms) and spread to the rooms beside them; gnawers
 * come up from the deep; badger bandits raid the round door, batter it down if the guards are too
 * few, and go from room to room taking what they find. Critters fight what is in their room (better
 * when strong and armed with a slingshot) and get hurt; one hurt down to nothing faints, and is lost
 * for good unless a bandage brings them round in time. Hunger and thirst hurt too. When nobody is
 * left, the vault is lost.
 *
 * All state is plain data, kept as it is; the random numbers come from [Game.rng], kept with it.
 */

export const TALENTS = ['strong', 'handy', 'green', 'cheery', 'crafty'] as const
export type Talent = (typeof TALENTS)[number]

export const KINDS = ['door', 'power', 'water', 'garden', 'beds', 'lounge', 'knit', 'infirmary', 'workshop'] as const
export type RoomKind = (typeof KINDS)[number]
/** The rooms one can build (the door is there from the start). */
export const BUILDABLE: readonly RoomKind[] = ['power', 'water', 'garden', 'beds', 'infirmary', 'workshop', 'lounge', 'knit']

export const RESOURCES = ['power', 'water', 'food'] as const
export type Resource = (typeof RESOURCES)[number]
export const MATERIALS = ['twigs', 'pebbles'] as const
export type Material = (typeof MATERIALS)[number]
export type Stock = Record<Resource, number> & Record<Material, number> & { acorns: number; bandages: number; slings: number }

export const HATS = ['hardhat', 'propeller', 'flower', 'party', 'bobble', 'crown'] as const
export type Hat = (typeof HATS)[number]
/** Which talent a hat raises (the crown raises all). */
export const HAT_TALENT: Record<Hat, Talent | 'all'> = { hardhat: 'strong', propeller: 'handy', flower: 'green', party: 'cheery', bobble: 'crafty', crown: 'all' }

/** The talent a room's work wants. The door's guards fight, and want strength. */
export const ROOM_TALENT: Partial<Record<RoomKind, Talent>> = { door: 'strong', power: 'strong', water: 'handy', garden: 'green', lounge: 'cheery', knit: 'crafty', infirmary: 'green', workshop: 'handy' }
/** What a room makes. */
export const ROOM_MAKES: Partial<Record<RoomKind, Resource | 'hat' | 'bandage' | 'sling'>> = { power: 'power', water: 'water', garden: 'food', knit: 'hat', infirmary: 'bandage', workshop: 'sling' }

export const FLOORS = 7
export const SLOTS = 3
export const MAX_LEVEL = 3
export const CAP = 100
export const MAX_CRITTERS = 40
export const MAX_SLING = 3
/** Seconds in a day of the vault. */
export const DAY = 120
/** Seconds a fainted critter lasts without a bandage. */
export const FAINT = 45
/** Where a critter is when not in a room: digging the next floor, or outside on an expedition. */
export const DIG = -1
export const OUT = -2
export const MAX_OUT = 3
export const MAX_DIGGERS = 3

export type Foe = { kind: 'gnawer' | 'bandit'; hp: number; max: number }

export type Room = {
  id: number
  kind: RoomKind
  floor: number
  slot: number
  level: number
  /** How far the batch is, 0–1; at 1 it is ready and waits. */
  progress: number
  /** Seconds the batch has waited, ready. */
  waited: number
  /** Foes in it; while any are, it stands still. */
  foes: Foe[]
  /** How hard it burns, 0 for not at all, up to 3. */
  fire: number
  /** Seconds it has burnt (or bandits have had it to themselves). */
  burnt: number
}

export type Trip = { out: number; back?: number; next: number; twigs: number; pebbles: number; acorns: number; bandages: number; slings: number; hats: Hat[]; friend: boolean }

export type Critter = {
  id: number
  name: number
  /** A colour of the fur list the screen knows. */
  fur: number
  talents: Record<Talent, number>
  hat?: Hat
  /** The room worked in, [DIG], [OUT]; undefined: napping in the beds. */
  room?: number
  /** 0–100. */
  mood: number
  /** 0–100; at 0 it faints. */
  health: number
  /** Seconds since it fainted, while it lies there. */
  down?: number
  /** How good its slingshot is, 0 for none. */
  sling: number
  trip?: Trip
}

export type Visitor = { name: number; fur: number; talents: Record<Talent, number>; wait: number }

export type Event =
  | { kind: 'collect'; room: number; what: Resource | 'hat' | 'bandage' | 'sling'; amount: number; acorns: number; hat?: Hat }
  | { kind: 'auto'; room: number }
  | { kind: 'fire'; room: number }
  | { kind: 'fireOut'; room: number }
  | { kind: 'spread'; room: number }
  | { kind: 'gnawers'; room: number; count: number }
  | { kind: 'raid'; count: number }
  | { kind: 'gate'; hp: number }
  | { kind: 'broken' }
  | { kind: 'repelled'; acorns: number }
  | { kind: 'hit'; room: number; left: number; beaten: boolean }
  | { kind: 'hurt'; critter: number }
  | { kind: 'faint'; critter: number }
  | { kind: 'lost'; critter: number; name: number }
  | { kind: 'revived'; critter: number }
  | { kind: 'stolen'; room: number; acorns: number }
  | { kind: 'knock' }
  | { kind: 'arrive'; critter: number }
  | { kind: 'leave' }
  | { kind: 'home'; critter: number; trip: Trip }
  | { kind: 'goal'; goal: Goal; reward: number }
  | { kind: 'built'; room: number }
  | { kind: 'upgraded'; room: number }
  | { kind: 'dug'; floor: number; nest: boolean }
  | { kind: 'over' }

export const GOALS = [
  'explore', 'garden', 'pop6', 'haul20', 'infirmary', 'fireOut', 'dig', 'workshop', 'arm', 'repel', 'pop12', 'level3', 'pop20', 'allFloors', 'pop30',
] as const
export type Goal = (typeof GOALS)[number]
export const GOAL_REWARD: Record<Goal, number> = {
  explore: 30, garden: 40, pop6: 60, haul20: 60, infirmary: 60, fireOut: 60, dig: 80, workshop: 80, arm: 60, repel: 120, pop12: 120, level3: 150, pop20: 200, allFloors: 250, pop30: 0,
}

export type Game = {
  v: 2
  level: Level
  rng: number
  time: number
  stock: Stock
  rooms: Room[]
  critters: Critter[]
  hats: Hat[]
  floors: number
  /** How far the next floor is dug, 0–1. */
  digging: number
  /** The round door's strength; bandits batter it before they get in. */
  gate: number
  raid: boolean
  visitor?: Visitor
  nextVisitor: number
  nextGnawers: number
  nextFire: number
  nextRaid: number
  nextId: number
  nextName: number
  counts: { collected: number; beaten: number; found: number; knitted: number; lost: number; healed: number; repelled: number; douses: number; fires: number }
  goals: Goal[]
  over: boolean
  events: Event[]
}

/** How many names each language has under `vault.names` (a critter's name is its index, wrapped). */
export const NAMES = 48
export const FUR_COUNT = 8

type Tuning = { start: number; eat: number; gnawers: [number, number]; fire: [number, number]; raid: [number, number]; firstRaid: number; visitor: [number, number]; harm: number; foes: number }
const TUNING: Record<Level, Tuning> = {
  easy: { start: 220, eat: 0.018, gnawers: [200, 320], fire: [180, 300], raid: [420, 600], firstRaid: 900, visitor: [50, 90], harm: 0.6, foes: 0.7 },
  medium: { start: 140, eat: 0.025, gnawers: [140, 230], fire: [130, 220], raid: [300, 450], firstRaid: 600, visitor: [70, 120], harm: 1, foes: 1 },
  hard: { start: 90, eat: 0.028, gnawers: [100, 170], fire: [90, 160], raid: [220, 340], firstRaid: 420, visitor: [90, 150], harm: 1.2, foes: 1.25 },
}

// ---- random numbers kept in the game (mulberry32) ----

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
function rand(game: Game): number {
  game.rng = (game.rng + 0x6d2b79f5) >>> 0
  let t = game.rng
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (game: Game, min: number, max: number) => min + rand(game) * (max - min)
const int = (game: Game, below: number) => Math.floor(rand(game) * below)
const range = (game: Game, [low, high]: [number, number]) => between(game, low, high)

function rollTalents(game: Game): Record<Talent, number> {
  const talents = Object.fromEntries(TALENTS.map(t => [t, 1 + int(game, 3)])) as Record<Talent, number>
  talents[TALENTS[int(game, TALENTS.length)]!] = 4 + int(game, 2)
  return talents
}

function newVisitor(game: Game): Visitor {
  return { name: game.nextName++ % NAMES, fur: int(game, FUR_COUNT), talents: rollTalents(game), wait: 0 }
}

function addRoom(game: Game, kind: RoomKind, floor: number, slot: number): Room {
  const room: Room = { id: game.nextId++, kind, floor, slot, level: 1, progress: 0, waited: 0, foes: [], fire: 0, burnt: 0 }
  game.rooms.push(room)
  return room
}

function welcome(game: Game, visitor: Omit<Visitor, 'wait'>, room?: number): Critter {
  const critter: Critter = { id: game.nextId++, name: visitor.name, fur: visitor.fur, talents: visitor.talents, room, mood: 70, health: 100, sling: 0 }
  game.critters.push(critter)
  return critter
}

export function newGame(seed: string, level: Level): Game {
  const tuning = TUNING[level]
  const game: Game = {
    v: 2, level, rng: hash(`${seed}|vault|${level}`), time: 0,
    stock: { power: 60, water: 60, food: 60, acorns: tuning.start, twigs: 6, pebbles: 4, bandages: 2, slings: 0 },
    rooms: [], critters: [], hats: [], floors: 2, digging: 0, gate: 120, raid: false,
    nextVisitor: 25, nextGnawers: 0, nextFire: 0, nextRaid: tuning.firstRaid, nextId: 1, nextName: 0,
    counts: { collected: 0, beaten: 0, found: 0, knitted: 0, lost: 0, healed: 0, repelled: 0, douses: 0, fires: 0 }, goals: [], over: false, events: [],
  }
  game.nextName = int(game, NAMES)
  addRoom(game, 'door', 0, 0)
  const power = addRoom(game, 'power', 0, 1)
  const water = addRoom(game, 'water', 0, 2)
  addRoom(game, 'beds', 1, 0)
  const garden = addRoom(game, 'garden', 1, 1)
  for (const room of [power, water, garden, undefined]) {
    const visitor = newVisitor(game)
    // The first ones are good at the work they start in.
    if (room) visitor.talents[ROOM_TALENT[room.kind]!] = Math.max(visitor.talents[ROOM_TALENT[room.kind]!], 3)
    welcome(game, visitor, room?.id)
  }
  game.nextGnawers = range(game, tuning.gnawers) + 90
  game.nextFire = range(game, tuning.fire) + 60
  return game
}

// ---- what things are and cost ----

export const roomAt = (game: Game, floor: number, slot: number) => game.rooms.find(room => room.floor === floor && room.slot === slot)
export const roomById = (game: Game, id: number | undefined) => game.rooms.find(room => room.id === id)
/** Who is in [room] and able: not fainted. */
export const workers = (game: Game, room: Room) => game.critters.filter(critter => critter.room === room.id && critter.down === undefined)
/** Everyone placed in [room], fainted or not. */
export const placed = (game: Game, room: Room) => game.critters.filter(critter => critter.room === room.id)
export const nappers = (game: Game) => game.critters.filter(critter => critter.room === undefined)
export const diggers = (game: Game) => game.critters.filter(critter => critter.room === DIG)
export const explorers = (game: Game) => game.critters.filter(critter => critter.room === OUT)
/** Who is in the vault, not out on an expedition. */
export const home = (game: Game) => game.critters.filter(critter => critter.room !== OUT)

/** How many may work in [room] at once. */
export function seats(room: Room): number {
  if (room.kind === 'beds') return 0
  if (room.kind === 'door') return 2 + room.level
  return room.level + 1
}

/** How many the vault has beds for. */
export const beds = (game: Game) => Math.min(MAX_CRITTERS, game.rooms.filter(room => room.kind === 'beds').reduce((sum, room) => sum + 4 + room.level * 2, 0))
/** The gate's full strength. */
export const gateMax = (game: Game) => 60 + 60 * (game.rooms.find(room => room.kind === 'door')?.level ?? 1)

export type Cost = { acorns: number; twigs: number; pebbles: number }
const BUILD: Record<RoomKind, Cost> = {
  door: { acorns: 0, twigs: 0, pebbles: 0 },
  power: { acorns: 50, twigs: 4, pebbles: 3 },
  water: { acorns: 50, twigs: 4, pebbles: 3 },
  garden: { acorns: 50, twigs: 5, pebbles: 2 },
  beds: { acorns: 40, twigs: 6, pebbles: 2 },
  infirmary: { acorns: 90, twigs: 6, pebbles: 4 },
  workshop: { acorns: 100, twigs: 8, pebbles: 6 },
  lounge: { acorns: 110, twigs: 6, pebbles: 6 },
  knit: { acorns: 130, twigs: 8, pebbles: 4 },
}
export function buildCost(game: Game, kind: RoomKind): Cost {
  const have = game.rooms.filter(room => room.kind === kind).length
  const k = 1 + have * 0.6
  const base = BUILD[kind]
  return { acorns: Math.round(base.acorns * k), twigs: Math.round(base.twigs * k), pebbles: Math.round(base.pebbles * k) }
}
export function upgradeCost(room: Room): Cost | undefined {
  if (room.level >= MAX_LEVEL) return undefined
  const extra = room.kind === 'knit' || room.kind === 'lounge' || room.kind === 'workshop' ? 60 : 0
  return { acorns: room.level * 100 + extra, twigs: room.level * 6, pebbles: room.level * 6 + (room.kind === 'door' ? 6 : 0) }
}
export const affords = (game: Game, cost: Cost | undefined) => !!cost && game.stock.acorns >= cost.acorns && game.stock.twigs >= cost.twigs && game.stock.pebbles >= cost.pebbles
function pay(game: Game, cost: Cost) {
  game.stock.acorns -= cost.acorns
  game.stock.twigs -= cost.twigs
  game.stock.pebbles -= cost.pebbles
}

/** Power a room uses each second while it has any work going on. */
const drawOf = (room: Room) => (room.kind === 'door' || room.kind === 'beds' || room.kind === 'power' ? 0 : 0.006 * room.level)

export function talentOf(critter: Critter, talent: Talent): number {
  const hat = critter.hat ? HAT_TALENT[critter.hat] : undefined
  return critter.talents[talent] + (hat === talent ? 2 : hat === 'all' ? 1 : 0)
}
/** The talent a critter is best at. */
export const bestTalent = (critter: Critter): Talent => TALENTS.reduce((best, t) => (talentOf(critter, t) > talentOf(critter, best) ? t : best), TALENTS[0])
/** How hard a critter hits, a second. */
export const attackOf = (critter: Critter) => 1.5 + talentOf(critter, 'strong') * 0.7 + critter.sling * 2.2
/** How much less a critter is hurt, by its strength and its slingshot (0–0.6). */
const guardOf = (critter: Critter) => Math.min(0.6, talentOf(critter, 'strong') * 0.06 + critter.sling * 0.08)

/** Seconds for [room]'s batch with its workers as they are now; undefined while nobody works there. */
export function batchTime(game: Game, room: Room): number | undefined {
  const talent = ROOM_TALENT[room.kind]
  const crew = workers(game, room)
  if (!crew.length || room.kind === 'beds' || room.kind === 'door' || room.kind === 'lounge') return undefined
  let force = 0
  for (const critter of crew) force += (0.5 + talentOf(critter, talent!) * 0.25) * (0.55 + critter.mood / 110) * (0.5 + critter.health / 200)
  const base = room.kind === 'knit' ? 140 : room.kind === 'workshop' ? 100 : room.kind === 'infirmary' ? 80 : 80
  const powered = room.kind === 'power' || game.stock.power > 0 ? 1 : 0.35
  return base / (force * powered)
}

/** What a batch of [room] gives. */
export function batchSize(room: Room): number {
  if (room.kind === 'knit' || room.kind === 'workshop') return 1
  if (room.kind === 'infirmary') return room.level
  return 4 + room.level * 2
}
/** What a batch of [room] uses up. */
export function batchUses(room: Room): Partial<Stock> {
  if (room.kind === 'infirmary') return { food: 3 * room.level }
  if (room.kind === 'workshop') return { twigs: 3, pebbles: 2 }
  return {}
}
const canUse = (game: Game, uses: Partial<Stock>) => Object.entries(uses).every(([key, amount]) => game.stock[key as keyof Stock] >= (amount ?? 0))

/** Whether [room] stands still now: burning, or foes in it. */
export const troubled = (room: Room) => room.fire > 0 || room.foes.length > 0

// ---- what the player does ----

export function build(game: Game, floor: number, slot: number, kind: RoomKind): boolean {
  if (kind === 'door' || floor >= game.floors || roomAt(game, floor, slot)) return false
  const cost = buildCost(game, kind)
  if (!affords(game, cost)) return false
  pay(game, cost)
  const room = addRoom(game, kind, floor, slot)
  game.events.push({ kind: 'built', room: room.id })
  checkGoals(game)
  return true
}

export function upgrade(game: Game, room: Room): boolean {
  const cost = upgradeCost(room)
  if (!cost || !affords(game, cost)) return false
  pay(game, cost)
  room.level++
  if (room.kind === 'door') game.gate = gateMax(game)
  game.events.push({ kind: 'upgraded', room: room.id })
  checkGoals(game)
  return true
}

/**
 * Sends [critter] to [to]: a room to work in, [DIG] to dig the next floor, [OUT] on an expedition,
 * or undefined to nap. False if there is no place there (or it cannot go: fainted, out already).
 */
export function assign(game: Game, critter: Critter, to: Room | typeof DIG | typeof OUT | undefined): boolean {
  if (critter.down !== undefined || critter.room === OUT) return false
  if (typeof to === 'object' && to.kind === 'beds') to = undefined
  const id = typeof to === 'object' ? to.id : to
  if (id === critter.room) return true
  if (to === DIG && (game.floors >= FLOORS || diggers(game).length >= MAX_DIGGERS)) return false
  if (to === OUT) {
    if (explorers(game).length >= MAX_OUT || critter.health < 30) return false
    critter.trip = { out: 0, next: 10, twigs: 0, pebbles: 0, acorns: 0, bandages: 0, slings: 0, hats: [], friend: false }
  }
  if (typeof to === 'object' && workers(game, to).length >= seats(to)) return false
  critter.room = id
  return true
}

/** Calls [critter] home from its expedition: the way back takes a third of the time it was out. */
export function callBack(_game: Game, critter: Critter): boolean {
  if (critter.room !== OUT || !critter.trip || critter.trip.back !== undefined) return false
  critter.trip.back = Math.max(5, critter.trip.out / 3)
  return true
}

/** Taps [room]: hits a foe in it, beats down the fire, or gathers its batch if ready. */
export function tapRoom(game: Game, room: Room): boolean {
  if (room.foes.length) {
    damageFoes(game, room, 7)
    return true
  }
  if (room.fire > 0) {
    douse(game, room, 0.3)
    return true
  }
  if (room.progress < 1) return false
  gather(game, room, true)
  return true
}

/** Brings a fainted critter round, or heals a hurt one, with a bandage. */
export function bandage(game: Game, critter: Critter): boolean {
  if (game.stock.bandages < 1 || (critter.health >= 100 && critter.down === undefined) || critter.room === OUT) return false
  game.stock.bandages--
  const was = critter.down !== undefined
  critter.down = undefined
  critter.health = Math.min(100, critter.health + (was ? 40 : 50))
  game.counts.healed++
  if (was) game.events.push({ kind: 'revived', critter: critter.id })
  checkGoals(game)
  return true
}

/** Gives [critter] a slingshot from the store (or a better one). */
export function arm(game: Game, critter: Critter): boolean {
  if (game.stock.slings < 1 || critter.sling >= MAX_SLING) return false
  game.stock.slings--
  critter.sling++
  checkGoals(game)
  return true
}

/** Lets the critter knocking at the door in, if there is a bed for it. */
export function letIn(game: Game): Critter | undefined {
  const visitor = game.visitor
  if (!visitor || game.critters.length >= beds(game)) return undefined
  game.visitor = undefined
  const critter = welcome(game, visitor)
  game.events.push({ kind: 'arrive', critter: critter.id })
  checkGoals(game)
  return critter
}

/** Puts a hat from the box on [critter] (the one it wore goes back in the box). */
export function wearHat(game: Game, critter: Critter, hat: Hat): boolean {
  const at = game.hats.indexOf(hat)
  if (at < 0) return false
  game.hats.splice(at, 1)
  if (critter.hat) game.hats.push(critter.hat)
  critter.hat = hat
  checkGoals(game)
  return true
}

// ---- inside the game ----

function gather(game: Game, room: Room, tapped: boolean) {
  room.progress = 0
  room.waited = 0
  const makes = ROOM_MAKES[room.kind]
  if (!makes) return
  const acorns = tapped ? room.level + 1 : 0
  game.stock.acorns += acorns
  const amount = batchSize(room)
  if (makes === 'hat') {
    const hat = HATS[rand(game) < 0.08 ? 5 : int(game, 5)]!
    game.hats.push(hat)
    game.counts.knitted++
    game.events.push({ kind: 'collect', room: room.id, what: 'hat', amount: 1, acorns, hat })
  } else if (makes === 'bandage' || makes === 'sling') {
    game.stock[makes === 'bandage' ? 'bandages' : 'slings'] += amount
    game.events.push({ kind: 'collect', room: room.id, what: makes, amount, acorns })
  } else {
    game.stock[makes] = Math.min(CAP, game.stock[makes] + amount)
    game.events.push({ kind: 'collect', room: room.id, what: makes, amount, acorns })
  }
  if (tapped) game.counts.collected++
  checkGoals(game)
}

function hurt(game: Game, critter: Critter, amount: number) {
  if (critter.down !== undefined || amount <= 0) return
  const before = critter.health
  critter.health = Math.max(0, critter.health - amount)
  if (Math.floor(before / 10) !== Math.floor(critter.health / 10)) game.events.push({ kind: 'hurt', critter: critter.id })
  if (critter.health <= 0) {
    if (critter.room === OUT) lose(game, critter)
    else {
      critter.down = 0
      game.events.push({ kind: 'faint', critter: critter.id })
    }
  }
}

function lose(game: Game, critter: Critter) {
  game.critters = game.critters.filter(c => c !== critter)
  game.counts.lost++
  game.events.push({ kind: 'lost', critter: critter.id, name: critter.name })
}

function damageFoes(game: Game, room: Room, amount: number) {
  while (amount > 0 && room.foes.length) {
    const foe = room.foes[0]!
    const dealt = Math.min(foe.hp, amount)
    foe.hp -= dealt
    amount -= dealt
    if (foe.hp <= 0) {
      room.foes.shift()
      game.counts.beaten++
      game.events.push({ kind: 'hit', room: room.id, left: room.foes.length, beaten: true })
    }
  }
  if (!room.foes.length) {
    room.burnt = 0
    endRaidIfClear(game)
  }
  checkGoals(game)
}

function endRaidIfClear(game: Game) {
  if (!game.raid || game.rooms.some(room => room.foes.some(foe => foe.kind === 'bandit'))) return
  game.raid = false
  game.counts.repelled++
  const acorns = 30 + Math.min(30, day(game)) * 4
  game.stock.acorns += acorns
  if (rand(game) < 0.5) game.stock.slings++
  game.events.push({ kind: 'repelled', acorns })
  checkGoals(game)
}

function douse(game: Game, room: Room, amount: number) {
  room.fire = Math.max(0, room.fire - amount)
  if (room.fire === 0) {
    room.burnt = 0
    game.counts.douses++
    game.events.push({ kind: 'fireOut', room: room.id })
    checkGoals(game)
  }
}

/** The room bandits go to after [room]: along the floor, then down the lift. */
function nextRoom(game: Game, room: Room): Room | undefined {
  const order = [...game.rooms].sort((a, b) => a.floor - b.floor || a.slot - b.slot)
  return order[order.indexOf(room) + 1]
}

function startRaid(game: Game) {
  const count = Math.round(Math.min(8, 2 + Math.floor(day(game) / 5)) * TUNING[game.level].foes)
  const door = game.rooms.find(room => room.kind === 'door')!
  const hp = 15 + Math.min(30, day(game)) * 1.5
  for (let i = 0; i < count; i++) door.foes.push({ kind: 'bandit', hp, max: hp })
  game.raid = true
  game.events.push({ kind: 'raid', count })
}

function startGnawers(game: Game) {
  const open = game.rooms.filter(r => r.kind !== 'door' && r.foes.length === 0)
  const deepest = open.filter(r => r.floor === Math.max(...open.map(d => d.floor)))
  const target = deepest[int(game, deepest.length)]
  if (!target) return
  const count = Math.round((2 + int(game, 3) + Math.min(4, Math.floor(day(game) / 8))) * TUNING[game.level].foes)
  for (let i = 0; i < count; i++) target.foes.push({ kind: 'gnawer', hp: 12, max: 12 })
  game.events.push({ kind: 'gnawers', room: target.id, count })
}

function startFire(game: Game) {
  const open = game.rooms.filter(room => room.kind !== 'door' && room.fire === 0 && room.foes.length === 0)
  if (!open.length) return
  // Power rooms catch fire three times as often.
  const weighted = open.flatMap(room => (room.kind === 'power' ? [room, room, room] : [room]))
  const room = weighted[int(game, weighted.length)]!
  room.fire = 1
  room.burnt = 0
  game.counts.fires++
  game.events.push({ kind: 'fire', room: room.id })
}

// ---- time going by ----

export function step(game: Game, dt: number) {
  if (game.over) return
  const tuning = TUNING[game.level]
  game.time += dt
  const inside = home(game)
  // Eating, drinking, and the rooms' power.
  game.stock.food = Math.max(0, game.stock.food - tuning.eat * inside.length * dt)
  game.stock.water = Math.max(0, game.stock.water - tuning.eat * inside.length * dt)
  let draw = 0
  for (const room of game.rooms) if (workers(game, room).length) draw += drawOf(room)
  game.stock.power = Math.max(0, game.stock.power - draw * dt)

  const cheer = game.rooms.filter(room => room.kind === 'lounge' && !troubled(room)).reduce((sum, room) => sum + workers(game, room).reduce((s, c) => s + talentOf(c, 'cheery'), 0) * room.level, 0)
  const care = game.rooms.filter(room => room.kind === 'infirmary' && !troubled(room)).reduce((sum, room) => sum + workers(game, room).reduce((s, c) => s + talentOf(c, 'green'), 0) * room.level, 0)
  const trouble = game.rooms.filter(troubled).length
  for (const critter of [...game.critters]) {
    if (critter.room === OUT) {
      expedition(game, critter, dt)
      continue
    }
    if (critter.down !== undefined) {
      critter.down += dt
      // An infirmary with someone in it uses a bandage on whoever faints.
      if (care > 0 && game.stock.bandages > 0) bandage(game, critter)
      else if (critter.down > FAINT) lose(game, critter)
      continue
    }
    const room = roomById(game, critter.room)
    let change = 0
    if (game.stock.food <= 0) change -= 0.5
    if (game.stock.water <= 0) change -= 0.5
    if (game.stock.power <= 0) change -= 0.15
    change -= trouble * 0.06
    change += cheer * 0.015
    if (critter.room === undefined) change += 0.25
    else if (room) {
      const talent = ROOM_TALENT[room.kind]
      if (talent) change += (talentOf(critter, talent) - 3) * 0.06
    }
    if (change >= 0 && critter.mood < 50) change += 0.1
    critter.mood = Math.max(0, Math.min(100, critter.mood + change * dt))
    // Health: hunger and thirst hurt; naps and the infirmary heal.
    let heal = care * 0.012
    if (critter.room === undefined) heal += 0.35
    hurt(game, critter, ((game.stock.food <= 0 ? 0.2 : 0) + (game.stock.water <= 0 ? 0.2 : 0)) * tuning.harm * dt)
    if (critter.down === undefined) critter.health = Math.min(100, critter.health + heal * dt)
  }

  // Digging the next floor.
  const crew = diggers(game).filter(c => c.down === undefined)
  if (crew.length && game.floors < FLOORS) {
    const force = crew.reduce((sum, c) => sum + 0.5 + talentOf(c, 'strong') * 0.25, 0)
    game.digging += (dt * force) / (70 + game.floors * 30)
    for (const c of crew) c.mood = Math.max(0, c.mood - 0.02 * dt)
    if (game.digging >= 1) {
      game.digging = 0
      game.floors++
      game.stock.pebbles += 6 + game.floors * 2
      game.stock.twigs += 2
      // Sometimes the new floor breaks into a nest.
      const nest = rand(game) < 0.35 + (game.level === 'hard' ? 0.15 : game.level === 'easy' ? -0.15 : 0)
      for (const c of diggers(game)) c.room = undefined
      game.events.push({ kind: 'dug', floor: game.floors - 1, nest })
      if (nest) startGnawers(game)
      checkGoals(game)
    }
  }

  // Fights, fires and work in the rooms.
  for (const room of [...game.rooms]) {
    if (room.foes.length) {
      fight(game, room, dt)
      continue
    }
    if (room.fire > 0) {
      burn(game, room, dt)
      continue
    }
    if (room.progress >= 1) {
      room.waited += dt
      if (room.waited > 25) {
        gather(game, room, false)
        game.events.push({ kind: 'auto', room: room.id })
      }
      continue
    }
    const time = batchTime(game, room)
    if (time === undefined) continue
    // A batch that needs stuff waits until there is enough of it, and takes it at the start.
    if (room.progress === 0) {
      const uses = batchUses(room)
      if (!canUse(game, uses)) continue
      for (const [key, amount] of Object.entries(uses)) game.stock[key as keyof Stock] -= amount ?? 0
    }
    room.progress = Math.min(1, room.progress + dt / time)
  }

  // The gate mends itself between raids.
  if (!game.raid) game.gate = Math.min(gateMax(game), game.gate + dt * 0.5)

  // Dangers coming.
  game.nextFire -= dt
  if (game.nextFire <= 0) {
    game.nextFire = range(game, tuning.fire)
    if (inside.length >= 4) startFire(game)
  }
  game.nextGnawers -= dt
  if (game.nextGnawers <= 0) {
    game.nextGnawers = range(game, tuning.gnawers)
    if (inside.length >= 5) startGnawers(game)
  }
  game.nextRaid -= dt
  if (game.nextRaid <= 0) {
    game.nextRaid = range(game, tuning.raid)
    if (!game.raid) startRaid(game)
  }

  // Someone at the door.
  if (game.visitor) {
    game.visitor.wait += dt
    if (game.visitor.wait > 45 && game.critters.length >= beds(game)) {
      game.visitor = undefined
      game.events.push({ kind: 'leave' })
    }
  } else {
    game.nextVisitor -= dt
    if (game.nextVisitor <= 0) {
      const mood = averageMood(game)
      game.nextVisitor = range(game, tuning.visitor) * (mood < 40 ? 2 : 1)
      if (game.critters.length < beds(game) && mood >= 25 && !game.raid) {
        game.visitor = newVisitor(game)
        game.events.push({ kind: 'knock' })
      }
    }
  }

  if (!game.critters.length) {
    game.over = true
    game.events.push({ kind: 'over' })
  }
}

function fight(game: Game, room: Room, dt: number) {
  const tuning = TUNING[game.level]
  const crew = workers(game, room)
  // The critters hit first.
  const attack = crew.reduce((sum, c) => sum + attackOf(c), 0)
  if (attack > 0) damageFoes(game, room, attack * dt)
  if (!room.foes.length) return
  const bandits = room.foes.filter(foe => foe.kind === 'bandit')
  const gnawers = room.foes.length - bandits.length
  const isDoor = room.kind === 'door'
  // Bandits at the door batter the gate while it stands; the guards hit them through it.
  if (isDoor && game.gate > 0 && bandits.length) {
    const before = game.gate
    game.gate = Math.max(0, game.gate - bandits.length * 1.5 * tuning.foes * dt)
    if (Math.floor(before / 20) !== Math.floor(game.gate / 20)) game.events.push({ kind: 'gate', hp: game.gate })
    if (game.gate === 0) game.events.push({ kind: 'broken' })
    return
  }
  if (crew.length) {
    const strength = (bandits.length * 2.5 + gnawers * 1.8) * tuning.foes * tuning.harm * dt
    // The foes share their blows among the critters there.
    for (const critter of crew) hurt(game, critter, (strength / crew.length) * (1 - guardOf(critter)) * (0.6 + rand(game) * 0.8))
    return
  }
  // Nobody left standing here: bandits take what they find, then go on deeper.
  if (!bandits.length) return
  const take = Math.min(game.stock.acorns, 2 * bandits.length * dt)
  game.stock.acorns -= take
  for (const res of RESOURCES) game.stock[res] = Math.max(0, game.stock[res] - 0.3 * bandits.length * dt)
  room.burnt += dt
  if (Math.floor(room.burnt) !== Math.floor(room.burnt - dt) && Math.floor(room.burnt) % 3 === 0) game.events.push({ kind: 'stolen', room: room.id, acorns: Math.round(take / dt) * 3 })
  if (room.burnt > 8) {
    room.burnt = 0
    const next = nextRoom(game, room)
    const moving = room.foes.filter(foe => foe.kind === 'bandit')
    room.foes = room.foes.filter(foe => foe.kind !== 'bandit')
    if (next) next.foes.push(...moving)
    // At the bottom they leave with what they took.
    else if (game.raid && !game.rooms.some(r => r.foes.some(f => f.kind === 'bandit'))) game.raid = false
  }
}

function burn(game: Game, room: Room, dt: number) {
  const tuning = TUNING[game.level]
  room.burnt += dt
  const crew = workers(game, room)
  const doused = crew.reduce((sum, c) => sum + 0.04 + talentOf(c, 'handy') * 0.02, 0) * dt
  room.fire = Math.min(3, room.fire + 0.035 * dt)
  for (const critter of crew) hurt(game, critter, room.fire * 1.6 * tuning.harm * (1 - guardOf(critter) / 2) * dt)
  if (doused) douse(game, room, doused)
  if (room.fire === 0) return
  // A fire left long enough spreads to the rooms beside it.
  if (room.fire >= 1.8 && rand(game) < dt * 0.06) {
    const side = game.rooms.filter(r => r.floor === room.floor && Math.abs(r.slot - room.slot) === 1 && r.fire === 0 && r.kind !== 'door')
    const to = side[int(game, side.length)]
    if (to) {
      to.fire = 1
      to.burnt = 0
      game.events.push({ kind: 'spread', room: to.id })
    }
  }
  // Burning spoils some of what the room keeps.
  const makes = ROOM_MAKES[room.kind]
  if (makes === 'power' || makes === 'water' || makes === 'food') game.stock[makes] = Math.max(0, game.stock[makes] - 0.15 * dt)
  room.progress = Math.max(0, room.progress - 0.01 * dt)
}

function expedition(game: Game, critter: Critter, dt: number) {
  const trip = critter.trip!
  const tuning = TUNING[game.level]
  if (trip.back !== undefined) {
    trip.back -= dt
    hurt(game, critter, 0.05 * tuning.harm * dt)
    if (!game.critters.includes(critter)) return
    if (trip.back <= 0) {
      game.stock.twigs += trip.twigs
      game.stock.pebbles += trip.pebbles
      game.stock.acorns += trip.acorns
      game.stock.bandages += trip.bandages
      game.stock.slings += trip.slings
      game.hats.push(...trip.hats)
      if (trip.friend && !game.visitor) {
        game.visitor = newVisitor(game)
        game.events.push({ kind: 'knock' })
      }
      game.events.push({ kind: 'home', critter: critter.id, trip })
      critter.trip = undefined
      critter.room = undefined
      checkGoals(game)
    }
    return
  }
  trip.out += dt
  // The farther out, the harder it gets.
  hurt(game, critter, (0.06 + trip.out / 6000) * tuning.harm * dt)
  if (!game.critters.includes(critter)) return
  trip.next -= dt
  if (trip.next > 0) return
  trip.next = between(game, 8, 14)
  const luck = talentOf(critter, 'green') * 0.02
  if (rand(game) < 0.18 + trip.out / 3000) {
    // Something out there bites back.
    hurt(game, critter, between(game, 6, 18) * (1 + trip.out / 600) * tuning.harm * (1 - guardOf(critter)))
    return
  }
  trip.twigs += 1 + int(game, 3)
  trip.pebbles += int(game, 3)
  trip.acorns += 2 + int(game, 6)
  game.counts.found++
  const extra = rand(game)
  if (extra < 0.05 + luck) trip.bandages++
  else if (extra < 0.09 + luck) trip.hats.push(HATS[int(game, 5)]!)
  else if (extra < 0.12 + luck) trip.slings++
  else if (extra < 0.14 + luck && game.critters.length < beds(game)) trip.friend = true
  checkGoals(game)
}

export const averageMood = (game: Game) => {
  const inside = home(game)
  return inside.length ? inside.reduce((sum, c) => sum + c.mood, 0) / inside.length : 0
}
export const day = (game: Game) => 1 + Math.floor(game.time / DAY)

// ---- goals ----

function reached(game: Game, goal: Goal): boolean {
  const pop = game.critters.length
  switch (goal) {
    case 'explore': return game.counts.found >= 1
    case 'garden': return game.rooms.filter(room => room.kind === 'garden').length >= 2
    case 'pop6': return pop >= 6
    case 'haul20': return game.counts.found >= 20
    case 'infirmary': return game.rooms.some(room => room.kind === 'infirmary')
    case 'fireOut': return game.counts.douses >= 1
    case 'dig': return game.floors >= 3
    case 'workshop': return game.rooms.some(room => room.kind === 'workshop')
    case 'arm': return game.critters.some(critter => critter.sling > 0)
    case 'repel': return game.counts.repelled >= 1
    case 'pop12': return pop >= 12
    case 'level3': return game.rooms.some(room => room.level >= 3)
    case 'pop20': return pop >= 20
    case 'allFloors': return game.floors >= FLOORS
    case 'pop30': return pop >= 30
  }
}

export function checkGoals(game: Game) {
  for (const goal of GOALS) {
    if (game.goals.includes(goal) || !reached(game, goal)) continue
    game.goals.push(goal)
    game.stock.acorns += GOAL_REWARD[goal]
    game.events.push({ kind: 'goal', goal, reward: GOAL_REWARD[goal] })
  }
}

/** The next goals not yet reached, in order. */
export const openGoals = (game: Game) => GOALS.filter(goal => !game.goals.includes(goal))
export const allDone = (game: Game) => game.goals.length === GOALS.length

/**
 * A plain but careful player for the tests: fights what comes, puts out fires, bandages whoever
 * faints, gathers what is ready, lets everyone in, keeps the door guarded, sends some out and calls
 * them home in time, digs, builds what is most needed and arms the guards.
 */
export function botTurn(game: Game) {
  const g = game
  for (const room of g.rooms) {
    for (let i = 0; i < 4 && (room.foes.length || room.fire > 0); i++) tapRoom(g, room)
  }
  for (const room of g.rooms) if (room.progress >= 1) tapRoom(g, room)
  for (const c of g.critters) if (c.down !== undefined || (c.health < 40 && c.room !== OUT && g.stock.bandages > 2)) bandage(g, c)
  if (g.visitor) letIn(g)
  for (const hat of [...g.hats]) {
    const bare = g.critters.find(c => !c.hat)
    if (bare) wearHat(g, bare, hat)
  }
  const door = g.rooms.find(r => r.kind === 'door')!
  for (const c of [...workers(g, door)].sort((a, b) => a.sling - b.sling)) if (c.sling < MAX_SLING) arm(g, c)
  // Explorers come home before they are too hurt.
  for (const c of explorers(g)) if (c.health < 45 || (c.trip?.out ?? 0) > 150) callBack(g, c)
  // Hurt workers nap.
  for (const c of g.critters) if (c.room !== undefined && c.room !== OUT && c.down === undefined && c.health < 35) c.room = undefined
  const free = () => {
    for (let floor = 0; floor < g.floors; floor++) for (let slot = 0; slot < SLOTS; slot++) if (!roomAt(g, floor, slot)) return { floor, slot }
    return undefined
  }
  const hungry = Math.min(g.stock.food, g.stock.water) < 30
  const want = (c: Critter): Room | typeof DIG | typeof OUT | undefined => {
    if (explorers(g).length < Math.min(2, Math.floor(g.critters.length / 4)) && c.health > 90 && (g.stock.twigs < 30 || g.stock.pebbles < 30)) return OUT
    if (hungry) {
      const kind = g.stock.food < g.stock.water ? 'garden' : 'water'
      const room = g.rooms.find(r => r.kind === kind && workers(g, r).length < seats(r))
      if (room) return room
    }
    if (workers(g, door).length < Math.min(seats(door), 1 + Math.floor(g.critters.length / 6))) return door
    if (!free() && g.floors < FLOORS && diggers(g).length < 2 && g.critters.length >= 5) return DIG
    const low = RESOURCES.reduce((a, b) => (g.stock[a] < g.stock[b] ? a : b))
    const kind = low === 'food' ? 'garden' : low
    const room = g.rooms.find(r => r.kind === kind && workers(g, r).length < seats(r))
      ?? g.rooms.find(r => (r.kind === 'infirmary' || r.kind === 'workshop') && workers(g, r).length < 1)
      ?? g.rooms.find(r => ROOM_TALENT[r.kind] === bestTalent(c) && workers(g, r).length < seats(r) && r.kind !== 'lounge' && r.kind !== 'knit')
      ?? g.rooms.find(r => ['power', 'water', 'garden'].includes(r.kind) && workers(g, r).length < seats(r))
    if (room) return room
    return g.floors < FLOORS && diggers(g).length < 2 ? DIG : undefined
  }
  for (const c of nappers(g)) if (c.health > (hungry ? 35 : 70) && c.down === undefined) assign(g, c, want(c))
  // Short of food or water: diggers go to the gardens and pumps.
  if (hungry) for (const c of diggers(g)) c.room = undefined
  const low = RESOURCES.reduce((a, b) => (g.stock[a] < g.stock[b] ? a : b))
  const has = (kind: RoomKind) => g.rooms.some(r => r.kind === kind)
  const next: RoomKind = hungry ? (low === 'food' ? 'garden' : low) : g.critters.length >= beds(g) - 1 ? 'beds' : !has('infirmary') ? 'infirmary' : !has('workshop') ? 'workshop' : low === 'food' ? 'garden' : low
  const spot = free()
  if (spot) build(g, spot.floor, spot.slot, next)
  else {
    const room = g.rooms.filter(r => upgradeCost(r)).sort((a, b) => (a.kind === 'door' ? -1 : 0) - (b.kind === 'door' ? -1 : 0) || a.level - b.level)[0]
    if (room && affords(g, upgradeCost(room)) && g.stock.acorns > (upgradeCost(room)?.acorns ?? 0) + 60) upgrade(g, room)
  }
}
