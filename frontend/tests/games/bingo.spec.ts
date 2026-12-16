import { describe, expect, it } from 'vitest'
import { Random } from '@/games/random'
import { defaultOptions, type Seat } from '@/games/cards/engine/types'
import { bingo, checkSeat, prices, type BingoState, type BingoView } from '@/games/cards/games/bingo'
import { chanceWithin, columnOf, hallChance, likelyBy, mistakeFor, newCard, strip, ticketNumbers } from '@/games/cards/games/bingo-cards'

const person = (index: number): Seat => ({ id: `p${index}`, name: `P${index}`, bot: false })

function hall(options: Record<string, string | number | boolean> = {}, people = 1, seed = 'BINGO1') {
  const rng = new Random(seed, 'bingo')
  const state = bingo.setup(Array.from({ length: people }, (_, i) => person(i)), { ...defaultOptions(bingo.options), ...options }, { rng, now: 0, tokens: { stacks: Array<number>(people).fill(1000), start: 1000, rebuys: 'none' } })
  return { state, rng }
}

/** Runs the host's clock to its next step. */
function tick(state: BingoState, rng: Random) {
  const due = bingo.deadline!(state)!
  expect(due).toBeDefined()
  bingo.act(state, due.seat, due.action, rng, due.deadline)
  return due
}

/** Stamps every drawn number on [seat]'s cards in the middle of its field. */
function stampDrawn(state: BingoState, seat: number, rng: Random) {
  state.cards[seat]!.forEach((card, c) => card.tickets.forEach((ticket, t) => ticket.forEach((line, l) => line.forEach((n, col) => {
    if (n && state.drawn.includes(n) && !state.stamps[seat]![c]!.some(s => s.n === n && s.t === t)) {
      expect(bingo.act(state, seat, { type: 'stamp', card: c, t, x: (col + 0.5) / 9, y: (l + 0.5) / 3, ink: 0.6, color: 'red' }, rng, 0)).toBeUndefined()
    }
  }))))
}

describe('bingo cards', () => {
  it('deals strips with every number once, 15 a row, 5 a line, sorted columns', () => {
    for (const seed of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
      const tickets = strip(new Random(seed, 'strip'))
      expect(tickets).toHaveLength(6)
      expect(tickets.flatMap(ticketNumbers).sort((a, b) => a - b)).toEqual(Array.from({ length: 90 }, (_, i) => i + 1))
      for (const ticket of tickets) {
        expect(ticketNumbers(ticket)).toHaveLength(15)
        for (const line of ticket) expect(line.filter(n => n > 0)).toHaveLength(5)
        for (let col = 0; col < 9; col++) {
          const column = ticket.map(line => line[col]!).filter(n => n > 0)
          expect(column.length).toBeGreaterThanOrEqual(1)
          expect(column).toEqual([...column].sort((a, b) => a - b))
          for (const n of column) expect(columnOf(n)).toBe(col)
        }
      }
    }
  })

  it('gives a small card three rows without a number twice', () => {
    const card = newCard(1, 'small', new Random('S', 'small'))
    const numbers = card.tickets.flatMap(ticketNumbers)
    expect(card.tickets).toHaveLength(3)
    expect(new Set(numbers).size).toBe(45)
  })

  it('knows the odds', () => {
    expect(chanceWithin(1, 10, 10)).toBe(1)
    expect(chanceWithin(1, 10, 5)).toBeCloseTo(0.5)
    expect(chanceWithin(2, 10, 1)).toBe(0)
    expect(likelyBy(0, 30, 0.5)).toBe(30)
    expect(likelyBy(15, 0, 0.5)).toBeGreaterThan(80)
    expect(hallChance(1, 44)).toBeLessThan(0.0001)
    expect(hallChance(500, 60)).toBeGreaterThan(hallChance(500, 44))
  })

  it('mistakes numbers as people do', () => {
    const rng = new Random('M', 'x')
    const seen = new Set(Array.from({ length: 200 }, () => mistakeFor(69, rng)))
    expect([...seen].sort()).toEqual([66, 68, 89])
    expect(mistakeFor(17, rng)).toBeDefined()
    expect(mistakeFor(2, rng)).toBeUndefined()
  })
})

