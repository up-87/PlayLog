import type { Box } from '../flat/screen'
import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Commute: houses and workplaces spring up on a grid, and the player lays the roads between them.
 * A workplace asks for people (its pins); a car of its colour drives from a house to it and back.
 * Traffic queues, crossings let one car through at a time unless they are roundabouts, and a
 * workplace left waiting too long ends the game.
 *
 * Plain data, stepped at a fixed rate from one seed: the same code lays out the same town.
 */

export const N = 24
export const STEP = 1 / 60
export const COLORS = ['#e2573f', '#3a86d8', '#efb02e', '#3aa564', '#9a5bc0'] as const

export type Cell = number
export const cellOf = (x: number, y: number): Cell => y * N + x
export const xyOf = (cell: Cell) => ({ x: cell % N, y: Math.floor(cell / N) })

export type Building = { id: number; kind: 'house' | 'work'; color: number; x: number; y: number; door: Cell; pins: number; danger: number; born: number; pinClock: number }
export type Car = {
  id: number
  home: number
  color: number
  state: 'home' | 'out' | 'parked' | 'back'
  target: number | null
  path: Cell[]
  seg: number
  s: number
  wait: number
  x: number
  y: number
  angle: number
}
export type Reward = 'roads' | 'bridge' | 'roundabout'
export type Event = { kind: 'trip' | 'house' | 'work' | 'week' | 'over' | 'reject' | 'road'; x: number; y: number }

export type Rules = { roads: number; bridges: number; weekRoads: number; pinRate: number; pinGrowth: number; houseGap: number; workGap: number; crowdLimit: number; week: number }
export const RULES: Record<Level, Rules> = {
  easy: { roads: 28, bridges: 3, weekRoads: 9, pinRate: 0.08, pinGrowth: 0.04, houseGap: 7, workGap: 58, crowdLimit: 50, week: 50 },
  medium: { roads: 22, bridges: 2, weekRoads: 7, pinRate: 0.1, pinGrowth: 0.05, houseGap: 7, workGap: 50, crowdLimit: 40, week: 45 },
  hard: { roads: 18, bridges: 1, weekRoads: 6, pinRate: 0.12, pinGrowth: 0.065, houseGap: 7, workGap: 42, crowdLimit: 30, week: 40 },
}

/** Pins a workplace holds before it starts to wait too long, and at most. */
export const PIN_ROOM = 6
export const PIN_MOST = 12
/** Cells a second a car drives, the room it keeps to the car ahead, and how near a crossing counts as in it. */
export const CAR_SPEED = 2.6
const GAP = 0.42
const ZONE = 0.34

export type Game = {
  level: Level
  rand: Random
  time: number
  week: number
  weekTime: number
  houseClock: number
  workClock: number
  water: Set<Cell>
  roads: Set<Cell>
  /** Links between neighbouring cells (roads and doors), each kept as "a|b" with a < b. */
  links: Set<string>
  roundabouts: Set<Cell>
  buildings: Building[]
  cars: Car[]
  stock: { roads: number; bridges: number; roundabouts: number }
  reveal: Box
  score: number
  phase: 'play' | 'reward' | 'over'
  offer: Reward[]
  overAt: number | null
  nextId: number
  events: Event[]
  /** Bumped at every change of the roads, so routes are looked for again. */
  roadVersion: number
  dispatchClock: number
}

export function newGame(seed: string, level: Level): Game {
  const rules = RULES[level]
  const rand = new Random(seed, `commute|${level}`)
  const game: Game = {
    level, rand, time: 0, week: 1, weekTime: 0, houseClock: 0, workClock: 0,
    water: makeRiver(rand), roads: new Set(), links: new Set(), roundabouts: new Set(), buildings: [], cars: [],
    stock: { roads: rules.roads, bridges: rules.bridges, roundabouts: 0 },
    reveal: { x: N / 2 - 6, y: N / 2 - 6, w: 12, h: 12 },
    score: 0, phase: 'play', offer: [], overAt: null, nextId: 1, events: [], roadVersion: 0, dispatchClock: 0,
  }
  const work = addWork(game, 0)
  if (work) {
    addHouse(game, 0)
    addHouse(game, 0)
  }
  return game
}

