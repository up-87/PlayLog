import type { Random } from '../random'
import {
  BUILDS, CAPACITY, clubById, makePlayer, overall, playerById, squadOf, TIERS, valueOf, wageFor,
  type Career, type Note, type Player,
} from './model'
import { acceptJob, answerPromise, calendarOf, note, payOut, sell } from './season'

/*
 * What happens between the matches: a player wants more money, the paper wants an interview, a
 * storm hits the stand. Each event is a note on the desk with choices; what is chosen changes the
 * money, the fans, the board or a player. Offers for players and for the manager are decided the
 * same way.
 */

type Made = { params?: Note['params']; data?: Note['data']; choices: string[] }
type EventDef = {
  /** How likely it is now; 0 when it cannot happen. */
  weight: (career: Career) => number
  make: (career: Career, random: Random) => Made | undefined
  resolve: (career: Career, note: Note, choice: string, random: Random) => void
}

const squad = (career: Career) => squadOf(career, career.clubId)
const best = (career: Career, count: number) => [...squad(career)].sort((a, b) => overall(b) - overall(a)).slice(0, count)
const tierMoney = (career: Career, base: number) => Math.round(base * [6, 2.5, 1, 0.5][clubById(career, career.clubId).tier]!)
const player = (career: Career, note: Note) => playerById(career, note.data?.player ?? 0)
const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value * 10) / 10))
function mood(career: Career, fans = 0, board = 0) {
  career.fans = clamp(career.fans + fans)
  career.board = clamp(career.board + board)
}
const form = (target: Player | undefined, by: number) => { if (target) target.form = Math.max(-3, Math.min(3, target.form + by)) }

