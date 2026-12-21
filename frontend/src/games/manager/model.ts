import { Random } from '../random'
import type { Level } from '../registry'
import { clubName, COLORS, COUNTRIES, surname, towns, type Country, type Nation } from './names'

/*
 * The football manager's world: clubs in three leagues and some amateur clubs (who play in the cup
 * only), their players, and the career of the one the player manages. Everything is plain data, kept
 * as it is on the device; money is counted in thousands.
 */

export type Pos = 'GK' | 'DF' | 'MF' | 'FW'
export const POSITIONS: readonly Pos[] = ['GK', 'DF', 'MF', 'FW']

/** A player's stats, 1–99: keeping, defending, passing, shooting, physique. */
export type Stat = 0 | 1 | 2 | 3 | 4
export const STATS = ['gk', 'df', 'pa', 'sh', 'ph'] as const

/** What makes a player different: hurts easily, lifts the others, trains hard, trains little. */
export type Trait = 'glass' | 'leader' | 'pro' | 'lazy'

/** The part in the team a contract promises him: key player, starter, rotation, back-up. */
export type Status = 'key' | 'first' | 'rotation' | 'backup'
export const STATUSES: readonly Status[] = ['key', 'first', 'rotation', 'backup']

/** The terms of a contract, offered or asked: wage a week, seasons, signing fee, part, release clause (0 none), bonus per goal. */
export type Terms = { wage: number; years: number; signOn: number; status: Status; clause: number; goalBonus: number }

/** A transfer agreed outside a window: done when the next one opens. */
export type Pending = { player: number; seller: number; fee: number; sellOn: number; terms: Terms }

export type Player = {
  id: number
  name: string
  /** His nation, whose team may call him up for a summer tournament. */
  nat: Nation
  pos: Pos
  age: number
  st: number[]
  /** The overall he may reach at his best; hidden unless a scout looks. */
  pot: number
  /** The age he grows until, about 26; after it he holds, then fades. */
  peak: number
  trait?: Trait
  /** Fitness 0–100: tired players play worse and get hurt more. */
  fit: number
  /** Morale −3…3. */
  form: number
  /** Weeks out injured. */
  inj: number
  /** League matches he is banned for (play-offs too). */
  ban: number
  /** Yellow cards in the league this season; every fifth makes a ban. */
  yel: number
  /** In the domestic cup: yellow cards this season (every second makes a ban) and cup matches banned. */
  cyel?: number
  cban?: number
  /** In the continental cup: yellow cards (every third makes a ban) and matches banned. */
  xyel?: number
  xban?: number
  club: number
  /** Wage per week, in thousands. */
  wage: number
  /** Seasons of contract left, this one included. */
  con: number
  /** This season: appearances, goals, and the sum of ratings (for an average). */
  apps: number
  goals: number
  rating: number
  /** What his contract with the career's club holds besides the wage: his promised part, a release clause, a bonus per goal. */
  status?: Status
  clause?: number
  goalBonus?: number
  /** His old club's share of a later sale, in percent. */
  sellOn?: { club: number; pct: number }
  /** Matches in a row he sat out against his promised part. */
  snub?: number
}

export type Club = {
  id: number
  name: string
  short: string
  town: string
  colors: readonly [string, string]
  /** 0 the top league, 1, 2 the third; 3 amateurs, who play in the cup only. */
  tier: number
  /** How known it is, 1–100: draws players, sponsors and crowds. */
  rep: number
  cap: number
  /** For a club abroad, kept without players: how strong its eleven is. */
  power?: number
}

/** The tiers' football and money: how good their players are, what television, sponsors and tickets bring. */
export const TIERS = [
  { strength: 70, cap: 38000, tv: 210, sponsor: 120, ticket: 0.024, rep: 80 },
  { strength: 60, cap: 18000, tv: 75, sponsor: 48, ticket: 0.018, rep: 55 },
  { strength: 51, cap: 8000, tv: 12, sponsor: 20, ticket: 0.011, rep: 35 },
  { strength: 42, cap: 2500, tv: 0, sponsor: 6, ticket: 0.01, rep: 15 },
] as const
/**
 * A play-off tie's side: the club [up] places from the bottom of the upper tier, the club [low]
 * places from the top of the lower tier, or the winner of another tie; a tie has one or two legs.
 */
