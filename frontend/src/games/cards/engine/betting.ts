import type { BankState } from './token-manager'
import { note, nextSeat } from './types'

/** How much a raise may be: any amount, at most the pot, or fixed steps. */
export type LimitType = 'nolimit' | 'potlimit' | 'fixed'

/** The betting of one poker hand: what each seat put in on this street and in the whole hand. */
export type Betting = {
  limit: LimitType
  bets: number[]
  committed: number[]
  folded: boolean[]
  allIn: boolean[]
  acted: boolean[]
  /** The seat to act, -1 when nobody is. */
  current: number
  highBet: number
  lastRaise: number
  raises: number
  /** The big blind, the smallest bet; in fixed limit the size of every bet and raise on this street. */
  unit: number
}

export type PokerState = BankState & { betting: Betting; dealer: number }

export type BetAction = { type: 'fold' } | { type: 'check' } | { type: 'call' } | { type: 'raise'; to: number }

export function newBetting(seats: number, limit: LimitType, unit: number, folded: boolean[]): Betting {
  const zeros = () => Array<number>(seats).fill(0)
  return {
    limit,
    bets: zeros(),
    committed: zeros(),
    folded: [...folded],
    allIn: Array<boolean>(seats).fill(false),
    acted: Array<boolean>(seats).fill(false),
    current: -1,
    highBet: 0,
    lastRaise: unit,
    raises: 0,
    unit,
  }
}

/** Moves up to [amount] of [seat]'s stack into its bet, e.g. a blind or an ante ([ante] goes into the pot, not the bet). */
export function post(state: PokerState, seat: number, amount: number, ante = false): number {
  const paid = Math.min(amount, state.bank.stacks[seat]!)
  state.bank.stacks[seat]! -= paid
  state.betting.committed[seat]! += paid
  if (!ante) state.betting.bets[seat]! += paid
  if (state.bank.stacks[seat] === 0) state.betting.allIn[seat] = true
  return paid
}

const canAct = (betting: Betting, seat: number) => !betting.folded[seat] && !betting.allIn[seat]
export const live = (betting: Betting) => betting.folded.map((folded, seat) => (folded ? -1 : seat)).filter(seat => seat >= 0)

/** The pot: everything put in this hand. */
export const potTotal = (betting: Betting) => betting.committed.reduce((sum, value) => sum + value, 0)

/** Starts a street of betting with the first seat at or after [first] that can act. */
export function startStreet(state: PokerState, first: number, unit: number, keepBets = false) {
  const betting = state.betting
  if (!keepBets) {
    betting.bets.fill(0)
    betting.highBet = 0
  }
  betting.acted.fill(false)
  betting.raises = keepBets ? 1 : 0
  betting.unit = unit
  betting.lastRaise = unit
  betting.current = firstActor(betting, first)
  if (betting.current >= 0 && streetDone(betting)) betting.current = -1
}

function firstActor(betting: Betting, from: number): number {
  const count = betting.bets.length
  for (let step = 0; step < count; step++) {
    const seat = (from + step) % count
    if (canAct(betting, seat)) return seat
  }
  return -1
}

/** Whether the street's betting is over: everyone who can still act has acted and matched the high bet. */
export function streetDone(betting: Betting): boolean {
  const players = live(betting)
  if (players.length <= 1) return true
  const acting = players.filter(seat => !betting.allIn[seat])
  if (acting.length === 0) return true
  // The one player left with chips has nobody to bet against: it only answers a bet it has not matched.
  if (acting.length === 1) return betting.bets[acting[0]!]! >= betting.highBet
  return acting.every(seat => betting.acted[seat] && betting.bets[seat] === betting.highBet)
}

/** What [seat] may do now: whether it may check, what a call costs, and the range of a raise. */
export function options(state: PokerState, seat: number) {
  const { betting, bank } = state
  const stack = bank.stacks[seat]!
  const toCall = Math.min(betting.highBet - betting.bets[seat]!, stack)
  const most = betting.bets[seat]! + stack
  let minTo = betting.highBet + Math.max(betting.lastRaise, betting.unit)
  let maxTo = most
  if (betting.limit === 'fixed') {
    minTo = betting.highBet + betting.unit
    maxTo = minTo
  } else if (betting.limit === 'potlimit') {
    maxTo = betting.highBet + potTotal(betting) + (betting.highBet - betting.bets[seat]!)
  }
  maxTo = Math.min(maxTo, most)
  minTo = Math.min(minTo, most)
  const capped = betting.limit === 'fixed' && betting.raises >= 4
  const othersCanCall = live(betting).some(other => other !== seat && !betting.allIn[other])
  return {
    canCheck: betting.bets[seat]! >= betting.highBet,
    toCall,
    canRaise: !capped && othersCanCall && most > betting.highBet,
    minTo,
    maxTo: Math.max(minTo, maxTo),
  }
}

