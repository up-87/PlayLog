import { newSeed, normalizeSeed, Random } from '@/games/random'
import { dealCode, judge, RULES as CODE_RULES } from '@/games/codebreaker/logic'
import { CLUES, conflicts, countSolutions, dealSudoku } from '@/games/sudoku/logic'
import { dealWord, score, strictViolation } from '@/games/words/logic'
import { wordsOf } from '@/games/words/wordLists'
import { Course, hits } from '@/games/runner/logic'

describe('seeds', () => {
  it('deals the same numbers from the same seed and salt, others from another', () => {
    const draw = (seed: string, salt: string) => { const random = new Random(seed, salt); return Array.from({ length: 5 }, () => random.int(1000)) }
    expect(draw('K7F3Q2', 'a')).toEqual(draw('K7F3Q2', 'a'))
    expect(draw('K7F3Q2', 'a')).not.toEqual(draw('K7F3Q2', 'b'))
    expect(draw('K7F3Q2', 'a')).not.toEqual(draw('K7F3Q3', 'a'))
  })

  it('makes codes that read back as themselves, and refuses what is none', () => {
    const seed = newSeed()
    expect(seed).toMatch(/^[A-Z2-9]{6}$/)
    expect(normalizeSeed(` ${seed.toLowerCase().slice(0, 3)}-${seed.slice(3)} `)).toBe(seed)
    expect(normalizeSeed('AB')).toBeUndefined()
    expect(normalizeSeed('HELLO0')).toBeUndefined()
  })
})

describe('Code Breaker', () => {
  it('deals a code by the level’s rules, the same for the same seed', () => {
    const code = dealCode('K7F3Q2', 'easy')
    expect(code).toEqual(dealCode('K7F3Q2', 'easy'))
    expect(code).toHaveLength(CODE_RULES.easy.pegs)
    expect(new Set(code).size).toBe(code.length)
    expect(dealCode('K7F3Q2', 'hard')).toHaveLength(5)
  })

  it('counts colours in place and elsewhere, each peg once', () => {
    expect(judge([0, 1, 2, 3], [0, 1, 2, 3])).toEqual({ exact: 4, near: 0 })
    expect(judge([1, 0, 3, 2], [0, 1, 2, 3])).toEqual({ exact: 0, near: 4 })
    expect(judge([0, 0, 1, 1], [0, 1, 0, 2])).toEqual({ exact: 1, near: 2 })
    expect(judge([5, 5, 5, 5], [5, 1, 2, 3])).toEqual({ exact: 1, near: 0 })
  })
})

describe('Sudoku', () => {
  it('deals a puzzle with one solution, its clues from that solution, the same for the same seed', () => {
    const { puzzle, solution } = dealSudoku('K7F3Q2', 'hard')
    expect(dealSudoku('K7F3Q2', 'hard').puzzle).toEqual(puzzle)
    expect(conflicts(solution).size).toBe(0)
    expect(solution.every(value => value >= 1 && value <= 9)).toBe(true)
    puzzle.forEach((value, cell) => { if (value) expect(value).toBe(solution[cell]) })
    expect(countSolutions(puzzle)).toBe(1)
    expect(puzzle.filter(Boolean).length).toBeGreaterThanOrEqual(CLUES.hard)
    expect(dealSudoku('K7F3Q2', 'easy').puzzle.filter(Boolean).length).toBe(CLUES.easy)
  })
})

describe('Word Guess', () => {
  it('deals a listed word of the language, the same for the same seed', () => {
    const word = dealWord('K7F3Q2', 'medium', 'de')
    expect(wordsOf('de')).toContain(word)
    expect(dealWord('K7F3Q2', 'medium', 'de')).toBe(word)
    expect(wordsOf('fr')).toEqual(wordsOf('en'))
  })

  it('marks a doubled letter only as often as the word has it', () => {
    expect(score('APPLE', 'PAPER')).toEqual(['present', 'present', 'correct', 'absent', 'present'])
    expect(score('LLAMA', 'HELLO')).toEqual(['present', 'present', 'absent', 'absent', 'absent'])
  })

  it('holds a strict guess to what was found', () => {
    const earlier = [{ guess: 'CRANE', states: score('CRANE', 'CHART') }]
    expect(strictViolation('CLAMP', earlier)).toEqual({ kind: 'missing', letter: 'R' })
    expect(strictViolation('BRAVO', earlier)).toEqual({ kind: 'place', letter: 'C', position: 1 })
    expect(strictViolation('CHART', earlier)).toBeUndefined()
  })
})

describe('Runner', () => {
  it('lays the same course for the same seed, however far it is asked for at a time', () => {
    const once = new Course('K7F3Q2', 'hard').until(20_000)
    const stepwise = new Course('K7F3Q2', 'hard')
    for (let distance = 0; distance <= 20_000; distance += 137) stepwise.until(distance)
    expect(stepwise.until(20_000)).toEqual(once)
    expect(once.some(obstacle => obstacle.kind === 'drone')).toBe(true)
    expect(new Course('K7F3Q2', 'easy').until(20_000).every(obstacle => obstacle.kind === 'block')).toBe(true)
  })

  it('hits a block on the ground and clears it in the air; ducks under a high drone', () => {
    const block = { at: 70, width: 20, height: 30, lift: 0, kind: 'block' as const }
    expect(hits(block, 0, 0, false)).toBe(true)
    expect(hits(block, 0, 40, false)).toBe(false)
    const drone = { at: 70, width: 34, height: 18, lift: 30, kind: 'drone' as const }
    expect(hits(drone, 0, 0, false)).toBe(true)
    expect(hits(drone, 0, 0, true)).toBe(false)
  })
})
