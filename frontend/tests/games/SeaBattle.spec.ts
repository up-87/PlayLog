import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import SeaBattle from '@/games/fleet/SeaBattle.vue'

describe('Sea Battle', () => {
  let wrapper: VueWrapper
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.useFakeTimers()
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('covers the screen between the turns of two on one device until the next player taps it', async () => {
    wrapper = mount(SeaBattle, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.get('[data-mode="local"]').trigger('click')
    expect(wrapper.get('[data-turn]').text()).toBe('Player 1: place your fleet')
    expect(wrapper.get('[data-turn]').attributes('data-turn')).toBe('0')
    await wrapper.get('[data-ready]').trigger('click')
    expect(wrapper.get('[data-handover]').text()).toContain("Player 2's turn")
    expect(wrapper.find('[data-ship]').exists()).toBe(false)
    await wrapper.get('[data-handover]').trigger('click')
    expect(wrapper.get('[data-turn]').text()).toBe('Player 2: place your fleet')
    expect(wrapper.get('[data-turn]').attributes('data-turn')).toBe('1')
    await wrapper.get('[data-ready]').trigger('click')
    await wrapper.get('[data-handover]').trigger('click')
    expect(wrapper.get('[data-turn]').text()).toBe('Player 1: your shot')

    await wrapper.get('[data-target] [data-cell="0"]').trigger('click')
    expect(['Water.', 'Hit!']).toContain(wrapper.get('[data-turn]').text())
    // Shot: no second shot, the device is passed on, and covered till Player 2 taps.
    await wrapper.get('[data-target] [data-cell="1"]').trigger('click')
    expect(wrapper.findAll('[data-target] [data-mark="unknown"]')).toHaveLength(99)
    await wrapper.get('[data-pass]').trigger('click')
    expect(wrapper.get('[data-handover]').text()).toContain("Player 2's turn")
    await wrapper.get('[data-handover]').trigger('click')
    expect(wrapper.get('[data-turn]').text()).toBe('Player 2: your shot')
    expect(wrapper.findAll('[data-target] [data-mark="unknown"]')).toHaveLength(100)
    expect(wrapper.findAll('[data-own] [data-mark="unknown"]').length).toBeLessThan(100)
  })

  it('lets the computer answer each shot', async () => {
    wrapper = mount(SeaBattle, { props: { seed: 'K7F3Q2', level: 'hard', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.get('[data-mode="computer"]').trigger('click')
    await wrapper.get('[data-ready]').trigger('click')
    expect(wrapper.find('[data-handover]').exists()).toBe(false)
    await wrapper.get('[data-target] [data-cell="44"]').trigger('click')
    await vi.advanceTimersByTimeAsync(800)
    expect(wrapper.get('[data-turn]').text()).toBe('The computer is thinking…')
    await vi.advanceTimersByTimeAsync(800)
    expect(wrapper.get('[data-turn]').text()).toBe('Your shot: tap their sea')
    expect(wrapper.get('[data-computer-shot]').text()).toMatch(/^The computer: /)
  })
})