/** Applies a bet action; afterwards the turn moves on, or [Betting.current] is -1 when the street is over. */
export function bet(state: PokerState, seat: number, action: BetAction): string | undefined {
  const betting = state.betting
  if (betting.current !== seat) return 'cards.errors.notYourTurn'
  const can = options(state, seat)
  switch (action.type) {
    case 'fold':
      betting.folded[seat] = true
      note(state, 'cards.events.fold', { who: seat })
      break
    case 'check':
      if (!can.canCheck) return 'cards.errors.mustCall'
      note(state, 'cards.events.check', { who: seat })
      break
    case 'call': {
      if (can.toCall <= 0) return 'cards.errors.nothingToCall'
      post(state, seat, can.toCall)
      note(state, betting.allIn[seat] ? 'cards.events.allIn' : 'cards.events.call', { who: seat, values: { amount: betting.bets[seat]! } })
      break
    }
    case 'raise': {
      if (!can.canRaise) return 'cards.errors.noRaise'
      const to = Math.round(action.to)
      if (!(to >= can.minTo && to <= can.maxTo)) return 'cards.errors.raiseRange'
      const raisedBy = to - betting.highBet
      post(state, seat, to - betting.bets[seat]!)
      if (raisedBy >= betting.lastRaise) betting.lastRaise = raisedBy
      betting.highBet = Math.max(betting.highBet, betting.bets[seat]!)
      betting.raises++
      // A raise asks everyone else again.
      betting.acted.fill(false)
      note(state, betting.allIn[seat] ? 'cards.events.allIn' : 'cards.events.raise', { who: seat, values: { amount: betting.bets[seat]! } })
      break
    }
  }
  betting.acted[seat] = true
  betting.current = streetDone(betting) ? -1 : firstActor(betting, nextSeat(seat, betting.bets.length))
  return undefined
}

export type Pot = { amount: number; eligible: number[] }

/** The main pot and the side pots: each all-in level caps what its player can win. */
export function pots(betting: Betting): Pot[] {
  const players = live(betting)
  const levels = [...new Set(players.map(seat => betting.committed[seat]!))].filter(level => level > 0).sort((a, b) => a - b)
  const result: Pot[] = []
  let previous = 0
  for (const level of levels) {
    const amount = betting.committed.reduce((sum, paid) => sum + Math.max(0, Math.min(paid, level) - previous), 0)
    if (amount > 0) result.push({ amount, eligible: players.filter(seat => betting.committed[seat]! >= level) })
    previous = level
  }
  // What folded players put in above the highest level goes to the last pot.
  const rest = betting.committed.reduce((sum, paid) => sum + Math.max(0, paid - previous), 0)
  if (rest > 0) {
    if (result.length) result[result.length - 1]!.amount += rest
    else result.push({ amount: rest, eligible: players })
  }
  return result
}

/** Pays out every pot to the best [scores] among its players; an odd token goes to the first winner after the dealer. */
export function payOut(state: PokerState, scores: (number | undefined)[]): Record<number, number> {
  const won: Record<number, number> = {}
  const count = state.seats.length
  for (const pot of pots(state.betting)) {
    const best = Math.max(...pot.eligible.map(seat => scores[seat] ?? -1))
    const winners = pot.eligible.filter(seat => (scores[seat] ?? -1) === best)
      .sort((a, b) => (a - state.dealer - 1 + count) % count - (b - state.dealer - 1 + count) % count)
    const share = Math.floor(pot.amount / winners.length)
    let odd = pot.amount - share * winners.length
    for (const seat of winners) {
      const amount = share + (odd-- > 0 ? 1 : 0)
      state.bank.stacks[seat]! += amount
      won[seat] = (won[seat] ?? 0) + amount
    }
  }
  state.betting.committed.fill(0)
  state.betting.bets.fill(0)
  return won
}
