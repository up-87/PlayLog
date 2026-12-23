import type { Chibi } from '../quest/chibi'
import type { Level } from '../registry'

/*
 * Vegas Heat's world: five casinos along the strip, each with its own house rules, its own
 * watchfulness and its own cage; the costumes on sale; and what each level asks.
 */

export type CasinoId = 'horseshoe' | 'rose' | 'oasis' | 'comet' | 'monarch'
export const CASINO_IDS: readonly CasinoId[] = ['horseshoe', 'rose', 'oasis', 'comet', 'monarch']

export type Casino = {
  id: CasinoId
  /** The blackjack table's options, as the card table's Black Jack takes them. */
  blackjack: { decks: number; soft17: 'S17' | 'H17'; payout: '3:2' | '6:5'; doubleAfterSplit: boolean; surrender: boolean; minBet: number; maxBet: number; cut: 50 | 65 | 75 | 85 }
  /** Hold'em: the blinds, the bots' level, and the house's cut of a pot won. */
  poker: { blinds: '5/10' | '10/20' | '25/50' | '50/100'; bots: 'easy' | 'medium' | 'hard'; rake: number }
  /** What its bandits give back, and what a coin is worth. */
  slots: { rtp: number; coin: number }
  /** How closely the pit watches play (heat taken per suspicious thing). */
  watch: number
  /** Cameras over the tables: some heat even with no one at the table looking. */
  cameras: boolean
  guards: number
  /** How much the cage pays out in one night. */
  cashLimit: number
  /** Above this, the cage wants an ID. */
  idAbove?: number
  /** How likely a big jackpot is declared a malfunction instead of paid. */
  stiff: number
  /** Shuffles up when a watched player raises the bet. */
  shufflesUp: boolean
  /** Colours: the carpet, its pattern, the walls, the neon sign. */
  colors: { carpet: string; pattern: string; wall: string; trim: string; neon: string; neon2: string }
}

export const CASINOS: Record<CasinoId, Casino> = {
  horseshoe: {
    id: 'horseshoe',
    blackjack: { decks: 1, soft17: 'H17', payout: '3:2', doubleAfterSplit: false, surrender: false, minBet: 5, maxBet: 250, cut: 65 },
    poker: { blinds: '5/10', bots: 'easy', rake: 0.05 },
    slots: { rtp: 0.9, coin: 1 },
    watch: 1.3, cameras: false, guards: 1, cashLimit: 4000, stiff: 0.2, shufflesUp: true,
    colors: { carpet: '#7a1f1f', pattern: '#a8402c', wall: '#4a2a1a', trim: '#c99a4a', neon: '#ff5a3c', neon2: '#ffd23f' },
  },
  rose: {
    id: 'rose',
    blackjack: { decks: 6, soft17: 'S17', payout: '3:2', doubleAfterSplit: true, surrender: true, minBet: 10, maxBet: 500, cut: 75 },
    poker: { blinds: '10/20', bots: 'medium', rake: 0.05 },
    slots: { rtp: 0.93, coin: 5 },
    watch: 1, cameras: false, guards: 2, cashLimit: 8000, stiff: 0.1, shufflesUp: true,
    colors: { carpet: '#1f5f5f', pattern: '#d86a9a', wall: '#3a2440', trim: '#f0a8c8', neon: '#ff6fae', neon2: '#5ff0e0' },
  },
  oasis: {
    id: 'oasis',
    blackjack: { decks: 8, soft17: 'H17', payout: '6:5', doubleAfterSplit: true, surrender: false, minBet: 10, maxBet: 1000, cut: 85 },
    poker: { blinds: '10/20', bots: 'easy', rake: 0.07 },
    slots: { rtp: 0.88, coin: 5 },
    watch: 0.5, cameras: false, guards: 2, cashLimit: 20000, stiff: 0.5, shufflesUp: false,
    colors: { carpet: '#1f3a7a', pattern: '#d8b04a', wall: '#2a2050', trim: '#ffd27a', neon: '#ffd23f', neon2: '#4fa8ff' },
  },
  comet: {
    id: 'comet',
    blackjack: { decks: 2, soft17: 'S17', payout: '3:2', doubleAfterSplit: true, surrender: false, minBet: 25, maxBet: 1000, cut: 65 },
    poker: { blinds: '25/50', bots: 'medium', rake: 0.05 },
    slots: { rtp: 0.95, coin: 10 },
    watch: 1.2, cameras: true, guards: 3, cashLimit: 12000, stiff: 0.15, shufflesUp: true,
    colors: { carpet: '#2a1450', pattern: '#3fd8ff', wall: '#160a30', trim: '#b06aff', neon: '#b06aff', neon2: '#3fd8ff' },
  },
  monarch: {
    id: 'monarch',
    blackjack: { decks: 6, soft17: 'S17', payout: '3:2', doubleAfterSplit: true, surrender: true, minBet: 100, maxBet: 5000, cut: 50 },
    poker: { blinds: '50/100', bots: 'hard', rake: 0.04 },
    slots: { rtp: 0.96, coin: 25 },
    watch: 1.5, cameras: true, guards: 4, cashLimit: 50000, idAbove: 10000, stiff: 0, shufflesUp: true,
    colors: { carpet: '#141414', pattern: '#b8902a', wall: '#0a0a0a', trim: '#e8c060', neon: '#ffe08a', neon2: '#ffffff' },
  },
}

