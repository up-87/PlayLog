import { onBeforeUnmount, onMounted } from 'vue'
import { notForGame } from '../controls'

/** The buttons of the little game pad the retro games share: a cross, A, B, C, D and start. */
export type PadButton = 'left' | 'right' | 'up' | 'down' | 'a' | 'b' | 'c' | 'd' | 'start'

/** Which key presses which button; letters in lower case (see [keyOf]). */
export type KeyMap = Readonly<Record<string, PadButton>>

export const BASE_KEYS: KeyMap = {
  arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down',
  a: 'left', d: 'right', w: 'up', s: 'down',
  ' ': 'a', z: 'a', j: 'a',
  x: 'b', k: 'b', f: 'b',
  c: 'c', l: 'c', q: 'c',
  shift: 'd', i: 'd',
  enter: 'start', m: 'start', p: 'start', tab: 'start',
}

/**
 * A key in one case whatever Shift does: pressing A, then Shift, then letting go sends key-down
 * "a" but key-up "A", which would leave the button held for ever.
 */
const keyOf = (key: string) => key.toLowerCase()

/**
 * What is held on the pad and what was pressed since the last step. Keys and the touch pad both
 * feed it, each under its own source name, so letting go of one does not let go of the other.
 */
export class Pad {
  private holders = new Map<PadButton, Set<string>>()
  private fresh = new Set<PadButton>()

  held(button: PadButton): boolean {
    return (this.holders.get(button)?.size ?? 0) > 0
  }

  /** Pressed since the last step: a tap shorter than a frame still counts. */
  pressed(button: PadButton): boolean {
    return this.fresh.has(button)
  }

  /** −1, 0 or 1 along the cross: left/right as x, up/down as y. */
  axis(): { x: number; y: number } {
    return { x: (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0), y: (this.held('down') ? 1 : 0) - (this.held('up') ? 1 : 0) }
  }

  set(source: string, button: PadButton, on: boolean) {
    let holders = this.holders.get(button)
    if (!holders) this.holders.set(button, (holders = new Set()))
    if (on && !holders.has(source)) {
      holders.add(source)
      this.fresh.add(button)
    } else if (!on) holders.delete(source)
  }

  /** Forget the presses once a step has seen them. */
  endStep() {
    this.fresh.clear()
  }

  /** Let go of everything, e.g. when the window loses focus. */
  clear() {
    this.holders.clear()
    this.fresh.clear()
  }
}

/** A pad fed by the keyboard while the game is on the page. */
export function usePad(keys: KeyMap = BASE_KEYS): Pad {
  const pad = new Pad()
  function onKey(event: KeyboardEvent) {
    // With ⌘ down the browser sends no key-up for letters: let go of everything rather than hold one for ever.
    if (event.key === 'Meta') return pad.clear()
    if (notForGame(event)) return
    const key = keyOf(event.key)
    const button = keys[key]
    if (!button) return
    event.preventDefault()
    if (event.type === 'keydown' && event.repeat) return
    pad.set(`key:${key}`, button, event.type === 'keydown')
  }
  const letGo = () => pad.clear()
  onMounted(() => {
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', letGo)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('keyup', onKey)
    window.removeEventListener('blur', letGo)
  })
  return pad
}

/** Whether this device is touched rather than pointed at with a mouse. */
export const coarsePointer = () => typeof matchMedia === 'function' && !matchMedia('(pointer: fine)').matches
