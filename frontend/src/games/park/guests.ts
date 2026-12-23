import { dispatch, runTrain, seatsOf } from './coaster'
import {
  type Building, DAY, DIRS, earn, endMonth, findDoors, type Guest, goalMet, inPark, isRide, isStall, MONTH_DAYS, monthOf, onMap, type Park, rand, rate, thrillOf,
  RIDES, type RideKind, SCENERY, SEASON, SIZE, type Staff, STALLS, type StallKind, tileIndex,
} from './park'

/**
 * Thrill Acres in motion: guests come in through the gate and walk the paths to the rides and
 * stalls they want, queue, ride, eat, drop litter and leave; staff sweep, mend and cheer; rides run
 * their rounds and now and then break down; the month ends and the bills come.
 */

export const STEP = 0.05
const WALK = 0.9
const SHIRTS = ['#ff4a4a', '#4aa8ff', '#3ddc84', '#ffd23f', '#9b7bff', '#ff9f43', '#2ed1a2', '#ff7ad9', '#ffffff', '#3a3f4a']

// ── Ways about the park ──────────────────────────────────────────────────────

/** How many path steps from every tile to a target, by breadth first; −1 where it cannot be reached. Kept until the paths change. */
const fields = new Map<string, Int16Array>()
let fieldsFor = ''

function pathKey(park: Park) {
  // Changes with every path laid or taken up.
  let count = 0
  let sum = 0
  for (let k = 0; k < park.tiles.length; k++) if (park.tiles[k] === 'path') {
    count++
    sum = (sum + k * 2654435761) >>> 0
  }
  return `${park.seed}:${count}:${sum}`
}
let lastCheck = -1
let lastKey = ''

export function fieldTo(park: Park, x: number, y: number): Int16Array {
  if (lastCheck !== park.clock) {
    lastCheck = park.clock
    lastKey = pathKey(park)
  }
  if (lastKey !== fieldsFor) {
    fields.clear()
    fieldsFor = lastKey
  }
  const key = `${x},${y}`
  let field = fields.get(key)
  if (field) return field
  field = new Int16Array(SIZE * SIZE).fill(-1)
  const queue = [tileIndex(x, y)]
  field[queue[0]!] = 0
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q]!
    const cx = k % SIZE
    const cy = Math.floor(k / SIZE)
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx
      const ny = cy + dy
      if (!onMap(nx, ny)) continue
      const n = tileIndex(nx, ny)
      if (field[n] !== -1 || park.tiles[n] !== 'path') continue
      field[n] = field[k]! + 1
      queue.push(n)
    }
  }
  fields.set(key, field)
  return field
}

const isPath = (park: Park, x: number, y: number) => onMap(x, y) && park.tiles[tileIndex(x, y)] === 'path'

/** One step toward the target of [field] from (x, y), or none. */
function stepToward(park: Park, field: Int16Array, x: number, y: number): [number, number] | undefined {
  const here = field[tileIndex(x, y)]!
  let best: [number, number] | undefined
  let bestD = here < 0 ? Infinity : here
  for (const [dx, dy] of DIRS) {
    const nx = x + dx
    const ny = y + dy
    if (!isPath(park, nx, ny)) continue
    const d = field[tileIndex(nx, ny)]!
    if (d >= 0 && d < bestD) {
      bestD = d
      best = [nx, ny]
    }
  }
  return best
}

/** Pretty things near the path lift the mood a little, checked once a second or so. */
function beautyBoost(park: Park, g: Guest) {
  if ((g.id + Math.floor(park.clock / STEP)) % 20) return 0
  return Math.min(6, beautyNear(park, g.x, g.y)) * 0.0015
}

function think(park: Park, g: Guest, icon: string) {
  g.thought = { icon, until: park.clock + 6 }
}

// ── The step ─────────────────────────────────────────────────────────────────

