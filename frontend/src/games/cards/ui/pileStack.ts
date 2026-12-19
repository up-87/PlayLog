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
