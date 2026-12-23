import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Small Realms: a little 4X on a hex map. Each realm starts with a city, a warrior and a settler.
 * Cities work the best tiles around them, grow on food, build on production and earn gold; settlers
 * found new cities; warriors, knights and catapults fight. Rival realms expand and fight each other
 * as well as you. Take every rival city, or have the best realm when turn 100 ends.
 */
export type Terrain = 'plains' | 'forest' | 'hills' | 'water' | 'mountain'
export type UnitKind = 'settler' | 'warrior' | 'knight' | 'catapult'
export type Build = UnitKind | 'walls'

export const TURNS = 100
export const YIELD: Record<Terrain, { food: number; prod: number; gold: number }> = {
  plains: { food: 2, prod: 1, gold: 0 },
  forest: { food: 1, prod: 2, gold: 0 },
  hills: { food: 0, prod: 2, gold: 1 },
  water: { food: 1, prod: 0, gold: 1 },
  mountain: { food: 0, prod: 0, gold: 0 },
}
export const UNITS: Record<UnitKind, { strength: number; moves: number; cost: number; icon: string }> = {
  settler: { strength: 0, moves: 1, cost: 18, icon: '🛖' },
  warrior: { strength: 2, moves: 1, cost: 8, icon: '🗡️' },
  knight: { strength: 4, moves: 2, cost: 16, icon: '🐎' },
  catapult: { strength: 6, moves: 1, cost: 18, icon: '🪨' },
}
export const WALLS_COST = 15
export const costOf = (build: Build) => (build === 'walls' ? WALLS_COST : UNITS[build].cost)
export const COLORS = ['#2f7bff', '#e5484d', '#f2c230', '#9b5de5'] as const
export const CITY_NAMES = ['Ashford', 'Brindle', 'Corvale', 'Dunmoor', 'Elmstead', 'Farrow', 'Glenhurst', 'Harrowgate', 'Ivywick', 'Juniper', 'Kestrel', 'Lowmere', 'Marrow', 'Northam', 'Oakhollow', 'Pellgrim', 'Quarry', 'Rookby', 'Stonehelm', 'Thistle', 'Umberlee', 'Vantor', 'Wexley', 'Yarrow', 'Zennor', 'Amberly', 'Bexhill', 'Caldor', 'Drayton', 'Eskdale', 'Fenwick', 'Gorran'] as const

export type City = { id: number; owner: number; at: number; name: number; size: number; food: number; prod: number; build: Build; hp: number; walls: boolean; capital: boolean }
export type Unit = { id: number; owner: number; kind: UnitKind; at: number; hp: number; moves: number; /** Where a computer settler is headed. */ goal?: number }
export type Player = { gold: number; alive: boolean }
/** A mark on the map of something that just happened, for the page to flash. */
export type Flash = { at: number; kind: 'hit' | 'capture' | 'found' | 'lost' | 'grow'; owner: number }

export type Game = {
  v: 1
  seed: string
  level: Level
  rolls: number
  w: number
  h: number
  tiles: Terrain[]
  turn: number
  players: Player[]
  cities: City[]
  units: Unit[]
  /** Tiles you have seen, 1 or 0. */
  seen: number[]
  next: number
  names: number
  flashes: Flash[]
  over: boolean
  won?: boolean
}

const RIVALS: Record<Level, number> = { easy: 1, medium: 2, hard: 3 }
/** How much faster the rivals build, by level. */
const RIVAL_PROD: Record<Level, number> = { easy: 0.85, medium: 1, hard: 1.25 }

// ---- the hex grid (pointy tops, odd rows pushed right) ----

export function neighbors(game: { w: number; h: number }, index: number): number[] {
  const r = Math.floor(index / game.w)
  const c = index % game.w
  const odd = r & 1
  const steps = odd ? [[0, -1], [1, -1], [-1, 0], [1, 0], [0, 1], [1, 1]] : [[-1, -1], [0, -1], [-1, 0], [1, 0], [-1, 1], [0, 1]]
  const out: number[] = []
  for (const [dc, dr] of steps) {
    const nc = c + dc!
    const nr = r + dr!
    if (nc >= 0 && nc < game.w && nr >= 0 && nr < game.h) out.push(nr * game.w + nc)
  }
  return out
}
function cube(game: { w: number }, index: number) {
  const r = Math.floor(index / game.w)
  const c = index % game.w
  const x = c - (r - (r & 1)) / 2
  return { x, z: r, y: -x - r }
}
export function distance(game: { w: number }, a: number, b: number) {
  const p = cube(game, a)
  const q = cube(game, b)
  return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y), Math.abs(p.z - q.z))
}
export const passable = (terrain: Terrain) => terrain !== 'water' && terrain !== 'mountain'
function within(game: Game, at: number, radius: number) {
  const out: number[] = []
  for (let i = 0; i < game.tiles.length; i++) if (distance(game, at, i) <= radius) out.push(i)
  return out
}

