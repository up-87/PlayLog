import type { Level } from '../registry'

/**
 * Wellsong's numbers: the four heroes and how they grow, their arts, the wisps, the foes and their
 * troops, the things to buy and find. Names and words are in games.json under `wells.*`.
 */

/** The four elements of the Wells; each beats its opposite (stone ↔ gale, flame ↔ tide). */
export type Element = 'stone' | 'flame' | 'gale' | 'tide'
export const ELEMENTS: readonly Element[] = ['stone', 'flame', 'gale', 'tide']
export const OPPOSITE: Record<Element, Element> = { stone: 'gale', gale: 'stone', flame: 'tide', tide: 'flame' }
export const ELEMENT_COLOR: Record<Element, string> = { stone: '#e0a040', flame: '#ff5a3c', gale: '#b48cff', tide: '#4cc8ff' }

export type HeroId = 'rowan' | 'brann' | 'kestrel' | 'mira'
export const HEROES: readonly HeroId[] = ['rowan', 'brann', 'kestrel', 'mira']

export type Stats = { hp: number; ap: number; atk: number; def: number; agi: number }

/** Each hero's element, stats at level 1 and growth a level, and the arts learnt at which level. */
export const HERO_DATA: Record<HeroId, { element: Element; base: Stats; grow: Stats; arts: readonly [number, ArtId][] }> = {
  rowan: { element: 'stone', base: { hp: 34, ap: 14, atk: 12, def: 8, agi: 8 }, grow: { hp: 9, ap: 3, atk: 3, def: 2.2, agi: 1.6 }, arts: [[1, 'quake'], [1, 'mend'], [4, 'stoneskin'], [8, 'landslide'], [12, 'mendAll'], [16, 'spire'], [21, 'worldroot']] },
  brann: { element: 'flame', base: { hp: 38, ap: 11, atk: 14, def: 9, agi: 6 }, grow: { hp: 10, ap: 2.4, atk: 3.4, def: 2.4, agi: 1.3 }, arts: [[1, 'flare'], [3, 'rally'], [6, 'blaze'], [10, 'cinderGuard'], [14, 'pyre'], [20, 'sunfall']] },
  kestrel: { element: 'gale', base: { hp: 28, ap: 16, atk: 11, def: 6, agi: 13 }, grow: { hp: 7.5, ap: 3.4, atk: 2.8, def: 1.8, agi: 2.4 }, arts: [[1, 'bolt'], [1, 'haste'], [7, 'gust'], [11, 'shock'], [15, 'thunderhead'], [20, 'skyrend']] },
  mira: { element: 'tide', base: { hp: 30, ap: 18, atk: 10, def: 7, agi: 9 }, grow: { hp: 8, ap: 3.8, atk: 2.4, def: 2, agi: 1.8 }, arts: [[1, 'frost'], [1, 'cure'], [1, 'purify'], [9, 'tideheal'], [12, 'glacier'], [15, 'revive'], [20, 'deluge']] },
}

export const MAX_LEVEL = 40
/** Experience needed to reach [level] from 1. */
export const xpFor = (level: number) => Math.round(12 * (level - 1) ** 2.15 + 18 * (level - 1))

export function statsAt(hero: HeroId, level: number): Stats {
  const { base, grow } = HERO_DATA[hero]
  const n = level - 1
  return { hp: Math.round(base.hp + grow.hp * n), ap: Math.round(base.ap + grow.ap * n), atk: Math.round(base.atk + grow.atk * n), def: Math.round(base.def + grow.def * n), agi: Math.round(base.agi + grow.agi * n) }
}

export const artsAt = (hero: HeroId, level: number): ArtId[] => HERO_DATA[hero].arts.filter(([at]) => at <= level).map(([, art]) => art)

// ── Arts ───────────────────────────────────────────────────────────────────

export type ArtId =
  | 'quake' | 'mend' | 'stoneskin' | 'landslide' | 'mendAll' | 'spire' | 'worldroot'
  | 'flare' | 'rally' | 'blaze' | 'cinderGuard' | 'pyre' | 'sunfall'
  | 'bolt' | 'haste' | 'gust' | 'shock' | 'thunderhead' | 'skyrend'
  | 'frost' | 'cure' | 'purify' | 'tideheal' | 'glacier' | 'revive' | 'deluge'