export type Seat = { up: number } | { low: number } | { tie: readonly [Seat, Seat]; legs: 1 | 2 }
type Tie = Extract<Seat, { tie: unknown }>
const tie = (a: Seat, b: Seat, legs: 1 | 2 = 2): Tie => ({ tie: [a, b], legs })
const up = (place: number): Seat => ({ up: place })
const low = (place: number): Seat => ({ low: place })
/** Third to sixth: two semi-finals over two legs, one final. */
const fourToOne = (): Tie => tie(tie(low(3), low(6)), tie(low(4), low(5)), 1)

/**
 * Between two tiers: how many go [down] and [up] directly, and the play-offs, each of whose finals
 * sends its winner to the upper tier (or keeps it there); an upper club that loses goes down. As
 * many clubs leave a tier as join it: down + upper clubs in the play-offs = up + finals.
 */
export type Line = { down: number; up: number; playoffs?: readonly Tie[] }

/**
 * Each country's leagues as big as the real ones (a split third tier counts as one group of it), and
 * the moves between them, play-offs included, as they are played there. The third tier's last two
 * always make way for amateurs.
 */
export const LEAGUES: Record<Country, { sizes: readonly [number, number, number]; lines: readonly [Line, Line] }> = {
  en: { sizes: [20, 24, 24], lines: [{ down: 3, up: 2, playoffs: [fourToOne()] }, { down: 3, up: 2, playoffs: [fourToOne()] }] },
  de: { sizes: [18, 18, 20], lines: [{ down: 2, up: 2, playoffs: [tie(up(3), low(3))] }, { down: 2, up: 2, playoffs: [tie(up(3), low(3))] }] },
  es: { sizes: [20, 22, 20], lines: [{ down: 3, up: 2, playoffs: [fourToOne()] }, { down: 4, up: 2, playoffs: [tie(low(3), low(6)), tie(low(4), low(5))] }] },
  it: { sizes: [20, 20, 20], lines: [{ down: 3, up: 2, playoffs: [fourToOne()] }, { down: 3, up: 3, playoffs: [tie(tie(low(4), low(7)), tie(low(5), low(6))), tie(up(5), up(4))] }] },
  fr: { sizes: [18, 18, 18], lines: [{ down: 2, up: 2, playoffs: [tie(up(3), tie(low(3), tie(low(4), low(5), 1), 1))] }, { down: 2, up: 2, playoffs: [tie(up(3), low(3))] }] },
  nl: { sizes: [18, 20, 18], lines: [{ down: 2, up: 2, playoffs: [tie(tie(up(3), low(5)), tie(low(3), low(4)))] }, { down: 2, up: 2 }] },
  pt: { sizes: [18, 18, 20], lines: [{ down: 2, up: 2, playoffs: [tie(up(3), low(3))] }, { down: 2, up: 2, playoffs: [tie(up(3), low(3))] }] },
}
export const AMATEURS = 10
/** The domestic cup's field: six rounds. */
export const CUP_FIELD = 64

// ---- Players ----

/** How much each stat counts at each position. */
const WEIGHTS: Record<Pos, readonly number[]> = {
  GK: [0.8, 0.05, 0.08, 0, 0.07],
  DF: [0, 0.6, 0.18, 0.02, 0.2],
  MF: [0, 0.15, 0.5, 0.15, 0.2],
  FW: [0, 0.02, 0.2, 0.6, 0.18],
}

/** How good [player] is at [pos]: his own position counts fully, another less. */
export function ratingAt(player: Player, pos: Pos = player.pos): number {
  const raw = WEIGHTS[pos].reduce((sum, weight, stat) => sum + weight * player.st[stat]!, 0)
  return pos === player.pos ? raw : raw * (player.pos === 'GK' || pos === 'GK' ? 0.55 : 0.9)
}
export const overall = (player: Player) => Math.round(ratingAt(player))

/** Wage per week for an overall, in thousands. */
export const wageFor = (ovr: number) => Math.max(0.5, Math.round(2.2 * Math.pow(1.11, ovr - 51) * 10) / 10)

