import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import ArkGame from '@/games/ark/ArkGame.vue'
import {
  aim, answer, buyStuff, COLUMNS, DT, flee, freePower, jump, leave, newRun, nextSector, order, roomOf, setPower, step, toggleGun, upgrade, upgradeReactor, type Fight, type Run,
} from '@/games/ark/logic'
import { upgradeCost, WEAPONS } from '@/games/ark/ships'
import { SAVE_GAME } from '@/games/registry'
import { playRun } from './arkBot'

const fightOf = (run: Run): Fight => {
  if (run.screen.kind !== 'fight') throw new Error(`no fight but ${run.screen.kind}`)
  return run.screen.fight
}
/** Puts a fight at the first beacon and jumps there. */
function fightAt(run: Run): Fight {
  const next = run.beacons[0]!.links[0]!
  run.beacons[next]!.kind = 'fight'
  run.beacons[next]!.foe = 'reaver'
  jump(run, next)
  return fightOf(run)
}
/** Takes the foe's dodging away: its helm and engines broken, nobody to mend them. */
function sittingDuck(fight: Fight) {
  for (const system of ['helm', 'engines'] as const) fight.foe.systems[system]!.damage = fight.foe.systems[system]!.level
  for (const each of fight.foe.crew) each.room = roomOf(fight.foe, 'oxygen')
}
const seconds = (run: Run, s: number) => {
  for (let i = 0; i < Math.round(s / DT) && run.screen.kind === 'fight'; i++) step(run)
}

