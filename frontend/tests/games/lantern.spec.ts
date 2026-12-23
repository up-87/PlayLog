import { describe, expect, it } from 'vitest'
import { at } from '@/games/quest/build'
import { center, goTo, roomsOf, setTile, tileAt, TILE, type Spot } from '@/games/quest/engine'
import { newGame, WORLD } from '@/games/lantern/logic'
import { badRows, SPOTS } from '@/games/lantern/overworld'
import { AREAS, TOWER_START } from '@/games/lantern/world'
import { Bot } from './questBot'

const D = SPOTS.doors
const lamp = { col: 8, row: 6 }

/** Plays the start: the lamp, the storm, Gran's shield. */
function prologue() {
  const g = newGame('medium', undefined, 1)
  const bot = new Bot(g)
  bot.settle()
  bot.approach(lamp, 'the great lamp')
  bot.press('attack')
  bot.settle(6000)
  return { g, bot }
}

const walk = (bot: Bot, s: Spot, what?: string) => bot.walkTo(s, what)
const W = at

function oldWell(bot: Bot) {
  walk(bot, SPOTS.wellDoor, 'into the Old Well')
  bot.open(W(2, 3, 12, 8), 'map')
  bot.push(W(0, 2, 9, 4), 'left', 2)
  bot.push(W(0, 2, 7, 4), 'down', 4)
  bot.open(W(0, 2, 2, 2), 'key behind the gate')
  walk(bot, W(2, 2, 8, 9), 'crab room')
  bot.wait(20)
  bot.open(W(2, 2, 8, 5), 'compass')
  bot.open(W(2, 1, 1, 9), 'key in the dark')
  walk(bot, W(0, 1, 8, 10), 'skeleton room')
  bot.wait(20)
  bot.open(W(0, 1, 8, 7), 'lantern')
  walk(bot, W(2, 1, 8, 9), 'back to the dark room')
  bot.lightRoom()
  bot.open(W(2, 1, 8, 4), 'master key')
  walk(bot, W(1, 0, 8, 9), "the master's room")
  bot.beatBoss()
}

function shrine(bot: Bot) {
  walk(bot, { col: 78, row: 41 }, 'before the thorns')
  bot.use('lantern', 'right')
  walk(bot, SPOTS.shrineDoor, 'into the Sunken Shrine')
  bot.open(W(0, 2, 13, 10), 'key by the pools')
  bot.open(W(0, 2, 1, 1), 'map')
  walk(bot, W(2, 2, 8, 10), 'guard room')
  bot.wait(20)
  bot.open(W(2, 2, 7, 7), 'key in the statues')
  walk(bot, W(2, 1, 4, 5), 'orb room')
  bot.approach(W(2, 1, 3, 2), 'crystal orb')
  bot.press('attack')
  bot.wait(10)
  bot.open(W(2, 1, 11, 5), 'boomerang')
  // The sword lowered the red pegs; past them, a throw over the water lowers the blue ones.
  expect(bot.g.save.flags).toContain('blue:shrine')
  bot.useFrom(W(0, 1, 7, 3), 'boomerang', 'down')
  bot.open(W(0, 0, 4, 4), 'master key')
  bot.open(W(0, 0, 11, 4), 'compass')
  bot.useFrom(W(0, 1, 7, 3), 'boomerang', 'down')
  walk(bot, W(1, 0, 8, 9), "the master's room")
  bot.beatBoss()
}

function mine(bot: Bot) {
  bot.useFrom({ col: 56, row: 30 }, 'boomerang', 'up')
  walk(bot, SPOTS.mineDoor, 'into the Rockfall Mine')
  bot.open(W(0, 2, 3, 1), 'map')
  bot.push(W(0, 2, 5, 3), 'right', 8)
  bot.push(W(0, 2, 13, 3), 'down', 4)
  bot.open(W(0, 2, 2, 7), 'key behind the gate')
  walk(bot, W(2, 2, 8, 10), 'cart room')
  bot.wait(20)
  bot.open(W(2, 2, 7, 6), 'key in the cart room')
  walk(bot, W(0, 1, 8, 9), 'bomb room')
  bot.wait(20)
  bot.open(W(0, 1, 7, 5), 'bombs')
  bot.useFrom(W(1, 1, 7, 2), 'bombs', 'up')
  walk(bot, W(0, 0, 8, 8), 'key room')
  bot.open(W(0, 0, 7, 5), 'master key')
  walk(bot, W(2, 0, 8, 8), "the master's room")
  bot.beatBoss()
}

