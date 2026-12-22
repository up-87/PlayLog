import { buy, DAWN, DAY, hourOf, signal, CARS, trainCars, NO_CONTROLS, playerCar, newCity, WEAPONS, objective, playerAt, starsOf, step, STARS, type City, type Controls } from '@/games/city/sim'
import { BLOCKS, PITCH, ROAD, nearestNode, blockIndex, collide, collideAt, deckLevel, decksAt, groundAt, RAIL, exits, hasRoad, HILL, makeWorld, node, onRoad, SIZE, TILES, WATER, DECK, CLEAR, HIGHWAY_HALF, HIGHWAY_LANES_AT } from '@/games/city/world'
import { Random } from '@/games/random'
import { lightAt, movingBoxes } from '@/games/city/draw'
import { Boxes } from '@/games/city/engine'

const run = (city: City, seconds: number, controls: Partial<Controls> = {}) => {
  for (let k = 0; k < seconds * 60; k++) step(city, { ...NO_CONTROLS, ...controls }, 1 / 60)
}
const nearestNodeOf = (world: ReturnType<typeof makeWorld>, at: { x: number; z: number }) => nearestNode(world, at.x, at.z)
const teleport = (city: City, x: number, z: number) => {
  city.player.x = x
  city.player.z = z
}

// Whole minutes of the city simulated: slow when the machine is busy with the other suites.
describe('Getaway City', { timeout: 30_000 }, () => {
  it('deals the same city from the same seed, with every place to go standing free', () => {
    const world = makeWorld('K7F3Q2')
    expect(JSON.stringify(world)).toBe(JSON.stringify(makeWorld('K7F3Q2')))
    expect(JSON.stringify(world)).not.toBe(JSON.stringify(makeWorld('K7F3Q3')))
    expect(world.blocks).toHaveLength(BLOCKS * BLOCKS)
    for (const spot of [...world.givers, ...world.garages, world.hospital, world.station, world.spray]) {
      expect(collide(world, spot.x, spot.z, 0.5).hit).toBe(false)
    }
    for (const block of world.blocks) {
      for (const b of block.buildings.filter(b => b.kind === 'house')) {
        expect(b.x0).toBeGreaterThanOrEqual(block.rect.x0)
        expect(b.x1).toBeLessThanOrEqual(block.rect.x1)
      }
    }
  })

  for (const seed of ['K7F3Q2', 'ABCDEF', 'ZZ99XY', 'M3NT4N']) {
    it(`lays out a whole valley for ${seed}: sealed edges, a mountain, docks, big parks, one road network`, () => {
      const world = makeWorld(seed)
      // Nothing gets off the map: its edge is sea or hills all round.
      for (let t = 0; t < TILES; t++) {
        for (const k of [t, (TILES - 1) * TILES + t, t * TILES, t * TILES + TILES - 1]) expect([WATER, HILL]).toContain(world.ground[k])
      }
      expect(Math.max(...world.height)).toBeGreaterThan(30)
      expect(world.ground.filter(g => g === WATER).length).toBeGreaterThan(TILES * 10)
      expect(world.blocks.filter(b => b.kind === 'docks').length).toBeGreaterThanOrEqual(1)
      expect(world.piers.length).toBeGreaterThanOrEqual(2)
      expect(world.parks.length).toBe(2)
      const city = world.blocks.filter(b => b.kind !== 'land').length
      expect(city).toBeGreaterThan(20)
      expect(city).toBeLessThan(BLOCKS * BLOCKS)
      // Every crossing with roads reaches every other.
      const nodes: [number, number][] = []
      for (let j = 0; j <= BLOCKS; j++) for (let i = 0; i <= BLOCKS; i++) if (exits(world, i, j).length) nodes.push([i, j])
      const seen = new Set([nodes[0]!.join()])
      const queue = [nodes[0]!]
      for (let n = 0; n < queue.length; n++) {
        const [i, j] = queue[n]!
        for (const [di, dj] of exits(world, i, j)) {
          expect(hasRoad(world, i + di, j + dj, -di, -dj)).toBe(true)
          if (!seen.has([i + di, j + dj].join())) { seen.add([i + di, j + dj].join()); queue.push([i + di, j + dj]) }
        }
      }
      expect(seen.size).toBe(nodes.length)
      // The roads are on dry land, clear of hills and sea.
      for (const [i, j] of nodes) expect(collide(world, node(i, j).x, node(i, j).z, 1).hit).toBe(false)
    })
  }

  it('pushes a body out of a wall and out of the sea', () => {
    const world = makeWorld('K7F3Q2')
    const house = world.blocks.flatMap(block => block.buildings).find(b => b.kind === 'house')!
    const push = collide(world, (house.x0 + house.x1) / 2, house.z0 + 0.2, 0.5)
    expect(push.hit).toBe(true)
    expect(collide(world, push.x, push.z, 0.49).hit).toBe(false)
    expect(collide(world, SIZE - 2, SIZE - 2, 1).hit).toBe(true)
  })

  it('takes a car from its driver, who runs off', () => {
    const city = newCity('K7F3Q2', 'medium')
    const car = city.cars.find(c => c.driver === 'civ') ?? city.cars[0]!
    car.driver = 'civ'
    car.vx = 0
    car.vz = 0
    teleport(city, car.x + 1, car.z)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(city.car).toBe(car.id)
    expect(car.driver).toBe('player')
    expect(city.people.some(p => p.role === 'civ' && p.flee > 0 && Math.hypot(p.x - car.x, p.z - car.z) < 5)).toBe(true)
    run(city, 1, { throttle: 1 })
    expect(Math.hypot(car.vx, car.vz)).toBeGreaterThan(5)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(city.car).toBe(-1)
  })

  it('gives stars for crimes, and takes them away again out of the police’s sight', () => {
    const city = newCity('K7F3Q2', 'easy')
    city.heat = STARS[2]
    expect(starsOf(city.heat)).toBe(3)
    // No police anywhere: nobody sees the player, so the stars fade one at a time.
    const hide = () => {
      city.cars = city.cars.filter(car => car.kind !== 'police')
      city.people = city.people.filter(p => p.role !== 'cop')
      city.copClock = 999
    }
    for (let k = 0; k < 60 * 25 && starsOf(city.heat); k++) {
      hide()
      step(city, NO_CONTROLS, 1 / 60)
    }
    expect(starsOf(city.heat)).toBe(0)
  })

  it('runs a courier job from taking it to the pay', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.offers[2] = 'courier'
    const giver = city.world.givers[2]
    teleport(city, giver.x, giver.z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.mission).toMatchObject({ kind: 'courier', giver: 2, stage: 0 })
    expect(objective(city).key).toBe('courierPick')
    const pay = city.mission!.reward
    const cash = city.cash
    teleport(city, city.mission!.target!.x, city.mission!.target!.z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.mission!.stage).toBe(1)
    expect(city.mission!.timer).toBeGreaterThan(10)
    teleport(city, city.mission!.target!.x, city.mission!.target!.z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.mission).toBeNull()
    expect(city.done).toBe(1)
    expect(city.cash).toBeGreaterThanOrEqual(cash + pay)
    expect(city.events.some(event => event.kind === 'done')).toBe(true)
  })

  it('makes the rival gang hostile when one gang is worked for', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.offers[0] = 'courier'
    teleport(city, city.world.givers[0].x, city.world.givers[0].z)
    step(city, NO_CONTROLS, 1 / 60)
    for (let stage = 0; stage < 2; stage++) {
      teleport(city, city.mission!.target!.x, city.mission!.target!.z)
      step(city, NO_CONTROLS, 1 / 60)
    }
    expect(city.respect).toEqual([1, -1])
  })

  it('arrests a wanted player a cop gets hold of, and lets them go at the station a life poorer', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.heat = STARS[0]
    const lives = city.lives
    // A cop right beside the player.
    city.people.push({ ...city.player, id: 9999, role: 'cop', gone: false, x: city.player.x + 0.5, hp: 45, shirt: '#1f3c88' })
    run(city, 1.5)
    expect(city.out?.kind).toBe('arrested')
    run(city, 3)
    expect(city.out).toBeNull()
    expect(city.lives).toBe(lives - 1)
    expect(starsOf(city.heat)).toBe(0)
    expect(Math.hypot(playerAt(city).x - city.world.station.x, playerAt(city).z - city.world.station.z)).toBeLessThan(6)
  })

  it('takes every gun off a player who is arrested or knocked out', () => {
    for (const kind of ['arrested', 'ko'] as const) {
      const city = newCity('K7F3Q2', 'medium')
      city.ammo = { pistol: 20, smg: 50, shotgun: 8 }
      city.weapon = 'smg'
      if (kind === 'arrested') {
        city.heat = STARS[0]
        city.people.push({ ...city.player, id: 9999, role: 'cop', gone: false, x: city.player.x + 0.5, hp: 45, shirt: '#1f3c88' })
      } else city.player.hp = 0
      run(city, 5)
      expect(city.out).toBeNull()
      expect(city.ammo).toEqual({ pistol: 0, smg: 0, shotgun: 0 })
      expect(city.weapon).toBe('fists')
    }
  })

  it('has the police look where they last saw the player, not where the player is', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    city.heat = STARS[1]
    city.cars = []
    city.people = []
    // Seen last at one crossing; now somewhere else, out of sight.
    // A crossing with a straight road two blocks long into it from the west.
    let at = nearestNodeOf(world, world.hospital)
    for (let j = 1; j < BLOCKS; j++) for (let i = 2; i <= BLOCKS; i++) if (hasRoad(world, i - 2, j, 1, 0) && hasRoad(world, i - 1, j, 1, 0) && Math.abs(i - 5) + Math.abs(j - 5) < Math.abs(at[0] - 5) + Math.abs(at[1] - 5)) at = [i, j]
    const seen = node(...at)
    city.lastSeen = { ...seen }
    city.unseen = 2
    const hiding = { x: seen.x + PITCH * 3, z: seen.z }
    teleport(city, hiding.x, hiding.z)
    const lane = { x: seen.x - PITCH * 2, z: seen.z + 3 }
    city.cars.push({ id: 777, kind: 'police', color: '#fff', x: lane.x, z: lane.z, a: 0, vx: 0, vz: 0, hp: 360, driver: 'cop', chase: true, burning: -1, wreck: false, mission: true, stuck: 0, pace: 12, lv: 0 })
    const cop = city.cars[0]!
    let closest = Infinity
    for (let k = 0; k < 60 * 12; k++) {
      step(city, NO_CONTROLS, 1 / 60)
      city.copClock = 99
      closest = Math.min(closest, Math.hypot(cop.x - seen.x, cop.z - seen.z))
      // Never straight for the player while it cannot see them.
      if (cop.aim) expect(Math.hypot(cop.x - hiding.x, cop.z - hiding.z)).toBeLessThan(56)
    }
    expect(closest).toBeLessThan(20)
  })

  it('brings out roadblocks, the helicopter and the army as the stars go up', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    // Driving east along a long straight road.
    let start: [number, number] | undefined
    for (let j = 1; j < BLOCKS && !start; j++) for (let i = 0; i < BLOCKS - 3 && !start; i++) {
      if ([0, 1, 2].every(k => hasRoad(world, i + k, j, 1, 0))) start = [i, j]
    }
    const from = node(...start!)
    teleport(city, from.x + 2, from.z + 3)
    city.cars = []
    run(city, 0.1, { enter: false })
    city.cars.push({ id: 888, kind: 'sports', color: '#fff', x: from.x + 2, z: from.z + 3, a: 0, vx: 20, vz: 0, hp: 9999, driver: 'player', chase: false, burning: -1, wreck: false, mission: false, stuck: 0, pace: 12, lv: 0 })
    city.car = 888
    city.heat = STARS[2]
    city.blockClock = 0
    step(city, { ...NO_CONTROLS, throttle: 1 }, 1 / 60)
    expect(city.cars.filter(c => c.kind === 'barrier').length).toBe(2)
    expect(city.cars.filter(c => c.kind === 'police' && c.driver === 'none').length).toBe(2)
    expect(city.cars.some(c => c.kind === 'heli')).toBe(false)
    expect(city.events.some(e => e.kind === 'quip' && e.key === 'roadblock')).toBe(true)
    city.heat = STARS[4]
    step(city, NO_CONTROLS, 1 / 60)
    const heli = city.cars.find(c => c.kind === 'heli')!
    expect(heli).toBeDefined()
    expect(city.cars.some(c => c.kind === 'tank' && c.driver === 'cop')).toBe(true)
    // The helicopter comes over and keeps the player in sight, and can be shot down.
    city.cars = city.cars.filter(c => c.kind === 'heli' || c.id === 888)
    city.people = []
    run(city, 10)
    expect(Math.hypot(heli.x - playerAt(city).x, heli.z - playerAt(city).z)).toBeLessThan(30)
    expect(city.unseen).toBe(0)
    city.heat = STARS[4]
    heli.hp = 1
    city.bullets.push({ x: heli.x - 3, z: heli.z, dx: 1, dz: 0, life: 0.5, from: 'player', dmg: 25 })
    run(city, 4)
    expect(heli.wreck).toBe(true)
    expect(heli.alt).toBe(0)
  })

  it('calls the fire engine out to fires, and pays for each one hosed out', () => {
    const city = newCity('K7F3Q2', 'medium')
    const engine = city.world.vehicles.find(v => v.kind === 'fire')!
    teleport(city, engine.x + 3, engine.z)
    run(city, 0.2)
    city.player.x = engine.x
    city.player.z = engine.z + 2
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(playerCar(city)?.kind).toBe('fire')
    expect(objective(city).key).toBe('fireWait')
    run(city, 6)
    const blaze = city.blaze!
    expect(blaze).toBeTruthy()
    expect(objective(city).key).toBe('fireGo')
    expect(city.events.some(e => e.kind === 'quip' && e.key === 'fireCall')).toBe(true)
    // Up to the burning building, facing it, hose on.
    const car = playerCar(city)!
    const b = blaze.building
    // A side of it with nothing between the hose and the wall.
    const cx = (b.x0 + b.x1) / 2
    const cz = (b.z0 + b.z1) / 2
    const spots = [{ x: cx, z: b.z1 + 9, a: -Math.PI / 2 }, { x: cx, z: b.z0 - 9, a: Math.PI / 2 }, { x: b.x1 + 9, z: cz, a: Math.PI }, { x: b.x0 - 9, z: cz, a: 0 }]
    const spot = spots.find(p => {
      if (collide(city.world, p.x, p.z, 1.4).hit) return false
      for (let d = 3; d < 8; d += 0.5) if (collide(city.world, p.x + Math.cos(p.a) * d, p.z + Math.sin(p.a) * d, 0.05).hit) return false
      return true
    })!
    expect(spot).toBeDefined()
    Object.assign(car, { x: spot.x, z: spot.z, a: spot.a, vx: 0, vz: 0 })
    // Nobody about to be hosed down with it, and no police to see that.
    city.cars = city.cars.filter(c => c === car || (Math.hypot(c.x - car.x, c.z - car.z) > 60 && c.kind !== 'police'))
    city.people = city.people.filter(p => Math.hypot(p.x - car.x, p.z - car.z) > 40)
    city.heat = STARS[0]
    const cash = city.cash
    for (let k = 0; k < 60 * 20 && city.blaze === blaze; k++) {
      step(city, { ...NO_CONTROLS, fire: true }, 1 / 60)
    }
    expect(city.blaze === null || city.blaze !== blaze).toBe(true)
    expect(city.fireChain).toBe(1)
    expect(city.cash).toBeGreaterThan(cash)
    expect(starsOf(city.heat)).toBe(0)
  })

  it('is won when the last job the level asks for is done', () => {
    const city = newCity('K7F3Q2', 'easy')
    city.done = city.rules.goal - 1
    city.offers[1] = 'heat'
    teleport(city, city.world.givers[1].x, city.world.givers[1].z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.mission?.kind).toBe('heat')
    expect(starsOf(city.heat)).toBe(3)
    city.heat = 0
    run(city, 3)
    expect(city.over).toBe('WON')
  })

  it('is lost when the last life goes', () => {
    const city = newCity('K7F3Q2', 'hard')
    city.lives = 1
    city.player.hp = 0
    run(city, 3)
    expect(city.over).toBe('LOST')
  })

  it('walks like a tank: turns on the spot to any angle, forward and back along where it faces', () => {
    const city = newCity('K7F3Q2', 'medium')
    const p = city.player
    p.a = 0
    // A little turn: no 45° steps, just as far as the key was held.
    for (let k = 0; k < 7; k++) step(city, { ...NO_CONTROLS, steer: 1 }, 1 / 60)
    expect(p.a).toBeGreaterThan(0.3)
    expect(p.a).toBeLessThan(0.6)
    const angle = p.a
    city.people = []
    city.cars = []
    const from = { x: p.x, z: p.z }
    step(city, { ...NO_CONTROLS, throttle: 1 }, 1 / 60)
    const moved = Math.hypot(p.x - from.x, p.z - from.z)
    if (moved > 0) expect(Math.atan2(p.z - from.z, p.x - from.x)).toBeCloseTo(angle, 3)
    const back = { x: p.x, z: p.z }
    step(city, { ...NO_CONTROLS, throttle: -1 }, 1 / 60)
    if (Math.hypot(p.x - back.x, p.z - back.z) > 0) expect(Math.atan2(back.z - p.z, back.x - p.x)).toBeCloseTo(angle, 3)
    expect(p.a).toBe(angle)
  })

  it('sprints faster while there is breath, and jumps over a car going by', () => {
    const city = newCity('K7F3Q2', 'medium')
    const p = city.player
    city.cars = []
    city.people = []
    step(city, { ...NO_CONTROLS, throttle: 1 }, 1 / 60)
    const walk = Math.hypot(p.vx, p.vz)
    step(city, { ...NO_CONTROLS, throttle: 1, sprint: true }, 1 / 60)
    expect(Math.hypot(p.vx, p.vz)).toBeGreaterThan(walk * 1.5)
    run(city, 5, { throttle: 1, sprint: true })
    expect(city.breath).toBeLessThan(1)
    city.breath = 0
    step(city, { ...NO_CONTROLS, throttle: 1, sprint: true }, 1 / 60)
    expect(Math.hypot(p.vx, p.vz)).toBeCloseTo(walk, 5)
    run(city, 2)
    expect(city.breath).toBeGreaterThan(30)
    // Up and down again, landing within a second.
    step(city, { ...NO_CONTROLS, jump: true }, 1 / 60)
    run(city, 0.25)
    expect(p.y).toBeGreaterThan(0.6)
    const hp = p.hp
    // A car through where the player is, in mid-air: it goes under.
    const lane = { x: p.x - 3, z: p.z }
    const passing: City['cars'][number] = { id: 999, kind: 'sedan', color: '#ffffff', x: lane.x, z: lane.z, a: 0, vx: 20, vz: 0, hp: 270, driver: 'none', chase: false, burning: -1, wreck: false, mission: false, stuck: 0, pace: 10, lv: 0 }
    city.cars.push(passing)
    step(city, NO_CONTROLS, 1 / 60)
    passing.x = p.x
    step(city, NO_CONTROLS, 1 / 60)
    expect(p.hp).toBe(hp)
    run(city, 1)
    expect(p.y).toBe(0)
  })

  it('takes a few knocks before a car burns', () => {
    const city = newCity('K7F3Q2', 'medium')
    const car = city.cars[0]!
    const full = car.hp
    // Three hard hits at 15 m/s (about 54 km/h) into each other leave it hurt but going.
    for (let k = 0; k < 3; k++) {
      const other = { ...car, id: 1000 + k, x: car.x + 4.6, vx: -15, vz: 0, driver: 'none' as const }
      car.vx = 0
      car.vz = 0
      car.a = 0
      city.cars = [car, other]
      step(city, NO_CONTROLS, 1 / 60)
    }
    expect(car.hp).toBeLessThan(full)
    expect(car.hp).toBeGreaterThan(full * 0.5)
    expect(car.burning).toBeLessThan(0)
  })

  it('starts with fists: a punch hurts who stands right in front, and no shot is fired', () => {
    const city = newCity('K7F3Q2', 'medium')
    expect(city.weapon).toBe('fists')
    expect(city.ammo).toEqual({ pistol: 0, smg: 0, shotgun: 0 })
    const p = city.player
    city.cars = []
    city.people = []
    p.a = 0
    p.cool = 0
    city.people.push({ ...p, id: 9998, role: 'civ', x: p.x + 1.2, z: p.z, hp: 20, gone: false })
    step(city, { ...NO_CONTROLS, fire: true }, 1 / 60)
    expect(city.bullets).toHaveLength(0)
    expect(city.people[0]!.hp).toBe(20 - WEAPONS.fists.dmg)
    // Nothing to switch to yet.
    step(city, { ...NO_CONTROLS, swap: true }, 1 / 60)
    expect(city.weapon).toBe('fists')
  })

  it('gets a pistol with the first job, and an SMG for a street war', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.offers[0] = 'hit'
    teleport(city, city.world.givers[0].x, city.world.givers[0].z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.ammo.pistol).toBe(WEAPONS.pistol.ammo)
    expect(city.ammo.smg).toBeGreaterThan(0)
    expect(city.weapon).toBe('pistol')
    expect(city.events.filter(e => e.kind === 'weapon').map(e => e.kind === 'weapon' && e.from)).toEqual([0, 0])
    step(city, { ...NO_CONTROLS, swap: true }, 1 / 60)
    expect(city.weapon).toBe('smg')
    step(city, { ...NO_CONTROLS, swap: true }, 1 / 60)
    expect(city.weapon).toBe('fists')
  })

  it('picks up a gun lying about, which is back a while later; empty, it goes back to fists', () => {
    const city = newCity('K7F3Q2', 'medium')
    expect(city.world.stashes.length).toBeGreaterThanOrEqual(5)
    const stash = city.world.stashes[0]!
    teleport(city, stash.x, stash.z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.ammo[stash.weapon]).toBe(WEAPONS[stash.weapon].ammo)
    expect(city.weapon).toBe(stash.weapon)
    expect(city.stashes[0]).toBeGreaterThan(80)
    // Shoot it empty.
    city.ammo[stash.weapon] = 1
    city.player.cool = 0
    step(city, { ...NO_CONTROLS, fire: true }, 1 / 60)
    expect(city.ammo[stash.weapon]).toBe(0)
    expect(city.weapon).toBe('fists')
    teleport(city, stash.x + 200, stash.z)
    run(city, 91)
    expect(city.stashes[0]).toBe(0)
  })

  it('sells guns in the gun shop to who has the cash', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.cash = 100
    expect(buy(city, 'pistol')).toBe(false)
    teleport(city, city.world.gunshop.x, city.world.gunshop.z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.shop).toBe(true)
    expect(buy(city, 'pistol')).toBe(false)
    city.cash = 1000
    expect(buy(city, 'smg')).toBe(true)
    expect(city.cash).toBe(1000 - WEAPONS.smg.price)
    expect(city.ammo.smg).toBe(WEAPONS.smg.ammo)
    expect(city.weapon).toBe('smg')
  })

  it('keeps a fire engine, tanks, a plane and boats where they can move', () => {
    for (const seed of ['K7F3Q2', 'M3NT4N', 'B4NKJ0']) {
      const world = makeWorld(seed)
      expect(collide(world, world.bank.x, world.bank.z, 0.5).hit).toBe(false)
      for (const kind of ['fire', 'tank', 'plane', 'boat'] as const) expect(world.vehicles.some(v => v.kind === kind)).toBe(true)
      for (const v of world.vehicles) expect(collide(world, v.x, v.z, CARS[v.kind].width / 2, v.kind === 'boat').hit).toBe(false)
      expect(world.anchorage).toBeDefined()
    }
  })

  const into = (city: City, kind: 'fire' | 'tank' | 'plane' | 'boat') => {
    const k = city.world.vehicles.findIndex(v => v.kind === kind)
    const spot = city.world.vehicles[k]!
    teleport(city, spot.x, spot.z + (kind === 'boat' ? 0 : 4.2))
    step(city, NO_CONTROLS, 1 / 60)
    const vehicle = city.cars.find(car => car.spot === k)!
    if (kind === 'boat') {
      // From the pier next to it.
      const pier = city.world.piers.reduce((a, b) => (Math.abs((a.z0 + a.z1) / 2 - spot.z) < Math.abs((b.z0 + b.z1) / 2 - spot.z) ? a : b))
      teleport(city, spot.x, spot.z > pier.z1 ? pier.z1 - 0.6 : pier.z0 + 0.6)
    }
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(playerCar(city)?.id).toBe(vehicle.id)
    return vehicle
  }

  it('stealing a tank brings the army; its shell blows up what it hits', () => {
    const city = newCity('K7F3Q2', 'medium')
    const tank = into(city, 'tank')
    expect(starsOf(city.heat)).toBeGreaterThanOrEqual(3)
    city.people = city.people.filter(p => p.role !== 'cop')
    const target = { ...city.player, id: 9997, role: 'civ' as const, x: tank.x + Math.cos(tank.a) * 14, z: tank.z + Math.sin(tank.a) * 14, hp: 20, y: 0, vy: 0 }
    city.people.push(target)
    tank.cool = 0
    step(city, { ...NO_CONTROLS, fire: true }, 1 / 60)
    expect(city.bullets.some(b => b.kind === 'shell')).toBe(true)
    run(city, 0.5)
    expect(target.down).toBeGreaterThanOrEqual(0)
  })

  it('flies a plane off its runway, and jumps out on a parachute', () => {
    const city = newCity('K7F3Q2', 'medium')
    const plane = into(city, 'plane')
    run(city, 6, { throttle: 1 })
    expect(plane.alt).toBeGreaterThan(10)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(city.car).toBe(-1)
    expect(city.chute).toBe(true)
    expect(city.player.y).toBeGreaterThan(5)
    run(city, 12)
    expect(city.player.y).toBe(0)
    expect(city.chute).toBe(false)
    expect(plane.alt).toBe(0)
  })

  it('cannot get off a boat out at sea: no swimming', () => {
    const city = newCity('K7F3Q2', 'medium')
    const boat = into(city, 'boat')
    boat.x = city.world.anchorage!.x
    boat.z = city.world.anchorage!.z + 14
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(playerCar(city)?.id).toBe(boat.id)
    expect(city.events.some(e => e.kind === 'quip' && e.key === 'swim')).toBe(true)
  })

  const clearCops = (city: City) => {
    city.people = city.people.filter(p => p.role !== 'cop')
    city.cars = city.cars.filter(car => car.kind !== 'police')
  }

  it('runs a bank job in its parts: getaway car, gun, vault, car, hideout', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.offers[2] = 'heist'
    const giver = city.world.givers[2]
    teleport(city, giver.x, giver.z)
    step(city, NO_CONTROLS, 1 / 60)
    const mission = city.mission!
    expect(mission.kind).toBe('heist')
    expect(city.events.some(e => e.kind === 'quip' && e.key === 'brief_heist' && e.who === 2)).toBe(true)
    // Drive a car to the spot and get out.
    const spot = mission.points[0]!
    run(city, 0.2)
    const car = city.cars.find(c => c.spot === undefined && !c.wreck && c.kind !== 'police')!
    Object.assign(car, { x: spot.x, z: spot.z, vx: 0, vz: 0, driver: 'none' })
    teleport(city, spot.x, spot.z + 2.5)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(city.car).toBe(car.id)
    step(city, NO_CONTROLS, 1 / 60)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    step(city, NO_CONTROLS, 1 / 60)
    expect(mission.car).toBe(car.id)
    // Armed already (the Fixer's pistol), so on to the bank.
    expect(mission.stage).toBe(2)
    teleport(city, city.world.bank.x, city.world.bank.z)
    step(city, NO_CONTROLS, 1 / 60)
    expect(mission.stage).toBe(3)
    expect(starsOf(city.heat)).toBeGreaterThanOrEqual(3)
    for (let k = 0; k < 8 * 60; k++) {
      clearCops(city)
      teleport(city, city.world.bank.x, city.world.bank.z)
      city.player.hp = 100
      step(city, NO_CONTROLS, 1 / 60)
    }
    expect(mission.stage).toBe(4)
    const getaway = city.cars.find(c => c.id === mission.car)!
    teleport(city, getaway.x, getaway.z + 2.5)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    step(city, NO_CONTROLS, 1 / 60)
    expect(mission.stage).toBe(5)
    expect(objective(city).key).toBe('heistLose')
    city.heat = 0
    const hideout = city.world.garages[2]
    Object.assign(getaway, { x: hideout.x, z: hideout.z, vx: 0, vz: 0 })
    const cash = city.cash
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.mission).toBeNull()
    expect(city.cash).toBe(cash + mission.reward)
  })

  it('runs a kidnapping: the one in white into the car, the hideout, the ransom', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.offers[0] = 'kidnap'
    teleport(city, city.world.givers[0].x, city.world.givers[0].z)
    step(city, NO_CONTROLS, 1 / 60)
    const mission = city.mission!
    const mark = city.people.find(p => p.mission)!
    expect(mark.shirt).toBe('#f4f4f4')
    const car = city.cars[0]!
    Object.assign(car, { x: mark.x + 3, z: mark.z, vx: 0, vz: 0, driver: 'none' })
    teleport(city, car.x, car.z + 2.5)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    Object.assign(car, { x: mark.x + 3, z: mark.z })
    step(city, NO_CONTROLS, 1 / 60)
    expect(mission.stage).toBe(1)
    const hideout = city.world.garages[0]
    Object.assign(car, { x: hideout.x, z: hideout.z, vx: 0, vz: 0 })
    step(city, NO_CONTROLS, 1 / 60)
    expect(mission.stage).toBe(2)
    for (let k = 0; k < 13 * 60; k++) {
      clearCops(city)
      step(city, NO_CONTROLS, 1 / 60)
    }
    expect(mission.stage).toBe(3)
    expect(city.events.some(e => e.kind === 'quip' && e.key === 'markTalk')).toBe(true)
    Object.assign(car, { x: mission.target!.x, z: mission.target!.z })
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.mission).toBeNull()
    expect(city.done).toBe(1)
  })

  it('raids the ship at anchor by boat', () => {
    const city = newCity('K7F3Q2', 'medium')
    city.offers[1] = 'ship'
    teleport(city, city.world.givers[1].x, city.world.givers[1].z)
    step(city, NO_CONTROLS, 1 / 60)
    const mission = city.mission!
    expect(mission.kind).toBe('ship')
    const boat = into(city, 'boat')
    step(city, NO_CONTROLS, 1 / 60)
    expect(mission.stage).toBe(1)
    const ship = city.world.anchorage!
    Object.assign(boat, { x: ship.x, z: ship.z + 12, vx: 0, vz: 0 })
    step(city, NO_CONTROLS, 1 / 60)
    expect(mission.stage).toBe(2)
    run(city, 6.5)
    expect(mission.stage).toBe(3)
    Object.assign(boat, { x: mission.target!.x, z: mission.target!.z, vx: 0, vz: 0 })
    step(city, NO_CONTROLS, 1 / 60)
    expect(city.mission).toBeNull()
    expect(city.done).toBe(1)
  })

  /** How far (x or z) is from the middle of the nearest street running across it. */
  const streetGap = (v: number) => {
    const m = (((v - ROAD / 2) % PITCH) + PITCH) % PITCH
    return Math.min(m, PITCH - m)
  }

  it('runs a highway round downtown on pillars over the middles of the blocks, crossing streets but never along one', () => {
    for (const seed of ['K7F3Q2', 'M3NT4N', 'B4NKJ0', 'ABCDEF']) {
      const world = makeWorld(seed)
      expect(world.highways.length).toBe(1)
      const way = world.highways[0]!
      // A ring, with no end to drive off or be put somewhere else from.
      expect(way.loop).toBe(true)
      expect(way.line.length).toBeGreaterThan(300)
      expect(way.line[0]).toEqual(way.line[way.line.length - 1])
      for (let k = 1; k < way.line.length; k++) expect(Math.hypot(way.line[k]!.x - way.line[k - 1]!.x, way.line[k]!.z - way.line[k - 1]!.z)).toBeLessThan(4)
      expect(way.y.every(y => y === DECK)).toBe(true)
      way.line.forEach((p, k) => {
        // Its last point is its first: the next after it is its second.
        const q = way.line[k + 1] ?? way.line[1]!
        const alongX = Math.abs(q.x - p.x) > Math.abs(q.z - p.z)
        // Running along x it is well clear of any street running along x: such streets only cross under it.
        expect(alongX ? streetGap(p.z) : streetGap(p.x)).toBeGreaterThan(ROAD / 2 + HIGHWAY_HALF)
      })
      // Nothing stands in its way, and its pillars keep off the roads.
      for (const block of world.blocks) {
        for (const b of block.buildings) {
          if (b.kind === 'pond') continue
          for (const [x, z] of [[(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2], [b.x0, b.z0], [b.x1, b.z1], [b.x0, b.z1], [b.x1, b.z0]] as const) expect(decksAt(world, x, z).length).toBe(0)
        }
      }
      expect(world.pillars.length).toBeGreaterThan(40)
      for (const p of world.pillars) expect(onRoad(p.x, p.z)).toBe(false)
      for (const p of world.rail) expect([RAIL, 4, 6]).toContain(groundAt(world, p.x, p.z))
      for (const p of world.rail) for (const deck of decksAt(world, p.x, p.z, 1)) expect(deck.y).toBeGreaterThanOrEqual(CLEAR)
      expect(world.paths.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('has junctions with lanes to slow down and speed up in, ramps down to the streets crossing under, the city still all joined', () => {
    for (const seed of ['K7F3Q2', 'M3NT4N', 'B4NKJ0', 'ABCDEF']) {
      const world = makeWorld(seed)
      expect(world.links.length).toBeGreaterThanOrEqual(8)
      expect(world.links.filter(l => l.exit).length).toBe(world.links.filter(l => !l.exit).length)
      const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
      const way = world.highways[0]!
      for (const link of world.links) {
        expect(exits(world, ...link.node).length).toBeGreaterThanOrEqual(2)
        const path = link.exit ? link.path : [...link.path].reverse()
        const top = path[0]!
        // From the highway's slow lane, its own way along...
        expect(dist(top, way.line[link.at]!)).toBeLessThan(HIGHWAY_LANES_AT[1] + 1.5)
        expect(deckLevel(world, top.x, top.z, DECK)).toBeCloseTo(DECK)
        // ...a good stretch up at the highway's height to slow down in (or speed up in), then smoothly down to the street by the crossing.
        let lv = DECK
        let level = 0
        let flat = true
        for (let k = 1; k < path.length; k++) {
          const now = deckLevel(world, path[k]!.x, path[k]!.z, lv)
          expect(Math.abs(now - lv)).toBeLessThan(0.75)
          if (now < DECK - 0.2) flat = false
          if (flat) level += dist(path[k]!, path[k - 1]!)
          lv = now
          expect(dist(path[k]!, path[k - 1]!)).toBeLessThan(7)
        }
        expect(level).toBeGreaterThan(55)
        expect(lv).toBe(0)
        expect(dist(path[path.length - 1]!, node(...link.node))).toBeLessThan(12)
      }
      // Every crossing with roads reached from every other.
      const nodes: [number, number][] = []
      for (let j = 0; j <= BLOCKS; j++) for (let i = 0; i <= BLOCKS; i++) if (exits(world, i, j).length) nodes.push([i, j])
      const seen = new Set([nodes[0]!.join()])
      const queue = [nodes[0]!]
      while (queue.length) {
        const [i, j] = queue.pop()!
        for (const [di, dj] of exits(world, i, j)) if (!seen.has(`${i + di},${j + dj}`)) { seen.add(`${i + di},${j + dj}`); queue.push([i + di, j + dj]) }
      }
      expect(seen.size).toBe(nodes.length)
      if (!world.railLoop) {
        const total = world.railAt[world.railAt.length - 1]!
        expect(world.stations.some(s => s.s < 50)).toBe(true)
        expect(world.stations.some(s => s.s > total - 50)).toBe(true)
      } else expect(world.stations.length).toBeGreaterThanOrEqual(2)
    }
  })

  /** Drives the player's car along [path] at about [speed], for [seconds] or until [done]. */
  const follow = (city: City, car: City['cars'][number], path: { x: number; z: number }[], speed: number, seconds: number, side = 0, done = () => false) => {
    let k = 0
    for (let t = 0; t < 60 * seconds && !done(); t++) {
      while (Math.hypot(path[k % path.length]!.x - car.x, path[k % path.length]!.z - car.z) < 9 && k < path.length * 3) k++
      const p = path[k % path.length]!
      const q = path[(k + 1) % path.length]!
      const a = Math.atan2(q.z - p.z, q.x - p.x)
      const tx = p.x - Math.sin(a) * side
      const tz = p.z + Math.cos(a) * side
      const off = Math.atan2(Math.sin(Math.atan2(tz - car.z, tx - car.x) - car.a), Math.cos(Math.atan2(tz - car.z, tx - car.x) - car.a))
      step(city, { ...NO_CONTROLS, throttle: Math.hypot(car.vx, car.vz) < speed ? 1 : 0, steer: Math.max(-1, Math.min(1, off * 3)) }, 1 / 60)
    }
  }

  it('lets a car drive up a ramp onto the deck, keeps it there by its barriers, and the street goes on underneath', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    const link = world.links.find(l => !l.exit)!
    const car = city.cars.find(c => c.driver === 'civ' && c.kind === 'sedan')!
    city.cars = city.cars.filter(c => c === car)
    const p0 = link.path[0]!
    const p1 = link.path[3]!
    Object.assign(car, { x: p0.x, z: p0.z, a: Math.atan2(p1.z - p0.z, p1.x - p0.x), vx: 0, vz: 0, driver: 'none', route: undefined, track: undefined, lv: 0 })
    teleport(city, car.x + 1, car.z)
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(playerCar(city)).toBe(car)
    follow(city, car, link.path, 12, 30, 0, () => Math.hypot(link.path[link.path.length - 1]!.x - car.x, link.path[link.path.length - 1]!.z - car.z) < 10)
    expect(car.lv).toBeCloseTo(DECK)
    // Into the barrier at the edge, then the one in the middle: still up there.
    run(city, 3, { throttle: 1, steer: 1 })
    expect(car.lv).toBeCloseTo(DECK)
    run(city, 3, { throttle: 1, steer: -1 })
    expect(car.lv).toBeCloseTo(DECK)
    expect(decksAt(world, car.x, car.z).some(d => Math.abs(d.y - DECK) < 0.1)).toBe(true)
    // On the ground below, where it crosses a street, the street goes on under the deck.
    const line = world.highways[0]!.line
    const k = line.findIndex((p, m) => m > 0 && Math.abs(line[m - 1]!.z - p.z) < 0.01 && streetGap(p.x) < 1.6)
    const under = line[k]!
    expect(collideAt(world, under.x + 3, under.z, 1.2, 0).hit).toBe(false)
    expect(collideAt(world, under.x - 3, under.z + 4, 1.2, 0).hit).toBe(false)
    expect(deckLevel(world, under.x, under.z, 0)).toBe(0)
  })

  it('takes a driver round and round the ring, up on its deck all the way and back where they began', () => {
    const city = newCity('K7F3Q2', 'medium')
    const way = city.world.highways[0]!
    const line = way.line
    const car = city.cars.find(c => c.driver === 'civ' && c.kind === 'sedan')!
    city.cars = city.cars.filter(c => c === car)
    const p = line[10]!
    const q = line[11]!
    const a = Math.atan2(q.z - p.z, q.x - p.x)
    Object.assign(car, { x: p.x - Math.sin(a) * 2, z: p.z + Math.cos(a) * 2, a, vx: 0, vz: 0, driver: 'none', route: undefined, track: undefined, lv: DECK })
    teleport(city, car.x, car.z)
    city.player.lv = DECK
    step(city, { ...NO_CONTROLS, enter: true }, 1 / 60)
    expect(playerCar(city)).toBe(car)
    let far = 0
    let lowest = DECK
    let back = false
    let t = 0
    const path = [...line.slice(11), ...line.slice(1, 11)]
    follow(city, car, path, 20, 120, 2, () => {
      t++
      far = Math.max(far, Math.hypot(car.x - p.x, car.z - p.z))
      lowest = Math.min(lowest, car.lv)
      back = far > 250 && Math.hypot(car.x - p.x, car.z - p.z) < 15
      return back
    })
    expect(back).toBe(true)
    expect(lowest).toBeCloseTo(DECK)
    // Going the same way it set out.
    expect(Math.cos(car.a - a)).toBeGreaterThan(0.8)
    expect(t).toBeGreaterThan(60 * 30)
  })

  it('has suburbs of houses with gardens round the edge, and a run-down quarter in a gang\'s turf', () => {
    let suburbs = 0
    let shady = 0
    for (const seed of ['K7F3Q2', 'M3NT4N', 'B4NKJ0', 'ABCDEF']) {
      const world = makeWorld(seed)
      for (const block of world.blocks) {
        // (Where the highway passes through, it took some of the houses and the hedge.)
        const r = block.rect
        const underWay = [0.25, 0.5, 0.75].some(u => [0.25, 0.5, 0.75].some(v => decksAt(world, r.x0 + (r.x1 - r.x0) * u, r.z0 + (r.z1 - r.z0) * v, 6).length > 0))
        if (block.district === 'suburb') {
          suburbs++
          if (!underWay) expect(block.buildings.filter(b => b.kind === 'house').length).toBeGreaterThanOrEqual(4)
          if (!underWay) expect(block.buildings.some(b => b.kind === 'hedge')).toBe(true)
          expect(block.buildings.every(b => b.kind !== 'house' || b.h < 6)).toBe(true)
        }
        if (block.district === 'shady') {
          shady++
          expect(block.turf).not.toBe(2)
        }
      }
      expect(world.blocks.filter(b => b.district === 'shady').length).toBeGreaterThanOrEqual(2)
    }
    expect(suburbs).toBeGreaterThanOrEqual(10)
    expect(shady).toBeGreaterThanOrEqual(8)
  })

  it('drives traffic along the highways, off them down into the streets and up onto them again', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
    const p = world.links[0]!.path[0]!
    teleport(city, p.x, p.z)
    let off = 0
    let on = 0
    const seen = new Map<number, number>()
    for (let t = 0; t < 60 * 90; t++) {
      step(city, NO_CONTROLS, 1 / 60)
      for (const car of city.cars) {
        const was = seen.get(car.id)
        const now = car.track ? (car.track.link < 0 ? 1 : 2) : car.route ? 0 : -1
        if (was === 2 && now === 0) off++
        if (was === 2 && now === 1) on++
        seen.set(car.id, now)
        // On its way, it keeps to it, at its height.
        if (car.track && t % 30 === 0) {
          const line = car.track.link < 0 ? world.highways[car.track.road]!.line : world.links[car.track.link]!.path
          expect(Math.min(...line.map(q => dist(q, car)))).toBeLessThan(12)
          if (car.track.link < 0) expect(Math.abs(car.lv - world.highways[car.track.road]!.y[car.track.at]!)).toBeLessThan(1.2)
        }
      }
      if (t % 600 === 0) teleport(city, world.links[(t / 600) % world.links.length]!.path[0]!.x, world.links[(t / 600) % world.links.length]!.path[0]!.z)
    }
    expect(off).toBeGreaterThan(0)
    expect(on).toBeGreaterThan(0)
  })

  it('stops the train at its stations, and it throws aside whoever stands on the line', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    teleport(city, world.hospital.x, world.hospital.z)
    const stood = new Set<number>()
    for (let t = 0; t < 60 * 240; t++) {
      step(city, NO_CONTROLS, 1 / 60)
      if (city.train.v === 0 && city.train.wait > 1) {
        const k = world.stations.findIndex(s => Math.abs(s.s - city.train.s) < 1)
        if (k >= 0) stood.add(k)
      }
    }
    expect(stood.size).toBe(world.stations.length)
    // On the line ahead of the train, going full speed.
    while (city.train.v < 15) step(city, NO_CONTROLS, 1 / 60)
    const engine = trainCars(world, city.train)[0]!
    const ahead = { x: engine.x + Math.cos(engine.a) * 12, z: engine.z + Math.sin(engine.a) * 12 }
    city.people = []
    teleport(city, ahead.x, ahead.z)
    run(city, 2)
    expect(city.out?.kind).toBe('ko')
    expect(city.events.some(e => e.kind === 'quip' && e.key === 'train')).toBe(true)
  })

  it('runs traffic lights at the bigger crossings: never green both ways, and cars wait at red', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    let lit = 0
    for (let j = 0; j <= BLOCKS; j++) for (let i = 0; i <= BLOCKS; i++) {
      if (exits(world, i, j).length < 3) { expect(signal(world, 0, i, j, true)).toBe(-1); continue }
      lit++
      for (let t = 0; t < 40; t += 0.5) expect(signal(world, t, i, j, true) === 0 && signal(world, t, i, j, false) === 0).toBe(false)
    }
    expect(lit).toBeGreaterThan(10)
    // A car coming up to a crossing at red stops before the line, and goes on at green.
    let found: [number, number, number, number] | undefined
    for (let j = 1; j < BLOCKS && !found; j++) for (let i = 1; i < BLOCKS && !found; i++) {
      if (exits(world, i, j).length === 4 && hasRoad(world, i - 1, j, 1, 0)) found = [i - 1, j, i, j]
    }
    const [fi, fj, ti, tj] = found!
    const from = node(fi, fj)
    const to = node(ti, tj)
    city.cars = []
    city.people = []
    teleport(city, to.x, to.z - 30)
    // Red that way for a while yet.
    while (signal(world, city.time, ti, tj, true) === 2) city.time += 0.25
    while (signal(world, city.time, ti, tj, true) !== 2) city.time += 0.25
    const car = { id: 999, kind: 'sedan' as const, color: '#fff', x: from.x + 30, z: from.z + 3, a: 0, vx: 10, vz: 0, hp: 270, driver: 'civ' as const, chase: false, burning: -1, wreck: false, mission: false, stuck: 0, pace: 12, lv: 0, route: { from: [fi, fj] as [number, number], to: [ti, tj] as [number, number], next: [ti + 1, tj] as [number, number] } }
    city.cars.push(car)
    for (let k = 0; k < 60 * 9 && signal(world, city.time, ti, tj, true) === 2; k++) {
      step(city, NO_CONTROLS, 1 / 60)
      city.cars = city.cars.filter(c => c === car)
      expect(car.x).toBeLessThan(to.x - 6.5)
    }
    expect(Math.hypot(car.vx, car.vz)).toBeLessThan(1)
    let crossed = false
    for (let k = 0; k < 60 * 20 && !crossed; k++) {
      step(city, NO_CONTROLS, 1 / 60)
      crossed = car.x > to.x + 8
    }
    expect(crossed).toBe(true)
  })

  it('turns day into night and back: lamps and headlights come on in the dark', () => {
    expect(lightAt(12).night).toBe(0)
    expect(lightAt(23).night).toBeGreaterThan(0.95)
    expect(lightAt(3).night).toBeGreaterThan(0.95)
    expect(lightAt(19).night).toBeGreaterThan(0.2)
    expect(lightAt(19).night).toBeLessThan(0.9)
    const city = newCity('K7F3Q2', 'medium')
    expect(hourOf(city)).toBe(DAWN)
    city.time = DAY / 2
    expect(hourOf(city)).toBeCloseTo((DAWN + 12) % 24)
    const frame = { solid: new Boxes(), see: new Boxes(), glow: new Boxes() }
    run(city, 1)
    movingBoxes(city, frame, playerAt(city), 120, lightAt(12))
    const day = frame.glow.count
    movingBoxes(city, frame, playerAt(city), 120, lightAt(23))
    expect(frame.glow.count).toBeGreaterThan(day)
  })

  it('sends people to work of a morning and home of an evening, across at the lights and in at the door', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    run(city, 3)
    const morning = city.people.filter(p => p.role === 'civ' && p.errand)
    expect(morning.filter(p => p.errand!.kind === 'work').length).toBeGreaterThan(morning.length / 3)
    // Work is downtown.
    for (const p of morning.filter(p => p.errand!.kind === 'work')) expect(world.blocks[p.errand!.j * BLOCKS + p.errand!.i]!.turf).toBe(2)
    city.time = (DAY * (18 - DAWN)) / 24
    city.people = city.people.filter(p => p.role !== 'civ')
    run(city, 3)
    const evening = city.people.filter(p => p.role === 'civ' && p.errand)
    expect(evening.filter(p => p.errand!.kind === 'home').length).toBeGreaterThan(evening.length / 3)
    // Some walk two blocks over: across, along, and in at the door, waiting at the lights where they cross.
    let waited = false
    const tried = new Set<unknown>()
    for (let n = 0; n < 4 && !waited; n++) {
      // One still about: those not followed may have gone in meanwhile.
      const walker = city.people.find(p => p.role === 'civ' && p.errand?.kind === 'home' && !p.errand.door && !tried.has(p))!
      tried.add(walker)
      const start = blockIndex(walker.x, walker.z)
      const far = (b: { i: number; j: number }) => Math.abs(b.i - start[0]) + Math.abs(b.j - start[1])
      const homes = world.blocks.filter(b => b.kind === 'city' && b.buildings.some(h => h.kind === 'house') && far(b) >= 2 && far(b) <= 3)
      const goal = homes.find(b => far(b) === 2) ?? homes[0]!
      walker.errand = { kind: 'home', i: goal.i, j: goal.j, corners: 0 }
      walker.mission = true
      for (let t = 0; t < 60 * 150 && !walker.gone; t++) {
        teleport(city, walker.x, walker.z - 12)
        step(city, NO_CONTROLS, 1 / 60)
        if (walker.walk?.cross) {
          const [ci, cj] = [[0, 0], [1, 0], [1, 1], [0, 1]][walker.walk.corner]!
          const light = signal(world, city.time, walker.walk.i + ci!, walker.walk.j + cj!, walker.walk.cross.dj !== 0)
          // Standing at the kerb while the cars have green.
          if (light === 0) { expect(Math.hypot(walker.vx, walker.vz)).toBe(0); waited = true }
        }
      }
      expect(walker.gone).toBe(true)
      expect(blockIndex(walker.x, walker.z)).toEqual([goal.i, goal.j])
    }
    expect(waited).toBe(true)
  })

  it('has commuters drive to where they work, park at the kerb and walk in', () => {
    const city = newCity('K7F3Q2', 'medium')
    const { world } = city
    run(city, 2)
    const driving = city.cars.filter(c => c.driver === 'civ' && !c.track)
    expect(driving.some(c => c.goal)).toBe(true)
    const car = driving.find(c => c.goal)!
    let parked = false
    for (let t = 0; t < 60 * 120 && !parked; t++) {
      // Close by, but off the road, out of the traffic's way.
      const by = [[20, 20], [-20, 20], [20, -20], [-20, -20], [20, 0], [0, 20]].find(([dx, dz]) => !onRoad(car.x + dx!, car.z + dz!)) ?? [20, 20]
      teleport(city, car.x + by[0]!, car.z + by[1]!)
      step(city, NO_CONTROLS, 1 / 60)
      parked = car.driver === 'none'
    }
    expect(parked).toBe(true)
    // Its driver, out and off on foot.
    expect(city.people.some(p => p.role === 'civ' && p.errand?.kind === 'work' && Math.hypot(p.x - car.x, p.z - car.z) < 6)).toBe(true)
    void world
  })

  it('keeps going for minutes of wild play without breaking', () => {
    for (const level of ['easy', 'hard'] as const) {
      const city = newCity('ABCDEF', level)
      const random = new Random('chaos', level)
      let controls: Controls = NO_CONTROLS
      for (let k = 0; k < 60 * 150 && !city.over; k++) {
        if (k % 30 === 0) {
          controls = {
            moveX: random.next() * 2 - 1, moveZ: random.next() * 2 - 1, throttle: random.next() < 0.8 ? 1 : -1, steer: random.next() * 2 - 1,
            fire: random.next() < 0.5, handbrake: random.next() < 0.1, enter: random.next() < 0.15,
            sprint: random.next() < 0.3, jump: random.next() < 0.1,
          }
          // Now and then a job, and trouble.
          if (k % 900 === 0 && !city.mission) { const giver = city.world.givers[random.int(3)]!; teleport(city, giver.x, giver.z) }
          if (k % 1200 === 0) city.heat += 4
        } else {
          controls = { ...controls, enter: false }
        }
        step(city, controls, 1 / 60)
        const at = playerAt(city)
        expect(Number.isFinite(at.x) && Number.isFinite(at.z)).toBe(true)
      }
      for (const car of city.cars) expect(Number.isFinite(car.x + car.z + car.a + car.vx + car.vz)).toBe(true)
      for (const p of city.people) expect(Number.isFinite(p.x + p.z)).toBe(true)
      expect(city.cars.length).toBeLessThan(80)
      expect(city.people.length).toBeLessThan(120)
    }
  })
})
