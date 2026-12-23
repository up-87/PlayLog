/*
 * One-armed bandits: three reels, one line across the middle. Each reel is a strip of stops, some
 * of them blank; how many blanks a machine carries is what sets how much of the money put in it
 * gives back (its return), worked out exactly from the strips, since the reels stop apart.
 * Shared by Lucky Reels and the casinos of Vegas Heat.
 */

export type Symbol = 'cherry' | 'lemon' | 'plum' | 'bell' | 'bar' | 'seven' | 'blank'
export const SYMBOLS: readonly Symbol[] = ['cherry', 'lemon', 'plum', 'bell', 'bar', 'seven']

/** What three alike pay for each coin bet; cherries also pay one or two from the left. */
export const PAYS: Record<Exclude<Symbol, 'blank'>, number> = { cherry: 10, lemon: 8, plum: 12, bell: 18, bar: 40, seven: 100 }
export const CHERRY_ONE = 1
export const CHERRY_TWO = 4
/** With all the coins in, three sevens pay this many times more per coin (the top prize). */
export const SEVEN_BONUS = 2

export type MachineKind = 'classic' | 'bells' | 'sevens'
export const MACHINE_KINDS: readonly MachineKind[] = ['classic', 'bells', 'sevens']

/** How often each symbol sits on a reel, before the blanks: a classic leans to fruit, the sevens machine to the big prizes. */
const WEIGHTS: Record<MachineKind, Record<Exclude<Symbol, 'blank'>, number>> = {
  classic: { cherry: 5, lemon: 4, plum: 3, bell: 2, bar: 1, seven: 1 },
  bells: { cherry: 6, lemon: 3, plum: 2, bell: 4, bar: 1, seven: 1 },
  sevens: { cherry: 3, lemon: 3, plum: 2, bell: 2, bar: 2, seven: 2 },
}

export type Machine = {
  kind: MachineKind
  strips: Symbol[][]
  /** Coins a spin takes at most. */
  maxCoins: number
  /** What it gives back of every coin, as worked out from its strips (with all coins in). */
  rtp: number
}

/** One reel's strip: the symbols spread out, a blank between most of them. */
function strip(kind: MachineKind, blanks: number, offset: number): Symbol[] {
  const symbols: Symbol[] = []
  for (const symbol of SYMBOLS) for (let i = 0; i < WEIGHTS[kind][symbol as Exclude<Symbol, 'blank'>]; i++) symbols.push(symbol)
  // A fixed order, turned by [offset] so the three reels differ: the same machine everywhere.
  const order = symbols.map((symbol, i) => ({ symbol, key: (i * 7 + offset * 5) % symbols.length })).sort((a, b) => a.key - b.key).map(each => each.symbol)
  const result: Symbol[] = []
  let left = blanks
  order.forEach((symbol, i) => {
    result.push(symbol)
    const due = Math.round(((i + 1) * blanks) / order.length) - (blanks - left)
    for (let b = 0; b < due; b++, left--) result.push('blank')
  })
  while (left-- > 0) result.push('blank')
  return result
}

/** What the line [a b c] pays for [coins] coins. */
export function payout(line: readonly Symbol[], coins: number, maxCoins = 3): number {
  const [a, b, c] = line
  if (a !== 'blank' && a === b && b === c) {
    const base = PAYS[a as Exclude<Symbol, 'blank'>] * coins
    return a === 'seven' && coins >= maxCoins ? base * SEVEN_BONUS : base
  }
  if (a === 'cherry' && b === 'cherry') return CHERRY_TWO * coins
  if (a === 'cherry') return CHERRY_ONE * coins
  return 0
}

/** The return of [strips] played with [coins] coins: the paid share of every coin, exactly. */
export function returnOf(strips: Symbol[][], coins: number, maxCoins = 3): number {
  const share = (reel: Symbol[], symbol: Symbol) => reel.filter(each => each === symbol).length / reel.length
  const [r1, r2, r3] = strips as [Symbol[], Symbol[], Symbol[]]
  let paid = 0
  for (const symbol of SYMBOLS) {
    const three = share(r1, symbol) * share(r2, symbol) * share(r3, symbol)
    paid += three * payout([symbol, symbol, symbol], coins, maxCoins)
  }
  const cherry1 = share(r1, 'cherry')
  const cherry2 = share(r2, 'cherry')
  const cherry3 = share(r3, 'cherry')
  // Two cherries without a third, and one without a second.
  paid += cherry1 * cherry2 * (1 - cherry3) * CHERRY_TWO * coins
  paid += cherry1 * (1 - cherry2) * CHERRY_ONE * coins
  return paid / coins
}

/** The machine of [kind] whose return comes nearest [target] (e.g. 0.94), by the number of blanks on each reel. */
export function machine(kind: MachineKind, target: number, maxCoins = 3): Machine {
  const key = `${kind}:${target}:${maxCoins}`
  const known = made.get(key)
  if (known) return known
  let best: Machine | undefined
  const strips = [0, 1, 2].map(() => [] as Symbol[][])
  for (let reel = 0; reel < 3; reel++) for (let blanks = 0; blanks <= 30; blanks++) strips[reel]!.push(strip(kind, blanks, reel))
  for (let a = 0; a <= 30; a++) {
    for (let b = a; b <= Math.min(30, a + 4); b++) {
      for (let c = b; c <= Math.min(30, b + 4); c++) {
        const chosen = [strips[0]![a]!, strips[1]![b]!, strips[2]![c]!]
        const rtp = returnOf(chosen, maxCoins, maxCoins)
        if (!best || Math.abs(rtp - target) < Math.abs(best.rtp - target)) best = { kind, strips: chosen, maxCoins, rtp }
      }
    }
  }
  made.set(key, best!)
  return best!
}
const made = new Map<string, Machine>()

/** A spin: where each reel stops (the stop on the line), drawn from [random] (0–1), reels held stay. */
export function spin(m: Machine, random: () => number, held: readonly (number | undefined)[] = []): number[] {
  return m.strips.map((reel, i) => held[i] ?? Math.floor(random() * reel.length))
}

/** The symbol [offset] places below the line on reel [reel] stopped at [stop]. */
export function symbolAt(m: Machine, reel: number, stop: number, offset = 0): Symbol {
  const strip = m.strips[reel]!
  return strip[(((stop + offset) % strip.length) + strip.length) % strip.length]!
}

export const lineOf = (m: Machine, stops: readonly number[]) => stops.map((stop, reel) => symbolAt(m, reel, stop))

/**
 * Whether a lost spin offers to hold reels for the next one (as the fruit machines of the pubs
 * did): now and then, when two reels show something alike worth keeping.
 */
export function offersHold(m: Machine, stops: readonly number[], random: () => number): boolean {
  const line = lineOf(m, stops)
  if (payout(line, 1, m.maxCoins) > 0) return false
  const pairs = line.filter((symbol, i) => symbol !== 'blank' && line.indexOf(symbol) !== i).length
  return pairs > 0 && random() < 0.35
}
