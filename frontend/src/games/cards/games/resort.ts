import type { Rng } from '../engine/card-engine'
import { checkedOptions, nextSeat, note, type BaseState, type CardGame, type Difficulty, type GameEnd, type Options } from '../engine/types'

/**
 * Resort Row: a ring road runs past eight building lots. Throw two dice and drive; stop beside a
 * free lot and you may buy it; stop beside your own and you may ask for a building permit: the
 * permit die says yes, no, half the price or double. A resort grows from its main house through
 * its wings to its pool, and the more it has, the dearer a night. Doors on the road (entrances)
 * are what make it pay: whoever stops at someone else's door stays the nights a die shows and
 * pays for each. The town hall lets you build at any of your lots, the bank sells doors, the gate
 * gives one free. Who cannot pay sells to the bank at half; with nothing left, they are out. The
 * last one left, or the richest when the rounds are up, wins.
 */
export type Lot = { land: number; door: number; stages: readonly number[]; rates: readonly number[] }
export const LOTS: readonly Lot[] = [
  { land: 800, door: 300, stages: [2000, 1000, 1500], rates: [150, 400, 800] },
  { land: 1000, door: 300, stages: [2500, 1500, 1500, 1000], rates: [250, 500, 700, 1300] },
  { land: 1200, door: 400, stages: [3000, 2000, 2000], rates: [300, 650, 1300] },
  { land: 1400, door: 400, stages: [3000, 1500, 1500, 2000], rates: [300, 550, 800, 1450] },
  { land: 1600, door: 500, stages: [3500, 2500, 2500, 2000], rates: [400, 700, 1050, 1750] },
  { land: 1800, door: 500, stages: [4000, 2500, 2500, 3000], rates: [500, 800, 1100, 2100] },
  { land: 2200, door: 600, stages: [5000, 3500, 3500, 4000], rates: [650, 1100, 1600, 2900] },
  { land: 2600, door: 600, stages: [5500, 4000, 4000, 5000], rates: [700, 1300, 1900, 3200] },
]

export type RoadKind = 'start' | 'lot' | 'hall' | 'bank' | 'gate'
/** The ring road: 32 squares, three beside each lot, the corners and between them the special ones. */
export const ROAD: readonly { kind: RoadKind; lot?: number }[] = (() => {
  const road: { kind: RoadKind; lot?: number }[] = []
  const between: RoadKind[] = ['start', 'hall', 'bank', 'gate', 'hall', 'bank', 'gate', 'bank']
  for (let n = 0; n < 8; n++) {
    road.push({ kind: between[n]! })
    for (let k = 0; k < 3; k++) road.push({ kind: 'lot', lot: n })
  }
  return road
})()
export const roadOf = (lot: number) => ROAD.flatMap((square, index) => (square.lot === lot ? [index] : []))

export type Permit = 'yes' | 'no' | 'half' | 'double'
/** The permit die's six faces. */
export const PERMIT_FACES: readonly Permit[] = ['yes', 'yes', 'yes', 'no', 'half', 'double']

export type ResortState = BaseState & {
  options: Options
  cash: number[]
  at: number[]
  out: boolean[]
  /** Who owns each lot, -1 the bank. */
  owner: number[]
  /** How many of each lot's buildings stand. */
  built: number[]
  /** Whose door each square of the road has, -1 none. */
  doors: number[]
  current: number
  dice: [number, number]
  rollId: number
  /** roll: the dice wait; buy: a free lot beside; build: a permit can be asked for (at [lots]) and doors bought; gate: a free door to place; done. */
  step: 'roll' | 'buy' | 'build' | 'gate' | 'done'
  /** The lots the build step is for. */
  lots: number[]
  /** Whether a permit was asked this turn already. */
  asked: boolean
  /** Whether doors may be bought this turn (at one's lot or the bank). */
  doorShop: boolean
  /** The last permit die and night die, each with a number that grows, for the boards. */
  permit?: { face: Permit; id: number; lot: number; stages: number }
  stay?: { seat: number; owner: number; lot: number; nights: number; amount: number; id: number }
  round: number
  phase: 'play' | 'over'
}

export type ResortAction =
  | { type: 'roll' } | { type: 'buy' } | { type: 'decline' } | { type: 'end' }
  | { type: 'build'; lot: number; stages: number } | { type: 'door'; square: number }

