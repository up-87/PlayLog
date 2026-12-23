import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Little Borough: a town on a map of 22 × 15 tiles, built a tile at a time and grown a month at a
 * time. Homes, shops and workshops are zones: you lay them out, people build on them by themselves
 * once a road runs past, the power and the water reach them, and someone needs them (homes want
 * jobs, shops and workshops want people). Each grows from an empty lot through three steps, faster
 * where it is pleasant: parks and a school nearby help homes, workshops nearby spoil them. Taxes
 * come in each month, the plants and roads cost upkeep. Reach the level's people before the years
 * run out; a town in debt for a whole year goes bankrupt.
 */
export const W = 22
export const H = 15

export type Kind = 'grass' | 'water' | 'trees' | 'road' | 'home' | 'shop' | 'works' | 'park' | 'power' | 'pump' | 'school'
export type Tile = { kind: Kind; level: number }
export type Tool = 'road' | 'home' | 'shop' | 'works' | 'park' | 'power' | 'pump' | 'school' | 'clear'
export const TOOLS: readonly Tool[] = ['road', 'home', 'shop', 'works', 'park', 'power', 'pump', 'school', 'clear']
export const COST: Record<Tool, number> = { road: 10, home: 20, shop: 20, works: 20, park: 60, power: 700, pump: 350, school: 600, clear: 5 }
/** Clearing trees costs more than clearing grass. */
const CLEAR_TREES = 15
/** A road over water is a bridge. */
export const BRIDGE = 90
const UPKEEP: Partial<Record<Kind, number>> = { road: 0.3, park: 4, power: 35, pump: 18, school: 30 }

export const ZONES: readonly Kind[] = ['home', 'shop', 'works']
export const isZone = (kind: Kind) => kind === 'home' || kind === 'shop' || kind === 'works'
/** People living on a home, and jobs on a shop or workshop, by its step. */
export const PEOPLE = [0, 10, 26, 60]
export const SHOP_JOBS = [0, 5, 12, 24]
export const WORKS_JOBS = [0, 8, 18, 32]
/** Power and water a tile uses, by kind and step. */
const POWER_USE = (tile: Tile) => (isZone(tile.kind) ? (tile.kind === 'works' ? 2 : 1) * tile.level : tile.kind === 'school' || tile.kind === 'pump' ? 3 : 0)
const WATER_USE = (tile: Tile) => (isZone(tile.kind) ? tile.level : tile.kind === 'school' ? 2 : 0)
export const POWER_RANGE = 6
export const WATER_RANGE = 5
const POWER_CAPACITY = 180
const WATER_CAPACITY = 160

export type Goal = { people: number; years: number; money: number }
export const GOALS: Record<Level, Goal> = {
  easy: { people: 1200, years: 10, money: 6000 },
  medium: { people: 2500, years: 15, money: 4500 },
  hard: { people: 4000, years: 15, money: 3500 },
}

export type Town = {
  v: 1
  tiles: Tile[]
  money: number
  /** Months since the start; a year is twelve. */
  month: number
  tax: number
  /** Months in a row the town has been in debt. */
  debt: number
  seed: string
  level: Level
  /** Per tile, whether it has power, water and a road, as worked out last month (for the map to show). */
  powered: boolean[]
  watered: boolean[]
  /** The last month's money in and out, for the panel. */
  income: number
  upkeep: number
  /** Highest people reached. */
  best: number
  over?: 'won' | 'lost'
  /** A counter of the months simulated, mixed into each month's luck. */
  rolls: number
}

const at = (x: number, y: number) => y * W + x
const xyOf = (i: number) => ({ x: i % W, y: Math.floor(i / W) })

/** A new town: grass with a river winding down from the top and woods here and there, dealt from the seed. */
export function newTown(seed: string, level: Level): Town {
  const random = new Random(seed, `borough|${level}`)
  const tiles: Tile[] = Array.from({ length: W * H }, () => ({ kind: 'grass', level: 0 }))
  // A river: down from the top edge, wandering, leaving the left half for the start.
  let x = 13 + random.int(5)
  for (let y = 0; y < H; y++) {
    tiles[at(x, y)] = { kind: 'water', level: 0 }
    if (random.next() < 0.5) tiles[at(Math.min(W - 1, x + 1), y)] = { kind: 'water', level: 0 }
    x = Math.max(11, Math.min(W - 2, x + random.int(3) - 1))
  }
  // Woods in clumps.
  for (let clump = 0; clump < 7; clump++) {
    const cx = random.int(W)
    const cy = random.int(H)
    for (let k = 0; k < 7; k++) {
      const tx = cx + random.int(4) - 1
      const ty = cy + random.int(3) - 1
      if (tx >= 0 && tx < W && ty >= 0 && ty < H && tiles[at(tx, ty)]!.kind === 'grass') tiles[at(tx, ty)] = { kind: 'trees', level: 0 }
    }
  }
  // A road in from the left edge, the way people come.
  const roadY = 7
  for (let rx = 0; rx < 4; rx++) tiles[at(rx, roadY)] = { kind: 'road', level: 0 }
  const goal = GOALS[level]
  return { v: 1, tiles, money: goal.money, month: 0, tax: 9, debt: 0, seed, level, powered: tiles.map(() => false), watered: tiles.map(() => false), income: 0, upkeep: 0, best: 0, rolls: 0 }
}

