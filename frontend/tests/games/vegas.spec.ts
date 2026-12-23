import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { Random } from '@/games/random'
import { CASINO_IDS, CASINOS, ESCORT, FACE_HEAT, LEVEL_RULES, MOTEL_RENT, NIGHT_MINUTES, WATCHED } from '@/games/vegas/data'
import * as l from '@/games/vegas/logic'
import * as w from '@/games/vegas/world'
import BlackjackPanel from '@/games/vegas/BlackjackPanel.vue'
import VegasGame from '@/games/vegas/VegasGame.vue'

const rand = (seed = 'K7F3Q2') => {
  const r = new Random(seed)
  return () => r.next()
}
const tileOf = (spot: { x: number; y: number }) => ({ x: Math.floor(spot.x / w.T), y: Math.floor(spot.y / w.T) })
const walkTo = (plan: w.Plan, to: { x: number; y: number }) => w.path(plan, tileOf(plan.spawn), to, (x, y) => w.walkable(plan, x, y))

describe('Vegas Heat', () => {
  describe('the run', () => {
    it('starts with the level\'s cash, no chips, the own clothes and the first night', () => {
      const run = l.newRun('K7F3Q2', 'medium')
      expect(run.cash).toBe(LEVEL_RULES.medium.cash)
      expect(l.chipsTotal(run)).toBe(0)
      expect(run.wearing).toBe('own')
      expect(l.clock(run.minute)).toBe('20:00')
      expect(l.clock(NIGHT_MINUTES - 1)).toBe('05:59')
    })

    it('heats a counter who bets big at a rich shoe, far more than a flat bettor, and twice as much with the pit watching', () => {
      const rose = CASINOS.rose
      const flat = l.handHeat(rose, { bet: 10, trueCount: 3, net: 10, watched: false })
      const counter = l.handHeat(rose, { bet: 200, trueCount: 3, net: 200, watched: false })
      const watched = l.handHeat(rose, { bet: 200, trueCount: 3, net: 200, watched: true })
      const gambler = l.handHeat(rose, { bet: 200, trueCount: -2, net: -200, watched: false })
      expect(counter).toBeGreaterThan(flat * 5)
      expect(watched).toBeCloseTo(counter * 2)
      expect(gambler).toBeLessThan(0)
      // The 6:5 house hardly minds.
      expect(l.handHeat(CASINOS.oasis, { bet: 200, trueCount: 3, net: 200, watched: false })).toBeLessThan(counter)
    })

    it('keeps heat per look, with a known face showing through every costume', () => {
      const run = l.newRun('K7F3Q2', 'medium')
      l.addHeat(run, 'rose', WATCHED)
      expect(l.pitReaction(run, 'rose')).toBe('watch')
      run.looks.push('cowboy')
      l.wear(run, 'cowboy')
      expect(l.heatOf(run, 'rose')).toBe(0)
      run.face.rose = 1
      expect(l.heatOf(run, 'rose')).toBe(FACE_HEAT)
      l.addHeat(run, 'rose', ESCORT)
      expect(l.pitReaction(run, 'rose')).toBe('escort')
    })

    it('throws a look out when walked out, and calls the police the next time', () => {
      const run = l.newRun('K7F3Q2', 'medium')
      run.chips.comet = 900
      expect(l.caughtMeans(run, 'comet')).toBe('escort')
      l.escortOut(run, 'comet')
      expect(l.isBanned(run, 'comet')).toBe(true)
      expect(run.face.comet).toBe(1)
      expect(l.caughtMeans(run, 'comet')).toBe('arrest')
      const night = run.night
      l.arrest(run, 'comet')
      expect(run.chips.comet).toBe(0)
      expect(run.cash).toBe(LEVEL_RULES.medium.cash - 500)
      expect(run.night).toBe(night + 1)
    })

    it('pays at the cage up to its limit a night, makes a hot winner wait, calls security on a thrown-out look, and wants an ID at the Monarch', () => {
      const run = l.newRun('K7F3Q2', 'medium')
      run.chips.horseshoe = 6000
      const first = l.cashOut(run, 'horseshoe', 6000)
      expect(first).toEqual({ kind: 'limit', paid: CASINOS.horseshoe.cashLimit, withId: false })
      expect(run.chips.horseshoe).toBe(6000 - CASINOS.horseshoe.cashLimit)
      expect(l.cashOut(run, 'horseshoe', 100).kind).toBe('limit')
      l.endNight(run, true)
      expect(l.cashOut(run, 'horseshoe', 100).kind).toBe('paid')

      run.chips.rose = 5000
      run.heat.rose.own = 60
      expect(l.cashOut(run, 'rose', 5000).kind).toBe('verify')
      expect(l.cashOut(run, 'rose', 5000, true).kind).toBe('paid')

      run.chips.oasis = 100
      run.banned.oasis.push('own')
      expect(l.cashOut(run, 'oasis', 100).kind).toBe('security')

      run.chips.monarch = 20000
      expect(l.cashOut(run, 'monarch', 12000)).toMatchObject({ kind: 'paid', withId: true })
      expect(run.face.monarch).toBe(1)
      run.items.push('fakeId')
      l.endNight(run, true)
      l.cashOut(run, 'monarch', 8000)
      expect(run.face.monarch).toBe(1)
    })

    it('ends a night with the motel paid and the heat halved, and the run after the last, won with the goal in cash', () => {
      const run = l.newRun('K7F3Q2', 'easy')
      run.heat.rose.own = 80
      run.barred.rose.push('own')
      const cash = run.cash
      expect(l.passTime(run, NIGHT_MINUTES)).toBe(true)
      expect(run.cash).toBe(cash - MOTEL_RENT)
      expect(run.heat.rose.own).toBe(40)
      expect(run.night).toBe(2)
      run.cash = LEVEL_RULES.easy.goal
      while (!run.over) l.endNight(run, false)
      expect(run.over).toBe('WON')
      const broke = l.newRun('K7F3Q2', 'easy')
      broke.cash = 3
      l.checkBroke(broke)
      expect(broke.over).toBe('LOST')
    })

    it('sells costumes and things once, for their price', () => {
      const run = l.newRun('K7F3Q2', 'easy')
      expect(l.buyLook(run, 'suit')).toBe(true)
      expect(run.wearing).toBe('suit')
      expect(l.buyLook(run, 'suit')).toBe(false)
      expect(l.buyItem(run, 'manual')).toBe(true)
      expect(run.cash).toBe(LEVEL_RULES.easy.cash - 350 - 250)
      expect(l.wear(run, 'chef')).toBe(false)
    })
  })

  describe('the places', () => {
    it('lays out every casino with its tables, bandits, cage and restrooms all within reach of the door', () => {
      for (const id of CASINO_IDS) {
        const plan = w.casinoPlan(id)
        expect(new Set(plan.tiles.map(row => row.length)).size, id).toBe(1)
        expect(plan.tables.filter(t => t.kind === 'blackjack').length, id).toBe(id === 'horseshoe' ? 2 : 3)
        expect(plan.tables.filter(t => t.kind === 'poker')).toHaveLength(1)
        expect(plan.slots.length).toBeGreaterThan(20)
        for (const table of plan.tables) {
          expect(w.tileAt(plan, table.dealer.x, table.dealer.y), `${id} dealer`).toBe('d')
          expect(walkTo(plan, { x: table.x + 1, y: table.y + table.h }).length, `${id} ${table.kind} ${table.index}`).toBeGreaterThan(0)
        }
        for (const slot of plan.slots) expect(walkTo(plan, { x: slot.x, y: slot.y + 1 }).length, `${id} slot`).toBeGreaterThan(0)
        const counter = plan.tiles.findIndex(row => row.includes('C'))
        expect(walkTo(plan, { x: plan.tiles[counter]!.indexOf('C'), y: counter + 1 }).length).toBeGreaterThan(0)
        const restroom = plan.tiles[0]!.indexOf('W')
        expect(walkTo(plan, { x: restroom, y: 1 }).length).toBeGreaterThan(0)
        expect(w.walkable(plan, tileOf(plan.spawn).x, tileOf(plan.spawn).y)).toBe(true)
      }
    })

    it('offers each strip door from the pavement in front of it', () => {
      const world = w.newWorld(w.stripPlan(), rand())
      for (const place of w.STRIP_PLACES) {
        const front = w.doorFront(place.place)
        world.player.x = front.x
        world.player.y = front.y
        world.player.dir = 'up'
        expect(w.promptAt(world)).toEqual({ kind: 'door', place: place.place })
      }
    })

    it('offers the table, the bandit and the cage when standing before them', () => {
      const plan = w.casinoPlan('rose')
      const world = w.newWorld(plan, rand())
      world.walkers = []
      const stand = (x: number, y: number) => {
        world.player.x = x * w.T + 8
        world.player.y = y * w.T + 8
        world.player.dir = 'up'
      }
      const table = plan.tables.find(t => t.kind === 'blackjack')!
      stand(table.x + 1, table.y + table.h)
      expect(w.promptAt(world)).toMatchObject({ kind: 'blackjack', table })
      stand(plan.slots[0]!.x, plan.slots[0]!.y + 1)
      expect(w.promptAt(world)).toEqual({ kind: 'slots', slot: 0 })
      const counter = plan.tiles.findIndex(row => row.includes('C'))
      stand(plan.tiles[counter]!.indexOf('C'), counter + 1)
      expect(w.promptAt(world)).toEqual({ kind: 'cashier' })
    })
  })

  describe('the staff', () => {
    /** A world with one guard, standing still and looking at [spot]. */
    function guarded() {
      const plan = w.casinoPlan('rose')
      const world = w.newWorld(plan, rand())
      world.walkers = []
      world.staff = world.staff.filter(s => s.kind === 'guard').slice(0, 1)
      const guard = world.staff[0]!
      // In the open aisle under the tables, looking right along it.
      guard.x = 3 * w.T + 8
      guard.y = 7 * w.T + 8
      guard.dir = 'right'
      guard.wait = 99
      guard.turn = 99
      return { world, guard }
    }

    it('know a thrown-out look they see for a moment, give chase and catch a player who stands still', () => {
      const { world } = guarded()
      world.player.x = 7 * w.T + 8
      world.player.y = 7 * w.T + 8
      const events: string[] = []
      for (let i = 0; i < 60 * 8 && !events.includes('caught'); i++) events.push(...w.stepWorld(world, 1 / 60, { x: 0, y: 0, run: false }, true))
      expect(events).toContain('spotted')
      expect(events).toContain('caught')
    })

    it('do not mind a look they never threw out', () => {
      const { world } = guarded()
      world.player.x = 7 * w.T + 8
      world.player.y = 7 * w.T + 8
      const events: string[] = []
      for (let i = 0; i < 60 * 4; i++) events.push(...w.stepWorld(world, 1 / 60, { x: 0, y: 0, run: false }, false))
      expect(events).toEqual([])
      expect(world.alert.mode).toBe('calm')
    })

    it('cannot see through a bandit, nor behind them, and lose a player hidden behind a plant unseen', () => {
      const { world, guard } = guarded()
      // Right behind the guard: out of the cone.
      world.player.x = guard.x - 30
      world.player.y = guard.y
      expect(w.sees(world, guard)).toBe(false)
      // A plant next to the player, nobody looking: hidden, and passed by.
      const plan = world.plan
      const row = plan.tiles.findIndex((r, y) => y > 0 && r.includes('p'))
      const x = plan.tiles[row]!.indexOf('p')
      const free = [[x + 1, row], [x - 1, row], [x, row + 1]].find(([fx, fy]) => w.walkable(plan, fx!, fy!))!
      world.player.x = free[0]! * w.T + 8
      world.player.y = free[1]! * w.T + 8
      guard.x = 25 * w.T
      guard.y = 15 * w.T
      guard.dir = 'down'
      expect(w.hide(world)).toBe(true)
      expect(world.alert.sawHide).toBe(false)
      guard.x = world.player.x + 12
      guard.y = world.player.y
      guard.dir = 'left'
      expect(w.sees(world, guard)).toBe(false)
    })

    it('call off a chase they lost sight of', () => {
      const { world } = guarded()
      world.staff = []
      w.startChase(world)
      world.staff = []
      const events: string[] = []
      for (let i = 0; i < 60 * 16; i++) events.push(...w.stepWorld(world, 1 / 60, { x: 0, y: 0, run: false }, false))
      expect(events).toContain('lost')
      expect(events).toContain('calm')
    })
  })

  describe('pages', () => {
    beforeEach(() => {
      i18n.global.locale.value = 'en'
      vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    })
    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })

    it('deals blackjack by the house rules and tells the page each hand', async () => {
      vi.useFakeTimers()
      const hands: { bet: number; net: number; stack: number }[] = []
      const wrapper = mount(BlackjackPanel, {
        props: { casino: 'rose', bots: 0, chips: 500, cash: 0, seed: 'K7F3Q2', counting: true, watched: false, buy: () => false, hand: info => (hands.push(info), 'none') },
        global: { plugins: [i18n] },
      })
      expect(wrapper.text()).toContain('Decks: 6')
      expect(wrapper.text()).toContain('Blackjack pays 3:2')
      for (let round = 0; round < 3; round++) {
        await wrapper.get('[data-chip="20"]').trigger('click')
        await wrapper.get('[data-deal]').trigger('click')
        for (let i = 0; i < 12 && wrapper.find('[data-move="stand"]').exists(); i++) await wrapper.get('[data-move="stand"]').trigger('click')
        await vi.advanceTimersByTimeAsync(10)
        expect(wrapper.find('[data-next]').exists()).toBe(true)
        await wrapper.get('[data-next]').trigger('click')
      }
      expect(hands).toHaveLength(3)
      expect(hands.every(hand => hand.bet === 20)).toBe(true)
      expect(hands.at(-1)!.stack).toBe(500 + hands.reduce((sum, hand) => sum + hand.net, 0))
      expect(wrapper.find('[data-count]').exists()).toBe(true)
      wrapper.unmount()
    })

    it('opens with the goal and goes out onto the strip', async () => {
      const wrapper = mount(VegasGame, { props: { seed: 'K7F3Q2', level: 'medium', language: 'en' }, global: { plugins: [i18n] } })
      await flushPromises()
      expect(wrapper.get('[data-panel="intro"]').text()).toContain('$15,000')
      await wrapper.get('[data-start]').trigger('click')
      expect(wrapper.find('[data-vegas-panel]').exists()).toBe(false)
      expect(wrapper.get('[data-night]').text()).toContain('Night 1 of 7')
      wrapper.unmount()
    })
  })
})