export const EVENTS: Record<string, EventDef> = {
  /** Never drawn: comes after matches a player promised a part sat out (season.ts). */
  promise: {
    weight: () => 0,
    make: () => undefined,
    resolve: (career, note, choice) => {
      const target = player(career, note)
      if (target && target.club === career.clubId) answerPromise(career, target, choice)
    },
  },
  raise: {
    weight: () => 3,
    make: (career, random) => {
      const target = random.pick(best(career, 8))
      if (!target) return undefined
      const wage = Math.round(target.wage * 1.3 * 10) / 10
      return { params: { player: target.name, wage }, data: { player: target.id, wage }, choices: ['accept', 'refuse'] }
    },
    resolve: (career, note, choice) => {
      const target = player(career, note)
      if (!target) return
      if (choice === 'accept') {
        target.wage = note.data!.wage!
        form(target, 1.5)
      } else form(target, -2)
    },
  },
  interview: {
    weight: () => 3,
    make: () => ({ choices: ['confident', 'modest', 'provoke'] }),
    resolve: (career, _, choice) => {
      if (choice === 'confident') mood(career, 4, -1)
      else if (choice === 'modest') mood(career, -1, 3)
      else {
        mood(career, 7, -4)
        for (const member of squad(career)) form(member, 0.4)
      }
    },
  },
  party: {
    weight: () => 2,
    make: (career, random) => {
      const target = random.pick(squad(career).filter((member) => member.age < 30))
      return target && { params: { player: target.name }, data: { player: target.id }, choices: ['fine', 'bench', 'ignore'] }
    },
    resolve: (career, note, choice) => {
      const target = player(career, note)
      if (choice === 'fine') {
        payOut(career, 'events', 5)
        form(target, -1)
      } else if (choice === 'bench') {
        form(target, -2)
        if (target) target.ban = Math.max(target.ban, 1)
        mood(career, 0, 3)
      } else mood(career, -2, -4)
    },
  },
  bid: {
    weight: (career) => (career.day >= 0 && (career.day < 7 || (career.day >= 24 && career.day < 30)) ? 3 : 0),
    make: (career, random) => {
      const target = random.pick(best(career, 5))
      const buyers = career.clubs.filter((club) => club.tier <= clubById(career, career.clubId).tier && club.id !== career.clubId)
      if (!target || !buyers.length) return undefined
      const buyer = random.pick(buyers)
      const fee = Math.round((valueOf(target) * (1.1 + random.next() * 0.5)) / 5) * 5
      return { params: { player: target.name, club: buyer.name, fee }, data: { player: target.id, club: buyer.id, fee }, choices: ['accept', 'haggle', 'decline'] }
    },
    resolve: (career, note, choice, random) => {
      const target = player(career, note)
      if (!target) return
      if (choice === 'accept') sell(career, target, note.data!.club!, note.data!.fee!)
      else if (random.next() < 0.5) form(target, -1.5)
    },
  },
  flu: {
    weight: (career) => (career.day > calendarOf(career).days.length * 0.22 && career.day < calendarOf(career).days.length * 0.75 ? 1.5 : 0),
    make: () => ({ choices: ['rest', 'trainOn'] }),
    resolve: (career, _, choice, random) => {
      const ill = random.shuffle(squad(career)).slice(0, random.between(3, 6))
      for (const member of ill) member.fit = Math.max(20, member.fit - (choice === 'rest' ? 12 : 28))
      if (choice === 'rest') career.training.intensity = 0
    },
  },
  friendly: {
    weight: () => 2,
    make: (career) => {
      const money = tierMoney(career, 40)
      return { params: { money }, data: { money }, choices: ['accept', 'decline'] }
    },
    resolve: (career, note, choice) => {
      if (choice !== 'accept') return
      payOut(career, 'events', note.data!.money!)
      for (const member of squad(career)) member.fit = Math.max(20, member.fit - 8)
    },
  },
  openTraining: {
    weight: () => 2,
    make: () => ({ choices: ['yes', 'no'] }),
    resolve: (career, _, choice) => {
      if (choice === 'yes') {
        mood(career, 6)
        career.tactics.familiarity = Math.max(0, career.tactics.familiarity - 5)
      } else mood(career, -3)
    },
  },
  storm: {
    weight: () => 1,
    make: (career) => {
      const money = Math.round(tierMoney(career, 60) + clubById(career, career.clubId).cap * 0.004)
      return { params: { money }, data: { money }, choices: ['repair', 'patch'] }
    },
    resolve: (career, note, choice) => {
      if (choice === 'repair') payOut(career, 'events', -note.data!.money!)
      else {
        payOut(career, 'events', -Math.round(note.data!.money! * 0.25))
        mood(career, -5, -3)
      }
    },
  },
  talent: {
    weight: (career) => (squad(career).length < 30 ? 2 : 0),
    make: (career, random) => {
      const club = clubById(career, career.clubId)
      const target = makePlayer(random, career.country, career.nextId, random.pick(['DF', 'MF', 'FW'] as const), 17, TIERS[Math.min(2, club.tier)]!.strength - 10, 0)
      target.pot = Math.min(97, target.pot + 10 + random.int(8))
      const fee = Math.round(valueOf(target) * 0.6 / 5) * 5
      career.players.push({ ...target, club: -1 })
      career.nextId++
      return { params: { player: target.name, fee, pos: target.pos }, data: { player: target.id, fee }, choices: ['sign', 'pass'] }
    },
    resolve: (career, note, choice) => {
      const target = player(career, note)
      if (!target) return
      if (choice === 'sign' && career.money >= note.data!.fee!) {
        payOut(career, 'transfers', -note.data!.fee!)
        target.club = career.clubId
        target.con = 3
        target.wage = Math.max(0.5, Math.round(wageFor(overall(target)) * 0.6 * 10) / 10)
      } else career.players = career.players.filter((other) => other !== target)
    },
  },
  tv: {
    weight: (career) => (clubById(career, career.clubId).tier <= 1 ? 2 : 1),
    make: (career) => {
      const money = tierMoney(career, 35)
      return { params: { money }, data: { money }, choices: ['accept', 'decline'] }
    },
    resolve: (career, note, choice) => {
      if (choice === 'accept') {
        payOut(career, 'events', note.data!.money!)
        mood(career, -4)
      } else mood(career, 1, -1)
    },
  },
  mayor: {
    weight: (career) => (career.fans >= 60 && career.facilities.stands < CAPACITY.length - 1 ? 1.5 : 0),
    make: (career) => {
      const money = Math.round(BUILDS.stands.cost[career.facilities.stands + 1]! * 0.3)
      return { params: { money }, data: { money }, choices: ['accept', 'decline'] }
    },
    resolve: (career, note, choice) => {
      if (choice === 'accept') {
        payOut(career, 'events', note.data!.money!)
        mood(career, 2, 2)
      }
    },
  },
  unhappy: {
    weight: (career) => (squad(career).some((member) => member.form < -1.5) ? 2.5 : 0),
    make: (career, random) => {
      const target = random.pick(squad(career).filter((member) => member.form < -1.5))
      return target && { params: { player: target.name }, data: { player: target.id }, choices: ['talk', 'list', 'ignore'] }
    },
    resolve: (career, note, choice, random) => {
      const target = player(career, note)
      if (!target) return
      if (choice === 'talk') form(target, random.next() < 0.6 ? 2 : -0.5)
      else if (choice === 'list') {
        if (!career.listed.includes(target.id)) career.listed.push(target.id)
        form(target, 1)
      } else {
        form(target, -1)
        for (const member of squad(career)) form(member, -0.2)
      }
    },
  },
  charity: {
    weight: () => 1.5,
    make: () => ({ choices: ['play', 'decline'] }),
    resolve: (career, _, choice) => {
      if (choice === 'play') {
        mood(career, 5, 1)
        for (const member of squad(career)) member.fit = Math.max(20, member.fit - 10)
      } else mood(career, -2)
    },
  },
  boardYouth: {
    weight: (career) => (squad(career).some((member) => member.age <= 20) ? 1.5 : 0),
    make: (career, random) => {
      const target = random.pick(squad(career).filter((member) => member.age <= 20))
      return target && { params: { player: target.name }, data: { player: target.id }, choices: ['promise', 'refuse'] }
    },
    resolve: (career, note, choice) => {
      const target = player(career, note)
      if (choice === 'promise') {
        mood(career, 1, 4)
        form(target, 2)
        if (target && !career.tactics.eleven.includes(target.id)) career.tactics.auto = false
      } else mood(career, 0, -3)
    },
  },
  overload: {
    weight: (career) => (squad(career).some((member) => member.fit < 65 && member.inj === 0) ? 2.5 : 0),
    make: (career, random) => {
      const target = random.pick(squad(career).filter((member) => member.fit < 65 && member.inj === 0))
      return target && { params: { player: target.name }, data: { player: target.id }, choices: ['rest', 'playOn'] }
    },
    resolve: (career, decided, choice, random) => {
      const target = player(career, decided)
      if (!target) return
      if (choice === 'rest') {
        target.fit = Math.min(100, target.fit + 20)
        target.ban = Math.max(target.ban, 1)
      } else if (random.next() < 0.4) {
        target.inj = random.between(2, 5)
        note(career, 'injury', { player: target.name, weeks: target.inj }, { player: target.id })
      }
    },
  },
  scoutTip: {
    weight: (career) => (career.staff.scout ? 1 + career.staff.scout.level * 0.4 : 0),
    make: (career, random) => {
      const pool = career.players.filter((other) => other.club > 0 && other.club !== career.clubId && other.age <= 22 && other.pot - overall(other) >= 10)
      const target = random.pick(pool)
      if (!target) return undefined
      if (!career.market.includes(target.id)) career.market.unshift(target.id)
      return { params: { player: target.name, club: clubById(career, target.club).name, pot: target.pot }, data: { player: target.id }, choices: ['ok'] }
    },
    resolve: () => {},
  },
  sponsorParty: {
    weight: (career) => (career.sponsor ? 1.5 : 0),
    make: (career) => {
      const money = tierMoney(career, 25)
      return { params: { money, sponsor: career.sponsor!.name }, data: { money }, choices: ['attend', 'skip'] }
    },
    resolve: (career, note, choice) => {
      if (choice === 'attend') {
        payOut(career, 'sponsor', note.data!.money!)
        career.tactics.familiarity = Math.max(0, career.tactics.familiarity - 4)
      } else mood(career, 0, -2)
    },
  },
  legend: {
    weight: () => 0.8,
    make: () => ({ choices: ['honour', 'decline'] }),
    resolve: (career, _, choice) => {
      if (choice === 'honour') {
        payOut(career, 'events', -tierMoney(career, 8))
        mood(career, 6, 1)
      } else mood(career, -2)
    },
  },
}

