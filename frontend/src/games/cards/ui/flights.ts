import { DEAL_STEP_MS, FLIGHT_MS } from '../engine/ai-bots'

/**
 * Cards fly at the table: dealt from the deck into the hands, drawn into one's own hand or as
 * backs to another's seat, played from a hand or a seat onto the pile. It works for every card
 * game by what the boards mark: each card shown face up carries data-card-id, the deck
 * data-deck, the seats data-seat with their backs in data-backs, and the zones are the own hand
 * and the table. Before a change the places are noted, after it every card that changed zone or
 * came new flies there. With reduced motion asked for, nothing flies; the bots wait as long
 * anyway (ai-bots), so the game is no quicker for it.
 */

type Zone = 'hand' | 'table'
type Place = { rect: DOMRect; zone: Zone }
export type Places = { cards: Map<string, Place>; backs: Map<number, number> }

const HAND = '[data-my-hand],[data-my-hands],[data-my-cards],[data-hand],[data-my-table]'
const TABLE = '[data-discard],[data-pile],[data-piles],[data-table-felt],[data-dealer],[data-trick],.felt'
const EASE = 'cubic-bezier(0.2, 0.75, 0.3, 1)'

const zoneOf = (element: Element): Zone | undefined => (element.closest(HAND) ? 'hand' : element.closest(TABLE) ? 'table' : undefined)
const reduced = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches
const visible = (rect: DOMRect) => rect.width > 0 && rect.height > 0

/** Where each card and how many backs at each seat, now. */
export function notePlaces(root: HTMLElement | undefined): Places {
  const places: Places = { cards: new Map(), backs: new Map() }
  if (!root) return places
  for (const element of root.querySelectorAll<HTMLElement>('[data-card-id]')) {
    const id = element.dataset.cardId!
    const zone = zoneOf(element)
    const rect = element.getBoundingClientRect()
    if (zone && visible(rect) && !places.cards.has(id)) places.cards.set(id, { rect, zone })
  }
  for (const seat of root.querySelectorAll<HTMLElement>('[data-seat]')) {
    const backs = seat.querySelector<HTMLElement>('[data-backs]')
    if (backs) places.backs.set(Number(seat.dataset.seat), Number(backs.dataset.backs))
  }
  return places
}

/** The card on top of the deck, where a deck is shown: its back is what flies. */
const deckCard = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-deck] .top > *') ?? undefined

/**
 * The deck's place: its top card, without the layers of edges below it; or, in a game without a
 * deck shown, the middle of the table.
 */
function deckRect(root: HTMLElement): DOMRect {
  const card = deckCard(root)
  if (card && visible(card.getBoundingClientRect())) return card.getBoundingClientRect()
  const deck = root.querySelector('[data-deck]') ?? root.querySelector(TABLE) ?? root
  const rect = deck.getBoundingClientRect()
  return deck.matches('[data-deck]') ? rect : new DOMRect(rect.x + rect.width / 2 - 20, rect.y + 8, 40, 58)
}

/** A transform that brings [to] onto [from], to fly back from there. */
function from(rect: DOMRect, to: DOMRect, scale = rect.width / Math.max(1, to.width)) {
  const dx = rect.x + rect.width / 2 - (to.x + to.width / 2)
  const dy = rect.y + rect.height / 2 - (to.y + to.height / 2)
  return `translate(${dx}px, ${dy}px) scale(${Math.max(0.3, Math.min(2.5, scale))})`
}

/** A transform that lays [to] exactly over [rect], its width and height each scaled. */
function onto(rect: DOMRect, to: DOMRect) {
  const dx = rect.x + rect.width / 2 - (to.x + to.width / 2)
  const dy = rect.y + rect.height / 2 - (to.y + to.height / 2)
  return `translate(${dx}px, ${dy}px) scale(${rect.width / Math.max(1, to.width)}, ${rect.height / Math.max(1, to.height)})`
}

function fly(element: Element, start: string, delay: number, spin = 0) {
  element.animate(
    [{ transform: `${start} rotate(${spin}deg)`, opacity: 0.9 }, { transform: 'translate(0, 0)', opacity: 1 }],
    // Added to the card's own transform (a tilt on the pile, a lift in the hand), held at the start while it waits its turn.
    { duration: FLIGHT_MS, delay, easing: EASE, fill: 'backwards', composite: 'add' },
  )
}

const SLIDE_MS = 260

/**
 * [element] slides from [was] to [now], where it already is, if it moved along the row: the hand is
 * one row, and a card lifted or set down (selected, hovered) does so by its own transition.
 */
function slide(element: Element, was: DOMRect, now: DOMRect) {
  const dx = was.x - now.x
  if (Math.abs(dx) < 1) return
  element.animate(
    [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }],
    { duration: SLIDE_MS, easing: EASE, composite: 'add' },
  )
}

