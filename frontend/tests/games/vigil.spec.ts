import { describe, expect, it } from 'vitest'
import { newGame, newSave, step, type Controls, type Game } from '@/games/vigil/logic'
import { STAGES, stairsOf, VIEW_ROWS } from '@/games/vigil/world'

const idle: Controls = { x: 0, up: false, down: false, jump: false, attack: false, sub: false, confirm: false }
const solidUnder = (tiles: string[], x: number, y: number) => tiles[y / 16]?.[Math.floor(x / 16)] === '#'
  || tiles[y / 16]?.[Math.floor((x - 1) / 16)] === '#'

function closeCards(g: Game) {
  for (let i = 0; i < 200 && g.phase === 'card'; i++) step(g, { ...idle, confirm: i % 2 === 0 })
}
const run = (g: Game, frames: number, input: Partial<Controls>) => {
  for (let i = 0; i < frames; i++) step(g, { ...idle, ...input })
}

describe('Night Vigil', () => {
  it('has whole sections, and every stair stands on floor at both ends', () => {
    for (const stage of STAGES) {
      for (const section of stage.sections) {
        const width = section.tiles[0]!.length
        expect(section.tiles.every(line => line.length === width)).toBe(true)
        expect(section.tiles.length).toBeGreaterThanOrEqual(VIEW_ROWS)
        expect(solidUnder(section.tiles, section.start.col * 16 + 8, section.start.row * 16), `${stage.key} start`).toBe(true)
        for (const stair of stairsOf(section.tiles)) {
          expect(solidUnder(section.tiles, stair.bottom.x, stair.bottom.y), `${stage.key} stair foot ${stair.bottom.x / 16}`).toBe(true)
          expect(solidUnder(section.tiles, stair.top.x, stair.top.y), `${stage.key} stair head ${stair.top.x / 16}`).toBe(true)
        }
        if (section.boss) expect(section.tiles.some(line => line.includes('Y'))).toBe(true)
        else expect(section.tiles.some(line => line.includes('x'))).toBe(true)
      }
    }
  })

  it('opens with the story, then walks, whips a candle and climbs a stair', () => {
    const g = newGame('easy')
    expect(g.card?.key).toBe('intro')
    closeCards(g)
    expect(g.phase).toBe('play')
    const start = g.body.x
    run(g, 60, { x: 1 })
    expect(g.body.x).toBeGreaterThan(start + 40)
    // The first candle stands at column 6.
    g.body.x = 4 * 16
    g.facing = 1
    run(g, 1, { attack: true })
    run(g, 40, {})
    expect(g.drops.length + (g.save.hearts > 5 ? 1 : 0)).toBeGreaterThan(0)

    const hall = newGame('easy', { ...newSave('easy'), section: 1 })
    closeCards(hall)
    hall.body.x = 8 * 16
    run(hall, 200, { up: true })
    expect(hall.body.y).toBeLessThan(6 * 16)
  })

  it('wakes the master, and clearing the stage leads on to the next', () => {
    const g = newGame('easy', { ...newSave('easy'), section: 1 })
    closeCards(g)
    g.body.x = 40 * 16
    run(g, 2, {})
    const boss = g.foes.find(foe => foe.boss)
    expect(boss?.kind).toBe('bat')
    boss!.hp = 1
    boss!.x = g.body.x + 30
    boss!.y = g.body.y - 10
    boss!.mode = 'sleep'
    boss!.t = 0
    g.facing = 1
    run(g, 1, { attack: true })
    run(g, 20, {})
    expect(g.drops.some(drop => drop.kind === 'orb')).toBe(true)
    const orb = g.drops.find(drop => drop.kind === 'orb')!
    g.body.x = orb.x
    run(g, 120, {})
    expect(['clear', 'card']).toContain(g.phase)
    run(g, 600, {})
    expect(g.save.stage).toBe(1)
    expect(g.card?.key).toBe('stages.bones')
  })

  it('runs every section for a while without breaking', () => {
    for (let stage = 0; stage < STAGES.length; stage++) {
      for (let section = 0; section < 2; section++) {
        const g = newGame('hard', { ...newSave('hard'), stage, section }, 5)
        closeCards(g)
        for (let i = 0; i < 1200; i++) step(g, { ...idle, x: i % 300 < 200 ? 1 : -1, jump: i % 50 === 0, attack: i % 17 === 0, sub: i % 90 === 0, up: i % 400 > 300 })
        expect(Number.isFinite(g.body.x) && Number.isFinite(g.body.y)).toBe(true)
      }
    }
  })
})
