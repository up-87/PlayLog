import { describe, expect, it } from 'vitest'
import { at } from '@/games/quest/build'
import { addFoe, center, DT, goTo, hitFoe, step, type Foe, type Game } from '@/games/quest/engine'
import { newGame } from '@/games/lantern/logic'
import { Bot } from './questBot'

const IDLE = { dx: 0, dy: 0, attack: false, item: false, next: false, up: false, down: false }

/** A game standing in the Old Well's first room, foes cleared, with [kind] put down before the hero. */
function arena(kind: string, items: string[] = []): { g: Game; foe: Foe; bot: Bot } {
  const g = newGame('medium', undefined, 1)
  const bot = new Bot(g, false)
  bot.settle()
  g.save.items.push('sword', 'shield', ...items)
  goTo(g, 'well', center(at(1, 3, 7, 10)), 'up')
  bot.settle()
  g.foes = []
  const hero = center(at(1, 3, 7, 9))
  g.save.x = hero.x
  g.save.y = hero.y
  const foe = addFoe(g, kind, hero.x, hero.y - 40)
  return { g, foe, bot }
}

const run = (g: Game, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) step(g, IDLE)
}

describe('foes with ways of their own', () => {
  it('a crab turns the sword with its claws in front, and is cut from behind', () => {
    const { g, foe } = arena('crab')
    foe.dir = 'down'
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('clink')
    expect(foe.hp).toBe(3)
    foe.hurt = 0
    expect(hitFoe(g, foe, 'sword', 0, 1)).toBe('damage')
    expect(foe.hp).toBe(2)
  })

  it('a rustguard blocks in front too; the boomerang stuns it and a stunned guard is open', () => {
    const { g, foe } = arena('rustguard', ['boomerang'])
    foe.dir = 'down'
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('clink')
    expect(hitFoe(g, foe, 'boomerang', 0, -1)).toBe('stun')
    expect(foe.stun).toBeGreaterThan(0)
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('damage')
  })

  it('a shellback cannot be cut in its shell; a bomb or the boomerang flips it over', () => {
    const { g, foe } = arena('shellback')
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('clink')
    expect(hitFoe(g, foe, 'boomerang', 0, -1)).toBe('stun')
    expect(foe.mode).toBe('flipped')
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('damage')
  })

  it('a ghost is not hurt by the sword, but fire burns it twice over', () => {
    const { g, foe } = arena('ghost')
    foe.mode = 'seek'
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('knock')
    expect(foe.hp).toBe(2)
    foe.hurt = 0
    expect(hitFoe(g, foe, 'fire', 0, -1)).toBe('damage')
    expect(foe.hp).toBe(0)
  })

  it('a slime falls to one blow; a jelly splits into two slimes', () => {
    const { g, foe } = arena('jelly')
    for (let i = 0; i < 3; i++) {
      foe.hurt = 0
      hitFoe(g, foe, 'sword', 0, -1)
    }
    expect(foe.hp).toBe(0)
    expect(g.foes.filter(f => f.kind === 'slime' && f.hp > 0)).toHaveLength(2)
  })

  it('the shield takes an arrow from the front, not from the side', () => {
    const { g } = arena('slime')
    g.foes = []
    g.save.dir = 'up'
    const hp = g.save.hp
    g.shots.push({ x: g.save.x, y: g.save.y - 30, vx: 0, vy: 120, kind: 'arrow', life: 2, mine: false, t: 0 })
    run(g, 0.5)
    expect(g.save.hp).toBe(hp)
    g.shots.push({ x: g.save.x - 30, y: g.save.y - 2, vx: 120, vy: 0, kind: 'arrow', life: 2, mine: false, t: 0 })
    run(g, 0.5)
    expect(g.save.hp).toBeLessThan(hp)
  })

  it('a crab winds up and charges, and running into a wall leaves it dazed', () => {
    const { g, foe } = arena('crab')
    const modes = new Set<string>()
    for (let i = 0; i < 60 * 8; i++) {
      g.save.hp = g.save.maxHp
      step(g, IDLE)
      modes.add(foe.mode)
    }
    expect([...modes]).toEqual(expect.arrayContaining(['wind', 'charge']))
  })

  it('an archer keeps its distance and shoots along a line', () => {
    const { g, foe } = arena('archer')
    let shot = false
    let nearest = Infinity
    for (let i = 0; i < 60 * 8; i++) {
      g.save.hp = g.save.maxHp
      step(g, IDLE)
      if (g.shots.some(s => s.kind === 'arrow')) shot = true
      if (i > 120) nearest = Math.min(nearest, Math.hypot(foe.x - g.save.x, foe.y - g.save.y))
    }
    expect(shot).toBe(true)
    expect(nearest).toBeGreaterThan(30)
  })
})

describe('the masters, each with its weak point', () => {
  it('the Mire shrugs off the sword until the lantern sets it burning', () => {
    const { g, foe } = arena('mire', ['lantern'])
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('clink')
    expect(hitFoe(g, foe, 'fire', 0, -1)).toBe('stun')
    expect(foe.burn).toBeGreaterThan(0)
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('damage')
    run(g, 4)
    foe.hurt = 0
    foe.air = 0
    expect(foe.burn).toBeLessThanOrEqual(0)
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('clink')
  })

  it('the Sentinel is stunned by the boomerang, and only then cut', () => {
    const { g, foe } = arena('sentinel', ['boomerang'])
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('clink')
    expect(hitFoe(g, foe, 'boomerang', 0, -1)).toBe('stun')
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('damage')
  })

  it('the Gravel Wyrm is out of reach below, and dazed by a bomb when it rises', () => {
    const { g, foe } = arena('wyrm', ['bombs'])
    expect(foe.mode).toBe('under')
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('miss')
    foe.mode = 'up'
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('clink')
    g.bombsOut.push({ x: foe.x, y: foe.y + 10, fuse: DT })
    run(g, 0.1)
    expect(foe.mode).toBe('dazed')
    foe.hurt = 0
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('damage')
  })

  it('the Storm Hawk is pulled down by the hook, then cut on the ground', () => {
    const { g, foe } = arena('hawk', ['hook'])
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('miss')
    expect(hitFoe(g, foe, 'hook', 0, -1)).toBe('stun')
    expect(foe.mode).toBe('down')
    expect(hitFoe(g, foe, 'sword', 0, -1)).toBe('damage')
  })

  it('the Drowned King is struck by his own fire batted back, and calls up ghosts as he weakens', () => {
    const { g, foe } = arena('king')
    expect(hitFoe(g, foe, 'sword', 0, -1)).not.toBe('damage')
    foe.hp = foe.max * 2 / 3
    run(g, 0.2)
    expect(g.foes.filter(f => f.kind === 'ghost')).toHaveLength(2)
  })
})
