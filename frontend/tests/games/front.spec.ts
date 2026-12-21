import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import FrontEditor from '@/games/front/FrontEditor.vue'
import FrontGame from '@/games/front/FrontGame.vue'
import * as maps from '@/games/front/maps'
import * as front from '@/games/front/logic'
import { UNIT_SPRITES, TERRAIN_SPRITES } from '@/games/front/look'
import { LEVELS } from '@/games/registry'

const { W, H, tileAt } = front
const SEEDS = ['K7F3Q2', 'ABCD', 'ZZZZ99', 'QWERTY', 'MNPQ', 'HJK234']

/** A game on an empty plain, no properties but the two headquarters far apart, you to move. */
function bare(): front.Game {
  const game = front.newGame('K7F3Q2', 'medium', true)
  game.terrain = Array(W * H).fill('plain')
  game.owner = Array(W * H).fill(null)
  game.terrain[tileAt(0, 0)] = 'hq'
  game.owner[tileAt(0, 0)] = front.BOT
  game.terrain[tileAt(W - 1, H - 1)] = 'hq'
  game.owner[tileAt(W - 1, H - 1)] = front.YOU
  game.units = []
  game.players.forEach(player => { player.funds = 0; player.hadUnits = true; player.bot = false })
  game.turn = front.YOU
  return game
}
function put(game: front.Game, kind: front.Kind, owner: number, x: number, y: number, hp = 100): front.Unit {
  const unit = { id: game.nextUnit++, kind, owner, at: tileAt(x, y), hp, done: false }
  game.units.push(unit)
  return unit
}

