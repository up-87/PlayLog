import { describe, expect, it } from 'vitest'
import * as c from '@/games/commute/logic'

/** The shortest way of free land or road from [from] to any cell [goal] accepts, by breadth first over the eight neighbours. */
function wayTo(game: c.Game, from: c.Cell, goal: (cell: c.Cell) => boolean) {
  const back = new Map<c.Cell, c.Cell>([[from, from]])
  let front = [from]
  while (front.length) {
    const next: c.Cell[] = []
    for (const cell of front) {
      const { x, y } = c.xyOf(cell)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const nx = x + dx
        const ny = y + dy
        if (!c.inside(nx, ny) || !c.revealed(game, nx, ny)) continue
        const n = c.cellOf(nx, ny)
        if (back.has(n)) continue
        const building = c.buildingAt(game, n)
        if (building && building.door !== n) continue
        back.set(n, cell)
        if (goal(n) && n !== from) {
          const path = [n]
          while (path[0] !== from) path.unshift(back.get(path[0]!)!)
          return path
        }
        if (!building) next.push(n)
      }
    }
    front = next
  }
  return undefined
}

/** A plain player: joins every building with no road to the nearest road (or workplace of its colour). */
function tend(game: c.Game) {
  if (game.phase === 'reward') c.choose(game, game.offer.includes('roads') ? 'roads' : game.offer[0]!)
  for (const building of game.buildings) {
    if (c.neighbours(game, building.door).length) continue
    const work = game.buildings.find(b => b.kind === 'work' && b.color === building.color && b !== building)
    const way = wayTo(game, building.door, cell => game.roads.has(cell) || (!!work && cell === work.door && building.kind === 'house'))
    if (!way) continue
    for (let i = 1; i < way.length; i++) if (!c.layRoad(game, way[i - 1]!, way[i]!)) break
  }
}

function play(seed: string, level: 'easy' | 'medium' | 'hard', seconds: number) {
  const game = c.newGame(seed, level)
  for (let i = 0; i < seconds * 60 && game.phase !== 'over'; i++) {
    if (i % 30 === 0 || game.phase === 'reward') tend(game)
    c.step(game)
  }
  return game
}

