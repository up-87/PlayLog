import { describe, expect, it } from 'vitest'
import { at } from '@/games/quest/build'
import { center, goTo, roomAtSpot, roomsOf, setTile, tileAt, TILE, VEC, type Dir, type Spot } from '@/games/quest/engine'
import { newGame, WORLD } from '@/games/kernel/logic'
import { badRows, SPOTS } from '@/games/kernel/overworld'
import { AREAS, KERNEL_START, SECTORS } from '@/games/kernel/world'
import { Bot } from './questBot'

const W = at
const walk = (bot: Bot, s: Spot, what?: string) => bot.walkTo(s, what)
const below = (s: Spot): Spot => ({ col: s.col, row: s.row + 1 })

/** Boots: Sudo's blade, the Archivist's checksum, back out on the Grid. */
function boot() {
  const g = newGame('medium', undefined, 1)
  const bot = new Bot(g)
  bot.settle()
  walk(bot, SPOTS.sudoDoor, "Sudo's booth")
  bot.talkTo('sudo')
  expect(bot.has('sword')).toBe(true)
  walk(bot, W(0, 0, 7, 10), 'out of the booth')
  walk(bot, SPOTS.studyDoor, "the Archivist's study")
  bot.talkTo('archivist')
  expect(bot.has('shield')).toBe(true)
  walk(bot, W(1, 0, 7, 10), 'out of the study')
  expect(g.save.area).toBe('over')
  return { g, bot }
}

/** Lights every beacon of the room by sending the ping at it from the side. */
function lightWithPing(bot: Bot) {
  const g = bot.g
  for (let row = 0; row < g.tiles.length; row++) {
    for (let col = 0; col < g.tiles[row]!.length; col++) {
      if (tileAt(g, col, row) !== 'B' || roomAtSpot(g, col, row) !== g.room) continue
      let done = false
      for (const dir of ['right', 'left', 'down', 'up'] as Dir[]) {
        const from = { col: col - VEC[dir].x * 2, row: row - VEC[dir].y * 2 }
        if (!'.,'.includes(tileAt(g, from.col, from.row)) || roomAtSpot(g, from.col, from.row) !== g.room || !bot.path(from)) continue
        bot.useFrom(from, 'ping', dir)
        done = tileAt(g, col, row) === 'l'
        if (done) break
      }
      if (!done) bot.fail(`beacon at ${col},${row} did not light`)
    }
  }
}

function cache(bot: Bot) {
  walk(bot, SPOTS.cacheDoor, 'into the Cache')
  expect(bot.g.save.area).toBe('cache')
  bot.push(W(0, 2, 11, 3), 'down', 5)
  bot.open(W(0, 2, 1, 1), 'key behind the gate')
  bot.open(W(0, 2, 3, 10), 'map')
  walk(bot, W(2, 2, 3, 6), 'worm room')
  bot.wait(20)
  bot.open(W(2, 2, 7, 7), 'ping')
  walk(bot, W(0, 1, 10, 9), 'orb room')
  bot.approach(W(0, 1, 10, 8), 'the orb')
  bot.press('attack')
  bot.wait(10)
  bot.open(W(0, 1, 2, 2), 'key behind the pegs')
  bot.open(W(0, 0, 4, 4), 'compass')
  bot.open(W(0, 0, 11, 4), 'piece')
  walk(bot, W(2, 1, 3, 8), 'dark room')
  lightWithPing(bot)
  bot.open(W(2, 1, 7, 4), 'master key')
  walk(bot, W(1, 0, 8, 9), "Overflow's room")
  bot.beatBoss()
}

function archive(bot: Bot) {
  bot.useFrom({ col: 10, row: 35 }, 'ping', 'up')
  expect(bot.g.save.flags).toContain('blue:over')
  walk(bot, SPOTS.archiveDoor, 'into the Archive')
  expect(bot.g.save.area).toBe('archive')
  bot.open(W(0, 2, 13, 1), 'key in the stacks')
  bot.useFrom(W(2, 2, 6, 5), 'ping', 'up')
  bot.open(W(2, 2, 6, 10), 'key past the pegs')
  bot.open(W(2, 2, 10, 10), 'bits')
  walk(bot, W(2, 1, 3, 6), 'bomb room')
  bot.wait(30)
  bot.open(W(2, 1, 7, 5), 'fork bombs')
  bot.useFrom(W(2, 1, 7, 2), 'bombs', 'up')
  bot.open(W(2, 0, 5, 4), 'master key')
  bot.open(W(2, 0, 10, 4), 'piece')
  walk(bot, W(0, 1, 12, 5), 'shelves')
  bot.open(W(0, 1, 7, 4), 'map')
  bot.push(W(0, 0, 5, 6), 'down', 3)
  bot.open(W(0, 0, 3, 2), 'compass')
  walk(bot, W(1, 0, 8, 9), "the Crawler's room")
  bot.beatBoss()
}

