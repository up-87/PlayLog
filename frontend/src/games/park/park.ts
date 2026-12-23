import type { Level } from '../registry'
import { Random } from '../random'
import { addPiece, type Coaster, coasterCost, COASTERS, type CoasterType, endOf, type Ground, type LaidKind, mirrorTrack, newCoaster, pieceCost, readTrack, removeLast, testRun, trackTiles } from './coaster'
import type { Layout } from './layouts'

/**
 * Thrill Acres: a park on a square of land dealt from the seed. Paths, rides, stalls, scenery and
 * staff are bought and put down; guests come in through the gate, pay, ride, eat, and leave happy
 * or not. Money comes and goes by the month. This file holds the park and what one builds in it;
 * guests.ts moves the people, coaster.ts runs the roller coasters.
 */

export const SIZE = 40

/** Grass and sand to build on, paths, water, and land beyond the park's fence ('out'). */
export type Tile = 'grass' | 'sand' | 'path' | 'water' | 'out'

export type RideKind = 'carousel' | 'wheel' | 'cups' | 'bumper' | 'swings' | 'ghost' | 'slide' | 'ship' | 'octopus' | 'scrambler' | 'sky' | 'flipper' | 'pendulum' | 'tower'
export type StallKind = 'burger' | 'drinks' | 'icecream' | 'balloons' | 'toilets'
export type Theme = 'pirate' | 'western' | 'castle' | 'space' | 'garden' | 'seaside'
export const THEMES: Theme[] = ['pirate', 'western', 'castle', 'space', 'garden', 'seaside']
export type SceneryKind =
  | 'tree' | 'pine' | 'flowers' | 'bench' | 'bin' | 'lamp' | 'fountain' | 'hedge'
  | 'palm' | 'cannon' | 'chest' | 'mast'
  | 'cactus' | 'wagon' | 'saloon' | 'windmill'
  | 'wall' | 'turret' | 'banner' | 'knight'
  | 'rocket' | 'dish' | 'crystal' | 'planet'
  | 'pagoda' | 'lantern' | 'blossom' | 'bamboo'
  | 'parasol' | 'lighthouse' | 'anchor' | 'hut'
export type StaffKind = 'handyman' | 'mechanic' | 'entertainer'

