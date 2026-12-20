import { reactive } from 'vue'

const STORAGE = 'playlog.cards.stack.'
/** The games whose pile can show the last plays stacked; the switch sits in the game's settings. */
export const PILE_GAMES: readonly string[] = ['colormatch', 'president', 'palace']
/** Shared by the board and the settings, so a switch there shows at once. */
const chosen = reactive<Record<string, boolean>>({})

function read(game: string) {
  if (!(game in chosen)) {
    let stored: string | null = null
    try { stored = localStorage.getItem(STORAGE + game) } catch { /* Then stacked. */ }
    chosen[game] = stored !== 'off'
  }
  return chosen[game]!
}

/** Whether [game]'s pile shows the last plays stacked on each other (the default) or only the top one; kept on the device. */
export function usePileStack(game: string) {
  return {
    get stacked() { return read(game) },
    set(value: boolean) {
      chosen[game] = value
      try { localStorage.setItem(STORAGE + game, value ? 'on' : 'off') } catch { /* Kept for this visit only. */ }
    },
  }
}

const RING_STORAGE = 'playlog.cards.colorRing'
const ring = reactive<{ on?: boolean }>({})

/** Whether Color Match rings every top card in the colour in play, not only a wild one; off unless chosen, kept on the device. */
export function useColorRing() {
  return {
    get on() {
      if (ring.on === undefined) {
        try { ring.on = localStorage.getItem(RING_STORAGE) === 'on' } catch { ring.on = false }
      }
      return ring.on
    },
    set(value: boolean) {
      ring.on = value
      try { localStorage.setItem(RING_STORAGE, value ? 'on' : 'off') } catch { /* Kept for this visit only. */ }
    },
  }
}

const HINT_STORAGE = 'playlog.cards.colorHints'
const hint = reactive<{ on?: boolean }>({})

/** Whether Color Match lifts the cards that may be played and dims the rest (the default); kept on the device. */
export function usePlayableHints() {
  return {
    get on() {
      if (hint.on === undefined) {
        try { hint.on = localStorage.getItem(HINT_STORAGE) !== 'off' } catch { hint.on = true }
      }
      return hint.on
    },
    set(value: boolean) {
      hint.on = value
      try { localStorage.setItem(HINT_STORAGE, value ? 'on' : 'off') } catch { /* Kept for this visit only. */ }
    },
  }
}
