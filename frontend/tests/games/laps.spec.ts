import { describe, expect, it } from 'vitest'
import * as r from '@/games/laps/logic'
import { Random } from '@/games/random'

const IDLE: r.Input = { steer: 0, brake: false, drift: false, use: false }

/** Steers the player's car along the middle of the track, as a fair driver would. */
function driver(race: r.Race): r.Input {
  const car = race.cars[r.PLAYER]!
  const target = race.track.points[(car.at + 9) % r.SAMPLES]!
  const want = Math.atan2(target.y - car.y, target.x - car.x)
  const off = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
  return { steer: Math.max(-1, Math.min(1, off * 2.6)), brake: Math.abs(off) > 0.9 && car.speed > 60, drift: false, use: !!car.item }
}

describe('Lap Rush', () => {
  it('deals the same track for the same seed, a loop that never crosses itself and stays in the world', () => {
    for (const seed of ['AAAA', 'K7F3Q2', 'ZZZZ9', 'RACE22', 'MNPQ']) {
      const track = r.makeTrack(new Random(seed, 'laps:track'))
      expect(track).toEqual(r.makeTrack(new Random(seed, 'laps:track')))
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
  })

  it('lines the cars up behind the start, more of them on harder levels, and holds them for the countdown', () => {
    expect(r.newRace('GRID', 'easy').cars).toHaveLength(4)
    expect(r.newRace('GRID', 'hard').cars).toHaveLength(6)
    const race = r.newRace('GRID', 'medium')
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
      const race = r.newRace('K7F3Q2', level)
      for (let i = 0; i < 60 * 300 && race.phase !== 'done'; i++) r.step(race, driver(race))
      expect(race.phase).toBe('done')
      expect(race.laps).toHaveLength(r.LAPS)
      for (const lap of race.laps) expect(lap).toBeGreaterThan(5)
      // The bots get round too.
      for (let i = 0; i < 60 * 120 && race.cars.some(car => car.finished === undefined); i++) r.step(race, IDLE)
      expect(race.cars.every(car => car.finished !== undefined)).toBe(true)
      const place = r.placeOf(race, r.PLAYER)
      expect(place).toBeGreaterThanOrEqual(1)
      expect(r.scoreOf(race)).toBeGreaterThan(0)
    }
  }, 60_000)

  it('slows on the grass', () => {
    const race = r.newRace('GRASS', 'easy')
    race.phase = 'race'
    const car = race.cars[r.PLAYER]!
    car.x = 15
    car.y = 15
    car.speed = r.SPEED.road
    for (let i = 0; i < 60; i++) r.step(race, IDLE)
    expect(car.offRoad).toBe(true)
    expect(car.speed).toBeLessThanOrEqual(r.SPEED.grass + 1)
  })

  it('gives a boost for a long drift', () => {
    const race = r.newRace('DRIFT', 'easy')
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
    const race = r.newRace('ITEMS', 'easy')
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

  it('keeps the fastest ghost lap per track and replays it', () => {
    localStorage.clear()
    const ghost: r.Ghost = { time: 30, path: [0, 0, 0, 10, 0, 0, 20, 0, 0] }
    expect(r.offerGhost('T1', ghost)).toBe(true)
    expect(r.offerGhost('T1', { ...ghost, time: 31 })).toBe(false)
    expect(r.ghostOf('T1')?.time).toBe(30)
    expect(r.ghostAt(ghost, 0.15)).toEqual({ x: 15, y: 0, heading: 0 })
    expect(r.ghostAt(ghost, 5)).toBeUndefined()
    for (let i = 0; i < 8; i++) r.offerGhost(`S${i}`, ghost)
    expect(r.ghostOf('T1')).toBeUndefined()
  })

  it('writes times as minutes and seconds', () => {
    expect(r.formatTime(75.456)).toBe('1:15.46')
    expect(r.formatTime(5)).toBe('0:05.00')
  })
})
