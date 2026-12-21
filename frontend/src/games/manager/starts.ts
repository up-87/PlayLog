import type { Level } from '../registry'
import { CAPACITY, clubPower, makeWorld, overall, standsFor, startingClub, type Career, type Club, type Player } from './model'
import type { Country } from './names'
import { budgetFor, budgetForWages, newCareer, pickTeam } from './season'

/*
 * The clubs a career can start at: in every country six of them, each in its own setting (a small
 * club with a calm board, a youth academy, a fallen big club with a loan, a club an investor bought,
 * a top-flight club fighting to stay up, the biggest club of the land). Which club it is depends on
 * the world dealt; what makes it different is set here, on top of the club as it is.
 */

export type StartKind = 'underdog' | 'academy' | 'investor' | 'fallen' | 'survival' | 'giant'
export const START_KINDS: readonly StartKind[] = ['underdog', 'academy', 'investor', 'fallen', 'survival', 'giant']

type Rules = {
  /** The money at the start, against the club's usual. */
  money: number
  fans: number
  board: number
  /** The board's patience: 1 usual, more calmer. */
  temper: number
  /** Levels of stands, youth, training and medical facilities added. */
  stands?: number
  youth?: number
  training?: number
  medical?: number
  /** How freely the board allows wages: 1 usual. */
  purse?: number
  /** Fame added. */
  rep?: number
  /** A loan a week, as a share of the club's usual money, paid for [loanWeeks]. */
  loan?: number
  loanWeeks?: number
  squad?: 'young' | 'old' | 'gloomy'
}

export const START_RULES: Record<StartKind, Rules> = {
  underdog: { money: 1, fans: 70, board: 72, temper: 1.35 },
  academy: { money: 0.6, fans: 55, board: 62, temper: 1.2, youth: 3, training: 1, squad: 'young' },
  investor: { money: 4, fans: 35, board: 50, temper: 0.75, purse: 1.6, training: 1, medical: 1 },
  fallen: { money: 0.4, fans: 66, board: 48, temper: 0.85, stands: 2, rep: 15, loan: 0.025, loanWeeks: 60, squad: 'old' },
  survival: { money: 0.7, fans: 45, board: 55, temper: 1.1, squad: 'gloomy' },
  giant: { money: 1.3, fans: 78, board: 55, temper: 0.6, youth: 1 },
}

/** The club of each setting in a world: by tier and fame, never the same club twice. */
export function startClubs(clubs: readonly Club[]): Record<StartKind, Club> {
  const byRep = (tier: number) => clubs.filter((club) => club.tier === tier).sort((a, b) => a.rep - b.rep || a.id - b.id)
  const [third, second, top] = [byRep(2), byRep(1), byRep(0)]
  const underdog = startingClub(clubs)
  return {
    underdog,
    academy: third.filter((club) => club !== underdog)[Math.floor(third.length / 3)]!,
    investor: second[2]!,
    fallen: second.at(-1)!,
    survival: top[0]!,
    giant: top.at(-1)!,
  }
}

/** What a setting looks like before the career starts: its club, money, seats, crowd, patience, youth, loan. */
export type StartPreview = {
  kind: StartKind
  club: Club
  power: number
  money: number
  seats: number
  fans: number
  /** The board's patience, 1–5. */
  patience: number
  youth: number
  loan?: { weekly: number; weeks: number }
}

export function startPreviews(seed: string, level: Level, country: Country): StartPreview[] {
  const world = makeWorld(seed, level, country)
  const clubs = startClubs(world.clubs)
  return START_KINDS.map((kind) => {
    const rules = START_RULES[kind]
    const club = clubs[kind]
    const shaped = { ...club, rep: club.rep + (rules.rep ?? 0) }
    const usual = budgetFor(shaped, level)
    const stands = Math.min(CAPACITY.length - 1, standsFor(club.cap) + (rules.stands ?? 0))
    return {
      kind,
      club,
      power: clubPower(world.players.filter((player) => player.club === club.id)),
      money: Math.round((usual * rules.money) / 10) * 10,
      seats: Math.max(club.cap, CAPACITY[stands]!),
      fans: rules.fans,
      patience: Math.max(1, Math.min(5, Math.round((rules.temper - 0.4) / 0.2))),
      youth: Math.min(3, Math.max(0, 2 - club.tier) + (rules.youth ?? 0)),
      loan: rules.loan ? { weekly: Math.round(usual * rules.loan), weeks: rules.loanWeeks! } : undefined,
    }
  })
}

/** A new career at the club of [kind]'s setting, the setting laid over the club. */
export function startCareer(seed: string, level: Level, country: Country, kind: StartKind): Career {
  const career = newCareer(seed, level, country, startClubs(makeWorld(seed, level, country).clubs)[kind].id)
  applyStart(career, kind)
  return career
}

function applyStart(career: Career, kind: StartKind) {
  const rules = START_RULES[kind]
  const club = career.clubs.find((entry) => entry.id === career.clubId)!
  club.rep += rules.rep ?? 0
  const usual = budgetFor(club, career.level)
  career.money = Math.round((usual * rules.money) / 10) * 10
  career.fans = rules.fans
  career.board = rules.board
  career.temper = rules.temper
  career.purse = rules.purse
  const facilities = career.facilities
  if (rules.stands) {
    facilities.stands = Math.min(CAPACITY.length - 1, facilities.stands + rules.stands)
    club.cap = Math.max(club.cap, CAPACITY[facilities.stands]!)
  }
  facilities.youth = Math.min(3, facilities.youth + (rules.youth ?? 0))
  facilities.training = Math.min(3, facilities.training + (rules.training ?? 0))
  facilities.medical = Math.min(3, facilities.medical + (rules.medical ?? 0))
  if (rules.loan) career.loan = { weekly: Math.round(usual * rules.loan), weeks: rules.loanWeeks! }
  const squad = career.players.filter((player) => player.club === club.id)
  for (const player of squad) shapePlayer(player, rules.squad)
  pickTeam(career, true)
  career.wageBudget = budgetForWages(career)
}

/** A young squad: older players years younger, the young ones with room to grow; an old one: older and dearer; a gloomy one: low spirits. */
function shapePlayer(player: Player, squad: Rules['squad']) {
  if (squad === 'young') {
    if (player.age >= 25) player.age = Math.max(19, player.age - 6)
    if (player.age <= 23) player.pot = Math.min(97, Math.max(player.pot, overall(player) + (24 - player.age) * 2 + 3))
    player.peak = Math.max(player.peak, player.age + 1)
  } else if (squad === 'old') {
    if (player.age < 31) player.age += 3
    player.pot = Math.max(overall(player), player.pot - 4)
    player.wage = Math.round(player.wage * 1.3 * 10) / 10
  } else if (squad === 'gloomy') player.form = -2
}
