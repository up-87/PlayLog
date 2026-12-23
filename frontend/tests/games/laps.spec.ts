import { describe, expect, it } from 'vitest'
import * as r from '@/games/laps/logic'

const IDLE: r.Input = { steer: 0, brake: false, drift: false, use: false }

/** Steers the player's car along the middle of the track, as a fair driver would. */
function driver(race: r.Race): r.Input {
  const car = race.cars[r.PLAYER]!
  const target = race.track.points[(car.at + 9) % r.SAMPLES]!
  const want = Math.atan2(target.y - car.y, target.x - car.x)
  const off = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
  return { steer: Math.max(-1, Math.min(1, off * 2.6)), brake: Math.abs(off) > 0.9 && car.speed > 60, drift: false, use: !!car.item }
}

const ALL_TRACKS = [
  ...(['meadow', 'dune', 'frost', 'lava'] as const).flatMap(cup => [0, 1, 2, 3].map(i => r.cupTrack({ cup, seed: '' }, i))),
  ...['AAAA', 'K7F3Q2', 'ZZZZ9', 'RACE22', 'MNPQ'].flatMap(seed => [0, 1, 2, 3].map(i => r.cupTrack({ cup: 'code', seed }, i))),
]

describe('Lap Rush', () => {
  it('deals the same track for the same name, a loop that never crosses itself and stays in the world, in every cup', () => {
    for (const where of ALL_TRACKS) {
      const seed = where.track
      const track = r.trackOf(where)
      expect(track).toEqual(r.trackOf(where))
      expect(track.points).toHaveLength(r.SAMPLES)
      for (const p of track.points) {
        expect(p.x).toBeGreaterThan(r.ROAD)
        expect(p.x).toBeLessThan(r.WORLD_W - r.ROAD)
        expect(p.y).toBeGreaterThan(r.ROAD)
        expect(p.y).toBeLessThan(r.WORLD_H - r.ROAD)
      }
      // Points far apart along the loop are far apart on the ground too: no road touches another stretch.
      for (let i = 0; i < r.SAMPLES; i += 3) {
        for (let j = i + 40; j < r.SAMPLES; j += 3) {
          if (r.SAMPLES - (j - i) < 40) continue
          const a = track.points[i]!
          const b = track.points[j]!
          expect(Math.hypot(a.x - b.x, a.y - b.y), `${seed} ${i} ${j}`).toBeGreaterThan(r.ROAD * 1.2)
        }
      }
      expect(track.pads.length).toBe(3)
      expect(track.boxes.length).toBe(9)
    }
  }, 30_000)

  it('lines the cars up behind the start, more of them on harder levels, and holds them for the countdown', () => {
    expect(r.quickRace('GRID', 'easy').cars).toHaveLength(4)
    expect(r.quickRace('GRID', 'hard').cars).toHaveLength(6)
    const race = r.quickRace('GRID', 'medium')
    expect(race.cars.every(car => car.lap === 0 && car.progress < 0)).toBe(true)
    const x = race.cars[1]!.x
    for (let i = 0; i < 120; i++) r.step(race, IDLE)
    expect(race.phase).toBe('countdown')
    expect(race.cars[1]!.x).toBe(x)
    for (let i = 0; i < 70; i++) r.step(race, IDLE)
    expect(race.phase).toBe('race')
  })

  it('runs a whole race: the bots and a fair driver all finish three laps, and the player gets a place and lap times', () => {
    for (const level of ['easy', 'hard'] as const) {
      const race = r.quickRace('K7F3Q2', level)
      for (let i = 0; i < 60 * 300 && race.phase !== 'done'; i++) r.step(race, driver(race))
      expect(race.phase).toBe('done')
      expect(race.laps).toHaveLength(r.LAPS)
      for (const lap of race.laps) expect(lap).toBeGreaterThan(5)
      // The bots get round too.
      for (let i = 0; i < 60 * 120 && race.cars.some(car => car.finished === undefined); i++) r.step(race, IDLE)
      expect(race.cars.every(car => car.finished !== undefined)).toBe(true)
      const place = r.placeOf(race, r.PLAYER)
      expect(place).toBeGreaterThanOrEqual(1)
    }
  }, 60_000)

  it('slows on the grass', () => {
    const race = r.quickRace('GRASS', 'easy')
    race.phase = 'race'
    const car = race.cars[r.PLAYER]!
    car.x = 15
    car.y = 15
    car.speed = r.SPEED.road
    for (let i = 0; i < 60; i++) r.step(race, IDLE)
    expect(car.offRoad).toBe(true)
    expect(car.speed).toBeLessThanOrEqual(r.THEMES.meadow.offRoad + 1)
  })

  it('gives a boost for a long drift', () => {
    const race = r.quickRace('DRIFT', 'easy')
    race.phase = 'race'
    const car = race.cars[r.PLAYER]!
    car.speed = 150
    for (let i = 0; i < 50; i++) r.step(race, { steer: 1, brake: false, drift: true, use: false })
    expect(car.drifting).toBe(true)
    r.step(race, IDLE)
    expect(car.drifting).toBe(false)
    expect(car.boost).toBeGreaterThan(0)
  })

  it('spins a car out on oil, and zaps the car ahead', () => {
    const race = r.quickRace('ITEMS', 'easy')
    race.phase = 'race'
    const [me, other] = race.cars as [r.Car, r.Car]
    race.oils.push({ x: other.x, y: other.y, life: 10, owner: me.id })
    r.step(race, IDLE)
    expect(other.spin).toBeGreaterThan(0)
    const third = race.cars[2]!
    third.spin = 0
    // The others out of the way.
    for (const car of race.cars.slice(3).concat(other)) Object.assign(car, { x: 15, y: 15, progress: -999 })
    me.item = 'zap'
    third.progress = me.progress + 20
    Object.assign(third, r.beside(race.track, (me.at + 20) % r.SAMPLES, 0))
    third.at = (me.at + 20) % r.SAMPLES
    third.speed = 0
    for (let i = 0; i < 60 && third.spin <= 0; i++) {
      third.speed = 0
      r.step(race, { ...IDLE, use: i === 0 })
    }
    expect(third.spin).toBeGreaterThan(0)
  })

  it('spins a car round whole turns while it slides on the way it was going, out of control, and lets go facing forward', () => {
    const race = r.quickRace('SPIN', 'easy')
    race.phase = 'race'
    const car = race.cars[r.PLAYER]!
    for (const other of race.cars.slice(1)) Object.assign(other, { x: 15, y: 15 })
    car.speed = 160
    const course = car.course
    const heading = car.heading
    const x = car.x
    const y = car.y
    r.spinOut(race, car, 1.1)
    let turned = 0
    let last = car.heading
    for (let i = 0; i < 30; i++) {
      r.step(race, { steer: 1, brake: true, drift: false, use: false })
      turned += Math.abs(car.heading - last)
      last = car.heading
    }
    expect(turned).toBeGreaterThan(Math.PI)
    // Still going forward, not stopped and not turned by the camera's lead: the course veers only a little.
    expect(car.speed).toBeGreaterThan(60)
    expect(Math.abs(Math.atan2(Math.sin(car.course - course), Math.cos(car.course - course)))).toBeLessThan(0.6)
    expect((car.x - x) * Math.cos(course) + (car.y - y) * Math.sin(course)).toBeGreaterThan(40)
    for (let i = 0; i < 60 && car.spin > 0; i++) r.step(race, { steer: 0, brake: false, drift: false, use: false })
    expect(car.spin).toBe(0)
    expect(Math.abs(Math.atan2(Math.sin(car.heading - heading), Math.cos(car.heading - heading)))).toBeLessThan(0.01)
  })

  it('races a cup of four: points by place, the leader starts last, a trophy for the top three, the next cup opened by it', () => {
    localStorage.clear()
    const run = r.newCup('meadow', 'medium', 3, 'SEED')
    expect(run.models).toHaveLength(5)
    expect(run.models[0]).toBe(3)
    expect(new Set(run.models).size).toBe(5)
    expect(r.newCup('meadow', 'medium', 3, 'OTHER').models).toEqual(run.models)
    const first = r.cupRace(run)
    expect(first.grid!.at(-1)).toBe(r.PLAYER)
    expect(first.track).toBe('MILL')
    for (let index = 0; index < r.RACES; index++) {
      const race = r.newRace(r.cupRace(run))
      // Everyone finishes in id order: the player wins each race.
      race.cars.forEach((car, i) => (car.finished = 60 + i))
      const earned = r.addResult(run, race)
      expect(earned[r.PLAYER]).toBe(r.POINTS[0])
      if (!r.cupOver(run)) expect(r.cupRace(run).grid!.at(-1)).toBe(r.PLAYER)
    }
    expect(r.cupOver(run)).toBe(true)
    expect(r.cupPlace(run)).toBe(1)
    expect(run.points[r.PLAYER]).toBe(40)
    expect(r.cupScore(run)).toBe(40 * 250 + 4 * 90 * 5)
    const garage = r.loadGarage()
    expect(r.cupOpen(garage, 'dune')).toBe(false)
    expect(r.cupOpen(garage, 'code')).toBe(true)
    r.award(garage, run)
    r.saveGarage(garage)
    expect(r.cupOpen(r.loadGarage(), 'dune')).toBe(true)
    expect(r.cupOpen(r.loadGarage(), 'frost')).toBe(false)
    expect(r.loadGarage().trophies.meadow?.medium).toBe(1)
    // The code cup deals its tracks from the code, a land each.
    expect(r.cupTrack({ cup: 'code', seed: 'AB' }, 1)).toEqual({ track: 'AB:2', theme: 'dune', wiggle: 1 })
  })

  it('pushes a light car further than a heavy one', () => {
    const race = r.quickRace('BUMP', 'easy')
    race.phase = 'race'
    const [a, b] = race.cars as [r.Car, r.Car]
    for (const other of race.cars.slice(2)) Object.assign(other, { x: 15, y: 15 })
    Object.assign(a, { model: 5, x: 600, y: 500, speed: 0 })
    Object.assign(b, { model: 3, x: 606, y: 500, speed: 0 })
    r.step(race, { steer: 0, brake: true, drift: false, use: false })
    expect(Math.abs(b.x - 606)).toBeGreaterThan(Math.abs(a.x - 600))
  })

  it('keeps the fastest ghost lap per track and replays it', () => {
    localStorage.clear()
    const ghost: r.Ghost = { time: 30, path: [0, 0, 0, 10, 0, 0, 20, 0, 0] }
    expect(r.offerGhost('T1', ghost)).toBe(true)
    expect(r.offerGhost('T1', { ...ghost, time: 31 })).toBe(false)
    expect(r.ghostOf('T1')?.time).toBe(30)
    expect(r.ghostAt(ghost, 0.15)).toEqual({ x: 15, y: 0, heading: 0 })
    expect(r.ghostAt(ghost, 5)).toBeUndefined()
    for (let i = 0; i < 26; i++) r.offerGhost(`S${i}`, ghost)
    expect(r.ghostOf('T1')).toBeUndefined()
  })

  it('writes times as minutes and seconds', () => {
    expect(r.formatTime(75.456)).toBe('1:15.46')
    expect(r.formatTime(5)).toBe('0:05.00')
  })
})
