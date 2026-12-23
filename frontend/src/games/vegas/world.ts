import type { Dir } from '../quest/engine'
import { CASINOS, type CasinoId } from './data'

/*
 * The places one walks in: the strip at night, and the floor of each casino with its tables,
 * bandits, cage, plants to hide behind and the staff who watch. Staff walk their rounds, look the
 * way they walk, and chase the player once they know a look they threw out; out of their sight
 * long enough, they give up. Plain data and steps, no drawing.
 */

export const T = 16

export type Spot = { x: number; y: number }
export type TableSpot = { kind: 'blackjack' | 'poker'; index: number; x: number; y: number; w: number; h: number; dealer: Spot; bots: number }
export type Place = 'motel' | 'shop' | CasinoId

export type Plan = {
  kind: 'strip' | 'casino'
  casino?: CasinoId
  w: number
  h: number
  tiles: string[]
  tables: TableSpot[]
  slots: Spot[]
  /** Strip doors: the tile's "x,y" to the place behind it. */
  doors: Record<string, Place>
  /** Where one comes in (the middle of a tile, in pixels). */
  spawn: Spot
  security?: Spot
  cashier?: Spot
}

/** Tiles one walks on. */
const WALK = new Set(['.', 'E'])
/** Tiles that block a look across them (walls, bandits, plants, the cage); tables, bars and dealers do not. */
const TALL = new Set(['#', 'S', 'p', 'c', 'C', 'W', 'O', 'X', 'D', 'x'])

// ---- The strip ----

export const STRIP_PLACES: { place: Place; from: number; to: number; door: number }[] = [
  { place: 'motel', from: 2, to: 11, door: 6 },
  { place: 'horseshoe', from: 14, to: 27, door: 20 },
  { place: 'shop', from: 30, to: 37, door: 33 },
  { place: 'rose', from: 40, to: 55, door: 47 },
  { place: 'oasis', from: 58, to: 73, door: 65 },
  { place: 'comet', from: 76, to: 91, door: 83 },
  { place: 'monarch', from: 94, to: 109, door: 101 },
]
const STRIP_W = 112
export const STRIP_DOOR_ROW = 6

export function stripPlan(): Plan {
  const rows: string[] = []
  for (let y = 0; y < 12; y++) {
    let row = ''
    for (let x = 0; x < STRIP_W; x++) {
      if (y <= STRIP_DOOR_ROW) row += 'X'
      else if (y <= 9) row += x === 0 || x === STRIP_W - 1 ? 'X' : '.'
      else row += '~'
    }
    rows.push(row)
  }
  const doors: Record<string, Place> = {}
  for (const each of STRIP_PLACES) {
    rows[STRIP_DOOR_ROW] = rows[STRIP_DOOR_ROW]!.slice(0, each.door) + 'D' + rows[STRIP_DOOR_ROW]!.slice(each.door + 1)
    doors[`${each.door},${STRIP_DOOR_ROW}`] = each.place
  }
  return { kind: 'strip', w: STRIP_W, h: 12, tiles: rows, tables: [], slots: [], doors, spawn: doorFront('motel') }
}

/** Where one stands on the strip in front of [place]'s door. */
export function doorFront(place: Place | string): Spot {
  const each = STRIP_PLACES.find(p => p.place === place) ?? STRIP_PLACES[0]!
  return { x: each.door * T + T / 2, y: (STRIP_DOOR_ROW + 1) * T + T / 2 + 2 }
}

// ---- A casino floor ----

/*
 * c cage, x the cashier, C its counter (paid at from below), d a dealer, B a blackjack table,
 * P the poker table, S a bandit (played from below), p a plant (hidden behind), r the bar,
 * W the restrooms and O the security office (doors in the top wall), E the way out.
 */
