import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import * as spam from '@/games/spam/logic'
import { CHAIN_LETTERS, PATCH_WORDS, PLAIN_WORDS, SPAM_WORDS } from '@/games/spam/words'
import SpamSiege from '@/games/spam/SpamSiege.vue'

const rules = spam.RULES.medium
const siegeWith = (...words: [string, number][]): spam.Siege => ({
  ...spam.newSiege(rules),
  spam: words.map(([word, x], id) => ({ id, word, x, typed: 0, lane: 0, speed: 10, look: '📧', chain: false })),
})

describe('Spam Siege', () => {
  it('deals each wave the same for the same seed: more, longer, and a chain letter every fifth', () => {
    const plain = { coffee: false, filter: false }
    const first = spam.waveOf(1, plain, rules, 'K7F3Q2', 'medium', 'en')
    expect(spam.waveOf(1, plain, rules, 'K7F3Q2', 'medium', 'en')).toEqual(first)
    expect(first).toHaveLength(7)
    expect(first.every(each => each.word.length <= 4 && !each.chain)).toBe(true)
    const fifth = spam.waveOf(5, plain, rules, 'K7F3Q2', 'medium', 'en')
    expect(fifth.at(-1)!.chain).toBe(true)
    expect(fifth.at(-1)!.word).toContain(' ')
    expect(Math.max(...spam.waveOf(5, { coffee: false, filter: true }, rules, 'K7F3Q2', 'medium', 'en').filter(each => !each.chain).map(each => each.word.length))).toBeLessThanOrEqual(6)
    const slow = spam.waveOf(3, { coffee: true, filter: false }, rules, 'K7F3Q2', 'medium', 'en')
    const fast = spam.waveOf(3, plain, rules, 'K7F3Q2', 'medium', 'en')
    expect(slow[0]!.speed).toBeCloseTo(fast[0]!.speed * spam.COFFEE)
  })

  it('locks onto the nearest spam a letter starts, shreds it when typed through, and breaks the combo on a slip', () => {
    let siege = siegeWith(['CAT', 80], ['COW', 40], ['DOG', 60])
    let keyed = spam.key(siege, 'c')
    expect(keyed.result).toBe('hit')
    expect(keyed.siege.target).toBe(1)
    keyed = spam.key(keyed.siege, 'X')
    expect(keyed.result).toBe('miss')
    expect(keyed.siege.combo).toBe(0)
    keyed = spam.key(spam.key(keyed.siege, 'O').siege, 'W')
    expect(keyed.result).toBe('shred')
    expect(keyed.points).toBe(30)
    expect(keyed.siege.spam.map(each => each.word)).toEqual(['CAT', 'DOG'])
    expect(spam.key(keyed.siege, 'Q').result).toBe('miss')
    // Let go, the letters typed no longer count.
    siege = spam.release(spam.key(keyed.siege, 'D').siege)
    expect(siege.target).toBeUndefined()
    expect(siege.spam.find(each => each.word === 'DOG')!.typed).toBe(0)
  })

  it('costs integrity for spam that gets through, twice for a chain letter', () => {
    const siege = siegeWith(['CAT', 1], ['DOG', 50])
    siege.spam[0]!.chain = true
    const { siege: after, breaches } = spam.walk(siege, 0.2)
    expect(breaches).toBe(2)
    expect(after.integrity).toBe(rules.integrity - 2)
    expect(after.spam.map(each => each.word)).toEqual(['DOG'])
  })

  it('swaps a word arriving for one whose first letter no spam in sight has', () => {
    const siege = siegeWith(['CAT', 50])
    const arrived = spam.arrive(siege, { at: 0, word: 'COW', lane: 0, speed: 5, look: '📧', chain: false }, 9, ['CUP', 'DOG'])
    expect(arrived.spam.at(-1)!.word).toBe('DOG')
  })

  it('offers two patches, repair only when integrity is missing, and applies them for the coming wave', () => {
    const full = spam.newSiege(rules)
    for (let wave = 1; wave < 20; wave++) {
      const offered = spam.offers({ ...full, wave }, rules, 'SEED', 'medium')
      expect(offered).toHaveLength(2)
      expect(offered).not.toContain('repair')
    }
    const hurt = { ...full, integrity: 1 }
    expect(spam.patch(hurt, 'repair', rules).integrity).toBe(2)
    expect(spam.patch(hurt, 'coffee', rules).coffee).toBe(true)
    const purging = spam.patch(siegeWith(['CAT', 50]), 'purge', rules)
    expect(spam.purge(purging).spam).toHaveLength(0)
    // A filter keeps words short and coffee slows spam down, at any wave.
    for (const language of ['en', 'de']) {
      const filtered = spam.waveOf(9, { coffee: true, filter: true }, rules, 'SEED', 'medium', language)
      const plain = spam.waveOf(9, { coffee: false, filter: true }, rules, 'SEED', 'medium', language)
      for (const each of filtered.filter(each => !each.chain)) expect(each.word.length).toBeLessThanOrEqual(spam.FILTER)
      expect(filtered[0]!.speed).toBeCloseTo(plain[0]!.speed * spam.COFFEE)
    }
  })

  it('has typeable words, distinct patch initials and a multiplier capped at five', () => {
    for (const language of ['en', 'de']) {
      for (const word of [...SPAM_WORDS[language]!, ...PLAIN_WORDS[language]!]) expect(word).toMatch(/^[A-Z]+$/)
      for (const letter of CHAIN_LETTERS[language]!) expect(letter).toMatch(/^[A-Z ]+$/)
      const initials = Object.values(PATCH_WORDS[language]!).map(word => word[0])
      expect(new Set(initials).size).toBe(4)
    }
    expect(spam.multiplier(0)).toBe(1)
    expect(spam.multiplier(25)).toBe(3)
    expect(spam.multiplier(500)).toBe(5)
  })
})

