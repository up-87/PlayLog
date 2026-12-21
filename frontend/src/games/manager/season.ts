import { Random } from '../random'
import type { Level } from '../registry'
import { rollEvent } from './events'
import { quickMatch, ratingsOf, shootout, sideStrength, makeSide, startMatch, type MatchState } from './match'
import {
  AMATEURS, BUILDS, CAPACITY, clubById, clubPower, countryOfClub, CUP_FIELD, LEVEL_RULES, makePlayer, makeWorld, overall, PLEDGES,
  playerById, ROLES, squadOf, staffWage, standsFor, STATUSES, TIERS, valueOf, wageFor, available, bestEleven, bestBench, POSITIONS,
  addYellow, banIn, compOf, setBan, YELLOW_LIMIT, type Comp,
  type Career, type Club, type Day, type Facility, type Report, type Note, type Player, type Pos, type Role, type Staff, type Pledge, type Strength, type Terms,
} from './model'
import { COUNTRIES, surname, type Country, type Nation } from './names'
import { writePress } from './press'
import { buildPlayoffs, finishPlayoffs, linesOf, playoffDays, playoffFixture, playoffMoves, playPlayoffDay } from './playoffs'

/*
 * The season's course: the calendar of league, cup and continental days, each day's matches, and
 * the week around them (training, injuries, money, the board and the fans, the market, events,
 * offers of other jobs), then the season's end: promotion and relegation, a summer tournament of
 * the nations every second year, ageing, and the new season.
 */

// ---- The calendar ----

/** In a season of 34 league weeks the cup rounds come after these weeks, the continental rounds after those; longer seasons stretch them. */
const CUP_AFTER = [2, 7, 13, 19, 25, 30]
const CONT_AFTER = [5, 11, 17, 23, 28]
export const CUP_ROUNDS = CUP_AFTER.length
export const CONT_ROUNDS = CONT_AFTER.length

/**
 * A season's calendar for leagues of these sizes: as many league weeks as the biggest league has
 * rounds; a smaller league leaves some weeks free, spread over the season. [winter] is the winter
 * break's day; [early] and [winterEnd] close the transfer windows.
 */
export type Calendar = { days: readonly Day[]; winter: number; early: number; winterEnd: number }

const calendars = new Map<string, Calendar>()
export function calendarFor(sizes: readonly number[], playoffs = 0): Calendar {
  const key = `${sizes.join(',')}+${playoffs}`
  const known = calendars.get(key)
  if (known) return known
  const weeks = Math.max(...sizes.map((size) => (size - 1) * 2))
  const stretch = (after: number) => Math.round((after * weeks) / 34)
  const cupAfter = CUP_AFTER.map(stretch)
  const contAfter = CONT_AFTER.map(stretch)
  const days: Day[] = []
  const slotDay: number[] = []
  for (let slot = 0; slot < weeks; slot++) {
    slotDay.push(days.length)
    const play = sizes.map((size) => {
      const rounds = (size - 1) * 2
      const from = Math.floor((slot * rounds) / weeks)
      return Math.floor(((slot + 1) * rounds) / weeks) > from ? from : -1
    })
    days.push({ kind: 'league', round: slot, play })
    const cup = cupAfter.indexOf(slot)
    if (cup >= 0) days.push({ kind: 'cup', round: cup })
    const cont = contAfter.indexOf(slot)
    if (cont >= 0) days.push({ kind: 'cont', round: cont })
  }
  for (let round = 0; round < playoffs; round++) days.push({ kind: 'playoff', round })
  const calendar: Calendar = {
    days,
    winter: slotDay[stretch(18)]!,
    early: days.findIndex((day) => day.kind === 'cont'),
    winterEnd: slotDay[stretch(23)]!,
  }
  calendars.set(key, calendar)
  return calendar
}
/** The career's calendar, from its leagues' sizes and its country's play-offs. */
export const calendarOf = (career: Pick<Career, 'leagues' | 'country'>) => calendarFor(career.leagues.map((league) => league.length), playoffDays(career.country))
/** The round [tier] plays on a league [date], if it plays. */
export const roundOf = (date: Day, tier: number): number | undefined => {
  const round = date.play?.[tier] ?? date.round
  return round >= 0 ? round : undefined
}

/** Whether players may be bought and sold on [day]: before the season, its first weeks, and in winter. */
export function marketOpen(career: Pick<Career, 'leagues' | 'day' | 'country'>, day = career.day) {
  const calendar = calendarOf(career)
  return day < calendar.early || (day >= calendar.winter && day < calendar.winterEnd)
}

/** A league's rounds, as pairs of places in its club list: each plays each at home and away. */
export function fixtures(seed: string, season: number, tier: number, n: number): [number, number][][] {
  const order = new Random(seed, `fixtures|${season}|${tier}`).shuffle([...Array(n).keys()])
  const first: [number, number][][] = []
  const ring = order.slice(1)
  for (let round = 0; round < n - 1; round++) {
    const fixed = order[0]!
    const opponent = ring[round % ring.length]!
    const pairs: [number, number][] = [round % 2 ? [fixed, opponent] : [opponent, fixed]]
    for (let k = 1; k < n / 2; k++) {
      const a = ring[(round + k) % ring.length]!
      const b = ring[(round - k + ring.length * 2) % ring.length]!
      pairs.push(k % 2 ? [a, b] : [b, a])
    }
    first.push(pairs)
  }
  return [...first, ...first.map((pairs) => pairs.map(([a, b]) => [b, a] as [number, number]))]
}

const fixtureCache = new Map<string, [number, number][][]>()
/** A league's rounds as club ids. */
export function leagueRounds(career: Pick<Career, 'seed' | 'season' | 'leagues' | 'country'>, tier: number): [number, number][][] {
  const clubs = career.leagues[tier]!
  const key = `${career.seed}|${career.country}|${career.season}|${tier}|${clubs.length}`
  if (!fixtureCache.has(key)) fixtureCache.set(key, fixtures(`${career.seed}${career.country}`, career.season, tier, clubs.length))
  return fixtureCache.get(key)!.map((pairs) => pairs.map(([a, b]) => [clubs[a]!, clubs[b]!] as [number, number]))
}

export type Row = { club: number; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; points: number; form: string[] }

