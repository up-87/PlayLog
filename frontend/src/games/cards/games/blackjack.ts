import { blackjackTotal, mask, shuffle, standardDeck, type Card, type Rng } from '../engine/card-engine'
import { bankEnd, bankView, checkBusts, inPlay, leaveTable, newBank, rebuy, type BankState } from '../engine/token-manager'
import { checkedOptions, note, type CardGame, type Difficulty, type Options } from '../engine/types'

export type BjHand = { cards: Card[]; bet: number; done: boolean; doubled: boolean; fromSplit: boolean; result?: 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'surrender'; paid?: number }

export type BjState = BankState & {
  options: Options
  shoe: Card[]
  /** How many cards are left in the shoe when the cut card comes out. */
  cutAt: number
  /** The cut card has come out: the shoe is shuffled before the next hand. */
  cutOut: boolean
  dealer: Card[]
  hands: BjHand[][]
  /** Each seat's bet for the next hand; 0 while it has not bet. */
  bets: number[]
  phase: 'bet' | 'play' | 'settled' | 'over'
  current: { seat: number; hand: number }
  round: number
  settledAt: number
}

export type BjAction =
  | { type: 'bet'; amount: number }
  | { type: 'hit' } | { type: 'stand' } | { type: 'double' } | { type: 'split' } | { type: 'surrender' }
  | { type: 'next' } | { type: 'rebuy' } | { type: 'leave' }

const SETTLED_PAUSE = 6000

const minBet = (state: BjState) => Number(state.options.minBet)
const maxBet = (state: BjState) => Number(state.options.maxBet)
const value = (card: Card) => Math.min(card.rank!, 10) + (card.rank === 14 ? 1 : 0)

/**
 * All the decks shuffled together into the shoe, with the cut card put in at the table's depth:
 * at 75 %, three quarters of the cards are dealt before it comes out.
 */
export function newShoe(state: BjState, rng: Rng) {
  const size = Number(state.options.decks) * 52
  state.shoe = shuffle(standardDeck(Number(state.options.decks)), rng)
  state.cutAt = Math.round((size * (100 - Number(state.options.cut))) / 100)
  state.cutOut = false
}

function draw(state: BjState, rng: Rng, faceUp = true): Card {
  // Only a crowded table at a single deck runs the shoe dry in the middle of a hand.
  if (state.shoe.length === 0) {
    newShoe(state, rng)
    note(state, 'cards.events.shuffled')
  }
  const card = state.shoe.pop()!
  card.faceUp = faceUp
  if (!state.cutOut && state.shoe.length <= state.cutAt) {
    state.cutOut = true
    note(state, 'cards.events.cutCard')
  }
  return card
}

function deal(state: BjState, rng: Rng) {
  // The hand the cut card came out in is played to its end; the shoe is shuffled before the next.
  if (state.cutOut) {
    newShoe(state, rng)
    note(state, 'cards.events.shuffled')
  }
  const seats = inPlay(state.bank).filter(seat => state.bets[seat]! > 0)
  state.hands = state.seats.map(() => [])
  for (const seat of seats) {
    state.bank.stacks[seat]! -= state.bets[seat]!
    state.hands[seat] = [{ cards: [], bet: state.bets[seat]!, done: false, doubled: false, fromSplit: false }]
  }
  state.dealer = []
  for (let round = 0; round < 2; round++) {
    for (const seat of seats) state.hands[seat]![0]!.cards.push(draw(state, rng))
    state.dealer.push(draw(state, rng, round === 0))
  }
  for (const seat of seats) {
    const hand = state.hands[seat]![0]!
    if (blackjackTotal(hand.cards).total === 21) hand.done = true
  }
  state.phase = 'play'
  // The dealer peeks under an ace or a ten: with blackjack the hand ends at once.
  if (blackjackTotal(state.dealer).total === 21) {
    note(state, 'cards.events.dealerBlackjack')
    return settle(state, rng)
  }
  state.current = { seat: -1, hand: 0 }
  advance(state, rng)
}

/** Moves to the next hand that still plays, or lets the dealer play once none does. */
function advance(state: BjState, rng: Rng) {
  for (let seat = Math.max(state.current.seat, 0); seat < state.seats.length; seat++) {
    const hands = state.hands[seat]!
    const from = seat === state.current.seat ? state.current.hand : 0
    for (let hand = from; hand < hands.length; hand++) {
      if (!hands[hand]!.done) {
        state.current = { seat, hand }
        return
      }
    }
  }
  settle(state, rng)
}

