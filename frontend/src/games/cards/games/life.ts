import { shuffle, type Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

/**
 * Life's Road: a car goes down the road of a life, a spin of the wheel (1 to 10) at a time. First
 * comes a choice: straight to work, or to college on a loan for a better job. Paydays pay the
 * salary whenever they are passed. The road stops everyone at the wedding, the houses for sale and
 * a fork between a quiet family road and a risky venture road; on the way come children, raises,
 * bills, windfalls, lawsuits against another player and a chance to change careers. At the end
 * each retires: the first gets the biggest bonus, the houses are sold, children bring a gift, loans
 * are paid back with interest, and the most money wins. Amounts are in thousands.
 */
export type Career = { key: string; salary: number; degree: boolean }
export const CAREERS: readonly Career[] = [
  { key: 'doctor', salary: 100, degree: true }, { key: 'lawyer', salary: 90, degree: true }, { key: 'engineer', salary: 85, degree: true },
  { key: 'architect', salary: 80, degree: true }, { key: 'vet', salary: 75, degree: true }, { key: 'teacher', salary: 55, degree: true },
  { key: 'pilot', salary: 70, degree: false }, { key: 'athlete', salary: 60, degree: false }, { key: 'police', salary: 55, degree: false },
  { key: 'mechanic', salary: 50, degree: false }, { key: 'sales', salary: 50, degree: false }, { key: 'chef', salary: 45, degree: false },
  { key: 'farmer', salary: 40, degree: false }, { key: 'artist', salary: 35, degree: false },
]
export const HOUSES: readonly { key: string; price: number }[] = [
  { key: 'cabin', price: 60 }, { key: 'flat', price: 80 }, { key: 'farmhouse', price: 100 }, { key: 'townhouse', price: 120 },
  { key: 'cottage', price: 150 }, { key: 'loft', price: 180 }, { key: 'beach', price: 220 }, { key: 'villa', price: 260 },
]
export const LOAN = 20
export const LOAN_BACK = 25
export const GIFT = 5
export const CHILD_GIFT = 20
export const RETIRE_BONUS = [40, 30, 20, 10, 5, 0] as const

export type SquareKind = 'start' | 'payday' | 'money' | 'baby' | 'twins' | 'house' | 'wedding' | 'graduate' | 'job' | 'spin' | 'sue' | 'raise' | 'tax' | 'change' | 'retire' | 'tuition'
export type LifeSquare = { kind: SquareKind; amount?: number; key?: string; row: number; col: number; next: number[]; stop: boolean }

/** The road, a row of the board each: its squares in codes, the way each row runs. */
const ROWS: { row: number; dir: 1 | -1; codes: string[] }[] = [
  { row: 0, dir: 1, codes: ['J', '-5car', 'P', '+5tips', 'S', '-10rent', 'P', '+10prize', '-5phone', 'R', 'P'] },
  { row: 1, dir: 1, codes: ['U', '-5books', 'P', '-5party', 'S', '+5intern', '-5books', '+10grant', 'P', '-10trip', 'G'] },
  { row: 2, dir: -1, codes: ['P', 'W', '-10honeymoon', 'H', 'B', 'P', '-15car', 'S', 'B', 'P', 'L', 'X'] },
  { row: 3, dir: 1, codes: ['R', 'P', 'H', 'T', '-20roof', 'P', 'B', 'S', 'C', '+25invention', '-10vet', 'P'] },
  { row: 4, dir: -1, codes: ['B', '-10school', 'P', 'B', '+10garage', 'S', 'P', '-5pet', 'B', '+5bake', 'P', '-10braces'] },
  { row: 5, dir: -1, codes: ['-30startup', 'S', 'P', '+50investor', '-40crash', 'P', 'S', '+60deal', 'L', 'P', '-20lawyer', 'S'] },
  { row: 6, dir: 1, codes: ['P', '-15holiday', 'B', 'R', 'P', 'H', '+20heirloom', 'S', 'P', 'L', 'X', '-10party'] },
  { row: 7, dir: -1, codes: ['P', '+30stocks', 'C', 'P', '-25medical', 'S', 'P', '+15book', 'X', 'P', '-10boat', 'E'] },
]
const KINDS: Record<string, SquareKind> = { P: 'payday', B: 'baby', T: 'twins', H: 'house', W: 'wedding', G: 'graduate', J: 'job', S: 'spin', L: 'sue', R: 'raise', X: 'tax', C: 'change', E: 'retire', U: 'tuition' }
export const COLS = 12

/** The road as squares: 0 the start, then each row; forks after the start and at the end of the fourth row. */
export const ROAD: readonly LifeSquare[] = (() => {
  const squares: LifeSquare[] = [{ kind: 'start', row: 0.5, col: 0, next: [], stop: true }]
  const firstOf: number[] = []
  const lastOf: number[] = []
  for (const { row, dir, codes } of ROWS) {
    firstOf[row] = squares.length
    codes.forEach((code, index) => {
      const offset = row < 2 ? 1 : 0
      const col = dir === 1 ? offset + index : COLS - 1 - index
      const money = /^([+-]\d+)(\w+)$/.exec(code)
      const kind = money ? 'money' : KINDS[code]!
      const stop = ['wedding', 'graduate', 'job', 'house', 'retire'].includes(kind)
      squares.push({ kind, row, col, next: [], stop, ...(money ? { amount: Number(money[1]), key: money[2] } : {}) })
    })
    lastOf[row] = squares.length - 1
    for (let index = firstOf[row]!; index < lastOf[row]!; index++) squares[index]!.next = [index + 1]
  }
  squares[0]!.next = [firstOf[0]!, firstOf[1]!]
  squares[lastOf[0]!]!.next = [firstOf[2]!]
  squares[lastOf[1]!]!.next = [firstOf[2]!]
  squares[lastOf[2]!]!.next = [firstOf[3]!]
  squares[lastOf[3]!]!.next = [firstOf[4]!, firstOf[5]!]
  squares[lastOf[3]!]!.stop = true
  squares[lastOf[4]!]!.next = [firstOf[6]!]
  squares[lastOf[5]!]!.next = [firstOf[6]!]
  squares[lastOf[6]!]!.next = [firstOf[7]!]
  return squares
})()

export type LifeState = BaseState & {
  options: Options
  at: number[]
  cash: number[]
  loans: number[]
  career: number[]
  salary: number[]
  degree: boolean[]
  married: boolean[]
  kids: number[]
  houses: number[][]
  /** Seats retired, in order. */
  retired: number[]
  /** What each retired seat ended with. */
  final: number[]
  current: number
  /** route: a fork before the spin; spin; career, house, sue: a choice where the car stopped. */
  step: 'route' | 'spin' | 'career' | 'house' | 'sue'
  /** The choices of the step: careers or houses. */
  offer: number[]
  /** Whether the career step may keep the career one has. */
  keep: boolean
  spin: number
  spinId: number
  /** The squares the car went over on its last move, for the boards. */
  path: number[]
  last?: { seat: number; kind: SquareKind; amount?: number }
  phase: 'play' | 'over'
}

export type LifeAction =
  | { type: 'route'; to: number } | { type: 'spin' } | { type: 'career'; career: number } | { type: 'keep' }
  | { type: 'house'; house: number } | { type: 'skip' } | { type: 'sue'; seat: number }

/** What [seat] ends with: money, its houses at what they would bring, a gift for each child, loans paid back. */
export function worthOf(state: LifeState, seat: number): number {
  if (state.retired.includes(seat)) return state.final[seat]!
  const houses = state.houses[seat]!.reduce((sum, house) => sum + HOUSES[house]!.price, 0)
  return state.cash[seat]! + houses + state.kids[seat]! * CHILD_GIFT - state.loans[seat]! * LOAN_BACK
}

/** Takes loans until [seat]'s cash is not below nothing. */
function cover(state: LifeState, seat: number) {
  while (state.cash[seat]! < 0) {
    state.cash[seat]! += LOAN
    state.loans[seat]!++
  }
}

function changeCash(state: LifeState, seat: number, amount: number) {
  state.cash[seat]! += amount
  cover(state, seat)
}

function passTurn(state: LifeState) {
  state.step = 'spin'
  state.offer = []
  if (state.retired.length >= state.seats.length) {
    state.phase = 'over'
    return
  }
  let next = state.current
  do next = nextSeat(next, state.seats.length)
  while (state.retired.includes(next))
  state.current = next
  if (ROAD[state.at[next]!]!.next.length > 1) state.step = 'route'
}

function careersFor(state: LifeState, seat: number, degree: boolean): number[] {
  const held = new Set(state.career.filter((career, other) => other !== seat && career >= 0))
  return CAREERS.flatMap((career, index) => (!held.has(index) && (degree || !career.degree) && index !== state.career[seat] ? [index] : []))
}

/** What the square [seat] stopped on does. */
function land(state: LifeState, seat: number, rng: Rng) {
  const square = ROAD[state.at[seat]!]!
  state.last = { seat, kind: square.kind, amount: square.amount }
  switch (square.kind) {
    case 'money':
      changeCash(state, seat, square.amount!)
      note(state, 'life.events.money', { who: seat, values: { key: square.key!, amount: square.amount! } })
      break
    case 'payday':
      // Landing on it: the salary once more as a bonus.
      if (state.options.paydayBonus === true && state.salary[seat]) {
        changeCash(state, seat, Math.round(state.salary[seat]! / 2))
        note(state, 'life.events.bonus', { who: seat, values: { amount: Math.round(state.salary[seat]! / 2) } })
      }
      break
    case 'baby': case 'twins': {
      const count = square.kind === 'twins' ? 2 : 1
      state.kids[seat]! += count
      note(state, 'life.events.baby', { who: seat, values: { count } })
      break
    }
    case 'raise': {
      const raise = state.career[seat]! >= 0 ? 10 : 0
      state.salary[seat]! += raise
      if (raise) note(state, 'life.events.raise', { who: seat, values: { salary: state.salary[seat]! } })
      break
    }
    case 'tax': {
      const tax = Math.round(state.salary[seat]! * 0.25)
      changeCash(state, seat, -tax)
      note(state, 'life.events.tax', { who: seat, values: { amount: tax } })
      break
    }
    case 'spin': {
      const spin = 1 + rng.int(10)
      state.spin = spin
      state.spinId++
      const amount = spin >= 8 ? 30 : spin <= 2 ? -10 : 0
      changeCash(state, seat, amount)
      note(state, 'life.events.spinToWin', { who: seat, values: { spin, amount } })
      break
    }
    case 'tuition':
      changeCash(state, seat, -40)
      note(state, 'life.events.tuition', { who: seat })
      break
    case 'wedding': {
      state.married[seat] = true
      let gifts = 0
      for (let other = 0; other < state.seats.length; other++) {
        if (other === seat || state.retired.includes(other)) continue
        changeCash(state, other, -GIFT)
        gifts += GIFT
      }
      changeCash(state, seat, gifts)
      note(state, 'life.events.wedding', { who: seat, values: { amount: gifts } })
      break
    }
    case 'job': case 'graduate': case 'change': {
      if (square.kind === 'graduate') state.degree[seat] = true
      const pool = shuffle(careersFor(state, seat, state.degree[seat]!), rng)
      state.offer = pool.slice(0, square.kind === 'graduate' ? 3 : 2)
      state.keep = square.kind === 'change'
      if (state.offer.length) {
        state.step = 'career'
        return
      }
      break
    }
    case 'house': {
      const owned = new Set(state.houses.flat())
      state.offer = shuffle(HOUSES.map((_, index) => index).filter((index) => !owned.has(index)), rng).slice(0, 2)
      if (state.offer.length) {
        state.step = 'house'
        return
      }
      break
    }
    case 'sue':
      if (suable(state, seat).length) {
        state.step = 'sue'
        return
      }
      break
    case 'retire': {
      const place = state.retired.length
      const bonus = state.options.retireBonus === true ? RETIRE_BONUS[place] ?? 0 : 0
      state.cash[seat]! += bonus
      // The houses are sold: the wheel says for how much more or less than they cost.
      let sold = 0
      for (const house of state.houses[seat]!) {
        const spin = 1 + rng.int(10)
        sold += Math.round(HOUSES[house]!.price * (0.7 + spin * 0.08))
      }
      state.houses[seat] = []
      state.cash[seat]! += sold + state.kids[seat]! * CHILD_GIFT - state.loans[seat]! * LOAN_BACK
      state.loans[seat] = 0
      state.retired.push(seat)
      state.final[seat] = state.cash[seat]!
      note(state, 'life.events.retired', { who: seat, values: { place: place + 1, amount: state.cash[seat]! } })
      break
    }
    default:
  }
  passTurn(state)
}

/** Whom [seat] may sue: those still on the road. */
export const suable = (state: LifeState, seat: number) => state.seats.map((_, other) => other).filter((other) => other !== seat && !state.retired.includes(other))

function endOf(state: LifeState): GameEnd {
  const order = state.seats.map((_, seat) => seat).sort((a, b) => worthOf(state, b) - worthOf(state, a))
  return {
    winners: [state.seats[order[0]!]!.id],
    losers: order.slice(1).map((seat) => state.seats[seat]!.id),
    ranking: order.map((seat) => state.seats[seat]!.id),
    points: Object.fromEntries(state.seats.map((seat, index) => [seat.id, worthOf(state, index)])),
  }
}

/** Milliseconds per square the car drives on the boards. */
export const DRIVE_MS = 160

export const life: CardGame<LifeState, LifeAction> = {
  id: 'life',
  icon: '🎡',
  gambling: false,
  players: [1, 6],
  open: true,
  options: [
    { key: 'cash', values: [20, 10, 50] },
    { key: 'retireBonus', values: [true, false] },
    { key: 'paydayBonus', values: [false, true] },
  ],

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    const none = () => seats.map(() => 0)
    return {
      seats, events: [], seq: 0, options: checked,
      at: none(), cash: seats.map(() => Number(checked.cash)), loans: none(), career: seats.map(() => -1), salary: none(),
      degree: seats.map(() => false), married: seats.map(() => false), kids: none(), houses: seats.map(() => []),
      retired: [], final: none(), current: rng.int(seats.length), step: 'route', offer: [], keep: false, spin: 0, spinId: 0, path: [], phase: 'play',
    }
  },

  act(state, seat, action, rng) {
    if (state.phase !== 'play') return 'cards.errors.over'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    switch (action?.type) {
      case 'route': {
        const next = ROAD[state.at[seat]!]!.next
        if (state.step !== 'route' || !next.includes(Number(action.to))) return 'cards.errors.notAllowed'
        // The road chosen: the car stands at the fork and goes that way with the spin.
        state.path = [Number(action.to)]
        state.step = 'spin'
        state.seq++
        return undefined
      }
      case 'spin': {
        if (state.step !== 'spin') return 'cards.errors.notAllowed'
        const spin = 1 + rng.int(10)
        state.spin = spin
        state.spinId++
        state.seq++
        const chosen = state.path.length === 1 && ROAD[state.at[seat]!]!.next.includes(state.path[0]!) ? state.path[0]! : undefined
        const path: number[] = []
        let at = state.at[seat]!
        for (let step = 0; step < spin; step++) {
          const next = step === 0 && chosen !== undefined ? chosen : ROAD[at]!.next[0]
          if (next === undefined) break
          at = next
          path.push(at)
          const square = ROAD[at]!
          if (square.kind === 'payday' && state.salary[seat]) {
            state.cash[seat]! += state.salary[seat]!
            note(state, 'life.events.payday', { who: seat, values: { amount: state.salary[seat]! } })
          }
          if (square.stop) break
        }
        state.at[seat] = at
        state.path = path
        land(state, seat, rng)
        return undefined
      }
      case 'career': case 'keep': {
        if (state.step !== 'career') return 'cards.errors.notAllowed'
        if (action.type === 'keep') {
          if (!state.keep) return 'cards.errors.notAllowed'
        } else {
          const career = Number(action.career)
          if (!state.offer.includes(career)) return 'cards.errors.notAllowed'
          state.career[seat] = career
          state.salary[seat] = CAREERS[career]!.salary
          note(state, 'life.events.career', { who: seat, values: { career: CAREERS[career]!.key, salary: CAREERS[career]!.salary } })
        }
        state.seq++
        passTurn(state)
        return undefined
      }
      case 'house': case 'skip': {
        if (state.step !== 'house') return 'cards.errors.notAllowed'
        if (action.type === 'house') {
          const house = Number(action.house)
          if (!state.offer.includes(house)) return 'cards.errors.notAllowed'
          state.houses[seat]!.push(house)
          changeCash(state, seat, -HOUSES[house]!.price)
          note(state, 'life.events.house', { who: seat, values: { house: HOUSES[house]!.key, amount: HOUSES[house]!.price } })
        }
        state.seq++
        passTurn(state)
        return undefined
      }
      case 'sue': {
        const target = Number(action.seat)
        if (state.step !== 'sue' || !suable(state, seat).includes(target)) return 'cards.errors.notAllowed'
        changeCash(state, target, -15)
        changeCash(state, seat, 15)
        note(state, 'life.events.sued', { who: seat, target, values: { amount: 15 } })
        state.seq++
        passTurn(state)
        return undefined
      }
      default:
        return 'cards.errors.notAllowed'
    }
  },

  view: (state) => ({ ...state, worth: state.seats.map((_, seat) => worthOf(state, seat)) }),
  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat, difficulty, rng) => lifeBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? endOf(state) : undefined),
  finish(state) {
    state.phase = 'over'
    return endOf(state)
  },
  // The car drives before the next spin.
  minThinkingMs: (state) => 800 + (state.step === 'spin' || state.step === 'route' ? state.path.length * DRIVE_MS : 0),
}

