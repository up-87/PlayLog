import { Random } from '../random'
import type { Level } from '../registry'
import {
  type Gun,
  HILL, SIZE, WATER, groundAt, onRoad,
  BLOCK, BLOCKS, PITCH, ROAD, SIDEWALK, LANE, STEP, HIGHWAY_LANES_AT, blockAt, blockIndex, blockRect, clearLine, TRAIN_LENGTH, collide, collideAt, deckLevel, exits, hasRoad, lanePoint, makeWorld, nearestNode, node, sidewalkPoint, turfAt, walkable,
  type Building, type Rect, type Turf, type Vec, type World,
} from './world'

/** Getaway City's rules and its whole state, without drawing: the component steps it and draws it. */

export type CarKind = 'compact' | 'sedan' | 'sports' | 'van' | 'police' | 'gold' | 'fire' | 'tank' | 'plane' | 'boat' | 'heli' | 'barrier'
export const CARS: Record<CarKind, { length: number; width: number; max: number; accel: number; grip: number; turn: number; hp: number; mass?: number; armor?: number }> = {
  compact: { length: 3.8, width: 1.8, max: 25, accel: 13, grip: 7, turn: 2.6, hp: 230 },
  sedan: { length: 4.4, width: 2, max: 28, accel: 13, grip: 7, turn: 2.4, hp: 270 },
  sports: { length: 4.4, width: 1.9, max: 36, accel: 20, grip: 8, turn: 2.6, hp: 240 },
  van: { length: 5.2, width: 2.2, max: 22, accel: 9, grip: 6, turn: 2, hp: 400 },
  police: { length: 4.6, width: 2, max: 34, accel: 19, grip: 8, turn: 2.6, hp: 360 },
  gold: { length: 4.4, width: 1.9, max: 38, accel: 21, grip: 8.5, turn: 2.7, hp: 320 },
  fire: { length: 7.6, width: 2.5, max: 25, accel: 9, grip: 6.5, turn: 1.9, hp: 800, mass: 3 },
  tank: { length: 6.6, width: 3.3, max: 13, accel: 7, grip: 14, turn: 1.5, hp: 2400, mass: 10, armor: 0.1 },
  plane: { length: 9, width: 2, max: 55, accel: 14, grip: 4, turn: 1.4, hp: 300, mass: 1.5 },
  boat: { length: 6, width: 2.4, max: 26, accel: 10, grip: 2.2, turn: 1.9, hp: 300, mass: 1.5 },
  heli: { length: 9, width: 2.6, max: 26, accel: 12, grip: 3, turn: 1.6, hp: 520, mass: 2 },
  barrier: { length: 3.4, width: 0.7, max: 0, accel: 0, grip: 20, turn: 0, hp: 40, mass: 0.35 },
}
const CIVIL_COLORS = ['#d94141', '#3b6fd9', '#e8e8e8', '#2a2a2a', '#e0b23a', '#3aa36b', '#8a8f99', '#c2622d', '#6a4ac2', '#2bb3c2']

export type Driver = 'none' | 'player' | 'civ' | 'cop' | 'gang'
export type Car = {
  id: number
  kind: CarKind
  color: string
  x: number
  z: number
  a: number
  vx: number
  vz: number
  hp: number
  driver: Driver
  /** Where it drives along the roads: from a crossing to the next, and the one after. */
  route?: { from: [number, number]; to: [number, number]; next: [number, number] }
  /** A police car's chase, or just driving around. */
  chase: boolean
  /** Seconds burning before it blows, negative when not on fire. */
  burning: number
  wreck: boolean
  /** Kept whatever the distance: the car a job is about. */
  mission: boolean
  /** How long it has wanted to move and could not. */
  stuck: number
  /** The cruising speed of its driver. */
  pace: number
  /** A plane's height above the ground. */
  alt?: number
  /** The height of the deck it is on, 0 on the ground. */
  lv: number
  /** One of the world's vehicles out of the ordinary: its place in world.vehicles. */
  spot?: number
  /** Seconds until a tank's gun or a fire engine's hose is ready again. */
  cool?: number
  /**
   * On highway [road] (link −1) or a way on or off it (that link): the point it is nearest, which way
   * it goes along the highway and in which lane, and the last way off it thought about taking.
   */
  /** Where a police driver last made out the player to be, and when it next looks again. */
  aim?: Vec & { t: number }
  track?: { road: number; link: number; at: number; dir: 1 | -1; lane: 0 | 1; seen?: number }
  /** Where a driver is going, a crossing: to work, home, out. */
  goal?: [number, number]
}

/** Whether a vehicle has a gun or a hose of its own, fired with the fire button. */
export const ARMED = (kind: CarKind) => kind === 'tank' || kind === 'fire'

export type Role = 'civ' | 'cop' | 'gang' | 'player'
export type Errand = 'work' | 'home' | 'shop' | 'bar' | 'jog'
/** A building on fire: which one, how much fire is left, and the seconds left to put it out. */
export type Blaze = { building: Building; x: number; z: number; hp: number; full: number; timer: number }
export type Person = {
  id: number
  role: Role
  /** The gang of a gang member. */
  gang: 0 | 1 | -1
  x: number
  z: number
  a: number
  vx: number
  vz: number
  hp: number
  /** Seconds since knocked out, negative while up. */
  down: number
  shirt: string
  skin: string
  /** Where a walker heads: a corner of a block's sidewalk. */
  walk?: { i: number; j: number; corner: number; dir: 1 | -1; cross?: { di: number; dj: number; corner: number } }
  /** Where they are off to, block (i, j): to work, home, the shops, a bar; or out for a run. At the block, its door. */
  errand?: { kind: Errand; i: number; j: number; door?: Vec; corners: number }
  /** Seconds left running away. */
  flee: number
  fleeFrom?: Vec
  /** Seconds until it may shoot again. */
  cool: number
  /** A cop's car, to go back to. */
  car: number
  /** For the legs' swing. */
  stride: number
  /** A gang member out for the player whatever the gang thinks (shot at, or a job's target). */
  angry: boolean
  /** Where a gang member hangs about. */
  home?: Vec
  /** The job whose target it is. */
  mission: boolean
  /** Off the street (a cop back in a car): cleared at the next count. */
  gone: boolean
  /** Height off the ground in a jump, and how fast it rises. */
  y: number
  vy: number
  /** The height of the deck they stand on, 0 on the ground. */
  lv: number
}

export type Bullet = { x: number; z: number; dx: number; dz: number; life: number; from: Role; dmg: number; kind?: 'shell' | 'water'; lv?: number }
export type Pickup = { x: number; z: number; cash: number; t: number; weapon?: Gun; ammo?: number }

/** What the player fights with: fists always, guns once found, given or bought. */
export type Weapon = 'fists' | Gun
export const WEAPONS: Record<Weapon, { cool: number; dmg: number; pellets: number; spread: number; ammo: number; price: number }> = {
  fists: { cool: 0.42, dmg: 12, pellets: 0, spread: 0, ammo: 0, price: 0 },
  pistol: { cool: 0.32, dmg: 25, pellets: 1, spread: 0, ammo: 24, price: 150 },
  smg: { cool: 0.09, dmg: 12, pellets: 1, spread: 0.06, ammo: 90, price: 450 },
  shotgun: { cool: 0.85, dmg: 11, pellets: 6, spread: 0.22, ammo: 16, price: 300 },
}
export const GUNS: readonly Gun[] = ['pistol', 'smg', 'shotgun']
/** Seconds until a gun taken from where it lay is back. */
const STASH_BACK = 90
export type Fx = { x: number; z: number; y: number; t: number; life: number; kind: 'boom' | 'smoke' | 'fire' | 'flash' | 'spark' | 'splash' }

export type MissionKind = 'boost' | 'courier' | 'hit' | 'heat' | 'race' | 'heist' | 'kidnap' | 'ship'
/** Who says a line: one of the three, the player, a cop, a passer-by, or the one kidnapped. */
export type Speaker = Giver | 'you' | 'cop' | 'civ' | 'mark' | 'walker' | 'radio'
export type Giver = 0 | 1 | 2
export type Mission = {
  kind: MissionKind
  giver: Giver
  reward: number
  stage: number
  /** Seconds left, negative when it has no clock (yet). */
  timer: number
  target?: Vec
  points: Vec[]
  car: number
  /** The gang a hit is on. */
  rival: 0 | 1
  /** Seconds spent so far on what takes a while: robbing, loading, waiting for a ransom. */
  hold: number
  /** Seconds until the next thing someone says. */
  chat: number
}

export type CityEvent =
  | { kind: 'start' | 'done' | 'fail'; giver: Giver; mission: MissionKind; reward: number }
  | { kind: 'ko' | 'arrested' | 'spray' | 'won' | 'lost' | 'checkpoint' }
  | { kind: 'cash'; amount: number }
  /** Something someone says, or the game: a line's key in games.city.quips. */
  | { kind: 'quip'; key: string; who?: Speaker }
  | { kind: 'weapon'; weapon: Gun; ammo: number; from: 'found' | 'bought' | Giver }

export const RULES: Record<Level, {
  goal: number; lives: number; aim: number; hurt: number; cool: number; time: number; copSpeed: number
  copCars: readonly number[]; traffic: number; walkers: number
}> = {
  easy: { goal: 5, lives: 4, aim: 0.18, hurt: 0.6, cool: 6, time: 1.45, copSpeed: 5.6, copCars: [1, 1, 2, 2, 3, 4], traffic: 22, walkers: 30 },
  medium: { goal: 7, lives: 3, aim: 0.1, hurt: 1, cool: 9, time: 1.2, copSpeed: 6.2, copCars: [1, 1, 2, 3, 4, 5], traffic: 24, walkers: 32 },
  hard: { goal: 9, lives: 2, aim: 0.06, hurt: 1.3, cool: 12, time: 1.05, copSpeed: 6.7, copCars: [2, 2, 3, 4, 5, 7], traffic: 26, walkers: 34 },
}
/** Heat needed for each star. */
export const STARS = [1, 3, 6, 10, 15] as const
const HEAT_MAX = 18
export const PLAYER_HP = 100
const PLAYER_SPEED = 7
const SPRINT = 1.65
const BACKWARDS = 3.2
/** Turning on foot, radians a second. */
const TURN = 3.8
export const BREATH = 100
const JUMP = 6.8
const GRAVITY = 22
const SEE = 45
const ENTER = 3.4
const MARKER = 3.5

export type Controls = {
  /** On foot: which way to walk, x east and z south, each −1 to 1. */
  moveX: number
  moveZ: number
  /** Driving with keys: gas (1) or brake and reverse (−1), and steering (1 is to the right). */
  throttle: number
  steer: number
  /** Driving with a finger: the way to go and how hard; then gas and steering follow from it. */
  heading?: { x: number; z: number }
  fire: boolean
  /** On foot: run faster while there is breath for it. */
  sprint: boolean
  /** On foot: jump, when on the ground. */
  jump: boolean
  handbrake: boolean
  /** Into the nearest car, or out of this one: true for one step. */
  enter: boolean
  /** To the next weapon the player has: true for one step. */
  swap?: boolean
}
export const NO_CONTROLS: Controls = { moveX: 0, moveZ: 0, throttle: 0, steer: 0, fire: false, sprint: false, jump: false, handbrake: false, enter: false }

export type City = {
  world: World
  level: Level
  rules: (typeof RULES)[Level]
  random: Random
  time: number
  cars: Car[]
  people: Person[]
  bullets: Bullet[]
  pickups: Pickup[]
  fx: Fx[]
  player: Person
  /** The car the player drives, else −1. */
  car: number
  cash: number
  /** Breath for sprinting. */
  breath: number
  lives: number
  heat: number
  /** Seconds since a cop last saw the player. */
  unseen: number
  /** Seconds since the player was last hurt. */
  calm: number
  /** How each gang feels about the player: below zero it shoots on sight. */
  respect: [number, number]
  mission: Mission | null
  /** What each of the three has to do next. */
  offers: [MissionKind, MissionKind, MissionKind]
  done: number
  /** Knocked out or arrested: seconds until back on the street. */
  out: { kind: 'ko' | 'arrested'; t: number } | null
  over: null | 'WON' | 'LOST'
  /** Seconds a cop has had hold of the player. */
  arrest: number
  nextId: number
  /** Seconds until the spray shop paints again. */
  sprayCool: number
  /** Seconds until the next police car comes. */
  copClock: number
  events: CityEvent[]
  /** The weapon in hand, and the rounds left for each gun (fists need none). */
  weapon: Weapon
  ammo: Record<Gun, number>
  /** For each stash, seconds until its gun is back; 0 while it lies there. */
  stashes: number[]
  /** Standing in the gun shop. */
  shop: boolean
  /** Coming down on a parachute. */
  chute: boolean
  /** Seconds before a passer-by says anything again. */
  chatter: number
  /** Where the police last saw the player: where they look while they cannot see them. */
  lastSeen: Vec
  /** Seconds before the next roadblock, the helicopter or the army may come. */
  blockClock: number
  /** A fire to put out, called in while the player drives the fire engine; and how many in a row so far. */
  blaze: Blaze | null
  fireCall: number
  fireChain: number
  /** How far along the railway the train's front is, in metres. */
  train: Train
  /** Seconds until a job won last ends the game. */
  ending: number
}

export const starsOf = (heat: number) => STARS.filter(t => heat >= t).length

/** Seconds a whole day takes, and the hour a game starts at. */
export const DAY = 720
export const DAWN = 7
/** The hour of the day, 0 to 24. */
export const hourOf = (city: { time: number }) => (DAWN + (city.time / DAY) * 24) % 24

/** How long the traffic lights at a crossing stay green each way, and amber. */
const GREEN = 8
const AMBER = 2
/**
 * The light at crossing (i, j) for traffic along x ([along] true) or z: 0 green, 1 amber, 2 red;
 * −1 where there are none (a crossing of fewer than three roads).
 */
export function signal(world: World, time: number, i: number, j: number, along: boolean): number {
  if (exits(world, i, j).length < 3) return -1
  const cycle = 2 * (GREEN + AMBER)
  // Each crossing a little later than the one before, down the main roads.
  const t = (((time + (i + j) * 2.5) % cycle) + cycle) % cycle
  const phase = along ? t : (t + GREEN + AMBER) % cycle
  return phase < GREEN ? 0 : phase < GREEN + AMBER ? 1 : 2
}

export function newCity(seed: string, level: Level): City {
  const world = makeWorld(seed)
  const random = new Random(seed, `city|${level}`)
  const rules = RULES[level]
  const start = sidewalkPoint(world, random, world.hospital, 0, 30, 2)
  const city: City = {
    world, level, rules, random, time: 0, cars: [], people: [], bullets: [], pickups: [], fx: [],
    player: person(0, 'player', start, '#ffd60a', '#d9a066'),
    car: -1, cash: 100, breath: BREATH, lives: rules.lives, heat: 0, unseen: 0, calm: 0, respect: [0, 0], mission: null,
    offers: ['courier', 'boost', 'race'], done: 0, out: null, over: null, arrest: 0, nextId: 1, sprayCool: 0, copClock: 0, events: [], ending: -1,
    weapon: 'fists', ammo: { pistol: 0, smg: 0, shotgun: 0 }, stashes: world.stashes.map(() => 0), shop: false, chute: false, chatter: 6, lastSeen: { x: start.x, z: start.z }, blockClock: 12, blaze: null, fireCall: 3, fireChain: 0, train: newTrain(world),
  }
  city.offers = [nextOffer(city, 0), nextOffer(city, 1), nextOffer(city, 2)]
  // A car right by the start, so the first job is not a long walk.
  const lane = lanePoint(world, random, start, 6, 30)
  addCar(city, 'sedan', lane.x, lane.z, lane.a, 'none', random.pick(CIVIL_COLORS))
  for (let k = 0; k < 40; k++) populate(city)
  return city
}

