import type { Level } from '../registry'
import { Random } from '../random'
import type { CoasterType, LaidKind } from './coaster'
import {
  addTrack, type Building, findDoors, type Goal, GOALS, type Look, newPark, type Park, placePath, placeRide, placeScenery, placeStall, PLAIN_LOOK, retheme, type RideKind,
  type SceneryKind, SIZE, type StallKind, type Theme, type Tile, tileIndex, startCoaster,
} from './park'
import type { ScenarioId } from './scenarioIds'

/**
 * Thrill Acres' scenarios: parks after famous real ones, under names of their own. Each has its
 * land (a peninsula in a lake, a strip between the sea and the town, a walled garden in a city, a
 * beach with its boardwalk, a desert gulch, a forest kingdom round a castle), the rides and coasters
 * it is known for already standing, its theme, and a mission. Open land ('free') is the park dealt
 * from the seed, as before.
 */
export type Scenario = {
  cash: number
  loan?: number
  /** The rating it starts with, when it is not a new park's. */
  rating?: number
  goal: Goal
  look: Look
  /** The theme its land is known for, first in the scenery menu. */
  theme?: Theme
  build?: (site: Site) => void
}

const CASH: Record<Level, number> = { easy: 1.3, medium: 1, hard: 0.75 }
const GUESTS: Record<Level, number> = { easy: 0.8, medium: 1, hard: 1.2 }

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  free: { cash: 0, goal: GOALS.medium, look: PLAIN_LOOK },

  // A peninsula in a great lake, a sandy beach along it, a causeway in and a lighthouse at its tip:
  // the coaster capital, its old wooden out-and-back and mine train by the gate.
  lakeshore: {
    cash: 18000,
    goal: { year: 3, guests: 550, coasters: { count: 4, excitement: 6 }, tallest: 40 },
    look: { surround: 'water', paving: 'stone', gate: 'arch' },
    theme: 'seaside',
    build: site => {
      site.land((x, y) => {
        const wob = Math.round(Math.sin(y * 0.7) * 0.8)
        const body = y >= 7 && y <= 34 && x >= 7 + wob && x <= 34 - Math.round(Math.sin(y * 0.5 + 1)) && !(x >= 32 && y >= 21 && y <= 25)
        const tip = y >= 2 && y < 7 && x >= 21 + (7 - y) && x <= 34
        const causeway = y >= 35 && x >= 17 && x <= 23
        if (!body && !tip && !causeway) return 'water'
        return x <= 9 + wob || y <= 8 ? 'sand' : 'grass'
      })
      site.path([20, 39], [20, 7])
      site.path([11, 16], [32, 16])
      site.path([23, 16], [23, 34])
      site.path([11, 28], [19, 28])
      site.path([11, 7], [11, 28])
      site.path([11, 7], [32, 7])
      site.path([32, 7], [32, 4])
      site.coaster('wooden', 21, 34, 3, 'uuuuudddddsuud rr duuddssssssssssss rr')
      site.coaster('mine', 19, 26, 3, 'uuuuuu l ddssdd l dduuddsss l ssssss l')
      site.ride('carousel', 16, 29)
      site.ride('swings', 12, 29)
      site.ride('wheel', 17, 33)
      site.stall('burger', 19, 36)
      site.stall('drinks', 21, 36)
      site.stall('icecream', 12, 8)
      site.stall('toilets', 21, 15)
      for (let y = 10; y <= 30; y += 3) site.put('parasol', 8 + Math.round(Math.sin(y * 0.7) * 0.8), y)
      for (let x = 14; x <= 30; x += 4) site.put('parasol', x, 8)
      site.put('lighthouse', 33, 3)
      site.put('anchor', 31, 4)
      site.put('hut', 9, 8)
      site.trees(40, ['tree', 'pine'])
    },
  },

  // A strip of land between the sea and the town's houses, a promenade along the sands: the old
  // wooden dipper, the flying machines and the ghost train, with room left at the edge for a giant.
  pier: {
    cash: 16000,
    goal: { year: 2, rating: 650, value: 60000, tallest: 40 },
    look: { surround: 'city', paving: 'stone', gate: 'arch' },
    theme: 'seaside',
    build: site => {
      site.land((x, y) => (x <= 4 ? 'water' : x <= 7 ? 'sand' : x >= 32 || y <= 2 ? 'out' : 'grass'))
      site.path([8, 3], [8, 38])
      site.path([8, 38], [20, 38])
      site.path([20, 39], [20, 4])
      site.path([8, 14], [31, 14])
      site.path([20, 30], [31, 30])
      site.coaster('wooden', 19, 28, 3, 'uuuuudddds ll duuddssssssss ll')
      site.ride('swings', 21, 31)
      site.ride('ghost', 21, 25)
      site.ride('bumper', 21, 18)
      site.ride('carousel', 17, 31)
      site.stall('drinks', 19, 37)
      site.stall('icecream', 9, 20)
      site.stall('burger', 21, 37)
      site.stall('toilets', 21, 15)
      for (let y = 4; y <= 36; y += 4) site.put('hut', 6, y)
      for (let y = 6; y <= 34; y += 4) site.put('parasol', 7, y)
      site.put('anchor', 7, 38)
      site.put('lighthouse', 6, 2)
    },
  },

  // A walled garden in the middle of a city, round an old lake with a pagoda on its shore, lanterns
  // along the paths: the old scenic railway, a swing tower and a drop tower among the flower beds.
  gardens: {
    cash: 14000,
    goal: { year: 2, guests: 450, rating: 800, themed: 6 },
    look: { surround: 'city', paving: 'cobble', gate: 'pagoda' },
    theme: 'garden',
    build: site => {
      site.land((x, y) => {
        const inside = x >= 8 && x <= 32 && y >= 6 && x + y >= 18 && x - y <= 24
        if (!inside && !(y >= 35 && x >= 18 && x <= 22)) return 'out'
        return Math.hypot((x - 14) / 4.2, (y - 15) / 3.2) < 1 ? 'water' : 'grass'
      })
      site.path([20, 39], [20, 8])
      site.path([9, 22], [31, 22])
      site.path([11, 8], [30, 8])
      site.path([10, 9], [10, 22])
      site.path([30, 8], [30, 34])
      site.path([10, 34], [30, 34])
      site.path([10, 22], [10, 34])
      site.coaster('wooden', 21, 20, 3, 'uuuuuuss r DDsuudd r ddssuuddsss r sssssss r')
      site.ride('swings', 17, 24)
      site.ride('tower', 21, 23)
      site.ride('carousel', 11, 23)
      site.ride('cups', 26, 23)
      site.stall('icecream', 19, 9)
      site.stall('drinks', 21, 35)
      site.stall('toilets', 19, 35)
      site.put('pagoda', 15, 19)
      site.put('pagoda', 18, 12)
      for (const [x, y] of [[13, 19], [16, 20], [12, 11], [17, 18], [11, 18]] as const) site.put('blossom', x, y)
      for (const [x, y] of [[16, 26], [16, 25], [17, 27], [18, 27], [19, 27]] as const) site.put('bamboo', x, y)
      for (let y = 10; y <= 38; y += 3) site.put('lantern', 20, y)
      for (let x = 12; x <= 30; x += 3) site.put('lantern', x, 22)
      for (const [x, y] of [[22, 26], [23, 26], [24, 25], [25, 26], [22, 27]] as const) site.put('blossom', x, y)
      for (let k = 0; k < 14; k++) site.put('flowers', 11 + ((k * 7) % 9), 28 + ((k * 3) % 6))
      site.trees(18, ['tree'])
    },
  },

  // A beach and its boardwalk on an island at the edge of a great city, run down: the old wooden
  // twister, the big wheel and the parachute tower, litter and a loan. Bring it back.
  boardwalk: {
    cash: 5000,
    loan: 20000,
    rating: 380,
    goal: { year: 3, guests: 500, rating: 700, noLoan: true },
    look: { surround: 'city', paving: 'planks', gate: 'arch' },
    theme: 'seaside',
    build: site => {
      site.land((x, y) => (y <= 5 ? 'water' : y <= 9 ? 'sand' : y === 10 ? 'grass' : x < 5 || x > 34 ? 'out' : 'grass'))
      site.path([1, 10], [38, 10])
      site.path([20, 39], [20, 11])
      site.path([6, 24], [33, 24])
      site.coaster('wooden', 21, 22, 3, 'uuuuuus r DDduuddssss r dsuuddssss r sssssssssss r')
      site.ride('wheel', 17, 12)
      site.ride('tower', 8, 11)
      site.ride('carousel', 11, 11)
      site.ride('bumper', 15, 25)
      site.ride('ghost', 21, 25)
      site.ride('scrambler', 6, 25)
      site.stall('burger', 14, 11)
      site.stall('drinks', 19, 23)
      site.stall('toilets', 19, 30)
      for (let x = 2; x <= 37; x += 4) site.put('parasol', x, 7 + (x % 2))
      site.put('hut', 25, 9)
      site.put('hut', 30, 9)
      site.old()
    },
  },

  // A gold-rush town in a desert gulch, a river along its top: the mine train through the rocks,
  // a main street of saloons from the fort's gate. Theme the rest of the West.
  frontier: {
    cash: 15000,
    goal: { year: 2, guests: 450, rating: 620, themed: 4 },
    look: { surround: 'desert', paving: 'dirt', gate: 'fort' },
    theme: 'western',
    build: site => {
      site.land((x, y) => {
        if (x < 4 || x > 35) return 'out'
        const river = 5 + Math.round(Math.sin(x * 0.35) * 1.2)
        if (y < river - 1) return 'out'
        if (y <= river) return 'water'
        return 'sand'
      })
      site.path([20, 39], [20, 9])
      site.path([6, 28], [34, 28])
      site.path([6, 9], [34, 9])
      site.coaster('mine', 19, 26, 3, 'uuuuuusssddss l ddsuudssdds l dssuudsssdssssss l sssssssssss l')
      site.ride('ghost', 21, 24)
      site.ride('carousel', 21, 29)
      site.stall('burger', 19, 30)
      site.stall('drinks', 21, 33)
      site.stall('toilets', 21, 10)
      for (const [x, y] of [[19, 32], [19, 34], [19, 36], [19, 38], [21, 35], [21, 37]] as const) site.put('saloon', x, y)
      for (const [x, y] of [[9, 13], [13, 20], [16, 15], [10, 22], [15, 24], [12, 17]] as const) site.put('cactus', x, y)
      site.put('windmill', 11, 14)
      site.put('wagon', 14, 21)
      site.put('wagon', 24, 26)
      site.put('cactus', 25, 26)
      site.put('cactus', 24, 25)
    },
  },

  // A kingdom in a forest round a castle in its moat, a main street up to it and paths out from it
  // like the spokes of a wheel to its lands: the pirates' lake with its ship, the knights' carousel.
  // Give each land a ride of its theme.
  kingdom: {
    cash: 20000,
    goal: { year: 3, guests: 750, rating: 700, themes: 4 },
    look: { surround: 'forest', paving: 'cobble', gate: 'castle' },
    theme: 'castle',
    build: site => {
      site.land((x, y) => {
        const d = Math.hypot(x - 20, y - 22)
        if (d >= 4.6 && d < 5.8 && x !== 20 && y !== 22) return 'water'
        if (Math.hypot(x - 8, y - 9) < 3.4) return 'water'
        return 'grass'
      })
      site.path([20, 39], [20, 3])
      site.path([3, 22], [37, 22])
      for (let y = 20; y <= 24; y++) site.path([18, y], [22, y])
      site.path([20, 12], [5, 12])
      site.path([20, 12], [35, 12])
      site.path([20, 32], [5, 32])
      site.path([20, 32], [35, 32])
      // The castle: walls and turrets round the plaza, banners at its gate.
      for (const [x, y] of [[17, 19], [23, 19], [17, 25], [23, 25]] as const) site.put('turret', x, y)
      for (const x of [18, 19, 21, 22]) site.put('wall', x, 19)
      for (const y of [20, 21, 23, 24]) {
        site.put('wall', 17, y)
        site.put('wall', 23, y)
      }
      site.put('banner', 19, 18)
      site.put('banner', 21, 18)
      // The pirates' lake.
      site.ride('ship', 12, 8)
      for (const [x, y] of [[11, 7], [15, 7], [12, 13], [14, 13], [16, 9]] as const) site.put('palm', x, y)
      site.put('cannon', 15, 11)
      site.put('chest', 11, 11)
      site.put('mast', 4, 9)
      // The knights' land.
      site.ride('carousel', 24, 13)
      site.put('knight', 27, 14)
      site.put('banner', 27, 13)
      site.put('banner', 24, 16)
      site.put('turret', 27, 16)
      site.ride('swings', 21, 28)
      site.stall('burger', 19, 33)
      site.stall('drinks', 24, 21)
      site.stall('toilets', 19, 26)
      site.stall('balloons', 21, 37)
      site.trees(60, ['pine', 'tree'])
    },
  },
}

