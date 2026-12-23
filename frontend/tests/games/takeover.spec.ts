import { describe, expect, it } from 'vitest'
import * as t from '@/games/takeover/logic'

const run = (game: t.Game, seconds: number) => {
  for (let s = 0; s < seconds && !game.over; s += 0.1) t.step(game, 0.1)
}
/** Red and yellow stay put for the time of a test. */
const quiet = (game: t.Game) => {
  game.think = [0, 0, 1e9, 1e9]
  return game
}
const mine = (game: t.Game) => game.bases.find(b => b.owner === t.PLAYER && t.isTown(b))!
const hex = (id: number, x: number, y: number, kind: t.BaseKind, owner: t.Owner, troops: number): t.Base => ({ id, col: -1, row: -1, island: -1, x, y, kind, level: 1, owner, troops, reload: 0 })

describe('Takeover', () => {
  it('starts the same for the same seed and level: islands of hexes, each army with a town and the land around it', () => {
    const a = t.newGame('SEED', 'medium')
    expect(a).toEqual(t.newGame('SEED', 'medium'))
    for (const army of t.ARMIES) {
      expect(a.bases.filter(b => b.owner === army && t.isTown(b))).toHaveLength(1)
      expect(a.bases.filter(b => b.owner === army).length).toBeGreaterThan(2)
    }
    expect(a.bases.length).toBeGreaterThan(40)
    expect(new Set(a.bases.map(b => b.island)).size).toBeGreaterThan(5)
    // Hexes of different islands never touch: a strait of sea parts them.
    for (const b of a.bases) for (const [c, r] of t.around(b.col, b.row)) {
      const next = a.bases.find(x => x.col === c && x.row === r)
      if (next) expect(next.island).toBe(b.island)
    }
    for (const b of a.bases) {
      expect(b.x).toBeGreaterThan(0)
      expect(b.x).toBeLessThan(t.W)
      expect(b.y).toBeLessThan(t.H)
    }
  })

  it('fills held towns up to what they hold, and neither grey towns nor plain land', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const grey = game.bases.find(b => b.owner === 0 && t.isTown(b))!
    const land = game.bases.find(b => b.owner === t.PLAYER && b.kind === 'land')!
    const kept = land.troops
    const before = grey.troops
    run(game, 200)
    expect(mine(game).troops).toBeCloseTo(t.capOf(mine(game)), 0)
    expect(grey.troops).toBe(before)
    expect(land.troops).toBe(kept)
  })

  it('makes towns fill faster the more land around them their army holds on the island', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const home = mine(game)
    const before = t.growthOf(game, home)
    for (const b of game.bases) if (b.island === home.island && b.kind === 'land') b.owner = t.PLAYER
    expect(t.growthOf(game, home)).toBeGreaterThan(before)
  })

  it('lets a full town settle the grey land next to its army on the island by itself', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const home = mine(game)
    const grey = () => game.bases.filter(b => b.island === home.island && b.owner === 0 && b.kind === 'land').length
    const before = grey()
    expect(before).toBeGreaterThan(0)
    home.troops = t.capOf(home)
    run(game, t.SETTLE * 2 + 0.5)
    expect(grey()).toBeLessThan(before)
    expect(game.events.some(e => e.kind === 'settled')).toBe(true)
  })

  it('beats an army that has no town left, and gives its land back to nobody', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const red = game.bases.find(b => b.owner === 2 && t.isTown(b))!
    red.owner = t.PLAYER
    t.step(game, 0.1)
    expect(game.out).toContain(2)
    expect(game.bases.some(b => b.owner === 2)).toBe(false)
  })

  it('sends half the soldiers, or all but one, and the squad walks to its target', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const home = mine(game)
    const target = [...game.bases].filter(b => b.owner === 0).sort((a, b) => t.distance(a, home) - t.distance(b, home))[0]!
    home.troops = 20
    expect(t.send(game, t.PLAYER, [home.id], target.id)).toBe(10)
    expect(home.troops).toBe(10)
    expect(game.squads).toHaveLength(1)
    expect(t.send(game, t.PLAYER, [home.id], target.id, true)).toBe(9)
    // Not from someone else's base.
    expect(t.send(game, t.PLAYER, [target.id], home.id)).toBe(0)
  })

  it('takes over a base with more soldiers than it holds, and only dents it with fewer', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const home = mine(game)
    const target = [...game.bases].filter(b => b.owner === 0 && b.kind === 'land').sort((a, b) => t.distance(a, home) - t.distance(b, home))[0]!
    target.troops = 10
    home.troops = 16
    t.send(game, t.PLAYER, [home.id], target.id)
    run(game, t.distance(home, target) / t.SPEED + 1)
    expect(target.owner).toBe(0)
    expect(target.troops).toBeCloseTo(2, 0)
    home.troops = 20
    t.send(game, t.PLAYER, [home.id], target.id)
    run(game, t.distance(home, target) / t.SPEED + 1)
    expect(target.owner).toBe(t.PLAYER)
    expect(target.troops).toBeGreaterThan(7)
    expect(game.taken).toBe(1)
  })

  it('makes bunkers harder to take and lets them shoot at enemy squads going by', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const bunker = hex(999, 120, 180, 'bunker', 2, 10)
    game.bases.push(bunker)
    expect(t.defenseOf(bunker)).toBeGreaterThan(1)
    const far = hex(998, 120, 300, 'camp', 1, 29)
    game.bases.push(far)
    t.send(game, t.PLAYER, [far.id], bunker.id)
    run(game, 10)
    expect(game.events.some(e => e.kind === 'shot')).toBe(true)
    expect(bunker.owner).toBe(2)
  })

  it('lets squads of different armies that meet fight each other', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const a = hex(900, 60, 200, 'camp', 1, 21)
    const b = hex(901, 180, 200, 'camp', 2, 13)
    game.bases.push(a, b)
    t.send(game, 1, [a.id], b.id)
    t.send(game, 2, [b.id], a.id)
    run(game, 3)
    expect(game.events.some(e => e.kind === 'clash')).toBe(true)
    expect(game.squads.filter(s => s.owner === 2)).toHaveLength(0)
    expect(game.squads.find(s => s.owner === 1)?.count).toBe(4)
  })

  it('builds a base up with its own soldiers', () => {
    const game = quiet(t.newGame('SEED', 'medium'))
    const home = mine(game)
    home.troops = 30
    const cap = t.capOf(home)
    expect(t.upgrade(game, home)).toBe(true)
    expect(home.level).toBe(2)
    expect(home.troops).toBe(15)
    expect(t.capOf(home)).toBeGreaterThan(cap)
    home.troops = 5
    expect(t.upgrade(game, home)).toBe(false)
    // A camp is built on plain land.
    const land = game.bases.find(b => b.owner === t.PLAYER && b.kind === 'land')!
    land.troops = 9
    expect(t.upgrade(game, land)).toBe(true)
    expect(land.kind).toBe('camp')
  })

  it('is never won by doing nothing, lost on hard, and red and yellow go after each other too', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const game = t.newGame('IDLE', level)
      const taken: t.Owner[] = []
      for (let s = 0; s < 1200 && !game.over; s += 0.1) {
        t.step(game, 0.1)
        for (const e of game.events) if (e.kind === 'taken' && e.was !== 0) taken.push(e.was)
        game.events.length = 0
      }
      expect(game.over).not.toBe('won')
      if (level === 'hard') expect(game.over).toBe('lost')
      expect(taken.some(owner => owner !== t.PLAYER)).toBe(true)
    }
  })

  it('leaves blue alone for a while at the start on easy', () => {
    const game = t.newGame('GRACE', 'easy')
    const home = mine(game)
    run(game, 100)
    expect(home.owner).toBe(t.PLAYER)
    expect(game.squads.some(s => s.to === home.id && s.owner !== t.PLAYER)).toBe(false)
  })

  it('can be won by blue playing as red and yellow do, more often on easy than on hard', () => {
    const wins = { easy: 0, hard: 0 }
    for (const level of ['easy', 'hard'] as const) {
      for (let i = 0; i < 10; i++) {
        const game = t.newGame(`W${i}`, level)
        let think = 0
        while (!game.over && game.time < 900) {
          t.step(game, 0.1)
          game.events.length = 0
          if ((think -= 0.1) <= 0) {
            think = 1.5
            t.botTurn(game)
          }
        }
        if (game.over === 'won') wins[level]++
      }
    }
    expect(wins.easy).toBeGreaterThanOrEqual(4)
    expect(wins.easy).toBeGreaterThan(wins.hard)
  })
})
