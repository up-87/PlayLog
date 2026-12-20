import { Random } from '../random'
import type { Level } from '../registry'
import { CHAIN_LETTERS, PATCH_WORDS, PLAIN_WORDS, SPAM_WORDS } from './words'

/**
 * Spam Siege: the player is the last mail server. Spam crawls in from the right, each carrying a
 * word; typing it shreds the spam. The first letter locks onto the nearest spam it starts; a wrong
 * letter breaks the combo. Spam that reaches the server costs integrity; with none left the server
 * is down. Each wave brings more, faster spam with longer words, and every fifth ends with a chain
 * letter, a whole sentence. Between waves the player types the name of one of two patches.
 */
export type Rules = {
  /** Integrity at the start, and at most. */
  integrity: number
  /** How far spam walks a second, in per cent of the way, and how much faster each wave. */
  speed: number
  faster: number
  /** Milliseconds between spam at the first wave, and at the least. */
  gap: number
  minGap: number
}

export const RULES: Record<Level, Rules> = {
  easy: { integrity: 5, speed: 5, faster: 0.5, gap: 2600, minGap: 1300 },
  medium: { integrity: 4, speed: 6.5, faster: 0.7, gap: 2200, minGap: 1000 },
  hard: { integrity: 3, speed: 8, faster: 0.9, gap: 1800, minGap: 750 },
}

/** Lanes the spam walks in. */
export const LANES = 4
/** Every how many waves a chain letter comes. */
export const CHAIN_EVERY = 5
/** How much slower spam is after coffee, and how many letters shorter after a filter. */
export const COFFEE = 0.7
export const FILTER = 2
export const MAX_COMBO_STEPS = 4
export const LOOKS = ['📧', '💌', '🎁', '🪙', '👑', '🔗', '⚠️', '📢'] as const
export const CHAIN_LOOK = '📜'

export type Patch = 'repair' | 'coffee' | 'filter' | 'purge'
export const PATCHES: readonly Patch[] = ['repair', 'coffee', 'filter', 'purge']

export type Spawn = { at: number; word: string; lane: number; speed: number; look: string; chain: boolean }

export type Spam = Omit<Spawn, 'at'> & { id: number; x: number; typed: number }

export type Siege = {
  wave: number
  integrity: number
  score: number
  /** Letters right in a row; every ten raise the multiplier, up to five. */
  combo: number
  spam: Spam[]
  /** The spam locked onto, typed into. */
  target?: number
  /** One wipe of every spam in sight, from the patch. */
  purges: number
  /** The patches in force for the coming wave. */
  coffee: boolean
  filter: boolean
}

export const newSiege = (rules: Rules): Siege => ({ wave: 0, integrity: rules.integrity, score: 0, combo: 0, spam: [], purges: 0, coffee: false, filter: false })

export const multiplier = (combo: number) => 1 + Math.min(MAX_COMBO_STEPS, Math.floor(combo / 10))

/** The words of [language] that suit a wave: plain and spam words up to [longest] letters. */
export function wordsUpTo(language: string, longest: number): string[] {
  const known = SPAM_WORDS[language] ? language : 'en'
  return [...SPAM_WORDS[known]!, ...PLAIN_WORDS[known]!].filter(word => word.length >= 3 && word.length <= longest)
}

/** The spam of wave [wave], from its start, dealt from the seed: more, faster and longer each wave. */
export function waveOf(wave: number, siege: Pick<Siege, 'coffee' | 'filter'>, rules: Rules, seed: string, level: Level, language: string): Spawn[] {
  const random = new Random(seed, `spam|${level}|${wave}`)
  const count = 5 + 2 * wave
  const longest = Math.max(4, Math.min(10, 3 + wave) - (siege.filter ? FILTER : 0))
  const known = SPAM_WORDS[language] ? language : 'en'
  const fits = (word: string) => word.length >= 3 && word.length <= longest
  // Spam's own words three times in four, plain ones between.
  const own = random.shuffle(SPAM_WORDS[known]!.filter(fits))
  const plain = random.shuffle(PLAIN_WORDS[known]!.filter(fits))
  const gap = Math.max(rules.minGap, rules.gap - (wave - 1) * 180)
  const speed = (rules.speed + rules.faster * (wave - 1)) * (siege.coffee ? COFFEE : 1)
  const spawns: Spawn[] = []
  let at = 600
  for (let i = 0; i < count; i++) {
    const pool = random.next() < 0.75 ? own : plain
    spawns.push({ at, word: pool[i % pool.length]!, lane: random.int(LANES), speed: speed * (0.85 + random.next() * 0.3), look: random.pick(LOOKS), chain: false })
    at += gap * (0.7 + random.next() * 0.6)
  }
  if (wave % CHAIN_EVERY === 0) {
    const letters = CHAIN_LETTERS[SPAM_WORDS[language] ? language : 'en']!
    spawns.push({ at: at + gap, word: letters[(wave / CHAIN_EVERY - 1) % letters.length]!, lane: 1, speed: speed * 0.45, look: CHAIN_LOOK, chain: true })
  }
  return spawns
}