export function stepPark(park: Park) {
  if (park.outcome) return
  const monthBefore = monthOf(park)
  park.clock += STEP
  if (monthOf(park) !== monthBefore) {
    endMonth(park)
    checkGoal(park, monthBefore)
  }
  arrivals(park)
  for (const b of park.buildings) runBuilding(park, b)
  for (const g of park.guests) if (g.state !== 'gone') guestStep(park, g)
  park.guests = park.guests.filter(g => g.state !== 'gone')
  for (const s of park.staff) staffStep(park, s)
  if (Math.floor(park.clock) !== Math.floor(park.clock - STEP)) park.rating = Math.round(park.rating * 0.9 + rate(park) * 0.1)
}

function checkGoal(park: Park, monthEnded: number) {
  const goal = park.goal
  // A scenario is won the month its goal is met; open land at the end of its last season.
  if (park.scenario !== 'free' && goalMet(park)) park.outcome = 'WON'
  else if (monthEnded + 1 >= goal.year * SEASON) park.outcome = goalMet(park) ? 'WON' : 'LOST'
  else if (park.cash < -5000 && park.loan >= 30000) park.outcome = 'LOST'
}

/** How many come in a second: more for more and better rides, a good name, a fair entry fee. */
export function arrivalRate(park: Park) {
  let pull = 0
  let room = 30
  for (const b of park.buildings) {
    if (!b.open || b.broken) continue
    if (isRide(b)) {
      pull += thrillOf(b) * (b.kind === 'coaster' ? 1.6 : 1)
      room += (b.coaster ? seatsOf(b.coaster) : RIDES[b.kind as RideKind].capacity) * 6
    } else pull += 0.6
  }
  const fair = 4 + pull * 0.5
  const fee = park.entryFee > fair ? Math.max(0.15, 1 - (park.entryFee - fair) / (fair + 4)) : 1
  const name = Math.pow(Math.max(0.2, park.rating / 600), 2)
  const full = Math.max(0, 1 - inPark(park) / room)
  // Fewer in the first days of each season, as word spreads.
  return (0.08 + pull * 0.026) * fee * name * full
}

function arrivals(park: Park) {
  if (rand(park) > arrivalRate(park) * STEP) return
  const cash = 20 + Math.floor(rand(park) * 60)
  if (cash < park.entryFee) return
  const e = park.entrance
  const low = 1 + rand(park) * 3.5
  const g: Guest = {
    id: park.nextId++, x: e.x, y: e.y, tx: e.x, ty: e.y - 1, along: 0, state: 'walking', cash: cash - park.entryFee, happiness: 0.65 + rand(park) * 0.2,
    hunger: rand(park) * 0.4, thirst: rand(park) * 0.4, bladder: rand(park) * 0.3, energy: 0.8 + rand(park) * 0.2, nausea: 0,
    likes: [low, Math.min(10, low + 3 + rand(park) * 4)], ridden: [], wait: 0, shirt: SHIRTS[Math.floor(rand(park) * SHIRTS.length)]!, age: 0, litterIn: 0,
  }
  if (park.entryFee) earn(park, 'entry', park.entryFee)
  park.guests.push(g)
  park.visitors++
}

// ── Guests ───────────────────────────────────────────────────────────────────

