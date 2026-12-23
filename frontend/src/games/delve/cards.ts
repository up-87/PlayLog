/**
 * Delve Deck's cards, foes and relics, as data: what each does is read from its numbers by the
 * rules in logic.ts. A card upgraded at a campfire adds its [plus] numbers (and may cost less).
 */
export type Effects = {
  /** Damage to the target (or to every foe with [all]), [hits] times. */
  damage?: number
  hits?: number
  all?: boolean
  block?: number
  draw?: number
  energy?: number
  weak?: number
  vulnerable?: number
  poison?: number
  strength?: number
  /** Thorns: damage back to each foe that hits you. */
  thorns?: number
  /** Block gained at the end of each of your turns from now on. */
  plating?: number
  heal?: number
  /** Hit points lost by playing it. */
  selfDamage?: number
  /** More damage against a foe below half its hit points. */
  execute?: number
  /** Multiplies the target's poison. */
  poisonTimes?: number
  /** Doubles your block. */
  doubleBlock?: boolean
}

export type CardType = 'attack' | 'skill' | 'power'
export type Rarity = 'starter' | 'common' | 'uncommon' | 'rare'
export type CardDef = {
  cost: number
  type: CardType
  rarity: Rarity
  /** Whether it is played at one foe (chosen) rather than at all or none. */
  targeted: boolean
  /** Leaves the fight once played. */
  exhaust?: boolean
  icon: string
} & Effects & { plus: Effects & { cost?: number; exhaust?: boolean } }

