import type { Player } from '../../../duel/duel'
import type { MatchView } from '../../protocol'

/** What every game of two shows: who moves first (player 0, the first colour), whose move it is, how it ended. */
export type DuelView = { first: number; turn: number; over: boolean; winner?: number }

/** The game's own player (0 or 1, its colour) of [seat]. */
export const playerOf = (view: DuelView, seat: number): Player => (seat === view.first ? 0 : 1)

/** Whose move it is, or how the game ended, as the phone looking sees it. */
export function duelBanner(t: (key: string, values?: Record<string, unknown>) => string, match: MatchView, view: DuelView): string {
  if (view.over) {
    if (view.winner === undefined) return t('games.duel.draw')
    return view.winner === match.you ? t('games.duel.youWon') : t('games.duel.wins', { player: match.seats[view.winner]?.name ?? '' })
  }
  return view.turn === match.you ? t('games.cards.yourTurn') : t('games.cards.turnOf', { name: match.seats[view.turn]?.name ?? '' })
}