function guestStep(park: Park, g: Guest) {
  g.age += STEP
  g.hunger = Math.min(1, g.hunger + 0.0045 * STEP)
  g.thirst = Math.min(1, g.thirst + 0.0055 * STEP)
  g.bladder = Math.min(1, g.bladder + 0.0035 * STEP)
  g.energy = Math.max(0, g.energy - 0.0011 * STEP)
  g.nausea = Math.max(0, g.nausea - 0.004 * STEP)
  // Unmet needs wear the mood down; a mess underfoot does too.
  const need = Math.max(g.hunger, g.thirst, g.bladder) > 0.85 ? 0.004 : 0
  const mess = park.mess[tileIndex(Math.round(g.x), Math.round(g.y))] ?? 0
  g.happiness = Math.max(0, Math.min(1, g.happiness - (0.0004 + need + mess * 0.0015) * STEP + beautyBoost(park, g)))
  if (mess > 1 && !g.thought) think(park, g, '🗑️')
  if (g.thought && g.thought.until < park.clock) g.thought = undefined
  if (g.litterIn > 0) {
    g.litterIn -= STEP
    if (g.litterIn <= 0) dropLitter(park, g)
  }

  if (g.state === 'riding' || g.state === 'queueing') {
    if (g.state === 'queueing') {
      g.wait += STEP
      g.happiness = Math.max(0, g.happiness - 0.0012 * STEP)
      if (g.wait > 90) {
        // Fed up with waiting.
        const b = park.buildings.find(b => b.id === g.goal)
        if (b) b.queue = b.queue.filter(id => id !== g.id)
        think(park, g, '😠')
        g.state = 'walking'
        g.goal = undefined
        g.happiness -= 0.1
      }
    }
    return
  }
  if (g.state === 'sitting') {
    g.wait -= STEP
    g.energy = Math.min(1, g.energy + 0.03 * STEP)
    if (g.wait <= 0) g.state = 'walking'
    return
  }

  g.along += WALK * STEP
  if (g.along < 1) return
  g.x = g.tx
  g.y = g.ty
  g.along = 0
  // Arrived at a tile: what next.
  if (g.state === 'leaving') {
    if (g.x === park.entrance.x && g.y === park.entrance.y) {
      g.state = 'gone'
      return
    }
    const next = stepToward(park, fieldTo(park, park.entrance.x, park.entrance.y), g.x, g.y)
    if (next) [g.tx, g.ty] = next
    else wander(park, g)
    return
  }
  if (g.goal === undefined) decide(park, g)
  const b = g.goal !== undefined ? park.buildings.find(b => b.id === g.goal) : undefined
  if (g.goal !== undefined && (!b || !b.door || !b.open || b.broken)) {
    g.goal = undefined
    wander(park, g)
    return
  }
  if (b?.door) {
    if (g.x === b.door.x && g.y === b.door.y) return arrive(park, g, b)
    const next = stepToward(park, fieldTo(park, b.door.x, b.door.y), g.x, g.y)
    if (next) [g.tx, g.ty] = next
    else {
      g.goal = undefined
      think(park, g, '❓')
      wander(park, g)
    }
    return
  }
  if (g.state === 'walking') wander(park, g)
}

/** A neighbouring path tile, not back the way they came when there is another. */
function wander(park: Park, g: Guest) {
  const options = DIRS.map(([dx, dy]) => [g.x + dx, g.y + dy] as [number, number]).filter(([x, y]) => isPath(park, x, y))
  const ahead = options.filter(([x, y]) => !(x === Math.round(g.x - (g.tx - g.x)) && y === Math.round(g.y - (g.ty - g.y))))
  const pick = (ahead.length ? ahead : options)
  if (!pick.length) {
    g.tx = g.x
    g.ty = g.y
    return
  }
  const [x, y] = pick[Math.floor(rand(park) * pick.length)]!
  g.tx = x
  g.ty = y
  // Now and then a bench is taken by the tired.
  if (g.energy < 0.35 && park.scenery.some(s => s.kind === 'bench' && s.x === g.x && s.y === g.y) && rand(park) < 0.6) {
    g.state = 'sitting'
    g.wait = 12
  }
}

const reach = (park: Park, g: Guest, b: Building) => (b.door ? fieldTo(park, b.door.x, b.door.y)[tileIndex(g.x, g.y)]! : -1)

