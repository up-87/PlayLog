import type { Rng } from '../engine/card-engine'
import { checkedOptions, endByScore, note, type BaseState, type CardGame, type Difficulty, type Options } from '../engine/types'
import { guessMatches, SKETCH_WORDS, wordIn } from './sketch-words'

/**
 * Draw & Guess: in turn, each player draws a word they picked from three, while the others type
 * guesses. A right guess scores more the sooner it comes, and the drawer scores for every one who
 * gets it. Letters of the word show up as time runs out. When a bot draws, its picture comes into
 * focus bit by bit; bots guess along, the likelier right the longer the drawing goes.
 *
 * The host drives the clock with ticks: the bots' guesses, the hints and the end of a turn.
 */
export type Stroke = { color: string; size: number; points: number[] }
export type GuessLine = { seat: number; text?: string; word?: number; correct: boolean }

export type SketchState = BaseState & {
  options: Options
  phase: 'choose' | 'draw' | 'reveal' | 'over'
  drawer: number
  turn: number
  turns: number
  choices: number[]
  word: number
  strokes: Stroke[]
  /** Points each seat got this turn, in the order they guessed; absent: not yet. */
  guessed: Record<number, number>
  guesses: GuessLine[]
  scores: number[]
  startedAt: number
  endsAt: number
  /** How far a hint has gone (letters shown) and a bot's picture has come into focus, by ticks. */
  ticks: number
  nextTick: number
  botLevel: Difficulty
  used: number[]
}

export type SketchAction =
  | { type: 'choose'; word: number }
  | { type: 'stroke'; points: number[]; color: string; size: number; continues?: boolean }
  | { type: 'undo' } | { type: 'clear' }
  | { type: 'guess'; text: string }
  | { type: 'tick' }

const CHOOSE_MS = 15000
const REVEAL_MS = 4500
const TICK_MS = 2500
const COLORS = ['#14120c', '#ffffff', '#ff5a5a', '#ff9b3d', '#ffd23f', '#1fbf4a', '#2f9bff', '#8a5cff', '#8b5a2b', '#ff7ac8']

function startTurn(state: SketchState, rng: Rng, now: number) {
  state.phase = 'choose'
  state.drawer = state.turn % state.seats.length
  const fresh = SKETCH_WORDS.map((_, index) => index).filter((index) => !state.used.includes(index))
  const pool = fresh.length >= 3 ? fresh : SKETCH_WORDS.map((_, index) => index)
  const choices: number[] = []
  while (choices.length < 3) {
    const pick = pool[rng.int(pool.length)]!
    if (!choices.includes(pick)) choices.push(pick)
  }
  state.choices = choices
  state.strokes = []
  state.guessed = {}
  state.guesses = []
  state.ticks = 0
  state.startedAt = now
  state.endsAt = now + CHOOSE_MS
  state.nextTick = now + CHOOSE_MS
}

function beginDrawing(state: SketchState, word: number, now: number) {
  state.word = word
  state.used.push(word)
  state.phase = 'draw'
  state.startedAt = now
  state.endsAt = now + Number(state.options.seconds) * 1000
  state.nextTick = now + TICK_MS
  state.ticks = 0
}

function endTurn(state: SketchState, now: number) {
  state.phase = 'reveal'
  state.endsAt = now + REVEAL_MS
  state.nextTick = state.endsAt
  note(state, 'cards.events.wordWas', { values: { word: state.word, fresh: 1 } })
}

function guessers(state: SketchState) {
  return state.seats.map((_, seat) => seat).filter((seat) => seat !== state.drawer)
}

/** A right guess by [seat]: points by how much time was left, the first one a little more; the drawer's for each. */
function rightGuess(state: SketchState, seat: number, now: number) {
  const left = Math.max(0, (state.endsAt - now) / (state.endsAt - state.startedAt))
  const first = Object.keys(state.guessed).length === 0
  const points = Math.max(2, Math.round(10 * left)) + (first ? 2 : 0)
  state.guessed[seat] = points
  state.scores[seat]! += points
  state.scores[state.drawer]! += 3
  state.guesses.push({ seat, correct: true })
  note(state, 'cards.events.guessedIt', { who: seat })
  if (guessers(state).every((each) => state.guessed[each] !== undefined)) endTurn(state, now)
}

function addGuess(state: SketchState, line: GuessLine) {
  state.guesses.push(line)
  if (state.guesses.length > 14) state.guesses.splice(0, state.guesses.length - 14)
}

/** On each tick of a drawing: a bot that has not got it yet may guess, more likely right as time goes on. */
function botGuesses(state: SketchState, rng: Rng, now: number) {
  const share = (now - state.startedAt) / (state.endsAt - state.startedAt)
  const skill = { easy: 0.8, medium: 1, hard: 1.25 }[state.botLevel]
  for (const seat of guessers(state)) {
    if (!state.seats[seat]!.bot || state.guessed[seat] !== undefined || state.phase !== 'draw') continue
    if (rng.next() > 0.45) continue
    const chance = Math.min(0.85, Math.max(0, share * 1.3 * skill - 0.12))
    if (rng.next() < chance) rightGuess(state, seat, now)
    else addGuess(state, { seat, word: rng.int(SKETCH_WORDS.length), correct: false })
  }
}

