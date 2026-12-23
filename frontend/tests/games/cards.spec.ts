import { CARD_GAMES } from '@/games/cards/games'
import { bestPokerHand, evaluateBrag, standardDeck, type Card } from '@/games/cards/engine/card-engine'
import { bankEnd, newBank, type BankState } from '@/games/cards/engine/token-manager'
import { newBetting, pots, type Betting } from '@/games/cards/engine/betting'
import { ScoreTracker } from '@/games/cards/engine/score-tracker'
import { TokenManager } from '@/games/cards/engine/token-manager'
import { CARD_GAME_IDS, defaultOptions, type CardGame, type Difficulty, type Seat } from '@/games/cards/engine/types'
import { colorMatch, type CmState } from '@/games/cards/games/color-match'
import type { BjState } from '@/games/cards/games/blackjack'
import { president, power, type PresidentState } from '@/games/cards/games/president'
import { palace, type PalaceState } from '@/games/cards/games/palace'
import { decodeSignal, encodeSignal, minifySdp, expandSdp } from '@/games/cards/network/sdp'
import { ALPHABET, Random } from '@/games/random'
import { decodeRules, encodeRules, groupedCode } from '@/games/cards/engine/rulesCode'
import { PRESETS } from '@/games/cards/games/presets'
import en from '@/i18n/en/games.json'
import de from '@/i18n/de/games.json'
import { END_PAUSE_MS, TableHost } from '@/games/cards/table'
import type { Snapshot } from '@/games/cards/protocol'
import { chess, ttt, type ChessState, type GridState } from '@/games/cards/games/duels'

const card = (text: string): Card => {
  const rank = { T: 10, J: 11, Q: 12, K: 13, A: 14 }[text[0]!] ?? Number(text[0])
  return { id: 0, rank, suit: text[1] as Card['suit'], faceUp: true }
}
const cards = (text: string) => text.split(' ').map(card)

const seats = (count: number): Seat[] => Array.from({ length: count }, (_, index) => ({ id: `p${index}`, name: `P${index}`, bot: true }))

/** Plays [game] to its end with bots alone, the clock jumping to each deadline; fails on any move the rules refuse. */
function playOut(game: CardGame, count: number, seed: string, level: Difficulty = 'medium', options = defaultOptions(game.options), limit = 20000) {
  const rng = new Random(seed, game.id)
  let now = 1_000_000
  const tokens = game.gambling ? { stacks: Array<number>(count).fill(100), start: 100, rebuys: 'none' as const } : undefined
  const state = game.setup(seats(count), options, { rng, tokens, now })
  for (let step = 0; step < limit; step++) {
    if (game.ended(state)) return { state, end: game.ended(state)!, steps: step }
    let moved = false
    for (const seat of game.waiting(state)) {
      const action = game.bot(state, seat, level, rng)
      if (action === undefined) continue
      const error = game.act(state, seat, action, rng, now)
      expect(error, `${game.id} step ${step}: seat ${seat} ${JSON.stringify(action)}`).toBeUndefined()
      moved = true
      break
    }
    now += 1000
    if (!moved) {
      const due = game.deadline?.(state)
      expect(due, `${game.id} is stuck at step ${step}`).toBeDefined()
      now = Math.max(now, due!.deadline)
      game.act(state, due!.seat, due!.action, rng, now)
    }
  }
  return { state, end: game.finish(state), steps: limit }
}

describe('the card engine', () => {
  it('ranks poker hands, the wheel and kickers included', () => {
    const value = (text: string) => bestPokerHand(cards(text))
    expect(value('AS KS QS JS TS 2C 3D').hand).toBe('straightFlush')
    expect(value('AS 2D 3C 4H 5S KD KC').hand).toBe('straight')
    expect(value('AS 2D 3C 4H 5S').score).toBeLessThan(value('2S 3D 4C 5H 6S').score)
    expect(value('KS KD 7C 7H 2S').score).toBeGreaterThan(value('KS KD 6C 6H AS').score)
    expect(value('9S 9D 9C 4H 4S').hand).toBe('fullHouse')
    expect(value('AH KH 2H 7H 9H 9C 9D').hand).toBe('flush')
    expect(value('AS AD 5C 4H 3S').score).toBeGreaterThan(value('AS AD 5C 4H 2S').score)
  })

  it('ranks brag hands: threes the best prial, A-2-3 the best run', () => {
    const value = (text: string) => evaluateBrag(cards(text))
    expect(value('3S 3D 3C').score).toBeGreaterThan(value('AS AD AC').score)
    expect(value('AS 2S 3S').hand).toBe('runningFlush')
    expect(value('AS 2D 3C').score).toBeGreaterThan(value('AS KD QC').score)
    expect(value('AS KD QC').score).toBeGreaterThan(value('KS QD JC').score)
    expect(value('2S 7S 9S').hand).toBe('flush')
    expect(value('4S 4D AC').score).toBeGreaterThan(value('4H 4C KC').score)
  })

  it('splits the pot into side pots at each all-in', () => {
    const betting: Betting = { ...newBetting(3, 'nolimit', 10, [false, false, false]), committed: [50, 200, 200] }
    expect(pots(betting)).toEqual([{ amount: 150, eligible: [0, 1, 2] }, { amount: 300, eligible: [1, 2] }])
    betting.folded[2] = true
    expect(pots(betting).reduce((sum, pot) => sum + pot.amount, 0)).toBe(450)
  })

  it('keeps carried-over bankrolls and tallies the session', () => {
    const tokens = new TokenManager()
    const table = seats(2)
    const settings = { start: 100, carryOver: true, rebuys: 'none' as const }
    const state: BankState = { seats: table, events: [], seq: 0, bank: newBank(table, tokens.stacksFor(table, settings)) }
    state.bank.stacks = [150, 50]
    const end = bankEnd(state)
    expect(end.winners).toEqual(['p0'])
    tokens.settle(end, settings)
    expect(tokens.stacksFor(table, settings).stacks).toEqual([150, 50])
    expect(tokens.stacksFor(table, { ...settings, carryOver: false }).stacks).toEqual([100, 100])
    const scores = new ScoreTracker()
    scores.record('blackjack', table, end)
    scores.record('hearts', table, { winners: ['p1'], losers: ['p0'], ranking: ['p1', 'p0'] })
    expect(scores.board.p0).toMatchObject({ wins: 1, losses: 1, played: 2 })
    expect(scores.board.p1!.byGame.hearts).toEqual({ wins: 1, losses: 0, played: 1 })
  })
})