/** Where the guest heads next: a need first, then a ride they like, or home. */
function decide(park: Park, g: Guest) {
  if (g.age > 240 && (g.happiness < 0.25 || g.energy < 0.12 || g.cash < 2 || g.age > 900)) {
    g.state = 'leaving'
    g.goal = undefined
    think(park, g, g.happiness < 0.25 ? '😞' : g.cash < 2 ? '💸' : '😴')
    return
  }
  const stall = (kinds: StallKind[], icon: string) => {
    const near = park.buildings.filter(b => kinds.includes(b.kind as StallKind) && b.open && b.door && reach(park, g, b) >= 0 && b.price <= g.cash)
    if (!near.length) {
      think(park, g, icon)
      return false
    }
    near.sort((a, b) => reach(park, g, a) - reach(park, g, b))
    g.goal = near[0]!.id
    return true
  }
  if (g.bladder > 0.75 && stall(['toilets'], '🚻')) return
  if (g.thirst > 0.62 && stall(['drinks'], '🥤')) return
  if (g.hunger > 0.62 && stall(['burger', 'icecream'], '🍔')) return
  if (!g.balloon && g.happiness > 0.7 && g.cash > 6 && rand(park) < 0.05 && stall(['balloons'], '🎈')) return
  // A ride: the more exciting, the shorter the queue and the nearer, the better, within what they like.
  let best: Building | undefined
  let bestScore = -Infinity
  let tooDear = false
  for (const b of park.buildings) {
    if (!isRide(b) || !b.open || b.broken || !b.door) continue
    const d = reach(park, g, b)
    if (d < 0) continue
    if (g.ridden.slice(-2).includes(b.id)) continue
    if (b.intensity > g.likes[1] + 0.5 || b.intensity < g.likes[0] - 2) continue
    if (b.nausea > 6 && g.nausea > 0.4) continue
    const worth = thrillOf(b) * 1.6 + 1
    if (b.price > worth || b.price > g.cash) {
      tooDear = true
      continue
    }
    const score = thrillOf(b) - b.queue.length * 0.12 - d * 0.03 + rand(park) * 1.5
    if (score > bestScore) {
      bestScore = score
      best = b
    }
  }
  if (best) g.goal = best.id
  else if (tooDear && rand(park) < 0.3) think(park, g, '💸')
}

function arrive(park: Park, g: Guest, b: Building) {
  if (isStall(b)) {
    const spec = STALLS[b.kind as StallKind]
    if (g.cash < b.price) {
      g.goal = undefined
      return
    }
    g.cash -= b.price
    earn(park, b.kind === 'toilets' ? 'toilets' : 'stalls', b.price)
    b.takings += b.price
    b.riders++
    if (spec.need === 'hunger') g.hunger = Math.max(0, g.hunger - 0.75)
    if (spec.need === 'thirst') {
      g.thirst = Math.max(0, g.thirst - 0.8)
      g.bladder = Math.min(1, g.bladder + 0.15)
    }
    if (spec.need === 'bladder') g.bladder = 0
    if (b.kind === 'balloons') {
      g.balloon = SHIRTS[Math.floor(rand(park) * 8)]
      g.happiness = Math.min(1, g.happiness + 0.15)
    } else g.happiness = Math.min(1, g.happiness + 0.04)
    if (spec.litter) g.litterIn = 8 + rand(park) * 14
    g.goal = undefined
    return
  }
  if (b.queue.length >= 40) {
    think(park, g, '😠')
    g.goal = undefined
    return
  }
  g.state = 'queueing'
  g.wait = 0
  b.queue.push(g.id)
}

function dropLitter(park: Park, g: Guest) {
  const x = Math.round(g.x)
  const y = Math.round(g.y)
  // Into a bin, if there is one near.
  if (park.scenery.some(s => s.kind === 'bin' && Math.abs(s.x - x) + Math.abs(s.y - y) <= 3)) return
  if (!isPath(park, x, y)) return
  const k = tileIndex(x, y)
  park.mess[k] = Math.min(6, (park.mess[k] ?? 0) + 1)
}

// ── Rides ────────────────────────────────────────────────────────────────────

const guest = (park: Park, id: number) => park.guests.find(g => g.id === id)

function runBuilding(park: Park, b: Building) {
  if (!isRide(b)) return
  if (b.broken) {
    // Without a mechanic it mends itself, slowly.
    if (!park.staff.some(s => s.kind === 'mechanic') && park.clock - b.brokeAt > 60) mend(b)
    return
  }
  if (!b.open) {
    for (const id of b.queue) {
      const g = guest(park, id)
      if (g) leaveRide(park, g, b, false)
    }
    b.queue = []
    return
  }
  if (b.kind === 'coaster') return runCoaster(park, b)
  const spec = RIDES[b.kind as RideKind]
  if (b.cycle < 0) {
    const first = b.queue.length ? guest(park, b.queue[0]!) : undefined
    if (first && (b.queue.length >= spec.capacity || first.wait > 6)) board(park, b, spec.capacity)
    return
  }
  b.cycle += STEP
  if (b.cycle >= spec.cycle) endRide(park, b)
}

