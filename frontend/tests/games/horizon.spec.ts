import { describe, expect, it } from 'vitest'
import * as h from '@/games/horizon/logic'

/**
 * Steers to the lane whose next obstacle is farthest off, as a careful player does: never across a
 * lane with something in it that would be reached on the way.
 */
function dodger(run: h.Run): h.Input {
  const near = run.things.filter(thing => h.isObstacle(thing) && !thing.taken && thing.s > run.s - 0.5 && thing.s < run.s + 70)
  const next = (u: number) => near.filter(thing => Math.abs(thing.u - u) < h.HALF_WIDTH[thing.kind] + h.CAR_HALF + 0.02).reduce((min, thing) => Math.min(min, thing.s), run.s + 70)
  let lane = 0
  let far = -Infinity
  for (const u of h.LANES) {
    const crossed = h.LANES.filter(other => other !== u && (other - run.u) * (u - run.u) > 0 && Math.abs(other - run.u) < Math.abs(u - run.u) && Math.abs(other - run.u) > 0.05)
    const blocked = crossed.some(other => next(other) - run.s < run.speed * (Math.abs(other - run.u) / h.SIDE_SPEED + 0.2) + 1)
    const score = blocked ? -Infinity : next(u) - Math.abs(u - run.u) * 0.5
    if (score > far) {
      far = score
      lane = u
    }
  }
  const d = lane - run.u
  return { steer: Math.abs(d) < 0.03 ? 0 : Math.sign(d) }
}

describe('Horizon Run', () => {
  it('lays the same road and the same things for the same seed and level', () => {
    const a = h.newRun('SEED', 'medium')
    const b = h.newRun('SEED', 'medium')
    expect(a.bends).toEqual(b.bends)
    expect(a.things).toEqual(b.things)
    expect(h.newRun('OTHER', 'medium').things).not.toEqual(a.things)
  })

  it('bends gently and smoothly, eased from one stretch to the next', () => {
    const run = h.newRun('BENDS', 'hard')
    for (let i = 0; i < 6000; i++) h.step(run, { steer: 0 })
    let last = h.curveAt(run, 0)
    for (let s = 0; s < run.s; s += 1) {
      const k = h.curveAt(run, s)
      expect(Math.abs(k)).toBeLessThan(0.015)
      expect(Math.abs(k - last)).toBeLessThan(0.0015)
      last = k
    }
    expect(Math.abs(h.sideOf({ bends: [{ from: 0, length: 1000, curve: 0.01 }], s: 100 }, 20) - 0.5 * 0.01 * 400)).toBeLessThan(0.5)
  })

  it('never shuts all three lanes in one row', () => {
    const run = h.newRun('ROWS', 'hard')
    for (let i = 0; i < 20000; i++) h.step(run, { steer: 0 })
    const rows = new Map<number, h.Thing[]>()
    for (const thing of run.things.filter(h.isObstacle)) rows.set(Math.round(thing.s), [...(rows.get(Math.round(thing.s)) ?? []), thing])
    for (const row of rows.values()) expect(row.length).toBeLessThan(3)
  })

  it('can be driven a long way without a crash by a careful player, on every level', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const run = h.newRun('FAIR', level)
      const lives = run.lives
      for (let i = 0; i < 60 * 180 && !run.over; i++) h.step(run, dodger(run))
      expect(run.lives, level).toBe(lives)
      expect(run.s).toBeGreaterThan(3000)
      expect(run.orbs).toBeGreaterThan(0)
    }
  }, 60_000)

  it('crashes into what it hits, then is safe for a moment, and ends when the lives are gone', () => {
    const run = h.newRun('CRASH', 'medium')
    run.things = [{ s: 10, u: 0, kind: 'barrel' }, { s: 11, u: 0, kind: 'cone' }, { s: 60, u: 0, kind: 'rock' }, { s: 100, u: 0, kind: 'truck' }]
    run.laidTo = 1e9
    for (let i = 0; i < 60 && run.s < 12; i++) h.step(run, { steer: 0 })
    expect(run.lives).toBe(2)
    expect(run.speed).toBeLessThan(h.RULES.medium.start)
    while (!run.over && run.s < 200) h.step(run, { steer: 0 })
    expect(run.lives).toBe(0)
    expect(run.over).toBe(true)
  })

  it('takes orbs for points and arrows for a boost that smashes through', () => {
    const run = h.newRun('BOOST', 'easy')
    run.things = [{ s: 5, u: 0, kind: 'orb' }, { s: 8, u: 0, kind: 'boost' }, { s: 15, u: 0, kind: 'rock' }]
    run.laidTo = 1e9
    while (run.s < 20) h.step(run, { steer: 0 })
    expect(run.orbs).toBe(1)
    expect(run.lives).toBe(h.RULES.easy.lives)
    expect(run.score).toBe(Math.floor(run.s) + 50)
    expect(run.speed).toBeGreaterThan(h.RULES.easy.start)
  })

  it('slows down on the grass and stops at the edge', () => {
    const run = h.newRun('GRASS', 'medium')
    run.things = []
    run.laidTo = 1e9
    for (let i = 0; i < 120; i++) h.step(run, { steer: 1 })
    expect(run.offRoad).toBe(true)
    expect(run.u).toBe(h.EDGE)
    for (let i = 0; i < 240; i++) h.step(run, { steer: 1 })
    expect(run.speed).toBeLessThan(h.RULES.medium.start * 0.7)
  })
})