/** Maybe an event this week, weighted by what fits the club now. */
export function rollEvent(career: Career, random: Random) {
  const options = Object.entries(EVENTS).map(([key, def]) => ({ key, def, weight: def.weight(career) })).filter((entry) => entry.weight > 0)
  let roll = random.next() * options.reduce((sum, entry) => sum + entry.weight, 0)
  for (const entry of options) {
    if ((roll -= entry.weight) > 0) continue
    const made = entry.def.make(career, random)
    if (made) note(career, entry.key, made.params, made.data, made.choices)
    return
  }
}

/** The manager decides [note] with [choice]; the note is put away. */
export function decide(career: Career, noteId: number, choice: string, random: Random) {
  const decided = career.notes.find((entry) => entry.id === noteId)
  if (!decided?.choices?.includes(choice)) return
  career.notes = career.notes.filter((entry) => entry !== decided)
  if (choice === 'haggle') return haggle(career, decided, random)
  if (decided.key === 'offer' || decided.key === 'offerUp') {
    const target = player(career, decided)
    if (choice === 'accept' && target && target.club === career.clubId) sell(career, target, decided.data!.club!, decided.data!.fee!)
    return
  }
  if (decided.key === 'job') {
    if (choice === 'accept') acceptJob(career, decided.data!.club!)
    return
  }
  EVENTS[decided.key]?.resolve(career, decided, choice, random)
}

/** We ask a buyer for more: it raises its offer once, or it is gone. A bid nobody asked for is already generous. */
function haggle(career: Career, offer: Note, random: Random) {
  const target = player(career, offer)
  if (!target || target.club !== career.clubId) return
  const club = clubById(career, offer.data!.club!)
  if (random.next() > (offer.key === 'bid' ? 0.45 : 0.62)) {
    note(career, 'offerGone', { player: target.name, club: club.name })
    return
  }
  const fee = Math.round((offer.data!.fee! * (1.08 + random.next() * 0.1)) / 5) * 5
  note(career, 'offerUp', { player: target.name, club: club.name, fee }, { player: target.id, club: club.id, fee }, ['accept', 'decline'])
}