function board(park: Park, b: Building, capacity: number) {
  const on = b.queue.splice(0, capacity)
  for (const id of on) {
    const g = guest(park, id)
    if (!g) continue
    if (g.cash < b.price) {
      leaveRide(park, g, b, false)
      continue
    }
    g.cash -= b.price
    earn(park, 'rides', b.price)
    b.takings += b.price
    g.state = 'riding'
    b.riding.push(g.id)
  }
  b.cycle = 0
}

function endRide(park: Park, b: Building) {
  for (const id of b.riding) {
    const g = guest(park, id)
    if (g) leaveRide(park, g, b, true)
  }
  b.riders += b.riding.length
  b.riding = []
  b.cycle = -1
  b.reliability = Math.max(0.4, b.reliability - 0.006)
  if (rand(park) < (1 - b.reliability) * 0.12) breakDown(park, b)
}

/** Off the ride: pleased by its thrills when they suit them, sick sometimes. */
function leaveRide(park: Park, g: Guest, b: Building, rode: boolean) {
  g.state = 'walking'
  g.goal = undefined
  if (b.door) Object.assign(g, { x: b.door.x, y: b.door.y, tx: b.door.x, ty: b.door.y, along: 1 })
  if (!rode) return
  g.ridden.push(b.id)
  if (g.ridden.length > 6) g.ridden.shift()
  const fits = b.intensity >= g.likes[0] - 1 && b.intensity <= g.likes[1]
  g.happiness = Math.max(0, Math.min(1, g.happiness + (fits ? 0.05 + thrillOf(b) * 0.025 : -0.05)))
  g.energy = Math.max(0, g.energy - 0.04)
  g.nausea = Math.min(1, g.nausea + b.nausea * 0.07)
  if (fits && b.theme && rand(park) < 0.5) think(park, g, '😍')
  else if (fits && b.excitement > 5) think(park, g, '😄')
  if (g.nausea > 0.72 && rand(park) < 0.6) {
    const k = tileIndex(g.x, g.y)
    park.mess[k] = Math.min(6, (park.mess[k] ?? 0) + 2)
    g.nausea = 0.25
    g.happiness = Math.max(0, g.happiness - 0.12)
    think(park, g, '🤢')
  }
}

function breakDown(park: Park, b: Building) {
  b.broken = true
  b.brokeAt = park.clock
  for (const id of [...b.riding, ...b.queue]) {
    const g = guest(park, id)
    if (g) {
      leaveRide(park, g, b, false)
      g.happiness = Math.max(0, g.happiness - 0.08)
    }
  }
  b.riding = []
  b.queue = []
  b.cycle = -1
  if (b.coaster) b.coaster.train = { s: 0, v: 0, state: 'loading', wait: 6, best: 0, since: 0 }
}

function mend(b: Building) {
  b.broken = false
  b.reliability = Math.min(1, b.reliability + 0.35)
}

