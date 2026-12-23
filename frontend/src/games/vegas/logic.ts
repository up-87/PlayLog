import type { Card } from '../cards/engine/card-engine'
import type { Level } from '../registry'
import {
  BACKED_OFF, CASINO_IDS, CASINOS, ESCORT, FACE_HEAT, FINE, ITEM_PRICE, LEVEL_RULES, LOOK_PRICE, MOTEL_RENT, NIGHT_MINUTES, WATCHED,
  type Casino, type CasinoId, type ItemId, type LookId,
} from './data'

/*
 * A run of Vegas Heat, as it is kept: the nights left, the cash in the pocket, the chips of each
 * casino (which only its own cage turns back into cash), the costumes and what each casino
 * remembers of the player: how hot each look runs there, how well it knows the face, the looks it
 * backed off blackjack or threw out. Pure, so the specs can play it.
 */

export type Run = {
  v: 1
  seed: string
  level: Level
  night: number
  /** Minutes past 20:00. */
  minute: number
  cash: number
  chips: Record<CasinoId, number>
  looks: LookId[]
  wearing: LookId
  items: ItemId[]
  /** Heat per casino, per look worn there (0–100). */
  heat: Record<CasinoId, Partial<Record<LookId, number>>>
  /** How well each casino knows the face: times caught, or shown on an ID. */
  face: Record<CasinoId, number>
  /** Looks backed off blackjack. */
  barred: Record<CasinoId, LookId[]>
  /** Looks thrown out: seen in one, security comes. */
  banned: Record<CasinoId, LookId[]>
  /** Thrown out once: caught again there means the police. */
  trespass: Record<CasinoId, boolean>
  /** Paid out by each cage tonight. */
  cashed: Record<CasinoId, number>
  stats: { hands: number; spins: number; pokerHands: number; biggest: number; caught: number; escapes: number; cashedOut: number }
  /** Where on the strip the player last stood (a door). */
  door: string
  seenIntro: boolean
  over?: 'WON' | 'LOST'
}

const perCasino = <T>(make: () => T) => Object.fromEntries(CASINO_IDS.map(id => [id, make()])) as Record<CasinoId, T>

export function newRun(seed: string, level: Level): Run {
  return {
    v: 1, seed, level, night: 1, minute: 0,
    cash: LEVEL_RULES[level].cash,
    chips: perCasino(() => 0),
    looks: ['own'], wearing: 'own', items: [],
    heat: perCasino(() => ({})), face: perCasino(() => 0),
    barred: perCasino(() => []), banned: perCasino(() => []), trespass: perCasino(() => false), cashed: perCasino(() => 0),
    stats: { hands: 0, spins: 0, pokerHands: 0, biggest: 0, caught: 0, escapes: 0, cashedOut: 0 },
    door: 'motel', seenIntro: false,
  }
}

export const goalOf = (run: Run) => LEVEL_RULES[run.level].goal
export const nightsOf = (run: Run) => LEVEL_RULES[run.level].nights
export const chipsTotal = (run: Run) => CASINO_IDS.reduce((sum, id) => sum + run.chips[id], 0)

// ---- Heat ----

/** How hot the player runs at [casino] in the look worn now: the look's own heat and the face's. */
export function heatOf(run: Run, casino: CasinoId): number {
  return Math.min(100, Math.round((run.heat[casino][run.wearing] ?? 0) + run.face[casino] * FACE_HEAT))
}

/** Adds heat at [casino] to the look worn, scaled by the level; less (negative) cools it. */
export function addHeat(run: Run, casino: CasinoId, amount: number) {
  const scaled = amount > 0 ? amount * LEVEL_RULES[run.level].heat : amount
  const had = run.heat[casino][run.wearing] ?? 0
  run.heat[casino][run.wearing] = Math.max(0, Math.min(100, had + scaled))
}

export const isBanned = (run: Run, casino: CasinoId) => run.banned[casino].includes(run.wearing)
export const isBarred = (run: Run, casino: CasinoId) => run.barred[casino].includes(run.wearing) || isBanned(run, casino)

