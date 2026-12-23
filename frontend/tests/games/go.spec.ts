import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import GoGame from '@/games/go/GoGame.vue'
import { GoBoard } from '@/games/go/engine'
import { BLACK, chooseMove, ended, newSearch, PASS, play, score, startGame, WHITE, type GoState } from '@/games/go/logic'

/** A board drawn as rows of text: X black, O white, . empty. */
function drawn(rows: string[]): GoBoard {
  const board = new GoBoard(rows.length)
  rows.forEach((row, r) => [...row].forEach((char, c) => {
    if (char === '.') return
    const color = char === 'X' ? BLACK : WHITE
    expect(board.play(board.point(r, c), color)).toBeGreaterThanOrEqual(0)
  }))
  board.ko = 0
  return board
}
const stateOf = (board: GoBoard, toMove = BLACK): GoState => ({ board, toMove, seen: new Set([board.key()]), passes: 0, moves: 10 })

describe('Go', () => {
  it('takes a group whose last liberty is filled, and counts it', () => {
    const board = drawn(['.X...', 'XOX..', '.....', '.....', '.....'])
    const p = board.point(2, 1)
    expect(board.play(p, BLACK)).toBe(1)
    expect(board.cells[board.point(1, 1)]).toBe(0)
    expect(board.captured[BLACK]).toBe(1)
  })

  it('forbids a stone with no liberty unless it takes', () => {
    const board = drawn(['.X...', 'X....', '.....', '.....', '.....'])
    expect(board.legal(board.point(0, 0), WHITE)).toBe(false)
    expect(board.legal(board.point(0, 0), BLACK)).toBe(true)
  })

  it('takes a group with many stones and gives the liberties back to those around', () => {
    const board = drawn(['OOX..', 'XXX..', '.....', '.....', '.....'])
    // The white pair at the corner was taken as black closed it.
    expect(board.cells[board.point(0, 0)]).toBe(0)
    expect(board.play(board.point(0, 0), BLACK)).toBe(0)
    expect(board.group(board.point(1, 1)).length).toBe(5)
    // The corner stone joined the group: the group has the liberties of all five.
    expect(board.legal(board.point(0, 1), WHITE)).toBe(false)
  })

  it('keeps a ko from being taken back at once', () => {
    // A ko in the middle: black takes at (1,2); white may not retake at (1,1) straight away.
    const board = drawn(['.XO..', 'XO.O.', '.XO..', '.....', '.....'])
    let state = stateOf(board)
    state = play(state, board.point(1, 2))!
    expect(state.board.cells[board.point(1, 1)]).toBe(0)
    expect(play(state, board.point(1, 1))).toBeUndefined()
    // After a move elsewhere by each, it may.
    state = play(play(state, board.point(4, 4))!, board.point(4, 0))!
    expect(play(state, board.point(1, 1))).toBeDefined()
  })

  it('counts by area with komi, dead stones counted as the other’s', () => {
    const board = drawn(['..X.O', '..X.O', '..X.O', '..XO.', '..XO.'])
    const counted = score(stateOf(board), new Set())
    expect(counted.black).toBe(15)
    expect(counted.white).toBe(5 + 2 + 7.5)
    expect(counted.winner).toBe(BLACK)
    const deadWhite = new Set([board.point(3, 3), board.point(4, 3)])
    expect(score(stateOf(board), deadWhite).black).toBe(15)
  })

  it('ends with two passes in a row', () => {
    let state = startGame(9)
    state = play(state, PASS)!
    expect(ended(state)).toBe(false)
    state = play(state, PASS)!
    expect(ended(state)).toBe(true)
  })

  it('saves a group in atari and takes one it can', () => {
    // White's stone at (1,1) has one liberty left at (2,1): black takes it.
    const board = drawn(['.X.......', 'XOX......', '.........', '.........', '.........', '.........', '.........', '.........', '.........'])
    const state = stateOf(board)
    const search = newSearch(state, new Random('A'))
    search.run(5000, 2500)
    expect(chooseMove(state, search, 'medium', new Random('A'))).toBe(board.point(2, 1))
  })

  it('plays a game to the end, medium beating easy', () => {
    const random = new Random('G')
    let state = startGame(9)
    const strong = WHITE
    for (let turn = 0; turn < 200 && !ended(state); turn++) {
      const level = state.toMove === strong ? 'medium' : 'easy'
      const search = newSearch(state, random)
      search.run(4000, state.toMove === strong ? 1200 : 150)
      const next = play(state, chooseMove(state, search, level, random))
      expect(next).toBeDefined()
      state = next!
    }
    expect(ended(state)).toBe(true)
    const counted = score(state, new Set())
    expect(counted.winner).toBe(strong)
  }, 120_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      sessionStorage.clear()
      localStorage.clear()
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('plays two on one device, refuses a stone with no liberty, and counts after two passes', async () => {
      const wrapper = mount(GoGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
      await wrapper.get('[data-mode="local"]').trigger('click')
      const points = wrapper.findAll('[data-point]')
      expect(points).toHaveLength(81)
      const at = (r: number, c: number) => wrapper.get(`[data-point="${(r + 1) * 11 + c + 1}"]`)
      expect(wrapper.get('[role="status"]').text()).toBe('Black: your move')
      await at(0, 1).trigger('click')
      await at(4, 4).trigger('click')
      await at(1, 0).trigger('click')
      await at(0, 0).trigger('click')
      expect(wrapper.get('[role="status"]').text()).toContain('Not allowed there')
      expect(at(0, 0).attributes('data-stone')).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1500)
      await wrapper.get('[data-pass]').trigger('click')
      expect(wrapper.get('[role="status"]').text()).toBe('White passed. Black: your move')
      await wrapper.get('[data-pass]').trigger('click')
      expect(wrapper.get('[role="status"]').text()).toBe('Both passed: the count.')
      await wrapper.get('[data-count]').trigger('click')
      expect(wrapper.get('[role="status"]').text()).toMatch(/wins! By \d+(\.5)? points\./)
      await vi.advanceTimersByTimeAsync(2000)
      expect(wrapper.emitted('finished')?.[0]?.[0]).toMatchObject({ outcome: 'DONE' })
      wrapper.unmount()
    })
  })
})