export function lifeBot(state: LifeState, seat: number, difficulty: Difficulty, rng: Rng): LifeAction | undefined {
  if (state.phase !== 'play' || state.current !== seat) return undefined
  switch (state.step) {
    case 'route': {
      const next = ROAD[state.at[seat]!]!.next
      // At the start: college now and then (hard bots mostly); later the venture road when behind.
      const college = difficulty === 'hard' ? 0.75 : 0.5
      if (state.at[seat] === 0) return { type: 'route', to: next[rng.next() < college ? 1 : 0]! }
      const behind = worthOf(state, seat) < Math.max(...state.seats.map((_, other) => worthOf(state, other)))
      return { type: 'route', to: next[(difficulty === 'easy' ? rng.next() < 0.5 : behind) ? 1 : 0]! }
    }
    case 'spin': return { type: 'spin' }
    case 'career': {
      const best = [...state.offer].sort((a, b) => CAREERS[b]!.salary - CAREERS[a]!.salary)[0]!
      if (state.keep && CAREERS[best]!.salary <= state.salary[seat]!) return { type: 'keep' }
      return { type: 'career', career: difficulty === 'easy' ? state.offer[rng.int(state.offer.length)]! : best }
    }
    case 'house': {
      const affordable = state.offer.filter((house) => HOUSES[house]!.price <= state.cash[seat]! + (difficulty === 'easy' ? 60 : 0))
      if (!affordable.length) return { type: 'skip' }
      return { type: 'house', house: affordable.sort((a, b) => HOUSES[b]!.price - HOUSES[a]!.price)[0]! }
    }
    case 'sue': {
      return { type: 'sue', seat: suable(state, seat).sort((a, b) => state.cash[b]! - state.cash[a]!)[0]! }
    }
    default: return undefined
  }
}
