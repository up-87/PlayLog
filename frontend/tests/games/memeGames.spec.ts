import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import en from '@/i18n/en/games.json'
import de from '@/i18n/de/games.json'
import { Random } from '@/games/random'
import * as captcha from '@/games/captcha/logic'
import * as stonks from '@/games/stonks/logic'
import * as cat from '@/games/cat/logic'
import CaptchaGame from '@/games/captcha/CaptchaGame.vue'
import StonksGame from '@/games/stonks/StonksGame.vue'
import CatKeyboard from '@/games/cat/CatKeyboard.vue'

const LEVELS = ['easy', 'medium', 'hard'] as const

describe('I Am Not a Robot', () => {
  it('deals the same run for the same seed: a plain checkbox first, then no kind twice in a row', () => {
    for (const level of LEVELS) {
      const checks = captcha.run('K7F3Q2', level)
      expect(checks).toHaveLength(captcha.CHECKS)
      expect(checks[0]).toEqual({ kind: 'checkbox', dodges: 0 })
      for (let i = 1; i < checks.length; i++) expect(checks[i]!.kind).not.toBe(checks[i - 1]!.kind)
      expect(captcha.run('K7F3Q2', level)).toEqual(checks)
    }
  })

  it('checks each kind fairly', () => {
    const random = new Random('CHECK')
    const rules = captcha.RULES.medium
    for (let n = 0; n < 30; n++) {
      const grid = captcha.check('grid', rules, random) as Extract<captcha.Check, { kind: 'grid' }>
      expect(grid.cells).toHaveLength(9)
      expect(grid.picks.length).toBeGreaterThanOrEqual(2)
      expect(captcha.gridPassed(grid, grid.picks)).toBe(true)
      expect(captcha.gridPassed(grid, grid.picks.slice(1))).toBe(false)
      // No picture of the topic is among the filler.
      grid.cells.forEach((cell, i) => expect(captcha.TOPICS[grid.topic]!.includes(cell)).toBe(grid.picks.includes(i)))
      const count = captcha.check('count', rules, random) as Extract<captcha.Check, { kind: 'count' }>
      expect(count.field.filter(item => item.picture === count.target)).toHaveLength(count.answer)
      expect(count.options).toContain(count.answer)
      expect(new Set(count.options).size).toBe(4)
    }
    const word = captcha.check('type', rules, random) as Extract<captcha.Check, { kind: 'type' }>
    expect(word.word).toHaveLength(rules.letters)
    expect(captcha.typePassed(word, ` ${word.word.toUpperCase()} `)).toBe(true)
    const turned = { kind: 'rotate', picture: '🦒', turns: 3 } as const
    expect(captcha.rotatePassed(turned, 5)).toBe(true)
    expect(captcha.rotatePassed(turned, -3)).toBe(true)
    expect(captcha.rotatePassed(turned, 1)).toBe(false)
    const sum: Extract<captcha.Check, { kind: 'patience' }> = { kind: 'patience', a: 3, b: 4, wait: 3, options: [7, 6, 8, 9] }
    expect(captcha.patienceAnswer(sum, 7, 1)).toBe('quick')
    expect(captcha.patienceAnswer(sum, 7, 3.5)).toBe('ok')
    expect(captcha.patienceAnswer(sum, 8, 3.5)).toBe('wrong')
    const hold = { kind: 'hold', seconds: 3, slack: 0.3 } as const
    expect(captcha.holdAnswer(hold, 2.5)).toBe('short')
    expect(captcha.holdAnswer(hold, 3.2)).toBe('ok')
    expect(captcha.holdAnswer(hold, 3.4)).toBe('long')
    expect(captcha.pointsFor(7.9)).toBe(170)
  })
})

describe('Stonks', () => {
  it('deals the same minute for the same seed, every headline in time to show', () => {
    for (const level of LEVELS) {
      const market = stonks.market('K7F3Q2', level)
      expect(market.prices).toHaveLength(stonks.TICKS + 1)
      expect(market.prices.every(price => price >= 1)).toBe(true)
      expect(market.news).toHaveLength(stonks.RULES[level].headlines)
      for (const item of market.news) {
        expect(item.hits + stonks.PUSH_TICKS).toBeLessThanOrEqual(stonks.TICKS)
        expect(item.headline).toBeLessThan(stonks.HEADLINES[item.kind])
        if (item.kind !== 'fake') expect(Math.sign(item.push)).toBe(item.kind === 'up' ? 1 : -1)
      }
      expect(stonks.market('K7F3Q2', level)).toEqual(market)
    }
    expect(stonks.market('K7F3Q2', 'easy').news.some(item => item.kind === 'fake')).toBe(false)
  })

  it('pushes the price the way the news says', () => {
    const market = stonks.market('NEWS', 'easy')
    for (const item of market.news) {
      const before = market.prices[item.hits]!
      const after = market.prices[item.hits + stonks.PUSH_TICKS]!
      expect(Math.sign(after - before)).toBe(item.kind === 'up' ? 1 : -1)
    }
  })

  it('buys all in and sells all out, less the fee', () => {
    const rules = stonks.RULES.hard
    let account = stonks.buy(stonks.newAccount(), 100, rules)
    expect(account.cash).toBe(0)
    account = stonks.sell(account, 200, rules)
    expect(account.cash).toBeCloseTo(1000 * 0.995 * 2 * 0.995)
    expect(stonks.rating(900)).toBe('paper')
    expect(stonks.rating(1300)).toBe('retail')
    expect(stonks.rating(2000)).toBe('stonks')
    expect(stonks.rating(3000)).toBe('moon')
  })
})

