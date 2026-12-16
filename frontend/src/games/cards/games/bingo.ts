import type { Rng } from '../engine/card-engine'
import { shuffle } from '../engine/card-engine'
import { bankView, checkBusts, leaveTable, newBank, rebuy, type BankState } from '../engine/token-manager'
import { note, type CardGame, type Difficulty, type GameEnd, type Options, type SetupContext } from '../engine/types'
import { BALL_COLORS, BALLS, COLUMNS, fitsColumn, LINES, mistakeFor, newCard, ticketNumbers, type BallColor, type BingoCard, type CardSize } from './bingo-cards'

/**
 * 90-ball Bingo in a hall. Everyone first buys cards with the table's tokens (bots get theirs for
 * free); then the caller draws a ball every few seconds and talks. People stamp their cards
 * themselves, wherever they touch, and call BINGO! for a full row: the game stops briefly while
 * it is checked, and anyone who calls before the next ball shares the win. Calling wrongly, or
 * asking for the number again and again, wears out the caller's patience.
 *
 * The calculator mode is a helper for a game played elsewhere: one player alone types in their
 * own cards, then taps the balls as they are called (a second tap takes one back), and sees the
 * odds of each row. Nobody else plays, nothing is bought or won.
 */

export type Pack = 'small' | 'big' | 'deal'
/** A stamp on a card: on row [t], at [x], [y] (0–1 across the row), how much ink, and the number it hit (0 for none). */
export type Stamp = { t: number; x: number; y: number; ink: number; color: BallColor; n: number }

/** A line of talk in the hall: the caller's (who -1), a player's (their seat), or a table of the crowd's. */
export type Talk = { seq: number; key: string; who: number; table?: number; values?: Record<string, string | number> }

/** A player of the crowd, or a bot of the table at [seat]: its rows, what it has marked, and its patience with itself. */
export type HallBot = {
  table: number
  seat?: number
  sizes: CardSize[]
  tickets: number[][]
  /** By number: whether it is on the bot's cards, and whether the bot marked it. */
  has: boolean[]
  marked: boolean[]
  /** Numbers drawn the bot has not marked yet. */
  missed: number[]
  callAt?: number
  strikes: number
  out: boolean
}

/** A BINGO! call: by a seat or by a table of the crowd, when. */
export type Call = { seat?: number; bot?: number; at: number; valid?: boolean; n?: number }

export type BingoState = BankState & {
  options: Options
  /** The calculator's cards are typed in during 'setup'. */
  phase: 'setup' | 'buy' | 'draw' | 'check' | 'won' | 'over'
  calculator: boolean
  level: Difficulty
  speed: number
  drum: number[]
  drawn: number[]
  /** When the next thing happens: the next ball, the start, the end. */
  nextAt: number
  buyUntil: number
  checkUntil: number
  cards: BingoCard[][]
  packs: Pack[][]
  stamps: Stamp[][][]
  ready: boolean[]
  strikes: number[]
  banned: boolean[]
  repeats: number[]
  /** How much slower the caller has become for those who asked again. */
  slow: number
  bots: HallBot[]
  talk: Talk[]
  talkSeq: number
  calls: Call[]
  winners: Call[]
  prize: number
  jackpot: boolean
  paid: number
  nextCard: number
  /** Stacks when the game began, to tell gain from loss. */
  began: number[]
}

export type BingoAction =
  | { type: 'buy'; pack: Pack }
  | { type: 'undo' }
  | { type: 'ready' }
  | { type: 'stamp'; card: number; t: number; x: number; y: number; ink: number; color: BallColor }
  | { type: 'bingo' }
  | { type: 'repeat' }
  | { type: 'rebuy' }
  | { type: 'leave' }
  // The calculator.
  | { type: 'cards'; cards: number[][][][] }
  | { type: 'start' }
  | { type: 'pick'; n: number }
  | { type: 'edit' }
  | { type: 'finish' }
  // The host's clock.
  | { type: 'begin' }
  | { type: 'draw' }
  | { type: 'botCall'; bot: number }
  | { type: 'verdict' }
  | { type: 'close' }

