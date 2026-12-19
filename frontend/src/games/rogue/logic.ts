import { Random } from '../random'
import type { Level } from '../registry'
import { RANKS, SUITS, type Card, type PokerHand, type Suit } from '../cards/engine/card-engine'

/**
 * Poker Rogue: a run of floors, each with three rounds to clear (a small target, a big one and a
 * boss with a rule of its own). In a round the player has a few hands and discards: each hand of up
 * to five cards scores its points times its mult, and the round is cleared once the points reach
 * the target. Between rounds the money won buys mods, which change how hands score, and upgrades
 * for poker hands. Everything random comes from the seed, so a shared seed deals the same run.
 */

export type RogueRules = { floors: number; scale: number; hands: number; discards: number; money: number }

export const RULES: Record<Level, RogueRules> = {
  easy: { floors: 6, scale: 0.66, hands: 5, discards: 4, money: 6 },
  medium: { floors: 8, scale: 1, hands: 4, discards: 3, money: 4 },
  hard: { floors: 8, scale: 1.4, hands: 4, discards: 2, money: 4 },
}

export const HAND_SIZE = 8
export const MAX_PLAY = 5
export const MOD_SLOTS = 5
export const REROLL_COST = 5
export const UPGRADE_COST = 3

/** The three rounds of a floor. */
export type Stage = 0 | 1 | 2
export const STAGE_REWARD: Record<Stage, number> = { 0: 3, 1: 4, 2: 5 }
const STAGE_FACTOR: Record<Stage, number> = { 0: 1, 1: 1.5, 2: 2 }
const FLOOR_BASE = [300, 800, 2000, 5000, 11000, 20000, 35000, 50000]

/** The points a round asks for: grows from floor to floor, the big round half again, the boss twice. */
export function target(floor: number, stage: Stage, rules: RogueRules): number {
  const base = FLOOR_BASE[Math.min(floor, FLOOR_BASE.length) - 1]! * (floor > FLOOR_BASE.length ? 1.6 ** (floor - FLOOR_BASE.length) : 1)
  const raw = base * STAGE_FACTOR[stage] * rules.scale
  const step = raw >= 1000 ? 50 : 10
  return Math.max(step, Math.round(raw / step) * step)
}

// ---- Poker hands ----

/** Each poker hand's points and mult at level 1, and what each level more adds. */
export const HAND_VALUES: Record<PokerHand, { points: number; mult: number; addPoints: number; addMult: number }> = {
  high: { points: 5, mult: 1, addPoints: 10, addMult: 1 },
  pair: { points: 10, mult: 2, addPoints: 15, addMult: 1 },
  twoPair: { points: 20, mult: 2, addPoints: 20, addMult: 1 },
  trips: { points: 30, mult: 3, addPoints: 20, addMult: 2 },
  straight: { points: 30, mult: 4, addPoints: 30, addMult: 3 },
  flush: { points: 35, mult: 4, addPoints: 15, addMult: 2 },
  fullHouse: { points: 40, mult: 4, addPoints: 25, addMult: 2 },
  quads: { points: 60, mult: 7, addPoints: 30, addMult: 3 },
  straightFlush: { points: 100, mult: 8, addPoints: 40, addMult: 4 },
}

export type HandLevels = Record<PokerHand, number>
export const firstLevels = (): HandLevels =>
  Object.fromEntries(Object.keys(HAND_VALUES).map((hand) => [hand, 1])) as HandLevels

export function handValue(hand: PokerHand, level: number): { points: number; mult: number } {
  const value = HAND_VALUES[hand]
  return { points: value.points + (level - 1) * value.addPoints, mult: value.mult + (level - 1) * value.addMult }
}

/** What a card adds when it scores: its number, 10 for a face, 11 for an ace. */
export const cardPoints = (rank: number) => (rank === 14 ? 11 : Math.min(rank, 10))
const isFace = (rank: number) => rank >= 11 && rank <= 13

/**
 * The poker hand among 1 to 5 played cards, and the cards that make it (those that score). A
 * straight or a flush needs all five; an ace is high or low in a straight.
 */
