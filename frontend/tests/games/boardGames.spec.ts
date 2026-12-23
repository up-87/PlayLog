import { describe, expect, it } from 'vitest'
import { CARD_GAMES } from '@/games/cards/games'
import { cryptoRng } from '@/games/cards/engine/card-engine'
import type { CardGameId, Options, Seat } from '@/games/cards/engine/types'
import { goalOf, legalMoves, squareOf, type LudoState } from '@/games/cards/games/ludo'
import { CLASSIC, dealBoard, walk } from '@/games/cards/games/ladders'
import { BRIDGE, hopTo, landing, PATH, SLIDE, SLIDE_TO, type BunnyState } from '@/games/cards/games/bunny'
import { canBuild, groupOf, SQUARES, streetRent, supplyLeft, type EstateState } from '@/games/cards/games/estate'
import { ROAD as RESORT_ROAD } from '@/games/cards/games/resort'
import { ROAD as LIFE_ROAD } from '@/games/cards/games/life'
import { PRESETS } from '@/games/cards/games/presets'

const seatsOf = (count: number): Seat[] => Array.from({ length: count }, (_, n) => ({ id: `s${n}`, name: `Bot ${n}`, bot: true }))

/** A whole game bot against bot. */
async function botGame(id: CardGameId, players: number, level: 'easy' | 'medium' | 'hard' = 'medium', options: Options = {}, limit = 20000) {
  const game = CARD_GAMES[id]
  const state = game.setup(seatsOf(players), options, { rng: cryptoRng, now: 0, botLevel: level })
  for (let step = 0; step < limit && !game.ended(state); step++) {
    const seat = game.waiting(state)[0]
    expect(seat, `${id} waits for nobody`).toBeDefined()
    const action = await game.bot(state, seat!, level, cryptoRng)
    expect(action, `${id}: no bot move at ${JSON.stringify(state).slice(0, 300)}`).toBeDefined()
    expect(game.act(state, seat!, action, cryptoRng, 0), `${id}: ${JSON.stringify(action)}`).toBeUndefined()
  }
  return game.ended(state)
}

describe('Ludo', () => {
  it('maps each colour onto the board a quarter further', () => {
    expect(squareOf('cross', 1, 0)).toBe(10)
    expect(squareOf('ludo', 3, 0)).toBe(39)
    expect(squareOf('ludo', 1, 50)).toBe(11)
    expect(squareOf('cross', 0, 40)).toBe(-1)
    expect(goalOf('ludo')).toBe(56)
  })
  it('makes a six bring a piece out and the start square be cleared (German)', () => {
    const state = CARD_GAMES.ludo.setup(seatsOf(2), {}, { rng: cryptoRng, now: 0 }) as LudoState
    expect(legalMoves(state, 0, 5)).toHaveLength(0)
    expect(legalMoves(state, 0, 6)).toEqual([{ piece: 0, from: -1, to: 0 }])
    state.pieces[0] = [0, 7, -1, -1]
    expect(legalMoves(state, 0, 3).map(move => move.piece)).toEqual([0])
    // Taking is a must: the piece that can take moves (seat 1 plays colour 2, its start is square 20).
    state.pieces[0] = [17, 12, 30, 31]
    state.pieces[1] = [-1, -1, -1, 0]
    expect(legalMoves(state, 0, 3).map(move => move.piece)).toEqual([0])
    expect(legalMoves(state, 0, 3)[0]!.captures).toEqual({ seat: 1, piece: 3 })
  })
  it('lets blocks bar the way on the Ludo board', () => {
    const state = CARD_GAMES.ludo.setup(seatsOf(2), { board: 'ludo', blocks: true, mustCapture: false, clearStart: false }, { rng: cryptoRng, now: 0 }) as LudoState
    // Seat 1 is colour 2: its place 0 is square 26; two pieces there.
    state.pieces[1] = [0, 0, -1, -1]
    state.pieces[0] = [24, -1, -1, -1]
    expect(legalMoves(state, 0, 1)).toHaveLength(1)
    expect(legalMoves(state, 0, 2)).toHaveLength(0)
    expect(legalMoves(state, 0, 4)).toHaveLength(0)
  })
  it.each(['german', 'maltese', 'classic', 'quick'])('plays the %s preset to the end', async (key) => {
    const options = PRESETS.ludo!.find(preset => preset.key === key)!.options
    for (const players of [2, 3, 4]) expect((await botGame('ludo', players, 'medium', options))?.winners).toHaveLength(1)
  })
  it('plays on for every place', async () => {
    const end = await botGame('ludo', 4, 'hard', { end: 'all' })
    expect(end?.ranking).toHaveLength(4)
  })
})