describe('every card game', () => {
  // Chess at its full strength thinks for seconds a move: it is played apart, below.
  it.each(CARD_GAME_IDS.filter(id => id !== 'chess'))('%s plays to its end with bots alone, at every level', async id => {
    const game = CARD_GAMES[id]
    const [min, max] = game.players
    for (const [count, level] of [[min, 'easy'], [Math.min(max, 4), 'medium'], [max, 'hard']] as const) {
      for (const seed of ['K7F3Q2', 'ABCD']) {
        const { end } = playOut(game, Math.max(min, count), seed, level)
        expect(end.ranking).toHaveLength(Math.max(min, count))
        // A breath between games: a long one without would keep the worker from reporting to vitest in time.
        await new Promise(resolve => setTimeout(resolve))
      }
    }
  }, 120_000)

  it('never shows a player the others’ hidden cards', () => {
    const game = CARD_GAMES.holdem
    const state = game.setup(seats(3), defaultOptions(game.options), { rng: new Random('X', 'y'), now: 0 })
    const view = game.view(state, 1) as { holes: Card[][] }
    expect(view.holes[1]!.every(each => each.rank !== null)).toBe(true)
    expect(view.holes[0]!.every(each => each.rank === null && each.suit === null)).toBe(true)
    expect(JSON.stringify(view)).not.toContain('"deck"')
  })
})

describe('rules codes', () => {
  it('turns every game\'s rules into a code and back, a rule gained later keeping its default', () => {
    for (const id of CARD_GAME_IDS) {
      const specs = CARD_GAMES[id].options
      // A game without rules has no code to share.
      if (!specs.length) continue
      for (const spec of specs) expect(spec.values.length, `${id}.${spec.key}`).toBeLessThanOrEqual(ALPHABET.length)
      // The last value of each rule, unlike the defaults.
      const chosen = Object.fromEntries(specs.map(spec => [spec.key, spec.values[spec.values.length - 1]!]))
      const code = encodeRules(specs, chosen)
      expect(code).toHaveLength(specs.length)
      expect(decodeRules(specs, code)).toEqual(chosen)
      expect(decodeRules(specs, groupedCode(code).toLowerCase())).toEqual(chosen)
      expect(decodeRules(specs, encodeRules(specs, defaultOptions(specs)))).toEqual(defaultOptions(specs))
    }
    const specs = CARD_GAMES.colormatch.options
    const code = encodeRules(specs, { ...defaultOptions(specs), mirrors: 0 })
    // A code from before the last rule was added: that rule keeps its default.
    expect(decodeRules(specs, code.slice(0, -1))).toEqual({ ...defaultOptions(specs), mirrors: 0 })
    expect(decodeRules(specs, code + 'A')).toBeUndefined()
    expect(decodeRules(specs, 'ZZZZ')).toBeUndefined()
    expect(decodeRules(specs, '')).toBeUndefined()
  })

  it('offers house rule variations of real rules and values only, named in both languages, each different', () => {
    for (const [id, presets] of Object.entries(PRESETS)) {
      const specs = CARD_GAMES[id as keyof typeof CARD_GAMES].options
      const codes = new Set<string>()
      for (const preset of presets!) {
        for (const [key, value] of Object.entries(preset.options)) {
          const spec = specs.find(each => each.key === key)
          expect(spec, `${id}.${preset.key}.${key}`).toBeDefined()
          expect(spec!.values, `${id}.${preset.key}.${key}`).toContain(value)
        }
        for (const texts of [en, de]) {
          const named = (texts as unknown as { cards: { presets: Record<string, Record<string, { name: string; text: string }>> } }).cards.presets[id]?.[preset.key]
          expect(named?.name && named.text, `${id}.${preset.key}`).toBeTruthy()
        }
        codes.add(encodeRules(specs, { ...defaultOptions(specs), ...preset.options }))
      }
      expect(codes.size, id).toBe(presets!.length)
    }
  })
})

