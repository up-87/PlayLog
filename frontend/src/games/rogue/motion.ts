/**
 * Poker Rogue's motion besides the card flights of the table (../cards/ui/flights.ts): hits during
 * the scoring, copies that fly from one place to another (the total into the round's bar, a bought
 * mod into its slot), cards thrown away, numbers that count up. With reduced motion asked for,
 * nothing moves and numbers are set at once; the game waits as long either way.
 */

const EASE = 'cubic-bezier(0.2, 0.75, 0.3, 1)'

export const reduced = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches
const can = (element: Element | null | undefined): element is HTMLElement =>
  !!element && !reduced() && typeof (element as HTMLElement).animate === 'function'

/** A short pop of [element], with a wiggle for a [hit] (a card or mod as it scores). */
export function pop(element: Element | null | undefined, hit = false) {
  if (!can(element)) return
  element.animate(
    hit
      ? [{ transform: 'scale(1)' }, { transform: 'scale(1.18) rotate(-6deg)' }, { transform: 'scale(1.1) rotate(5deg)' }, { transform: 'scale(1)' }]
      : [{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }],
    { duration: hit ? 260 : 200, easing: 'ease-out', composite: 'add' },
  )
}

/** A shake of [element], for what cannot be done or a card that scores nothing. */
export function shake(element: Element | null | undefined) {
  if (!can(element)) return
  element.animate(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }],
    { duration: 260, easing: 'ease-in-out', composite: 'add' },
  )
}

/** A fixed copy of [element] over the page, where it is now, for flying while the original changes. */
function copyOf(element: HTMLElement): HTMLElement {
  const rect = element.getBoundingClientRect()
  const copy = element.cloneNode(true) as HTMLElement
  Object.assign(copy.style, {
    position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
    margin: '0', zIndex: '70', pointerEvents: 'none', transform: 'none', transition: 'none',
  })
  copy.setAttribute('aria-hidden', 'true')
  document.body.appendChild(copy)
  return copy
}

/** A copy of [element] flies onto [to] (an element or a place) and is gone; resolves when it lands. */
export function flyTo(element: Element | null | undefined, to: Element | DOMRect | null | undefined, duration = 450, delay = 0): Promise<void> {
  if (!can(element) || !to) return Promise.resolve()
  const from = element.getBoundingClientRect()
  const target = to instanceof DOMRect ? to : to.getBoundingClientRect()
  const copy = copyOf(element)
  const dx = target.left + target.width / 2 - (from.left + from.width / 2)
  const dy = target.top + target.height / 2 - (from.top + from.height / 2)
  const scale = Math.max(0.25, Math.min(1.5, target.height / Math.max(1, from.height)))
  const animation = copy.animate(
    [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) scale(${(1 + scale) / 2 + 0.15})`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.2 },
    ],
    { duration, delay, easing: EASE, fill: 'both' },
  )
  return new Promise((resolve) => {
    const done = () => { copy.remove(); resolve() }
    animation.onfinish = done
    animation.oncancel = done
  })
}

/** Copies of [elements] are thrown off to the side, spinning, one after the other: discarded or used up. */
export function throwAway(elements: readonly Element[], direction: 1 | -1 = 1, stagger = 50) {
  elements.forEach((element, index) => {
    if (!can(element)) return
    const copy = copyOf(element)
    const spin = direction * (25 + ((index * 37) % 30))
    const animation = copy.animate(
      [
        { transform: 'translate(0, 0) rotate(0)', opacity: 1 },
        { transform: `translate(${direction * 40}px, -40px) rotate(${spin / 3}deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${direction * 260}px, 60px) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: 480, delay: index * stagger, easing: 'cubic-bezier(0.4, 0, 0.8, 0.6)', fill: 'both' },
    )
    animation.onfinish = () => copy.remove()
    animation.oncancel = () => copy.remove()
  })
}

/** [elements] fall out of sight one after the other, where they are: a lost run's hand. */
export function drop(elements: readonly Element[]) {
  elements.forEach((element, index) => {
    if (!can(element)) return
    element.animate(
      [{ transform: 'translateY(0) rotate(0)', opacity: 1 }, { transform: `translateY(140%) rotate(${index % 2 ? 14 : -14}deg)`, opacity: 0 }],
      { duration: 520, delay: index * 60, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)', fill: 'forwards' },
    )
  })
}

/** Counts from [from] to [to] in [duration], handing each value to [set]; at once with reduced motion. */
export function countUp(from: number, to: number, duration: number, set: (value: number) => void, alive: () => boolean = () => true) {
  if (reduced() || from === to || typeof requestAnimationFrame !== 'function') {
    set(to)
    return
  }
  const start = performance.now()
  const frame = (now: number) => {
    if (!alive()) return
    const done = Math.min(1, (now - start) / duration)
    const eased = 1 - (1 - done) ** 3
    set(Math.round(from + (to - from) * eased))
    if (done < 1) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