function luck(game: Game, salt: string) {
  game.rolls++
  return new Random(game.seed, `realms|${salt}|${game.rolls}`)
}

// ---- a new world ----

export function newGame(seed: string, level: Level): Game {
  const random = new Random(seed, `realms-map|${level}`)
  const count = 1 + RIVALS[level]
  const w = count > 2 ? 16 : 14
  const h = count > 2 ? 11 : 10
  const size = w * h
  const smooth = (values: number[]) => values.map((v, i) => {
    const around = neighbors({ w, h }, i)
    return (v * 2 + around.reduce((sum, j) => sum + values[j]!, 0)) / (2 + around.length)
  })
  let height = Array.from({ length: size }, () => random.next())
  let wood = Array.from({ length: size }, () => random.next())
  for (let k = 0; k < 2; k++) {
    height = smooth(height)
    wood = smooth(wood)
  }
  const tiles: Terrain[] = height.map((v, i) => {
    const r = Math.floor(i / w)
    const c = i % w
    const edge = Math.min(r, c, h - 1 - r, w - 1 - c)
    const value = v - (edge === 0 ? 0.12 : 0)
    if (value < 0.4) return 'water'
    if (value > 0.66) return 'mountain'
    if (value > 0.59) return 'hills'
    return wood[i]! > 0.52 ? 'forest' : 'plains'
  })
  // Keep only the biggest piece of land, so every realm can reach every other.
  const piece = new Int32Array(size).fill(-1)
  let best = -1
  let bestSize = 0
  for (let i = 0; i < size; i++) {
    if (piece[i] !== -1 || !passable(tiles[i]!)) continue
    const stack = [i]
    piece[i] = i
    let n = 0
    while (stack.length) {
      const at = stack.pop()!
      n++
      for (const next of neighbors({ w, h }, at)) if (piece[next] === -1 && passable(tiles[next]!)) {
        piece[next] = i
        stack.push(next)
      }
    }
    if (n > bestSize) {
      bestSize = n
      best = i
    }
  }
  for (let i = 0; i < size; i++) if (passable(tiles[i]!) && piece[i] !== best) tiles[i] = 'water'
  const game: Game = { v: 1, seed, level, rolls: 0, w, h, tiles, turn: 1, players: [], cities: [], units: [], seen: Array(size).fill(0), next: 1, names: 0, flashes: [], over: false }
  // Starts far apart, on open land with room around.
  const land = [...tiles.keys()].filter(i => passable(tiles[i]!) && tiles[i] !== 'hills' && neighbors(game, i).filter(j => passable(tiles[j]!)).length >= 4)
  const starts: number[] = [random.pick(land)]
  while (starts.length < count) {
    let far = land[0]!
    let farthest = -1
    for (const i of land) {
      const d = Math.min(...starts.map(s => distance(game, s, i))) + random.next() * 0.5
      if (d > farthest) {
        farthest = d
        far = i
      }
    }
    starts.push(far)
  }
  starts.forEach((at, owner) => {
    game.players.push({ gold: 10, alive: true })
    found(game, owner, at, true)
    const free = neighbors(game, at).filter(i => passable(tiles[i]!))
    game.units.push({ id: game.next++, owner, kind: 'warrior', at, hp: 10, moves: 1 })
    game.units.push({ id: game.next++, owner, kind: 'settler', at: free[0] ?? at, hp: 10, moves: 1 })
  })
  look(game)
  return game
}

function found(game: Game, owner: number, at: number, capital = false) {
  const city: City = { id: game.next++, owner, at, name: game.names++ % CITY_NAMES.length, size: 1, food: 0, prod: 0, build: 'warrior', hp: 20, walls: false, capital }
  game.cities.push(city)
  game.flashes.push({ at, kind: 'found', owner })
  return city
}