describe('Grid Front', () => {
  it('draws every sprite on ten by ten pixels', () => {
    for (const rows of [...Object.values(UNIT_SPRITES), ...Object.values(TERRAIN_SPRITES)]) {
      expect(rows).toHaveLength(10)
      for (const row of rows) expect(row).toHaveLength(10)
    }
  })

  it.each(SEEDS)('deals the same fair map for seed %s: mirrored, two headquarters, roads between them', seed => {
    const map = front.makeMap(seed)
    expect(front.makeMap(seed)).toEqual(map)
    for (let tile = 0; tile < W * H; tile++) {
      const mirror = W * H - 1 - tile
      expect(map.terrain[mirror]).toBe(map.terrain[tile])
      expect(map.owner[mirror]).toBe(map.owner[tile] === null ? null : 1 - map.owner[tile]!)
    }
    expect(map.terrain.filter(kind => kind === 'hq')).toHaveLength(2)
    expect(map.terrain.filter((kind, tile) => kind === 'factory' && map.owner[tile] === front.YOU)).toHaveLength(2)
    expect(map.terrain.filter((kind, tile) => kind === 'airfield' && map.owner[tile] === front.YOU)).toHaveLength(1)
    expect(map.terrain.filter(kind => kind === 'city').length).toBeGreaterThanOrEqual(6)
  })

  it.each(LEVELS)('lets two %s bots play whole games to an end', level => {
    for (const seed of SEEDS.slice(0, 3)) {
      const game = front.newGame(seed, level, true)
      let steps = 0
      while (game.phase.kind === 'play' && steps++ < 20000) {
        front.botStep(game)
        for (const p of [0, 1]) expect(game.units.filter(unit => unit.owner === p).length).toBeLessThanOrEqual(front.ARMY)
      }
      expect(game.phase.kind, seed).toBe('over')
      expect(game.day).toBeLessThanOrEqual(front.DAY_LIMIT)
      for (const unit of game.units) expect(unit.hp).toBeGreaterThan(0)
      for (const player of game.players) expect(player.funds).toBeGreaterThanOrEqual(0)
      expect(new Set(game.units.map(unit => unit.at)).size).toBe(game.units.length)
      expect(JSON.parse(JSON.stringify(game))).toEqual(game)
    }
  }, 60000)

  it('moves each unit by its way of moving: no feet on the sea, no treads up a hill, never through the enemy', () => {
    const game = bare()
    const trooper = put(game, 'trooper', 0, 4, 6)
    game.terrain[tileAt(4, 5)] = 'sea'
    expect(front.destinations(game, trooper)).not.toContain(tileAt(4, 5))
    expect(front.destinations(game, trooper)).toContain(tileAt(4, 9))
    expect(front.destinations(game, trooper)).not.toContain(tileAt(4, 10))
    const tank = put(game, 'tank', 0, 1, 10)
    game.terrain[tileAt(2, 10)] = 'mountain'
    expect(front.destinations(game, tank)).not.toContain(tileAt(2, 10))
    put(game, 'trooper', 1, 1, 9)
    put(game, 'trooper', 1, 0, 10)
    put(game, 'trooper', 1, 1, 11)
    expect(front.destinations(game, tank)).toEqual([tank.at])
    const copter = put(game, 'copter', 0, 4, 4)
    expect(front.destinations(game, copter)).toContain(tileAt(4, 5))
  })

  it('strikes by health and cover, and the struck unit strikes back from beside it', () => {
    const game = bare()
    const tank = put(game, 'tank', 0, 4, 7)
    const other = put(game, 'tank', 1, 4, 5)
    const plain = front.forecast(game, tank, tileAt(4, 6), other)
    game.terrain[other.at] = 'forest'
    const forest = front.forecast(game, tank, tileAt(4, 6), other)
    expect(forest.deal[0]).toBeLessThan(plain.deal[0])
    expect(plain.take).toBeDefined()
    expect(front.act(game, { unit: tank.id, to: tileAt(4, 6), action: 'strike', target: other.id })).toBe(true)
    expect(other.hp).toBeLessThan(100)
    expect(tank.hp).toBeLessThan(100)
    expect(tank.done).toBe(true)
    expect(front.act(game, { unit: tank.id, to: tileAt(4, 7), action: 'wait' })).toBe(false)
    // A hurt unit hits softer.
    const weak = { ...other, hp: 30 }
    expect(front.damage(game, weak, { ...tank, hp: 100 }, 0)).toBeLessThan(front.damage(game, { ...other, hp: 100 }, { ...tank, hp: 100 }, 0))
  })

  it('lets a mortar strike from afar only without moving, and nothing strikes back at it', () => {
    const game = bare()
    const mortar = put(game, 'mortar', 0, 4, 8)
    const tank = put(game, 'tank', 1, 4, 5)
    expect(front.targetsFrom(game, mortar, tileAt(4, 7))).toEqual([])
    expect(front.targetsFrom(game, mortar, mortar.at).map(unit => unit.id)).toEqual([tank.id])
    expect(front.forecast(game, mortar, mortar.at, tank).take).toBeUndefined()
    front.act(game, { unit: mortar.id, to: mortar.at, action: 'strike', target: tank.id })
    expect(mortar.hp).toBe(100)
    expect(tank.hp).toBeLessThan(100)
    // A copter is out of its reach altogether.
    put(game, 'copter', 1, 4, 10)
    expect(front.targetsFrom(game, { ...mortar, done: false }, mortar.at).map(unit => unit.kind)).toEqual(['tank'])
  })

  it('captures a city in two turns at full health, starts over when the unit leaves, and wins with the headquarters', () => {
    const game = bare()
    const city = tileAt(4, 6)
    game.terrain[city] = 'city'
    const trooper = put(game, 'trooper', 0, 4, 7)
    front.act(game, { unit: trooper.id, to: city, action: 'capture' })
    expect(game.capture[city]).toBe(10)
    front.endTurn(game)
    front.endTurn(game)
    front.act(game, { unit: trooper.id, to: tileAt(4, 7), action: 'wait' })
    expect(game.capture[city]).toBe(front.CAPTURE)
    front.endTurn(game)
    front.endTurn(game)
    front.act(game, { unit: trooper.id, to: city, action: 'capture' })
    front.endTurn(game)
    front.endTurn(game)
    front.act(game, { unit: trooper.id, to: city, action: 'capture' })
    expect(game.owner[city]).toBe(front.YOU)
    expect(front.canCapture(game, trooper, city)).toBe(false)
    // A tank cannot capture.
    expect(front.canCapture(game, put(game, 'tank', 0, 0, 1), tileAt(0, 0))).toBe(false)
    // The enemy's headquarters ends the game.
    const raider = put(game, 'trooper', 0, 1, 0)
    game.capture[tileAt(0, 0)] = 5
    front.act(game, { unit: raider.id, to: tileAt(0, 0), action: 'capture' })
    expect(game.phase).toEqual({ kind: 'over', winner: front.YOU, why: 'hq' })
  })

  it('pays each property every day, repairs on your own properties for a price, and builds on free factories', () => {
    const game = bare()
    const factory = tileAt(5, 10)
    game.terrain[factory] = 'factory'
    game.owner[factory] = front.YOU
    const tank = put(game, 'tank', 0, 5, 10, 50)
    front.endTurn(game)
    front.endTurn(game)
    // Two properties pay 2000; two health steps of a tank cost 1400.
    expect(tank.hp).toBe(70)
    expect(game.players[0]!.funds).toBe(2000 - 1400)
    expect(front.build(game, factory, 'trooper')).toBe(false)
    game.units = game.units.filter(unit => unit !== tank)
    expect(front.build(game, factory, 'tank')).toBe(false)
    expect(front.build(game, factory, 'copter')).toBe(false)
    expect(front.build(game, factory, 'trooper')).toBe(false)
    game.players[0]!.funds = 1000
    expect(front.build(game, factory, 'trooper')).toBe(true)
    expect(game.players[0]!.funds).toBe(0)
    expect(front.unitAt(game, factory)!.done).toBe(true)
  })

  it('ends with the bigger side when the last day is over, and with a rout when an army is gone', () => {
    const game = bare()
    game.day = front.DAY_LIMIT
    game.terrain[tileAt(3, 3)] = 'city'
    game.owner[tileAt(3, 3)] = front.BOT
    put(game, 'trooper', 0, 5, 5)
    put(game, 'trooper', 1, 6, 6)
    front.endTurn(game)
    front.endTurn(game)
    expect(game.phase).toEqual({ kind: 'over', winner: front.BOT, why: 'days' })

    // Losing the last unit is no defeat while a factory can build another.
    const rebuild = bare()
    rebuild.terrain[tileAt(2, 2)] = 'factory'
    rebuild.owner[tileAt(2, 2)] = front.BOT
    const tank = put(rebuild, 'heavy', 0, 4, 6)
    const lone = put(rebuild, 'trooper', 1, 4, 4, 10)
    front.act(rebuild, { unit: tank.id, to: tileAt(4, 5), action: 'strike', target: lone.id })
    expect(rebuild.phase.kind).toBe('play')

    const rout = bare()
    const heavy = put(rout, 'heavy', 0, 4, 6)
    const last = put(rout, 'trooper', 1, 4, 4, 10)
    front.act(rout, { unit: heavy.id, to: tileAt(4, 5), action: 'strike', target: last.id })
    expect(rout.phase).toEqual({ kind: 'over', winner: front.YOU, why: 'rout' })
  })
})