/** What [tool] would cost at tile [i], or undefined if it can't go there. */
export function costAt(town: Town, i: number, tool: Tool): number | undefined {
  const tile = town.tiles[i]!
  if (tool === 'clear') {
    if (tile.kind === 'grass' || tile.kind === 'water') return undefined
    return tile.kind === 'trees' ? CLEAR_TREES : COST.clear
  }
  if (tile.kind === 'water') return tool === 'road' ? BRIDGE : undefined
  if (tile.kind === tool) return undefined
  if (tile.kind !== 'grass' && tile.kind !== 'trees') return undefined
  return COST[tool] + (tile.kind === 'trees' ? CLEAR_TREES : 0)
}

/** Builds [tool] at tile [i] if it can and is paid for; true if it did. A town may build into debt only for roads and zones. */
export function build(town: Town, i: number, tool: Tool): boolean {
  if (town.over) return false
  const cost = costAt(town, i, tool)
  if (cost === undefined || town.money < cost) return false
  town.money -= cost
  const tile = town.tiles[i]!
  // A bridge is a road with level 1, and turns back into water when cleared.
  if (tool === 'road' && tile.kind === 'water') town.tiles[i] = { kind: 'road', level: 1 }
  else if (tool === 'clear' && tile.kind === 'road' && tile.level === 1) town.tiles[i] = { kind: 'water', level: 0 }
  else town.tiles[i] = { kind: tool === 'clear' ? 'grass' : tool, level: 0 }
  coverage(town)
  return true
}

const distance = (a: number, b: number) => {
  const p = xyOf(a)
  const q = xyOf(b)
  return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))
}

/**
 * Works out which tiles get power and water: everything within reach of a plant or a pump, nearest
 * first, as long as the plants make enough; the farthest go without when they don't.
 */
export function coverage(town: Town) {
  const supply = (source: Kind, range: number, capacity: number, use: (tile: Tile) => number) => {
    const sources = town.tiles.flatMap((tile, i) => (tile.kind === source ? [i] : []))
    const served = town.tiles.map(() => false)
    if (!sources.length) return served
    let left = sources.length * capacity
    const wanting = town.tiles
      .map((tile, i) => ({ i, need: use(tile), near: Math.min(...sources.map(s => distance(s, i))) }))
      .filter(entry => entry.near <= range)
      .sort((a, b) => a.near - b.near)
    for (const entry of wanting) {
      if (entry.need > left) continue
      left -= entry.need
      served[entry.i] = true
    }
    return served
  }
  town.powered = supply('power', POWER_RANGE, POWER_CAPACITY, POWER_USE)
  town.watered = supply('pump', WATER_RANGE, WATER_CAPACITY, WATER_USE)
  // A pump needs power to run: one without stops serving.
  const pumps = town.tiles.flatMap((tile, i) => (tile.kind === 'pump' && !town.powered[i] ? [i] : []))
  if (pumps.length) {
    const running = town.tiles.flatMap((tile, i) => (tile.kind === 'pump' && town.powered[i] ? [i] : []))
    town.watered = town.watered.map((served, i) => served && running.some(p => distance(p, i) <= WATER_RANGE))
  }
}

export function roadNear(town: Town, i: number): boolean {
  const { x, y } = xyOf(i)
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const nx = x + dx
    const ny = y + dy
    if (nx >= 0 && nx < W && ny >= 0 && ny < H && town.tiles[at(nx, ny)]!.kind === 'road') return true
  }
  return false
}

/** Roads joined to the edge road: a zone off a road that reaches no one stays empty. */
export function connectedRoads(town: Town): Set<number> {
  const linked = new Set<number>()
  const queue: number[] = []
  for (let y = 0; y < H; y++) if (town.tiles[at(0, y)]!.kind === 'road') queue.push(at(0, y))
  for (const start of queue) linked.add(start)
  while (queue.length) {
    const i = queue.shift()!
    const { x, y } = xyOf(i)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue
      const j = at(nx, ny)
      if (town.tiles[j]!.kind === 'road' && !linked.has(j)) {
        linked.add(j)
        queue.push(j)
      }
    }
  }
  return linked
}

export type Needs = { road: boolean; power: boolean; water: boolean }
/** What a zone lacks to grow. */
export function needs(town: Town, i: number, linked = connectedRoads(town)): Needs {
  const { x, y } = xyOf(i)
  let road = false
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const nx = x + dx
    const ny = y + dy
    if (nx >= 0 && nx < W && ny >= 0 && ny < H && linked.has(at(nx, ny))) road = true
  }
  return { road, power: town.powered[i]!, water: town.watered[i]! }
}

