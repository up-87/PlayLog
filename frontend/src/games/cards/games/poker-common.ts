import { mask, shuffle, standardDeck, type Card, type Rng } from '../engine/card-engine'
import { bet, live, newBetting, options, payOut, post, potTotal, startStreet, type BetAction, type LimitType, type PokerState } from '../engine/betting'
import { bankEnd, bankView, checkBusts, inPlay, leaveTable, newBank, rebuy } from '../engine/token-manager'
import { note, type Deadline, type Options, type Seat, type TokenStart } from '../engine/types'

/** What Hold'em and draw poker share: the deck, the hole cards, blinds or antes, and the hands between. */
export type PokerBase = PokerState & {
  options: Options
  deck: Card[]
  holes: Card[][]
  phase: string
  hand: number
  small: number
  big: number
  ante: number
  /** When the current turn or the pause between hands began. */
  since: number
  /** When the blinds last went up. */
  levelSince: number
  /** Seats whose cards were shown at the showdown, and what they won. */
  shown: number[]
  won: Record<number, number>
  handNames: Record<number, string>
}

export type TableAction = { type: 'next' } | { type: 'rebuy' } | { type: 'leave' }

export const BETWEEN_PAUSE = 5000

export function pokerBase(seats: Seat[], options: Options, tokens: TokenStart | undefined, now: number, blinds: { small: number; big: number; ante: number }): PokerBase {
  return {
    seats, events: [], seq: 0,
    bank: newBank(seats, tokens),
    betting: newBetting(seats.length, (options.limit as LimitType) ?? 'nolimit', blinds.big, seats.map(() => true)),
    dealer: -1,
    options,
    deck: [],
    holes: seats.map(() => []),
    phase: 'between',
    hand: 0,
    ...blinds,
    since: now,
    levelSince: now,
    shown: [],
    won: {},
    handNames: {},
  }
}

/** What a seat needs to sit in a hand: the big blind, or the ante. */
export const needed = (state: PokerBase) => Math.max(1, state.big || state.ante)

/** Whether the game is over: a tournament has one player left, any game has fewer than two. */
export function pokerOver(state: PokerBase): boolean {
  const playing = inPlay(state.bank)
  const waiting = state.bank.busted.some(Boolean)
  return !waiting && playing.length < 2
}

/** Starts a hand: the button moves, the deck is shuffled, blinds or antes go in. Returns false when the game is over. */
export function beginHand(state: PokerBase, rng: Rng, now: number): boolean {
  if (pokerOver(state)) {
    state.phase = 'over'
    return false
  }
  const blindMinutes = Number(state.options.blindTimer ?? 0)
  if (blindMinutes > 0 && now - state.levelSince >= blindMinutes * 60_000) {
    state.small *= 2
    state.big *= 2
    state.ante *= 2
    state.levelSince = now
    note(state, 'cards.events.blindsUp', { values: { small: state.small, big: state.big } })
  }
  const players = inPlay(state.bank)
  const count = state.seats.length
  do state.dealer = (state.dealer + 1) % count
  while (!players.includes(state.dealer))
  state.hand++
  state.deck = shuffle(standardDeck(), rng)
  state.holes = state.seats.map(() => [])
  state.shown = []
  state.won = {}
  state.handNames = {}
  state.betting = newBetting(count, (state.options.limit as LimitType) ?? 'nolimit', state.big || state.ante, state.seats.map((_, seat) => !players.includes(seat)))
  return true
}

/** The seat [steps] places after [from] among those in the hand. */
export function seatAfter(state: PokerBase, from: number, steps = 1): number {
  const count = state.seats.length
  let seat = from
  for (let step = 0; step < steps; step++) {
    do seat = (seat + 1) % count
    while (state.betting.folded[seat])
  }
  return seat
}

/** Posts the blinds and opens the betting; heads-up the button posts the small blind and acts first. */
export function postBlinds(state: PokerBase) {
  const players = live(state.betting)
  const headsUp = players.length === 2
  const smallSeat = headsUp ? state.dealer : seatAfter(state, state.dealer)
  const bigSeat = seatAfter(state, smallSeat)
  post(state, smallSeat, state.small)
  post(state, bigSeat, state.big)
  state.betting.highBet = state.big
  startStreet(state, seatAfter(state, bigSeat), state.big, true)
}

