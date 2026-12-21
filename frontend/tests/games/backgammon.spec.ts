import { describe, expect, it } from 'vitest'
import { Random } from '@/games/random'
import * as bg from '@/games/backgammon/logic'
import { CARD_GAMES } from '@/games/cards/games'
import { cryptoRng } from '@/games/cards/engine/card-engine'

const seats = [{ id: 'a', name: 'A', bot: true }, { id: 'b', name: 'B', bot: true }]
const empty = (turn: bg.Player = 1): bg.Position => ({ points: new Array<number>(24).fill(0), bar: [0, 0], off: [0, 0], turn })

describe('Backgammon', () => {
  it('sets up fifteen checkers each, 167 pips', () => {
    const position = bg.start()
    for (const player of [1, 2] as const) {
      expect(position.points.reduce((sum, _, point) => sum + bg.ownAt(position, player, point), 0)).toBe(15)
      expect(bg.pips(position, player)).toBe(167)
    }
  })

  it('offers the opening 3-1 and makes the five-point with it', () => {
    const options = bg.plays(bg.start(), [3, 1])
    expect(options.some(option => bg.ownAt(option.after, 1, 4) === 2)).toBe(true)
    expect(bg.computerPlay(bg.start(), [3, 1], 'hard', new Random('X')).map(step => step.to).sort()).toEqual([4, 4])
  })

  it('hits a blot to the bar, and makes the hit one come in first', () => {
    const position = empty()
    position.points[10] = 1
    position.points[7] = -1
    const after = bg.applyStep(position, { from: 10, to: 7, die: 3 })
    expect(after.bar).toEqual([0, 1])
    const theirs = { ...after, turn: 2 as const }
    expect(bg.stepsFor(theirs, 4).every(step => step.from === bg.BAR)).toBe(true)
    expect(bg.stepsFor(theirs, 4)[0]!.to).toBe(3)
  })

  it('must play both dice where it can, else the larger', () => {
    const position = empty()
    // One checker on 12 (index 11): a 6 lands on a closed point, so only the 5 then the 6 plays both.
    position.points[11] = 1
    position.points[5] = -2
    position.points[0] = -2
    const steps = bg.legalSteps(position, [6, 5], [])
    expect(steps.map(step => step.die)).toEqual([5])
    // Either die can play, but not both (10 − 5 is closed): the larger.
    const lone = empty()
    lone.points[10] = 1
    lone.points[5] = -2
    expect(bg.legalSteps(lone, [1, 4], []).map(step => step.die)).toEqual([4])
  })

  it('bears off with a larger die only from the highest point', () => {
    const position = empty()
    position.points[3] = 1
    position.points[1] = 1
    position.off = [13, 0]
    expect(bg.stepsFor(position, 6).map(step => step.from)).toEqual([3])
    expect(bg.stepsFor(position, 6)[0]!.to).toBe(bg.OFF)
  })

  it('scores a gammon and a backgammon', () => {
    const position = empty()
    position.off = [15, 0]
    position.points[20] = -15
    expect(bg.outcome(position)).toEqual({ winner: 1, points: 2 })
    position.points[20] = -14
    position.points[2] = -1
    expect(bg.outcome(position)).toEqual({ winner: 1, points: 3 })
  })

  it('plays a whole game at the table, bot against bot', async () => {
    const game = CARD_GAMES.backgammon
    const state = game.setup(seats, {}, { rng: cryptoRng, now: 0 })
    for (let turn = 0; turn < 800 && !game.ended(state); turn++) {
      const seat = game.waiting(state)[0]!
      const action = await game.bot(state, seat, turn % 2 ? 'hard' : 'easy', cryptoRng)
      expect(game.act(state, seat, action, cryptoRng, 0)).toBeUndefined()
    }
    expect(game.ended(state)?.winners).toHaveLength(1)
  })

  it('turns down a turn that leaves a die unplayed', () => {
    const game = CARD_GAMES.backgammon
    const state = game.setup(seats, {}, { rng: cryptoRng, now: 0 })
    const first = bg.legalSteps(state.position, state.roll, [])[0]!
    expect(game.act(state, state.turn, { steps: [first] }, cryptoRng, 0)).toBe('cards.errors.notAllowed')
  })
})
