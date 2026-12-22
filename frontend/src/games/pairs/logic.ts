import { Random } from '../random'
import type { Level } from '../registry'

/*
 * Stone Pairs: stones stacked in layers, each with a sign; two free stones of one sign are taken
 * away together, until none is left. A stone is free when nothing lies on it and its left or its
 * right side is open. Positions are in half stones, so an upper layer can sit between two below.
 */

/** A place in a layout: x and y in half stones (a stone covers x..x+2, y..y+2), z its layer. */
export type Place = { x: number; y: number; z: number }

/** A layout drawn layer by layer: an `o` a stone, its column and row in whole stones, shifted by dx, dy half stones. */
type LayerArt = { rows: readonly string[]; dx?: number; dy?: number }
export type Layout = { key: string; layers: readonly LayerArt[] }

/** The layouts of each level; the seed picks one. */
export const LAYOUTS: Record<Level, readonly Layout[]> = {
  easy: [
    { key: 'steps', layers: [
      { rows: ['oooooooo', 'oooooooo', 'oooooooo', 'oooooooo'] },
      { rows: ['oooooo', 'oooooo'], dx: 2, dy: 2 },
      { rows: ['oo'], dx: 6, dy: 3 },
    ] },
    { key: 'twins', layers: [
      { rows: ['ooo..ooo', 'ooo..ooo', 'oooooooo', 'ooo..ooo', 'ooo..ooo'] },
      { rows: ['oo...oo', 'oo...oo'], dx: 1, dy: 2 },
      { rows: ['o....o'], dx: 2, dy: 3 },
    ] },
    { key: 'ring', layers: [
      { rows: ['.oooooo.', 'oo....oo', 'oo....oo', 'oo....oo', '.oooooo.'] },
      { rows: ['..oooo..', 'o......o', 'o......o', 'o......o', '..oooo..'] },
      { rows: ['oo', '..', '..', '..', 'oo'], dx: 6 },
    ] },
  ],
  medium: [
    { key: 'pyramid', layers: [
      { rows: ['oooooooooo', 'oooooooooo', 'oooooooooo', 'oooooooooo', 'oooooooooo', 'oooooooooo'] },
      { rows: ['oooooooo', 'oooooooo', 'oooooooo', 'oooooooo'], dx: 2, dy: 2 },
      { rows: ['oooooo', 'oooooo'], dx: 4, dy: 4 },
      { rows: ['oo'], dx: 8, dy: 5 },
    ] },
    { key: 'bridge', layers: [
      { rows: ['ooo....ooo', 'oooooooooo', 'oooooooooo', 'oooooooooo', 'oooooooooo', 'ooo....ooo'] },
      { rows: ['oo....oo', 'oooooooo', 'oooooooo', 'oo....oo'], dx: 2, dy: 2 },
      { rows: ['oooooo', 'oooooo'], dx: 4, dy: 4 },
      { rows: ['oooo'], dx: 6, dy: 5 },
    ] },
    { key: 'flower', layers: [
      { rows: ['...oooo...', '.oooooooo.', 'oooooooooo', 'oooooooooo', 'oooooooooo', '.oooooooo.', '...oooo...'] },
      { rows: ['.oooooo.', 'oooooooo', 'oooooooo', 'oooooooo', '.oooooo.'], dx: 2, dy: 2 },
      { rows: ['oooo', 'oooo', 'oooo'], dx: 6, dy: 4 },
      { rows: ['oo'], dx: 8, dy: 6 },
    ] },
  ],
  hard: [
    { key: 'fortress', layers: [
      { rows: ['oo.oooooo.oo', 'oooooooooooo', '.oooooooooo.', '.oooooooooo.', 'oooooooooooo', 'oo.oooooo.oo'] },
      { rows: ['o.oooooo.o', 'oooooooooo', 'oooooooooo', 'o.oooooo.o'], dx: 2, dy: 2 },
      { rows: ['oooooooo', 'oooooooo'], dx: 4, dy: 4 },
      { rows: ['oooooo', 'oooooo'], dx: 6, dy: 4 },
      { rows: ['oo'], dx: 10, dy: 5 },
    ] },
    { key: 'hive', layers: [
      { rows: ['..oooooooo..', '.oooooooooo.', 'oooooooooooo', 'oooooooooooo', '.oooooooooo.', '..oooooooo..'] },
      { rows: ['.oooooooo.', 'oooooooooo', 'oooooooooo', '.oooooooo.'], dx: 2, dy: 2 },
      { rows: ['oooooooo', 'oooooooo'], dx: 4, dy: 4 },
      { rows: ['oooooo', 'oooooo'], dx: 6, dy: 4 },
      { rows: ['oooo'], dx: 8, dy: 5 },
    ] },
    { key: 'towers', layers: [
      { rows: ['oooo....oooo', 'oooooooooooo', 'oooooooooooo', 'oooooooooooo', 'oooooooooooo', 'oooo....oooo'] },
      { rows: ['ooo....ooo', 'ooo....ooo', 'oooooooooo', 'ooo....ooo', 'ooo....ooo'], dx: 2, dy: 1 },
      { rows: ['oo....oo', 'oo....oo', 'oo....oo', 'oo....oo'], dx: 4, dy: 2 },
      { rows: ['oo....oo', 'oo....oo'], dx: 4, dy: 4 },
      { rows: ['o.....o'], dx: 6, dy: 5 },
    ] },
  ],
}

