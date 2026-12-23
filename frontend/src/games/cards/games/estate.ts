import { shuffle, type Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

/**
 * Landlord: a trading game round a board of forty squares. Throw two dice and go round; buy the
 * streets, stations and works you land on; whoever lands on what someone owns pays rent. Owning a
 * whole colour doubles the rent of its bare streets and lets you build houses on them, evenly, and
 * at last a tower. Pass Start for a wage. Fortune and Mailbox cards help or hurt; three doubles in a
 * row or the cop's square lead to the lockup. Streets can be mortgaged and traded. Who cannot pay is
 * out; the last one left (or the richest when the rounds are up) wins.
 *
 * The streets, their prices and rents, and the cards are this game's own.
 */
export type SquareKind = 'start' | 'street' | 'station' | 'works' | 'tax' | 'fortune' | 'mailbox' | 'lockup' | 'parking' | 'cop'
export type Square = { kind: SquareKind; price?: number; group?: number; tax?: number }

const S = (group: number, price: number): Square => ({ kind: 'street', group, price })
export const SQUARES: readonly Square[] = [
  { kind: 'start' }, S(0, 50), { kind: 'mailbox' }, S(0, 60), { kind: 'tax', tax: 200 },
  { kind: 'station', price: 200 }, S(1, 90), { kind: 'fortune' }, S(1, 90), S(1, 110),
  { kind: 'lockup' }, S(2, 140), { kind: 'works', price: 150 }, S(2, 140), S(2, 160),
  { kind: 'station', price: 200 }, S(3, 180), { kind: 'mailbox' }, S(3, 180), S(3, 200),
  { kind: 'parking' }, S(4, 220), { kind: 'fortune' }, S(4, 220), S(4, 240),
  { kind: 'station', price: 200 }, S(5, 260), S(5, 260), { kind: 'works', price: 150 }, S(5, 280),
  { kind: 'cop' }, S(6, 300), S(6, 300), { kind: 'mailbox' }, S(6, 320),
  { kind: 'station', price: 200 }, { kind: 'fortune' }, S(7, 360), { kind: 'tax', tax: 100 }, S(7, 400),
]
export const LOCKUP = 10
export const GROUP_COLORS = ['#8a5a3c', '#7fd3f0', '#d04fa0', '#f08a24', '#e0362c', '#f4d000', '#1fa34a', '#2246b8'] as const
/** What a house costs in each colour. */
export const HOUSE_COST = [50, 50, 100, 100, 150, 150, 200, 200] as const
export const FINE = 50
export const groupOf = (group: number) => SQUARES.flatMap((square, index) => (square.group === group && square.kind === 'street' ? [index] : []))

/** The rent of a street with [houses] (5 = a tower), from its price: our own table. */
export function streetRent(price: number, houses: number): number {
  const base = Math.max(2, Math.round(price / 12))
  const times = [1, 5, 14, 38, 50, 62][houses]!
  const rent = base * times
  return houses ? Math.round(rent / 5) * 5 : rent
}

/** A card of Fortune or the Mailbox: what it does; its words are in the texts under its number. */
export type Card =
  | { kind: 'money'; amount: number }
  | { kind: 'move'; to: number }
  | { kind: 'back'; steps: number }
  | { kind: 'lockup' }
  | { kind: 'free' }
  | { kind: 'each'; amount: number }
  | { kind: 'repairs'; house: number; tower: number }
  | { kind: 'station' }

export const FORTUNE: readonly Card[] = [
  { kind: 'move', to: 0 }, { kind: 'move', to: 24 }, { kind: 'move', to: 11 }, { kind: 'move', to: 39 }, { kind: 'station' }, { kind: 'station' },
  { kind: 'money', amount: 50 }, { kind: 'free' }, { kind: 'back', steps: 3 }, { kind: 'lockup' }, { kind: 'repairs', house: 25, tower: 100 },
  { kind: 'money', amount: -15 }, { kind: 'move', to: 5 }, { kind: 'each', amount: -50 }, { kind: 'money', amount: 150 }, { kind: 'money', amount: 100 },
]
export const MAILBOX: readonly Card[] = [
  { kind: 'move', to: 0 }, { kind: 'money', amount: 200 }, { kind: 'money', amount: -50 }, { kind: 'money', amount: 50 }, { kind: 'free' }, { kind: 'lockup' },
  { kind: 'money', amount: 100 }, { kind: 'money', amount: 20 }, { kind: 'each', amount: 10 }, { kind: 'money', amount: 100 }, { kind: 'money', amount: -100 },
  { kind: 'money', amount: -50 }, { kind: 'money', amount: 25 }, { kind: 'repairs', house: 40, tower: 115 }, { kind: 'money', amount: 10 }, { kind: 'money', amount: 100 },
]

export type Trade = { from: number; to: number; give: number[]; take: number[]; giveCash: number; takeCash: number }

/** A square nobody bought, offered to all: each in turn raises the bid or drops out, until one bidder is left. */
export type Auction = { square: number; bid: number; leader: number; turn: number; out: boolean[]; id: number }

/** How many houses and towers the bank has, with the supply played. */
export const SUPPLY = { houses: 32, towers: 12 } as const

export type EstateState = BaseState & {
  options: Options
  cash: number[]
  at: number[]
  /** Turns spent in the lockup so far, -1 while free. */
  locked: number[]
  freeCards: number[]
  out: boolean[]
  owner: number[]
  houses: number[]
  mortgaged: boolean[]
  current: number
  dice: [number, number]
  rollId: number
  doubles: number
  /** roll: the dice wait; buy: the square landed on is for sale; done: the turn can end. */
  step: 'roll' | 'buy' | 'done'
  /** The money in the middle, where fines and taxes go when the jackpot is played. */
  pot: number
  fortune: number[]
  mailbox: number[]
  card?: { deck: 'fortune' | 'mailbox'; index: number; seat: number; id: number }
  trade?: Trade
  auction?: Auction
  /** How often each has passed Start: with the first lap played, nobody buys before passing it once. */
  laps: number[]
  /** Trades turned down this turn, so a bot does not offer the same again. */
  declined: string[]
  round: number
  phase: 'play' | 'over'
}

export type EstateAction =
  | { type: 'roll' } | { type: 'buy' } | { type: 'decline' } | { type: 'end' }
  | { type: 'pay' } | { type: 'useCard' }
  | { type: 'build'; square: number } | { type: 'sell'; square: number }
  | { type: 'mortgage'; square: number } | { type: 'redeem'; square: number }
  | { type: 'offer'; trade: Omit<Trade, 'from'> } | { type: 'accept' } | { type: 'refuse' } | { type: 'withdraw' }
  | { type: 'bid'; amount: number } | { type: 'pass' }

const salary = (state: EstateState) => Number(state.options.salary)

/** Whether [seat] owns every street of [group]. */
export function ownsGroup(state: Pick<EstateState, 'owner'>, seat: number, group: number): boolean {
  return groupOf(group).every((square) => state.owner[square] === seat)
}

/** The rent for landing on [square], with [roll] the dice for the works. */
export function rentOf(state: EstateState, square: number, roll: number): number {
  const owner = state.owner[square]!
  if (owner < 0 || state.mortgaged[square]) return 0
  const info = SQUARES[square]!
  if (info.kind === 'station') {
    const count = SQUARES.filter((each, index) => each.kind === 'station' && state.owner[index] === owner).length
    return 25 * 2 ** (count - 1)
  }
  if (info.kind === 'works') {
    const count = SQUARES.filter((each, index) => each.kind === 'works' && state.owner[index] === owner).length
    return roll * (count === 2 ? 10 : 4)
  }
  const houses = state.houses[square]!
  const rent = streetRent(info.price!, houses)
  return houses === 0 && state.options.doubleSet === true && ownsGroup(state, owner, info.group!) ? rent * 2 : rent
}

/** What [seat] owns, all told: cash, its squares (half for those mortgaged) and its houses. */
export function worthOf(state: EstateState, seat: number): number {
  let worth = state.cash[seat]!
  state.owner.forEach((owner, square) => {
    if (owner !== seat) return
    const info = SQUARES[square]!
    worth += state.mortgaged[square] ? info.price! / 2 : info.price!
    if (info.group !== undefined) worth += state.houses[square]! * HOUSE_COST[info.group]!
  })
  return worth
}

/** The houses and towers the bank has left, with the supply played; undefined without it. */
export function supplyLeft(state: Pick<EstateState, 'houses' | 'options'>): { houses: number; towers: number } | undefined {
  if (state.options.supply !== true) return undefined
  const houses = state.houses.reduce((sum, count) => sum + (count < 5 ? count : 0), 0)
  const towers = state.houses.filter((count) => count === 5).length
  return { houses: SUPPLY.houses - houses, towers: SUPPLY.towers - towers }
}

const even = (state: EstateState) => state.options.evenBuild !== false

/** Whether a house may go up on [square] now: the whole colour owned, none of it mortgaged, built evenly, and one left in the bank. */
export function canBuild(state: EstateState, seat: number, square: number): boolean {
  const info = SQUARES[square]
  if (info?.kind !== 'street' || state.owner[square] !== seat || state.houses[square]! >= 5) return false
  if (!ownsGroup(state, seat, info.group!)) return false
  const group = groupOf(info.group!)
  if (group.some((each) => state.mortgaged[each])) return false
  if (even(state) && state.houses[square]! > Math.min(...group.map((each) => state.houses[each]!))) return false
  const left = supplyLeft(state)
  // A tower gives its four houses back to the bank.
  if (left && (state.houses[square] === 4 ? left.towers <= 0 : left.houses <= 0)) return false
  return state.cash[seat]! >= HOUSE_COST[info.group!]!
}
export function canSell(state: EstateState, seat: number, square: number): boolean {
  const info = SQUARES[square]
  if (info?.kind !== 'street' || state.owner[square] !== seat || !state.houses[square]) return false
  return !even(state) || state.houses[square]! >= Math.max(...groupOf(info.group!).map((each) => state.houses[each]!))
}
export function canMortgage(state: EstateState, seat: number, square: number): boolean {
  const info = SQUARES[square]
  if (!info || state.owner[square] !== seat || state.mortgaged[square]) return false
  return info.group === undefined || groupOf(info.group).every((each) => !state.houses[each])
}
export const redeemCost = (square: number) => Math.round((SQUARES[square]!.price! / 2) * 1.1)

/** Fines and taxes: into the pot with the jackpot played, else to the bank. */
function toMiddle(state: EstateState, amount: number) {
  if (state.options.jackpot === true) state.pot += amount
}

/** Sells houses and mortgages until [seat] has [amount] in cash, the least useful first. */
function raise(state: EstateState, seat: number, amount: number) {
  while (state.cash[seat]! < amount) {
    const selling = state.owner.flatMap((owner, square) => (owner === seat && canSell(state, seat, square) ? [square] : []))
    if (selling.length) {
      const square = selling.sort((a, b) => HOUSE_COST[SQUARES[a]!.group!]! - HOUSE_COST[SQUARES[b]!.group!]!)[0]!
      state.houses[square]!--
      state.cash[seat]! += HOUSE_COST[SQUARES[square]!.group!]! / 2
      continue
    }
    const mortgaging = state.owner.flatMap((owner, square) => (owner === seat && canMortgage(state, seat, square) ? [square] : []))
    if (!mortgaging.length) return
    const square = mortgaging.sort((a, b) => keepValue(state, seat, a) - keepValue(state, seat, b))[0]!
    state.mortgaged[square] = true
    state.cash[seat]! += SQUARES[square]!.price! / 2
  }
}

/** How much [seat] would rather keep [square]: a whole colour most. */
function keepValue(state: EstateState, seat: number, square: number): number {
  const info = SQUARES[square]!
  return info.price! + (info.group !== undefined && ownsGroup(state, seat, info.group) ? 1000 : 0)
}

/**
 * [seat] pays [amount] to [to] (-1: the bank, -2: the middle): raising what it can first. Who
 * cannot pay is out, and what it has goes to the one it owes, or back to the bank.
 */
function pay(state: EstateState, seat: number, amount: number, to: number) {
  if (amount <= 0) return
  if (state.cash[seat]! < amount) raise(state, seat, amount)
  if (state.cash[seat]! >= amount) {
    state.cash[seat]! -= amount
    if (to >= 0) state.cash[to]! += amount
    else if (to === -2) toMiddle(state, amount)
    return
  }
  // Broke: everything to the creditor, or back to the bank.
  const left = state.cash[seat]!
  state.cash[seat] = 0
  state.out[seat] = true
  note(state, 'estate.events.broke', { who: seat, ...(to >= 0 ? { target: to } : {}) })
  if (to >= 0) state.cash[to]! += left
  state.owner.forEach((owner, square) => {
    if (owner !== seat) return
    if (to >= 0) {
      state.owner[square] = to
      state.houses[square] = 0
    } else {
      state.owner[square] = -1
      state.houses[square] = 0
      state.mortgaged[square] = false
    }
  })
  if (to >= 0) state.freeCards[to]! += state.freeCards[seat]!
  state.freeCards[seat] = 0
  if (state.trade && (state.trade.from === seat || state.trade.to === seat)) state.trade = undefined
  if (alive(state).length <= 1) {
    state.phase = 'over'
    state.auction = undefined
  }
}

export const alive = (state: EstateState) => state.seats.map((_, seat) => seat).filter((seat) => !state.out[seat])

function sendToLockup(state: EstateState, seat: number) {
  state.at[seat] = LOCKUP
  state.locked[seat] = 0
  state.doubles = 0
  note(state, 'estate.events.lockup', { who: seat })
}

/** [seat] moves forward to [to], taking the wage when it passes Start, and lands there. */
function moveTo(state: EstateState, seat: number, to: number, rng: Rng, roll: number) {
  const from = state.at[seat]!
  if (to < from || (to === 0 && from !== 0)) {
    const wage = to === 0 && state.options.startDouble === true ? salary(state) * 2 : salary(state)
    state.cash[seat]! += wage
    state.laps[seat]!++
    note(state, 'estate.events.wage', { who: seat, values: { amount: wage } })
  }
  state.at[seat] = to
  land(state, seat, rng, roll)
}

function drawCard(state: EstateState, seat: number, deck: 'fortune' | 'mailbox', rng: Rng, roll: number) {
  const cards = deck === 'fortune' ? FORTUNE : MAILBOX
  if (!state[deck].length) state[deck] = shuffle(cards.map((_, index) => index), rng)
  const index = state[deck].pop()!
  state.card = { deck, index, seat, id: (state.card?.id ?? 0) + 1 }
  note(state, `estate.events.card`, { who: seat, values: { deck, index } })
  const card = cards[index]!
  switch (card.kind) {
    case 'money':
      if (card.amount >= 0) state.cash[seat]! += card.amount
      else pay(state, seat, -card.amount, -2)
      break
    case 'move':
      moveTo(state, seat, card.to, rng, roll)
      break
    case 'back':
      state.at[seat] = (state.at[seat]! - card.steps + 40) % 40
      land(state, seat, rng, roll)
      break
    case 'lockup':
      sendToLockup(state, seat)
      break
    case 'free':
      state.freeCards[seat]!++
      break
    case 'each':
      for (const other of alive(state)) {
        if (other === seat) continue
        if (card.amount > 0) pay(state, other, card.amount, seat)
        else pay(state, seat, -card.amount, other)
      }
      break
    case 'repairs': {
      let cost = 0
      state.owner.forEach((owner, square) => {
        if (owner === seat) cost += state.houses[square] === 5 ? card.tower : state.houses[square]! * card.house
      })
      pay(state, seat, cost, -2)
      break
    }
    case 'station': {
      let at = state.at[seat]!
      do at = (at + 1) % 40
      while (SQUARES[at]!.kind !== 'station')
      // The next station, at twice the rent.
      const owned = state.owner[at]! >= 0 && state.owner[at] !== seat
      moveTo(state, seat, at, rng, roll)
      if (owned && !state.out[seat]) pay(state, seat, rentOf(state, at, roll), state.owner[at]!)
      break
    }
  }
}

/** What happens on the square [seat] stands on. */
function land(state: EstateState, seat: number, rng: Rng, roll: number) {
  const square = state.at[seat]!
  const info = SQUARES[square]!
  switch (info.kind) {
    case 'street': case 'station': case 'works': {
      const owner = state.owner[square]!
      if (owner < 0) {
        // With the first lap played, nothing is for sale before passing Start once.
        if (state.options.firstLap !== true || state.laps[seat]! > 0) state.step = 'buy'
        return
      }
      // Without rent from the lockup, an owner locked up collects nothing.
      if (state.options.lockupRent === false && state.locked[owner]! >= 0) return
      if (owner !== seat && !state.out[owner]) {
        const rent = rentOf(state, square, roll)
        if (rent) {
          note(state, 'estate.events.rent', { who: seat, target: owner, values: { amount: rent } })
          pay(state, seat, rent, owner)
        }
      }
      return
    }
    case 'tax':
      note(state, 'estate.events.tax', { who: seat, values: { amount: info.tax! } })
      pay(state, seat, info.tax!, -2)
      return
    case 'fortune': case 'mailbox':
      drawCard(state, seat, info.kind, rng, roll)
      return
    case 'cop':
      sendToLockup(state, seat)
      return
    case 'parking':
      if (state.pot > 0) {
        note(state, 'estate.events.jackpot', { who: seat, values: { amount: state.pot } })
        state.cash[seat]! += state.pot
        state.pot = 0
      }
      return
    default:
  }
}

function afterMove(state: EstateState, seat: number) {
  if (state.out[seat] || state.phase === 'over') {
    if (state.phase !== 'over') passTurn(state)
    return
  }
  if (state.step === 'buy') return
  state.step = state.doubles > 0 && state.locked[seat]! < 0 ? 'roll' : 'done'
}

/** The next one still bidding after [seat], or -1 when none is. */
function nextBidder(state: EstateState, auction: Auction, seat: number): number {
  let next = seat
  for (let i = 0; i < state.seats.length; i++) {
    next = nextSeat(next, state.seats.length)
    if (!auction.out[next] && next !== auction.leader) return next
  }
  return -1
}

/** [square] goes under the hammer: everyone still in the game may bid, from the one after the player who passed. */
function openAuction(state: EstateState, square: number) {
  const auction: Auction = { square, bid: 0, leader: -1, turn: state.current, out: state.out.slice(), id: (state.auction?.id ?? state.rollId) + 1 }
  // The one who passed bids too, last.
  auction.turn = nextBidder(state, auction, state.current)
  state.auction = auction
  note(state, 'estate.events.auction', { who: state.current, values: { square } })
}

/** After a bid or a drop: the next bidder, or the hammer falls. */
function goOnAuction(state: EstateState, auction: Auction, seat: number) {
  const next = nextBidder(state, auction, seat)
  if (next >= 0) {
    auction.turn = next
    return
  }
  state.auction = undefined
  if (auction.leader >= 0) {
    state.cash[auction.leader]! -= auction.bid
    state.owner[auction.square] = auction.leader
    note(state, 'estate.events.sold', { who: auction.leader, values: { square: auction.square, amount: auction.bid } })
  }
  state.step = state.doubles > 0 ? 'roll' : 'done'
}

function passTurn(state: EstateState) {
  state.trade = undefined
  state.declined = []
  state.doubles = 0
  const order = alive(state)
  if (order.length <= 1) {
    state.phase = 'over'
    return
  }
  let next = state.current
  do {
    next = nextSeat(next, state.seats.length)
    if (next === 0) state.round++
  } while (state.out[next])
  state.current = next
  state.step = 'roll'
  const rounds = Number(state.options.rounds)
  if (rounds && state.round > rounds) state.phase = 'over'
}

function endOf(state: EstateState): GameEnd {
  const order = state.seats.map((_, seat) => seat).sort((a, b) => Number(state.out[a]) - Number(state.out[b]) || worthOf(state, b) - worthOf(state, a))
  const winner = order[0]!
  return {
    winners: [state.seats[winner]!.id],
    losers: order.slice(1).map((seat) => state.seats[seat]!.id),
    ranking: order.map((seat) => state.seats[seat]!.id),
    points: Object.fromEntries(state.seats.map((seat, index) => [seat.id, worthOf(state, index)])),
  }
}

function validTrade(state: EstateState, from: number, trade: Omit<Trade, 'from'>): Trade | undefined {
  const to = Number(trade.to)
  if (!Number.isInteger(to) || to === from || to < 0 || to >= state.seats.length || state.out[to]) return undefined
  const give = [...new Set((trade.give ?? []).map(Number))]
  const take = [...new Set((trade.take ?? []).map(Number))]
  const giveCash = Math.max(0, Math.floor(Number(trade.giveCash) || 0))
  const takeCash = Math.max(0, Math.floor(Number(trade.takeCash) || 0))
  const tradable = (square: number, owner: number) => state.owner[square] === owner && (SQUARES[square]!.group === undefined || groupOf(SQUARES[square]!.group!).every((each) => !state.houses[each]))
  if (!give.every((square) => tradable(square, from)) || !take.every((square) => tradable(square, to))) return undefined
  if (giveCash > state.cash[from]! || takeCash > state.cash[to]!) return undefined
  if (!give.length && !take.length) return undefined
  return { from, to, give, take, giveCash, takeCash }
}

export const tradeKey = (trade: Omit<Trade, 'from'> & { from?: number }) => `${trade.to}:${[...trade.give].sort().join(',')}:${[...trade.take].sort().join(',')}`

export const estate: CardGame<EstateState, EstateAction> = {
  id: 'estate',
  icon: '🏘️',
  gambling: false,
  players: [2, 6],
  open: true,
  options: [
    { key: 'start', values: [1500, 1000, 2000] },
    { key: 'salary', values: [200, 100, 300] },
    { key: 'doubleSet', values: [true, false] },
    { key: 'jackpot', values: [false, true] },
    { key: 'startDouble', values: [false, true] },
    { key: 'rounds', values: [0, 20, 40] },
    { key: 'auction', values: [false, true] },
    { key: 'evenBuild', values: [true, false] },
    { key: 'supply', values: [false, true] },
    { key: 'lockupRent', values: [true, false] },
    { key: 'firstLap', values: [false, true] },
    { key: 'dealt', values: [0, 2, 3] },
  ],

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    const start = Number(checked.start)
    const state: EstateState = {
      seats, events: [], seq: 0, options: checked,
      cash: seats.map(() => start), at: seats.map(() => 0), locked: seats.map(() => -1), freeCards: seats.map(() => 0), out: seats.map(() => false),
      owner: SQUARES.map(() => -1), houses: SQUARES.map(() => 0), mortgaged: SQUARES.map(() => false),
      current: rng.int(seats.length), dice: [1, 1], rollId: 0, doubles: 0, step: 'roll', pot: 0,
      fortune: shuffle(FORTUNE.map((_, index) => index), rng), mailbox: shuffle(MAILBOX.map((_, index) => index), rng),
      declined: [], round: 1, phase: 'play', laps: seats.map(() => 0),
    }
    // A quick start: each is dealt squares at random and pays the bank their price.
    const dealt = Number(checked.dealt)
    if (dealt) {
      const forSale = shuffle(SQUARES.flatMap((square, index) => (square.price ? [index] : [])), rng)
      for (let round = 0; round < dealt; round++) {
        seats.forEach((_, seat) => {
          const square = forSale.pop()!
          state.owner[square] = seat
          state.cash[seat]! -= SQUARES[square]!.price!
        })
      }
    }
    return state
  },

  act(state, seat, action, rng) {
    if (state.phase !== 'play') return 'cards.errors.over'
    const type = action?.type
    // An auction goes round the table, out of turn.
    if (type === 'bid' || type === 'pass') {
      const auction = state.auction
      if (!auction || auction.turn !== seat) return 'cards.errors.notYourTurn'
      if (type === 'bid') {
        const amount = Math.floor(Number((action as { amount: number }).amount))
        if (!Number.isFinite(amount) || amount <= auction.bid) return 'cards.errors.notAllowed'
        if (amount > state.cash[seat]!) return 'estate.errors.cash'
        auction.bid = amount
        auction.leader = seat
        note(state, 'estate.events.bid', { who: seat, values: { amount } })
      } else auction.out[seat] = true
      state.seq++
      goOnAuction(state, auction, seat)
      return undefined
    }
    if (state.auction) return 'cards.errors.notYourTurn'
    // The other side of a trade answers out of turn.
    if (type === 'accept' || type === 'refuse') {
      const trade = state.trade
      if (!trade || trade.to !== seat) return 'cards.errors.notAllowed'
      state.trade = undefined
      if (type === 'refuse' || !validTrade(state, trade.from, trade)) {
        state.declined.push(tradeKey(trade))
        note(state, 'estate.events.refused', { who: seat, target: trade.from })
        return undefined
      }
      for (const square of trade.give) state.owner[square] = trade.to
      for (const square of trade.take) state.owner[square] = trade.from
      state.cash[trade.from]! += trade.takeCash - trade.giveCash
      state.cash[trade.to]! += trade.giveCash - trade.takeCash
      state.seq++
      note(state, 'estate.events.traded', { who: seat, target: trade.from })
      return undefined
    }
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    if (state.trade && type !== 'withdraw') return 'estate.errors.tradeOpen'
    switch (type) {
      case 'roll': {
        if (state.step !== 'roll') return 'cards.errors.notAllowed'
        const dice: [number, number] = [1 + rng.int(6), 1 + rng.int(6)]
        state.dice = dice
        state.rollId++
        state.seq++
        state.card = undefined
        const roll = dice[0] + dice[1]
        const double = dice[0] === dice[1]
        if (state.locked[seat]! >= 0) {
          if (double) {
            state.locked[seat] = -1
            note(state, 'estate.events.free', { who: seat })
          } else if (++state.locked[seat]! >= 3) {
            pay(state, seat, FINE, -2)
            state.locked[seat] = -1
            if (state.out[seat]) {
              afterMove(state, seat)
              return undefined
            }
          } else {
            state.step = 'done'
            return undefined
          }
          // Out of the lockup by the dice: go on by them, without a throw again.
          state.doubles = 0
          moveTo(state, seat, (state.at[seat]! + roll) % 40, rng, roll)
          afterMove(state, seat)
          if (state.step === 'roll') state.step = 'done'
          return undefined
        }
        state.doubles = double ? state.doubles + 1 : 0
        if (state.doubles >= 3) {
          sendToLockup(state, seat)
          state.step = 'done'
          return undefined
        }
        moveTo(state, seat, (state.at[seat]! + roll) % 40, rng, roll)
        afterMove(state, seat)
        return undefined
      }
      case 'pay': case 'useCard': {
        if (state.step !== 'roll' || state.locked[seat]! < 0) return 'cards.errors.notAllowed'
        if (type === 'useCard') {
          if (!state.freeCards[seat]) return 'cards.errors.notAllowed'
          state.freeCards[seat]!--
        } else {
          if (state.cash[seat]! < FINE) return 'estate.errors.cash'
          pay(state, seat, FINE, -2)
        }
        state.locked[seat] = -1
        state.seq++
        note(state, 'estate.events.free', { who: seat })
        return undefined
      }
      case 'buy': case 'decline': {
        if (state.step !== 'buy') return 'cards.errors.notAllowed'
        const square = state.at[seat]!
        if (type === 'buy') {
          const price = SQUARES[square]!.price!
          if (state.cash[seat]! < price) return 'estate.errors.cash'
          state.cash[seat]! -= price
          state.owner[square] = seat
          note(state, 'estate.events.bought', { who: seat, values: { square, amount: price } })
        } else if (state.options.auction === true) {
          state.seq++
          openAuction(state, square)
          return undefined
        }
        state.seq++
        state.step = state.doubles > 0 ? 'roll' : 'done'
        return undefined
      }
      case 'end': {
        if (state.step !== 'done') return 'cards.errors.notAllowed'
        passTurn(state)
        state.seq++
        return undefined
      }
      case 'build': case 'sell': case 'mortgage': case 'redeem': {
        if (state.step === 'buy') return 'cards.errors.notAllowed'
        const square = Number((action as { square: number }).square)
        const info = SQUARES[square]
        if (!info) return 'cards.errors.notAllowed'
        if (type === 'build') {
          if (!canBuild(state, seat, square)) return 'cards.errors.notAllowed'
          state.cash[seat]! -= HOUSE_COST[info.group!]!
          state.houses[square]!++
          note(state, 'estate.events.built', { who: seat, values: { square, houses: state.houses[square]! } })
        } else if (type === 'sell') {
          if (!canSell(state, seat, square)) return 'cards.errors.notAllowed'
          state.houses[square]!--
          state.cash[seat]! += HOUSE_COST[info.group!]! / 2
        } else if (type === 'mortgage') {
          if (!canMortgage(state, seat, square)) return 'cards.errors.notAllowed'
          state.mortgaged[square] = true
          state.cash[seat]! += info.price! / 2
          note(state, 'estate.events.mortgaged', { who: seat, values: { square } })
        } else {
          if (state.owner[square] !== seat || !state.mortgaged[square] || state.cash[seat]! < redeemCost(square)) return 'cards.errors.notAllowed'
          state.cash[seat]! -= redeemCost(square)
          state.mortgaged[square] = false
        }
        state.seq++
        return undefined
      }
      case 'offer': {
        if (state.step === 'buy') return 'cards.errors.notAllowed'
        const trade = validTrade(state, seat, (action as { trade: Omit<Trade, 'from'> }).trade)
        if (!trade) return 'cards.errors.notAllowed'
        state.trade = trade
        state.seq++
        note(state, 'estate.events.offer', { who: seat, target: trade.to })
        return undefined
      }
      case 'withdraw':
        if (!state.trade) return 'cards.errors.notAllowed'
        state.trade = undefined
        state.seq++
        return undefined
      default:
        return 'cards.errors.notAllowed'
    }
  },

  view: (state) => ({ ...state, fortune: undefined, mailbox: undefined, worth: state.seats.map((_, seat) => worthOf(state, seat)) }),
  waiting: (state) => (state.phase !== 'play' ? [] : state.auction ? [state.auction.turn] : state.trade ? [state.trade.to] : [state.current]),
  bot: (state, seat, difficulty, rng) => estateBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? endOf(state) : undefined),
  finish(state) {
    state.phase = 'over'
    return endOf(state)
  },
  minThinkingMs: (state) => (state.step === 'roll' ? 900 : 700),
}