function person(id: number, role: Role, at: Vec, shirt: string, skin: string): Person {
  return { id, role, gang: -1, x: at.x, z: at.z, a: 0, vx: 0, vz: 0, hp: role === 'player' ? PLAYER_HP : role === 'civ' ? 20 : 45, down: -1, shirt, skin, flee: 0, cool: 0.5, car: -1, stride: 0, angry: false, mission: false, gone: false, y: 0, vy: 0, lv: 0 }
}

function addCar(city: City, kind: CarKind, x: number, z: number, a: number, driver: Driver, color: string): Car {
  const car: Car = { id: city.nextId++, kind, color, x, z, a, vx: 0, vz: 0, hp: CARS[kind].hp, driver, chase: false, burning: -1, wreck: false, mission: false, stuck: 0, pace: 10 + city.random.next() * 4, lv: deckLevel(city.world, x, z, 0) }
  city.cars.push(car)
  return car
}

function addPerson(city: City, role: Role, at: Vec, gang: 0 | 1 | -1 = -1): Person {
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac']
  const shirt = role === 'cop' ? '#1f3c88' : gang === 0 ? '#e8743b' : gang === 1 ? '#9b5cf0' : city.random.pick(['#d9d9d9', '#4a90d9', '#d94a4a', '#4ad97a', '#d9b84a', '#7a4ad9', '#333333', '#e07ab0'])
  const p = person(city.nextId++, role, at, shirt, city.random.pick(skins))
  p.gang = gang
  city.people.push(p)
  return p
}

export const playerCar = (city: City): Car | undefined => (city.car < 0 ? undefined : city.cars.find(car => car.id === city.car))
/** Where the player is: on foot, or in their car. */
export function playerAt(city: City): Vec {
  const car = playerCar(city)
  return car ? { x: car.x, z: car.z } : { x: city.player.x, z: city.player.z }
}
const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** The turn from angle a to b, −π to π. */
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const speedOf = (car: Car) => Math.hypot(car.vx, car.vz)

/** Raises the heat by [amount]: the stars follow. */
function crime(city: City, amount: number) {
  const before = starsOf(city.heat)
  city.heat = Math.min(HEAT_MAX, city.heat + amount)
  if (before === 0 && starsOf(city.heat) > 0) say(city, 'cop', 'cop')
  city.unseen = 0
  city.lastSeen = playerAt(city)
  // The police near enough come for the player.
  if (starsOf(city.heat) > 0) {
    const at = playerAt(city)
    for (const car of city.cars) if (car.driver === 'cop' && distance(car, at) < 90) car.chase = true
  }
}
/** Whether a cop is near enough to [at] to see what happens there. */
function copNear(city: City, at: Vec, range = 40) {
  return city.people.some(p => p.role === 'cop' && p.down < 0 && distance(p, at) < range) || city.cars.some(car => car.driver === 'cop' && distance(car, at) < range)
}

// ── Jobs ────────────────────────────────────────────────────────────────────

function nextOffer(city: City, giver: Giver): MissionKind {
  const sea = !!city.world.anchorage && city.world.vehicles.some(v => v.kind === 'boat')
  const kinds: MissionKind[] = giver === 2 ? ['courier', 'boost', 'heat', 'race', 'hit', 'heist', 'heist', 'kidnap']
    : giver === 0 ? ['boost', 'courier', 'hit', 'race', 'kidnap', 'kidnap']
    : ['boost', 'courier', 'hit', 'race', ...(sea ? ['ship', 'ship'] as const : ['kidnap'] as const)]
  const last = city.offers?.[giver]
  return city.random.pick(kinds.filter(kind => kind !== last))
}

export const GIVER_REWARD: Record<MissionKind, [number, number]> = { boost: [400, 700], courier: [250, 500], hit: [500, 900], heat: [350, 600], race: [300, 600], heist: [1400, 2200], kidnap: [800, 1300], ship: [1000, 1600] }
const HEIST_ROB = 7
const SHIP_LOAD = 6
const RANSOM_WAIT = 12
/** Says a line: [key] in games.city.quips, by [who]. */
const say = (city: City, key: string, who?: Speaker) => city.events.push({ kind: 'quip', key, who })
const armed = (city: City) => GUNS.some(gun => city.ammo[gun] > 0)

function startMission(city: City, giver: Giver) {
  const kind = city.offers[giver]
  const [lo, hi] = GIVER_REWARD[kind]
  const reward = Math.round((lo + city.random.next() * (hi - lo)) * (giver === 2 ? 1.2 : 1) / 10) * 10
  const at = playerAt(city)
  const mission: Mission = { kind, giver, reward, stage: 0, timer: -1, points: [], car: -1, hold: 0, chat: 8, rival: giver === 2 ? (city.random.int(2) as 0 | 1) : ((1 - giver) as 0 | 1) }
  const { random, world, rules } = city
  if (kind === 'boost') {
    const lane = lanePoint(world, random, at, 110, 220)
    const car = addCar(city, 'gold', lane.x, lane.z, lane.a, 'none', '#d4af37')
    car.mission = true
    mission.car = car.id
    mission.target = { x: car.x, z: car.z }
  } else if (kind === 'courier') {
    mission.target = sidewalkPoint(world, random, at, 70, 150)
  } else if (kind === 'hit') {
    const spot = sidewalkPoint(world, random, at, 110, 240, mission.rival)
    const crew = city.level === 'easy' ? 3 : city.level === 'medium' ? 4 : 5
    for (let k = 0; k < crew; k++) {
      const member = addPerson(city, 'gang', { x: spot.x + (random.next() - 0.5) * 5, z: spot.z + (random.next() - 0.5) * 5 }, mission.rival)
      member.mission = true
      member.angry = true
      member.home = { x: member.x, z: member.z }
      fixPerson(city, member)
    }
    mission.target = spot
  } else if (kind === 'heat') {
    city.heat = Math.max(city.heat, STARS[2])
    city.unseen = 0
    mission.timer = 80 * rules.time
  } else if (kind === 'heist') {
    // A getaway car first, left round the corner from the bank.
    const lane = lanePoint(world, random, world.bank, 25, 50)
    mission.points = [{ x: lane.x - Math.sin(lane.a) * 2, z: lane.z + Math.cos(lane.a) * 2 }]
    mission.target = mission.points[0]
  } else if (kind === 'kidnap') {
    const spot = sidewalkPoint(world, random, at, 90, 190)
    const mark = addPerson(city, 'civ', spot)
    mark.shirt = '#f4f4f4'
    mark.mission = true
    mark.home = { x: spot.x, z: spot.z }
    mission.car = -1
    mission.points = [spot]
    mission.target = spot
  } else if (kind === 'ship') {
    mission.target = nearestBoat(city)
  } else {
    mission.stage = playerCar(city) ? 1 : 0
    if (mission.stage) planRace(city, mission)
  }
  city.mission = mission
  city.events.push({ kind: 'start', giver, mission: kind, reward })
  say(city, `brief_${kind}`, giver)
  // Sent out empty-handed? They give you something to work with.
  if (GUNS.every(gun => city.ammo[gun] <= 0)) giveGun(city, 'pistol', WEAPONS.pistol.ammo, giver)
  if (kind === 'hit' && city.ammo.smg <= 0) giveGun(city, 'smg', 60, giver)
}

/** Where the nearest boat is, or its place by the piers. */
function nearestBoat(city: City): Vec {
  const at = playerAt(city)
  const boats = [...city.cars.filter(car => car.kind === 'boat' && !car.wreck), ...city.world.vehicles.filter(v => v.kind === 'boat')]
  return boats.reduce<Vec>((best, b) => (distance(b, at) < distance(best, at) ? { x: b.x, z: b.z } : best), { x: boats[0]?.x ?? at.x, z: boats[0]?.z ?? at.z })
}

/** A race's gates: crossings one after another from the nearest, never straight back. */
function planRace(city: City, mission: Mission) {
  const at = playerAt(city)
  let [i, j] = nearestNode(city.world, at.x, at.z)
  let back: [number, number] = [0, 0]
  const gates = city.level === 'easy' ? 6 : city.level === 'medium' ? 7 : 8
  let length = 0
  let previous = node(i, j)
  for (let k = 0; k < gates; k++) {
    const ways = exits(city.world, i, j)
    const choices = ways.filter(([di, dj]) => !(di === back[0] && dj === back[1]))
    // Two blocks at a time in one direction where it can, so a race is more than a run round one block.
    const [di, dj] = city.random.pick(choices.length ? choices : ways)
    const reach = hasRoad(city.world, i + di, j + dj, di, dj) ? 2 : 1
    i += di * reach
    j += dj * reach
    back = [-di, -dj]
    const gate = node(i, j)
    length += distance(previous, gate)
    previous = gate
    mission.points.push(gate)
  }
  mission.target = mission.points[0]
  mission.timer = (length / 15 + 6) * city.rules.time
}

function finishMission(city: City, won: boolean) {
  const mission = city.mission
  if (!mission) return
  city.mission = null
  for (const car of city.cars) if (car.id === mission.car) car.mission = false
  if (won) {
    city.cash += mission.reward
    city.done++
    if (mission.giver !== 2) {
      city.respect[mission.giver]++
      city.respect[mission.giver === 0 ? 1 : 0]--
    }
    if (mission.kind === 'hit' && mission.giver === 2) city.respect[mission.rival]--
    city.events.push({ kind: 'done', giver: mission.giver, mission: mission.kind, reward: mission.reward })
    say(city, 'done', mission.giver)
    if (city.done >= city.rules.goal) city.ending = 2.5
  } else {
    city.events.push({ kind: 'fail', giver: mission.giver, mission: mission.kind, reward: mission.reward })
    say(city, 'fail', mission.giver)
  }
  for (const p of city.people) if (p.mission) p.mission = false
  city.offers[mission.giver] = nextOffer(city, mission.giver)
}

function updateMission(city: City, dt: number) {
  const mission = city.mission
  if (!mission) {
    if (city.out || city.ending >= 0) return
    const at = playerAt(city)
    const giver = city.world.givers.findIndex(spot => distance(spot, at) < MARKER + (city.car >= 0 ? 1.5 : 0))
    if (giver >= 0) startMission(city, giver as Giver)
    return
  }
  const at = playerAt(city)
  const car = playerCar(city)
  if (mission.timer >= 0) {
    mission.timer -= dt
    if (mission.timer <= 0) return finishMission(city, false)
  }
  if (mission.kind === 'boost') {
    const prize = city.cars.find(c => c.id === mission.car)
    if (!prize || prize.hp <= 0 || prize.wreck) return finishMission(city, false)
    if (mission.stage === 0) {
      mission.target = { x: prize.x, z: prize.z }
      if (car?.id === prize.id) {
        mission.stage = 1
        mission.target = city.world.garages[mission.giver]
        // Its alarm goes off.
        crime(city, STARS[0])
      }
    } else if (car?.id === prize.id && distance(prize, mission.target!) < 6 && speedOf(prize) < 7) {
      prize.mission = false
      finishMission(city, true)
    }
  } else if (mission.kind === 'courier') {
    if (distance(at, mission.target!) < MARKER + (car ? 2 : 0)) {
      if (mission.stage === 0) {
        mission.stage = 1
        const drop = sidewalkPoint(city.world, city.random, at, 140, 260)
        mission.timer = (distance(at, drop) / 13 + 14) * city.rules.time
        mission.target = drop
      } else {
        finishMission(city, true)
      }
    }
  } else if (mission.kind === 'hit') {
    const left = city.people.filter(p => p.mission && p.down < 0)
    if (!left.length) return finishMission(city, true)
    mission.target = { x: left.reduce((s, p) => s + p.x, 0) / left.length, z: left.reduce((s, p) => s + p.z, 0) / left.length }
  } else if (mission.kind === 'heat') {
    if (starsOf(city.heat) === 0) finishMission(city, true)
  } else if (mission.kind === 'heist') {
    heist(city, mission, dt)
  } else if (mission.kind === 'kidnap') {
    kidnap(city, mission, dt)
  } else if (mission.kind === 'ship') {
    shipHeist(city, mission, dt)
  } else if (mission.kind === 'race') {
    if (mission.stage === 0) {
      if (car) {
        mission.stage = 1
        planRace(city, mission)
      }
    } else if (distance(at, mission.target!) < 7) {
      mission.stage++
      if (mission.stage > mission.points.length) return finishMission(city, true)
      mission.target = mission.points[mission.stage - 1]
      city.events.push({ kind: 'checkpoint' })
    }
  }
}

/** The bank job: a getaway car left by the bank, a gun, the vault, back to the car, and lie low at the hideout. */
function heist(city: City, mission: Mission, dt: number) {
  const at = playerAt(city)
  const car = playerCar(city)
  const getaway = city.cars.find(c => c.id === mission.car)
  if (mission.stage >= 1 && (!getaway || getaway.wreck || getaway.burning >= 0)) {
    say(city, 'heistNoCar', 'you')
    return finishMission(city, false)
  }
  if (mission.stage === 0) {
    // Any car will do, left at the spot.
    const spot = mission.points[0]!
    if (car && distance(car, spot) < 8) mission.car = car.id
    const left = !car && city.cars.find(c => c.id === mission.car && !c.wreck && distance(c, spot) < 8)
    if (left) {
      left.mission = true
      mission.car = left.id
      mission.stage = 1
      say(city, 'heistParked', 'you')
    } else return
  }
  if (mission.stage === 1) {
    if (armed(city)) {
      mission.stage = 2
    } else {
      // The nearest gun: lying about, or in the shop.
      const guns = [city.world.gunshop, ...city.world.stashes.filter((_, k) => !city.stashes[k])]
      mission.target = guns.reduce((a, b) => (distance(a, at) < distance(b, at) ? a : b))
      return
    }
  }
  if (mission.stage === 2) {
    mission.target = city.world.bank
    if (!car && distance(at, city.world.bank) < MARKER) {
      mission.stage = 3
      mission.hold = 0
      // The alarm, and the guards.
      crime(city, STARS[2])
      for (let k = 0; k < 2; k++) {
        const guard = addPerson(city, 'cop', { x: city.world.bank.x + (k ? 6 : -6), z: city.world.bank.z + 3 })
        fixPerson(city, guard)
      }
      say(city, 'heistIn', 'you')
    }
    return
  }
  if (mission.stage === 3) {
    mission.target = city.world.bank
    if (distance(at, city.world.bank) < 7 && !car) mission.hold += dt
    if (mission.hold >= HEIST_ROB) {
      mission.stage = 4
      crime(city, STARS[3])
      say(city, 'heistOut', 'you')
    }
    return
  }
  if (mission.stage === 4) {
    mission.target = { x: getaway!.x, z: getaway!.z }
    if (car?.id === getaway!.id) mission.stage = 5
    return
  }
  // Lie low: the hideout with the police shaken off.
  mission.target = city.world.garages[mission.giver]
  if (car?.id === getaway!.id && starsOf(city.heat) === 0 && distance(car, mission.target!) < 7 && speedOf(car) < 5) {
    getaway!.mission = false
    finishMission(city, true)
  }
}