export const CARDS = {
  strike: { cost: 1, type: 'attack', rarity: 'starter', targeted: true, icon: '🗡️', damage: 6, plus: { damage: 3 } },
  defend: { cost: 1, type: 'skill', rarity: 'starter', targeted: false, icon: '🛡️', block: 5, plus: { block: 3 } },
  bash: { cost: 2, type: 'attack', rarity: 'starter', targeted: true, icon: '🔨', damage: 8, vulnerable: 2, plus: { damage: 2, vulnerable: 1 } },
  cleave: { cost: 1, type: 'attack', rarity: 'common', targeted: false, icon: '🪓', damage: 8, all: true, plus: { damage: 3 } },
  twin: { cost: 1, type: 'attack', rarity: 'common', targeted: true, icon: '⚔️', damage: 5, hits: 2, plus: { damage: 2 } },
  heavy: { cost: 2, type: 'attack', rarity: 'common', targeted: true, icon: '🏏', damage: 14, plus: { damage: 5 } },
  jab: { cost: 0, type: 'attack', rarity: 'common', targeted: true, icon: '👊', damage: 4, draw: 1, plus: { damage: 2 } },
  brace: { cost: 1, type: 'skill', rarity: 'common', targeted: false, icon: '🧱', block: 8, draw: 1, plus: { block: 3 } },
  parry: { cost: 1, type: 'skill', rarity: 'common', targeted: true, icon: '🤺', block: 5, weak: 1, plus: { block: 2, weak: 1 } },
  venom: { cost: 1, type: 'skill', rarity: 'common', targeted: true, icon: '🐍', poison: 5, plus: { poison: 3 } },
  scout: { cost: 1, type: 'skill', rarity: 'common', targeted: false, icon: '🔭', draw: 3, plus: { draw: 1 } },
  drain: { cost: 2, type: 'attack', rarity: 'common', targeted: true, icon: '🩸', damage: 8, heal: 3, plus: { damage: 3, heal: 2 } },
  expose: { cost: 1, type: 'skill', rarity: 'common', targeted: true, icon: '🎯', vulnerable: 3, draw: 1, plus: { vulnerable: 1, cost: 0 } },
  flurry: { cost: 1, type: 'attack', rarity: 'uncommon', targeted: true, icon: '🌪️', damage: 2, hits: 4, plus: { hits: 2 } },
  cloud: { cost: 2, type: 'skill', rarity: 'uncommon', targeted: false, icon: '☁️', poison: 4, all: true, plus: { poison: 2 } },
  catalyst: { cost: 1, type: 'skill', rarity: 'uncommon', targeted: true, icon: '⚗️', poisonTimes: 2, exhaust: true, plus: { poisonTimes: 1 } },
  rage: { cost: 1, type: 'power', rarity: 'uncommon', targeted: false, icon: '💢', strength: 2, plus: { strength: 1 } },
  surge: { cost: 0, type: 'skill', rarity: 'uncommon', targeted: false, icon: '⚡', energy: 2, exhaust: true, plus: { energy: 1 } },
  thorns: { cost: 1, type: 'power', rarity: 'uncommon', targeted: false, icon: '🌵', thorns: 3, plus: { thorns: 2 } },
  execute: { cost: 2, type: 'attack', rarity: 'uncommon', targeted: true, icon: '🪦', damage: 10, execute: 10, plus: { damage: 3, execute: 4 } },
  taunt: { cost: 0, type: 'skill', rarity: 'uncommon', targeted: true, icon: '😝', weak: 2, exhaust: true, plus: { weak: 1, exhaust: false } },
  bloodlet: { cost: 0, type: 'skill', rarity: 'uncommon', targeted: false, icon: '💉', selfDamage: 3, energy: 2, plus: { energy: 1 } },
  plating: { cost: 2, type: 'power', rarity: 'rare', targeted: false, icon: '🦾', plating: 4, plus: { plating: 2 } },
  fortify: { cost: 1, type: 'skill', rarity: 'rare', targeted: false, icon: '🏰', doubleBlock: true, plus: { cost: 0 } },
  inferno: { cost: 3, type: 'attack', rarity: 'rare', targeted: false, icon: '🔥', damage: 6, hits: 2, all: true, plus: { damage: 2 } },
  wall: { cost: 2, type: 'skill', rarity: 'rare', targeted: false, icon: '🗿', block: 16, plus: { block: 6 } },
  frenzy: { cost: 2, type: 'attack', rarity: 'rare', targeted: true, icon: '😤', damage: 7, hits: 3, plus: { damage: 2 } },
} as const satisfies Record<string, CardDef>
export type CardId = keyof typeof CARDS
export const CARD_IDS = Object.keys(CARDS) as CardId[]
export const STARTER: readonly CardId[] = ['strike', 'strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'defend', 'bash']

/** One card in a deck: which, and whether it was upgraded. */
export type Card = { id: CardId; up: boolean }

/** A card's numbers, upgraded or not. */
export function stats(card: Card): Effects & { cost: number; exhaust: boolean } {
  const def = CARDS[card.id] as CardDef
  const base: Effects & { cost: number; exhaust: boolean } = { ...def, exhaust: def.exhaust ?? false }
  if (!card.up) return base
  const plus = def.plus as Effects & { cost?: number; exhaust?: boolean }
  const merged = { ...base } as Record<string, unknown>
  for (const [key, value] of Object.entries(plus)) {
    if (typeof value === 'number' && key !== 'cost') merged[key] = ((base as unknown as Record<string, number | undefined>)[key] ?? 0) + value
    else merged[key] = value
  }
  return merged as Effects & { cost: number; exhaust: boolean }
}

/** What a foe means to do next, shown over its head. */
export type Intent = { damage?: number; hits?: number; block?: number; strength?: number; weak?: number; vulnerable?: number; poison?: number }

export type FoeDef = { icon: string; hp: [number, number]; moves: readonly Intent[]; /** Moves in turn (else at random, never the same twice). */ cycle?: boolean; boss?: boolean; elite?: boolean }

export const FOES = {
  slime: { icon: '🟢', hp: [14, 18], moves: [{ damage: 5 }, { damage: 3, block: 4 }, { damage: 7 }] },
  rat: { icon: '🐀', hp: [10, 13], moves: [{ damage: 3, hits: 2 }, { weak: 1, damage: 2 }] },
  bandit: { icon: '🥷', hp: [20, 24], moves: [{ damage: 7 }, { block: 7, damage: 3 }, { damage: 9 }] },
  bat: { icon: '🦇', hp: [8, 10], moves: [{ damage: 4 }, { damage: 2, hits: 2 }] },
  cultist: { icon: '🧙', hp: [22, 26], moves: [{ strength: 3 }, { damage: 6 }, { damage: 6 }], cycle: true },
  beetle: { icon: '🪲', hp: [24, 28], moves: [{ block: 10 }, { damage: 9 }, { damage: 5, vulnerable: 1 }] },
  knight: { icon: '🛡️', hp: [40, 46], moves: [{ damage: 11 }, { block: 12, damage: 5 }, { damage: 6, hits: 2 }] },
  wraith: { icon: '👻', hp: [30, 34], moves: [{ weak: 2, vulnerable: 2 }, { damage: 13 }, { damage: 8 }] },
  golem: { icon: '🗿', hp: [54, 60], moves: [{ block: 14 }, { damage: 17 }], cycle: true },
  spider: { icon: '🕷️', hp: [17, 20], moves: [{ poison: 3 }, { damage: 6 }, { damage: 4, poison: 2 }] },
  imp: { icon: '😈', hp: [18, 22], moves: [{ damage: 5, hits: 2 }, { strength: 2, block: 6 }] },
  ogre: { icon: '👹', hp: [72, 78], moves: [{ damage: 18 }, { strength: 3, block: 10 }, { damage: 9, hits: 2 }], elite: true },
  blade: { icon: '🗡️', hp: [30, 34], moves: [{ damage: 7, hits: 2 }, { vulnerable: 2, damage: 6 }], elite: true },
  witch: { icon: '🧹', hp: [56, 60], moves: [{ poison: 5 }, { damage: 12 }, { weak: 2, block: 12 }], elite: true },
  warden: { icon: '🪨', hp: [95, 95], moves: [{ block: 12, damage: 7 }, { damage: 16 }, { strength: 2, vulnerable: 1 }, { damage: 5, hits: 3 }], cycle: true, boss: true },
  king: { icon: '👑', hp: [140, 140], moves: [{ damage: 12, weak: 1 }, { block: 16, strength: 2 }, { damage: 6, hits: 3 }, { poison: 4, damage: 8 }, { damage: 20 }], cycle: true, boss: true },
} as const satisfies Record<string, FoeDef>
export type FoeId = keyof typeof FOES

/** The groups met in fights, by how deep. */
export const EARLY: readonly FoeId[][] = [['slime', 'slime'], ['rat', 'bat'], ['bandit'], ['bat', 'bat', 'bat'], ['cultist'], ['beetle'], ['rat', 'slime']]
export const LATE: readonly FoeId[][] = [['knight'], ['wraith', 'bat'], ['golem'], ['spider', 'spider'], ['imp', 'imp'], ['cultist', 'beetle'], ['knight', 'rat']]
export const ELITES: readonly FoeId[][] = [['ogre'], ['blade', 'blade'], ['witch']]

export const RELICS = {
  anchor: { icon: '⚓' },
  lantern: { icon: '🏮' },
  whetstone: { icon: '🪨' },
  herb: { icon: '🌿' },
  purse: { icon: '👛' },
  vial: { icon: '🧪' },
  heart: { icon: '❤️' },
  ring: { icon: '💍' },
  watch: { icon: '⌚' },
  pack: { icon: '🎒' },
} as const
export type RelicId = keyof typeof RELICS
export const RELIC_IDS = Object.keys(RELICS) as RelicId[]
