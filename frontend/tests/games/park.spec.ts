import { describe, expect, it } from 'vitest'
import { addPiece, canAdd, COASTER_TYPES, COASTERS, type LaidKind, newCoaster, piecesOf, testRun } from '@/games/park/coaster'
import { paintPark } from '@/games/park/draw'
import { Pixels } from '@/games/park/pixels'
import { chosenScenario, SCENARIO_IDS, scenarioCode } from '@/games/park/scenarioIds'
import { buildScenario } from '@/games/park/scenarios'
import { normalizeSeed } from '@/games/random'
import { STEP, stepPark } from '@/games/park/guests'
import * as p from '@/games/park/park'

const free = () => 'free' as const
/** A loop: a chain lift up, round, down, back into the station. */
const LOOP: [Parameters<typeof addPiece>[1], boolean][] = [
  ['up', true], ['up', true], ['up', true], ['up', true], ['right', false], ['right', false],
  ['down', false], ['down', false], ['down', false], ['down', false], ['straight', false], ['straight', false], ['straight', false], ['right', false], ['right', false],
]

/** A park with a road up from the gate and a cross street, rides and stalls along it. */
function builtPark() {
  const park = p.newPark('K7F3Q2', 'medium')
  park.cash = 1e6
  const E = park.entrance
  const clear = (x: number, y: number) => {
    const k = p.tileIndex(x, y)
    if (park.tiles[k] === 'water') park.tiles[k] = 'grass'
    const id = park.taken[k]
    if (id) {
      park.scenery = park.scenery.filter(s => s.id !== id)
      park.taken[k] = 0
    }
  }
  for (let y = E.y; y >= 9; y--) {
    clear(E.x, y)
    p.placePath(park, E.x, y)
  }
  for (let x = 6; x <= 34; x++) for (const y of [19, 20, 21]) clear(x, y)
  for (let x = 6; x <= 34; x++) p.placePath(park, x, 20)
  for (let y = 4; y <= 12; y++) for (let x = 8; x <= 20; x++) clear(x, y)
  for (let x = 10; x < 20; x++) p.placePath(park, x, 9)
  const rides = [p.placeRide(park, 'carousel', 8, 21, 3), p.placeRide(park, 'cups', 12, 17, 1), p.placeRide(park, 'ship', 23, 21, 3)]
  const stalls = [p.placeStall(park, 'burger', 16, 21, 3), p.placeStall(park, 'drinks', 17, 21, 3), p.placeStall(park, 'toilets', 18, 19, 1)]
  for (const each of [...rides, ...stalls]) expect(typeof each).toBe('object')
  p.placeScenery(park, 'bin', 15, 20)
  for (let x = 6; x < 34; x += 2) p.placeScenery(park, 'flowers', x, 22 + (x % 4 ? 0 : 0))
  const coaster = p.startCoaster(park, 10, 10, 0) as p.Building
  for (const [kind, chain] of LOOP) expect(p.addTrack(park, coaster, kind, chain)).toBe(true)
  coaster.open = true
  return { park, coaster }
}