describe('Snakes and Ladders', () => {
  it('climbs, slides and bounces', () => {
    const state = { options: { finish: 'bounce' }, jumps: [...CLASSIC] }
    expect(walk(state, 0, 3)).toEqual({ walked: 3, to: 22 })
    expect(walk(state, 15, 2)).toEqual({ walked: 17, to: 4 })
    expect(walk(state, 97, 6).walked).toBe(97)
    expect(walk({ ...state, options: { finish: 'exact' } }, 97, 6).walked).toBe(97)
    expect(walk({ ...state, options: { finish: 'over' } }, 97, 6).walked).toBe(100)
  })
  it('deals boards whose squares are used once', () => {
    for (let n = 0; n < 50; n++) {
      const jumps = dealBoard(cryptoRng)
      const ends = jumps.flatMap(jump => [jump.from, jump.to])
      expect(new Set(ends).size).toBe(ends.length)
      expect(ends).not.toContain(100)
    }
  })
  it('plays to the end', async () => {
    expect((await botGame('ladders', 4))?.winners).toHaveLength(1)
    expect((await botGame('ladders', 1, 'easy', { board: 'dealt', finish: 'exact' }))?.winners).toHaveLength(1)
  })
})

describe('Bunny Hill', () => {
  it('does not count squares with a bunny', () => {
    expect(hopTo({ bunnies: [[2, 3], [-1, 5]] }, 1, 2)).toBe(6)
    expect(hopTo({ bunnies: [[-1]] }, -1, 1)).toBe(1)
    expect(hopTo({ bunnies: [[PATH - 1, PATH]] }, PATH - 1, 3)).toBe(PATH + 1)
  })
  it('slides a bunny whose hop ends on the slope down to the next free stone below its foot', () => {
    expect(landing({ bunnies: [[SLIDE - 2]] }, SLIDE - 2, 2)).toEqual({ to: SLIDE_TO, slid: SLIDE })
    expect(landing({ bunnies: [[SLIDE - 2, SLIDE_TO], [SLIDE_TO - 1]] }, SLIDE - 2, 2)).toEqual({ to: SLIDE_TO - 2, slid: SLIDE })
    expect(landing({ bunnies: [[SLIDE - 2]] }, SLIDE - 2, 3)).toEqual({ to: SLIDE + 1 })
  })
  it('stops bunnies before a raised bridge, and shuts the slope meanwhile', () => {
    expect(hopTo({ bunnies: [[BRIDGE - 2]] }, BRIDGE - 2, 3)).toBe(BRIDGE + 1)
    expect(hopTo({ bunnies: [[BRIDGE - 2]], switched: true }, BRIDGE - 2, 3)).toBe(BRIDGE)
    expect(hopTo({ bunnies: [[BRIDGE - 1], [BRIDGE]], switched: true }, BRIDGE - 1, 2)).toBe(BRIDGE - 1)
    expect(hopTo({ bunnies: [[BRIDGE + 1]], switched: true }, BRIDGE + 1, 2)).toBe(BRIDGE + 3)
    expect(landing({ bunnies: [[SLIDE - 2]], switched: true }, SLIDE - 2, 2)).toEqual({ to: SLIDE })
  })
  it('flips the bridge and the slope with every mole, and lets no stuck bunny be chosen', () => {
    const state = CARD_GAMES.bunny.setup(seatsOf(2), {}, { rng: cryptoRng, now: 0 }) as BunnyState
    state.current = 0
    state.deck = [2, 'mole']
    expect(CARD_GAMES.bunny.act(state, 0, { type: 'draw' }, cryptoRng, 0)).toBeUndefined()
    expect(state.switched).toBe(true)
    state.current = 0
    state.bunnies[0] = [BRIDGE, -2, -2, -2]
    state.open = []
    expect(CARD_GAMES.bunny.act(state, 0, { type: 'draw' }, cryptoRng, 0)).toBeUndefined()
    expect(state.choosing).toBe(false)
    expect(state.bunnies[0]![0]).toBe(BRIDGE)
  })
  it('lets fallen bunnies go for good, or back to the meadow with the setting', () => {
    for (const [fallen, place] of [[undefined, -2], ['back', -1]] as const) {
      const state = CARD_GAMES.bunny.setup(seatsOf(2), fallen ? { fallen } : {}, { rng: cryptoRng, now: 0 }) as BunnyState
      state.current = 0
      state.open = [3]
      state.bunnies[0] = [1, -1, -1, -1]
      state.deck = [2]
      expect(CARD_GAMES.bunny.act(state, 0, { type: 'draw' }, cryptoRng, 0)).toBeUndefined()
      expect(CARD_GAMES.bunny.act(state, 0, { type: 'hop', bunny: 0 }, cryptoRng, 0)).toBeUndefined()
      expect(state.bunnies[0]![0]).toBe(place)
    }
  })
  it('plays to the end', async () => {
    for (const players of [2, 4]) expect(await botGame('bunny', players, 'hard')).toBeDefined()
    expect(await botGame('bunny', 2, 'medium', { fallen: 'back' })).toBeDefined()
    expect(await botGame('bunny', 3, 'easy', { burrows: 2, deck: 'wild', bunnies: 2 })).toBeDefined()
  })
})