/** A park of [scenario] at [level], with what stands in it. */
export const scenarioPark = (id: ScenarioId, seed: string, level: Level): Park => buildScenario(id, seed, level).park

/** A park of [scenario], and what of it could not be built (nothing, as the tests see to). */
export function buildScenario(id: ScenarioId, seed: string, level: Level): { park: Park; failed: string[] } {
  const park = newPark(seed, level)
  if (id === 'free') return { park, failed: [] }
  const scenario = SCENARIOS[id]
  park.scenario = id
  park.look = scenario.look
  park.goal = { ...scenario.goal, guests: scenario.goal.guests && Math.round((scenario.goal.guests * GUESTS[level]) / 10) * 10 }
  // A clean slate: its own land, nothing on it.
  park.tiles = park.tiles.map(() => 'grass')
  park.taken = park.taken.map(() => 0)
  park.scenery = []
  park.cash = 1e7
  const site = new Site(park, new Random(seed, 'park:site'))
  scenario.build?.(site)
  park.cash = Math.round((scenario.cash * CASH[level]) / 100) * 100
  park.loan = scenario.loan ?? 0
  if (scenario.rating) park.rating = scenario.rating
  park.month = { income: {}, spent: {} }
  findDoors(park)
  retheme(park)
  return { park, failed: site.failed }
}