// ---- The bots ----

/** What [square] is worth to [seat]: its price, more where it makes or nears a whole colour. */
function valueTo(state: EstateState, seat: number, square: number, gaining: boolean): number {
  const info = SQUARES[square]!
  let value = info.price!
  if (info.kind === 'station') value += SQUARES.filter((each, index) => each.kind === 'station' && state.owner[index] === seat).length * 40
  if (info.group !== undefined) {
    const group = groupOf(info.group)
    const others = group.filter((each) => each !== square)
    const mine = others.filter((each) => state.owner[each] === seat).length
    if (mine === others.length) value += gaining ? info.price! * 2.5 : info.price! * 3
    else if (mine) value += info.price! * 0.4
  }
  return value
}

/** How much [trade] gains [seat] (its receiving side), by the values above. */
function tradeGain(state: EstateState, trade: Trade, seat: number, difficulty: Difficulty): number {
  const receives = seat === trade.to ? trade.give : trade.take
  const gives = seat === trade.to ? trade.take : trade.give
  const cashIn = seat === trade.to ? trade.giveCash - trade.takeCash : trade.takeCash - trade.giveCash
  const other = seat === trade.to ? trade.from : trade.to
  let gain = cashIn
  for (const square of receives) gain += valueTo(state, seat, square, true)
  for (const square of gives) {
    gain -= valueTo(state, seat, square, false)
    // Giving the other a whole colour costs more than the street.
    const group = SQUARES[square]!.group
    if (difficulty !== 'easy' && group !== undefined && groupOf(group).every((each) => each === square || state.owner[each] === other || receives.includes(each))) gain -= SQUARES[square]!.price! * 2
  }
  return gain
}