/** A river one cell wide, across or down, bending now and then, keeping off the town's first middle. */
function makeRiver(rand: Random) {
  const water = new Set<Cell>()
  const across = rand.next() < 0.5
  const side = rand.next() < 0.5
  let off = side ? rand.between(2, 4) : N - 1 - rand.between(2, 4)
  for (let t = 0; t < N; t++) {
    water.add(across ? cellOf(t, off) : cellOf(off, t))
    if (rand.next() < 0.25) {
      const next = Math.max(1, Math.min(N - 2, off + (rand.next() < 0.5 ? -1 : 1)))
      if (next !== off) {
        water.add(across ? cellOf(t, next) : cellOf(next, t))
        off = next
      }
    }
  }
  return water
}

// ── The map ─────────────────────────────────────────────────────────────────

export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N
export const revealed = (game: Game, x: number, y: number) => x >= game.reveal.x && y >= game.reveal.y && x < game.reveal.x + game.reveal.w && y < game.reveal.y + game.reveal.h

/** The building on [cell], if any. */
export function buildingAt(game: Game, cell: Cell) {
  const { x, y } = xyOf(cell)
  return game.buildings.find(b => (b.kind === 'house' ? b.x === x && b.y === y : x >= b.x && x < b.x + 2 && y >= b.y && y < b.y + 2))
}
/** Whether a car may stop at [cell]: a house or a workplace's door. */
const isDoor = (game: Game, cell: Cell) => game.buildings.some(b => b.door === cell)

const key = (a: Cell, b: Cell) => (a < b ? `${a}|${b}` : `${b}|${a}`)
export const linked = (game: Game, a: Cell, b: Cell) => game.links.has(key(a, b))

/** The cells linked to [cell]. */
export function neighbours(game: Game, cell: Cell): Cell[] {
  const { x, y } = xyOf(cell)
  const out: Cell[] = []
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && inside(x + dx, y + dy) && linked(game, cell, cellOf(x + dx, y + dy))) out.push(cellOf(x + dx, y + dy))
    }
  }
  return out
}

/** Whether the link [a]–[b] would cross a diagonal link already there (an X in one square). */
function crossesDiagonal(game: Game, a: Cell, b: Cell) {
  const p = xyOf(a)
  const q = xyOf(b)
  if (p.x === q.x || p.y === q.y) return false
  return linked(game, cellOf(p.x, q.y), cellOf(q.x, p.y))
}

const free = (game: Game, x: number, y: number) => inside(x, y) && !game.water.has(cellOf(x, y)) && !game.roads.has(cellOf(x, y)) && !buildingAt(game, cellOf(x, y))

/**
 * Lays road from [from] to its neighbour [to], linking them: [to] becomes road if it is free land
 * (or water, for a bridge piece). False when it cannot: no road left, a building, off the town.
 */
export function layRoad(game: Game, from: Cell, to: Cell): boolean {
  const p = xyOf(from)
  const q = xyOf(to)
  if (Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) !== 1 || !inside(q.x, q.y) || !revealed(game, q.x, q.y)) return false
  const fromDoor = isDoor(game, from)
  if (!game.roads.has(from) && !fromDoor) return false
  const there = buildingAt(game, to)
  if (there && there.door !== to) return false
  if (fromDoor && there) return false
  if (crossesDiagonal(game, from, to)) return false
  if (!there && !game.roads.has(to) && !placeRoad(game, to)) return false
  if (!linked(game, from, to)) {
    game.links.add(key(from, to))
    game.roadVersion++
  }
  return true
}

/** A road on the free cell [cell], from the stock; false when there is none left for it. */
export function placeRoad(game: Game, cell: Cell): boolean {
  const { x, y } = xyOf(cell)
  if (!inside(x, y) || !revealed(game, x, y) || game.roads.has(cell) || buildingAt(game, cell)) return false
  if (game.water.has(cell)) {
    if (game.stock.bridges <= 0) return false
    game.stock.bridges--
  } else {
    if (game.stock.roads <= 0) return false
    game.stock.roads--
  }
  game.roads.add(cell)
  game.roadVersion++
  game.events.push({ kind: 'road', x: x + 0.5, y: y + 0.5 })
  return true
}

