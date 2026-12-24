import type { TuneName } from './audio'
import type { GameInfo, Level } from './registry'

/**
 * The tune each game plays while it is played; games without one (the board games of two, the card
 * table) play none. Kept apart from the registry, which the home page loads: only the play page reads it.
 */
const MUSIC: Record<string, TuneName> = {
  // Thinking.
  codebreaker: 'puzzle', sudoku: 'puzzle', words: 'puzzle', crossword: 'puzzle', bits: 'puzzle', rogue: 'puzzle', 'rogue-endless': 'puzzle',
  jam: 'puzzle', push: 'puzzle', mines: 'puzzle', pipes: 'puzzle', nonogram: 'puzzle', memory: 'puzzle', swap: 'puzzle',
  crates: 'puzzle', pairs: 'puzzle', klondike: 'puzzle', freecell: 'puzzle', spider: 'puzzle',
  // Quick hands.
  breaker: 'arcade', swarm: 'arcade', worm: 'arcade', blocks: 'arcade', crossing: 'arcade', pinball: 'arcade', siege: 'arcade',
  fowl: 'adventure', cat: 'arcade', captcha: 'tech', stonks: 'tech', spam: 'tech',
  runner: 'race', runner2: 'race', rush: 'race', laps: 'race', isle: 'arcade', reels: 'arcade', horizon: 'race', bumble: 'arcade', lance: 'tech', teacup: 'arcade', wing: 'race',
  // Journeys.
  leap: 'adventure', lantern: 'adventure', vale: 'adventure', wells: 'adventure', kernel: 'tech', city: 'tech', vegas: 'adventure', deep: 'spooky', vigil: 'spooky',
  // No hurry.
  golf: 'cozy', dollhouse: 'cozy', vault: 'cozy', haven: 'cozy', cove: 'cozy', ashen: 'spooky',
  // Long games.
  defense: 'strategy', takeover: 'strategy', manager: 'strategy', colony: 'strategy', front: 'strategy', borough: 'cozy', park: 'arcade', delve: 'spooky', hauler: 'tech', ark: 'tech', brawl: 'arcade', realms: 'strategy',
  underline: 'cozy', commute: 'cozy',
}

/** The tune [game] plays, if any. */
export const musicOf = (game: GameInfo): TuneName | undefined => MUSIC[game.id]

/**
 * Where [game]'s controls are told in games.json, if they are: `<id>.controls` (for every player)
 * or `<id>.keys` (the keyboard's, of a game with touch buttons on the screen); the runner tells
 * fewer on easy, which has no ducking.
 */
export function controlsKey(game: GameInfo, level: Level, has: (key: string) => boolean): { key: string; keyboardOnly: boolean } | undefined {
  const base = `games.${game.id}`
  if (level === 'easy' && has(`${base}.controlsEasy`)) return { key: `${base}.controlsEasy`, keyboardOnly: false }
  if (has(`${base}.controls`)) return { key: `${base}.controls`, keyboardOnly: false }
  if (has(`${base}.keys`)) return { key: `${base}.keys`, keyboardOnly: true }
  return undefined
}