export type RideSpec = { w: number; d: number; cost: number; price: number; capacity: number; cycle: number; excitement: number; intensity: number; nausea: number; running: number; colors: [string, string] }
export const RIDES: Record<RideKind, RideSpec> = {
  carousel: { w: 3, d: 3, cost: 1500, price: 2, capacity: 12, cycle: 20, excitement: 3.2, intensity: 1.2, nausea: 0.8, running: 60, colors: ['#ff6b9a', '#ffd23f'] },
  wheel: { w: 3, d: 2, cost: 2600, price: 3, capacity: 16, cycle: 32, excitement: 3.8, intensity: 1.5, nausea: 0.6, running: 80, colors: ['#4aa8ff', '#ffffff'] },
  cups: { w: 3, d: 3, cost: 2200, price: 2, capacity: 12, cycle: 22, excitement: 4.2, intensity: 3.4, nausea: 6.2, running: 70, colors: ['#9b7bff', '#ff9fd6'] },
  bumper: { w: 4, d: 4, cost: 3200, price: 3, capacity: 10, cycle: 30, excitement: 4.6, intensity: 2.6, nausea: 1.5, running: 90, colors: ['#ff4a4a', '#3ddc84'] },
  ship: { w: 3, d: 4, cost: 3800, price: 4, capacity: 16, cycle: 26, excitement: 5.4, intensity: 5.6, nausea: 4.4, running: 110, colors: ['#c98a2a', '#b5482f'] },
  tower: { w: 2, d: 2, cost: 5200, price: 5, capacity: 8, cycle: 18, excitement: 6.2, intensity: 8.1, nausea: 3.2, running: 140, colors: ['#e8e8e8', '#ff4a4a'] },
  swings: { w: 3, d: 3, cost: 2400, price: 3, capacity: 12, cycle: 24, excitement: 4.4, intensity: 3.2, nausea: 2.6, running: 70, colors: ['#ffd23f', '#4aa8ff'] },
  ghost: { w: 3, d: 3, cost: 2800, price: 3, capacity: 10, cycle: 30, excitement: 4.0, intensity: 1.8, nausea: 0.4, running: 60, colors: ['#5a3a7a', '#8fd16a'] },
  slide: { w: 2, d: 2, cost: 1200, price: 1, capacity: 6, cycle: 14, excitement: 2.8, intensity: 1.6, nausea: 0.8, running: 35, colors: ['#ff4a4a', '#ffffff'] },
  octopus: { w: 3, d: 3, cost: 3400, price: 3, capacity: 16, cycle: 24, excitement: 5.0, intensity: 4.8, nausea: 5.4, running: 100, colors: ['#9b7bff', '#3ddc84'] },
  scrambler: { w: 3, d: 3, cost: 3000, price: 3, capacity: 12, cycle: 22, excitement: 4.8, intensity: 4.4, nausea: 5.8, running: 90, colors: ['#ff9f43', '#2ed1a2'] },
  sky: { w: 2, d: 2, cost: 3600, price: 3, capacity: 12, cycle: 34, excitement: 4.2, intensity: 1.2, nausea: 0.3, running: 80, colors: ['#4aa8ff', '#e8e8e8'] },
  flipper: { w: 3, d: 2, cost: 4600, price: 5, capacity: 12, cycle: 24, excitement: 6.4, intensity: 8.4, nausea: 6.8, running: 130, colors: ['#ff4a8a', '#ffd23f'] },
  pendulum: { w: 3, d: 3, cost: 6400, price: 6, capacity: 16, cycle: 28, excitement: 7.2, intensity: 7.8, nausea: 5.2, running: 160, colors: ['#30d8c0', '#ff4a4a'] },
}
export type StallSpec = { cost: number; price: number; need?: 'hunger' | 'thirst' | 'bladder'; running: number; color: string; litter: boolean }
export const STALLS: Record<StallKind, StallSpec> = {
  burger: { cost: 400, price: 3, need: 'hunger', running: 30, color: '#e8803a', litter: true },
  drinks: { cost: 350, price: 2, need: 'thirst', running: 25, color: '#3aa0e8', litter: true },
  icecream: { cost: 380, price: 2, need: 'hunger', running: 25, color: '#ff9fd6', litter: true },
  balloons: { cost: 300, price: 2, running: 15, color: '#ff4a4a', litter: false },
  toilets: { cost: 500, price: 0, need: 'bladder', running: 30, color: '#8ac4d0', litter: false },
}
export const SCENERY: Record<SceneryKind, { cost: number; beauty: number; theme?: Theme }> = {
  tree: { cost: 30, beauty: 2 }, pine: { cost: 30, beauty: 2 }, flowers: { cost: 20, beauty: 3 }, bench: { cost: 40, beauty: 1 },
  bin: { cost: 30, beauty: 0 }, lamp: { cost: 40, beauty: 1 }, fountain: { cost: 250, beauty: 6 }, hedge: { cost: 15, beauty: 1 },
  palm: { cost: 50, beauty: 3, theme: 'pirate' }, cannon: { cost: 80, beauty: 2, theme: 'pirate' }, chest: { cost: 60, beauty: 2, theme: 'pirate' }, mast: { cost: 120, beauty: 3, theme: 'pirate' },
  cactus: { cost: 40, beauty: 2, theme: 'western' }, wagon: { cost: 90, beauty: 2, theme: 'western' }, saloon: { cost: 200, beauty: 4, theme: 'western' }, windmill: { cost: 140, beauty: 3, theme: 'western' },
  wall: { cost: 40, beauty: 1, theme: 'castle' }, turret: { cost: 220, beauty: 4, theme: 'castle' }, banner: { cost: 60, beauty: 2, theme: 'castle' }, knight: { cost: 90, beauty: 2, theme: 'castle' },
  rocket: { cost: 240, beauty: 4, theme: 'space' }, dish: { cost: 120, beauty: 2, theme: 'space' }, crystal: { cost: 70, beauty: 3, theme: 'space' }, planet: { cost: 150, beauty: 3, theme: 'space' },
  pagoda: { cost: 260, beauty: 5, theme: 'garden' }, lantern: { cost: 50, beauty: 2, theme: 'garden' }, blossom: { cost: 60, beauty: 4, theme: 'garden' }, bamboo: { cost: 30, beauty: 2, theme: 'garden' },
  parasol: { cost: 40, beauty: 2, theme: 'seaside' }, lighthouse: { cost: 300, beauty: 5, theme: 'seaside' }, anchor: { cost: 70, beauty: 2, theme: 'seaside' }, hut: { cost: 110, beauty: 3, theme: 'seaside' },
}
/** Scenery that is plants, cleared without asking by what is built over it. */
export const PLANTS: SceneryKind[] = ['tree', 'pine', 'flowers', 'palm', 'cactus', 'blossom', 'bamboo']
/** Scenery that stands on paths. */
export const ON_PATH: SceneryKind[] = ['bench', 'bin', 'lamp', 'lantern']
export const STAFF: Record<StaffKind, { wage: number; color: string }> = {
  handyman: { wage: 50, color: '#3ddc84' }, mechanic: { wage: 80, color: '#4aa8ff' }, entertainer: { wage: 60, color: '#ff9fd6' },
}
export const PATH_COST = 10

