import type { Level } from '../registry'
import * as engine from '../quest/engine'
import type { Controls, Game, Save, World } from '../quest/engine'
import { goal, STORY } from './story'
import { AREAS, ITEMS, FOES, placeOf, SOLID, START } from './world'

/**
 * Lantern Isle's rules are the shared adventure engine's (quest/engine.ts), given this island's
 * world, foes and story. This file ties them together for the game's page.
 */
export const RULES: World['rules'] = {
  easy: { hearts: 4, extra: d => Math.max(1, Math.ceil(d / 2)), drop: 0.5, respawnHearts: 'all' },
  medium: { hearts: 3, extra: d => d, drop: 0.35, respawnHearts: 6 },
  hard: { hearts: 3, extra: d => d + 1, drop: 0.22, respawnHearts: 6 },
}

export const WORLD: World = { id: 'lantern', areas: AREAS, items: ITEMS, foes: FOES, solid: SOLID, start: START, rules: RULES, story: STORY }

export const newGame = (level: Level, kept?: Save, seed = 1, options: { quiet?: boolean } = {}) => engine.newGame(WORLD, level, kept, seed, options)
export const step = (g: Game, input: Controls) => engine.step(g, input)
export const snapshot = engine.snapshot

/** The name of where the hero is: a part of the island, or the area below. */
export function placeName(g: Game): string {
  if (g.save.area !== 'over') return g.save.area
  return placeOf(Math.floor(g.save.x / engine.TILE), Math.floor(g.save.y / engine.TILE))
}

export { goal }
export const usable = engine.usable
export type { Controls, Game, Line, Save } from '../quest/engine'