/** What a club pays for him, in thousands: young players with room to grow cost more. */
export function valueOf(player: Player): number {
  const ovr = overall(player)
  const age = player.age <= 21 ? 1.4 + Math.max(0, player.pot - ovr) / 30 : player.age <= 25 ? 1.2 : player.age <= 29 ? 1 : player.age <= 31 ? 0.7 : 0.4
  return Math.max(10, Math.round((120 * Math.pow(1.13, ovr - 50) * age) / 5) * 5)
}

const clampStat = (value: number) => Math.max(1, Math.min(99, Math.round(value)))

/** A new player of [pos], [age] and about [target] overall. */
export function makePlayer(random: Random, country: Country, id: number, pos: Pos, age: number, target: number, club: number): Player {
  const roll0 = random.next()
  const nat: Nation = roll0 < 0.82 ? country : roll0 < 0.92 ? random.pick(COUNTRIES.filter((other) => other !== country)) : 'xx'
  const st = STATS.map((_, stat) => {
    const weight = WEIGHTS[pos][stat]!
    if (stat === 0 && pos !== 'GK') return random.between(5, 22)
    if (pos === 'GK' && stat === 3) return random.between(8, 25)
    return weight >= 0.15 ? target + random.between(-5, 6) : target - random.between(4, 16)
  })
  const player: Player = {
    id, name: surname(nat, random), nat, pos, age, st: st.map(clampStat), pot: 0, peak: 24 + random.int(3) + random.int(3),
    fit: random.between(85, 100), form: 0, inj: 0, ban: 0, yel: 0, club, wage: 0, con: random.between(1, 4), apps: 0, goals: 0, rating: 0,
  }
  // Brings the overall to the target, through the stats that count.
  const off = target - ratingAt(player)
  player.st = player.st.map((value, stat) => clampStat(value + (WEIGHTS[pos][stat]! >= 0.15 ? off * 1.1 : 0)))
  const ovr = overall(player)
  const room = age <= 23 ? Math.max(2, (24 - age) * 2.4) : 3
  player.pot = Math.min(97, Math.round(ovr + random.next() * random.next() * room * 2 + (age <= 23 ? 2 : 0)))
  const roll = random.next()
  player.trait = roll < 0.07 ? 'glass' : roll < 0.12 ? 'leader' : roll < 0.18 ? 'pro' : roll < 0.23 ? 'lazy' : undefined
  player.wage = wageFor(ovr)
  return player
}

/** A squad's make-up: keepers, defenders, midfielders, forwards. */
const SQUAD: readonly [Pos, number][] = [['GK', 3], ['DF', 8], ['MF', 8], ['FW', 5]]

function squadAge(random: Random) {
  return Math.min(35, 18 + random.int(6) + random.int(6) + random.int(5))
}

// ---- Formations and line-ups ----

export const FORMATIONS = {
  '4-4-2': [4, 4, 2],
  '4-3-3': [4, 3, 3],
  '4-5-1': [4, 5, 1],
  '3-5-2': [3, 5, 2],
  '3-4-3': [3, 4, 3],
  '5-3-2': [5, 3, 2],
} as const satisfies Record<string, readonly [number, number, number]>
export type Formation = keyof typeof FORMATIONS
export const FORMATION_NAMES = Object.keys(FORMATIONS) as Formation[]

/** The positions of a formation's eleven places, the keeper first. */
export function slotsOf(formation: Formation): Pos[] {
  const [df, mf, fw] = FORMATIONS[formation]
  return ['GK', ...Array<Pos>(df).fill('DF'), ...Array<Pos>(mf).fill('MF'), ...Array<Pos>(fw).fill('FW')]
}