export function evaluate(cards: readonly Card[]): { hand: PokerHand; scoring: Card[] } {
  const byRank = new Map<number, Card[]>()
  for (const card of cards) byRank.set(card.rank!, [...(byRank.get(card.rank!) ?? []), card])
  const groups = [...byRank.values()].sort((a, b) => b.length - a.length || b[0]!.rank! - a[0]!.rank!)
  const flush = cards.length === 5 && cards.every((card) => card.suit === cards[0]!.suit)
  const ranks = [...byRank.keys()].sort((a, b) => a - b)
  const straight = cards.length === 5 && ranks.length === 5 &&
    (ranks[4]! - ranks[0]! === 4 || ranks.join() === '2,3,4,5,14')
  if (straight && flush) return { hand: 'straightFlush', scoring: [...cards] }
  if (groups[0]!.length === 4) return { hand: 'quads', scoring: groups[0]! }
  if (groups[0]!.length === 3 && groups[1]?.length === 2) return { hand: 'fullHouse', scoring: [...cards] }
  if (flush) return { hand: 'flush', scoring: [...cards] }
  if (straight) return { hand: 'straight', scoring: [...cards] }
  if (groups[0]!.length === 3) return { hand: 'trips', scoring: groups[0]! }
  if (groups[0]!.length === 2 && groups[1]?.length === 2) return { hand: 'twoPair', scoring: [...groups[0]!, ...groups[1]!] }
  if (groups[0]!.length === 2) return { hand: 'pair', scoring: groups[0]! }
  return { hand: 'high', scoring: [groups[0]![0]!] }
}

const HAS_PAIR: readonly PokerHand[] = ['pair', 'twoPair', 'trips', 'fullHouse', 'quads']

// ---- Bosses ----

/** The rule of a floor's boss round. */
export const BOSSES = ['muteC', 'muteD', 'muteH', 'muteS', 'muteFace', 'noDiscards', 'halfBase', 'shortHand', 'fourCards'] as const
export type Boss = (typeof BOSSES)[number]
export const BOSS_ICONS: Record<Boss, string> = {
  muteC: '♣', muteD: '♦', muteH: '♥', muteS: '♠', muteFace: '👑', noDiscards: '🚫', halfBase: '½', shortHand: '✋', fourCards: '4',
}
const MUTED_SUIT: Partial<Record<Boss, Suit>> = { muteC: 'C', muteD: 'D', muteH: 'H', muteS: 'S' }

/** Whether [card] scores nothing under [boss]. */
export function muted(card: Card, boss: Boss | undefined): boolean {
  if (!boss) return false
  return MUTED_SUIT[boss] === card.suit || (boss === 'muteFace' && isFace(card.rank!))
}

/** The boss of [floor], the same for a seed and level on every device. */
export function bossOf(seed: string, level: Level, floor: number): Boss {
  return new Random(seed, `rogue|${level}|boss|${floor}`).pick(BOSSES)
}

// ---- Mods ----

export const MOD_KEYS = [
  'overclock', 'amplifier', 'twin', 'ladder', 'painter', 'royalty', 'evens', 'odds',
  'ruby', 'rose', 'clover', 'onyx', 'lean', 'saver', 'finalPush', 'wallet', 'aceRoot',
  'learner', 'stack', 'bank', 'extraHand', 'shredder', 'ram', 'kicker', 'mirror',
] as const
export type ModKey = (typeof MOD_KEYS)[number]

export const MODS: Record<ModKey, { cost: number; icon: string }> = {
  overclock: { cost: 3, icon: '⚡' },
  amplifier: { cost: 3, icon: '📶' },
  twin: { cost: 4, icon: '👯' },
  ladder: { cost: 5, icon: '🪜' },
  painter: { cost: 5, icon: '🎨' },
  royalty: { cost: 5, icon: '👑' },
  evens: { cost: 4, icon: '⚖️' },
  odds: { cost: 4, icon: '🎲' },
  ruby: { cost: 5, icon: '♦️' },
  rose: { cost: 5, icon: '♥️' },
  clover: { cost: 5, icon: '♣️' },
  onyx: { cost: 5, icon: '♠️' },
  lean: { cost: 6, icon: '🪶' },
  saver: { cost: 5, icon: '🗃️' },
  finalPush: { cost: 6, icon: '🏁' },
  wallet: { cost: 6, icon: '👛' },
  aceRoot: { cost: 7, icon: '🅰️' },
  learner: { cost: 6, icon: '🧠' },
  stack: { cost: 7, icon: '🧱' },
  bank: { cost: 5, icon: '🏦' },
  extraHand: { cost: 6, icon: '🖐️' },
  shredder: { cost: 4, icon: '🗑️' },
  ram: { cost: 6, icon: '💾' },
  kicker: { cost: 5, icon: '🦶' },
  mirror: { cost: 6, icon: '🪞' },
}