const FLOOR = [
  '##########O###############W####',
  '#cccccc#.....................r#',
  '#ccxccc#..p..................r#',
  '#CCCCCC#....d.....d.....d....r#',
  '#..........BBB...BBB...BBB...r#',
  '#p.........BBB...BBB...BBB....#',
  '#.............................#',
  '#.............................#',
  '#..p......................p...#',
  '#...........d.................#',
  '#..SSSSSS..PPPP....SSSSSS.....#',
  '#..........PPPP...............#',
  '#.............................#',
  '#..SSSSSS..........SSSSSS..p..#',
  '#.............................#',
  '#p...........................p#',
  '#..SSSSSS..........SSSSSS.....#',
  '#.............................#',
  '#p............................#',
  '##############EE###############',
]

export function casinoPlan(casino: CasinoId): Plan {
  let rows = FLOOR.map(row => row.slice(0, 31))
  if (casino === 'horseshoe') {
    // A smaller house: two blackjack tables, the third spot a plant.
    rows = rows.map((row, y) => (y === 3 ? row.slice(0, 24) + '.' + row.slice(25) : y === 4 || y === 5 ? row.slice(0, 23) + (y === 4 ? '.p.' : '...') + row.slice(26) : row))
  }
  if (casino === 'rose' || casino === 'comet') rows = rows.map(row => [...row].reverse().join(''))
  const w = rows[0]!.length
  const h = rows.length
  const at = (x: number, y: number) => rows[y]?.[x] ?? '#'
  const tables: TableSpot[] = []
  const seen = new Set<string>()
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = at(x, y)
      if ((c !== 'B' && c !== 'P') || seen.has(`${x},${y}`)) continue
      let tw = 0
      while (at(x + tw, y) === c) tw++
      let th = 0
      while (at(x, y + th) === c) th++
      for (let dy = 0; dy < th; dy++) for (let dx = 0; dx < tw; dx++) seen.add(`${x + dx},${y + dy}`)
      const kind = c === 'B' ? 'blackjack' : 'poker'
      const index = tables.filter(table => table.kind === kind).length
      // Others at the table: blackjack has 0–2 by a fixed pattern per house, poker always its bots.
      const bots = kind === 'poker' ? 3 : (index + casino.length) % 3
      let dealerX = x + Math.floor(tw / 2)
      for (let dx = 0; dx < tw; dx++) if (at(x + dx, y - 1) === 'd') dealerX = x + dx
      tables.push({ kind, index, x, y, w: tw, h: th, dealer: { x: dealerX, y: y - 1 }, bots })
    }
  }
  const slots: Spot[] = []
  const find = (char: string) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) === char) return { x, y }
    return undefined
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) === 'S') slots.push({ x, y })
  const exit = find('E')!
  return {
    kind: 'casino', casino, w, h, tiles: rows, tables, slots, doors: {},
    spawn: { x: exit.x * T + T, y: (exit.y - 1) * T + T / 2 },
    security: find('O'), cashier: find('x'),
  }
}

export const tileAt = (plan: Plan, x: number, y: number) => plan.tiles[y]?.[x] ?? '#'
export const walkable = (plan: Plan, x: number, y: number) => WALK.has(tileAt(plan, x, y))
export const blocksSight = (plan: Plan, x: number, y: number) => TALL.has(tileAt(plan, x, y))

/** The tiles from [from] to [to] (both tile spots) by the shortest walk, without [from]; none if there is no way. */
export function path(plan: Plan, from: Spot, to: Spot, can = (x: number, y: number) => walkable(plan, x, y) && tileAt(plan, x, y) !== 'E'): Spot[] {
  if (from.x === to.x && from.y === to.y) return []
  const key = (x: number, y: number) => y * plan.w + x
  const came = new Map<number, number>()
  came.set(key(from.x, from.y), -1)
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = here.x + dx
      const y = here.y + dy
      const k = key(x, y)
      if (came.has(k) || !can(x, y)) continue
      came.set(k, key(here.x, here.y))
      if (x === to.x && y === to.y) {
        const way: Spot[] = []
        let at = k
        while (at !== key(from.x, from.y)) {
          way.unshift({ x: at % plan.w, y: Math.floor(at / plan.w) })
          at = came.get(at)!
        }
        return way
      }
      queue.push({ x, y })
    }
  }
  return []
}

// ---- Who is about ----