/** A trade a bot might offer: the street that would make its colour whole, for money or a street the other needs. */
function botOffer(state: EstateState, seat: number): Omit<Trade, 'from'> | undefined {
  for (let group = 0; group < 8; group++) {
    const squares = groupOf(group)
    const missing = squares.filter((square) => state.owner[square] !== seat)
    if (missing.length !== 1 || squares.length - missing.length < 1) continue
    const square = missing[0]!
    const owner = state.owner[square]!
    if (owner < 0 || state.out[owner] || state.houses[square]) continue
    // A street of ours the other would like, else money.
    const swap = state.owner.findIndex((each, index) => each === seat && SQUARES[index]!.group !== undefined && SQUARES[index]!.group !== group && !state.houses[index] && groupOf(SQUARES[index]!.group!).filter((other) => other !== index).every((other) => state.owner[other] === owner))
    const offer = swap >= 0
      ? { to: owner, give: [swap], take: [square], giveCash: 0, takeCash: 0 }
      : { to: owner, give: [], take: [square], giveCash: Math.min(state.cash[seat]! - 150, Math.round(SQUARES[square]!.price! * 2)), takeCash: 0 }
    if (offer.giveCash < 0) continue
    if (state.declined.includes(tradeKey(offer))) continue
    return offer
  }
  return undefined
}