describe('Thrill Acres', () => {
  it('lays out the same land for the same code, with a path in from the gate', () => {
    const a = p.newPark('K7F3Q2', 'easy')
    const b = p.newPark('K7F3Q2', 'easy')
    expect(a.tiles).toEqual(b.tiles)
    expect(a.scenery.length).toBeGreaterThan(40)
    expect(a.tiles[p.tileIndex(a.entrance.x, a.entrance.y)]).toBe('path')
    expect(a.tiles[p.tileIndex(a.entrance.x, a.entrance.y - 5)]).toBe('path')
  })

  it('builds rides and stalls for their price, finds their doors on the path, and refuses what does not fit', () => {
    const park = p.newPark('K7F3Q2', 'easy')
    const cash = park.cash
    const ride = p.placeRide(park, 'carousel', 21, 31, 2) as p.Building
    expect(typeof ride).toBe('object')
    expect(park.cash).toBe(cash - p.RIDES.carousel.cost)
    expect(ride.door).toBeDefined()
    expect(park.tiles[p.tileIndex(ride.door!.x, ride.door!.y)]).toBe('path')
    // On top of it, or on the path: refused.
    expect(p.placeRide(park, 'cups', 21, 31, 0)).toBe('blocked')
    expect(p.placeStall(park, 'burger', park.entrance.x, park.entrance.y - 2, 0)).toBe('blocked')
    park.cash = 10
    expect(p.placeRide(park, 'tower', 5, 5, 0)).toBe('cash')
    // Pulled down: half back.
    park.cash = 0
    expect(p.bulldoze(park, 22, 32)).toBe(true)
    expect(park.cash).toBe(p.RIDES.carousel.cost / 2)
    expect(park.buildings).toHaveLength(0)
  })

  it('builds a coaster that closes into its station, runs round and is rated; a climb without a chain stalls', () => {
    const coaster = newCoaster(10, 10, 0)
    for (const [kind, chain] of LOOP) expect(addPiece(coaster, kind, chain, free)).toBe(true)
    expect(coaster.closed).toBe(true)
    const result = testRun(coaster)
    expect(result.ok).toBe(true)
    expect(result.drops).toBeGreaterThanOrEqual(1)
    expect(result.excitement).toBeGreaterThan(4)
    expect(result.intensity).toBeGreaterThan(2)
    expect(result.intensity).toBeLessThan(9)
    // Nothing more once closed; no going down below the ground.
    expect(canAdd(coaster, 'straight', free)).toBe(false)
    expect(canAdd(newCoaster(10, 10, 0), 'down', free)).toBe(false)
    // The same loop with no chain lift: the train rolls back.
    const flat = newCoaster(10, 10, 0)
    for (const [kind] of LOOP) addPiece(flat, kind, false, free)
    expect(testRun(flat).ok).toBe(false)
  })

  it('brings guests in who ride, eat and pay; litter is swept, months are paid for', () => {
    const { park, coaster } = builtPark()
    p.hire(park, 'handyman')
    p.hire(park, 'mechanic')
    const months = 4
    for (let i = 0; i < (p.DAY * p.MONTH_DAYS * months) / STEP; i++) stepPark(park)
    expect(park.visitors).toBeGreaterThan(100)
    expect(p.inPark(park)).toBeGreaterThan(50)
    expect(coaster.riders).toBeGreaterThan(20)
    for (const b of park.buildings) expect(b.riders, b.kind).toBeGreaterThan(0)
    expect(park.history).toHaveLength(months)
    expect(park.history.at(-1)!.profit).toBeGreaterThan(0)
    const guests = park.guests
    expect(guests.reduce((s, g) => s + g.happiness, 0) / guests.length).toBeGreaterThan(0.5)
    expect(park.rating).toBeGreaterThan(500)
  })

  it('ends at the end of the last season: won with the goal met, lost without', () => {
    const empty = p.newPark('K7F3Q2', 'easy')
    for (let i = 0; i < (p.DAY * p.MONTH_DAYS * p.SEASON + 1) / STEP && !empty.outcome; i++) stepPark(empty)
    expect(empty.outcome).toBe('LOST')
    const { park } = builtPark()
    park.level = 'easy'
    park.goal = p.GOALS.easy
    park.clock = p.DAY * p.MONTH_DAYS * p.SEASON - 1
    for (let k = 0; k < 300; k++) park.guests.push({ ...park.guests[0] ?? fakeGuest(park), id: 10000 + k, happiness: 1 })
    park.rating = 900
    for (let i = 0; i < 2 / STEP && !park.outcome; i++) stepPark(park)
    expect(park.outcome).toBe('WON')
    expect(p.valueOf(park)).toBeGreaterThan(0)
  })

  it('has eight kinds of coaster, each with its own pieces, that close, run and rate differently', () => {
    const plain = (type: (typeof COASTER_TYPES)[number]) => {
      const c = newCoaster(10, 10, 0, type)
      for (const [kind, chain] of LOOP) expect(addPiece(c, kind, chain, free), `${type} ${kind}`).toBe(true)
      return c
    }
    const results = Object.fromEntries(COASTER_TYPES.filter(type => COASTERS[type].chain).map(type => [type, testRun(plain(type))]))
    for (const [type, result] of Object.entries(results)) expect(result.ok, type).toBe(true)
    expect(results.family!.intensity).toBeLessThan(results.looping!.intensity)
    expect(results.mine!.intensity).toBeLessThan(results.wooden!.intensity)
    // Only some have loops; the family coaster tops out low.
    expect(piecesOf('family')).not.toContain('loop')
    expect(piecesOf('inverted')).toContain('loop')
    expect(piecesOf('launched')).toContain('launch')
    const low = newCoaster(10, 10, 0, 'family')
    for (let k = 0; k < 4; k++) addPiece(low, 'up', true, free)
    expect(canAdd(low, 'up', free)).toBe(false)
    // The launched coaster has no chain: its climbs need the launch.
    const climb: [LaidKind, boolean][] = [['steepUp', true], ['steepUp', true], ['right', false], ['right', false], ['steepDown', false], ['steepDown', false], ['straight', false], ['straight', false], ['straight', false], ['right', false], ['right', false]]
    const without = newCoaster(10, 10, 0, 'launched')
    for (const [kind, chain] of climb) expect(addPiece(without, kind, chain, free)).toBe(true)
    expect(without.closed).toBe(true)
    expect(testRun(without).ok).toBe(false)
    const launched = newCoaster(10, 10, 0, 'launched')
    for (const [kind, chain] of [['launch', false], ['launch', false], ...climb.slice(0, 7), ['straight', false], ['straight', false], ['straight', false], ['straight', false], ['right', false], ['right', false]] as [LaidKind, boolean][]) {
      expect(addPiece(launched, kind, chain, free), kind).toBe(true)
    }
    expect(launched.closed).toBe(true)
    expect(testRun(launched).ok).toBe(true)
  })

  it('runs a loop only when the train comes into it fast enough, and rates the inversion', () => {
    const high: [LaidKind, boolean][] = [['steepUp', true], ['steepUp', true], ['steepUp', true], ['steepUp', true], ['right', false], ['right', false], ['steepDown', false], ['steepDown', false], ['steepDown', false], ['steepDown', false], ['loop', false], ['straight', false], ['right', false], ['right', false]]
    const fast = newCoaster(10, 10, 0, 'looping')
    for (const [kind, chain] of high) expect(addPiece(fast, kind, chain, free), kind).toBe(true)
    const result = testRun(fast)
    expect(result.ok).toBe(true)
    expect(result.inversions).toBe(1)
    expect(result.minVertical).toBeLessThan(0.5)
    // Out of a low hill the train falls out of the loop.
    const slow = newCoaster(10, 10, 0, 'looping')
    for (const [kind, chain] of [['up', true], ['up', true], ['right', false], ['right', false], ['down', false], ['down', false], ['loop', false], ['straight', false], ['right', false], ['right', false]] as [LaidKind, boolean][]) {
      expect(addPiece(slow, kind, chain, free), kind).toBe(true)
    }
    expect(slow.closed).toBe(true)
    expect(testRun(slow).ok).toBe(false)
  })

  it('builds every flat ride, and paints the whole park in pixels', () => {
    const park = p.newPark('K7F3Q2', 'easy')
    park.cash = 1e6
    park.tiles = park.tiles.map(t => (t === 'water' ? 'grass' : t))
    park.scenery = []
    park.taken = park.taken.map(() => 0)
    let x = 1
    let y = 2
    for (const kind of Object.keys(p.RIDES) as p.RideKind[]) {
      if (x + 4 > p.SIZE) {
        x = 1
        y += 5
      }
      const ride = p.placeRide(park, kind, x, y, 0)
      expect(typeof ride, kind).toBe('object')
      ;(ride as p.Building).cycle = 5
      x += 5
    }
    for (const type of COASTER_TYPES) expect(typeof p.startCoaster(park, 2 + COASTER_TYPES.indexOf(type) * 4, 28, 0, type), type).toBe('object')
    const px = new Pixels(400, 300)
    paintPark(px, { park, view: { x: 0, y: 0, zoom: 1, want: 1, width: 400, height: 300, dpr: 1 }, time: 2, thoughts: true }, -200, 100)
    const colours = new Set(px.data)
    expect(colours.size).toBeGreaterThan(40)
  })

  it('deals each scenario by its code, and builds it whole: its land, paths, rides at their doors, coasters that run', () => {
    for (const id of SCENARIO_IDS) {
      const code = scenarioCode(id, 'K7F3Q2')
      // A code the address keeps as it is, which brings its scenario back.
      expect(normalizeSeed(code), id).toBe(code)
      expect(chosenScenario(code)).toBe(id)
      if (id === 'free') continue
      const { park, failed } = buildScenario(id, code, 'medium')
      expect(failed, id).toEqual([])
      expect(park.scenario).toBe(id)
      expect(park.cash, id).toBeGreaterThan(0)
      expect(p.goalParts(park).length, id).toBeGreaterThan(1)
      expect(p.goalMet(park), id).toBe(false)
      const rides = park.buildings.filter(p.isRide)
      expect(rides.length, id).toBeGreaterThan(2)
      for (const b of park.buildings) expect(b.door, `${id} ${b.kind}`).toBeDefined()
      for (const b of park.buildings.filter(b => b.coaster)) {
        expect(b.coaster!.closed && b.coaster!.test?.ok, `${id} ${b.coaster!.type}`).toBe(true)
        expect(b.open || b.broken).toBe(true)
      }
      // The gate's path is in, and leads somewhere.
      expect(park.tiles[p.tileIndex(park.entrance.x, park.entrance.y)]).toBe('path')
      expect(park.tiles.filter(t => t === 'path').length, id).toBeGreaterThan(40)
      // More money on easy, less on hard.
      expect(buildScenario(id, code, 'easy').park.cash).toBeGreaterThan(park.cash)
      expect(buildScenario(id, code, 'hard').park.cash).toBeLessThan(park.cash)
      const px = new Pixels(320, 240)
      paintPark(px, { park, view: { x: 0, y: 0, zoom: 1, want: 1, width: 320, height: 240, dpr: 1 }, time: 1, thoughts: true }, -160, 200)
      expect(new Set(px.data).size, id).toBeGreaterThan(30)
    }
    // Painting each scenario's ground takes a while on a slow machine.
  }, 30000)

  it('themes a ride with three pieces of one theme round it, which guests find more exciting', () => {
    const park = p.newPark('K7F3Q2', 'easy')
    park.cash = 1e6
    park.tiles = park.tiles.map(t => (t === 'water' ? 'grass' : t))
    park.scenery = []
    park.taken = park.taken.map(() => 0)
    const ship = p.placeRide(park, 'ship', 10, 10, 0) as p.Building
    expect(ship.theme).toBeUndefined()
    expect(p.thrillOf(ship)).toBe(ship.excitement)
    p.placeScenery(park, 'palm', 9, 10)
    p.placeScenery(park, 'cannon', 13, 11)
    expect(ship.theme).toBeUndefined()
    // Another theme's piece does not count with them.
    p.placeScenery(park, 'rocket', 11, 15)
    expect(ship.theme).toBeUndefined()
    p.placeScenery(park, 'chest', 11, 14)
    expect(ship.theme).toBe('pirate')
    expect(p.thrillOf(ship)).toBeGreaterThan(ship.excitement)
    // Too far off, it does not.
    const far = p.placeRide(park, 'carousel', 25, 25, 0) as p.Building
    expect(far.theme).toBeUndefined()
    // Taken away, the theme goes.
    p.bulldoze(park, 11, 14)
    expect(ship.theme).toBeUndefined()
    // Lanterns stand on paths, the rest on the land.
    expect(p.placeScenery(park, 'lantern', 3, 3)).toBe('blocked')
    expect(p.placeScenery(park, 'pagoda', 3, 3)).not.toBe('blocked')
  })

  it('wins a scenario the month its mission is met, and counts the parts of it', () => {
    const { park } = buildScenario('kingdom', scenarioCode('kingdom', 'K7F3Q2'), 'medium')
    const parts = () => Object.fromEntries(p.goalParts(park).map(part => [part.key, part]))
    expect(parts().themes!.have).toBe(2)
    expect(parts().themes!.want).toBe(4)
    // Theme two rides more: a rocket's and a saloon's worth.
    park.cash = 1e6
    const space = p.placeRide(park, 'tower', 30, 26, 0)
    expect(typeof space).toBe('object')
    for (const [x, y] of [[29, 26], [32, 26], [30, 28]] as const) p.placeScenery(park, 'crystal', x, y)
    const west = p.placeRide(park, 'scrambler', 8, 26, 0)
    expect(typeof west).toBe('object')
    for (const [x, y] of [[7, 26], [11, 27], [9, 29]] as const) p.placeScenery(park, 'cactus', x, y)
    expect(parts().themes!.done).toBe(true)
    for (let k = 0; k < 800; k++) park.guests.push({ ...fakeGuest(park), id: 20000 + k, happiness: 1 })
    park.rating = 900
    park.clock = p.DAY * p.MONTH_DAYS - 0.5
    for (let i = 0; i < 2 / STEP && !park.outcome; i++) stepPark(park)
    expect(park.outcome).toBe('WON')
  })
})

function fakeGuest(park: p.Park): p.Guest {
  const e = park.entrance
  return { id: 0, x: e.x, y: e.y - 1, tx: e.x, ty: e.y - 1, along: 0, state: 'walking', cash: 50, happiness: 1, hunger: 0, thirst: 0, bladder: 0, energy: 1, nausea: 0, likes: [1, 8], ridden: [], wait: 0, shirt: '#fff', age: 0, litterIn: 0 }
}
