import { describe, expect, it } from 'vitest'
import { CARD_GAMES } from '@/games/cards/games'
import { cryptoRng, type Card } from '@/games/cards/engine/card-engine'
import type { CardGameId, Seat } from '@/games/cards/engine/types'
import { atLeast, countFace, raises, type LiarsState } from '@/games/cards/games/liars-dice'
import { scoreFor, totalOf } from '@/games/cards/games/five-dice'
import { boxesOf, lineCount, sidesOf } from '@/games/cards/games/dots'
import { baseValue, BIDS, legalPlays, matadors, trickWinner, validDeclaration } from '@/games/cards/games/skat'
import * as doko from '@/games/cards/games/doppelkopf'
import { guessMatches, normalize, SKETCH_WORDS } from '@/games/cards/games/sketch-words'

const seatsOf = (count: number): Seat[] => Array.from({ length: count }, (_, n) => ({ id: `s${n}`, name: `Bot ${n}`, bot: true }))

/** A whole game bot against bot, the host's clock run forward whenever nobody is to move. */
async function botGame(id: CardGameId, players: number, level: 'easy' | 'medium' | 'hard' = 'medium', limit = 4000) {
  const game = CARD_GAMES[id]
  let now = 1_000_000
  const state = game.setup(seatsOf(players), {}, { rng: cryptoRng, now, botLevel: level })
  for (let step = 0; step < limit && !game.ended(state); step++) {
    let acted = false
    for (const seat of game.waiting(state)) {
      const action = await game.bot(state, seat, level, cryptoRng)
      if (action === undefined) continue
      expect(game.act(state, seat, action, cryptoRng, now), `${id}: ${JSON.stringify(action)}`).toBeUndefined()
      acted = true
      break
    }
    if (acted) continue
    const due = game.deadline?.(state)
    expect(due, `${id} waits for nobody and has no clock`).toBeDefined()
    now = Math.max(now, due!.deadline)
    game.act(state, due!.seat, due!.action, cryptoRng, now)
  }
  return game.ended(state)
}

const card = (suit: Card['suit'], rank: number, id = Math.floor(Math.random() * 1e6)): Card => ({ id, suit, rank, faceUp: true })

describe('Liar’s Dice', () => {
  it('counts ones as wild and orders bids', () => {
    const state = { dice: [[1, 2, 3], [2, 2, 6]], options: { wild: true } } as unknown as LiarsState
    expect(countFace(state, 2)).toBe(4)
    expect(raises({ quantity: 3, face: 4 }, { seat: 0, quantity: 3, face: 3 }, true)).toBe(true)
    expect(raises({ quantity: 2, face: 6 }, { seat: 0, quantity: 3, face: 3 }, true)).toBe(false)
    expect(raises({ quantity: 4, face: 1 }, undefined, true)).toBe(false)
    expect(atLeast(0, 5, 1 / 3)).toBe(1)
    expect(atLeast(1, 1, 1 / 3)).toBeCloseTo(1 / 3)
  })
  it.each([2, 4, 6])('plays to the end with %i players', async (players) => {
    expect((await botGame('liarsdice', players))?.winners).toHaveLength(1)
  })
})

describe('Five Dice', () => {
  it('scores the boxes', () => {
    expect(scoreFor('house', [2, 2, 3, 3, 3])).toBe(25)
    expect(scoreFor('small', [1, 2, 3, 4, 6])).toBe(30)
    expect(scoreFor('large', [2, 3, 4, 5, 6])).toBe(40)
    expect(scoreFor('five', [4, 4, 4, 4, 4])).toBe(50)
    expect(scoreFor('three', [4, 4, 4, 1, 2])).toBe(15)
    expect(scoreFor('fours', [4, 4, 4, 1, 2])).toBe(12)
    expect(scoreFor('four', [4, 4, 4, 1, 2])).toBe(0)
    expect(totalOf({ ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 }).bonus).toBe(35)
  })
  it('plays thirteen rounds', async () => {
    expect(await botGame('fivedice', 3)).toBeDefined()
    expect(await botGame('fivedice', 1, 'hard')).toBeDefined()
  })
})

