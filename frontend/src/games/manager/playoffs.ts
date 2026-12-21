import type { Random } from '../random'
import { quickMatch, shootout } from './match'
import { clubById, LEAGUES, type Career, type Line, type PlayoffSeat, type PlayoffTie, type Seat } from './model'
import type { Country } from './names'
import { note, standings, strengthByClub, tireAndHurt } from './season'

/*
 * The play-offs after the league: for each line between two tiers, the ties its country plays,
 * built from the final tables, played day by day (two legs on two days, the better placed club at
 * home in the second; level on aggregate goes to penalties), and what they decide for next season.
 */

export const linesOf = (country: Country): readonly Line[] => LEAGUES[country].lines

type Flat = Omit<PlayoffTie, 'clubs' | 'goals' | 'winner' | 'pens'>

/** A line's ties, first rounds first, each starting the day after the ties it waits for are done. */
function flatten(line: number, finals: Line['playoffs'], firstId: number): Flat[] {
  const ties: Flat[] = []
  const seat = (node: Seat, depth: number, final: boolean): { seat: PlayoffSeat; end: number } => {
    if ('up' in node) return { seat: { up: node.up }, end: 0 }
    if ('low' in node) return { seat: { low: node.low }, end: 0 }
    const a = seat(node.tie[0], depth + 1, false)
    const b = seat(node.tie[1], depth + 1, false)
    const start = Math.max(a.end, b.end)
    const id = firstId + ties.length
    const playout = 'up' in a.seat && 'up' in b.seat
    ties.push({ id, line, seats: [a.seat, b.seat], legs: node.legs, start, stage: playout ? 3 : Math.min(2, depth), final })
    return { seat: { winner: id }, end: start + node.legs }
  }
  for (const final of finals ?? []) seat(final, 0, true)
  return ties
}

/** The days the play-offs of [country] take: the longest way through them. */
export function playoffDays(country: Country): number {
  let days = 0
  linesOf(country).forEach((line, index) => {
    for (const tie of flatten(index, line.playoffs, 0)) days = Math.max(days, tie.start + tie.legs)
  })
  return days
}

/** The play-offs, set up from the final tables: who plays whom first. */
export function buildPlayoffs(career: Career) {
  const tables = [0, 1, 2].map((tier) => standings(career, tier).map((row) => row.club))
  const ties: PlayoffTie[] = []
  const order: Record<string, number> = {}
  linesOf(career.country).forEach((line, index) => {
    for (const flat of flatten(index, line.playoffs, ties.length)) ties.push({ ...flat, goals: [] })
  })
  // Better placed: the upper tier first, then by place.
  tables.forEach((table, tier) => table.forEach((club, place) => (order[club] = tier * 100 + place)))
  career.playoffs = { season: career.season, ties, order }
  resolve(career)
  const own = ties.find((entry) => entry.clubs?.includes(career.clubId))
  if (own) note(career, 'playoffIn', { club: clubById(career, own.clubs![0] === career.clubId ? own.clubs![1] : own.clubs![0]).name })
}

/** The club a seat stands for, once it is known. */
function seatClub(career: Career, tie: PlayoffTie, seat: PlayoffSeat): number | undefined {
  if ('winner' in seat) return career.playoffs!.ties.find((entry) => entry.id === seat.winner)?.winner
  const tier = 'up' in seat ? tie.line : tie.line + 1
  const table = standings(career, tier)
  const row = 'up' in seat ? table[table.length - seat.up] : table[seat.low - 1]
  return row?.club
}

/** Fills in the sides of every tie whose sides are now known, the better placed first. */
function resolve(career: Career) {
  const playoffs = career.playoffs!
  for (const tie of playoffs.ties) {
    if (tie.clubs) continue
    const a = seatClub(career, tie, tie.seats[0])
    const b = seatClub(career, tie, tie.seats[1])
    if (a === undefined || b === undefined) continue
    tie.clubs = (playoffs.order[a] ?? 999) <= (playoffs.order[b] ?? 999) ? [a, b] : [b, a]
  }
}

/** Who is at home in [leg] of [tie]: the worse placed first, the better placed in the second (or the only) leg. */
const homeOf = (tie: PlayoffTie, leg: number) => (tie.legs === 2 && leg === 0 ? 1 : 0)

