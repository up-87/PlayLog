import { describe, expect, it } from 'vitest'
import * as s from '@/games/isle/sim'
import * as w from '@/games/isle/world'

function landed(game: s.Game, x: number, z: number) {
  const me = game.fighters[s.PLAYER]!
  const y = w.heightAt(game.world, x, z)
  Object.assign(me, { phase: 'ground', x, y, z, vx: 0, vy: 0, vz: 0, fallFrom: y, ground: true })
  return me
}

/** A clear, flat-enough spot on land away from houses. */
function openGround(game: s.Game) {
  for (let r = 0; r < 250; r += 3) {
    for (let a = 0; a < 6.28; a += 0.4) {
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      const y = w.heightAt(game.world, x, z)
      if (y < 3) continue
      // Flat for ten metres round.
      if ([[10, 0], [-10, 0], [0, 10], [0, -10]].some(([dx, dz]) => Math.abs(w.heightAt(game.world, x + dx!, z + dz!) - y) > 1.5)) continue
      if (w.bumps(game.world, x, w.heightAt(game.world, x, z), z, 6, 4)) continue
      if (game.world.houses.some(h => Math.abs(h.x - x) < 14 && Math.abs(h.z - z) < 14)) continue
      return { x, z }
    }
  }
  throw new Error('no open ground')
}