/** A kidnapping: pick the mark up in a car, take them to the hideout, wait for the family to pay, fetch the money. */
function kidnap(city: City, mission: Mission, dt: number) {
  const at = playerAt(city)
  const car = playerCar(city)
  const hideout = city.world.garages[mission.giver]
  if (mission.stage === 0) {
    const mark = city.people.find(p => p.mission && p.role === 'civ')
    if (!mark || mark.down >= 0) {
      say(city, 'markFlat', mission.giver)
      return finishMission(city, false)
    }
    // The mark stays put, and runs from guns.
    mission.target = { x: mark.x, z: mark.z }
    if (car && distance(car, mark) < 6 && speedOf(car) < 3) {
      mark.gone = true
      mark.mission = false
      mission.car = car.id
      mission.stage = 1
      if (copNear(city, car, 35)) crime(city, STARS[1])
      say(city, 'markGrab', 'mark')
    }
    return
  }
  const getaway = city.cars.find(c => c.id === mission.car)
  if (mission.stage <= 2 && (!getaway || getaway.wreck || getaway.burning >= 0)) {
    say(city, 'markGone', mission.giver)
    return finishMission(city, false)
  }
  if (mission.stage <= 2) {
    // Someone in the boot has things to say.
    mission.chat -= dt
    if (mission.chat <= 0) {
      mission.chat = 9
      say(city, 'markTalk', 'mark')
    }
  }
  if (mission.stage === 1) {
    mission.target = hideout
    if (car?.id === mission.car && distance(car, hideout) < 8 && speedOf(car) < 4) {
      mission.stage = 2
      mission.hold = 0
      say(city, 'ransomCall', 'you')
    }
    return
  }
  if (mission.stage === 2) {
    mission.target = hideout
    if (distance(at, hideout) < 18) mission.hold += dt
    if (mission.hold >= RANSOM_WAIT) {
      mission.stage = 3
      const drop = sidewalkPoint(city.world, city.random, at, 140, 240)
      mission.target = drop
      mission.timer = (distance(at, drop) / 12 + 18) * city.rules.time
      say(city, 'ransomPaid', mission.giver)
    }
    return
  }
  if (distance(at, mission.target!) < MARKER + (car ? 2 : 0)) finishMission(city, true)
}

/** The ship job: a boat, out to the ship at anchor, crates loaded, back to the docks before the coast guard is about. */
function shipHeist(city: City, mission: Mission, dt: number) {
  const car = playerCar(city)
  const ship = city.world.anchorage
  if (!ship) return finishMission(city, false)
  const alongside = { x: ship.x, z: ship.z + 12 }
  if (mission.stage === 0) {
    mission.target = nearestBoat(city)
    if (car?.kind === 'boat') {
      mission.stage = 1
      mission.car = car.id
      say(city, 'shipAhoy', 'you')
    }
    return
  }
  const boat = city.cars.find(c => c.id === mission.car)
  if (!boat || boat.wreck || boat.burning >= 0) return finishMission(city, false)
  if (mission.stage === 1) {
    mission.target = alongside
    if (car?.id === boat.id && distance(boat, alongside) < 12 && speedOf(boat) < 7) {
      mission.stage = 2
      mission.hold = 0
      say(city, 'shipLoad', 'you')
    }
    return
  }
  if (mission.stage === 2) {
    mission.target = alongside
    if (distance(boat, alongside) < 16 && speedOf(boat) < 8) mission.hold += dt
    if (mission.hold >= SHIP_LOAD) {
      mission.stage = 3
      // Back to the boats' place at the docks, with the coast guard told.
      const home = city.world.vehicles.filter(v => v.kind === 'boat').reduce<Vec | undefined>((best, v) => (!best || distance(v, boat) < distance(best, boat) ? { x: v.x, z: v.z } : best), undefined) ?? alongside
      mission.target = home
      mission.timer = (distance(boat, home) / 12 + 25) * city.rules.time
      crime(city, STARS[1])
      say(city, 'shipLoaded', 'you')
    }
    return
  }
  if (car?.id === boat.id && distance(boat, mission.target!) < 12) finishMission(city, true)
}

/** What the player is to do now: a text's key in games.city.goal, its values, and where it is. */
export function objective(city: City): { key: string; values: Record<string, string | number>; target?: Vec } {
  const mission = city.mission
  if (!mission && city.blaze) {
    const { blaze } = city
    const near = distance(playerAt(city), blaze) < 30
    return { key: near ? 'fireSpray' : 'fireGo', values: { time: Math.ceil(blaze.timer), pct: Math.max(0, Math.round((1 - blaze.hp / blaze.full) * 100)) }, target: { x: blaze.x, z: blaze.z } }
  }
  if (!mission) return { key: playerCar(city)?.kind === 'fire' ? 'fireWait' : 'find', values: {} }
  const time = mission.timer >= 0 ? Math.ceil(mission.timer) : 0
  switch (mission.kind) {
    case 'boost':
      return { key: mission.stage ? 'boostBring' : 'boostSteal', values: {}, target: mission.target }
    case 'courier':
      return { key: mission.stage ? 'courierDrop' : 'courierPick', values: { time }, target: mission.target }
    case 'hit':
      return { key: 'hit', values: { left: city.people.filter(p => p.mission && p.down < 0).length, gang: mission.rival }, target: mission.target }
    case 'heat':
      return { key: 'heat', values: { time } }
    case 'heist': {
      const keys = ['heistCar', 'heistGun', 'heistBank', 'heistRob', 'heistBack', 'heistHide']
      return { key: mission.stage === 5 && starsOf(city.heat) > 0 ? 'heistLose' : keys[mission.stage]!, values: { pct: Math.min(100, Math.round((mission.hold / HEIST_ROB) * 100)) }, target: mission.target }
    }
    case 'kidnap': {
      const keys = [playerCar(city) ? 'kidnapGrab' : 'kidnapCar', 'kidnapHide', 'kidnapWait', 'kidnapCash']
      return { key: keys[mission.stage]!, values: { time, wait: Math.max(0, Math.ceil(RANSOM_WAIT - mission.hold)) }, target: mission.target }
    }
    case 'ship': {
      const keys = ['shipBoat', 'shipSail', 'shipLoading', 'shipBack']
      return { key: keys[mission.stage]!, values: { time, pct: Math.min(100, Math.round((mission.hold / SHIP_LOAD) * 100)) }, target: mission.target }
    }
    case 'race':
      return mission.stage ? { key: 'race', values: { gate: mission.stage, gates: mission.points.length, time }, target: mission.target } : { key: 'raceCar', values: {} }
  }
}

// ── Driving ─────────────────────────────────────────────────────────────────

function drive(city: City, car: Car, throttle: number, steer: number, handbrake: boolean, dt: number) {
  const spec = CARS[car.kind]
  if (car.wreck || car.burning >= 0 || car.driver === 'none') {
    throttle = 0
    steer = 0
    handbrake = car.driver === 'none'
  }
  let c = Math.cos(car.a)
  let s = Math.sin(car.a)
  let forward = car.vx * c + car.vz * s
  let side = -car.vx * s + car.vz * c
  if (throttle > 0) {
    if (forward < -0.5) forward += 28 * throttle * dt
    else if (forward < spec.max) forward += spec.accel * throttle * dt * (1 - 0.55 * forward / spec.max)
  } else if (throttle < 0) {
    if (forward > 0.5) forward += 28 * throttle * dt
    else forward = Math.max(forward + spec.accel * 0.6 * throttle * dt, -spec.max * 0.35)
  } else {
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), 3 * dt)
  }
  forward -= forward * 0.12 * dt
  // A plane: up once fast enough with the gas on, down when it is off or too slow; it never stops in the air.
  if (car.kind === 'plane') {
    const alt = car.alt ?? 0
    if (alt > 0 || (forward > 30 && throttle > 0)) {
      const up = throttle >= 0 && forward > 24 && car.driver === 'player'
      car.alt = up ? Math.min(30, alt + 7 * dt) : Math.max(0, alt - 6 * dt)
      if (car.alt > 0.5) forward = Math.max(forward, 26)
      if (alt > 0 && car.alt === 0) {
        // Down: on open flat land it rolls on, anywhere else it is a crash.
        if (collide(city.world, car.x, car.z, 2.5).hit || forward > 44) hurtCar(city, car, 9999)
      }
    }
  }
  if (handbrake) forward -= Math.sign(forward) * Math.min(Math.abs(forward), 9 * dt)
  side *= Math.exp(-(handbrake ? 1.3 : spec.grip) * dt)
  const flying = (car.alt ?? 0) > 1
  car.a += steer * spec.turn * (flying ? 1 : clamp(forward / 7, -1, 1)) * (handbrake ? 1.35 : 1) * dt
  c = Math.cos(car.a)
  s = Math.sin(car.a)
  car.vx = forward * c - side * s
  car.vz = forward * s + side * c
  car.x += car.vx * dt
  car.z += car.vz * dt
  if (flying) {
    // Over everything; only the map's edge turns it.
    car.x = clamp(car.x, 12, SIZE - 12)
    car.z = clamp(car.z, 12, SIZE - 12)
    return
  }
  // Up a ramp, along a deck, down off it.
  if (car.kind !== 'boat') car.lv = deckLevel(city.world, car.x, car.z, car.lv)
  // Two circles, front and back, against the walls.
  const r = spec.width / 2 + 0.1
  const reach = spec.length / 2 - r
  for (const end of [1, -1]) {
    const px = car.x + c * reach * end
    const pz = car.z + s * reach * end
    const push = collideAt(city.world, px, pz, r, car.lv, car.kind === 'boat')
    if (!push.hit) continue
    car.x += push.x - px
    car.z += push.z - pz
    const into = car.vx * push.nx + car.vz * push.nz
    if (into < 0) {
      car.vx -= push.nx * into * 1.3
      car.vz -= push.nz * into * 1.3
      hurtCar(city, car, (-into - 9) * 2.5 * (car.kind === 'tank' ? 0.1 : 1))
    }
  }
}

function hurtCar(city: City, car: Car, damage: number) {
  if (damage <= 0 || car.wreck) return
  car.hp -= damage
  if (car.hp <= 0 && car.burning < 0) car.burning = 5
  if (damage > 8) city.fx.push({ x: car.x, z: car.z, y: 1, t: 0, life: 0.25, kind: 'spark' })
}

/** A driver along the roads: keeps to its lane, turns at crossings, stops for what is in front. */
function cruise(city: City, car: Car, dt: number) {
  const route = car.route ?? (car.route = routeFrom(city, car))
  const from = node(...route.from)
  const to = node(...route.to)
  const dx = Math.sign(to.x - from.x)
  const dz = Math.sign(to.z - from.z)
  const along = (car.x - from.x) * dx + (car.z - from.z) * dz
  const across = Math.abs((car.x - from.x) * -dz + (car.z - from.z) * dx - LANE)
  if (across > 10 || along < -12 || along > PITCH * 2 + 8) {
    car.route = routeFrom(city, car)
    return
  }
  const span = distance(from, to)
  // Nearly there: parks at the kerb, and the driver gets out and walks in.
  if (car.goal && car.driver === 'civ' && route.to[0] === car.goal[0] && route.to[1] === car.goal[1] && along > span * 0.45) return park(city, car)
  if (along > span - 4) {
    // At a crossing where a road leads up onto the highway: now and then up it goes (not on the way to work).
    if (car.driver === 'civ' && car.kind !== 'police') {
      const k = city.world.links.findIndex(l => !l.exit && l.node[0] === route.to[0] && l.node[1] === route.to[1])
      if (k >= 0 && !car.goal && city.random.next() < 0.45 && city.cars.filter(c => c.track).length < 12) {
        car.route = undefined
        car.track = { road: city.world.links[k]!.road, link: k, at: 0, dir: 1, lane: 0 }
        return highway(city, car, dt)
      }
    }
    route.from = route.to
    route.to = route.next
    route.next = pickNext(city, route.from, route.to, car.goal)
    return cruise(city, car, dt)
  }
  const ahead = along + 9
  let target: Vec
  if (ahead < span) {
    target = { x: from.x + dx * ahead - dz * LANE, z: from.z + dz * ahead + dx * LANE }
  } else {
    const next = node(...route.next)
    const nx = Math.sign(next.x - to.x)
    const nz = Math.sign(next.z - to.z)
    const on = ahead - span
    target = { x: to.x + nx * on - nz * LANE, z: to.z + nz * on + nx * LANE }
  }
  const after = node(...route.next)
  const turning = Math.sign(after.x - to.x) !== dx || Math.sign(after.z - to.z) !== dz
  let want = car.driver === 'cop' && car.chase ? CARS.police.max : car.pace
  if (span - along < 16 && turning) want = Math.min(want, 7)
  // Red or amber ahead: stop at the line, unless already too near to.
  if (!(car.driver === 'cop' && car.chase)) {
    const light = signal(city.world, city.time, route.to[0], route.to[1], dx !== 0)
    const left = span - along - (ROAD / 2 + 5)
    if (light > 0 && left > (light === 1 ? 6 : -1.5)) want = Math.min(want, Math.max(0, left * 0.9 - 2))
  }
  if (blocked(city, car, 10)) want = 0
  steerTo(city, car, target, want, dt)
}

/** How far from its lane's middle a car parks, at the kerb, clear of the traffic. */
const PARKED = 2.5

/** A commuter at the end of the way: at the kerb, engine off, out and off on foot to the block beside. */
function park(city: City, car: Car) {
  const c = Math.cos(car.a)
  const s = Math.sin(car.a)
  car.x += -s * PARKED
  car.z += c * PARKED
  car.vx = 0
  car.vz = 0
  car.driver = 'none'
  car.route = undefined
  car.goal = undefined
  const at = { x: car.x - s * 2.6, z: car.z + c * 2.6 }
  const [i, j] = blockIndex(at.x, at.z)
  if (!walkable(blockAt(city.world, i, j))) return
  const p = addPerson(city, 'civ', at)
  fixPerson(city, p)
  p.walk = nearestWalk(city, p)
  const hour = hourOf(city)
  p.errand = { kind: hour < 12 ? 'work' : hour < 20 ? 'home' : 'bar', i, j, corners: 0 }
  if (distance(at, playerAt(city)) < 16 && city.chatter <= 0) {
    city.chatter = 10
    say(city, 'park', 'civ')
  }
}

function routeFrom(city: City, car: Car): NonNullable<Car['route']> {
  const [i, j] = nearestNode(city.world, car.x, car.z)
  const c = Math.cos(car.a)
  const s = Math.sin(car.a)
  // The neighbour most in the way it faces.
  const options = exits(city.world, i, j)
  const [di, dj] = options.reduce((best, d) => (d[0] * c + d[1] * s > best[0] * c + best[1] * s ? d : best))
  const here = node(i, j)
  // Already past this crossing: from it onwards; else towards it.
  const past = (car.x - here.x) * di + (car.z - here.z) * dj > -4
  const from: [number, number] = past ? [i, j] : [i - di, j - dj]
  const to: [number, number] = past ? [i + di, j + dj] : [i, j]
  // Coming in along a road that is there; else from this crossing on.
  const start: [number, number] = past || hasRoad(city.world, from[0], from[1], di, dj) ? from : [i, j]
  const end: [number, number] = start[0] === i && start[1] === j ? [i + di, j + dj] : to
  return { from: start, to: end, next: pickNext(city, start, end) }
}

/** The first crossing on the shortest way by road from [from] to [goal] (breadth first: the roads are few). */
function towards(city: City, from: [number, number], goal: [number, number]): [number, number] {
  const size = BLOCKS + 1
  const key = (i: number, j: number) => j * size + i
  const start = key(...from)
  const came = new Map<number, number>([[start, -1]])
  const queue: [number, number][] = [from]
  for (let n = 0; n < queue.length; n++) {
    const [i, j] = queue[n]!
    if (i === goal[0] && j === goal[1]) {
      if (key(i, j) === start) break
      // Back along the way to its first step.
      let at = key(i, j)
      while (came.get(at) !== start) at = came.get(at)!
      return [at % size, Math.floor(at / size)]
    }
    for (const [di, dj] of exits(city.world, i, j)) {
      const next = key(i + di, j + dj)
      if (came.has(next)) continue
      came.set(next, key(i, j))
      queue.push([i + di, j + dj])
    }
  }
  const ways = exits(city.world, ...from)
  const [di, dj] = ways.length ? city.random.pick(ways) : [0, 0]
  return [from[0] + di, from[1] + dj]
}

