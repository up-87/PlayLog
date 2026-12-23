import { describe, expect, it } from 'vitest'
import * as b from '@/games/bumble/logic'

/** Flaps when the bee sinks below the middle of the next gap: a steady player. */
function pilot(flight: b.Flight) {
  const next = flight.stalks.find(stalk => stalk.x + b.STALK_W - flight.dist > b.BEE_X - b.BEE_R)!
  if (flight.y > next.gapY + 8 && flight.vy > 0) b.flap(flight)
}

const fly = (flight: b.Flight, frames: number, steer = pilot) => {
  for (let i = 0; i < frames && flight.phase !== 'over'; i++) {
    steer(flight)
    b.step(flight)
  }
}

describe('Bumble Hop', () => {
  it('grows the same stalks for the same code, with items or without', () => {
    const plain = b.newFlight('SEED', 'medium', false)
    const items = b.newFlight('SEED', 'medium', true)
    expect(items.stalks).toEqual(plain.stalks)
    expect(plain.things).toEqual([])
    b.flap(plain)
    b.flap(items)
    fly(plain, 60 * 60)
    fly(items, 60 * 60)
    expect(items.things.length).toBeGreaterThan(0)
    expect(b.newFlight('OTHER', 'medium', false).stalks).not.toEqual(b.newFlight('SEED', 'medium', false).stalks)
  })

  it('waits for the first flap, hovering', () => {
    const flight = b.newFlight('WAIT', 'easy', false)
    for (let i = 0; i < 300; i++) b.step(flight)
    expect(flight.phase).toBe('ready')
    expect(flight.dist).toBe(0)
    b.flap(flight)
    b.step(flight)
    expect(flight.phase).toBe('flying')
    expect(flight.vy).toBeLessThan(0)
  })

  it('keeps every gap within reach of the one before', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const flight = b.newFlight('REACH', level, false)
      const gaps: number[] = []
      b.flap(flight)
      fly(flight, 60 * 120)
      for (const stalk of flight.stalks) gaps.push(stalk.gapY)
      for (let i = 1; i < gaps.length; i++) expect(Math.abs(gaps[i]! - gaps[i - 1]!)).toBeLessThanOrEqual(b.RULES[level].shift)
    }
  })

  it('can be flown through 80 stalks by a steady player on every level', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      for (const items of [false, true]) {
        const flight = b.newFlight('STEADY', level, items)
        b.flap(flight)
        while (flight.phase !== 'over' && flight.passed < 80) {
          pilot(flight)
          b.step(flight)
        }
        expect(flight.passed, `${level} ${items}`).toBe(80)
        expect(flight.score).toBeGreaterThanOrEqual(80)
      }
    }
  })

  it('ends at the ground or a stalk, unless a shield takes the blow', () => {
    const fall = b.newFlight('FALL', 'medium', false)
    b.flap(fall)
    fly(fall, 600, () => {})
    expect(fall.phase).toBe('over')

    const shielded = b.newFlight('FALL', 'medium', true)
    b.flap(shielded)
    shielded.shield = true
    fly(shielded, 600, () => {})
    expect(shielded.shield).toBe(false)
    expect(shielded.phase).toBe('over')
    expect(shielded.time).toBeGreaterThan(fall.time)
  })

  it('gives items their effects: slow, tiny, double', () => {
    const flight = b.newFlight('ITEMS', 'easy', true)
    b.flap(flight)
    flight.things = (['slow', 'tiny', 'double'] as const).map(kind => ({ x: flight.dist + b.BEE_X, y: flight.y, kind, taken: false }))
    b.step(flight)
    expect(flight.slow).toBeGreaterThan(4)
    expect(flight.tiny).toBeGreaterThan(5)
    expect(flight.double).toBeGreaterThan(7)
    expect(b.radius(flight)).toBe(b.TINY_R)
    const before = flight.score
    fly(flight, 60 * 6)
    expect(flight.score - before).toBe(flight.passed * 2)
  })

  it('touches a stalk only where it is', () => {
    const flight = b.newFlight('TOUCH', 'medium', false)
    const stalk = { x: b.BEE_X - b.STALK_W / 2, gapY: 80, passed: false }
    const gap = b.RULES.medium.gap / 2
    flight.y = 80
    expect(b.touches(flight, stalk)).toBe(false)
    flight.y = 80 - gap + b.BEE_R - 1
    expect(b.touches(flight, stalk)).toBe(true)
    flight.y = 80 + gap - b.BEE_R
    expect(b.touches(flight, stalk)).toBe(false)
    flight.y = 20
    expect(b.touches(flight, { ...stalk, x: b.BEE_X + b.BEE_R + 1 })).toBe(false)
  })
})