/** What an art aims at: one foe, every foe, one friend, every friend, a fallen friend. */
export type Target = 'foe' | 'foes' | 'ally' | 'allies' | 'fallen'

/** How an art looks when cast (see battleDraw). */
export type Fx = 'rocks' | 'quakeAll' | 'spire' | 'roots' | 'fire' | 'fireAll' | 'sun' | 'bolt' | 'boltAll' | 'wind' | 'ice' | 'iceAll' | 'wave' | 'heal' | 'healAll' | 'buff' | 'debuff' | 'revive' | 'slash' | 'bite' | 'spit' | 'dark' | 'void'

export type Buff = 'atk' | 'def' | 'agi'

export type Art = {
  element: Element
  ap: number
  target: Target
  /** Damage dealt, or health given back when the art heals. */
  power?: number
  heal?: boolean
  buff?: { stat: Buff; by: number }
  debuff?: { stat: Buff; by: number }
  status?: { kind: Status; chance: number }
  cure?: boolean
  revive?: number
  fx: Fx
}

export const ARTS: Record<ArtId, Art> = {
  quake: { element: 'stone', ap: 4, target: 'foes', power: 16, fx: 'quakeAll' },
  mend: { element: 'stone', ap: 3, target: 'ally', power: 40, heal: true, fx: 'heal' },
  stoneskin: { element: 'stone', ap: 5, target: 'allies', buff: { stat: 'def', by: 1 }, fx: 'buff' },
  landslide: { element: 'stone', ap: 8, target: 'foes', power: 42, fx: 'quakeAll' },
  mendAll: { element: 'stone', ap: 10, target: 'allies', power: 70, heal: true, fx: 'healAll' },
  spire: { element: 'stone', ap: 12, target: 'foe', power: 120, fx: 'spire' },
  worldroot: { element: 'stone', ap: 20, target: 'foes', power: 140, fx: 'roots' },
  flare: { element: 'flame', ap: 3, target: 'foe', power: 26, fx: 'fire' },
  rally: { element: 'flame', ap: 5, target: 'allies', buff: { stat: 'atk', by: 1 }, fx: 'buff' },
  blaze: { element: 'flame', ap: 7, target: 'foes', power: 34, fx: 'fireAll' },
  cinderGuard: { element: 'flame', ap: 6, target: 'foe', debuff: { stat: 'def', by: 2 }, power: 30, fx: 'fire' },
  pyre: { element: 'flame', ap: 12, target: 'foes', power: 80, fx: 'fireAll' },
  sunfall: { element: 'flame', ap: 22, target: 'foes', power: 160, fx: 'sun' },
  bolt: { element: 'gale', ap: 3, target: 'foe', power: 24, fx: 'bolt' },
  haste: { element: 'gale', ap: 4, target: 'allies', buff: { stat: 'agi', by: 1 }, fx: 'buff' },
  gust: { element: 'gale', ap: 6, target: 'foes', power: 30, status: { kind: 'stun', chance: 0.2 }, fx: 'wind' },
  shock: { element: 'gale', ap: 8, target: 'foe', power: 70, status: { kind: 'stun', chance: 0.4 }, fx: 'bolt' },
  thunderhead: { element: 'gale', ap: 12, target: 'foes', power: 78, fx: 'boltAll' },
  skyrend: { element: 'gale', ap: 20, target: 'foes', power: 150, fx: 'boltAll' },
  frost: { element: 'tide', ap: 3, target: 'foe', power: 24, fx: 'ice' },
  cure: { element: 'tide', ap: 3, target: 'ally', power: 50, heal: true, fx: 'heal' },
  purify: { element: 'tide', ap: 2, target: 'ally', cure: true, power: 10, heal: true, fx: 'heal' },
  tideheal: { element: 'tide', ap: 9, target: 'allies', power: 80, heal: true, fx: 'healAll' },
  glacier: { element: 'tide', ap: 11, target: 'foes', power: 66, fx: 'iceAll' },
  revive: { element: 'tide', ap: 14, target: 'fallen', revive: 0.5, fx: 'revive' },
  deluge: { element: 'tide', ap: 20, target: 'foes', power: 140, fx: 'wave' },
}

// ── Wisps and summons ──────────────────────────────────────────────────────