describe('Black Jack', () => {
  it('deals from a shoe of the chosen decks to the cut card, plays that hand out and shuffles before the next', () => {
    const game = CARD_GAMES.blackjack
    const rng = new Random('SHOE', 'bj')
    const tokens = { stacks: [100_000, 100_000, 100_000], start: 100_000, rebuys: 'none' as const }
    const state = game.setup(seats(3), { ...defaultOptions(game.options), decks: 2, cut: 75, rounds: 0, minBet: 5 }, { rng, tokens, now: 0 }) as BjState
    expect(state.shoe).toHaveLength(104)
    expect(state.cutAt).toBe(26)
    expect(game.view(state, 0)).toMatchObject({ shoe: 104, decks: 2, cutAt: 26, cutOut: false })
    let shuffles = 0
    for (let step = 0; step < 4000 && shuffles < 3; step++) {
      if (state.phase === 'settled') {
        const wasOut = state.cutOut
        const left = state.shoe.length
        game.act(state, -1, { type: 'next' }, rng, 0)
        for (const seat of [0, 1, 2]) game.act(state, seat, { type: 'bet', amount: 5 }, rng, 0)
        if (wasOut) {
          // A fresh shoe of 104, less the cards of the new hand.
          expect(state.cutOut, `step ${step}`).toBe(false)
          expect(state.shoe.length).toBeGreaterThan(104 - 30)
          expect(state.events.some(event => event.key === 'cards.events.shuffled')).toBe(true)
          shuffles++
        } else {
          // No shuffle before the cut card: the shoe only shrinks.
          expect(state.shoe.length, `step ${step}`).toBeLessThan(left)
        }
        continue
      }
      const [seat] = game.waiting(state)
      const action = game.bot(state, seat!, 'hard', rng)
      expect(game.act(state, seat!, action!, rng, 0)).toBeUndefined()
      // The cut card comes out when the 79th card is dealt, in the middle of a hand that goes on.
      if (state.shoe.length <= 26 && state.phase === 'play') expect(state.cutOut).toBe(true)
    }
    expect(shuffles).toBe(3)
  })
})

