import type { CardGameId, GameEnd, Seat } from './types'

export type Tally = { wins: number; losses: number; played: number }
export type PlayerScore = Tally & { name: string; bot: boolean; rebuys: number; byGame: Partial<Record<CardGameId, Tally>> }
/** The session scoreboard, by player id; the host sends it to every phone with the lobby. */
export type Scoreboard = Record<string, PlayerScore>

export const winRate = (tally: Tally) => (tally.played ? Math.round((tally.wins / tally.played) * 100) : 0)

/**
 * The session's wins and losses: every game that ends counts for everyone who sat at it, overall
 * and by game, until the host resets the scores or the table breaks up. A game's own score (its
 * points, places or tokens) is the game's; this keeps only how each game ended for each player.
 */
export class ScoreTracker {
  board: Scoreboard = {}

  record(game: CardGameId, seats: readonly Seat[], end: GameEnd) {
    for (const seat of seats) {
      const entry = (this.board[seat.id] ??= { name: seat.name, bot: seat.bot, wins: 0, losses: 0, played: 0, rebuys: 0, byGame: {} })
      entry.name = seat.name
      const byGame = (entry.byGame[game] ??= { wins: 0, losses: 0, played: 0 })
      const won = end.winners.includes(seat.id)
      for (const tally of [entry, byGame]) {
        tally.played++
        if (won) tally.wins++
        // A draw is neither.
        else if (end.losers.includes(seat.id)) tally.losses++
      }
      entry.rebuys += end.rebuys?.[seat.id] ?? 0
    }
  }

  rename(id: string, name: string) {
    const entry = this.board[id]
    if (entry) entry.name = name
  }

  reset() {
    this.board = {}
  }

  /** The players, most wins first, then the best rate. */
  static ranked(board: Scoreboard): [string, PlayerScore][] {
    return Object.entries(board).sort(([, a], [, b]) => b.wins - a.wins || winRate(b) - winRate(a) || a.losses - b.losses)
  }
}
