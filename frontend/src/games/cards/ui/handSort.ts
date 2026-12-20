import { computed, nextTick, ref, type Ref } from 'vue'
import { notePlaces, slideHand } from './flights'

const STORAGE = 'playlog.cards.sort.'

/**
 * A hand in the order the player chose for [game]: the first of [modes] is the order the game deals
 * in (null: as it comes), the others sort a copy. The choice is kept on the device.
 */
export function useHandSort<T>(game: string, cards: () => T[], modes: Record<string, ((a: T, b: T) => number) | null>) {
  const names = Object.keys(modes)
  let stored: string | null = null
  try { stored = localStorage.getItem(STORAGE + game) } catch { /* Then the first. */ }
  const mode: Ref<string> = ref(stored && names.includes(stored) ? stored : names[0]!)
  const sorted = computed(() => {
    const order = modes[mode.value]
    return order ? [...cards()].sort(order) : cards()
  })
  function choose(next: string) {
    // The cards slide into their new order, as they would in a hand held.
    const hand = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('[data-my-hand]')
    const before = notePlaces(hand ?? undefined)
    mode.value = next
    if (hand) void nextTick(() => slideHand(hand, before))
    try { localStorage.setItem(STORAGE + game, next) } catch { /* Kept for this game only. */ }
  }
  return { mode, sorted, choose, names }
}