describe('Color Match', () => {
  const fresh = (options: Record<string, string | number | boolean> = {}) => {
    const state = colorMatch.setup(seats(3), { ...defaultOptions(colorMatch.options), ...options }, { rng: new Random('C', 'm'), now: 0 }) as CmState
    state.current = 0
    state.drawn = null
    return state
  }
  const give = (state: CmState, seat: number, ...hand: [CmState['hands'][0][0]['color'], CmState['hands'][0][0]['symbol']][]) => {
    state.hands[seat] = hand.map(([color, symbol], index) => ({ id: 1000 + seat * 20 + index, color, symbol, faceUp: false }))
  }
  const rng = new Random('r', 'r')

  it('leaves people time to jump in: the bots wait by the pace, calm on auto when jumping in is on', () => {
    const wait = (options: Record<string, string | boolean>) => colorMatch.minThinkingMs!(colorMatch.setup(seats(3), { ...defaultOptions(colorMatch.options), ...options }, { rng: new Random('C', 'p'), now: 0 }) as CmState) ?? 0
    expect(wait({ pace: 'auto' })).toBe(0)
    expect(wait({ pace: 'auto', jumpIn: true })).toBeGreaterThanOrEqual(2000)
    expect(wait({ jumpIn: true, pace: 'quick' })).toBe(0)
    expect(wait({ pace: 'slow' })).toBeGreaterThan(wait({ pace: 'calm' }))
  })

  it('waits like a person by default: varied, sometimes quick to throw in, slower after a switch of colour by the same number', () => {
    const state = fresh({ jumpIn: true })
    const pace = new Random('h', 'p')
    const times = (seat: number) => Array.from({ length: 200 }, () => colorMatch.minThinkingMs!(state, seat, pace)!)
    state.discard = [{ id: 900, color: 'red', symbol: '4', faceUp: true }, { id: 901, color: 'red', symbol: '5', faceUp: true }]
    const turn = times(0)
    expect(Math.min(...turn)).toBeGreaterThanOrEqual(1300)
    expect(new Set(turn).size).toBeGreaterThan(50)
    expect(Math.min(...times(1))).toBeLessThan(900)
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
    state.discard.push({ id: 902, color: 'blue', symbol: '5', faceUp: true })
    expect(mean(times(0))).toBeGreaterThan(mean(turn) + 800)
  })

  it('stacks a +2 on a +2 only of the same colour under that rule', () => {
    const state = fresh({ stacking: 'twosColor' })
    state.discard = [{ id: 900, color: 'red', symbol: 'draw2', faceUp: true }]
    state.color = 'red'
    state.pending = 2
    state.pendingType = 'draw2'
    give(state, 0, ['blue', 'draw2'], ['red', 'draw2'], ['green', '1'])
    expect(colorMatch.act(state, 0, { type: 'play', card: 1000 }, rng, 0)).toBe('cards.errors.cannotPlay')
    expect(colorMatch.act(state, 0, { type: 'play', card: 1001 }, rng, 0)).toBeUndefined()
    expect(state.pending).toBe(4)
  })

  it('stacks a +4 on a +4 under every rule that stacks, and shows the cards stacked until they are drawn', () => {
    for (const stacking of ['twos', 'twosColor', 'all']) {
      const state = fresh({ stacking })
      state.discard = [{ id: 900, color: 'wild', symbol: 'wild4', faceUp: true }]
      state.color = 'red'
      state.pending = 4
      state.pendingType = 'wild4'
      state.stacked = [state.discard[0]!]
      give(state, 0, ['wild', 'wild4'], ['red', '1'])
      expect(colorMatch.act(state, 0, { type: 'play', card: 1000, color: 'blue' }, rng, 0), stacking).toBeUndefined()
      expect(state.pending).toBe(8)
      expect((colorMatch.view(state, 1) as { stacked: { id: number }[] }).stacked.map(card => card.id)).toEqual([900, 1000])
      colorMatch.act(state, 1, { type: 'draw' }, rng, 0)
      expect((colorMatch.view(state, 1) as { stacked: unknown[] }).stacked).toEqual([])
    }
    const off = fresh({ stacking: 'off' })
    off.discard = [{ id: 900, color: 'wild', symbol: 'wild4', faceUp: true }]
    off.pending = 4
    off.pendingType = 'wild4'
    give(off, 0, ['wild', 'wild4'])
    expect(colorMatch.act(off, 0, { type: 'play', card: 1000, color: 'blue' }, rng, 0)).toBe('cards.errors.cannotPlay')
  })

  it('lets who drew a penalty play on: after a +4 by default, after a +2 too, or never, by the rule', () => {
    const drawn = (playAfterDraw: string, hit: 'draw2' | 'wild4', stacking = 'twosColor') => {
      const state = fresh({ playAfterDraw, stacking })
      state.discard = [{ id: 900, color: 'red', symbol: '5', faceUp: true }]
      state.color = 'red'
      give(state, 0, hit === 'wild4' ? ['wild', 'wild4'] : ['red', 'draw2'], ['red', '1'])
      give(state, 1, ['green', '1'], ['green', '2'])
      colorMatch.act(state, 0, { type: 'play', card: 1000, color: 'green' }, rng, 0)
      if (stacking !== 'off') {
        expect(state.current).toBe(1)
        colorMatch.act(state, 1, { type: 'draw' }, rng, 0)
      }
      expect(state.hands[1]!.length).toBe(hit === 'wild4' ? 6 : 4)
      return state.current
    }
    expect(drawn('four', 'wild4')).toBe(1)
    expect(drawn('four', 'draw2')).toBe(2)
    expect(drawn('both', 'draw2')).toBe(1)
    expect(drawn('none', 'wild4')).toBe(2)
    // Without stacking the cards are drawn at once: who drew them plays next, or is skipped.
    expect(drawn('four', 'wild4', 'off')).toBe(1)
    expect(drawn('none', 'wild4', 'off')).toBe(2)
  })

  it('hands the win to the chosen player when a 0 is played as the last card', () => {
    const state = fresh({ zeroSwap: true })
    state.discard = [{ id: 900, color: 'red', symbol: '5', faceUp: true }]
    state.color = 'red'
    give(state, 0, ['red', '0'])
    state.called[0] = true
    expect(colorMatch.act(state, 0, { type: 'play', card: 1000, target: 2 }, rng, 0)).toBeUndefined()
    expect(state.winner).toBe(2)
    expect(colorMatch.ended(state)!.winners).toEqual(['p2'])
  })

  it('makes whoever is left with one card after a swap call it, or be caught', () => {
    const state = fresh({ zeroSwap: true })
    state.discard = [{ id: 900, color: 'red', symbol: '5', faceUp: true }]
    state.color = 'red'
    give(state, 0, ['red', '0'], ['blue', '3'])
    give(state, 1, ['green', '1'], ['green', '2'], ['yellow', '4'])
    state.called[0] = true
    expect(colorMatch.act(state, 0, { type: 'play', card: 1000, target: 1 }, rng, 0)).toBeUndefined()
    // Seat 1 holds the single card now, uncalled: the swapper's turn ending does not end the catching.
    expect(state.hands[1]).toHaveLength(1)
    expect(state.called[1]).toBe(false)
    expect(state.catchable).toBe(1)
    expect(state.current).toBe(1)
    // It calls in time: nobody can catch it.
    expect(colorMatch.act(state, 1, { type: 'callLast' }, rng, 0)).toBeUndefined()
    expect(state.catchable).toBeNull()
    expect(colorMatch.act(state, 2, { type: 'catch', target: 1 }, rng, 0)).toBe('cards.errors.nobodyToCatch')

    // With that rule off, a single card got in a swap counts as called; and the rule shows only with swaps on.
    const off = fresh({ zeroSwap: true, callAfterSwap: false })
    off.discard = [{ id: 900, color: 'red', symbol: '5', faceUp: true }]
    off.color = 'red'
    give(off, 0, ['red', '0'], ['blue', '3'])
    give(off, 1, ['green', '1'], ['green', '2'])
    off.called[0] = true
    expect(colorMatch.act(off, 0, { type: 'play', card: 1000, target: 1 }, rng, 0)).toBeUndefined()
    expect(off.called[1]).toBe(true)
    expect(off.catchable).toBeNull()
    expect(colorMatch.irrelevant!({ zeroSwap: false, sevenRotate: false }).options).toEqual(['callAfterSwap'])
    expect(colorMatch.irrelevant!({ zeroSwap: true }).options).toBeUndefined()
  })

  it('refuses a +2 on a +4 but allows a +4 at any time', () => {
    const state = fresh({ noTwoOnFour: true, stacking: 'all' })
    state.discard = [{ id: 900, color: 'wild', symbol: 'wild4', faceUp: true }]
    state.color = 'blue'
    give(state, 0, ['blue', 'draw2'], ['blue', '3'], ['wild', 'wild4'])
    expect(colorMatch.act(state, 0, { type: 'play', card: 1000 }, rng, 0)).toBe('cards.errors.cannotPlay')
    state.discard = [{ id: 901, color: 'blue', symbol: '7', faceUp: true }]
    expect(colorMatch.act(state, 0, { type: 'play', card: 1002, color: 'green' }, rng, 0)).toBeUndefined()
    expect(state.pending).toBe(4)
  })

  it('lets an opponent catch a player who forgot to call the last card, until the next player finishes a turn', () => {
    const state = fresh()
    state.discard = [{ id: 900, color: 'red', symbol: '5', faceUp: true }]
    state.color = 'red'
    give(state, 0, ['red', '3'], ['green', '1'])
    give(state, 1, ['red', '4'], ['blue', '2'], ['blue', '9'])
    colorMatch.act(state, 0, { type: 'play', card: 1000 }, rng, 0)
    expect(state.catchable).toBe(0)
    expect(colorMatch.act(state, 2, { type: 'catch', target: 0 }, rng, 0)).toBeUndefined()
    expect(state.hands[0]).toHaveLength(3)
    // Called in time, there is nobody to catch.
    give(state, 0, ['red', '3'], ['green', '1'])
    state.current = 0
    state.called[0] = false
    colorMatch.act(state, 0, { type: 'callLast' }, rng, 0)
    colorMatch.act(state, 0, { type: 'play', card: 1000 }, rng, 0)
    expect(state.catchable).toBeNull()
  })

  it('lets a player with the very same card jump in out of turn', () => {
    const state = fresh({ jumpIn: true })
    state.discard = [{ id: 900, color: 'green', symbol: '8', faceUp: true }]
    state.color = 'green'
    give(state, 2, ['green', '8'], ['red', '1'], ['red', '2'])
    expect(colorMatch.act(state, 2, { type: 'play', card: 1040 }, rng, 0)).toBeUndefined()
    expect(state.current).toBe(0)
  })

  it('takes a +4 thrown in on a +4: quick, before the cards are drawn, the next player owes both; slow, a fresh +4', () => {
    const quick = fresh({ jumpIn: true, stacking: 'all' })
    give(quick, 0, ['wild', 'wild4'], ['red', '1'])
    give(quick, 2, ['wild', 'wild4'], ['blue', '2'], ['blue', '3'])
    expect(colorMatch.act(quick, 0, { type: 'play', card: 1000, color: 'red' }, rng, 0)).toBeUndefined()
    expect([quick.current, quick.pending]).toEqual([1, 4])
    // Seat 2 throws in the very same card while seat 1 still owes: seat 1 is let off, seat 0 owes eight.
    expect(colorMatch.act(quick, 2, { type: 'play', card: 1040, color: 'blue' }, rng, 0)).toBeUndefined()
    expect([quick.current, quick.pending]).toEqual([0, 8])

    const slow = fresh({ jumpIn: true, stacking: 'all' })
    give(slow, 0, ['wild', 'wild4'], ['red', '1'])
    give(slow, 2, ['wild', 'wild4'], ['blue', '2'], ['blue', '3'])
    colorMatch.act(slow, 0, { type: 'play', card: 1000, color: 'red' }, rng, 0)
    const before = slow.hands[1]!.length
    // Seat 1 draws all it owes; a +4 after that is a fresh one.
    colorMatch.act(slow, 1, { type: 'draw' }, rng, 0)
    expect(slow.hands[1]).toHaveLength(before + 4)
    expect(colorMatch.act(slow, 2, { type: 'play', card: 1040, color: 'blue' }, rng, 0)).toBeUndefined()
    expect([slow.current, slow.pending]).toEqual([0, 4])
  })

  it('lets a hard bot wait with its +4 until the cards owed are drawn, to hit two players, unless the one after it is about to win', () => {
    const state = fresh({ jumpIn: true, stacking: 'all' })
    state.seats.push({ ...state.seats[2]!, id: 'p3' })
    state.hands.push([])
    state.called.push(false)
    give(state, 0, ['wild', 'wild4'], ['red', '1'], ['red', '9'], ['green', '9'])
    give(state, 2, ['wild', 'wild4'], ['blue', '2'], ['blue', '3'], ['blue', '4'])
    give(state, 3, ['red', '5'], ['red', '6'], ['red', '7'], ['red', '8'])
    colorMatch.act(state, 0, { type: 'play', card: 1000, color: 'red' }, rng, 0)
    const bot = new Random('b', 't')
    // Seat 1 owes four: the hard bot at seat 2 waits.
    expect(colorMatch.bot(state, 2, 'hard', bot)).toBeUndefined()
    colorMatch.act(state, 1, { type: 'draw' }, rng, 0)
    // Drawn: now its +4 hits seat 3.
    expect(colorMatch.bot(state, 2, 'hard', bot)).toEqual(expect.objectContaining({ type: 'play', card: 1040 }))
    // Seat 3 about to win: it throws in at once, while seat 1 still owes.
    const close = fresh({ jumpIn: true, stacking: 'all' })
    Object.assign(close, { seats: state.seats, called: [false, false, false, false] })
    close.hands = [[], [], [], []]
    give(close, 0, ['wild', 'wild4'], ['red', '1'], ['red', '9'], ['green', '9'])
    give(close, 1, ['red', '2'], ['red', '3'], ['red', '4'])
    give(close, 2, ['wild', 'wild4'], ['blue', '2'], ['blue', '3'], ['blue', '4'])
    give(close, 3, ['red', '5'], ['red', '6'])
    colorMatch.act(close, 0, { type: 'play', card: 1000, color: 'red' }, rng, 0)
    expect(colorMatch.bot(close, 2, 'hard', bot)).toEqual(expect.objectContaining({ type: 'play', card: 1040 }))
  })

  it('lets a bot that owes cards wait before drawing, for a throw-in', () => {
    const state = fresh({ jumpIn: true, stacking: 'all' })
    const pace = new Random('o', 'w')
    const least = (owed: number) => {
      state.pending = owed
      return Math.min(...Array.from({ length: 100 }, () => colorMatch.minThinkingMs!(state, 0, pace)!))
    }
    expect(least(4)).toBeGreaterThanOrEqual(least(0) + 600)
  })

  it('goes on after a jump-in as if it had been the jumper’s turn', () => {
    const state = fresh({ jumpIn: true })
    state.discard = [{ id: 900, color: 'green', symbol: 'skip', faceUp: true }]
    state.color = 'green'
    give(state, 1, ['green', 'skip'], ['red', '1'], ['red', '2'])
    expect(colorMatch.act(state, 1, { type: 'play', card: 1020 }, rng, 0)).toBeUndefined()
    // Seat 1 jumped in with a skip while 0 was to move: seat 2 is skipped, seat 0 moves next.
    expect(state.current).toBe(0)
  })

  it('throws two of the very same card at once, only where allowed, each acting', () => {
    const off = fresh()
    off.discard = [{ id: 900, color: 'red', symbol: '5', faceUp: true }]
    off.color = 'red'
    give(off, 0, ['red', 'draw2'], ['red', 'draw2'], ['blue', '1'])
    expect(colorMatch.act(off, 0, { type: 'play', card: 1000, twin: 1001 }, rng, 0)).toBe('cards.errors.cannotPlay')

    const state = fresh({ doubles: true, stacking: 'off' })
    state.discard = [{ id: 900, color: 'red', symbol: '5', faceUp: true }]
    state.color = 'red'
    give(state, 0, ['red', 'draw2'], ['red', 'draw2'], ['blue', '1'])
    const before = state.hands[1]!.length
    expect(colorMatch.act(state, 0, { type: 'play', card: 1000, twin: 1002 }, rng, 0)).toBe('cards.errors.cannotPlay')
    expect(colorMatch.act(state, 0, { type: 'play', card: 1000, twin: 1001 }, rng, 0)).toBeUndefined()
    expect(state.hands[0]).toHaveLength(1)
    expect(state.hands[1]).toHaveLength(before + 4)
    expect(state.current).toBe(2)

    give(state, 2, ['red', 'skip'], ['red', 'skip'], ['green', '4'])
    state.current = 2
    state.discard = [{ id: 901, color: 'red', symbol: '5', faceUp: true }]
    colorMatch.act(state, 2, { type: 'play', card: 1040, twin: 1041 }, rng, 0)
    // As one skip thrown after the other: only the next player, seat 0, is skipped.
    expect(state.current).toBe(1)
  })

  it('lets a mirror card copy the top card, jump in at any time, and turn back into a mirror when shuffled', () => {
    const state = fresh({ jumpIn: true, mirrors: 2, stacking: 'off' })
    expect(state.pile.length + state.hands.flat().length + state.discard.length).toBe(110)
    state.discard = [{ id: 900, color: 'blue', symbol: 'draw2', faceUp: true }]
    state.color = 'blue'
    give(state, 2, ['wild', 'mirror'], ['red', '1'], ['red', '2'])
    const before = state.hands[0]!.length
    expect(colorMatch.act(state, 2, { type: 'play', card: 1040 }, rng, 0)).toBeUndefined()
    expect(state.discard.at(-1)!.as).toEqual({ color: 'blue', symbol: 'draw2' })
    expect(state.hands[0]).toHaveLength(before + 2)
    expect(state.current).toBe(1)
    // On a wild, the mirror asks for a colour like the wild did.
    state.discard.push({ id: 901, color: 'wild', symbol: 'wild', faceUp: true })
    give(state, 1, ['wild', 'mirror'], ['red', '1'])
    expect(colorMatch.act(state, 1, { type: 'play', card: 1020 }, rng, 0)).toBe('cards.errors.chooseColor')
    expect(colorMatch.act(state, 1, { type: 'play', card: 1020, color: 'green' }, rng, 0)).toBeUndefined()
    expect(state.color).toBe('green')
    state.pile = []
    state.hands[0] = []
    state.hands[0]!.push({ id: 1, color: 'red', symbol: '9', faceUp: false })
    state.current = 0
    colorMatch.act(state, 0, { type: 'draw' }, rng, 0)
    expect(state.pile.concat(state.hands[0]!).filter(card => card.symbol === 'mirror').every(card => card.as === undefined)).toBe(true)
  })

  it('plays out whole games with pairs and mirrors by bots', () => {
    const { end } = playOut(colorMatch, 4, 'CM2', 'hard', { ...defaultOptions(colorMatch.options), jumpIn: true, doubles: true, mirrors: 4, stacking: 'all' }, 4000)
    expect(end.winners).toHaveLength(1)
  })
})