function pickNext(city: City, from: [number, number], to: [number, number], goal?: [number, number]): [number, number] {
  // Going somewhere: mostly the shortest way there.
  if (goal && !(to[0] === goal[0] && to[1] === goal[1]) && city.random.next() < 0.8) {
    const next = towards(city, to, goal)
    if (!(next[0] === from[0] && next[1] === from[1])) return next
  }
  const back: [number, number] = [from[0] - to[0], from[1] - to[1]]
  const straight: [number, number] = [-back[0], -back[1]]
  const options = exits(city.world, to[0], to[1]).filter(([di, dj]) => !(di === back[0] && dj === back[1]))
  if (!options.length) return [to[0] + back[0], to[1] + back[1]]
  const keep = options.find(([di, dj]) => di === straight[0] && dj === straight[1])
  const [di, dj] = keep && city.random.next() < 0.5 ? keep : city.random.pick(options)
  return [to[0] + di, to[1] + dj]
}

/** Whether something stands in the car's way within [range] metres. */
function blocked(city: City, car: Car, range: number): boolean {
  const c = Math.cos(car.a)
  const s = Math.sin(car.a)
  const inWay = (x: number, z: number) => {
    const ahead = (x - car.x) * c + (z - car.z) * s
    const aside = Math.abs(-(x - car.x) * s + (z - car.z) * c)
    return ahead > 1.5 && ahead < range && aside < 1.9
  }
  const level = (lv: number) => Math.abs(lv - car.lv) < 2
  return city.cars.some(other => other !== car && level(other.lv) && inWay(other.x, other.z)) || city.people.some(p => p.down < 0 && level(p.lv) && inWay(p.x, p.z)) || (city.car < 0 && level(city.player.lv) && inWay(city.player.x, city.player.z))
}

/** Gas and steering towards [target], at about [want] metres a second. */
function steerTo(city: City, car: Car, target: Vec, want: number, dt: number) {
  const angle = Math.atan2(target.z - car.z, target.x - car.x)
  const off = turn(car.a, angle)
  const speed = car.vx * Math.cos(car.a) + car.vz * Math.sin(car.a)
  let steer = clamp(off * 2.5, -1, 1)
  let throttle = want > speed + 0.5 ? 1 : speed > want + 1.5 ? -0.7 : 0
  if (Math.abs(off) > 1.2 && speed > 12) throttle = -0.5
  // Stuck against something: back off, wheels turned the other way.
  if (want > 2 && Math.abs(speed) < 0.8) car.stuck += dt
  else car.stuck = Math.max(0, car.stuck - dt)
  if (car.stuck > 1.5) {
    throttle = -1
    steer = -steer
    if (car.stuck > 2.6) car.stuck = 0
  }
  drive(city, car, throttle, steer, false, dt)
}

/**
 * A police car after the player: straight at them when it can see them, else crossing by crossing
 * to where they were last seen. It sees with a lag, so it overshoots a sharp turn, and drives the
 * faster the more stars there are. The army's tank fires when it has the player in its sights.
 */
function chase(city: City, car: Car, dt: number) {
  const at = playerAt(city)
  const mine = playerCar(city)
  const near = distance(car, at)
  const stars = starsOf(city.heat)
  const tank = car.kind === 'tank'
  if (city.out) {
    drive(city, car, speedOf(car) > 1 ? -1 : 0, 0, true, dt)
    return
  }
  if (!tank && near < 13 && (!mine || speedOf(mine) < 4)) {
    // Close and the player slow: stop and get out.
    drive(city, car, speedOf(car) > 1 ? -1 : 0, 0, true, dt)
    if (speedOf(car) < 1.5) {
      for (const side of [1, -1]) {
        const cop = addPerson(city, 'cop', { x: car.x - Math.sin(car.a) * 2 * side, z: car.z + Math.cos(car.a) * 2 * side })
        cop.car = car.id
        fixPerson(city, cop)
      }
      car.driver = 'none'
    }
    return
  }
  const top = tank ? CARS.tank.max : CARS.police.max * (city.level === 'easy' ? 0.74 : city.level === 'medium' ? 0.8 : 0.86) * (0.86 + 0.03 * stars)
  const sees = near < 30 || (near < 55 && clearLine(city.world, car, at))
  if (tank) {
    car.cool = (car.cool ?? 0) - dt
    const off = Math.abs(turn(car.a, Math.atan2(at.z - car.z, at.x - car.x)))
    if (sees && near < 50 && off < 0.2 && car.cool <= 0 && clearLine(city.world, car, at)) {
      car.cool = 3.2
      const c = Math.cos(car.a)
      const s = Math.sin(car.a)
      city.bullets.push({ x: car.x + c * 4, z: car.z + s * 4, dx: c, dz: s, life: 0.9, from: 'cop', dmg: 0, kind: 'shell', lv: car.lv })
      city.fx.push({ x: car.x + c * 4, z: car.z + s * 4, y: 2, t: 0, life: 0.12, kind: 'flash' })
    }
  }
  if (sees) {
    // What it makes out, a moment late.
    if (!car.aim || city.time >= car.aim.t) {
      const lead = mine ? 0.5 : 0
      car.aim = { x: at.x + (mine?.vx ?? 0) * lead, z: at.z + (mine?.vz ?? 0) * lead, t: city.time + 0.3 + city.random.next() * 0.45 }
    }
    // From four stars on they ram; below they keep a little behind.
    const want = stars >= 4 || near > 12 ? top : Math.max(4, speedOf(mine ?? car) - 2)
    if (blocked(city, car, 6) && near > 8) car.stuck += dt
    const off = Math.abs(turn(car.a, Math.atan2(car.aim.z - car.z, car.aim.x - car.x)))
    steerTo(city, car, car.aim, off > 1.1 && speedOf(car) > 12 ? want * 0.5 : want, dt)
    return
  }
  // Out of sight: to where the player was last seen, by the roads; nobody there, they give up.
  car.aim = undefined
  const goal = nearestNode(city.world, city.lastSeen.x, city.lastSeen.z)
  const route = car.route ?? (car.route = routeFrom(city, car))
  const to = node(...route.to)
  if (distance(car, to) < 9) {
    if (route.to[0] === goal[0] && route.to[1] === goal[1] && city.unseen > 4) {
      car.chase = false
      car.route = routeFrom(city, car)
      return
    }
    const best = towards(city, route.to, goal)
    route.from = route.to
    route.to = best
    route.next = best
  }
  const target = node(...route.to)
  const off = Math.abs(turn(car.a, Math.atan2(target.z - car.z, target.x - car.x)))
  steerTo(city, car, target, off > 0.6 && distance(car, target) < 20 ? 9 : top * 0.9, dt)
}

/** How high the police helicopter flies, and how far round the player it circles. */
const HELI_ALT = 16
/**
 * The police helicopter: over the player, circling, its searchlight on them, a marksman taking a
 * shot now and then. Shot down, it falls and blows up.
 */
function hover(city: City, car: Car, dt: number) {
  const at = playerAt(city)
  const alt = car.alt ?? 0
  if (car.wreck) return
  if (car.hp <= 0 || car.burning >= 0) {
    // Going down.
    car.alt = Math.max(0, alt - 9 * dt)
    car.a += 3 * dt
    car.x += car.vx * dt
    car.z += car.vz * dt
    if (car.alt === 0) {
      car.burning = 0.01
      blast(city, car, 8, 'civ')
    }
    return
  }
  const stars = starsOf(city.heat)
  const leaving = stars < 3 || !!city.out
  car.alt = Math.min(HELI_ALT, alt + 5 * dt)
  // Round the player, or away when it is no longer needed.
  const round = city.time * 0.35 + car.id
  const target = leaving ? { x: car.x + Math.cos(car.a) * 60, z: car.z + Math.sin(car.a) * 60 } : { x: at.x + Math.cos(round) * 14, z: at.z + Math.sin(round) * 14 }
  const dx = target.x - car.x
  const dz = target.z - car.z
  const d = Math.hypot(dx, dz) || 1
  const speed = Math.min(CARS.heli.max, d * 1.2)
  car.vx += ((dx / d) * speed - car.vx) * Math.min(1, dt * 1.5)
  car.vz += ((dz / d) * speed - car.vz) * Math.min(1, dt * 1.5)
  car.x = clamp(car.x + car.vx * dt, 10, SIZE - 10)
  car.z = clamp(car.z + car.vz * dt, 10, SIZE - 10)
  car.a += turn(car.a, Math.atan2(at.z - car.z, at.x - car.x)) * Math.min(1, dt * 2)
  if (leaving) {
    if (distance(car, at) > 150) car.mission = false
    return
  }
  car.mission = true
  car.cool = (car.cool ?? 1) - dt
  if (car.cool <= 0 && distance(car, at) < 40) {
    // From the open door, down at them: the shot starts close by, over the roofs.
    const d = distance(car, at) || 1
    shoot(city, { x: at.x + ((car.x - at.x) / d) * 4, z: at.z + ((car.z - at.z) / d) * 4 }, at, 'cop', 6, 0.12)
    car.cool = city.level === 'easy' ? 2.4 : city.level === 'medium' ? 1.8 : 1.3
  }
}

/** Seconds between fire calls, and how fast the water puts a fire out. */
const FIRE_GAP = 5
const HOSE = 1.4

/**
 * Fire calls, while the player drives the fire engine with no job on: a building somewhere is
 * burning; get there before it burns down and hose it out. Each one out pays more than the last,
 * and a hero is forgiven a star.
 */
function fireCalls(city: City, dt: number) {
  const car = playerCar(city)
  const blaze = city.blaze
  if (!car || car.kind !== 'fire' || city.mission || city.out) {
    if (blaze) {
      city.blaze = null
      city.fireChain = 0
    }
    city.fireCall = FIRE_GAP
    return
  }
  if (!blaze) {
    city.fireCall -= dt
    if (city.fireCall > 0) return
    city.fireCall = FIRE_GAP
    const at = playerAt(city)
    // A building not too near, not too far, in a block with a road to it.
    // A house with a wall near the street, so the hose can reach it from the road.
    const edge = SIDEWALK + 6
    const onStreet = (b: Building, r: Rect) => b.kind === 'house' && (b.x0 < r.x0 + edge || b.x1 > r.x1 - edge || b.z0 < r.z0 + edge || b.z1 > r.z1 - edge)
    const choices = city.world.blocks.filter(b => b.kind === 'city' && distance({ x: b.rect.x0 + BLOCK / 2, z: b.rect.z0 + BLOCK / 2 }, at) > 90 && distance({ x: b.rect.x0 + BLOCK / 2, z: b.rect.z0 + BLOCK / 2 }, at) < 260 && b.buildings.some(h => onStreet(h, b.rect)))
    if (!choices.length) return
    const block = city.random.pick(choices)
    const houses = block.buildings.filter(h => onStreet(h, block.rect))
    const building = city.random.pick(houses)
    const x = (building.x0 + building.x1) / 2
    const z = (building.z0 + building.z1) / 2
    const full = Math.round(40 + ((building.x1 - building.x0) * (building.z1 - building.z0)) / 12)
    city.blaze = { building, x, z, hp: full, full, timer: (distance({ x, z }, at) / 11 + 30) * city.rules.time }
    say(city, 'fireCall', 'radio')
    return
  }
  blaze.timer -= dt
  // Flames and smoke where it burns, when anyone is near enough to see.
  const b = blaze.building
  if (distance(blaze, playerAt(city)) < 140 && city.random.next() < dt * 30 * (blaze.hp / blaze.full + 0.2)) {
    const fx = b.x0 + city.random.next() * (b.x1 - b.x0)
    const fz = b.z0 + city.random.next() * (b.z1 - b.z0)
    city.fx.push({ x: fx, z: fz, y: b.h * (0.4 + city.random.next() * 0.7), t: 0, life: 0.9, kind: 'fire' })
    if (city.random.next() < 0.4) city.fx.push({ x: fx, z: fz, y: b.h + 1, t: 0, life: 2, kind: 'smoke' })
  }
  if (blaze.hp <= 0) {
    city.fireChain++
    const pay = 120 + 60 * Math.min(city.fireChain, 6)
    city.cash += pay
    city.events.push({ kind: 'cash', amount: pay })
    if (city.heat > 0) city.heat = Math.max(0, city.heat - STARS[0])
    city.blaze = null
    city.fireCall = FIRE_GAP
    say(city, 'fireOut', 'radio')
  } else if (blaze.timer <= 0) {
    city.blaze = null
    city.fireChain = 0
    city.fireCall = FIRE_GAP * 2
    say(city, 'fireLost', 'radio')
  }
}

/** Water hitting a wall: if that is the building on fire, less fire. */
function douse(city: City, x: number, z: number) {
  const b = city.blaze?.building
  if (b && x > b.x0 - 1.5 && x < b.x1 + 1.5 && z > b.z0 - 1.5 && z < b.z1 + 1.5) {
    city.blaze!.hp -= HOSE
    if (city.random.next() < 0.3) city.fx.push({ x, z, y: 2, t: 0, life: 1.2, kind: 'smoke' })
  }
}

/**
 * Bigger guns as the stars go up: from three a roadblock now and then on the road ahead of a
 * player driving, from four the helicopter, at five the army's tank.
 */
function escalate(city: City, dt: number) {
  const stars = starsOf(city.heat)
  city.blockClock -= dt
  if (!stars || city.out) return
  const at = playerAt(city)
  const { random } = city
  if (stars >= 4 && !city.cars.some(car => car.kind === 'heli' && !car.wreck)) {
    const a = random.next() * Math.PI * 2
    const heli = addCar(city, 'heli', clamp(at.x + Math.cos(a) * 110, 20, SIZE - 20), clamp(at.z + Math.sin(a) * 110, 20, SIZE - 20), a + Math.PI, 'cop', '#1f3c88')
    heli.alt = HELI_ALT
    heli.mission = true
    say(city, 'heli', 'radio')
  }
  if (stars >= 5 && !city.cars.some(car => car.kind === 'tank' && car.driver === 'cop' && !car.wreck)) {
    const lane = lanePoint(city.world, random, at, 90, 140)
    const tank = addCar(city, 'tank', lane.x, lane.z, lane.a, 'cop', '#4f5d3a')
    tank.chase = true
    tank.mission = true
    say(city, 'army', 'radio')
  }
  const car = playerCar(city)
  if (stars >= 3 && city.blockClock <= 0 && car && speedOf(car) > 8 && car.kind !== 'boat' && (car.alt ?? 0) < 1) {
    city.blockClock = stars >= 5 ? 14 : stars >= 4 ? 20 : 30
    roadblock(city, car)
  }
}

/** Police cars across the road ahead of the player, barriers beside them and cops behind, if there is a road there. */
function roadblock(city: City, car: Car) {
  const ux0 = car.vx / speedOf(car)
  const uz0 = car.vz / speedOf(car)
  // The first stretch of plain road (not a crossing) 70 to 120 metres ahead.
  let cx = 0
  let cz = 0
  let alongZ = false
  let found = false
  for (let ahead = 70; ahead <= 120 && !found; ahead += 5) {
    const x = car.x + ux0 * ahead
    const z = car.z + uz0 * ahead
    if (!onRoad(x, z)) continue
    const mx = ((x % PITCH) + PITCH) % PITCH
    const mz = ((z % PITCH) + PITCH) % PITCH
    if ((mx < ROAD + 8 || mx > PITCH - 8) && (mz < ROAD + 8 || mz > PITCH - 8)) continue
    alongZ = mx < ROAD
    cx = alongZ ? Math.floor(x / PITCH) * PITCH + ROAD / 2 : x
    cz = alongZ ? z : Math.floor(z / PITCH) * PITCH + ROAD / 2
    const [i, j] = nearestNode(city.world, cx, cz)
    const n = node(i, j)
    if ((alongZ ? Math.abs(n.x - cx) : Math.abs(n.z - cz)) > 1) continue
    if (!exits(city.world, i, j).some(([di, dj]) => (alongZ ? dj !== 0 : di !== 0))) continue
    // Not on top of someone already there.
    if (city.cars.some(other => distance(other, { x: cx, z: cz }) < 8)) continue
    found = true
  }
  if (!found) return
  // Across the road: two cars in a V, a barrier at each kerb.
  const across = alongZ ? 0 : Math.PI / 2
  const ux = alongZ ? 1 : 0
  const uz = alongZ ? 0 : 1
  for (const side of [1, -1]) {
    const cop = addCar(city, 'police', cx + ux * 2.4 * side, cz + uz * 2.4 * side, across + side * 0.35, 'none', '#f2f2f2')
    cop.mission = true
    cop.chase = true
    const barrier = addCar(city, 'barrier', cx + ux * 6.4 * side, cz + uz * 6.4 * side, across, 'none', '#e04a3a')
    barrier.mission = true
    const behind = { x: cx + ux * 2.4 * side - (car.vx / speedOf(car)) * 4, z: cz + uz * 2.4 * side - (car.vz / speedOf(car)) * 4 }
    const officer = addPerson(city, 'cop', behind)
    fixPerson(city, officer)
  }
  say(city, 'roadblock', 'radio')
}

