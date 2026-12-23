import { sfx, type SoundName } from '../../audio'
import type { CardGameId, TableEvent } from '../engine/types'

/** What each thing noted at the table sounds like (see note() in the engine). */
const EVENT_SOUNDS: Record<string, SoundName> = {
  'bingo.events.called': 'pop', 'bingo.events.banned': 'wrong', 'bingo.events.won': 'item',
  'cards.events.allPassed': 'tick', 'cards.events.bidValue': 'talk', 'cards.events.bids': 'talk', 'cards.events.blindsUp': 'alarm',
  'cards.events.boxes': 'match', 'cards.events.burned': 'fire', 'cards.events.call': 'coin', 'cards.events.caught': 'alarm',
  'cards.events.check': 'tick', 'cards.events.cleared': 'clear', 'cards.events.dealerBlackjack': 'wrong', 'cards.events.dealerHas': 'flip',
  'cards.events.declared': 'talk', 'cards.events.defused': 'heart', 'cards.events.doubled': 'coin', 'cards.events.draw': 'flip',
  'cards.events.drawsPenalty': 'wrong', 'cards.events.drew': 'flip', 'cards.events.eliminated': 'fall', 'cards.events.exploded': 'boom',
  'cards.events.finished': 'item', 'cards.events.flippedMiss': 'wrong', 'cards.events.fold': 'push', 'cards.events.gave': 'flip',
  'cards.events.guessedIt': 'match', 'cards.events.heartsBroken': 'hit', 'cards.events.holds': 'tick', 'cards.events.inCheck': 'alarm',
  'cards.events.jumpIn': 'dash', 'cards.events.lastCard': 'alarm', 'cards.events.looked': 'flip', 'cards.events.losesDie': 'hurt',
  'cards.events.mirrored': 'flip', 'cards.events.moon': 'secret', 'cards.events.mustPass': 'wrong', 'cards.events.noMove': 'wrong',
  'cards.events.pass': 'tick', 'cards.events.passed': 'tick', 'cards.events.pickedSkat': 'flip', 'cards.events.pickedUp': 'push',
  'cards.events.playedSet': 'place', 'cards.events.raise': 'coin', 'cards.events.rebuy': 'coin', 'cards.events.reversed': 'dash',
  'cards.events.revolution': 'power', 'cards.events.rotated': 'flip', 'cards.events.roundOver': 'over', 'cards.events.scored': 'coin',
  'cards.events.see': 'coin', 'cards.events.shuffled': 'flip', 'cards.events.skipped': 'wrong', 'cards.events.split': 'flip',
  'cards.events.stole': 'alarm', 'cards.events.sunk': 'boom', 'cards.events.swapped': 'flip', 'cards.events.swappedCards': 'flip',
  'cards.events.takesPot': 'coin', 'cards.events.took': 'place', 'cards.events.wins': 'match', 'cards.events.winsWith': 'match',
  'cards.events.wonBid': 'key', 'cards.events.wordWas': 'talk',
  'ludo.events.captured': 'hit', 'ludo.events.home': 'item', 'ludo.events.threeSixes': 'wrong', 'ludo.events.noMove': 'tick',
  'ladders.events.ladder': 'power', 'ladders.events.snake': 'fall', 'ladders.events.won': 'match',
  'bunny.events.mole': 'push', 'bunny.events.fell': 'fall', 'bunny.events.top': 'match', 'bunny.events.slide': 'fall',
  'resort.events.stay': 'coin', 'resort.events.built': 'place', 'resort.events.refused': 'wrong', 'resort.events.broke': 'fall', 'resort.events.bought': 'key',
  'estate.events.rent': 'coin', 'estate.events.bought': 'key', 'estate.events.built': 'place', 'estate.events.lockup': 'alarm', 'estate.events.broke': 'fall',
  'estate.events.card': 'flip', 'estate.events.jackpot': 'item', 'estate.events.traded': 'match',
  'estate.events.auction': 'alarm', 'estate.events.bid': 'click', 'estate.events.sold': 'key',
  'life.events.payday': 'coin', 'life.events.baby': 'heart', 'life.events.wedding': 'heart', 'life.events.retired': 'item', 'life.events.sued': 'hit',
}
/** The sounds that win over the others when several things are noted at once. */
const LOUD = new Set<SoundName>(['boom', 'secret', 'item', 'alarm', 'power', 'fall', 'hurt', 'clear', 'match', 'over'])

/** The sound of a move that notes nothing: a card laid, a piece set, a die rolled; none where the board changes all the time. */
const MOVE_SOUNDS: Partial<Record<CardGameId, SoundName>> = {
  four: 'drop', chess: 'place', fleet: 'drop', ttt: 'place', checkers: 'place', reversi: 'place', mill: 'place', backgammon: 'place',
  liarsdice: 'flip', fivedice: 'flip', dots: 'click',
  ludo: 'place', ladders: 'place', bunny: 'place', resort: 'coin', estate: 'coin', life: 'click',
}
const NO_MOVE_SOUND = new Set<CardGameId>(['bingo', 'sketch'])

let lastEventSound = 0

/** Plays one sound for the events new since the last: the loudest, else the last that has one. */
export function soundEvents(events: readonly TableEvent[]) {
  const sounds = events.map(event => EVENT_SOUNDS[event.key]).filter((sound): sound is SoundName => !!sound)
  const sound = sounds.find(each => LOUD.has(each)) ?? sounds.at(-1)
  if (!sound) return
  sfx(sound)
  lastEventSound = Date.now()
}

/** The board of [game] changed: the sound of a move, unless its events just made one. */
export function soundMove(game: CardGameId) {
  if (NO_MOVE_SOUND.has(game) || Date.now() - lastEventSound < 120) return
  sfx(MOVE_SOUNDS[game] ?? 'flip')
}

/** A fresh deal: a quick riffle of cards, for the games dealt with cards. */
export function soundDeal(game: CardGameId) {
  if (MOVE_SOUNDS[game] || NO_MOVE_SOUND.has(game)) return
  for (let n = 0; n < 4; n++) window.setTimeout(() => sfx('flip'), n * 90)
}

/** The game is over: a fanfare for a winner at this phone, else a sadder one. */
export function soundEnd(won: boolean) {
  sfx(won ? 'win' : 'lose')
}
