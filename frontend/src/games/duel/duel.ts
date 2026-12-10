/**
 * Games of two: against the computer, the level its strength, or two players taking turns on one
 * device. Player 0 moves first; each has a colour that the board and the background take on its turn.
 */
export type Mode = 'computer' | 'local'
export type Player = 0 | 1

export const PLAYER_COLORS: readonly [string, string] = ['#ffd23f', '#2f9bff']
export const other = (player: Player): Player => (player === 0 ? 1 : 0)

/** The mode chosen last for [game] in this tab: the next match plays the same, without asking. */
export function rememberedMode(game: string): Mode | undefined {
  try {
    const mode = sessionStorage.getItem(`playlog.mode.${game}`)
    return mode === 'computer' || mode === 'local' ? mode : undefined
  } catch {
    return undefined
  }
}

export function rememberMode(game: string, mode: Mode | undefined) {
  try {
    if (mode) sessionStorage.setItem(`playlog.mode.${game}`, mode)
    else sessionStorage.removeItem(`playlog.mode.${game}`)
  } catch {
    // Then it is asked again.
  }
}
