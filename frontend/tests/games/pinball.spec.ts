import { describe, expect, it } from 'vitest'
import * as pb from '@/games/pinball/logic'

const run = (game: pb.Pinball, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds && !game.over; t += 1 / 60) {
    each?.()
    pb.step(game, 1 / 60)
  }
}
function launch(game: pb.Pinball, hold: number) {
  pb.setPlunger(game, true)
  run(game, hold)
  pb.setPlunger(game, false)
}
const kinds = (game: pb.Pinball, seconds: number) => {
  const seen = new Set<string>()
  run(game, seconds, () => game.events.forEach(event => seen.add(event.kind)))
  return seen
}

/** A simple player: flips when a ball comes down near a flipper. */
function flipper(game: pb.Pinball) {
  for (const side of ['left', 'right'] as const) {
    const pivot = game.flippers.find(each => each.side === side)!.pivot
    const near = game.balls.some(ball => !ball.ramp && ball.y > 262 && ball.y < 300 && ball.vy > 30 && Math.abs(ball.x - (pivot.x + (side === 'left' ? 15 : -15))) < 17)
    pb.setFlipper(game, side, near)
  }
}

describe('Pixel Pinball', () => {
  it('a full plunge goes round the orbit', () => {
    const game = pb.newPinball('medium')
    launch(game, 1)
    expect(kinds(game, 3).has('orbit')).toBe(true)
  })

  it('a softer plunge drops into the top lanes', () => {
    const lanes = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].filter(hold => {
      const game = pb.newPinball('medium')
      launch(game, hold)
      const seen = kinds(game, 3)
      return seen.has('lane') || seen.has('skill')
    })
    expect(lanes.length).toBeGreaterThan(0)
  })

  it('a weak pull drops the ball back to the plunger', () => {
    const game = pb.newPinball('medium')
    launch(game, 0)
    run(game, 3)
    expect(game.balls[0]!.inLane).toBe(true)
    expect(game.balls[0]!.y).toBe(pb.PLUNGER.y)
  })

  it('a ball fast up the ramp rides it to the left inlane; a slow one rolls back', () => {
    const fast = pb.newPinball('medium')
    Object.assign(fast.balls[0]!, { x: 88, y: 192, vx: 0, vy: -420, inLane: false })
    const seen = kinds(fast, 2)
    expect(seen.has('rampIn')).toBe(true)
    expect(seen.has('ramp')).toBe(true)
    const slow = pb.newPinball('medium')
    Object.assign(slow.balls[0]!, { x: 88, y: 192, vx: 0, vy: -190, inLane: false })
    const back = kinds(slow, 2)
    expect(back.has('rampBack')).toBe(true)
    expect(back.has('ramp')).toBe(false)
  })

  it('two locks start a three-ball multiball, and the ramp pays a jackpot then', () => {
    const game = pb.newPinball('medium')
    for (let lock = 0; lock < 2; lock++) {
      game.lockLit = true
      Object.assign(game.balls.at(-1)!, { x: pb.SCOOP.x, y: pb.SCOOP.y - 6, vx: 0, vy: 30, inLane: false })
      run(game, 0.3)
    }
    expect(game.multiball).toBe(true)
    run(game, 3.5)
    expect(game.balls.length).toBe(3)
    const ball = game.balls[0]!
    Object.assign(ball, { x: 88, y: 192, vx: 0, vy: -420, inLane: false, heldUntil: undefined })
    expect(kinds(game, 2).has('jackpot')).toBe(true)
  })

  it('three ramps start a hurry-up, which runs down until the orbit collects it', () => {
    const game = pb.newPinball('medium')
    for (let n = 0; n < 3; n++) {
      Object.assign(game.balls[0]!, { x: 88, y: 192, vx: 0, vy: -420, inLane: false, ramp: undefined })
      run(game, 2)
    }
    expect(game.hurryValue).toBeGreaterThan(100000)
    expect(game.played.hurry).toBe(true)
    run(game, 3)
    const value = game.hurryValue
    expect(value).toBeLessThan(150000)
    const before = game.score
    Object.assign(game.balls[0]!, { x: 88, y: 9, vx: 200, vy: 0, inLane: false, ramp: undefined })
    run(game, 0.1)
    expect(game.hurryValue).toBe(0)
    expect(game.score - before).toBeGreaterThanOrEqual(Math.floor(value / 1000) * 1000 - 2000)
  })

  it('thirty spins light the mystery, and the scoop gives an award for it', () => {
    const game = pb.newPinball('medium')
    for (let n = 0; n < 12 && !game.mysteryLit; n++) {
      Object.assign(game.balls[0]!, { x: 12, y: pb.SPINNER_Y + 6, vx: 0, vy: -400, inLane: false })
      run(game, 0.05)
    }
    expect(game.mysteryLit).toBe(true)
    Object.assign(game.balls[0]!, { x: pb.SCOOP.x, y: pb.SCOOP.y - 6, vx: 0, vy: 30, inLane: false })
    expect(kinds(game, 0.3).has('mystery')).toBe(true)
    expect(game.mysteryLit).toBe(false)
  })

  it('forty pops start a pop frenzy, when a bumper is worth 2,500', () => {
    const game = pb.newPinball('medium')
    game.counts.pops = 39
    const bumper = game.bumpers[0]!
    Object.assign(game.balls[0]!, { x: bumper.x, y: bumper.y - bumper.r - 5, vx: 0, vy: 100, inLane: false })
    run(game, 0.05)
    expect(pb.frenzy(game)).toBe(true)
    game.cooldowns = {}
    Object.assign(game.balls[0]!, { x: bumper.x, y: bumper.y - bumper.r - 5, vx: 0, vy: 100 })
    const points: number[] = []
    run(game, 0.05, () => game.events.forEach(event => event.kind === 'bumper' && points.push(event.points!)))
    expect(points).toContain(2500)
  })

  it('in multiball the orbit adds a ball once', () => {
    const game = pb.newPinball('medium')
    Object.assign(game, { multiball: true, addABall: true })
    game.balls.push({ ...game.balls[0]!, x: 100, y: 200, inLane: false, trail: [], still: { x: 100, y: 200, since: 0 } })
    Object.assign(game.balls[0]!, { x: 88, y: 9, vx: 200, vy: 0, inLane: false })
    run(game, 0.1)
    expect(game.toEject).toBe(1)
    expect(game.addABall).toBe(false)
  })

  it('multiball, hurry-up and frenzy played light Supernova: four balls and double scoring', () => {
    const game = pb.newPinball('medium')
    game.played = { multiball: true, hurry: true, frenzy: false }
    game.counts.pops = 39
    const bumper = game.bumpers[0]!
    Object.assign(game.balls[0]!, { x: bumper.x, y: bumper.y - bumper.r - 5, vx: 0, vy: 100, inLane: false })
    run(game, 0.05)
    expect(game.novaLit).toBe(true)
    game.frenzyUntil = 0
    Object.assign(game.balls[0]!, { x: pb.SCOOP.x, y: pb.SCOOP.y - 6, vx: 0, vy: 30, inLane: false })
    run(game, 0.3)
    expect(pb.supernova(game)).toBe(true)
    expect(pb.scoring(game)).toBe(2)
    run(game, 4.5)
    expect(game.balls.length).toBe(4)
    expect(game.played).toEqual({ multiball: false, hurry: false, frenzy: false })
  })

  it('knocking down the bank lights the lock', () => {
    const game = pb.newPinball('medium')
    for (const target of pb.TARGETS) {
      Object.assign(game.balls[0]!, { x: target.x - 8, y: target.y + 4, vx: 250, vy: 0, inLane: false })
      run(game, 0.1)
    }
    expect(game.lockLit).toBe(true)
    expect(game.banks).toBe(1)
  })

  it('ends once every ball has drained, with nothing pressed, and counts a bonus', () => {
    const game = pb.newPinball('hard')
    let bonus = false
    for (let ball = 0; ball < 12 && !game.over; ball++) {
      launch(game, 1)
      run(game, 40, () => (bonus ||= game.events.some(event => event.kind === 'bonus')))
    }
    expect(game.over).toBe(true)
    expect(bonus).toBe(true)
    expect(game.score).toBeGreaterThan(0)
  })

  it('a simple player keeps the ball far longer, and no ball ever stays stuck', () => {
    const play = (flip: boolean) => {
      const game = pb.newPinball('medium')
      let time = 0
      let searches = 0
      for (let ball = 0; ball < 12 && !game.over; ball++) {
        launch(game, 0.3 + (ball % 4) * 0.2)
        run(game, 60, () => {
          if (game.balls.some(each => !each.inLane)) time += 1 / 60
          searches += game.events.filter(event => event.kind === 'search').length
          if (flip) flipper(game)
        })
      }
      return { time, searches, score: game.score }
    }
    const idle = play(false)
    const active = play(true)
    expect(active.time).toBeGreaterThan(idle.time * 1.5)
    expect(idle.searches + active.searches).toBeLessThan(3)
  }, 30000)
})
