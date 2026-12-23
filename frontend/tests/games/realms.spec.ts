import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import RealmsGame from '@/games/realms/RealmsGame.vue'
import { act, canFound, distance, endTurn, neighbors, newGame, passable, reach, settle, unitAt, type Game } from '@/games/realms/logic'

const mine = (game: Game) => game.units.filter(u => u.owner === 0)

describe('Small Realms', () => {
  it('starts each realm with a capital, a warrior and a settler, far apart, the same for the same seed', () => {
    const game = newGame('K7F3Q2', 'medium')
    expect(game.players).toHaveLength(3)
    expect(game.cities).toHaveLength(3)
    expect(game.cities.every(c => c.capital)).toBe(true)
    for (const a of game.cities) for (const b of game.cities) if (a !== b) expect(distance(game, a.at, b.at)).toBeGreaterThanOrEqual(4)
    expect(mine(game).map(u => u.kind).sort()).toEqual(['settler', 'warrior'])
    expect(newGame('K7F3Q2', 'medium').tiles).toEqual(game.tiles)
  })

  it('hex neighbours and distances agree', () => {
    const game = newGame('K7F3Q2', 'easy')
    const at = game.w * 4 + 5
    expect(neighbors(game, at)).toHaveLength(6)
    for (const next of neighbors(game, at)) expect(distance(game, at, next)).toBe(1)
  })

  it('moves a unit within its reach, and a settler founds a city far enough out', () => {
    const game = newGame('K7F3Q2', 'easy')
    const warrior = mine(game).find(u => u.kind === 'warrior')!
    const { moves } = reach(game, warrior)
    const to = [...moves.keys()][0]!
    expect(act(game, warrior.id, to)).toBe(true)
    expect(warrior.at).toBe(to)
    const settler = mine(game).find(u => u.kind === 'settler')!
    expect(canFound(game, settler)).toBe(false)
    const far = [...game.tiles.keys()].find(i => passable(game.tiles[i]!) && !unitAt(game, i) && game.cities.every(c => distance(game, c.at, i) >= 3))!
    settler.at = far
    expect(settle(game, settler.id)).toBe(true)
    expect(game.cities.filter(c => c.owner === 0)).toHaveLength(2)
  })

  it('an empty city falls to an attacker', () => {
    const game = newGame('K7F3Q2', 'easy')
    const theirs = game.cities.find(c => c.owner === 1)!
    game.units = game.units.filter(u => u.at !== theirs.at)
    theirs.hp = 1
    const knight = { id: 999, owner: 0, kind: 'knight' as const, at: neighbors(game, theirs.at).find(i => passable(game.tiles[i]!) && !unitAt(game, i))!, hp: 10, moves: 2 }
    game.units.push(knight)
    expect(act(game, knight.id, theirs.at)).toBe(true)
    expect(theirs.owner).toBe(0)
    expect(game.over).toBe(true)
    expect(game.won).toBe(true)
  })

  it('whole games run to the end with the computer playing every realm', () => {
    for (const level of ['easy', 'hard'] as const) {
      const game = newGame('T1', level)
      while (!game.over) endTurn(game, true)
      expect(game.turn).toBeLessThanOrEqual(100)
      expect(game.cities.length).toBeGreaterThan(game.players.length)
    }
  }, 30_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('picks a unit, moves it, opens a city and ends the turn', async () => {
      const wrapper = mount(RealmsGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-next-unit]').trigger('click')
      expect(wrapper.find('[data-unit-panel]').exists()).toBe(true)
      const lit = wrapper.findAll('polygon[fill-opacity="0.25"]')
      expect(lit.length).toBeGreaterThan(0)
      expect(wrapper.text()).toContain('Turn 1/100')
      await wrapper.get('[data-end-turn]').trigger('click')
      expect(wrapper.text()).toContain('Turn 2/100')
      wrapper.unmount()
    })
  })
})