export const MAX_CARDS = 6
const PACK_CARDS: Record<Pack, CardSize[]> = { small: ['small'], big: ['big'], deal: ['big', 'big', 'big'] }
const PACE_MS: Record<string, number> = { normal: 9000, calm: 12000, brisk: 6000 }
/** The calculator's limits, only against mistakes: cards, rows on a card. */
export const MAX_OWN_CARDS = 60
export const MAX_OWN_ROWS = 12
const BUY_MS = 60_000
const START_MS = 4000
const CHECK_MS = 5000
const WON_MS = 8000
const MAX_STAMPS = 240
const SPEED: Record<string, number> = { slow: 1.6, normal: 1, fast: 0.5 }

/** The prices of the packages: a big card, a small one for half, three big ones for one token more than two. */
export function prices(options: Options): Record<Pack, number> {
  const big = Number(options.price)
  return { small: Math.max(1, Math.round(big / 2)), big, deal: 2 * big + 1 }
}

/** What a bingo wins: the price of a big card for everyone in the hall; up to the jackpot ball, a fortune on top. */
export function prizes(options: Options, players: number) {
  const big = Number(options.price)
  const prize = Math.max(2 * big, big * players)
  return { prize, jackpot: prize + 200 * big }
}

/** How a bot of the hall plays: how often it misses a number, mistakes one for another, and how quickly it calls. */
const HABITS: Record<Difficulty, { miss: number; wrong: number; react: [number, number]; sleepy: number }> = {
  easy: { miss: 0.08, wrong: 0.02, react: [1800, 5500], sleepy: 0.15 },
  medium: { miss: 0.03, wrong: 0.008, react: [1300, 3500], sleepy: 0.05 },
  hard: { miss: 0.01, wrong: 0.003, react: [900, 2200], sleepy: 0 },
}

/** The cards a bot of the hall plays: mostly three big ones (the deal), few have other numbers. */
function botSizes(rng: Rng): CardSize[] {
  const r = rng.next()
  const big = (count: number): CardSize[] => Array<CardSize>(count).fill('big')
  if (r < 0.56) return big(3)
  if (r < 0.66) return big(6)
  if (r < 0.74) return ['small']
  if (r < 0.8) return big(1)
  if (r < 0.85) return big(2)
  if (r < 0.9) return big(4)
  if (r < 0.93) return big(5)
  const mixed: CardSize[][] = [['big', 'small'], ['big', 'big', 'big', 'small'], ['big', 'big', 'small'], ['small', 'small'], ['big', 'big', 'big', 'small', 'small']]
  return mixed[rng.int(mixed.length)]!
}

function newBot(table: number, sizes: CardSize[], rng: Rng, seat?: number): HallBot {
  const tickets = sizes.flatMap(size => newCard(0, size, rng).tickets.map(ticketNumbers))
  const has = Array<boolean>(BALLS + 1).fill(false)
  for (const ticket of tickets) for (const n of ticket) has[n] = true
  return { table, seat, sizes, tickets, has, marked: Array<boolean>(BALLS + 1).fill(false), missed: [], strikes: 0, out: false }
}

function say(state: BingoState, key: string, who = -1, extra: Partial<Omit<Talk, 'seq' | 'key' | 'who'>> = {}) {
  state.talk.push({ seq: ++state.talkSeq, key, who, ...extra })
  if (state.talk.length > 60) state.talk.splice(0, state.talk.length - 60)
}

const humans = (state: BingoState) => state.seats.map((_, seat) => seat).filter(seat => !state.seats[seat]!.bot)
const pace = (state: BingoState) => Math.round(PACE_MS[String(state.options.pace)]! * state.slow)
const cardCount = (state: BingoState, seat: number) => state.cards[seat]!.length
const playing = (state: BingoState, seat: number) => !state.banned[seat] && cardCount(state, seat) > 0 && !state.seats[seat]!.bot
const lastBall = (state: BingoState) => state.drawn[state.drawn.length - 1]