/** The lane a car on the highway keeps to, by its [lane]: the fast one inside, the slow one out. */
export const HIGHWAY_LANES = HIGHWAY_LANES_AT

/** Where a highway's line goes into its tunnel at [end] (0 or its last point), it comes out of the other: the point to come out at, going the same way. */
export function tunnelExit(world: World, road: number, end: number): { k: number; dir: 1 | -1 } {
  const n = world.highways[road]!.line.length
  return end === 0 ? { k: n - 6, dir: -1 } : { k: 5, dir: 1 }
}

/** Puts a car out of a tunnel on highway [road] at point [k], going [dir], in lane [lane], at the speed it had. */
export function outOfTunnel(city: City, car: Car, road: number, k: number, dir: 1 | -1, lane: 0 | 1) {
  const way = city.world.highways[road]!
  const p = way.line[k]!
  const q = way.line[k + dir]!
  const a = Math.atan2(q.z - p.z, q.x - p.x)
  const off = HIGHWAY_LANES[lane]
  const speed = Math.max(8, speedOf(car))
  car.x = p.x - Math.sin(a) * off
  car.z = p.z + Math.cos(a) * off
  car.a = a
  car.vx = Math.cos(a) * speed
  car.vz = Math.sin(a) * speed
  car.lv = way.y[k]!
}

/**
 * A driver along a highway or a way on or off it: keeping its lane, fast on the highway. Off a
 * ramp at its foot it turns into the streets; up a ramp at its top it merges into the slow lane.
 * Into a tunnel at the highway's end, out of the one at its other end.
 */
function highway(city: City, car: Car, dt: number) {
  const { world } = city
  const track = car.track!
  const link = track.link >= 0 ? world.links[track.link] : undefined
  const way = world.highways[track.road]
  if (!way) { car.track = undefined; return }
  const line = link ? link.path : way.line
  const n = line.length
  const wrap = (k: number) => Math.max(0, Math.min(n - 1, k))
  const dir = link ? 1 : track.dir
  const off = link ? 0 : HIGHWAY_LANES[track.lane]
  // The nearest point, looked for close to where it was.
  let best = track.at
  let bestD = Infinity
  for (let k = -4; k <= 5; k++) {
    const m = wrap(track.at + k)
    const d = distance(line[m]!, car)
    if (d < bestD) { bestD = d; best = m }
  }
  if (bestD > 24) { car.track = undefined; car.route = undefined; return }
  const was = track.at
  track.at = best
  if (link) {
    if (best >= n - 3) {
      car.track = undefined
      if (link.exit) {
        car.route = routeFrom(city, car)
      } else {
        car.track = { road: link.road, link: -1, at: link.at, dir: link.dir, lane: 1 }
      }
      return cruiseOrNot(city, car, dt)
    }
  } else {
    // Ways off just passed: taken now and then.
    for (let k = 0; k < world.links.length; k++) {
      const exit = world.links[k]!
      if (!exit.exit || exit.road !== track.road || exit.dir !== dir || track.seen === k) continue
      if (!((exit.at - was) * dir >= 0 && (exit.at - best) * dir <= 0)) continue
      track.seen = k
      if (city.random.next() < (car.goal ? 0.6 : 0.4)) {
        car.track = { road: track.road, link: k, at: 0, dir: 1, lane: 0 }
        return highway(city, car, dt)
      }
    }
    // Into the tunnel: out at the other end.
    if (best + dir * 3 < 0 || best + dir * 3 >= n) {
      const out = tunnelExit(world, track.road, dir < 0 ? 0 : n - 1)
      outOfTunnel(city, car, track.road, out.k, out.dir, track.lane)
      track.at = out.k
      track.seen = undefined
      return
    }
  }
  const ahead = line[wrap(best + dir * 3)]!
  const next = line[wrap(best + dir * 4)]!
  const a = Math.atan2(next.z - ahead.z, next.x - ahead.x)
  const target = { x: ahead.x - Math.sin(a) * off, z: ahead.z + Math.cos(a) * off }
  let want = link ? Math.min(car.pace, 9) : car.pace * (track.lane ? 1.55 : 1.85)
  if (blocked(city, car, link ? 10 : 16)) {
    // Stuck behind someone slower on the highway: over into the other lane, if it is clear.
    if (!link && city.random.next() < dt * 2) {
      const other = (1 - track.lane) as 0 | 1
      const side = (HIGHWAY_LANES[other] - off) * dir
      const c = Math.cos(car.a)
      const s = Math.sin(car.a)
      const free = !city.cars.some(o => o !== car && Math.abs(o.lv - car.lv) < 2 && Math.abs((o.x - car.x) * c + (o.z - car.z) * s) < 12 && Math.abs(-(o.x - car.x) * s + (o.z - car.z) * c - side) < 2.2)
      if (free) track.lane = other
    }
    want = 0
  }
  steerTo(city, car, target, want, dt)
}

/** The player driving into a highway's tunnel comes out of the one at its other end, in the lane they were in. */
function tunnels(city: City) {
  const car = playerCar(city)
  if (!car || car.kind === 'boat' || (car.alt ?? 0) > 1) return
  city.world.highways.forEach((way, road) => {
    const n = way.line.length
    for (const end of [0, n - 1]) {
      const tip = way.line[end]!
      if (distance(car, tip) > 11 || Math.abs(car.lv - way.y[end]!) > 2) continue
      const from = way.line[end === 0 ? 4 : n - 5]!
      const ox = tip.x - from.x
      const oz = tip.z - from.z
      if (car.vx * ox + car.vz * oz <= 0) continue
      const out = tunnelExit(city.world, road, end)
      // Which lane: by which side of the middle it was on.
      const aside = Math.abs(-(car.x - tip.x) * oz + (car.z - tip.z) * ox) / (Math.hypot(ox, oz) || 1)
      outOfTunnel(city, car, road, out.k, out.dir, aside < 3.7 ? 0 : 1)
      return
    }
  })
}

/** Once off the highway's way, a car carries on as street traffic would. */
function cruiseOrNot(city: City, car: Car, dt: number) {
  if (car.track) highway(city, car, dt)
  else cruise(city, car, dt)
}

/** How far round the railway, and where that is and which way it runs. */
export function railPoint(world: World, s: number): Vec & { a: number } {
  const rail = world.rail
  const total = world.railAt[world.railAt.length - 1]! + (world.railLoop ? distance(rail[rail.length - 1]!, rail[0]!) : 0)
  const at = world.railLoop ? ((s % total) + total) % total : Math.max(0, Math.min(total - 0.01, s))
  let lo = 0
  let hi = rail.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (world.railAt[mid]! <= at) lo = mid
    else hi = mid - 1
  }
  const a = rail[lo]!
  const b = rail[(lo + 1) % rail.length]!
  const span = distance(a, b) || 1
  const t = Math.min(1, (at - world.railAt[lo]!) / span)
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, a: Math.atan2(b.z - a.z, b.x - a.x) }
}
export const TRAIN = { cars: 5, length: 12, gap: 1.2, speed: 17, wait: 7 }
/** The train: how far along the line its middle is, which way it goes, how fast, how long it still stands, and the station it last stood at. */
export type Train = { s: number; dir: 1 | -1; v: number; wait: number; left: number }
const railTotal = (world: World) => world.railAt[world.railAt.length - 1]! + (world.railLoop ? distance(world.rail[world.rail.length - 1]!, world.rail[0]!) : 0)

export function newTrain(world: World): Train {
  const first = world.stations[0]
  return { s: first?.s ?? TRAIN_LENGTH / 2 + 8, dir: 1, v: 0, wait: 3, left: first ? 0 : -1 }
}

/** Where each of the train's cars is, the engine first, facing the way it goes. */
export function trainCars(world: World, train: Train): (Vec & { a: number })[] {
  const pitch = TRAIN.length + TRAIN.gap
  return Array.from({ length: TRAIN.cars }, (_, k) => {
    const at = railPoint(world, train.s + train.dir * ((TRAIN.cars - 1) / 2 - k) * pitch)
    return train.dir < 0 ? { ...at, a: at.a + Math.PI } : at
  })
}

/**
 * The train runs from station to station, slowing in and standing a while at each, turning back at
 * an open line's end; it stops for nothing else: what stands on the line is thrown aside.
 */
function runTrain(city: City, dt: number) {
  const { world } = city
  if (world.rail.length < 2) return
  const train = city.train
  const total = railTotal(world)
  const lo = TRAIN_LENGTH / 2 + 8
  const hi = total - lo
  if (train.wait > 0) {
    train.wait -= dt
    if (train.wait <= 0 && !world.railLoop) {
      // At an end: back the other way.
      if (train.s <= lo + 1 && train.dir < 0) train.dir = 1
      else if (train.s >= hi - 1 && train.dir > 0) train.dir = -1
    }
  } else {
    // The next stop ahead: a station, or the line's end.
    let stop = Infinity
    let index = -1
    world.stations.forEach((station, k) => {
      if (k === train.left) return
      let d = (station.s - train.s) * train.dir
      if (world.railLoop) d = ((d % total) + total) % total
      if (d >= -0.5 && d < stop) { stop = d; index = k }
    })
    if (!world.railLoop) {
      const end = train.dir > 0 ? hi - train.s : train.s - lo
      if (end < stop) { stop = end; index = -1 }
    }
    const want = Math.min(TRAIN.speed, Math.sqrt(2 * 1.4 * Math.max(0, stop)) + 0.4)
    train.v = want > train.v ? Math.min(want, train.v + 2.2 * dt) : want
    train.s += train.v * train.dir * dt
    if (world.railLoop) train.s = ((train.s % total) + total) % total
    if (stop - train.v * dt <= 0.3) {
      train.v = 0
      train.wait = index >= 0 ? TRAIN.wait : 3
      train.left = index
      if (!world.railLoop) train.s = Math.max(lo, Math.min(hi, train.s))
    }
    // Well away from the last station, it may stop there again (round the loop, or on the way back).
    if (train.left >= 0 && Math.abs(world.stations[train.left]!.s - train.s) > 30) train.left = -1
  }
  if (train.v < 0.5) return
  const everyone = city.car < 0 && !city.out ? [...city.people, city.player] : city.people
  for (const at of trainCars(world, train)) {
    const c = Math.cos(at.a)
    const s = Math.sin(at.a)
    const inside = (x: number, z: number, wide: number) => Math.abs((x - at.x) * c + (z - at.z) * s) < TRAIN.length / 2 + wide && Math.abs(-(x - at.x) * s + (z - at.z) * c) < 1.6 + wide
    for (const p of everyone) {
      if (p.down >= 0 || p.y > 3.5 || p.lv > 3 || !inside(p.x, p.z, 0.4)) continue
      const side = Math.sign(-(p.x - at.x) * s + (p.z - at.z) * c) || 1
      hurtPerson(city, p, 200 * Math.min(1, train.v / 8), 'civ', { x: -s * side * 12, z: c * side * 12 })
      p.x += -s * side * 2.5
      p.z += c * side * 2.5
      if (p === city.player) say(city, 'train', 'you')
    }
    for (const car of city.cars) {
      if ((car.alt ?? 0) > 3 || car.lv > 3 || car.kind === 'boat' || !inside(car.x, car.z, CARS[car.kind].width / 2)) continue
      const side = Math.sign(-(car.x - at.x) * s + (car.z - at.z) * c) || 1
      hurtCar(city, car, 120 * Math.min(1, train.v / 8))
      car.vx = -s * side * 14 + c * train.v * train.dir
      car.vz = c * side * 14 + s * train.v * train.dir
      car.x += -s * side * 1.5
      car.z += c * side * 1.5
    }
  }
}

// ── People ──────────────────────────────────────────────────────────────────

/** Moves a person by its speed and keeps it out of the walls. */
function fixPerson(city: City, p: Person) {
  p.lv = deckLevel(city.world, p.x, p.z, p.lv)
  const push = collideAt(city.world, p.x, p.z, 0.4, p.lv)
  p.x = push.x
  p.z = push.z
}

const CORNER = (i: number, j: number, corner: number): Vec => {
  const r = blockRect(i, j)
  const e = SIDEWALK / 2
  return [{ x: r.x0 + e, z: r.z0 + e }, { x: r.x1 - e, z: r.z0 + e }, { x: r.x1 - e, z: r.z1 - e }, { x: r.x0 + e, z: r.z1 - e }][corner]!
}
/** Across the street from a block's corner: the neighbouring block and its corner there. */
const ACROSS: [number, number, number][][] = [
  [[-1, 0, 1], [0, -1, 3]],
  [[1, 0, 0], [0, -1, 2]],
  [[1, 0, 3], [0, 1, 1]],
  [[-1, 0, 2], [0, 1, 0]],
]

function walkTo(p: Person, target: Vec, speed: number) {
  const dx = target.x - p.x
  const dz = target.z - p.z
  const d = Math.hypot(dx, dz) || 1
  p.vx = (dx / d) * speed
  p.vz = (dz / d) * speed
  p.a = Math.atan2(dz, dx)
}

function updatePerson(city: City, p: Person, dt: number) {
  if (p.down >= 0) {
    p.down += dt
    p.vx *= Math.exp(-6 * dt)
    p.vz *= Math.exp(-6 * dt)
    p.x += p.vx * dt
    p.z += p.vz * dt
    fixPerson(city, p)
    return
  }
  p.cool -= dt
  const at = playerAt(city)
  const near = distance(p, at)
  const player = city.out ? undefined : at
  if (p.role === 'civ') {
    if (p.flee > 0) {
      p.flee -= dt
      const from = p.fleeFrom ?? at
      walkTo(p, { x: p.x + (p.x - from.x), z: p.z + (p.z - from.z) }, 5.5)
    } else {
      walkOn(city, p, dt)
    }
  } else if (p.role === 'cop') {
    const stars = starsOf(city.heat)
    const mine = playerCar(city)
    const own = city.cars.find(car => car.id === p.car && !car.wreck && car.driver === 'none')
    const back = !player || stars === 0 || (mine && near > 25 && speedOf(mine) > 6)
    if (back) {
      if (own) {
        walkTo(p, own, 6)
        if (distance(p, own) < 2.6) {
          // In again, the whole crew: the car drives on, after the player if there still is one.
          for (const q of city.people) if (q.role === 'cop' && q.car === own.id) q.gone = true
          own.driver = 'cop'
          own.chase = stars > 0
          own.route = undefined
        }
      } else {
        p.vx = 0
        p.vz = 0
      }
    } else {
      if (near > 1.1) walkTo(p, at, city.rules.copSpeed)
      else { p.vx = 0; p.vz = 0 }
      if (stars >= 2 && near > 4 && near < 22 && p.cool <= 0 && clearLine(city.world, p, at)) shoot(city, p, at, 'cop', 7)
    }
  } else if (p.role === 'gang') {
    const hostile = player && near < (p.mission ? 26 : 18) && (p.angry || city.respect[p.gang as 0 | 1] < 0)
    if (hostile) {
      if (near > 10) walkTo(p, at, 5.2)
      else {
        p.vx = 0
        p.vz = 0
        p.a = Math.atan2(at.z - p.z, at.x - p.x)
      }
      if (p.cool <= 0 && clearLine(city.world, p, at)) shoot(city, p, at, 'gang', 6)
    } else if (p.home) {
      // Hanging about: a few steps here and there.
      if (distance(p, p.home) > 3) walkTo(p, p.home, 1.6)
      else if (city.random.next() < dt * 0.5) walkTo(p, { x: p.home.x + (city.random.next() - 0.5) * 6, z: p.home.z + (city.random.next() - 0.5) * 6 }, 1.4)
      else if (city.random.next() < dt) { p.vx = 0; p.vz = 0 }
    }
  }
  p.x += p.vx * dt
  p.z += p.vz * dt
  p.stride += Math.hypot(p.vx, p.vz) * dt
  fixPerson(city, p)
}

