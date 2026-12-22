import { describe, expect, it } from 'vitest'
import * as r from '@/games/rush/logic'

/** Plays [game] as a plain player would, until it is over or [seconds] pass. */
function playBot(game: r.Game, seconds = 400) {
  while (!game.over && game.time < seconds) {
    r.steer(game, r.botTarget(game))
    r.step(game, 1 / 30)
    game.events.length = 0
  }
}

/** A game with nothing on the road but what a test puts there. */
function bare(level: 'easy' | 'medium' | 'hard' = 'medium') {
  const game = r.newGame('BARE', level)
  game.gates = []
  game.enemies = []
  game.crates = []
  game.laid = 1e9
  return game
}

describe('Squad Surge', () => {
  it('lays out the same road for the same seed and level, another for another seed', () => {
    const layout = (game: r.Game) => [...game.gates.map(g => `${g.z}${g.side}${g.op}${g.value}`), ...game.enemies.map(e => `${e.kind}${e.z.toFixed(2)}`), ...game.crates.map(c => `${c.gift}${c.z}`)]
    expect(layout(r.newGame('SEED', 'medium'))).toEqual(layout(r.newGame('SEED', 'medium')))
    expect(layout(r.newGame('SEED', 'medium'))).not.toEqual(layout(r.newGame('OTHER', 'medium')))
  })

  it('works out what a gate does to the squad', () => {
    expect(r.through({ op: '+', value: 7 }, 10)).toBe(17)
    expect(r.through({ op: '+', value: -15 }, 10)).toBe(0)
    expect(r.through({ op: 'x', value: 3 }, 10)).toBe(30)
    expect(r.through({ op: '/', value: 2 }, 9)).toBe(5)
    expect(r.through({ op: 'x', value: 2 }, 800)).toBe(r.MAX_SQUAD)
  })

  it('takes the gate in the half the squad is in', () => {
    const game = bare()
    game.count = 10
    game.gates.push({ id: 1, z: 12, side: -1, op: 'x', value: 2, hits: 0, passed: false }, { id: 2, z: 12, side: 1, op: '/', value: 2, hits: 0, passed: false })
    game.rate = 0 // no shots, so neither gate changes
    r.steer(game, 3)
    for (let n = 0; n < 120; n++) r.step(game, 1 / 30)
    expect(game.count).toBe(5)
    expect(game.events.some(event => event.kind === 'gate' && event.op === '/')).toBe(true)
  })

  it('raises an adding gate by one for every second shot into it', () => {
    const game = bare()
    game.count = 20
    game.gates.push({ id: 1, z: 30, side: -1, op: '+', value: -10, hits: 0, passed: false })
    r.steer(game, -3)
    for (let n = 0; n < 50; n++) r.step(game, 1 / 30)
    const gate = game.gates[0]!
    expect(gate.hits).toBeGreaterThan(5)
    expect(gate.value).toBe(-10 + Math.floor(gate.hits / r.GATE_HITS))
  })

  it('loses a soldier to every grunt that reaches it, and ends with none left', () => {
    const game = bare()
    game.count = 3
    game.rate = 0
    for (let n = 0; n < 3; n++) game.enemies.push({ id: 100 + n, kind: 'grunt', x: 0, z: 6 + n, hp: 50, maxHp: 50, awake: true, wave: 1, hit: 0 })
    for (let n = 0; n < 90 && !game.over; n++) r.step(game, 1 / 30)
    expect(game.over).toBe(true)
    expect(game.count).toBe(0)
  })

  it('shoots down a swarm in front of it and scores for each', () => {
    const game = bare()
    game.count = 30
    for (let n = 0; n < 10; n++) game.enemies.push({ id: 100 + n, kind: 'grunt', x: (n % 5) - 2, z: 25 + n * 0.3, hp: 1, maxHp: 1, awake: true, wave: 1, hit: 0 })
    for (let n = 0; n < 60; n++) r.step(game, 1 / 30)
    expect(game.kills).toBe(100)
    expect(game.count).toBe(30)
  })

  it('gives what a crate holds once shot open', () => {
    const game = bare()
    game.count = 20
    game.crates.push({ id: 1, x: 2.5, z: 20, hp: 10, maxHp: 10, gift: 'rate', amount: 15, hit: 0 })
    r.steer(game, 2.5)
    for (let n = 0; n < 45; n++) r.step(game, 1 / 30)
    expect(game.rate).toBeCloseTo(1.15)
  })

  it('keeps a plain player going for a while, and swarms outgrow anyone in the end', () => {
    for (const [level, least] of [['easy', 15], ['medium', 10], ['hard', 6]] as const) {
      for (const seed of ['A', 'B', 'C']) {
        const game = r.newGame(seed, level)
        playBot(game, 900)
        expect(game.over, `${level} ${seed}`).toBe(true)
        expect(game.wave, `${level} ${seed}`).toBeGreaterThanOrEqual(least)
      }
    }
  })
})
