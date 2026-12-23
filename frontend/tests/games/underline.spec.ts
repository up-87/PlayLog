import { describe, expect, it } from 'vitest'
import * as u from '@/games/underline/logic'

/**
 * A plain player: whenever a station is on no line, it joins it to the nearest end of a line that
 * can take it (or starts a new line from the nearest station), takes the first gift offered, and puts
 * spare trains and carriages on the busiest lines.
 */
function tend(game: u.Game) {
  if (game.phase === 'reward') u.choose(game, game.offer.includes('carriage') ? 'carriage' : game.offer[0]!)
  const onLine = new Set(game.lines.flatMap(line => line.stops))
  for (const station of game.stations) {
    if (onLine.has(station.id)) continue
    const dist = (id: number) => {
      const other = u.stationById(game, id)!
      return Math.hypot(other.x - station.x, other.y - station.y)
    }
    let done = false
    if (u.freeLines(game) > 0 && game.pool.trains > 0) {
      const others = game.stations.filter(other => other.id !== station.id && (game.lines.length === 0 || onLine.has(other.id))).sort((a, b) => dist(a.id) - dist(b.id))
      for (const other of others) if ((done = u.setLine(game, null, [other.id, station.id], false))) break
    }
    if (!done) {
      const ends = game.lines.flatMap(line => [{ line, at: 'tail' as const, id: line.stops[line.stops.length - 1]! }, { line, at: 'head' as const, id: line.stops[0]! }]).sort((a, b) => dist(a.id) - dist(b.id))
      for (const end of ends) {
        const stops = end.at === 'tail' ? [...end.line.stops, station.id] : [station.id, ...end.line.stops]
        if (u.setLine(game, end.line.id, stops, false)) break
      }
    }
    onLine.add(station.id)
  }
  // Spare trains and carriages go to the line with the most riders waiting per train.
  const load = (line: u.Line) => line.stops.reduce((sum, id) => sum + u.stationById(game, id)!.waiting.length, 0) / (1 + game.trains.filter(t => t.line === line.id).reduce((sum, t) => sum + 1 + t.cars, 0))
  while (game.pool.trains + game.pool.carriages > 0 && game.lines.length) {
    const busiest = [...game.lines].sort((a, b) => load(b) - load(a))[0]!
    if (!(game.pool.trains > 0 ? u.giveTrain(game, busiest.id) : u.giveCarriage(game, busiest.id))) break
  }
}

function play(seed: string, level: 'easy' | 'medium' | 'hard', seconds: number) {
  const game = u.newGame(seed, level)
  for (let i = 0; i < seconds * 60 && game.phase !== 'over'; i++) {
    if (i % 30 === 0 || game.phase === 'reward') tend(game)
    u.step(game)
  }
  return game
}