/** Everyone in the hall with cards: the people, the table's bots and the crowd. */
export function hallPlayers(state: BingoState) {
  return state.bots.length + humans(state).filter(seat => cardCount(state, seat) > 0).length
}

function setup(seats: BingoState['seats'], options: Options, context: SetupContext): BingoState {
  const { rng, now } = context
  const bank = newBank(seats, context.tokens)
  const tables = shuffle(Array.from({ length: 99 }, (_, i) => i + 1), rng)
  const calculator = options.mode === 'calculator'
  const crowd = calculator ? 0 : Number(options.crowd)
  const bots: HallBot[] = []
  if (!calculator) seats.forEach((seat, index) => { if (seat.bot) bots.push(newBot(tables.pop()!, botSizes(rng), rng, index)) })
  for (let i = 0; i < crowd; i++) bots.push(newBot(tables.pop() ?? 100 + i, botSizes(rng), rng))
  const people = seats.filter(seat => !seat.bot).length
  const state: BingoState = {
    seats, events: [], seq: 0, bank, options,
    phase: calculator ? 'setup' : 'buy',
    calculator,
    level: context.botLevel ?? 'medium',
    speed: SPEED[context.botSpeed ?? 'normal'] ?? 1,
    drum: shuffle(Array.from({ length: BALLS }, (_, i) => i + 1), rng),
    drawn: [],
    nextAt: 0,
    // Alone, the hall waits for the player; with others, a minute; with nobody to buy, a moment.
    buyUntil: people === 0 ? now + 1000 : people === 1 ? 0 : now + BUY_MS,
    checkUntil: 0,
    cards: seats.map(() => []),
    packs: seats.map(() => []),
    stamps: seats.map(() => []),
    ready: seats.map(seat => seat.bot),
    strikes: seats.map(() => 0),
    banned: seats.map(() => false),
    repeats: seats.map(() => 0),
    slow: 1,
    bots,
    talk: [],
    talkSeq: 0,
    calls: [],
    winners: [],
    prize: 0,
    jackpot: false,
    paid: 0,
    nextCard: 1,
    began: [...bank.stacks],
  }
  // Who cannot afford a small card may buy back in, where the rules allow.
  if (calculator) return state
  checkBusts(state, prices(options).small)
  say(state, 'welcome', -1, { values: { v: rng.int(1000) } })
  return state
}

function begin(state: BingoState, rng: Rng, now: number) {
  state.phase = 'draw'
  state.nextAt = now + START_MS
  state.ready = state.ready.map(() => true)
  const { prize, jackpot } = prizes(state.options, hallPlayers(state))
  state.prize = prize
  say(state, 'go', -1, { values: { players: hallPlayers(state), prize, jackpot, limit: Number(state.options.jackpot), v: rng.int(1000) } })
  if (!state.bots.length && !humans(state).some(seat => cardCount(state, seat) > 0)) {
    state.phase = 'over'
    say(state, 'empty')
  }
}

/** The bots of the hall hear [n]: they mark it, or miss it, or mistake it, and call when a row looks full. */
function botsHear(state: BingoState, n: number, rng: Rng, now: number) {
  const habits = HABITS[state.level]
  const drawn = new Set(state.drawn)
  for (const bot of state.bots) {
    if (bot.out) continue
    // Missed numbers are found again, now and then.
    bot.missed = bot.missed.filter(m => {
      if (rng.next() < 0.35) bot.marked[m] = true
      return !bot.marked[m]
    })
    if (bot.has[n]) {
      if (rng.next() < habits.miss) bot.missed.push(n)
      else bot.marked[n] = true
    }
    if (rng.next() < habits.wrong) {
      // Mostly a lookalike of the number called; now and then something else altogether.
      const wrong = rng.next() < 0.8 ? mistakeFor(n, rng) : 1 + rng.int(BALLS)
      if (wrong && bot.has[wrong] && !drawn.has(wrong)) bot.marked[wrong] = true
    }
    if (bot.callAt === undefined && bot.tickets.some(ticket => ticket.every(m => bot.marked[m]))) {
      const [low, high] = habits.react
      let wait = (low + rng.next() * (high - low)) * state.speed
      // A sleepy one notices only a while later.
      if (rng.next() < habits.sleepy) wait += pace(state)
      bot.callAt = now + wait
    }
  }
}