/** Takes the road off [cell] (or a door's links), back into the stock; cars on it find another way. */
export function eraseRoad(game: Game, cell: Cell): boolean {
  const door = isDoor(game, cell)
  if (!game.roads.has(cell) && !door) return false
  let changed = false
  for (const other of neighbours(game, cell)) {
    game.links.delete(key(cell, other))
    changed = true
  }
  if (game.roads.has(cell)) {
    game.roads.delete(cell)
    if (game.water.has(cell)) game.stock.bridges++
    else game.stock.roads++
    if (game.roundabouts.delete(cell)) game.stock.roundabouts++
    changed = true
  }
  if (changed) {
    game.roadVersion++
    reroute(game)
  }
  return changed
}

/** A roundabout from the stock on the road [cell]: cars pass it several at a time. */
export function placeRoundabout(game: Game, cell: Cell) {
  if (!game.roads.has(cell) || game.roundabouts.has(cell) || game.stock.roundabouts <= 0) return false
  game.roundabouts.add(cell)
  game.stock.roundabouts--
  return true
}

// ── Routes ──────────────────────────────────────────────────────────────────

/** The quickest way from [from] to [to] over the roads, never through another building; empty if none. */
export function route(game: Game, from: Cell, to: Cell): Cell[] {
  if (from === to) return [from]
  const dist = new Map<Cell, number>([[from, 0]])
  const back = new Map<Cell, Cell>()
  const open: Cell[] = [from]
  const done = new Set<Cell>()
  while (open.length) {
    let bestIndex = 0
    for (let i = 1; i < open.length; i++) if (dist.get(open[i]!)! < dist.get(open[bestIndex]!)!) bestIndex = i
    const cell = open.splice(bestIndex, 1)[0]!
    if (done.has(cell)) continue
    done.add(cell)
    if (cell === to) break
    if (cell !== from && isDoor(game, cell)) continue
    const p = xyOf(cell)
    for (const next of neighbours(game, cell)) {
      const q = xyOf(next)
      const d = dist.get(cell)! + (p.x !== q.x && p.y !== q.y ? Math.SQRT2 : 1)
      if (d < (dist.get(next) ?? Infinity)) {
        dist.set(next, d)
        back.set(next, cell)
        open.push(next)
      }
    }
  }
  if (!back.has(to)) return []
  const path = [to]
  while (path[0] !== from) path.unshift(back.get(path[0]!)!)
  return path
}

/** Every door reachable from [from], with its distance over the roads. */
function reachable(game: Game, from: Cell) {
  const dist = new Map<Cell, number>([[from, 0]])
  const open: Cell[] = [from]
  while (open.length) {
    let bestIndex = 0
    for (let i = 1; i < open.length; i++) if (dist.get(open[i]!)! < dist.get(open[bestIndex]!)!) bestIndex = i
    const cell = open.splice(bestIndex, 1)[0]!
    if (cell !== from && isDoor(game, cell)) continue
    const p = xyOf(cell)
    for (const next of neighbours(game, cell)) {
      const q = xyOf(next)
      const d = dist.get(cell)! + (p.x !== q.x && p.y !== q.y ? Math.SQRT2 : 1)
      if (d < (dist.get(next) ?? Infinity)) {
        dist.set(next, d)
        open.push(next)
      }
    }
  }
  return dist
}

const edgeLength = (a: Cell, b: Cell) => {
  const p = xyOf(a)
  const q = xyOf(b)
  return p.x !== q.x && p.y !== q.y ? Math.SQRT2 : 1
}

/** After the roads changed: every car on its way looks for a way again from where it is going next. */
function reroute(game: Game) {
  for (const car of game.cars) {
    if (car.state !== 'out' && car.state !== 'back') continue
    const a = car.path[car.seg]!
    const b = car.path[car.seg + 1]
    if (b === undefined || !linked(game, a, b)) {
      sendHome(game, car)
      continue
    }
    const home = game.buildings.find(each => each.id === car.home)!
    const goal = car.state === 'out' ? game.buildings.find(each => each.id === car.target)?.door : home.door
    let onward = goal === undefined ? [] : route(game, b, goal)
    if (!onward.length && car.state === 'out') {
      // The workplace cannot be reached any more: back home.
      onward = route(game, b, home.door)
      car.state = 'back'
      car.target = null
    }
    if (!onward.length) {
      sendHome(game, car)
      continue
    }
    car.path = [a, ...onward]
    car.seg = 0
  }
}