function firewall(bot: Bot) {
  bot.useFrom({ col: SPOTS.chips.col, row: SPOTS.chips.row + 2 }, 'bombs', 'up')
  walk(bot, SPOTS.firewallDoor, 'into the Firewall')
  expect(bot.g.save.area).toBe('firewall')
  walk(bot, W(2, 2, 3, 6), 'guard room')
  bot.wait(30)
  bot.open(W(2, 2, 7, 8), 'key')
  bot.open(W(0, 2, 2, 3), 'map')
  walk(bot, W(0, 1, 12, 5), 'pit room')
  bot.wait(30)
  bot.open(W(0, 1, 2, 10), 'pointer')
  bot.useFrom(W(0, 1, 8, 3), 'bombs', 'left')
  bot.open(W(0, 1, 5, 3), 'key behind the crack')
  bot.open(W(0, 0, 7, 4), 'compass')
  walk(bot, W(2, 1, 3, 6), 'wire room')
  bot.useFrom(W(2, 0, 3, 8), 'pointer', 'up')
  bot.open(W(2, 0, 14, 1), 'master key')
  bot.useFrom(W(2, 0, 12, 3), 'pointer', 'down')
  bot.open(W(2, 0, 1, 9), 'piece')
  walk(bot, W(1, 0, 8, 9), "Rootkit's room")
  bot.beatBoss()
}

function kernel(bot: Bot) {
  bot.useFrom({ col: SPOTS.islePort.col, row: 17 }, 'pointer', 'up')
  bot.approach(SPOTS.kernelDoor, 'the seal')
  bot.press('attack')
  bot.settle()
  expect(bot.g.save.area).toBe('kernel')
  walk(bot, W(0, 2, 12, 6), 'arms')
  bot.wait(30)
  bot.open(W(0, 2, 7, 8), 'key')
  bot.open(W(2, 2, 7, 5), 'map')
  bot.useFrom(W(1, 1, 4, 6), 'ping', 'up')
  walk(bot, W(0, 1, 12, 8), 'nodes')
  lightWithPing(bot)
  bot.open(W(0, 1, 7, 4), 'compass')
  bot.useFrom(W(1, 1, 13, 5), 'bombs', 'right')
  bot.useFrom(W(2, 1, 4, 6), 'pointer', 'right')
  bot.open(W(2, 1, 12, 4), 'master key')
  bot.useFrom(W(2, 1, 10, 8), 'pointer', 'left')
  walk(bot, W(1, 0, 8, 9), 'the core')
  bot.beatBoss()
}

describe('Kernel Quest world', () => {
  it('has every row of the Grid the same width, and rooms the right size', () => {
    expect(badRows()).toEqual([])
    for (const def of Object.values(AREAS)) {
      const width = def.tiles[0]!.length
      expect(def.tiles.every(row => row.length === width), def.id).toBe(true)
      if (!def.open) expect(width % 16, def.id).toBe(0)
      if (!def.open) expect(def.tiles.length % 13, def.id).toBe(0)
    }
  })

  it('puts every cache on a cache, every process and arrival on open ground', () => {
    for (const def of Object.values(AREAS)) {
      for (const k of Object.keys(def.chests)) {
        const [col, row] = k.split(',').map(Number)
        expect('CQ', `${def.id} ${k}`).toContain(def.tiles[row!]![col!])
      }
      def.tiles.forEach((line, row) => [...line].forEach((char, col) => {
        if (char === 'C' || char === 'Q') expect(def.chests[`${col},${row}`], `${def.id} cache ${col},${row}`).toBeDefined()
      }))
      for (const npc of def.npcs) expect('.,;_p=', `${def.id} ${npc.id}`).toContain(def.tiles[npc.at.row]![npc.at.col])
      for (const warp of Object.values(def.warps)) expect('.,prR', `${def.id} → ${warp.area}`).toContain(WORLD.areas[warp.area]!.tiles[warp.at.row]![warp.at.col])
    }
  })

  it('has doors that meet: a doorway on one side of a wall has one on the other', () => {
    for (const id of SECTORS) {
      const tiles = AREAS[id].tiles
      const rows = tiles.length / 13
      const cols = tiles[0]!.length / 16
      for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
        for (let r = 0; r < 13 && cx + 1 < cols; r++) {
          const a = tiles[cy * 13 + r]![cx * 16 + 15]!
          const b = tiles[cy * 13 + r]![cx * 16 + 16]!
          expect(a === '#' || a === ' ', `${id} ${cx},${cy} right row ${r}: ${a}|${b}`).toBe(b === '#' || b === ' ')
        }
        for (let c = 0; c < 16 && cy + 1 < rows; c++) {
          const a = tiles[cy * 13 + 12]![cx * 16 + c]!
          const b = tiles[cy * 13 + 13]![cx * 16 + c]!
          expect(a === '#' || a === ' ', `${id} ${cx},${cy} bottom col ${c}: ${a}|${b}`).toBe(b === '#' || b === ' ')
        }
      }
    }
  })
})