export type Building = {
  id: number
  kind: RideKind | StallKind | 'coaster'
  x: number
  y: number
  w: number
  d: number
  /** Which way it faces (0–3): the side its door prefers. */
  turn: number
  price: number
  open: boolean
  /** The path tile guests use to come in and go out; none while no path touches it. */
  door?: { x: number; y: number }
  /** Waiting and riding guests by id. */
  queue: number[]
  riding: number[]
  /** Seconds into the ride under way; −1 between rides. */
  cycle: number
  broken: boolean
  brokeAt: number
  reliability: number
  /** Guests carried, all time, and money taken this month and all time. */
  riders: number
  takings: number
  coaster?: Coaster
  /** For a tower ride: the sections built on top of its standard height. */
  sections?: number
  /** Its own ratings, from its kind or from a coaster's test run. */
  excitement: number
  intensity: number
  nausea: number
  /** The theme of the scenery round it, when there is enough of one, and what that adds to the excitement (a fraction). */
  theme?: Theme
  themeBonus?: number
}

export type Scenery = { id: number; kind: SceneryKind; x: number; y: number }

export type Guest = {
  id: number
  x: number
  y: number
  /** Where the guest walks to next, a neighbouring tile, and how far along, 0–1. */
  tx: number
  ty: number
  along: number
  state: 'walking' | 'queueing' | 'riding' | 'leaving' | 'sitting' | 'gone'
  goal?: number
  cash: number
  happiness: number
  hunger: number
  thirst: number
  bladder: number
  energy: number
  nausea: number
  /** The intensity they like, from and to. */
  likes: [number, number]
  ridden: number[]
  /** A thought to show, and until when. */
  thought?: { icon: string; until: number }
  balloon?: string
  wait: number
  shirt: string
  /** Seconds since the guest came in. */
  age: number
  litterIn: number
}

export type Staff = { id: number; kind: StaffKind; x: number; y: number; tx: number; ty: number; along: number; task?: { x: number; y: number; ride?: number }; work: number }

export type Month = { income: Record<string, number>; spent: Record<string, number> }

/**
 * What a park must reach: by the end of season [year] (or before, in a scenario), all that is set of
 * guests in the park, the rating, coasters of an excitement, a coaster as tall as [tallest] metres,
 * rides themed, themes with a themed ride each, the park's value, the loan paid off.
 */
export type Goal = {
  year: number
  guests?: number
  rating?: number
  coasters?: { count: number; excitement: number }
  tallest?: number
  themed?: number
  themes?: number
  value?: number
  noLoan?: boolean
}
/** How a park looks: what lies beyond its fence, its paths, its gate. */
export type Look = { surround: 'forest' | 'city' | 'desert' | 'water'; paving: 'stone' | 'planks' | 'cobble' | 'dirt'; gate: 'classic' | 'castle' | 'fort' | 'arch' | 'pagoda' }
export const PLAIN_LOOK: Look = { surround: 'forest', paving: 'stone', gate: 'classic' }
export const GOALS: Record<Level, Goal> = {
  easy: { guests: 250, rating: 550, year: 1 },
  medium: { guests: 450, rating: 600, year: 2 },
  hard: { guests: 700, rating: 650, year: 2 },
}
const START_CASH: Record<Level, number> = { easy: 16000, medium: 12000, hard: 9000 }

/** Seconds of play to a day, days to a month, months in a season (March to October). */
export const DAY = 4
export const MONTH_DAYS = 24
export const SEASON = 8

export type Park = {
  v: 1
  seed: string
  level: Level
  tiles: Tile[]
  /** Building or scenery on each tile, by id. */
  taken: (number | 0)[]
  buildings: Building[]
  scenery: Scenery[]
  guests: Guest[]
  staff: Staff[]
  /** Litter and sick on tiles. */
  mess: Record<number, number>
  cash: number
  loan: number
  entryFee: number
  /** Seconds of play since the park opened. */
  clock: number
  month: Month
  history: { month: number; profit: number; guests: number; rating: number }[]
  rating: number
  nextId: number
  entrance: { x: number; y: number }
  /** Guests in all time, and those that came in this month. */
  visitors: number
  outcome?: 'WON' | 'LOST'
  /** The coaster being built, if any. */
  building?: number
  randomState: number
  /** The scenario played ('free' for open land), its goal and its look. */
  scenario: string
  goal: Goal
  look: Look
}

export const tileIndex = (x: number, y: number) => x + y * SIZE
export const onMap = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const

