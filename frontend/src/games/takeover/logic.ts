import type { Level } from '../registry'

/*
 * Takeover: a real-time fight over islands in the sea between three armies, blue (the player), red
 * and yellow. The islands are made of hexes, and every hex is held on its own, coloured by the army
 * holding it (grey ones belong to nobody yet). Hexes with a town (a camp, barracks or a bunker) fill
 * up with soldiers by themselves, faster the more of their island their army holds; plain land only
 * keeps the soldiers sent to it. A squad is sent from one or more hexes to any other: it marches over
 * land and sails over the sea, fighting any enemy squad it meets; at a hex of its own it joins, at any
 * other it fights the soldiers there and takes the hex over if it outnumbers them. Bunkers hold out
 * better and shoot at enemy squads going by. A town can be built up, and a camp built on plain land,
 * with soldiers. An army with no town left is beaten, and its land falls back to nobody.
 *
 * All state is plain data; the random numbers come from [Game.rng], kept with it.
 */

export const W = 240
export const H = 360

/** 0 for nobody (grey), then blue (the player), red, yellow. */
export type Owner = 0 | 1 | 2 | 3
export const PLAYER: Owner = 1
export const ARMIES: readonly Owner[] = [1, 2, 3]

export const BASE_KINDS = ['land', 'camp', 'barracks', 'bunker'] as const
export type BaseKind = (typeof BASE_KINDS)[number]
export const MAX_LEVEL = 3

/** A hex of land: [col] and [row] on the grid (odd rows shifted right), [island] the island it is part of. */
export type Base = { id: number; col: number; row: number; island: number; x: number; y: number; kind: BaseKind; level: number; owner: Owner; troops: number; reload: number; settle?: number }
export type Squad = { id: number; owner: Owner; from: number; to: number; x: number; y: number; count: number }

export type Event =
  | { kind: 'taken'; base: number; owner: Owner; was: Owner }
  | { kind: 'held'; base: number }
  | { kind: 'settled'; base: number; from: number; owner: Owner }
  | { kind: 'clash'; x: number; y: number }
  | { kind: 'shot'; base: number; squad: number; x: number; y: number }
  | { kind: 'sent'; owner: Owner; from: number; to: number; count: number }
  | { kind: 'upgraded'; base: number }
  | { kind: 'out'; owner: Owner }
  | { kind: 'won' }
  | { kind: 'lost' }

export type Game = {
  v: 1
  level: Level
  rng: number
  time: number
  bases: Base[]
  squads: Squad[]
  nextId: number
  /** When each army's commander thinks next (index by owner; the player's is unused). */
  think: number[]
  /** Armies beaten, in order. */
  out: Owner[]
  over?: 'won' | 'lost'
  /** How many bases the player took over, for the result. */
  taken: number
  events: Event[]
}

/** Soldiers a squad walks per second, in screen pixels. */
export const SPEED = 22
/** The hex grid: pointy-topped hexes [HEX] from middle to corner, [COLS] × [ROWS] of them. */
export const HEX = 13
export const COLS = 10
export const ROWS = 18
const HEX_W = Math.sqrt(3) * HEX
export const hexX = (col: number, row: number) => (W - (COLS + 0.5) * HEX_W) / 2 + HEX_W / 2 + (col + (row % 2) * 0.5) * HEX_W
export const hexY = (row: number) => (H - (ROWS - 1) * HEX * 1.5) / 2 + row * HEX * 1.5
/** The six hexes around [col], [row]. */
export function around(col: number, row: number): [number, number][] {
  const shift = row % 2
  return [[col - 1, row], [col + 1, row], [col - 1 + shift, row - 1], [col + shift, row - 1], [col - 1 + shift, row + 1], [col + shift, row + 1]]
}
/** How close to a hex's middle a squad gets before it is there. */
const BASE_R = 4
const CLASH = 6
/** How far a commander looks for bases to take, from the nearest hex it holds. */
const REACH = 70
const RANGE = 42