describe('Kernel Quest, played through', () => {
  it('boots: Sudo gives the blade, the Archivist the checksum, and the sectors stay shut without them', () => {
    const g = newGame('medium', undefined, 1)
    const bot = new Bot(g)
    bot.settle()
    walk(bot, below(SPOTS.cacheDoor), 'before the Cache')
    bot.tick({ dy: -1 })
    for (let i = 0; i < 30; i++) bot.tick({ dy: -1 })
    expect(g.save.area).toBe('over')
    bot.settle()
    const after = boot()
    expect(after.bot.overlapping()).toBeUndefined()
  })

  it('is played from the plaza to the end in the order the Grid allows, never stuck', () => {
    const { g, bot } = boot()
    cache(bot)
    expect(g.save.prizes).toEqual(['logic'])
    expect(g.save.area).toBe('over')
    archive(bot)
    expect(g.save.prizes).toEqual(['logic', 'memory'])
    firewall(bot)
    expect(g.save.prizes).toEqual(['logic', 'memory', 'power'])
    kernel(bot)
    bot.settle(8000)
    expect(g.phase).toBe('won')
  }, 90_000)

  it('keeps the way shut until the thing that opens it is found', () => {
    const { g, bot } = boot()
    expect(bot.path(SPOTS.archiveDoor)).toBeUndefined()
    expect(bot.path(SPOTS.firewallDoor)).toBeUndefined()
    expect(bot.path(below(SPOTS.kernelDoor))).toBeUndefined()
    expect(bot.path(SPOTS.cacheDoor)).toBeDefined()
    expect(g.save.area).toBe('over')
  })

  it('has its caves, processes and cell pieces all within reach once the Grid is open', () => {
    const { g, bot } = boot()
    cache(bot)
    archive(bot)
    firewall(bot)
    const cells = () => g.save.pieces + (g.save.maxHp - 6 - 6) * 2
    // Kilo's grip lifts the block before the junk cave.
    walk(bot, { col: 74, row: 28 }, 'Kilo')
    bot.talkTo('kilo')
    expect(bot.has('glove')).toBe(true)
    bot.approach({ col: 24, row: 45 }, 'block')
    bot.press('attack')
    bot.face('right')
    bot.press('attack')
    bot.wait(30)
    walk(bot, SPOTS.junkCave, 'junk cave')
    bot.wait(20)
    bot.open(W(0, 0, 7, 2), 'piece in the junk cave')
    walk(bot, W(0, 0, 7, 12), 'out')
    // Bombs for the lost cave, the pointer across its pits.
    bot.useFrom({ col: 88, row: 45 }, 'bombs', 'up')
    walk(bot, SPOTS.lostCave, 'lost cave')
    bot.wait(20)
    bot.useFrom(W(1, 0, 5, 7), 'pointer', 'up')
    bot.open(W(1, 0, 12, 2), 'piece across the pits')
    bot.useFrom(W(1, 0, 11, 3), 'pointer', 'down')
    walk(bot, W(1, 0, 7, 12), 'out')
    // The ledge in the burnt circuits.
    bot.useFrom({ col: 82, row: 17 }, 'pointer', 'right')
    bot.open(SPOTS.ledgeChest, 'piece on the ledge')
    bot.useFrom({ col: 87, row: 18 }, 'pointer', 'left')
    // Defrag's codec, the cache in the data spring.
    walk(bot, { col: 45, row: 19 }, 'Defrag')
    bot.talkTo('defrag')
    expect(bot.has('flippers')).toBe(true)
    bot.open(SPOTS.poolChest, 'piece in the spring')
    // Fork's lost mouse.
    bot.talkTo('mouse')
    bot.talkTo('fork')
    expect(cells()).toBe(8)
    expect(g.save.maxHp).toBe(6 + 6 + 2 + 2)
  }, 90_000)

  it('goes into every room of every sector and back out, the view sliding over each time', () => {
    for (const id of SECTORS) {
      const g = newGame('medium', undefined, 1)
      const bot = new Bot(g)
      bot.settle()
      g.save.items.push('blade', 'ping', 'bombs', 'pointer', 'codec')
      g.save.beaten.push(AREAS[id].boss!)
      if (AREAS[id].prize) g.save.prizes.push(AREAS[id].prize!)
      g.save.flags.push(`container:${id}`)
      const into = Object.values(AREAS.over.warps).find(w => w.area === id) ?? KERNEL_START
      goTo(g, id, center(into.at), 'up')
      bot.settle()
      g.tiles.forEach((line, row) => line.forEach((char, col) => { if ('LKcGH'.includes(char)) setTile(g, col, row, 'D') }))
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
    }
  }, 60_000)

  it('comes out of every room and cave where it went in, clear of walls', () => {
    const { g, bot } = boot()
    for (const door of [SPOTS.sudoDoor, SPOTS.studyDoor]) {
      walk(bot, door, `door ${door.col},${door.row}`)
      expect(g.save.area).toBe('inside')
      const exit = Object.entries(AREAS.inside.warps).find(([, w]) => w.at.col === door.col && w.at.row === door.row + 1)!
      const [col, row] = exit[0].split(',').map(Number)
      walk(bot, { col: col!, row: row! }, 'way out')
      expect(g.save.area).toBe('over')
      expect(Math.floor(g.save.x / TILE)).toBe(door.col)
      expect(Math.floor(g.save.y / TILE)).toBe(door.row + 1)
    }
    expect(bot.overlapping()).toBeUndefined()
  })
})