/** Marks what you see: two tiles around your units and cities. */
export function look(game: Game) {
  for (const each of [...game.units.filter(u => u.owner === 0), ...game.cities.filter(c => c.owner === 0)])
    for (const i of within(game, each.at, 2)) game.seen[i] = 1
}
/** What you see right now (not only remember). */
export function visible(game: Game): Set<number> {
  const out = new Set<number>()
  for (const each of [...game.units.filter(u => u.owner === 0), ...game.cities.filter(c => c.owner === 0)]) for (const i of within(game, each.at, 2)) out.add(i)
  return out
}

// ---- cities ----

export const cityAt = (game: Game, at: number) => game.cities.find(c => c.at === at)
export const unitAt = (game: Game, at: number) => game.units.find(u => u.at === at)

/** The tiles a city works (its own and the best [size] around it) and what they yield. */
export function yields(game: Game, city: City) {
  const around = within(game, city.at, 2).filter(i => i !== city.at && !game.cities.some(c => c.at === i))
  const score = (i: number) => {
    const y = YIELD[game.tiles[i]!]
    return y.food * 1.2 + y.prod + y.gold * 0.8
  }
  const worked = around.sort((a, b) => score(b) - score(a)).slice(0, city.size)
  const total = { food: 2, prod: 1, gold: 1 }
  for (const i of worked) {
    const y = YIELD[game.tiles[i]!]
    total.food += y.food
    total.prod += y.prod
    total.gold += y.gold
  }
  if (city.owner !== 0) total.prod = Math.round(total.prod * RIVAL_PROD[game.level])
  return { ...total, worked }
}
export const growAt = (city: City) => 8 + city.size * 4
export const territory = (game: Game, city: City) => within(game, city.at, Math.min(2, 1 + Math.floor(city.size / 3)))

function runCities(game: Game, owner: number) {
  for (const city of game.cities.filter(c => c.owner === owner)) {
    const y = yields(game, city)
    game.players[owner]!.gold += y.gold
    city.food += y.food - city.size * 2
    if (city.food >= growAt(city)) {
      city.food = 0
      city.size++
      if (owner === 0) game.flashes.push({ at: city.at, kind: 'grow', owner })
    } else if (city.food < 0) {
      if (city.size > 1) city.size--
      city.food = 0
    }
    city.hp = Math.min(20, city.hp + 3)
    city.prod += y.prod
    const cost = costOf(city.build)
    if (city.prod >= cost) {
      if (city.build === 'walls') {
        if (!city.walls) {
          city.walls = true
          city.prod -= cost
        }
        city.build = 'warrior'
        continue
      }
      if (city.build === 'settler' && city.size < 2) continue
      const spot = unitAt(game, city.at) ? neighbors(game, city.at).find(i => passable(game.tiles[i]!) && !unitAt(game, i) && !(cityAt(game, i) && cityAt(game, i)!.owner !== owner)) : city.at
      if (spot === undefined) continue
      city.prod -= cost
      if (city.build === 'settler') city.size--
      game.units.push({ id: game.next++, owner, kind: city.build, at: spot, hp: 10, moves: 0 })
    }
  }
}

export function setBuild(game: Game, cityId: number, build: Build) {
  const city = game.cities.find(c => c.id === cityId)
  if (!city || city.owner !== 0 || (build === 'walls' && city.walls)) return
  city.build = build
}
/** What it costs to finish the build now. */
export const buyCost = (city: City) => Math.max(0, costOf(city.build) - city.prod) * 2
export function buy(game: Game, cityId: number) {
  const city = game.cities.find(c => c.id === cityId)
  if (!city || city.owner !== 0) return
  const cost = buyCost(city)
  if (game.players[0]!.gold < cost) return
  game.players[0]!.gold -= cost
  city.prod = costOf(city.build)
}

// ---- moving and fighting ----

const stepCost = (game: Game, to: number, left: number) => (game.tiles[to] === 'forest' || game.tiles[to] === 'hills' ? left : 1)