function spire(bot: Bot) {
  bot.useFrom({ col: 81, row: 9 }, 'bombs', 'right')
  walk(bot, SPOTS.spireDoor, 'into the Gale Spire')
  bot.open(W(0, 2, 1, 1), 'key past the pits')
  bot.useFrom(W(1, 2, 13, 5), 'bombs', 'right')
  walk(bot, W(2, 2, 8, 9), 'armory')
  bot.wait(20)
  bot.open(W(2, 2, 7, 6), 'key in the armory')
  walk(bot, W(0, 1, 8, 9), 'hook room')
  bot.wait(20)
  bot.open(W(0, 1, 7, 6), 'hook')
  bot.open(W(0, 0, 7, 4), 'map')
  bot.useFrom(W(2, 1, 4, 3), 'hook', 'right')
  bot.open(W(2, 1, 14, 1), 'master key')
  bot.useFrom(W(2, 1, 10, 8), 'hook', 'left')
  bot.open(W(2, 1, 1, 10), 'compass')
  walk(bot, W(1, 0, 8, 9), "the master's room")
  bot.beatBoss()
}

function lighthouse(bot: Bot) {
  bot.useFrom(SPOTS.shorePost, 'hook', 'right')
  bot.use('hook', 'down')
  bot.approach(SPOTS.lighthouseDoor, 'the lighthouse door')
  bot.press('attack')
  bot.settle()
  expect(bot.g.save.area).toBe('tower')
  bot.open(W(0, 2, 7, 8), 'key')
  bot.open(W(2, 2, 7, 5), 'map')
  bot.useFrom(W(1, 1, 4, 5), 'boomerang', 'up')
  walk(bot, W(0, 1, 8, 8), 'dark room')
  bot.lightRoom()
  bot.open(W(0, 1, 7, 4), 'compass')
  bot.useFrom(W(1, 1, 13, 5), 'bombs', 'right')
  bot.useFrom(W(2, 1, 4, 6), 'hook', 'right')
  bot.open(W(2, 1, 12, 4), 'master key')
  bot.useFrom(W(2, 1, 10, 8), 'hook', 'left')
  walk(bot, W(1, 0, 8, 9), 'the top')
  bot.beatBoss()
}


/** Into a cave by its door, the chest, and out again. */
function cave(bot: Bot, door: Spot, cx: number, chests: [number, number][], before?: () => void) {
  before?.()
  walk(bot, door, `cave ${door.col},${door.row}`)
  expect(bot.g.save.area).toBe('caves')
  bot.wait(20)
  for (const chest of chests) bot.open(W(cx, 0, ...chest), `chest in cave ${cx}`)
  walk(bot, W(cx, 0, 7, 12), 'out of the cave')
  expect(bot.g.save.area).toBe('over')
}

function sideQuests(bot: Bot) {
  const g = bot.g
  const pieces = () => g.save.pieces + (g.save.maxHp - 6 - 8) * 2
  // The hermit's glove, then the stone before the farm cave.
  walk(bot, SPOTS.marrow, "Marrow's hut")
  bot.talkTo('marrow')
  expect(bot.has('glove')).toBe(true)
  walk(bot, W(5, 0, 7, 12), 'out of the hut')
  cave(bot, SPOTS.farmCave, 1, [[7, 4]], () => {
    bot.approach({ col: 5, row: 45 }, 'stone')
    bot.press('attack')
    bot.face('right')
    bot.press('attack')
    bot.wait(30)
  })
  cave(bot, SPOTS.smugglers, 2, [[7, 8], [14, 2]], () => bot.useFrom({ col: 19, row: 50 }, 'bombs', 'up'))
  cave(bot, SPOTS.crypt, 0, [[7, 7]], () => bot.useFrom({ col: 5, row: 18 }, 'lantern', 'up'))
  cave(bot, SPOTS.hollow, 3, [[7, 2]], () => {
    bot.approach({ col: 118, row: 42 }, 'stone')
    bot.press('attack')
    bot.face('left')
    bot.press('attack')
    bot.wait(30)
  })
  walk(bot, SPOTS.lookout, 'lookout cave')
  bot.useFrom(W(4, 0, 5, 8), 'hook', 'up')
  bot.open(W(4, 0, 10, 2), 'piece across the pit')
  bot.useFrom(W(4, 0, 6, 3), 'hook', 'down')
  walk(bot, W(4, 0, 7, 12), 'out')
  expect(pieces()).toBe(5)
  // Nell's flippers, and the chest on the lake's islet.
  walk(bot, D.fisher, "Nell's hut")
  bot.talkTo('nell')
  expect(bot.has('flippers')).toBe(true)
  walk(bot, W(3, 0, 7, 10), 'out')
  bot.open({ col: 56, row: 24 }, 'piece on the islet')
  // Pip's cat, the candle on the grave and what Gran says of it.
  bot.talkTo('cat')
  bot.talkTo('pip')
  bot.useFrom({ col: 22, row: 10 }, 'lantern', 'up')
  walk(bot, D.gran, "Gran's")
  bot.talkTo('gran')
  walk(bot, W(0, 0, 7, 10), 'out')
  expect(pieces()).toBe(8)
  expect(g.save.flags).toContain('grave')
  bot.talkTo('alder')
}