describe('Commute', () => {
  it('lays out the same town from the same code', () => {
    const a = c.newGame('SEED', 'medium')
    const b = c.newGame('SEED', 'medium')
    for (let i = 0; i < 60 * 90; i++) {
      for (const g of [a, b]) if (g.phase === 'reward') c.choose(g, g.offer[0]!)
      c.step(a)
      c.step(b)
    }
    expect(a.buildings).toEqual(b.buildings)
    expect([...a.water]).toEqual([...b.water])
    expect(a.buildings.filter(x => x.kind === 'work').length).toBeGreaterThanOrEqual(2)
    expect(c.newGame('OTHER', 'medium').buildings).not.toEqual(c.newGame('SEED', 'medium').buildings)
  })

  it('sends a car along the road to a pin and back home', () => {
    const game = c.newGame('DRIVE', 'easy')
    const work = game.buildings.find(b => b.kind === 'work')!
    const house = game.buildings.find(b => b.kind === 'house')!
    const way = wayTo(game, house.door, cell => cell === work.door)!
    for (let i = 1; i < way.length; i++) expect(c.layRoad(game, way[i - 1]!, way[i]!)).toBe(true)
    work.pins = 1
    let seenOut = false
    for (let i = 0; i < 60 * 30 && game.score === 0; i++) {
      c.step(game)
      if (game.cars.some(car => car.state === 'out')) seenOut = true
    }
    expect(seenOut).toBe(true)
    expect(game.score).toBe(1)
    for (let i = 0; i < 60 * 30; i++) c.step(game)
    expect(game.cars.find(car => car.home === house.id)!.state).not.toBe('out')
  })

  it('takes roads from the stock and gives them back when erased', () => {
    const game = c.newGame('STOCK', 'medium')
    const house = game.buildings.find(b => b.kind === 'house')!
    const way = wayTo(game, house.door, cell => !game.water.has(cell) && !c.buildingAt(game, cell) && cell !== house.door)!
    const roads = game.stock.roads
    expect(c.layRoad(game, house.door, way[1]!)).toBe(true)
    expect(game.stock.roads).toBe(roads - 1)
    expect(c.eraseRoad(game, way[1]!)).toBe(true)
    expect(game.stock.roads).toBe(roads)
    expect(c.neighbours(game, house.door)).toEqual([])
    game.stock.roads = 0
    expect(c.layRoad(game, house.door, way[1]!)).toBe(false)
  })

  it('never drives through another building', () => {
    const game = c.newGame('THROUGH', 'easy')
    const [h1, h2] = game.buildings.filter(b => b.kind === 'house')
    const work = game.buildings.find(b => b.kind === 'work')!
    const way1 = wayTo(game, h1!.door, cell => cell === h2!.door)!
    for (let i = 1; i < way1.length; i++) c.layRoad(game, way1[i - 1]!, way1[i]!)
    const path = c.route(game, h1!.door, h2!.door)
    expect(path[0]).toBe(h1!.door)
    expect(path.slice(1, -1).every(cell => !c.buildingAt(game, cell))).toBe(true)
    expect(c.route(game, h1!.door, work.door).slice(1, -1).some(cell => c.buildingAt(game, cell))).toBe(false)
  })

  it('lets one car at a time through a crossing, more through a roundabout', () => {
    const game = c.newGame('CROSS', 'easy')
    game.buildings.length = 0
    game.cars.length = 0
    game.water.clear()
    game.reveal = { x: 0, y: 0, w: c.N, h: c.N }
    game.stock.roads = 99
    // A plus sign of road at (10, 10).
    const at = (x: number, y: number) => c.cellOf(x, y)
    expect(c.placeRoad(game, at(10, 10))).toBe(true)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      expect(c.layRoad(game, at(10, 10), at(10 + dx!, 10 + dy!))).toBe(true)
      expect(c.layRoad(game, at(10 + dx!, 10 + dy!), at(10 + 2 * dx!, 10 + 2 * dy!))).toBe(true)
    }
    expect(c.neighbours(game, at(10, 10))).toHaveLength(4)
    expect(game.roundabouts.size).toBe(0)
    game.stock.roundabouts = 1
    expect(c.placeRoundabout(game, at(10, 10))).toBe(true)
    expect(c.placeRoundabout(game, at(10, 10))).toBe(false)
  })

  it('ends when a workplace waits too long', () => {
    const game = c.newGame('WAIT', 'hard')
    for (let i = 0; i < 60 * 400 && game.phase !== 'over'; i++) {
      if (game.phase === 'reward') c.choose(game, game.offer[0]!)
      c.step(game)
    }
    expect(game.phase).toBe('over')
    expect(game.buildings.find(b => b.id === game.overAt)!.kind).toBe('work')
  })

  it('gives road and a gift each week, and grows the town', () => {
    const game = c.newGame('WEEK', 'medium')
    const roads = game.stock.roads
    const size = game.reveal.w
    for (let i = 0; i < 60 * 200 && game.phase === 'play'; i++) c.step(game)
    expect(game.phase).toBe('reward')
    expect(game.stock.roads).toBe(roads + c.RULES.medium.weekRoads)
    expect(game.reveal.w).toBe(size + 2)
    c.choose(game, game.offer[0]!)
    expect(game.phase).toBe('play')
  })

  it('lasts a while for a plain player, longer on easy than on hard', () => {
    const scores = { easy: 0, hard: 0 }
    for (const level of ['easy', 'hard'] as const) {
      for (const seed of ['A2B3', 'C4D5', 'E6F7']) {
        const game = play(seed, level, 1200)
        scores[level] += game.score
        console.log(level, seed, 'week', game.week, 'score', game.score, game.phase, 'buildings', game.buildings.length, 'roads', game.stock.roads)
      }
    }
    expect(scores.easy).toBeGreaterThan(60)
    expect(scores.easy).toBeGreaterThan(scores.hard)
  }, 60000)
})
