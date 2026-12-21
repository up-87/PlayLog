import type { Composer } from 'vue-i18n'
import type { Note } from '../model'

/** What a note's params need translated before they go into its text: a facility, a nation. */
export function noteParams(t: Composer['t'], note: Note): Record<string, string | number> {
  const params = { ...(note.params ?? {}) }
  if (typeof params.facility === 'string') params.facility = t(`games.manager.facilities.${params.facility}.name`)
  if (typeof params.status === 'string') params.status = t(`games.manager.status.${params.status}`)
  if (typeof params.winner === 'string') params.winner = t(`games.manager.nations.${params.winner}`)
  return params
}

/** The text of a note on the desk: an event's question or a piece of news. */
export function noteText(t: Composer['t'], note: Note): string {
  return note.choices ? t(`games.manager.events.${note.key}.text`, noteParams(t, note)) : t(`games.manager.news.${note.key}`, noteParams(t, note))
}

/** A sign for each kind of news. */
export const NOTE_ICONS: Record<string, string> = {
  welcome: '🤝', injury: '🚑', built: '🏗️', debt: '💸', boardWarning: '⚠️', cupOut: '🏆', cupWon: '🏆', contOut: '🌍', contWon: '🌍',
  expiring: '📝', retired: '👋', left: '🚪', youth: '🌱', fillers: '🧢', seasonEnd: '🏁', worldCup: '🌐', continentalCup: '🇪🇺',
  raise: '💰', interview: '🎙️', party: '🍾', bid: '📨', flu: '🤧', friendly: '🤝', openTraining: '👨‍👩‍👧', storm: '⛈️', talent: '💎',
  tv: '📺', mayor: '🏛️', unhappy: '😠', charity: '❤️', boardYouth: '🧒', overload: '🥵', scoutTip: '🔭', sponsorParty: '🥂', legend: '🎖️',
  offer: '📨', job: '💼', offerUp: '📨', offerGone: '👋', promise: '😤', clausePaid: '🧾', wageWarning: '💶', arrivals: '🗓️', arrivalOff: '❌', loanPaid: '🎉', playoffIn: '🎟️', playoffOut: '😞', playoffUp: '🚀', playoffStay: '😅', playoffDown: '⬇️',
}