/** Where [unit] can go this turn, and what it can attack. */
export function reach(game: Game, unit: Unit): { moves: Map<number, number>; attacks: Set<number> } {
  const moves = new Map<number, number>()
  const attacks = new Set<number>()
  if (unit.moves <= 0) return { moves, attacks }
  const queue: [number, number][] = [[unit.at, unit.moves]]
  const best = new Map<number, number>([[unit.at, unit.moves]])
  while (queue.length) {
    const [at, left] = queue.shift()!
    for (const next of neighbors(game, at)) {
      if (!passable(game.tiles[next]!)) continue
      const other = unitAt(game, next)
      const city = cityAt(game, next)
      if ((other && other.owner !== unit.owner) || (city && city.owner !== unit.owner)) {
        if (unit.kind !== 'settler') attacks.add(next)
        continue
      }
      if (other) continue
      const remain = left - stepCost(game, next, left)
      if ((best.get(next) ?? -1) >= remain) continue
      best.set(next, remain)
      moves.set(next, remain)
      if (remain > 0) queue.push([next, remain])
    }
  }
  return { moves, attacks }
}

function strengthOf(game: Game, unit: Unit, defending: boolean) {
  let value = UNITS[unit.kind].strength * (0.5 + unit.hp / 20)
  if (unit.kind === 'catapult' && defending) value = 1.5
  if (defending) {
    const terrain = game.tiles[unit.at]
    if (terrain === 'forest' || terrain === 'hills') value *= 1.5
    const city = cityAt(game, unit.at)
    if (city) value *= city.walls ? 2 : 1.5
  }
  return Math.max(0.5, value)
}
const cityStrength = (city: City) => (3 + city.size) * (city.walls ? 1.6 : 1) * (0.5 + city.hp / 40)

/** The odds of [unit] attacking [at], as the share of damage it would deal: over 0.5 is good. */
export function odds(game: Game, unit: Unit, at: number) {
  const target = unitAt(game, at)
  const city = cityAt(game, at)
  const mine = UNITS[unit.kind].strength * (0.5 + unit.hp / 20) * (unit.kind === 'catapult' && !city ? 0.4 : 1)
  const theirs = target ? strengthOf(game, target, true) : city ? cityStrength(city) : 1
  return mine / (mine + theirs)
}

function removeUnit(game: Game, unit: Unit) {
  game.units = game.units.filter(u => u !== unit)
}

/** Attacks the unit or city at [at] with [unit]. */
function attack(game: Game, unit: Unit, at: number) {
  const random = luck(game, 'fight')
  const target = unitAt(game, at)
  const city = cityAt(game, at)
  const share = odds(game, unit, at)
  const roll = 0.75 + random.next() * 0.5
  const dealt = Math.max(1, Math.round(10 * share * roll * (target ? 1 : 0.8)))
  const taken = unit.kind === 'catapult' && city ? 0 : Math.max(0, Math.round(10 * (1 - share) * (2 - roll) * 0.8))
  unit.moves = 0
  game.flashes.push({ at, kind: 'hit', owner: unit.owner })
  if (target) {
    target.hp -= dealt
    if (target.hp <= 0) removeUnit(game, target)
  } else if (city) {
    city.hp -= dealt
    if (city.hp <= 0 && unit.kind !== 'catapult') {
      const loser = city.owner
      city.owner = unit.owner
      city.hp = 10
      city.size = Math.max(1, city.size - 1)
      city.capital = false
      city.food = 0
      city.prod = 0
      city.build = 'warrior'
      unit.at = at
      game.flashes.push({ at, kind: unit.owner === 0 ? 'capture' : 'lost', owner: unit.owner })
      checkRealm(game, loser)
    } else city.hp = Math.max(1, city.hp)
  }
  unit.hp -= taken
  if (unit.hp <= 0) removeUnit(game, unit)
}

function checkRealm(game: Game, owner: number) {
  if (game.cities.some(c => c.owner === owner)) return
  game.players[owner]!.alive = false
  game.units = game.units.filter(u => u.owner !== owner)
  if (owner === 0) {
    game.over = true
    game.won = false
  } else if (game.players.every((p, i) => i === 0 || !p.alive)) {
    game.over = true
    game.won = true
  }
}

/** Moves your [unit] to [to], or attacks there; returns whether anything happened. */
export function act(game: Game, unitId: number, to: number): boolean {
  const unit = game.units.find(u => u.id === unitId)
  if (!unit || game.over) return false
  const { moves, attacks } = reach(game, unit)
  if (attacks.has(to) && neighbors(game, unit.at).includes(to)) {
    attack(game, unit, to)
    if (unit.owner === 0) look(game)
    return true
  }
  if (!moves.has(to)) return false
  unit.at = to
  unit.moves = moves.get(to)!
  if (unit.owner === 0) look(game)
  return true
}

