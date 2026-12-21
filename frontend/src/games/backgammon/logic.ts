import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Backgammon: fifteen checkers each on 24 points, moved by two dice (doubles play four times) round
 * to the player's home and borne off from there. A lone checker (a blot) hit goes to the bar and
 * must come in again first; a point held by two or more is closed. The first to bear off all wins:
 * a gammon if the other bore off none, a backgammon if the other still has one on the bar or in the
 * winner's home. Both dice must be used where they can; if only one can, the larger where it can.
 *
 * The board is kept from player 1's side: point index 0 is player 1's one-point, 23 player 2's.
 * Player 1 (yellow) moves down from 23 to 0, player 2 (blue) up from 0 to 23. A count is positive
 * for player 1's checkers and negative for player 2's.
 */
export const BAR = 24
export const OFF = -1
export const CHECKERS = 15

export type Player = 1 | 2
export type Position = { points: number[]; bar: [number, number]; off: [number, number]; turn: Player }
/** One die played: from a point (or the bar) to a point (or off). */
export type Step = { from: number; to: number; die: number }

export const rival = (player: Player): Player => (player === 1 ? 2 : 1)
const sign = (player: Player) => (player === 1 ? 1 : -1)
/** A point as [player] counts it: 0 their one-point, 23 the far end, [BAR] the bar. */
export const relative = (player: Player, point: number) => (point === BAR ? BAR : player === 1 ? point : 23 - point)
const absolute = (player: Player, rel: number) => (player === 1 ? rel : 23 - rel)

export function start(turn: Player = 1): Position {
  const points = new Array<number>(24).fill(0)
  // Two on the far end, five in the middle of the other's side, three before home, five at home.
  for (const [rel, count] of [[23, 2], [12, 5], [7, 3], [5, 5]] as const) {
    points[absolute(1, rel)]! += count
    points[absolute(2, rel)]! -= count
  }
  return { points, bar: [0, 0], off: [0, 0], turn }
}

/** How many of [player]'s checkers stand on [point]. */
export function ownAt(position: Position, player: Player, point: number): number {
  if (point === BAR) return position.bar[player - 1]
  const count = position.points[point]! * sign(player)
  return count > 0 ? count : 0
}

/** The dice to play for a roll: a double plays four times. */
export const diceOf = (roll: readonly [number, number]): number[] => (roll[0] === roll[1] ? [roll[0], roll[0], roll[0], roll[0]] : [roll[0], roll[1]])

export const roll = (random: { next: () => number }): [number, number] => [1 + Math.floor(random.next() * 6), 1 + Math.floor(random.next() * 6)]

/** The first roll: one die each, never equal; the higher begins and plays both. */
export function openingRoll(random: { next: () => number }): { roll: [number, number]; first: Player } {
  for (;;) {
    const [a, b] = roll(random)
    if (a !== b) return { roll: [a, b], first: a > b ? 1 : 2 }
  }
}

function allHome(position: Position, player: Player): boolean {
  if (position.bar[player - 1]) return false
  for (let rel = 6; rel < 24; rel++) if (ownAt(position, player, absolute(player, rel))) return false
  return true
}

/** The single moves [die] allows [player] now. */
export function stepsFor(position: Position, die: number): Step[] {
  const player = position.turn
  const froms = position.bar[player - 1] ? [BAR] : Array.from({ length: 24 }, (_, point) => point).filter(point => ownAt(position, player, point))
  const home = allHome(position, player)
  const steps: Step[] = []
  for (const from of froms) {
    const rel = relative(player, from)
    const target = rel - die
    if (target >= 0) {
      const to = absolute(player, target)
      if (ownAt(position, rival(player), to) <= 1) steps.push({ from, to, die })
    } else if (home) {
      // Off exactly, or with a larger die from the highest point still held.
      let higher = false
      for (let r = rel + 1; r < 6; r++) if (ownAt(position, player, absolute(player, r))) higher = true
      if (target === -1 || !higher) steps.push({ from, to: OFF, die })
    }
  }
  return steps
}

