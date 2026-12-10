import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import SudokuGame from '@/games/sudoku/SudokuGame.vue'
import { dealSudoku, PEERS } from '@/games/sudoku/logic'

const SEED = 'K7F3Q2'
const { puzzle } = dealSudoku(SEED, 'medium')
const firstEmpty = puzzle.indexOf(0)

function play() {
  return mount(SudokuGame, { props: { seed: SEED, level: 'medium', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
}

/** A number that clashes in the first empty cell: one already given in a cell it sees. */
const clash = puzzle[PEERS[firstEmpty]!.find((peer) => puzzle[peer])!]!

describe('Sudoku', () => {
  let wrapper: VueWrapper
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('shows clashes in red until switched off, and remembers that on the device', async () => {
    wrapper = play()
    await wrapper.get(`[data-number="${clash}"]`).trigger('click')
    expect(wrapper.get(`[data-cell="${firstEmpty}"]`).classes()).toContain('text-destructive')

    await wrapper.get('[data-conflicts]').trigger('click')
    expect(wrapper.get('[data-conflicts]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.get(`[data-cell="${firstEmpty}"]`).classes()).not.toContain('text-destructive')
    expect(localStorage.getItem('playlog.sudoku.conflicts')).toBe('off')

    wrapper.unmount()
    wrapper = play()
    await wrapper.get(`[data-number="${clash}"]`).trigger('click')
    expect(wrapper.get(`[data-cell="${firstEmpty}"]`).classes()).not.toContain('text-destructive')
  })

  it('notes a number held on the pad instead of placing it', async () => {
    wrapper = play()
    const three = wrapper.get('[data-number="3"]')
    await three.trigger('pointerdown')
    await vi.advanceTimersByTimeAsync(500)
    await three.trigger('pointerup')
    await three.trigger('click')
    const cell = wrapper.get(`[data-cell="${firstEmpty}"]`)
    expect(cell.attributes('aria-label')).toContain('–')
    expect(cell.text()).toBe('3')
    expect(cell.find('span').exists()).toBe(true)

    // A short tap still places it.
    await three.trigger('pointerdown')
    await three.trigger('pointerup')
    await three.trigger('click')
    expect(cell.attributes('aria-label')).not.toContain('–')
  })

  it('notes with Shift and a number on a keyboard', async () => {
    wrapper = play()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '%', code: 'Digit5', shiftKey: true }))
    await wrapper.vm.$nextTick()
    const cell = wrapper.get(`[data-cell="${firstEmpty}"]`)
    expect(cell.find('span').text()).toBe('5')
    expect(cell.attributes('aria-label')).toContain('–')
  })
})
