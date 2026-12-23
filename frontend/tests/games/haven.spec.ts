import { describe, expect, it } from 'vitest'
import * as s from '@/games/haven/sim'
import * as w from '@/games/haven/world'
import { facesOut, meshChunk, FLOATS } from '@/games/haven/mesh'

/** Turns the player to look at the middle of a block from where they stand. */
function lookAt(game: s.Game, x: number, y: number, z: number) {
  const eye = s.eyeOf(game)
  const dx = x + 0.5 - eye.x
  const dy = y + 0.5 - eye.y
  const dz = z + 0.5 - eye.z
  game.player.yaw = Math.atan2(dz, dx)
  game.player.pitch = Math.atan2(dy, Math.hypot(dx, dz))
}

/** Stands the player beside block (x, y, z), on solid ground, with air round them. */
function standBeside(game: s.Game, x: number, y: number, z: number) {
  const { world } = game
  for (let dy = -1; dy <= 3; dy++) for (let dx = dy === -1 ? 0 : 1; dx <= 3; dx++) for (let dz = -1; dz <= 1; dz++) w.setBlock(world, x + dx, y + dy, z + dz, dy === -1 ? w.STONE : w.AIR)
  Object.assign(game.player, { x: x + 2.5, y, z: z + 0.5, vx: 0, vy: 0, vz: 0, fall: y })
}

function dig(game: s.Game, seconds: number) {
  for (let i = 0; i < seconds * 60; i++) s.step(game, { ...s.IDLE, dig: true })
  // Let what dropped fly to the player.
  for (let i = 0; i < 90; i++) s.step(game, s.IDLE)
}