function settle(state: BjState, rng: Rng) {
  for (const card of state.dealer) card.faceUp = true
  const standing = state.hands.flat().some(hand => !hand.result && blackjackTotal(hand.cards).total <= 21 && !(hand.cards.length === 2 && blackjackTotal(hand.cards).total === 21 && !hand.fromSplit))
  if (standing) {
    for (;;) {
      const { total, soft } = blackjackTotal(state.dealer)
      if (total < 17 || (total === 17 && soft && state.options.soft17 === 'H17')) state.dealer.push(draw(state, rng))
      else break
    }
  }
  const dealer = blackjackTotal(state.dealer).total
  const dealerNatural = dealer === 21 && state.dealer.length === 2
  const [win, base] = state.options.payout === '6:5' ? [6, 5] : [3, 2]
  state.hands.forEach((hands, seat) => {
    for (const hand of hands) {
      const total = blackjackTotal(hand.cards).total
      const natural = total === 21 && hand.cards.length === 2 && !hand.fromSplit
      if (hand.result === 'surrender') hand.paid = Math.floor(hand.bet / 2)
      else if (total > 21) [hand.result, hand.paid] = ['bust', 0]
      else if (natural && !dealerNatural) [hand.result, hand.paid] = ['blackjack', hand.bet + Math.floor((hand.bet * win) / base)]
      else if (dealerNatural && !natural) [hand.result, hand.paid] = ['lose', 0]
      else if (dealer > 21 || total > dealer) [hand.result, hand.paid] = ['win', hand.bet * 2]
      else if (total === dealer) [hand.result, hand.paid] = ['push', hand.bet]
      else [hand.result, hand.paid] = ['lose', 0]
      state.bank.stacks[seat]! += hand.paid ?? 0
    }
  })
  state.phase = 'settled'
  state.settledAt = Date.now()
  state.current = { seat: -1, hand: 0 }
  note(state, 'cards.events.dealerHas', { values: { total: dealer > 21 ? 'bust' : dealer } })
}

function nextRound(state: BjState) {
  const limit = Number(state.options.rounds)
  state.bets = state.seats.map(() => 0)
  checkBusts(state, minBet(state))
  if ((limit > 0 && state.round >= limit) || state.bank.out.every(Boolean)) {
    state.phase = 'over'
    return
  }
  state.round++
  state.hands = state.seats.map(() => [])
  state.dealer = []
  state.phase = 'bet'
}

function allBet(state: BjState) {
  const playing = inPlay(state.bank)
  return playing.length > 0 && playing.every(seat => state.bets[seat]! > 0) && !state.bank.busted.some(Boolean)
}

/** What the hand at [current] may do. */
export function bjChoices(state: BjState, seat: number) {
  const hand = state.phase === 'play' && state.current.seat === seat ? state.hands[seat]?.[state.current.hand] : undefined
  if (!hand) return { hit: false, stand: false, double: false, split: false, surrender: false }
  const two = hand.cards.length === 2
  const stack = state.bank.stacks[seat]!
  return {
    hit: true,
    stand: true,
    double: two && stack >= hand.bet && (!hand.fromSplit || state.options.doubleAfterSplit === true),
    split: two && value(hand.cards[0]!) === value(hand.cards[1]!) && stack >= hand.bet && state.hands[seat]!.length < 4,
    surrender: two && !hand.fromSplit && state.hands[seat]!.length === 1 && state.options.surrender === true,
  }
}

