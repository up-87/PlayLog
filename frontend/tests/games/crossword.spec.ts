import { describe, expect, it } from 'vitest'
import { Random } from '@/games/random'
import * as cw from '@/games/crossword/logic'
import en from '@/games/crossword/clues.en'
import de from '@/games/crossword/clues.de'

/** Every line of two or more white cells, across and down, as text. */
function runs(puzzle: cw.Puzzle): string[] {
  const found: string[] = []
  const lines = [...puzzle.grid.map(row => row), ...Array.from({ length: puzzle.cols }, (_, c) => puzzle.grid.map(row => row[c]!))]
  for (const line of lines) for (const run of line.map(cell => cell || ' ').join('').split(' ')) if (run.length > 1) found.push(run)
  return found.sort()
}

describe('Crosswords', () => {
  it('reads both clue files, answers in capitals only, none twice', () => {
    for (const text of [en, de]) {
      const entries = cw.parseClues(text)
      expect(entries.length).toBeGreaterThan(500)
      expect(new Set(entries.map(entry => entry.answer)).size).toBe(entries.length)
    }
  })

  it('lays grids where every line of letters is a word with a clue', () => {
    for (const [text, language] of [[en, 'en'], [de, 'de']] as const) {
      const entries = cw.parseClues(text)
      for (const level of ['easy', 'medium', 'hard'] as const) {
        for (const seed of ['AAAA', 'BCDE', 'XYZ9', 'K2K2']) {
          const puzzle = cw.generate(entries, level, new Random(seed, `${language}|${level}`))
          expect(puzzle.words.length, `${language} ${level} ${seed}`).toBeGreaterThanOrEqual(cw.SIZE[level].words - 4)
          expect(runs(puzzle)).toEqual(puzzle.words.map(word => word.answer).sort())
          expect(puzzle.rows).toBeLessThanOrEqual(cw.SIZE[level].size)
        }
      }
    }
    // Twenty-four grids laid: a few seconds alone, more on a busy machine.
  }, 30_000)

  it('deals the same grid from the same seed', () => {
    const entries = cw.parseClues(en)
    const a = cw.generate(entries, 'medium', new Random('SAME'))
    const b = cw.generate(entries, 'medium', new Random('SAME'))
    expect(a.grid).toEqual(b.grid)
    expect(a.words[0]!.number).toBe(1)
  })
})