/** Takes the ante from every player and opens the betting left of the button. */
export function postAntes(state: PokerBase) {
  for (const seat of live(state.betting)) post(state, seat, state.ante, true)
  startStreet(state, seatAfter(state, state.dealer), Math.max(state.big, state.ante * 2))
}

/** Ends the hand: one player left takes the pot, else the best hands at the showdown share it. */
export function endHand(state: PokerBase, now: number, scores?: (number | undefined)[], names?: Record<number, string>) {
  const players = live(state.betting)
  if (!scores || players.length === 1) {
    const winner = players[0]!
    const pot = potTotal(state.betting)
    state.bank.stacks[winner]! += pot
    state.betting.committed.fill(0)
    state.won = { [winner]: pot }
    note(state, 'cards.events.takesPot', { who: winner, values: { amount: pot } })
  } else {
    state.won = payOut(state, scores)
    state.shown = players
    state.handNames = names ?? {}
    for (const [seat, amount] of Object.entries(state.won)) {
      note(state, 'cards.events.winsWith', { who: Number(seat), values: { amount, hand: names?.[Number(seat)] ?? '' } })
    }
  }
  state.betting.current = -1
  state.phase = 'between'
  state.since = now
  checkBusts(state, needed(state))
  if (pokerOver(state)) state.phase = 'over'
}

/** Applies the actions between hands; undefined when [action] is not one of them. */
export function tableAction(state: PokerBase, seat: number, action: { type: string }, start: () => void): string | undefined | false {
  switch (action.type) {
    case 'rebuy': {
      const error = rebuy(state, seat)
      return error
    }
    case 'leave':
      if (state.phase !== 'between' && state.phase !== 'over' && !state.betting.folded[seat]) return 'cards.errors.finishHand'
      leaveTable(state, seat)
      if (state.phase === 'between' && pokerOver(state)) state.phase = 'over'
      return undefined
    case 'next':
      if (state.phase !== 'between') return 'cards.errors.notNow'
      if (state.bank.busted.some(Boolean)) return 'cards.errors.waitingRebuy'
      start()
      return undefined
  }
  return false
}

/** A bet by [seat], with the turn clock restarted. */
export function placeBet(state: PokerBase, seat: number, action: BetAction, now: number): string | undefined {
  const error = bet(state, seat, action)
  if (!error) state.since = now
  return error
}

/** The turn clock and the pause between hands. */
export function pokerDeadline(state: PokerBase): Deadline<BetAction | TableAction> | undefined {
  if (state.phase === 'between') {
    if (state.bank.busted.some(Boolean)) return undefined
    return { seat: -1, deadline: state.since + BETWEEN_PAUSE, action: { type: 'next' } }
  }
  const seconds = Number(state.options.turnTimer ?? 0)
  const seat = state.betting.current
  if (!seconds || seat < 0) return undefined
  const canCheck = state.betting.bets[seat]! >= state.betting.highBet
  return { seat, deadline: state.since + seconds * 1000, action: canCheck ? { type: 'check' } : { type: 'fold' } }
}

/** What every seat sees of a poker table: stacks, bets, the pot, and only its own hole cards until the showdown. */
export function pokerView(state: PokerBase, seat: number) {
  return {
    phase: state.phase,
    hand: state.hand,
    dealer: state.dealer,
    small: state.small,
    big: state.big,
    ante: state.ante,
    holes: state.holes.map((cards, index) => mask(cards, index === seat || state.shown.includes(index))),
    betting: { ...state.betting, pot: potTotal(state.betting) },
    bank: bankView(state.bank, seat),
    shown: state.shown,
    won: state.won,
    handNames: state.handNames,
    since: state.since,
    turnTimer: Number(state.options.turnTimer ?? 0),
    /** What the seat looking may bet, when it is its turn. */
    can: seat >= 0 && state.betting.current === seat ? options(state, seat) : null,
  }
}

export function pokerWaiting(state: PokerBase): number[] {
  const busted = state.seats.map((_, seat) => seat).filter(seat => state.bank.busted[seat])
  return state.betting.current >= 0 ? [state.betting.current, ...busted] : busted
}

export function pokerFinish(state: PokerBase) {
  // Chips in an unfinished hand go back to whoever put them in.
  state.betting.committed.forEach((paid, seat) => { state.bank.stacks[seat]! += paid })
  state.betting.committed.fill(0)
  state.phase = 'over'
  return bankEnd(state)
}

export const pokerEnded = (state: PokerBase) => (state.phase === 'over' ? bankEnd(state) : undefined)
