import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Stonks: a price runs for a minute, pushed around by news headlines that pop up a moment before
 * they hit. Holding means all in, letting go means all out; what the account is worth at the end
 * is the score. Up and down news say so in their own odd way; fake news (from medium on) only looks
 * like news, and goes either way, a little.
 */
export const SECONDS = 60
export const TICKS_PER_SECOND = 20
export const TICKS = SECONDS * TICKS_PER_SECOND
export const START_CASH = 1000
/** How many ticks a headline's push takes to play out. */
export const PUSH_TICKS = 30
/** How many headlines each pool has in the texts (games.stonks.news.*). */
export const HEADLINES = { up: 14, down: 14, fake: 8 } as const

export type Rules = {
  /** Seconds a headline shows before its push begins. */
  lead: number
  /** How much the price wobbles each tick, at most, as a share of it. */
  noise: number
  /** The share of headlines that are fake. */
  fakes: number
  /** What a trade costs, as a share of what is traded. */
  fee: number
  /** How many headlines come in a game. */
  headlines: number
}

export const RULES: Record<Level, Rules> = {
  easy: { lead: 2.5, noise: 0.004, fakes: 0, fee: 0, headlines: 9 },
  medium: { lead: 1.6, noise: 0.007, fakes: 0.25, fee: 0.002, headlines: 11 },
  hard: { lead: 1.0, noise: 0.011, fakes: 0.4, fee: 0.005, headlines: 13 },
}

export type NewsKind = keyof typeof HEADLINES

export type News = {
  /** The tick it shows from. */
  at: number
  /** The tick its push begins. */
  hits: number
  kind: NewsKind
  /** Which headline of its pool. */
  headline: number
  /** How far it pushes the price, in log terms: above 0 up, below down. */
  push: number
}

export type Market = { prices: number[]; news: News[] }

/** The whole minute, dealt from the seed: the same seed and level give everyone the same chart. */
export function market(seed: string, level: Level): Market {
  const rules = RULES[level]
  const random = new Random(seed, `stonks|${level}`)
  const lead = Math.round(rules.lead * TICKS_PER_SECOND)
  const news: News[] = []
  const used: Record<NewsKind, number[]> = { up: random.shuffle(range(HEADLINES.up)), down: random.shuffle(range(HEADLINES.down)), fake: random.shuffle(range(HEADLINES.fake)) }
  // Spread over the minute, a little apart from each other, none in the first seconds or the last.
  const first = 3 * TICKS_PER_SECOND
  const last = TICKS - 4 * TICKS_PER_SECOND
  const gap = (last - first) / rules.headlines
  for (let i = 0; i < rules.headlines; i++) {
    const at = Math.round(first + i * gap + random.next() * gap * 0.5)
    const fake = random.next() < rules.fakes
    const kind: NewsKind = fake ? 'fake' : random.next() < 0.55 ? 'up' : 'down'
    const size = fake ? 0.08 + random.next() * 0.12 : kind === 'up' ? 0.22 + random.next() * 0.35 : 0.2 + random.next() * 0.3
    const push = fake ? (random.next() < 0.5 ? size : -size) : kind === 'up' ? size : -size
    news.push({ at, hits: at + lead, kind, headline: used[kind].shift() ?? 0, push })
  }
  // The price, in log terms: noise, a slight slide down, each push spread over its ticks, and half
  // of a push given back in the seconds after, so selling at the top beats holding on.
  const drift = new Array<number>(TICKS + 1).fill(-0.00015)
  for (const item of news) {
    for (let n = 0; n < PUSH_TICKS; n++) {
      const tick = item.hits + n
      if (tick <= TICKS) drift[tick]! += (item.push / PUSH_TICKS) * ease(n / PUSH_TICKS)
    }
    const back = 4 * TICKS_PER_SECOND
    for (let n = 0; n < back; n++) {
      const tick = item.hits + PUSH_TICKS + n
      if (tick <= TICKS) drift[tick]! -= (item.push * 0.45) / back
    }
  }
  const prices: number[] = []
  let log = 0
  for (let tick = 0; tick <= TICKS; tick++) {
    log += drift[tick]! + (random.next() + random.next() - 1) * rules.noise
    prices.push(Math.max(1, Math.round(100 * Math.exp(log) * 100) / 100))
  }
  return { prices, news }
}

/** Twice as strong in the middle of a push as at its ends, the average being one. */
const ease = (share: number) => 1.5 * (1 - Math.abs(2 * share - 1)) + 0.25

const range = (count: number) => Array.from({ length: count }, (_, i) => i)

/** The headline showing at [tick], if any. */
export function newsAt(market: Market, tick: number): News | undefined {
  return market.news.find(item => tick >= item.at && tick < item.hits + PUSH_TICKS)
}

export type Account = { cash: number; shares: number; trades: number }

export const newAccount = (): Account => ({ cash: START_CASH, shares: 0, trades: 0 })

/** All in at [price], less the fee. */
export function buy(account: Account, price: number, rules: Rules): Account {
  if (account.cash <= 0) return account
  return { cash: 0, shares: (account.cash * (1 - rules.fee)) / price, trades: account.trades + 1 }
}

/** All out at [price], less the fee. */
export function sell(account: Account, price: number, rules: Rules): Account {
  if (account.shares <= 0) return account
  return { cash: account.shares * price * (1 - rules.fee), shares: 0, trades: account.trades + 1 }
}

export const worth = (account: Account, price: number) => account.cash + account.shares * price

/** What the account made, in per cent of what it started with. */
export const change = (value: number) => Math.round(((value - START_CASH) / START_CASH) * 100)

export type Rating = 'paper' | 'retail' | 'stonks' | 'moon'

/** How the game went, by what the account made. */
export function rating(value: number): Rating {
  const made = change(value)
  return made < 0 ? 'paper' : made < 40 ? 'retail' : made < 150 ? 'stonks' : 'moon'
}
