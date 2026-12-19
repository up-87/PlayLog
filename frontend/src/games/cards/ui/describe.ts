import { i18n } from '@/i18n'
import type { Seat, TableEvent } from '../engine/types'
import { wordIn } from '../games/sketch-words'

type Translate = (key: string, values?: Record<string, unknown>) => string

/** An event as a sentence for the toasts, with the players' names and the game's words. */
export function describeEvent(t: Translate, event: TableEvent, seats: Seat[]): string {
  const values: Record<string, unknown> = { ...event.values }
  if (event.who !== undefined) values.who = seats[event.who]?.name ?? '?'
  if (event.target !== undefined) values.target = seats[event.target]?.name ?? '?'
  if (typeof values.hand === 'string' && values.hand) values.hand = t(`games.cards.hands.${values.hand}`)
  if (typeof values.card === 'string') values.card = colorCardName(t, values.card)
  if (values.total === 'bust') values.total = t('games.cards.bust')
  if (typeof values.box === 'string') values.box = t(`games.cards.fiveDice.boxes.${values.box}`)
  if (typeof values.game === 'string') values.game = t(`games.cards.skat.games.${values.game}`)
  if (typeof values.word === 'number') values.word = wordIn(values.word, String(i18n.global.locale.value))
  return t(`games.${event.key}`, values)
}

/**
 * An event in a few words for a bubble at [seat]: the sentence without that seat's name, as
 * "plays red 7" at the seat of the one who played it.
 */
export function describeShort(t: Translate, event: TableEvent, seats: Seat[], seat: number): string {
  const unnamed = seats.map((each, index) => (index === seat ? { ...each, name: '' } : each))
  return describeEvent(t, event, unnamed).replace(/\s+/g, ' ').replace(/^[\s:,–-]+/, '').replace(/[\s:,–-]+$/, '').trim()
}

/** A Color Match card in words, e.g. "red 7" or "wild +4". */
export function colorCardName(t: Translate, card: string): string {
  const [color, symbol] = card.split(':')
  const sign = /^[0-9]$/.test(symbol ?? '') ? symbol : t(`games.cards.colorSymbols.${symbol}`)
  return color === 'wild' ? String(sign) : `${t(`games.cards.colors.${color}`)} ${sign}`
}
