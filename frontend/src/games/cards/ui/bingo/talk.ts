import type { Seat } from '../../engine/types'
import type { Talk } from '../../games/bingo'
import { ballColor } from '../../games/bingo-cards'

/** What vue-i18n offers for texts with variants: tm for the raw messages, rt to render one. */
export type Texts = {
  t: (key: string, values?: Record<string, unknown>) => string
  te: (key: string) => boolean
  tm: (key: string) => unknown
  rt: (message: never, values?: Record<string, unknown>) => string
}

/** The lines a player says themselves; every other line is the caller's, maybe about a player. */
const SPOKEN_BY_PLAYER = new Set(['askRepeat', 'bingoCalled'])
export const spokenByPlayer = (line: Talk) => SPOKEN_BY_PLAYER.has(line.key) && (line.who >= 0 || line.table !== undefined)

/** One of the variants under [key] (a text, or an object of texts), chosen by [v]. */
function variant(texts: Texts, key: string, v: number, values: Record<string, unknown>): string | undefined {
  // te() knows only single texts: a group of variants is looked up with tm().
  const raw = texts.tm(key)
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const all = Object.values(raw as Record<string, unknown>)
    if (all.length && !('type' in (raw as object))) return texts.rt(all[v % all.length] as never, values)
  }
  return texts.te(key) ? texts.t(key, values) : undefined
}

/**
 * How the caller calls [n]: mostly the number plainly; a round number ("Lochzahl"), a double one
 * ("Schnapszahl") or one with a nickname in the reader's language often with its own words; now
 * and then a silly remark.
 */
function callText(texts: Texts, n: number, v: number): string {
  const values = { n, color: texts.t(`games.bingo.colors.${ballColor(n)}`), digits: String(n).split('').join(', ') }
  const roll = v % 100
  const special: string[] = []
  if (texts.te(`games.bingo.nick.${n}`)) special.push(`games.bingo.nick.${n}`)
  if (n % 10 === 0) special.push('games.bingo.talk.hole')
  if (n > 10 && n % 11 === 0) special.push('games.bingo.talk.twin')
  let key = 'games.bingo.talk.call'
  if (special.length && roll < 60) key = special[Math.floor(v / 100) % special.length]!
  else if (roll >= 75) key = 'games.bingo.talk.quip'
  return variant(texts, key, Math.floor(v / 7), values) ?? String(n)
}

/** Who a line is by or about: a player's name, a table of the crowd, or nobody. */
export function nameOf(texts: Texts, line: Talk, seats: Seat[]): string {
  if (line.who >= 0) return seats[line.who]?.name ?? '?'
  if (line.table !== undefined) return texts.t('games.bingo.table', { n: line.table })
  return ''
}

/** A line of talk as text, in the reader's language. */
export function talkText(texts: Texts, line: Talk, seats: Seat[]): string {
  const v = Number(line.values?.v ?? 0)
  if (line.key === 'call') return callText(texts, Number(line.values?.n), v)
  const values: Record<string, unknown> = { ...line.values, name: nameOf(texts, line, seats) }
  if (typeof values.n === 'number' && values.n > 0) {
    values.color = texts.t(`games.bingo.colors.${ballColor(values.n)}`)
    values.digits = String(values.n).split('').join(', ')
  }
  return variant(texts, `games.bingo.talk.${line.key}`, v, values) ?? line.key
}
