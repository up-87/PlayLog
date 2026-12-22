import { describe, expect, it } from 'vitest'
import * as v from '@/games/vault/logic'

/** Runs [game] for [seconds], the bot playing every few seconds. */
function play(game: v.Game, seconds: number) {
  for (let t = 0; t < seconds; t++) {
    v.step(game, 1)
    game.events.length = 0
    if (t % 3 === 0) v.botTurn(game)
  }
}

describe('Snug Vault', () => {
  it('starts the same for the same seed and level, with four critters and the first rooms', () => {
    const a = v.newGame('SEED', 'medium')
    const b = v.newGame('SEED', 'medium')
    expect(a).toEqual(b)
    expect(a.critters).toHaveLength(4)
    expect(a.rooms.map(room => room.kind).sort()).toEqual(['beds', 'door', 'garden', 'power', 'water'])
    expect(v.newGame('OTHER', 'medium').critters.map(c => c.name)).not.toEqual(a.critters.map(c => c.name))
  })

  it('fills a batch while someone works, waits for a tap, and gathers it with acorns', () => {
    const game = v.newGame('SEED', 'medium')
    const garden = game.rooms.find(room => room.kind === 'garden')!
    game.stock.food = 10
    while (garden.progress < 1) v.step(game, 0.5)
    const acorns = game.stock.acorns
    const food = game.stock.food
    expect(v.tapRoom(game, garden)).toBe(true)
    expect(game.stock.food).toBeGreaterThan(food)
    expect(game.stock.acorns).toBe(acorns + 2)
    expect(garden.progress).toBe(0)
  })

  it('lets a batch left alone be gathered by the workers, without acorns', () => {
    const game = v.newGame('SEED', 'medium')
    const pump = game.rooms.find(room => room.kind === 'water')!
    pump.progress = 1
    const acorns = game.stock.acorns
    for (let t = 0; t < 30; t++) v.step(game, 1)
    expect(pump.progress).toBeLessThan(1)
    expect(game.events.some(e => e.kind === 'auto')).toBe(true)
    expect(game.stock.acorns).toBe(acorns)
  })

  it('builds, upgrades and digs for acorns, and refuses without them', () => {
    const game = v.newGame('SEED', 'medium')
    game.stock.acorns = 1000
    expect(v.build(game, 1, 2, 'lounge')).toBe(true)
    expect(v.build(game, 1, 2, 'garden')).toBe(false)
    expect(v.build(game, 2, 0, 'garden')).toBe(false)
    expect(v.dig(game)).toBe(true)
    expect(v.build(game, 2, 0, 'garden')).toBe(true)
    const lounge = v.roomAt(game, 1, 2)!
    expect(v.upgrade(game, lounge)).toBe(true)
    expect(lounge.level).toBe(2)
    game.stock.acorns = 0
    expect(v.upgrade(game, lounge)).toBe(false)
    expect(game.goals).toEqual(expect.arrayContaining(['lounge', 'dig', 'upgrade', 'garden']))
  })

  it('keeps to the seats of a room', () => {
    const game = v.newGame('SEED', 'medium')
    const power = game.rooms.find(room => room.kind === 'power')!
    const others = game.critters.filter(c => c.room !== power.id)
    expect(v.assign(game, others[0]!, power)).toBe(true)
    expect(v.assign(game, others[1]!, power)).toBe(false)
    expect(v.workers(game, power)).toHaveLength(2)
  })

  it('shoos dust bunnies by tapping, and a room with bunnies stands still', () => {
    const game = v.newGame('SEED', 'medium')
    const garden = game.rooms.find(room => room.kind === 'garden')!
    garden.bunnies = 2
    garden.progress = 0.5
    v.step(game, 0.1)
    expect(garden.progress).toBe(0.5)
    v.tapRoom(game, garden)
    v.tapRoom(game, garden)
    expect(garden.bunnies).toBe(0)
    expect(game.counts.shooed).toBe(2)
  })

  it('lets a newcomer in only while there is a bed, and hats raise a talent', () => {
    const game = v.newGame('SEED', 'medium')
    game.visitor = { name: 1, fur: 2, talents: { strong: 1, handy: 1, green: 1, cheery: 1, crafty: 1 }, wait: 0 }
    expect(v.letIn(game)).toBeDefined()
    while (game.critters.length < v.beds(game)) {
      game.visitor = { name: 1, fur: 2, talents: { strong: 1, handy: 1, green: 1, cheery: 1, crafty: 1 }, wait: 0 }
      v.letIn(game)
    }
    game.visitor = { name: 1, fur: 2, talents: { strong: 1, handy: 1, green: 1, cheery: 1, crafty: 1 }, wait: 0 }
    expect(v.letIn(game)).toBeUndefined()
    const critter = game.critters.at(-1)!
    game.hats.push('hardhat')
    expect(v.wearHat(game, critter, 'hardhat')).toBe(true)
    expect(v.talentOf(critter, 'strong')).toBe(3)
  })

  it('makes critters glum without food and water, and never loses one', () => {
    const game = v.newGame('SEED', 'medium')
    game.stock.food = 0
    game.stock.water = 0
    for (let t = 0; t < 600; t++) v.step(game, 1)
    expect(game.critters).toHaveLength(4)
    expect(v.averageMood(game)).toBeLessThan(20)
  })

  it('can be grown to a full vault by a plain player on medium, slowly', () => {
    const game = v.newGame('GROW', 'medium')
    play(game, 1200)
    expect(game.critters.length).toBeLessThan(30)
    play(game, 6000)
    expect(game.critters.length).toBe(v.MAX_CRITTERS)
    expect(v.allDone(game)).toBe(true)
  })

  it('keeps as plain data', () => {
    const game = v.newGame('SEED', 'hard')
    play(game, 300)
    const copy = JSON.parse(JSON.stringify(game)) as v.Game
    v.step(copy, 1)
    v.step(game, 1)
    expect(copy.rng).toBe(game.rng)
  })
})
