import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import BoroughGame from '@/games/borough/BoroughGame.vue'
import { build, costAt, coverage, demand, GOALS, month, needs, newTown, totals, W } from '@/games/borough/logic'
import { playPlan } from './boroughPlan'

const at = (x: number, y: number) => y * W + x

describe('Little Borough', () => {
  it('starts with grass, a river, woods and the road in from the left', () => {
    const town = newTown('A1', 'medium')
    expect(town.tiles[at(0, 7)]!.kind).toBe('road')
    expect(town.tiles.some(tile => tile.kind === 'water')).toBe(true)
    expect(town.money).toBe(GOALS.medium.money)
  })

  it('charges for building, more on woods, and a bridge over water', () => {
    const town = newTown('A1', 'medium')
    const water = town.tiles.findIndex(tile => tile.kind === 'water')
    expect(costAt(town, water, 'home')).toBeUndefined()
    expect(costAt(town, water, 'road')).toBe(90)
    const before = town.money
    expect(build(town, at(4, 7), 'road')).toBe(true)
    expect(town.money).toBe(before - 10)
    expect(build(town, water, 'road')).toBe(true)
    expect(town.tiles[water]).toEqual({ kind: 'road', level: 1 })
    build(town, water, 'clear')
    expect(town.tiles[water]!.kind).toBe('water')
  })

  it('grows a lot only with a road, power and (past its first step) water', () => {
    const town = newTown('A1', 'easy')
    for (let x = 4; x < 8; x++) build(town, at(x, 7), 'road')
    build(town, at(5, 6), 'works')
    expect(needs(town, at(5, 6))).toEqual({ road: true, power: false, water: false })
    build(town, at(5, 4), 'power')
    build(town, at(6, 4), 'pump')
    coverage(town)
    expect(needs(town, at(5, 6))).toEqual({ road: true, power: true, water: true })
    for (let m = 0; m < 24; m++) month(town)
    expect(town.tiles[at(5, 6)]!.level).toBeGreaterThan(0)
  })

  it('wants homes when there are jobs, and work when there are people', () => {
    const town = newTown('A1', 'easy')
    const quiet = demand(town)
    expect(quiet.works).toBeGreaterThan(0)
    town.tiles[at(5, 5)] = { kind: 'works', level: 3 }
    expect(demand(town).home).toBeGreaterThan(quiet.home)
  })

  it('goes bankrupt after a year in debt', () => {
    const town = newTown('A1', 'easy')
    town.money = -5000
    for (let m = 0; m < 12; m++) month(town)
    expect(town.over).toBe('lost')
  })

  it('can be won on easy by a plain plan in good time', () => {
    const town = newTown('B2', 'easy')
    playPlan(town, GOALS.easy.years * 12)
    expect(town.over).toBe('won')
    expect(town.month).toBeLessThan(60)
    expect(totals(town).people).toBeGreaterThanOrEqual(GOALS.easy.people)
  })

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('builds by tap and drag, and lets the months pass', async () => {
      const wrapper = mount(BoroughGame, { props: { seed: 'A1', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
      expect(wrapper.get('[data-date]').text()).toContain('Year 1, month 1')
      await wrapper.get(`[data-tile="${at(4, 7)}"]`).trigger('pointerdown')
      await wrapper.get(`[data-tile="${at(5, 7)}"]`).trigger('pointerenter')
      await wrapper.get('svg').trigger('pointerup')
      expect(wrapper.get(`[data-tile="${at(5, 7)}"]`).attributes('data-kind')).toBe('road')
      await wrapper.get('[data-tool="home"]').trigger('click')
      await wrapper.get(`[data-tile="${at(5, 6)}"]`).trigger('pointerdown')
      expect(wrapper.get(`[data-tile="${at(5, 6)}"]`).attributes('data-kind')).toBe('home')
      await vi.advanceTimersByTimeAsync(2300)
      expect(wrapper.get('[data-date]').text()).toContain('month 2')
      await wrapper.get('[data-speed="0"]').trigger('click')
      await vi.advanceTimersByTimeAsync(5000)
      expect(wrapper.get('[data-date]').text()).toContain('month 2')
      wrapper.unmount()
    })
  })
})
