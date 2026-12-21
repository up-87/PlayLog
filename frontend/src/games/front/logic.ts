/*
 * Grid Front: turn-based tactics on a square map, you (red) against a bot (blue). Each side has a
 * headquarters, factories and an airfield; cities and the rest pay 1000 a day to whoever holds them.
 * Units move by their kind's way of moving (feet, boots, treads, wheels, rotors) over plains, roads,
 * forests, hills, rivers and the sea, and strike what they reach. A unit's strength is its health:
 * a hurt unit hits softer and takes longer to capture. Terrain gives cover. Taking the enemy's
 * headquarters, or destroying all its units once it holds no factory or airfield to build more, wins;
 * after the last day the bigger side wins.
 *
 * Everything works on a plain JSON game (it is saved as it is) and changes it in place. Chance (a
 * little luck in each strike, the easy bot's whims) comes from the seed and a count of draws, so a
 * saved game goes on the same way.
 */
import { Random } from '../random'
import type { Level } from '../registry'

export const W = 10
export const H = 14
export const DAY_LIMIT = 40
/** What a property pays its holder each day. */
export const INCOME = 1000
/** How much capturing a property takes; a unit adds its shown health each turn. */
export const CAPTURE = 20
/** The most units a side may have at once. */
export const ARMY = 20

export type Terrain = 'plain' | 'road' | 'bridge' | 'forest' | 'mountain' | 'river' | 'sea' | 'city' | 'factory' | 'airfield' | 'hq'
export const TERRAINS: readonly Terrain[] = ['plain', 'road', 'bridge', 'forest', 'mountain', 'river', 'sea', 'city', 'factory', 'airfield', 'hq']
export const PROPERTY: ReadonlySet<Terrain> = new Set(['city', 'factory', 'airfield', 'hq'])
/** Cover: each star takes a tenth off the damage a full-health unit takes there (air units get none). */
export const STARS: Record<Terrain, number> = { plain: 1, road: 0, bridge: 0, forest: 2, mountain: 4, river: 0, sea: 0, city: 3, factory: 3, airfield: 3, hq: 4 }

export type Mover = 'foot' | 'boots' | 'tread' | 'wheels' | 'air'
const X = Infinity
/** What a step onto each terrain costs each way of moving. */
export const STEP: Record<Terrain, Record<Mover, number>> = {
  plain: { foot: 1, boots: 1, tread: 1, wheels: 2, air: 1 },
  road: { foot: 1, boots: 1, tread: 1, wheels: 1, air: 1 },
  bridge: { foot: 1, boots: 1, tread: 1, wheels: 1, air: 1 },
  forest: { foot: 1, boots: 1, tread: 2, wheels: 3, air: 1 },
  mountain: { foot: 2, boots: 1, tread: X, wheels: X, air: 1 },
  river: { foot: 2, boots: 1, tread: X, wheels: X, air: 1 },
  sea: { foot: X, boots: X, tread: X, wheels: X, air: 1 },
  city: { foot: 1, boots: 1, tread: 1, wheels: 1, air: 1 },
  factory: { foot: 1, boots: 1, tread: 1, wheels: 1, air: 1 },
  airfield: { foot: 1, boots: 1, tread: 1, wheels: 1, air: 1 },
  hq: { foot: 1, boots: 1, tread: 1, wheels: 1, air: 1 },
}

export type Kind = 'trooper' | 'breaker' | 'buggy' | 'tank' | 'heavy' | 'mortar' | 'launcher' | 'flak' | 'copter'
export const KINDS: readonly Kind[] = ['trooper', 'breaker', 'buggy', 'tank', 'heavy', 'mortar', 'launcher', 'flak', 'copter']
export type UnitType = { cost: number; move: number; mover: Mover; min: number; max: number; captures?: boolean; air?: boolean }
export const TYPES: Record<Kind, UnitType> = {
  trooper: { cost: 1000, move: 3, mover: 'foot', min: 1, max: 1, captures: true },
  breaker: { cost: 3000, move: 2, mover: 'boots', min: 1, max: 1, captures: true },
  buggy: { cost: 4000, move: 8, mover: 'wheels', min: 1, max: 1 },
  tank: { cost: 7000, move: 6, mover: 'tread', min: 1, max: 1 },
  heavy: { cost: 15000, move: 5, mover: 'tread', min: 1, max: 1 },
  mortar: { cost: 6000, move: 5, mover: 'tread', min: 2, max: 3 },
  launcher: { cost: 15000, move: 5, mover: 'wheels', min: 3, max: 5 },
  flak: { cost: 8000, move: 6, mover: 'tread', min: 1, max: 1 },
  copter: { cost: 9000, move: 6, mover: 'air', min: 1, max: 1, air: true },
}
/** What a property builds: factories the ground units, airfields the copter. */
export const BUILDS: Partial<Record<Terrain, readonly Kind[]>> = {
  factory: ['trooper', 'breaker', 'buggy', 'tank', 'heavy', 'mortar', 'launcher', 'flak'],
  airfield: ['copter'],
}

