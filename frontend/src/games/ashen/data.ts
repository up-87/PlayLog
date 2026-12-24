/**
 * Ashen Hunt's catalogue: the beasts of the three hunting grounds, the weapons and armour the
 * forge makes from their parts, and what each hunt pays. Names come from the texts by these ids.
 */

export type ZoneId = 'wood' | 'mire' | 'rift'
export const ZONES: readonly ZoneId[] = ['wood', 'mire', 'rift']

export type BeastKind = 'gorehorn' | 'mirewyrm' | 'ashmaw' | 'gnasher'
export type Attack = 'bite' | 'tail' | 'charge' | 'roar' | 'stomp' | 'spit' | 'breath' | 'leap'

/** A beast: its life, size, speed, the blows it knows, how long each winds up and lasts and how hard it lands, and what it leaves to carve. */
export type Beast = {
  kind: BeastKind
  hp: number
  size: number
  speed: number
  attacks: Attack[]
  carves: number
  drops: { id: string; weight: number }[]
  /** Parts that break, and the reward when they do. */
  breaks: { head?: string; tail?: string }
  color: string
  belly: string
  eyes: string
}

export const BEASTS: Record<BeastKind, Beast> = {
  gorehorn: {
    kind: 'gorehorn', hp: 1500, size: 1.5, speed: 5.2, attacks: ['bite', 'tail', 'charge', 'roar', 'stomp'], carves: 3,
    drops: [{ id: 'hide', weight: 5 }, { id: 'horn', weight: 3 }, { id: 'tusk', weight: 2 }, { id: 'bone', weight: 4 }], breaks: { head: 'horn', tail: 'hide' },
    color: '#4a3428', belly: '#7a6250', eyes: '#ff8a3a',
  },
  mirewyrm: {
    kind: 'mirewyrm', hp: 2200, size: 1.6, speed: 4.6, attacks: ['bite', 'tail', 'spit', 'roar', 'charge'], carves: 3,
    drops: [{ id: 'scale', weight: 5 }, { id: 'venom', weight: 3 }, { id: 'fang', weight: 2 }, { id: 'bone', weight: 3 }], breaks: { head: 'fang', tail: 'scale' },
    color: '#2e3a28', belly: '#6a7a48', eyes: '#c8ff4a',
  },
  ashmaw: {
    kind: 'ashmaw', hp: 3000, size: 1.9, speed: 5.6, attacks: ['bite', 'tail', 'breath', 'leap', 'roar', 'charge'], carves: 4,
    drops: [{ id: 'plate', weight: 5 }, { id: 'ember', weight: 3 }, { id: 'heart', weight: 1 }, { id: 'wing', weight: 3 }], breaks: { head: 'ember', tail: 'plate' },
    color: '#2a2424', belly: '#4a3a34', eyes: '#ffb030',
  },
  gnasher: {
    kind: 'gnasher', hp: 110, size: 0.55, speed: 4.8, attacks: ['bite'], carves: 1,
    drops: [{ id: 'bone', weight: 3 }, { id: 'pelt', weight: 2 }], breaks: {},
    color: '#3a3430', belly: '#6a605a', eyes: '#ff4a3a',
  },
}

/** Which beast a hunting ground holds. */
export const QUARRY: Record<ZoneId, BeastKind> = { wood: 'gorehorn', mire: 'mirewyrm', rift: 'ashmaw' }

/** A blow: how long it winds up, how long it can hurt, how far it reaches and how wide, how hard it lands. */
export type Blow = { windup: number; active: number; recover: number; reach: number; arc: number; dmg: number }

export const BLOWS: Record<Attack, Blow> = {
  bite: { windup: 0.55, active: 0.2, recover: 0.6, reach: 2.6, arc: 0.8, dmg: 22 },
  tail: { windup: 0.7, active: 0.35, recover: 0.7, reach: 3.6, arc: Math.PI, dmg: 20 },
  charge: { windup: 0.9, active: 1.6, recover: 0.9, reach: 1.8, arc: Math.PI, dmg: 30 },
  roar: { windup: 0.4, active: 1.2, recover: 0.5, reach: 9, arc: Math.PI, dmg: 0 },
  stomp: { windup: 1.0, active: 0.25, recover: 0.8, reach: 5, arc: Math.PI, dmg: 26 },
  spit: { windup: 0.7, active: 0.8, recover: 0.6, reach: 16, arc: 0.3, dmg: 14 },
  breath: { windup: 1.1, active: 1.6, recover: 0.8, reach: 9, arc: 0.55, dmg: 9 },
  leap: { windup: 0.8, active: 0.9, recover: 0.9, reach: 3.8, arc: Math.PI, dmg: 32 },
}