export type Actor = { x: number; y: number; dir: Dir; step: number; moving: boolean }
export type StaffKind = 'guard' | 'boss' | 'cashier' | 'dealer'
export type Staff = Actor & { kind: StaffKind; id: number; route: Spot[]; wait: number; turn: number; sees: boolean; home: Spot }
export type Walker = Actor & { id: number; look: number; route: Spot[]; wait: number; seated: boolean }
export type Alert = {
  mode: 'calm' | 'chase' | 'search'
  /** How near the staff are to knowing the player (0–1), while a thrown-out look is seen. */
  meter: number
  last: Spot
  /** Seconds since any staff last saw the player in a chase. */
  unseen: number
  timer: number
  /** Whether someone saw the player slip behind the plant. */
  sawHide: boolean
}
export type Shout = { at: Actor; key: string; life: number }

export type World = {
  plan: Plan
  player: Actor & { hidden: boolean; stamina: number; running: boolean }
  staff: Staff[]
  walkers: Walker[]
  alert: Alert
  time: number
  /** The table the pit boss goes to watch, if one. */
  watch?: TableSpot
  shouts: Shout[]
  rng: () => number
}

export const SIGHT: Record<StaffKind, number> = { guard: 92, boss: 80, cashier: 60, dealer: 0 }
const CONE = Math.cos((50 * Math.PI) / 180)
const SPEED = { walk: 62, run: 100, runShoes: 114, guard: 40, chase: 84, boss: 34 }
export const STAMINA = { base: 3, shoes: 5 }

const centre = (spot: Spot): Spot => ({ x: spot.x * T + T / 2, y: spot.y * T + T / 2 })
const tileOf = (actor: { x: number; y: number }): Spot => ({ x: Math.floor(actor.x / T), y: Math.floor(actor.y / T) })

export function newWorld(plan: Plan, rng: () => number, spawn = plan.spawn, shoes = false): World {
  const world: World = {
    plan,
    player: { x: spawn.x, y: spawn.y, dir: plan.kind === 'strip' ? 'down' : 'up', step: 0, moving: false, hidden: false, stamina: shoes ? STAMINA.shoes : STAMINA.base, running: false },
    staff: [], walkers: [],
    alert: { mode: 'calm', meter: 0, last: { ...spawn }, unseen: 0, timer: 0, sawHide: false },
    time: 0, shouts: [], rng,
  }
  let id = 1
  const open = openTiles(plan)
  if (plan.kind === 'casino') {
    const casino = CASINOS[plan.casino!]
    for (const table of plan.tables) {
      world.staff.push({ ...centre(table.dealer), dir: 'down', step: 0, moving: false, kind: 'dealer', id: id++, route: [], wait: 0, turn: 0, sees: false, home: table.dealer })
    }
    if (plan.cashier) world.staff.push({ ...centre(plan.cashier), dir: 'down', step: 0, moving: false, kind: 'cashier', id: id++, route: [], wait: 0, turn: 0, sees: false, home: plan.cashier })
    const boss = plan.tables[0]!
    const bossHome = { x: boss.x + boss.w, y: boss.y + boss.h + 1 }
    world.staff.push({ ...centre(bossHome), dir: 'down', step: 0, moving: false, kind: 'boss', id: id++, route: [], wait: 2, turn: 0, sees: false, home: bossHome })
    for (let g = 0; g < casino.guards; g++) {
      const spot = open[Math.floor(rng() * open.length)]!
      world.staff.push({ ...centre(spot), dir: 'down', step: 0, moving: false, kind: 'guard', id: id++, route: [], wait: rng() * 2, turn: 0, sees: false, home: spot })
    }
    // People at the bandits and the tables, and a few walking about.
    for (const slot of plan.slots) {
      if (rng() < 0.45) world.walkers.push({ ...centre({ x: slot.x, y: slot.y + 1 }), dir: 'up', step: rng() * 3, moving: false, id: id++, look: Math.floor(rng() * 1000), route: [], wait: 0, seated: true })
    }
    for (const table of plan.tables) {
      const seats = table.kind === 'poker'
        ? [{ x: table.x - 1, y: table.y }, { x: table.x + table.w, y: table.y }, { x: table.x + table.w, y: table.y + 1 }]
        : [{ x: table.x, y: table.y + table.h }, { x: table.x + table.w - 1, y: table.y + table.h }]
      seats.slice(0, table.bots).forEach(seat => {
        world.walkers.push({ ...centre(seat), dir: table.kind === 'poker' ? (seat.x < table.x ? 'right' : 'left') : 'up', step: rng() * 3, moving: false, id: id++, look: Math.floor(rng() * 1000), route: [], wait: 0, seated: true })
      })
    }
    for (let i = 0; i < 4; i++) {
      const spot = open[Math.floor(rng() * open.length)]!
      world.walkers.push({ ...centre(spot), dir: 'down', step: 0, moving: false, id: id++, look: Math.floor(rng() * 1000), route: [], wait: rng() * 3, seated: false })
    }
  } else {
    for (let i = 0; i < 14; i++) {
      const x = (2 + rng() * (plan.w - 4)) * T
      world.walkers.push({ x, y: (8 + rng() * 1.6) * T, dir: rng() < 0.5 ? 'left' : 'right', step: 0, moving: true, id: id++, look: Math.floor(rng() * 1000), route: [], wait: 0, seated: false })
    }
  }
  return world
}