function draw(state: BingoState, rng: Rng, now: number) {
  const n = state.drum.pop()
  if (n === undefined) {
    state.phase = 'over'
    say(state, 'drumEmpty')
    return
  }
  state.drawn.push(n)
  // Now and then a little talk before the number.
  if (state.drawn.length > 2 && rng.next() < 0.12) say(state, 'small', -1, { values: { v: rng.int(1000) } })
  say(state, 'call', -1, { values: { n, v: rng.int(1000) } })
  botsHear(state, n, rng, now)
  state.nextAt = now + pace(state)
}

/** Whether [seat]'s stamps make a full row of drawn numbers; else the number that spoils its fullest row. */
export function checkSeat(state: BingoState, seat: number): { valid: boolean; n?: number } {
  const drawn = new Set(state.drawn)
  let spoiler: number | undefined
  for (const [c, card] of state.cards[seat]!.entries()) {
    card.tickets.forEach((ticket, t) => {
      const stamped = new Set(state.stamps[seat]![c]!.filter(stamp => stamp.t === t).map(stamp => stamp.n))
      const numbers = ticketNumbers(ticket)
      if (!numbers.every(m => stamped.has(m))) return
      const wrong = numbers.find(m => !drawn.has(m))
      if (wrong === undefined) spoiler = -1
      else if (spoiler === undefined) spoiler = wrong
    })
    if (spoiler === -1) return { valid: true }
  }
  return { valid: false, n: spoiler }
}

function checkBot(state: BingoState, index: number): { valid: boolean; n?: number } {
  const bot = state.bots[index]!
  const drawn = new Set(state.drawn)
  const full = bot.tickets.filter(ticket => ticket.every(m => bot.marked[m]))
  if (full.some(ticket => ticket.every(m => drawn.has(m)))) return { valid: true }
  return { valid: false, n: full[0]?.find(m => !drawn.has(m)) }
}

function call(state: BingoState, entry: Omit<Call, 'at'>, rng: Rng, now: number) {
  state.calls.push({ ...entry, at: now })
  const who = entry.seat ?? -1
  const table = entry.bot !== undefined && entry.seat === undefined ? state.bots[entry.bot]!.table : undefined
  say(state, 'bingoCalled', who, { table, values: { v: rng.int(1000) } })
  if (entry.seat !== undefined) note(state, 'bingo.events.called', { who: entry.seat })
  if (state.phase === 'draw') {
    state.phase = 'check'
    state.checkUntil = now + CHECK_MS
    say(state, 'checking', -1, { values: { v: rng.int(1000) } })
  }
}