export type WispId = 'pebble' | 'moss' | 'cinder' | 'glow' | 'zephyr' | 'squall' | 'pinion' | 'mirage' | 'dew' | 'brine'
export const WISPS: readonly WispId[] = ['pebble', 'moss', 'cinder', 'glow', 'zephyr', 'squall', 'pinion', 'mirage', 'dew', 'brine']

/** A wisp's element, what it gives its hero while it rests with them, and what it does when let loose. */
export const WISP_DATA: Record<WispId, { element: Element; bonus: Partial<Stats>; target: Target; power?: number; heal?: boolean; buff?: { stat: Buff; by: number }; debuff?: { stat: Buff; by: number }; status?: { kind: Status; chance: number }; revive?: number; fx: Fx }> = {
  pebble: { element: 'stone', bonus: { hp: 10, def: 3 }, target: 'foe', power: 1.6, debuff: { stat: 'def', by: 1 }, fx: 'rocks' },
  moss: { element: 'stone', bonus: { hp: 14, ap: 4 }, target: 'allies', power: 60, heal: true, fx: 'healAll' },
  cinder: { element: 'flame', bonus: { atk: 4, hp: 6 }, target: 'foe', power: 1.9, fx: 'fire' },
  glow: { element: 'flame', bonus: { ap: 5, atk: 2 }, target: 'allies', buff: { stat: 'atk', by: 2 }, fx: 'buff' },
  zephyr: { element: 'gale', bonus: { agi: 5, hp: 6 }, target: 'allies', buff: { stat: 'agi', by: 2 }, fx: 'buff' },
  squall: { element: 'gale', bonus: { atk: 3, ap: 3 }, target: 'foes', power: 1.1, status: { kind: 'stun', chance: 0.35 }, fx: 'boltAll' },
  pinion: { element: 'gale', bonus: { agi: 3, atk: 2, hp: 6 }, target: 'foe', power: 1.7, status: { kind: 'stun', chance: 0.4 }, fx: 'boltAll' },
  mirage: { element: 'gale', bonus: { agi: 4, def: 3, hp: 8 }, target: 'foes', power: 0.9, debuff: { stat: 'atk', by: 1 }, fx: 'boltAll' },
  dew: { element: 'tide', bonus: { ap: 6, def: 2 }, target: 'fallen', revive: 0.6, fx: 'revive' },
  brine: { element: 'tide', bonus: { hp: 8, atk: 2 }, target: 'foe', power: 1.5, status: { kind: 'poison', chance: 0.8 }, fx: 'ice' },
}

export type SummonId = 'monolith' | 'pyrehawk' | 'stormstag' | 'deepmaw' | 'chorus'
/** What each summon calls on: resting wisps of its element (or one of each for the chorus), and its strength. */
export const SUMMONS: Record<SummonId, { need: Partial<Record<Element, number>>; power: number; element?: Element; heal?: number }> = {
  monolith: { need: { stone: 2 }, power: 110, element: 'stone' },
  pyrehawk: { need: { flame: 2 }, power: 110, element: 'flame' },
  stormstag: { need: { gale: 2 }, power: 110, element: 'gale' },
  deepmaw: { need: { tide: 2 }, power: 100, element: 'tide', heal: 0.25 },
  chorus: { need: { stone: 1, flame: 1, gale: 1, tide: 1 }, power: 260 },
}
export const SUMMON_IDS = Object.keys(SUMMONS) as SummonId[]

// ── Status ────────────────────────────────────────────────────────────────

export type Status = 'poison' | 'stun'

// ── Things ────────────────────────────────────────────────────────────────

export type ItemId = 'herb' | 'tonic' | 'elixir' | 'ether' | 'antidote' | 'phoenix' | 'smokeBall'
export const ITEM_DATA: Record<ItemId, { price: number; target: Target | 'none'; heal?: number; ap?: number; cure?: boolean; revive?: number; flee?: boolean }> = {
  herb: { price: 10, target: 'ally', heal: 50 },
  tonic: { price: 40, target: 'ally', heal: 160 },
  elixir: { price: 160, target: 'ally', heal: 9999, ap: 9999 },
  ether: { price: 60, target: 'ally', ap: 25 },
  antidote: { price: 8, target: 'ally', cure: true },
  phoenix: { price: 120, target: 'fallen', revive: 0.5 },
  smokeBall: { price: 20, target: 'none', flee: true },
}

