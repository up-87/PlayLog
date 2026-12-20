import type { Level } from './registry'

/**
 * A game kept on this device to go on with later, one per game: the address it was dealt at, the
 * state its component gave, and the clock so far, so that the game logged at its end counts all of
 * its time.
 */
export type SavedGame = {
  seed: string
  level: Level
  language?: string
  state: unknown
  playedMs: number
  startedAt: string
  savedAt: string
}

const key = (game: string) => `playlog.save.${game}`

export function loadSave(game: string): SavedGame | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(key(game)) ?? 'null') as SavedGame | null
    return kept && typeof kept.seed === 'string' && kept.state !== undefined ? kept : undefined
  } catch {
    return undefined
  }
}

export function writeSave(game: string, saved: SavedGame) {
  try {
    localStorage.setItem(key(game), JSON.stringify(saved))
  } catch {
    // Full or not allowed: then the game is kept for this visit only.
  }
}

export function clearSave(game: string) {
  try {
    localStorage.removeItem(key(game))
  } catch {
    // Nothing kept to clear.
  }
}

/** Whether [saved] was dealt at this address. */
export const savedHere = (saved: SavedGame | undefined, seed: string | undefined, level: Level, language: string | undefined): saved is SavedGame =>
  !!saved && saved.seed === seed && saved.level === level && (saved.language ?? undefined) === (language ?? undefined)