/** A car stranded by a road taken away is home again at once. */
function sendHome(game: Game, car: Car) {
  const home = game.buildings.find(each => each.id === car.home)!
  car.state = 'home'
  car.target = null
  car.path = []
  car.seg = 0
  car.s = 0
  const at = xyOf(home.door)
  car.x = at.x + 0.5
  car.y = at.y + 0.5
}

// ── Time ────────────────────────────────────────────────────────────────────

export function step(game: Game) {
  if (game.phase !== 'play') return
  const rules = RULES[game.level]
  game.time += STEP
  game.weekTime += STEP
  game.houseClock += STEP
  game.workClock += STEP
  const works = game.buildings.filter(b => b.kind === 'work')
  if (game.workClock >= rules.workGap) {
    game.workClock = 0
    const colors = new Set(works.map(w => w.color))
    const color = colors.size < Math.min(COLORS.length, 1 + Math.floor(game.week / 2)) ? colors.size : game.rand.int(colors.size)
    if (addWork(game, color)) addHouse(game, color)
  }
  if (game.houseClock >= rules.houseGap * (game.buildings.length > 40 ? 1.5 : 1)) {
    game.houseClock = 0
    // The colour with the fewest houses for its workplaces gets the next one.
    const colors = [...new Set(works.map(w => w.color))]
    const need = (color: number) => game.buildings.filter(b => b.kind === 'house' && b.color === color).length / works.filter(w => w.color === color).length
    const color = colors.sort((a, b) => need(a) - need(b))[0]
    if (color !== undefined) addHouse(game, color)
  }
  for (const work of works) {
    work.pinClock += STEP * (rules.pinRate + rules.pinGrowth * (game.time / 60))
    // A new workplace is quiet for its first seconds.
    if (game.time - work.born < 6) work.pinClock = 0
    while (work.pinClock >= 1) {
      work.pinClock -= 1
      work.pins = Math.min(PIN_MOST, work.pins + 1)
    }
  }
  game.dispatchClock += STEP
  if (game.dispatchClock >= 0.25) {
    game.dispatchClock = 0
    dispatch(game)
  }
  drive(game)
  for (const work of works) {
    if (work.pins > PIN_ROOM) work.danger += STEP / rules.crowdLimit
    else work.danger = Math.max(0, work.danger - STEP / (rules.crowdLimit * 0.6))
    if (work.danger >= 1) {
      work.danger = 1
      game.phase = 'over'
      game.overAt = work.id
      const at = xyOf(work.door)
      game.events.push({ kind: 'over', x: at.x + 0.5, y: at.y + 0.5 })
      return
    }
  }
  if (game.weekTime >= rules.week) newWeek(game, rules)
}

/** Sends a car to each pin not yet on its way: the nearest car at home of the workplace's colour. */
function dispatch(game: Game) {
  for (const work of game.buildings) {
    if (work.kind !== 'work') continue
    const coming = game.cars.filter(car => car.target === work.id && car.state === 'out').length
    if (work.pins <= coming) continue
    let reach: Map<Cell, number> | undefined
    for (let wanted = work.pins - coming; wanted > 0; wanted--) {
      reach ??= reachable(game, work.door)
      let best: Car | undefined
      let bestDistance = Infinity
      for (const car of game.cars) {
        if (car.state !== 'home' || car.color !== work.color) continue
        const home = game.buildings.find(each => each.id === car.home)!
        const d = reach.get(home.door)
        if (d !== undefined && d < bestDistance) {
          best = car
          bestDistance = d
        }
      }
      if (!best) break
      const home = game.buildings.find(each => each.id === best.home)!
      const path = route(game, home.door, work.door)
      if (path.length < 2) break
      best.state = 'out'
      best.target = work.id
      best.path = path
      best.seg = 0
      best.s = 0
    }
  }
}