/** Weapons and armour by tier; each hero carries one of each, bought at the shops. */
export type GearSlot = 'weapon' | 'armor'
export const GEAR: Record<GearSlot, readonly { price: number; bonus: number }[]> = {
  weapon: [{ price: 0, bonus: 0 }, { price: 120, bonus: 6 }, { price: 420, bonus: 14 }, { price: 1100, bonus: 26 }, { price: 2600, bonus: 40 }],
  armor: [{ price: 0, bonus: 0 }, { price: 100, bonus: 4 }, { price: 360, bonus: 10 }, { price: 950, bonus: 18 }, { price: 2300, bonus: 28 }],
}

// ── Foes ──────────────────────────────────────────────────────────────────

/** How a foe is drawn (see art.ts); each look takes its colours from the foe. */
export type FoeLook = 'slime' | 'bat' | 'rat' | 'beetle' | 'wolf' | 'shroom' | 'plant' | 'crab' | 'eel' | 'golem' | 'imp' | 'salamander' | 'harpy' | 'wraith' | 'scorpion' | 'soldier' | 'mage' | 'thornmaw' | 'brute' | 'saffra' | 'ilvane' | 'hollow' | 'warden'

export type FoeId =
  | 'cellarRat' | 'cavebeetle' | 'grunt'
  | 'mossSlime' | 'thornling' | 'duskBat' | 'greyWolf' | 'capshroom' | 'thornmaw'
  | 'reefCrab' | 'brineEel' | 'tideSlime' | 'drownedOne' | 'corvin'
  | 'emberImp' | 'magmaSlug' | 'ashHarpy' | 'basaltGolem' | 'cinderWarden' | 'saffra'
  | 'sandScorpion' | 'hollowWraith' | 'crownKnight' | 'choirMage' | 'ilvane' | 'hollowWell'
  | 'fieldSlime' | 'plainsWolf' | 'coastCrab' | 'ridgeHarpy' | 'wasteScorpion'
  | 'frostWolf' | 'galeHarpy' | 'rimeImp' | 'stormSprite' | 'unsealerScout' | 'tempestRoc'
  | 'dustShade' | 'brassGolem' | 'mirrorAdept' | 'glassBat' | 'prismWarden'

export type Foe = {
  look: FoeLook
  colors: [string, string, string]
  hp: number
  atk: number
  def: number
  agi: number
  xp: number
  gold: number
  element?: Element
  /** Arts it may use instead of striking, with how often. */
  arts?: readonly { art: ArtId | 'bite' | 'spit' | 'dark' | 'drain' | 'roar' | 'void'; chance: number }[]
  boss?: boolean
  /** Drawn this much larger in battle. */
  size?: number
  drop?: { item: ItemId; chance: number }
}