export function applyStep(position: Position, step: Step): Position {
  const player = position.turn
  const next: Position = { points: [...position.points], bar: [...position.bar], off: [...position.off], turn: player }
  if (step.from === BAR) next.bar[player - 1]--
  else next.points[step.from]! -= sign(player)
  if (step.to === OFF) next.off[player - 1]++
  else {
    if (ownAt(next, rival(player), step.to) === 1) {
      next.points[step.to] = 0
      next.bar[rival(player) - 1]++
    }
    next.points[step.to]! += sign(player)
  }
  return next
}

/** Whether [step] on [position] hits a blot. */
export const hits = (position: Position, step: Step) => step.to !== OFF && ownAt(position, rival(position.turn), step.to) === 1

const keyOf = (position: Position) => `${position.points.join(',')}|${position.bar.join(',')}|${position.off.join(',')}|${position.turn}`

/** The most dice of [dice] that can be played from [position]. */
function maxPlayable(position: Position, dice: readonly number[], memo: Map<string, number>): number {
  if (!dice.length) return 0
  const key = `${keyOf(position)}#${[...dice].sort().join('')}`
  const known = memo.get(key)
  if (known !== undefined) return known
  let best = 0
  for (const die of new Set(dice)) {
    const rest = [...dice]
    rest.splice(rest.indexOf(die), 1)
    for (const step of stepsFor(position, die)) {
      best = Math.max(best, 1 + maxPlayable(applyStep(position, step), rest, memo))
      if (best === dice.length) break
    }
    if (best === dice.length) break
  }
  memo.set(key, best)
  return best
}

/**
 * The moves allowed next, in the middle of a turn begun at [turnStart] with [roll], [done] played
 * already: those that still let as many dice be played as the roll allows, and with only one die
 * playable, the larger if it can be.
 */
export function legalSteps(turnStart: Position, rollDice: readonly [number, number], done: readonly Step[], memo = new Map<string, number>()): Step[] {
  const all = diceOf(rollDice)
  const most = maxPlayable(turnStart, all, memo)
  if (done.length >= most) return []
  let position = turnStart
  const left = [...all]
  for (const step of done) {
    position = applyStep(position, step)
    left.splice(left.indexOf(step.die), 1)
  }
  const result: Step[] = []
  for (const die of new Set(left)) {
    const rest = [...left]
    rest.splice(rest.indexOf(die), 1)
    for (const step of stepsFor(position, die)) {
      if (1 + maxPlayable(applyStep(position, step), rest, memo) + done.length === most) result.push(step)
    }
  }
  if (most === 1 && all.length === 2 && all[0] !== all[1]) {
    const larger = Math.max(...all)
    if (result.some(step => step.die === larger)) return result.filter(step => step.die === larger)
  }
  return result
}

/** Every whole play of a roll, each to a different position. */
export function plays(position: Position, rollDice: readonly [number, number]): { steps: Step[]; after: Position }[] {
  const seen = new Map<string, { steps: Step[]; after: Position }>()
  const memo = new Map<string, number>()
  const reached = new Set<string>()
  const visit = (current: Position, steps: Step[]) => {
    const next = legalSteps(position, rollDice, steps, memo)
    if (!next.length) {
      const key = keyOf(current)
      if (!seen.has(key)) seen.set(key, { steps, after: current })
      return
    }
    // A step to the same place by the same die from the same point twice adds nothing.
    const tried = new Set<string>()
    for (const step of next) {
      const id = `${step.from}>${step.to}:${step.die}`
      if (tried.has(id)) continue
      tried.add(id)
      const after = applyStep(current, step)
      // The same position with the same dice left, reached in another order, goes on alike.
      const at = `${keyOf(after)}#${steps.length}#${[...steps, step].map(each => each.die).sort().join("")}`
      if (reached.has(at)) continue
      reached.add(at)
      visit(after, [...steps, step])
    }
  }
  visit(position, [])
  return [...seen.values()]
}

/** Plays [steps] and hands the turn over. */
export function playTurn(position: Position, steps: readonly Step[]): Position {
  let next = position
  for (const step of steps) next = applyStep(next, step)
  return { ...next, turn: rival(position.turn) }
}