describe('Resort Row', () => {
  it('has three squares beside each lot', () => {
    expect(RESORT_ROAD).toHaveLength(32)
    for (let lot = 0; lot < 8; lot++) expect(RESORT_ROAD.filter(square => square.lot === lot)).toHaveLength(3)
  })
  it('plays to the end', async () => {
    for (const level of ['easy', 'medium', 'hard'] as const) expect((await botGame('resort', 3, level))?.winners).toHaveLength(1)
    expect((await botGame('resort', 2, 'hard', { rounds: 0 }, 60000))?.winners).toHaveLength(1)
  })
})

describe('Landlord', () => {
  it('has eight colours and rents that grow', () => {
    expect(SQUARES).toHaveLength(40)
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(group => groupOf(group).length)).toEqual([2, 3, 3, 3, 3, 3, 3, 2])
    for (let houses = 1; houses <= 5; houses++) expect(streetRent(200, houses)).toBeGreaterThan(streetRent(200, houses - 1))
  })
  it('plays to the end', async () => {
    for (const level of ['easy', 'medium', 'hard'] as const) expect((await botGame('estate', 4, level, { rounds: 40 }))?.winners).toHaveLength(1)
    expect((await botGame('estate', 2, 'hard', {}, 60000))?.winners).toHaveLength(1)
  })
  it('plays every preset to the end', async () => {
    for (const preset of PRESETS.estate!) expect((await botGame('estate', 4, 'medium', { rounds: 40, ...preset.options }))?.winners, preset.key).toHaveLength(1)
  })
  it('auctions a square nobody buys to the highest bidder', () => {
    const seats: Seat[] = [0, 1, 2].map(n => ({ id: `p${n}`, name: `P${n}`, bot: false }))
    const game = CARD_GAMES.estate
    const state = game.setup(seats, { auction: true }, { rng: cryptoRng, now: 0, botLevel: 'medium', botSpeed: 'fast' }) as EstateState
    Object.assign(state, { current: 0, step: 'buy' })
    state.at[0] = 1
    expect(game.act(state, 0, { type: 'decline' }, cryptoRng, 0)).toBeUndefined()
    expect(game.waiting(state)).toEqual([1])
    expect(game.act(state, 1, { type: 'bid', amount: 20 }, cryptoRng, 0)).toBeUndefined()
    expect(game.act(state, 2, { type: 'bid', amount: 20 }, cryptoRng, 0)).toBeDefined()
    expect(game.act(state, 2, { type: 'pass' }, cryptoRng, 0)).toBeUndefined()
    expect(game.act(state, 0, { type: 'bid', amount: 30 }, cryptoRng, 0)).toBeUndefined()
    expect(game.act(state, 1, { type: 'pass' }, cryptoRng, 0)).toBeUndefined()
    expect(state.auction).toBeUndefined()
    expect(state.owner[1]).toBe(0)
    expect(state.cash[0]).toBe(1470)
    expect(state.step).toBe('done')
  })
  it('keeps to the bank\'s houses, deals squares and waits a lap', () => {
    const seats: Seat[] = [0, 1].map(n => ({ id: `p${n}`, name: `P${n}`, bot: false }))
    const game = CARD_GAMES.estate
    const dealt = game.setup(seats, { dealt: 3 }, { rng: cryptoRng, now: 0, botLevel: 'medium', botSpeed: 'fast' }) as EstateState
    expect(dealt.owner.filter(owner => owner === 0)).toHaveLength(3)
    expect(dealt.cash[0]! + dealt.owner.reduce((sum, owner, square) => sum + (owner === 0 ? SQUARES[square]!.price! : 0), 0)).toBe(1500)
    const state = game.setup(seats, { supply: true }, { rng: cryptoRng, now: 0, botLevel: 'medium', botSpeed: 'fast' }) as EstateState
    for (const square of groupOf(7)) state.owner[square] = 0
    state.cash[0] = 99999
    // Four houses on each of the twenty other streets: far more than the bank's 32, none left.
    state.houses = state.houses.map((_, square) => (SQUARES[square]!.kind === 'street' && !groupOf(7).includes(square) ? 4 : 0))
    expect(supplyLeft(state)!.houses).toBeLessThanOrEqual(0)
    expect(canBuild(state, 0, groupOf(7)[0]!)).toBe(false)
    state.houses = state.houses.map(count => (count ? 1 : 0))
    expect(supplyLeft(state)!.houses).toBe(32 - 20)
    expect(canBuild(state, 0, groupOf(7)[0]!)).toBe(true)
    const lap = game.setup(seats, { firstLap: true }, { rng: cryptoRng, now: 0, botLevel: 'medium', botSpeed: 'fast' }) as EstateState
    expect(lap.laps).toEqual([0, 0])
  })
})