export const blackjack: CardGame<BjState, BjAction> = {
  id: 'blackjack',
  icon: '🃏',
  gambling: true,
  players: [1, 7],
  options: [
    { key: 'decks', values: [1, 2, 4, 6, 8], initial: 6 },
    { key: 'soft17', values: ['S17', 'H17'] },
    { key: 'payout', values: ['3:2', '6:5'] },
    { key: 'doubleAfterSplit', values: [true, false] },
    { key: 'surrender', values: [false, true] },
    { key: 'minBet', values: [5, 10, 25, 50, 100], initial: 10 },
    { key: 'maxBet', values: [100, 250, 500, 1000, 5000], initial: 500 },
    { key: 'rounds', values: [10, 20, 0], initial: 20 },
    { key: 'cut', values: [50, 65, 75, 85], initial: 75 },
  ],

  setup(seats, options, { rng, tokens }) {
    const state: BjState = {
      seats, events: [], seq: 0,
      bank: newBank(seats, tokens),
      options: checkedOptions(this.options, options),
      shoe: [],
      cutAt: 0,
      cutOut: false,
      dealer: [],
      hands: seats.map(() => []),
      bets: seats.map(() => 0),
      phase: 'bet',
      current: { seat: -1, hand: 0 },
      round: 1,
      settledAt: 0,
    }
    newShoe(state, rng)
    checkBusts(state, minBet(state))
    return state
  },

  act(state, seat, action, rng) {
    switch (action.type) {
      case 'rebuy': {
        const error = rebuy(state, seat)
        if (!error && state.phase === 'bet' && allBet(state)) deal(state, rng)
        return error
      }
      case 'leave':
        if (state.phase === 'play' && state.hands[seat]?.some(hand => !hand.done)) return 'cards.errors.finishHand'
        leaveTable(state, seat)
        if (state.bank.out.every(Boolean)) state.phase = 'over'
        else if (state.phase === 'bet' && allBet(state)) deal(state, rng)
        return undefined
      case 'next':
        if (state.phase !== 'settled') return 'cards.errors.notNow'
        nextRound(state)
        return undefined
      case 'bet': {
        if (state.phase !== 'bet' || state.bank.out[seat] || state.bank.busted[seat]) return 'cards.errors.notNow'
        const amount = Math.round(action.amount)
        if (amount < minBet(state) || amount > maxBet(state)) return 'cards.errors.betRange'
        if (amount > state.bank.stacks[seat]!) return 'cards.errors.notEnough'
        state.bets[seat] = amount
        if (allBet(state)) deal(state, rng)
        return undefined
      }
    }
    if (state.phase !== 'play' || state.current.seat !== seat) return 'cards.errors.notYourTurn'
    const can = bjChoices(state, seat)
    const hand = state.hands[seat]![state.current.hand]!
    switch (action.type) {
      case 'hit':
        hand.cards.push(draw(state, rng))
        if (blackjackTotal(hand.cards).total >= 21) hand.done = true
        break
      case 'stand':
        hand.done = true
        break
      case 'double':
        if (!can.double) return 'cards.errors.notAllowed'
        state.bank.stacks[seat]! -= hand.bet
        hand.bet *= 2
        hand.doubled = true
        hand.cards.push(draw(state, rng))
        hand.done = true
        note(state, 'cards.events.doubled', { who: seat })
        break
      case 'split': {
        if (!can.split) return 'cards.errors.notAllowed'
        state.bank.stacks[seat]! -= hand.bet
        const second: BjHand = { cards: [hand.cards.pop()!], bet: hand.bet, done: false, doubled: false, fromSplit: true }
        hand.fromSplit = true
        hand.cards.push(draw(state, rng))
        second.cards.push(draw(state, rng))
        state.hands[seat]!.splice(state.current.hand + 1, 0, second)
        // Split aces take one card each.
        if (hand.cards[0]!.rank === 14) hand.done = second.done = true
        for (const each of [hand, second]) if (blackjackTotal(each.cards).total === 21) each.done = true
        note(state, 'cards.events.split', { who: seat })
        break
      }
      case 'surrender':
        if (!can.surrender) return 'cards.errors.notAllowed'
        hand.result = 'surrender'
        hand.done = true
        break
    }
    if (hand.done) advance(state, rng)
    return undefined
  },

  view(state, seat) {
    const hidden = state.phase === 'play'
    return {
      phase: state.phase,
      round: state.round,
      rounds: Number(state.options.rounds),
      minBet: minBet(state),
      maxBet: maxBet(state),
      dealer: mask(state.dealer, !hidden),
      dealerTotal: hidden ? blackjackTotal(state.dealer.filter(card => card.faceUp)).total : blackjackTotal(state.dealer).total,
      hands: state.hands.map(hands => hands.map(hand => ({ ...hand, cards: mask(hand.cards, true), total: blackjackTotal(hand.cards).total }))),
      bets: state.bets,
      current: state.current,
      shoe: state.shoe.length,
      decks: Number(state.options.decks),
      cutAt: state.cutAt,
      cutOut: state.cutOut,
      bank: bankView(state.bank, seat),
      choices: bjChoices(state, seat),
    }
  },

  waiting(state) {
    if (state.phase === 'play') return [state.current.seat]
    if (state.phase === 'bet') {
      return state.seats.map((_, seat) => seat).filter(seat => state.bank.busted[seat] || (!state.bank.out[seat] && state.bets[seat] === 0))
    }
    return []
  },

  bot(state, seat, difficulty, rng) {
    if (state.phase === 'bet') {
      if (state.bank.busted[seat]) return { type: 'rebuy' }
      if (state.bets[seat]! > 0 || state.bank.out[seat]) return undefined
      const stack = state.bank.stacks[seat]!
      const share = difficulty === 'easy' ? 0.03 + rng.next() * 0.1 : difficulty === 'medium' ? 0.05 : 0.04
      const step = minBet(state)
      const amount = Math.max(step, Math.min(maxBet(state), stack, Math.round((stack * share) / step) * step))
      return { type: 'bet', amount }
    }
    if (state.phase !== 'play' || state.current.seat !== seat) return undefined
    const hand = state.hands[seat]![state.current.hand]!
    return { type: bjStrategy(hand.cards, state.dealer[0]!, bjChoices(state, seat), difficulty, rng) }
  },

  ended(state) {
    return state.phase === 'over' ? bankEnd(state) : undefined
  },

  finish(state) {
    // Bets on the table go back to their players.
    state.hands.forEach((hands, seat) => {
      for (const hand of hands) if (!hand.result) state.bank.stacks[seat]! += hand.bet
    })
    state.phase = 'over'
    return bankEnd(state)
  },

  deadline(state) {
    if (state.phase !== 'settled') return undefined
    return { seat: -1, deadline: state.settledAt + SETTLED_PAUSE, action: { type: 'next' } }
  },
}