describe('President', () => {
  /** A game of four after its first round, with the places given: the swap is open. */
  function swapping(places = [0, 1, 2, 3]) {
    const rng = new Random('PRES', 'swap')
    const state = president.setup(seats(4), defaultOptions(president.options), { rng, now: 0 }) as PresidentState
    state.lastPlaces = places
    state.phase = 'roundOver'
    president.act(state, 0, { type: 'next' }, rng, 0)
    return { state, rng }
  }

  it('swaps nothing until every giver has confirmed, the Scum giving its best and the President what it chooses', () => {
    const { state, rng } = swapping()
    expect(state.phase).toBe('swap')
    expect(president.waiting(state).sort()).toEqual([0, 1, 2, 3])
    const scum = state.trades.find(trade => trade.giver === 3)!
    const best = [...state.hands[3]!].sort((a, b) => power(state, b.rank!) - power(state, a.rank!)).slice(0, 2)
    expect(scum).toMatchObject({ taker: 0, count: 2, forced: true })
    expect(scum.cards.map(id => state.hands[3]!.find(card => card.id === id)!.rank).sort()).toEqual(best.map(card => card.rank).sort())
    // The Scum may not keep a better card back.
    const worst = [...state.hands[3]!].sort((a, b) => power(state, a.rank!) - power(state, b.rank!)).slice(0, 2)
    if (power(state, worst[1]!.rank!) < power(state, best[1]!.rank!)) expect(president.act(state, 3, { type: 'give', cards: worst.map(card => card.id) }, rng, 0)).toBeDefined()
    // The President gives back its two highest, by choice.
    const chosen = [...state.hands[0]!].sort((a, b) => power(state, b.rank!) - power(state, a.rank!)).slice(0, 2).map(card => card.id)
    expect(president.act(state, 0, { type: 'give', cards: chosen }, rng, 0)).toBeUndefined()
    expect(state.hands[0]!.map(card => card.id)).toEqual(expect.arrayContaining(chosen))
    for (const seat of [3, 1, 2]) president.act(state, seat, president.bot(state, seat, 'medium', rng) as never, rng, 0)
    expect(state.phase).toBe('play')
    expect(state.hands[3]!.map(card => card.id)).toEqual(expect.arrayContaining(chosen))
    expect(state.received[3]!.sort()).toEqual([...chosen].sort())
    const view = president.view(state, 0) as { swapped: { gave: { id: number }[]; got: unknown[] } }
    expect(view.swapped.gave.map(card => card.id).sort()).toEqual([...chosen].sort())
    expect(view.swapped.got).toHaveLength(2)
  })

  it('keeps a cleared pile in sight until the next play, and its bots wait a while before leading anew', () => {
    const rng = new Random('PRES', 'two')
    const state = president.setup(seats(3), defaultOptions(president.options), { rng, now: 0 }) as PresidentState
    const seat = state.current
    state.hands[seat] = [...state.hands[seat]!, { id: 900, rank: 2, suit: 'H', faceUp: false }]
    president.act(state, seat, { type: 'play', cards: [900] }, rng, 0)
    expect(state.pile).toEqual([])
    expect(state.cleared).toMatchObject({ by: seat, why: 'two' })
    expect(state.cleared!.plays.at(-1)!.cards[0]!.rank).toBe(2)
    expect(president.minThinkingMs!(state)).toBeGreaterThan(1500)
    const lead = state.hands[seat]![0]!
    president.act(state, seat, { type: 'play', cards: [lead.id] }, rng, 0)
    expect(state.cleared).toBeNull()
    expect(president.minThinkingMs!(state)).toBeUndefined()
  })
})

