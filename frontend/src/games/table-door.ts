import { reactive } from 'vue'

/**
 * Whether the table is open over the whole page, and for which game: kept apart from the table
 * itself, so the app knows it without loading it. A game's page opens it; so does an invite link.
 */
export const tableDoor = reactive({ open: false, game: '' })

/** Opens the table, with [game] chosen where it is new. */
export function openTable(game = '') {
  if (game) tableDoor.game = game
  tableDoor.open = true
}

/** Whether the address carries an invite (#offer=…) or a player's answer (#answer=…) for the table. */
export const hasTableLink = () => /^#(offer|answer)=./.test(window.location.hash)
