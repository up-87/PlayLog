import type { Rng } from '../engine/card-engine'
import { endByScore, nextSeat, note, type BaseState, type CardGame, type Difficulty } from '../engine/types'

/**
 * Five Dice: in turn, each rolls five dice up to three times, keeping any between rolls, then
 * scores the dice in one of thirteen boxes of their sheet, each box once. Ones to sixes count their
 * face; 63 or more there earn a bonus of 35. Below: three and four of a kind (all dice), a full
 * house 25, a small straight 30, a large one 40, five of a kind 50, and chance (all dice). After
 * thirteen rounds the most points win.
 */
export const BOXES = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes', 'three', 'four', 'house', 'small', 'large', 'five', 'chance'] as const
export type Box = (typeof BOXES)[number]
export const UPPER_BONUS = 35
export const BONUS_AT = 63

/** What [dice] score in [box]. */
export function scoreFor(box: Box, dice: readonly number[]): number {
  const counts = [0, 0, 0, 0, 0, 0, 0]
  for (const die of dice) counts[die]!++
  const sum = dice.reduce((total, die) => total + die, 0)
  const upper = BOXES.indexOf(box)
  if (upper < 6) return counts[upper + 1]! * (upper + 1)
  const most = Math.max(...counts)
  const run = (length: number) => {
    let streak = 0
    for (let face = 1; face <= 6; face++) {
      streak = counts[face] ? streak + 1 : 0
      if (streak >= length) return true
    }
    return false
  }
  switch (box) {
    case 'three': return most >= 3 ? sum : 0
    case 'four': return most >= 4 ? sum : 0
    case 'house': return counts.includes(3) && counts.includes(2) ? 25 : 0
    case 'small': return run(4) ? 30 : 0
    case 'large': return run(5) ? 40 : 0
    case 'five': return most === 5 ? 50 : 0
    default: return sum
  }
}

export type Sheet = Partial<Record<Box, number>>

export function totalOf(sheet: Sheet): { upper: number; bonus: number; lower: number; total: number } {
  const upper = BOXES.slice(0, 6).reduce((sum, box) => sum + (sheet[box] ?? 0), 0)
  const lower = BOXES.slice(6).reduce((sum, box) => sum + (sheet[box] ?? 0), 0)
  const bonus = upper >= BONUS_AT ? UPPER_BONUS : 0
  return { upper, bonus, lower, total: upper + bonus + lower }
}

export type FiveDiceState = BaseState & {
  dice: number[]
  held: boolean[]
  /** Rolls made this turn, 0 before the first. */
  rolls: number
  current: number
  sheets: Sheet[]
  round: number
  /** Turns played in all: thirteen for each seat. */
  turns: number
  phase: 'play' | 'over'
  /** Grows with every roll, so the dice on every phone tumble each time. */
  rollId: number
  last?: { seat: number; box: Box; points: number }
}

export type FiveDiceAction = { type: 'roll'; held: boolean[] } | { type: 'score'; box: Box }

export const fiveDice: CardGame<FiveDiceState, FiveDiceAction> = {
  id: 'fivedice',
  icon: '🎯',
  gambling: false,
  players: [1, 6],
  options: [],

  setup(seats, _options, { rng }) {
    return { seats, events: [], seq: 0, dice: [1, 2, 3, 4, 5], held: new Array(5).fill(false), rolls: 0, current: rng.int(seats.length), sheets: seats.map(() => ({})), round: 1, turns: 0, phase: 'play', rollId: 0 }
  },

  act(state, seat, action, rng) {
    if (state.phase !== 'play') return 'cards.errors.over'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    if (action?.type === 'roll') {
      if (state.rolls >= 3) return 'cards.errors.notAllowed'
      const held = state.rolls === 0 ? new Array(5).fill(false) : Array.from({ length: 5 }, (_, index) => !!action.held?.[index])
      state.held = held
      state.dice = state.dice.map((die, index) => (held[index] ? die : 1 + rng.int(6)))
      state.rolls++
      state.rollId++
      state.seq++
      return undefined
    }
    if (action?.type === 'score') {
      const box = action.box
      if (state.rolls === 0 || !BOXES.includes(box) || state.sheets[seat]![box] !== undefined) return 'cards.errors.notAllowed'
      const points = scoreFor(box, state.dice)
      state.sheets[seat]![box] = points
      state.last = { seat, box, points }
      note(state, 'cards.events.scored', { who: seat, values: { box, points } })
      state.rolls = 0
      state.held = new Array(5).fill(false)
      state.turns++
      state.round = Math.floor(state.turns / state.seats.length) + 1
      if (state.turns >= BOXES.length * state.seats.length) state.phase = 'over'
      else state.current = nextSeat(seat, state.seats.length)
      return undefined
    }
    return 'cards.errors.notAllowed'
  },

  view: (state) => ({ ...state, totals: state.sheets.map((sheet) => totalOf(sheet)) }),
  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat, difficulty, rng) => fiveDiceBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? endByScore(state.seats, state.sheets.map((sheet) => totalOf(sheet).total)) : undefined),
  finish(state) {
    state.phase = 'over'
    return endByScore(state.seats, state.sheets.map((sheet) => totalOf(sheet).total))
  },
  minThinkingMs: () => 1100,
}

