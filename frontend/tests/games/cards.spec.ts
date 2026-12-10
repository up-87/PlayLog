import { CARD_GAMES } from '@/games/cards/games'
import { bestPokerHand, evaluateBrag, standardDeck, type Card } from '@/games/cards/engine/card-engine'
import { bankEnd, newBank, type BankState } from '@/games/cards/engine/token-manager'
import { newBetting, pots, type Betting } from '@/games/cards/engine/betting'
import { ScoreTracker } from '@/games/cards/engine/score-tracker'
import { TokenManager } from '@/games/cards/engine/token-manager'
import { CARD_GAME_IDS, defaultOptions, type CardGame, type Difficulty, type Seat } from '@/games/cards/engine/types'
import { colorMatch, type CmState } from '@/games/cards/games/color-match'
import { decodeSignal, encodeSignal, minifySdp, expandSdp } from '@/games/cards/network/sdp'
import { Random } from '@/games/random'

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
  it.each(CARD_GAME_IDS)('%s plays to its end with bots alone, at every level', id => {
    const game = CARD_GAMES[id]
    const [min, max] = game.players
    for (const [count, level] of [[min, 'easy'], [Math.min(max, 4), 'medium'], [max, 'hard']] as const) {
      for (const seed of ['K7F3Q2', 'ABCD']) {
        const { end } = playOut(game, Math.max(min, count), seed, level)
        expect(end.ranking).toHaveLength(Math.max(min, count))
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