/** Whether a settler may found a city where it stands: on open land, three tiles from any city. */
export const canFound = (game: Game, unit: Unit) => unit.kind === 'settler' && passable(game.tiles[unit.at]!) && game.cities.every(c => distance(game, c.at, unit.at) >= 3)
export function settle(game: Game, unitId: number) {
  const unit = game.units.find(u => u.id === unitId)
  if (!unit || !canFound(game, unit)) return false
  removeUnit(game, unit)
  found(game, unit.owner, unit.at)
  if (unit.owner === 0) look(game)
  return true
}

/** Skips a unit for this turn. */
export function rest(game: Game, unitId: number) {
  const unit = game.units.find(u => u.id === unitId)
  if (unit) unit.moves = 0
}

// ---- the computer's realms ----

/** A step from [from] toward [target] over land, around units of [owner]; undefined when stuck. */
function stepToward(game: Game, from: number, target: number, owner: number): number | undefined {
  const far = new Int32Array(game.tiles.length).fill(-1)
  far[target] = 0
  const queue = [target]
  while (queue.length) {
    const at = queue.shift()!
    if (at === from) break
    for (const next of neighbors(game, at)) {
      if (far[next] !== -1 || !passable(game.tiles[next]!)) continue
      far[next] = far[at]! + 1
      queue.push(next)
    }
  }
  let best: number | undefined
  let bestFar = far[from] === -1 ? Infinity : far[from]!
  for (const next of neighbors(game, from)) {
    if (far[next] === -1 || far[next]! >= bestFar) continue
    const other = unitAt(game, next)
    if (other && other.owner === owner) continue
    best = next
    bestFar = far[next]!
  }
  return best
}

function siteValue(game: Game, at: number) {
  return within(game, at, 1).reduce((sum, i) => {
    const y = YIELD[game.tiles[i]!]
    return sum + y.food * 1.2 + y.prod + y.gold
  }, 0)
}