export const FOES: Record<FoeId, Foe> = {
  cellarRat: { look: 'rat', colors: ['#8a7a6a', '#5a4a3e', '#e88a9a'], hp: 18, atk: 9, def: 3, agi: 7, xp: 5, gold: 4 },
  cavebeetle: { look: 'beetle', colors: ['#4a6a8a', '#2a3a5a', '#9ac8ff'], hp: 24, atk: 10, def: 6, agi: 4, xp: 7, gold: 6, element: 'stone' },
  grunt: { look: 'soldier', colors: ['#7a2a2a', '#3a2a2a', '#d8b070'], hp: 40, atk: 13, def: 7, agi: 7, xp: 14, gold: 18, drop: { item: 'herb', chance: 0.5 } },

  fieldSlime: { look: 'slime', colors: ['#7ad85a', '#3a8a2a', '#ffffff'], hp: 26, atk: 11, def: 5, agi: 5, xp: 8, gold: 6, element: 'tide' },
  plainsWolf: { look: 'wolf', colors: ['#9a9aa8', '#5a5a6a', '#ffd23f'], hp: 34, atk: 15, def: 6, agi: 11, xp: 12, gold: 9 },
  mossSlime: { look: 'slime', colors: ['#5ab84a', '#2a6a2a', '#d8ff9a'], hp: 36, atk: 14, def: 7, agi: 6, xp: 13, gold: 9, element: 'stone', drop: { item: 'herb', chance: 0.2 } },
  thornling: { look: 'plant', colors: ['#3a8a3a', '#1a4a2a', '#ff5a8a'], hp: 40, atk: 16, def: 8, agi: 5, xp: 15, gold: 11, element: 'stone', arts: [{ art: 'spit', chance: 0.3 }] },
  duskBat: { look: 'bat', colors: ['#6a4a8a', '#3a2a4a', '#ff4a4a'], hp: 30, atk: 15, def: 5, agi: 15, xp: 13, gold: 10, element: 'gale' },
  greyWolf: { look: 'wolf', colors: ['#7a7a88', '#4a4a5a', '#ff8a3a'], hp: 46, atk: 18, def: 8, agi: 12, xp: 17, gold: 12, arts: [{ art: 'bite', chance: 0.25 }] },
  capshroom: { look: 'shroom', colors: ['#d84a4a', '#f8e8d0', '#ffffff'], hp: 38, atk: 13, def: 9, agi: 4, xp: 16, gold: 14, arts: [{ art: 'spit', chance: 0.4 }], drop: { item: 'antidote', chance: 0.4 } },
  thornmaw: { look: 'thornmaw', colors: ['#2a7a3a', '#143a1a', '#ff3a6a'], hp: 250, atk: 20, def: 11, agi: 6, xp: 160, gold: 150, element: 'stone', boss: true, size: 1, arts: [{ art: 'spit', chance: 0.3 }, { art: 'quake', chance: 0.2 }, { art: 'drain', chance: 0.15 }] },

  frostWolf: { look: 'wolf', colors: ['#d8e4ee', '#6a7a8e', '#5ac8ff'], hp: 52, atk: 20, def: 9, agi: 13, xp: 21, gold: 14, element: 'tide', arts: [{ art: 'bite', chance: 0.25 }] },
  galeHarpy: { look: 'harpy', colors: ['#9ab0c8', '#4a5a7a', '#e8f4ff'], hp: 48, atk: 19, def: 8, agi: 17, xp: 20, gold: 14, element: 'gale', arts: [{ art: 'gust', chance: 0.25 }] },
  rimeImp: { look: 'imp', colors: ['#7ac8e8', '#1a4a6a', '#ffffff'], hp: 44, atk: 18, def: 9, agi: 15, xp: 19, gold: 13, element: 'tide', arts: [{ art: 'frost', chance: 0.3 }] },
  stormSprite: { look: 'wraith', colors: ['#b8a8f0', '#3a2a6a', '#fff8a0'], hp: 50, atk: 20, def: 8, agi: 14, xp: 22, gold: 15, element: 'gale', arts: [{ art: 'bolt', chance: 0.3 }] },
  unsealerScout: { look: 'soldier', colors: ['#6a2a2a', '#2a1a1a', '#c8c8d8'], hp: 62, atk: 21, def: 11, agi: 10, xp: 26, gold: 24, drop: { item: 'herb', chance: 0.5 } },
  tempestRoc: { look: 'harpy', colors: ['#5a6a8a', '#1a2440', '#fff07a'], hp: 760, atk: 31, def: 14, agi: 17, xp: 300, gold: 240, element: 'gale', boss: true, size: 1, arts: [{ art: 'gust', chance: 0.3 }, { art: 'bolt', chance: 0.2 }] },

  coastCrab: { look: 'crab', colors: ['#e86a4a', '#8a2a1a', '#ffe0c0'], hp: 52, atk: 22, def: 14, agi: 6, xp: 22, gold: 16, element: 'tide' },
  ridgeHarpy: { look: 'harpy', colors: ['#c89a5a', '#6a4a2a', '#ffd23f'], hp: 60, atk: 26, def: 11, agi: 18, xp: 28, gold: 20, element: 'gale', arts: [{ art: 'gust', chance: 0.25 }] },
  reefCrab: { look: 'crab', colors: ['#4ab8c8', '#1a5a6a', '#e8ffff'], hp: 70, atk: 26, def: 18, agi: 7, xp: 30, gold: 20, element: 'tide' },
  brineEel: { look: 'eel', colors: ['#3a7aa8', '#1a3a5a', '#ffe85a'], hp: 64, atk: 28, def: 12, agi: 16, xp: 32, gold: 22, element: 'tide', arts: [{ art: 'bolt', chance: 0.3 }] },
  tideSlime: { look: 'slime', colors: ['#5ac8ff', '#1a6aa8', '#ffffff'], hp: 58, atk: 24, def: 13, agi: 9, xp: 28, gold: 18, element: 'tide', arts: [{ art: 'frost', chance: 0.3 }], drop: { item: 'ether', chance: 0.15 } },
  drownedOne: { look: 'wraith', colors: ['#5a8a8a', '#1a3a3a', '#9affe8'], hp: 76, atk: 30, def: 14, agi: 10, xp: 38, gold: 28, element: 'tide', arts: [{ art: 'drain', chance: 0.3 }] },
  corvin: { look: 'brute', colors: ['#8a6a3a', '#3a2a1a', '#c8c8d8'], hp: 1150, atk: 47, def: 24, agi: 9, xp: 520, gold: 400, element: 'stone', boss: true, arts: [{ art: 'landslide', chance: 0.25 }, { art: 'roar', chance: 0.12 }, { art: 'stoneskin', chance: 0.08 }] },

  emberImp: { look: 'imp', colors: ['#e84a2a', '#6a1a1a', '#ffd23f'], hp: 86, atk: 36, def: 18, agi: 17, xp: 48, gold: 32, element: 'flame', arts: [{ art: 'flare', chance: 0.35 }] },
  magmaSlug: { look: 'salamander', colors: ['#ff7a2a', '#5a1a0a', '#ffe85a'], hp: 120, atk: 40, def: 26, agi: 6, xp: 56, gold: 36, element: 'flame', arts: [{ art: 'blaze', chance: 0.2 }] },
  ashHarpy: { look: 'harpy', colors: ['#8a8a8a', '#3a3a3a', '#ff6a2a'], hp: 96, atk: 40, def: 16, agi: 22, xp: 52, gold: 34, element: 'gale', arts: [{ art: 'gust', chance: 0.3 }] },
  basaltGolem: { look: 'golem', colors: ['#5a5a6a', '#2a2a3a', '#ff6a2a'], hp: 170, atk: 46, def: 34, agi: 4, xp: 72, gold: 48, element: 'stone', arts: [{ art: 'quake', chance: 0.25 }], drop: { item: 'tonic', chance: 0.25 } },
  cinderWarden: { look: 'warden', colors: ['#3a2a2a', '#1a0a0a', '#ff8a2a'], hp: 1850, atk: 60, def: 30, agi: 10, xp: 600, gold: 300, element: 'flame', boss: true, arts: [{ art: 'pyre', chance: 0.3 }, { art: 'flare', chance: 0.25 }] },
  saffra: { look: 'saffra', colors: ['#c83a2a', '#ffd23f', '#f0c8a0'], hp: 2050, atk: 62, def: 30, agi: 20, xp: 900, gold: 600, element: 'flame', boss: true, arts: [{ art: 'blaze', chance: 0.3 }, { art: 'pyre', chance: 0.15 }, { art: 'rally', chance: 0.08 }] },

  wasteScorpion: { look: 'scorpion', colors: ['#d8b070', '#6a4a2a', '#ff3a3a'], hp: 130, atk: 50, def: 30, agi: 14, xp: 70, gold: 44, element: 'stone', arts: [{ art: 'spit', chance: 0.3 }] },
  sandScorpion: { look: 'scorpion', colors: ['#a88ad8', '#3a2a5a', '#ffd23f'], hp: 210, atk: 66, def: 38, agi: 16, xp: 96, gold: 56, element: 'stone', arts: [{ art: 'spit', chance: 0.3 }] },
  hollowWraith: { look: 'wraith', colors: ['#4a3a6a', '#140a24', '#e88aff'], hp: 200, atk: 68, def: 32, agi: 20, xp: 100, gold: 60, arts: [{ art: 'dark', chance: 0.35 }, { art: 'drain', chance: 0.2 }] },
  crownKnight: { look: 'soldier', colors: ['#3a3a5a', '#14142a', '#e8d070'], hp: 280, atk: 74, def: 44, agi: 12, xp: 120, gold: 80, arts: [{ art: 'roar', chance: 0.12 }], drop: { item: 'tonic', chance: 0.3 } },
  choirMage: { look: 'mage', colors: ['#6a2a8a', '#2a0a3a', '#ffd23f'], hp: 190, atk: 56, def: 30, agi: 18, xp: 110, gold: 70, arts: [{ art: 'pyre', chance: 0.2 }, { art: 'thunderhead', chance: 0.2 }, { art: 'glacier', chance: 0.2 }], drop: { item: 'ether', chance: 0.3 } },
  dustShade: { look: 'wraith', colors: ['#c8a878', '#5a4028', '#fff0c0'], hp: 150, atk: 56, def: 28, agi: 18, xp: 88, gold: 52, element: 'gale', arts: [{ art: 'drain', chance: 0.25 }, { art: 'gust', chance: 0.2 }] },
  brassGolem: { look: 'golem', colors: ['#c8963a', '#5a3a14', '#7ae8ff'], hp: 230, atk: 60, def: 40, agi: 5, xp: 104, gold: 66, element: 'stone', arts: [{ art: 'quake', chance: 0.25 }], drop: { item: 'tonic', chance: 0.3 } },
  mirrorAdept: { look: 'mage', colors: ['#3a8a9a', '#123a44', '#e8fbff'], hp: 150, atk: 50, def: 26, agi: 19, xp: 98, gold: 62, element: 'tide', arts: [{ art: 'glacier', chance: 0.2 }, { art: 'shock', chance: 0.2 }], drop: { item: 'ether', chance: 0.3 } },
  glassBat: { look: 'bat', colors: ['#9ad8e8', '#3a6a7a', '#ffffff'], hp: 110, atk: 54, def: 22, agi: 26, xp: 76, gold: 44, element: 'gale', arts: [{ art: 'bite', chance: 0.3 }] },
  prismWarden: { look: 'warden', colors: ['#3a6a8a', '#0e2030', '#9af4ff'], hp: 2900, atk: 75, def: 36, agi: 16, xp: 800, gold: 500, element: 'tide', boss: true, arts: [{ art: 'glacier', chance: 0.25 }, { art: 'shock', chance: 0.2 }, { art: 'drain', chance: 0.1 }] },
  ilvane: { look: 'ilvane', colors: ['#2a1a4a', '#e8e0f8', '#c8a8ff'], hp: 3700, atk: 82, def: 40, agi: 22, xp: 0, gold: 0, boss: true, arts: [{ art: 'dark', chance: 0.3 }, { art: 'glacier', chance: 0.15 }, { art: 'thunderhead', chance: 0.15 }, { art: 'drain', chance: 0.1 }] },
  hollowWell: { look: 'hollow', colors: ['#0a0418', '#e8e0f8', '#ff4aa8'], hp: 5400, atk: 85, def: 44, agi: 18, xp: 0, gold: 0, boss: true, size: 1, arts: [{ art: 'void', chance: 0.25 }, { art: 'dark', chance: 0.2 }, { art: 'pyre', chance: 0.1 }, { art: 'glacier', chance: 0.1 }, { art: 'drain', chance: 0.1 }] },
}