describe('Cat on the Keyboard', () => {
  it('leaps further in more time, the space bar reached at its nearest point', () => {
    const keys = cat.keyboard('de')
    const key = (label: string) => keys.find(k => k.label === label)!
    expect(keys.map(k => k.label).join('')).toContain('QWERTZ')
    expect(cat.distance(key('G'), key('H'))).toBe(1)
    expect(cat.distance(key('V'), key(cat.SPACE))).toBe(1)
    expect(cat.leapMs(key('Q'), key('P'), cat.RULES.hard)).toBeGreaterThan(cat.leapMs(key('Q'), key('W'), cat.RULES.hard))
    expect(cat.besides(keys, key('G')).map(k => k.label).sort()).toEqual(['B', 'F', 'H', 'T', 'V', 'Z'].sort())
  })

  it('scores real words by their length, a cat\'s words twice, gibberish not at all', () => {
    expect(cat.scoreOf('DOG', 'en')).toBe(10)
    expect(cat.scoreOf('TABLE', 'en')).toBe(35)
    expect(cat.scoreOf('FISH', 'en')).toBe(40)
    expect(cat.scoreOf('QXZJ', 'en')).toBe(0)
    expect(cat.scoreOf('AT', 'en')).toBe(0)
    expect(cat.scoreOf('KATZE', 'de')).toBe(70)
    expect(cat.scoreOf('TISCH', 'de')).toBe(35)
    for (const language of ['en', 'de']) expect([...cat.dictionary(language)].every(word => /^[A-Z]{3,9}$/.test(word))).toBe(true)
  })

  it('slips a back paw only from medium on, and only onto a letter beside', () => {
    const keys = cat.keyboard('en')
    const g = keys.find(k => k.label === 'G')!
    const random = new Random('PAWS')
    expect(Array.from({ length: 50 }, () => cat.slip(keys, g, cat.RULES.easy, random)).every(paw => paw === undefined)).toBe(true)
    const slips = Array.from({ length: 200 }, () => cat.slip(keys, g, cat.RULES.hard, random)).filter(paw => paw)
    expect(slips.length).toBeGreaterThan(10)
    expect(slips.every(paw => cat.besides(keys, g).includes(paw!))).toBe(true)
  })
})

describe('the meme games\' texts', () => {
  it('has every headline and term in both languages', () => {
    for (const texts of [en, de]) {
      expect(texts.stonks.news.up).toHaveLength(stonks.HEADLINES.up)
      expect(texts.stonks.news.down).toHaveLength(stonks.HEADLINES.down)
      expect(texts.stonks.news.fake).toHaveLength(stonks.HEADLINES.fake)
      expect(texts.captcha.terms).toHaveLength(captcha.TERMS)
      expect(Object.keys(texts.captcha.topics).sort()).toEqual(Object.keys(captcha.TOPICS).sort())
    }
    i18n.global.locale.value = 'de'
    expect(i18n.global.t('games.stonks.news.down.0')).toBe(de.stonks.news.down[0])
    i18n.global.locale.value = 'en'
  })
})

describe('the meme games, played', () => {
  let wrapper: VueWrapper
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.useFakeTimers()
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })
  const props = { seed: 'K7F3Q2', level: 'easy' as const, language: 'en' }
  const mountGame = (game: object) => mount(game, { props, global: { plugins: [i18n] }, attachTo: document.body })

  it('passes the first check of I Am Not a Robot by ticking the box', async () => {
    wrapper = mountGame(CaptchaGame)
    await wrapper.get('[data-begin]').trigger('click')
    await wrapper.get('[data-tick]').trigger('click')
    expect(wrapper.get('[data-verdict]').attributes('data-ok')).toBe('true')
    expect(wrapper.get('[data-score]').text()).not.toBe('0000')
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.get('[data-progress]').text()).toContain('2/12')
  })

  it('lets the cat type a word and send it', async () => {
    wrapper = mountGame(CatKeyboard)
    for (const key of ['D', 'O', 'G', 'space']) {
      await wrapper.get(`[data-key="${key}"]`).trigger('pointerdown')
      await vi.advanceTimersByTimeAsync(400)
    }
    expect(wrapper.get('[data-sent="word"]').text()).toBe('dog')
    expect(wrapper.get('[data-score]').text()).toBe('0010')
  })

  it('starts Stonks on a hold and shows the account', async () => {
    wrapper = mountGame(StonksGame)
    expect(wrapper.get('[data-worth]').text()).toContain('1000')
    await wrapper.get('[data-hold]').trigger('pointerdown')
    expect(wrapper.find('[data-ready]').exists()).toBe(false)
    expect(wrapper.get('[data-hold]').text()).toContain('HOLDING')
  })
})
