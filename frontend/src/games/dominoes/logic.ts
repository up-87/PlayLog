import type { Random } from '../random'
import type { Level } from '../registry'

/**
 * Dominoes for two, double-six: each draws seven tiles; a tile is played onto either end of the
 * line where its number matches. Who can't play draws from the boneyard until they can (or, in
 * the block game, simply passes). Whoever lays their last tile scores the pips left in the other's
 * hand; when neither can move, the lighter hand scores the difference. First to [TARGET] wins.
 */
export type Tile = readonly [number, number]
export const TARGET = 50
export const HAND = 7

export const ALL_TILES: readonly Tile[] = (() => {
  const tiles: Tile[] = []
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) tiles.push([a, b])
  return tiles
})()
export const pips = (tile: Tile) => tile[0] + tile[1]
export const isDouble = (tile: Tile) => tile[0] === tile[1]
export const same = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1]

/** A tile in the line, as laid: [left] meets the tile before it, [right] the one after. */
export type Laid = { tile: Tile; left: number; right: number }
export type Side = 'left' | 'right'

export type Round = {
  hands: [Tile[], Tile[]]
  boneyard: Tile[]
  line: Laid[]
  turn: 0 | 1
  /** Turns in a row nobody could play, to tell a blocked line. */
  passes: number
  /** Numbers each player was seen not to have: they drew or passed on them. */
  lacks: [number[], number[]]
  block: boolean
}

export function deal(random: Random, block: boolean, leader?: 0 | 1): Round {
  const tiles = random.shuffle(ALL_TILES)
  const hands: [Tile[], Tile[]] = [tiles.slice(0, HAND), tiles.slice(HAND, HAND * 2)]
  // The first round opens with the highest double (or heaviest tile); after that, last round's winner leads.
  let turn: 0 | 1 = leader ?? 0
  if (leader === undefined) {
    const best = (hand: Tile[]) => Math.max(...hand.map(tile => (isDouble(tile) ? 100 + tile[0] : pips(tile))))
    turn = best(hands[0]) >= best(hands[1]) ? 0 : 1
  }
  return { hands, boneyard: tiles.slice(HAND * 2), line: [], turn, passes: 0, lacks: [[], []], block }
}

export const ends = (round: Round): [number, number] | undefined => (round.line.length ? [round.line[0]!.left, round.line[round.line.length - 1]!.right] : undefined)

/** The sides [tile] fits on. */
export function sidesFor(round: Round, tile: Tile): Side[] {
  const open = ends(round)
  if (!open) return ['right']
  const sides: Side[] = []
  if (tile[0] === open[0] || tile[1] === open[0]) sides.push('left')
  if (tile[0] === open[1] || tile[1] === open[1]) sides.push('right')
  // A tile matching the same number at both ends needs only one choice when the ends are equal.
  return open[0] === open[1] && sides.length === 2 ? ['right'] : sides
}

export type Play = { tile: Tile; side: Side }
export function playsOf(round: Round, seat = round.turn): Play[] {
  return round.hands[seat].flatMap(tile => sidesFor(round, tile).map(side => ({ tile, side })))
}

export function lay(round: Round, play: Play): Round {
  const seat = round.turn
  const hands: [Tile[], Tile[]] = [round.hands[0], round.hands[1]]
  hands[seat] = hands[seat].filter(tile => !same(tile, play.tile))
  const open = ends(round)
  const [a, b] = play.tile
  let laid: Laid
  if (!open) laid = { tile: play.tile, left: a, right: b }
  else if (play.side === 'left') laid = { tile: play.tile, left: b === open[0] ? a : b, right: open[0] }
  else laid = { tile: play.tile, left: open[1], right: a === open[1] ? b : a }
  const line = play.side === 'left' && open ? [laid, ...round.line] : [...round.line, laid]
  return { ...round, hands, line, turn: (1 - seat) as 0 | 1, passes: 0 }
}

/** The side to move draws one tile from the boneyard. */
export function draw(round: Round): Round {
  const seat = round.turn
  const hands: [Tile[], Tile[]] = [round.hands[0], round.hands[1]]
  hands[seat] = [...hands[seat], round.boneyard[0]!]
  return { ...round, hands, boneyard: round.boneyard.slice(1), lacks: noteLack(round, seat) }
}

/** The side to move passes: it can't play, and can't (or may not) draw. */
export function pass(round: Round): Round {
  return { ...round, turn: (1 - round.turn) as 0 | 1, passes: round.passes + 1, lacks: noteLack(round, round.turn) }
}

function noteLack(round: Round, seat: 0 | 1): [number[], number[]] {
  const lacks: [number[], number[]] = [[...round.lacks[0]], [...round.lacks[1]]]
  for (const end of ends(round) ?? []) if (!lacks[seat].includes(end)) lacks[seat].push(end)
  return lacks
}

/** What the side to move must do when it has no play: draw, or pass. */
export const mustDraw = (round: Round) => !round.block && round.boneyard.length > 0

/** How the round ended, if it has: who won it (undefined when drawn) and the points they score. */
export function roundOver(round: Round): { winner?: 0 | 1; points: number; blocked: boolean } | undefined {
  const weight = (seat: 0 | 1) => round.hands[seat].reduce((sum, tile) => sum + pips(tile), 0)
  for (const seat of [0, 1] as const) if (!round.hands[seat].length) return { winner: seat, points: weight((1 - seat) as 0 | 1), blocked: false }
  if (round.passes >= 2) {
    const [a, b] = [weight(0), weight(1)]
    if (a === b) return { points: 0, blocked: true }
    return a < b ? { winner: 0, points: b - a, blocked: true } : { winner: 1, points: a - b, blocked: true }
  }
  return undefined
}

/**
 * The computer's tile: on easy any that fits; on medium the heaviest, doubles first; on hard it
 * also keeps numbers it has many of, and leaves ends the other was seen to lack.
 */
export function computerPlay(round: Round, level: Level, random: Random): Play | undefined {
  const plays = playsOf(round)
  if (!plays.length) return undefined
  if (level === 'easy') return random.pick(plays)
  const seat = round.turn
  const other = (1 - seat) as 0 | 1
  const value = (play: Play) => {
    let score = pips(play.tile) + (isDouble(play.tile) ? 6 : 0)
    if (level === 'hard') {
      const after = lay(round, play)
      const open = ends(after)!
      const hand = after.hands[seat]
      // Ends the other can't answer, and ends one can still follow.
      for (const end of open) {
        if (round.lacks[other].includes(end)) score += 7
        if (hand.some(tile => tile[0] === end || tile[1] === end)) score += 3
      }
      const kinds = new Set(hand.flatMap(tile => [tile[0], tile[1]]))
      score += kinds.size * 1.5
    }
    return score + random.next() * 0.01
  }
  const valued = plays.map(play => ({ play, worth: value(play) }))
  return valued.reduce((best, each) => (each.worth > best.worth ? each : best)).play
}