/** Where along its way [car] is, as a crossing sees it: the cell it is in the middle of, if any. */
function zoneOf(car: Car): Cell | undefined {
  if (car.state !== 'out' && car.state !== 'back') return undefined
  const a = car.path[car.seg]!
  const b = car.path[car.seg + 1]
  if (b === undefined) return undefined
  if (car.s < ZONE) return a
  if (edgeLength(a, b) - car.s < ZONE) return b
  return undefined
}

/** Cars a cell lets through at once: one at a crossing of three roads or more, more at a roundabout, any number elsewhere. */
function roomAt(game: Game, cell: Cell) {
  if (isDoor(game, cell)) return Infinity
  if (game.roundabouts.has(cell)) return 4
  return neighbours(game, cell).length >= 3 ? 1 : Infinity
}

function drive(game: Game) {
  const moving = game.cars.filter(car => car.state === 'out' || car.state === 'back')
  const inZone = new Map<Cell, number>()
  for (const car of moving) {
    const zone = zoneOf(car)
    if (zone !== undefined) inZone.set(zone, (inZone.get(zone) ?? 0) + 1)
  }
  for (const car of game.cars) {
    if (car.state === 'parked') {
      car.wait -= STEP
      if (car.wait <= 0) {
        const home = game.buildings.find(each => each.id === car.home)!
        const work = game.buildings.find(each => each.id === car.target)
        const path = work ? route(game, work.door, home.door) : []
        if (path.length < 2) sendHome(game, car)
        else {
          car.state = 'back'
          car.target = null
          car.path = path
          car.seg = 0
          car.s = 0
        }
      }
      continue
    }
    if (car.state !== 'out' && car.state !== 'back') continue
    const a = car.path[car.seg]!
    const b = car.path[car.seg + 1]!
    const length = edgeLength(a, b)
    let wanted = car.s + CAR_SPEED * STEP
    // Keep back from the car ahead on the same way.
    for (const other of moving) {
      if (other === car) continue
      if (other.path[other.seg] === a && other.path[other.seg + 1] === b && other.s > car.s) wanted = Math.min(wanted, other.s - GAP)
    }
    // Into a crossing only if there is room in it.
    const zoneBefore = zoneOf(car)
    if (wanted > length - ZONE && zoneBefore !== b) {
      if ((inZone.get(b) ?? 0) >= roomAt(game, b)) wanted = Math.min(wanted, length - ZONE - 0.001)
    }
    if (wanted >= length) {
      const c = car.path[car.seg + 2]
      if (c === undefined) {
        car.s = length
        arrive(game, car)
        continue
      }
      const spill = wanted - length
      // The next way must have room at its start.
      const blocked = moving.some(other => other !== car && other.path[other.seg] === b && other.path[other.seg + 1] === c && other.s < spill + GAP)
      if (blocked) wanted = length
      else {
        car.seg++
        car.s = spill
        place(car)
        updateZone(inZone, zoneBefore, zoneOf(car))
        continue
      }
    }
    car.s = Math.max(car.s, wanted)
    place(car)
    updateZone(inZone, zoneBefore, zoneOf(car))
  }
}

function updateZone(inZone: Map<Cell, number>, before: Cell | undefined, after: Cell | undefined) {
  if (before === after) return
  if (before !== undefined) inZone.set(before, (inZone.get(before) ?? 1) - 1)
  if (after !== undefined) inZone.set(after, (inZone.get(after) ?? 0) + 1)
}

function place(car: Car) {
  const a = xyOf(car.path[car.seg]!)
  const b = xyOf(car.path[car.seg + 1] ?? car.path[car.seg]!)
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const t = Math.min(1, car.s / length)
  car.x = a.x + 0.5 + (b.x - a.x) * t
  car.y = a.y + 0.5 + (b.y - a.y) * t
  if (length) car.angle = Math.atan2(b.y - a.y, b.x - a.x)
}

