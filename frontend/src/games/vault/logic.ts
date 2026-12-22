import type { Level } from '../registry'

/*
 * Snug Vault: a burrow of round little critters under a hill. Rooms make power (a hamster wheel),
 * water (a pump), berries (a garden) and hats (a knitting room); a lounge cheers everyone up; beds
 * house them and let the ones without work nap. Everyone eats and drinks a little all the time, and
 * every room but the door and the beds needs power. A room fills a batch and waits to be tapped (a
 * batch tapped gives acorns too; one left long enough is gathered by its workers, without them).
 * Dust bunnies now and then move into a room and stop it until shooed. Newcomers knock at the door
 * while there is a bed; foragers at the door bring acorns, hats and now and then a friend.
 * Nothing dies: hunger and thirst only make the critters glum, and glum critters work slowly.
 *
 * All state is plain data, kept as it is; the random numbers come from [Game.rng], kept with it.
 */

export const TALENTS = ['strong', 'handy', 'green', 'cheery', 'crafty'] as const
export type Talent = (typeof TALENTS)[number]

export const KINDS = ['door', 'power', 'water', 'garden', 'beds', 'lounge', 'knit'] as const
export type RoomKind = (typeof KINDS)[number]
/** The rooms one can build (the door is there from the start). */
export const BUILDABLE: readonly RoomKind[] = ['power', 'water', 'garden', 'beds', 'lounge', 'knit']

export const RESOURCES = ['power', 'water', 'food'] as const
export type Resource = (typeof RESOURCES)[number]

export const HATS = ['hardhat', 'propeller', 'flower', 'party', 'bobble', 'crown'] as const
export type Hat = (typeof HATS)[number]
/** Which talent a hat raises (the crown raises all). */
export const HAT_TALENT: Record<Hat, Talent | 'all'> = { hardhat: 'strong', propeller: 'handy', flower: 'green', party: 'cheery', bobble: 'crafty', crown: 'all' }

/** The talent a room's work wants. */
export const ROOM_TALENT: Partial<Record<RoomKind, Talent>> = { power: 'strong', water: 'handy', garden: 'green', lounge: 'cheery', knit: 'crafty' }
/** What a room makes. */
export const ROOM_MAKES: Partial<Record<RoomKind, Resource | 'hat' | 'acorns'>> = { power: 'power', water: 'water', garden: 'food', knit: 'hat', door: 'acorns' }

export const FLOORS = 7
export const SLOTS = 3
export const MAX_LEVEL = 3
export const CAP = 100
/** Seconds in a day of the vault. */
export const DAY = 120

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
  /** Dust bunnies in it; while any are, it stands still. */
  bunnies: number
}

export type Critter = {
  id: number
  name: number
  /** A colour of [FUR]. */
  fur: number
  talents: Record<Talent, number>
  hat?: Hat
  /** The room worked in; undefined: napping in the beds. */
  room?: number
  /** 0–100. */
  mood: number
}

export type Visitor = { name: number; fur: number; talents: Record<Talent, number>; wait: number }

export type Event =
  | { kind: 'collect'; room: number; what: Resource | 'hat' | 'acorns'; amount: number; acorns: number; hat?: Hat }
  | { kind: 'auto'; room: number }
  | { kind: 'bunnies'; room: number }
  | { kind: 'shoo'; room: number; left: number }
  | { kind: 'knock' }
  | { kind: 'arrive'; critter: number }
  | { kind: 'leave' }
  | { kind: 'find'; acorns: number; hat?: Hat; friend?: boolean }
  | { kind: 'goal'; goal: Goal; reward: number }
  | { kind: 'built'; room: number }
  | { kind: 'upgraded'; room: number }
  | { kind: 'dug'; floor: number }