/** A random number from the park's own generator, kept in its state so a saved park goes on the same. */
export function rand(park: Park): number {
  park.randomState = (park.randomState + 0x6d2b79f5) >>> 0
  let t = park.randomState
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function newPark(seed: string, level: Level): Park {
  const random = new Random(seed, 'park:land')
  const tiles: Tile[] = Array.from({ length: SIZE * SIZE }, () => 'grass')
  const park: Park = {
    v: 1, seed, level, tiles, taken: tiles.map(() => 0), buildings: [], scenery: [], guests: [], staff: [], mess: {}, cash: START_CASH[level], loan: 0,
    entryFee: 8, clock: 0, month: { income: {}, spent: {} }, history: [], rating: 500, nextId: 1, entrance: { x: SIZE / 2, y: SIZE - 1 }, visitors: 0,
    randomState: random.int(2 ** 31), scenario: 'free', goal: GOALS[level], look: PLAIN_LOOK,
  }
  // A pond or two.
  for (let p = 0; p < 1 + random.int(2); p++) {
    const cx = 5 + random.int(SIZE - 10)
    const cy = 4 + random.int(SIZE - 14)
    const r = 2 + random.next() * 2.5
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      if (Math.abs(x - SIZE / 2) < 5 && y > SIZE - 12) continue
      if (Math.hypot((x - cx) * 0.9, y - cy) < r + Math.sin(x * 1.7 + y) * 0.6) tiles[tileIndex(x, y)] = 'water'
    }
  }
  // The gate's path in, up from the bottom edge, and a little square.
  for (let y = SIZE - 1; y >= SIZE - 6; y--) setTile(park, SIZE / 2, y, 'path')
  for (let x = SIZE / 2 - 2; x <= SIZE / 2 + 2; x++) setTile(park, x, SIZE - 6, 'path')
  // Trees on the land, more at the edges.
  for (let k = 0; k < 160; k++) {
    const x = random.int(SIZE)
    const y = random.int(SIZE)
    const edge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y)
    if (edge > 6 && random.next() < 0.6) continue
    if (tiles[tileIndex(x, y)] !== 'grass' || park.taken[tileIndex(x, y)]) continue
    if (Math.abs(x - SIZE / 2) < 4 && y > SIZE - 9) continue
    const s: Scenery = { id: park.nextId++, kind: random.next() < 0.5 ? 'tree' : 'pine', x, y }
    park.scenery.push(s)
    park.taken[tileIndex(x, y)] = s.id
  }
  return park
}

function setTile(park: Park, x: number, y: number, tile: Tile) {
  if (onMap(x, y)) park.tiles[tileIndex(x, y)] = tile
}

export const monthOf = (park: Park) => Math.floor(park.clock / (DAY * MONTH_DAYS))
export const yearOf = (park: Park) => Math.floor(monthOf(park) / SEASON) + 1
export const dayOf = (park: Park) => Math.floor((park.clock / DAY) % MONTH_DAYS) + 1

function spend(park: Park, what: string, amount: number) {
  park.cash -= amount
  park.month.spent[what] = (park.month.spent[what] ?? 0) + amount
}
export function earn(park: Park, what: string, amount: number) {
  park.cash += amount
  park.month.income[what] = (park.month.income[what] ?? 0) + amount
}

// ── Building ─────────────────────────────────────────────────────────────────

export type Refusal = 'cash' | 'blocked' | 'water' | 'edge' | 'none'

/** Whether the tiles from (x, y), [w] by [d], are free grass inside the park. */
export function freeArea(park: Park, x: number, y: number, w: number, d: number, allowPath = false): Refusal | undefined {
  for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) {
    if (!onMap(i, j) || j >= SIZE - 1) return 'edge'
    const k = tileIndex(i, j)
    if (park.tiles[k] === 'out') return 'edge'
    if (park.tiles[k] === 'water') return 'water'
    if (park.tiles[k] === 'path' && !allowPath) return 'blocked'
    const taken = park.taken[k]
    if (taken && !park.scenery.some(s => s.id === taken && PLANTS.includes(s.kind))) return 'blocked'
  }
  return undefined
}

/** Clears trees and flowers in the way of something built (a little cost each). */
function clearScenery(park: Park, x: number, y: number, w: number, d: number) {
  for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) {
    const k = tileIndex(i, j)
    const id = park.taken[k]
    if (!id) continue
    park.scenery = park.scenery.filter(s => s.id !== id)
    park.taken[k] = 0
  }
}

export function placePath(park: Park, x: number, y: number): Refusal | undefined {
  if (!onMap(x, y)) return 'edge'
  const k = tileIndex(x, y)
  if (park.tiles[k] === 'path') return undefined
  if (park.tiles[k] === 'out') return 'edge'
  if (park.tiles[k] === 'water') return 'water'
  if (park.taken[k] && !freeArea(park, x, y, 1, 1)) clearScenery(park, x, y, 1, 1)
  else if (park.taken[k]) return 'blocked'
  // Under a coaster is fine, where the track runs high enough.
  if (park.cash < PATH_COST) return 'cash'
  spend(park, 'building', PATH_COST)
  park.tiles[k] = 'path'
  findDoors(park)
  return undefined
}

/**
 * Tower rides grow by sections on top: each is so many more metres, costs its price, and makes the
 * ride more thrilling (the drop tower also more intense); taking one down gives half of it back.
 */