/** The calls are checked: the right ones share the win; the wrong ones are told, warned, or sent home. */
function verdict(state: BingoState, rng: Rng, now: number) {
  const winners: Call[] = []
  let told = false
  for (const entry of state.calls) {
    const human = entry.seat !== undefined && !state.seats[entry.seat]!.bot
    const result = human ? checkSeat(state, entry.seat!) : checkBot(state, entry.bot!)
    Object.assign(entry, result)
    const who = entry.seat ?? -1
    const table = entry.seat === undefined ? state.bots[entry.bot!]!.table : undefined
    if (result.valid) {
      winners.push(entry)
      say(state, 'valid', who, { table, values: { v: rng.int(1000) } })
      continue
    }
    say(state, result.n ? 'wrongNumber' : 'notFull', who, { table, values: { n: result.n ?? 0, v: rng.int(1000) } })
    let strikes: number
    if (human) strikes = ++state.strikes[entry.seat!]!
    else {
      const bot = state.bots[entry.bot!]!
      strikes = ++bot.strikes
      // Told what was wrong, a bot takes its wrong marks back and looks again.
      const drawn = new Set(state.drawn)
      bot.marked = bot.marked.map((marked, m) => marked && drawn.has(m))
      bot.callAt = undefined
      if (strikes >= 3) bot.out = true
    }
    told = true
    if (strikes === 1) say(state, 'carryOn', who, { table, values: { v: rng.int(1000) } })
    else if (strikes === 2) say(state, 'warn', who, { table, values: { v: rng.int(1000) } })
    else {
      say(state, 'banned', who, { table, values: { v: rng.int(1000) } })
      if (human) {
        state.banned[entry.seat!] = true
        note(state, 'bingo.events.banned', { who: entry.seat })
      }
    }
  }
  state.calls = []
  if (!winners.length) {
    state.phase = 'draw'
    state.nextAt = now + pace(state)
    if (!told) say(state, 'onwards', -1, { values: { v: rng.int(1000) } })
    return
  }
  const limit = Number(state.options.jackpot)
  state.jackpot = limit > 0 && state.drawn.length <= limit
  const { prize, jackpot } = prizes(state.options, hallPlayers(state))
  state.prize = state.jackpot ? jackpot : prize
  state.winners = winners
  // The win is shared; the people's share goes to their stacks, a bot's to nobody.
  const share = Math.floor(state.prize / winners.length)
  state.paid = share
  for (const winner of winners) {
    if (winner.seat !== undefined && !state.seats[winner.seat]!.bot) state.bank.stacks[winner.seat]! += share
    if (winner.seat !== undefined) note(state, 'bingo.events.won', { who: winner.seat, values: { amount: share } })
  }
  say(state, state.jackpot ? 'jackpot' : 'winner', -1, { values: { count: winners.length, amount: share, balls: state.drawn.length, v: rng.int(1000) } })
  state.phase = 'won'
  state.nextAt = now + WON_MS
}

/** A player asks for the number again: the caller repeats it, then slows down, then grumbles, then ignores, then shows them out. */
function repeat(state: BingoState, seat: number, rng: Rng, now: number) {
  const n = lastBall(state)!
  const times = ++state.repeats[seat]!
  say(state, 'askRepeat', seat, { values: { v: rng.int(1000) } })
  if (times >= 7) {
    say(state, 'repeatOut', seat, { values: { v: rng.int(1000) } })
    state.banned[seat] = true
    note(state, 'bingo.events.banned', { who: seat })
    return
  }
  if (times >= 4) {
    say(state, 'ignore', seat, { values: { v: rng.int(1000) } })
    return
  }
  if (times === 2) state.slow = Math.min(2, state.slow * 1.25)
  say(state, times === 1 ? 'repeat' : times === 2 ? 'slower' : 'grumble', seat, { values: { n, v: rng.int(1000) } })
  // The ball waits until everyone has heard it.
  state.nextAt = Math.max(state.nextAt, now + pace(state))
}

