import { reactive } from 'vue'

/** A set of a game's rules the player kept under a name: its rules code (../engine/rulesCode). */
export type RuleSet = { name: string; code: string }

const STORAGE = 'playlog.cards.ruleSets.'
/** Each game's sets, read once and shared, so every panel shows a change at once. */
const sets = reactive<Record<string, RuleSet[]>>({})

function read(game: string): RuleSet[] {
  if (!(game in sets)) {
    let stored: unknown = []
    try { stored = JSON.parse(localStorage.getItem(STORAGE + game) ?? '[]') } catch { /* Then none. */ }
    sets[game] = Array.isArray(stored)
      ? stored.filter((each): each is RuleSet => typeof each?.name === 'string' && typeof each?.code === 'string').slice(0, 20)
      : []
  }
  return sets[game]!
}

function write(game: string, next: RuleSet[]) {
  sets[game] = next
  try { localStorage.setItem(STORAGE + game, JSON.stringify(next)) } catch { /* Kept for this visit only. */ }
}

/** The rule sets kept on this device for [game]: at most 20, the newest first; a name used again is replaced. */
export function useRuleSets(game: string) {
  return {
    get list() { return read(game) },
    save(name: string, code: string) {
      const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40)
      if (!clean) return
      write(game, [{ name: clean, code }, ...read(game).filter(each => each.name !== clean)].slice(0, 20))
    },
    remove(name: string) {
      write(game, read(game).filter(each => each.name !== name))
    },
  }
}