/** The career's play-off match on play-off day [round], if it has one: home, away, which leg, the goals already scored by each. */
export function playoffFixture(career: Career, round: number) {
  const playoffs = career.playoffs
  if (!playoffs || playoffs.season !== career.season) return undefined
  const tie = playoffs.ties.find((entry) => entry.clubs?.includes(career.clubId) && round >= entry.start && round < entry.start + entry.legs && entry.winner === undefined)
  if (!tie) return undefined
  const leg = round - tie.start
  const h = homeOf(tie, leg)
  const carried = tie.goals.reduce((sum, goals) => [sum[0]! + goals[0], sum[1]! + goals[1]], [0, 0])
  return {
    home: tie.clubs![h]!, away: tie.clubs![1 - h]!, stage: tie.stage, leg: tie.legs === 2 ? leg + 1 : undefined,
    /** The goals of the earlier leg, as [this home side, this away side]. */
    carry: leg > 0 ? ([carried[h]!, carried[1 - h]!] as [number, number]) : undefined,
    last: leg === tie.legs - 1,
  }
}

/** Plays play-off day [round]: the career's match as it went ([own]), every other leg at once. */
export function playPlayoffDay(career: Career, round: number, random: Random, own?: { home: number; away: number; score: [number, number]; pens?: [number, number] }) {
  const playoffs = career.playoffs
  if (!playoffs || playoffs.season !== career.season) return
  resolve(career)
  for (const tie of playoffs.ties) {
    if (!tie.clubs || tie.winner !== undefined || round < tie.start || round >= tie.start + tie.legs) continue
    const leg = round - tie.start
    const h = homeOf(tie, leg)
    const home = tie.clubs[h]!
    const away = tie.clubs[1 - h]!
    const mine = own && own.home === home && own.away === away
    const score = mine ? own.score : quickMatch(strengthByClub(career, home, true), strengthByClub(career, away, false), random)
    if (!mine) for (const club of [home, away]) tireAndHurt(career, club, random)
    tie.goals.push(h === 0 ? [score[0], score[1]] : [score[1], score[0]])
    if (leg < tie.legs - 1) continue
    const total = tie.goals.reduce((sum, goals) => [sum[0] + goals[0], sum[1] + goals[1]], [0, 0])
    if (total[0] === total[1]) {
      const pens = mine && own.pens ? own.pens : shootout(random)
      tie.pens = h === 0 ? pens : [pens[1], pens[0]]
      tie.winner = tie.pens[0] > tie.pens[1] ? tie.clubs[0] : tie.clubs[1]
    } else tie.winner = total[0] > total[1] ? tie.clubs[0] : tie.clubs[1]
    if (tie.clubs.includes(career.clubId)) {
      const upper = clubById(career, career.clubId).tier === tie.line
      if (tie.winner !== career.clubId) note(career, upper ? 'playoffDown' : 'playoffOut', {})
      else if (tie.final) note(career, upper ? 'playoffStay' : 'playoffUp', {})
    }
  }
  resolve(career)
}

/** Plays whatever is left of this season's play-offs at once: for a season ended without them. */
export function finishPlayoffs(career: Career, random: Random) {
  if (!career.playoffs || career.playoffs.season !== career.season) buildPlayoffs(career)
  for (let round = 0; round < playoffDays(career.country); round++) playPlayoffDay(career, round, random)
}

/**
 * Where the play-offs send their clubs: each final's winner to the upper tier of its line, every
 * upper club that took part and did not win a final to the lower one.
 */
export function playoffMoves(career: Career): Map<number, number> {
  const moves = new Map<number, number>()
  for (const tie of career.playoffs?.ties ?? []) {
    if (!tie.clubs) continue
    for (const club of tie.clubs) {
      const won = career.playoffs!.ties.some((entry) => entry.final && entry.line === tie.line && entry.winner === club)
      if (won) moves.set(club, tie.line)
      else if (clubById(career, club).tier === tie.line) moves.set(club, tie.line + 1)
    }
  }
  return moves
}

/** The places in [tier]'s table that go to the play-offs: by the line above (as the lower tier) and the line below (as the upper). */
export function playoffPlaces(country: Country, tier: number, size: number): Set<number> {
  const places = new Set<number>()
  const walk = (node: Seat, upper: boolean) => {
    if ('tie' in node) node.tie.forEach((child) => walk(child, upper))
    else if (upper && 'up' in node) places.add(size - node.up)
    else if (!upper && 'low' in node) places.add(node.low - 1)
  }
  const lines = linesOf(country)
  if (tier > 0) for (const final of lines[tier - 1]?.playoffs ?? []) walk(final, false)
  for (const final of lines[tier]?.playoffs ?? []) walk(final, true)
  return places
}
