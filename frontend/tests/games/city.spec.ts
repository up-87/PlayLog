import { NO_CONTROLS, newCity, objective, playerAt, starsOf, step, STARS, type City, type Controls } from '@/games/city/sim'
import { BLOCKS, collide, exits, hasRoad, HILL, makeWorld, node, SIZE, TILES, WATER } from '@/games/city/world'
import { Random } from '@/games/random'

const run = (city: City, seconds: number, controls: Partial<Controls> = {}) => {
  for (let k = 0; k < seconds * 60; k++) step(city, { ...NO_CONTROLS, ...controls }, 1 / 60)
}
const teleport = (city: City, x: number, z: number) => {
  city.player.x = x
  city.player.z = z
}

describe('Getaway City', () => {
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
      expect(city).toBeGreaterThan(50)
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
