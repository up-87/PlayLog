import type { Directive } from 'vue'

/**
 * A tooltip in PlayLog's own style instead of the browser's (whose `title` never shows on a phone):
 * `v-tooltip="text"`. It appears after a short pause on hover, right away on keyboard focus, and on
 * a touch screen when the element is pressed a moment: that long press shows it a while after the
 * finger lifts and does not count as a tap. It sits above the element (below it near the top of the
 * window) and goes on leaving, blurring, scrolling or Escape. Without text nothing shows. The
 * element keeps its accessible name; while shown, the tooltip describes it.
 */
type TooltipState = {
  text?: string
  bubble?: HTMLElement
  timer?: number
  /** Where a touch began, while it is held. */
  press?: { x: number; y: number }
  /** A long press just showed the tooltip: the tap it ends in is swallowed. */
  pressed?: boolean
  /** A pointer is down on the element: the focus it brings is no keyboard's. */
  pointing?: boolean
  listeners: Array<[string, EventListener, AddEventListenerOptions?]>
}

const states = new WeakMap<HTMLElement, TooltipState>()
let counter = 0
const SHOW_DELAY = 250
/** How long a touch is held to show the tooltip, and how long it stays once the finger lifts. */
export const PRESS_DELAY = 450
export const PRESS_LINGER = 1800
/** A touch that moves further than this is a scroll or a drag, no long press. */
const PRESS_SLOP = 10
const GAP = 8
const MARGIN = 4

function show(element: HTMLElement, state: TooltipState) {
  if (!state.text || state.bubble) return
  const bubble = document.createElement('div')
  bubble.id = `tooltip-${++counter}`
  bubble.setAttribute('role', 'tooltip')
  bubble.className = 'pointer-events-none fixed z-[100] max-w-xs whitespace-pre-line [overflow-wrap:anywhere] rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-bold leading-snug text-background shadow-lg'
  bubble.textContent = state.text
  bubble.dataset.tooltip = ''
  document.body.appendChild(bubble)
  state.bubble = bubble
  element.setAttribute('aria-describedby', bubble.id)
  place(element, bubble)
}

function place(element: HTMLElement, bubble: HTMLElement) {
  const target = element.getBoundingClientRect()
  const size = bubble.getBoundingClientRect()
  const above = target.top - size.height - GAP
  const top = above >= MARGIN ? above : target.bottom + GAP
  const centered = target.left + target.width / 2 - size.width / 2
  const left = Math.min(Math.max(MARGIN, centered), window.innerWidth - size.width - MARGIN)
  bubble.style.top = `${top}px`
  bubble.style.left = `${Math.max(MARGIN, left)}px`
}

function hide(element: HTMLElement, state: TooltipState) {
  window.clearTimeout(state.timer)
  state.timer = undefined
  if (!state.bubble) return
  state.bubble.remove()
  state.bubble = undefined
  element.removeAttribute('aria-describedby')
}

export const vTooltip: Directive<HTMLElement, string | undefined | null> = {
  mounted(element, binding) {
    const state: TooltipState = { text: binding.value ?? undefined, listeners: [] }
    const later = () => {
      window.clearTimeout(state.timer)
      state.timer = window.setTimeout(() => show(element, state), SHOW_DELAY)
    }
    const away = () => {
      state.press = undefined
      hide(element, state)
    }
    // Focus from a tap is no keyboard's: a phone would otherwise show the tooltip on every tap.
    const focused = () => { if (!state.pointing) show(element, state) }
    const escape = (event: Event) => { if ((event as KeyboardEvent).key === 'Escape') away() }

    const down = (event: Event) => {
      const pointer = event as PointerEvent
      state.pointing = true
      state.pressed = false
      hide(element, state)
      if (pointer.pointerType !== 'touch' && pointer.pointerType !== 'pen') return
      if (!state.text) return
      state.press = { x: pointer.clientX, y: pointer.clientY }
      state.timer = window.setTimeout(() => {
        if (!state.press) return
        state.pressed = true
        show(element, state)
      }, PRESS_DELAY)
    }
    const move = (event: Event) => {
      const pointer = event as PointerEvent
      if (state.press && Math.hypot(pointer.clientX - state.press.x, pointer.clientY - state.press.y) > PRESS_SLOP) away()
    }
    const up = () => {
      window.setTimeout(() => { state.pointing = false })
      if (!state.press) return
      state.press = undefined
      window.clearTimeout(state.timer)
      state.timer = state.bubble ? window.setTimeout(() => hide(element, state), PRESS_LINGER) : undefined
    }
    // The tap a long press ends in, and the menu a phone opens on it, are not wanted.
    const click = (event: Event) => {
      if (!state.pressed) return
      state.pressed = false
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const menu = (event: Event) => { if (state.press || state.pressed) event.preventDefault() }

    state.listeners = [
      ['mouseenter', later], ['mouseleave', away], ['focusin', focused], ['focusout', away], ['keydown', escape],
      ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', away],
      ['click', click, { capture: true }], ['contextmenu', menu],
    ]
    state.listeners.forEach(([type, listener, options]) => element.addEventListener(type, listener, options))
    window.addEventListener('scroll', away, { passive: true, capture: true })
    state.listeners.push(['window-scroll', away])
    // No callout or text selection on a long press (iOS).
    element.style.setProperty('-webkit-touch-callout', 'none')
    states.set(element, state)
  },
  updated(element, binding) {
    const state = states.get(element)
    if (!state) return
    state.text = binding.value ?? undefined
    if (!state.text) hide(element, state)
    else if (state.bubble) {
      state.bubble.textContent = state.text
      place(element, state.bubble)
    }
  },
  beforeUnmount(element) {
    const state = states.get(element)
    if (!state) return
    hide(element, state)
    state.listeners.forEach(([type, listener, options]) => {
      if (type === 'window-scroll') window.removeEventListener('scroll', listener, { capture: true })
      else element.removeEventListener(type, listener, options)
    })
    states.delete(element)
  },
}