export type WeaponType = 'blade' | 'twin' | 'hammer'
export const WEAPONS: readonly WeaponType[] = ['blade', 'twin', 'hammer']

/** The hunter's moves with each weapon: a chain of light blows, and a heavy blow (charged for the blade and hammer). */
export type Move = { time: number; hit: number; reach: number; arc: number; dmg: number; stun?: number; stamina?: number; hits?: number; lunge?: number }
export const MOVES: Record<WeaponType, { light: Move[]; heavy: Move; charge?: number }> = {
  blade: {
    light: [{ time: 0.85, hit: 0.42, reach: 3.0, arc: 1.0, dmg: 34, lunge: 1.2 }, { time: 0.8, hit: 0.35, reach: 3.2, arc: 2.2, dmg: 28, lunge: 0.6 }],
    heavy: { time: 0.9, hit: 0.3, reach: 3.2, arc: 1.2, dmg: 46, lunge: 1.6 },
    charge: 1.6,
  },
  twin: {
    light: [
      { time: 0.3, hit: 0.12, reach: 2.2, arc: 1.4, dmg: 9, lunge: 0.6 }, { time: 0.3, hit: 0.12, reach: 2.2, arc: 1.4, dmg: 9, lunge: 0.4 },
      { time: 0.36, hit: 0.16, reach: 2.3, arc: 1.8, dmg: 11, lunge: 0.5 }, { time: 0.5, hit: 0.22, reach: 2.4, arc: 2.6, dmg: 15, lunge: 0.9 },
    ],
    heavy: { time: 1.2, hit: 0.15, reach: 2.6, arc: Math.PI * 2, dmg: 7, hits: 7, stamina: 22, lunge: 0.2 },
  },
  hammer: {
    light: [{ time: 0.7, hit: 0.34, reach: 2.6, arc: 1.2, dmg: 24, stun: 12, lunge: 0.8 }, { time: 0.7, hit: 0.32, reach: 2.6, arc: 1.4, dmg: 24, stun: 12, lunge: 0.6 }, { time: 0.95, hit: 0.45, reach: 2.7, arc: 1.0, dmg: 40, stun: 22, lunge: 1.0 }],
    heavy: { time: 0.85, hit: 0.28, reach: 2.8, arc: 1.2, dmg: 38, stun: 26, lunge: 1.4 },
    charge: 1.2,
  },
}

/** Tiers of weapons and armour: iron to start, then made of what each beast leaves. */
export const TIERS = ['iron', 'bone', 'gorehorn', 'mirewyrm', 'ashmaw'] as const
export type Tier = (typeof TIERS)[number]
export const WEAPON_POWER = [1, 1.22, 1.5, 1.85, 2.3]
export const ARMOR_GUARD = [0, 0.14, 0.27, 0.38, 0.48]
export const ARMOR_LIFE = [0, 10, 20, 35, 50]

/** What the forge asks for each tier (the same for a weapon or an armour set), and the marks. */
export const RECIPES: { mats: Record<string, number>; marks: number }[] = [
  { mats: {}, marks: 0 },
  { mats: { bone: 4, pelt: 2 }, marks: 300 },
  { mats: { hide: 3, horn: 2, bone: 2 }, marks: 900 },
  { mats: { scale: 4, venom: 2, fang: 1 }, marks: 1800 },
  { mats: { plate: 4, ember: 2, heart: 1 }, marks: 3200 },
]

/** What each hunt pays in marks, and which hunts open which. */
export const REWARD: Record<BeastKind, number> = { gorehorn: 600, mirewyrm: 1100, ashmaw: 1900, gnasher: 0 }
/** A hunting ground opens once the one before it has been won. */
export const UNLOCK: Record<ZoneId, BeastKind | undefined> = { wood: undefined, mire: 'gorehorn', rift: 'mirewyrm' }

export const SKINS = ['#e8c4a0', '#d0a07a', '#a87452', '#7a5236', '#4e3424']
export const HAIRS = ['#1a1412', '#4a3020', '#8a6a4a', '#c8c0b0', '#7a2a1a']
export const CLOAKS = ['#3a2e2a', '#2a3038', '#3a2a2a', '#2a3428', '#4a4440']
export type Looks = { skin: string; hair: string; cloak: string; hood: boolean }

export const MAT_ICON: Record<string, string> = { bone: '🦴', pelt: '🐾', hide: '🟫', horn: '🦏', tusk: '🦷', scale: '🐍', venom: '🧪', fang: '🦷', plate: '🛡️', ember: '🔥', heart: '❤️‍🔥', wing: '🪽' }

export const MAX_PARTY = 4
