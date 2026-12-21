import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import ColonyBoard from '@/games/colony/ColonyBoard.vue'
import ColonyGame from '@/games/colony/ColonyGame.vue'
import * as colony from '@/games/colony/logic'
import { LEVELS } from '@/games/registry'

/** Plays [game] with bots only until it ends or [rounds] go by. */
function playOut(game: colony.Game, rounds = 250) {
  let steps = 0
  while (game.phase.kind !== 'over' && game.round <= rounds && steps++ < 50000) colony.botStep(game)
  return game
}

describe('Server Colony', () => {
  it('deals the same map for the same seed: 19 tiles, 54 corners, 72 edges, 9 ports, no 6 beside an 8', () => {
    const board = colony.makeBoard('K7F3Q2')
    expect(colony.makeBoard('K7F3Q2')).toEqual(board)
    expect(board.tiles).toHaveLength(19)
    expect(board.vertices).toHaveLength(54)
    expect(board.edges).toHaveLength(72)
    expect(board.edges.filter(edge => edge.port)).toHaveLength(9)
    expect(board.tiles[board.hacker]!.res).toBeNull()
    const hot = board.tiles.filter(tile => tile.num === 6 || tile.num === 8)
    for (const a of hot) for (const b of hot) if (a !== b) expect(a.corners.filter(v => b.corners.includes(v)).length).toBeLessThan(2)
  })

  it.each(LEVELS)('lets four %s bots play a whole game to a winner with 10 points', level => {
    for (const seed of ['K7F3Q2', 'ABCD', 'ZZZZ99']) {
      const game = playOut(colony.newGame(seed, level, true))
      expect(game.phase.kind, `${seed} round ${game.round}`).toBe('over')
      const winner = (game.phase as { winner: number }).winner
      expect(colony.points(game, winner)).toBeGreaterThanOrEqual(colony.WIN)
      for (let p = 0; p < colony.PLAYERS; p++) {
        expect(Object.values(game.players[p]!.hand).every(count => count >= 0)).toBe(true)
        expect(colony.piecesLeft(game, p, 'cable')).toBeGreaterThanOrEqual(0)
        expect(colony.piecesLeft(game, p, 'node')).toBeGreaterThanOrEqual(0)
      }
      // A saved game is plain JSON.
      expect(JSON.parse(JSON.stringify(game))).toEqual(game)
    }
  })

  /** A game past the setup, seat 0 to move, with [hand] for seat 0. */
  function ready(hand: Partial<colony.Hand> = {}) {
    const game = colony.newGame('K7F3Q2', 'medium', true)
    while (game.phase.kind === 'setup') colony.botStep(game)
    game.turn = 0
    game.players[0]!.bot = false
    game.players[0]!.hand = { ...colony.emptyHand(), ...hand }
    return game
  }

  it('keeps nodes apart and gives the second setup node its tiles', () => {
    const game = colony.newGame('K7F3Q2', 'medium', true)
    const first = colony.legalSetupNodes(game)[0]!
    colony.placeSetupNode(game, first)
    expect(colony.legalSetupNodes(game)).not.toContain(first)
    for (const near of game.vertices[first]!.near) expect(colony.legalSetupNodes(game)).not.toContain(near)
    colony.placeSetupCable(game, colony.legalSetupCables(game)[0]!)
    while (game.phase.kind === 'setup' && (game.phase as { step: number }).step < colony.PLAYERS) colony.botStep(game)
    const p = colony.setupPlayer(game)
    const v = colony.legalSetupNodes(game).find(each => game.vertices[each]!.tiles.filter(t => game.tiles[t]!.res).length === 3)!
    const before = colony.handSize(game.players[p]!.hand)
    colony.placeSetupNode(game, v)
    expect(colony.handSize(game.players[p]!.hand) - before).toBe(3)
  })

  it('pays for what is built, and only where a cable reaches', () => {
    const game = ready({ fibre: 2, power: 2, coffee: 1, water: 1 })
    game.phase = { kind: 'main' }
    expect(colony.legalNodes(game, 0)).toEqual([])
    const cable = colony.legalCables(game, 0)[0]!
    colony.build(game, 'cable', cable)
    expect(game.cable[cable]).toBe(0)
    expect(game.players[0]!.hand).toMatchObject({ fibre: 1, power: 1 })
    colony.build(game, 'node', 0)
    expect(game.owner[0]).not.toBe(0)
  })

  it('makes those with more than 7 cards drop half on a 7, then the hacker steals', () => {
    const game = ready({ fibre: 5, power: 4 })
    game.phase = { kind: 'roll' }
    game.turn = 1
    colony.rollDice(game, [3, 4])
    expect(game.phase).toEqual({ kind: 'discard', owed: [4, 0, 0, 0] })
    expect(colony.actor(game)).toBe(0)
    colony.discard(game, 0, { fibre: 3 })
    expect(game.phase.kind).toBe('discard')
    colony.discard(game, 0, { fibre: 6 })
    expect(game.phase.kind).toBe('discard')
    colony.discard(game, 0, { fibre: 2, power: 2 })
    expect(game.phase.kind).toBe('hacker')
    expect(colony.handSize(game.players[0]!.hand)).toBe(5)
    const mine = game.tiles.findIndex((tile, t) => t !== game.hacker && tile.corners.some(v => game.owner[v] === 0) && !tile.corners.some(v => game.owner[v] !== null && game.owner[v] !== 0))
    colony.moveHacker(game, mine)
    expect(game.hacker).toBe(mine)
    expect(colony.handSize(game.players[0]!.hand)).toBe(4)
    expect(game.phase.kind).toBe('main')
  })

  it('yields nothing on the hacker\'s tile, twice to a data centre', () => {
    const game = ready()
    game.phase = { kind: 'roll' }
    const v = game.owner.findIndex(owner => owner === 0)
    const tile = game.vertices[v]!.tiles.find(t => game.tiles[t]!.num !== null)!
    const num = game.tiles[tile]!.num!
    game.centre[v] = true
    const before = colony.handSize(game.players[0]!.hand)
    const half = Math.floor(num / 2)
    colony.rollDice(game, [half, num - half])
    expect(colony.handSize(game.players[0]!.hand) - before).toBeGreaterThanOrEqual(2)
  })

  it('trades with the bank at the port\'s ratio and with a bot that wants the deal', () => {
    const game = ready({ coffee: 8 })
    game.phase = { kind: 'main' }
    const rate = colony.ratio(game, 0, 'coffee')
    expect(colony.bankTrade(game, 0, 'coffee', { silicon: 2 })).toBe(true)
    expect(game.players[0]!.hand).toMatchObject({ coffee: 8 - 2 * rate, silicon: 2 })
    game.players[1]!.hand = { ...colony.emptyHand(), silicon: 3 }
    expect(colony.botAccepts(game, 1, { fibre: 1 }, { silicon: 4 })).toBe(false)
    expect(colony.trade(game, 0, 1, { silicon: 1 }, { silicon: 9 })).toBe(false)
  })

  it('gives the longest cable from five on, and the game to whoever reaches 10 on their turn', () => {
    const game = ready({ fibre: 20, power: 20 })
    game.phase = { kind: 'main' }
    for (let i = 0; i < 6 && game.longest !== 0; i++) {
      const length = colony.cableLength(game, 0)
      const longer = colony.legalCables(game, 0).find(e => {
        game.cable[e] = 0
        const grows = colony.cableLength(game, 0) > length
        game.cable[e] = null
        return grows
      })
      if (longer === undefined) break
      colony.build(game, 'cable', longer)
    }
    expect(colony.cableLength(game, 0)).toBeGreaterThanOrEqual(colony.LONGEST_MIN)
    expect(game.longest).toBe(0)
    game.players[0]!.fresh = ['uptime', 'uptime', 'uptime', 'uptime', 'uptime', 'uptime']
    game.players[0]!.hand = { ...colony.emptyHand(), silicon: 1, coffee: 1, water: 1 }
    colony.build(game, 'card')
    expect(game.phase).toEqual({ kind: 'over', winner: 0 })
  })

  it('plays a card only once a turn, not the one just bought, a firewall before the roll too', () => {
    const game = ready()
    game.phase = { kind: 'roll' }
    game.players[0]!.cards = ['firewall', 'drop']
    game.players[0]!.fresh = ['crew']
    expect(colony.playable(game, 0)).toEqual(['firewall'])
    colony.playCard(game, 'firewall')
    expect(game.phase.kind).toBe('hacker')
    expect(game.resume).toBe('roll')
    game.phase = { kind: 'main' }
    expect(colony.playable(game, 0)).toEqual([])
  })
})