describe('Blockhaven', { timeout: 30000 }, () => {
  it('deals the same island for the same seed: sea round it, land in the middle, ore underground', () => {
    const a = w.makeWorld('K7F3Q2')
    const b = w.makeWorld('K7F3Q2')
    expect(a.blocks).toEqual(b.blocks)
    expect(w.makeWorld('ZZZZ9').blocks).not.toEqual(a.blocks)
    expect(w.blockAt(a, 1, w.SEA, 1)).toBe(w.WATER)
    expect(w.blockAt(a, 64, 0, 64)).toBe(w.BEDROCK)
    const { x, y, z } = a.spawn
    expect(y).toBeGreaterThan(w.SEA)
    expect(w.BLOCKS[w.blockAt(a, Math.floor(x), y - 1, Math.floor(z))]!.solid).toBe(true)
    expect(w.blockAt(a, Math.floor(x), y, Math.floor(z))).toBe(w.AIR)
    const count = (block: number) => a.blocks.reduce((n, v) => n + (v === block ? 1 : 0), 0)
    for (const block of [w.LOG, w.LEAVES, w.COAL_ORE, w.IRON_ORE, w.SAND]) expect(count(block), w.BLOCKS[block]!.name).toBeGreaterThan(0)
    // The sky lights the open air; deep stone is dark.
    expect(w.lightAt(a, Math.floor(x), w.H - 2, Math.floor(z))[0]).toBe(15)
  })

  it('lights a torch put down in the dark, and takes the light away with it', () => {
    const world = w.makeWorld('K7F3Q2')
    for (let x = 60; x < 70; x++) for (let y = 3; y < 7; y++) for (let z = 60; z < 70; z++) w.setBlock(world, x, y, z, x === 60 || x === 69 || z === 60 || z === 69 || y === 3 || y === 6 ? w.STONE : w.AIR)
    expect(w.lightAt(world, 64, 4, 64)).toEqual([0, 0])
    w.setBlock(world, 64, 4, 64, w.TORCH)
    expect(w.lightAt(world, 65, 4, 64)[1]).toBe(13)
    w.setBlock(world, 64, 4, 64, w.AIR)
    expect(w.lightAt(world, 65, 4, 64)[1]).toBe(0)
  })

  it('digs a log by hand, and makes planks, sticks and a pick from it; stone wants the pick', () => {
    const game = s.newGame('K7F3Q2', 'easy')
    const at = { x: 30, y: 40, z: 30 }
    standBeside(game, at.x, at.y, at.z)
    w.setBlock(game.world, at.x, at.y, at.z, w.LOG)
    lookAt(game, at.x, at.y, at.z)
    dig(game, 3)
    expect(w.blockAt(game.world, at.x, at.y, at.z)).toBe(w.AIR)
    expect(s.countOf(game, w.LOG)).toBe(1)
    expect(game.goals).toContain('wood')

    const recipe = (makes: number) => s.RECIPES.find(r => r.makes === makes && r.needs.every(([item]) => item !== w.PALE_LOG))!
    s.give(game, w.LOG, 1)
    expect(s.craft(game, recipe(w.PLANKS))).toBe(true)
    expect(s.craft(game, recipe(w.PLANKS))).toBe(true)
    expect(s.countOf(game, w.PLANKS)).toBe(8)
    expect(s.craft(game, recipe(s.STICK))).toBe(true)
    expect(s.craft(game, recipe(s.WOOD_PICK))).toBe(true)
    expect(s.craft(game, recipe(s.IRON_PICK))).toBe(false)
    expect(game.goals).toEqual(expect.arrayContaining(['planks', 'pick']))

    // Stone by hand takes long and gives nothing; with the pick it gives cobble.
    w.setBlock(game.world, at.x, at.y, at.z, w.STONE)
    game.selected = game.slots.findIndex(slot => slot === null)
    dig(game, 3)
    expect(w.blockAt(game.world, at.x, at.y, at.z)).toBe(w.STONE)
    game.selected = game.slots.findIndex(slot => slot?.item === s.WOOD_PICK)
    dig(game, 3)
    expect(w.blockAt(game.world, at.x, at.y, at.z)).toBe(w.AIR)
    expect(s.countOf(game, w.COBBLE)).toBe(1)

    // And puts the cobble back with the use button.
    w.setBlock(game.world, at.x - 1, at.y, at.z, w.STONE)
    game.selected = game.slots.findIndex(slot => slot?.item === w.COBBLE)
    lookAt(game, at.x - 1, at.y, at.z)
    s.step(game, { ...s.IDLE, use: true })
    expect(w.blockAt(game.world, at.x, at.y, at.z)).toBe(w.COBBLE)
    expect(s.countOf(game, w.COBBLE)).toBe(0)
  })

  it('sends shades out at night on medium but not on easy, and fades them at dawn', () => {
    for (const level of ['easy', 'medium'] as const) {
      const game = s.newGame('K7F3Q2', level)
      game.clock = s.DAY * 0.7
      for (let i = 0; i < 60 * 40; i++) s.step(game, s.IDLE)
      const shades = game.critters.filter(c => c.kind === 'shade').length
      if (level === 'easy') expect(shades).toBe(0)
      else expect(shades).toBeGreaterThan(0)
      game.clock = s.DAY * 0.94
      for (let i = 0; i < 60 * 30; i++) s.step(game, s.IDLE)
      expect(game.critters.filter(c => c.kind === 'shade')).toHaveLength(0)
      expect(game.nights).toBe(1)
      expect(game.goals).toContain('night')
    }
  })

  it('keeps the changed blocks, the bag and the place in a save, and puts them back', () => {
    const game = s.newGame('K7F3Q2', 'medium')
    w.setBlock(game.world, 40, 45, 40, w.BRICK)
    w.setBlock(game.world, 41, 45, 40, w.GLASS)
    s.give(game, s.IRON_SWORD, 1)
    game.player.x = 50.25
    const saved = JSON.parse(JSON.stringify(s.saveOf(game))) as s.Saved
    const back = s.startGame('K7F3Q2', 'medium', saved)
    expect(w.blockAt(back.world, 40, 45, 40)).toBe(w.BRICK)
    expect(w.blockAt(back.world, 41, 45, 40)).toBe(w.GLASS)
    expect(back.world.light).toEqual(game.world.light)
    expect(s.countOf(back, s.IRON_SWORD)).toBe(1)
    expect(back.player.x).toBe(50.25)
    // Another seed is another world.
    expect(s.startGame('ZZZZ9', 'medium', saved).seed).toBe('ZZZZ9')
  })

  it('winds every face outwards and builds a chunk of whole triangles', () => {
    expect(facesOut([0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]])).toEqual([[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]])
    expect(facesOut([0, -1, 0], [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]])).toEqual([[1, 0, 0], [1, 0, 1], [0, 0, 1], [0, 0, 0]])
    const mesh = meshChunk(w.makeWorld('K7F3Q2'), 4, 4)
    expect(mesh.solid.length % (FLOATS * 3)).toBe(0)
    expect(mesh.solid.length).toBeGreaterThan(0)
  })
})