type Move = 'hit' | 'stand' | 'double' | 'split' | 'surrender'

/** A bot's move: the basic strategy on hard, a rough version on medium, and "hit below 15" on easy. */
export function bjStrategy(cards: Card[], up: Card, can: ReturnType<typeof bjChoices>, difficulty: Difficulty, rng: Rng): Move {
  const { total, soft } = blackjackTotal(cards)
  if (difficulty === 'easy') return total < 15 || (total < 17 && rng.next() < 0.3) ? 'hit' : 'stand'
  const dealer = up.rank === 14 ? 11 : Math.min(up.rank!, 10)
  if (difficulty === 'medium') {
    if (can.double && (total === 10 || total === 11) && dealer < 10) return 'double'
    if (can.split && (cards[0]!.rank === 14 || cards[0]!.rank === 8)) return 'split'
    if (total <= 11) return 'hit'
    if (total >= 17) return 'stand'
    return dealer >= 7 ? 'hit' : 'stand'
  }
  const or = (wanted: Move, fallback: Move): Move => (can[wanted] ? wanted : fallback)
  if (can.surrender && !soft && ((total === 16 && dealer >= 9) || (total === 15 && dealer === 10))) return 'surrender'
  if (can.split) {
    const rank = Math.min(cards[0]!.rank!, 10) === 10 && cards[0]!.rank !== 14 ? 10 : cards[0]!.rank!
    const splits: Record<number, (d: number) => boolean> = {
      14: () => true, 8: () => true, 9: d => d <= 9 && d !== 7, 7: d => d <= 7, 6: d => d <= 6,
      4: d => d === 5 || d === 6, 3: d => d <= 7, 2: d => d <= 7,
    }
    if (splits[rank]?.(dealer)) return 'split'
  }
  if (soft) {
    if (total >= 20) return 'stand'
    if (total === 19) return dealer === 6 ? or('double', 'stand') : 'stand'
    if (total === 18) return dealer >= 3 && dealer <= 6 ? or('double', 'stand') : dealer <= 8 ? 'stand' : 'hit'
    if (total === 17) return dealer >= 3 && dealer <= 6 ? or('double', 'hit') : 'hit'
    if (total >= 15) return dealer >= 4 && dealer <= 6 ? or('double', 'hit') : 'hit'
    return dealer >= 5 && dealer <= 6 ? or('double', 'hit') : 'hit'
  }
  if (total >= 17) return 'stand'
  if (total >= 13) return dealer <= 6 ? 'stand' : 'hit'
  if (total === 12) return dealer >= 4 && dealer <= 6 ? 'stand' : 'hit'
  if (total === 11) return dealer <= 10 ? or('double', 'hit') : 'hit'
  if (total === 10) return dealer <= 9 ? or('double', 'hit') : 'hit'
  if (total === 9) return dealer >= 3 && dealer <= 6 ? or('double', 'hit') : 'hit'
  return 'hit'
}
