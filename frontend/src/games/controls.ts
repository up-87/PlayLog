import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

export type Direction = 'up' | 'down' | 'left' | 'right'

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
}

/** Whether a key press belongs to the page (a field being typed in, a shortcut), not to the game. */
export const notForGame = (event: KeyboardEvent) => event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.metaKey || event.ctrlKey || event.altKey

/**
 * The four directions from the arrow keys and WASD, while the game is on the page; [other] gets
 * every other key pressed (space, Enter …). A key handled is kept from scrolling the page.
 */
export function useDirectionKeys(onDirection: (direction: Direction) => void, other?: (event: KeyboardEvent) => boolean | void) {
  function onKey(event: KeyboardEvent) {
    if (notForGame(event)) return
    const direction = KEYS[event.key]
    if (direction) {
      event.preventDefault()
      onDirection(direction)
    } else if (other?.(event)) event.preventDefault()
  }
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
}

/**
 * A swipe on an element: pointer handlers to bind, calling [onSwipe] with its longer side's
 * direction; a short one is a tap ([onTap], with where it was).
 */
export function swipeHandlers(onSwipe: (direction: Direction) => void, onTap?: (event: PointerEvent) => void, least = 24) {
  let from: { x: number; y: number; id: number } | undefined
  return {
    onPointerdown(event: PointerEvent) {
      from = { x: event.clientX, y: event.clientY, id: event.pointerId }
    },
    onPointerup(event: PointerEvent) {
      if (!from || from.id !== event.pointerId) return
      const dx = event.clientX - from.x
      const dy = event.clientY - from.y
      from = undefined
      if (Math.max(Math.abs(dx), Math.abs(dy)) < least) onTap?.(event)
      else onSwipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'))
    },
    onPointercancel() {
      from = undefined
    },
  }
}

/** A best score kept on this device under [key]: read it, and keep [score] if it is better. */
export function bestScore(key: string) {
  let best = 0
  try {
    best = Number(localStorage.getItem(key) ?? 0) || 0
  } catch {
    // None kept.
  }
  return {
    get: () => best,
    offer(score: number) {
      if (score <= best) return false
      best = score
      try {
        localStorage.setItem(key, String(score))
      } catch {
        // Then only for this game.
      }
      return true
    },
  }
}

/** Whether the reader asked for less motion. */
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const touchScreen = ref(typeof matchMedia === 'function' && !matchMedia('(pointer: fine)').matches)
let watchingTouch = false

/**
 * Whether the game is being played by touch, for its touch controls: at first whether the device's
 * main pointer is a finger, then whatever was used last, a finger or a mouse. So a tablet with a
 * trackpad or a laptop with a touch screen gets its pad at the first touch, and loses it again
 * when the mouse is used.
 */
export function useTouchScreen(): Readonly<Ref<boolean>> {
  if (!watchingTouch && typeof window !== 'undefined') {
    watchingTouch = true
    window.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch') touchScreen.value = true
      else if (event.pointerType === 'mouse') touchScreen.value = false
    }, { capture: true, passive: true })
  }
  return touchScreen
}
