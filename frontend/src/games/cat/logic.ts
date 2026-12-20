import { Random } from '../random'
import type { Level } from '../registry'
import { WORDS } from '../words/wordLists'
import { CAT_WORDS, MORE_WORDS } from './words'

/**
 * Cat on the Keyboard: the player is a cat on a laptop's keyboard while its owner is out. A leap to
 * a key presses it; the space bar sends the word typed into the owner's document, scoring if it is
 * a real word (twice if it is one a cat cares about). Leaps take longer the further they go, and
 * from medium on a big back paw now and then presses a key beside the one aimed at. A laser dot on a
 * key gives a few seconds more when the cat lands on it. When the owner is back, the game is over.
 */
export type Rules = {
  /** Milliseconds a leap takes, and how many more each key of the way adds. */
  hop: number
  perKey: number
  /** How likely a landing also presses a key beside it. */
  clumsy: number
  /** Seconds until the owner is back. */
  seconds: number
}

export const RULES: Record<Level, Rules> = {
  easy: { hop: 90, perKey: 22, clumsy: 0, seconds: 75 },
  medium: { hop: 110, perKey: 32, clumsy: 0.12, seconds: 60 },
  hard: { hop: 130, perKey: 42, clumsy: 0.22, seconds: 60 },
}

export const SPACE = ' '
export const BACK = '⌫'
/** Seconds a laser dot gives, how long one stays, and seconds between them. */
export const LASER_BONUS = 4
export const LASER_STAYS = 3.5
export const LASER_EVERY = [6, 10] as const

export type Key = { label: string; x: number; y: number; width: number }

const ROWS: Record<string, readonly string[]> = { en: ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'], de: ['QWERTZUIOP', 'ASDFGHJKL', 'YXCVBNM'] }
const INDENT = [0, 0.25, 0.75]

/** The keys of [language]'s keyboard, in key widths from its top left: three rows of letters, ⌫ after the last, the space bar below. */
export function keyboard(language: string): Key[] {
  const rows = ROWS[language] ?? ROWS.en!
  const keys: Key[] = []
  rows.forEach((row, y) => [...row].forEach((label, x) => keys.push({ label, x: INDENT[y]! + x, y, width: 1 })))
  keys.push({ label: BACK, x: INDENT[2]! + 7, y: 2, width: 1.75 })
  keys.push({ label: SPACE, x: 2.25, y: 3, width: 5 })
  return keys
}

const middle = (key: Key) => ({ x: key.x + key.width / 2, y: key.y + 0.5 })

/** How far apart two keys are, in key widths; the space bar is reached at its nearest point. */
export function distance(from: Key, to: Key): number {
  const a = middle(from)
  const b = middle(to)
  const half = (key: Key) => (key.width - 1) / 2
  const dx = Math.max(0, Math.abs(a.x - b.x) - half(from) - half(to))
  return Math.hypot(dx, a.y - b.y)
}

export const leapMs = (from: Key, to: Key, rules: Rules) => Math.round(rules.hop + rules.perKey * distance(from, to))

/** The letter keys right beside [key], where a back paw can land. */
export function besides(keys: readonly Key[], key: Key): Key[] {
  return keys.filter(other => other !== key && other.label.length === 1 && other.label !== SPACE && distance(key, other) < 1.3)
}

/** The key a landing on [key] also presses, if the back paw slips: a letter beside it. */
export function slip(keys: readonly Key[], key: Key, rules: Rules, random: Random): Key | undefined {
  if (key.label === SPACE || key.label === BACK) return undefined
  if (random.next() >= rules.clumsy) return undefined
  const near = besides(keys, key)
  return near.length ? random.pick(near) : undefined
}

const dictionaries = new Map<string, Set<string>>()

/** The words of [language] that count, English for a language without its own. */
export function dictionary(language: string): Set<string> {
  const known = MORE_WORDS[language] ? language : 'en'
  let words = dictionaries.get(known)
  if (!words) {
    words = new Set([...(WORDS[known] ?? []), ...MORE_WORDS[known]!, ...CAT_WORDS[known]!].filter(word => /^[A-Z]{3,}$/.test(word)))
    dictionaries.set(known, words)
  }
  return words
}

export const isCatWord = (word: string, language: string) => (CAT_WORDS[language] ?? CAT_WORDS.en!).includes(word)

/** What [word] scores when sent: nothing if it is no word, more the longer it is, twice for a cat's word. */
export function scoreOf(word: string, language: string): number {
  if (word.length < 3 || !dictionary(language).has(word)) return 0
  const base = [0, 0, 0, 10, 20, 35, 55, 80][word.length] ?? 110
  return isCatWord(word, language) ? base * 2 : base
}

export type Laser = { key: string; from: number; until: number }

/** Where and when laser dots show in a game of [seconds], in milliseconds from its start. */
export function lasers(keys: readonly Key[], seconds: number, random: Random): Laser[] {
  const letters = keys.filter(key => key.label.length === 1 && key.label !== SPACE)
  const dots: Laser[] = []
  let at = random.between(LASER_EVERY[0], LASER_EVERY[1]) * 1000
  // Dots come while the owner is out, even with the seconds they give: up to twice the game's length.
  while (at < seconds * 2000) {
    dots.push({ key: random.pick(letters).label, from: at, until: at + LASER_STAYS * 1000 })
    at += LASER_STAYS * 1000 + random.between(LASER_EVERY[0], LASER_EVERY[1]) * 1000
  }
  return dots
}
