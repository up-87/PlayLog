import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import BrawlGame from '@/games/brawl/BrawlGame.vue'
import { battle, buyToy, levelOf, moveToy, newGame, rivalTeam, TOYS, type Toy, type ToyId } from '@/games/brawl/logic'
import { Random } from '@/games/random'
import { playGame } from './brawlBot'

let uid = 1
const toy = (id: ToyId, attack?: number, hp?: number): Toy => ({ uid: uid++, id, attack: attack ?? TOYS[id].attack, hp: hp ?? TOYS[id].hp, copies: 1 })

describe('Toybox Brawl', () => {
  it('buys toys into slots and merges copies into levels', () => {
    const game = newGame('K7F3Q2', 'medium')
    game.shop = ['block', 'block', 'block']
    game.gold = 99
    expect(buyToy(game, 0, 0)).toBe(true)
    expect(buyToy(game, 1, 0)).toBe(true)
    expect(buyToy(game, 2, 0)).toBe(true)
    const block = game.team[0]!
    expect(block.copies).toBe(3)
    expect(levelOf(block)).toBe(2)
    expect(block.attack).toBe(TOYS.block.attack + 2)
    game.shop = ['car']
    expect(buyToy(game, 0, 0)).toBe(false)
    expect(buyToy(game, 0, 3)).toBe(true)
    moveToy(game, 3, 0)
    expect(game.team[0]!.id).toBe('car')
    expect(game.team[3]!.id).toBe('block')
  })

  it('front toys trade blows until one side is gone', () => {
    const { outcome, frames } = battle([toy('block', 1, 4)], [toy('car', 4, 2)], new Random('x'))
    expect(outcome).toBe('lost')
    expect(frames.length).toBeGreaterThan(1)
    expect(battle([toy('car', 4, 2)], [toy('car', 4, 2)], new Random('x')).outcome).toBe('draw')
  })

  it('tricks fire: a falling teddy feeds the toy behind, a dragon singes every foe', () => {
    const teddy = toy('teddy', 1, 1)
    const block = toy('block', 1, 4)
    const { frames } = battle([teddy, block], [toy('car', 5, 1), toy('block', 1, 9)], new Random('x'))
    const after = frames[1]!.lines[0]
    expect(after[0]!.uid).toBe(block.uid)
    expect(after[0]!.attack).toBe(2)
    const singed = battle([toy('dragon')], [toy('block', 1, 4), toy('block', 1, 4)], new Random('x')).frames[1]!
    expect(singed.lines[1].map(each => each.hp)).toEqual([3, 3])
  })

  it('rivals grow stronger round by round, the same for the same seed', () => {
    const early = rivalTeam('K7F3Q2', 'medium', 1)
    const late = rivalTeam('K7F3Q2', 'medium', 8)
    const power = (team: Toy[]) => team.reduce((sum, each) => sum + each.attack + each.hp, 0)
    expect(power(late)).toBeGreaterThan(power(early))
    expect(rivalTeam('K7F3Q2', 'medium', 8)).toEqual(late)
  })

  it('a plain player sometimes becomes champion on easy, and every game ends', () => {
    let won = 0
    for (let k = 0; k < 10; k++) {
      const game = playGame(newGame(`T${k}`, 'easy'))
      expect(game.over).toBe(true)
      if (game.wins >= 10) won++
    }
    expect(won).toBeGreaterThan(1)
  }, 30_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('buys a toy, fights, and comes back to a new round', async () => {
      const wrapper = mount(BrawlGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
      expect(wrapper.get('[data-fight]').attributes('disabled')).toBeDefined()
      await wrapper.get('[data-shop="0"]').trigger('click')
      expect(wrapper.get('[data-info]').text()).not.toBe('')
      await wrapper.get('[data-slot="0"]').trigger('click')
      expect(wrapper.find('[data-slot="0"] [data-toy]').exists()).toBe(true)
      expect(wrapper.get('[data-gold]').text()).toContain('7')
      await wrapper.get('[data-fight]').trigger('click')
      expect(wrapper.find('[data-battle]').exists()).toBe(true)
      await vi.advanceTimersByTimeAsync(20_000)
      expect(wrapper.find('[data-outcome]').exists()).toBe(true)
      await wrapper.get('[data-battle]').trigger('click')
      expect(wrapper.get('[data-gold]').text()).toContain('10')
      expect(wrapper.text()).toContain('Round 2')
      wrapper.unmount()
    })
  })
})
