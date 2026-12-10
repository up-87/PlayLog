import { evaluateBrag, mask, shuffle, standardDeck, type Card, type Rng } from '../engine/card-engine'
import { pots, type Betting } from '../engine/betting'
import { bragEquity } from '../engine/ai-bots'
import { bankEnd, bankView, checkBusts, inPlay, leaveTable, newBank, rebuy, type BankState } from '../engine/token-manager'
import { checkedOptions, nextSeat, note, type CardGame, type Options } from '../engine/types'

export type BragState = BankState & {
  options: Options
  deck: Card[]
  hands: Card[][]
  /** Who looked at their cards; a blind player bets half. */
  seen: boolean[]
  folded: boolean[]
  committed: number[]
  phase: 'betting' | 'between' | 'over'
  current: number
  dealer: number
  /** What a blind player pays to stay in; a seen player pays twice as much. */
  stake: number
  ante: number
  cap: number
  shown: number[]
  won: Record<number, number>
  handNames: Record<number, string>
  since: number
  hand: number
}

export type BragAction = { type: 'look' } | { type: 'fold' } | { type: 'call' } | { type: 'raise' } | { type: 'see' } | { type: 'next' } | { type: 'rebuy' } | { type: 'leave' }

const PAUSE = 5000
const pot = (state: BragState) => state.committed.reduce((sum, paid) => sum + paid, 0)
const inHand = (state: BragState) => state.folded.map((folded, seat) => (folded ? -1 : seat)).filter(seat => seat >= 0)
const price = (state: BragState, seat: number) => (state.seen[seat] ? state.stake * 2 : state.stake)

function start(state: BragState, rng: Rng, now: number) {
  const players = inPlay(state.bank)
  if (players.length < 2 && !state.bank.busted.some(Boolean)) {
    state.phase = 'over'
    return
  }
  do state.dealer = nextSeat(state.dealer, state.seats.length)
  while (!players.includes(state.dealer))
  state.hand++
  state.deck = shuffle(standardDeck(), rng)
  state.hands = state.seats.map(() => [])
  state.folded = state.seats.map((_, seat) => !players.includes(seat))
  state.committed = state.seats.map(() => 0)
  state.seen = state.seats.map(() => state.options.blind !== true)
  state.shown = []
  state.won = {}
  state.handNames = {}
  for (let round = 0; round < 3; round++) for (const seat of players) state.hands[seat]!.push(state.deck.pop()!)
  for (const seat of players) pay(state, seat, state.ante)
  state.stake = state.ante
  state.phase = 'betting'
  state.current = nextIn(state, state.dealer)
  state.since = now
}

function pay(state: BragState, seat: number, amount: number) {
  const paid = Math.min(amount, state.bank.stacks[seat]!)
  state.bank.stacks[seat]! -= paid
  state.committed[seat]! += paid
  return paid
}

function nextIn(state: BragState, from: number) {
  let seat = from
  do seat = nextSeat(seat, state.seats.length)
  while (state.folded[seat])
  return seat
}

function showdown(state: BragState, now: number) {
  const players = inHand(state)
  const scores: number[] = []
  for (const seat of players) {
    const value = evaluateBrag(state.hands[seat]!)
    scores[seat] = value.score
    state.handNames[seat] = value.hand
  }
  state.shown = players.length > 1 ? players : []
  state.won = {}
  const betting = { committed: state.committed, folded: state.folded } as Betting
  for (const share of pots(betting)) {
    const best = Math.max(...share.eligible.map(seat => scores[seat] ?? -1))
    const winners = share.eligible.filter(seat => scores[seat] === best)
    const each = Math.floor(share.amount / winners.length)
    winners.forEach((seat, index) => {
      const amount = each + (index === 0 ? share.amount - each * winners.length : 0)
      state.bank.stacks[seat]! += amount
      state.won[seat] = (state.won[seat] ?? 0) + amount
    })
  }
  for (const [seat, amount] of Object.entries(state.won)) {
    note(state, players.length > 1 ? 'cards.events.winsWith' : 'cards.events.takesPot', { who: Number(seat), values: { amount, hand: state.handNames[Number(seat)] ?? '' } })
  }
  state.committed.fill(0)
  state.phase = 'between'
  state.current = -1
  state.since = now
  checkBusts(state, state.ante)
  if (inPlay(state.bank).length < 2 && !state.bank.busted.some(Boolean)) state.phase = 'over'
}

/** After a move: a showdown once one player is left, someone saw, the pot reached its cap or someone is all in; else the next player. */
function after(state: BragState, seat: number, now: number, seeing = false): undefined {
  const players = inHand(state)
  const allIn = players.some(player => state.bank.stacks[player] === 0)
  if (players.length === 1 || seeing || pot(state) >= state.cap || allIn) {
    showdown(state, now)
    return undefined
  }
  state.current = nextIn(state, seat)
  state.since = now
}