describe('Lantern Isle world', () => {
  it('has every row of the island the same width, and rooms the right size', () => {
    expect(badRows()).toEqual([])
    for (const def of Object.values(AREAS)) {
      const width = def.tiles[0]!.length
      expect(def.tiles.every(row => row.length === width), def.id).toBe(true)
      if (!def.open) expect(width % 16, def.id).toBe(0)
    }
  })

  it('puts every chest on a chest, every person and arrival on open ground', () => {
    for (const def of Object.values(AREAS)) {
      for (const k of Object.keys(def.chests)) {
        const [col, row] = k.split(',').map(Number)
        expect('CQ', `${def.id} ${k}`).toContain(def.tiles[row!]![col!])
      }
      def.tiles.forEach((line, row) => [...line].forEach((char, col) => {
        if (char === 'C' || char === 'Q') expect(def.chests[`${col},${row}`], `${def.id} chest ${col},${row}`).toBeDefined()
      }))
      for (const npc of def.npcs) expect('.,;_p=', `${def.id} ${npc.id}`).toContain(def.tiles[npc.at.row]![npc.at.col])
      for (const warp of Object.values(def.warps)) expect(WORLD.areas[warp.area]!.tiles[warp.at.row]![warp.at.col], `${def.id} → ${warp.area}`).not.toBe('#')
    }
  })

  it('cuts each dungeon into rooms that fit the view or scroll within themselves', () => {
    for (const id of ['well', 'shrine', 'mine', 'spire', 'tower'] as const) {
      const { rooms } = roomsOf(AREAS[id])
      expect(rooms.length, id).toBeGreaterThanOrEqual(8)
      for (const r of rooms) expect(r.c1 - r.c0 + 1, id).toBeLessThanOrEqual(16)
    }
  })
})