/** The competitions cards count in apart: the league (with its play-offs), the cup, the continental cup. */
export type Comp = 'league' | 'cup' | 'cont'
export const compOf = (kind: 'league' | 'cup' | 'cont' | 'playoff'): Comp => (kind === 'cup' ? 'cup' : kind === 'cont' ? 'cont' : 'league')
/** Yellow cards that make a ban, in each competition: every fifth in the league, every second in the cup, every third abroad. */
export const YELLOW_LIMIT: Record<Comp, number> = { league: 5, cup: 2, cont: 3 }
/** The matches [player] is banned for in [comp]. */
export const banIn = (player: Player, comp: Comp) => (comp === 'league' ? player.ban : comp === 'cup' ? player.cban ?? 0 : player.xban ?? 0)
/** The yellow cards [player] has in [comp] this season. */
export const yellowsIn = (player: Player, comp: Comp) => (comp === 'league' ? player.yel : comp === 'cup' ? player.cyel ?? 0 : player.xyel ?? 0)
export function setBan(player: Player, comp: Comp, matches: number) {
  if (comp === 'league') player.ban = matches
  else if (comp === 'cup') player.cban = matches
  else player.xban = matches
}
export function addYellow(player: Player, comp: Comp): number {
  const count = yellowsIn(player, comp) + 1
  if (comp === 'league') player.yel = count
  else if (comp === 'cup') player.cyel = count
  else player.xyel = count
  return count
}
/** Whether [player] can play a match of [comp]: not hurt, not banned in it. */
export const available = (player: Player, comp: Comp = 'league') => player.inj === 0 && banIn(player, comp) === 0

/** The best eleven of [squad] for [formation], fit ones preferred: the places' player ids, 0 where none is left. */
export function bestEleven(squad: readonly Player[], formation: Formation, comp: Comp = 'league'): number[] {
  const slots = slotsOf(formation)
  const free = squad.filter((player) => available(player, comp))
  const used = new Set<number>()
  const score = (player: Player, pos: Pos) => ratingAt(player, pos) * (0.55 + 0.45 * (player.fit / 100))
  return slots.map((pos) => {
    let best: Player | undefined
    for (const player of free) if (!used.has(player.id) && (!best || score(player, pos) > score(best, pos))) best = player
    if (!best) return 0
    used.add(best.id)
    return best.id
  })
}

/** The best seven left for the bench: a keeper first if there is one. */
export function bestBench(squad: readonly Player[], eleven: readonly number[], comp: Comp = 'league'): number[] {
  const left = squad.filter((player) => available(player, comp) && !eleven.includes(player.id)).sort((a, b) => overall(b) - overall(a))
  const keeper = left.find((player) => player.pos === 'GK')
  return [...(keeper ? [keeper] : []), ...left.filter((player) => player !== keeper)].slice(0, 7).map((player) => player.id)
}

export type Mentality = 0 | 1 | 2

/** A side's strength in its lines, from who plays where, how fit and in what mood. */
export type Strength = { gk: number; def: number; mid: number; att: number }

export function strengthOf(players: readonly (Player | undefined)[], slots: readonly Pos[], mentality: Mentality = 1, familiarity = 100, home = false): Strength {
  const lines: Record<Pos, number[]> = { GK: [], DF: [], MF: [], FW: [] }
  let leaders = 0
  slots.forEach((pos, index) => {
    const player = players[index]
    if (player?.trait === 'leader') leaders++
    lines[pos].push(player ? ratingAt(player, pos) * (0.62 + 0.38 * (player.fit / 100)) * (1 + player.form * 0.012) : 15)
  })
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
  const mean = (weighted: [number[], number][]) => {
    const total = weighted.reduce((acc, [values, weight]) => acc + sum(values) * weight, 0)
    const count = weighted.reduce((acc, [values, weight]) => acc + values.length * weight, 0)
    return count ? total / count : 15
  }
  const n = (pos: Pos) => lines[pos].length
  const all = (1 + Math.min(2, leaders) * 0.015) * (0.94 + 0.06 * (familiarity / 100)) * (home ? 1.04 : 1)
  const tilt = [[0.92, 1.07], [1, 1], [1.08, 0.93]][mentality]!
  return {
    gk: mean([[lines.GK, 1]]) * all,
    def: mean([[lines.DF, 1], [lines.MF, 0.3]]) * (1 + (n('DF') - 4) * 0.06) * tilt[1]! * all,
    mid: mean([[lines.MF, 1], [lines.DF, 0.2], [lines.FW, 0.2]]) * (1 + (n('MF') - 4) * 0.06) * all,
    att: mean([[lines.FW, 1], [lines.MF, 0.35]]) * (1 + (n('FW') - 2) * 0.08) * tilt[0]! * all,
  }
}