describe('bingo', () => {
  it('sells packages: the deal costs one token more than two big cards, six cards at most', () => {
    const { state, rng } = hall({ price: 20 })
    expect(prices(state.options)).toEqual({ small: 10, big: 20, deal: 41 })
    expect(bingo.act(state, 0, { type: 'buy', pack: 'deal' }, rng, 0)).toBeUndefined()
    expect(bingo.act(state, 0, { type: 'buy', pack: 'deal' }, rng, 0)).toBeUndefined()
    expect(bingo.act(state, 0, { type: 'buy', pack: 'small' }, rng, 0)).toBe('bingo.errors.tooMany')
    expect(state.bank.stacks[0]).toBe(1000 - 82)
    expect(bingo.act(state, 0, { type: 'undo' }, rng, 0)).toBeUndefined()
    expect(state.cards[0]).toHaveLength(3)
    expect(state.bank.stacks[0]).toBe(1000 - 41)
  })

  it('waits for a player alone until they are ready, then draws', () => {
    const { state, rng } = hall()
    expect(bingo.deadline!(state)).toBeUndefined()
    bingo.act(state, 0, { type: 'buy', pack: 'big' }, rng, 0)
    bingo.act(state, 0, { type: 'ready' }, rng, 0)
    tick(state, rng)
    expect(state.phase).toBe('draw')
    tick(state, rng)
    expect(state.drawn).toHaveLength(1)
  })

  it('pays a right bingo, with the hall having no chance to be quicker', () => {
    const { state, rng } = hall({ crowd: 0, jackpot: 0 })
    bingo.act(state, 0, { type: 'buy', pack: 'big' }, rng, 0)
    bingo.act(state, 0, { type: 'ready' }, rng, 0)
    tick(state, rng)
    // A big card is a whole strip: some row is full long before the drum is empty.
    while (state.phase === 'draw' && !checkSeat(state, 0).valid) {
      tick(state, rng)
      stampDrawn(state, 0, rng)
    }
    expect(bingo.act(state, 0, { type: 'bingo' }, rng, 0)).toBeUndefined()
    expect(state.phase).toBe('check')
    tick(state, rng)
    expect(state.phase).toBe('won')
    expect(state.bank.stacks[0]).toBe(1000 - 20 + state.paid)
    tick(state, rng)
    const end = bingo.ended(state)!
    expect(end.winners).toEqual(['p0'])
  })

  it('warns a wrong call, and sends the third one home', () => {
    const { state, rng } = hall({ crowd: 0 })
    bingo.act(state, 0, { type: 'buy', pack: 'small' }, rng, 0)
    bingo.act(state, 0, { type: 'ready' }, rng, 0)
    tick(state, rng)
    tick(state, rng)
    for (let call = 1; call <= 3; call++) {
      bingo.act(state, 0, { type: 'bingo' }, rng, 0)
      tick(state, rng)
      expect(state.strikes[0]).toBe(call)
    }
    expect(state.banned[0]).toBe(true)
    expect(state.talk.map(line => line.key)).toEqual(expect.arrayContaining(['notFull', 'carryOn', 'warn', 'banned']))
    expect(bingo.act(state, 0, { type: 'bingo' }, rng, 0)).toBe('cards.errors.notAllowed')
  })

  it('repeats a number, slows down, grumbles, ignores, and at last shows the asker out', () => {
    const { state, rng } = hall({ crowd: 0 })
    bingo.act(state, 0, { type: 'buy', pack: 'big' }, rng, 0)
    bingo.act(state, 0, { type: 'ready' }, rng, 0)
    tick(state, rng)
    tick(state, rng)
    const keys = () => state.talk.filter(line => line.key !== 'askRepeat').map(line => line.key)
    bingo.act(state, 0, { type: 'repeat' }, rng, 0)
    expect(keys().at(-1)).toBe('repeat')
    expect(state.talk.at(-2)).toMatchObject({ key: 'askRepeat', who: 0 })
    bingo.act(state, 0, { type: 'repeat' }, rng, 0)
    expect(keys().at(-1)).toBe('slower')
    expect(state.slow).toBeGreaterThan(1)
    bingo.act(state, 0, { type: 'repeat' }, rng, 0)
    expect(keys().at(-1)).toBe('grumble')
    bingo.act(state, 0, { type: 'repeat' }, rng, 0)
    expect(keys().at(-1)).toBe('ignore')
    for (let i = 0; i < 3; i++) bingo.act(state, 0, { type: 'repeat' }, rng, 0)
    expect(state.banned[0]).toBe(true)
  })

  it('lets the hall win, sharing the calls before the next ball', () => {
    for (const seed of ['H1', 'H2', 'H3']) {
      const { state, rng } = hall({ crowd: 48 }, 1, seed)
      bingo.act(state, 0, { type: 'ready' }, rng, 0)
      for (let step = 0; step < 400 && state.phase !== 'over'; step++) tick(state, rng)
      expect(state.phase).toBe('over')
      expect(state.winners.length).toBeGreaterThan(0)
      expect(state.drawn.length).toBeLessThan(90)
      // Every winner's row was full.
      for (const winner of state.winners) {
        const bot = state.bots[winner.bot!]!
        expect(bot.tickets.some(ticket => ticket.every(n => state.drawn.includes(n)))).toBe(true)
      }
    }
  })

  it('shows a player only their own cards', () => {
    const { state, rng } = hall({}, 2)
    bingo.act(state, 0, { type: 'buy', pack: 'big' }, rng, 0)
    const other = bingo.view(state, 1) as BingoView
    expect(other.cards).toEqual([])
    expect(JSON.stringify(other)).not.toContain('"drum"')
    expect((bingo.view(state, 0) as BingoView).cards).toHaveLength(1)
  })

  it('places a stamp on the number under it, and one on an empty field on nothing', () => {
    const { state, rng } = hall({ crowd: 0 })
    bingo.act(state, 0, { type: 'buy', pack: 'big' }, rng, 0)
    bingo.act(state, 0, { type: 'ready' }, rng, 0)
    tick(state, rng)
    const ticket = state.cards[0]![0]!.tickets[0]!
    const col = ticket[0]!.findIndex(n => n > 0)
    const empty = ticket[0]!.findIndex(n => n === 0)
    bingo.act(state, 0, { type: 'stamp', card: 0, t: 0, x: (col + 0.4) / 9, y: 0.1, ink: 2, color: 'blue' }, rng, 0)
    bingo.act(state, 0, { type: 'stamp', card: 0, t: 0, x: (empty + 0.5) / 9, y: 0.1, ink: 0.5, color: 'pink' }, rng, 0)
    expect(state.stamps[0]![0]!.map(stamp => stamp.n)).toEqual([ticket[0]![col], 0])
    expect(state.stamps[0]![0]![0]!.ink).toBe(1)
    expect(bingo.act(state, 0, { type: 'stamp', card: 0, t: 0, x: 1.2, y: 0, ink: 1, color: 'red' }, rng, 0)).toBe('cards.errors.notAllowed')
  })
})