describe('Grid Front on the page', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('builds a trooper at a factory, lets the bot play its turn, then moves the trooper', async () => {
    const page = mount(FrontGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
    const game = front.newGame('K7F3Q2', 'easy')
    const factory = game.terrain.findIndex((kind, tile) => kind === 'factory' && game.owner[tile] === front.YOU)
    expect(page.find('[data-funds]').text()).toContain('5000')
    await page.find(`[data-cell="${factory}"]`).trigger('click')
    await page.find('[data-buy="trooper"]').trigger('click')
    expect(page.find('[data-funds]').text()).toContain('4000')
    expect(page.findAll('[data-unit="trooper"][data-owner="0"]')).toHaveLength(1)
    await page.find('[data-end-turn]').trigger('click')
    for (let i = 0; i < 100 && !page.find('[data-end-turn]').exists(); i++) await vi.advanceTimersByTimeAsync(1000)
    expect(page.find('[data-end-turn]').exists()).toBe(true)
    expect(page.findAll('[data-owner="1"]').length).toBeGreaterThan(0)

    // Tap the trooper, then a tile it reaches, then wait there.
    await page.find(`[data-cell="${factory}"]`).trigger('click')
    const move = page.findAll('[data-move]')
    expect(move.length).toBeGreaterThan(1)
    const dest = front.destinations(game, { id: 0, kind: 'trooper', owner: 0, at: factory, hp: 100, done: false }).find(tile => tile !== factory)!
    await page.find(`[data-cell="${dest}"]`).trigger('click')
    await vi.advanceTimersByTimeAsync(800)
    await page.find('[data-wait]').trigger('click')
    expect(page.find(`[data-unit="trooper"][data-owner="0"]`).attributes('data-at')).toBe(String(dest))
    page.unmount()
  })
})