describe('Palace', () => {
  it('keeps a burned pile in sight until the next play', () => {
    const rng = new Random('PAL', 'burn')
    const options = { ...defaultOptions(palace.options), tableSwap: false }
    const state = palace.setup(seats(2), options, { rng, now: 0 }) as PalaceState
    const seat = state.current
    state.hands[seat] = [...state.hands[seat]!, { id: 900, rank: 10, suit: 'H', faceUp: false }]
    palace.act(state, seat, { type: 'play', cards: [900] }, rng, 0)
    expect(state.pile).toEqual([])
    expect(state.burnt!.by).toBe(seat)
    expect(palace.minThinkingMs!(state)).toBeGreaterThan(1500)
  })
})

describe('signalling codes', () => {
  const offer = [
    'v=0', 'o=- 4611731400430051336 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=extmap-allow-mixed', 'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    'a=candidate:1467250027 1 udp 2122260223 192.168.1.23 51234 typ host generation 0 network-id 1',
    'a=candidate:842163049 1 udp 1686052607 203.0.113.9 51234 typ srflx raddr 192.168.1.23 rport 51234 generation 0',
    'a=candidate:1 1 udp 2122194687 fe80::1 51235 typ host',
    'a=ice-ufrag:Kx9a', 'a=ice-pwd:x3tQ2bGv1Lw0pRzv8u7hYcJd', 'a=ice-options:trickle',
    'a=fingerprint:sha-256 12:AB:34:CD:56:EF:78:90:12:AB:34:CD:56:EF:78:90:12:AB:34:CD:56:EF:78:90:12:AB:34:CD:56:EF:78:90',
    'a=setup:actpass', 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', '',
  ].join('\r\n')

  it('keeps only what a data channel needs, and reads it back', () => {
    const small = minifySdp(offer)
    expect(small.candidates).toEqual([['192.168.1.23', 51234, 'host'], ['203.0.113.9', 51234, 'srflx']])
    const code = encodeSignal({ kind: 'offer', invite: 'ab12', ...small })
    expect(code.length).toBeLessThan(300)
    const back = decodeSignal(code)!
    expect(back.kind).toBe('offer')
    expect(back.invite).toBe('ab12')
    const sdp = expandSdp(back, 'offer')
    expect(sdp).toContain('a=ice-ufrag:Kx9a')
    expect(sdp).toContain('a=fingerprint:sha-256 12:AB:34:CD')
    expect(sdp).toContain('192.168.1.23 51234 typ host')
    expect(sdp).not.toContain('fe80')
  })

  it('takes a code inside a whole invite link too, and refuses what is none', () => {
    const code = encodeSignal({ kind: 'answer', invite: 'zz', ...minifySdp(offer) })
    expect(decodeSignal(`https://example.test/play/cards#answer=${code}`)?.kind).toBe('answer')
    expect(decodeSignal('hello')).toBeUndefined()
    expect(standardDeck().length).toBe(52)
  })
})