function playRealm(game: Game, owner: number) {
  const cities = game.cities.filter(c => c.owner === owner)
  const units = () => game.units.filter(u => u.owner === owner)
  const foes = (at: number, radius: number) => game.units.some(u => u.owner !== owner && u.kind !== 'settler' && distance(game, u.at, at) <= radius)
  const army = units().filter(u => u.kind !== 'settler')
  const settlers = units().filter(u => u.kind === 'settler').length
  const wantCities = 3 + (game.level === 'hard' ? 3 : game.level === 'medium' ? 2 : 1)
  // What each city builds next.
  for (const city of cities) {
    if (city.prod > 0 && city.build !== 'warrior') continue
    const guarded = unitAt(game, city.at)?.owner === owner
    if (!guarded || foes(city.at, 3)) city.build = city.size >= 3 && game.turn > 20 ? 'knight' : 'warrior'
    else if (cities.length + settlers < wantCities && city.size >= 2 && settlers < 1 && game.turn < 70) city.build = 'settler'
    else if (!city.walls && foes(city.at, 5) && city.size >= 3) city.build = 'walls'
    else if (army.length < cities.length * 2 + 1) city.build = game.turn > 25 ? (army.length % 3 === 2 ? 'catapult' : 'knight') : 'warrior'
    else city.build = city.walls ? 'knight' : 'walls'
  }
  // Settlers head for good free sites.
  for (const unit of units().filter(u => u.kind === 'settler')) {
    if (canFound(game, unit) && (unit.goal === undefined || unit.goal === unit.at || siteValue(game, unit.at) >= siteValue(game, unit.goal) - 1)) {
      settle(game, unit.id)
      continue
    }
    if (unit.goal === undefined || game.cities.some(c => distance(game, c.at, unit.goal!) < 3)) {
      let best: number | undefined
      let bestValue = -Infinity
      for (let i = 0; i < game.tiles.length; i++) {
        if (!passable(game.tiles[i]!) || game.cities.some(c => distance(game, c.at, i) < 3)) continue
        const value = siteValue(game, i) - distance(game, unit.at, i) * 1.2
        if (value > bestValue) {
          bestValue = value
          best = i
        }
      }
      unit.goal = best
    }
    if (unit.goal === undefined) continue
    for (let k = 0; k < 3 && unit.moves > 0; k++) {
      const next = stepToward(game, unit.at, unit.goal, owner)
      if (next === undefined || !act(game, unit.id, next)) break
    }
  }
  // Fighters: one guards each city, the rest gather and then march on the nearest foreign city.
  const guards = new Set<number>()
  for (const city of game.cities.filter(c => c.owner === owner)) {
    const guard = unitAt(game, city.at)
    if (guard && guard.owner === owner) guards.add(guard.id)
  }
  const free = units().filter(u => u.kind !== 'settler' && !guards.has(u.id))
  const march = free.length >= (game.level === 'easy' ? 4 : 3) || game.turn > 60
  for (const unit of free) {
    for (let k = 0; k < 3 && unit.moves > 0 && game.units.includes(unit); k++) {
      // Strike an adjacent foe when the odds are fair.
      const targets = neighbors(game, unit.at).filter(i => {
        const u = unitAt(game, i)
        const c = cityAt(game, i)
        return (u && u.owner !== owner) || (c && c.owner !== owner)
      })
      const strike = targets.filter(i => (unit.kind !== 'catapult' || cityAt(game, i)) && odds(game, unit, i) >= 0.45).sort((a, b) => odds(game, unit, b) - odds(game, unit, a))[0]
      if (strike !== undefined) {
        attack(game, unit, strike)
        break
      }
      // An empty city of ours with no guard: go home.
      const bare = game.cities.filter(c => c.owner === owner && !unitAt(game, c.at)).sort((a, b) => distance(game, unit.at, a.at) - distance(game, unit.at, b.at))[0]
      let goal: number | undefined
      if (bare && distance(game, unit.at, bare.at) <= 4) goal = bare.at
      else if (march) goal = game.cities.filter(c => c.owner !== owner).sort((a, b) => distance(game, unit.at, a.at) - distance(game, unit.at, b.at))[0]?.at
      else {
        const home = game.cities.filter(c => c.owner === owner).sort((a, b) => distance(game, unit.at, a.at) - distance(game, unit.at, b.at))[0]
        if (home && distance(game, unit.at, home.at) > 2) goal = home.at
      }
      if (goal === undefined || goal === unit.at) break
      const next = stepToward(game, unit.at, goal, owner)
      if (next === undefined) break
      const blocker = unitAt(game, next)
      const city = cityAt(game, next)
      if ((blocker && blocker.owner !== owner) || (city && city.owner !== owner)) {
        if ((unit.kind !== 'catapult' || city) && odds(game, unit, next) >= 0.35) attack(game, unit, next)
        break
      }
      if (!act(game, unit.id, next)) break
    }
  }
  // Spend gold on a city in danger.
  const player = game.players[owner]!
  for (const city of game.cities.filter(c => c.owner === owner)) if (foes(city.at, 2) && player.gold >= buyCost(city) && city.build !== 'settler') {
    player.gold -= buyCost(city)
    city.prod = costOf(city.build)
  }
}

function refresh(game: Game, owner: number) {
  for (const unit of game.units.filter(u => u.owner === owner)) {
    const inCity = cityAt(game, unit.at)?.owner === owner
    if (unit.moves === UNITS[unit.kind].moves || inCity) unit.hp = Math.min(10, unit.hp + (inCity ? 3 : 1))
    unit.moves = UNITS[unit.kind].moves
  }
}

/** Ends your turn: your cities work, each rival realm moves and works, and a new turn begins. */
export function endTurn(game: Game, autoplay = false) {
  if (game.over) return
  game.flashes = []
  if (autoplay) playRealm(game, 0)
  runCities(game, 0)
  for (let owner = 1; owner < game.players.length && !game.over; owner++) {
    if (!game.players[owner]!.alive) continue
    refresh(game, owner)
    playRealm(game, owner)
    runCities(game, owner)
  }
  if (game.over) return
  game.turn++
  refresh(game, 0)
  look(game)
  if (game.turn > TURNS) {
    game.turn = TURNS
    game.over = true
    const scores = game.players.map((_, i) => scoreOf(game, i))
    game.won = scores[0]! >= Math.max(...scores)
  }
}

/** A realm's standing: cities, people, and a little for gold. */
export function scoreOf(game: Game, owner: number) {
  const cities = game.cities.filter(c => c.owner === owner)
  return cities.length * 10 + cities.reduce((sum, c) => sum + c.size * 3, 0) + Math.floor(game.players[owner]!.gold / 20)
}