function act(state: BingoState, seat: number, action: BingoAction, rng: Rng, now: number): string | undefined {
  // The host's clock.
  if (seat < 0) {
    switch (action.type) {
      case 'begin': if (state.phase === 'buy') begin(state, rng, now); return undefined
      case 'draw': if (state.phase === 'draw') draw(state, rng, now); return undefined
      case 'botCall': {
        const bot = state.bots[action.bot]
        if (!bot || bot.out || (state.phase !== 'draw' && state.phase !== 'check')) return undefined
        bot.callAt = undefined
        if (!state.calls.some(each => each.bot === action.bot)) call(state, { bot: action.bot, seat: bot.seat }, rng, now)
        return undefined
      }
      case 'verdict': if (state.phase === 'check') verdict(state, rng, now); return undefined
      case 'close': if (state.phase === 'won') state.phase = 'over'; return undefined
      default: return 'cards.errors.notAllowed'
    }
  }
  if (state.seats[seat]?.bot) return 'cards.errors.notAllowed'
  if (state.calculator) return calculate(state, seat, action)
  const price = prices(state.options)
  switch (action.type) {
    case 'buy': {
      if (state.phase !== 'buy' || state.ready[seat] || state.bank.out[seat]) return 'cards.errors.notNow'
      const sizes = PACK_CARDS[action.pack]
      if (!sizes) return 'cards.errors.notAllowed'
      if (cardCount(state, seat) + sizes.length > MAX_CARDS) return 'bingo.errors.tooMany'
      if (state.bank.stacks[seat]! < price[action.pack]) return 'bingo.errors.tooPoor'
      state.bank.stacks[seat]! -= price[action.pack]
      state.packs[seat]!.push(action.pack)
      for (const size of sizes) {
        state.cards[seat]!.push(newCard(state.nextCard++, size, rng))
        state.stamps[seat]!.push([])
      }
      return undefined
    }
    case 'undo': {
      if (state.phase !== 'buy' || state.ready[seat]) return 'cards.errors.notNow'
      const pack = state.packs[seat]!.pop()
      if (!pack) return 'cards.errors.notNow'
      state.bank.stacks[seat]! += price[pack]
      state.cards[seat]!.splice(-PACK_CARDS[pack].length)
      state.stamps[seat]!.splice(-PACK_CARDS[pack].length)
      return undefined
    }
    case 'ready': {
      if (state.phase !== 'buy') return 'cards.errors.notNow'
      state.ready[seat] = true
      if (humans(state).every(each => state.ready[each] || state.bank.out[each])) {
        state.buyUntil = Math.min(state.buyUntil || Infinity, now + 1500)
      }
      return undefined
    }
    case 'stamp': {
      if (state.phase !== 'draw' && state.phase !== 'check') return 'cards.errors.notNow'
      if (!playing(state, seat)) return 'cards.errors.notAllowed'
      const card = state.cards[seat]![action.card]
      const ticket = card?.tickets[action.t]
      const stamps = state.stamps[seat]![action.card]
      if (!ticket || !stamps || stamps.length >= MAX_STAMPS) return 'cards.errors.notAllowed'
      const x = Number(action.x)
      const y = Number(action.y)
      if (!(x >= 0 && x < 1 && y >= 0 && y < 1) || !BALL_COLORS.includes(action.color)) return 'cards.errors.notAllowed'
      const ink = Math.min(1, Math.max(0.25, Number(action.ink) || 0.25))
      const n = ticket[Math.floor(y * LINES)]![Math.floor(x * COLUMNS)]!
      stamps.push({ t: action.t, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, ink: Math.round(ink * 100) / 100, color: action.color, n })
      return undefined
    }
    case 'bingo': {
      if (state.phase !== 'draw' && state.phase !== 'check') return 'cards.errors.notNow'
      if (!playing(state, seat) || !state.drawn.length) return 'cards.errors.notAllowed'
      if (state.calls.some(each => each.seat === seat)) return undefined
      call(state, { seat }, rng, now)
      return undefined
    }
    case 'repeat': {
      if (state.phase !== 'draw' || !state.drawn.length) return 'cards.errors.notNow'
      if (state.banned[seat]) return 'cards.errors.notAllowed'
      repeat(state, seat, rng, now)
      return undefined
    }
    case 'rebuy': {
      const error = rebuy(state, seat)
      if (!error) state.began[seat]! += state.bank.start
      return error
    }
    case 'leave':
      leaveTable(state, seat)
      if (state.phase === 'buy') state.ready[seat] = true
      return undefined
    default:
      return 'cards.errors.notAllowed'
  }
}