describe('the games of two at the table', () => {
  it('plays chess by its rules, the computer on both sides, and ends a game cut short as a draw', () => {
    const { state, end } = playOut(chess, 2, 'K7F3Q2', 'easy', {}, 24)
    const chessState = state as ChessState
    expect(chessState.seen).toBeDefined()
    expect(chessState.position.board.filter(Boolean).length).toBeLessThanOrEqual(32)
    if (!chessState.over) expect(end).toEqual({ winners: [], losers: [], ranking: ['p0', 'p1'] })
  })

  it('refuses a move out of turn or onto a taken cell, and scores three in a row', () => {
    const state = ttt.setup(seats(2), {}, { rng: new Random('x'), now: 0 }) as GridState
    const first = state.first
    const second = 1 - first
    expect(ttt.act(state, second, { move: 0 }, new Random('x'), 0)).toBe('cards.errors.notYourTurn')
    for (const [seat, move] of [[first, 0], [second, 3], [first, 1], [second, 4]] as const) expect(ttt.act(state, seat, { move }, new Random('x'), 0)).toBeUndefined()
    expect(ttt.act(state, first, { move: 3 }, new Random('x'), 0)).toBe('cards.errors.notAllowed')
    ttt.act(state, first, { move: 2 }, new Random('x'), 0)
    expect(ttt.ended(state)).toEqual({ winners: [`p${first}`], losers: [`p${second}`], ranking: [`p${first}`, `p${second}`] })
  })
})