describe('Life’s Road', () => {
  it('joins every square to the end', () => {
    const end = LIFE_ROAD.findIndex(square => square.kind === 'retire')
    for (const [index, square] of LIFE_ROAD.entries()) if (index !== end) expect(square.next.length, `square ${index}`).toBeGreaterThan(0)
    const cells = new Set(LIFE_ROAD.map(square => `${square.row}:${square.col}`))
    expect(cells.size).toBe(LIFE_ROAD.length)
  })
  it('plays to the end', async () => {
    for (const players of [1, 3, 6]) expect((await botGame('life', players, 'medium'))?.ranking).toHaveLength(players)
  })
})

describe('several people on one phone', () => {
  it('acts and shows the seat whose turn it is, and keeps the bots playing theirs', async () => {
    const { TableHost } = await import('@/games/cards/table')
    const { Random } = await import('@/games/random')
    type Snap = import('@/games/cards/protocol').Snapshot
    let shown: Snap | undefined
    const table = new TableHost({
      host: { id: 'host', name: 'Hana', bot: false, connected: true },
      solo: true,
      settings: { game: 'ladders', botSpeed: 'fast' },
      publish: (_, snapshot) => { shown = snapshot },
      refuse: () => undefined,
      rng: new Random('hotseat'),
      endPause: 0,
    })
    table.setLocals(['Ben', 'Cleo'])
    table.setBots(1)
    expect(table.start()).toBeUndefined()
    const match = shown!.match!
    expect(match.seats.map(seat => seat.name)).toEqual(['Hana', 'Ben', 'Cleo', 'Ace Ada'])
    expect(match.locals).toEqual([0, 1, 2])
    expect(match.home).toBe(0)
    // Three turns in a row from the one device: each goes to the seat whose turn it is.
    const current = () => (shown!.match!.view as { current: number }).current
    const played = new Set<number>()
    while (current() !== 3) {
      expect(shown!.match!.you).toBe(current())
      expect(shown!.match!.turn).toBe(true)
      played.add(current())
      table.act('host', { type: 'roll' })
    }
    // A bot's turn: nobody here has it.
    expect(shown!.match!.turn).toBe(false)
    if (played.size) expect(shown!.match!.you).toBe(2)
    table.close()
  })

  it('leaves games with hidden cards to one player per phone', () => {
    expect(CARD_GAMES.ludo.open).toBe(true)
    expect(Object.values(CARD_GAMES).filter(game => game.open).map(game => game.id).sort()).toEqual(['bunny', 'estate', 'ladders', 'life', 'ludo', 'resort'])
  })
})
