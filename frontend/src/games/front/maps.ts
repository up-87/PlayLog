import { BOT, BUILDS, H, neighbours, STEP, W, YOU, type MapDeal, type Terrain } from './logic'

/*
 * Maps laid in Grid Front's editor: written as one character per tile (its terrain and holder), kept
 * on this device under playlog.front.map.… (which follow a signed-in player to other devices), and
 * passed around as map text: GF1:<the tiles>:<the name>. A map is too big for a seed's code, so a map
 * played is handed to the next game of this tab by its seed.
 */

const TOKENS: readonly [Terrain, number | null, string][] = [
  ['plain', null, '.'], ['road', null, '='], ['bridge', null, 'H'], ['forest', null, 'f'], ['mountain', null, '^'], ['river', null, '~'], ['sea', null, 'w'],
  ['city', null, 'c'], ['city', YOU, 'r'], ['city', BOT, 'b'],
  ['factory', null, 'F'], ['factory', YOU, 'R'], ['factory', BOT, 'B'],
  ['airfield', null, 'A'], ['airfield', YOU, 'S'], ['airfield', BOT, 'T'],
  ['hq', YOU, 'Q'], ['hq', BOT, 'K'],
]
const PREFIX = 'GF1'

export function encodeMap(deal: MapDeal): string {
  return deal.terrain.map((kind, tile) => TOKENS.find(([k, holder]) => k === kind && holder === (deal.owner[tile] ?? null))?.[2] ?? '.').join('')
}

export function decodeMap(text: string): MapDeal | undefined {
  if (text.length !== W * H) return undefined
  const terrain: Terrain[] = []
  const owner: (number | null)[] = []
  for (const char of text) {
    const token = TOKENS.find(each => each[2] === char)
    if (!token) return undefined
    terrain.push(token[0])
    owner.push(token[1])
  }
  return { terrain, owner }
}

/** A map as text to copy and share. */
export const mapText = (name: string, deal: MapDeal) => `${PREFIX}:${encodeMap(deal)}:${name.replace(/\s+/g, ' ').trim()}`

/** The map in [text] (spaces and line breaks around it allowed), or undefined. */
export function parseMapText(text: string): { name: string; deal: MapDeal } | undefined {
  const match = /^GF1:([^:]+):(.*)$/s.exec(text.trim())
  const deal = match && decodeMap(match[1]!.replace(/\s+/g, ''))
  return deal ? { name: match![2]!.trim().slice(0, 40), deal } : undefined
}

export type Problem = 'hq' | 'builder' | 'path'

/** What keeps [deal] from being played: each side needs one headquarters, something to build at, and a way on foot to the other's headquarters. */
export function problems(deal: MapDeal): Problem[] {
  const out: Problem[] = []
  const hqs = [YOU, BOT].map(side => deal.terrain.flatMap((kind, tile) => (kind === 'hq' && deal.owner[tile] === side ? [tile] : [])))
  if (hqs.some(each => each.length !== 1) || deal.terrain.some((kind, tile) => kind === 'hq' && deal.owner[tile] === null)) out.push('hq')
  if ([YOU, BOT].some(side => !deal.terrain.some((kind, tile) => BUILDS[kind] && deal.owner[tile] === side))) out.push('builder')
  if (!out.includes('hq')) {
    const seen = new Set([hqs[0]![0]!])
    const queue = [hqs[0]![0]!]
    while (queue.length) {
      for (const next of neighbours(queue.shift()!)) {
        if (!seen.has(next) && STEP[deal.terrain[next]!].foot < Infinity) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    if (!seen.has(hqs[1]![0]!)) out.push('path')
  }
  return out
}

/** A map to start from: grass, and each side's headquarters with a factory beside it. */
export function blankMap(): MapDeal {
  const terrain: Terrain[] = Array(W * H).fill('plain')
  const owner: (number | null)[] = Array(W * H).fill(null)
  const put = (x: number, y: number, kind: Terrain, side: number) => {
    terrain[y * W + x] = kind
    owner[y * W + x] = side
    terrain[W * H - 1 - (y * W + x)] = kind
    owner[W * H - 1 - (y * W + x)] = 1 - side
  }
  put(4, H - 2, 'hq', YOU)
  put(6, H - 2, 'factory', YOU)
  return { terrain, owner }
}

// ---- kept on this device ----

export type SavedMap = { id: string; name: string; map: string; at: number }
const KEY = 'playlog.front.map.'

export function savedMaps(): SavedMap[] {
  const out: SavedMap[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(KEY)) continue
      const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Omit<SavedMap, 'id'> | null
      if (kept && typeof kept.name === 'string' && decodeMap(kept.map)) out.push({ id: key.slice(KEY.length), name: kept.name, map: kept.map, at: kept.at ?? 0 })
    }
  } catch {
    // Nothing kept, then.
  }
  return out.sort((a, b) => b.at - a.at)
}

/** Keeps [map] under its id, or a new one; answers with the id. */
export function keepMap(name: string, deal: MapDeal, id?: string): string {
  const key = id ?? `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  try {
    localStorage.setItem(KEY + key, JSON.stringify({ name, map: encodeMap(deal), at: Date.now() }))
  } catch {
    // Full or not allowed: then it is not kept.
  }
  return key
}

export function dropMap(id: string) {
  try {
    localStorage.removeItem(KEY + id)
  } catch {
    // Nothing kept to drop.
  }
}

// ---- handed to the next game ----

const HANDOFF = 'front-map:'
/** Hands [text] to the game dealt at [seed] in this tab. */
export function handMap(seed: string, text: string) {
  try {
    sessionStorage.setItem(HANDOFF + seed, text)
  } catch {
    // Then the game deals its own map.
  }
}
/** The map handed to the game at [seed], if any; it stays for another try of the same game. */
export function handedMap(seed: string): { name: string; deal: MapDeal } | undefined {
  try {
    return parseMapText(sessionStorage.getItem(HANDOFF + seed) ?? '')
  } catch {
    return undefined
  }
}
