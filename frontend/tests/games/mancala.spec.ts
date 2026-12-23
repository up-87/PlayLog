import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import MancalaGame from '@/games/mancala/MancalaGame.vue'
import { computerMove, legalMoves, over, play, start, winner, type Position } from '@/games/mancala/logic'

const position = (pits: number[], turn: 1 | 2 = 1): Position => ({ pits, turn })

describe('Mancala', () => {
  it('sows counter-clockwise, past its own store, and moves again from the store', () => {
    // Pit 2 holds four seeds: 3, 4, 5 and the store.
    const { position: after, sowing } = play(start(), 2)
    expect(sowing.path).toEqual([3, 4, 5, 6])
    expect(sowing.again).toBe(true)
    expect(after.turn).toBe(1)
    expect(after.pits.slice(0, 7)).toEqual([4, 4, 0, 5, 5, 5, 1])
  })

  it('skips the other’s store', () => {
    const pits = new Array(14).fill(0)
    pits[5] = 9
    pits[8] = 1
    const { sowing } = play(position(pits), 5)
    expect(sowing.path).not.toContain(13)
    expect(sowing.path).toEqual([6, 7, 8, 9, 10, 11, 12, 0, 1])
  })

  it('takes the seeds across when the last lands in an empty pit of its own', () => {
    const pits = new Array(14).fill(0)
    pits[0] = 1
    pits[11] = 5
    pits[9] = 1
    const { position: after, sowing } = play(position(pits), 0)
    expect(sowing.captured).toEqual({ pit: 1, from: 11, seeds: 6 })
    expect(after.pits[6]).toBe(6)
    expect(after.pits[1]).toBe(0)
    expect(after.pits[11]).toBe(0)
  })

  it('ends when a row runs empty, each keeping their side', () => {
    const pits = new Array(14).fill(0)
    pits[5] = 1
    pits[7] = 3
    pits[6] = 10
    pits[13] = 12
    const { position: after, sowing } = play(position(pits), 5)
    expect(sowing.swept).toBe(true)
    expect(over(after)).toBe(true)
    expect(after.pits[6]).toBe(11)
    expect(after.pits[13]).toBe(15)
    expect(winner(after)).toBe(2)
  })

  it('takes a capture when it sees one, on medium and hard', () => {
    const pits = new Array(14).fill(0)
    pits[8] = 1
    pits[10] = 1
    pits[3] = 5
    pits[0] = 2
    pits[6] = 10
    pits[13] = 10
    // Pit 8 lands in empty pit 9, across from pit 3 with five seeds.
    for (const level of ['medium', 'hard'] as const) expect(computerMove(position(pits, 2), level, new Random('X'))).toBe(8)
  })

  it('plays to the end, hard against easy, and hard mostly wins', () => {
    let hardWins = 0
    for (let game = 0; game < 6; game++) {
      const random = new Random(`G${game}`)
      let state = start()
      const hardSide = game % 2 ? 1 : 2
      for (let move = 0; move < 300 && !over(state); move++) {
        expect(legalMoves(state).length).toBeGreaterThan(0)
        state = play(state, computerMove(state, state.turn === hardSide ? 'hard' : 'easy', random)).position
      }
      expect(over(state)).toBe(true)
      expect(state.pits[6]! + state.pits[13]!).toBe(48)
      if (winner(state) === hardSide) hardWins++
    }
    expect(hardWins).toBeGreaterThanOrEqual(5)
  }, 30_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      sessionStorage.clear()
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('plays two on one device, sowing seed by seed, and offers no online game', async () => {
      const wrapper = mount(MancalaGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
      expect(wrapper.find('[data-mode="online"]').exists()).toBe(false)
      await wrapper.get('[data-mode="local"]').trigger('click')
      expect(wrapper.get('[data-turn]').text()).toBe('Yellow: your move')
      expect(wrapper.get('[data-pit="9"]').attributes('disabled')).toBeDefined()
      await wrapper.get('[data-pit="2"]').trigger('click')
      expect(wrapper.get('[data-pit="2"]').attributes('data-seeds')).toBe('0')
      expect(wrapper.get('[data-pit="3"]').attributes('data-seeds')).toBe('4')
      await vi.advanceTimersByTimeAsync(2000)
      expect(wrapper.get('[data-pit="3"]').attributes('data-seeds')).toBe('5')
      expect(wrapper.get('[data-store="1"]').text()).toContain('1')
      expect(wrapper.get('[role="status"]').text()).toBe('In the store – go again! Yellow: your move')
      await wrapper.get('[data-pit="0"]').trigger('click')
      await vi.advanceTimersByTimeAsync(2000)
      expect(wrapper.get('[role="status"]').text()).toBe('Blue: your move')
      wrapper.unmount()
    })
  })
})