/** Floor tiles away from the walls' doors, where staff walk their rounds. */
function openTiles(plan: Plan): Spot[] {
  const spots: Spot[] = []
  for (let y = 1; y < plan.h - 1; y++) for (let x = 1; x < plan.w - 1; x++) if (tileAt(plan, x, y) === '.') spots.push({ x, y })
  return spots
}

// ---- Seeing ----

const FACING: Record<Dir, Spot> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

/** Whether [who] sees the player: near enough, inside the cone it faces, nothing tall between. */
export function sees(world: World, who: Staff): boolean {
  const range = SIGHT[who.kind]
  const p = world.player
  if (!range || p.hidden) return false
  const dx = p.x - who.x
  const dy = p.y - who.y
  const far = Math.hypot(dx, dy)
  if (far > range) return false
  if (far > 12) {
    const face = FACING[who.dir]
    if ((dx * face.x + dy * face.y) / far < CONE) return false
  }
  return clearLine(world.plan, who.x, who.y - 8, p.x, p.y - 6)
}

export function clearLine(plan: Plan, x0: number, y0: number, x1: number, y1: number): boolean {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4)
  const fromTile = tileOf({ x: x0, y: y0 })
  for (let i = 1; i < steps; i++) {
    const x = Math.floor((x0 + ((x1 - x0) * i) / steps) / T)
    const y = Math.floor((y0 + ((y1 - y0) * i) / steps) / T)
    if (x === fromTile.x && y === fromTile.y) continue
    if (blocksSight(plan, x, y)) return false
  }
  return true
}

// ---- Moving ----

const FEET = { w: 5, h: 3 }

function freeAt(world: World, x: number, y: number): boolean {
  const plan = world.plan
  for (const [cx, cy] of [[x - FEET.w, y - FEET.h], [x + FEET.w, y - FEET.h], [x - FEET.w, y + FEET.h], [x + FEET.w, y + FEET.h]] as const) {
    if (!walkable(plan, Math.floor(cx / T), Math.floor(cy / T))) return false
  }
  // People standing at the bandits and tables are in the way.
  for (const walker of world.walkers) if (walker.seated && Math.hypot(walker.x - x, walker.y - y) < 9) return false
  return true
}

function faceOf(dx: number, dy: number, had: Dir): Dir {
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return had
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
}

/** Walks [actor] along its route at [speed]; true when the route is done. */
function follow(actor: Actor & { route: Spot[] }, speed: number, dt: number): boolean {
  const next = actor.route[0]
  if (!next) {
    actor.moving = false
    return true
  }
  const goal = centre(next)
  const dx = goal.x - actor.x
  const dy = goal.y - actor.y
  const far = Math.hypot(dx, dy)
  const stride = speed * dt
  actor.dir = faceOf(dx, dy, actor.dir)
  actor.moving = true
  actor.step += dt * (speed / 10)
  if (far <= stride) {
    actor.x = goal.x
    actor.y = goal.y
    actor.route.shift()
  } else {
    actor.x += (dx / far) * stride
    actor.y += (dy / far) * stride
  }
  return actor.route.length === 0
}

