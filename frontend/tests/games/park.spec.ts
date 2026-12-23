import { describe, expect, it } from 'vitest'
import { addPiece, canAdd, type Coaster, COASTER_TYPES, COASTERS, type CoasterType, completion, mirrorTrack, newCoaster, piecesOf, readTrack, sample, testRun } from '@/games/park/coaster'
import { LAYOUTS, layoutsOf } from '@/games/park/layouts'
import { paintPark } from '@/games/park/draw'
import { Pixels } from '@/games/park/pixels'
import { chosenScenario, SCENARIO_IDS, scenarioCode } from '@/games/park/scenarioIds'
import { buildScenario } from '@/games/park/scenarios'
import { normalizeSeed } from '@/games/random'
import { STEP, stepPark } from '@/games/park/guests'
import * as p from '@/games/park/park'

const free = () => 'free' as const
/** A plain circuit: a chain lift up, a turn round, down, back into the station. */
const LOOP = readTrack('u 3s d br r2 r2 bn d 3s u 2s b br r2 r2 bn')
/** Lays [track] on open land from a station at (10, 10) heading east; false at the first piece that will not go. */
function laid(track: string, type: CoasterType = 'looping', chain = true): Coaster {
  const c = newCoaster(10, 10, 0, type)
  for (const piece of readTrack(track)) expect(addPiece(c, piece.kind, piece.chain && chain, free), `${type} ${piece.kind}`).toBe(true)
  return c
}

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
  for (const { kind, chain } of LOOP) expect(p.addTrack(park, coaster, kind, chain)).toBe(true)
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
    const coaster = laid('u 3s d r2 r2 d 3s u 3s r2 r2')
    expect(coaster.closed).toBe(true)
    const result = testRun(coaster)
    expect(result.ok).toBe(true)
    expect(result.drops).toBeGreaterThanOrEqual(1)
    expect(result.excitement).toBeGreaterThan(2)
    expect(result.intensity).toBeGreaterThan(2)
    expect(result.intensity).toBeLessThan(9)
    // Nothing more once closed; no going down below the ground.
    expect(canAdd(coaster, 'straight', free)).toBe(false)
    expect(canAdd(newCoaster(10, 10, 0), 'down', free)).toBe(false)
    // The same circuit with no chain lift: the train rolls back.
    expect(testRun(laid('u 3s d r2 r2 d 3s u 3s r2 r2', 'looping', false)).ok).toBe(false)
  })

  it('eases the slopes step by step, turns only where the track is not steep, and banks into the turn', () => {
    const c = newCoaster(10, 10, 0, 'looping')
    // A turn may climb gently, not steeply; a loop wants level track.
    expect(canAdd(c, 'up', free)).toBe(true)
    addPiece(c, 'up', true, free)
    expect(canAdd(c, 'rightM', free)).toBe(true)
    expect(canAdd(c, 'loop', free)).toBe(false)
    addPiece(c, 'up', true, free)
    expect(canAdd(c, 'rightM', free)).toBe(false)
    expect(canAdd(c, 'up', free)).toBe(false)
    // A family coaster has no steep slopes, and tops out low.
    const low = newCoaster(10, 10, 0, 'family')
    addPiece(low, 'up', true, free)
    expect(canAdd(low, 'up', free)).toBe(false)
    for (let k = 0; k < 4; k++) addPiece(low, 'straight', true, free)
    expect(canAdd(low, 'straight', free)).toBe(false)
    // Banked right, the track turns right, not left, and levels out before it climbs steeply.
    const banked = laid('u u 2s d d br', 'looping')
    expect(canAdd(banked, 'rightL', free)).toBe(true)
    expect(canAdd(banked, 'leftL', free)).toBe(false)
    expect(canAdd(banked, 'loop', free)).toBe(false)
    expect(canAdd(banked, 'unbank', free)).toBe(true)
    // The turns are round, of one radius all through: a medium turn's is three fifths of a large one's.
    const turn = sample(laid('r2'))
    const curved = turn.filter(s => s.r)
    expect(curved.length).toBeGreaterThan(5)
    for (const s of curved) expect(Math.abs(s.r)).toBeCloseTo(Math.abs(curved[0]!.r), 5)
    expect(Math.abs(curved[0]!.r) / Math.abs(sample(laid('r3')).find(s => s.r)!.r)).toBeCloseTo(1.5 / 2.5, 5)
  })

  it('banks its turns as far as the speed through them asks, which eases the push sideways', () => {
    const banked = laid('u u 2s d d d d 2s u u o br r3 r3 bn cr cl u d d u 11s br r3 r3 bn')
    const flat = laid('u u 2s d d d d 2s u u o s r3 r3 s cr cl u d d u 11s s r3 r3 s')
    const a = testRun(banked)
    const b = testRun(flat)
    expect(a.ok && b.ok).toBe(true)
    expect(a.maxLateral).toBeLessThan(1.5)
    expect(b.maxLateral).toBeGreaterThan(a.maxLateral + 0.5)
    // The track rolls on its banked turns, no further than the coaster may.
    const rolled = banked.path!.filter(s => s.bank && s.r)
    expect(rolled.length).toBeGreaterThan(10)
    for (const s of rolled) {
      expect(Math.abs(s.roll)).toBeGreaterThan(0.2)
      expect(Math.abs(s.roll)).toBeLessThanOrEqual((COASTERS.looping.bank * Math.PI) / 180 + 1e-9)
    }
    // A wild mouse turns flat.
    expect(piecesOf('mouse')).not.toContain('bankRight')
  })

  it('finds the way back to the station from wherever the track has got to', () => {
    const c = laid('u 3s d r2 r2 d 2s u')
    expect(c.closed).toBe(false)
    const rest = completion(c, free)!
    expect(rest.length).toBeGreaterThan(0)
    for (const kind of rest) expect(addPiece(c, kind, false, free), kind).toBe(true)
    expect(c.closed).toBe(true)
    expect(testRun(c).ok).toBe(true)
  })

  it('has designs ready to build for every kind, which close, run and rate as their kind should, either way round', () => {
    for (const type of COASTER_TYPES) expect(layoutsOf(type).length, type).toBeGreaterThanOrEqual(2)
    const rated: Record<string, number> = {}
    for (const layout of LAYOUTS) {
      for (const track of [layout.track, mirrorTrack(layout.track)]) {
        const c = laid(track, layout.type)
        expect(c.closed, layout.id).toBe(true)
        const result = testRun(c)
        expect(result.ok, layout.id).toBe(true)
        expect(result.intensity, layout.id).toBeLessThan(9.5)
        rated[layout.id] = result.excitement
      }
    }
    // The big coasters thrill more than the little ones.
    expect(rated.rocketRidge!).toBeGreaterThan(rated.meadowHopper! + 3)
    expect(rated.danglingDragon!).toBeGreaterThan(rated.goldRush!)
    // Built in a park: the whole track for its price, opened when it runs.
    const park = p.newPark('K7F3Q2', 'medium')
    park.cash = 1e6
    for (let y = 2; y < 38; y++) for (let x = 2; x < 38; x++) {
      const k = p.tileIndex(x, y)
      if (park.tiles[k] !== 'out') park.tiles[k] = 'grass'
      park.taken[k] = 0
    }
    park.scenery = []
    const layout = LAYOUTS.find(l => l.id === 'corkscrewJunction')!
    const trial = p.tryLayout(park, 9, 3, 0, layout)
    expect(trial.refused).toBeUndefined()
    const b = p.placeLayout(park, 9, 3, 0, layout) as p.Building
    expect(typeof b).toBe('object')
    expect(b.coaster!.closed && b.open).toBe(true)
    expect(park.cash).toBe(1e6 - trial.cost)
    // Where it will not fit, nothing is built.
    expect(p.tryLayout(park, 10, 4, 0, layout).refused).toBe('blocked')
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
    const results = Object.fromEntries(COASTER_TYPES.map(type => [type, testRun(laid(layoutsOf(type)[0]!.track, type))]))
    for (const [type, result] of Object.entries(results)) expect(result.ok, type).toBe(true)
    expect(results.family!.intensity).toBeLessThan(results.looping!.intensity)
    expect(results.mine!.intensity).toBeLessThan(results.wooden!.intensity)
    // Only some have loops; only the big ones have the wide turns, only the small ones the tight.
    expect(piecesOf('family')).not.toContain('loop')
    expect(piecesOf('inverted')).toContain('loop')
    expect(piecesOf('inverted')).toContain('corkLeft')
    expect(piecesOf('launched')).toContain('launch')
    expect(piecesOf('hyper')).not.toContain('rightS')
    expect(piecesOf('mouse')).toContain('rightS')
    // The launched coaster has no chain: its climbs need the launch.
    const launch = layoutsOf('launched')[1]!.track
    expect(testRun(laid(launch, 'launched')).ok).toBe(true)
    expect(testRun(laid(launch.replace('3x', '3s'), 'launched')).ok).toBe(false)
  })

  it('runs a loop only when the train comes into it fast enough, and rates the inversion', () => {
    const result = testRun(laid('u u 2s d d br r3 r3 bn d d 2s u u o s br r3 r3 bn'))
    expect(result.ok).toBe(true)
    expect(result.inversions).toBe(1)
    expect(result.minVertical).toBeLessThan(0.5)
    // Out of a low hill the train falls out of the loop.
    const slow = laid('u s d br r3 r3 bn d s u o s br r3 r3 bn')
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

  it('builds tower rides taller section by section, which thrills more and costs more', () => {
    const park = p.newPark('K7F3Q2', 'medium')
    park.cash = 1e6
    for (let y = 10; y < 14; y++) for (let x = 10; x < 14; x++) {
      const k = p.tileIndex(x, y)
      park.tiles[k] = 'grass'
      park.taken[k] = 0
    }
    const tower = p.placeRide(park, 'tower', 11, 11, 0) as p.Building
    const before = tower.excitement
    const cash = park.cash
    expect(p.setSections(park, tower, 2)).toBe(true)
    expect(park.cash).toBe(cash - 2 * p.TOWER_SECTIONS.tower!.cost)
    expect(tower.excitement).toBeGreaterThan(before)
    expect(p.setSections(park, tower, 99)).toBe(false)
    expect(p.setSections(park, tower, 1)).toBe(true)
    expect(park.cash).toBe(cash - 2 * p.TOWER_SECTIONS.tower!.cost + p.TOWER_SECTIONS.tower!.cost / 2)
    // A carousel has no sections.
    const carousel = p.placeRide(park, 'carousel', 10, 13, 0)
    if (typeof carousel === 'object') expect(p.setSections(park, carousel, 1)).toBe(false)
  })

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
