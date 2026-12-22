import { describe, expect, it } from 'vitest'
import * as v from '@/games/vault/logic'

/** Runs [game] for [seconds], the bot playing every few seconds. */
function play(game: v.Game, seconds: number) {
  for (let t = 0; t < seconds && !game.over; t++) {
    v.step(game, 1)
    game.events.length = 0
    if (t % 3 === 0) v.botTurn(game)
  }
}
/** Runs [game] for [seconds] with nobody playing, keeping what happened. */
function idle(game: v.Game, seconds: number) {
  for (let t = 0; t < seconds && !game.over; t++) v.step(game, 1)
}
const quiet = (game: v.Game) => {
  // No dangers for the time of a test.
  game.nextFire = game.nextGnawers = game.nextRaid = 1e9
  return game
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
    const game = quiet(v.newGame('SEED', 'medium'))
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
    const game = quiet(v.newGame('SEED', 'medium'))
    const pump = game.rooms.find(room => room.kind === 'water')!
    pump.progress = 1
    const acorns = game.stock.acorns
    for (let t = 0; t < 30; t++) v.step(game, 1)
    expect(pump.progress).toBeLessThan(1)
    expect(game.events.some(e => e.kind === 'auto')).toBe(true)
    expect(game.stock.acorns).toBe(acorns)
  })

  it('needs twigs and pebbles besides acorns to build and upgrade', () => {
    const game = quiet(v.newGame('SEED', 'medium'))
    game.stock.acorns = 1000
    game.stock.twigs = 0
    expect(v.build(game, 1, 2, 'lounge')).toBe(false)
    game.stock.twigs = 100
    game.stock.pebbles = 100
    expect(v.build(game, 1, 2, 'lounge')).toBe(true)
    expect(v.build(game, 1, 2, 'garden')).toBe(false)
    expect(v.build(game, 2, 0, 'garden')).toBe(false)
    const lounge = v.roomAt(game, 1, 2)!
    expect(v.upgrade(game, lounge)).toBe(true)
    expect(lounge.level).toBe(2)
    game.stock.pebbles = 0
    expect(v.upgrade(game, lounge)).toBe(false)
    expect(game.stock.twigs).toBeLessThan(100)
  })

  it('digs a new floor with diggers, which brings pebbles', () => {
    const game = quiet(v.newGame('SEED', 'easy'))
    const digger = game.critters.find(c => c.room === undefined)!
    expect(v.assign(game, digger, v.DIG)).toBe(true)
    const pebbles = game.stock.pebbles
    for (let t = 0; t < 600 && game.floors === 2; t++) v.step(game, 1)
    expect(game.floors).toBe(3)
    expect(game.stock.pebbles).toBeGreaterThan(pebbles)
    expect(digger.room).toBeUndefined()
    expect(game.goals).toContain('dig')
  })

  it('sends explorers out for materials, and they bring them home when called back', () => {
    const game = quiet(v.newGame('SEED', 'easy'))
    const explorer = game.critters.find(c => c.room === undefined)!
    expect(v.assign(game, explorer, v.OUT)).toBe(true)
    for (let t = 0; t < 80; t++) v.step(game, 1)
    expect(explorer.health).toBeLessThan(100)
    const found = explorer.trip!.twigs + explorer.trip!.acorns
    expect(found).toBeGreaterThan(0)
    const twigs = game.stock.twigs
    expect(v.callBack(game, explorer)).toBe(true)
    for (let t = 0; t < 40; t++) v.step(game, 1)
    expect(explorer.room).toBeUndefined()
    expect(game.stock.twigs).toBeGreaterThanOrEqual(twigs + (found ? 0 : 1))
    expect(game.goals).toContain('explore')
  })

  it('loses an explorer who stays out too long, with all they carry', () => {
    const game = quiet(v.newGame('SEED', 'hard'))
    const explorer = game.critters.find(c => c.room === undefined)!
    v.assign(game, explorer, v.OUT)
    for (let t = 0; t < 3000 && game.critters.includes(explorer); t++) v.step(game, 1)
    expect(game.critters).not.toContain(explorer)
    expect(game.counts.lost).toBe(1)
  })

  it('keeps to the seats of a room', () => {
    const game = v.newGame('SEED', 'medium')
    const power = game.rooms.find(room => room.kind === 'power')!
    const others = game.critters.filter(c => c.room !== power.id)
    expect(v.assign(game, others[0]!, power)).toBe(true)
    expect(v.assign(game, others[1]!, power)).toBe(false)
    expect(v.workers(game, power)).toHaveLength(2)
  })

  it('has fires that stop a room and hurt its workers until beaten down', () => {
    const game = quiet(v.newGame('SEED', 'medium'))
    const power = game.rooms.find(room => room.kind === 'power')!
    const worker = v.workers(game, power)[0]!
    power.fire = 1
    power.progress = 0.5
    v.step(game, 1)
    expect(power.progress).toBeLessThan(0.5)
    expect(worker.health).toBeLessThan(100)
    while (power.fire > 0) v.tapRoom(game, power)
    expect(game.counts.douses).toBe(1)
    expect(game.goals).toContain('fireOut')
  })

  it('has gnawers that fight the workers of a room, and taps hit them', () => {
    const game = quiet(v.newGame('SEED', 'medium'))
    const garden = game.rooms.find(room => room.kind === 'garden')!
    garden.foes.push({ kind: 'gnawer', hp: 12, max: 12 }, { kind: 'gnawer', hp: 12, max: 12 })
    v.step(game, 1)
    expect(v.workers(game, garden)[0]!.health).toBeLessThan(100)
    for (let i = 0; i < 6 && garden.foes.length; i++) v.tapRoom(game, garden)
    expect(garden.foes).toHaveLength(0)
    expect(game.counts.beaten).toBe(2)
  })

  it('lets bandits batter the gate, then go in and take acorns, unless guards drive them off', () => {
    const lone = quiet(v.newGame('SEED', 'medium'))
    lone.nextRaid = 0
    v.step(lone, 1)
    expect(lone.raid).toBe(true)
    // Nobody at the door: they break it and go in, taking what they find where nobody stands.
    for (const c of lone.critters) c.room = undefined
    idle(lone, 200)
    expect(lone.events.some(e => e.kind === 'broken')).toBe(true)
    expect(lone.events.some(e => e.kind === 'stolen')).toBe(true)

    const guarded = quiet(v.newGame('SEED', 'medium'))
    const door = guarded.rooms.find(room => room.kind === 'door')!
    for (const c of guarded.critters.slice(0, 3)) {
      c.room = undefined
      c.sling = 2
      v.assign(guarded, c, door)
    }
    guarded.nextRaid = 0
    for (let t = 0; t < 120 && (guarded.raid || t === 0); t++) v.step(guarded, 1)
    expect(guarded.raid).toBe(false)
    expect(guarded.counts.repelled).toBe(1)
    expect(guarded.goals).toContain('repel')
  })

  it('makes a critter faint at no health, lost without a bandage in time, and brought round with one', () => {
    const game = quiet(v.newGame('SEED', 'medium'))
    const [a, b] = game.critters
    a!.health = 0.5
    b!.health = 0.5
    game.stock.food = 0
    v.step(game, 3)
    expect(a!.down).toBeDefined()
    expect(b!.down).toBeDefined()
    expect(v.assign(game, a!, undefined)).toBe(false)
    expect(v.bandage(game, a!)).toBe(true)
    expect(a!.down).toBeUndefined()
    expect(a!.health).toBeGreaterThan(30)
    game.stock.food = 100
    game.stock.bandages = 0
    for (let t = 0; t < v.FAINT + 2; t++) v.step(game, 1)
    expect(game.critters).not.toContain(b)
    expect(game.critters).toContain(a)
  })

  it('makes bandages in an infirmary, which bandages fainted critters by itself', () => {
    const game = quiet(v.newGame('SEED', 'medium'))
    Object.assign(game.stock, { acorns: 500, twigs: 50, pebbles: 50, food: 100, bandages: 0 })
    expect(v.build(game, 1, 2, 'infirmary')).toBe(true)
    const infirmary = v.roomAt(game, 1, 2)!
    const nurse = game.critters.find(c => c.room === undefined)!
    v.assign(game, nurse, infirmary)
    for (let t = 0; t < 600 && game.stock.bandages === 0; t++) {
      v.step(game, 1)
      if (infirmary.progress >= 1) v.tapRoom(game, infirmary)
    }
    expect(game.stock.bandages).toBeGreaterThan(0)
    const patient = game.critters.find(c => c.id !== nurse.id)!
    patient.health = 0.1
    patient.down = 0
    v.step(game, 1)
    expect(patient.down).toBeUndefined()
  })

  it('arms critters with slingshots from the workshop, and they hit harder', () => {
    const game = quiet(v.newGame('SEED', 'medium'))
    const critter = game.critters[0]!
    expect(v.arm(game, critter)).toBe(false)
    const before = v.attackOf(critter)
    game.stock.slings = 1
    expect(v.arm(game, critter)).toBe(true)
    expect(v.attackOf(critter)).toBeGreaterThan(before)
    expect(game.goals).toContain('arm')
  })

  it('lets a newcomer in only while there is a bed, and hats raise a talent', () => {
    const game = v.newGame('SEED', 'medium')
    const knock = () => (game.visitor = { name: 1, fur: 2, talents: { strong: 1, handy: 1, green: 1, cheery: 1, crafty: 1 }, wait: 0 })
    knock()
    expect(v.letIn(game)).toBeDefined()
    while (game.critters.length < v.beds(game)) {
      knock()
      v.letIn(game)
    }
    knock()
    expect(v.letIn(game)).toBeUndefined()
    const critter = game.critters.at(-1)!
    game.hats.push('hardhat')
    expect(v.wearHat(game, critter, 'hardhat')).toBe(true)
    expect(v.talentOf(critter, 'strong')).toBe(3)
  })

  it('is lost when nobody looks after it', () => {
    for (const level of ['medium', 'hard'] as const) {
      const game = v.newGame('IDLE', level)
      idle(game, 3600)
      expect(game.over).toBe(true)
      expect(game.events.some(e => e.kind === 'over')).toBe(true)
    }
  })

  it('can be grown to a big vault by a careful player on medium, slowly, losing nobody', () => {
    const game = v.newGame('GROW', 'medium')
    play(game, 1200)
    expect(game.critters.length).toBeLessThan(20)
    play(game, 6000)
    expect(game.over).toBe(false)
    expect(game.critters.length).toBeGreaterThanOrEqual(30)
    expect(v.allDone(game)).toBe(true)
    expect(game.counts.repelled).toBeGreaterThan(3)
    expect(game.counts.fires).toBeGreaterThan(5)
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