/** The crossing at a block's corner: NW, NE, SE, SW. */
const CORNER_NODE: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]

/**
 * A passer-by along the sidewalks, corner to corner: across the road at the lights when they let
 * them, the shortest way to where they are going, and in at its door; or just round and about.
 */
function walkOn(city: City, p: Person, dt: number) {
  p.walk ??= nearestWalk(city, p)
  const walk = p.walk
  const errand = p.errand
  const speed = errand?.kind === 'jog' ? 4.4 : errand?.kind === 'bar' && hourOf(city) < 5 ? 1.5 : 2.2
  if (errand?.door) {
    walkTo(p, errand.door, speed)
    if (distance(p, errand.door) < 0.9) p.gone = true
    return
  }
  // Waiting at the kerb for the lights.
  if (walk.cross) {
    const [ci, cj] = CORNER_NODE[walk.corner]!
    // Walking along x crosses a road that runs along z: safe while that way is red.
    const light = signal(city.world, city.time, walk.i + ci, walk.j + cj, walk.cross.dj !== 0)
    if (light === -1 || light === 2) {
      walk.i += walk.cross.di
      walk.j += walk.cross.dj
      walk.corner = walk.cross.corner
      walk.cross = undefined
    } else {
      p.vx = 0
      p.vz = 0
      return
    }
  }
  const corner = CORNER(walk.i, walk.j, walk.corner)
  if (distance(p, corner) < 0.8) {
    const across = ACROSS[walk.corner]!.filter(([di, dj]) => walkable(blockAt(city.world, walk.i + di, walk.j + dj)))
    if (errand && errand.kind !== 'jog') {
      errand.corners++
      const far = (i: number, j: number) => Math.abs(i - errand.i) + Math.abs(j - errand.j)
      if (walk.i === errand.i && walk.j === errand.j) {
        errand.door = doorOf(city, p, walk.i, walk.j)
        return
      }
      const nearer = across.filter(([di, dj]) => far(walk.i + di, walk.j + dj) < far(walk.i, walk.j))
      if (errand.corners > 40) {
        // Lost: they give it up and just walk.
        p.errand = undefined
      } else if (nearer.length) {
        const [di, dj, corner2] = city.random.pick(nearer)
        walk.cross = { di, dj, corner: corner2 }
        p.vx = 0
        p.vz = 0
        return
      } else {
        // Round the block towards the corner nearest where they are going.
        const goal = { x: blockRect(errand.i, errand.j).x0 + BLOCK / 2, z: blockRect(errand.i, errand.j).z0 + BLOCK / 2 }
        const ahead = (dir: number) => distance(CORNER(walk.i, walk.j, (walk.corner + dir + 4) % 4), goal)
        walk.dir = ahead(1) <= ahead(-1) ? 1 : -1
      }
      walk.corner = (walk.corner + walk.dir + 4) % 4
    } else if (across.length && city.random.next() < (errand?.kind === 'jog' ? 0.15 : 0.25)) {
      const [di, dj, corner2] = city.random.pick(across)
      walk.cross = { di, dj, corner: corner2 }
      p.vx = 0
      p.vz = 0
      return
    } else {
      walk.corner = (walk.corner + walk.dir + 4) % 4
    }
  }
  walkTo(p, CORNER(walk.i, walk.j, walk.corner), speed)
  // A word now and then, when the player is close by.
  if (city.chatter <= 0 && distance(p, playerAt(city)) < 9 && city.car < 0 && city.random.next() < dt * 0.4) {
    city.chatter = 14
    const hour = hourOf(city)
    say(city, hour < 5 || hour >= 23 ? 'walkNight' : `walk_${errand?.kind ?? 'about'}`, 'walker')
  }
}

/** Where a passer-by at block (i, j) goes in: the side of the nearest building, or the middle of the block's yard. */
function doorOf(city: City, p: Person, i: number, j: number): Vec {
  const block = blockAt(city.world, i, j)!
  let best: Vec = { x: block.rect.x0 + BLOCK / 2, z: block.rect.z0 + BLOCK / 2 }
  let bestD = Infinity
  for (const b of block.buildings) {
    if (b.kind === 'tree' || b.kind === 'pond' || b.kind === 'crane') continue
    const x = clamp(p.x, b.x0, b.x1)
    const z = clamp(p.z, b.z0, b.z1)
    const d = Math.hypot(x - p.x, z - p.z)
    if (d < bestD) { bestD = d; best = { x: x + Math.sign(p.x - x) * 0.5, z: z + Math.sign(p.z - z) * 0.5 } }
  }
  return best
}

/** How busy the streets are at [hour], 0 to 1 or a little over at the rush hours. */
function crowd(hour: number) {
  if (hour < 5) return 0.25
  if (hour < 6.5) return 0.5
  if (hour < 9.5) return 1.15
  if (hour < 16.5) return 0.85
  if (hour < 19.5) return 1.15
  if (hour < 22.5) return 0.7
  return 0.4
}

/** What a passer-by set out for, by the hour, and where to. */
function pickErrand(city: City): Person['errand'] {
  const hour = hourOf(city)
  const { random } = city
  const roll = random.next()
  const kind: Errand | undefined = hour < 5 ? (roll < 0.5 ? 'home' : undefined)
    : hour < 6.5 ? (roll < 0.4 ? 'jog' : roll < 0.8 ? 'work' : undefined)
    : hour < 9.5 ? (roll < 0.7 ? 'work' : roll < 0.8 ? 'jog' : undefined)
    : hour < 16.5 ? (roll < 0.35 ? 'shop' : roll < 0.45 ? 'work' : undefined)
    : hour < 19.5 ? (roll < 0.6 ? 'home' : roll < 0.75 ? 'shop' : roll < 0.82 ? 'jog' : undefined)
    : hour < 23 ? (roll < 0.4 ? 'bar' : roll < 0.75 ? 'home' : undefined)
    : roll < 0.55 ? 'home' : roll < 0.75 ? 'bar' : undefined
  if (!kind) return undefined
  if (kind === 'jog') return { kind, i: 0, j: 0, corners: 0 }
  // Work, shops and bars downtown; home out in the gangs' parts.
  const blocks = city.world.blocks.filter(b => b.kind === 'city' && (kind === 'home' ? b.turf !== 2 : b.turf === 2))
  if (!blocks.length) return undefined
  const block = random.pick(blocks)
  return { kind, i: block.i, j: block.j, corners: 0 }
}

/** Where a driver is off to at this hour, if anywhere: a crossing downtown of a morning, out of it at evening. */
function pickGoal(city: City): [number, number] | undefined {
  const hour = hourOf(city)
  const commute = (hour > 6 && hour < 9.5) || (hour > 16 && hour < 19.5)
  if (city.random.next() > (commute ? 0.6 : 0.15)) return undefined
  const into = hour < 12
  const blocks = city.world.blocks.filter(b => b.kind === 'city' && (into ? b.turf === 2 : b.turf !== 2))
  if (!blocks.length) return undefined
  const b = city.random.pick(blocks)
  return nearestNode(city.world, b.rect.x0 + BLOCK / 2, b.rect.z1 + ROAD / 2)
}

function nearestWalk(city: City, p: Person): NonNullable<Person['walk']> {
  let [i, j] = blockIndex(p.x, p.z)
  if (!walkable(blockAt(city.world, i, j))) {
    // The nearest block with sidewalks.
    const block = city.world.blocks.filter(walkable).reduce((a, b) => (Math.hypot(b.rect.x0 + BLOCK / 2 - p.x, b.rect.z0 + BLOCK / 2 - p.z) < Math.hypot(a.rect.x0 + BLOCK / 2 - p.x, a.rect.z0 + BLOCK / 2 - p.z) ? b : a))
    i = block.i
    j = block.j
  }
  let corner = 0
  let best = Infinity
  for (let k = 0; k < 4; k++) {
    const d = distance(p, CORNER(i, j, k))
    if (d < best) { best = d; corner = k }
  }
  return { i, j, corner, dir: p.id % 2 ? 1 : -1 }
}

function shoot(city: City, from: Vec & { a?: number }, at: Vec, role: Role, dmg: number, wider = 0) {
  const spread = (role === 'player' ? 0.04 : city.rules.aim + 0.08) + wider
  const angle = Math.atan2(at.z - from.z, at.x - from.x) + (city.random.next() - 0.5) * 2 * spread
  const p = from as Person
  if (role !== 'player') p.cool = 0.9 + city.random.next() * 0.8
  p.a = angle
  city.bullets.push({ x: from.x + Math.cos(angle) * 0.7, z: from.z + Math.sin(angle) * 0.7, dx: Math.cos(angle), dz: Math.sin(angle), life: 0.55, from: role, dmg, lv: p.lv ?? 0 })
  city.fx.push({ x: from.x + Math.cos(angle) * 0.8, z: from.z + Math.sin(angle) * 0.8, y: 1.2, t: 0, life: 0.06, kind: 'flash' })
  // A shot sends people running.
  for (const other of city.people) {
    if (other.role === 'civ' && other.down < 0 && distance(other, from) < 22) {
      other.flee = 4 + city.random.next() * 3
      other.fleeFrom = { x: from.x, z: from.z }
    }
  }
}

/** The player's shot: at the nearest one worth shooting within reach and roughly ahead, else straight on. */
function playerShot(city: City) {
  const p = city.player
  const facing = p.a
  const hostile = (q: Person) => q.down < 0 && q.role !== 'player' && (q.role === 'cop' || q.role === 'gang')
  let best: Person | undefined
  let bestScore = Infinity
  for (const q of city.people) {
    if (q.down >= 0 || q.role === 'player') continue
    const d = distance(p, q)
    if (d > 24) continue
    const off = Math.abs(turn(facing, Math.atan2(q.z - p.z, q.x - p.x)))
    if (off > 0.7) continue
    const score = d + off * 12 - (hostile(q) ? 6 : 0) - (q.mission ? 6 : 0)
    if (score < bestScore) { bestScore = score; best = q }
  }
  const target = best ?? { x: p.x + Math.cos(facing) * 10, z: p.z + Math.sin(facing) * 10 }
  const gun = city.weapon
  if (gun === 'fists') return
  const spec = WEAPONS[gun]
  for (let k = 0; k < spec.pellets; k++) shoot(city, p, target, 'player', spec.dmg, spec.spread)
  city.ammo[gun]--
  if (city.ammo[gun] <= 0) city.weapon = nextWeapon(city)
  if (copNear(city, p, 25)) crime(city, 0.4)
}

/** A punch: whoever stands closest just ahead. */
function punch(city: City) {
  const p = city.player
  const hit = city.people
    .filter(q => q.down < 0 && distance(p, q) < 1.8 && Math.abs(turn(p.a, Math.atan2(q.z - p.z, q.x - p.x))) < 1)
    .sort((a, b) => distance(p, a) - distance(p, b))[0]
  city.fx.push({ x: p.x + Math.cos(p.a) * 0.8, z: p.z + Math.sin(p.a) * 0.8, y: 1.2, t: 0, life: 0.1, kind: hit ? 'spark' : 'flash' })
  if (hit) hurtPerson(city, hit, WEAPONS.fists.dmg, 'player', { x: Math.cos(p.a) * 3, z: Math.sin(p.a) * 3 })
}

/** The next weapon the player has after the one in hand, fists last. */
export function nextWeapon(city: City): Weapon {
  const order: Weapon[] = ['fists', ...GUNS]
  const at = order.indexOf(city.weapon)
  for (let k = 1; k <= order.length; k++) {
    const next = order[(at + k) % order.length]!
    if (next === 'fists' || city.ammo[next] > 0) return next
  }
  return 'fists'
}

/** A gun into the player's hands, with its rounds: in hand at once when only fists were. */
export function giveGun(city: City, weapon: Gun, ammo: number, from: 'found' | 'bought' | Giver) {
  city.ammo[weapon] += ammo
  if (city.weapon === 'fists') city.weapon = weapon
  city.events.push({ kind: 'weapon', weapon, ammo, from })
}

/** Buys [weapon] in the gun shop, if the player stands in it and has the cash. */
export function buy(city: City, weapon: Gun): boolean {
  const price = WEAPONS[weapon].price
  if (!city.shop || city.cash < price) return false
  city.cash -= price
  giveGun(city, weapon, WEAPONS[weapon].ammo, 'bought')
  city.weapon = weapon
  return true
}

function hurtPerson(city: City, p: Person, damage: number, by: Role, push?: Vec) {
  if (p.down >= 0) return
  if (p.role === 'player') {
    p.hp -= damage * city.rules.hurt
    city.calm = 0
    return
  }
  p.hp -= damage
  if (push) { p.vx += push.x; p.vz += push.z }
  if (by === 'player') {
    if (p.role === 'cop') crime(city, 1.5)
    else if (p.role === 'civ' && copNear(city, p)) crime(city, 1)
    else if (p.role === 'gang') {
      // The gang there takes it personally.
      for (const q of city.people) if (q.role === 'gang' && q.gang === p.gang && distance(q, p) < 25) q.angry = true
      if (copNear(city, p)) crime(city, 0.5)
    }
  }
  if (p.role === 'civ') {
    p.flee = 6
    p.fleeFrom = playerAt(city)
  }
  if (p.hp <= 0) {
    p.down = 0
    if (by === 'player' && p.role === 'cop') crime(city, 1.5)
    const drop = p.role === 'gang' ? 15 + city.random.int(30) : p.role === 'civ' && city.random.next() < 0.4 ? 5 + city.random.int(15) : 0
    if (drop) city.pickups.push({ x: p.x, z: p.z, cash: drop, t: 0 })
    // Their gun, now and then, left lying.
    const roll = city.random.next()
    const gun: Gun | undefined = p.role === 'cop' ? (roll < 0.5 ? 'pistol' : undefined) : p.role === 'gang' ? (roll < 0.3 ? 'pistol' : roll < 0.4 ? 'smg' : undefined) : undefined
    if (gun) city.pickups.push({ x: p.x + 0.8, z: p.z, cash: 0, t: 0, weapon: gun, ammo: Math.ceil(WEAPONS[gun].ammo / 2) })
  }
}

// ── The step ────────────────────────────────────────────────────────────────

export function step(city: City, controls: Controls, dt: number) {
  if (city.over) return
  city.time += dt
  city.chatter -= dt
  if (city.ending >= 0) {
    city.ending -= dt
    if (city.ending < 0) {
      city.over = 'WON'
      city.events.push({ kind: 'won' })
      return
    }
  }
  if (city.out) {
    city.out.t -= dt
    if (city.out.t <= 0) comeBack(city)
  } else {
    control(city, controls, dt)
  }
  for (const car of city.cars) {
    if (car.driver === 'player') continue
    if (car.kind === 'heli') {
      hover(city, car, dt)
    } else if (car.kind === 'barrier') {
      drive(city, car, 0, 0, true, dt)
    } else if (car.track && (car.driver === 'civ' || car.driver === 'gang')) {
      highway(city, car, dt)
    } else if (car.driver === 'civ' || car.driver === 'gang' || (car.driver === 'cop' && (!car.chase || starsOf(city.heat) === 0))) {
      if (car.driver === 'cop') car.chase = false
      cruise(city, car, dt)
    } else if (car.driver === 'cop') {
      chase(city, car, dt)
    } else {
      drive(city, car, 0, 0, true, dt)
    }
  }
  escalate(city, dt)
  fireCalls(city, dt)
  tunnels(city)
  bumpCars(city)
  runTrain(city, dt)
  for (const p of city.people) updatePerson(city, p, dt)
  runOver(city)
  flyBullets(city, dt)
  burn(city, dt)
  collect(city, dt)
  watch(city, dt)
  updateMission(city, dt)
  populate(city)
  if (!city.out && city.player.hp <= 0) knockOut(city)
}

