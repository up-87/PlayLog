import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import { lineOf, machine, MACHINE_KINDS, payout, returnOf, spin } from '@/games/reels/machine'
import ReelsGame from '@/games/reels/ReelsGame.vue'

describe('Lucky Reels', () => {
  it('pays three alike, two or one cherry from the left, and double for sevens with all coins in', () => {
    expect(payout(['bell', 'bell', 'bell'], 2)).toBe(36)
    expect(payout(['seven', 'seven', 'seven'], 1)).toBe(100)
    expect(payout(['seven', 'seven', 'seven'], 3)).toBe(600)
    expect(payout(['cherry', 'cherry', 'lemon'], 1)).toBe(4)
    expect(payout(['cherry', 'blank', 'cherry'], 1)).toBe(1)
    expect(payout(['lemon', 'cherry', 'cherry'], 1)).toBe(0)
    expect(payout(['blank', 'blank', 'blank'], 3)).toBe(0)
  })

  it.each([0.88, 0.91, 0.94, 0.97])('builds every machine to give back about %s', target => {
    for (const kind of MACHINE_KINDS) {
      const m = machine(kind, target)
      expect(Math.abs(m.rtp - target), kind).toBeLessThan(0.02)
      expect(returnOf(m.strips, 3)).toBeCloseTo(m.rtp)
    }
  })

  it('gives back what it says over many spins', () => {
    const m = machine('classic', 0.94)
    const random = new Random('K7F3Q2')
    let paid = 0
    const spins = 200_000
    for (let i = 0; i < spins; i++) paid += payout(lineOf(m, spin(m, () => random.next())), 3)
    expect(paid / (spins * 3)).toBeGreaterThan(m.rtp - 0.04)
    expect(paid / (spins * 3)).toBeLessThan(m.rtp + 0.04)
  })

  it('takes the coins of a spin and offers the three machines', async () => {
    const wrapper = mount(ReelsGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
    expect(wrapper.get('[data-credits]').text()).toContain('100')
    expect(wrapper.findAll('[data-machine]')).toHaveLength(3)
    await wrapper.get('[data-coins="3"]').trigger('click')
    await wrapper.get('[data-spin]').trigger('click')
    expect(wrapper.get('[data-credits]').text()).toContain('97')
    expect(wrapper.get('[data-spin]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-pays]').trigger('click')
    expect(wrapper.find('[data-paytable]').exists()).toBe(true)
    wrapper.unmount()
  })
})