/** The calculator: cards typed in, balls picked by hand, nothing else. */
function calculate(state: BingoState, seat: number, action: BingoAction): string | undefined {
  switch (action.type) {
    case 'cards': {
      if (state.phase !== 'setup') return 'cards.errors.notNow'
      const cards = ownCards(action.cards, state.nextCard)
      if (!cards) return 'bingo.errors.badCards'
      state.nextCard += cards.length
      state.cards[seat] = cards
      state.stamps[seat] = cards.map(() => [])
      return undefined
    }
    case 'start':
      if (state.phase !== 'setup') return 'cards.errors.notNow'
      if (!state.cards[seat]!.length) return 'bingo.errors.noCards'
      state.phase = 'draw'
      return undefined
    case 'edit':
      if (state.phase !== 'draw') return 'cards.errors.notNow'
      state.phase = 'setup'
      return undefined
    case 'pick': {
      const n = Number(action.n)
      if (state.phase !== 'draw') return 'cards.errors.notNow'
      if (!Number.isInteger(n) || n < 1 || n > BALLS) return 'cards.errors.notAllowed'
      const at = state.drawn.indexOf(n)
      // A second tap takes the ball back.
      if (at >= 0) state.drawn.splice(at, 1)
      else state.drawn.push(n)
      return undefined
    }
    case 'finish':
      state.phase = 'over'
      return undefined
    default:
      return 'cards.errors.notAllowed'
  }
}

/** Typed-in cards as the game keeps them: rows of 3 lines of 9 columns, each number in its column; undefined when they are not. */
function ownCards(input: unknown, firstId: number): BingoCard[] | undefined {
  if (!Array.isArray(input) || input.length > MAX_OWN_CARDS) return undefined
  const cards: BingoCard[] = []
  for (const card of input) {
    if (!Array.isArray(card) || card.length < 1 || card.length > MAX_OWN_ROWS) return undefined
    const tickets = []
    for (const ticket of card) {
      if (!Array.isArray(ticket) || ticket.length !== LINES) return undefined
      const rows = []
      for (const line of ticket) {
        if (!Array.isArray(line) || line.length !== COLUMNS) return undefined
        const cells = line.map(Number)
        if (cells.some((n, column) => n !== 0 && !fitsColumn(n, column))) return undefined
        rows.push(cells)
      }
      tickets.push(rows)
    }
    cards.push({ id: firstId + cards.length, size: 'own', tickets })
  }
  return cards
}

/** The next thing the host's clock does: start, draw, a bot's call, the verdict, the end. */
function deadline(state: BingoState) {
  type Due = { seat: number; deadline: number; action: BingoAction }
  if (state.phase === 'buy') return state.buyUntil ? { seat: -1, deadline: state.buyUntil, action: { type: 'begin' } } as Due : undefined
  if (state.calculator) return undefined
  if (state.phase === 'won') return { seat: -1, deadline: state.nextAt, action: { type: 'close' } } as Due
  if (state.phase !== 'draw' && state.phase !== 'check') return undefined
  let due: Due = state.phase === 'draw'
    ? { seat: -1, deadline: state.nextAt, action: { type: 'draw' } }
    : { seat: -1, deadline: state.checkUntil, action: { type: 'verdict' } }
  state.bots.forEach((bot, index) => {
    if (!bot.out && bot.callAt !== undefined && bot.callAt < due.deadline) due = { seat: -1, deadline: bot.callAt, action: { type: 'botCall', bot: index } }
  })
  return due
}