describe('Grid Front maps', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

  it('writes a map as text and reads it back, and tells what keeps one from being played', () => {
    const deal = front.makeMap('K7F3Q2')
    expect(maps.decodeMap(maps.encodeMap(deal))).toEqual(deal)
    const text = maps.mapText('  Twin   rivers ', deal)
    expect(text.startsWith('GF1:')).toBe(true)
    expect(maps.parseMapText(`\n ${text} \n`)).toEqual({ name: 'Twin rivers', deal })
    expect(maps.parseMapText('GF1:short:x')).toBeUndefined()
    expect(maps.parseMapText('hello')).toBeUndefined()
    expect(maps.problems(deal)).toEqual([])
    expect(maps.problems(maps.blankMap())).toEqual([])

    const noHq = maps.blankMap()
    noHq.terrain[noHq.terrain.indexOf('hq')] = 'plain'
    expect(maps.problems(noHq)).toContain('hq')
    const noFactory = maps.blankMap()
    noFactory.terrain = noFactory.terrain.map(kind => (kind === 'factory' ? 'plain' : kind))
    expect(maps.problems(noFactory)).toEqual(['builder'])
    const walled = maps.blankMap()
    for (let x = 0; x < W; x++) walled.terrain[tileAt(x, 7)] = 'sea'
    expect(maps.problems(walled)).toEqual(['path'])
  })

  it('keeps maps on the device, newest first, and drops them', () => {
    const first = maps.keepMap('One', maps.blankMap())
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
    maps.keepMap('Two', front.makeMap('ABCD'))
    vi.restoreAllMocks()
    expect(maps.savedMaps().map(map => map.name)).toEqual(['Two', 'One'])
    maps.keepMap('One again', maps.blankMap(), first)
    expect(maps.savedMaps()).toHaveLength(2)
    maps.dropMap(first)
    expect(maps.savedMaps().map(map => map.name)).toEqual(['Two'])
  })

  it('lays terrain mirrored, keeps one headquarters a side, undoes, keeps and plays the map', async () => {
    const editor = mount(FrontEditor, { props: { name: '', deal: maps.blankMap() }, global: { plugins: [i18n] } })
    const terrainAt = (tile: number) => editor.find(`[data-front-board] g[data-terrain]:nth-of-type(${tile + 1})`).attributes('data-terrain')
    await editor.find('[data-tool="sea"]').trigger('click')
    await editor.find(`[data-cell="${tileAt(0, 0)}"]`).trigger('click')
    expect(terrainAt(tileAt(0, 0))).toBe('sea')
    expect(terrainAt(tileAt(W - 1, H - 1))).toBe('sea')
    await editor.find('[data-mirror]').trigger('click')
    await editor.find(`[data-cell="${tileAt(1, 0)}"]`).trigger('click')
    expect(terrainAt(tileAt(1, 0))).toBe('sea')
    expect(terrainAt(tileAt(W - 2, H - 1))).toBe('plain')
    await editor.find('[data-undo]').trigger('click')
    expect(terrainAt(tileAt(1, 0))).toBe('plain')

    // A second headquarters for you turns the first into your city.
    const before = maps.blankMap().terrain.findIndex((kind, tile) => kind === 'hq' && maps.blankMap().owner[tile] === front.YOU)
    await editor.find('[data-tool="hq"]').trigger('click')
    await editor.find(`[data-cell="${tileAt(2, 11)}"]`).trigger('click')
    expect(terrainAt(tileAt(2, 11))).toBe('hq')
    expect(terrainAt(before)).toBe('city')
    expect(editor.find('[data-verdict]').text()).toBe('Ready to play.')

    // Walled off by the sea: not playable.
    await editor.find('[data-mirror]').trigger('click')
    await editor.find('[data-tool="sea"]').trigger('click')
    for (let x = 0; x < W; x++) await editor.find(`[data-cell="${tileAt(x, 7)}"]`).trigger('click')
    expect(editor.find('[data-verdict]').text()).toContain('on foot')
    expect(editor.find('[data-play-map]').attributes('disabled')).toBeDefined()
    for (let x = 0; x < W; x++) await editor.find('[data-undo]').trigger('click')
    expect(editor.find('[data-play-map]').attributes('disabled')).toBeUndefined()

    await editor.find('[data-map-name]').setValue('Coast')
    await editor.find('[data-keep-map]').trigger('click')
    expect(maps.savedMaps().map(map => map.name)).toEqual(['Coast'])
    await editor.find('[data-play-map]').trigger('click')
    const played = maps.parseMapText(editor.emitted('play')![0]![0] as string)!
    expect(played.name).toBe('Coast')
    expect(played.deal.terrain[tileAt(2, 11)]).toBe('hq')
    expect(maps.savedMaps()).toHaveLength(1)
    editor.unmount()
  })

  it('deals a map handed to its seed, and plays a map laid in the editor from the maps panel', async () => {
    vi.useFakeTimers()
    const laid = maps.blankMap()
    laid.terrain[tileAt(5, 5)] = 'mountain'
    maps.handMap('HANDED', maps.mapText('Hill', laid))
    const handed = mount(FrontGame, { props: { seed: 'HANDED', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
    expect(handed.find(`[data-front-board] g[data-terrain]:nth-of-type(${tileAt(5, 5) + 1})`).attributes('data-terrain')).toBe('mountain')
    handed.unmount()

    const page = mount(FrontGame, { props: { seed: 'K7F3Q2', level: 'easy', language: 'en' }, global: { plugins: [i18n] } })
    await page.find('[data-open-maps]').trigger('click')
    expect(page.find('[data-maps]').text()).toContain('No maps of your own yet.')
    await page.find('[data-paste-map]').setValue('nonsense')
    await page.find('[data-maps] form').trigger('submit')
    expect(page.find('[role="alert"]').exists()).toBe(true)
    await page.find('[data-new-map]').trigger('click')
    expect(page.find('[data-front-editor]').exists()).toBe(true)
    await page.find('[data-tool="forest"]').trigger('click')
    await page.find(`[data-cell="${tileAt(3, 3)}"]`).trigger('click')
    await page.find('[data-play-map]').trigger('click')
    expect(page.find('[data-front-editor]').exists()).toBe(false)
    expect(page.find(`[data-front-board] g[data-terrain]:nth-of-type(${tileAt(3, 3) + 1})`).attributes('data-terrain')).toBe('forest')
    expect(page.find('[data-funds]').text()).toContain('2000')

    // The map was kept, and can be dropped with a second tap.
    await page.find('[data-open-maps]').trigger('click')
    expect(page.findAll('[data-saved-map]')).toHaveLength(1)
    await page.find('[data-drop-saved]').trigger('click')
    expect(page.findAll('[data-saved-map]')).toHaveLength(1)
    await page.find('[data-drop-saved]').trigger('click')
    expect(page.findAll('[data-saved-map]')).toHaveLength(0)
    page.unmount()
    vi.useRealTimers()
  })
})