/** What a night at [lot] costs now. */
export const rateOf = (state: Pick<ResortState, 'built'>, lot: number) => (state.built[lot]! ? LOTS[lot]!.rates[state.built[lot]! - 1]! : 0)
/** What the next [stages] buildings of [lot] cost. */
export const stagesCost = (state: Pick<ResortState, 'built'>, lot: number, stages: number) => LOTS[lot]!.stages.slice(state.built[lot]!, state.built[lot]! + stages).reduce((sum, cost) => sum + cost, 0)

/** What [seat] has, all told: cash, land, buildings at cost. */
export function worthOf(state: ResortState, seat: number): number {
  let worth = state.cash[seat]!
  state.owner.forEach((owner, lot) => {
    if (owner !== seat) return
    worth += LOTS[lot]!.land + LOTS[lot]!.stages.slice(0, state.built[lot]!).reduce((sum, cost) => sum + cost, 0)
  })
  state.doors.forEach((door, square) => {
    if (door === seat) worth += LOTS[ROAD[square]!.lot!]!.door
  })
  return worth
}

/** Lot [lot] goes back to the bank: its buildings and doors with it. */
function release(state: ResortState, lot: number) {
  state.owner[lot] = -1
  state.built[lot] = 0
  for (const square of roadOf(lot)) state.doors[square] = -1
}

/** [seat] pays [amount] to [to] (-1 the bank), selling lots to the bank at half when it must; out if it still cannot. */
function pay(state: ResortState, seat: number, amount: number, to: number) {
  while (state.cash[seat]! < amount) {
    const lots = state.owner.flatMap((owner, lot) => (owner === seat ? [lot] : []))
    if (!lots.length) break
    const lot = lots.sort((a, b) => rateOf(state, a) - rateOf(state, b) || LOTS[a]!.land - LOTS[b]!.land)[0]!
    const value = (LOTS[lot]!.land + LOTS[lot]!.stages.slice(0, state.built[lot]!).reduce((sum, cost) => sum + cost, 0)) / 2
    state.cash[seat]! += value
    release(state, lot)
    note(state, 'resort.events.sold', { who: seat, values: { lot } })
  }
  const paid = Math.min(amount, state.cash[seat]!)
  state.cash[seat]! -= paid
  if (to >= 0) state.cash[to]! += paid
  if (paid < amount) {
    state.out[seat] = true
    note(state, 'resort.events.broke', { who: seat })
    if (alive(state).length <= 1) state.phase = 'over'
  }
}

export const alive = (state: ResortState) => state.seats.map((_, seat) => seat).filter((seat) => !state.out[seat])

/** The squares where [seat] may set a door: beside its built lots, free. */
export function doorSquares(state: ResortState, seat: number): number[] {
  return ROAD.flatMap((square, index) => (square.lot === undefined || state.owner[square.lot] !== seat || !state.built[square.lot] || state.doors[index]! >= 0 ? [] : [index]))
}

