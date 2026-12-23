import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import HedgesGame from '@/games/hedges/HedgesGame.vue'
import { canPlant, computerMove, N, pathLength, play, start, steps, winner, type Position } from '@/games/hedges/logic'

const cell = (r: number, c: number) => r * N + c

describe('Hedge Run', () => {
  it('steps straight, and a hedge in front stops it', () => {
    const position = start()
    expect(steps(position).sort((a, b) => a - b)).toEqual([cell(7, 4), cell(8, 3), cell(8, 5)])
    const hedged = play(position, { kind: 'hedge', hedge: { r: 7, c: 3, dir: 'h' } })
    expect(steps({ ...hedged, turn: 0 }).sort((a, b) => a - b)).toEqual([cell(8, 3), cell(8, 5)])
  })

  it('jumps over the other pawn, or beside it when a hedge is behind', () => {
    const position: Position = { ...start(), pawns: [cell(5, 4), cell(4, 4)] }
    expect(steps(position)).toContain(cell(3, 4))
    const behind: Position = { ...position, hedges: [{ r: 3, c: 4, dir: 'h' }] }
    expect(steps(behind)).not.toContain(cell(3, 4))
    expect(steps(behind)).toEqual(expect.arrayContaining([cell(4, 3), cell(4, 5)]))
  })

  it('refuses crossing, overlapping and shutting-in hedges', () => {
    let position = play(start(), { kind: 'hedge', hedge: { r: 4, c: 4, dir: 'h' } })
    position = { ...position, turn: 0 }
    expect(canPlant(position, { r: 4, c: 4, dir: 'v' })).toBe(false)
    expect(canPlant(position, { r: 4, c: 5, dir: 'h' })).toBe(false)
    expect(canPlant(position, { r: 4, c: 6, dir: 'h' })).toBe(true)
    // A row of hedges with no gap left would shut both in.
    const walled: Position = { ...start(), hedges: [0, 2, 4, 6].map(c => ({ r: 3, c, dir: 'h' as const })) }
    expect(canPlant(walled, { r: 3, c: 7, dir: 'v' })).toBe(true)
    expect(pathLength(walled, 0)).toBe(12)
  })

  it('knows the winner on the far row', () => {
    expect(winner({ ...start(), pawns: [cell(0, 2), cell(1, 1)] })).toBe(0)
  })

  it('hard beats easy, and every move it makes is allowed', () => {
    let hardWins = 0
    for (let game = 0; game < 4; game++) {
      const random = new Random(`H${game}`)
      let position = start()
      const hard = (game % 2) as 0 | 1
      for (let turn = 0; turn < 300 && winner(position) === undefined; turn++) {
        const move = computerMove(position, position.turn === hard ? 'hard' : 'easy', random)
        if (move.kind === 'hedge') expect(canPlant(position, move.hedge)).toBe(true)
        else expect(steps(position)).toContain(move.to)
        position = play(position, move)
      }
      if (winner(position) === hard) hardWins++
    }
    expect(hardWins).toBeGreaterThanOrEqual(3)
  }, 120_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      sessionStorage.clear()
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('steps and plants a hedge two on one device', async () => {
      const wrapper = mount(HedgesGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-mode="local"]').trigger('click')
      await wrapper.get(`[data-cell="${cell(7, 4)}"]`).trigger('click')
      expect(wrapper.get('[data-pawn="0"]').attributes('data-at')).toBe(String(cell(7, 4)))
      await wrapper.get('[data-plant]').trigger('click')
      await wrapper.get(`[data-cell="${cell(6, 4)}"]`).trigger('click')
      await wrapper.get('[data-place]').trigger('click')
      expect(wrapper.findAll('[data-hedge]')).toHaveLength(1)
      expect(wrapper.get('[role="status"]').text()).toBe('Yellow: your move')
      wrapper.unmount()
    })
  })
})
