import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/** The players' colours on the race and money boards, in seat order (Ludo: by colour round the board). */
export const PIECE_COLORS = ['#f5c400', '#1fa34a', '#e0362c', '#2f6fe0', '#9b4fd0', '#f08a24'] as const

/** Whether motion is wanted (the browser's reduced-motion setting off). */
export const moving = () => typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * A piece walked along [steps] one place after another: [shown] holds the place it is drawn at
 * meanwhile, undefined once it stands where the game has it. Starts anew whenever [trigger] changes.
 */
export function useWalk<T>(trigger: () => unknown, steps: () => { key: string; path: T[] } | undefined, stepMs: number): Ref<{ key: string; at: T } | undefined> {
  const shown = ref<{ key: string; at: T }>()
  let timer: number | undefined
  const stop = () => {
    window.clearInterval(timer)
    timer = undefined
    shown.value = undefined
  }
  watch(trigger, () => {
    stop()
    const walk = steps()
    if (!walk || walk.path.length < 2 || !moving()) return
    let index = 0
    shown.value = { key: walk.key, at: walk.path[0]! } as { key: string; at: T }
    timer = window.setInterval(() => {
      index++
      if (index >= walk.path.length - 1) stop()
      else shown.value = { key: walk.key, at: walk.path[index]! } as { key: string; at: T }
    }, stepMs)
  })
  onBeforeUnmount(stop)
  return shown as Ref<{ key: string; at: T } | undefined>
}

/** An amount of money as the boards show it, grouped by the reader's language. */
export const money = (amount: number, locale: string) => `${Math.round(amount).toLocaleString(locale)}`
