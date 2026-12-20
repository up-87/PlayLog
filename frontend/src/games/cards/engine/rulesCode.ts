import { ALPHABET } from '../../random'
import type { OptionSpec, Options } from './types'

/**
 * A game's rules as a short code, to pass on or keep: one character per rule, in the order the game
 * lists them, each the place of the chosen value among its values, in the letters of the board codes
 * (no 0/O, 1/I/L). A rule a game gains later is missing from older codes and keeps its default; so
 * new rules go at the end of a game's list. Shown in groups of four: K7F3-Q2AB-….
 */

/** [options] of a game with [specs] as its code. */
export function encodeRules(specs: readonly OptionSpec[], options: Options): string {
  return specs
    .map(spec => {
      const index = spec.values.indexOf(options[spec.key] ?? spec.initial ?? spec.values[0]!)
      return ALPHABET[Math.max(0, index)]
    })
    .join('')
}

/** [input] read as rules of a game with [specs]: undefined when it is none. Spaces and dashes do not count. */
export function decodeRules(specs: readonly OptionSpec[], input: string): Options | undefined {
  const code = input.trim().toUpperCase().replace(/[\s-]/g, '')
  if (!code || code.length > specs.length) return undefined
  const options: Options = {}
  for (const [index, spec] of specs.entries()) {
    const char = code[index]
    if (char === undefined) {
      options[spec.key] = spec.initial ?? spec.values[0]!
      continue
    }
    const value = spec.values[ALPHABET.indexOf(char)]
    if (ALPHABET.indexOf(char) < 0 || value === undefined) return undefined
    options[spec.key] = value
  }
  return options
}

/** [code] in groups of four, to read out or type. */
export const groupedCode = (code: string) => code.match(/.{1,4}/g)?.join('-') ?? code
