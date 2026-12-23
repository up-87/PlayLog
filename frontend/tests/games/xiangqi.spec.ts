import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import XiangqiGame from '@/games/xiangqi/XiangqiGame.vue'
import { CANNON, CHARIOT, computerMove, GENERAL, HORSE, inCheck, legalMoves, outcome, play, SOLDIER, start, type Position } from '@/games/xiangqi/logic'

const sq = (rank: number, file: number) => rank * 9 + file
const empty = (): Position => ({ board: new Array(90).fill(0), red: true, quiet: 0 })

describe('Xiangqi', () => {
  it('opens with 44 moves for red', () => {
    expect(legalMoves(start())).toHaveLength(44)
  })

  it('jumps a cannon over one screen to take, and blocks a horse by its leg', () => {
    const position = start()
    const cannon = legalMoves(position).filter(move => move.from === sq(7, 1))
    // Up the file, the black cannon at rank 2 is its screen: it takes the black horse behind it, not the cannon.
    expect(cannon.some(move => move.to === sq(0, 1))).toBe(true)
    expect(cannon.some(move => move.to === sq(2, 1))).toBe(false)
    const horse = legalMoves(position).filter(move => move.from === sq(9, 1)).map(move => move.to).sort((a, b) => a - b)
    expect(horse).toEqual([sq(7, 0), sq(7, 2)])
  })

  it('never lets the generals face each other on an open file', () => {
    const position = empty()
    position.board[sq(9, 4)] = GENERAL
    position.board[sq(0, 3)] = -GENERAL
    const moves = legalMoves(position).map(move => move.to)
    expect(moves).not.toContain(sq(9, 3))
    expect(moves).toContain(sq(8, 4))
  })

  it('lets a soldier go sideways only over the river', () => {
    const position = empty()
    position.board[sq(9, 4)] = GENERAL
    position.board[sq(0, 3)] = -GENERAL
    position.board[sq(6, 0)] = SOLDIER
    position.board[sq(4, 8)] = SOLDIER
    const to = (from: number) => legalMoves(position).filter(move => move.from === from).map(move => move.to).sort((a, b) => a - b)
    expect(to(sq(6, 0))).toEqual([sq(5, 0)])
    expect(to(sq(4, 8))).toEqual([sq(3, 8), sq(4, 7)])
  })

  it('knows mate: no move left loses', () => {
    const position = empty()
    position.board[sq(0, 4)] = -GENERAL
    position.board[sq(9, 3)] = GENERAL
    position.board[sq(1, 0)] = CHARIOT
    position.board[sq(0, 8)] = CHARIOT
    position.red = false
    expect(inCheck(position.board, false)).toBe(true)
    expect(outcome(position)).toBe('red')
  })

  it('finds a mate in one and takes a free piece', () => {
    const position = empty()
    position.board[sq(0, 4)] = -GENERAL
    position.board[sq(9, 3)] = GENERAL
    position.board[sq(1, 0)] = CHARIOT
    position.board[sq(5, 8)] = CHARIOT
    const move = computerMove(position, 'medium', new Random('X'))
    expect(outcome(play(position, move))).toBe('red')
    const free = empty()
    free.board[sq(9, 4)] = GENERAL
    free.board[sq(0, 3)] = -GENERAL
    free.board[sq(5, 2)] = HORSE
    free.board[sq(3, 1)] = -CANNON
    expect(computerMove(free, 'medium', new Random('X'))).toEqual({ from: sq(5, 2), to: sq(3, 1) })
  })

  it('plays a game hard against easy without breaking a rule, quickly enough', () => {
    const random = new Random('G')
    let position = start()
    let slowest = 0
    for (let move = 0; move < 80 && !outcome(position); move++) {
      const started = performance.now()
      const chosen = computerMove(position, position.red ? 'hard' : 'easy', random)
      slowest = Math.max(slowest, performance.now() - started)
      expect(legalMoves(position)).toContainEqual(chosen)
      position = play(position, chosen)
    }
    expect(slowest).toBeLessThan(4000)
  }, 300_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      sessionStorage.clear()
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('moves a piece two on one device', async () => {
      const wrapper = mount(XiangqiGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-mode="local"]').trigger('click')
      expect(wrapper.get('[role="status"]').text()).toBe('Red: your move')
      await wrapper.get(`[data-square="${sq(7, 1)}"]`).trigger('click')
      expect(wrapper.findAll('[data-target]').length).toBeGreaterThan(5)
      await wrapper.get(`[data-square="${sq(7, 4)}"]`).trigger('click')
      expect(wrapper.get(`[data-square="${sq(7, 4)}"]`).attributes('data-piece')).toBe(String(CANNON))
      expect(wrapper.get('[role="status"]').text()).toBe('Black: your move')
      wrapper.unmount()
    })
  })
})