/** A full-health strike in percent of the target's health, by striker (rows) and target (columns, in the order of [KINDS]); 0: cannot strike it. */
const TABLE: Record<Kind, readonly number[]> = {
  //          troo brea bugg tank heav mort laun flak copt
  trooper: [55, 45, 12, 5, 1, 15, 25, 5, 7],
  breaker: [65, 55, 85, 55, 15, 70, 85, 65, 9],
  buggy: [70, 65, 35, 6, 1, 45, 55, 4, 10],
  tank: [75, 70, 85, 55, 15, 70, 85, 65, 10],
  heavy: [105, 95, 105, 85, 55, 105, 105, 105, 12],
  mortar: [90, 85, 80, 70, 45, 75, 80, 75, 0],
  launcher: [95, 90, 90, 80, 55, 80, 85, 85, 0],
  flak: [105, 105, 60, 25, 10, 50, 55, 45, 105],
  copter: [75, 75, 55, 55, 25, 65, 65, 25, 65],
}
export const base = (striker: Kind, target: Kind) => TABLE[striker][KINDS.indexOf(target)]!
/** A strike's luck adds 0 to this many percent. */
const LUCK = 9

export type Unit = { id: number; kind: Kind; owner: number; at: number; hp: number; done: boolean }
export type Player = { bot: boolean; funds: number; hadUnits: boolean }
export type Phase = { kind: 'play' } | { kind: 'over'; winner: number; why: 'hq' | 'rout' | 'days' }

export type EntryKind = 'turn' | 'moved' | 'struck' | 'destroyed' | 'capturing' | 'captured' | 'built' | 'repaired' | 'won'
/**
 * What happened, for the map's pop-ups and the log: [at] is the tile it happened on, [path] a move's
 * tiles, [n] damage, capture left, a day's income or what was paid, [unit] the actor's kind, [other]
 * the other's, [to] the other side.
 */
export type Entry = { id: number; p: number; kind: EntryKind; at?: number; path?: number[]; n?: number; unit?: Kind; other?: Kind; to?: number; uid?: number }

export type Game = {
  v: 1
  seed: string
  level: Level
  /** The name of a map laid in the editor; none for the seed's own map. */
  name?: string
  draws: number
  terrain: Terrain[]
  /** Per tile: who holds the property there. */
  owner: (number | null)[]
  /** Per tile: how much capturing is still owed there. */
  capture: number[]
  units: Unit[]
  nextUnit: number
  players: Player[]
  turn: number
  day: number
  phase: Phase
  log: Entry[]
  nextEntry: number
}

export const YOU = 0
export const BOT = 1
export const xOf = (tile: number) => tile % W
export const yOf = (tile: number) => Math.floor(tile / W)
export const tileAt = (x: number, y: number) => y * W + x
export const distance = (a: number, b: number) => Math.abs(xOf(a) - xOf(b)) + Math.abs(yOf(a) - yOf(b))
export function neighbours(tile: number): number[] {
  const x = xOf(tile)
  const y = yOf(tile)
  const out: number[] = []
  if (y > 0) out.push(tile - W)
  if (x < W - 1) out.push(tile + 1)
  if (y < H - 1) out.push(tile + W)
  if (x > 0) out.push(tile - 1)
  return out
}
/** The shown health, 1 to 10, which strikes and captures go by. */
export const shown = (hp: number) => Math.ceil(hp / 10)
const mirror = (tile: number) => W * H - 1 - tile

function rand(g: Game): number {
  return new Random(g.seed, `front|${g.draws++}`).next()
}

// ---- the map ----

export type MapDeal = { terrain: Terrain[]; owner: (number | null)[] }

/**
 * A map from [seed], the same on every device: the bot's half on top, yours its mirror turned
 * round, so both start alike. Roads join the headquarters (with bridges over the river); every
 * factory reaches the other headquarters on treads, every property is reachable on foot.
 */
