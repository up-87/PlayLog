import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import ChessGame from '@/games/chess/ChessGame.vue'

describe('Chess', () => {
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

  const move = async (from: string, to: string) => {
    await wrapper.get(`[data-square="${from}"]`).trigger('click')
    await wrapper.get(`[data-square="${to}"]`).trigger('click')
  }
  const corner = () => wrapper.findAll('[data-square]')[0]!.attributes('data-square')

  it('plays two on one device, the board turning to the side to move unless switched off, to mate', async () => {
    wrapper = mount(ChessGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.get('[data-mode="local"]').trigger('click')
    expect(wrapper.get('[data-turn]').text()).toBe('White to move')
    expect(corner()).toBe('a8')
    await move('f2', 'f3')
    expect(wrapper.get('[data-turn]').text()).toBe('Black to move')
    expect(corner()).toBe('h1')
    await move('e7', 'e5')
    await wrapper.get('[data-turn-board]').trigger('click')
    expect(corner()).toBe('a8')
    await move('g2', 'g4')
    await move('d8', 'h4')
    expect(wrapper.get('[role="status"]').text()).toBe('Checkmate: Black wins!')
    await vi.advanceTimersByTimeAsync(900)
    expect(wrapper.emitted('finished')).toEqual([[{ outcome: 'DONE', text: 'Checkmate: Black wins!' }]])
  })

  it('shows only the moves a piece may make', async () => {
    wrapper = mount(ChessGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.get('[data-mode="local"]').trigger('click')
    await wrapper.get('[data-square="g1"]').trigger('click')
    expect(wrapper.findAll('.chess-dot')).toHaveLength(2)
    await wrapper.get('[data-square="g3"]').trigger('click')
    expect(wrapper.get('[data-on="g1"]').attributes('data-piece')).toBe('wn')
  })
})
