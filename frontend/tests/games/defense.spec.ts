import { describe, expect, it } from 'vitest'
import * as td from '@/games/defense/logic'
import type { Level } from '@/games/registry'
import { Random } from '@/games/random'

/** A fair player: before each wave, builds where a defence covers most of the wire, a mix of kinds, upgrading once there is little room. */
function autoplay(seed: string, level: Level, skill = 1) {
  const game = td.newGame(seed, level)
  const order: td.TowerKind[] = ['blaster', 'cannon', 'blaster', 'throttle', 'sniper', 'cannon', 'blaster', 'sniper']
  let built = 0
  const coverage = (x: number, y: number, range: number) => game.path.filter(tile => Math.hypot(tile.x - x, tile.y - y) <= range).length
  const spend = () => {
    for (;;) {
      const kind = order[built % order.length]!
      const cost = td.TOWERS[kind][0]!.cost
      const free: { x: number; y: number; score: number }[] = []
      for (let x = 0; x < td.COLS; x++) for (let y = 0; y < td.ROWS; y++) if (td.canBuild(game, x, y)) free.push({ x, y, score: coverage(x, y, td.TOWERS[kind][0]!.range) })
      free.sort((a, b) => b.score - a.score)
      const upgradable = game.towers.filter(tower => td.upgradeCost(tower) !== undefined).sort((a, b) => td.upgradeCost(a)! - td.upgradeCost(b)!)
      if (built >= 6 * skill && upgradable.length && game.bytes >= td.upgradeCost(upgradable[0]!)!) {
        td.upgrade(game, upgradable[0]!)
        continue
      }
      if (free.length && game.bytes >= cost) {
        td.build(game, kind, free[0]!.x, free[0]!.y)
        built++
        continue
      }
      return
    }
  }
  while (!game.over) {
    spend()
    td.startWave(game)
    while (game.waveRunning && !game.over) td.step(game, 1 / 30)
  }
  return game
}

describe('Firewall Defense', () => {
  it('lays a wire from the left edge to the right, each tile next to the last', () => {
    for (const seed of ['A', 'B', 'C', 'D']) {
      const path = td.makePath(new Random(seed))
      expect(path[0]!.x).toBe(0)
      expect(path.at(-1)!.x).toBe(td.COLS - 1)
      path.slice(1).forEach((tile, n) => expect(Math.abs(tile.x - path[n]!.x) + Math.abs(tile.y - path[n]!.y)).toBe(1))
      expect(new Set(path.map(tile => `${tile.x},${tile.y}`)).size).toBe(path.length)
    }
  })

  it('builds, upgrades and sells for 70 %', () => {
    const game = td.newGame('X', 'medium')
    const free = { x: 0, y: 0 }
    while (!td.canBuild(game, free.x, free.y)) free.x++
    expect(td.build(game, 'blaster', free.x, free.y)).toBe(true)
    expect(td.build(game, 'blaster', free.x, free.y)).toBe(false)
    const tower = td.towerAt(game, free.x, free.y)!
    expect(td.upgrade(game, tower)).toBe(true)
    const before = game.bytes
    td.sell(game, tower)
    expect(game.bytes).toBe(before + Math.floor(90 * 0.7))
  })

  it('loses with nothing built, and can be won by a fair player', () => {
    const idle = td.newGame('X', 'easy')
    while (!idle.over) {
      td.startWave(idle)
      td.step(idle, 1 / 30)
    }
    expect(idle.over).toBe('LOST')
    const results = (['easy', 'medium', 'hard'] as const).map(level => ['S1', 'S2', 'S3'].map(seed => {
      const game = autoplay(seed, level)
      return `${game.over}@${game.wave}:${game.integrity}`
    }))
    expect(results[0]!.filter(result => result.startsWith('WON')).length).toBeGreaterThan(0)
  })
})