/** How strong a club's best eleven is, one number: for the board's hopes and the bookmakers. */
export function clubPower(squad: readonly Player[]): number {
  const eleven = bestEleven(squad, '4-4-2')
  const players = eleven.map((id) => squad.find((player) => player.id === id))
  const strength = strengthOf(players, slotsOf('4-4-2'))
  return (strength.gk + strength.def * 1.3 + strength.mid * 1.3 + strength.att * 1.2) / 4.8
}

// ---- The career ----

export type Facility = 'stands' | 'board' | 'training' | 'medical' | 'youth' | 'shop' | 'vip'
export const FACILITIES: readonly Facility[] = ['stands', 'board', 'training', 'medical', 'youth', 'shop', 'vip']
/** The levels a facility can reach, what each costs (thousands) and how many weeks it takes. */
export const BUILDS: Record<Facility, { cost: readonly number[]; weeks: readonly number[] }> = {
  stands: { cost: [0, 1200, 2600, 5200, 9500, 17000, 30000], weeks: [0, 5, 6, 8, 10, 12, 14] },
  board: { cost: [0, 150, 650, 2000], weeks: [0, 2, 3, 4] },
  training: { cost: [0, 300, 900, 2500], weeks: [0, 3, 4, 6] },
  medical: { cost: [0, 250, 800, 2000], weeks: [0, 3, 4, 5] },
  youth: { cost: [0, 350, 1000, 2600], weeks: [0, 4, 5, 6] },
  shop: { cost: [0, 200, 700, 1800], weeks: [0, 2, 3, 4] },
  vip: { cost: [0, 500, 1500, 4000], weeks: [0, 4, 5, 7] },
}
/** The seats each level of the stands holds. */
export const CAPACITY = [6000, 9500, 15000, 22000, 32000, 45000, 62000]
/** The stands' level a club of [cap] seats has. */
export const standsFor = (cap: number) => Math.max(0, CAPACITY.filter((seats) => seats <= cap).length - 1)

export type Role = 'assistant' | 'fitness' | 'physio' | 'scout'
export const ROLES: readonly Role[] = ['assistant', 'fitness', 'physio', 'scout']
export type Staff = { name: string; level: number; wage: number }
/** A co-trainer's wage for a level, in thousands a week. */
export const staffWage = (level: number) => [0, 0.8, 1.6, 3, 5.5, 9][level]!

export type Intensity = 0 | 1 | 2
export type Focus = 'balanced' | 'fitness' | 'defence' | 'attack' | 'passing' | 'tactics'
export const FOCUSES: readonly Focus[] = ['balanced', 'fitness', 'defence', 'attack', 'passing', 'tactics']
export type Ticket = 0 | 1 | 2

/** What the manager promised the fans for the season. */
export type Pledge = 'attack' | 'youth' | 'fortress'
export const PLEDGES: readonly Pledge[] = ['attack', 'youth', 'fortress']

/** A day of the calendar: a league week (the round each tier plays, −1 for a free week) or a cup round. */
export type Day = { kind: 'league' | 'cup' | 'cont' | 'playoff'; round: number; play?: number[] }

/**
 * A play-off tie as it is played: between line [line]'s tiers, its sides (once known, the better
 * placed first, who plays the second leg at home), the goals of each leg from the sides' view, the
 * day of the play-offs it starts on, and who went through.
 */
export type PlayoffTie = {
  id: number
  line: number
  seats: [PlayoffSeat, PlayoffSeat]
  clubs?: [number, number]
  legs: 1 | 2
  start: number
  goals: [number, number][]
  pens?: [number, number]
  winner?: number
  /** 0 a final, 1 a semi-final, 2 a first round; 3 a play-out of two upper clubs. */
  stage: number
  final: boolean
}
export type PlayoffSeat = { up: number } | { low: number } | { winner: number }

/** A match the career's club played, as it is shown after it. */
export type Report = {
  day: number
  kind: Day['kind']
  home: number
  away: number
  score: [number, number]
  /** Penalties after a cup draw. */
  pens?: [number, number]
  /** After a second leg: both legs together. */
  agg?: [number, number]
  attendance: number
  income: number
  scorers: { id: number; name: string; minute: number; side: 0 | 1 }[]
  ratings: { id: number; rating: number }[]
}