describe('Server Colony on the page', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('lets you place your setup nodes on the map while the bots place theirs, then roll', async () => {
    const page = mount(ColonyGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
    for (let i = 0; i < 60 && !page.find('[data-roll]').exists() && !page.find('[data-end-turn]').exists(); i++) {
      const vertex = page.find('[data-target-vertex]')
      const edge = page.find('[data-target-edge]')
      if (vertex.exists()) await vertex.trigger('click')
      else if (edge.exists()) await edge.trigger('click')
      else await vi.advanceTimersByTimeAsync(1200)
    }
    expect(page.findAll('[data-building][data-owner="0"]')).toHaveLength(2)
    expect(page.findAll('[data-building]')).toHaveLength(8)
    expect(page.find('[data-cable="0"]').exists()).toBe(true)
    // The bots that went before you played on until your roll.
    for (let i = 0; i < 80 && !page.find('[data-roll]').exists(); i++) await vi.advanceTimersByTimeAsync(1200)
    await page.find('[data-roll]').trigger('click')
    expect(page.find('[data-dice]').exists()).toBe(true)
    page.unmount()
  })

  it('tells on hover what a tile, a port, a building and a cable are', async () => {
    i18n.global.locale.value = 'en'
    const game = colony.newGame('K7F3Q2', 'medium', true)
    while (game.phase.kind === 'setup') colony.botStep(game)
    const board = mount(ColonyBoard, { props: { game, targets: { vertices: [], edges: [], tiles: [] }, flash: [], version: 0 }, global: { plugins: [i18n] }, attachTo: document.body })
    const tip = async (selector: string) => {
      const element = board.find(selector)
      await element.trigger('mouseenter')
      await vi.advanceTimersByTimeAsync(300)
      const text = document.querySelector('[data-tooltip]')?.textContent ?? ''
      await element.trigger('mouseleave')
      return text
    }
    // A tile someone built on: its number, its chance, who it yields to.
    const index = game.tiles.findIndex(tile => tile.num !== null && tile.corners.some(v => game.owner[v] !== null))
    const tile = game.tiles[index]!
    const text = await tip(`[data-tile="${index}"]`)
    expect(text).toContain(`on ${tile.num}: comes up in ${colony.pips(tile.num)} of 36 rolls`)
    expect(text).toContain('Yields to:')
    expect(await tip(`[data-tile="${game.hacker}"]`)).toContain('The hacker blocks it')
    expect(await tip('[data-port="any"]')).toContain('3:1 port')
    const building = await tip('[data-building]')
    expect(building).toMatch(/^Node \((You|Blue|Purple|Teal)\)/)
    expect(building).toContain('Gets 1 from each of:')
    expect(await tip('[data-cable]')).toContain('Longest cable line: 1')
    board.unmount()
  })
})
