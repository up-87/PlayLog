/*
 * Ark Runner's parts: the systems a ship can have, the weapons, the crew's kinds, the hull plans
 * of the ark and of every foe, and the strange things met between the stars. Plain data; the rules
 * that use them are in logic.ts.
 */

export type SystemId = 'shields' | 'engines' | 'weapons' | 'oxygen' | 'medbay' | 'helm'
export const SYSTEM_IDS: readonly SystemId[] = ['shields', 'engines', 'weapons', 'oxygen', 'medbay', 'helm']

export const SYSTEMS: Record<SystemId, { icon: string; max: number; /** Whether someone standing at it helps. */ station: boolean }> = {
  shields: { icon: '🛡️', max: 8, station: true },
  engines: { icon: '💨', max: 6, station: true },
  weapons: { icon: '🎯', max: 7, station: true },
  oxygen: { icon: '🌬️', max: 3, station: false },
  medbay: { icon: '➕', max: 3, station: false },
  helm: { icon: '🧭', max: 3, station: true },
}

/** Scrap to raise a system from [level] to the next. */
export const upgradeCost = (system: SystemId, level: number) => (system === 'oxygen' || system === 'medbay' || system === 'helm' ? 20 + level * 12 : 10 + level * 8)
export const MAX_REACTOR = 20
export const reactorCost = (reactor: number) => 5 + reactor * 2

export type WeaponId = 'pulse' | 'burst' | 'heavy' | 'missile' | 'lance' | 'swarm'
export type Weapon = {
  icon: string
  /** Bars of power it needs to charge. */
  power: number
  /** Seconds to charge. */
  charge: number
  shots: number
  damage: number
  /** A missile flies through shields and spends one missile a volley. */
  missile?: boolean
  /** A beam cannot miss, and burns through what shields it can, never taking them down. */
  beam?: boolean
  fire?: number
  breach?: number
  price: number
}
export const WEAPONS: Record<WeaponId, Weapon> = {
  pulse: { icon: '🔆', power: 1, charge: 9, shots: 2, damage: 1, price: 35 },
  burst: { icon: '✴️', power: 2, charge: 11, shots: 3, damage: 1, price: 60 },
  heavy: { icon: '💥', power: 1, charge: 9, shots: 1, damage: 2, fire: 0.25, price: 45 },
  missile: { icon: '🚀', power: 1, charge: 10, shots: 1, damage: 2, missile: true, breach: 0.3, price: 35 },
  lance: { icon: '📏', power: 2, charge: 12, shots: 1, damage: 3, beam: true, fire: 0.15, price: 65 },
  swarm: { icon: '🌠', power: 3, charge: 14, shots: 4, damage: 1, fire: 0.1, price: 85 },
}
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[]
export const WEAPON_SLOTS = 4

export type CrewKind = 'kin' | 'basalt' | 'wisp' | 'tinker'
export const CREW: Record<CrewKind, { color: string; hp: number; /** Seconds to cross a room. */ walk: number; repair: number; fireproof?: boolean; breathless?: boolean }> = {
  kin: { color: '#f2b880', hp: 100, walk: 1.2, repair: 1 },
  basalt: { color: '#9a8478', hp: 150, walk: 2, repair: 1, fireproof: true },
  wisp: { color: '#9fe7ff', hp: 70, walk: 0.9, repair: 1, breathless: true },
  tinker: { color: '#ffd23f', hp: 90, walk: 1.2, repair: 2 },
}
export const CREW_KINDS = Object.keys(CREW) as CrewKind[]
export const CREW_NAMES = ['Ada', 'Bram', 'Cyra', 'Doma', 'Eli', 'Fenn', 'Gale', 'Hux', 'Ione', 'Juno', 'Kai', 'Lio', 'Mira', 'Nox', 'Oren', 'Pia', 'Quill', 'Rhea', 'Sol', 'Tam', 'Uma', 'Vex', 'Wren', 'Yara', 'Zed']

/** A room of a hull plan, in tiles, and the system it holds if any. */
export type RoomPlan = { x: number; y: number; w: number; h: number; system?: SystemId }
export type HullPlan = { rooms: RoomPlan[]; doors: [number, number][] }

/** The ark: a long hull with the engines aft (left) and the helm at the nose (right). */
export const ARK: HullPlan = {
  rooms: [
    { x: 0, y: 1, w: 2, h: 2, system: 'engines' }, // 0
    { x: 2, y: 0, w: 2, h: 1, system: 'oxygen' }, // 1
    { x: 2, y: 1, w: 2, h: 2 }, // 2 the seed vault, the middle of the ship
    { x: 2, y: 3, w: 2, h: 1, system: 'medbay' }, // 3
    { x: 4, y: 0, w: 2, h: 1, system: 'weapons' }, // 4
    { x: 4, y: 1, w: 2, h: 2, system: 'shields' }, // 5
    { x: 4, y: 3, w: 2, h: 1 }, // 6 the hold
    { x: 6, y: 1, w: 1, h: 2, system: 'helm' }, // 7
  ],
  doors: [[0, 2], [1, 2], [3, 2], [2, 5], [5, 4], [5, 6], [5, 7], [1, 4], [3, 6]],
}

export type FoeId = 'skiff' | 'reaver' | 'drone' | 'cutter' | 'tithe' | 'warden'
export type FoePlan = {
  hull: HullPlan
  /** Hull points at the first sector; more in later ones. */
  hp: number
  /** System levels at the first sector. */
  systems: Partial<Record<SystemId, number>>
  weapons: WeaponId[]
  /** Scrap it leaves when beaten, before the sector's bonus. */
  scrap: number
  /** Whether it tries to run when badly hurt. */
  flees?: boolean
  /** The last foe: grows angrier at half its hull. */
  boss?: boolean
  color: string
}