function control(city: City, controls: Controls, dt: number) {
  const p = city.player
  const car = playerCar(city)
  city.calm += dt
  if (city.calm > 5 && p.hp < PLAYER_HP) p.hp = Math.min(PLAYER_HP, p.hp + 4 * dt)
  if (controls.swap) city.weapon = nextWeapon(city)
  if (controls.enter) {
    if (car) leaveCar(city, car)
    else enterCar(city)
  }
  const now = playerCar(city)
  if (now) {
    let { throttle, steer } = controls
    if (controls.heading) {
      const amount = Math.min(1, Math.hypot(controls.heading.x, controls.heading.z))
      if (amount > 0.15) {
        const off = turn(now.a, Math.atan2(controls.heading.z, controls.heading.x))
        const forward = now.vx * Math.cos(now.a) + now.vz * Math.sin(now.a)
        if (Math.abs(off) > 2.4 && forward < 3) {
          throttle = -amount
          steer = -Math.sign(off)
        } else {
          throttle = amount * (Math.abs(off) > 1.4 && forward > 10 ? 0.2 : 1)
          steer = clamp(off * 2.2, -1, 1)
        }
      } else {
        throttle = 0
        steer = 0
      }
    }
    drive(city, now, throttle, steer, controls.handbrake && !ARMED(now.kind), dt)
    p.x = now.x
    p.z = now.z
    p.a = now.a
    now.cool = (now.cool ?? 0) - dt
    if (controls.fire && ARMED(now.kind) && now.cool <= 0 && !now.wreck) {
      const c = Math.cos(now.a)
      const s = Math.sin(now.a)
      const reach = CARS[now.kind].length / 2 + 0.6
      if (now.kind === 'tank') {
        now.cool = 1.1
        city.bullets.push({ x: now.x + c * reach, z: now.z + s * reach, dx: c, dz: s, life: 0.9, from: 'player', dmg: 0, kind: 'shell', lv: now.lv })
        city.fx.push({ x: now.x + c * reach, z: now.z + s * reach, y: 2, t: 0, life: 0.12, kind: 'flash' })
        now.vx -= c * 2
        now.vz -= s * 2
      } else {
        now.cool = 0.05
        const wobble = (city.random.next() - 0.5) * 0.12
        city.bullets.push({ x: now.x + c * reach, z: now.z + s * reach, dx: Math.cos(now.a + wobble), dz: Math.sin(now.a + wobble), life: 0.4, from: 'player', dmg: 0, kind: 'water', lv: now.lv })
      }
    }
  } else {
    // A finger's stick walks the way it points; keys steer like a tank: turn, then forward or back.
    const length = Math.hypot(controls.moveX, controls.moveZ)
    let pace = 0
    if (length > 0.1) {
      p.a = Math.atan2(controls.moveZ, controls.moveX)
      pace = Math.min(1, length) * PLAYER_SPEED
    } else {
      p.a += controls.steer * TURN * dt
      pace = controls.throttle > 0 ? controls.throttle * PLAYER_SPEED : controls.throttle * BACKWARDS
    }
    const sprinting = controls.sprint && pace > 0 && city.breath > 0
    if (sprinting) {
      pace *= SPRINT
      city.breath = Math.max(0, city.breath - 28 * dt)
    } else {
      city.breath = Math.min(BREATH, city.breath + (pace ? 12 : 20) * dt)
    }
    // In the air it keeps the way it jumped; under a parachute it drifts where it is steered.
    if (city.chute && p.y > 0) {
      p.vx = Math.cos(p.a) * Math.max(pace, 3)
      p.vz = Math.sin(p.a) * Math.max(pace, 3)
      p.vy = -3.5
    }
    if (p.y <= 0) {
      p.vx = Math.cos(p.a) * pace
      p.vz = Math.sin(p.a) * pace
      if (controls.jump) p.vy = JUMP
    }
    if (p.y > 0 || p.vy > 0) {
      p.vy -= GRAVITY * dt
      p.y += p.vy * dt
      if (p.y <= 0) {
        p.y = 0
        p.vy = 0
        if (city.chute) {
          city.chute = false
          // Down in the sea: no one taught you to swim.
          if (groundAt(city.world, p.x, p.z) === WATER) {
            city.events.push({ kind: 'quip', key: 'swim', who: 'you' })
            p.hp = 0
          }
        }
      }
    }
    p.x += p.vx * dt
    p.z += p.vz * dt
    p.stride += Math.hypot(p.vx, p.vz) * dt
    fixPerson(city, p)
    p.cool -= dt
    if (controls.fire && p.cool <= 0) {
      p.cool = WEAPONS[city.weapon].cool
      if (city.weapon === 'fists') punch(city)
      else playerShot(city)
    }
    // Out of the way of cars standing about.
    for (const other of city.cars) {
      const c = Math.cos(other.a)
      const s = Math.sin(other.a)
      const ahead = (p.x - other.x) * c + (p.z - other.z) * s
      const aside = -(p.x - other.x) * s + (p.z - other.z) * c
      const spec = CARS[other.kind]
      const ox = spec.length / 2 + 0.4 - Math.abs(ahead)
      const oz = spec.width / 2 + 0.4 - Math.abs(aside)
      if (ox > 0 && oz > 0) {
        if (ox < oz) { p.x += c * ox * Math.sign(ahead); p.z += s * ox * Math.sign(ahead) } else { p.x += -s * oz * Math.sign(aside); p.z += c * oz * Math.sign(aside) }
      }
    }
  }
}

function enterCar(city: City) {
  const p = city.player
  const car = city.cars.filter(c => !c.wreck && c.burning < 0 && (c.alt ?? 0) < 1 && Math.abs(c.lv - p.lv) < 2 && distance(c, p) < ENTER + CARS[c.kind].length / (c.kind === 'boat' ? 2 : 4)).sort((a, b) => distance(a, p) - distance(b, p))[0]
  if (!car) return
  if (car.driver !== 'none') {
    // Pulled out of their seat: a driver runs off, a cop stays to arrest.
    const role: Role = car.driver === 'cop' ? 'cop' : car.driver === 'gang' ? 'gang' : 'civ'
    const out = addPerson(city, role, { x: car.x - Math.sin(car.a) * 2.2, z: car.z + Math.cos(car.a) * 2.2 }, role === 'gang' ? (turfAt(city.world, car.x) === 1 ? 1 : 0) : -1)
    fixPerson(city, out)
    if (role === 'civ') { out.flee = 6; out.fleeFrom = { x: car.x, z: car.z }; say(city, 'carjack', 'civ') }
    if (role === 'gang') out.angry = true
    if (role === 'cop') crime(city, 2)
    else if (copNear(city, car)) crime(city, 1)
  } else if (car.kind === 'police') {
    crime(city, 1)
  } else if (car.kind === 'tank') {
    // The army notices.
    crime(city, STARS[2])
    city.events.push({ kind: 'quip', key: 'tank', who: 'you' })
  } else if (car.kind === 'fire') {
    crime(city, 1)
    city.events.push({ kind: 'quip', key: 'fire', who: 'you' })
  } else if (car.kind === 'plane') {
    city.events.push({ kind: 'quip', key: 'plane', who: 'you' })
  }
  car.driver = 'player'
  car.route = undefined
  car.track = undefined
  car.chase = false
  city.car = car.id
}

function leaveCar(city: City, car: Car) {
  const p = city.player
  const spec = CARS[car.kind]
  if ((car.alt ?? 0) > 1) {
    // Out of a plane in the air: on a parachute, and the plane goes on alone.
    p.x = car.x
    p.z = car.z
    p.y = car.alt!
    p.vy = 0
    p.lv = 0
    city.chute = true
    car.driver = 'none'
    city.car = -1
    city.events.push({ kind: 'quip', key: 'chute', who: 'you' })
    return
  }
  if (car.kind === 'boat') {
    // Off a boat only onto land: there is no swimming.
    for (let r = 2.5; r <= 7; r += 1.5) {
      for (let k = 0; k < 12; k++) {
        const x = car.x + Math.cos((k / 12) * Math.PI * 2) * r
        const z = car.z + Math.sin((k / 12) * Math.PI * 2) * r
        if (groundAt(city.world, x, z) === WATER || collide(city.world, x, z, 0.4).hit) continue
        p.x = x
        p.z = z
        car.driver = 'none'
        city.car = -1
        return
      }
    }
    city.events.push({ kind: 'quip', key: 'swim', who: 'you' })
    return
  }
  for (const side of [-1, 1]) {
    const x = car.x + Math.sin(car.a) * (spec.width / 2 + 0.8) * side
    const z = car.z - Math.cos(car.a) * (spec.width / 2 + 0.8) * side
    const push = collideAt(city.world, x, z, 0.4, car.lv)
    if (!push.hit || side === 1) {
      p.x = push.x
      p.z = push.z
      p.lv = car.lv
      break
    }
  }
  car.driver = 'none'
  city.car = -1
}

function bumpCars(city: City) {
  const cars = city.cars
  for (let m = 0; m < cars.length; m++) {
    const a = cars[m]!
    for (let n = m + 1; n < cars.length; n++) {
      const b = cars[n]!
      if (Math.abs(a.x - b.x) > 10 || Math.abs(a.z - b.z) > 10) continue
      if ((a.alt ?? 0) > 1 || (b.alt ?? 0) > 1 || Math.abs(a.lv - b.lv) > 2) continue
      const sa = CARS[a.kind]
      const sb = CARS[b.kind]
      const ma = sa.mass ?? 1
      const mb = sb.mass ?? 1
      const ra = sa.width / 2 + 0.1
      const rb = sb.width / 2 + 0.1
      for (const ea of [1, -1]) {
        for (const eb of [1, -1]) {
          const ax = a.x + Math.cos(a.a) * (sa.length / 2 - ra) * ea
          const az = a.z + Math.sin(a.a) * (sa.length / 2 - ra) * ea
          const bx = b.x + Math.cos(b.a) * (sb.length / 2 - rb) * eb
          const bz = b.z + Math.sin(b.a) * (sb.length / 2 - rb) * eb
          const dx = bx - ax
          const dz = bz - az
          const d = Math.hypot(dx, dz)
          const overlap = ra + rb - d
          if (overlap <= 0 || d < 1e-6) continue
          const nx = dx / d
          const nz = dz / d
          const wa = (a.wreck ? 0.5 : 1) * mb / ((a.wreck ? 0.5 : 1) * mb + ma)
          a.x -= nx * overlap * wa
          a.z -= nz * overlap * wa
          b.x += nx * overlap * (1 - wa)
          b.z += nz * overlap * (1 - wa)
          const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
          if (closing <= 0) continue
          const impulse = closing * 1.3
          a.vx -= nx * impulse * mb / (ma + mb)
          a.vz -= nz * impulse * mb / (ma + mb)
          b.vx += nx * impulse * ma / (ma + mb)
          b.vz += nz * impulse * ma / (ma + mb)
          // A heavy one hurts a light one more, and a tank crushes what it rolls into.
          hurtCar(city, a, (closing - 8) * 2 * Math.min(4, mb / ma) * (sa.armor ?? 1))
          hurtCar(city, b, (closing - 8) * 2 * Math.min(4, ma / mb) * (sb.armor ?? 1))
          if (a.kind === 'tank' && a.driver === 'player') hurtCar(city, b, closing * 6 + 4)
          if (b.kind === 'tank' && b.driver === 'player') hurtCar(city, a, closing * 6 + 4)
          if (closing > 6 && (a.driver === 'player' || b.driver === 'player')) {
            const other = a.driver === 'player' ? b : a
            if (other.kind === 'police') crime(city, 1)
            if (other.driver === 'civ') other.stuck = 0
          }
        }
      }
    }
  }
}

/** People in the way of a moving car: knocked down when it is fast, pushed aside when not. */
function runOver(city: City) {
  const everyone = city.car < 0 && !city.out ? [...city.people, city.player] : city.people
  for (const car of city.cars) {
    const speed = speedOf(car)
    if (speed < 1 || (car.alt ?? 0) > 1.5) continue
    const spec = CARS[car.kind]
    const c = Math.cos(car.a)
    const s = Math.sin(car.a)
    for (const p of everyone) {
      if (p.down >= 0 || p.y > 0.6 || Math.abs(p.lv - car.lv) > 1.5) continue
      const ahead = (p.x - car.x) * c + (p.z - car.z) * s
      const aside = -(p.x - car.x) * s + (p.z - car.z) * c
      if (Math.abs(ahead) > spec.length / 2 + 0.4 || Math.abs(aside) > spec.width / 2 + 0.4) continue
      if (speed > 5) {
        hurtPerson(city, p, speed * 2.5, car.driver === 'player' ? 'player' : 'civ', { x: car.vx * 0.7, z: car.vz * 0.7 })
        car.vx *= 0.85
        car.vz *= 0.85
        if (car.driver === 'civ') car.stuck = 0
      }
      // Pushed out sideways.
      const out = Math.sign(aside) || 1
      const by = spec.width / 2 + 0.45 - Math.abs(aside)
      p.x += -s * by * out
      p.z += c * by * out
    }
  }
}

function flyBullets(city: City, dt: number) {
  const everyone = city.car < 0 && !city.out ? [...city.people, city.player] : city.people
  city.bullets = city.bullets.filter(bullet => {
    const steps = 4
    for (let k = 0; k < steps; k++) {
      bullet.x += (bullet.dx * 70 * dt) / steps
      bullet.z += (bullet.dz * 70 * dt) / steps
      const ground = groundAt(city.world, bullet.x, bullet.z)
      const lv = bullet.lv ?? 0
      const wall = lv >= STEP ? collideAt(city.world, bullet.x, bullet.z, 0.05, lv).hit : (ground !== WATER && ground !== HILL && collideAt(city.world, bullet.x, bullet.z, 0.05, lv).hit) || ground === HILL
      if (wall) {
        if (bullet.kind === 'shell') blast(city, bullet, 7, bullet.from)
        else city.fx.push({ x: bullet.x, z: bullet.z, y: 1.2, t: 0, life: 0.15, kind: bullet.kind === 'water' ? 'splash' : 'spark' })
        if (bullet.kind === 'water') douse(city, bullet.x, bullet.z)
        return false
      }
      for (const p of everyone) {
        if (p.down >= 0 || p.role === bullet.from || (bullet.from === 'player' && p.role === 'player') || Math.abs(p.lv - (bullet.lv ?? 0)) > 3) continue
        if (Math.hypot(p.x - bullet.x, p.z - bullet.z) < (bullet.kind === 'water' ? 1 : 0.6)) {
          if (bullet.kind === 'shell') blast(city, bullet, 7, bullet.from)
          else if (bullet.kind === 'water') {
            // Knocked flat by the hose, now and then.
            p.vx += bullet.dx * 4
            p.vz += bullet.dz * 4
            if (city.random.next() < 0.08) hurtPerson(city, p, 2, bullet.from, { x: bullet.dx * 3, z: bullet.dz * 3 })
            if (p.role === 'civ') { p.flee = 4; p.fleeFrom = { x: bullet.x - bullet.dx * 5, z: bullet.z - bullet.dz * 5 } }
          } else hurtPerson(city, p, bullet.dmg, bullet.from, { x: bullet.dx * 2, z: bullet.dz * 2 })
          return false
        }
      }
      for (const car of city.cars) {
        if (car.driver === 'player' && bullet.from === 'player') continue
        if ((car.alt ?? 0) > 3 && !(car.kind === 'heli' && bullet.from === 'player')) continue
        if ((car.alt ?? 0) <= 3 && Math.abs(car.lv - (bullet.lv ?? 0)) > 3) continue
        const spec = CARS[car.kind]
        const c = Math.cos(car.a)
        const s = Math.sin(car.a)
        const ahead = (bullet.x - car.x) * c + (bullet.z - car.z) * s
        const aside = -(bullet.x - car.x) * s + (bullet.z - car.z) * c
        if (Math.abs(ahead) < spec.length / 2 && Math.abs(aside) < spec.width / 2) {
          if (bullet.kind === 'shell') {
            blast(city, bullet, 7, bullet.from)
            return false
          }
          if (bullet.kind === 'water') {
            // The hose puts a burning car out.
            if (car.burning >= 0) { car.burning = -1; car.hp = Math.max(car.hp, 1) }
            city.fx.push({ x: bullet.x, z: bullet.z, y: 1, t: 0, life: 0.3, kind: 'splash' })
            return false
          }
          hurtCar(city, car, bullet.dmg * 0.35 * (spec.armor ?? 1))
          if (car.driver === 'player' && car.kind !== 'tank') hurtPerson(city, city.player, bullet.dmg * 0.3, bullet.from)
          if (bullet.from === 'player' && car.kind === 'police') crime(city, 0.5)
          city.fx.push({ x: bullet.x, z: bullet.z, y: 1, t: 0, life: 0.12, kind: 'spark' })
          return false
        }
      }
    }
    bullet.life -= dt
    return bullet.life > 0
  })
}

