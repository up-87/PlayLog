import { describe, expect, it } from 'vitest'
import * as fp from '@/games/fowl/logic'

const flyer = (game: fp.Game, depth: fp.Depth, x: number, y: number, kind: fp.Kind = 'duck'): fp.Target => {
  const target: fp.Target = { id: game.nextId++, kind, depth, x: x + game.view * fp.PARALLAX[depth]!, y, vx: 0, base: y, age: 0 }
  game.targets.push(target)
  return target
}

describe('Fowl Play', () => {
  it('sends the same ducks for the same seed', () => {
    const run = () => {
      const game = fp.newGame('SEED', 'medium')
      for (let n = 0; n < 300; n++) fp.step(game, 1 / 30)
      return game.targets.map(target => `${target.kind}${target.depth}:${Math.round(target.x)}`)
    }
    expect(run()).toEqual(run())
    expect(run().filter(target => target.startsWith('duck')).length).toBeGreaterThan(3)
  })

  it('scores far ducks highest, the nearest of two in line first, and sheep cost points', () => {
    const game = fp.newGame('X', 'medium')
    game.targets = []
    const near = flyer(game, 0, 100, 50)
    flyer(game, 2, 100, 50)
    expect(fp.shoot(game, 100, 50)).toMatchObject({ result: 'hit', target: near, points: 5 })
    expect(fp.shoot(game, 100, 50)).toMatchObject({ result: 'hit', points: 25 })
    expect(fp.shoot(game, 100, 50)).toEqual({ result: 'miss' })
    flyer(game, 1, 60, 40, 'gold')
    expect(fp.shoot(game, 60, 40)).toMatchObject({ points: 100 })
    const sheep = flyer(game, 0, 30, 125, 'critter')
    expect(fp.shoot(game, 30, 120)).toMatchObject({ points: -25 })
    expect(sheep.fleeing).toBe(true)
    expect(game.score).toBe(5 + 25 + 100 - 25)
  })

  it('a balloon brings time; panning moves the near layer more than the far one', () => {
    const game = fp.newGame('X', 'easy')
    game.targets = []
    flyer(game, 1, 120, 60, 'balloon')
    const before = game.time
    expect(fp.shoot(game, 120, 60)).toMatchObject({ seconds: fp.BALLOON_TIME })
    expect(game.time).toBe(before + fp.BALLOON_TIME)
    const near = flyer(game, 0, 100, 50)
    const far = flyer(game, 2, 100, 50)
    fp.pan(game, 50)
    expect(fp.screenX(game, near)).toBe(50)
    expect(fp.screenX(game, far)).toBe(80)
    fp.pan(game, 10_000)
    expect(game.view).toBe(fp.PAN)
  })

  it('runs out of shells, reloads, and ends when the time is up', () => {
    // Nothing flies yet at the start; the sheep graze low on the meadow.
    const game = fp.newGame('X', 'hard')
    for (let n = 0; n < fp.RULES.hard.shells; n++) expect(fp.shoot(game, 5, 5).result).toBe('miss')
    expect(fp.shoot(game, 5, 5).result).toBe('empty')
    expect(fp.reload(game)).toBe(true)
    expect(fp.shoot(game, 5, 5).result).toBe('busy')
    fp.step(game, fp.RELOAD + 0.01)
    expect(game.shells).toBe(fp.RULES.hard.shells)
    while (!game.over) fp.step(game, 0.1)
    expect(game.time).toBe(0)
    expect(game.targets.filter(target => target.kind === 'critter').length).toBe(2)
  })
})

describe('Fowl Play in carnage', () => {
  it('never runs dry, needs no reload, and sends more ducks', () => {
    const game = fp.newGame('X', 'hard', true)
    for (let n = 0; n < 50; n++) expect(fp.shoot(game, 5, 5).result).toBe('miss')
    expect(game.shells).toBe(fp.RULES.hard.shells)
    expect(fp.reload(game)).toBe(false)
    const plain = fp.newGame('X', 'hard')
    for (let n = 0; n < 600; n++) {
      fp.step(game, 1 / 30)
      fp.step(plain, 1 / 30)
    }
    const ducks = (g: fp.Game) => g.targets.filter(target => target.kind === 'duck').length
    expect(ducks(game)).toBeGreaterThan(ducks(plain))
  })
})

describe('Fowl Play places, times of day and easter eggs', () => {
  it('deals the place and the time of day from the seed, all of them in time', () => {
    const deals = Array.from({ length: 60 }, (_, n) => fp.newGame(`S${n}`, 'medium'))
    expect(new Set(deals.map(game => game.place))).toEqual(new Set(fp.PLACES))
    expect(new Set(deals.map(game => game.daytime))).toEqual(new Set(fp.DAYTIMES))
    expect(fp.newGame('S7', 'medium').place).toBe(deals[7]!.place)
  })

  it('pays for a spot of the scenery once, and answers every shot at it', () => {
    const game = fp.newGame('X', 'medium')
    game.targets = []
    const sun = fp.spotsOf(game)[0]!
    const x = sun.x - game.view * sun.parallax
    expect(fp.shoot(game, x, sun.y)).toMatchObject({ result: 'spot', points: 10, egg: true })
    expect(fp.shoot(game, x, sun.y)).toMatchObject({ result: 'spot', points: 0, egg: false })
    expect(game.found).toEqual([sun.name])
    expect(game.spotHit[sun.name]).toBeDefined()
  })

  it('QUACK gives the ducks party hats once; a saucer, if it comes, is worth 300', () => {
    const game = fp.newGame('X', 'medium')
    expect(fp.quack(game)).toBe(true)
    expect(fp.quack(game)).toBe(false)
    expect(game.party).toBe(true)
    const seed = Array.from({ length: 40 }, (_, n) => `U${n}`).find(s => fp.newGame(s, 'easy').ufoAt >= 0)!
    const ufoGame = fp.newGame(seed, 'easy')
    while (!ufoGame.targets.some(target => target.kind === 'ufo')) fp.step(ufoGame, 0.1)
    const ufo = ufoGame.targets.find(target => target.kind === 'ufo')!
    ufo.x = 100 + ufoGame.view * fp.PARALLAX[2]!
    ufoGame.reloading = 0
    ufoGame.shells = ufoGame.maxShells
    expect(fp.shoot(ufoGame, 100, ufo.y)).toMatchObject({ result: 'hit', points: 300, egg: true })
  })
})

describe('Fowl Play chosen place and time', () => {
  it('a code carries the place and time chosen, and each pair keeps a table of its own', async () => {
    const { codeFor, chosenBy } = await import('@/games/fowl/choices')
    const { gameById, freshSeed } = await import('@/games/registry')
    const { normalizeSeed } = await import('@/games/random')
    const code = codeFor('seaside', 'night')
    expect(normalizeSeed(code)).toBe(code)
    expect(chosenBy(code)).toEqual({ place: 'seaside', time: 'night' })
    const game = fp.newGame(code, 'medium')
    expect([game.place, game.daytime]).toEqual(['seaside', 'night'])
    const info = gameById('fowl')!
    expect(info.choices!.board(code)).toBe('SN')
    expect(info.choices!.board('K7F3Q2')).toBeUndefined()
    // A new game keeps the choice of the one before.
    expect(chosenBy(freshSeed(info, code))).toEqual({ place: 'seaside', time: 'night' })
    expect(chosenBy(freshSeed(info, codeFor('city', 'morning')))).toEqual({ place: 'city', time: 'morning' })
  })
})
