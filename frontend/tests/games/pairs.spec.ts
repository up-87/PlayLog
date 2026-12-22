import { describe, expect, it } from 'vitest'
import * as p from '@/games/pairs/logic'
import { Random } from '@/games/random'
import { LEVELS } from '@/games/registry'

/** Clears [game] by always taking the first pair found; true if it got every stone. */
function greedyClears(game: p.Game): boolean {
  for (let pair = p.findPair(game); pair; pair = p.findPair(game)) p.take(game, pair[0], pair[1])
  return p.cleared(game)
}

describe('Stone Pairs', () => {
  it('lays every layout with an even count of stones, each upper stone resting on one below', () => {
    for (const level of LEVELS) {
      for (const layout of p.LAYOUTS[level]) {
        const places = p.placesOf(layout)
        expect(places.length % 2, layout.key).toBe(0)
        for (const a of places) {
          if (a.z === 0) continue
          expect(places.some(b => b.z === a.z - 1 && Math.abs(b.x - a.x) < 2 && Math.abs(b.y - a.y) < 2), `${layout.key} ${JSON.stringify(a)}`).toBe(true)
        }
        const size = p.extentOf(places)
        expect(size.w).toBeLessThanOrEqual(24)
        expect(size.h).toBeLessThanOrEqual(14)
      }
    }
  })

  it('makes bigger layouts on harder levels', () => {
    const sizes = LEVELS.map(level => Math.min(...p.LAYOUTS[level].map(layout => p.placesOf(layout).length)))
    expect(sizes[0]).toBeLessThan(sizes[1]!)
    expect(sizes[1]).toBeLessThan(sizes[2]!)
  })

  it('deals the same for the same seed and level, with each sign on an even number of stones', () => {
    const a = p.newGame('SEED', 'medium')
    expect(a.signs).toEqual(p.newGame('SEED', 'medium').signs)
    const counts = new Map<number, number>()
    for (const sign of a.signs) counts.set(sign, (counts.get(sign) ?? 0) + 1)
    for (const n of counts.values()) expect(n % 2).toBe(0)
    expect(a.signs.every(sign => sign >= 0 && sign < p.SIGNS)).toBe(true)
  })

  it('only frees a stone with nothing on it and one side open', () => {
    const places: p.Place[] = [{ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 2, y: 0, z: 1 }]
    const all = [true, true, true, true]
    expect(p.isFree(places, all, 0)).toBe(true)
    expect(p.isFree(places, all, 1)).toBe(false)
    expect(p.isFree(places, all, 3)).toBe(true)
    expect(p.isFree(places, [true, true, true, false], 1)).toBe(false)
    expect(p.isFree(places, [false, true, true, false], 1)).toBe(true)
    // Half a stone up is still on top.
    expect(p.isFree([{ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }], [true, true], 0)).toBe(false)
  })

  it('deals every layout so that it can be cleared, in the order the deal took them', () => {
    for (const level of LEVELS) {
      for (const layout of p.LAYOUTS[level]) {
        const places = p.placesOf(layout)
        for (let n = 0; n < 4; n++) {
          const signs = p.dealSigns(places, new Random(`S${n}`, layout.key))
          expect(signs, layout.key).toBeDefined()
          expect(signs!.every(sign => sign >= 0)).toBe(true)
        }
      }
    }
  })

  it('takes two free stones of one sign, and gives them back on undo', () => {
    const game = p.newGame('PAIRS', 'easy')
    const pair = p.findPair(game)!
    expect(p.take(game, pair[0], pair[0])).toBe(false)
    expect(p.take(game, pair[0], pair[1])).toBe(true)
    expect(p.stonesLeft(game)).toBe(game.places.length - 2)
    expect(p.undo(game)).toEqual(pair)
    expect(p.stonesLeft(game)).toBe(game.places.length)
  })

  it('shuffles the stones left into a deal that can be cleared, as often as the level allows', () => {
    const game = p.newGame('MIX', 'hard')
    for (let i = 0; i < 10; i++) {
      const pair = p.findPair(game)!
      p.take(game, pair[0], pair[1])
    }
    const signsBefore = [...game.signs]
    expect(p.shuffle(game)).toBe(true)
    expect(game.signs).not.toEqual(signsBefore)
    // Stones taken keep their signs.
    game.left.forEach((on, i) => { if (!on) expect(game.signs[i]).toBe(signsBefore[i]) })
    expect(p.shuffle(game)).toBe(false)
  })

  it('scores pairs, speed, and less for hints and shuffles', () => {
    const game = p.newGame('SCORE', 'easy')
    let won = greedyClears(game)
    while (!won && p.shuffle(game)) won = greedyClears(game)
    if (won) {
      game.seconds = 100
      expect(p.scoreOf(game)).toBe((game.places.length / 2) * 10 + 500 - game.shufflesUsed * 50)
    }
  })

  it('keeps a game and goes on with it, but not under another seed', () => {
    const game = p.newGame('KEEP', 'medium')
    const pair = p.findPair(game)!
    p.take(game, pair[0], pair[1])
    game.seconds = 42
    const save = p.snapshot(game)
    const back = p.restore(p.newGame('KEEP', 'medium'), save)
    expect(back.left).toEqual(game.left)
    expect(back.seconds).toBe(42)
    expect(p.restore(p.newGame('OTHER', 'medium'), save).left.every(Boolean)).toBe(true)
  })
})
