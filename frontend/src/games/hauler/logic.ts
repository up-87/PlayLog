import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Star Hauler: a trading ship among eight planets. Each planet makes some goods (cheap there) and
 * wants others (dear there); buying pushes a price up and selling pushes it down, and both ease back
 * day by day. Now and then a shortage or a glut hits one good on one planet for a while. Flying
 * costs fuel and days, and pirates lurk on long hops. Reach the net worth asked within 100 days.
 */
export const DAYS = 100
export const GOODS = ['grain', 'ore', 'fuel', 'meds', 'tech', 'silk'] as const
export type Good = (typeof GOODS)[number]
export const BASE: Record<Good, number> = { grain: 20, ore: 45, fuel: 70, meds: 140, tech: 220, silk: 340 }
export const GOOD_ICON: Record<Good, string> = { grain: '🌾', ore: '🪨', fuel: '🛢️', meds: '💊', tech: '💾', silk: '🧵' }

/** What a planet is: what it makes cheap and what it wants dear. */
export const WORLDS = {
  farm: { icon: '🌱', color: '#5fb544', makes: ['grain', 'silk'], wants: ['tech', 'fuel'] },
  mine: { icon: '⛏️', color: '#b0703a', makes: ['ore'], wants: ['grain', 'meds'] },
  refinery: { icon: '🏭', color: '#d4a017', makes: ['fuel'], wants: ['ore', 'grain'] },
  lab: { icon: '🧪', color: '#3fa7d6', makes: ['meds', 'tech'], wants: ['ore', 'silk'] },
  forge: { icon: '⚙️', color: '#8a8a9e', makes: ['tech'], wants: ['ore', 'fuel'] },
  resort: { icon: '🏝️', color: '#e86fb0', makes: [], wants: ['silk', 'meds', 'grain'] },
  colony: { icon: '🏕️', color: '#e0e0e0', makes: ['ore'], wants: ['meds', 'tech', 'grain'] },
  hub: { icon: '🛰️', color: '#9b6cff', makes: ['fuel'], wants: ['tech'] },
} as const satisfies Record<string, { icon: string; color: string; makes: readonly Good[]; wants: readonly Good[] }>
export type World = keyof typeof WORLDS

export type Planet = { name: number; world: World; x: number; y: number; shipyard: boolean; /** Price push per good from trading, easing back daily. */ push: Record<Good, number>; /** The good's own drift, a little noise. */ drift: Record<Good, number> }
export type Event = { planet: number; good: Good; times: number; until: number }
export type Ship = { hold: number; engine: number; shields: number; fuel: number; tank: number }

export type Game = {
  v: 1
  seed: string
  level: Level
  rolls: number
  day: number
  credits: number
  at: number
  planets: Planet[]
  cargo: Record<Good, number>
  /** What was paid for the cargo, on average, to show a profit when selling. */
  paid: Record<Good, number>
  ship: Ship
  events: Event[]
  /** The last thing that happened on the way, for the page to show. */
  news?: { kind: 'pirates'; lost: number } | { kind: 'shields' } | { kind: 'event'; event: Event }
  over: boolean
}

export const PLANET_NAMES = ['Kepla', 'Orvo', 'Zanth', 'Mira', 'Tolum', 'Vesk', 'Nadir', 'Halcyon', 'Brisa', 'Quell', 'Dorn', 'Ilyra', 'Saffa', 'Rook', 'Umbra', 'Peri'] as const
export const GOALS: Record<Level, number> = { easy: 10000, medium: 16000, hard: 22000 }
export const UPGRADES = { hold: [2000, 4500, 9000], engine: [3000, 7000], shields: [2500, 6000] } as const
export type Upgrade = keyof typeof UPGRADES

const zero = (): Record<Good, number> => ({ grain: 0, ore: 0, fuel: 0, meds: 0, tech: 0, silk: 0 })

function luck(game: Game): Random {
  game.rolls++
  return new Random(game.seed, `hauler|${game.rolls}`)
}

export function newGame(seed: string, level: Level): Game {
  const random = new Random(seed, 'hauler-map')
  const worlds = random.shuffle(Object.keys(WORLDS) as World[])
  const names = random.shuffle([...Array(16).keys()]).slice(0, 8)
  const planets: Planet[] = []
  for (const world of worlds) {
    let x = 0
    let y = 0
    for (let tries = 0; tries < 400; tries++) {
      x = 8 + random.int(84)
      y = 8 + random.int(54)
      if (planets.every(each => Math.hypot(each.x - x, each.y - y) > 17)) break
    }
    const drift = zero()
    for (const good of GOODS) drift[good] = 0.9 + random.next() * 0.2
    planets.push({ name: names[planets.length]!, world, x, y, shipyard: false, push: zero(), drift })
  }
  for (const index of random.shuffle([...planets.keys()]).slice(0, 3)) planets[index]!.shipyard = true
  const start = planets.findIndex(each => each.shipyard)
  return { v: 1, seed, level, rolls: 0, day: 1, credits: 1000, at: start, planets, cargo: zero(), paid: zero(), ship: { hold: 20, engine: 0, shields: 0, fuel: 20, tank: 20 }, events: [], over: false }
}

/** The price of [good] at [planet], to buy; selling fetches a little less. */
export function price(game: Game, planet: number, good: Good): number {
  const each = game.planets[planet]!
  const world = WORLDS[each.world]
  let value = BASE[good] * each.drift[good]
  if ((world.makes as readonly Good[]).includes(good)) value *= 0.55
  if ((world.wants as readonly Good[]).includes(good)) value *= 1.6
  for (const event of game.events) if (event.planet === planet && event.good === good) value *= event.times
  value *= 1 + each.push[good] * 0.012
  return Math.max(1, Math.round(value))
}
export const sellPrice = (game: Game, planet: number, good: Good) => Math.max(1, Math.floor(price(game, planet, good) * 0.92))

