import type { CardGame } from '../engine/types'
import type { CardGameId } from '../engine/types'
import { blackjack } from './blackjack'
import { holdem } from './texas-holdem'
import { draw } from './poker-draw'
import { brag } from './three-card-brag'
import { colorMatch } from './color-match'
import { president } from './president'
import { palace } from './palace'
import { hearts } from './hearts'
import { bombDraw } from './bomb-draw'
import { bingo } from './bingo'
import { skat } from './skat'
import { doppelkopf } from './doppelkopf'
import { liarsDice } from './liars-dice'
import { fiveDice } from './five-dice'
import { dots } from './dots'
import { sketch } from './sketch'
import { ludo } from './ludo'
import { ladders } from './ladders'
import { bunny } from './bunny'
import { resort } from './resort'
import { estate } from './estate'
import { life } from './life'
import { backgammon, checkers, chess, fleet, four, mill, reversi, ttt } from './duels'

/** The games of the table, in the order the lobby shows them: the gambling ones first, the games of two last. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CARD_GAMES: Record<CardGameId, CardGame<any, any>> = {
  blackjack, holdem, draw, brag, colormatch: colorMatch, president, palace, hearts, bombdraw: bombDraw, bingo, skat, doppelkopf, liarsdice: liarsDice, fivedice: fiveDice, dots, sketch, ludo, ladders, bunny, resort, estate, life, four, chess, fleet, ttt, checkers, reversi, mill, backgammon,
}