describe('Last Isle', () => {
  it('deals the same island for the same code: villages with houses and chests, woods and rocks', () => {
    const a = s.newGame('K7F3Q2', 'medium')
    const b = s.newGame('K7F3Q2', 'medium')
    expect(a.world.heights).toEqual(b.world.heights)
    expect(a.world.houses.length).toBeGreaterThan(15)
    expect(a.chests.length).toBeGreaterThan(a.world.houses.length)
    expect(a.world.trees.length).toBeGreaterThan(100)
    expect(a.fighters).toHaveLength(25)
    expect(s.newGame('K7F3Q2', 'easy').fighters).toHaveLength(16)
    expect(s.newGame('K7F3Q2', 'hard').fighters).toHaveLength(36)
    // The sea at the edge, land in the middle.
    expect(w.heightAt(a.world, w.HALF - 4, w.HALF - 4)).toBeLessThan(0)
  })

  it('drops from the blimp, glides, and lands on the ground', () => {
    const game = s.newGame('K7F3Q2', 'easy')
    for (const f of game.fighters) if (f.bot) f.alive = false
    game.fighters[1]!.alive = true
    game.fighters[1]!.jumpAt = 2
    const me = game.fighters[s.PLAYER]!
    for (let i = 0; i < 60 * 3; i++) s.step(game, s.IDLE)
    expect(me.phase).toBe('blimp')
    s.step(game, { ...s.IDLE, jump: true })
    expect(me.phase).toBe('fall')
    const phases = new Set<string>()
    for (let i = 0; i < 60 * 30 && me.phase !== 'ground'; i++) {
      s.step(game, s.IDLE)
      phases.add(me.phase)
    }
    expect(phases).toContain('glide')
    expect(me.phase).toBe('ground')
    expect(me.hp).toBe(s.MAX_HP)
  })

  it('opens a chest for a weapon, a heal and materials, and takes them up', () => {
    const game = s.newGame('K7F3Q2', 'easy')
    for (const f of game.fighters) if (f.bot) f.alive = false
    game.fighters[1]!.alive = true
    game.fighters[1]!.phase = 'ground'
    game.fighters[1]!.x = 150
    const chest = game.chests.find(c => !game.world.houses.some(h => Math.abs(h.x - c.x) < h.w / 2 && Math.abs(h.z - c.z) < h.d / 2))!
    const me = landed(game, chest.x + 1.2, chest.z)
    s.step(game, { ...s.IDLE, use: true })
    expect(chest.open).toBe(true)
    expect(game.loot.filter(l => Math.hypot(l.x - chest.x, l.z - chest.z) < 2)).toHaveLength(3)
    // Walk round the chest to take everything.
    for (let k = 0; k < 6; k++) {
      Object.assign(me, { x: chest.x + Math.cos(k * 2.1) * 0.9, z: chest.z + Math.sin(k * 2.1) * 0.9 })
      for (let i = 0; i < 50; i++) s.step(game, s.IDLE)
    }
    expect(me.slots.filter(Boolean).length).toBe(1)
    expect(me.wood + me.stone).toBe(30)
    expect(me.bandages + me.medkits + me.shields).toBeGreaterThan(0)
  })

  it('builds a wall, a ramp and a floor for ten each, and a wall stops shots', () => {
    const game = s.newGame('K7F3Q2', 'easy')
    for (const f of game.fighters) if (f.bot) f.alive = false
    // One more left, far off, or the game is over.
    Object.assign(game.fighters[2]!, { alive: true, phase: 'ground', x: -140, z: -140, y: 50 })
    const spot = openGround(game)
    const me = landed(game, spot.x, spot.z)
    me.wood = 30
    me.yaw = 0
    for (const kind of ['wall', 'ramp', 'floor'] as const) s.step(game, { ...s.IDLE, build: kind })
    expect(game.pieces.map(p => p.kind).sort()).toEqual(['floor', 'ramp', 'wall'])
    expect(me.wood).toBe(0)
    // No wood left: nothing more.
    s.step(game, { ...s.IDLE, build: 'wall' })
    expect(game.pieces).toHaveLength(3)

    // A bot behind the wall is not hit; the wall is.
    const wall = game.pieces.find(p => p.kind === 'wall')!
    const bot = game.fighters[1]!
    Object.assign(bot, { alive: true, phase: 'ground', x: wall.x + 4, z: me.z, y: w.heightAt(game.world, wall.x + 4, me.z), ground: true })
    me.slots[1] = { kind: 'rifle', tier: 0, ammo: 30 }
    me.held = 1
    me.pitch = Math.atan2(bot.y + 1 - (me.y + 1.5), bot.x - me.x)
    for (let i = 0; i < 30; i++) s.step(game, { ...s.IDLE, fire: true, aim: true })
    expect(bot.hp).toBe(s.MAX_HP)
    expect(wall.hp).toBeLessThan(wall.max)
  })

  it('hurts those outside the haze and closes it stage by stage', () => {
    const game = s.newGame('K7F3Q2', 'easy')
    for (const f of game.fighters) if (f.bot) f.alive = false
    game.fighters[1]!.alive = true
    game.fighters[1]!.phase = 'ground'
    const me = landed(game, 0, 0)
    game.haze.r = 5
    game.haze.cx = 100
    for (let i = 0; i < 60 * 3; i++) s.step(game, s.IDLE)
    expect(me.hp).toBeLessThan(s.MAX_HP)
    const fresh = s.newGame('K7F3Q2', 'easy')
    const first = s.HAZE_STAGES[0]!
    for (let i = 0; i < 60 * (first.wait + first.shrink + 1); i++) {
      for (const f of fresh.fighters) f.hp = s.MAX_HP
      s.step(fresh, s.IDLE)
      fresh.over = false
    }
    expect(fresh.haze.stage).toBe(1)
    expect(fresh.haze.r).toBeCloseTo(first.r, 0)
  })

  it('plays a whole game to its end: bots loot, fight, and one is left', { timeout: 60000 }, () => {
    for (const level of ['easy', 'hard'] as const) {
      const game = s.newGame('K7F3Q2', level)
      const me = game.fighters[s.PLAYER]!
      for (let i = 0; i < 60 * 900 && game.fighters.filter(f => f.alive).length > 1; i++) {
        me.hp = s.MAX_HP
        s.step(game, s.IDLE)
        game.over = false
      }
      const bots = game.fighters.filter(f => f.bot)
      expect(bots.filter(f => f.alive).length, level).toBeLessThanOrEqual(1)
      expect(bots.reduce((n, f) => n + f.kills, 0)).toBeGreaterThan(bots.length / 3)
      expect(game.chests.filter(c => c.open).length).toBeGreaterThan(5)
    }
    // Score: place, knock-outs, the win.
    const game = s.newGame('K7F3Q2', 'easy')
    for (const f of game.fighters) if (f.bot) f.alive = false
    game.fighters[0]!.kills = 2
    expect(s.scoreOf(game)).toBe((16 - 1) * 10 + 100 + 300)
  })
})