describe('Spam Siege, played', () => {
  let wrapper: VueWrapper
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.useFakeTimers()
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('shreds the first spam by typing its word', async () => {
    wrapper = mount(SpamSiege, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.get('[data-start]').trigger('click')
    await vi.advanceTimersByTimeAsync(1200)
    const word = wrapper.get('[data-spam-word]').attributes('data-spam-word')!
    const typer = wrapper.get('[data-typer]')
    ;(typer.element as HTMLInputElement).value = word.toLowerCase()
    await typer.trigger('input')
    await vi.advanceTimersByTimeAsync(50)
    expect(wrapper.find(`[data-spam-word="${word}"]`).exists()).toBe(false)
    expect(wrapper.get('[data-score]').text()).not.toBe('00000')
  })

  async function holdFirstWave(): Promise<VueWrapper> {
    const mounted = mount(SpamSiege, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await mounted.get('[data-start]').trigger('click')
    const typer = mounted.get('[data-typer]')
    for (let i = 0; i < 400 && !mounted.find('[data-choice]').exists(); i++) {
      await vi.advanceTimersByTimeAsync(100)
      for (const each of mounted.findAll('[data-spam-word]')) {
        ;(typer.element as HTMLInputElement).value = each.attributes('data-spam-word')!
        await typer.trigger('input')
      }
    }
    expect(mounted.find('[data-choice]').exists()).toBe(true)
    return mounted
  }

  it('installs a patch tapped between waves', async () => {
    wrapper = await holdFirstWave()
    const option = wrapper.get('[data-patch]')
    const chosen = option.attributes('data-patch')
    await option.trigger('click')
    expect(wrapper.find('[data-choice]').exists()).toBe(false)
    expect(wrapper.get('[data-wave]').text()).toContain('2')
    if (chosen === 'coffee' || chosen === 'filter') expect(wrapper.find('[data-active-patches]').exists()).toBe(true)
  })

  it('installs a patch typed after a slip, the slipped letter starting its name', async () => {
    wrapper = await holdFirstWave()
    const chosen = wrapper.get('[data-patch]').attributes('data-patch') as spam.Patch
    const name = PATCH_WORDS.en![chosen]
    const typer = wrapper.get('[data-typer]')
    ;(typer.element as HTMLInputElement).value = `${name.slice(0, 2)}Q${name}`
    await typer.trigger('input')
    expect(wrapper.find('[data-choice]').exists()).toBe(false)
    expect(wrapper.get('[data-wave]').text()).toContain('2')
  })
})