/** How many different signs there are. */
export const SIGNS = 36

export function placesOf(layout: Layout): Place[] {
  const out: Place[] = []
  layout.layers.forEach((layer, z) => {
    layer.rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) if (row[c] === 'o') out.push({ x: c * 2 + (layer.dx ?? 0), y: r * 2 + (layer.dy ?? 0), z })
    })
  })
  return out
}

/** The size of a layout, in half stones, and its highest layer. */
export function extentOf(places: readonly Place[]) {
  return { w: Math.max(...places.map(p => p.x + 2)), h: Math.max(...places.map(p => p.y + 2)), layers: Math.max(...places.map(p => p.z)) + 1 }
}

/** Whether stone [i] is free among those still [left]. */
export function isFree(places: readonly Place[], left: readonly boolean[], i: number): boolean {
  const p = places[i]!
  let leftBlocked = false
  let rightBlocked = false
  for (let j = 0; j < places.length; j++) {
    if (j === i || !left[j]) continue
    const q = places[j]!
    const overlapY = Math.abs(q.y - p.y) < 2
    if (q.z === p.z + 1 && Math.abs(q.x - p.x) < 2 && overlapY) return false
    if (q.z === p.z && overlapY) {
      if (q.x === p.x - 2) leftBlocked = true
      else if (q.x === p.x + 2) rightBlocked = true
    }
  }
  return !(leftBlocked && rightBlocked)
}

export const freeStones = (places: readonly Place[], left: readonly boolean[]) => places.flatMap((_, i) => (left[i] && isFree(places, left, i) ? [i] : []))

/**
 * Signs for the stones [among] (all by default) such that they can all be cleared: free stones are
 * taken two at a time, as a game would, each pair given a sign. Signs come in pairs of pairs where
 * there are enough stones. Undefined if no such way was found (it is tried many times first).
 */
export function dealSigns(places: readonly Place[], random: Random, among: readonly number[] = places.map((_, i) => i)): number[] | undefined {
  const pairCount = among.length / 2
  // Signs to hand out, a pair at a time: each sign twice (four stones) while they last, shuffled.
  const kinds = random.shuffle(Array.from({ length: SIGNS }, (_, k) => k))
  const pairs: number[] = []
  for (let k = 0; pairs.length < pairCount; k++) {
    pairs.push(kinds[k % SIGNS]!)
    if (pairs.length < pairCount) pairs.push(kinds[k % SIGNS]!)
  }
  const order = random.shuffle(pairs)
  for (let attempt = 0; attempt < 200; attempt++) {
    const left = places.map((_, i) => among.includes(i))
    const signs: number[] = places.map(() => -1)
    let ok = true
    for (const sign of order) {
      const free = freeStones(places, left)
      if (free.length < 2) {
        ok = false
        break
      }
      // Both from the stones free now: a game takes them together, so neither may be freed by the other.
      const a = free.splice(random.int(free.length), 1)[0]!
      const b = free[random.int(free.length)]!
      left[a] = false
      left[b] = false
      signs[a] = sign
      signs[b] = sign
    }
    if (ok) return signs
  }
  return undefined
}