/** An article in the local paper: what it is about, where it leads (a player's card or a screen), the answers the manager may give once. */
export type Article = {
  id: number
  key: string
  week: number
  params: Record<string, string | number>
  /** The player it is about: his card opens from it. */
  player?: number
  action?: 'player' | 'office' | 'squad' | 'tactics' | 'training' | 'club' | 'table' | 'market'
  reactions?: string[]
  reacted?: string
  tone: 'good' | 'bad' | 'neutral'
}

/** A message on the desk: a decision to make ([event]) or news to read. */
export type Note = {
  id: number
  key: string
  params?: Record<string, string | number>
  /** An event's choices, by key; chosen once. */
  choices?: string[]
  /** What the event is about: a player, a club, an amount. */
  data?: Record<string, number>
  week: number
}

export type SeasonRecord = { season: number; tier: number; rank: number; cup: number; goal: number; met: boolean; club: number }

export type Career = {
  v: 1
  country: Country
  level: Level
  seed: string
  clubId: number
  season: number
  /** The calendar's day next to play; -1 before the season (goals still to set). */
  day: number
  /** Every step, the week counted on from the career's start: notes are dated by it. */
  week: number
  money: number
  clubs: Club[]
  players: Player[]
  nextId: number
  /** Each league's clubs this season, in the order the fixtures are made from. */
  leagues: number[][]
  /** Each league's results, by round, in the order of the fixtures: [home goals, away goals]. */
  results: [number, number][][][]
  /** The clubs still in the cup, and each cup round's ties as they were played: [home, away, winner]. */
  cup: { alive: number[]; ties: [number, number, number][][] }
  facilities: Record<Facility, number>
  build?: { facility: Facility; weeks: number }
  staff: Partial<Record<Role, Staff>>
  /** Co-trainers to hire this week, three per role. */
  candidates: Partial<Record<Role, Staff[]>>
  training: { intensity: Intensity; focus: Focus }
  tactics: { formation: Formation; mentality: Mentality; eleven: number[]; bench: number[]; familiarity: number; auto: boolean }
  ticket: Ticket
  /** Fans' mood and the board's confidence, 0–100. */
  fans: number
  board: number
  /** This season: the league place the board expects, the cup round, what the manager promised the fans. */
  goal?: { rank: number; cup: number; pledge: Pledge; bonus: number }
  sponsor?: { weekly: number; name: string; perWin: number }
  notes: Note[]
  nextNote: number
  /** Players for sale elsewhere this week, and the career's own players put on the list. */
  market: number[]
  listed: number[]
  /** Money in and out this season, by kind. */
  ledger: Record<string, number>
  lastWeek: Record<string, number>
  history: SeasonRecord[]
  report?: Report
  /** Weeks the money has been in the red. */
  debtWeeks: number
  /** The job is gone: the board sacked the manager; offers from other clubs, if any. */
  sacked?: { offers: number[] }
  /** Trophies won: leagues, cups, continental cups, promotions. */
  honours: { leagues: number; cups: number; continental: number; promotions: number }
  /** The clubs of the other countries, kept without players: their tiers, fame and strength. */
  foreign: Partial<Record<Country, Club[]>>
  /** The manager's name in football, 0–100: what clubs offer him a job for. */
  rep: number
  /** The continental cup: the clubs still in (of every country) and each round's ties. */
  continental: { alive: number[]; ties: [number, number, number][][] }
  /** Players (and their clubs) who broke off talks: by player id, the week they talk again. */
  talks?: Record<string, number>
  /** Transfers agreed outside a window, waiting for the next one. */
  pending?: Pending[]
  /** The wages a week the board allows this season, in thousands. */
  wageBudget?: number
  /** How patient this club's board is: 1 as usual, more is calmer, less is quicker to sack. */
  temper?: number
  /** How freely this club's board allows wages: 1 as usual, more for an owner with deep pockets. */
  purse?: number
  /** The local paper's latest articles, newest first. */
  press?: Article[]
  nextArticle?: number
  /** This season's play-offs, once the league is over; [order] ranks the clubs in them, best first. */
  playoffs?: { season: number; ties: PlayoffTie[]; order: Record<string, number> }
  /** A loan this club pays back: so much a week, for so many weeks more. */
  loan?: { weekly: number; weeks: number }
}