describe('Dots & Boxes', () => {
  it('numbers the lines and finds each box’s sides', () => {
    expect(lineCount(3, 3)).toBe(24)
    for (let box = 0; box < 9; box++) for (const line of sidesOf(3, 3, box)) expect(boxesOf(3, 3, line)).toContain(box)
  })
  it('plays to the end', async () => {
    const end = await botGame('dots', 3, 'hard')
    expect(Object.values(end!.points!).reduce((sum, points) => sum + points, 0)).toBe(16)
  })
})

describe('Skat', () => {
  it('knows the bids, matadors and game values', () => {
    expect(BIDS.slice(0, 6)).toEqual([18, 20, 22, 23, 24, 27])
    const cards = [card('C', 11), card('S', 11), card('D', 11), card('H', 14), card('H', 10)]
    expect(matadors(cards, 'H')).toBe(2)
    expect(matadors([card('H', 11)], 'grand')).toBe(-2)
    expect(baseValue(cards, { game: 'H', hand: false })).toBe(30)
    expect(baseValue(cards, { game: 'grand', hand: true })).toBe(96)
    expect(validDeclaration({ game: 'C', hand: false, schneider: true })).toBe(false)
    expect(validDeclaration({ game: 'null', hand: false, ouvert: true })).toBe(true)
  })
  it('makes jacks trumps and wants the suit led followed', () => {
    const trick = [{ seat: 0, card: card('S', 14) }, { seat: 1, card: card('D', 11) }, { seat: 2, card: card('S', 10) }]
    expect(trickWinner(trick, 'H')).toBe(1)
    expect(trickWinner(trick, 'null')).toBe(0)
    const hand = [card('S', 11), card('S', 7), card('H', 8)]
    expect(legalPlays(hand, [{ card: card('S', 14) }], 'H').map((each) => each.rank)).toEqual([7])
    expect(legalPlays(hand, [{ card: card('H', 14) }], 'H').map((each) => each.rank).sort()).toEqual([11, 8].sort())
  })
  it('plays every deal to the end', async () => {
    const end = await botGame('skat', 3, 'medium', 6000)
    expect(end?.ranking).toHaveLength(3)
  })
})

describe('Doppelkopf', () => {
  it('ranks the trumps, and the first of two equal cards wins', () => {
    expect(doko.dokoDeck()).toHaveLength(48)
    expect(doko.trumpPower(card('H', 10))).toBeGreaterThan(doko.trumpPower(card('C', 12))!)
    expect(doko.isTrump(card('H', 14))).toBe(false)
    expect(doko.trickWinner([{ seat: 0, card: card('C', 12, 1) }, { seat: 1, card: card('C', 12, 2) }, { seat: 2, card: card('D', 14) }, { seat: 3, card: card('C', 14) }])).toBe(0)
    expect(doko.trickWinner([{ seat: 0, card: card('S', 10) }, { seat: 1, card: card('S', 14) }, { seat: 2, card: card('S', 9) }, { seat: 3, card: card('H', 14) }])).toBe(1)
  })
  it('plays every deal to the end, the points adding up to nothing', async () => {
    const end = await botGame('doppelkopf', 4, 'medium', 6000)
    expect(Object.values(end!.points!).reduce((sum, points) => sum + points, 0)).toBe(0)
  })
})

describe('Draw & Guess', () => {
  it('takes a guess in either language, umlauts or not', () => {
    const cheese = SKETCH_WORDS.findIndex((word) => word.en === 'cheese')
    expect(guessMatches(cheese, 'Käse')).toBe(true)
    expect(guessMatches(cheese, 'kaese')).toBe(true)
    expect(guessMatches(cheese, ' CHEESE ')).toBe(true)
    expect(guessMatches(cheese, 'cake')).toBe(false)
    expect(normalize('Ice cream!')).toBe('icecream')
  })
  it('runs every turn on the clock, bots choosing and guessing', async () => {
    expect(await botGame('sketch', 4)).toBeDefined()
  })
})