export const TOWER_SECTIONS: Partial<Record<RideKind, { metres: number; cost: number; most: number; excitement: number; intensity: number }>> = {
  tower: { metres: 4, cost: 700, most: 6, excitement: 0.4, intensity: 0.3 },
  sky: { metres: 4, cost: 450, most: 6, excitement: 0.3, intensity: 0.05 },
}
/** Whether a tower ride may have [n] sections on top, and the money it has. */
export function setSections(park: Park, b: Building, n: number): boolean {
  const spec = TOWER_SECTIONS[b.kind as RideKind]
  const now = b.sections ?? 0
  if (!spec || n < 0 || n > spec.most || n === now) return false
  if (n > now) {
    const cost = (n - now) * spec.cost
    if (park.cash < cost) return false
    spend(park, 'building', cost)
  } else park.cash += Math.round(((now - n) * spec.cost) / 2)
  b.sections = n
  const base = RIDES[b.kind as RideKind]
  b.excitement = base.excitement + n * spec.excitement
  b.intensity = base.intensity + n * spec.intensity
  return true
}

export function placeRide(park: Park, kind: RideKind, x: number, y: number, turn: number): Building | Refusal {
  const spec = RIDES[kind]
  const [w, d] = turn % 2 ? [spec.d, spec.w] : [spec.w, spec.d]
  const refused = freeArea(park, x, y, w, d)
  if (refused) return refused
  if (park.cash < spec.cost) return 'cash'
  spend(park, 'building', spec.cost)
  clearScenery(park, x, y, w, d)
  const ride = building(park, kind, x, y, w, d, turn, spec.price)
  Object.assign(ride, { excitement: spec.excitement, intensity: spec.intensity, nausea: spec.nausea })
  return ride
}

export function placeStall(park: Park, kind: StallKind, x: number, y: number, turn: number): Building | Refusal {
  const spec = STALLS[kind]
  const refused = freeArea(park, x, y, 1, 1)
  if (refused) return refused
  if (park.cash < spec.cost) return 'cash'
  spend(park, 'building', spec.cost)
  clearScenery(park, x, y, 1, 1)
  return building(park, kind, x, y, 1, 1, turn, spec.price)
}

function building(park: Park, kind: Building['kind'], x: number, y: number, w: number, d: number, turn: number, price: number): Building {
  const b: Building = {
    id: park.nextId++, kind, x, y, w, d, turn, price, open: kind !== 'coaster', queue: [], riding: [], cycle: -1, broken: false, brokeAt: 0, reliability: 1, riders: 0, takings: 0,
    excitement: 0, intensity: 0, nausea: 0,
  }
  park.buildings.push(b)
  for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) park.taken[tileIndex(i, j)] = b.id
  findDoor(park, b)
  themeOne(park, b)
  return b
}

export function placeScenery(park: Park, kind: SceneryKind, x: number, y: number): Scenery | Refusal {
  if (!onMap(x, y) || y >= SIZE - 1) return 'edge'
  const k = tileIndex(x, y)
  const onPath = park.tiles[k] === 'path'
  // Benches, bins, lamps and lanterns go on paths; the rest on the land.
  if (park.tiles[k] === 'out') return 'edge'
  if (ON_PATH.includes(kind) !== onPath) return 'blocked'
  if (park.tiles[k] === 'water' || park.taken[k]) return 'blocked'
  const cost = SCENERY[kind].cost
  if (park.cash < cost) return 'cash'
  spend(park, 'building', cost)
  const s: Scenery = { id: park.nextId++, kind, x, y }
  park.scenery.push(s)
  park.taken[k] = s.id
  retheme(park)
  return s
}

/** Pulls down what stands on a tile (or the path), half its price back. */
export function bulldoze(park: Park, x: number, y: number): boolean {
  if (!onMap(x, y)) return false
  const k = tileIndex(x, y)
  const id = park.taken[k]
  const b = id ? park.buildings.find(b => b.id === id) : undefined
  if (b) {
    removeBuilding(park, b)
    return true
  }
  const s = id ? park.scenery.find(s => s.id === id) : undefined
  if (s) {
    park.scenery = park.scenery.filter(o => o !== s)
    park.taken[k] = 0
    park.cash += Math.round(SCENERY[s.kind].cost / 2)
    retheme(park)
    return true
  }
  if (park.tiles[k] === 'path' && !(Math.abs(x - park.entrance.x) < 1 && y === park.entrance.y)) {
    park.tiles[k] = 'grass'
    park.cash += PATH_COST / 2
    findDoors(park)
    return true
  }
  return false
}

/** What [b] cost to build. */
export const costOf = (b: Building) => (b.coaster ? coasterCost(b.coaster) : b.kind in RIDES ? RIDES[b.kind as RideKind].cost + (b.sections ?? 0) * (TOWER_SECTIONS[b.kind as RideKind]?.cost ?? 0) : STALLS[b.kind as StallKind].cost)

