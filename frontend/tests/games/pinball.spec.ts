import { describe, expect, it } from 'vitest'
import * as pb from '@/games/pinball/logic'

const run = (game: pb.Pinball, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds && !game.over; t += 1 / 60) {
    each?.()
    pb.step(game, 1 / 60)
  }
}

function launch(game: pb.Pinball, hold = 1) {
  pb.setPlunger(game, true)
  run(game, hold)
  pb.setPlunger(game, false)
}

describe('Pixel Pinball', () => {
  it('shoots the ball out of the lane and onto the table', () => {
    const game = pb.newPinball('medium')
    launch(game)
    let highest = 200
    run(game, 1.5, () => (highest = Math.min(highest, game.balls[0]?.y ?? 200)))
    expect(highest).toBeLessThan(40)
    expect(game.balls[0]?.inLane).toBe(false)
  })

  it('a weak pull drops the ball back to the plunger', () => {
    const game = pb.newPinball('medium')
    launch(game, 0)
    run(game, 3)
    expect(game.balls[0]!.inLane).toBe(true)
    expect(game.balls[0]!.y).toBe(pb.PLUNGER.y)
  })

  it('ends once every ball has drained, with nothing pressed', () => {
    const game = pb.newPinball('hard')
    for (let ball = 0; ball < 10 && !game.over; ball++) {
      launch(game)
      run(game, 40)
    }
    expect(game.over).toBe(true)
    expect(game.score).toBeGreaterThan(0)
  })

  it('keeps the ball longer with flippers worked by a simple player', () => {
    const lasted = (flip: boolean) => {
      const game = pb.newPinball('medium')
      let time = 0
      for (let ball = 0; ball < 10 && !game.over; ball++) {
        launch(game)
        run(game, 120, () => {
          if (game.balls.some(b => !b.inLane)) time += 1 / 60
          if (!flip) return
          for (const side of ['left', 'right'] as const) {
            const flipper = game.table.flippers.find(each => each.side === side)!
            const near = game.balls.some(b => b.y > 150 && b.vy > 0 && Math.abs(b.x - (flipper.pivot.x + (side === 'left' ? 10 : -10))) < 14)
            pb.setFlipper(game, side, near)
          }
        })
      }
      return { time, score: game.score }
    }
    const idle = lasted(false)
    const active = lasted(true)
    expect(active.time).toBeGreaterThan(idle.time * 1.5)
  })
})