/** What the level changes: money at the start, the board's patience, how good the others are. */
export const LEVEL_RULES: Record<Level, { money: number; patience: number; rivals: number; injuries: number }> = {
  easy: { money: 1.6, patience: 1.4, rivals: -2, injuries: 0.7 },
  medium: { money: 1, patience: 1, rivals: 0, injuries: 1 },
  hard: { money: 0.6, patience: 0.7, rivals: 2, injuries: 1.3 },
}

function shortName(town: string, taken: Set<string>): string {
  const letters = town.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '')
  const tries = [letters.slice(0, 3), letters[0]! + letters.slice(2, 4), letters[0]! + letters[1]! + letters.at(-1)!, letters[0]! + letters.slice(3, 5)]
  const found = tries.find((name) => name.length === 3 && !taken.has(name)) ?? `${letters.slice(0, 2)}${taken.size % 10}`
  taken.add(found)
  return found
}

/** A world for [seed]: clubs, their players and the leagues, before the career's club is chosen. */
export function makeWorld(seed: string, level: Level, country: Country, firstId = 0): Pick<Career, 'clubs' | 'players' | 'nextId' | 'leagues'> {
  const random = new Random(seed, `manager|${country}|world`)
  const rules = LEVEL_RULES[level]
  const sizes = LEAGUES[country].sizes
  const leagueClubs = sizes[0] + sizes[1] + sizes[2]
  const pool = random.shuffle(towns(country)).slice(0, leagueClubs + AMATEURS)
  const taken = new Set<string>()
  const clubs: Club[] = []
  const players: Player[] = []
  let nextId = 1
  pool.forEach((town, index) => {
    const tier = index < sizes[0] ? 0 : index < sizes[0] + sizes[1] ? 1 : index < leagueClubs ? 2 : 3
    const base = TIERS[tier]!
    // Within a league, some are big and some small: from about −6 to +6 strength.
    const first = [0, sizes[0], sizes[0] + sizes[1], leagueClubs][tier]!
    const size = tier < 3 ? sizes[tier as 0 | 1 | 2] : AMATEURS
    const edge = ((index - first) / (size - 1)) * -9 + 4.5 + random.between(-1, 1)
    const club: Club = {
      id: COUNTRIES.indexOf(country) * 1000 + index + 1, name: clubName(country, town, random), short: shortName(town.name, taken), town: town.name,
      colors: COLORS[random.int(COLORS.length)]!, tier, rep: Math.round(base.rep + edge * 2), cap: Math.round((base.cap * (1 + edge / 14)) / 500) * 500,
    }
    clubs.push(club)
    const target = base.strength + edge + (tier < 3 ? rules.rivals : 0)
    for (const [pos, count] of SQUAD) for (let i = 0; i < count; i++) players.push(makePlayer(random, country, firstId + nextId++, pos, squadAge(random), target + random.between(-5, 4), club.id))
  })
  const leagues = [0, 1, 2].map((tier) => clubs.filter((club) => club.tier === tier).map((club) => club.id))
  return { clubs, players, nextId: firstId + nextId, leagues }
}

/** The club a career begins with unless another is chosen: the smallest of the third league. */
export const startingClub = (clubs: readonly Club[]): Club => clubs.filter((club) => club.tier === 2).reduce((a, b) => (b.rep < a.rep ? b : a))

export const squadOf = (career: Pick<Career, 'players'>, club: number) => career.players.filter((player) => player.club === club)
/** A club of the career's country, or one abroad. */
export const clubById = (career: Pick<Career, 'clubs'> & Partial<Pick<Career, 'foreign'>>, id: number): Club =>
  career.clubs.find((club) => club.id === id) ?? career.foreign?.[countryOfClub(id)]?.find((club) => club.id === id) ?? career.clubs[0]!
/** The country a club is in: its id tells. */
export const countryOfClub = (id: number): Country => COUNTRIES[Math.floor(id / 1000)] ?? 'en'
export const playerById = (career: Pick<Career, 'players'>, id: number) => career.players.find((player) => player.id === id)