describe('the table', () => {
  const make = () => {
    const sent = new Map<string, Snapshot>()
    const table = new TableHost({
      host: { id: 'host', name: 'Hana', bot: false, connected: true },
      solo: false,
      publish: (member, snapshot) => sent.set(member, snapshot),
      refuse: () => undefined,
      rng: new Random('table'),
    })
    return { table, sent }
  }

  it('seats bots in the seats a game needs, and only as many as it takes', () => {
    const { table } = make()
    table.join('ann', 'Ann')
    table.configure({ game: 'hearts' })
    expect(table.canStart()).toBeUndefined()
    table.start()
    expect(table.match!.seats.map(seat => seat.bot)).toEqual([false, false, true, true])
    table.endMatch()
    table.configure({ game: 'ttt' })
    table.start()
    expect(table.match!.seats.map(seat => seat.id)).toEqual(['host', 'ann'])
    table.endMatch()
    table.join('bea', 'Bea')
    table.configure({ game: 'chess' })
    expect(table.canStart()).toBe('cards.errors.tooMany')
  })

  it('pauses the game when a phone is lost, until the host lets a bot play or the phone is back', () => {
    vi.useFakeTimers()
    try {
      const { table, sent } = make()
      table.join('ann', 'Ann')
      table.configure({ game: 'ttt' })
      table.start()
      table.lost('ann')
      expect(sent.get('host')!.match!.paused).toEqual([{ id: 'ann', name: 'Ann' }])
      const state = table.match!.state as GridState
      const refused: string[] = []
      ;(table as unknown as { refuse: (member: string, key: string) => void }).refuse = (_, key) => refused.push(key)
      table.act('host', { move: 4 })
      expect(refused).toEqual(['cards.errors.paused'])
      // Back on its own: the game goes on, Ann in her seat.
      table.join('ann', 'Ann')
      expect(sent.get('host')!.match!.paused).toEqual([])
      // Lost again, the host lets a bot play for her: it moves in her turn.
      table.lost('ann')
      table.botFor('ann')
      expect(sent.get('host')!.match!.paused).toEqual([])
      expect(sent.get('host')!.match!.autopilot).toEqual([table.match!.seats.findIndex(seat => seat.id === 'ann')])
      const annSeat = table.match!.seats.findIndex(seat => seat.id === 'ann')
      if (state.turn !== annSeat) table.act('host', { move: 4 })
      const filled = state.board.filter(Boolean).length
      vi.advanceTimersByTime(3000)
      expect(state.board.filter(Boolean).length).toBe(filled + 1)
    } finally {
      vi.useRealTimers()
    }
  })
  it('keeps an ended game on the table a moment, nobody moving, before it is scored', () => {
    vi.useFakeTimers()
    try {
      const { table, sent } = make()
      table.join('ann', 'Ann')
      table.configure({ game: 'ttt' })
      table.start()
      const state = table.match!.state as GridState
      const ids = table.match!.seats.map(seat => seat.id)
      // The first to move takes the top row.
      const first = ids[state.turn]!
      for (const move of [0, 3, 1, 4, 2]) table.act(ids[state.turn]!, { move })
      expect(sent.get('host')!.match).not.toBeNull()
      expect(table.last).toBeNull()
      table.act(ids[state.turn]!, { move: 5 })
      expect(state.board[5]).toBeFalsy()
      vi.advanceTimersByTime(END_PAUSE_MS - 100)
      expect(table.match).not.toBeNull()
      vi.advanceTimersByTime(200)
      expect(table.match).toBeNull()
      expect(sent.get('host')!.last!.end.winners).toEqual([first])
    } finally {
      vi.useRealTimers()
    }
  })
  it('lets no bot play while the solo player has the settings open, and goes on when they close', () => {
    vi.useFakeTimers()
    try {
      const { table } = make()
      table.configure({ game: 'ttt' })
      table.start()
      const state = table.match!.state as GridState
      const host = table.match!.seats.findIndex(seat => seat.id === 'host')
      if (state.turn === host) table.act('host', { move: 4 })
      const filled = state.board.filter(Boolean).length
      table.hold(true)
      vi.advanceTimersByTime(10000)
      expect(state.board.filter(Boolean).length).toBe(filled)
      table.hold(false)
      vi.advanceTimersByTime(10000)
      expect(state.board.filter(Boolean).length).toBe(filled + 1)
    } finally {
      vi.useRealTimers()
    }
  })
})