type Tuning = { think: [number, number]; bold: number; aiStart: number; aiGrowth: number; islands: number; grace: number }
const TUNING: Record<Level, Tuning> = {
  easy: { think: [3.2, 5], bold: 1.6, aiStart: 14, aiGrowth: 0.8, islands: 4, grace: 120 },
  medium: { think: [1.5, 2.6], bold: 1.2, aiStart: 22, aiGrowth: 1.12, islands: 5, grace: 60 },
  hard: { think: [1, 1.8], bold: 1.05, aiStart: 26, aiGrowth: 1.15, islands: 6, grace: 25 },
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
const between = (game: Game, low: number, high: number) => low + rand(game) * (high - low)

// ---- what bases are ----

/** How many soldiers a base holds at most (it fills no further by itself). */
export const capOf = (base: Base) => (base.kind === 'land' ? 10 : (base.kind === 'bunker' ? 20 : 25) + base.level * 15)
/** Soldiers a base gains each second while held. */
export function growthOf(game: Game, base: Base): number {
  if (base.owner === 0 || base.kind === 'land') return 0
  const rate = base.kind === 'barracks' ? 1.5 : base.kind === 'bunker' ? 0.6 : 1
  const boost = base.owner === PLAYER ? 1 : TUNING[game.level].aiGrowth
  // Each hex of plain land the army holds on the same island adds a little, up to twice as fast.
  const land = game.bases.filter(b => b.island === base.island && b.owner === base.owner && b.kind === 'land').length
  return rate * (0.6 + base.level * 0.4) * boost * Math.min(2, 1 + land * 0.08)
}
/** How much harder a base is to take: each soldier in it counts this many times. */
export const defenseOf = (base: Base) => (base.kind === 'bunker' ? 1.5 + base.level * 0.25 : 1)
/** What building a base up costs, in its own soldiers; undefined at the top. */
export const upgradeCost = (base: Base) => (base.kind === 'land' ? 8 : base.level >= MAX_LEVEL ? undefined : base.level * 10 + 5)

export const baseById = (game: Game, id: number) => game.bases.find(base => base.id === id)
export const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
/** Whether [owner] still has a town or a squad. */
export const alive = (game: Game, owner: Owner) => game.bases.some(b => b.owner === owner && b.kind !== 'land') || game.squads.some(s => s.owner === owner)
export const isTown = (base: Base) => base.kind !== 'land'
/** Soldiers [owner] has, in bases and on the march. */
export const strength = (game: Game, owner: Owner) => game.bases.filter(b => b.owner === owner).reduce((s, b) => s + b.troops, 0) + game.squads.filter(s => s.owner === owner).reduce((s, q) => s + q.count, 0)

// ---- a new map ----

const key = (col: number, row: number) => `${col},${row}`

export function newGame(seed: string, level: Level): Game {
  const tuning = TUNING[level]
  const game: Game = { v: 1, level, rng: hash(`${seed}|takeover|${level}`), time: 0, bases: [], squads: [], nextId: 1, think: [0, 0, 0, 0], out: [], taken: 0, events: [] }
  // Islands grow from seeds: the three armies' homes far apart (blue at the bottom, red top left,
  // yellow top right), then others between; a strait of sea always parts two islands.
  const pick = (low: number, high: number) => low + Math.floor(rand(game) * (high - low + 1))
  const seeds: [number, number, Owner][] = [[pick(3, 6), ROWS - 3, 1], [pick(1, 2), pick(1, 3), 2], [pick(COLS - 3, COLS - 2), pick(1, 3), 3]]
  for (let tries = 0; tries < 500 && seeds.length < 3 + tuning.islands; tries++) {
    const col = pick(1, COLS - 2)
    const row = pick(1, ROWS - 2)
    if (seeds.every(([c, r]) => Math.hypot(hexX(c, r) - hexX(col, row), hexY(r) - hexY(row)) > 70)) seeds.push([col, row, 0])
  }
  const islandOf = new Map<string, number>()
  const cells: [number, number][][] = seeds.map(([c, r], i) => {
    islandOf.set(key(c, r), i)
    return [[c, r]]
  })
  const inside = (c: number, r: number) => c >= 0 && c < COLS && r >= 0 && r < ROWS
  const free = (c: number, r: number, island: number) => inside(c, r) && !islandOf.has(key(c, r)) && around(c, r).every(([a, b]) => (islandOf.get(key(a, b)) ?? island) === island)
  const sizes = seeds.map(([, , owner]) => (owner ? pick(7, 9) : pick(5, 11)))
  for (let round = 0; round < 14; round++) {
    cells.forEach((list, island) => {
      if (list.length >= sizes[island]!) return
      const edge = list.flatMap(([c, r]) => around(c, r)).filter(([c, r]) => free(c, r, island))
      const next = edge[Math.floor(rand(game) * edge.length)]
      if (!next) return
      islandOf.set(key(...next), island)
      list.push(next)
    })
  }
  // Every hex becomes a base: plain land, or a town where it is far enough from other towns.
  cells.forEach((list, island) => {
    const owner = seeds[island]![2]
    const towns: [number, number][] = [list[0]!]
    const wanted = owner ? 2 : 1 + Math.floor(list.length / 5)
    for (const cell of [...list].sort(() => rand(game) - 0.5)) {
      if (towns.length >= wanted) break
      if (towns.every(t => Math.hypot(hexX(...t) - hexX(...cell), hexY(t[1]) - hexY(cell[1])) > 36)) towns.push(cell)
    }
    for (const [col, row] of list) {
      const town = towns.findIndex(([c, r]) => c === col && r === row)
      const home = owner !== 0 && town === 0
      const roll = rand(game)
      const kind: BaseKind = town < 0 ? 'land' : home ? 'camp' : roll < 0.35 ? 'barracks' : roll < 0.6 ? 'bunker' : 'camp'
      const near = Math.min(...seeds.slice(0, 3).map(([c, r]) => Math.hypot(hexX(c, r) - hexX(col, row), hexY(r) - hexY(row))))
      let troops = kind === 'land' ? 1 + Math.floor(rand(game) * 3) : Math.round(3 + near / 14 + rand(game) * 6)
      let holder: Owner = 0
      // An army starts with its home town and the land right around it.
      const [hc, hr] = list[0]!
      if (owner && (home || around(hc, hr).some(([c, r]) => c === col && r === row))) {
        holder = owner
        troops = home ? (owner === PLAYER ? 20 : tuning.aiStart) : 2
      }
      game.bases.push({ id: game.nextId++, col, row, island, x: Math.round(hexX(col, row)), y: Math.round(hexY(row)), kind, level: town >= 0 && !home && rand(game) < 0.15 ? 2 : 1, owner: holder, troops, reload: 0 })
    }
  })
  for (const army of [2, 3] as Owner[]) game.think[army] = between(game, ...tuning.think) + 2
  return game
}

/** The hex at a point of the map, if there is land there. */
export function hexAt(game: Game, x: number, y: number): Base | undefined {
  let best: Base | undefined
  let reach = HEX * 0.95
  for (const base of game.bases) {
    const d = Math.hypot(base.x - x, base.y - y)
    if (d < reach) {
      reach = d
      best = base
    }
  }
  return best
}

// ---- what an army does ----

/**
 * Sends a squad from each of [from] (bases of [owner]) to the base [to]: half the soldiers in each,
 * or all but one with [all]. Returns how many were sent.
 */
export function send(game: Game, owner: Owner, from: number[], to: number, all = false): number {
  const target = baseById(game, to)
  if (!target || game.over) return 0
  let sent = 0
  for (const id of from) {
    const base = baseById(game, id)
    if (!base || base.owner !== owner || base.id === to) continue
    const count = Math.floor(all ? base.troops - 1 : base.troops / 2)
    if (count < 1) continue
    base.troops -= count
    // The squad starts at the edge of its base, heading for the target.
    const d = distance(base, target) || 1
    game.squads.push({ id: game.nextId++, owner, from: base.id, to, x: base.x + ((target.x - base.x) / d) * BASE_R, y: base.y + ((target.y - base.y) / d) * BASE_R, count })
    game.events.push({ kind: 'sent', owner, from: base.id, to, count })
    sent += count
  }
  return sent
}

/** Builds up [base] with its own soldiers. */
export function upgrade(game: Game, base: Base, owner: Owner = PLAYER): boolean {
  const cost = upgradeCost(base)
  if (cost === undefined || base.owner !== owner || base.troops < cost + 1 || game.over) return false
  base.troops -= cost
  if (base.kind === 'land') base.kind = 'camp'
  else base.level++
  game.events.push({ kind: 'upgraded', base: base.id })
  return true
}

// ---- time going by ----

export function step(game: Game, dt: number) {
  if (game.over) return
  game.time += dt
  for (const base of game.bases) {
    const cap = capOf(base)
    // Bases fill up to what they hold; more than that slowly melts away.
    if (base.troops < cap) base.troops = Math.min(cap, base.troops + growthOf(game, base) * dt)
    else if (base.owner !== 0) base.troops = Math.max(cap, base.troops - 0.5 * dt)
  }
  settleLand(game, dt)
  march(game, dt)
  clash(game)
  shoot(game, dt)
  for (const army of [2, 3] as Owner[]) {
    if (!alive(game, army)) continue
    game.think[army]! -= dt
    if (game.think[army]! <= 0) {
      game.think[army] = between(game, ...TUNING[game.level].think)
      command(game, army)
    }
  }
  settle(game)
}

function march(game: Game, dt: number) {
  for (const squad of [...game.squads]) {
    const target = baseById(game, squad.to)!
    const d = distance(squad, target)
    const go = SPEED * dt
    if (d - BASE_R > go) {
      squad.x += ((target.x - squad.x) / d) * go
      squad.y += ((target.y - squad.y) / d) * go
      continue
    }
    game.squads = game.squads.filter(s => s !== squad)
    arrive(game, squad, target)
  }
}

function arrive(game: Game, squad: Squad, base: Base) {
  if (base.owner === squad.owner) {
    base.troops += squad.count
    return
  }
  const defense = defenseOf(base)
  const holding = base.troops * defense
  if (squad.count > holding) {
    const was = base.owner
    base.owner = squad.owner
    base.troops = squad.count - holding
    // A bunker taken over keeps its walls; a base changes hands at its level less one.
    base.level = Math.max(1, base.level - (was === 0 ? 0 : 1))
    if (squad.owner === PLAYER) game.taken++
    game.events.push({ kind: 'taken', base: base.id, owner: squad.owner, was })
  } else {
    base.troops = Math.max(0, base.troops - squad.count / defense)
    game.events.push({ kind: 'held', base: base.id })
  }
}

/** Seconds between two hexes of grey land a full town settles by itself. */
export const SETTLE = 4

/**
 * A full town settles the grey land next to its army's land on its island by itself, one hex every
 * few seconds, paying for it with the soldiers it would not keep anyway.
 */
function settleLand(game: Game, dt: number) {
  for (const town of game.bases) {
    if (town.owner === 0 || town.kind === 'land' || town.troops < capOf(town) - 0.5) {
      town.settle = SETTLE
      continue
    }
    town.settle = (town.settle ?? SETTLE) - dt
    if (town.settle > 0) continue
    town.settle = SETTLE
    const held = new Set(game.bases.filter(b => b.owner === town.owner && b.island === town.island).map(b => `${b.col},${b.row}`))
    const next = game.bases
      .filter(b => b.island === town.island && b.owner === 0 && b.kind === 'land' && around(b.col, b.row).some(([c, r]) => held.has(`${c},${r}`)))
      .sort((a, b) => distance(a, town) - distance(b, town))[0]
    if (!next || town.troops < next.troops + 2) continue
    town.troops -= next.troops + 1
    next.owner = town.owner
    next.troops = 1
    game.events.push({ kind: 'settled', base: next.id, from: town.id, owner: town.owner })
  }
}

/** Squads of different armies that meet on the way fight until one side is gone. */
function clash(game: Game) {
  const squads = game.squads
  for (let i = 0; i < squads.length; i++) {
    const a = squads[i]!
    if (a.count <= 0) continue
    for (let j = i + 1; j < squads.length; j++) {
      const b = squads[j]!
      if (b.count <= 0 || a.owner === b.owner || distance(a, b) > CLASH) continue
      const fight = Math.min(a.count, b.count)
      a.count -= fight
      b.count -= fight
      game.events.push({ kind: 'clash', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      if (a.count <= 0) break
    }
  }
  game.squads = squads.filter(s => s.count > 0)
}

/** Bunkers shoot at enemy squads going by. */
function shoot(game: Game, dt: number) {
  for (const base of game.bases) {
    if (base.kind !== 'bunker' || base.owner === 0) continue
    base.reload -= dt
    if (base.reload > 0) continue
    const target = game.squads.filter(s => s.owner !== base.owner && distance(s, base) < RANGE).sort((a, b) => distance(a, base) - distance(b, base))[0]
    if (!target) continue
    base.reload = 1.1 - base.level * 0.2
    target.count--
    game.events.push({ kind: 'shot', base: base.id, squad: target.id, x: target.x, y: target.y })
    if (target.count <= 0) game.squads = game.squads.filter(s => s !== target)
  }
}

function settle(game: Game) {
  for (const army of ARMIES) {
    if (game.out.includes(army) || alive(game, army)) continue
    game.out.push(army)
    // A beaten army's land falls back to nobody.
    for (const base of game.bases) if (base.owner === army) base.owner = 0
    game.events.push({ kind: 'out', owner: army })
  }
  if (game.out.includes(PLAYER)) {
    game.over = 'lost'
    game.events.push({ kind: 'lost' })
  } else if (game.out.includes(2) && game.out.includes(3)) {
    game.over = 'won'
    game.events.push({ kind: 'won' })
  }
}

// ---- the commanders of red and yellow ----

/** Soldiers already on their way to [base] from [owner] (and from its enemies, as a threat). */
function incoming(game: Game, base: Base, owner: Owner) {
  let friends = 0
  let foes = 0
  for (const s of game.squads) {
    if (s.to !== base.id) continue
    if (s.owner === owner) friends += s.count
    else foes += s.count
  }
  return { friends, foes }
}

/** What a hex gives to an attack: all but one from plain land, half from a town. */
const share = (base: Base, allIn = false) => Math.floor(base.kind === 'land' || allIn ? base.troops - 1 : base.troops / 2)

/**
 * One thought of an army's commander: help a base that is about to fall, else take over the base it
 * can win most cheaply (near and weak first, grey ones gladly), else build up a full base.
 */
export function command(game: Game, owner: Owner) {
  const tuning = TUNING[game.level]
  const mine = game.bases.filter(b => b.owner === owner)
  if (!mine.length) return
  // A base about to fall gets help from the nearest strong one.
  for (const base of mine) {
    const { friends, foes } = incoming(game, base, owner)
    if (foes > base.troops * defenseOf(base) + friends) {
      const helper = mine.filter(b => b !== base && b.troops > 6).sort((a, b) => distance(a, base) - distance(b, base))[0]
      if (helper && distance(helper, base) < 150) {
        send(game, owner, [helper.id], base.id)
        return
      }
    }
  }
  // The cheapest base to win, counting soldiers already on their way and the walk.
  let best: { target: Base; sources: Base[]; score: number; allIn: boolean } | undefined
  // Only what lies within a strait of its own land, unless nothing does.
  const reachOf = (target: Base) => Math.min(...mine.map(b => distance(b, target)))
  const inReach = game.bases.filter(b => b.owner !== owner && reachOf(b) <= REACH)
  for (const target of inReach.length ? inReach : game.bases) {
    if (target.owner === owner) continue
    // Everyone gets a little time to find their feet: at first red and yellow take only grey land.
    if (target.owner !== 0 && owner !== PLAYER && game.time < tuning.grace) continue
    // Plain land is taken hex by hex, next to land already held.
    if (target.kind === 'land' && !around(target.col, target.row).some(([c, r]) => mine.some(b => b.col === c && b.row === r))) continue
    const { friends } = incoming(game, target, owner)
    const sources = mine.filter(b => b.troops >= 4).sort((a, b) => distance(a, target) - distance(b, target)).slice(0, 5)
    if (!sources.length) continue
    const walk = distance(sources[0]!, target) / SPEED
    const need = (target.troops + growthOf(game, target) * walk) * defenseOf(target) * tuning.bold + 2 - friends
    // Half of each town if that does it, else everything but one soldier in each.
    const allIn = sources.reduce((s, b) => s + share(b), 0) < need
    const have = sources.reduce((s, b) => s + share(b, allIn), 0)
    if (have < need) continue
    const prize = (target.kind === 'barracks' ? 3.2 : target.kind === 'land' ? 1 : 2.5) * (target.owner === 0 ? 1.15 : 1) * (target.owner === PLAYER && game.level === 'hard' ? 1.1 : 1)
    const score = ((need + walk * 4) / prize) * (allIn ? 1.6 : 1)
    if (!best || score < best.score) best = { target, sources, score, allIn }
  }
  if (best) {
    // Only as many bases as it takes.
    let have = 0
    const need = best.target.troops * defenseOf(best.target) * tuning.bold + 2
    for (const source of best.sources) {
      have += share(source, best.allIn)
      // Plain land sends all it has; towns keep half unless it takes everything.
      send(game, owner, [source.id], best.target.id, source.kind === 'land' || best.allIn)
      if (have >= need) break
    }
    return
  }
  // Nothing to win yet: soldiers scattered on plain land gather in the nearest town.
  const towns = mine.filter(isTown)
  const stray = mine.filter(b => b.kind === 'land' && b.troops >= 3).sort((a, b) => b.troops - a.troops)[0]
  if (stray && towns.length) {
    const town = towns.sort((a, b) => distance(a, stray) - distance(b, stray))[0]!
    send(game, owner, [stray.id], town.id, true)
    return
  }
  const full = mine.find(b => b.kind !== 'land' && upgradeCost(b) !== undefined && b.troops >= capOf(b) - 1 && b.troops > (upgradeCost(b) ?? 0) + 8)
  if (full) upgrade(game, full, owner)
}

/** A plain player for blue, for the tests: the same commander as red and yellow. */
export const botTurn = (game: Game) => command(game, PLAYER)