const SMALL: HullPlan = {
  rooms: [
    { x: 0, y: 0, w: 2, h: 1, system: 'engines' },
    { x: 0, y: 1, w: 2, h: 1, system: 'oxygen' },
    { x: 2, y: 0, w: 2, h: 2, system: 'shields' },
    { x: 4, y: 0, w: 1, h: 1, system: 'weapons' },
    { x: 4, y: 1, w: 1, h: 1, system: 'helm' },
  ],
  doors: [[0, 2], [1, 2], [2, 3], [2, 4]],
}
const WEDGE: HullPlan = {
  rooms: [
    { x: 0, y: 1, w: 1, h: 2, system: 'engines' },
    { x: 1, y: 0, w: 2, h: 1, system: 'weapons' },
    { x: 1, y: 1, w: 2, h: 2, system: 'shields' },
    { x: 1, y: 3, w: 2, h: 1, system: 'oxygen' },
    { x: 3, y: 1, w: 1, h: 2, system: 'helm' },
  ],
  doors: [[0, 2], [1, 2], [3, 2], [2, 4]],
}
const LONG: HullPlan = {
  rooms: [
    { x: 0, y: 1, w: 2, h: 2, system: 'engines' },
    { x: 2, y: 0, w: 2, h: 1, system: 'oxygen' },
    { x: 2, y: 1, w: 2, h: 2, system: 'medbay' },
    { x: 2, y: 3, w: 2, h: 1 },
    { x: 4, y: 0, w: 2, h: 2, system: 'weapons' },
    { x: 4, y: 2, w: 2, h: 2, system: 'shields' },
    { x: 6, y: 1, w: 1, h: 2, system: 'helm' },
  ],
  doors: [[0, 2], [1, 2], [3, 2], [2, 4], [2, 5], [4, 6], [5, 6], [3, 5]],
}
const FORT: HullPlan = {
  rooms: [
    { x: 0, y: 1, w: 2, h: 2, system: 'engines' },
    { x: 2, y: 0, w: 2, h: 2, system: 'weapons' },
    { x: 2, y: 2, w: 2, h: 2, system: 'oxygen' },
    { x: 4, y: 1, w: 2, h: 2, system: 'shields' },
    { x: 6, y: 0, w: 2, h: 2, system: 'medbay' },
    { x: 6, y: 2, w: 2, h: 2 },
    { x: 8, y: 1, w: 1, h: 2, system: 'helm' },
  ],
  doors: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6]],
}

export const FOES: Record<FoeId, FoePlan> = {
  skiff: { hull: SMALL, hp: 8, systems: { shields: 0, engines: 1, weapons: 2, oxygen: 1, helm: 1 }, weapons: ['pulse'], scrap: 14, flees: true, color: '#c0563f' },
  reaver: { hull: WEDGE, hp: 10, systems: { shields: 2, engines: 2, weapons: 2, oxygen: 1, helm: 1 }, weapons: ['pulse', 'heavy'], scrap: 18, flees: true, color: '#d9762b' },
  drone: { hull: SMALL, hp: 8, systems: { shields: 2, engines: 3, weapons: 3, oxygen: 1, helm: 1 }, weapons: ['burst'], scrap: 16, color: '#6f7d8c' },
  cutter: { hull: WEDGE, hp: 12, systems: { shields: 2, engines: 2, weapons: 3, oxygen: 1, helm: 1 }, weapons: ['missile', 'pulse'], scrap: 22, flees: true, color: '#8a4fbf' },
  tithe: { hull: LONG, hp: 14, systems: { shields: 4, engines: 2, weapons: 4, oxygen: 1, medbay: 1, helm: 1 }, weapons: ['heavy', 'burst'], scrap: 28, color: '#3f6fc0' },
  warden: { hull: FORT, hp: 30, systems: { shields: 6, engines: 2, weapons: 7, oxygen: 2, medbay: 2, helm: 2 }, weapons: ['burst', 'missile', 'heavy', 'lance'], scrap: 0, boss: true, color: '#2a3550' },
}

/** Who may be met in each sector (1–5). */
export const SECTOR_FOES: readonly FoeId[][] = [
  ['skiff', 'skiff', 'reaver'],
  ['skiff', 'reaver', 'drone'],
  ['reaver', 'drone', 'cutter'],
  ['drone', 'cutter', 'tithe'],
  ['cutter', 'tithe', 'tithe'],
]

/** A thing met at a beacon, with two answers; what each brings is drawn in logic.ts. */
export type EventId = 'derelict' | 'refugees' | 'asteroids' | 'trader' | 'distress' | 'nebula' | 'probe' | 'shrine' | 'smugglers' | 'wreckfield'
export const EVENT_IDS: EventId[] = ['derelict', 'refugees', 'asteroids', 'trader', 'distress', 'nebula', 'probe', 'shrine', 'smugglers', 'wreckfield']
export const EVENT_ICON: Record<EventId, string> = {
  derelict: '🛰️',
  refugees: '👪',
  asteroids: '🪨',
  trader: '🧳',
  distress: '🆘',
  nebula: '🌫️',
  probe: '📡',
  shrine: '🗿',
  smugglers: '🏴',
  wreckfield: '🧩',
}