describe('Ark Runner', () => {
  it('deals a sector of seven columns from a start to an exit, every beacon reachable, the same for the same seed', () => {
    const run = newRun('K7F3Q2', 'medium')
    expect(run.beacons[0]!.kind).toBe('start')
    expect(run.beacons.at(-1)!.kind).toBe('exit')
    expect(new Set(run.beacons.map(beacon => beacon.col)).size).toBe(COLUMNS)
    expect(run.beacons.some(beacon => beacon.kind === 'store')).toBe(true)
    const seen = new Set([0])
    const queue = [0]
    while (queue.length) for (const next of run.beacons[queue.shift()!]!.links) if (!seen.has(next)) seen.add(next), queue.push(next)
    expect(seen.size).toBe(run.beacons.length)
    expect(newRun('K7F3Q2', 'medium').beacons).toEqual(run.beacons)
    expect(run.ship.crew).toHaveLength(3)
  })

  it('jumps cost fuel and bring the flare closer; a beacon inside it scorches the hull', () => {
    const run = newRun('K7F3Q2', 'medium')
    const next = run.beacons[0]!.links[0]!
    run.beacons[next]!.kind = 'empty'
    const fuel = run.fuel
    jump(run, next)
    expect(run.fuel).toBe(fuel - 1)
    expect(run.front).toBeCloseTo(-0.1)
    const back = 0
    const hp = run.ship.hp
    run.front = 3
    jump(run, back)
    expect(run.ship.hp).toBeLessThanOrEqual(hp - 2)
  })

  it('shares the reactor between systems, and powers a gun only with free weapon bars', () => {
    const run = newRun('K7F3Q2', 'medium')
    const ship = run.ship
    expect(freePower(ship)).toBe(0)
    expect(setPower(ship, 'medbay', 1)).toBe(false)
    expect(setPower(ship, 'engines', -1)).toBe(true)
    expect(setPower(ship, 'medbay', 1)).toBe(true)
    expect(setPower(ship, 'medbay', 1)).toBe(false)
    // Burst (2) and missile (1) fill the three weapon bars; the burst off frees two.
    expect(toggleGun(ship, 0)).toBe(true)
    expect(ship.systems.weapons!.power).toBe(1)
    expect(setPower(ship, 'engines', 1)).toBe(true)
    expect(toggleGun(ship, 0)).toBe(false)
  })

  it('shields stop a laser shot each; a missile flies through', () => {
    const run = newRun('K7F3Q2', 'medium')
    const fight = fightAt(run)
    sittingDuck(fight)
    const foe = fight.foe
    expect(foe.layers).toBe(1)
    const hp = foe.hp
    aim(run, 0, roomOf(foe, 'oxygen'))
    run.ship.guns[0]!.charge = WEAPONS.burst.charge
    toggleGun(run.ship, 1)
    seconds(run, 2)
    // Three shots: the first takes the layer down, two hit.
    expect(foe.hp).toBe(hp - 2)
    expect(foe.layers).toBe(0)
    seconds(run, 2.5)
    expect(foe.layers).toBe(1)
    toggleGun(run.ship, 1)
    aim(run, 1, roomOf(foe, 'oxygen'))
    run.ship.guns[1]!.charge = WEAPONS.missile.charge
    const missiles = run.missiles
    seconds(run, 1.5)
    expect(foe.hp).toBe(hp - 4)
    expect(foe.layers).toBe(1)
    expect(run.missiles).toBe(missiles - 1)
  })

  it('a hit breaks the system in its room; crew walk there and mend it, and put out fires', () => {
    const run = newRun('K7F3Q2', 'medium')
    const fight = fightAt(run)
    for (const gun of fight.foe.guns) gun.on = false
    fight.foe.systems.weapons!.level = 0
    const ship = run.ship
    const medbay = roomOf(ship, 'medbay')
    ship.systems.medbay!.damage = 1
    ship.rooms[medbay]!.fire = 1
    const helper = ship.crew.find(each => each.room === roomOf(ship, 'weapons'))!
    expect(order(ship, helper.id, medbay)).toBe(true)
    expect(helper.path.length).toBeGreaterThan(1)
    seconds(run, 25)
    expect(helper.room).toBe(medbay)
    expect(ship.rooms[medbay]!.fire).toBe(0)
    expect(ship.systems.medbay!.damage).toBe(0)
  })

  it('power cut by damage comes back once the system is mended', () => {
    const run = newRun('K7F3Q2', 'medium')
    fightAt(run)
    const shields = run.ship.systems.shields!
    expect(shields.power).toBe(2)
    shields.damage = 2
    step(run)
    expect(shields.power).toBe(0)
    shields.damage = 0
    step(run)
    expect(shields.power).toBe(2)
  })

  it('charges the jump drive with someone at the helm, and jumps away from a fight', () => {
    const run = newRun('K7F3Q2', 'medium')
    const fight = fightAt(run)
    for (const gun of fight.foe.guns) gun.on = false
    fight.foe.systems.weapons!.level = 0
    expect(flee(run)).toBe(false)
    seconds(run, 30)
    expect(run.ship.ftl).toBe(1)
    expect(flee(run)).toBe(true)
    expect(run.screen.kind).toBe('map')
  })

  it('a foe beaten leaves scrap; the store sells fuel and the shipyard raises systems', () => {
    const run = newRun('K7F3Q2', 'medium')
    const fight = fightAt(run)
    fight.foe.hp = 1
    sittingDuck(fight)
    fight.foe.layers = 0
    fight.foe.systems.shields!.damage = fight.foe.systems.shields!.level
    aim(run, 0, 0)
    run.ship.guns[0]!.charge = WEAPONS.burst.charge
    const scrap = run.scrap
    seconds(run, 2)
    expect(run.screen.kind).toBe('reward')
    expect(run.scrap).toBeGreaterThan(scrap)
    leave(run)
    expect(run.screen.kind).toBe('map')
    run.scrap = 100
    const level = run.ship.systems.shields!.level
    expect(upgrade(run, 'shields')).toBe(true)
    expect(run.ship.systems.shields!.level).toBe(level + 1)
    expect(run.scrap).toBe(100 - upgradeCost('shields', level))
    expect(upgradeReactor(run)).toBe(true)
    run.screen = { kind: 'store' }
    run.beacons[run.at]!.store = { items: [] }
    const fuel = run.fuel
    expect(buyStuff(run, 'fuel')).toBe(true)
    expect(run.fuel).toBe(fuel + 1)
  })

  it('answers events, and moves on to the next sector from the exit', () => {
    const run = newRun('K7F3Q2', 'medium')
    run.screen = { kind: 'event', event: 'trader' }
    const scrap = run.scrap
    const fuel = run.fuel
    answer(run, true)
    expect(run.screen.kind === 'event' && run.screen.done?.key).toBe('boughtFuel')
    expect(run.scrap).toBe(scrap - 12)
    expect(run.fuel).toBe(fuel + 4)
    leave(run)
    run.at = run.beacons.length - 1
    expect(nextSector(run)).toBe(true)
    expect(run.sector).toBe(2)
    expect(run.at).toBe(0)
    expect(run.front).toBe(-1)
  })

  it('a plain captain wins some easy runs, and every run ends', () => {
    let wins = 0
    for (let k = 0; k < 12; k++) {
      const run = playRun(`S${k}X`, 'easy')
      expect(run.screen.kind).toBe('over')
      if (run.screen.kind === 'over' && run.screen.won) wins++
    }
    expect(wins).toBeGreaterThan(0)
    const hard = playRun('S1X', 'hard')
    expect(hard.screen.kind).toBe('over')
  }, 60_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('jumps from the map, and shows a fight paused with power, guns and crew', async () => {
      const run = newRun('K7F3Q2', 'easy')
      const next = run.beacons[0]!.links[0]!
      run.beacons[next]!.kind = 'fight'
      const saved: Run[] = []
      const wrapper = mount(ArkGame, {
        props: { seed: 'K7F3Q2', level: 'easy', language: 'en' },
        global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: run, save: (state: Run) => saved.push(structuredClone(state)) } } },
      })
      expect(wrapper.findAll('[data-beacon]').length).toBe(run.beacons.length)
      await wrapper.get(`[data-beacon="${next}"]`).trigger('click')
      expect(wrapper.find('[data-fight]').exists()).toBe(true)
      expect(wrapper.find('[data-resume]').exists()).toBe(true)
      expect(wrapper.findAll('[data-gun]')).toHaveLength(2)
      expect(wrapper.findAll('[data-crew-chip]')).toHaveLength(3)
      expect(saved.at(-1)!.fuel).toBe(15)
      // Aim the first gun at the foe's first room.
      await wrapper.get('[data-aim="0"]').trigger('click')
      await wrapper.get('[data-ship="foe"] [data-room="0"]').trigger('click')
      expect(run.ship.guns[0]!.target).toBe(0)
      // Send a crew member to the medbay.
      const id = run.ship.crew[0]!.id
      await wrapper.get(`[data-crew-chip="${id}"]`).trigger('click')
      await wrapper.get(`[data-ship="me"] [data-room="${roomOf(run.ship, 'medbay')}"]`).trigger('click')
      expect(run.ship.crew[0]!.path.length).toBeGreaterThan(0)
      // Power moves with the arrows.
      await wrapper.get('[data-down="engines"]').trigger('click')
      expect(run.ship.systems.engines!.power).toBe(0)
      wrapper.unmount()
    })
  })
})