/** About what each box scores when aimed for, so a bot weighs a box by how much better than usual it does. */
const USUAL: Record<Box, number> = { ones: 2, twos: 5, threes: 8, fours: 11, fives: 14, sixes: 17, three: 16, four: 9, house: 14, small: 18, large: 14, five: 10, chance: 22 }

/** The box a bot scores [dice] in: the most above usual, with a little care for the upper bonus. */
function bestBox(sheet: Sheet, dice: readonly number[], difficulty: Difficulty): { box: Box; value: number } {
  const open = BOXES.filter((box) => sheet[box] === undefined)
  let best = { box: open[0]!, value: -Infinity }
  for (const box of open) {
    const points = scoreFor(box, dice)
    let value = difficulty === 'easy' ? points : points - USUAL[box]
    const upper = BOXES.indexOf(box)
    if (difficulty !== 'easy' && upper < 6) {
      // Three of a face in the upper half keep the bonus in reach.
      value += (points / (upper + 1) - 3) * (upper + 1) * 0.6
    }
    if (box === 'chance' && difficulty !== 'easy') value -= 4
    if (value > best.value) best = { box, value }
  }
  return best
}

/** The dice to keep: every pattern weighed by rolling the rest a number of times. */
function bestHold(sheet: Sheet, dice: readonly number[], rollsLeft: number, difficulty: Difficulty, rng: Rng): boolean[] {
  if (difficulty === 'easy') {
    const counts = [0, 0, 0, 0, 0, 0, 0]
    for (const die of dice) counts[die]!++
    const face = counts.indexOf(Math.max(...counts))
    return dice.map((die) => die === face)
  }
  const samples = difficulty === 'hard' ? 60 : 24
  let best = { hold: dice.map(() => true), value: -Infinity }
  for (let mask = 0; mask < 32; mask++) {
    const hold = dice.map((_, index) => !!(mask & (1 << index)))
    let total = 0
    for (let n = 0; n < samples; n++) {
      let roll = dice.map((die, index) => (hold[index] ? die : 1 + rng.int(6)))
      // A second roll left: keep the same dice again, roughly.
      if (rollsLeft > 1) roll = roll.map((die, index) => (hold[index] || roll.filter((other) => other === die).length >= 2 ? die : 1 + rng.int(6)))
      total += bestBox(sheet, roll, difficulty).value
    }
    const value = total / samples
    if (value > best.value) best = { hold, value }
  }
  return best.hold
}

export function fiveDiceBot(state: FiveDiceState, seat: number, difficulty: Difficulty, rng: Rng): FiveDiceAction | undefined {
  if (state.phase !== 'play' || state.current !== seat) return undefined
  const sheet = state.sheets[seat]!
  if (state.rolls === 0) return { type: 'roll', held: new Array(5).fill(false) }
  const now = bestBox(sheet, state.dice, difficulty)
  if (state.rolls < 3) {
    // Happy enough with a high box already: score it.
    const points = scoreFor(now.box, state.dice)
    if ((now.box === 'five' && points) || (now.box === 'large' && points) || (difficulty !== 'easy' && now.value > 12)) return { type: 'score', box: now.box }
    const held = bestHold(sheet, state.dice, 3 - state.rolls, difficulty, rng)
    if (held.every(Boolean)) return { type: 'score', box: now.box }
    return { type: 'roll', held }
  }
  return { type: 'score', box: now.box }
}
