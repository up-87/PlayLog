import type { Rng } from '../engine/card-engine'
import { checkedOptions, endByScore, nextSeat, note, type BaseState, type CardGame, type Difficulty } from '../engine/types'

/**
 * Dots and Boxes: in turn, each draws one line between two neighbouring dots. Whoever closes the
 * fourth side of a box owns it and draws again. When every box is closed, the most boxes win.
 *
 * Lines are numbered: first the horizontal ones row by row ((rows + 1) × cols), then the vertical
 * ones (rows × (cols + 1)).
 */
export type DotsState = BaseState & {
  rows: number
  cols: number
  /** Who drew each line, -1 while it is not drawn. */
  lines: number[]
  /** Who owns each box, -1 while it is open. */
  boxes: number[]
  current: number
  scores: number[]
  last?: number
  phase: 'play' | 'over'
}

export const lineCount = (rows: number, cols: number) => (rows + 1) * cols + rows * (cols + 1)

/** The four lines around box [box]: top, bottom, left, right. */
export function sidesOf(rows: number, cols: number, box: number): [number, number, number, number] {
  const r = Math.floor(box / cols)
  const c = box % cols
  const horizontal = (rows + 1) * cols
  return [r * cols + c, (r + 1) * cols + c, horizontal + r * (cols + 1) + c, horizontal + r * (cols + 1) + c + 1]
}

/** The one or two boxes [line] borders. */
export function boxesOf(rows: number, cols: number, line: number): number[] {
  const horizontal = (rows + 1) * cols
  if (line < horizontal) {
    const r = Math.floor(line / cols)
    const c = line % cols
    return [r > 0 ? (r - 1) * cols + c : -1, r < rows ? r * cols + c : -1].filter((box) => box >= 0)
  }
  const index = line - horizontal
  const r = Math.floor(index / (cols + 1))
  const c = index % (cols + 1)
  return [c > 0 ? r * cols + c - 1 : -1, c < cols ? r * cols + c : -1].filter((box) => box >= 0)
}

const drawnSides = (state: Pick<DotsState, 'rows' | 'cols' | 'lines'>, box: number) => sidesOf(state.rows, state.cols, box).filter((line) => state.lines[line]! >= 0).length

export const dots: CardGame<DotsState, { line: number }> = {
  id: 'dots',
  icon: '🔳',
  gambling: false,
  players: [2, 4],
  options: [{ key: 'size', values: [4, 3, 5, 6] }],

  setup(seats, options, { rng }) {
    const size = Number(checkedOptions(this.options, options).size)
    const rows = size
    const cols = size
    return { seats, events: [], seq: 0, rows, cols, lines: new Array(lineCount(rows, cols)).fill(-1), boxes: new Array(rows * cols).fill(-1), current: rng.int(seats.length), scores: seats.map(() => 0), phase: 'play' }
  },

  act(state, seat, action) {
    if (state.phase !== 'play') return 'cards.errors.over'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    const line = Number(action?.line)
    if (!Number.isInteger(line) || line < 0 || line >= state.lines.length || state.lines[line]! >= 0) return 'cards.errors.notAllowed'
    state.lines[line] = seat
    state.last = line
    state.seq++
    let closed = 0
    for (const box of boxesOf(state.rows, state.cols, line)) {
      if (state.boxes[box]! < 0 && drawnSides(state, box) === 4) {
        state.boxes[box] = seat
        state.scores[seat]!++
        closed++
      }
    }
    if (closed) note(state, 'cards.events.boxes', { who: seat, values: { count: closed } })
    if (state.boxes.every((owner) => owner >= 0)) state.phase = 'over'
    else if (!closed) state.current = nextSeat(seat, state.seats.length)
    return undefined
  },

  view: (state) => state,
  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat, difficulty, rng) => (state.phase === 'play' && state.current === seat ? { line: dotsBot(state, difficulty, rng) } : undefined),
  ended: (state) => (state.phase === 'over' ? endByScore(state.seats, state.scores) : undefined),
  finish(state) {
    state.phase = 'over'
    return endByScore(state.seats, state.scores)
  },
}

/** How many boxes the next player could take in a row after [line] is drawn, taking every box they can. */
function giveaway(state: Pick<DotsState, 'rows' | 'cols' | 'lines'>, line: number): number {
  const lines = [...state.lines]
  lines[line] = 0
  const work = { ...state, lines }
  let taken = 0
  for (let again = true; again;) {
    again = false
    for (let box = 0; box < state.rows * state.cols; box++) {
      if (drawnSides(work, box) !== 3) continue
      const open = sidesOf(state.rows, state.cols, box).find((side) => lines[side]! < 0)!
      lines[open] = 0
      taken += boxesOf(state.rows, state.cols, open).filter((each) => drawnSides(work, each) === 4).length
      again = true
    }
  }
  return taken
}

/**
 * A bot's line: it closes a box when it can (easy bots now and then miss one); medium and hard ones
 * never give a third side away while a safe line is left, and when they must, hard ones give the
 * fewest boxes.
 */
export function dotsBot(state: DotsState, difficulty: Difficulty, rng: Rng): number {
  const open = state.lines.flatMap((owner, line) => (owner < 0 ? [line] : []))
  const closing = open.filter((line) => boxesOf(state.rows, state.cols, line).some((box) => drawnSides(state, box) === 3))
  if (closing.length && (difficulty !== 'easy' || rng.next() < 0.8)) return closing[rng.int(closing.length)]!
  if (difficulty === 'easy') return open[rng.int(open.length)]!
  const safe = open.filter((line) => boxesOf(state.rows, state.cols, line).every((box) => drawnSides(state, box) < 2))
  if (safe.length) return safe[rng.int(safe.length)]!
  if (difficulty === 'medium') return open[rng.int(open.length)]!
  let best = open[0]!
  let fewest = Infinity
  for (const line of open) {
    const given = giveaway(state, line)
    if (given < fewest) {
      fewest = given
      best = line
    }
  }
  return best
}