function end(state: BingoState): GameEnd {
  const seats = state.seats
  const ids = (list: number[]) => list.map(seat => seats[seat]!.id)
  const all = seats.map((_, seat) => seat)
  // The calculator wins and loses nothing.
  if (state.calculator) return { winners: [], losers: [], ranking: seats.map(seat => seat.id), points: Object.fromEntries(seats.map(seat => [seat.id, 0])) }
  const won = state.winners.map(each => each.seat).filter((seat): seat is number => seat !== undefined)
  const net = all.map(seat => state.bank.stacks[seat]! - state.began[seat]!)
  const order = [...all].sort((a, b) => Number(won.includes(b)) - Number(won.includes(a)) || net[b]! - net[a]!)
  return {
    winners: ids(won),
    losers: ids(all.filter(seat => !won.includes(seat))),
    ranking: ids(order),
    tokens: Object.fromEntries(seats.map((seat, index) => [seat.id, state.bank.stacks[index]!])),
    rebuys: Object.fromEntries(seats.map((seat, index) => [seat.id, state.bank.rebuys[index]!])),
    points: Object.fromEntries(seats.map((seat, index) => [seat.id, net[index]!])),
  }
}

function view(state: BingoState, seat: number) {
  const mine = seat >= 0 && !state.seats[seat]?.bot
  const tableOf = (entry: Call) => (entry.seat === undefined ? state.bots[entry.bot!]!.table : undefined)
  const limit = Number(state.options.jackpot)
  const players = hallPlayers(state)
  return {
    phase: state.phase,
    calculator: state.calculator,
    drawn: [...state.drawn],
    nextAt: state.nextAt,
    buyUntil: state.buyUntil,
    checkUntil: state.checkUntil,
    pace: pace(state),
    prices: prices(state.options),
    prizes: prizes(state.options, players),
    limit,
    odds: state.options.odds === true,
    expect: Number(state.options.expect),
    players,
    tickets: state.bots.reduce((sum, bot) => sum + bot.tickets.length, 0) + state.cards.reduce((sum, cards) => sum + cards.reduce((s, card) => s + card.tickets.length, 0), 0),
    cards: mine ? state.cards[seat]! : [],
    stamps: mine ? state.stamps[seat]! : [],
    packs: mine ? state.packs[seat]! : [],
    ready: mine ? state.ready[seat]! : true,
    strikes: mine ? state.strikes[seat]! : 0,
    banned: mine ? state.banned[seat]! : false,
    repeats: mine ? state.repeats[seat]! : 0,
    talk: state.talk.slice(-40),
    calling: state.calls.map(entry => ({ seat: entry.seat, table: tableOf(entry) })),
    winners: state.winners.map(entry => ({ seat: entry.seat, table: tableOf(entry) })),
    prize: state.prize,
    paid: state.paid,
    jackpot: state.jackpot,
    bank: bankView(state.bank, seat),
  }
}
export type BingoView = ReturnType<typeof view>

export const bingo: CardGame<BingoState, BingoAction> = {
  id: 'bingo',
  icon: '🎱',
  gambling: true,
  players: [1, 8],
  crowd: true,
  wide: true,
  options: [
    { key: 'mode', values: ['hall', 'calculator'] },
    { key: 'crowd', values: [0, 4, 12, 24, 48, 96], initial: 12 },
    { key: 'price', values: [10, 20, 50, 100], initial: 20 },
    { key: 'pace', values: ['calm', 'normal', 'brisk'], initial: 'normal' },
    { key: 'jackpot', values: [0, 40, 42, 44, 46, 48, 50], initial: 44 },
    { key: 'odds', values: [false, true] },
    { key: 'expect', values: [50, 75, 90] },
  ],
  // The calculator: nobody to play against, nothing bought or won, no caller.
  irrelevant: options => (options.mode === 'calculator' ? { options: ['crowd', 'price', 'pace', 'jackpot'], tokens: true, bots: true } : {}),
  setup,
  act,
  view,
  // Nobody takes turns: the people stamp and call when they like, the bots of the hall play inside the game.
  waiting: () => [],
  bot: () => undefined,
  ended: state => (state.phase === 'over' ? end(state) : undefined),
  finish: end,
  deadline,
}