/** A shell going off: people and cars round about hurt and thrown. */
function blast(city: City, at: Vec, radius: number, by: Role) {
  city.fx.push({ x: at.x, z: at.z, y: 1, t: 0, life: 0.8, kind: 'boom' })
  for (const p of [...city.people, ...(city.car < 0 ? [city.player] : [])]) {
    const d = distance(p, at)
    if (d > radius || (p === city.player && by === 'player' && d > radius * 0.6)) continue
    hurtPerson(city, p, 110 * (1 - d / radius), by, { x: ((p.x - at.x) / (d || 1)) * 9, z: ((p.z - at.z) / (d || 1)) * 9 })
  }
  for (const car of city.cars) {
    const d = distance(car, at)
    if (d > radius + 1 || car.driver === 'player') continue
    hurtCar(city, car, 260 * (1 - d / (radius + 1)))
    car.vx += ((car.x - at.x) / (d || 1)) * 8
    car.vz += ((car.z - at.z) / (d || 1)) * 8
  }
  for (const p of city.people) if (p.role === 'civ' && distance(p, at) < 40) { p.flee = 6; p.fleeFrom = { x: at.x, z: at.z } }
  if (by === 'player') crime(city, copNear(city, at, 60) ? 2 : 0.6)
}

function burn(city: City, dt: number) {
  for (const car of city.cars) {
    if (car.burning < 0 || car.wreck) continue
    car.burning -= dt
    if (city.random.next() < dt * 12) city.fx.push({ x: car.x + (city.random.next() - 0.5) * 2, z: car.z + (city.random.next() - 0.5) * 2, y: 1.5, t: 0, life: 0.6, kind: 'fire' })
    if (car.burning > 0) continue
    // It blows: everything near is hurt and thrown.
    car.wreck = true
    car.hp = 0
    if (car.driver === 'cop' || car.driver === 'civ' || car.driver === 'gang') car.driver = 'none'
    city.fx.push({ x: car.x, z: car.z, y: 1, t: 0, life: 0.8, kind: 'boom' })
    for (const p of [...city.people, city.player]) {
      const d = distance(p, car)
      if (d > 7) continue
      const inside = p === city.player && city.car === car.id
      hurtPerson(city, p, inside ? 200 : 90 * (1 - d / 7), 'civ', { x: ((p.x - car.x) / (d || 1)) * 8, z: ((p.z - car.z) / (d || 1)) * 8 })
    }
    for (const other of city.cars) {
      const d = distance(other, car)
      if (other === car || d > 8) continue
      hurtCar(city, other, 60 * (1 - d / 8))
      other.vx += ((other.x - car.x) / (d || 1)) * 6
      other.vz += ((other.z - car.z) / (d || 1)) * 6
    }
    for (const p of city.people) {
      if (p.role === 'civ' && distance(p, car) < 30) { p.flee = 6; p.fleeFrom = { x: car.x, z: car.z } }
    }
    if (city.car === car.id) leaveCar(city, car)
  }
  for (const fx of city.fx) fx.t += dt
  city.fx = city.fx.filter(fx => fx.t < fx.life)
  // Smoke from a car badly hurt.
  for (const car of city.cars) {
    if (!car.wreck && car.hp < CARS[car.kind].hp * 0.35 && city.random.next() < dt * 6) city.fx.push({ x: car.x, z: car.z, y: 1.5, t: 0, life: 1.2, kind: 'smoke' })
  }
}

function collect(city: City, dt: number) {
  if (city.out) return
  const at = playerAt(city)
  city.pickups = city.pickups.filter(pickup => {
    if (distance(pickup, at) > (city.car >= 0 ? 2.5 : 1.4)) return true
    if (pickup.weapon) {
      giveGun(city, pickup.weapon, pickup.ammo ?? WEAPONS[pickup.weapon].ammo, 'found')
      return false
    }
    city.cash += pickup.cash
    city.events.push({ kind: 'cash', amount: pickup.cash })
    return false
  })
  // Guns lying about, on foot only; back a while after they were taken.
  city.world.stashes.forEach((stash, k) => {
    if (city.stashes[k]! > 0) {
      city.stashes[k] = Math.max(0, city.stashes[k]! - dt)
      return
    }
    if (city.car < 0 && distance(stash, at) < 1.6) {
      city.stashes[k] = STASH_BACK
      giveGun(city, stash.weapon, WEAPONS[stash.weapon].ammo, 'found')
    }
  })
  city.shop = city.car < 0 && distance(city.world.gunshop, at) < 3.5
  // The spray shop: a car driven in comes out another colour, and the police lose it.
  const car = playerCar(city)
  city.sprayCool -= dt
  if (car && city.sprayCool <= 0 && distance(car, city.world.spray) < 5 && city.heat > 0) {
    city.heat = 0
    city.sprayCool = 20
    const cost = Math.min(city.cash, 50)
    city.cash -= cost
    car.color = city.random.pick(CIVIL_COLORS.filter(color => color !== car.color))
    for (const other of city.cars) if (other.driver === 'cop') other.chase = false
    city.events.push({ kind: 'spray' })
  }
}

/** The police watching: seen, the heat stays; unseen long enough, it cools a star at a time. */
function watch(city: City, dt: number) {
  const stars = starsOf(city.heat)
  if (!stars || city.out) {
    city.arrest = 0
    city.unseen = 0
    if (!stars) city.heat = Math.max(0, city.heat - dt * 0.1)
    return
  }
  const at = playerAt(city)
  const seen = city.people.some(p => p.role === 'cop' && p.down < 0 && distance(p, at) < SEE * 0.6 && clearLine(city.world, p, at))
    || city.cars.some(car => car.driver === 'cop' && distance(car, at) < SEE && clearLine(city.world, car, at))
  const overhead = city.cars.some(car => car.kind === 'heli' && !car.wreck && car.hp > 0 && distance(car, at) < 60)
  if (seen || overhead) {
    city.unseen = 0
    city.lastSeen = { x: at.x, z: at.z }
  } else city.unseen += dt
  if (city.unseen > city.rules.cool) {
    city.unseen = 0
    city.heat = stars > 1 ? STARS[stars - 2]! : 0
  }
  // Held by a cop long enough: arrested.
  const car = playerCar(city)
  const reach = car ? 3 : 1.6
  const held = (!car || speedOf(car) < 2) && city.people.some(p => p.role === 'cop' && p.down < 0 && distance(p, at) < reach)
  city.arrest = held ? city.arrest + dt : Math.max(0, city.arrest - dt * 2)
  if (city.arrest > (car ? 1.6 : 1.1)) {
    city.out = { kind: 'arrested', t: 2.5 }
    city.arrest = 0
    if (car) leaveCar(city, car)
    city.events.push({ kind: 'arrested' })
    if (city.mission) finishMission(city, false)
  }
  // Police cars sent while there are fewer than the stars call for.
  city.copClock -= dt
  const chasing = city.cars.filter(c => c.kind === 'police' && (c.driver === 'cop' || c.driver === 'none') && !c.wreck && distance(c, at) < 160).length
  if (city.copClock <= 0 && chasing < city.rules.copCars[stars]!) {
    city.copClock = 4
    // Sent to where the player was last seen, not where they are.
    const lane = lanePoint(city.world, city.random, city.lastSeen, 60, 110)
    if (distance(lane, at) > 55) {
      const cop = addCar(city, 'police', lane.x, lane.z, lane.a, 'cop', '#f2f2f2')
      cop.chase = true
    }
  }
}

function knockOut(city: City) {
  city.out = { kind: 'ko', t: 2.5 }
  const car = playerCar(city)
  if (car) leaveCar(city, car)
  city.player.down = 0
  city.events.push({ kind: 'ko' })
  if (city.mission) finishMission(city, false)
}

function comeBack(city: City) {
  const kind = city.out!.kind
  city.out = null
  city.lives--
  city.cash -= Math.min(city.cash, kind === 'ko' ? 100 : 150)
  city.heat = 0
  city.unseen = 0
  for (const car of city.cars) if (car.driver === 'cop') car.chase = false
  for (const p of city.people) p.angry = p.angry && p.mission
  if (city.lives <= 0) {
    city.over = 'LOST'
    city.events.push({ kind: 'lost' })
    return
  }
  // Out of the hospital or the station with empty pockets: no guns.
  city.ammo = { pistol: 0, smg: 0, shotgun: 0 }
  city.weapon = 'fists'
  // The heavy hardware goes home.
  city.cars = city.cars.filter(car => !(car.mission && (car.kind === 'heli' || car.kind === 'barrier' || (car.kind === 'tank' && car.driver === 'cop') || (car.kind === 'police' && !city.mission))))
  const back = kind === 'ko' ? city.world.hospital : city.world.station
  const p = city.player
  p.x = back.x
  p.z = back.z + 2
  p.lv = 0
  p.hp = PLAYER_HP
  p.down = -1
  p.vx = 0
  p.vz = 0
}

// ── Coming and going ────────────────────────────────────────────────────────

/** Fills the streets round the player and clears them far away, as only what is near matters. */
function populate(city: City) {
  const at = playerAt(city)
  const far = 115
  city.cars = city.cars.filter(car => car.driver === 'player' || car.mission || distance(car, at) < far + (car.wreck ? 0 : 30))
  city.people = city.people.filter(p => !p.gone && (p.mission || distance(p, at) < far) && !(p.down > 25 && distance(p, at) > 40))
  city.pickups = city.pickups.filter(pickup => distance(pickup, at) < far)
  const { random, rules } = city
  const traffic = city.cars.filter(car => car.spot === undefined && !car.track && (car.driver === 'civ' || car.driver === 'gang' || (car.driver === 'none' && !car.mission))).length
  // Vehicles out of the ordinary stand in their places again once the last one is gone.
  city.world.vehicles.forEach((v, k) => {
    if (distance(v, at) > 105 || city.cars.some(car => car.spot === k)) return
    if (city.cars.some(car => distance(car, v) < 7)) return
    const car = addCar(city, v.kind, v.x, v.z, v.a, 'none', v.kind === 'fire' ? '#c8281e' : v.kind === 'tank' ? '#4f5d3a' : v.kind === 'plane' ? '#e8e8e8' : '#f0f0f0')
    car.spot = k
    car.alt = 0
  })
  if (traffic < rules.traffic * Math.min(1.1, crowd(hourOf(city)))) {
    const lane = lanePoint(city.world, random, at, 48, 100)
    const parked = random.next() < 0.3
    const turf = turfAt(city.world, lane.x)
    const gang = turf !== 2 && random.next() < 0.25
    const kind: CarKind = random.pick(['compact', 'sedan', 'sedan', 'van', 'sports'] as const)
    const color = gang ? (turf === 0 ? '#e8743b' : '#9b5cf0') : random.pick(CIVIL_COLORS)
    const car = addCar(city, kind, lane.x, lane.z, lane.a, parked ? 'none' : gang ? 'gang' : 'civ', color)
    if (parked) {
      // At the kerb, not in the lane.
      car.x -= Math.sin(lane.a) * PARKED
      car.z += Math.cos(lane.a) * PARKED
    } else {
      if (!gang) car.goal = pickGoal(city)
      car.route = { from: lane.from, to: lane.to, next: pickNext(city, lane.from, lane.to, car.goal) }
      const speed = car.pace * 0.7
      car.vx = Math.cos(lane.a) * speed
      car.vz = Math.sin(lane.a) * speed
    }
  }
  // Traffic on the highways, when the player is near one.
  if (city.world.highways.length && city.cars.filter(car => car.track).length < 8 && random.next() < 0.25) {
    const road = random.int(city.world.highways.length)
    const way = city.world.highways[road]!
    const k = 8 + random.int(Math.max(1, way.line.length - 16))
    const p = way.line[k]!
    const d = distance(p, at)
    if (d > 50 && d < 105 && !city.cars.some(car => distance(car, p) < 14 && Math.abs(car.lv - way.y[k]!) < 2)) {
      const dir: 1 | -1 = random.next() < 0.5 ? 1 : -1
      const laneOf: 0 | 1 = random.next() < 0.5 ? 0 : 1
      const car = addCar(city, random.pick(['compact', 'sedan', 'sedan', 'van', 'sports'] as const), p.x, p.z, 0, 'civ', random.pick(CIVIL_COLORS))
      car.pace = 12 + random.next() * 3
      outOfTunnel(city, car, road, k, dir, laneOf)
      car.track = { road, link: -1, at: k, dir, lane: laneOf }
      car.vx *= 18 / speedOf(car)
      car.vz *= 18 / speedOf(car)
    }
  }
  const walkers = city.people.filter(p => p.role === 'civ').length
  if (walkers < rules.walkers * crowd(hourOf(city))) {
    const spot = sidewalkPoint(city.world, random, at, 35, 90)
    const p = addPerson(city, 'civ', spot)
    p.walk = nearestWalk(city, p)
    p.errand = pickErrand(city)
    if (p.errand?.kind === 'jog') p.shirt = random.pick(['#ff4fd8', '#3bff6a', '#ffd60a', '#3bd1ff'])
  }
  // Each gang hangs about its own turf.
  const turf = turfAt(city.world, at.x)
  if (turf !== 2 && city.people.filter(p => p.role === 'gang' && !p.mission).length < 6) {
    const spot = sidewalkPoint(city.world, random, at, 40, 90, turf as Turf)
    for (let k = random.between(2, 4); k > 0; k--) {
      const member = addPerson(city, 'gang', { x: spot.x + (random.next() - 0.5) * 4, z: spot.z + (random.next() - 0.5) * 4 }, turf as 0 | 1)
      member.home = { x: member.x, z: member.z }
      fixPerson(city, member)
    }
  }
  // A patrol now and then, even with no heat.
  if (!city.cars.some(car => car.kind === 'police' && car.driver === 'cop') && random.next() < 0.01) {
    const lane = lanePoint(city.world, random, at, 80, 130)
    const cop = addCar(city, 'police', lane.x, lane.z, lane.a, 'cop', '#f2f2f2')
    cop.route = { from: lane.from, to: lane.to, next: pickNext(city, lane.from, lane.to) }
  }
}