export function standings(career: Career, tier: number): Row[] {
  const rows = new Map<number, Row>(career.leagues[tier]!.map((club) => [club, { club, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, form: [] }]))
  leagueRounds(career, tier).forEach((pairs, round) => {
    const results = career.results[tier]?.[round]
    if (!results) return
    pairs.forEach(([home, away], index) => {
      const result = results[index]
      if (!result) return
      for (const [club, gf, ga] of [[home, result[0], result[1]], [away, result[1], result[0]]] as const) {
        const row = rows.get(club)!
        row.played++
        row.gf += gf
        row.ga += ga
        const outcome = gf > ga ? 'W' : gf < ga ? 'L' : 'D'
        if (outcome === 'W') { row.won++; row.points += 3 } else if (outcome === 'D') { row.drawn++; row.points++ } else row.lost++
        row.form = [...row.form, outcome].slice(-5)
      }
    })
  })
  const name = (id: number) => clubById(career, id).name
  return [...rows.values()].sort((a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || name(a.club).localeCompare(name(b.club)))
}

export const ownClub = (career: Career) => clubById(career, career.clubId)
export const ownTier = (career: Career) => ownClub(career).tier
export const rankOf = (career: Career, club = career.clubId) => {
  const tier = clubById(career, club).tier
  return tier > 2 ? 0 : standings(career, tier).findIndex((row) => row.club === club) + 1
}

/** Pairs [clubs] for a knockout round; in the domestic cup the smaller club plays at home. */
function draw(career: Career, clubs: number[], salt: string): [number, number][] {
  const drawn = new Random(career.seed, salt).shuffle(clubs)
  const ties: [number, number][] = []
  for (let i = 0; i + 1 < drawn.length; i += 2) {
    const [a, b] = [drawn[i]!, drawn[i + 1]!]
    ties.push(clubById(career, a).tier > clubById(career, b).tier ? [a, b] : [b, a])
  }
  return ties
}
export const cupTies = (career: Career, round: number) => draw(career, career.cup.alive, `cup|${career.country}|${career.season}|${round}`)
export const contTies = (career: Career, round: number) => draw(career, career.continental.alive, `cont|${career.season}|${round}`)

/**
 * A match of the career's club. In the play-offs [round] is the stage (0 final, 1 semi-final, 2 first
 * round, 3 play-out), [leg] the leg of two, [carry] the goals of the first leg as [home, away].
 */
export type Fixture = { home: number; away: number; kind: Day['kind']; round: number; leg?: number; carry?: [number, number]; last?: boolean }

/** The career's match on [day], if it has one. */
export function fixtureOn(career: Career, day = career.day): Fixture | undefined {
  const date = calendarOf(career).days[day]
  if (!date) return undefined
  if (date.kind === 'league') {
    const tier = ownTier(career)
    const round = roundOf(date, tier)
    if (round === undefined) return undefined
    const pair = leagueRounds(career, tier)[round]!.find((pair) => pair.includes(career.clubId))
    return pair && { home: pair[0], away: pair[1], kind: 'league', round }
  }
  if (date.kind === 'playoff') {
    const match = playoffFixture(career, date.round)
    return match && { home: match.home, away: match.away, kind: 'playoff', round: match.stage, leg: match.leg, carry: match.carry, last: match.last }
  }
  const field = date.kind === 'cup' ? career.cup : career.continental
  if (!field.alive.includes(career.clubId)) return undefined
  const pair = (date.kind === 'cup' ? cupTies : contTies)(career, date.round).find((pair) => pair.includes(career.clubId))
  return pair && { home: pair[0], away: pair[1], kind: date.kind, round: date.round }
}
export const nextFixture = (career: Career) => fixtureOn(career)

/** The next day the career's club plays, from today on. */
export function nextMatchDay(career: Career): number {
  const length = calendarOf(career).days.length
  for (let day = Math.max(0, career.day); day < length; day++) if (fixtureOn(career, day)) return day
  return length
}

// ---- A new career ----

export const ROUND_PRIZE = [50, 80, 130, 220, 380, 650]
export const CONT_PRIZE = [600, 900, 1400, 2200, 3500]

export function budgetFor(club: Club, level: Level) {
  return Math.round(([9000, 2600, 700][club.tier] ?? 400) * Math.max(0.4, club.rep / TIERS[Math.min(3, club.tier)]!.rep) * LEVEL_RULES[level].money / 10) * 10
}

/** The other countries' clubs, without players: their strength is kept as one number. */
function lightClubs(clubs: Club[], players: Player[]): Club[] {
  return clubs.map((club) => ({ ...club, power: Math.round(clubPower(players.filter((player) => player.club === club.id)) * 10) / 10 }))
}

export function newCareer(seed: string, level: Level, country: Country, clubId?: number): Career {
  const world = makeWorld(seed, level, country)
  const foreign: Career['foreign'] = {}
  for (const other of COUNTRIES) if (other !== country) {
    const abroad = makeWorld(seed, level, other)
    foreign[other] = lightClubs(abroad.clubs, abroad.players)
  }
  const career: Career = {
    v: 1, country, level, seed, clubId: clubId ?? 0, season: 1, day: -1, week: 0, money: 0, ...world, foreign, rep: 20,
    results: [[], [], []], cup: { alive: [], ties: [] }, continental: { alive: [], ties: [] },
    facilities: { stands: 0, board: 0, training: 0, medical: 0, youth: 0, shop: 0, vip: 0 }, staff: {}, candidates: {},
    training: { intensity: 1, focus: 'balanced' }, tactics: { formation: '4-4-2', mentality: 1, eleven: [], bench: [], familiarity: 70, auto: true },
    ticket: 1, fans: 55, board: 60, notes: [], nextNote: 1, market: [], listed: [], ledger: {}, lastWeek: {}, history: [], debtWeeks: 0,
    honours: { leagues: 0, cups: 0, continental: 0, promotions: 0 },
  }
  career.cup.alive = cupField(career)
  career.continental.alive = continentalField(career, undefined)
  if (clubId) takeOver(career, clubId)
  return career
}

/** The continental cup's 32: each country's top four (the career's by last season's table), four more of the biggest countries. */
function continentalField(career: Career, lastTop: number[] | undefined): number[] {
  const random = new Random(career.seed, `cont-field|${career.season}`)
  const home = lastTop ?? career.clubs.filter((club) => club.tier === 0).map((club) => ({ club, power: clubPower(squadOf(career, club.id)) })).sort((a, b) => b.power - a.power).map((entry) => entry.club.id)
  const field = home.slice(0, 4)
  const extra: number[] = []
  for (const country of COUNTRIES) {
    const clubs = career.foreign[country]
    if (!clubs) continue
    const top = clubs.filter((club) => club.tier === 0).sort((a, b) => (b.power ?? 0) + random.next() * 3 - (a.power ?? 0) - random.next() * 3)
    field.push(...top.slice(0, 4).map((club) => club.id))
    if (['en', 'de', 'es', 'it', 'fr'].includes(country)) extra.push(top[4]!.id)
  }
  return [...field, ...random.shuffle(extra)].slice(0, 32)
}

/** The manager takes over [clubId]: its ground and money as they are, no co-trainers yet. */
export function takeOver(career: Career, clubId: number) {
  if (countryOfClub(clubId) !== career.country) moveCountry(career, countryOfClub(clubId))
  const club = clubById(career, clubId)
  career.clubId = clubId
  if (!career.cup.ties.length) career.cup.alive = cupField(career)
  career.money = budgetFor(club, career.level)
  const stands = standsFor(club.cap)
  const big = Math.max(0, 2 - club.tier)
  career.facilities = { stands, board: big, training: big, medical: big, youth: big, shop: big, vip: Math.max(0, big - 1) }
  club.cap = Math.max(club.cap, CAPACITY[stands]!)
  career.build = undefined
  career.staff = {}
  career.fans = 55
  career.board = 60
  career.debtWeeks = 0
  career.listed = []
  career.sacked = undefined
  career.notes = career.notes.filter((entry) => !entry.choices)
  career.tactics = { formation: '4-4-2', mentality: 1, eleven: [], bench: [], familiarity: 70, auto: true }
  career.ledger = {}
  career.talks = {}
  career.pending = []
  career.temper = undefined
  career.purse = undefined
  career.press = []
  career.loan = undefined
  pickTeam(career)
  career.wageBudget = budgetForWages(career)
  refreshCandidates(career)
  refreshMarket(career)
  if (career.day >= 0) {
    const offer = boardOffer(career)
    career.goal = { rank: offer.ambitions[1]!.rank, cup: offer.cup, pledge: career.goal?.pledge ?? 'attack', bonus: offer.ambitions[1]!.bonus }
    const deal = sponsorOffers(career)[0]!
    career.sponsor = { weekly: deal.weekly, name: deal.name, perWin: 0 }
  }
  note(career, 'welcome', { club: club.name })
}

/**
 * The manager goes abroad: the country left keeps its clubs without players; the one he goes to is
 * dealt again (the same clubs, as they stand now), its season played up to today.
 */
function moveCountry(career: Career, to: Country) {
  const from = career.country
  const before = calendarOf(career)
  career.foreign[from] = lightClubs(career.clubs, career.players)
  const world = makeWorld(career.seed, career.level, to, career.nextId)
  // Clubs kept from a save made before the leagues had their real sizes are dealt anew.
  const kept = career.foreign[to]?.length === world.clubs.length ? career.foreign[to]! : []
  for (const club of world.clubs) {
    const before = kept.find((entry) => entry.id === club.id)
    if (before) Object.assign(club, { tier: before.tier, rep: before.rep, cap: before.cap })
  }
  delete career.foreign[to]
  career.country = to
  career.clubs = world.clubs
  career.players = world.players
  career.nextId = world.nextId
  career.leagues = [0, 1, 2].map((tier) => world.clubs.filter((club) => club.tier === tier).map((club) => club.id))
  career.results = [[], [], []]
  career.cup = { alive: cupField(career), ties: [] }
  career.day = sameDay(before, calendarOf(career), career.day)
  // The new country's season so far, played at once.
  const random = new Random(career.seed, `catch-up|${to}|${career.season}`)
  const days = calendarOf(career).days
  for (let day = 0; day < Math.max(0, career.day); day++) {
    const date = days[day]!
    if (date.kind === 'league') for (const tier of [0, 1, 2]) {
      const round = roundOf(date, tier)
      if (round !== undefined) career.results[tier]![round] = leagueRounds(career, tier)[round]!.map(([home, away]) => quickMatch(strengthByClub(career, home, true), strengthByClub(career, away, false), random))
    } else if (date.kind === 'playoff') {
      if (career.playoffs?.season !== career.season) buildPlayoffs(career)
      playPlayoffDay(career, date.round, random)
    } else if (date.kind === 'cup') {
      const ties = cupTies(career, date.round)
      career.cup.ties[date.round] = ties.map(([home, away]) => [home, away, knockout(career, home, away, random)])
      career.cup.alive = career.cup.ties[date.round]!.map(([, , winner]) => winner)
    }
  }
}

/**
 * The day of [to] as far into the season as [day] of [from]: as many continental rounds played,
 * which go on across the move.
 */
function sameDay(from: Calendar, to: Calendar, day: number): number {
  if (day <= 0 || from === to) return day
  const contBefore = (calendar: Calendar, until: number) => calendar.days.slice(0, until).filter((date) => date.kind === 'cont').length
  const played = contBefore(from, day)
  let next = Math.round((day * to.days.length) / from.days.length)
  while (next < to.days.length && contBefore(to, next) < played) next++
  while (next > 0 && contBefore(to, next) > played) next--
  return Math.min(next, to.days.length - 1)
}

/** The cup's 64: the clubs from the top flight down, amateurs last; the career's club always plays. */
export function cupField(career: Pick<Career, 'clubs' | 'clubId'>): number[] {
  const field = [...career.clubs].sort((a, b) => a.tier - b.tier || b.rep - a.rep).slice(0, CUP_FIELD)
  const own = career.clubs.find((club) => club.id === career.clubId)
  if (own && !field.includes(own)) field[field.length - 1] = own
  return field.map((club) => club.id)
}

/** Fills the line-up with the best players where it is chosen by itself or has gaps. */
export function pickTeam(career: Career, force = false, comp: Comp = nextComp(career)) {
  const squad = squadOf(career, career.clubId)
  const tactics = career.tactics
  const fit = (id: number) => squad.some((player) => player.id === id && available(player, comp))
  if (force || tactics.auto || tactics.eleven.length !== 11 || tactics.eleven.some((id) => !fit(id))) {
    if (force || tactics.auto) tactics.eleven = bestEleven(squad, tactics.formation, comp)
    else {
      const best = bestEleven(squad.filter((player) => !tactics.eleven.includes(player.id) || !fit(player.id)), tactics.formation, comp)
      tactics.eleven = Array.from({ length: 11 }, (_, index) => (fit(tactics.eleven[index] ?? 0) ? tactics.eleven[index]! : best[index] ?? 0))
    }
  }
  if (force || tactics.auto || tactics.bench.length < 5 || tactics.bench.some((id) => !fit(id) || tactics.eleven.includes(id))) tactics.bench = bestBench(squad, tactics.eleven, comp)
}

/** The competition of the career's next match: whose bans count when the team is picked. */
export function nextComp(career: Career): Comp {
  if (career.day < 0) return 'league'
  const days = calendarOf(career).days
  const tier = ownTier(career)
  // Read from the calendar and who is still in the cups: cheaper than drawing the ties.
  for (let day = career.day; day < days.length; day++) {
    const date = days[day]!
    if (date.kind === 'league' && roundOf(date, tier) !== undefined) return 'league'
    if (date.kind === 'cup' && career.cup.alive.includes(career.clubId)) return 'cup'
    if (date.kind === 'cont' && career.continental.alive.includes(career.clubId)) return 'cont'
    if (date.kind === 'playoff') return 'league'
  }
  return 'league'
}

// ---- The season's goals ----

/** What the board expects in the league: the place the squad's strength gives, and the ambitions on offer. */
export function boardOffer(career: Career) {
  const tier = ownTier(career)
  const powers = career.leagues[tier]!.map((club) => ({ club, power: clubPower(squadOf(career, club)) })).sort((a, b) => b.power - a.power)
  const expected = powers.findIndex((entry) => entry.club === career.clubId) + 1
  const size = powers.length
  const cup = Math.max(1, Math.min(5, 3 - tier + Math.round((size / 2 - expected) / 6)))
  const clamp = (rank: number) => Math.max(1, Math.min(size - 2, rank))
  const budget = budgetFor(ownClub(career), career.level)
  return {
    expected,
    cup,
    ambitions: [
      { key: 'safe', rank: clamp(expected + 4), bonus: Math.round(budget * 0.05), boost: 0, trust: 8 },
      { key: 'fair', rank: clamp(expected), bonus: Math.round(budget * 0.2), boost: Math.round(budget * 0.1), trust: 0 },
      { key: 'bold', rank: clamp(expected - 5), bonus: Math.round(budget * 0.6), boost: Math.round(budget * 0.35), trust: 0 },
    ],
  }
}

const SPONSOR_WORDS = ['Tech', 'Motors', 'Energy', 'Logistics', 'Pizza', 'Solar', 'Travel', 'Mobile', 'Print', 'Data', 'Foods', 'Cargo', 'Coffee', 'Systems']

/** Three sponsors to choose from: steady, by results, or money up front. */
export function sponsorOffers(career: Career) {
  const club = ownClub(career)
  const weekly = Math.round(TIERS[club.tier]!.sponsor * (0.6 + club.rep / 100) * (1 + career.facilities.vip * 0.08))
  const random = new Random(career.seed, `sponsor|${career.season}|${career.clubId}`)
  const name = () => `${surname(career.country, random)} ${random.pick(SPONSOR_WORDS)}`
  return [
    { key: 'steady', name: name(), weekly, upfront: 0, perWin: 0 },
    { key: 'results', name: name(), weekly: Math.round(weekly * 0.6), upfront: 0, perWin: Math.round(weekly * 1.4) },
    { key: 'upfront', name: name(), weekly: Math.round(weekly * 0.45), upfront: Math.round(weekly * 22), perWin: 0 },
  ]
}

/** The season begins with the ambition, the pledge to the fans and the sponsor chosen. */
export function beginSeason(career: Career, ambition: number, pledge: Pledge, sponsor: number) {
  const offer = boardOffer(career)
  const chosen = offer.ambitions[ambition]!
  const deal = sponsorOffers(career)[sponsor]!
  career.goal = { rank: chosen.rank, cup: offer.cup, pledge, bonus: chosen.bonus }
  career.board = clamp100(career.board + chosen.trust)
  career.sponsor = { weekly: deal.weekly, name: deal.name, perWin: deal.perWin }
  pay(career, 'board', chosen.boost)
  pay(career, 'sponsor', deal.upfront)
  career.wageBudget = budgetForWages(career)
  career.day = 0
  pickTeam(career)
}

// ---- Wages ----

export const wageBill = (career: Career) => Math.round(squadOf(career, career.clubId).reduce((sum, player) => sum + player.wage, 0) * 10) / 10
/** What the board allows for wages this season: the bill as it stands with room for a signing or two. */
export function budgetForWages(career: Career) {
  const bill = wageBill(career)
  const purse = career.purse ?? 1
  return Math.round(Math.max(bill * 1.15 * purse, bill + TIERS[ownTier(career)]!.sponsor * 0.12 * purse) * 10) / 10
}
export const wageBudget = (career: Career) => career.wageBudget ?? budgetForWages(career)

// ---- Money ----

function pay(career: Career, kind: string, amount: number) {
  if (!amount) return
  career.money = Math.round((career.money + amount) * 10) / 10
  career.ledger[kind] = Math.round(((career.ledger[kind] ?? 0) + amount) * 10) / 10
  career.lastWeek[kind] = Math.round(((career.lastWeek[kind] ?? 0) + amount) * 10) / 10
}
export { pay as payOut }

/** The ticket's price for one seat, in thousands. */
export const ticketPrice = (career: Career) => TIERS[ownTier(career)]!.ticket * [0.7, 1, 1.35][career.ticket]!

/** How many come to a home match against [opponent]. */
export function attendanceFor(career: Career, opponent: Club, kind: Day['kind'], random: Random): number {
  const club = ownClub(career)
  const pull = 3000 + club.rep * club.rep * 5.5 + career.fans * 70 + opponent.rep * 40 + (kind === 'cont' ? 8000 : 0)
  const mood = 0.62 + career.fans / 300 + [0.15, 0, -0.14][career.ticket]! + (kind !== 'league' ? 0.06 : 0) + random.between(-4, 4) / 100
  return Math.max(500, Math.min(club.cap, Math.round(pull * mood)))
}

// ---- Strength of clubs the computer plays ----

/** A club's strength in a match: from its squad at home, from its one number abroad. */
export function strengthByClub(career: Career, club: number, home: boolean): Strength {
  if (countryOfClub(club) === career.country) return sideStrength(makeSide(club, squadOf(career, club), home), (id) => playerById(career, id))
  const power = (clubById(career, club).power ?? 60) * (home ? 1.04 : 1)
  return { gk: power, def: power, mid: power, att: power }
}

/** Who goes through a knockout tie the computer plays. */
function knockout(career: Career, home: number, away: number, random: Random): number {
  const [hg, ag] = quickMatch(strengthByClub(career, home, true), strengthByClub(career, away, false), random)
  if (hg !== ag) return hg > ag ? home : away
  const [a, b] = shootout(random)
  return a > b ? home : away
}

/** The squad of a club abroad, made up for the match against it: as strong as it is. */
export function guestSquad(career: Career, clubId: number): Player[] {
  const club = clubById(career, clubId)
  const random = new Random(career.seed, `guest|${clubId}|${career.season}`)
  const country = countryOfClub(clubId)
  const players: Player[] = []
  let id = -clubId * 100
  for (const [pos, count] of [['GK', 2], ['DF', 7], ['MF', 7], ['FW', 4]] as [Pos, number][])
    for (let i = 0; i < count; i++) players.push(makePlayer(random, country, id--, pos, random.between(20, 32), (club.power ?? 65) + 2 + random.between(-4, 3), clubId))
  return players
}

// ---- A day ----

export type Prepared = { state: MatchState; guests: Player[]; find: (id: number) => Player | undefined }

export function prepareMatch(career: Career, random: Random): Prepared | undefined {
  const fixture = fixtureOn(career)
  if (!fixture) return undefined
  const comp = compOf(fixture.kind)
  pickTeam(career, false, comp)
  const guests = [fixture.home, fixture.away].filter((club) => countryOfClub(club) !== career.country).flatMap((club) => guestSquad(career, club))
  const squad = (club: number) => (countryOfClub(club) === career.country ? squadOf(career, club) : guests.filter((player) => player.club === club))
  const side = (club: number) => makeSide(club, squad(club), club === fixture.home, club === career.clubId ? career.tactics : undefined, comp)
  const find = (id: number) => (id < 0 ? guests.find((player) => player.id === id) : playerById(career, id))
  return { state: startMatch(side(fixture.home), side(fixture.away), random), guests, find }
}

export const matchRandom = (career: Career) => new Random(career.seed, `match|${career.season}|${career.day}|${career.clubId}`)

/** Plays the day: the career's match as watched ([prepared], played to its end), the others at once, then the week. */
export function completeDay(career: Career, prepared?: Prepared) {
  const calendar = calendarOf(career)
  const date = calendar.days[career.day]!
  const random = new Random(career.seed, `day|${career.country}|${career.season}|${career.day}`)
  const fixture = fixtureOn(career)
  career.lastWeek = {}
  career.report = undefined
  let own: [number, number] | undefined
  // A banned player sits this match out: it counts off his ban in this competition.
  if (fixture) serveBans(career, compOf(fixture.kind))
  if (fixture && prepared) own = applyOwnMatch(career, fixture, prepared, random)
  const ownWinner = () => {
    const [hg, ag] = own!
    if (hg !== ag) return hg > ag ? fixture!.home : fixture!.away
    const pens = career.report!.pens!
    return pens[0] > pens[1] ? fixture!.home : fixture!.away
  }
  const isOwn = (home: number, away: number) => !!own && home === fixture?.home && away === fixture.away

  if (date.kind === 'league') {
    for (const tier of [0, 1, 2]) {
      const round = roundOf(date, tier)
      if (round === undefined) continue
      career.results[tier]![round] = leagueRounds(career, tier)[round]!.map(([home, away]) => {
        if (isOwn(home, away)) return own!
        const score = quickMatch(strengthByClub(career, home, true), strengthByClub(career, away, false), random)
        for (const club of [home, away]) tireAndHurt(career, club, random)
        return score
      })
    }
  } else if (date.kind === 'playoff') {
    playPlayoffDay(career, date.round, random, own && fixture ? { home: fixture.home, away: fixture.away, score: own, pens: (career.report as Report | undefined)?.pens } : undefined)
  } else {
    const field = date.kind === 'cup' ? career.cup : career.continental
    const ties = (date.kind === 'cup' ? cupTies : contTies)(career, date.round)
    const played: [number, number, number][] = ties.map(([home, away]) => [home, away, isOwn(home, away) ? ownWinner() : knockout(career, home, away, random)])
    for (const [home, away] of ties) if (!isOwn(home, away)) for (const club of [home, away]) if (countryOfClub(club) === career.country) tireAndHurt(career, club, random)
    field.ties[date.round] = played
    const wasIn = field.alive.includes(career.clubId)
    field.alive = played.map(([, , winner]) => winner)
    if (wasIn) knockoutOutcome(career, date)
  }
  week(career, random, date)
  writePress(career)
  career.day++
  if (calendar.days[career.day]?.kind === 'playoff' && career.playoffs?.season !== career.season) buildPlayoffs(career)
  if (career.day === calendar.winter) arrivals(career)
  if (career.day >= calendar.days.length) endSeason(career)
}

function knockoutOutcome(career: Career, date: Day) {
  const cont = date.kind === 'cont'
  const field = cont ? career.continental : career.cup
  const last = (cont ? CONT_ROUNDS : CUP_ROUNDS) - 1
  if (!field.alive.includes(career.clubId)) {
    note(career, cont ? 'contOut' : 'cupOut', { round: date.round + 1 })
    if (!cont && career.goal && date.round + 1 < career.goal.cup) career.board = clamp100(career.board - 10 * patienceFactor(career))
    return
  }
  pay(career, cont ? 'continental' : 'cup', (cont ? CONT_PRIZE : ROUND_PRIZE)[date.round]!)
  career.rep = Math.min(100, career.rep + (cont ? 2 : 0.5))
  if (date.round === last) {
    if (cont) career.honours.continental++
    else career.honours.cups++
    note(career, cont ? 'contWon' : 'cupWon', {})
    career.fans = clamp100(career.fans + (cont ? 20 : 12))
    career.board = clamp100(career.board + (cont ? 25 : 15))
    career.rep = Math.min(100, career.rep + (cont ? 15 : 8))
    pay(career, cont ? 'continental' : 'cup', cont ? 6000 : 1000)
  }
}

const patienceFactor = (career: Career) => 1 / (LEVEL_RULES[career.level].patience * (career.temper ?? 1))

function applyOwnMatch(career: Career, fixture: Fixture, prepared: Prepared, random: Random): [number, number] {
  const { state, find } = prepared
  const home = fixture.home === career.clubId
  const opponent = clubById(career, home ? fixture.away : fixture.home)
  const score = state.score
  const ratings = ratingsOf(state, find, random)
  const side = home ? 0 : 1
  const ours = score[side]
  const theirs = score[1 - side]!
  // Two legs: the first is never decided; the second is, by both together.
  const carry = fixture.carry ?? [0, 0]
  const agg: [number, number] | undefined = fixture.carry ? [score[0] + carry[0], score[1] + carry[1]] : undefined
  const decided = fixture.kind !== 'league' && (fixture.kind !== 'playoff' || fixture.last !== false)
  const pens = decided && (agg ? agg[0] === agg[1] : ours === theirs) ? shootout(random) : undefined
  const comp = compOf(fixture.kind)
  const sentOff = new Map(state.events.filter((event) => event.kind === 'red' || event.kind === 'secondYellow').map((event) => [event.player, event.kind]))
  for (const [id, rating] of ratings) {
    const player = find(id)
    if (!player || id < 0) continue
    player.apps++
    player.rating += rating
    player.form = Math.max(-3, Math.min(3, player.form * 0.7 + (rating - 6.3) / 2))
    // Cards count in the competition they were shown in: a straight red bans for one to three matches,
    // a second yellow for one; yellows make a ban at every fifth in the league, second in the cup, third abroad.
    const off = sentOff.get(id)
    if (off) setBan(player, comp, Math.max(banIn(player, comp), off === 'red' ? random.between(1, 3) : 1))
    else if (state.marks.get(-id) === 1 && addYellow(player, comp) % YELLOW_LIMIT[comp] === 0) setBan(player, comp, banIn(player, comp) + 1)
  }
  const scorers = state.events.filter((event) => (event.kind === 'goal' || event.kind === 'penGoal') && event.player).map((event) => {
    const player = find(event.player!)
    if (player && player.id > 0) player.goals++
    if (player?.goalBonus && player.club === career.clubId) pay(career, 'bonuses', -player.goalBonus)
    return { id: event.player!, name: player?.name ?? '?', minute: event.minute, side: event.side }
  })
  for (const id of state.hurt) if (id > 0) hurt(career, find(id), random)
  keptPromises(career, ratings)
  let attendance = 0
  let income = 0
  if (home) {
    attendance = attendanceFor(career, opponent, fixture.kind, random)
    income = Math.round(attendance * ticketPrice(career) * (1 + career.facilities.vip * 0.12) * (fixture.kind === 'cont' ? 1.8 : 1) * 10) / 10
    pay(career, 'tickets', income)
  }
  const won = ours > theirs || (!!pens && (home ? pens[0] > pens[1] : pens[1] > pens[0]))
  const lost = !won && (ours < theirs || !!pens)
  if (won && career.sponsor?.perWin) pay(career, 'sponsor', career.sponsor.perWin)
  career.fans = clamp100(career.fans + (won ? (home ? 3 : 2.5) : lost ? -2.5 : 0.3))
  if (fixture.kind === 'league') career.board = clamp100(career.board + (won ? 2 : lost ? -1.5 * patienceFactor(career) : 0.2))
  career.rep = Math.max(0, Math.min(100, career.rep + (won ? 0.15 : lost ? -0.1 : 0)))
  career.report = {
    day: career.day, kind: fixture.kind, home: fixture.home, away: fixture.away, score: [...score], pens, agg, attendance, income, scorers,
    ratings: [...ratings].filter(([id]) => find(id)?.club === career.clubId).map(([id, rating]) => ({ id, rating })),
  }
  return [score[0], score[1]]
}

/** The career's banned players sit out a match of [comp]: one match fewer to serve. */
function serveBans(career: Career, comp: Comp) {
  for (const player of squadOf(career, career.clubId)) if (banIn(player, comp) > 0) setBan(player, comp, banIn(player, comp) - 1)
}

/** A club the computer plays: its eleven tire, and now and then one of them gets hurt. */
export function tireAndHurt(career: Career, club: number, random: Random) {
  if (club === career.clubId) return
  const squad = squadOf(career, club)
  const eleven = new Set(bestEleven(squad, '4-4-2'))
  for (const player of squad) if (eleven.has(player.id)) player.fit = Math.max(30, player.fit - 13)
  if (random.next() < 0.18 * LEVEL_RULES[career.level].injuries) hurt(career, random.pick(squad.filter((player) => eleven.has(player.id))), random)
}

/** [player] is hurt: out for some weeks, fewer with a physio and a medical centre. */
function hurt(career: Career, player: Player | undefined, random: Random, longer = 0) {
  if (!player) return
  const own = player.club === career.clubId
  const care = own ? 1 - (career.staff.physio?.level ?? 0) * 0.09 - career.facilities.medical * 0.07 : 1
  const weeks = Math.max(1, Math.ceil((1 + longer + Math.floor(random.next() * random.next() * 9)) * care))
  player.inj = Math.max(player.inj, weeks)
  if (own) note(career, 'injury', { player: player.name, weeks }, { player: player.id })
}

/** The week after a day: training, fitness, money, building, the board and fans, the market, events, offers. */
function week(career: Career, random: Random, date: Day) {
  career.week++
  const rules = LEVEL_RULES[career.level]
  const { intensity, focus } = career.training
  const facilities = career.facilities
  for (const player of career.players) {
    if (player.inj > 0) player.inj--
    // Players of other clubs serve their bans as their competitions play on.
    if (player.club !== career.clubId) {
      const comp = compOf(date.kind)
      if (banIn(player, comp) > 0 && (date.kind !== 'league' || date.play === undefined || date.play.some((round) => round >= 0))) setBan(player, comp, banIn(player, comp) - 1)
    }
    if (player.club === career.clubId) {
      const growth = [0.6, 1, 1.35][intensity]! * (1 + facilities.training * 0.12) * (1 + (career.staff.assistant?.level ?? 0) * 0.06) * (focus === 'tactics' ? 0.6 : 1)
      develop(player, growth, focus, random)
      player.fit = Math.min(100, player.fit + [15, 10, 5][intensity]! + (career.staff.fitness?.level ?? 0) * 1.5 + (focus === 'fitness' ? 3 : 0))
      const risk = [0.002, 0.005, 0.012][intensity]! * (1 - (career.staff.fitness?.level ?? 0) * 0.12) * (player.trait === 'glass' ? 2.5 : 1) * rules.injuries
      if (player.inj === 0 && random.next() < risk) hurt(career, player, random)
      if (intensity === 2 && random.next() < 0.08) player.form = Math.max(-3, player.form - 0.5)
      player.form *= 0.93
    } else if (player.club > 0) {
      develop(player, 1, 'balanced', random)
      player.fit = Math.min(100, player.fit + 12)
    }
  }
  career.tactics.familiarity = Math.min(100, career.tactics.familiarity + (focus === 'tactics' ? 9 : 3))

  // Money: television, sponsor, the shop; wages and upkeep.
  const tier = ownTier(career)
  const club = ownClub(career)
  pay(career, 'tv', TIERS[tier]!.tv)
  if (career.sponsor) pay(career, 'sponsor', career.sponsor.weekly)
  pay(career, 'shop', Math.round((career.fans / 100) * (0.3 + facilities.shop * 0.7) * TIERS[tier]!.sponsor * 0.35 * 10) / 10)
  const bill = wageBill(career)
  pay(career, 'wages', -bill)
  pay(career, 'staff', -Object.values(career.staff).reduce((sum, member) => sum + (member?.wage ?? 0), 0))
  if (career.loan) {
    pay(career, 'loan', -career.loan.weekly)
    if (--career.loan.weeks <= 0) {
      career.loan = undefined
      note(career, 'loanPaid', {})
    }
  }
  pay(career, 'upkeep', -Math.round((2 + club.cap * 0.0004 + Object.values(facilities).reduce((a, b) => a + b, 0) * 1.2) * 10) / 10)

  if (career.build && --career.build.weeks <= 0) {
    const facility = career.build.facility
    facilities[facility]++
    if (facility === 'stands') club.cap = CAPACITY[facilities.stands]!
    career.build = undefined
    career.fans += 4
    note(career, 'built', { facility, level: facilities[facility] })
  }

  career.fans += [0.5, 0, -0.7][career.ticket]! + (50 - career.fans) * 0.02
  if (career.fans < 25) career.board -= 1
  // Wages over the budget weigh on the board.
  const budget = wageBudget(career)
  if (bill > budget) {
    career.board -= Math.min(1.5, ((bill - budget) / budget) * 6) * patienceFactor(career)
    if (!career.notes.some((entry) => entry.key === 'wageWarning' && entry.week > career.week - 8)) note(career, 'wageWarning', { bill, budget })
  }
  if (career.money < 0) {
    career.debtWeeks++
    career.board -= 2 * patienceFactor(career)
    if (career.debtWeeks === 1 || career.debtWeeks % 4 === 0) note(career, 'debt', {})
  } else career.debtWeeks = 0
  // The table weighs on the board from the eighth round on.
  if (date.kind === 'league' && (roundOf(date, ownTier(career)) ?? 0) >= 7 && career.goal) {
    const rank = rankOf(career)
    career.board += rank <= career.goal.rank ? 0.6 : rank > career.goal.rank + 3 ? -1 * patienceFactor(career) : -0.2
  }
  career.fans = clamp100(career.fans)
  career.board = clamp100(career.board)
  if (career.board < 25 && !career.notes.some((entry) => entry.key === 'boardWarning' && entry.week > career.week - 6)) note(career, 'boardWarning', {})
  if (career.board <= 0 || career.debtWeeks > 10) sack(career)

  if (marketOpen(career)) {
    offersForListed(career, random)
    clausesPaid(career, random)
  }
  if (career.week % 2 === 0) refreshMarket(career)
  if (career.week % 4 === 0) refreshCandidates(career)
  if (career.day === calendarOf(career).winter && !career.sacked) jobOffers(career, false)
  if (!career.notes.some((entry) => entry.choices) && random.next() < 0.4) rollEvent(career, random)
  if (career.day === calendarOf(career).days.length - 6) expiringNote(career)
  pickTeam(career)
  trimNotes(career)
}

const clamp100 = (value: number) => Math.max(0, Math.min(100, Math.round(value * 10) / 10))

/** A week's training: up to his peak a player grows towards what he may become, after it he fades. */
export function develop(player: Player, growth: number, focus: string, random: Random) {
  const ovr = overall(player)
  const drive = player.trait === 'pro' ? 1.25 : player.trait === 'lazy' ? 0.75 : 1
  let gain = 0
  if (player.age <= player.peak) gain = Math.max(0, player.pot - ovr) * 0.016 * growth * drive * (0.4 + random.next() * 1.2)
  else if (player.age > player.peak + 3) gain = -0.025 * (player.age - player.peak - 2) * (0.5 + random.next())
  if (!gain) return
  const target = ({ defence: player.pos === 'GK' ? 0 : 1, attack: 3, passing: 2, fitness: 4 } as Record<string, number>)[focus]
  const weights = { GK: [0.8, 0.05, 0.08, 0, 0.07], DF: [0, 0.6, 0.18, 0.02, 0.2], MF: [0, 0.15, 0.5, 0.15, 0.2], FW: [0, 0.02, 0.2, 0.6, 0.18] }[player.pos]
  player.st = player.st.map((value, stat) => {
    const share = target === undefined ? weights[stat]! : (stat === target ? 0.5 : 0) + weights[stat]! * 0.5
    return Math.max(1, Math.min(99, Math.round((value + gain * share * 1.1) * 100) / 100))
  })
}

// ---- Notes ----

export function note(career: Career, key: string, params: Note['params'] = {}, data?: Note['data'], choices?: string[]) {
  career.notes.unshift({ id: career.nextNote++, key, params, data, choices, week: career.week })
}
function trimNotes(career: Career) {
  const decisions = career.notes.filter((entry) => entry.choices)
  const news = career.notes.filter((entry) => !entry.choices).slice(0, 24)
  career.notes = [...decisions, ...news].sort((a, b) => b.id - a.id)
}

function expiringNote(career: Career) {
  const ending = squadOf(career, career.clubId).filter((player) => player.con <= 1)
  if (ending.length) note(career, 'expiring', { count: ending.length, names: ending.slice(0, 4).map((player) => player.name).join(', ') })
}

// ---- Jobs ----

/** Clubs that want the manager: ones of his name or a little bigger; after the sack, smaller ones. */
export function jobOffers(career: Career, sacked: boolean): number[] {
  const random = new Random(career.seed, `jobs|${career.season}|${career.week}|${sacked}`)
  const own = ownClub(career)
  const all = [...career.clubs.filter((club) => club.tier < 3), ...COUNTRIES.flatMap((country) => career.foreign[country]?.filter((club) => club.tier < 3) ?? [])]
  const fame = (club: Club) => club.rep + (2 - club.tier) * 12
  const wanted = all.filter((club) => {
    if (club.id === career.clubId) return false
    const pull = fame(club)
    return sacked ? pull <= career.rep + 18 : pull > fame(own) + 4 && pull <= career.rep + 30
  })
  const chance = sacked ? 1 : Math.min(0.7, (career.rep - 25) / 60)
  if (!wanted.length || random.next() > chance) {
    if (sacked) career.sacked = { offers: [] }
    return []
  }
  const offers = random.shuffle(wanted).slice(0, sacked ? 3 : 1).map((club) => club.id)
  if (sacked) career.sacked = { offers }
  else for (const id of offers) note(career, 'job', { club: clubById(career, id).name }, { club: id }, ['accept', 'decline'])
  return offers
}

function sack(career: Career) {
  if (career.sacked) return
  career.rep = Math.max(0, career.rep - 8)
  career.notes = career.notes.filter((entry) => !entry.choices)
  jobOffers(career, true)
}

/** A new job: after the sack, or an offer taken. */
export function acceptJob(career: Career, clubId: number) {
  career.rep = Math.min(100, career.rep + 2)
  takeOver(career, clubId)
}

// ---- Market, contracts and staff ----

export function refreshMarket(career: Career) {
  const random = new Random(career.seed, `market|${career.country}|${career.week}|${career.clubId}`)
  const tier = ownTier(career)
  freeAgents(career, random)
  const pool = career.players.filter((player) => player.club >= 0 && player.club !== career.clubId && (player.inj === 0 || player.club === 0) && (player.club === 0 || Math.abs(clubById(career, player.club).tier - tier) <= 1))
  const free = pool.filter((player) => player.club === 0)
  const picked = random.shuffle(pool.filter((player) => player.club !== 0)).slice(0, 14)
  career.market = [...random.shuffle(free).slice(0, 4), ...picked].map((player) => player.id)
}

/** How many players without a club are about. */
const FREE_AGENTS = 8

/**
 * The players without a club: a good, fit one is signed by another club within two weeks; those left are
 * mostly old, weak or hurt, and new ones of those turn up.
 */
function freeAgents(career: Career, random: Random) {
  const level = TIERS[ownTier(career)]!.strength
  const clubs = career.clubs.filter((club) => club.id !== career.clubId && club.tier < 3)
  for (const player of career.players) {
    if (player.club !== 0 || player.inj > 0 || player.age > 30 || overall(player) < level - 3) continue
    player.club = random.pick(clubs).id
    player.con = random.between(1, 3)
    player.wage = wageFor(overall(player))
  }
  let free = career.players.filter((player) => player.club === 0).length
  for (; free < FREE_AGENTS; free++) {
    const kind = random.next()
    const pos = random.pick(['GK', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW'] as Pos[])
    const [age, target] = kind < 0.4 ? [random.between(32, 35), level + random.between(-4, 2)]
      : kind < 0.75 ? [random.between(21, 29), level - random.between(7, 14)]
      : [random.between(22, 31), level + random.between(-4, 3)]
    const player = makePlayer(random, career.country, career.nextId++, pos, age, target, 0)
    if (kind >= 0.75) player.inj = random.between(4, 14)
    player.con = 1
    career.players.push(player)
  }
}

/** What [player] costs to buy, in thousands: nothing for one without a club, who wants a signing fee instead. */
export const askingPrice = (player: Player) => (player.club === 0 ? 0 : Math.round((valueOf(player) * 1.25) / 5) * 5)
/** The wage [player] asks to join or to stay. */
export const askedWage = (player: Player) => Math.round(wageFor(overall(player)) * 1.15 * 10) / 10
export const signingFee = (player: Player) => (player.club === 0 ? Math.round(askedWage(player) * 6) : 0)

/** Whether [player] would come: a club too small for him he turns down. */
export function wouldJoin(career: Career, player: Player): boolean {
  const club = ownClub(career)
  return overall(player) <= TIERS[club.tier]!.strength + 6 + club.rep / 8
}

/** Whether a transfer of [player] to us waits for the next window. */
export const isPending = (career: Career, id: number) => !!career.pending?.some((deal) => deal.player === id)
/** What the transfers waiting for the window will cost. */
export const committed = (career: Career) => (career.pending ?? []).reduce((sum, deal) => sum + deal.fee + deal.terms.signOn, 0)

/** [player] joins us on [terms] (or, without [from], stays with us on them); a transfer pays his club. */
export function signPlayer(career: Career, player: Player, from: { seller: number; fee: number; sellOn: number } | undefined, terms: Terms) {
  if (from?.fee) pay(career, 'transfers', -from.fee)
  if (terms.signOn) pay(career, 'bonuses', -terms.signOn)
  Object.assign(player, {
    club: career.clubId, wage: terms.wage, con: terms.years, status: terms.status, clause: terms.clause || undefined,
    goalBonus: terms.goalBonus || undefined, snub: 0, form: Math.min(3, player.form + (from ? 1 : 0.5)),
  })
  if (!from) return
  player.form = Math.max(player.form, 1)
  player.sellOn = from.sellOn && from.seller > 0 ? { club: from.seller, pct: from.sellOn } : undefined
  career.market = career.market.filter((id) => id !== player.id)
  if (from.seller > 0) refill(career, from.seller)
}

/** The window opens: the transfers agreed while it was shut are done; one whose player retired falls through. */
function arrivals(career: Career) {
  const deals = career.pending ?? []
  if (!deals.length) return
  career.pending = []
  const joined: string[] = []
  for (const deal of deals) {
    const player = playerById(career, deal.player)
    if (!player) continue
    signPlayer(career, player, deal, deal.terms)
    joined.push(player.name)
  }
  if (joined.length) note(career, 'arrivals', { names: joined.join(', '), count: joined.length })
  if (joined.length < deals.length) note(career, 'arrivalOff', { count: deals.length - joined.length })
  pickTeam(career)
}

/** A club that wants one of ours pays his release clause: he goes, whether we like it or not. */
function clausesPaid(career: Career, random: Random) {
  const tier = ownTier(career)
  for (const player of squadOf(career, career.clubId)) {
    if (!player.clause || overall(player) < TIERS[tier]!.strength + 3) continue
    const bargain = valueOf(player) * 1.7 - player.clause
    if (bargain <= 0 || random.next() > 0.05 * (bargain / (valueOf(player) * 1.7)) * 4) continue
    const buyers = career.clubs.filter((club) => club.id !== career.clubId && (club.tier < tier || (club.tier === tier && club.rep > ownClub(career).rep)))
    if (!buyers.length) continue
    const buyer = random.pick(buyers)
    note(career, 'clausePaid', { player: player.name, club: buyer.name, fee: player.clause })
    sell(career, player, buyer.id, player.clause)
    return
  }
}

/** How long each promised part puts up with sitting out. */
const PATIENCE_LEFT_OUT: Record<string, number> = { key: 2, first: 3, rotation: 6 }

/** After a match: those promised a part who did not play grow sulky, and at last come to the desk. */
function keptPromises(career: Career, ratings: Map<number, number>) {
  for (const player of squadOf(career, career.clubId)) {
    const limit = player.status && PATIENCE_LEFT_OUT[player.status]
    if (!limit) continue
    if (ratings.has(player.id) || !available(player)) {
      player.snub = 0
      continue
    }
    player.snub = (player.snub ?? 0) + 1
    if (player.snub < limit) continue
    player.form = Math.max(-3, player.form - 0.6)
    if (!career.notes.some((entry) => entry.choices && entry.data?.player === player.id)) note(career, 'promise', { player: player.name, status: player.status! }, { player: player.id }, ['start', 'demote', 'list'])
  }
}

/** The manager answers a player who was promised more: he will play, he is told the truth, or he may go. */
export function answerPromise(career: Career, player: Player, choice: string) {
  player.snub = 0
  if (choice === 'start') player.form = Math.min(3, player.form + 0.5)
  else if (choice === 'demote') {
    player.status = STATUSES[Math.min(STATUSES.length - 1, STATUSES.indexOf(player.status ?? 'backup') + 1)]
    player.form = Math.max(-3, player.form - 1.5)
  } else if (!career.listed.includes(player.id)) career.listed = [...career.listed, player.id]
}

/** Players listed for sale draw offers now and then. */
function offersForListed(career: Career, random: Random) {
  for (const id of career.listed) {
    const player = playerById(career, id)
    if (!player || player.club !== career.clubId) continue
    if (career.notes.some((entry) => entry.choices && entry.data?.player === id)) continue
    if (random.next() > 0.35) continue
    const buyer = random.pick(career.clubs.filter((club) => club.id !== career.clubId && Math.abs(club.tier - ownTier(career)) <= 1))
    const fee = Math.round((valueOf(player) * (0.75 + random.next() * 0.4)) / 5) * 5
    note(career, 'offer', { player: player.name, club: buyer.name, fee }, { player: id, club: buyer.id, fee }, ['accept', 'haggle', 'decline'])
  }
}

function dropFromTeam(career: Career, id: number) {
  career.listed = career.listed.filter((listed) => listed !== id)
  career.tactics.eleven = career.tactics.eleven.map((placed) => (placed === id ? 0 : placed))
  career.tactics.bench = career.tactics.bench.filter((placed) => placed !== id)
}

/** [player] goes to [club] for [fee]. */
export function sell(career: Career, player: Player, club: number, fee: number) {
  if (player.sellOn) pay(career, 'transfers', -Math.round(fee * player.sellOn.pct) / 100)
  endContract(player)
  player.club = club
  player.wage = wageFor(overall(player))
  dropFromTeam(career, player.id)
  pay(career, 'transfers', fee)
  trimSquad(career, club)
  pickTeam(career)
}

/** What is left of his contract, the half of it paid out when he is let go. */
export const releaseCost = (player: Player) => Math.round(player.wage * 20 * Math.max(1, player.con) * 0.5)
/** What only his contract with us held. */
function endContract(player: Player) {
  for (const key of ['status', 'clause', 'goalBonus', 'sellOn', 'snub'] as const) delete player[key]
}

/** Lets [player] go: half the contract left is paid out. */
export function release(career: Career, player: Player) {
  pay(career, 'transfers', -releaseCost(player))
  endContract(player)
  player.club = 0
  player.con = 1
  dropFromTeam(career, player.id)
  pickTeam(career)
}

export function refreshCandidates(career: Career) {
  const random = new Random(career.seed, `staff|${career.week}|${career.clubId}`)
  const tier = ownTier(career)
  const candidates: Career['candidates'] = {}
  for (const role of ROLES) candidates[role] = [0, 1, 2].map(() => {
    const level = Math.max(1, Math.min(5, random.between(1, 3) + (2 - tier) - random.int(2)))
    return { name: surname(career.country, random), level, wage: Math.round(staffWage(level) * (0.9 + random.next() * 0.3) * 10) / 10 }
  })
  career.candidates = candidates
}

export function hire(career: Career, role: Role, member: Staff) {
  const current = career.staff[role]
  if (current) pay(career, 'staff', -Math.round(current.wage * 4))
  pay(career, 'staff', -Math.round(member.wage * 3))
  career.staff[role] = member
  career.candidates[role] = career.candidates[role]?.filter((candidate) => candidate.name !== member.name || candidate.level !== member.level)
}

export function fire(career: Career, role: Role) {
  const current = career.staff[role]
  if (!current) return
  pay(career, 'staff', -Math.round(current.wage * 4))
  delete career.staff[role]
}

/** Starts building the next level of [facility]; false if it cannot be. */
export function startBuild(career: Career, facility: Facility): boolean {
  const next = career.facilities[facility] + 1
  const cost = BUILDS[facility].cost[next]
  if (career.build || cost === undefined || career.money < cost) return false
  pay(career, 'building', -cost)
  career.build = { facility, weeks: BUILDS[facility].weeks[next]! }
  return true
}

/** A club the computer runs gets players back up to a full squad. */
export function refill(career: Career, clubId: number) {
  const club = clubById(career, clubId)
  const squad = squadOf(career, clubId)
  const random = new Random(career.seed, `refill|${career.week}|${clubId}|${squad.length}`)
  const need: Record<Pos, number> = { GK: 3, DF: 8, MF: 8, FW: 5 }
  for (const player of squad) need[player.pos]--
  const tier = TIERS[club.tier]!
  for (const pos of POSITIONS) for (let i = 0; i < need[pos]; i++)
    career.players.push(makePlayer(random, career.country, career.nextId++, pos, Math.min(33, 18 + random.int(12)), tier.strength + (club.rep - tier.rep) / 3 + random.between(-5, 3), clubId))
}

/** A club the computer runs with too many players lets the weakest go. */
function trimSquad(career: Career, clubId: number) {
  const squad = squadOf(career, clubId).sort((a, b) => overall(a) - overall(b))
  for (const player of squad.slice(0, Math.max(0, squad.length - 26))) player.club = 0
}

// ---- The summer tournaments of the nations ----

/** How strong each nation's team is. */
const NATION_POWER: Record<Nation, number> = { en: 82, de: 82, es: 84, it: 80, fr: 84, nl: 79, pt: 80, xx: 77 }
/** How far a nation went: 0 out in the groups, 1 last sixteen, 2 quarter-final, 3 semi-final, 4 final, 5 won. */
export type Stage = 0 | 1 | 2 | 3 | 4 | 5

/** After every second season the nations play: in turn a world tournament and a continental one. */
export const tournamentAfter = (season: number): 'world' | 'continental' | undefined => (season % 2 === 0 ? (season % 4 === 2 ? 'world' : 'continental') : undefined)

export function playTournament(career: Career, random: Random): { kind: 'world' | 'continental'; stages: Record<Nation, Stage>; called: { id: number; stage: Stage; hurt: boolean }[] } | undefined {
  const kind = tournamentAfter(career.season)
  if (!kind) return undefined
  const stages = {} as Record<Nation, Stage>
  for (const nation of Object.keys(NATION_POWER) as Nation[]) {
    let stage: Stage = 0
    const edge = (NATION_POWER[nation] - 78) * 0.035
    if (random.next() < 0.62 + edge) {
      stage = 1
      while (stage < 5 && random.next() < 0.5 + edge - stage * 0.02) stage = (stage + 1) as Stage
    }
    stages[nation] = stage
  }
  // One winner at most.
  const winners = (Object.keys(stages) as Nation[]).filter((nation) => stages[nation] === 5)
  for (const nation of winners.slice(1)) stages[nation] = 4
  // Each nation calls its best: those good enough, a squad of 23 at most.
  const called: { id: number; stage: Stage; hurt: boolean }[] = []
  const byNation = new Map<Nation, Player[]>()
  for (const player of career.players) if (player.club > 0 && overall(player) >= 64) byNation.set(player.nat, [...(byNation.get(player.nat) ?? []), player])
  for (const [nation, players] of byNation) {
    for (const player of players.sort((a, b) => overall(b) - overall(a)).slice(0, nation === 'xx' ? 40 : 23)) {
      const stage = nation === 'xx' ? (random.int(4) as Stage) : stages[nation]
      // Less rest: the further they went, the less fit they come back; some come back hurt; success lifts them.
      player.fit = Math.min(player.fit, 78 - stage * 4 + random.between(-5, 5))
      player.form = Math.max(-3, Math.min(3, player.form + [-0.8, 0, 0.6, 1.2, 1.8, 2.6][stage]!))
      const injured = random.next() < 0.05 + stage * 0.015
      if (injured) hurt(career, player, random, 2)
      if (player.club === career.clubId) called.push({ id: player.id, stage, hurt: injured })
    }
  }
  return { kind, stages, called }
}

// ---- The season's end ----

export type SeasonEnd = { rank: number; tier: number; newTier: number; met: boolean; pledgeKept: boolean; champion: boolean; cupRound: number }

function pledgeKept(career: Career, pledge: Pledge): boolean {
  const tier = ownTier(career)
  const row = standings(career, tier).find((entry) => entry.club === career.clubId)!
  if (pledge === 'attack') return row.gf >= 52
  if (pledge === 'youth') return squadOf(career, career.clubId).filter((player) => player.age <= 21 && player.apps >= 10).length >= 3
  let homeLosses = 0
  leagueRounds(career, tier).forEach((pairs, round) => pairs.forEach(([home], index) => {
    const result = career.results[tier]?.[round]?.[index]
    if (home === career.clubId && result && result[0] < result[1]) homeLosses++
  }))
  return homeLosses <= 3
}

/** How many clubs go straight down from [tier] (0, 1) and straight up into it from the tier below. */
export const directMoves = (career: Pick<Career, 'country'>, tier: number) => linesOf(career.country)[tier] ?? { down: 2, up: 2 }

export function endSeason(career: Career): SeasonEnd {
  const tier = ownTier(career)
  const rank = rankOf(career)
  const goal = career.goal
  const met = !!goal && rank <= goal.rank
  const kept = !!goal && pledgeKept(career, goal.pledge)
  const cupRound = career.cup.alive.includes(career.clubId) ? CUP_ROUNDS : Math.max(0, career.cup.ties.findIndex((ties) => ties?.some((tie) => tie.includes(career.clubId) && tie[2] !== career.clubId)))
  if (met && goal) {
    career.board += 25
    pay(career, 'board', goal.bonus)
    career.rep += 5 + Math.max(0, goal.rank - rank)
  } else if (goal) {
    career.board -= Math.min(40, (rank - goal.rank) * 5) * patienceFactor(career)
    career.rep -= 4
  }
  career.fans += kept ? 12 : -8
  const champion = rank === 1
  if (champion) {
    if (tier === 0) career.honours.leagues++
    career.rep += [15, 8, 5][tier]!
  }

  // Promotion and relegation as the country has it, the play-offs' outcome too; the third tier's last two make way for amateurs.
  const random = new Random(career.seed, `season-end|${career.country}|${career.season}`)
  const playoffsDone = career.playoffs?.season === career.season && career.playoffs.ties.every((entry) => entry.winner !== undefined)
  if (linesOf(career.country).some((line) => line.playoffs) && !playoffsDone) finishPlayoffs(career, random)
  const tables = [0, 1, 2].map((t) => standings(career, t).map((row) => row.club))
  const moves = new Map<number, number>()
  for (const t of [0, 1]) {
    const { down, up } = directMoves(career, t)
    for (const club of tables[t]!.slice(-down)) moves.set(club, t + 1)
    for (const club of tables[t + 1]!.slice(0, up)) moves.set(club, t)
  }
  for (const [club, to] of playoffMoves(career)) moves.set(club, to)
  const amateurs = random.shuffle(career.clubs.filter((club) => club.tier === 3)).sort((a, b) => b.rep - a.rep).slice(0, 2)
  for (const club of tables[2]!.slice(-2)) moves.set(club, 3)
  for (const club of amateurs) moves.set(club.id, 2)
  for (const [id, to] of moves) {
    const club = clubById(career, id)
    if (id === career.clubId && to < club.tier) {
      career.honours.promotions++
      career.rep += 6
    }
    club.tier = to
  }
  // Abroad, two clubs swap between the tiers now and then.
  for (const country of COUNTRIES) {
    const clubs = career.foreign[country]
    if (!clubs) continue
    for (const t of [0, 1]) {
      const down = random.shuffle(clubs.filter((club) => club.tier === t)).sort((a, b) => (a.power ?? 0) - (b.power ?? 0))[0]
      const up = random.shuffle(clubs.filter((club) => club.tier === t + 1)).sort((a, b) => (b.power ?? 0) - (a.power ?? 0))[0]
      if (down && up) [down.tier, up.tier] = [t + 1, t]
    }
  }
  const newTier = ownTier(career)
  if (newTier < tier) { career.fans += 15; career.board += 20 }
  if (newTier > tier) career.board -= 25 * patienceFactor(career)
  career.history.push({ season: career.season, tier, rank, cup: cupRound, goal: goal?.rank ?? 0, met, club: career.clubId })
  career.fans = clamp100(career.fans)
  career.board = clamp100(career.board)
  career.rep = Math.max(0, Math.min(100, Math.round(career.rep * 10) / 10))
  for (const club of career.clubs) club.rep = Math.round(club.rep + (TIERS[club.tier]!.rep - club.rep) * 0.2 + (club.id === career.clubId && met ? 3 : 0))

  const top = tables[0]!
  const tournament = playTournament(career, random)
  if (tournament) {
    const own = career.players.filter((player) => tournament.called.some((entry) => entry.id === player.id))
    note(career, tournament.kind === 'world' ? 'worldCup' : 'continentalCup', {
      winner: (Object.keys(tournament.stages) as Nation[]).find((nation) => tournament.stages[nation] === 5) ?? 'xx',
      count: own.length,
      hurt: tournament.called.filter((entry) => entry.hurt).map((entry) => playerById(career, entry.id)?.name).join(', '),
    }, { stage: tournament.stages[career.country] })
  }
  ageAndRenew(career, random)
  career.season++
  career.day = -1
  arrivals(career)
  career.goal = undefined
  career.playoffs = undefined
  career.sponsor = undefined
  career.results = [[], [], []]
  career.leagues = [0, 1, 2].map((t) => career.clubs.filter((club) => club.tier === t).map((club) => club.id))
  career.cup = { alive: cupField(career), ties: [] }
  career.continental = { alive: continentalField(career, top), ties: [] }
  career.ledger = {}
  career.listed = career.listed.filter((id) => playerById(career, id)?.club === career.clubId)
  note(career, 'seasonEnd', { season: career.season - 1, rank, met: met ? 1 : 0 })
  if (newTier === 3 || career.board <= 0) sack(career)
  else jobOffers(career, false)
  pickTeam(career)
  return { rank, tier, newTier, met, pledgeKept: kept, champion, cupRound }
}

/** A year older: some retire, contracts run down, clubs fill their squads, the youth comes up. */
function ageAndRenew(career: Career, random: Random) {
  const retired: string[] = []
  const left: string[] = []
  career.players = career.players.filter((player) => {
    player.age++
    player.apps = 0
    player.goals = 0
    player.rating = 0
    player.yel = 0
    player.ban = 0
    player.cyel = undefined
    player.cban = undefined
    player.xyel = undefined
    player.xban = undefined
    if (player.age >= 33 && random.next() < (player.age - 32) * 0.28) {
      if (player.club === career.clubId) retired.push(player.name)
      return false
    }
    player.con--
    if (player.con <= 0) {
      if (player.club === career.clubId) {
        left.push(player.name)
        endContract(player)
        player.club = 0
      } else if (player.club > 0 && random.next() < 0.75) player.con = random.between(1, 3)
      else player.club = 0
      player.con = Math.max(player.con, 1)
    }
    // Free players nobody wants for a year retire.
    return !(player.club === 0 && random.next() < 0.3)
  })
  if (retired.length) note(career, 'retired', { names: retired.join(', ') })
  if (left.length) note(career, 'left', { names: left.join(', ') })
  for (const club of career.clubs) if (club.id !== career.clubId) {
    trimSquad(career, club.id)
    refill(career, club.id)
  }
  const club = ownClub(career)
  const youth = career.facilities.youth
  const count = 2 + youth + random.int(2)
  const names: string[] = []
  for (let i = 0; i < count; i++) {
    const pos = random.pick(['GK', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW'] as Pos[])
    const player = makePlayer(random, career.country, career.nextId++, pos, random.between(16, 18), TIERS[Math.min(2, club.tier)]!.strength - 15 + youth * 2, club.id)
    player.pot = Math.min(97, player.pot + youth * 4 + random.int(6))
    player.wage = Math.max(0.5, Math.round(player.wage * 0.4 * 10) / 10)
    player.con = 3
    career.players.push(player)
    names.push(player.name)
  }
  note(career, 'youth', { count, names: names.join(', ') })
  // A squad too thin to play is filled by the board with cheap players from the amateurs.
  const own = squadOf(career, career.clubId)
  const need: Record<Pos, number> = { GK: 2, DF: 6, MF: 6, FW: 4 }
  for (const player of own) need[player.pos]--
  let signed = 0
  for (const pos of POSITIONS) for (let i = 0; i < need[pos]; i++, signed++) {
    const player = makePlayer(random, career.country, career.nextId++, pos, random.between(19, 30), TIERS[Math.min(3, club.tier + 1)]!.strength - 2, club.id)
    player.con = 1
    career.players.push(player)
  }
  if (signed) note(career, 'fillers', { count: signed })
}

export const ownSquad = (career: Career) => squadOf(career, career.clubId)

export { AMATEURS, PLEDGES }
