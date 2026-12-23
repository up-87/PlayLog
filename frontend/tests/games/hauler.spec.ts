import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import HaulerGame from '@/games/hauler/HaulerGame.vue'
import { buy, DAYS, fly, GOALS, newGame, price, sell, trip, upgrade, used, worth } from '@/games/hauler/logic'
import { playGame } from './haulerBot'

describe('Star Hauler', () => {
  it('lays out eight planets apart, three with shipyards, the same for the same seed', () => {
    const game = newGame('K7F3Q2', 'medium')
    expect(game.planets).toHaveLength(8)
    expect(game.planets.filter(each => each.shipyard)).toHaveLength(3)
    expect(game.planets[game.at]!.shipyard).toBe(true)
    expect(newGame('K7F3Q2', 'medium').planets).toEqual(game.planets)
  })

  it('buying pushes a price up, selling brings credits back a little lower', () => {
    const game = newGame('K7F3Q2', 'medium')
    const before = price(game, game.at, 'grain')
    expect(buy(game, 'grain', 10)).toBe(10)
    expect(used(game)).toBe(10)
    expect(price(game, game.at, 'grain')).toBeGreaterThan(before)
    const credits = game.credits
    sell(game, 'grain', 10)
    expect(game.cargo.grain).toBe(0)
    expect(game.credits).toBeGreaterThan(credits)
    expect(game.credits).toBeLessThan(1000)
  })

  it('the hold limits buying, and a shipyard sells a bigger one', () => {
    const game = newGame('K7F3Q2', 'medium')
    game.credits = 100000
    expect(buy(game, 'grain', 50)).toBe(20)
    const credits = game.credits
    upgrade(game, 'hold')
    expect(game.ship.hold).toBe(35)
    expect(game.credits).toBe(credits - 2000)
  })

  it('flying costs days and fuel, and the run ends after the last day', () => {
    const game = newGame('K7F3Q2', 'medium')
    const to = game.at === 0 ? 1 : 0
    const { days, fuel } = trip(game, to)
    fly(game, to)
    expect(game.at).toBe(to)
    expect(game.day).toBe(1 + days)
    expect(game.ship.fuel).toBe(20 - fuel)
    const done = playGame(newGame('K7F3Q2', 'easy'))
    expect(done.over).toBe(true)
    expect(done.day).toBe(DAYS)
  })

  it('a plain trader often reaches the easy goal', () => {
    let reached = 0
    for (let k = 0; k < 10; k++) if (worth(playGame(newGame(`T${k}`, 'easy'))) >= GOALS.easy) reached++
    expect(reached).toBeGreaterThan(2)
  }, 30_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('buys, picks a planet, flies there and sells', async () => {
      const wrapper = mount(HaulerGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-buy="grain"]').trigger('click')
      await wrapper.get('[data-buy="grain"]').trigger('click')
      expect(wrapper.get('[data-sell="grain"]').attributes('disabled')).toBeUndefined()
      const at = Number(wrapper.find('[data-planet]').attributes('data-planet'))
      const other = wrapper.findAll('[data-planet]').find(each => Number(each.attributes('data-planet')) !== at && each.find('circle[stroke="#ffd23f"]').exists() === false)!
      await other.trigger('click')
      expect(wrapper.find('[data-fly]').exists()).toBe(true)
      await wrapper.get('[data-fly]').trigger('click')
      await vi.advanceTimersByTimeAsync(1000)
      expect(wrapper.get('[data-day]').text()).not.toContain('Day 1/')
      await wrapper.get('[data-sell-all="grain"]').trigger('click')
      expect(wrapper.get('[data-sell="grain"]').attributes('disabled')).toBeDefined()
      wrapper.unmount()
    })
  })
})