/** The cards of the own hand slide from where they were in [before] to where they are now: after it was sorted anew. */
export function slideHand(root: HTMLElement | null | undefined, before: Places) {
  if (!root || reduced() || typeof Element.prototype.animate !== 'function') return
  for (const element of root.querySelectorAll<HTMLElement>('[data-card-id]')) {
    const old = before.cards.get(element.dataset.cardId!)
    const rect = element.getBoundingClientRect()
    if (old?.zone === 'hand' && zoneOf(element) === 'hand' && visible(rect)) slide(element, old.rect, rect)
  }
}

/**
 * A back that flies from the deck to a seat and is gone: the seat shows the card already. With a
 * deck shown, the flying card is a copy of its top card, the very card dealt, shrinking down to
 * the seat's back; else the seat's back, from the middle of the table.
 */
function ghost(root: HTMLElement, seatBack: Element, target: DOMRect, deck: DOMRect, delay: number) {
  const top = deckCard(root)
  const model = top && visible(top.getBoundingClientRect()) ? top : seatBack
  const start = model === top ? deck : target
  const copy = model.cloneNode(true) as HTMLElement
  Object.assign(copy.style, {
    position: 'fixed', left: `${start.x}px`, top: `${start.y}px`, width: `${start.width}px`, height: `${start.height}px`,
    margin: '0', zIndex: '60', pointerEvents: 'none', filter: 'none',
  })
  // The card's size, as its corners and logo are measured by it: out of its place, it would take another.
  copy.style.setProperty('--w', `${start.width}px`)
  copy.setAttribute('aria-hidden', 'true')
  root.appendChild(copy)
  // From the deck's top card to the seat; the seat's back, from over the deck (its very size and shape there) to the seat.
  const frames = model === top
    ? [{ transform: 'none', opacity: 1 }, { transform: onto(target, deck), opacity: 1 }, { transform: onto(target, deck), opacity: 0 }]
    : [{ transform: onto(deck, target), opacity: 1 }, { transform: 'none', opacity: 1 }, { transform: 'none', opacity: 0 }]
  const animation = copy.animate(frames, { duration: FLIGHT_MS + 120, delay, easing: EASE, fill: 'both' })
  animation.onfinish = () => copy.remove()
  animation.oncancel = () => copy.remove()
}

/**
 * Lets the cards fly from [before] to where they are now in [root]: [who] moved last (its seat is
 * where a card played comes from), [you] is the own seat, [dealing] a fresh deal round the table.
 */
export function flyCards(root: HTMLElement | undefined, before: Places, who: number | undefined, you: number, dealing = false) {
  if (!root || reduced() || typeof Element.prototype.animate !== 'function') return
  const deck = deckRect(root)
  const seats = new Map<number, HTMLElement>()
  for (const seat of root.querySelectorAll<HTMLElement>('[data-seat]')) seats.set(Number(seat.dataset.seat), seat)
  const order = [...seats.keys(), ...(seats.has(you) ? [] : [you])].sort((a, b) => a - b)
  const slot = (seat: number) => Math.max(0, order.indexOf(seat))
  const round = Math.max(1, order.length)
  let fresh = 0
  for (const element of root.querySelectorAll<HTMLElement>('[data-card-id]')) {
    const zone = zoneOf(element)
    const rect = element.getBoundingClientRect()
    if (!zone || !visible(rect)) continue
    const old = before.cards.get(element.dataset.cardId!)
    if (old) {
      // From the hand to the table, or back: the card itself goes there.
      if (old.zone !== zone) fly(element, from(old.rect, rect, 1), 0, zone === 'table' ? -8 : 0)
      // Moved within the hand (the hand closing up, or sorted): it slides to its new place.
      else if (zone === 'hand') slide(element, old.rect, rect)
      continue
    }
    if (zone === 'hand') {
      // Dealt round the table, or drawn: from the deck, one after the other.
      const delay = dealing ? (fresh * round + slot(you)) * DEAL_STEP_MS : fresh * DEAL_STEP_MS * 2
      fly(element, from(deck, rect), delay, 12)
      fresh++
    } else if (!dealing) {
      // Played by another: from that player's seat; else turned up from the deck.
      const seat = who !== undefined && who !== you ? seats.get(who) : undefined
      fly(element, from(seat ? seat.getBoundingClientRect() : deck, rect, seat ? 0.5 : undefined), 0, seat ? -20 : 0)
    }
  }
  // The others' new cards: backs from the deck to their seats.
  for (const [seat, element] of seats) {
    const backs = element.querySelector<HTMLElement>('[data-backs]')
    if (!backs || seat === you) continue
    const gained = Number(backs.dataset.backs) - (before.backs.get(seat) ?? (dealing ? 0 : Number(backs.dataset.backs)))
    const model = backs.firstElementChild
    if (gained <= 0 || !model) continue
    const target = backs.getBoundingClientRect()
    const card = model.getBoundingClientRect()
    const spot = new DOMRect(target.x + target.width / 2 - card.width / 2, card.y, card.width, card.height)
    for (let n = 0; n < Math.min(gained, 10); n++) ghost(root, model, spot, deck, dealing ? (n * round + slot(seat)) * DEAL_STEP_MS : n * DEAL_STEP_MS * 2)
  }
}
