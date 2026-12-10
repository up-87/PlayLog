import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n'
import WordGuess from '@/games/words/WordGuess.vue'

describe('Word Guess', () => {
  let wrapper: VueWrapper
  beforeEach(() => { i18n.global.locale.value = 'en' })
  afterEach(() => wrapper?.unmount())

  it('frames the row being typed and marks the field the next letter goes to', async () => {
    wrapper = mount(WordGuess, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    const current = wrapper.get('[data-current]')
    expect(current.classes()).toContain('ring-2')
    const next = () => current.findAll('span').findIndex((tile) => tile.attributes('data-next') !== undefined)
    expect(next()).toBe(0)
    await wrapper.get('[data-key="C"]').trigger('click')
    await wrapper.get('[data-key="R"]').trigger('click')
    expect(next()).toBe(2)
    expect(current.findAll('span')[0]!.classes()).toContain('wg-typed')
  })
})
