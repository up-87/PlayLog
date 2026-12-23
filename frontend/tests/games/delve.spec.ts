import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import DelveGame from '@/games/delve/DelveGame.vue'
import { stats } from '@/games/delve/cards'
import { endTurn, enter, FLOORS, newRun, playCard, rest, takeReward, type Run } from '@/games/delve/logic'
import { playRun } from './delveBot'

const fightOf = (run: Run) => {
  if (run.screen.kind !== 'fight') throw new Error('no fight')
  return run.screen.fight
}

describe('Delve Deck', () => {
  it('deals a map of twelve floors with bosses on 6 and 12, the same for the same seed', () => {
    const run = newRun('K7F3Q2', 'medium')
    expect(run.map).toHaveLength(FLOORS)
    expect(run.map[5]).toEqual(['boss'])
    expect(run.map[11]).toEqual(['boss'])
    expect(newRun('K7F3Q2', 'medium').map).toEqual(run.map)
    expect(run.deck).toHaveLength(10)
  })

  it('upgrades a card’s numbers', () => {
    expect(stats({ id: 'strike', up: false }).damage).toBe(6)
    expect(stats({ id: 'strike', up: true }).damage).toBe(9)
    expect(stats({ id: 'expose', up: true }).cost).toBe(0)
  })

  it('plays a fight: energy, damage through block, vulnerability, foes hitting back', () => {
    const run = newRun('K7F3Q2', 'medium')
    enter(run, 0)
    const fight = fightOf(run)
    expect(fight.hand).toHaveLength(5)
    expect(fight.energy).toBe(3)
    const foe = fight.foes[0]!
    foe.block = 2
    const hp = foe.hp
    fight.hand[0] = { id: 'strike', up: false }
    playCard(run, 0, 0)
    expect(foe.hp).toBe(hp - 4)
    expect(fight.energy).toBe(2)
    foe.vulnerable = 1
    fight.hand[0] = { id: 'strike', up: false }
    const before = foe.hp
    playCard(run, 0, 0)
    expect(before - foe.hp).toBe(9)
    const myHp = run.hp
    foe.intent = { damage: 5 }
    fight.me.block = 3
    if (run.screen.kind === 'fight') endTurn(run)
    if (run.screen.kind === 'fight') expect(run.hp).toBe(myHp - 2)
  })

  it('rewards a fight won, and a campfire heals or upgrades', () => {
    const run = newRun('K7F3Q2', 'medium')
    enter(run, 0)
    for (const foe of fightOf(run).foes) foe.hp = 1
    fightOf(run).hand[0] = { id: 'cleave', up: false }
    playCard(run, 0)
    expect(run.screen.kind).toBe('reward')
    if (run.screen.kind !== 'reward') return
    const card = run.screen.reward.cards[0]!
    takeReward(run, card)
    expect(run.deck).toHaveLength(11)
    expect(run.screen.kind).toBe('map')
    run.screen = { kind: 'rest', done: false }
    rest(run, 0)
    expect(run.deck[0]!.up).toBe(true)
  })

  it('a plain player gets through easy runs, and every run ends', () => {
    let wins = 0
    for (let k = 0; k < 8; k++) {
      const run = playRun(newRun(`T${k}`, 'easy'))
      expect(run.screen.kind).toBe('over')
      if (run.screen.kind === 'over' && run.screen.won) wins++
    }
    expect(wins).toBeGreaterThan(0)
  }, 60_000)

  describe('page', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      vi.useFakeTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('enters a room from the map, plays a card and ends a turn', async () => {
      const wrapper = mount(DelveGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
      const rooms = wrapper.findAll('[data-floor="1"] [data-room]')
      expect(rooms).toHaveLength(2)
      await rooms[0]!.trigger('click')
      expect(wrapper.findAll('[data-hand-card]')).toHaveLength(5)
      expect(wrapper.find('[data-intent]').exists()).toBe(true)
      const energy = () => wrapper.findAll('[data-energy] .bg-\\[\\#ffd23f\\]').length
      expect(energy()).toBe(3)
      await wrapper.get('[data-hand-card="0"]').trigger('click')
      if (wrapper.find('[data-foe="0"].targetable').exists()) await wrapper.get('[data-foe="0"]').trigger('click')
      expect(energy()).toBeLessThan(3)
      await wrapper.get('[data-end-turn]').trigger('click')
      expect(energy()).toBe(3)
      wrapper.unmount()
    })
  })
})