describe('Underline', () => {
  it('grows the same city from the same code', () => {
    const a = u.newGame('SEED', 'medium')
    const b = u.newGame('SEED', 'medium')
    for (let i = 0; i < 60 * 60; i++) {
      u.step(a)
      u.step(b)
    }
    expect(a.stations).toEqual(b.stations)
    expect(new Set(a.stations.slice(0, 3).map(s => s.shape))).toEqual(new Set(['circle', 'triangle', 'square']))
    expect(u.newGame('OTHER', 'medium').stations).not.toEqual(u.newGame('SEED', 'medium').stations)
  })

  it('carries riders to a station of their shape and counts them', () => {
    const game = u.newGame('CARRY', 'easy')
    const [a, b] = game.stations
    expect(u.setLine(game, null, [a!.id, b!.id], false) || u.tunnelsLeft(game, null, [a!.id, b!.id], false) < 0).toBe(true)
    const line = game.lines[0]!
    expect(game.trains).toHaveLength(1)
    a!.waiting.push(b!.shape, b!.shape)
    for (let i = 0; i < 60 * 30; i++) u.step(game)
    expect(game.score).toBeGreaterThanOrEqual(2)
    expect(line.stops).toEqual([a!.id, b!.id])
  })

  it('makes riders change lines where the network needs it', () => {
    const game = u.newGame('CHANGE', 'easy')
    game.tunnelsTotal = 9
    const [a, b, c] = game.stations
    u.setLine(game, null, [a!.id, b!.id], false)
    u.setLine(game, null, [b!.id, c!.id], false)
    a!.waiting.push(c!.shape)
    const before = game.score
    let changed = false
    for (let i = 0; i < 60 * 60 && game.score === before; i++) {
      u.step(game)
      if (b!.waiting.includes(c!.shape)) changed = true
    }
    expect(game.score).toBeGreaterThan(before)
    expect(changed || game.trains.some(t => t.riders.includes(c!.shape))).toBe(true)
  })

  it('refuses a stop twice, a line too many, and the river without a tunnel', () => {
    const game = u.newGame('RULES', 'medium')
    const [a, b, c] = game.stations
    expect(u.setLine(game, null, [a!.id, a!.id], false)).toBe(false)
    game.tunnelsTotal = 0
    const pair = (x: u.Station, y: u.Station) => u.underRiver(game, x, y)
    const dry = [[a, b], [b, c], [a, c]].find(([x, y]) => !pair(x!, y!))
    const wet = [[a, b], [b, c], [a, c]].find(([x, y]) => pair(x!, y!))
    if (wet) expect(u.setLine(game, null, [wet[0]!.id, wet[1]!.id], false)).toBe(false)
    if (dry) {
      game.linesTotal = 1
      expect(u.setLine(game, null, [dry[0]!.id, dry[1]!.id], false)).toBe(true)
      expect(u.setLine(game, null, [dry[1]!.id, dry[0]!.id], false)).toBe(false)
    }
  })

  it('takes a line away with its trains back in the pool and its riders off', () => {
    const game = u.newGame('REMOVE', 'easy')
    game.tunnelsTotal = 9
    const [a, b] = game.stations
    u.setLine(game, null, [a!.id, b!.id], false)
    const train = game.trains[0]!
    train.riders.push('star')
    const trains = game.pool.trains
    u.setLine(game, game.lines[0]!.id, [], false)
    expect(game.lines).toHaveLength(0)
    expect(game.pool.trains).toBe(trains + 1)
    expect(a!.waiting.length + b!.waiting.length).toBe(1)
  })

  it('starts a spare train where it is dropped: at a station, or on the track', () => {
    const game = u.newGame('DROP', 'easy')
    game.tunnelsTotal = 9
    const [a, b] = game.stations
    u.setLine(game, null, [a!.id, b!.id], false)
    const line = game.lines[0]!
    expect(u.giveTrain(game, line.id, { x: b!.x, y: b!.y })).toBe(true)
    const atStation = game.trains.at(-1)!
    expect(atStation.at).toBe(b!.id)
    expect(Math.hypot(atStation.x - b!.x, atStation.y - b!.y)).toBeLessThan(1)
    const mid = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }
    expect(u.giveTrain(game, line.id, mid)).toBe(true)
    const onTrack = game.trains.at(-1)!
    expect(onTrack.at).toBeNull()
    expect(Math.hypot(onTrack.x - a!.x, onTrack.y - a!.y)).toBeGreaterThan(u.STATION_R)
    expect(Math.hypot(onTrack.x - b!.x, onTrack.y - b!.y)).toBeGreaterThan(u.STATION_R)
  })

  it('runs trains round a loop', () => {
    const game = u.newGame('LOOP', 'easy')
    game.tunnelsTotal = 9
    const ids = game.stations.map(s => s.id)
    expect(u.setLine(game, null, ids, true)).toBe(true)
    const visited = new Set<number>()
    for (let i = 0; i < 60 * 40; i++) {
      u.step(game)
      const at = game.trains[0]!.at
      if (at !== null) visited.add(at)
    }
    expect(visited.size).toBe(3)
    expect(game.trains[0]!.dir).toBe(1)
  })

  it('ends when a station stays crowded', () => {
    const game = u.newGame('CROWD', 'hard')
    game.stations[0]!.waiting.push(...Array(10).fill('star'))
    for (let i = 0; i < 60 * 40 && game.phase !== 'over'; i++) {
      if (game.phase === 'reward') u.choose(game, game.offer[0]!)
      u.step(game)
    }
    expect(game.phase).toBe('over')
    expect(game.overAt).not.toBeNull()
  })

  it('offers a gift each week and grows the city', () => {
    const game = u.newGame('WEEK', 'medium')
    const size = game.reveal.w
    while (game.phase === 'play') u.step(game)
    expect(game.phase).toBe('reward')
    expect(game.offer).toHaveLength(2)
    expect(game.pool.trains).toBe(4)
    u.choose(game, game.offer[0]!)
    expect(game.phase).toBe('play')
    expect(game.reveal.w).toBeGreaterThan(size)
  })

  it('lasts a while for a plain player, longer on easy than on hard', () => {
    const scores = { easy: 0, hard: 0 }
    for (const level of ['easy', 'hard'] as const) {
      for (const seed of ['A2B3', 'C4D5', 'E6F7']) {
        const game = play(seed, level, 900)
        scores[level] += game.score
        console.log(level, seed, 'week', game.week, 'score', game.score, game.phase)
      }
    }
    expect(scores.easy).toBeGreaterThan(100)
    expect(scores.easy).toBeGreaterThan(scores.hard)
  }, 60000)
})