/** The Hi-Lo count of a card: small ones +1, tens and aces −1. */
export function hiLo(card: Card): number {
  const rank = card.rank ?? 0
  if (rank >= 2 && rank <= 6) return 1
  if (rank >= 10) return -1
  return 0
}

/** The running count spread over the decks left in the shoe. */
export const trueCount = (running: number, cardsLeft: number) => running / Math.max(0.5, cardsLeft / 52)

/**
 * The heat one hand of blackjack brings: a little for the time at the table; much for a big bet
 * made when the shoe is rich in tens (what the pit looks for in a counter); some for winning; all
 * of it doubled with the pit boss standing there, and a bit more under cameras.
 */
export function handHeat(casino: Casino, hand: { bet: number; trueCount: number; net: number; watched: boolean }): number {
  const spread = hand.bet / casino.blackjack.minBet
  let heat = 0.4
  if (hand.trueCount >= 2 && spread >= 4) heat += 3 + Math.min(6, spread / 4)
  else if (hand.trueCount >= 2 && spread >= 2) heat += 1.5
  else if (hand.trueCount <= -1 && spread >= 4) heat -= 2
  if (hand.net > 0) heat += (hand.net / casino.blackjack.maxBet) * 5
  else if (hand.net < 0) heat -= 0.4
  return heat * casino.watch * (hand.watched ? 2 : casino.cameras ? 1.25 : 1)
}

/** What heat leads to at a blackjack table: being watched, backed off, or walked out by security. */
export function pitReaction(run: Run, casino: CasinoId): 'none' | 'watch' | 'backoff' | 'escort' {
  const heat = heatOf(run, casino)
  if (heat >= ESCORT) return 'escort'
  if (heat >= BACKED_OFF) return 'backoff'
  if (heat >= WATCHED) return 'watch'
  return 'none'
}

export function backOff(run: Run, casino: CasinoId) {
  if (!run.barred[casino].includes(run.wearing)) run.barred[casino].push(run.wearing)
}

/** Walked out by security: the look is thrown out, the face known better, and the next time it is the police. */
export function escortOut(run: Run, casino: CasinoId) {
  if (!run.banned[casino].includes(run.wearing)) run.banned[casino].push(run.wearing)
  run.face[casino]++
  run.trespass[casino] = true
  run.stats.caught++
}

/** Caught where already thrown out: the chips of that casino are kept, a fine is paid, and the night ends in a cell. */
export function arrest(run: Run, casino: CasinoId) {
  run.chips[casino] = 0
  run.cash -= Math.min(run.cash, FINE)
  run.face[casino]++
  run.stats.caught++
  endNight(run, false)
}

/** What being caught at [casino] means now. */
export const caughtMeans = (run: Run, casino: CasinoId): 'escort' | 'arrest' => (run.trespass[casino] ? 'arrest' : 'escort')

// ---- Money ----

export function buyChips(run: Run, casino: CasinoId, amount: number): boolean {
  amount = Math.floor(amount)
  if (amount <= 0 || amount > run.cash) return false
  run.cash -= amount
  run.chips[casino] += amount
  return true
}

export type CageAnswer =
  | { kind: 'paid'; paid: number; withId: boolean }
  | { kind: 'limit'; paid: number; withId: boolean }
  | { kind: 'verify' }
  | { kind: 'security' }
  | { kind: 'nothing' }

/**
 * Cashing out [amount] of [casino]'s chips at its cage. A thrown-out look gets security called; a
 * hot player with a big amount is asked to wait while the chips are "verified"; the cage pays no
 * more than its limit a night; above [Casino.idAbove] it wants an ID (a known face from then on,
 * unless the ID is fake).
 */
