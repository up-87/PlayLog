import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import HexGame from '@/games/hex/HexGame.vue'
import { computerMove, empty, neighbours, play, potential, winner, winningPath, type Board } from '@/games/hex/logic'

const withStones = (size: number, stones: Record<number, number>): Board => {
  const board = empty(size)
  for (const [cell, player] of Object.entries(stones)) board.cells[Number(cell)] = player
  return board
}

describe('Hex', () => {
  it('knows six neighbours inside and fewer at the edges', () => {
    const near = neighbours(5)
    expect(near[12]!.sort((a, b) => a - b)).toEqual([7, 8, 11, 13, 16, 17])
    expect(near[0]!.sort((a, b) => a - b)).toEqual([1, 5])
    expect(near[4]!.sort((a, b) => a - b)).toEqual([3, 8, 9])
  })

  it('finds yellow’s chain from top to bottom, leaning right as it goes down', () => {
    // On 3 × 3: 1 (row 0), 3 (row 1, a neighbour of 1 below-left), 6 (row 2).
    const board = withStones(3, { 1: 1, 3: 1, 6: 1 })
    expect(winningPath(board, 1)?.sort((a, b) => a - b)).toEqual([1, 3, 6])
    expect(winner(board)).toBe(1)
    expect(winner(withStones(3, { 0: 2, 1: 2, 2: 2 }))).toBe(2)
    expect(winner(withStones(3, { 0: 1, 4: 1 }))).toBe(0)
  })

  it('counts a bridge as nearly joined', () => {
    // Yellow on 5 × 5 with stones on rows 1 and 3 linked by a bridge: two more stones to the edges.
    const board = withStones(5, { 7: 1, 16: 1 })
    expect(potential(board, 1)).toBeLessThan(potential(empty(5), 1))
  })

  it('blocks a way about to join and joins its own when it can', () => {
    // Blue has the whole middle row but one: yellow must block at 12 on medium and hard.
    const board = withStones(5, { 10: 2, 11: 2, 13: 2, 14: 2, 2: 1 })
    for (const level of ['medium', 'hard'] as const) expect(computerMove(board, 1, level, new Random('X'))).toBe(12)
    expect(computerMove(board, 2, 'medium', new Random('X'))).toBe(12)
  })

  it('plays to an end every time; hard beats easy, and stays quick on the full board', () => {
    let hardWins = 0
    let slowest = 0
    for (let game = 0; game < 4; game++) {
      const random = new Random(`G${game}`)
      let board = empty(game < 2 ? 7 : 11)
      const hard = game % 2 ? 1 : 2
      let turn = 1
      while (!winner(board)) {
        const started = performance.now()
        const cell = computerMove(board, turn, turn === hard ? 'hard' : 'easy', random)
        if (turn === hard) slowest = Math.max(slowest, performance.now() - started)
        expect(board.cells[cell]).toBe(0)
        board = play(board, turn, cell)
        turn = turn === 1 ? 2 : 1
      }
      if (winner(board) === hard) hardWins++
    }
    expect(hardWins).toBe(4)
    expect(slowest).toBeLessThan(1500)
  }, 60_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      sessionStorage.clear()
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('plays two on one device until yellow joins top and bottom', async () => {
      const wrapper = mount(HexGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-mode="local"]').trigger('click')
      expect(wrapper.findAll('[data-cell]')).toHaveLength(49)
      expect(wrapper.get('[role="status"]').text()).toBe('Yellow: your move · top to bottom')
      // Yellow down column 0, blue along the far right.
      for (let row = 0; row < 7; row++) {
        await wrapper.get(`[data-cell="${row * 7}"]`).trigger('click')
        if (row < 6) await wrapper.get(`[data-cell="${row * 7 + 6}"]`).trigger('click')
      }
      expect(wrapper.get('[role="status"]').text()).toBe('Yellow wins!')
      await vi.advanceTimersByTimeAsync(2000)
      expect(wrapper.emitted('finished')).toEqual([[{ outcome: 'DONE', text: 'Yellow wins!' }]])
      wrapper.unmount()
    })
  })
})