/** Who won, and by how much: 1 a single game, 2 a gammon, 3 a backgammon. */
export function outcome(position: Position): { winner: Player; points: 1 | 2 | 3 } | undefined {
  for (const winner of [1, 2] as const) {
    if (position.off[winner - 1] < CHECKERS) continue
    const loser = rival(winner)
    if (position.off[loser - 1]) return { winner, points: 1 }
    let deep = position.bar[loser - 1] > 0
    for (let rel = 0; rel < 6; rel++) if (ownAt(position, loser, absolute(winner, rel))) deep = true
    return { winner, points: deep ? 3 : 2 }
  }
  return undefined
}

/** The pips [player] still has to go. */
export function pips(position: Position, player: Player): number {
  let total = position.bar[player - 1] * 25
  for (let point = 0; point < 24; point++) total += ownAt(position, player, point) * (relative(player, point) + 1)
  return total
}

// ---- The computer ----

/** Of the 36 rolls, how many can move a checker exactly [distance] pips (blocks not counted). */
const SHOTS: Record<number, number> = { 1: 11, 2: 12, 3: 14, 4: 15, 5: 15, 6: 17, 7: 6, 8: 6, 9: 5, 10: 3, 11: 2, 12: 3, 15: 1, 16: 1, 18: 1, 20: 1, 24: 1 }

/** How likely, out of 36, the other hits a blot of [player]'s on [point] next roll, roughly. */
function shotsAt(position: Position, player: Player, point: number): number {
  const enemy = rival(player)
  const target = relative(enemy, point)
  let total = 0
  for (let from = 0; from <= 24; from++) {
    const abs = from === 24 ? BAR : absolute(enemy, from)
    if (!ownAt(position, enemy, abs)) continue
    total += SHOTS[from - target] ?? 0
  }
  return Math.min(36, total)
}

/** Whether the two sides have passed each other: a race, nothing left to hit. */
function racing(position: Position): boolean {
  if (position.bar[0] || position.bar[1]) return false
  let lowestTwo = 24
  let highestOne = -1
  for (let point = 0; point < 24; point++) {
    if (ownAt(position, 1, point)) highestOne = Math.max(highestOne, point)
    if (ownAt(position, 2, point)) lowestTwo = Math.min(lowestTwo, point)
  }
  return highestOne < lowestTwo
}

/** How good [position] is for [player], who has just moved. */
export function evaluate(position: Position, player: Player, careful: boolean): number {
  const enemy = rival(player)
  if (position.off[player - 1] === CHECKERS) return 10000
  const pipLead = pips(position, enemy) - pips(position, player)
  if (racing(position)) return pipLead * 2 + position.off[player - 1] * 3
  let score = pipLead
  score += position.bar[enemy - 1] * 14 - position.bar[player - 1] * 14
  let run = 0
  for (let rel = 0; rel < 24; rel++) {
    const point = absolute(player, rel)
    const count = ownAt(position, player, point)
    if (count >= 2) {
      // Closed points count, most at home and just before it; a row of them (a prime) more.
      score += rel < 6 ? 7 : rel < 9 ? 5 : rel >= 18 ? 3 : 2
      run++
      if (run >= 3) score += run * 2
      if (count > 3) score -= (count - 3) * 1.5
    } else {
      run = 0
      if (count === 1) score -= careful ? shotsAt(position, player, point) * (0.6 + (24 - rel) / 30) : rel < 18 ? 6 : 3
    }
  }
  score += position.off[player - 1] * 2
  return score
}

const NOISE: Record<Level, number> = { easy: 30, medium: 8, hard: 0 }

/** The computer's play of [rollDice], at [level]'s strength. */
export function computerPlay(position: Position, rollDice: readonly [number, number], level: Level, random: Random): Step[] {
  const options = plays(position, rollDice)
  if (!options.length) return []
  if (level === 'easy' && random.next() < 0.4) return random.pick(options).steps
  const player = position.turn
  let best = options[0]!
  let bestScore = -Infinity
  for (const option of options) {
    const score = evaluate(option.after, player, level === 'hard') + (random.next() - 0.5) * NOISE[level]
    if (score > bestScore) {
      bestScore = score
      best = option
    }
  }
  return best.steps
}