function arrive(game: Game, car: Car) {
  if (car.state === 'out') {
    const work = game.buildings.find(each => each.id === car.target)
    if (work && work.pins > 0) {
      work.pins--
      game.score++
      const at = xyOf(work.door)
      game.events.push({ kind: 'trip', x: at.x + 0.5, y: at.y + 0.5 })
    }
    car.state = 'parked'
    car.wait = 0.7
  } else {
    sendHome(game, car)
  }
}

function addHouse(game: Game, color: number) {
  const works = game.buildings.filter(b => b.kind === 'work' && b.color === color)
  for (let tries = 0; tries < 80; tries++) {
    const work = works.length ? game.rand.pick(works) : undefined
    const spread = tries < 50 ? 5 : 9
    const x = work ? work.x + game.rand.between(-spread, spread + 1) : game.rand.between(game.reveal.x, game.reveal.x + game.reveal.w - 1)
    const y = work ? work.y + game.rand.between(-spread, spread + 1) : game.rand.between(game.reveal.y, game.reveal.y + game.reveal.h - 1)
    if (!free(game, x, y) || !revealed(game, x, y)) continue
    // Room to drive away: at least two free or road neighbours, and no other building touching it.
    let open = 0
    let touching = false
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx
      const ny = y + dy
      if (!inside(nx, ny) || !revealed(game, nx, ny)) continue
      if (buildingAt(game, cellOf(nx, ny))) touching = true
      else if (!game.water.has(cellOf(nx, ny))) open++
    }
    if (open < 2 || (touching && tries < 60)) continue
    const cell = cellOf(x, y)
    const house: Building = { id: game.nextId++, kind: 'house', color, x, y, door: cell, pins: 0, danger: 0, born: game.time, pinClock: 0 }
    game.buildings.push(house)
    game.cars.push({ id: game.nextId++, home: house.id, color, state: 'home', target: null, path: [], seg: 0, s: 0, wait: 0, x: x + 0.5, y: y + 0.5, angle: 0 })
    if (game.time > 0) game.events.push({ kind: 'house', x: x + 0.5, y: y + 0.5 })
    return house
  }
  return undefined
}

function addWork(game: Game, color: number) {
  const r = game.reveal
  for (let tries = 0; tries < 120; tries++) {
    const x = game.rand.between(r.x + 1, r.x + r.w - 3)
    const y = game.rand.between(r.y + 1, r.y + r.h - 3)
    let ok = true
    // Its 2 × 2 and a ring of free land round it.
    for (let dy = -1; dy <= 2 && ok; dy++) for (let dx = -1; dx <= 2 && ok; dx++) if (!free(game, x + dx, y + dy)) ok = false
    if (!ok) continue
    if (game.buildings.some(b => b.kind === 'work' && Math.abs(b.x - x) < 6 && Math.abs(b.y - y) < 6) && tries < 90) continue
    const corner = game.rand.int(4)
    const door = cellOf(x + (corner % 2), y + Math.floor(corner / 2))
    const work: Building = { id: game.nextId++, kind: 'work', color, x, y, door, pins: 0, danger: 0, born: game.time, pinClock: 0 }
    game.buildings.push(work)
    if (game.time > 0) game.events.push({ kind: 'work', x: x + 1, y: y + 1 })
    return work
  }
  return undefined
}

function newWeek(game: Game, rules: Rules) {
  game.week++
  game.weekTime = 0
  game.stock.roads += rules.weekRoads
  const r = game.reveal
  const w = Math.min(N, r.w + 2)
  const h = Math.min(N, r.h + 2)
  game.reveal = { x: Math.max(0, Math.floor(N / 2 - w / 2)), y: Math.max(0, Math.floor(N / 2 - h / 2)), w, h }
  game.offer = game.rand.shuffle<Reward>(['roads', 'bridge', 'roundabout']).slice(0, 2)
  game.phase = 'reward'
  game.events.push({ kind: 'week', x: N / 2, y: N / 2 })
}

export const REWARD_ROADS = 10

export function choose(game: Game, reward: Reward) {
  if (game.phase !== 'reward' || !game.offer.includes(reward)) return
  if (reward === 'roads') game.stock.roads += REWARD_ROADS
  if (reward === 'bridge') game.stock.bridges += 2
  if (reward === 'roundabout') game.stock.roundabouts++
  game.offer = []
  game.phase = 'play'
}