export function cashOut(run: Run, casino: CasinoId, amount: number, verified = false): CageAnswer {
  const rules = CASINOS[casino]
  amount = Math.min(Math.floor(amount), run.chips[casino])
  if (amount <= 0) return { kind: 'nothing' }
  if (isBanned(run, casino)) return { kind: 'security' }
  const left = Math.max(0, rules.cashLimit - run.cashed[casino])
  const paid = Math.min(amount, left)
  if (paid <= 0) return { kind: 'limit', paid: 0, withId: false }
  if (!verified && heatOf(run, casino) >= 50 && paid > 2000) return { kind: 'verify' }
  const withId = rules.idAbove !== undefined && paid > rules.idAbove
  if (withId && !run.items.includes('fakeId')) run.face[casino]++
  run.chips[casino] -= paid
  run.cash += paid
  run.cashed[casino] += paid
  run.stats.cashedOut += paid
  addHeat(run, casino, (paid / rules.cashLimit) * 8)
  return { kind: paid < amount ? 'limit' : 'paid', paid, withId }
}

/** Whether the chips "verified" at a hot player's request are paid after the wait: the hotter, the likelier security comes instead. */
export const verifyPasses = (run: Run, casino: CasinoId, roll: number) => roll >= heatOf(run, casino) / 140

/** A slot win that big is checked by an attendant, who may call the machine broken. */
export const bigSlotWin = (win: number, coin: number) => win >= 150 * coin
export const stiffed = (casino: CasinoId, roll: number) => roll < CASINOS[casino].stiff
/** What the house offers instead of a jackpot it calls a malfunction. */
export const compFor = (win: number) => Math.max(100, Math.round(win * 0.05 / 10) * 10)

// ---- Time ----

/** Lets [minutes] of the night pass; true once it is morning (then the night is over). */
export function passTime(run: Run, minutes: number): boolean {
  run.minute += minutes
  if (run.minute < NIGHT_MINUTES) return false
  endNight(run, true)
  return true
}

/**
 * The night is over: the motel is paid (none in a cell), every cage's count starts again, heat
 * cools by half everywhere; after the last night the run ends, won if the cash reached the goal.
 */
export function endNight(run: Run, motel: boolean) {
  if (motel) run.cash -= Math.min(run.cash, MOTEL_RENT)
  run.night++
  run.minute = 0
  for (const id of CASINO_IDS) {
    run.cashed[id] = 0
    for (const look of Object.keys(run.heat[id]) as LookId[]) run.heat[id][look] = Math.floor((run.heat[id][look] ?? 0) * 0.5)
    // A backed-off look may play blackjack again once it has cooled off.
    run.barred[id] = run.barred[id].filter(look => (run.heat[id][look] ?? 0) + run.face[id] * FACE_HEAT >= BACKED_OFF / 2)
  }
  run.door = 'motel'
  if (run.night > nightsOf(run)) run.over = run.cash >= goalOf(run) ? 'WON' : 'LOST'
  else checkBroke(run)
}

/** Out of everything: no cash, no chips worth a bet anywhere. */
export function checkBroke(run: Run) {
  if (!run.over && run.cash + chipsTotal(run) < 5) run.over = 'LOST'
}

/** Flies home with the cash, once it reached the goal. */
export function flyHome(run: Run): boolean {
  if (run.cash < goalOf(run)) return false
  run.over = 'WON'
  return true
}

// ---- The shop ----

export function buyLook(run: Run, look: LookId): boolean {
  if (run.looks.includes(look) || run.cash < LOOK_PRICE[look]) return false
  run.cash -= LOOK_PRICE[look]
  run.looks.push(look)
  run.wearing = look
  return true
}

export function buyItem(run: Run, item: ItemId): boolean {
  if (run.items.includes(item) || run.cash < ITEM_PRICE[item]) return false
  run.cash -= ITEM_PRICE[item]
  run.items.push(item)
  return true
}

export function wear(run: Run, look: LookId): boolean {
  if (!run.looks.includes(look)) return false
  run.wearing = look
  return true
}

/** The clock as "HH:MM". */
export function clock(minute: number): string {
  const total = (20 * 60 + Math.floor(minute)) % (24 * 60)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