/** A mod owned: [grown] is what a mod that grows has gathered so far. */
export type Mod = { id: number; key: ModKey; grown: number }

export const sellPrice = (key: ModKey) => Math.max(1, Math.floor(MODS[key].cost / 2))

/** A step of the scoring, shown one after another: a card or a mod that adds points, mult, or multiplies the mult. */
export type Step = {
  source: 'card' | 'mod'
  /** The card's id, or the mod's. */
  id: number
  points?: number
  mult?: number
  times?: number
  /** A card the boss mutes: it scores nothing. */
  muted?: boolean
}

export type Scored = {
  hand: PokerHand
  /** The ids of the cards that score. */
  scoring: number[]
  base: { points: number; mult: number }
  steps: Step[]
  points: number
  mult: number
  total: number
}

/** What scoring needs besides the cards: what is left of the round after this hand, and the money. */
export type ScoreContext = {
  mods: readonly Mod[]
  levels: HandLevels
  boss?: Boss
  /** Hands left after this one. */
  handsLeft: number
  discardsLeft: number
  money: number
}

const SUIT_MOD: Partial<Record<ModKey, Suit>> = { ruby: 'D', rose: 'H', clover: 'C', onyx: 'S' }

/** The steps a scoring card brings: its points, then the mods that act on each card. */
function cardSteps(card: Card, mods: readonly Mod[]): Step[] {
  const rank = card.rank!
  const steps: Step[] = [{ source: 'card', id: card.id, points: cardPoints(rank) }]
  for (const mod of mods) {
    const suit = SUIT_MOD[mod.key]
    if (suit && card.suit === suit) steps.push({ source: 'mod', id: mod.id, mult: 3 })
    else if (mod.key === 'royalty' && isFace(rank)) steps.push({ source: 'mod', id: mod.id, mult: 3 })
    else if (mod.key === 'evens' && rank <= 10 && rank % 2 === 0) steps.push({ source: 'mod', id: mod.id, mult: 4 })
    else if (mod.key === 'odds' && (rank === 14 || (rank <= 9 && rank % 2 === 1))) steps.push({ source: 'mod', id: mod.id, points: 30 })
    else if (mod.key === 'aceRoot' && rank === 14) steps.push({ source: 'mod', id: mod.id, times: 1.5 })
  }
  return steps
}

/** How [played] scores: the hand's base, each scoring card in the order played, then the mods from left to right. */
export function score(played: readonly Card[], context: ScoreContext): Scored {
  const { mods, boss } = context
  const { hand, scoring: made } = evaluate(played)
  const kicker = mods.some((mod) => mod.key === 'kicker')
  const scoring = kicker ? [...played] : played.filter((card) => made.includes(card))
  const value = handValue(hand, context.levels[hand])
  const base = boss === 'halfBase' ? { points: Math.ceil(value.points / 2), mult: Math.max(1, Math.ceil(value.mult / 2)) } : value
  const steps: Step[] = []
  const mirror = mods.some((mod) => mod.key === 'mirror')
  scoring.forEach((card, index) => {
    if (muted(card, boss)) {
      steps.push({ source: 'card', id: card.id, muted: true })
      return
    }
    const once = cardSteps(card, mods)
    steps.push(...once)
    if (mirror && index === 0) {
      const mirrorMod = mods.find((mod) => mod.key === 'mirror')!
      steps.push({ source: 'mod', id: mirrorMod.id }, ...once)
    }
  })
  for (const mod of mods) {
    const step = (change: Omit<Step, 'source' | 'id'>) => steps.push({ source: 'mod', id: mod.id, ...change })
    switch (mod.key) {
      case 'overclock': step({ mult: 4 }); break
      case 'amplifier': step({ points: 50 }); break
      case 'twin': if (HAS_PAIR.includes(hand)) step({ mult: 8 }); break
      case 'ladder': if (hand === 'straight' || hand === 'straightFlush') step({ mult: 12 }); break
      case 'painter': if (hand === 'flush' || hand === 'straightFlush') step({ mult: 10 }); break
      case 'lean': if (played.length <= 3) step({ times: 3 }); break
      case 'saver': if (context.discardsLeft > 0) step({ mult: 4 * context.discardsLeft }); break
      case 'finalPush': if (context.handsLeft === 0) step({ times: 2 }); break
      case 'wallet': if (context.money >= 3) step({ mult: Math.floor(context.money / 3) }); break
      case 'learner': if (mod.grown > 0) step({ mult: mod.grown }); break
      case 'stack': if (mods.length > 1) step({ times: 1 + 0.25 * (mods.length - 1) }); break
      default: break
    }
  }
  let points = base.points
  let mult = base.mult
  for (const step of steps) {
    points += step.points ?? 0
    mult += step.mult ?? 0
    mult *= step.times ?? 1
  }
  mult = Math.round(mult * 100) / 100
  return { hand, scoring: scoring.map((card) => card.id), base, steps, points, mult, total: Math.floor(points * mult) }
}