export function removeBuilding(park: Park, b: Building) {
  park.cash += Math.round(costOf(b) / 2)
  for (let k = 0; k < park.taken.length; k++) if (park.taken[k] === b.id) park.taken[k] = 0
  park.buildings = park.buildings.filter(o => o !== b)
  // Those on it or waiting come off, none too pleased.
  for (const g of park.guests) {
    if (g.goal === b.id) {
      g.goal = undefined
      if (g.state === 'queueing' || g.state === 'riding') {
        g.state = 'walking'
        if (b.door) Object.assign(g, { x: b.door.x, y: b.door.y, tx: b.door.x, ty: b.door.y, along: 0 })
      }
    }
  }
  if (park.building === b.id) park.building = undefined
}

/** A path tile next to [b] for its door, on the side it faces if there is one. */
export function findDoor(park: Park, b: Building) {
  const sides: { x: number; y: number; side: number }[] = []
  for (let i = b.x; i < b.x + b.w; i++) {
    sides.push({ x: i, y: b.y - 1, side: 3 }, { x: i, y: b.y + b.d, side: 1 })
  }
  for (let j = b.y; j < b.y + b.d; j++) {
    sides.push({ x: b.x - 1, y: j, side: 2 }, { x: b.x + b.w, y: j, side: 0 })
  }
  let tiles = sides
  if (b.coaster) {
    // A coaster's door is beside its station.
    tiles = []
    for (const p of b.coaster.pieces.slice(0, 3)) {
      for (const [dx, dy] of DIRS) tiles.push({ x: p.x + dx, y: p.y + dy, side: 0 })
    }
  }
  const paths = tiles.filter(t => onMap(t.x, t.y) && park.tiles[tileIndex(t.x, t.y)] === 'path' && !park.taken[tileIndex(t.x, t.y)])
  const best = paths.find(t => t.side === b.turn) ?? paths[Math.floor(paths.length / 2)]
  b.door = best ? { x: best.x, y: best.y } : undefined
}
export function findDoors(park: Park) {
  for (const b of park.buildings) findDoor(park, b)
}

// ── Roller coasters ──────────────────────────────────────────────────────────

/** Starts a coaster of [type]: a station three tiles long from (x, y) the way [turn] faces. */
export function startCoaster(park: Park, x: number, y: number, turn: number, type: CoasterType = 'looping'): Building | Refusal {
  const cost = COASTERS[type].station
  const [dx, dy] = DIRS[turn]!
  for (let k = 0; k < 3; k++) {
    const refused = freeArea(park, x + dx * k, y + dy * k, 1, 1)
    if (refused) return refused
  }
  if (park.cash < cost) return 'cash'
  spend(park, 'building', cost)
  for (let k = 0; k < 3; k++) clearScenery(park, x + dx * k, y + dy * k, 1, 1)
  const b = building(park, 'coaster', x, y, 1, 1, turn, 5)
  b.open = false
  b.coaster = newCoaster(x, y, turn, type)
  for (const t of trackTiles(b.coaster)) park.taken[tileIndex(t.x, t.y)] = b.id
  park.building = b.id
  findDoor(park, b)
  return b
}

/** After a piece is added or taken off: the tiles it covers, the door, and a test once it is a loop. */
export function coasterChanged(park: Park, b: Building) {
  for (let k = 0; k < park.taken.length; k++) if (park.taken[k] === b.id) park.taken[k] = 0
  // Track over a path leaves it free to walk under.
  for (const t of trackTiles(b.coaster!)) if (park.tiles[tileIndex(t.x, t.y)] !== 'path') park.taken[tileIndex(t.x, t.y)] = b.id
  findDoor(park, b)
  if (b.coaster!.closed) {
    const result = testRun(b.coaster!)
    b.coaster!.test = result
    if (result.ok) Object.assign(b, { excitement: result.excitement, intensity: result.intensity, nausea: result.nausea, price: Math.max(2, Math.round(result.excitement * 1.4)) })
  } else b.coaster!.test = undefined
  themeOne(park, b)
}

/** What lies under a coaster's next piece, as the track sees it. */
export function coasterGround(park: Park, b: Building): Ground {
  return (x, y) => {
    if (!onMap(x, y) || y >= SIZE - 1) return 'edge'
    const k = tileIndex(x, y)
    if (park.tiles[k] === 'water') return 'water'
    if (park.tiles[k] === 'out') return 'edge'
    const id = park.taken[k]
    if (id && id !== b.id && !park.scenery.some(s => s.id === id && PLANTS.includes(s.kind))) return 'taken'
    return park.tiles[k] === 'path' ? 'path' : 'free'
  }
}