function passTurn(state: ResortState) {
  if (alive(state).length <= 1) {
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
  state.lots = []
  state.asked = false
  state.doorShop = false
  const rounds = Number(state.options.rounds)
  if (rounds && state.round > rounds) state.phase = 'over'
}

function land(state: ResortState, seat: number, rng: Rng) {
  const square = state.at[seat]!
  const info = ROAD[square]!
  const door = state.doors[square]!
  if (door >= 0 && door !== seat && !state.out[door]) {
    const lot = info.lot!
    const nights = 1 + rng.int(6)
    const amount = nights * rateOf(state, lot)
    state.stay = { seat, owner: door, lot, nights, amount, id: (state.stay?.id ?? 0) + 1 }
    note(state, 'resort.events.stay', { who: seat, target: door, values: { lot, nights, amount } })
    pay(state, seat, amount, door)
    if (state.out[seat]) return
  }
  state.step = 'done'
  if (info.kind === 'lot') {
    const owner = state.owner[info.lot!]!
    if (owner < 0 && state.cash[seat]! >= LOTS[info.lot!]!.land) state.step = 'buy'
    else if (owner === seat) {
      state.lots = [info.lot!]
      state.doorShop = true
      state.step = 'build'
    }
  } else if (info.kind === 'hall') {
    state.lots = state.owner.flatMap((owner, lot) => (owner === seat && state.built[lot]! < LOTS[lot]!.stages.length ? [lot] : []))
    if (state.lots.length) state.step = 'build'
  } else if (info.kind === 'bank') {
    state.lots = []
    state.doorShop = true
    if (doorSquares(state, seat).length) state.step = 'build'
  } else if (info.kind === 'gate' && doorSquares(state, seat).length) state.step = 'gate'
}

function endOf(state: ResortState): GameEnd {
  const order = state.seats.map((_, seat) => seat).sort((a, b) => Number(state.out[a]) - Number(state.out[b]) || worthOf(state, b) - worthOf(state, a))
  return {
    winners: [state.seats[order[0]!]!.id],
    losers: order.slice(1).map((seat) => state.seats[seat]!.id),
    ranking: order.map((seat) => state.seats[seat]!.id),
    points: Object.fromEntries(state.seats.map((seat, index) => [seat.id, worthOf(state, index)])),
  }
}

export const resort: CardGame<ResortState, ResortAction> = {
  id: 'resort',
  icon: '🏨',
  gambling: false,
  players: [2, 4],
  open: true,
  options: [
    { key: 'start', values: [12000, 8000, 16000] },
    { key: 'salary', values: [2000, 1000, 0] },
    { key: 'permit', values: ['die', 'always'] },
    { key: 'rounds', values: [30, 50, 0] },
  ],

  setup(seats, options, { rng }) {
    const checked = checkedOptions(this.options, options)
    return {
      seats, events: [], seq: 0, options: checked,
      cash: seats.map(() => Number(checked.start)), at: seats.map(() => 0), out: seats.map(() => false),
      owner: LOTS.map(() => -1), built: LOTS.map(() => 0), doors: ROAD.map(() => -1),
      current: rng.int(seats.length), dice: [1, 1], rollId: 0, step: 'roll', lots: [], asked: false, doorShop: false, round: 1, phase: 'play',
    }
  },

  act(state, seat, action, rng) {
    if (state.phase !== 'play') return 'cards.errors.over'
    if (seat !== state.current) return 'cards.errors.notYourTurn'
    switch (action?.type) {
      case 'roll': {
        if (state.step !== 'roll') return 'cards.errors.notAllowed'
        const dice: [number, number] = [1 + rng.int(6), 1 + rng.int(6)]
        state.dice = dice
        state.rollId++
        state.seq++
        const to = (state.at[seat]! + dice[0] + dice[1]) % ROAD.length
        if (to < state.at[seat]! && Number(state.options.salary)) {
          state.cash[seat]! += Number(state.options.salary)
          note(state, 'resort.events.wage', { who: seat, values: { amount: Number(state.options.salary) } })
        }
        state.at[seat] = to
        land(state, seat, rng)
        if (state.out[seat]) passTurn(state)
        return undefined
      }
      case 'buy': case 'decline': {
        if (state.step !== 'buy') return 'cards.errors.notAllowed'
        const lot = ROAD[state.at[seat]!]!.lot!
        if (action.type === 'buy') {
          if (state.cash[seat]! < LOTS[lot]!.land) return 'resort.errors.cash'
          state.cash[seat]! -= LOTS[lot]!.land
          state.owner[lot] = seat
          note(state, 'resort.events.bought', { who: seat, values: { lot } })
        }
        state.seq++
        state.step = 'done'
        return undefined
      }
      case 'build': {
        if (state.step !== 'build' || state.asked) return 'cards.errors.notAllowed'
        const lot = Number(action.lot)
        const stages = Math.floor(Number(action.stages))
        if (!state.lots.includes(lot) || state.owner[lot] !== seat || stages < 1 || state.built[lot]! + stages > LOTS[lot]!.stages.length) return 'cards.errors.notAllowed'
        const cost = stagesCost(state, lot, stages)
        if (state.cash[seat]! < cost) return 'resort.errors.cash'
        const face = state.options.permit === 'always' ? 'yes' : PERMIT_FACES[rng.int(6)]!
        state.permit = { face, id: (state.permit?.id ?? 0) + 1, lot, stages }
        state.asked = true
        state.seq++
        const price = face === 'half' ? cost / 2 : face === 'double' ? cost * 2 : cost
        if (face === 'no' || state.cash[seat]! < price) {
          note(state, 'resort.events.refused', { who: seat, values: { lot } })
        } else {
          state.cash[seat]! -= price
          state.built[lot]! += stages
          note(state, 'resort.events.built', { who: seat, values: { lot, stages, amount: price } })
        }
        if (!state.doorShop || !doorSquares(state, seat).length) state.step = 'done'
        return undefined
      }
      case 'door': {
        const square = Number(action.square)
        if (state.step === 'gate') {
          if (!doorSquares(state, seat).includes(square)) return 'cards.errors.notAllowed'
          state.doors[square] = seat
          note(state, 'resort.events.door', { who: seat, values: { lot: ROAD[square]!.lot! } })
          state.step = 'done'
          state.seq++
          return undefined
        }
        if (state.step !== 'build' || !state.doorShop) return 'cards.errors.notAllowed'
        if (!doorSquares(state, seat).includes(square)) return 'cards.errors.notAllowed'
        const lot = ROAD[square]!.lot!
        if (state.cash[seat]! < LOTS[lot]!.door) return 'resort.errors.cash'
        state.cash[seat]! -= LOTS[lot]!.door
        state.doors[square] = seat
        state.seq++
        note(state, 'resort.events.door', { who: seat, values: { lot } })
        return undefined
      }
      case 'end': {
        if (state.step === 'roll' || state.step === 'buy') return 'cards.errors.notAllowed'
        passTurn(state)
        state.seq++
        return undefined
      }
      default:
        return 'cards.errors.notAllowed'
    }
  },

  view: (state) => ({ ...state, worth: state.seats.map((_, seat) => worthOf(state, seat)) }),
  waiting: (state) => (state.phase === 'play' ? [state.current] : []),
  bot: (state, seat, difficulty, rng) => resortBot(state, seat, difficulty, rng),
  ended: (state) => (state.phase === 'over' ? endOf(state) : undefined),
  finish(state) {
    state.phase = 'over'
    return endOf(state)
  },
  minThinkingMs: (state) => (state.step === 'roll' ? 900 : 800),
}

/** A bot's move: buy what it can keep a reserve for, build as much as it can, set doors where it may. */
export function resortBot(state: ResortState, seat: number, difficulty: Difficulty, rng: Rng): ResortAction | undefined {
  if (state.phase !== 'play' || state.current !== seat) return undefined
  const cash = state.cash[seat]!
  // Bold bots play better: the hard ones keep the least back.
  const reserve = difficulty === 'easy' ? 2500 : difficulty === 'medium' ? 1500 : 800
  switch (state.step) {
    case 'roll': return { type: 'roll' }
    case 'buy': {
      const lot = ROAD[state.at[seat]!]!.lot!
      if (difficulty === 'easy' && rng.next() < 0.3) return { type: 'decline' }
      return { type: cash - LOTS[lot]!.land >= reserve ? 'buy' : 'decline' }
    }
    case 'gate': return { type: 'door', square: doorSquares(state, seat)[0]! }
    case 'build': {
      if (!state.asked) {
        // The best lot to build on, as many stages as leave the reserve (a double price must still be paid).
        const lots = [...state.lots].sort((a, b) => LOTS[b]!.rates.at(-1)! - LOTS[a]!.rates.at(-1)!)
        for (const lot of lots) {
          for (let stages = LOTS[lot]!.stages.length - state.built[lot]!; stages >= 1; stages--) {
            const cost = stagesCost(state, lot, stages)
            if (cash - cost >= reserve) return { type: 'build', lot, stages }
          }
        }
      }
      if (state.doorShop) {
        const squares = doorSquares(state, seat)
        const affordable = squares.filter((square) => cash - LOTS[ROAD[square]!.lot!]!.door >= reserve)
        // Doors of the dearest resort first.
        if (affordable.length) return { type: 'door', square: affordable.sort((a, b) => rateOf(state, ROAD[b]!.lot!) - rateOf(state, ROAD[a]!.lot!))[0]! }
      }
      return { type: 'end' }
    }
    default: return { type: 'end' }
  }
}