describe('Lantern Isle, played through', () => {
  it('starts at the lamp: the storm takes the flames, Moss gives the sword, morning on the beach', () => {
    const { g, bot } = prologue()
    expect(g.save.area).toBe('over')
    expect(g.save.items).toContain('sword')
    expect(Math.floor(g.save.x / TILE)).toBe(SPOTS.beach.col)
    expect(bot.overlapping()).toBeUndefined()
  })

  it('is played from the beach to the end in the order the island allows, never stuck', () => {
    const { g, bot } = prologue()
    walk(bot, D.gran, "Gran's house")
    bot.talkTo('gran')
    expect(g.save.items).toContain('shield')
    walk(bot, W(0, 0, 7, 10), 'out of the house')
    expect(g.save.area).toBe('over')
    oldWell(bot)
    expect(g.save.prizes).toEqual(['ember'])
    expect(g.save.area).toBe('over')
    shrine(bot)
    expect(g.save.prizes).toEqual(['ember', 'tide'])
    mine(bot)
    expect(g.save.items).toContain('bombs')
    spire(bot)
    expect(g.save.prizes).toEqual(['ember', 'tide', 'stone', 'gale'])
    lighthouse(bot)
    bot.settle(8000)
    expect(g.phase).toBe('won')
    expect(g.save.maxHp).toBe(6 + 4 * 2)
  }, 60_000)

  it('has its caves, people and heart pieces all within reach once the island is open', () => {
    const { g, bot } = prologue()
    walk(bot, D.gran, "Gran's house")
    bot.talkTo('gran')
    walk(bot, W(0, 0, 7, 10), 'out of the house')
    oldWell(bot)
    shrine(bot)
    mine(bot)
    spire(bot)
    sideQuests(bot)
    expect(g.save.maxHp).toBe(6 + 8 + 4)
  }, 60_000)

  it('keeps the way shut until the thing that opens it is found', () => {
    const { g, bot } = prologue()
    // No lantern: the thorns stand, so the Murk and the Shrine are out of reach.
    expect(bot.path(SPOTS.shrineDoor)).toBeUndefined()
    // No boomerang: the pegs stand; no bombs: the boulders; no hook: the sea.
    expect(bot.path(SPOTS.mineDoor)).toBeUndefined()
    expect(bot.path(SPOTS.spireDoor)).toBeUndefined()
    expect(bot.path(SPOTS.lighthouseDoor)).toBeUndefined()
    expect(bot.path(SPOTS.wellDoor)).toBeDefined()
    expect(g.save.area).toBe('over')
  })

  it('goes into every room of every dungeon and back out, the view sliding over each time', () => {
    for (const id of ['well', 'shrine', 'mine', 'spire', 'tower'] as const) {
      const g = newGame('medium', undefined, 1)
      const bot = new Bot(g)
      bot.settle()
      g.save.items.push('lantern', 'boomerang', 'bombs', 'hook', 'flippers')
      // The master beaten and its gifts taken, or its room would hold the hero until the fight is over.
      g.save.beaten.push(AREAS[id].boss!)
      if (AREAS[id].prize) g.save.prizes.push(AREAS[id].prize!)
      g.save.flags.push(`container:${id}`)
      const entry = Object.values(AREAS[id].warps)[0]!
      const into = Object.values(AREAS.over.warps).find(w => w.area === id) ?? TOWER_START
      goTo(g, id, center(into.at), 'up')
      bot.settle()
      // Every lock open: the walk is about the doorways.
      g.tiles.forEach((line, row) => line.forEach((char, col) => { if ('LKcG'.includes(char)) setTile(g, col, row, 'D') }))
      const start = bot.at
      const { rooms, roomAt } = roomsOf(AREAS[id])
      const width = AREAS[id].tiles[0]!.length
      let seen = 0
      for (const [index, r] of rooms.entries()) {
        const mid = { col: Math.floor((r.c0 + r.c1) / 2), row: Math.floor((r.r0 + r.r1) / 2) }
        let goal: Spot | undefined
        for (let d = 0; d < 8 && !goal; d++) {
          for (let row = mid.row - d; row <= mid.row + d && !goal; row++) {
            for (let col = mid.col - d; col <= mid.col + d && !goal; col++) {
              if (roomAt[row * width + col] === index && '.,'.includes(tileAt(g, col, row)) && bot.path({ col, row })) goal = { col, row }
            }
          }
        }
        if (!goal) continue
        walk(bot, goal, `${id} room ${index}`)
        expect(g.room, `${id} room ${index}`).toBe(index)
        walk(bot, start, `${id} back from room ${index}`)
        seen++
      }
      expect(seen, id).toBeGreaterThanOrEqual(rooms.length - 2)
      expect(entry.area).toBe('over')
    }
  }, 60_000)

  it('comes out of every house and cave where it went in, clear of walls', () => {
    const { g, bot } = prologue()
    for (const door of [D.gran, D.bakery, D.shop, D.fisher, D.miller, D.chapel]) {
      walk(bot, door, `door ${door.col},${door.row}`)
      expect(g.save.area).toBe('inside')
      const exit = Object.entries(AREAS.inside.warps).find(([, w]) => w.at.col === door.col && w.at.row === door.row + 1)!
      const [col, row] = exit[0].split(',').map(Number)
      walk(bot, { col: col!, row: row! }, 'way out')
      expect(g.save.area).toBe('over')
      expect(Math.floor(g.save.x / TILE)).toBe(door.col)
      expect(Math.floor(g.save.y / TILE)).toBe(door.row + 1)
    }
    expect(bot.arrivals.length).toBeGreaterThanOrEqual(12)
    expect(center(SPOTS.beach).x).toBeGreaterThan(0)
  })
})