function runCoaster(park: Park, b: Building) {
  const coaster = b.coaster!
  if (!coaster.closed || !coaster.test?.ok) return
  const train = coaster.train
  if (train.state === 'loading') {
    train.wait -= STEP
    // Board while the train waits.
    const seats = seatsOf(coaster)
    if (b.riding.length < seats && b.queue.length) {
      const before = b.riding.length
      const take = b.queue.slice(0, seats - before)
      b.queue = b.queue.slice(take.length)
      for (const id of take) {
        const g = guest(park, id)
        if (!g) continue
        if (g.cash < b.price) {
          leaveRide(park, g, b, false)
          continue
        }
        g.cash -= b.price
        earn(park, 'rides', b.price)
        b.takings += b.price
        g.state = 'riding'
        b.riding.push(g.id)
      }
    }
    if (train.wait <= 0 && (b.riding.length >= seats || train.wait < -8 || (b.riding.length && !b.queue.length))) dispatch(coaster)
    else if (train.wait <= 0 && !b.riding.length) train.wait = 0
    return
  }
  const result = runTrain(coaster, STEP)
  if (result === 'lap') {
    for (const id of b.riding) {
      const g = guest(park, id)
      if (g) leaveRide(park, g, b, true)
    }
    b.riders += b.riding.length
    b.riding = []
    train.wait = 6
    b.reliability = Math.max(0.4, b.reliability - 0.008)
    if (rand(park) < (1 - b.reliability) * 0.1) breakDown(park, b)
  } else if (result === 'stalled') breakDown(park, b)
}

// ── Staff ────────────────────────────────────────────────────────────────────

function staffStep(park: Park, s: Staff) {
  if (s.work > 0) {
    s.work -= STEP
    if (s.work <= 0 && s.task) finishTask(park, s)
    return
  }
  if (s.kind === 'entertainer') {
    for (const g of park.guests) if (Math.abs(g.x - s.x) + Math.abs(g.y - s.y) < 3) g.happiness = Math.min(1, g.happiness + 0.01 * STEP)
  }
  s.along += WALK * 1.1 * STEP
  if (s.along < 1) return
  s.x = s.tx
  s.y = s.ty
  s.along = 0
  if (!s.task) s.task = findTask(park, s)
  if (s.task) {
    if (s.x === s.task.x && s.y === s.task.y) {
      s.work = s.kind === 'mechanic' ? 4 : 1.2
      return
    }
    const next = stepToward(park, fieldTo(park, s.task.x, s.task.y), s.x, s.y)
    if (next) {
      ;[s.tx, s.ty] = next
      return
    }
    s.task = undefined
  }
  const options = DIRS.map(([dx, dy]) => [s.x + dx, s.y + dy] as [number, number]).filter(([x, y]) => isPath(park, x, y))
  if (options.length) [s.tx, s.ty] = options[Math.floor(rand(park) * options.length)]!
}

function findTask(park: Park, s: Staff): Staff['task'] {
  if (s.kind === 'mechanic') {
    const broken = park.buildings.filter(b => b.broken && b.door && !park.staff.some(o => o !== s && o.task?.ride === b.id))
    const b = broken.sort((a, c) => dist(s, a.door!) - dist(s, c.door!))[0]
    return b ? { x: b.door!.x, y: b.door!.y, ride: b.id } : undefined
  }
  if (s.kind === 'handyman') {
    let best: { x: number; y: number } | undefined
    let bestD = 14
    for (const key of Object.keys(park.mess)) {
      const k = Number(key)
      const at = { x: k % SIZE, y: Math.floor(k / SIZE) }
      const d = dist(s, at)
      if (d < bestD && !park.staff.some(o => o !== s && o.task?.x === at.x && o.task?.y === at.y)) {
        bestD = d
        best = at
      }
    }
    return best
  }
  return undefined
}
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

function finishTask(park: Park, s: Staff) {
  const task = s.task!
  s.task = undefined
  if (s.kind === 'handyman') delete park.mess[tileIndex(task.x, task.y)]
  if (s.kind === 'mechanic' && task.ride !== undefined) {
    const b = park.buildings.find(b => b.id === task.ride)
    if (b?.broken) mend(b)
  }
}

/** The beauty round a tile, for the guests' mood and the drawing of sparkles. */
export function beautyNear(park: Park, x: number, y: number) {
  return park.scenery.reduce((sum, s) => sum + (Math.abs(s.x - x) + Math.abs(s.y - y) <= 2 ? SCENERY[s.kind].beauty : 0), 0)
}

/** After a saved park is loaded: everything the paths decide is found again. */
export function settle(park: Park) {
  findDoors(park)
  fields.clear()
  fieldsFor = ''
}

export const dayLength = DAY
export const monthLength = DAY * MONTH_DAYS