/** Builds a scenario's park: its land, paths, rides, coasters and scenery; what could not go is noted in [failed]. */
export class Site {
  failed: string[] = []
  readonly park: Park
  readonly random: Random
  constructor(park: Park, random: Random) {
    this.park = park
    this.random = random
  }

  /** The land: each tile as [shape] has it; the gate's path stays. */
  land(shape: (x: number, y: number) => Tile) {
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) this.park.tiles[tileIndex(x, y)] = shape(x, y)
    const e = this.park.entrance
    this.park.tiles[tileIndex(e.x, e.y)] = 'path'
  }

  /** A straight path from one tile to another, across or down. */
  path(from: readonly [number, number], to: readonly [number, number]) {
    const [x0, y0] = from
    const [x1, y1] = to
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let k = 0; k <= n; k++) {
      const x = x0 + Math.sign(x1 - x0) * k
      const y = y0 + Math.sign(y1 - y0) * k
      if (this.park.tiles[tileIndex(x, y)] === 'out' || this.park.tiles[tileIndex(x, y)] === 'water') this.park.tiles[tileIndex(x, y)] = 'grass'
      if (placePath(this.park, x, y)) this.failed.push(`path ${x},${y}`)
    }
  }

  ride(kind: RideKind, x: number, y: number, turn = 0): Building | undefined {
    const b = placeRide(this.park, kind, x, y, turn)
    if (typeof b === 'string') this.failed.push(`${kind} ${x},${y}: ${b}`)
    return typeof b === 'string' ? undefined : b
  }

  stall(kind: StallKind, x: number, y: number, turn = 0) {
    const b = placeStall(this.park, kind, x, y, turn)
    if (typeof b === 'string') this.failed.push(`${kind} ${x},${y}: ${b}`)
  }

  put(kind: SceneryKind, x: number, y: number) {
    const put = placeScenery(this.park, kind, x, y)
    if (typeof put === 'string') this.failed.push(`${kind} ${x},${y}: ${put}`)
  }

  /**
   * A coaster of [type] from its station at (x, y) heading [dir], its track in letters: s straight,
   * l and r turns, u and d slopes, U and D steep ones, o a loop, x launch track (spaces ignored).
   * The climbs before the first drop go up by the chain lift, as does one after a ^.
   */
  coaster(type: CoasterType, x: number, y: number, dir: number, track: string) {
    const b = startCoaster(this.park, x, y, dir, type)
    if (typeof b === 'string') return this.failed.push(`${type} ${x},${y}: ${b}`)
    const KINDS: Record<string, LaidKind> = { s: 'straight', l: 'left', r: 'right', u: 'up', d: 'down', U: 'steepUp', D: 'steepDown', o: 'loop', x: 'launch' }
    let lift = true
    let chain = false
    for (const c of track.replace(/\s/g, '')) {
      if (c === '^') {
        chain = true
        continue
      }
      const kind = KINDS[c]!
      if (kind === 'down' || kind === 'steepDown') lift = false
      if (!addTrack(this.park, b, kind, lift || chain)) return this.failed.push(`${type} ${x},${y}: ${c} at ${b.coaster!.pieces.length}`)
      if (kind === 'up' || kind === 'steepUp') chain = false
    }
    if (!b.coaster!.closed) return this.failed.push(`${type} ${x},${y}: open`)
    if (!b.coaster!.test?.ok) return this.failed.push(`${type} ${x},${y}: test`)
    b.open = true
    this.park.building = undefined
  }

  /** [n] trees about the park's free land, more of them near its edges. */
  trees(n: number, kinds: SceneryKind[]) {
    for (let k = 0; k < n * 4 && n > 0; k++) {
      const x = this.random.int(SIZE)
      const y = this.random.int(SIZE - 2)
      const t = this.park.tiles[tileIndex(x, y)]
      if ((t !== 'grass' && t !== 'sand') || this.park.taken[tileIndex(x, y)]) continue
      if (Math.abs(x - this.park.entrance.x) < 3 && y > SIZE - 6) continue
      if (typeof placeScenery(this.park, kinds[k % kinds.length]!, x, y) !== 'string') n--
    }
  }

  /** Everything standing is old and run down, the coasters broken, the paths littered. */
  old() {
    for (const b of this.park.buildings) b.reliability = 0.55
    for (const b of this.park.buildings) if (b.coaster || b.kind === 'tower') b.broken = true
    for (let k = 0; k < 120; k++) {
      const i = this.random.int(SIZE * SIZE)
      if (this.park.tiles[i] === 'path') this.park.mess[i] = 1 + this.random.int(3)
    }
  }
}
