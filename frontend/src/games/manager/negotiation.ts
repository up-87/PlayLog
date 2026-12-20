import { Random } from '../random'
import {
  clubById, overall, squadOf, STATUSES, TIERS, valueOf,
  type Career, type Player, type Pos, type Status, type Terms,
} from './model'
import { askedWage, askingPrice, committed, isPending, marketOpen, ownClub, pickTeam, signPlayer, wageBill } from './season'

export type { Terms }

/*
 * Talks about a player: first with his club about the fee, then with him about his contract, each
 * against the clock. The club has a price it will not go under; the player asks for a wage, a
 * signing fee, a number of seasons, his part in the team, maybe a release clause and a bonus per
 * goal, and weighs them by his character: greedy, ambitious, wanting security. Every offer that
 * falls short costs patience; when it is gone, or the time, he leaves the table and will not talk
 * again for some weeks. The same contract talks keep one of our own players.
 */

/** What a player cares about, each 0–1: money, his career's next step, a long safe contract. */
export type Character = { greed: number; ambition: number; security: number }

export type Mood = 'open' | 'close' | 'far' | 'insulted' | 'accept' | 'walk' | 'rival' | 'time'

export type Talk = {
  player: number
  renewal: boolean
  phase: 'fee' | 'contract' | 'done' | 'failed'
  /** The club: the least it takes (hidden), what it asks now, its patience in offers. */
  floor: number
  ask: number
  clubPatience: number
  /** The fee agreed, and the share of a later sale the club keeps. */
  fee: number
  sellOn: number
  /** The player: what he asks now, his character, his patience in offers. */
  demand: Terms
  character: Character
  patience: number
  /** How the other side took the last offer. */
  mood: Mood
  /** Another club calls during the contract talks, at this share of the clock, if at all. */
  rival?: { at: number; club: string; called: boolean }
  /** The last offer made, to start the next from. */
  last?: Terms
}

/** Seconds each part of the talks has, by level. */
export const TALK_SECONDS = { easy: 75, medium: 60, hard: 45 } as const
/** Weeks a player (or his club) will not talk again after the talks failed. */
const COOL_OFF = 6

const round1 = (value: number) => Math.round(value * 10) / 10
const round5 = (value: number) => Math.max(5, Math.round(value / 5) * 5)
const STARTERS: Record<Pos, number> = { GK: 1, DF: 4, MF: 4, FW: 2 }

/** [player]'s character: fixed for him, from his id. */
export function characterOf(player: Player): Character {
  const random = new Random(String(player.id), 'character')
  return { greed: random.next(), ambition: random.next(), security: random.next() }
}

/** The most seasons a contract runs at [age]. */
export const maxYears = (age: number) => (age >= 33 ? 1 : age >= 31 ? 2 : age >= 29 ? 3 : 5)

/** The part [player] would have in our squad, by how many there are better at his position. */
export function statusIn(career: Career, player: Player): Status {
  const better = squadOf(career, career.clubId).filter((other) => other.pos === player.pos && other.id !== player.id && overall(other) > overall(player)).length
  const starters = STARTERS[player.pos]
  return better === 0 && player.pos !== 'GK' ? 'key' : better < starters ? 'first' : better < starters * 2 ? 'rotation' : 'backup'
}

/** How far above our club he is: above 0 he wants more to come down to us. */
const reachOver = (career: Career, player: Player) => {
  const club = ownClub(career)
  return overall(player) - (TIERS[club.tier]!.strength + club.rep / 8)
}

/** What [player] asks for a contract with us. */
export function demandsOf(career: Career, player: Player, renewal: boolean): Terms {
  const c = characterOf(player)
  const pull = 1 + Math.max(0, reachOver(career, player) + 4) * 0.03
  // One without a club who is hurt or past his best asks less: few others want him.
  const unwanted = player.club === 0 ? (player.inj > 0 ? 0.75 : 1) * (player.age >= 32 ? 0.85 : 1) : 1
  const base = askedWage(player) * (0.88 + c.greed * 0.3) * pull * unwanted * (renewal && player.form < 0 ? 1 - player.form * 0.04 : 1)
  const wage = Math.max(0.5, round1(renewal ? Math.max(player.wage * 1.05, base) : base))
  const wanted = player.age <= 22 ? (c.ambition > 0.6 ? 2 : 4) : player.age >= 29 ? 2 + Math.round(c.security * 2) : 3 + Math.round(c.security)
  const years = Math.max(1, Math.min(maxYears(player.age), wanted))
  const signOn = Math.round(wage * (renewal ? 1 + c.greed * 3 : player.club === 0 ? 5 + c.greed * 3 : 2 + c.greed * 4))
  const due = statusIn(career, player)
  const status = c.ambition > 0.7 && due !== 'key' ? STATUSES[STATUSES.indexOf(due) - 1]! : due
  const clause = c.ambition > 0.5 && reachOver(career, player) > -8 ? round5(valueOf(player) * (1.3 + (1 - c.ambition) * 1.4)) : 0
  const goalBonus = player.pos === 'FW' ? round1(wage * (0.3 + c.greed * 0.4)) : player.pos === 'MF' && c.greed > 0.55 ? round1(wage * 0.25) : 0
  return { wage, years, signOn, status, clause, goalBonus }
}

