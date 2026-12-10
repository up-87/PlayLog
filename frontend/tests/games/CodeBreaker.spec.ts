import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import CodeBreaker from '@/games/codebreaker/CodeBreaker.vue'
import { dealCode } from '@/games/codebreaker/logic'

const SEED = 'K7F3Q2'

function play(level: 'easy' | 'medium' | 'hard' = 'medium') {
  return mount(CodeBreaker, { props: { seed: SEED, level, language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
}

const slots = (wrapper: VueWrapper) => wrapper.findAll('[data-slot]').map((slot) => slot.text())

async function setRow(wrapper: VueWrapper, colors: number[]) {
  for (const color of colors) await wrapper.get(`[data-color="${color}"]`).trigger('click')
}

async function confirm(wrapper: VueWrapper) {
  await wrapper.get('[data-confirm]').trigger('click')
  await vi.advanceTimersByTimeAsync(300)
}

describe('Code Breaker', () => {
  let wrapper: VueWrapper
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.useFakeTimers()
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('fills the row field by field, and a tapped field takes the next colour', async () => {
    wrapper = play()
    await setRow(wrapper, [0, 1, 2])
    expect(slots(wrapper)).toEqual(['1', '2', '3', ''])
    await wrapper.get('[data-slot="1"]').trigger('click')
    await wrapper.get('[data-color="5"]').trigger('click')
    expect(slots(wrapper)).toEqual(['1', '6', '3', ''])
    // The next colour goes to the field still empty.
    await wrapper.get('[data-color="4"]').trigger('click')
    expect(slots(wrapper)).toEqual(['1', '6', '3', '5'])
  })

  it('empties a field tapped again, and without repeats moves a colour instead of doubling it', async () => {
    wrapper = play('easy')
    await setRow(wrapper, [0, 1, 2, 3])
    await wrapper.get('[data-slot="3"]').trigger('click')
    await wrapper.get('[data-color="0"]').trigger('click')
    expect(slots(wrapper)).toEqual(['4', '2', '3', '1'])
    await wrapper.get('[data-slot="2"]').trigger('click')
    await wrapper.get('[data-slot="2"]').trigger('click')
    expect(slots(wrapper)).toEqual(['4', '2', '', '1'])
  })

  it('keeps a full row until it is confirmed', async () => {
    wrapper = play()
    expect(wrapper.get('[data-confirm]').attributes('disabled')).toBeDefined()
    await setRow(wrapper, [0, 0, 1, 1])
    expect(wrapper.findAll('[data-row]')).toHaveLength(0)
    expect(wrapper.get('[data-confirm]').attributes('disabled')).toBeUndefined()
    await confirm(wrapper)
    expect(wrapper.findAll('[data-row]')).toHaveLength(1)
    expect(slots(wrapper)).toEqual(['', '', '', ''])
  })

  it('shows the checks as a square and, once cracked, marks the row instead of showing the code', async () => {
    wrapper = play()
    const code = dealCode(SEED, 'medium')
    const wrong = code.map((color) => (color + 1) % 6)
    await setRow(wrapper, wrong)
    await confirm(wrapper)
    expect(wrapper.get('[data-feedback]').attributes('style')).toContain('repeat(2, 0.75rem)')
    expect(wrapper.get('[data-feedback]').findAll('span')).toHaveLength(4)

    await setRow(wrapper, code)
    await confirm(wrapper)
    expect(wrapper.emitted('finished')?.[0]).toEqual([{ outcome: 'WON', score: 2 }])
    expect(wrapper.findAll('[data-row]')[1]!.attributes('data-solved')).toBeDefined()
    expect(wrapper.find('[data-solution]').exists()).toBe(false)
  })

  it('lines the code up under the guesses when the tries run out', async () => {
    wrapper = play('hard')
    const code = dealCode(SEED, 'hard')
    const wrong = code.map((color) => (color + 1) % 8)
    for (let n = 0; n < 10; n++) {
      await setRow(wrapper, wrong)
      await confirm(wrapper)
    }
    expect(wrapper.emitted('finished')?.[0]).toEqual([{ outcome: 'LOST' }])
    expect(wrapper.findAll('[data-code-peg]').map((peg) => peg.text())).toEqual(code.map((color) => String(color + 1)))
    expect(wrapper.find('[data-solved]').exists()).toBe(false)
  })

  it('explains the game behind the help button', async () => {
    wrapper = play()
    expect(wrapper.find('[data-help-text]').exists()).toBe(false)
    await wrapper.get('[data-help]').trigger('click')
    expect(wrapper.get('[data-help-text]').text()).toContain('A ring: one colour is in the code, but in another place.')
    expect(wrapper.get('[data-help]').attributes('aria-expanded')).toBe('true')
  })

  it('plays by keys too: numbers, arrows, backspace and enter', async () => {
    wrapper = play()
    const key = (name: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: name }))
    for (const name of ['1', '2', '3', '4', 'ArrowLeft', 'Backspace']) key(name)
    await wrapper.vm.$nextTick()
    expect(slots(wrapper)).toEqual(['1', '2', '3', ''])
    key('5')
    key('Enter')
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.findAll('[data-row]')).toHaveLength(1)
  })
})