export const brag: CardGame<BragState, BragAction> = {
  id: 'brag',
  icon: '🎰',
  gambling: true,
  players: [2, 8],
  options: [
    { key: 'ante', values: [5, 10, 25, 50], initial: 10 },
    { key: 'cap', values: [20, 50, 100], initial: 50 },
    { key: 'blind', values: [true, false] },
  ],

  setup(seats, options, { rng, tokens, now }) {
    const checked = checkedOptions(this.options, options)
    const ante = Number(checked.ante)
    const state: BragState = {
      seats, events: [], seq: 0,
      bank: newBank(seats, tokens),
      options: checked,
      deck: [], hands: [], seen: [], folded: [], committed: [],
      phase: 'between', current: -1, dealer: -1,
      stake: ante, ante, cap: ante * Number(checked.cap),
      shown: [], won: {}, handNames: {}, since: now, hand: 0,
    }
    checkBusts(state, ante)
    start(state, rng, now)
    return state
  },

  act(state, seat, action, rng, now) {
    switch (action.type) {
      case 'rebuy':
        return rebuy(state, seat)
      case 'leave':
        if (state.phase === 'betting' && !state.folded[seat]) return 'cards.errors.finishHand'
        leaveTable(state, seat)
        if (state.phase === 'between' && inPlay(state.bank).length < 2 && !state.bank.busted.some(Boolean)) state.phase = 'over'
        return undefined
      case 'next':
        if (state.phase !== 'between') return 'cards.errors.notNow'
        if (state.bank.busted.some(Boolean)) return 'cards.errors.waitingRebuy'
        start(state, rng, now)
        return undefined
      case 'look':
        if (state.phase !== 'betting' || state.folded[seat] || state.seen[seat]) return 'cards.errors.notNow'
        state.seen[seat] = true
        note(state, 'cards.events.looked', { who: seat })
        return undefined
    }
    if (state.phase !== 'betting' || state.current !== seat) return 'cards.errors.notYourTurn'
    switch (action.type) {
      case 'fold':
        state.folded[seat] = true
        note(state, 'cards.events.fold', { who: seat })
        return after(state, seat, now)
      case 'call':
        pay(state, seat, price(state, seat))
        note(state, 'cards.events.call', { who: seat, values: { amount: price(state, seat) } })
        return after(state, seat, now)
      case 'raise':
        if (state.stake * 2 > state.bank.stacks[seat]! + state.committed[seat]!) return 'cards.errors.notEnough'
        state.stake += state.ante
        pay(state, seat, price(state, seat))
        note(state, 'cards.events.raise', { who: seat, values: { amount: price(state, seat) } })
        return after(state, seat, now)
      case 'see':
        if (inHand(state).length !== 2) return 'cards.errors.seeTwo'
        // Seeing costs twice the stake, and ends the hand.
        pay(state, seat, price(state, seat) * 2)
        note(state, 'cards.events.see', { who: seat })
        return after(state, seat, now, true)
    }
  },

  view(state, seat) {
    return {
      phase: state.phase,
      hand: state.hand,
      dealer: state.dealer,
      current: state.current,
      stake: state.stake,
      ante: state.ante,
      cap: state.cap,
      pot: pot(state),
      committed: state.committed,
      folded: state.folded,
      seen: state.seen,
      hands: state.hands.map((cards, index) => mask(cards, (index === seat && state.seen[seat]!) || state.shown.includes(index))),
      price: seat >= 0 && state.current === seat ? price(state, seat) : 0,
      canSee: state.phase === 'betting' && inHand(state).length === 2,
      shown: state.shown,
      won: state.won,
      handNames: state.handNames,
      bank: bankView(state.bank, seat),
    }
  },

  waiting(state) {
    const busted = state.seats.map((_, seat) => seat).filter(seat => state.bank.busted[seat])
    return state.phase === 'betting' ? [state.current, ...busted] : busted
  },

  bot(state, seat, difficulty, rng) {
    if (state.bank.busted[seat]) return { type: 'rebuy' }
    if (state.phase !== 'betting' || state.current !== seat) return undefined
    // A blind bot looks once the stake has grown; on easy it stays blind longer.
    if (!state.seen[seat] && (state.stake >= state.ante * (difficulty === 'easy' ? 4 : 2) || rng.next() < 0.35)) return { type: 'look' }
    const opponents = inHand(state).length - 1
    const equity = state.seen[seat] ? bragEquity(state.hands[seat]!, opponents, rng) : 1 / (opponents + 1)
    const cost = price(state, seat)
    const odds = cost / (pot(state) + cost)
    const stack = state.bank.stacks[seat]!
    if (opponents === 1 && (equity > 0.6 || state.stake >= state.ante * 4) && stack >= cost * 2) return { type: 'see' }
    if (equity > 0.75 && stack > cost * 3 && rng.next() < (difficulty === 'easy' ? 0.3 : 0.6)) return { type: 'raise' }
    const bluff = difficulty === 'hard' ? 0.1 : difficulty === 'medium' ? 0.06 : 0.15
    if (equity >= odds + (difficulty === 'easy' ? -0.05 : 0.05) || rng.next() < bluff) return { type: 'call' }
    return { type: 'fold' }
  },

  ended(state) {
    return state.phase === 'over' ? bankEnd(state) : undefined
  },

  finish(state) {
    state.committed.forEach((paid, seat) => { state.bank.stacks[seat]! += paid })
    state.committed.fill(0)
    state.phase = 'over'
    return bankEnd(state)
  },

  deadline(state) {
    if (state.phase !== 'between' || state.bank.busted.some(Boolean)) return undefined
    return { seat: -1, deadline: state.since + PAUSE, action: { type: 'next' } }
  },
}