export type Input = { x: number; y: number; run: boolean }
export type WorldEvent = 'spotted' | 'caught' | 'lost' | 'calm' | 'exit'

/**
 * One step of [dt] seconds: the player moves by [input], the staff walk and look. [wanted]: the
 * look worn is thrown out here, so staff who see it long enough give chase.
 */
export function stepWorld(world: World, dt: number, input: Input, wanted: boolean, shoes = false): WorldEvent[] {
  const events: WorldEvent[] = []
  world.time += dt
  const p = world.player
  // ---- the player ----
  const maxStamina = shoes ? STAMINA.shoes : STAMINA.base
  const wantsRun = input.run && (input.x || input.y) && p.stamina > (p.running ? 0 : 0.5)
  p.running = !!wantsRun
  p.stamina = Math.max(0, Math.min(maxStamina, p.stamina + (p.running ? -dt : dt * 0.6)))
  if ((input.x || input.y) && p.hidden) p.hidden = false
  if (input.x || input.y) {
    const len = Math.hypot(input.x, input.y)
    const speed = p.running ? (shoes ? SPEED.runShoes : SPEED.run) : SPEED.walk
    const sx = (input.x / len) * speed * dt
    const sy = (input.y / len) * speed * dt
    if (freeAt(world, p.x + sx, p.y)) p.x += sx
    if (freeAt(world, p.x, p.y + sy)) p.y += sy
    p.dir = faceOf(input.x, input.y, p.dir)
    p.moving = true
    p.step += dt * (p.running ? 14 : 9)
  } else p.moving = false
  if (world.plan.kind === 'casino' && tileAt(world.plan, Math.floor(p.x / T), Math.floor((p.y + 2) / T)) === 'E') events.push('exit')

  // ---- the people about ----
  for (const walker of world.walkers) {
    if (walker.seated) {
      walker.step += dt
      continue
    }
    if (world.plan.kind === 'strip') {
      const sign = walker.dir === 'right' ? 1 : -1
      walker.x += sign * 22 * dt
      walker.step += dt * 2.2
      if (walker.x < T) walker.dir = 'right'
      if (walker.x > (world.plan.w - 1) * T) walker.dir = 'left'
      continue
    }
    if (walker.wait > 0) {
      walker.wait -= dt
      walker.moving = false
      continue
    }
    if (follow(walker, 26, dt)) {
      walker.wait = 1 + world.rng() * 4
      const open = openTiles(world.plan)
      walker.route = path(world.plan, tileOf(walker), open[Math.floor(world.rng() * open.length)]!).slice(0, 14)
    }
  }

  if (world.plan.kind !== 'casino') return events

  // ---- the staff look ----
  let seen = false
  let seenBy: Staff | undefined
  for (const who of world.staff) {
    who.sees = sees(world, who)
    if (who.sees) {
      seen = true
      if (!seenBy || who.kind === 'guard') seenBy = who
    }
  }
  const alert = world.alert
  if (alert.mode === 'calm') {
    if (wanted && seen && seenBy) {
      const near = 1 - Math.hypot(p.x - seenBy.x, p.y - seenBy.y) / SIGHT[seenBy.kind]
      alert.meter = Math.min(1, alert.meter + dt * (0.55 + 1.3 * near))
      if (alert.meter >= 1) {
        startChase(world)
        world.shouts.push({ at: seenBy, key: 'stop', life: 1.6 })
        events.push('spotted')
      }
    } else alert.meter = Math.max(0, alert.meter - dt * 0.35)
  } else {
    if (seen) {
      alert.last = { x: p.x, y: p.y }
      alert.unseen = 0
      if (alert.mode === 'search') {
        alert.mode = 'chase'
        if (seenBy) world.shouts.push({ at: seenBy, key: 'there', life: 1.4 })
        events.push('spotted')
      }
    } else alert.unseen += dt
    if (alert.mode === 'chase' && alert.unseen > 7) {
      alert.mode = 'search'
      alert.timer = 7
      events.push('lost')
    } else if (alert.mode === 'search') {
      alert.timer -= dt
      if (alert.timer <= 0) {
        alert.mode = 'calm'
        alert.meter = 0
        for (const who of world.staff) if (who.kind === 'guard') who.route = []
        const guard = world.staff.find(who => who.kind === 'guard')
        if (guard) world.shouts.push({ at: guard, key: 'gone', life: 1.6 })
        events.push('calm')
      }
    }
  }

  // ---- the staff move ----
  for (const who of world.staff) {
    if (who.kind === 'dealer' || who.kind === 'cashier') continue
    if (who.kind === 'guard' && alert.mode !== 'calm') {
      who.turn -= dt
      const target = tileOf(alert.mode === 'chase' ? alert.last : { x: alert.last.x + (world.rng() - 0.5) * 6 * T, y: alert.last.y + (world.rng() - 0.5) * 6 * T })
      if (who.turn <= 0 || who.route.length === 0) {
        who.turn = alert.mode === 'chase' ? 0.35 : 2
        const goal = walkable(world.plan, target.x, target.y) ? target : tileOf(alert.last)
        // Guards may cross the way out, to stop the player at the door.
        who.route = path(world.plan, tileOf(who), goal, (x, y) => walkable(world.plan, x, y))
        if (alert.mode === 'chase' && who.route.length === 0 && Math.hypot(who.x - alert.last.x, who.y - alert.last.y) > 2) {
          // At the spot itself: the last step straight on.
          const dx = alert.last.x - who.x
          const dy = alert.last.y - who.y
          const far = Math.hypot(dx, dy) || 1
          who.x += (dx / far) * Math.min(far, SPEED.chase * dt)
          who.y += (dy / far) * Math.min(far, SPEED.chase * dt)
        }
      }
      follow(who, alert.mode === 'chase' ? SPEED.chase : SPEED.guard * 1.4, dt)
      if (Math.hypot(who.x - p.x, who.y - p.y) < 11 && (!p.hidden || alert.sawHide)) {
        events.push('caught')
        return events
      }
      continue
    }
    if (who.wait > 0) {
      who.wait -= dt
      who.moving = false
      // Standing, they look about.
      who.turn -= dt
      if (who.turn <= 0) {
        who.turn = 1.2 + world.rng() * 1.2
        const dirs: Dir[] = ['up', 'down', 'left', 'right']
        who.dir = dirs[Math.floor(world.rng() * 4)]!
      }
      if (who.kind === 'boss' && world.watch) who.dir = 'up'
      continue
    }
    if (who.route.length === 0) {
      let goal: Spot
      if (who.kind === 'boss' && world.watch) goal = { x: world.watch.x + world.watch.w, y: world.watch.y + world.watch.h + 1 }
      else if (who.kind === 'boss') {
        const table = world.plan.tables[Math.floor(world.rng() * world.plan.tables.length)]!
        goal = { x: table.x + Math.floor(world.rng() * table.w), y: table.y + table.h + 1 }
      } else {
        const open = openTiles(world.plan)
        goal = open[Math.floor(world.rng() * open.length)]!
      }
      who.route = path(world.plan, tileOf(who), goal).slice(0, 20)
      if (who.route.length === 0) who.wait = 1
    }
    if (follow(who, who.kind === 'boss' ? SPEED.boss : SPEED.guard, dt)) who.wait = who.kind === 'boss' ? 3 + world.rng() * 3 : 1.5 + world.rng() * 3
  }
  return events
}

