import { describe, expect, it } from 'vitest'
import * as s from '@/games/siege/logic'
import { addBody, wake } from '@/games/siege/physics'

const layout = (game: s.Game) => [...game.pieces.values()].map(piece => `${piece.role}${piece.material ?? ''}:${Math.round(piece.body.x)},${Math.round(piece.body.y)}`)

/** Runs the game until the fling is over (or [seconds] pass). */
function settle(game: s.Game, seconds = 12) {
  for (let t = 0; t < seconds * 60 && game.phase === 'flying'; t++) s.step(game, 1 / 60)
}

/** A fort of nothing but one snowman standing in the open at [x]. */
function lone(game: s.Game, x: number) {
  for (const piece of [...game.pieces.values()]) if (piece.role !== 'ground' || piece.body.shape.kind === 'box' && piece.body.shape.hw < s.W) {
    game.world.bodies.splice(game.world.bodies.indexOf(piece.body), 1)
    game.pieces.delete(piece.body.id)
  }
  const body = addBody(game.world, { kind: 'circle', r: 5 }, x, s.GROUND - 5, 0.8)
  game.pieces.set(body.id, { body, role: 'head', hp: 20, maxHp: 20 })
  return body
}

/** The pull that sends a snowball nearest through [x], [y] on a low arc. */
function aimAt(x: number, y: number) {
  let best = { dx: 0, dy: 0, miss: Infinity }
  for (let angle = 0; angle < 0.8; angle += 0.005) {
    const dx = -Math.cos(angle) * s.MAX_PULL
    const dy = Math.sin(angle) * s.MAX_PULL
    for (const dot of s.preview(dx, dy, 2)) {
      const miss = Math.hypot(dot.x - x, dot.y - y)
      if (miss < best.miss) best = { dx, dy, miss }
    }
  }
  return best
}

describe('Snowball Siege', () => {
  it('deals the same forts and snowballs for the same seed, others for another', () => {
    const a = s.newGame('SNOW', 'medium')
    const b = s.newGame('SNOW', 'medium')
    expect(layout(a)).toEqual(layout(b))
    expect(a.queue).toEqual(b.queue)
    expect(layout(s.newGame('OTHER', 'medium'))).not.toEqual(layout(a))
    expect(a.queue[0]).toBe('snow')
    expect(a.queue.length).toBe(s.headsLeft(a) + s.RULES.medium.extra)
    const [least, most] = s.RULES.medium.heads
    expect(s.headsLeft(a)).toBeGreaterThanOrEqual(least)
    expect(s.headsLeft(a)).toBeLessThanOrEqual(most)
  })

  it('builds forts that stand by themselves, even woken', () => {
    for (const level of ['easy', 'hard'] as const) {
      for (const seed of ['F1', 'F2', 'F3']) {
        const game = s.newGame(seed, level)
        for (let fort = 0; fort < game.rules.forts; fort += 2) {
          game.fort = fort
          s.buildFort(game)
          const before = [...game.pieces.values()].map(piece => ({ piece, x: piece.body.x, y: piece.body.y }))
          for (const piece of game.pieces.values()) wake(game.world, piece.body)
          for (let t = 0; t < 180; t++) s.step(game, 1 / 60)
          expect(game.pieces.size, `${level} ${seed} fort ${fort}`).toBe(before.length)
          for (const { piece, x, y } of before) expect(Math.hypot(piece.body.x - x, piece.body.y - y), `${level} ${seed} fort ${fort}`).toBeLessThan(3)
        }
      }
    }
  }, 30_000)

  it('a snowball knocks out a snowman in the open; the fort is taken with a bonus for every snowball left', () => {
    const game = s.newGame('X', 'easy')
    lone(game, 200)
    const left = game.queue.length
    const aim = aimAt(200, s.GROUND - 5)
    expect(s.fling(game, aim.dx, aim.dy)).toBe(true)
    expect(s.fling(game, aim.dx, aim.dy)).toBe(false)
    settle(game)
    expect(s.headsLeft(game)).toBe(0)
    expect(game.phase).toBe('cleared')
    expect(game.score).toBe(500 + (left - 1) * s.SHOT_BONUS)
    for (let t = 0; t < 200; t++) s.step(game, 1 / 60)
    expect(game.fort).toBe(1)
    expect(game.phase).toBe('aim')
    expect(game.fortStart).toBe(game.score)
  })

  it('a fort not taken costs a try and starts again without its points; no tries left ends the game', () => {
    const game = s.newGame('X', 'hard')
    const fresh = layout(game)
    let tries = game.lives
    while (game.phase !== 'over') {
      while (game.queue.length) {
        // Flung feebly backwards: it hits nothing.
        expect(s.fling(game, 10, 0)).toBe(true)
        settle(game)
        if (game.phase === 'aim') continue
      }
      expect(game.phase).toBe('failed')
      game.score += 123
      for (let t = 0; t < 200 && game.phase === 'failed'; t++) s.step(game, 1 / 60)
      tries--
      expect(game.lives).toBe(tries)
      // step may have ended it.
      if ((game.phase as s.Phase) === 'over') break
      expect(game.score).toBe(0)
      expect(layout(game)).toEqual(fresh)
    }
    expect(game.won).toBe(false)
    expect(game.lives).toBe(0)
  })

  it('tricks: a split snowball breaks into three, an iceball dashes, a firecracker bursts', () => {
    const game = s.newGame('X', 'easy')
    lone(game, 8)
    game.queue = ['split', 'ice', 'boom']
    s.fling(game, -30, 10)
    s.step(game, 0.2)
    expect(s.trick(game)).toBe(true)
    expect(game.flying.length).toBe(3)
    expect(s.trick(game)).toBe(false)
    settle(game)
    s.fling(game, -30, 10)
    s.step(game, 0.2)
    const before = Math.hypot(game.flying[0]!.body.vx, game.flying[0]!.body.vy)
    s.trick(game)
    expect(Math.hypot(game.flying[0]!.body.vx, game.flying[0]!.body.vy)).toBeGreaterThan(before * 1.5)
    settle(game)
    s.fling(game, -30, 10)
    s.step(game, 0.2)
    s.trick(game)
    expect(game.events.some(event => event.kind === 'boom')).toBe(true)
    expect([...game.pieces.values()].some(piece => piece.role === 'ball')).toBe(false)
  })

  it('a firecracker left alone bursts soon after it lands', () => {
    const game = s.newGame('X', 'easy')
    lone(game, 8)
    game.queue = ['boom']
    s.fling(game, -20, -5)
    for (let t = 0; t < 240 && !game.events.some(event => event.kind === 'boom'); t++) s.step(game, 1 / 60)
    expect(game.events.some(event => event.kind === 'boom')).toBe(true)
  })
})