/** Lays the next piece of [b]'s track, for its price; false when it cannot go there or there is no money. */
export function addTrack(park: Park, b: Building, kind: LaidKind, chain: boolean): boolean {
  if (!b.coaster) return false
  const cost = pieceCost(b.coaster.type, kind, endOf(b.coaster).pitch)
  if (park.cash < cost) return false
  if (!addPiece(b.coaster, kind, chain, coasterGround(park, b))) return false
  spend(park, 'building', cost)
  for (const t of trackTiles(b.coaster)) if (park.tiles[tileIndex(t.x, t.y)] !== 'path' && park.taken[tileIndex(t.x, t.y)] !== b.id) clearScenery(park, t.x, t.y, 1, 1)
  coasterChanged(park, b)
  return true
}

/**
 * A designed coaster tried from its station at (x, y) facing [turn], without building it: the
 * tiles it would cover, what it would cost, and why it cannot go there, if it cannot.
 */
export function tryLayout(park: Park, x: number, y: number, turn: number, layout: Layout, mirrored = false): { tiles: { x: number; y: number }[]; cost: number; refused?: Refusal } {
  const coaster = newCoaster(x, y, turn, layout.type)
  const track = mirrored ? mirrorTrack(layout.track) : layout.track
  const ground = coasterGround(park, { id: -1 } as Building)
  let refused: Refusal | undefined
  const [dx, dy] = DIRS[turn]!
  for (let k = 0; k < 3 && !refused; k++) refused = freeArea(park, x + dx * k, y + dy * k, 1, 1)
  for (const { kind, chain } of readTrack(track)) {
    if (addPiece(coaster, kind, chain, ground)) continue
    refused ??= 'blocked'
    break
  }
  const cost = coasterCost(coaster)
  if (!refused && park.cash < cost) refused = 'cash'
  return { tiles: trackTiles(coaster).map(t => ({ x: t.x, y: t.y })), cost, refused }
}

/** Builds a designed coaster whole from its station at (x, y) facing [turn], for its price, and opens it; [mirrored], turning the other way. */
export function placeLayout(park: Park, x: number, y: number, turn: number, layout: Layout, mirrored = false): Building | Refusal {
  const trial = tryLayout(park, x, y, turn, layout, mirrored)
  if (trial.refused) return trial.refused
  const b = startCoaster(park, x, y, turn, layout.type)
  if (typeof b === 'string') return b
  for (const { kind, chain } of readTrack(mirrored ? mirrorTrack(layout.track) : layout.track)) addTrack(park, b, kind, chain)
  park.building = undefined
  if (b.coaster!.test?.ok) b.open = true
  return b
}

export function removeTrack(park: Park, b: Building): boolean {
  const last = b.coaster?.pieces.at(-1)
  if (!b.coaster || !last || !removeLast(b.coaster)) return false
  park.cash += Math.round(pieceCost(b.coaster.type, last.kind, last.pitch) / 2)
  b.open = false
  coasterChanged(park, b)
  return true
}

// ── Staff, money, the month ──────────────────────────────────────────────────

export function hire(park: Park, kind: StaffKind): Staff {
  const s: Staff = { id: park.nextId++, kind, x: park.entrance.x, y: park.entrance.y - 1, tx: park.entrance.x, ty: park.entrance.y - 1, along: 0, work: 0 }
  park.staff.push(s)
  return s
}
export function fire(park: Park, id: number) {
  park.staff = park.staff.filter(s => s.id !== id)
}

export const MAX_LOAN = 30000
export function borrow(park: Park, amount: number) {
  const add = Math.min(amount, MAX_LOAN - park.loan)
  park.loan += add
  park.cash += add
}
export function repay(park: Park, amount: number) {
  const off = Math.min(amount, park.loan, Math.max(0, park.cash))
  park.loan -= off
  park.cash -= off
}

/** At a month's end: wages, running costs and interest are paid, the month written down. */
export function endMonth(park: Park) {
  for (const s of park.staff) spend(park, 'wages', STAFF[s.kind].wage)
  for (const b of park.buildings) {
    if (!b.open && b.kind !== 'coaster') continue
    const running = b.kind === 'coaster' ? 30 + COASTERS[b.coaster!.type].station / 20 + (b.coaster?.pieces.length ?? 0) * 2 : b.kind in RIDES ? RIDES[b.kind as RideKind].running : STALLS[b.kind as StallKind].running
    spend(park, 'running', running)
  }
  if (park.loan) spend(park, 'interest', Math.round(park.loan * 0.01))
  const income = Object.values(park.month.income).reduce((a, b) => a + b, 0)
  const spent = Object.values(park.month.spent).reduce((a, b) => a + b, 0)
  park.history.push({ month: monthOf(park) - 1, profit: income - spent, guests: inPark(park), rating: park.rating })
  if (park.history.length > 24) park.history.shift()
  park.month = { income: {}, spent: {} }
  for (const b of park.buildings) b.takings = 0
}

export const inPark = (park: Park) => park.guests.filter(g => g.state !== 'gone').length