// ---- Costumes ----

export type LookId = 'own' | 'tourist' | 'cowboy' | 'suit' | 'granny' | 'biker' | 'showbiz' | 'chef'
export const LOOK_IDS: readonly LookId[] = ['own', 'tourist', 'cowboy', 'suit', 'granny', 'biker', 'showbiz', 'chef']

export const LOOK_PRICE: Record<LookId, number> = { own: 0, tourist: 120, cowboy: 220, suit: 350, granny: 180, biker: 200, showbiz: 450, chef: 160 }

const SKIN = '#e8b48a'
export const LOOKS: Record<LookId, Chibi> = {
  own: { skin: SKIN, hair: '#5a3a24', hairStyle: 'short', top: '#3a6ea8', legs: '#2a2a3a', shoes: '#1a1a1a' },
  tourist: { skin: SKIN, hair: '#5a3a24', hairStyle: 'short', hat: 'cap', hatColor: '#ffd23f', top: '#ff6f61', trim: '#4fd8a0', legs: '#d8c8a0', shoes: '#f0f0f0' },
  cowboy: { skin: SKIN, hair: '#5a3a24', hairStyle: 'short', hat: 'hat', hatColor: '#8a5a2a', hatTrim: '#3a2a1a', top: '#c8402a', trim: '#3a2a1a', legs: '#3a4a7a', shoes: '#5a3a1a', beard: '#5a3a24' },
  suit: { skin: SKIN, hair: '#2a2a2a', hairStyle: 'short', top: '#2a2a34', trim: '#c8202a', legs: '#2a2a34', shoes: '#0a0a0a', glasses: true },
  granny: { skin: SKIN, hair: '#d8d8e0', hairStyle: 'bun', top: '#a86ab8', robe: true, trim: '#f0d0f0', shoes: '#5a3a5a', glasses: true },
  biker: { skin: SKIN, hair: '#2a2a2a', hairStyle: 'spiky', hat: 'band', hatColor: '#c8202a', top: '#1a1a1a', trim: '#8a8a8a', legs: '#2a3a5a', shoes: '#1a1a1a', beard: '#2a2a2a' },
  showbiz: { skin: SKIN, hair: '#141414', hairStyle: 'tail', top: '#f4f4f4', trim: '#ffd23f', legs: '#f4f4f4', shoes: '#ffd23f', glasses: true },
  chef: { skin: SKIN, hair: '#5a3a24', hairStyle: 'short', hat: 'hood', hatColor: '#ffffff', top: '#f4f4f4', apron: '#e0e0e0', legs: '#2a2a2a', shoes: '#1a1a1a' },
}

/** What the shop on the strip sells besides costumes. */
export type ItemId = 'manual' | 'fakeId' | 'shoes'
export const ITEM_IDS: readonly ItemId[] = ['manual', 'fakeId', 'shoes']
export const ITEM_PRICE: Record<ItemId, number> = { manual: 250, fakeId: 900, shoes: 300 }

// ---- Levels ----

export type LevelRules = { cash: number; goal: number; nights: number; heat: number }
export const LEVEL_RULES: Record<Level, LevelRules> = {
  easy: { cash: 1500, goal: 10000, nights: 7, heat: 0.7 },
  medium: { cash: 1000, goal: 15000, nights: 7, heat: 1 },
  hard: { cash: 1000, goal: 25000, nights: 6, heat: 1.35 },
}

/** The night runs from 20:00 to 06:00, in minutes past 20:00. */
export const NIGHT_MINUTES = 600
export const MOTEL_RENT = 60
/** What one thing takes of the night, in minutes. */
export const MINUTES = { hand: 2, pokerHand: 4, spin: 0.5, hide: 10, walkSecond: 0.25 }
export const FINE = 500

/** Heat at which the pit comes to watch, backs the player off blackjack, and calls security. */
export const WATCHED = 35
export const BACKED_OFF = 60
export const ESCORT = 85
/** Heat a known face carries into any costume, per time caught or shown on an ID. */
export const FACE_HEAT = 18