export type Game = {
  layout: Layout
  places: Place[]
  signs: number[]
  left: boolean[]
  /** The pairs taken, in order, for undo and for saving. */
  taken: [number, number][]
  shuffles: number
  shufflesUsed: number
  hints: number
  seconds: number
  seed: string
}

export const SHUFFLES: Record<Level, number> = { easy: 3, medium: 2, hard: 1 }

export function newGame(seed: string, level: Level): Game {
  const random = new Random(seed, `pairs:${level}`)
  const layout = random.pick(LAYOUTS[level])
  const places = placesOf(layout)
  const signs = dealSigns(places, random)!
  return { layout, places, signs, left: places.map(() => true), taken: [], shuffles: SHUFFLES[level], shufflesUsed: 0, hints: 0, seconds: 0, seed }
}

export const canMatch = (game: Game, a: number, b: number) => a !== b && game.left[a] && game.left[b] && game.signs[a] === game.signs[b] && isFree(game.places, game.left, a) && isFree(game.places, game.left, b)

export function take(game: Game, a: number, b: number): boolean {
  if (!canMatch(game, a, b)) return false
  game.left[a] = false
  game.left[b] = false
  game.taken.push([a, b])
  return true
}

export function undo(game: Game): [number, number] | undefined {
  const pair = game.taken.pop()
  if (!pair) return undefined
  game.left[pair[0]] = true
  game.left[pair[1]] = true
  return pair
}

/** A pair that can be taken now, if any. */
export function findPair(game: Game): [number, number] | undefined {
  const free = freeStones(game.places, game.left)
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) if (game.signs[free[i]!] === game.signs[free[j]!]) return [free[i]!, free[j]!]
  return undefined
}

export const stonesLeft = (game: Game) => game.left.filter(Boolean).length
export const cleared = (game: Game) => stonesLeft(game) === 0

/**
 * Deals the signs of the stones left anew so they can all be cleared again, if a shuffle is left.
 * The same game shuffled the same time deals the same.
 */
export function shuffle(game: Game): boolean {
  if (game.shufflesUsed >= game.shuffles) return false
  const among = game.places.flatMap((_, i) => (game.left[i] ? [i] : []))
  const random = new Random(game.seed, `pairs:shuffle:${game.shufflesUsed}:${game.taken.length}`)
  const signs = dealSigns(game.places, random, among)
  if (!signs) return false
  for (const i of among) game.signs[i] = signs[i]!
  game.shufflesUsed++
  // Undo stops at a shuffle: the stones taken before it keep their signs, but taking them back would mix the deals.
  game.taken = []
  return true
}

/** Points: ten a pair, less for hints and shuffles, more for speed. */
export function scoreOf(game: Game): number {
  const pairs = (game.places.length - stonesLeft(game)) / 2
  const fast = cleared(game) ? Math.max(0, 600 - Math.floor(game.seconds)) : 0
  return Math.max(0, pairs * 10 + fast - game.hints * 20 - game.shufflesUsed * 50)
}

/** What a game kept on the device holds: enough to deal it again and replay it. */
export type Save = { seed: string; left: boolean[]; signs: number[]; shufflesUsed: number; hints: number; seconds: number }

export const snapshot = (game: Game): Save => ({ seed: game.seed, left: [...game.left], signs: [...game.signs], shufflesUsed: game.shufflesUsed, hints: game.hints, seconds: game.seconds })

export function restore(game: Game, save: Save | undefined): Game {
  if (!save || save.seed !== game.seed || save.left?.length !== game.places.length || save.signs?.length !== game.places.length) return game
  return { ...game, left: [...save.left], signs: [...save.signs], shufflesUsed: save.shufflesUsed, hints: save.hints, seconds: save.seconds, taken: [] }
}
