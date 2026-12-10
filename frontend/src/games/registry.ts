import type { Component, InjectionKey, Ref } from 'vue'

/** Given by the play page to its game: plays [seed] at once, e.g. a code the game made, without asking to leave. */
export const PLAY_CODE: InjectionKey<(seed: string) => void> = Symbol('playCode')

/** Given by the play page to its game: a button the result offers besides a new game, e.g. back to the editor. */
export type ResultAction = { label: string; run: () => void }
export const RESULT_ACTION: InjectionKey<(action: ResultAction | undefined) => void> = Symbol('resultAction')

/** Given by the play page to an editor: whether someone is signed in, and saving [code] as a stage under [title]; true if it was new. */
export const SAVE_STAGE: InjectionKey<{ signedIn: Ref<boolean>; save: (code: string, title: string) => Promise<boolean> }> = Symbol('saveStage')

/** Given by the play page to its game: hides the levels where they mean nothing, e.g. for two players on one device. */
export const SHOW_LEVELS: InjectionKey<(shown: boolean) => void> = Symbol('showLevels')

/** A game of games, e.g. the card table: it logs each game played in it under that game's id ([LoggedGame.game]) itself. */
export type LoggedGame = { game: string; level: Level; outcome: Exclude<Outcome, 'ABANDONED'>; score?: number; startedAt: Date; endedAt: Date }
export const LOG_GAME: InjectionKey<(game: LoggedGame) => boolean> = Symbol('logGame')

/** Given by the play page to a game of games: whether leaving now would end something on, e.g. a shared table. */
export const HUB_BUSY: InjectionKey<(busy: boolean) => void> = Symbol('hubBusy')

/** How hard a game is dealt; every game knows all three. */
export type Level = 'easy' | 'medium' | 'hard'
export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard']

/** How a game ended (with [GameResult.text] to show instead of the usual words, e.g. who of two players won): won, lost, DONE for a game played for its score alone (the runner), ABANDONED when left before its end. */
export type Outcome = 'WON' | 'LOST' | 'DONE' | 'ABANDONED'

/** What a game tells when it is over: how it ended, and its score where it keeps one (e.g. the runner's distance). */
export type GameResult = { outcome: Exclude<Outcome, 'ABANDONED'>; score?: number; text?: string }

/**
 * A game's component takes the seed and the level it is dealt with and emits `finished` once. It
 * draws everything random from `new Random(seed, level)`, so the same seed and level deal the same
 * game everywhere; it keeps nothing between games and never talks to the server. [language] is the
 * language a game with words is played in, one of its [GameInfo.languages], else the reader's.
 */
export type GameProps = { seed: string; level: Level; language: string }

export type GameInfo = {
  /** As it is kept and sent to MediaLog; never renamed. */
  id: string
  /** A sign for the menu. */
  icon: string
  /** Whether more of it is hidden in a seed than the level: then sharing the seed shares the game. */
  seeded: boolean
  /** The languages of a game with words, which the address names, as the seed deals another word in each. */
  languages?: readonly string[]
  /** Whether it has an editor, whose boards can be saved as stages for everyone. */
  editor?: boolean
  /** Whether it is played for points, more being better, with global high scores. */
  highScores?: boolean
  /** A game of games, which has no level, seed or new game of its own and logs the games played in it (see [LOG_GAME]). */
  hub?: boolean
  load: () => Promise<{ default: Component }>
}

/** The games, in the menu's order; their names and descriptions are in games.json under their id. */
export const GAMES: readonly GameInfo[] = [
  { id: 'codebreaker', icon: '🔐', seeded: true, load: () => import('./codebreaker/CodeBreaker.vue') },
  { id: 'sudoku', icon: '🔢', seeded: true, load: () => import('./sudoku/SudokuGame.vue') },
  { id: 'words', icon: '🔤', seeded: true, languages: ['en', 'de'], load: () => import('./words/WordGuess.vue') },
  { id: 'runner', icon: '🏃', seeded: true, highScores: true, load: () => import('./runner/RunnerGame.vue') },
  { id: 'runner2', icon: '🛣️', seeded: true, highScores: true, load: () => import('./runner/Runner2.vue') },
  { id: 'bits', icon: '💾', seeded: true, highScores: true, load: () => import('./bits/BitMerge.vue') },
  { id: 'jam', icon: '🚦', seeded: true, editor: true, load: () => import('./jam/PacketJam.vue') },
  { id: 'push', icon: '🕳️', seeded: true, editor: true, load: () => import('./push/PortPush.vue') },
  { id: 'breaker', icon: '🧱', seeded: true, editor: true, highScores: true, load: () => import('./breaker/ByteBreaker.vue') },
  { id: 'swarm', icon: '👾', seeded: true, editor: true, highScores: true, load: () => import('./swarm/BugSwarm.vue') },
  { id: 'four', icon: '🟡', seeded: false, load: () => import('./four/FourInARow.vue') },
  { id: 'fleet', icon: '🚢', seeded: false, load: () => import('./fleet/SeaBattle.vue') },
  { id: 'chess', icon: '♟️', seeded: false, load: () => import('./chess/ChessGame.vue') },
  { id: 'ttt', icon: '❌', seeded: false, load: () => import('./ttt/TicTacToe.vue') },
  { id: 'cards', icon: '🃏', seeded: false, hub: true, load: () => import('./cards/CardHub.vue') },
]

/** The games played at the card table, logged under their own ids and opened at the table. */
export const CARD_TABLE_GAMES: Record<string, string> = {
  blackjack: '🃏', holdem: '♠️', draw: '🎴', brag: '🎰', colormatch: '🌈', president: '👑', palace: '🏰', hearts: '♥️', bombdraw: '💣',
}

export function gameById(id: string): GameInfo | undefined {
  return GAMES.find(game => game.id === id)
}

export function isLevel(value: unknown): value is Level {
  return typeof value === 'string' && (LEVELS as readonly string[]).includes(value)
}
