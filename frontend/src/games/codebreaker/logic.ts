import { Random } from '../random'
import type { Level } from '../registry'

/** How a level deals the code: its length, the colours to choose from, whether one may repeat, and the tries. */
export type CodeRules = { pegs: number; colors: number; repeats: boolean; tries: number }

export const RULES: Record<Level, CodeRules> = {
  easy: { pegs: 4, colors: 6, repeats: false, tries: 12 },
  medium: { pegs: 4, colors: 6, repeats: true, tries: 10 },
  hard: { pegs: 5, colors: 8, repeats: true, tries: 10 },
}

/** The hidden code: colour indexes, one a peg. */
export function dealCode(seed: string, level: Level): number[] {
  const rules = RULES[level]
  const random = new Random(seed, `codebreaker|${level}`)
  if (!rules.repeats) return random.shuffle([...Array(rules.colors).keys()]).slice(0, rules.pegs)
  return Array.from({ length: rules.pegs }, () => random.int(rules.colors))
}

/** How close [guess] is: pegs of the right colour in the right place, and of a right colour in the wrong place. */
export function judge(guess: readonly number[], code: readonly number[]): { exact: number; near: number } {
  let exact = 0
  const guessLeft = new Map<number, number>()
  const codeLeft = new Map<number, number>()
  guess.forEach((color, index) => {
    if (color === code[index]) {
      exact++
    } else {
      guessLeft.set(color, (guessLeft.get(color) ?? 0) + 1)
      codeLeft.set(code[index]!, (codeLeft.get(code[index]!) ?? 0) + 1)
    }
  })
  let near = 0
  for (const [color, count] of guessLeft) near += Math.min(count, codeLeft.get(color) ?? 0)
  return { exact, near }
}