/** How [offer] sits with a player who asks [demand]: 0 or more and he signs. */
export function appeal(demand: Terms, offer: Terms, c: Character): number {
  let score = (offer.wage / demand.wage - 1) * (2.4 + c.greed * 2)
  score += ((offer.signOn - demand.signOn) / Math.max(1, demand.wage * 12)) * (0.5 + c.greed * 0.6)
  score -= Math.abs(offer.years - demand.years) * (0.03 + c.security * 0.07)
  const steps = STATUSES.indexOf(offer.status) - STATUSES.indexOf(demand.status)
  score += steps < 0 ? -steps * 0.05 : -steps * (0.1 + c.ambition * 0.18)
  if (demand.clause) {
    if (!offer.clause) score -= 0.12 + c.ambition * 0.2
    else score += offer.clause <= demand.clause ? ((demand.clause - offer.clause) / demand.clause) * 0.15 : -((offer.clause - demand.clause) / demand.clause) * 0.4
  } else if (offer.clause) score += 0.03
  if (demand.goalBonus) score += ((offer.goalBonus - demand.goalBonus) / demand.goalBonus) * 0.12
  else score += Math.min(0.1, (offer.goalBonus / demand.wage) * 0.1)
  return score
}

/** What his club takes at least for [player]: less with his contract running out, more for one of its best. */
function floorFor(career: Career, player: Player, random: Random): number {
  const squad = squadOf(career, player.club).sort((a, b) => overall(b) - overall(a))
  const best = squad.indexOf(player)
  const contract = [0.7, 0.7, 0.88, 1, 1.06][Math.min(4, player.con)]!
  return round5(valueOf(player) * contract * (best >= 0 && best < 3 ? 1.15 : 1) * (0.93 + random.next() * 0.16))
}

export type TalkRefusal = 'full' | 'unwilling' | 'cooling' | 'sulking' | 'pending'

/** Weeks until [player] talks with us again; 0 if he would now. */
export const coolingWeeks = (career: Career, player: Player) => Math.max(0, (career.talks?.[player.id] ?? 0) - career.week)

/** Why talks with [player] cannot start, if they cannot. */
export function talkRefusal(career: Career, player: Player, renewal = player.club === career.clubId): TalkRefusal | undefined {
  if (isPending(career, player.id)) return 'pending'
  if (coolingWeeks(career, player)) return 'cooling'
  if (renewal) return player.form < -1.2 && overall(player) > 55 ? 'sulking' : reachOver(career, player) > 6 ? 'unwilling' : undefined
  if (squadOf(career, career.clubId).length + (career.pending?.length ?? 0) >= 30) return 'full'
  if (reachOver(career, player) > 6) return 'unwilling'
  return undefined
}

/** Opens talks about [player]: about the fee first if a club holds him, else about the contract. */
export function startTalk(career: Career, player: Player): Talk {
  const renewal = player.club === career.clubId
  const random = new Random(career.seed, `talk|${player.id}|${career.week}`)
  const c = characterOf(player)
  const floor = renewal || player.club === 0 ? 0 : floorFor(career, player, random)
  const demand = demandsOf(career, player, renewal)
  const famous = overall(player) >= TIERS[ownClub(career).tier]!.strength + 2
  const others = career.clubs.filter((club) => club.id !== career.clubId && club.id !== player.club && club.tier < 3)
  const rival = !renewal && others.length && random.next() < (famous ? 0.65 : 0.3)
    ? { at: 0.3 + random.next() * 0.35, club: random.pick(others).name, called: false }
    : undefined
  return {
    player: player.id, renewal, phase: floor ? 'fee' : 'contract',
    floor, ask: floor ? Math.max(askingPrice(player), round5(floor * 1.15)) : 0, clubPatience: 3 + random.int(2), fee: 0, sellOn: 0,
    demand, character: c, patience: 3 + Math.round((1 - c.greed) * 2) + random.int(2), mood: 'open', rival,
  }
}

/** What a share of a later sale is worth to the selling club, as a part of the fee. */
const sellOnWorth = (pct: number) => 1 + (pct / 100) * 0.7