export const sketch: CardGame<SketchState, SketchAction> = {
  id: 'sketch',
  icon: '🎨',
  gambling: false,
  players: [2, 8],
  options: [
    { key: 'rounds', values: [2, 1, 3] },
    { key: 'seconds', values: [60, 45, 90] },
  ],

  setup(seats, options, { rng, now, botLevel }) {
    const checked = checkedOptions(this.options, options)
    const state: SketchState = {
      seats, events: [], seq: 0, options: checked, phase: 'choose', drawer: 0, turn: 0, turns: Number(checked.rounds) * seats.length,
      choices: [], word: -1, strokes: [], guessed: {}, guesses: [], scores: seats.map(() => 0), startedAt: now, endsAt: now, ticks: 0, nextTick: now,
      botLevel: botLevel ?? 'medium', used: [],
    }
    startTurn(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    switch (action?.type) {
      case 'tick':
        if (state.phase === 'choose' && now >= state.endsAt) beginDrawing(state, state.choices[0]!, now)
        else if (state.phase === 'draw') {
          state.ticks++
          state.nextTick = now + TICK_MS
          botGuesses(state, rng, now)
          if (state.phase === 'draw' && now >= state.endsAt) endTurn(state, now)
        } else if (state.phase === 'reveal' && now >= state.endsAt) {
          state.turn++
          if (state.turn >= state.turns) state.phase = 'over'
          else startTurn(state, rng, now)
        }
        state.seq++
        return undefined
      case 'choose':
        if (state.phase !== 'choose' || seat !== state.drawer) return 'cards.errors.notNow'
        if (!state.choices.includes(Number(action.word))) return 'cards.errors.notAllowed'
        beginDrawing(state, Number(action.word), now)
        return undefined
      case 'stroke': {
        if (state.phase !== 'draw' || seat !== state.drawer) return 'cards.errors.notNow'
        const points = Array.isArray(action.points) ? action.points.slice(0, 400).map((value) => Math.max(0, Math.min(1000, Math.round(Number(value) || 0)))) : []
        if (points.length < 2) return 'cards.errors.notAllowed'
        const color = COLORS.includes(action.color) ? action.color : COLORS[0]!
        const size = [3, 8, 18, 40].includes(Number(action.size)) ? Number(action.size) : 8
        const last = state.strokes.at(-1)
        if (action.continues && last) last.points.push(...points)
        else state.strokes.push({ color, size, points })
        if (state.strokes.length > 300) state.strokes.splice(0, state.strokes.length - 300)
        state.seq++
        return undefined
      }
      case 'undo':
      case 'clear':
        if (state.phase !== 'draw' || seat !== state.drawer) return 'cards.errors.notNow'
        if (action.type === 'undo') state.strokes.pop()
        else state.strokes = []
        state.seq++
        return undefined
      case 'guess': {
        if (state.phase !== 'draw' || seat === state.drawer || state.guessed[seat] !== undefined) return 'cards.errors.notNow'
        const text = String(action.text ?? '').trim().slice(0, 40)
        if (!text) return 'cards.errors.notAllowed'
        if (guessMatches(state.word, text)) rightGuess(state, seat, now)
        else addGuess(state, { seat, text, correct: false })
        state.seq++
        return undefined
      }
    }
    return 'cards.errors.notAllowed'
  },

  view(state, seat) {
    const drawing = state.phase === 'draw'
    const knows = seat === state.drawer || state.guessed[seat] !== undefined || state.phase === 'reveal' || state.phase === 'over'
    const share = drawing ? Math.min(1, (state.ticks * 2500) / Math.max(1, state.endsAt - state.startedAt)) : 0
    // Letters given away as hints: none in the first half, then up to a third of the word.
    const hint = (language: string) => {
      const word = wordIn(state.word, language)
      const shown = Math.floor(Math.max(0, share - 0.5) * 2 * Math.floor(word.length / 3))
      const letters = [...word]
      const positions = letters.map((_, index) => index).filter((index) => letters[index] !== ' ').sort((a, b) => ((a * 7) % 5) - ((b * 7) % 5) || a - b).slice(0, shown)
      return letters.map((letter, index) => (letter === ' ' ? ' ' : positions.includes(index) ? letter : '_')).join('')
    }
    return {
      phase: state.phase,
      drawer: state.drawer,
      turn: state.turn,
      turns: state.turns,
      choices: seat === state.drawer && state.phase === 'choose' ? state.choices : [],
      word: knows && state.word >= 0 ? state.word : -1,
      hints: drawing ? { en: hint('en'), de: hint('de') } : null,
      strokes: state.strokes,
      botPicture: drawing && state.seats[state.drawer]!.bot ? { emoji: SKETCH_WORDS[state.word]!.emoji, step: state.ticks } : null,
      guessed: state.guessed,
      guesses: state.guesses,
      scores: state.scores,
      endsAt: state.endsAt,
      startedAt: state.startedAt,
    }
  },

  waiting(state) {
    if (state.phase === 'choose') return [state.drawer]
    if (state.phase === 'draw') return state.seats.map((_, seat) => seat).filter((seat) => seat === state.drawer || state.guessed[seat] === undefined)
    return []
  },

  bot(state, seat, _difficulty, rng) {
    if (state.phase === 'choose' && seat === state.drawer) return { type: 'choose', word: state.choices[rng.int(3)]! }
    return undefined
  },

  ended: (state) => (state.phase === 'over' ? endByScore(state.seats, state.scores) : undefined),
  finish(state) {
    state.phase = 'over'
    return endByScore(state.seats, state.scores)
  },
  deadline(state) {
    if (state.phase === 'over') return undefined
    return { seat: -1, deadline: Math.min(state.nextTick, state.endsAt), action: { type: 'tick' } }
  },
}

export const SKETCH_COLORS = COLORS