/** Moves only foes have: how strong, against whom, and how they look. */
export const FOE_MOVES: Record<'bite' | 'spit' | 'dark' | 'drain' | 'roar' | 'void', { power: number; target: 'foe' | 'foes'; fx: Fx; status?: { kind: Status; chance: number }; drain?: boolean; debuff?: { stat: Buff; by: number } }> = {
  bite: { power: 1.5, target: 'foe', fx: 'bite' },
  spit: { power: 1.1, target: 'foe', fx: 'spit', status: { kind: 'poison', chance: 0.5 } },
  dark: { power: 1.0, target: 'foes', fx: 'dark' },
  drain: { power: 1.2, target: 'foe', fx: 'dark', drain: true },
  roar: { power: 0, target: 'foes', fx: 'debuff', debuff: { stat: 'def', by: 1 } },
  void: { power: 1.3, target: 'foes', fx: 'void', status: { kind: 'stun', chance: 0.2 } },
}

/** How hard each level deals the foes' strength, their health, and how often they meet you. */
export const RULES: Record<Level, { foeHp: number; foeAtk: number; encounters: number; xp: number }> = {
  easy: { foeHp: 0.75, foeAtk: 0.75, encounters: 0.6, xp: 1.25 },
  medium: { foeHp: 1, foeAtk: 1, encounters: 1, xp: 1 },
  hard: { foeHp: 1.3, foeAtk: 1.2, encounters: 1.2, xp: 0.9 },
}

/** Which troops meet you where, by the field's battle ground (its look in battle). */
export type Ground = 'cellar' | 'plains' | 'forest' | 'peak' | 'coast' | 'grotto' | 'volcano' | 'waste' | 'spire' | 'crown' | 'void'
export type Troop = readonly FoeId[]
