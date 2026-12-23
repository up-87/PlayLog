import type { CardGameId, Options } from '../engine/types'

/**
 * House rule variations as a shorthand: a few well-known ways to play some of the games, each the
 * game's defaults with only these rules set otherwise. Their names and a line on each are in the
 * texts under games.cards.presets.<game>.<key>.
 */
export type Preset = { key: string; options: Options }

export const PRESETS: Partial<Record<CardGameId, readonly Preset[]>> = {
  ludo: [
    // As in Germany: the cross of 40, three tries with the yard full, the start cleared, taking a must, no jumping in the home row.
    { key: 'german', options: {} },
    // As in Malta, after the British board: the Ludo board, a third six forfeits, two pieces block, the start squares safe, a take rolls again.
    { key: 'maltese', options: { board: 'ludo', threeSixes: true, clearStart: false, mustCapture: false, blocks: true, safe: 'starts', captureBonus: true } },
    // The British box's rules: blocks, safe stars, an extra roll for a take and for a piece home.
    { key: 'classic', options: { board: 'ludo', threeTries: false, threeSixes: true, clearStart: false, mustCapture: false, blocks: true, safe: 'stars', captureBonus: true, homeBonus: true } },
    // Quick: a piece already out, ones bring pieces out too.
    { key: 'quick', options: { enter: 'sixOne', startPiece: true, mustCapture: false } },
  ],
  estate: [
    { key: 'classic', options: {} },
    { key: 'official', options: { auction: true, supply: true } },
    { key: 'house', options: { jackpot: true, startDouble: true, firstLap: true } },
    { key: 'short', options: { start: 1000, rounds: 20 } },
    { key: 'speed', options: { dealt: 2, rounds: 20 } },
  ],
  resort: [
    { key: 'classic', options: {} },
    { key: 'builders', options: { permit: 'always', start: 16000 } },
    { key: 'long', options: { rounds: 0 } },
  ],
  colormatch: [
    // PlayLog's own rules, as they were tuned at this table: the game's defaults, nothing changed.
    { key: 'pieper', options: {} },
    // What many families play: draws stack, 0 and 7 move hands, the same card jumps in, draw until it fits.
    { key: 'kitchen', options: { zeroSwap: true, sevenRotate: true, jumpIn: true, mirrors: 0, stacking: 'all', drawUntilPlayable: true } },
    // Everything on: mirror cards, pairs, ten cards each.
    { key: 'chaos', options: { handSize: 10, zeroSwap: true, sevenRotate: true, jumpIn: true, doubles: true, mirrors: 8, stacking: 'all' } },
    // Five cards, a drawn card that fits must go: short games.
    { key: 'quick', options: { handSize: 5, mirrors: 2, forcePlay: true } },
  ],
  president: [
    { key: 'classic', options: { revolution: false, twosClear: true, equalSkip: false, swap: 2 } },
    { key: 'full', options: { revolution: true, twosClear: true, equalSkip: true, swap: 2 } },
    { key: 'gentle', options: { revolution: false, twosClear: false, equalSkip: false, swap: 1 } },
  ],
  palace: [
    { key: 'classic', options: { twoReset: true, sevenLower: true, tenBurn: true, fourBurn: true, tableSwap: true } },
    { key: 'simple', options: { twoReset: true, sevenLower: false, tenBurn: true, fourBurn: false, tableSwap: false } },
  ],
  hearts: [
    { key: 'classic', options: { target: 100, jackBonus: false, queenBreaks: true } },
    { key: 'omnibus', options: { target: 100, jackBonus: true, queenBreaks: true } },
    { key: 'short', options: { target: 50, jackBonus: false, queenBreaks: true } },
  ],
  liarsdice: [
    { key: 'classic', options: { wild: true, spotOn: true, dice: 5 } },
    { key: 'purist', options: { wild: false, spotOn: false, dice: 5 } },
    { key: 'short', options: { wild: true, spotOn: true, dice: 3 } },
  ],
  blackjack: [
    { key: 'friendly', options: { decks: 1, soft17: 'S17', payout: '3:2', doubleAfterSplit: true, surrender: true, cut: 75 } },
    { key: 'casino', options: { decks: 6, soft17: 'S17', payout: '3:2', doubleAfterSplit: true, surrender: false, cut: 75 } },
    { key: 'tough', options: { decks: 8, soft17: 'H17', payout: '6:5', doubleAfterSplit: false, surrender: false, cut: 50 } },
  ],
  holdem: [
    { key: 'cash', options: { limit: 'nolimit', blindTimer: 0 } },
    { key: 'tournament', options: { limit: 'nolimit', blindTimer: 10, turnTimer: 30 } },
    { key: 'friendly', options: { limit: 'fixed', blinds: '5/10', blindTimer: 0 } },
  ],
}
