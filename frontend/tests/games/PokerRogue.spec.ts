import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import type { Card, Suit } from '@/games/cards/engine/card-engine'
import PokerRogue from '@/games/rogue/PokerRogue.vue'
import { GO_ON, RESULT_ACTION, SAVE_GAME, type ResultAction } from '@/games/registry'
import { bossOf, deckFor, evaluate, firstLevels, payout, RULES, score, shopOffers, target, type Mod, type ModKey } from '@/games/rogue/logic'

let nextId = 0
const card = (text: string): Card => {
  const rank = { A: 14, K: 13, Q: 12, J: 11, T: 10 }[text[0]!] ?? Number(text[0])
  return { id: nextId++, rank, suit: text[1] as Suit, faceUp: true }
}
const cards = (text: string) => text.split(' ').map(card)
const mod = (key: ModKey, id = 100): Mod => ({ id, key, grown: 0 })
const context = (mods: Mod[] = []) => ({ mods, levels: firstLevels(), handsLeft: 2, discardsLeft: 1, money: 4 })

describe('Poker Rogue hands', () => {
  it('finds the poker hand and the cards that make it', () => {
    expect(evaluate(cards('AS'))).toMatchObject({ hand: 'high' })
    expect(evaluate(cards('KS KH 3D')).scoring.map((c) => c.rank)).toEqual([13, 13])
    expect(evaluate(cards('5S 5H 9D 9C 2D')).hand).toBe('twoPair')
    expect(evaluate(cards('AS 2H 3D 4C 5D')).hand).toBe('straight')
    expect(evaluate(cards('2S 7S 9S JS KS')).hand).toBe('flush')
    expect(evaluate(cards('9H TH JH QH KH')).hand).toBe('straightFlush')
    expect(evaluate(cards('4S 4H 4D 4C')).hand).toBe('quads')
    expect(evaluate(cards('3S 3H 3D 8C 8D')).hand).toBe('fullHouse')
    // Four of a suit is no flush.
    expect(evaluate(cards('2S 7S 9S JS')).hand).toBe('high')
  })

  it('scores the base, the scoring cards, then the mods', () => {
    // Pair of kings: 10 + 10 + 10 points, × 2.
    expect(score(cards('KS KH 3D'), context())).toMatchObject({ points: 30, mult: 2, total: 60 })
    // Overclock +4, Twin Core +8, Lean Build ×3.
    const modded = score(cards('KS KH 3D'), context([mod('overclock', 1), mod('twin', 2), mod('lean', 3)]))
    expect(modded).toMatchObject({ points: 30, mult: (2 + 4 + 8) * 3, total: 30 * 42 })
    // The kicker makes the 3 score too.
    expect(score(cards('KS KH 3D'), context([mod('kicker')])).points).toBe(33)
  })

  it('lets a boss mute cards', () => {
    const result = score(cards('KS KH'), { ...context(), boss: 'muteS' })
    expect(result.points).toBe(20)
    expect(result.steps.some((step) => step.muted)).toBe(true)
  })
})

describe('Poker Rogue runs', () => {
  it('raises the targets floor by floor and from round to round', () => {
    const rules = RULES.medium
    expect(target(1, 0, rules)).toBe(300)
    expect(target(1, 1, rules)).toBeGreaterThan(target(1, 0, rules))
    expect(target(2, 0, rules)).toBeGreaterThan(target(1, 2, rules) / 2)
    expect(target(8, 2, RULES.hard)).toBeGreaterThan(target(8, 2, rules))
  })

  it('deals the same decks, bosses and shops from the same seed', () => {
    expect(deckFor('K7F3Q2', 'medium', 1, 0).map((c) => c.id)).toEqual(deckFor('K7F3Q2', 'medium', 1, 0).map((c) => c.id))
    expect(deckFor('K7F3Q2', 'medium', 1, 0).map((c) => c.id)).not.toEqual(deckFor('K7F3Q2', 'medium', 1, 1).map((c) => c.id))
    expect(bossOf('K7F3Q2', 'hard', 3)).toBe(bossOf('K7F3Q2', 'hard', 3))
    const offers = shopOffers('K7F3Q2', 'easy', 1, 0, 0, [mod('overclock')])
    expect(offers).toHaveLength(3)
    expect(offers.some((offer) => offer.kind === 'mod' && offer.key === 'overclock')).toBe(false)
  })

  it('pays a reward, a dollar a hand left and interest', () => {
    expect(payout(1, 2, 23, [mod('bank')])).toEqual({ reward: 4, hands: 2, interest: 4, bank: 3 })
    expect(payout(0, 0, 100, []).interest).toBe(5)
  })
})

