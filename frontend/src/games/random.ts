/**
 * Seeded randomness: the same seed deals the same game on every device, so a game can be shared by
 * its seed. A seed is a short code of letters and digits that are hard to mix up when read out or
 * typed (no 0/O, 1/I/L), e.g. K7F3Q2.
 */

export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const SEED_LENGTH = 6

/** A new seed, from the browser's own randomness. */
export function newSeed(): string {
  const values = new Uint32Array(SEED_LENGTH)
  crypto.getRandomValues(values)
  return [...values].map(value => ALPHABET[value % ALPHABET.length]).join('')
}

/** [input] as a seed, in upper case without spaces or dashes; undefined when it is none. */
export function normalizeSeed(input: string): string | undefined {
  const seed = input.trim().toUpperCase().replace(/[\s-]/g, '')
  return seed.length >= 4 && seed.length <= 16 && [...seed].every(char => ALPHABET.includes(char)) ? seed : undefined
}

/** A 32-bit hash of [text] (cyrb53, folded), to start the generator from a seed and a game's name. */
function hash(text: string): number {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ char, 2654435761)
    h2 = Math.imul(h2 ^ char, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h1 ^ h2) >>> 0
}

/** A small, fast generator (mulberry32) with the helpers games need. */
export class Random {
  private state: number

  /** Starts from [seed]; [salt], e.g. the game and its level, makes each game's deal its own. */
  constructor(seed: string, salt = '') {
    this.state = hash(`${seed}|${salt}`)
  }

  /** A number in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  /** A whole number in [0, [below]). */
  int(below: number): number {
    return Math.floor(this.next() * below)
  }

  /** A whole number from [min] to [max], both included. */
  between(min: number, max: number): number {
    return min + this.int(max - min + 1)
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)]!
  }

  /** A shuffled copy of [items] (Fisher–Yates). */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items]
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(i + 1)
      ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
    }
    return copy
  }
}

/**
 * A random id like crypto.randomUUID(), which phones lack where the page comes over plain http
 * (a dev server on the network): getRandomValues works there too.
 */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
