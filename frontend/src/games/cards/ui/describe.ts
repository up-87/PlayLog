import type { Seat, TableEvent } from '../engine/types'

type Translate = (key: string, values?: Record<string, unknown>) => string

/** An event as a sentence for the toasts, with the players' names and the game's words. */
export function describeEvent(t: Translate, event: TableEvent, seats: Seat[]): string {
  const values: Record<string, unknown> = { ...event.values }
  if (event.who !== undefined) values.who = seats[event.who]?.name ?? '?'
  if (event.target !== undefined) values.target = seats[event.target]?.name ?? '?'
  if (typeof values.hand === 'string' && values.hand) values.hand = t(`games.cards.hands.${values.hand}`)
  if (typeof values.card === 'string') values.card = colorCardName(t, values.card)
  if (values.total === 'bust') values.total = t('games.cards.bust')
  return t(`games.${event.key}`, values)
}

/** A Color Match card in words, e.g. "red 7" or "wild +4". */
export function colorCardName(t: Translate, card: string): string {
  const [color, symbol] = card.split(':')
  const sign = /^[0-9]$/.test(symbol ?? '') ? symbol : t(`games.cards.colorSymbols.${symbol}`)
  return color === 'wild' ? String(sign) : `${t(`games.cards.colors.${color}`)} ${sign}`
}
