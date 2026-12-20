import { reactive } from 'vue'

/**
 * Whether the table is open over the whole page, and for which game: kept apart from the table
 * itself, so the app knows it without loading it. A game's page opens it; so does an invite link.
 * [rules]: a rules code from a shared link, for the table to take when it opens.
 */
export const tableDoor = reactive({ open: false, game: '', settings: false, rules: '' })

/** Opens the table: with [game] chosen, or as a lobby where the game is chosen after. */
export function openTable(game = '') {
  tableDoor.game = game
  tableDoor.open = true
}

/** Whether the address carries an invite (#offer=… or #room=…) or a player's answer (#answer=…) for the table. */
export const hasTableLink = () => /^#(offer|answer|room)=./.test(window.location.hash)