export function totals(town: Town) {
  let people = 0
  let shopJobs = 0
  let worksJobs = 0
  for (const tile of town.tiles) {
    if (tile.kind === 'home') people += PEOPLE[tile.level]!
    else if (tile.kind === 'shop') shopJobs += SHOP_JOBS[tile.level]!
    else if (tile.kind === 'works') worksJobs += WORKS_JOBS[tile.level]!
  }
  return { people, shopJobs, worksJobs, jobs: shopJobs + worksJobs }
}

/** How much each kind of zone is wanted, from −1 to 1: homes when there are jobs, shops and workshops when there are people. */
export function demand(town: Town) {
  const { people, shopJobs, worksJobs, jobs } = totals(town)
  const clamp = (value: number) => Math.max(-1, Math.min(1, value))
  const taxDrag = (town.tax - 9) * 0.06
  return {
    home: clamp((jobs * 1.6 + 60 - people) / 100 - taxDrag),
    shop: clamp((people * 0.3 - shopJobs + 4) / 40 - taxDrag),
    works: clamp((people * 0.45 - worksJobs + 12) / 50 - taxDrag),
  }
}

/** How pleasant tile [i] is for its kind: parks and a school help homes, workshops and plants hurt them. */
export function appeal(town: Town, i: number): number {
  const tile = town.tiles[i]!
  let score = 0
  let parks = 0
  town.tiles.forEach((other, j) => {
    if (j === i) return
    const d = distance(i, j)
    if (tile.kind === 'home') {
      if (other.kind === 'park' && d <= 3) parks++
      if (other.kind === 'school' && d <= 5) score += 3
      if (other.kind === 'works' && other.level > 0 && d <= 2) score -= 1.5
      if (other.kind === 'power' && d <= 2) score -= 3
      if (other.kind === 'water' && d <= 1) score += 0.5
      if (other.kind === 'trees' && d <= 1) score += 0.3
    } else if (tile.kind === 'shop') {
      if (other.kind === 'home' && d <= 4) score += other.level * 0.25
      if (other.kind === 'park' && d <= 2) score += 0.5
    } else if (tile.kind === 'works') {
      if (other.kind === 'road' && d <= 1) score += 0.5
    }
  })
  return score + Math.min(parks, 3) * 2
}

/** What a zone needs in appeal to grow from each step to the next, by kind. */
export const NEXT_STEP: Record<'home' | 'shop' | 'works', readonly number[]> = { home: [0, 2, 5], shop: [0, 1, 2.5], works: [0, 0.5, 1] }

export type MonthNews = { grew: number[]; shrank: number[] }

/** One month on: the zones grow or shrink, taxes come in, upkeep goes out, and the goal is checked. */
export function month(town: Town): MonthNews {
  const news: MonthNews = { grew: [], shrank: [] }
  if (town.over) return news
  town.rolls++
  const random = new Random(town.seed, `borough-month|${town.rolls}`)
  coverage(town)
  const linked = connectedRoads(town)
  const wanted = demand(town)
  const order = random.shuffle(town.tiles.map((_, i) => i))
  for (const i of order) {
    const tile = town.tiles[i]!
    if (!isZone(tile.kind)) continue
    const need = needs(town, i, linked)
    const kind = tile.kind as 'home' | 'shop' | 'works'
    // Without a road or power nothing stands; without water no more than the first step.
    const cap = !need.road || !need.power ? 0 : need.water ? 3 : 1
    if (tile.level > cap) {
      if (random.next() < 0.3) {
        tile.level--
        news.shrank.push(i)
      }
      continue
    }
    const want = wanted[kind]
    if (want > 0 && tile.level < cap && appeal(town, i) >= NEXT_STEP[kind][tile.level]! && random.next() < 0.18 + want * 0.4) {
      tile.level++
      news.grew.push(i)
      // Each step taken lowers the want a little for the rest of the month.
      wanted[kind] -= 0.04
    } else if (want < -0.6 && tile.level > 0 && random.next() < 0.08) {
      tile.level--
      news.shrank.push(i)
    }
  }
  coverage(town)
  const { people, jobs } = totals(town)
  town.income = Math.round(((people * 0.55 + jobs * 0.5) * town.tax) / 9)
  town.upkeep = Math.round(town.tiles.reduce((sum, tile) => sum + (UPKEEP[tile.kind] ?? 0), 0))
  town.money += town.income - town.upkeep
  town.month++
  town.debt = town.money < 0 ? town.debt + 1 : 0
  town.best = Math.max(town.best, people)
  const goal = GOALS[town.level]
  if (people >= goal.people) town.over = 'won'
  else if (town.debt >= 12 || town.month >= goal.years * 12) town.over = 'lost'
  return news
}