export function makeMap(seed: string): MapDeal {
  for (let attempt = 0; ; attempt++) {
    const deal = tryMap(new Random(seed, `front-map|${attempt}`))
    if (deal && sound(deal)) return deal
  }
}

function tryMap(rnd: Random): MapDeal | undefined {
  const terrain: Terrain[] = Array(W * H).fill('plain')
  const owner: (number | null)[] = Array(W * H).fill(null)
  /** Sets the bot's half [tile] and its mirror on your half, the property going to its side's holder. */
  const set = (tile: number, kind: Terrain, holder: number | null = null) => {
    terrain[tile] = kind
    terrain[mirror(tile)] = kind
    owner[tile] = holder === null ? null : BOT
    owner[mirror(tile)] = holder === null ? null : YOU
  }
  const top = (tile: number) => yOf(tile) < H / 2

  // A river across the middle, crossing over itself where the halves meet.
  if (rnd.next() < 0.7) {
    let y = H / 2 - 1 - rnd.int(2)
    for (let x = 0; x < W / 2; x++) {
      set(tileAt(x, y), 'river')
      if (x === W / 2 - 1) {
        // Join to the mirrored half: (4, y) meets (5, 13 - y).
        for (let yy = y; yy <= H / 2; yy++) set(tileAt(x, yy), 'river')
      } else if (rnd.next() < 0.3) {
        const next = Math.max(H / 2 - 3, Math.min(H / 2 - 1, y + (rnd.next() < 0.5 ? -1 : 1)))
        if (next !== y) {
          set(tileAt(x, next), 'river')
          y = next
        }
      }
    }
  }

  // Sea along some of the edges.
  for (let tile = 0; tile < W * H / 2; tile++) {
    const x = xOf(tile)
    const y = yOf(tile)
    const edge = y === 0 || x === 0 || x === W - 1
    if (edge && terrain[tile] === 'plain' && rnd.next() < (y === 0 ? 0.35 : 0.2)) set(tile, 'sea')
    if (edge && terrain[tile] === 'river' && (x === 0 || x === W - 1)) set(tile, 'sea')
  }

  // The headquarters, and a road from it to the middle and over to your half.
  const hx = 2 + rnd.int(W - 4)
  const hq = tileAt(hx, 1)
  set(hq, 'hq', BOT)
  const cx = 3 + rnd.int(W - 6)
  const road = (tile: number) => {
    if (PROPERTY.has(terrain[tile]!)) return
    set(tile, terrain[tile] === 'river' || terrain[tile] === 'bridge' ? 'bridge' : 'road')
  }
  let x = hx
  let y = 2
  road(tileAt(x, y))
  while (y < H / 2 - 1 || x !== cx) {
    if (y < H / 2 - 1 && (x === cx || rnd.next() < 0.55)) y++
    else x += Math.sign(cx - x)
    road(tileAt(x, y))
  }
  // Along the last row of the bot's half to the mirror of the middle point, which leads down.
  while (x !== W - 1 - cx) {
    x += Math.sign(W - 1 - cx - x)
    road(tileAt(x, y))
  }
  // A side road from the headquarters' row.
  if (rnd.next() < 0.6) {
    const side = rnd.next() < 0.5 ? -1 : 1
    for (let sx = hx + side; sx >= 0 && sx < W && rnd.next() < 0.8; sx += side) road(tileAt(sx, 2))
  }

  const free = (tile: number) => terrain[tile] === 'plain' && top(tile)
  const place = (kind: Terrain, holder: number | null, rows: [number, number], near?: [number, number]) => {
    const spots: number[] = []
    for (let tile = 0; tile < W * H / 2; tile++) {
      const yy = yOf(tile)
      if (!free(tile) || yy < rows[0] || yy > rows[1]) continue
      if (near && (distance(tile, hq) < near[0] || distance(tile, hq) > near[1])) continue
      if (neighbours(tile).some(each => PROPERTY.has(terrain[each]!))) continue
      spots.push(tile)
    }
    if (!spots.length) return false
    set(rnd.pick(spots), kind, holder)
    return true
  }
  // Prefer spots beside a road for the factories.
  const besideRoad = (tile: number) => neighbours(tile).some(each => terrain[each] === 'road' || terrain[each] === 'bridge')
  for (let n = 0; n < 2; n++) {
    const spots = [...Array(W * H / 2).keys()].filter(tile => free(tile) && besideRoad(tile) && distance(tile, hq) >= 2 && distance(tile, hq) <= 4 && yOf(tile) <= 4 && !neighbours(tile).some(each => PROPERTY.has(terrain[each]!)))
    if (spots.length) set(rnd.pick(spots), 'factory', BOT)
    else if (!place('factory', BOT, [0, 4], [2, 4])) return undefined
  }
  if (!place('airfield', BOT, [0, 4], [2, 5])) return undefined
  if (!place('city', BOT, [0, 3], [2, 5])) return undefined
  for (let n = 0; n < 2; n++) place('city', null, [0, 4])
  for (let n = 0; n < 4; n++) place('city', null, [4, H / 2 - 1])

  // Woods and hills in clumps.
  const clump = (kind: Terrain, count: number, size: number) => {
    for (let n = 0; n < count; n++) {
      let tile = rnd.int(W * H / 2)
      for (let s = 0; s < size; s++) {
        if (free(tile)) set(tile, kind)
        const next = rnd.pick(neighbours(tile))
        if (top(next)) tile = next
      }
    }
  }
  clump('forest', 4, 4)
  clump('mountain', 2, 3)
  return { terrain, owner }
}