export function estateBot(state: EstateState, seat: number, difficulty: Difficulty, rng: Rng): EstateAction | undefined {
  if (state.phase !== 'play') return undefined
  if (state.auction) {
    const auction = state.auction
    if (auction.turn !== seat) return undefined
    const price = SQUARES[auction.square]!.price!
    // What it is worth to this bot, and to keep from the others; never into its last reserve.
    const keen = difficulty === 'easy' ? 0.6 : difficulty === 'medium' ? 0.85 : 1
    const most = Math.min(valueTo(state, seat, auction.square, true) * keen, state.cash[seat]! - (difficulty === 'hard' ? 60 : 150))
    const step = auction.bid < price / 2 ? 10 * Math.max(1, Math.round(price / 100)) : 10
    const bid = auction.bid + step
    return bid <= most ? { type: 'bid', amount: bid } : { type: 'pass' }
  }
  if (state.trade?.to === seat) {
    const gain = tradeGain(state, state.trade, seat, difficulty)
    const margin = difficulty === 'hard' ? 80 : difficulty === 'medium' ? 20 : -40
    return { type: gain > margin ? 'accept' : 'refuse' }
  }
  if (state.current !== seat) return undefined
  if (state.trade) return { type: 'withdraw' }
  // Bold bots play better: the hard ones buy nearly everything and build early.
  const reserve = difficulty === 'easy' ? 300 : difficulty === 'medium' ? 200 : 120
  if (state.step === 'buy') {
    const square = state.at[seat]!
    const price = SQUARES[square]!.price!
    if (difficulty === 'easy' && rng.next() < 0.3) return { type: 'decline' }
    const wanted = valueTo(state, seat, square, true) > price
    return { type: state.cash[seat]! - price >= (wanted ? reserve / 4 : reserve / 2) ? 'buy' : 'decline' }
  }
  if (state.step === 'roll' && state.locked[seat]! >= 0) {
    if (state.freeCards[seat]) return { type: 'useCard' }
    // Early on, out quickly to buy; later the lockup is a safe place to wait.
    const unowned = state.owner.filter((owner, square) => owner < 0 && SQUARES[square]!.price).length
    if (unowned > 8 && state.cash[seat]! > FINE + reserve && difficulty !== 'easy') return { type: 'pay' }
    return { type: 'roll' }
  }
  // Redeem, then build, keeping a reserve.
  const mine = state.owner.flatMap((owner, square) => (owner === seat ? [square] : []))
  const redeem = mine.find((square) => state.mortgaged[square] && state.cash[seat]! - redeemCost(square) > reserve * 2)
  if (redeem !== undefined) return { type: 'redeem', square: redeem }
  const building = mine.filter((square) => canBuild(state, seat, square) && state.cash[seat]! - HOUSE_COST[SQUARES[square]!.group!]! >= reserve)
  if (building.length) return { type: 'build', square: building.sort((a, b) => state.houses[a]! - state.houses[b]! || b - a)[0]! }
  if (state.step === 'done' && difficulty !== 'easy' && rng.next() < 0.5) {
    const offer = botOffer(state, seat)
    if (offer) return { type: 'offer', trade: offer }
  }
  if (state.step === 'roll') return { type: 'roll' }
  return { type: 'end' }
}
