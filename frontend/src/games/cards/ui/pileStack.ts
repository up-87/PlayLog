import { ref } from 'vue'

const STORAGE = 'playlog.cards.stack.'

/** Whether [game]'s pile shows the last plays stacked on each other (the default) or only the top one; kept on the device. */
export function usePileStack(game: string) {
  let stored: string | null = null
  try { stored = localStorage.getItem(STORAGE + game) } catch { /* Then stacked. */ }
  const stacked = ref(stored !== 'off')
  function toggle() {
    stacked.value = !stacked.value
    try { localStorage.setItem(STORAGE + game, stacked.value ? 'on' : 'off') } catch { /* Kept for this game only. */ }
  }
  return { stacked, toggle }
}