/** Whether every factory reaches the other headquarters on treads, and every property is reachable on foot. */
function sound(deal: MapDeal): boolean {
  const hqs = deal.terrain.flatMap((kind, tile) => (kind === 'hq' ? [tile] : []))
  if (hqs.length !== 2) return false
  const props = deal.terrain.flatMap((kind, tile) => (PROPERTY.has(kind) ? [tile] : []))
  if (props.length < 14) return false
  const spread = (from: number, mover: Mover) => {
    const seen = new Set([from])
    const queue = [from]
    while (queue.length) {
      for (const next of neighbours(queue.shift()!)) {
        if (!seen.has(next) && STEP[deal.terrain[next]!][mover] < X) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    return seen
  }
  const onFoot = spread(hqs[0]!, 'foot')
  if (!props.every(tile => onFoot.has(tile))) return false
  for (const tile of props) {
    if (deal.terrain[tile] !== 'factory') continue
    const reached = spread(tile, 'tread')
    const enemy = hqs.find(hq => deal.owner[hq] !== deal.owner[tile])!
    if (!reached.has(enemy)) return false
  }
  return true
}

// ---- a new game ----

/** A new game at [seed]: on the seed's own map, or on [map] laid in the editor and called [name]. */
export function newGame(seed: string, level: Level, botsOnly = false, map: MapDeal = makeMap(seed), name?: string): Game {
  const g: Game = {
    v: 1,
    seed,
    level,
    ...(name !== undefined ? { name } : {}),
    draws: 0,
    terrain: [...map.terrain],
    owner: [...map.owner],
    capture: Array(W * H).fill(CAPTURE),
    units: [],
    nextUnit: 1,
    players: [
      { bot: botsOnly, funds: 0, hadUnits: false },
      { bot: true, funds: 0, hadUnits: false },
    ],
    turn: YOU,
    day: 1,
    phase: { kind: 'play' },
    log: [],
    nextEntry: 1,
  }
  startTurn(g)
  return g
}

function note(g: Game, entry: Omit<Entry, 'id'>) {
  g.log.push({ id: g.nextEntry++, ...entry })
  if (g.log.length > 300) g.log.splice(0, g.log.length - 300)
}

export const unitAt = (g: Game, tile: number) => g.units.find(unit => unit.at === tile)
export const unitById = (g: Game, id: number) => g.units.find(unit => unit.id === id)
export const propertiesOf = (g: Game, p: number) => g.owner.filter(holder => holder === p).length
export const armyValue = (g: Game, p: number) => g.units.reduce((sum, unit) => (unit.owner === p ? sum + (TYPES[unit.kind].cost * unit.hp) / 100 : sum), 0)

// ---- moving ----

export type Reach = Map<number, { cost: number; prev: number }>

/** Where [unit] may go this turn and the way there: through its own side's units, never through the enemy's. */
export function reach(g: Game, unit: Unit): Reach {
  const type = TYPES[unit.kind]
  const blocked = new Set(g.units.filter(other => other.owner !== unit.owner).map(other => other.at))
  const out: Reach = new Map([[unit.at, { cost: 0, prev: -1 }]])
  const open = [unit.at]
  while (open.length) {
    open.sort((a, b) => out.get(a)!.cost - out.get(b)!.cost)
    const tile = open.shift()!
    const here = out.get(tile)!.cost
    for (const next of neighbours(tile)) {
      if (blocked.has(next)) continue
      const cost = here + STEP[g.terrain[next]!][type.mover]
      if (cost > type.move) continue
      const known = out.get(next)
      if (known && known.cost <= cost) continue
      out.set(next, { cost, prev: tile })
      if (!open.includes(next)) open.push(next)
    }
  }
  return out
}

/** The tiles [unit] may end its move on: its own, or any free one it reaches. */
export function destinations(g: Game, unit: Unit, r = reach(g, unit)): number[] {
  return [...r.keys()].filter(tile => tile === unit.at || !unitAt(g, tile))
}

/** The way from the unit's tile to [to], both included. */
export function pathTo(r: Reach, to: number): number[] {
  const path: number[] = []
  for (let tile = to; tile !== -1; tile = r.get(tile)?.prev ?? -1) path.unshift(tile)
  return path
}

/** The enemies [unit] could strike standing on [from]: a unit that strikes from afar (min range above 1) only if it has not moved. */
export function targetsFrom(g: Game, unit: Unit, from: number): Unit[] {
  const type = TYPES[unit.kind]
  if (type.min > 1 && from !== unit.at) return []
  return g.units.filter(other => {
    if (other.owner === unit.owner || !base(unit.kind, other.kind)) return false
    const d = distance(from, other.at)
    return d >= type.min && d <= type.max
  })
}

/** Whether [unit] may capture on [tile]. */
export function canCapture(g: Game, unit: Unit, tile: number): boolean {
  return !!TYPES[unit.kind].captures && PROPERTY.has(g.terrain[tile]!) && g.owner[tile] !== unit.owner
}

/** The health [striker] takes off [target] (both in hundredths), with [luck] added to its strike. */
export function damage(g: Game, striker: { kind: Kind; hp: number }, target: { kind: Kind; hp: number; at: number }, luck: number): number {
  const strike = base(striker.kind, target.kind)
  if (!strike) return 0
  const stars = TYPES[target.kind].air ? 0 : STARS[g.terrain[target.at]!]
  return Math.max(0, Math.floor(((strike + luck) * shown(striker.hp)) / 10 * ((100 - stars * shown(target.hp)) / 100)))
}

/** Whether [target] strikes back at [striker] standing on [from]: only when both stand side by side and it survives. */
function answers(target: Unit, striker: Unit, from: number): boolean {
  const type = TYPES[target.kind]
  return TYPES[striker.kind].min === 1 && type.min === 1 && distance(from, target.at) === 1 && base(target.kind, striker.kind) > 0
}

/** What a strike would do, at the least and the most luck: what [unit] deals from [from], and what it takes back. */
export function forecast(g: Game, unit: Unit, from: number, target: Unit) {
  const striker = { ...unit, at: from }
  const deal = [damage(g, striker, target, 0), damage(g, striker, target, LUCK)] as const
  const kills = [deal[0] >= target.hp, deal[1] >= target.hp] as const
  let take: readonly [number, number] | undefined
  if (answers(target, unit, from)) {
    const after = (dealt: number) => (dealt >= target.hp ? 0 : damage(g, { kind: target.kind, hp: target.hp - dealt }, striker, 0))
    const most = deal[0] >= target.hp ? 0 : damage(g, { kind: target.kind, hp: target.hp - deal[0] }, striker, LUCK)
    take = [after(deal[1]), most]
  }
  return { deal: [Math.min(deal[0], target.hp), Math.min(deal[1], target.hp)] as const, kills, take }
}

export type Order = { unit: number; to: number; action: 'wait' | 'strike' | 'capture'; target?: number }

/** Whether [order] may be carried out now by the side to move. */
export function legal(g: Game, order: Order): boolean {
  if (g.phase.kind !== 'play') return false
  const unit = unitById(g, order.unit)
  if (!unit || unit.owner !== g.turn || unit.done) return false
  if (!destinations(g, unit).includes(order.to)) return false
  if (order.action === 'strike') return targetsFrom(g, unit, order.to).some(other => other.id === order.target)
  if (order.action === 'capture') return canCapture(g, unit, order.to)
  return true
}

/** Moves a unit and does what [order] says there; false if it may not. */
export function act(g: Game, order: Order): boolean {
  if (!legal(g, order)) return false
  const unit = unitById(g, order.unit)!
  const p = unit.owner
  const from = unit.at
  if (order.to !== from) {
    const path = pathTo(reach(g, unit), order.to)
    if (unit.hp > 0 && g.capture[from] !== CAPTURE) g.capture[from] = CAPTURE
    unit.at = order.to
    note(g, { p, kind: 'moved', at: order.to, path, unit: unit.kind, uid: unit.id })
  }
  unit.done = true
  if (order.action === 'strike') {
    const target = unitById(g, order.target!)!
    const dealt = Math.min(target.hp, damage(g, unit, target, Math.floor(rand(g) * (LUCK + 1))))
    target.hp -= dealt
    note(g, { p, kind: 'struck', at: target.at, n: dealt, unit: unit.kind, other: target.kind, to: target.owner, uid: target.id })
    if (target.hp <= 0) destroy(g, target, p)
    else if (answers(target, unit, unit.at)) {
      const back = Math.min(unit.hp, damage(g, target, unit, Math.floor(rand(g) * (LUCK + 1))))
      unit.hp -= back
      note(g, { p: target.owner, kind: 'struck', at: unit.at, n: back, unit: target.kind, other: unit.kind, to: p, uid: unit.id })
      if (unit.hp <= 0) destroy(g, unit, target.owner)
    }
  } else if (order.action === 'capture') {
    const tile = unit.at
    g.capture[tile]! -= shown(unit.hp)
    if (g.capture[tile]! <= 0) {
      const before = g.owner[tile]
      g.owner[tile] = p
      g.capture[tile] = CAPTURE
      note(g, { p, kind: 'captured', at: tile, unit: unit.kind, to: before ?? undefined })
      if (g.terrain[tile] === 'hq') win(g, p, 'hq')
      else if (before !== null && routed(g, before)) win(g, p, 'rout')
    } else note(g, { p, kind: 'capturing', at: tile, n: g.capture[tile], unit: unit.kind })
  }
  return true
}

function destroy(g: Game, unit: Unit, by: number) {
  g.units = g.units.filter(other => other.id !== unit.id)
  if (g.capture[unit.at] !== CAPTURE) g.capture[unit.at] = CAPTURE
  note(g, { p: by, kind: 'destroyed', at: unit.at, other: unit.kind, to: unit.owner, uid: unit.id })
  if (routed(g, unit.owner)) win(g, by, 'rout')
}

/** Whether [side] is beaten: it had an army, has none left and holds nothing to build a new one. */
function routed(g: Game, side: number): boolean {
  if (g.phase.kind !== 'play' || !g.players[side]!.hadUnits || g.units.some(other => other.owner === side)) return false
  return !g.terrain.some((kind, tile) => BUILDS[kind] && g.owner[tile] === side)
}

function win(g: Game, p: number, why: 'hq' | 'rout' | 'days') {
  if (g.phase.kind === 'over') return
  g.phase = { kind: 'over', winner: p, why }
  note(g, { p, kind: 'won', n: g.day })
}

// ---- building ----

/** Whether the side to move may build [kind] on [tile] now: its own free factory or airfield, and the money. */
export function canBuild(g: Game, tile: number, kind: Kind): boolean {
  if (g.phase.kind !== 'play' || g.owner[tile] !== g.turn || unitAt(g, tile)) return false
  if (g.units.filter(unit => unit.owner === g.turn).length >= ARMY) return false
  return !!BUILDS[g.terrain[tile]!]?.includes(kind) && g.players[g.turn]!.funds >= TYPES[kind].cost
}

/** Builds [kind] on [tile]; it moves from the next turn on. */
export function build(g: Game, tile: number, kind: Kind): boolean {
  if (!canBuild(g, tile, kind)) return false
  const p = g.turn
  g.players[p]!.funds -= TYPES[kind].cost
  g.players[p]!.hadUnits = true
  g.units.push({ id: g.nextUnit++, kind, owner: p, at: tile, hp: 100, done: true })
  note(g, { p, kind: 'built', at: tile, unit: kind, n: TYPES[kind].cost })
  return true
}

// ---- turns ----

/** The day's income, then repairs on the side's own properties (air units at airfields, the rest elsewhere), paid for. */
function startTurn(g: Game) {
  const p = g.turn
  const player = g.players[p]!
  const income = propertiesOf(g, p) * INCOME
  player.funds += income
  note(g, { p, kind: 'turn', n: income })
  for (const unit of g.units) {
    unit.done = false
    if (unit.owner !== p || g.owner[unit.at] !== p || unit.hp >= 100) continue
    const airfield = g.terrain[unit.at] === 'airfield'
    if (!!TYPES[unit.kind].air !== airfield) continue
    const heal = Math.min(20, 100 - unit.hp)
    const price = Math.round((TYPES[unit.kind].cost * heal) / 100)
    if (player.funds < price) continue
    player.funds -= price
    unit.hp += heal
    note(g, { p, kind: 'repaired', at: unit.at, n: heal, unit: unit.kind })
  }
}

export function endTurn(g: Game) {
  if (g.phase.kind !== 'play') return
  g.turn = 1 - g.turn
  if (g.turn === YOU) g.day++
  if (g.day > DAY_LIMIT) {
    g.day = DAY_LIMIT
    const score = (p: number) => propertiesOf(g, p) * 100000 + armyValue(g, p)
    return win(g, score(YOU) >= score(BOT) ? YOU : BOT, 'days')
  }
  startTurn(g)
}

// ---- the bot ----

/** The tiles each enemy of [p] could strike next turn, with its unit. */
function threats(g: Game, p: number): { unit: Unit; tiles: Set<number> }[] {
  return g.units.filter(unit => unit.owner !== p).map(unit => {
    const type = TYPES[unit.kind]
    const tiles = new Set<number>()
    const from = type.min > 1 ? [unit.at] : destinations(g, unit)
    for (const stand of from) {
      for (let tile = 0; tile < W * H; tile++) {
        const d = distance(stand, tile)
        if (d >= type.min && d <= type.max) tiles.add(tile)
      }
    }
    return { unit, tiles }
  })
}

/** How far each tile is from the nearest of [goals] for [mover], in move points. */
function field(g: Game, goals: number[], mover: Mover): number[] {
  const dist = Array(W * H).fill(X)
  const open = [...new Set(goals)]
  for (const goal of open) dist[goal] = 0
  while (open.length) {
    open.sort((a, b) => dist[a] - dist[b])
    const tile = open.shift()!
    // A goal no way of moving enters (a unit on a hill, for treads) is still one step away.
    const step = dist[tile] === 0 ? Math.min(STEP[g.terrain[tile]!][mover], 1) : STEP[g.terrain[tile]!][mover]
    if (step === X) continue
    for (const next of neighbours(tile)) {
      const cost = dist[tile] + step
      if (cost < dist[next]) {
        dist[next] = cost
        if (!open.includes(next)) open.push(next)
      }
    }
  }
  return dist
}

/** What a tile is worth to stand on for [unit] of [p], and the best thing to do there. */
function plan(g: Game, unit: Unit, danger: ReturnType<typeof threats>): Order {
  const p = unit.owner
  const type = TYPES[unit.kind]
  const careful = g.level === 'hard' ? 0.9 : g.level === 'medium' ? 0.5 : 0
  const keen = g.level === 'easy' ? 0.6 : 1
  const enemyHq = g.terrain.findIndex((kind, tile) => kind === 'hq' && g.owner[tile] !== p)
  const prey = g.units.filter(other => other.owner !== p && base(unit.kind, other.kind) > 0).map(other => other.at)
  const goals = type.captures
    ? g.terrain.flatMap((kind, tile) => (PROPERTY.has(kind) && g.owner[tile] !== p ? [tile] : []))
    : [...prey, ...(enemyHq >= 0 ? [enemyHq] : [])]
  const dist = field(g, goals.length ? goals : [enemyHq], type.mover)
  const r = reach(g, unit)
  let best: { order: Order; score: number } | undefined
  for (const tile of destinations(g, unit, r)) {
    const turns = Math.min(dist[tile] === X ? 30 : dist[tile] / type.move, 30)
    let stand = -turns * 700
    if (careful) {
      let loss = 0
      for (const threat of danger) {
        if (!threat.tiles.has(tile)) continue
        loss += damage(g, threat.unit, { ...unit, at: tile }, 4)
      }
      stand -= (Math.min(loss, unit.hp) / 100) * type.cost * careful
    }
    const holder = g.owner[tile]
    if (holder === p && unit.hp < 60 && !!type.air === (g.terrain[tile] === 'airfield')) stand += 800
    if (holder === p && BUILDS[g.terrain[tile]!] && !type.captures) stand -= 600
    const consider = (order: Order, score: number) => {
      if (g.level === 'easy') score += rand(g) * 1500
      if (!best || score > best.score) best = { order, score }
    }
    consider({ unit: unit.id, to: tile, action: 'wait' }, stand)
    if (canCapture(g, unit, tile)) {
      const left = tile === unit.at ? g.capture[tile]! : CAPTURE
      const done = shown(unit.hp) >= left
      let score = 1500 + (holder !== null ? 1000 : 0) + (done ? 3000 : 0) + (tile === unit.at ? 1200 : 0)
      if (g.terrain[tile] === 'hq') score += done ? 50000 : 6000
      consider({ unit: unit.id, to: tile, action: 'capture' }, stand + score * keen)
    }
    for (const target of targetsFrom(g, unit, tile)) {
      const guess = forecast(g, unit, tile, target)
      const dealt = (guess.deal[0] + guess.deal[1]) / 2
      const takenBack = guess.take ? (guess.take[0] + guess.take[1]) / 2 : 0
      let score = (dealt / 100) * TYPES[target.kind].cost - (takenBack / 100) * type.cost * (g.level === 'easy' ? 0.4 : 0.8)
      if (guess.kills[0]) score += TYPES[target.kind].cost * 0.5 + 500
      if (TYPES[target.kind].captures && g.capture[target.at] !== CAPTURE && g.owner[target.at] === p) score += 3000
      if (g.terrain[target.at] === 'hq' && g.owner[target.at] === p) score += 20000
      consider({ unit: unit.id, to: tile, action: 'strike', target: target.id }, stand + score * keen)
    }
  }
  return best!.order
}

/** What to build on which free property, if anything. */
function buildChoice(g: Game): { tile: number; kind: Kind } | undefined {
  const p = g.turn
  const mine = g.units.filter(unit => unit.owner === p)
  const theirs = g.units.filter(unit => unit.owner !== p)
  const builders = g.terrain.flatMap((kind, tile) => (BUILDS[kind] && g.owner[tile] === p && !unitAt(g, tile) ? [tile] : []))
  const enemyHq = g.terrain.findIndex((kind, tile) => kind === 'hq' && g.owner[tile] !== p)
  builders.sort((a, b) => distance(a, enemyHq) - distance(b, enemyHq))
  const unowned = g.owner.filter((holder, tile) => holder !== p && PROPERTY.has(g.terrain[tile]!)).length
  const capturers = mine.filter(unit => TYPES[unit.kind].captures).length
  for (const tile of builders) {
    const options = BUILDS[g.terrain[tile]!]!.filter(kind => canBuild(g, tile, kind))
    if (!options.length) continue
    if (g.level === 'easy') {
      if (mine.length >= 12 || rand(g) < 0.25) continue
      const cheap = options.filter(kind => TYPES[kind].cost <= 7000)
      if (cheap.length) return { tile, kind: cheap[Math.floor(rand(g) * cheap.length)]! }
      continue
    }
    if (options.includes('trooper') && capturers < Math.min(5, 2 + Math.ceil(unowned / 3))) {
      const armour = theirs.filter(unit => !TYPES[unit.kind].captures && !TYPES[unit.kind].air).length
      return { tile, kind: options.includes('breaker') && armour > 2 && rand(g) < 0.5 ? 'breaker' : 'trooper' }
    }
    const rating = (kind: Kind) => {
      if (!theirs.length) return { tank: 3, mortar: 2, buggy: 1.5, copter: 1 }[kind as string] ?? 0
      let score = 0
      for (const enemy of theirs) score += base(kind, enemy.kind) * TYPES[enemy.kind].cost - 0.5 * base(enemy.kind, kind) * TYPES[kind].cost
      const flak = mine.filter(unit => unit.kind === 'flak').length
      if (kind === 'flak' && flak >= theirs.filter(unit => TYPES[unit.kind].air).length) score *= 0.3
      if (kind === 'trooper' || kind === 'breaker') score *= 0.6
      return (score / theirs.length) * Math.sqrt(TYPES[kind].cost / 7000) + rand(g) * 2000
    }
    const choice = [...options].sort((a, b) => rating(b) - rating(a))[0]!
    if (rating(choice) <= 0 && choice !== 'trooper') continue
    // Saving up for something better than another cheap unit, now and then.
    if (g.level === 'hard' && TYPES[choice].cost < 4000 && capturers >= 4 && rand(g) < 0.6) continue
    return { tile, kind: choice }
  }
  return undefined
}

/** One step of the bot whose turn it is: one unit's move, one unit built, or the end of its turn. */
export function botStep(g: Game) {
  if (g.phase.kind !== 'play') return
  const p = g.turn
  const ready = g.units.filter(unit => unit.owner === p && !unit.done)
  if (ready.length) {
    const rank = (unit: Unit) => (TYPES[unit.kind].min > 1 ? 0 : TYPES[unit.kind].captures ? 2 : 1)
    ready.sort((a, b) => rank(a) - rank(b) || a.id - b.id)
    const unit = ready[0]!
    act(g, plan(g, unit, threats(g, p)))
    return
  }
  const order = buildChoice(g)
  if (order) build(g, order.tile, order.kind)
  else endTurn(g)
}