export const used = (game: Game) => GOODS.reduce((sum, good) => sum + game.cargo[good], 0)

export function buy(game: Game, good: Good, count = 1): number {
  let bought = 0
  for (let k = 0; k < count; k++) {
    const cost = price(game, game.at, good)
    if (game.over || used(game) >= game.ship.hold || game.credits < cost) break
    game.paid[good] = (game.paid[good] * game.cargo[good] + cost) / (game.cargo[good] + 1)
    game.credits -= cost
    game.cargo[good]++
    game.planets[game.at]!.push[good]++
    bought++
  }
  return bought
}

export function sell(game: Game, good: Good, count = 1): number {
  let sold = 0
  for (let k = 0; k < count && game.cargo[good] > 0 && !game.over; k++) {
    game.credits += sellPrice(game, game.at, good)
    game.cargo[good]--
    game.planets[game.at]!.push[good]--
    sold++
  }
  if (!game.cargo[good]) game.paid[good] = 0
  return sold
}

/** What a unit of fuel costs here. */
export const fuelPrice = (game: Game) => Math.max(2, Math.round(price(game, game.at, 'fuel') / 8))
export function refuel(game: Game) {
  const each = fuelPrice(game)
  const units = Math.min(game.ship.tank - game.ship.fuel, Math.floor(game.credits / each))
  game.ship.fuel += units
  game.credits -= units * each
}

export const distance = (game: Game, from: number, to: number) => Math.hypot(game.planets[from]!.x - game.planets[to]!.x, game.planets[from]!.y - game.planets[to]!.y)
/** Days and fuel a hop to [to] takes. */
export function trip(game: Game, to: number) {
  const d = distance(game, game.at, to)
  return { days: Math.max(1, Math.ceil(d / (14 + game.ship.engine * 6))), fuel: Math.max(1, Math.ceil(d / (6 + game.ship.engine * 2))) }
}
export const canFly = (game: Game, to: number) => !game.over && to !== game.at && trip(game, to).fuel <= game.ship.fuel

/** Flies to [to]: days pass, prices ease back, events come and go, and pirates may strike. */
export function fly(game: Game, to: number) {
  if (!canFly(game, to)) return
  const { days, fuel } = trip(game, to)
  const random = luck(game)
  const d = distance(game, game.at, to)
  game.ship.fuel -= fuel
  game.news = undefined
  for (let k = 0; k < days; k++) passDay(game, random)
  game.at = to
  const risk = { easy: 0.07, medium: 0.1, hard: 0.14 }[game.level] * (d / 30)
  if (random.next() < risk) {
    if (random.next() < game.ship.shields * 0.4) game.news = { kind: 'shields' }
    else {
      let lost = 0
      for (const good of GOODS) {
        const take = Math.ceil(game.cargo[good] * 0.3)
        game.cargo[good] -= take
        lost += take
      }
      if (!lost) {
        lost = Math.min(game.credits, Math.round(game.credits * 0.1))
        game.credits -= lost
        game.news = { kind: 'pirates', lost: -lost }
      } else game.news = { kind: 'pirates', lost }
    }
  }
  if (game.day > DAYS) {
    game.day = DAYS
    game.over = true
  }
}

function passDay(game: Game, random: Random) {
  game.day++
  for (const planet of game.planets)
    for (const good of GOODS) {
      planet.push[good] = Math.trunc(planet.push[good] * 0.85)
      planet.drift[good] = Math.min(1.15, Math.max(0.85, planet.drift[good] + (random.next() - 0.5) * 0.04))
    }
  game.events = game.events.filter(event => event.until > game.day)
  if (random.next() < 0.18) {
    const event: Event = { planet: random.int(game.planets.length), good: random.pick(GOODS), times: random.next() < 0.55 ? 2 : 0.45, until: game.day + 6 + random.int(8) }
    if (!game.events.some(each => each.planet === event.planet && each.good === event.good)) {
      game.events.push(event)
      game.news = { kind: 'event', event }
    }
  }
}

/** Waits a day where you are (when the tank is dry and you cannot pay, or to sit out a glut). */
export function wait(game: Game) {
  if (game.over) return
  game.news = undefined
  passDay(game, luck(game))
  if (game.day > DAYS) {
    game.day = DAYS
    game.over = true
  }
}

export function upgradeCost(game: Game, kind: Upgrade): number | undefined {
  const level = kind === 'hold' ? (game.ship.hold - 20) / 15 : game.ship[kind]
  return UPGRADES[kind][level]
}
export function upgrade(game: Game, kind: Upgrade) {
  const cost = upgradeCost(game, kind)
  if (cost === undefined || game.credits < cost || !game.planets[game.at]!.shipyard || game.over) return
  game.credits -= cost
  if (kind === 'hold') game.ship.hold += 15
  else if (kind === 'engine') {
    game.ship.engine++
    game.ship.tank += 10
  } else game.ship.shields++
}

/** Credits plus cargo at its usual price: the score. */
export const worth = (game: Game) => Math.round(game.credits + GOODS.reduce((sum, good) => sum + game.cargo[good] * BASE[good] * 0.8, 0))

/** Ends the run early (the goal reached, or given up). */
export function retire(game: Game) {
  game.over = true
}
