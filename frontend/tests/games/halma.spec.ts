import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import HalmaGame from '@/games/halma/HalmaGame.vue'
import { ARM_HOLES, computerMove, holeAt, HOLES, isHome, movesFrom, play, start } from '@/games/halma/logic'

describe('Star Halma', () => {
  it('has 121 holes, ten in each point', () => {
    expect(HOLES).toHaveLength(121)
    for (const arm of ARM_HOLES) expect(arm).toHaveLength(10)
  })

  it('steps next door and jumps on over pieces as far as it goes', () => {
    const board = new Array(121).fill(0)
    const from = holeAt(0, 0)!
    board[from] = 1
    board[holeAt(1, 0)!] = 2
    board[holeAt(3, 0)!] = 2
    const moves = movesFrom(board, from)
    expect(moves.filter(move => move.path.length === 1 && move.to !== holeAt(2, 0))).toHaveLength(5)
    const far = moves.find(move => move.to === holeAt(4, 0))
    expect(far?.path).toEqual([holeAt(2, 0), holeAt(4, 0)])
  })

  it('is home with all ten across, or with the point across full and one of its own in it', () => {
    let position = start(2)
    expect(isHome(position, 0)).toBe(false)
    const board = new Array(121).fill(0)
    ARM_HOLES[0]!.forEach((hole, i) => (board[hole] = i ? 2 : 1))
    position = { ...position, board }
    expect(isHome(position, 0)).toBe(true)
  })

  for (const [players, level] of [[2, 'hard'], [3, 'medium'], [6, 'easy']] as const)
    it(`brings someone home with ${players} computer players on ${level}`, () => {
      const random = new Random(`P${players}`)
      let position = start(players)
      let winner = -1
      for (let turn = 0; turn < 900 && winner < 0; turn++) {
        const seat = position.turn
        position = play(position, computerMove(position, level, random))
        if (isHome(position, seat)) winner = seat
      }
      expect(winner).toBeGreaterThanOrEqual(0)
    }, 60_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      localStorage.clear()
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('sets up seats, shows where a piece can go, and lets the computer answer', async () => {
      const wrapper = mount(HalmaGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-players="3"]').trigger('click')
      expect(wrapper.findAll('[data-seat]')).toHaveLength(3)
      await wrapper.get('[data-start]').trigger('click')
      expect(wrapper.findAll('[data-piece]')).toHaveLength(30)
      // The bottom point is yours: tap its front piece, then a place it can go.
      const front = holeAt(-4, 5)!
      await wrapper.get(`[data-hole="${front}"]`).trigger('click')
      const targets = wrapper.findAll('[data-target]')
      expect(targets.length).toBeGreaterThan(0)
      await targets[0]!.trigger('click')
      await vi.advanceTimersByTimeAsync(400)
      expect(wrapper.get(`[data-hole="${front}"]`).attributes('data-piece')).toBeUndefined()
      await vi.advanceTimersByTimeAsync(5000)
      expect(wrapper.get('[role="status"]').text()).toBe('Your move')
      wrapper.unmount()
    })
  })
})