/** Spam come in: words starting as one in sight does are swapped for another, so a first letter always says which. */
export function arrive(siege: Siege, spawn: Spawn, id: number, spare: readonly string[]): Siege {
  const taken = new Set(siege.spam.map(each => each.word[0]))
  const word = !taken.has(spawn.word[0]) ? spawn.word : spare.find(each => !taken.has(each[0]) && each.length <= Math.max(4, spawn.word.length)) ?? spawn.word
  return { ...siege, spam: [...siege.spam, { ...spawn, word, id, x: 100, typed: 0 }] }
}

/** [seconds] on: the spam walks; what reaches the server is gone and costs integrity. */
export function walk(siege: Siege, seconds: number): { siege: Siege; breaches: number } {
  const moved = siege.spam.map(each => ({ ...each, x: each.x - each.speed * seconds }))
  const breached = moved.filter(each => each.x <= 0)
  if (!breached.length) return { siege: { ...siege, spam: moved }, breaches: 0 }
  const target = breached.some(each => each.id === siege.target) ? undefined : siege.target
  // A chain letter breaking through hurts twice.
  const lost = breached.reduce((sum, each) => sum + (each.chain ? 2 : 1), 0)
  return { siege: { ...siege, spam: moved.filter(each => each.x > 0), target, integrity: Math.max(0, siege.integrity - lost), combo: 0 }, breaches: lost }
}

export type Keyed = { siege: Siege; result: 'hit' | 'miss' | 'shred'; spam?: Spam; points?: number }

/** A letter typed: onto the spam locked onto, or locking onto the nearest spam it starts. */
export function key(siege: Siege, letter: string): Keyed {
  letter = letter.toUpperCase()
  let target = siege.spam.find(each => each.id === siege.target)
  if (!target) {
    target = siege.spam.filter(each => each.word[0] === letter).sort((a, b) => a.x - b.x)[0]
    if (!target) return { siege: { ...siege, combo: 0 }, result: 'miss' }
  } else if (target.word[target.typed] !== letter) return { siege: { ...siege, combo: 0 }, result: 'miss', spam: target }
  const typed = target.typed + 1
  const combo = siege.combo + 1
  if (typed < target.word.length) {
    const spam = { ...target, typed }
    return { siege: { ...siege, combo, target: target.id, spam: siege.spam.map(each => (each.id === spam.id ? spam : each)) }, result: 'hit', spam }
  }
  const points = target.word.replace(/ /g, '').length * 10 * multiplier(combo) * (target.chain ? 2 : 1)
  return { siege: { ...siege, combo, target: undefined, score: siege.score + points, spam: siege.spam.filter(each => each.id !== target.id) }, result: 'shred', spam: { ...target, typed }, points }
}

/** Lets go of the spam locked onto: its letters typed count no more. */
export const release = (siege: Siege): Siege => ({ ...siege, target: undefined, spam: siege.spam.map(each => (each.id === siege.target ? { ...each, typed: 0 } : each)) })

/** The purge: every spam in sight gone, without points. */
export const purge = (siege: Siege): Siege => (siege.purges > 0 ? { ...siege, purges: siege.purges - 1, spam: [], target: undefined } : siege)

/** The two patches offered after wave [wave]; repair only where integrity is missing. */
export function offers(siege: Siege, rules: Rules, seed: string, level: Level): Patch[] {
  const random = new Random(seed, `spam|${level}|patches|${siege.wave}`)
  const open = PATCHES.filter(patch => patch !== 'repair' || siege.integrity < rules.integrity)
  return random.shuffle(open).slice(0, 2)
}

/** A patch taken: it holds for the coming wave (repair and purge for good). */
export function patch(siege: Siege, chosen: Patch, rules: Rules): Siege {
  const next = { ...siege, coffee: false, filter: false }
  if (chosen === 'repair') next.integrity = Math.min(rules.integrity, siege.integrity + 1)
  if (chosen === 'coffee') next.coffee = true
  if (chosen === 'filter') next.filter = true
  if (chosen === 'purge') next.purges = siege.purges + 1
  return next
}

export const patchWord = (chosen: Patch, language: string) => (PATCH_WORDS[language] ?? PATCH_WORDS.en!)[chosen]

/** Bonus for a wave held: more for each wave. */
export const waveBonus = (wave: number) => 50 * wave