/** The running points and mult after the first [count] steps, for the scoring shown step by step. */
export function runningAfter(scored: Scored, count: number): { points: number; mult: number } {
  let points = scored.base.points
  let mult = scored.base.mult
  for (const step of scored.steps.slice(0, count)) {
    points += step.points ?? 0
    mult += step.mult ?? 0
    mult *= step.times ?? 1
  }
  return { points, mult: Math.round(mult * 100) / 100 }
}

// ---- Rounds ----

export function fullDeck(): Card[] {
  let id = 0
  return SUITS.flatMap((suit) => RANKS.map((rank): Card => ({ id: id++, suit, rank, faceUp: true })))
}

/** The shuffled deck of a round, the same for a seed and level whatever was bought before. */
export function deckFor(seed: string, level: Level, floor: number, stage: Stage): Card[] {
  return new Random(seed, `rogue|${level}|deck|${floor}|${stage}`).shuffle(fullDeck())
}

const count = (mods: readonly Mod[], key: ModKey) => mods.filter((mod) => mod.key === key).length

/** The hands, discards and hand size a round starts with: the level's, changed by mods and the boss. */
export function roundLimits(rules: RogueRules, mods: readonly Mod[], boss: Boss | undefined) {
  return {
    hands: rules.hands + count(mods, 'extraHand'),
    discards: boss === 'noDiscards' ? 0 : rules.discards + count(mods, 'shredder'),
    handSize: HAND_SIZE + count(mods, 'ram') - (boss === 'shortHand' ? 1 : 0),
    maxPlay: boss === 'fourCards' ? 4 : MAX_PLAY,
  }
}

/** The money a cleared round brings: its reward, a dollar a hand left, interest on what is held, and the bank mods. */
export function payout(stage: Stage, handsLeft: number, money: number, mods: readonly Mod[]) {
  return {
    reward: STAGE_REWARD[stage],
    hands: handsLeft,
    interest: Math.min(5, Math.floor(money / 5)),
    bank: 3 * count(mods, 'bank'),
  }
}

// ---- Shop ----

export type Offer = { kind: 'mod'; key: ModKey; cost: number } | { kind: 'upgrade'; hand: PokerHand; cost: number }

/** The shop after a round: two mods not owned and an upgrade; each reroll deals anew from the seed. */
export function shopOffers(seed: string, level: Level, floor: number, stage: Stage, reroll: number, owned: readonly Mod[]): Offer[] {
  const random = new Random(seed, `rogue|${level}|shop|${floor}|${stage}|${reroll}`)
  const free = MOD_KEYS.filter((key) => !owned.some((mod) => mod.key === key))
  const mods = random.shuffle(free).slice(0, 2).map((key): Offer => ({ kind: 'mod', key, cost: MODS[key].cost }))
  const hand = random.pick(Object.keys(HAND_VALUES) as PokerHand[])
  return [...mods, { kind: 'upgrade', hand, cost: UPGRADE_COST }]
}

/** Cards sorted for the hand: by rank (high first) or by suit, then rank. */
export function sortCards(cards: readonly Card[], by: 'rank' | 'suit'): Card[] {
  return [...cards].sort((a, b) =>
    by === 'rank'
      ? b.rank! - a.rank! || SUITS.indexOf(a.suit!) - SUITS.indexOf(b.suit!)
      : SUITS.indexOf(a.suit!) - SUITS.indexOf(b.suit!) || b.rank! - a.rank!)
}