describe('Poker Rogue', () => {
  afterEach(() => vi.useRealTimers())

  it('deals a hand, plays chosen cards and scores them into the round', async () => {
    vi.useFakeTimers()
    const game = mount(PokerRogue, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await flushPromises()
    const hand = game.findAll('[data-hand] button')
    expect(hand).toHaveLength(8)
    expect(game.find('[data-hands]').text()).toBe('4')
    await hand[0]!.trigger('click')
    await hand[1]!.trigger('click')
    await game.find('[data-play]').trigger('click')
    expect(game.find('[data-hands]').text()).toBe('3')
    await vi.runAllTimersAsync()
    await flushPromises()
    expect(Number(game.find('[data-progress]').text().replace(/\D/g, ''))).toBeGreaterThan(0)
    expect(game.findAll('[data-hand] button')).toHaveLength(8)
    game.unmount()
  })

  it('shows the round banner once: a pick ends it, and a discard does not bring it back', async () => {
    vi.useFakeTimers()
    const game = mount(PokerRogue, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] }, attachTo: document.body })
    await flushPromises()
    expect(game.find('.rogue-banner').exists()).toBe(true)
    await game.findAll('[data-hand] button')[0]!.trigger('click')
    expect(game.find('.rogue-banner').exists()).toBe(false)
    await game.find('[data-discard]').trigger('click')
    await flushPromises()
    expect(game.find('.rogue-banner').exists()).toBe(false)
    game.unmount()
  })

  it('saves the run at each settled point and goes on from there', async () => {
    vi.useFakeTimers()
    const saves: unknown[] = []
    const keeper = { restored: undefined as unknown, save: (state: unknown) => saves.push(state) }
    const props = { seed: 'K7F3Q2', level: 'medium' as const, language: 'en' }
    const game = mount(PokerRogue, { props, global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: keeper } }, attachTo: document.body })
    await flushPromises()
    expect(saves).toHaveLength(1)
    await game.findAll('[data-hand] button')[0]!.trigger('click')
    await game.find('[data-play]').trigger('click')
    // Kept at once as it will be once scored: one hand fewer, its points in the round.
    const kept = saves.at(-1) as { handsLeft: number; roundScore: number; hand: number[] }
    expect(kept.handsLeft).toBe(3)
    expect(kept.roundScore).toBeGreaterThan(0)
    expect(kept.hand).toHaveLength(7)
    game.unmount()

    keeper.restored = kept
    const again = mount(PokerRogue, { props, global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: keeper } }, attachTo: document.body })
    await flushPromises()
    expect(again.find('[data-hands]').text()).toBe('3')
    expect(again.findAll('[data-hand] button')).toHaveLength(8)
    again.unmount()
  })

  const lastBossCleared = {
    v: 1, phase: 'cleared', floor: 8, stage: 2, money: 4, mods: [], levels: firstLevels(), runTotal: 9000, bestHand: 1234,
    nextModId: 1000, deck: [], hand: [], roundScore: 999999, handsLeft: 1, discardsLeft: 0, sortBy: 'rank', offers: [], rerolls: 0,
  }

  it('offers to keep going once a run is won, from the shop after the last boss', async () => {
    const finished = vi.fn()
    let offered: ResultAction | undefined
    const goOn = vi.fn()
    const game = mount(PokerRogue, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en', onFinished: finished },
      global: { plugins: [i18n], provide: {
        [SAVE_GAME as symbol]: { restored: lastBossCleared, save: () => {} },
        [RESULT_ACTION as symbol]: (action?: ResultAction) => { offered = action },
        [GO_ON as symbol]: goOn,
      } },
      attachTo: document.body,
    })
    await flushPromises()
    await game.find('[data-cash-out]').trigger('click')
    await vi.waitFor(() => expect(finished).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'WON' })))
    expect(offered?.label).toContain('∞')
    offered!.run()
    expect(goOn).toHaveBeenCalledWith('rogue-endless', expect.objectContaining({ phase: 'shop', floor: 8, stage: 2, bestHand: 1234, money: 4 + 5 + 1 + 0 }))
    expect((goOn.mock.calls[0]![1] as { offers: unknown[] }).offers).toHaveLength(3)
    game.unmount()
  })

  it('goes on past the last floor when endless, scored by its best hand', async () => {
    const finished = vi.fn()
    const game = mount(PokerRogue, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en', endless: true, onFinished: finished },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: lastBossCleared, save: () => {} } } },
      attachTo: document.body,
    })
    await flushPromises()
    expect(game.text()).toContain('∞')
    await game.find('[data-cash-out]').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 600))
    await flushPromises()
    expect(finished).not.toHaveBeenCalled()
    expect(game.find('[data-offer-index="0"]').exists()).toBe(true)
    game.unmount()
  })
})