/** The park's rating, 0–999: happy guests, many rides, clean paths and no broken rides make it high. */
export function rate(park: Park): number {
  const guests = park.guests.filter(g => g.state !== 'gone')
  const happy = guests.length ? guests.reduce((s, g) => s + g.happiness, 0) / guests.length : 0.6
  const rides = park.buildings.filter(b => (b.kind in RIDES || b.kind === 'coaster') && b.open).length
  const mess = Object.values(park.mess).reduce((a, b) => a + b, 0)
  const broken = park.buildings.filter(b => b.broken).length
  const beauty = park.scenery.reduce((s, o) => s + SCENERY[o.kind].beauty, 0)
  const themed = park.buildings.filter(b => b.theme).length
  const score = 180 + happy * 520 + Math.min(rides, 12) * 18 + Math.min(beauty, 240) * 0.35 + Math.min(themed, 8) * 9 - mess * 3 - broken * 40 - (park.cash < 0 ? 100 : 0)
  return Math.max(0, Math.min(999, Math.round(score)))
}

/** Each part of the park's goal: what it has, what it wants, whether that is met. */
export type GoalPart = { key: 'guests' | 'rating' | 'coasters' | 'tallest' | 'themed' | 'themes' | 'value' | 'noLoan'; have: number; want: number; at?: number; done: boolean }
export function goalParts(park: Park): GoalPart[] {
  const goal = park.goal
  const parts: GoalPart[] = []
  const part = (key: GoalPart['key'], have: number, want: number, at?: number) => parts.push({ key, have, want, at, done: have >= want })
  const coasters = park.buildings.filter(b => b.coaster?.test?.ok)
  if (goal.guests) part('guests', inPark(park), goal.guests)
  if (goal.rating) part('rating', park.rating, goal.rating)
  if (goal.coasters) part('coasters', coasters.filter(b => b.excitement >= goal.coasters!.excitement).length, goal.coasters.count, goal.coasters.excitement)
  if (goal.tallest) part('tallest', Math.max(0, ...coasters.map(b => Math.max(...(b.coaster!.path ?? []).map(p => p.h), ...b.coaster!.pieces.map(p => p.h)))), goal.tallest)
  if (goal.themed) part('themed', park.buildings.filter(b => b.theme && isRide(b)).length, goal.themed)
  if (goal.themes) part('themes', new Set(park.buildings.filter(b => b.theme && isRide(b)).map(b => b.theme)).size, goal.themes)
  if (goal.value) part('value', valueOf(park), goal.value)
  if (goal.noLoan) parts.push({ key: 'noLoan', have: park.loan, want: 0, done: park.loan === 0 })
  return parts
}
/** Whether the goal is met now. */
export function goalMet(park: Park) {
  return goalParts(park).every(p => p.done)
}

// ── Theming ──────────────────────────────────────────────────────────────────

/** How many pieces of one theme round a ride make it themed, and what each adds to its excitement. */
export const THEME_MIN = 3
const THEME_EACH = 0.04
const THEME_MAX = 0.3
/** The tiles a building stands on (a coaster's whole track). */
function footprint(b: Building): { x: number; y: number }[] {
  if (b.coaster) return trackTiles(b.coaster)
  const out: { x: number; y: number }[] = []
  for (let j = b.y; j < b.y + b.d; j++) for (let i = b.x; i < b.x + b.w; i++) out.push({ x: i, y: j })
  return out
}
/** Gives [b] the theme most of the scenery within two tiles of it has, if there is enough. */
export function themeOne(park: Park, b: Building) {
  b.theme = undefined
  b.themeBonus = undefined
  if (!isRide(b)) return
  const near = new Set<number>()
  for (const t of footprint(b)) for (let j = t.y - 2; j <= t.y + 2; j++) for (let i = t.x - 2; i <= t.x + 2; i++) if (onMap(i, j)) near.add(tileIndex(i, j))
  const counts = new Map<Theme, number>()
  for (const s of park.scenery) {
    const theme = SCENERY[s.kind].theme
    if (theme && near.has(tileIndex(s.x, s.y))) counts.set(theme, (counts.get(theme) ?? 0) + 1)
  }
  let best: Theme | undefined
  let most = 0
  for (const [theme, n] of counts) if (n > most) [best, most] = [theme, n]
  if (best && most >= THEME_MIN) {
    b.theme = best
    b.themeBonus = Math.min(THEME_MAX, most * THEME_EACH)
  }
}
export function retheme(park: Park) {
  for (const b of park.buildings) themeOne(park, b)
}
/** A ride's excitement as guests feel it: its own, and more for its theming. */
export const thrillOf = (b: Building) => b.excitement * (1 + (b.themeBonus ?? 0))

/** What the park is worth: its rides and stalls at cost, plus cash, less the loan; the score. */
export function valueOf(park: Park) {
  let value = park.cash - park.loan
  for (const b of park.buildings) value += costOf(b)
  return Math.max(0, Math.round(value))
}

export const isRide = (b: Building) => b.kind in RIDES || b.kind === 'coaster'
export const isStall = (b: Building) => b.kind in STALLS