/** We offer [fee] (and [sellOn] percent of a later sale) to the club. */
export function offerFee(career: Career, talk: Talk, fee: number, sellOn: number) {
  if (talk.phase !== 'fee') return
  const worth = fee * sellOnWorth(sellOn)
  if (worth >= talk.floor || worth >= talk.ask) {
    talk.fee = fee
    talk.sellOn = sellOn
    talk.phase = 'contract'
    talk.mood = 'open'
    return
  }
  const insulting = worth < talk.floor * 0.7
  talk.clubPatience -= insulting ? 2 : 1
  if (talk.clubPatience <= 0) return fail(career, talk, 'walk')
  // The club comes down part of the way, never below its least.
  talk.ask = Math.max(talk.floor, round5(talk.ask - (talk.ask - worth) * (insulting ? 0.1 : 0.35)))
  talk.mood = insulting ? 'insulted' : worth >= talk.floor * 0.9 ? 'close' : 'far'
}

/** We offer [terms] to the player; true when he signs. */
export function offerTerms(career: Career, talk: Talk, terms: Terms): boolean {
  if (talk.phase !== 'contract') return false
  talk.last = { ...terms }
  const score = appeal(talk.demand, terms, talk.character)
  if (score >= -0.01) {
    talk.phase = 'done'
    talk.mood = 'accept'
    return true
  }
  const insulting = score < -0.4
  talk.patience -= insulting ? 2 : 1
  if (talk.patience <= 0) {
    fail(career, talk, 'walk')
    return false
  }
  // He gives a little on money where the offer came close; a greedy one less.
  const give = (insulting ? 0.05 : 0.25) * (1.1 - talk.character.greed)
  if (terms.wage < talk.demand.wage) talk.demand.wage = round1(talk.demand.wage - (talk.demand.wage - terms.wage) * give)
  if (terms.signOn < talk.demand.signOn) talk.demand.signOn = Math.round(talk.demand.signOn - (talk.demand.signOn - terms.signOn) * give)
  talk.mood = insulting ? 'insulted' : score > -0.12 ? 'close' : 'far'
  return false
}

/** Another club calls him in the middle of the talks: he asks for more. */
export function rivalCalls(talk: Talk) {
  if (!talk.rival || talk.rival.called || talk.phase !== 'contract') return
  talk.rival.called = true
  talk.demand.wage = round1(talk.demand.wage * 1.08)
  talk.demand.signOn = Math.round(talk.demand.signOn * 1.1)
  talk.mood = 'rival'
}

/** The clock ran out, or we left the table. */
export function fail(career: Career, talk: Talk, mood: Mood = 'walk') {
  talk.phase = 'failed'
  talk.mood = mood
  career.talks = { ...(career.talks ?? {}), [talk.player]: career.week + COOL_OFF }
  for (const [id, week] of Object.entries(career.talks)) if (week <= career.week) delete career.talks[id]
}

/** What the deal costs: the fee and the signing fee. */
export const dealCost = (talk: Talk, terms: Terms) => talk.fee + terms.signOn
/** The money free for a deal: what is in the bank less what agreed transfers will cost. */
export const freeMoney = (career: Career) => career.money - committed(career)

/** Whether a deal for [player] agreed now waits for the next window: a transfer from a club while the window is shut (one without a club signs at once). */
export const waitsForWindow = (career: Career, talk: Talk, player: Player) => !talk.renewal && player.club > 0 && !marketOpen(career.day)

/**
 * Closes the deal after he agreed: signs (or keeps) him now, or, outside a window, books the
 * transfer for the next one ('later'); 'money' if the club cannot pay it.
 */
export function closeDeal(career: Career, talk: Talk, player: Player, terms: Terms): 'money' | 'later' | undefined {
  if (freeMoney(career) < dealCost(talk, terms)) return 'money'
  if (waitsForWindow(career, talk, player)) {
    career.pending = [...(career.pending ?? []), { player: player.id, seller: player.club, fee: talk.fee, sellOn: talk.sellOn, terms: { ...terms } }]
    career.market = career.market.filter((id) => id !== player.id)
    return 'later'
  }
  signPlayer(career, player, talk.renewal ? undefined : { seller: player.club, fee: talk.fee, sellOn: talk.sellOn }, terms)
  pickTeam(career)
  return undefined
}

/** The wage bill a week after [terms] for [player], against the board's budget. */
export function billAfter(career: Career, player: Player, terms: Terms) {
  return round1(wageBill(career) - (player.club === career.clubId ? player.wage : 0) + terms.wage)
}

/** The club's name across the table. */
export const sellerName = (career: Career, player: Player) => (player.club > 0 ? clubById(career, player.club).name : '')
