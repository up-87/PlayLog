import type { BaseState, GameEnd, RebuyPolicy, Seat, TokenStart } from './types'
import { note } from './types'

/** The token settings the host chooses for every gambling game. */
export type TokenSettings = { start: number; carryOver: boolean; rebuys: RebuyPolicy }
export const START_TOKENS = [100, 500, 1000, 5000] as const
export const REBUY_POLICIES: readonly RebuyPolicy[] = ['none', 1, 2, 3, 'unlimited']
export const DEFAULT_TOKENS: TokenSettings = { start: 1000, carryOver: false, rebuys: 'none' }

export function checkedTokens(settings: Partial<TokenSettings> | undefined): TokenSettings {
  const start = Math.round(Number(settings?.start))
  return {
    start: Number.isFinite(start) && start >= 10 && start <= 1_000_000 ? start : DEFAULT_TOKENS.start,
    carryOver: settings?.carryOver === true,
    rebuys: REBUY_POLICIES.includes(settings?.rebuys as RebuyPolicy) ? settings!.rebuys! : DEFAULT_TOKENS.rebuys,
  }
}

/**
 * The session's bankrolls: with carry-over, what each player ends a gambling game with is what they
 * start the next one with; otherwise everyone starts every game fresh. The host keeps them until
 * it resets them or the table breaks up.
 */
export class TokenManager {
  balances: Record<string, number> = {}

  /** What [seats] start a game with under [settings]. */
  stacksFor(seats: readonly Seat[], settings: TokenSettings): TokenStart {
    const stacks = seats.map(seat => {
      const kept = settings.carryOver ? this.balances[seat.id] : undefined
      return kept !== undefined && kept > 0 ? kept : settings.start
    })
    return { stacks, start: settings.start, rebuys: settings.rebuys }
  }

  /** Keeps the stacks a game ended with, for the next one when they carry over. */
  settle(end: GameEnd, settings: TokenSettings) {
    if (!end.tokens || !settings.carryOver) return
    Object.assign(this.balances, end.tokens)
  }

  reset() {
    this.balances = {}
  }
}

/** The tokens of a gambling game, in its state: each seat's stack, rebuys, and whether it is out. */
export type Bank = {
  stacks: number[]
  /** What each seat brought to the table, rebuys included, to tell gain from loss. */
  invested: number[]
  rebuys: number[]
  start: number
  policy: RebuyPolicy
  /** Out of chips with a rebuy left: the seat decides between buying back in and leaving. */
  busted: boolean[]
  /** Out of the game for good: busted without a rebuy, or left. */
  out: boolean[]
}

export type BankState = BaseState & { bank: Bank }

export function newBank(seats: readonly Seat[], tokens: TokenStart | undefined): Bank {
  const start = tokens?.start ?? 1000
  const stacks = seats.map((_, index) => tokens?.stacks[index] ?? start)
  return {
    stacks,
    invested: [...stacks],
    rebuys: seats.map(() => 0),
    start,
    policy: tokens?.rebuys ?? 'none',
    busted: seats.map(() => false),
    out: seats.map(() => false),
  }
}

export function canRebuy(bank: Bank, seat: number): boolean {
  if (bank.out[seat]) return false
  if (bank.policy === 'unlimited') return true
  return bank.policy !== 'none' && bank.rebuys[seat]! < bank.policy
}

/** Buys [seat] back in with the start tokens. */
export function rebuy(state: BankState, seat: number): string | undefined {
  const bank = state.bank
  if (!bank.busted[seat] || !canRebuy(bank, seat)) return 'cards.errors.noRebuy'
  bank.stacks[seat]! += bank.start
  bank.invested[seat]! += bank.start
  bank.rebuys[seat]!++
  bank.busted[seat] = false
  note(state, 'cards.events.rebuy', { who: seat })
  return undefined
}

/** Leaves the game for good: [seat] keeps what it has, and plays no more hands. */
export function leaveTable(state: BankState, seat: number) {
  const bank = state.bank
  if (bank.out[seat]) return
  bank.out[seat] = true
  bank.busted[seat] = false
  note(state, bank.stacks[seat]! > 0 ? 'cards.events.cashedOut' : 'cards.events.eliminated', { who: seat })
}

/** After a hand: every seat with less than [needed] busts; it may buy back in if the rules allow, else it is out. */
export function checkBusts(state: BankState, needed: number) {
  const bank = state.bank
  bank.stacks.forEach((stack, seat) => {
    if (bank.out[seat] || bank.busted[seat] || stack >= needed) return
    if (canRebuy(bank, seat)) bank.busted[seat] = true
    else leaveTable(state, seat)
  })
}

/** The seats still playing: neither out nor waiting to buy back in. */
export const inPlay = (bank: Bank) => bank.stacks.map((_, seat) => seat).filter(seat => !bank.out[seat] && !bank.busted[seat])

/**
 * The end of a gambling game. In a tournament (no rebuys) the last one with tokens wins; otherwise
 * whoever ends with more than they brought wins, and the most gained ranks first.
 */
export function bankEnd(state: BankState): GameEnd {
  const { bank, seats } = state
  const net = bank.stacks.map((stack, seat) => stack - bank.invested[seat]!)
  const order = seats.map((_, seat) => seat).sort((a, b) => bank.stacks[b]! - bank.stacks[a]! || net[b]! - net[a]!)
  const standing = seats.map((_, seat) => seat).filter(seat => !bank.out[seat] && bank.stacks[seat]! > 0)
  const winners = bank.policy === 'none' && standing.length === 1
    ? [standing[0]!]
    : seats.map((_, seat) => seat).filter(seat => net[seat]! > 0)
  const ids = (list: number[]) => list.map(seat => seats[seat]!.id)
  return {
    winners: ids(winners),
    losers: ids(seats.map((_, seat) => seat).filter(seat => !winners.includes(seat))),
    ranking: ids(order),
    tokens: Object.fromEntries(seats.map((seat, index) => [seat.id, bank.stacks[index]!])),
    rebuys: Object.fromEntries(seats.map((seat, index) => [seat.id, bank.rebuys[index]!])),
    points: Object.fromEntries(seats.map((seat, index) => [seat.id, net[index]!])),
  }
}

/** The bank as everyone sees it: stacks are on the table. */
export function bankView(bank: Bank, seat: number) {
  return { ...bank, stacks: [...bank.stacks], canRebuy: seat >= 0 && bank.busted[seat] === true && canRebuy(bank, seat) }
}