describe('the bingo calculator', () => {
  const row = (numbers: number[]) => {
    const ticket = [Array<number>(9).fill(0), Array<number>(9).fill(0), Array<number>(9).fill(0)]
    numbers.forEach((n, i) => { ticket[i % 3]![columnOf(n)] = n })
    return ticket
  }

  it('takes typed-in cards, no bots, and balls picked by hand, a second pick taking one back', () => {
    const { state, rng } = hall({ mode: 'calculator', crowd: 48 })
    expect(state.phase).toBe('setup')
    expect(state.bots).toHaveLength(0)
    expect(bingo.deadline!(state)).toBeUndefined()
    expect(bingo.act(state, 0, { type: 'start' }, rng, 0)).toBe('bingo.errors.noCards')
    const cards = [[row([5, 17, 23]), row([41, 52])], [row([90, 88])]]
    expect(bingo.act(state, 0, { type: 'cards', cards }, rng, 0)).toBeUndefined()
    expect(state.cards[0]).toHaveLength(2)
    expect(bingo.act(state, 0, { type: 'start' }, rng, 0)).toBeUndefined()
    bingo.act(state, 0, { type: 'pick', n: 17 }, rng, 0)
    bingo.act(state, 0, { type: 'pick', n: 41 }, rng, 0)
    bingo.act(state, 0, { type: 'pick', n: 17 }, rng, 0)
    expect(state.drawn).toEqual([41])
    expect(bingo.deadline!(state)).toBeUndefined()
    bingo.act(state, 0, { type: 'finish' }, rng, 0)
    const end = bingo.ended(state)!
    expect(end.winners).toEqual([])
    expect(end.losers).toEqual([])
  })

  it('leaves out the settings that mean nothing to it', () => {
    expect(bingo.irrelevant!({ mode: 'calculator' })).toEqual({ options: ['crowd', 'price', 'pace', 'jackpot'], tokens: true, bots: true })
    expect(bingo.irrelevant!({ mode: 'hall' })).toEqual({})
  })

  it('refuses a number in the wrong column', () => {
    const { state, rng } = hall({ mode: 'calculator' })
    const wrong = row([5])
    wrong[0]![1] = 7
    expect(bingo.act(state, 0, { type: 'cards', cards: [[wrong]] }, rng, 0)).toBe('bingo.errors.badCards')
  })
})
