import { Random } from '../random'
import type { Level } from '../registry'
import { wordsOf } from './wordLists'

export type LetterState = 'correct' | 'present' | 'absent'

/** The tries a level gives, and whether a guess must keep to what the earlier ones revealed. */
export const RULES: Record<Level, { tries: number; strict: boolean }> = {
  easy: { tries: 7, strict: false },
  medium: { tries: 6, strict: false },
  hard: { tries: 6, strict: true },
}

/** The word to guess for [seed] and [level] in [language]. */
export function dealWord(seed: string, level: Level, language: string): string {
  return new Random(seed, `words|${level}|${language}`).pick(wordsOf(language))
}

/**
 * Each letter of [guess] against [answer]: in its place, elsewhere in the word, or not in it. A
 * letter guessed more often than the word has it is marked only as often as it is there.
 */
export function score(guess: string, answer: string): LetterState[] {
  const states: LetterState[] = Array(guess.length).fill('absent')
  const left = new Map<string, number>()
  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) states[i] = 'correct'
    else left.set(answer[i]!, (left.get(answer[i]!) ?? 0) + 1)
  }
  for (let i = 0; i < guess.length; i++) {
    const count = left.get(guess[i]!) ?? 0
    if (states[i] !== 'correct' && count > 0) {
      states[i] = 'present'
      left.set(guess[i]!, count - 1)
    }
  }
  return states
}

/** What a strict guess breaks of the earlier ones: a letter not kept in its place, or one found but left out. */
export function strictViolation(guess: string, earlier: { guess: string; states: LetterState[] }[]):
  { kind: 'place'; letter: string; position: number } | { kind: 'missing'; letter: string } | undefined {
  for (const { guess: before, states } of earlier) {
    for (let i = 0; i < states.length; i++) {
      if (states[i] === 'correct' && guess[i] !== before[i]) return { kind: 'place', letter: before[i]!, position: i + 1 }
    }
    for (let i = 0; i < states.length; i++) {
      if (states[i] === 'present' && !guess.includes(before[i]!)) return { kind: 'missing', letter: before[i]! }
    }
  }
  return undefined
}

/** The best state each letter reached, for colouring the keyboard. */
export function letterStates(rows: { guess: string; states: LetterState[] }[]): Map<string, LetterState> {
  const rank: Record<LetterState, number> = { absent: 0, present: 1, correct: 2 }
  const best = new Map<string, LetterState>()
  for (const { guess, states } of rows) {
    states.forEach((state, i) => {
      const known = best.get(guess[i]!)
      if (!known || rank[state] > rank[known]) best.set(guess[i]!, state)
    })
  }
  return best
}