export const GOALS = [
  'garden', 'collect10', 'pop6', 'lounge', 'upgrade', 'dig', 'knit', 'wearHat', 'shoo10', 'pop12', 'forage5', 'level3', 'pop20', 'allFloors', 'pop30',
] as const
export type Goal = (typeof GOALS)[number]
export const GOAL_REWARD: Record<Goal, number> = {
  garden: 40, collect10: 40, pop6: 60, lounge: 60, upgrade: 60, dig: 80, knit: 60, wearHat: 60, shoo10: 80, pop12: 120, forage5: 100, level3: 150, pop20: 200, allFloors: 250, pop30: 0,
}

export type Game = {
  v: 1
  level: Level
  rng: number
  time: number
  stock: Record<Resource, number> & { acorns: number }
  rooms: Room[]
  critters: Critter[]
  hats: Hat[]
  floors: number
  visitor?: Visitor
  nextVisitor: number
  nextBunnies: number
  nextId: number
  nextName: number
  counts: { collected: number; shooed: number; found: number; knitted: number }
  goals: Goal[]
  events: Event[]
}

/** How many names each language has under `vault.names` (a critter's name is its index, wrapped). */
export const NAMES = 48

type Tuning = { start: number; eat: number; bunnies: [number, number]; visitor: [number, number] }
const TUNING: Record<Level, Tuning> = {
  easy: { start: 220, eat: 0.018, bunnies: [150, 240], visitor: [50, 90] },
  medium: { start: 140, eat: 0.025, bunnies: [100, 170], visitor: [70, 120] },
  hard: { start: 90, eat: 0.032, bunnies: [65, 120], visitor: [90, 150] },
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

function rollTalents(game: Game): Record<Talent, number> {
  const talents = Object.fromEntries(TALENTS.map(t => [t, 1 + int(game, 3)])) as Record<Talent, number>
  talents[TALENTS[int(game, TALENTS.length)]!] = 4 + int(game, 2)
  return talents
}

function newVisitor(game: Game): Visitor {
  return { name: game.nextName++ % NAMES, fur: int(game, FUR_COUNT), talents: rollTalents(game), wait: 0 }
}

export const FUR_COUNT = 8

function addRoom(game: Game, kind: RoomKind, floor: number, slot: number): Room {
  const room: Room = { id: game.nextId++, kind, floor, slot, level: 1, progress: 0, waited: 0, bunnies: 0 }
  game.rooms.push(room)
  return room
}

function welcome(game: Game, visitor: Omit<Visitor, 'wait'>, room?: number): Critter {
  const critter: Critter = { id: game.nextId++, name: visitor.name, fur: visitor.fur, talents: visitor.talents, room, mood: 70 }
  game.critters.push(critter)
  return critter
}

export function newGame(seed: string, level: Level): Game {
  const game: Game = {
    v: 1, level, rng: hash(`${seed}|vault|${level}`), time: 0,
    stock: { power: 60, water: 60, food: 60, acorns: TUNING[level].start },
    rooms: [], critters: [], hats: [], floors: 2, nextVisitor: 25, nextBunnies: 0, nextId: 1, nextName: 0,
    counts: { collected: 0, shooed: 0, found: 0, knitted: 0 }, goals: [], events: [],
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
  const [low, high] = TUNING[level].bunnies
  game.nextBunnies = between(game, low, high) + 60
  return game
}

// ---- what things are and cost ----

export const roomAt = (game: Game, floor: number, slot: number) => game.rooms.find(room => room.floor === floor && room.slot === slot)
export const roomById = (game: Game, id: number | undefined) => game.rooms.find(room => room.id === id)
export const workers = (game: Game, room: Room) => game.critters.filter(critter => critter.room === room.id)
export const nappers = (game: Game) => game.critters.filter(critter => critter.room === undefined)

/** How many may work in [room] at once. */
export function seats(room: Room): number {
  if (room.kind === 'beds') return 0
  if (room.kind === 'door') return 2
  return room.level + 1
}

/** How many the vault has beds for. */
export const MAX_CRITTERS = 40
export const beds = (game: Game) => Math.min(MAX_CRITTERS, game.rooms.filter(room => room.kind === 'beds').reduce((sum, room) => sum + 4 + room.level * 2, 0))

export function buildCost(game: Game, kind: RoomKind): number {
  const have = game.rooms.filter(room => room.kind === kind).length
  const base: Record<RoomKind, number> = { door: 0, power: 60, water: 60, garden: 60, beds: 50, lounge: 120, knit: 150 }
  return Math.round(base[kind] * (1 + have * 0.6))
}
export const upgradeCost = (room: Room) => (room.level >= MAX_LEVEL || room.kind === 'door' ? undefined : room.level * 120 + (room.kind === 'knit' || room.kind === 'lounge' ? 80 : 0))
export const digCost = (game: Game) => (game.floors >= FLOORS ? undefined : 80 + game.floors * 70)

/** Power a room uses each second while it has any work going on. */
const drawOf = (room: Room) => (room.kind === 'door' || room.kind === 'beds' || room.kind === 'power' ? 0 : 0.006 * room.level)

/** Seconds for [room]'s batch with its workers as they are now; undefined while nobody works there. */
export function batchTime(game: Game, room: Room): number | undefined {
  const talent = ROOM_TALENT[room.kind]
  const crew = workers(game, room)
  if (!crew.length || room.kind === 'beds') return undefined
  let force = 0
  for (const critter of crew) {
    const skill = talent ? talentOf(critter, talent) : (talentOf(critter, 'strong') + talentOf(critter, 'green')) / 2
    force += (0.5 + skill * 0.25) * (0.55 + critter.mood / 110)
  }
  const base = room.kind === 'knit' ? 140 : room.kind === 'door' ? 60 : room.kind === 'lounge' ? 30 : 120
  const powered = room.kind === 'power' || room.kind === 'door' || game.stock.power > 0 ? 1 : 0.35
  return base / (force * powered)
}

/** What a batch of [room] gives. */
export function batchSize(room: Room): number {
  if (room.kind === 'knit') return 1
  return 4 + room.level * 2
}

export function talentOf(critter: Critter, talent: Talent): number {
  const hat = critter.hat ? HAT_TALENT[critter.hat] : undefined
  return critter.talents[talent] + (hat === talent ? 2 : hat === 'all' ? 1 : 0)
}

/** The talent a critter is best at. */
export const bestTalent = (critter: Critter): Talent => TALENTS.reduce((best, t) => (talentOf(critter, t) > talentOf(critter, best) ? t : best), TALENTS[0])

// ---- what the player does ----

export function build(game: Game, floor: number, slot: number, kind: RoomKind): boolean {
  if (kind === 'door' || floor >= game.floors || roomAt(game, floor, slot)) return false
  const cost = buildCost(game, kind)
  if (game.stock.acorns < cost) return false
  game.stock.acorns -= cost
  const room = addRoom(game, kind, floor, slot)
  game.events.push({ kind: 'built', room: room.id })
  checkGoals(game)
  return true
}

export function upgrade(game: Game, room: Room): boolean {
  const cost = upgradeCost(room)
  if (cost === undefined || game.stock.acorns < cost) return false
  game.stock.acorns -= cost
  room.level++
  game.events.push({ kind: 'upgraded', room: room.id })
  checkGoals(game)
  return true
}

export function dig(game: Game): boolean {
  const cost = digCost(game)
  if (cost === undefined || game.stock.acorns < cost) return false
  game.stock.acorns -= cost
  game.floors++
  game.events.push({ kind: 'dug', floor: game.floors - 1 })
  checkGoals(game)
  return true
}

/** Sends [critter] to work in [room] (undefined: to nap); false if there is no seat left. */
export function assign(game: Game, critter: Critter, room: Room | undefined): boolean {
  if (room && room.kind === 'beds') room = undefined
  if (room?.id === critter.room) return true
  if (room && workers(game, room).length >= seats(room)) return false
  critter.room = room?.id
  return true
}

/** Taps [room]: gathers its batch if ready; shoos a dust bunny if it has any. */
export function tapRoom(game: Game, room: Room): boolean {
  if (room.bunnies > 0) {
    room.bunnies--
    game.counts.shooed++
    game.events.push({ kind: 'shoo', room: room.id, left: room.bunnies })
    checkGoals(game)
    return true
  }
  if (room.progress < 1) return false
  gather(game, room, true)
  return true
}

function gather(game: Game, room: Room, tapped: boolean) {
  room.progress = 0
  room.waited = 0
  const makes = ROOM_MAKES[room.kind]
  if (!makes) return
  const acorns = tapped ? room.level + 1 : 0
  game.stock.acorns += acorns
  if (makes === 'hat') {
    const hat = HATS[rand(game) < 0.08 ? 5 : int(game, 5)]!
    game.hats.push(hat)
    game.counts.knitted++
    game.events.push({ kind: 'collect', room: room.id, what: 'hat', amount: 1, acorns, hat })
  } else if (makes === 'acorns') {
    forage(game, room)
  } else {
    const amount = batchSize(room)
    game.stock[makes] = Math.min(CAP, game.stock[makes] + amount)
    game.events.push({ kind: 'collect', room: room.id, what: makes, amount, acorns })
  }
  if (tapped) game.counts.collected++
  checkGoals(game)
}

function forage(game: Game, room: Room) {
  const crew = workers(game, room).length
  const acorns = Math.round(between(game, 6, 14) * crew)
  game.stock.acorns += acorns
  const hat = rand(game) < 0.15 ? HATS[int(game, 5)]! : undefined
  if (hat) game.hats.push(hat)
  const friend = !game.visitor && rand(game) < 0.08 && game.critters.length < beds(game)
  if (friend) game.visitor = { ...newVisitor(game), wait: 0 }
  game.counts.found++
  game.events.push({ kind: 'find', acorns, hat, friend })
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

// ---- time going by ----

export function step(game: Game, dt: number) {
  const tuning = TUNING[game.level]
  game.time += dt
  const count = game.critters.length
  // Eating, drinking, and the rooms' power.
  game.stock.food = Math.max(0, game.stock.food - tuning.eat * count * dt)
  game.stock.water = Math.max(0, game.stock.water - tuning.eat * count * dt)
  let draw = 0
  for (const room of game.rooms) if (workers(game, room).length) draw += drawOf(room)
  game.stock.power = Math.max(0, game.stock.power - draw * dt)

  const cheer = game.rooms.filter(room => room.kind === 'lounge' && room.bunnies === 0).reduce((sum, room) => sum + workers(game, room).reduce((s, c) => s + talentOf(c, 'cheery'), 0) * room.level, 0)
  const infested = game.rooms.filter(room => room.bunnies > 0).length
  for (const critter of game.critters) {
    const room = roomById(game, critter.room)
    let change = 0
    if (game.stock.food <= 0) change -= 0.5
    if (game.stock.water <= 0) change -= 0.5
    if (game.stock.power <= 0) change -= 0.15
    change -= infested * 0.08
    change += cheer * 0.015
    if (!room) change += 0.25
    else {
      const talent = ROOM_TALENT[room.kind]
      if (talent) change += (talentOf(critter, talent) - 3) * 0.06
      else change -= 0.02
    }
    // Without hunger, thirst or bunnies, everyone drifts back towards content.
    if (change >= 0 && critter.mood < 50) change += 0.1
    critter.mood = Math.max(0, Math.min(100, critter.mood + change * dt))
  }

  // Work.
  for (const room of game.rooms) {
    if (room.bunnies > 0) {
      // The workers shoo them slowly by themselves.
      const crew = workers(game, room)
      if (crew.length && rand(game) < dt * 0.04 * crew.reduce((s, c) => s + talentOf(c, 'strong'), 0)) {
        room.bunnies--
        game.events.push({ kind: 'shoo', room: room.id, left: room.bunnies })
      }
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
    if (room.kind === 'lounge') {
      // A lounge has no batch: its cheer works all the time (above).
      continue
    }
    room.progress = Math.min(1, room.progress + dt / time)
  }

  // Dust bunnies.
  game.nextBunnies -= dt
  if (game.nextBunnies <= 0) {
    const [low, high] = tuning.bunnies
    game.nextBunnies = between(game, low, high)
    const open = game.rooms.filter(room => room.kind !== 'door' && room.bunnies === 0)
    if (open.length && count >= 5) {
      const room = open[int(game, open.length)]!
      room.bunnies = 3 + int(game, 3) + Math.min(4, Math.floor(count / 8))
      game.events.push({ kind: 'bunnies', room: room.id })
    }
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
    const mood = averageMood(game)
    if (game.nextVisitor <= 0) {
      const [low, high] = tuning.visitor
      game.nextVisitor = between(game, low, high) * (mood < 40 ? 2 : 1)
      if (game.critters.length < beds(game) && mood >= 25) {
        game.visitor = newVisitor(game)
        game.events.push({ kind: 'knock' })
      }
    }
  }
}

export const averageMood = (game: Game) => (game.critters.length ? game.critters.reduce((sum, c) => sum + c.mood, 0) / game.critters.length : 0)
export const day = (game: Game) => 1 + Math.floor(game.time / DAY)

// ---- goals ----

function reached(game: Game, goal: Goal): boolean {
  const pop = game.critters.length
  switch (goal) {
    case 'garden': return game.rooms.filter(room => room.kind === 'garden').length >= 2
    case 'collect10': return game.counts.collected >= 10
    case 'pop6': return pop >= 6
    case 'lounge': return game.rooms.some(room => room.kind === 'lounge')
    case 'upgrade': return game.rooms.some(room => room.level >= 2)
    case 'dig': return game.floors >= 3
    case 'knit': return game.counts.knitted >= 1
    case 'wearHat': return game.critters.some(critter => critter.hat)
    case 'shoo10': return game.counts.shooed >= 10
    case 'pop12': return pop >= 12
    case 'forage5': return game.counts.found >= 5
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
 * A plain player for the tests: taps what is ready, shoos bunnies, lets everyone in, puts napping
 * critters to work where they are best, builds beds and the room most needed, digs on.
 */
export function botTurn(game: Game) {
  for (const room of game.rooms) while (room.bunnies > 0) tapRoom(game, room)
  for (const room of game.rooms) if (room.progress >= 1) tapRoom(game, room)
  if (game.visitor) letIn(game)
  for (const hat of [...game.hats]) {
    const bare = game.critters.find(critter => !critter.hat)
    if (bare) wearHat(game, bare, hat)
  }
  for (const critter of nappers(game)) {
    const talent = bestTalent(critter)
    const room = game.rooms.find(r => (ROOM_TALENT[r.kind] === talent || r.kind === 'door') && workers(game, r).length < seats(r) && r.kind !== 'lounge')
      ?? game.rooms.find(r => ROOM_TALENT[r.kind] && workers(game, r).length < seats(r))
    if (room) assign(game, critter, room)
  }
  const free = () => {
    for (let floor = 0; floor < game.floors; floor++) for (let slot = 0; slot < SLOTS; slot++) if (!roomAt(game, floor, slot)) return { floor, slot }
    return undefined
  }
  const low = RESOURCES.reduce((a, b) => (game.stock[a] < game.stock[b] ? a : b))
  const want: RoomKind = game.critters.length >= beds(game) - 1 ? 'beds' : nappers(game).length ? (low === 'food' ? 'garden' : low) : !game.rooms.some(r => r.kind === 'lounge') ? 'lounge' : !game.rooms.some(r => r.kind === 'knit') ? 'knit' : low === 'food' ? 'garden' : low
  const spot = free()
  if (spot) {
    if (game.stock.acorns >= buildCost(game, want)) build(game, spot.floor, spot.slot, want)
  } else if (!dig(game)) {
    const room = game.rooms.filter(r => upgradeCost(r) !== undefined).sort((a, b) => a.level - b.level)[0]
    if (room && game.stock.acorns > (upgradeCost(room) ?? 0) + 60) upgrade(game, room)
  }
}
