import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import DominoesGame from '@/games/dominoes/DominoesGame.vue'
import { ALL_TILES, computerPlay, deal, draw, ends, lay, mustDraw, pass, playsOf, roundOver, sidesFor, type Round, type Tile } from '@/games/dominoes/logic'

const roundWith = (hands: [Tile[], Tile[]], line: Round['line'] = [], boneyard: Tile[] = []): Round => ({ hands, boneyard, line, turn: 0, passes: 0, lacks: [[], []], block: false })

describe('Dominoes', () => {
  it('has 28 tiles and deals seven each', () => {
    expect(ALL_TILES).toHaveLength(28)
    const round = deal(new Random('A'), false)
    expect(round.hands[0]).toHaveLength(7)
    expect(round.hands[1]).toHaveLength(7)
    expect(round.boneyard).toHaveLength(14)
  })

  it('lays a tile turned to match either end', () => {
    let round = roundWith([[[3, 5], [5, 6]], [[1, 3], [2, 2]]])
    round = lay(round, { tile: [3, 5], side: 'right' })
    expect(ends(round)).toEqual([3, 5])
    expect(sidesFor(round, [1, 3])).toEqual(['left'])
    round = lay(round, { tile: [1, 3], side: 'left' })
    expect(ends(round)).toEqual([1, 5])
    round = lay(round, { tile: [5, 6], side: 'right' })
    expect(ends(round)).toEqual([1, 6])
    expect(round.line.map(laid => [laid.left, laid.right])).toEqual([[1, 3], [3, 5], [5, 6]])
  })

  it('scores the other’s pips for going out, and the difference when blocked', () => {
    const out = roundOver(roundWith([[], [[6, 6], [1, 2]]]))
    expect(out).toEqual({ winner: 0, points: 15, blocked: false })
    const blocked = { ...roundWith([[[0, 1]], [[4, 4]]]), passes: 2 }
    expect(roundOver(blocked)).toEqual({ winner: 0, points: 7, blocked: true })
  })

  it('draws when it can’t play, and notes the numbers it lacked', () => {
    let round = roundWith([[[0, 0]], [[1, 1]]], [{ tile: [5, 6], left: 5, right: 6 }], [[2, 6]])
    expect(playsOf(round)).toHaveLength(0)
    expect(mustDraw(round)).toBe(true)
    round = draw(round)
    expect(round.lacks[0]).toEqual([5, 6])
    expect(playsOf(round)).toHaveLength(1)
    round = pass({ ...round, boneyard: [] })
    expect(round.turn).toBe(1)
  })

  it('leaves an end the other lacks, on hard', () => {
    const round: Round = { ...roundWith([[[2, 4], [2, 3]], [[0, 0]]], [{ tile: [2, 2], left: 2, right: 2 }]), lacks: [[], [4]] }
    expect(computerPlay(round, 'hard', new Random('X'))?.tile).toEqual([2, 4])
  })

  it('plays whole rounds bot against bot', () => {
    const random = new Random('R')
    for (let game = 0; game < 20; game++) {
      let round = deal(random, game % 2 === 1)
      for (let move = 0; move < 200 && !roundOver(round); move++) {
        const play = computerPlay(round, 'hard', random)
        if (play) round = lay(round, play)
        else if (mustDraw(round)) round = draw(round)
        else round = pass(round)
      }
      expect(roundOver(round)).toBeDefined()
    }
  })

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      sessionStorage.clear()
      localStorage.clear()
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('hides the hand between turns on one device and lays a tile', async () => {
      const wrapper = mount(DominoesGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-mode="local"]').trigger('click')
      expect(wrapper.find('[data-curtain]').exists()).toBe(true)
      expect(wrapper.find('[data-tile]').exists()).toBe(false)
      await wrapper.get('[data-show-hand]').trigger('click')
      const tiles = wrapper.findAll('[data-tile]')
      expect(tiles).toHaveLength(7)
      await tiles[0]!.trigger('click')
      expect(wrapper.findAll('[data-line] rect').length).toBeGreaterThan(0)
      expect(wrapper.find('[data-curtain]').exists()).toBe(true)
      wrapper.unmount()
    })
  })
})