/** The staff know the player: the guards come at the place they last saw them, from the security office too. */
export function startChase(world: World) {
  const alert = world.alert
  alert.mode = 'chase'
  alert.meter = 1
  alert.unseen = 0
  alert.sawHide = false
  alert.last = { x: world.player.x, y: world.player.y }
  world.player.hidden = false
  const door = world.plan.security
  if (door && !world.staff.some(who => who.kind === 'guard' && who.id < 0)) {
    // Two more out of the office.
    for (const id of [-1, -2]) {
      const spot = { x: door.x, y: door.y + 1 }
      world.staff.push({ ...centre(spot), dir: 'down', step: 0, moving: false, kind: 'guard', id, route: [], wait: 0, turn: 0, sees: false, home: spot })
    }
  }
}

/** Two guards walk up to the player (security asked to see them). */
export function guardsCome(world: World) {
  const p = world.player
  const near = openTiles(world.plan).filter(spot => Math.hypot(centre(spot).x - p.x, centre(spot).y - p.y) > 40).sort((a, b) => Math.hypot(centre(a).x - p.x, centre(a).y - p.y) - Math.hypot(centre(b).x - p.x, centre(b).y - p.y))
  for (const spot of near.slice(0, 2)) {
    world.staff.push({ ...centre(spot), dir: 'down', step: 0, moving: false, kind: 'guard', id: -10 - world.staff.length, route: [], wait: 0, turn: 0, sees: false, home: spot })
  }
}

