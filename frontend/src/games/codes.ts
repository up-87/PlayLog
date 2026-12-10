import { ALPHABET } from './random'

/**
 * Codes of boards laid in an editor: X and 15 characters of the seed alphabet, 16 in all, as long
 * as a seed may be. A board is written as a row of choices, each among a known number of options
 * (a mixed-radix number), so that a game reads it back choice by choice.
 */
const DIGITS = 15
const LIMIT = 31n ** BigInt(DIGITS)

export class CodeWriter {
  private choices: [number, number][] = []

  write(choice: number, options: number) {
    if (choice < 0 || choice >= options) throw new Error(`choice ${choice} of ${options}`)
    this.choices.push([choice, options])
  }

  code(): string {
    let value = 0n
    for (let index = this.choices.length - 1; index >= 0; index--) {
      const [choice, options] = this.choices[index]!
      value = value * BigInt(options) + BigInt(choice)
    }
    if (value >= LIMIT) throw new Error('Too much for a code.')
    let code = ''
    for (let digit = 0; digit < DIGITS; digit++) {
      code = ALPHABET[Number(value % 31n)]! + code
      value /= 31n
    }
    return `X${code}`
  }
}

export class CodeReader {
  private value: bigint

  /** Undefined when [code] is no board's code. */
  static of(code: string): CodeReader | undefined {
    if (code.length !== DIGITS + 1 || code[0] !== 'X') return undefined
    let value = 0n
    for (const char of code.slice(1)) {
      const digit = ALPHABET.indexOf(char)
      if (digit < 0) return undefined
      value = value * 31n + BigInt(digit)
    }
    return new CodeReader(value)
  }

  private constructor(value: bigint) {
    this.value = value
  }

  read(options: number): number {
    const choice = Number(this.value % BigInt(options))
    this.value /= BigInt(options)
    return choice
  }

  /** Whether the whole code was read: anything left over means it was made otherwise. */
  get done(): boolean {
    return this.value === 0n
  }
}