/** Whether the player can slip behind a plant now: one next to them. */
export function plantNear(world: World): boolean {
  const here = tileOf(world.player)
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (tileAt(world.plan, here.x + dx, here.y + dy) === 'p') return true
  return false
}

/** Hides behind the plant next to the player; anyone looking sees them go there. */
export function hide(world: World): boolean {
  if (!plantNear(world)) return false
  const seenNow = world.staff.some(who => sees(world, who))
  world.player.hidden = true
  world.player.moving = false
  world.alert.sawHide = seenNow || world.alert.unseen < 0.6 && world.alert.mode === 'chase'
  return true
}

/** Whether staff saw the player go into the restrooms just now (then they wait outside). */
export const seenGoingIn = (world: World) => world.alert.mode === 'chase' && world.alert.unseen < 1

/** The staff lose the player (gone into the restrooms unseen, or changed into another look). */
export function lose(world: World) {
  world.alert.mode = 'calm'
  world.alert.meter = 0
  for (const who of world.staff) if (who.kind === 'guard') who.route = []
}

export type Prompt =
  | { kind: 'blackjack' | 'poker'; table: TableSpot }
  | { kind: 'slots'; slot: number }
  | { kind: 'cashier' }
  | { kind: 'restroom' }
  | { kind: 'hide' }
  | { kind: 'door'; place: Place }

/** What the player could do here, facing what they face: a table, a bandit, the cage, a door, a plant. */
export function promptAt(world: World): Prompt | undefined {
  const p = world.player
  if (p.hidden) return undefined
  const here = tileOf(p)
  const face = FACING[p.dir]
  const plan = world.plan
  const looks = [{ x: here.x + face.x, y: here.y + face.y }, { x: here.x, y: here.y - 1 }]
  for (const spot of looks) {
    const c = tileAt(plan, spot.x, spot.y)
    if (plan.kind === 'strip') {
      const place = plan.doors[`${spot.x},${spot.y}`]
      if (place) return { kind: 'door', place }
      continue
    }
    if (c === 'B' || c === 'P') {
      const table = plan.tables.find(t => spot.x >= t.x && spot.x < t.x + t.w && spot.y >= t.y && spot.y < t.y + t.h)
      if (table) return { kind: table.kind, table }
    }
    if (c === 'S') {
      const slot = plan.slots.findIndex(s => s.x === spot.x && s.y === spot.y)
      const taken = world.walkers.some(w => w.seated && Math.floor(w.x / T) === spot.x && Math.floor(w.y / T) === spot.y + 1)
      if (slot >= 0 && !taken) return { kind: 'slots', slot }
    }
    if (c === 'C') return { kind: 'cashier' }
    if (c === 'W') return { kind: 'restroom' }
  }
  if (plan.kind === 'casino' && plantNear(world)) return { kind: 'hide' }
  return undefined
}
