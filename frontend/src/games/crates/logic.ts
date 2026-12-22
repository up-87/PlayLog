/*
 * Crate Shift: a warehouse seen from above, crates to push onto the marked spots. A level is written
 * as rows of characters: # wall, - floor, . spot, $ crate, * crate on a spot, @ the worker, + the
 * worker on a spot, a space outside. Moves are written u d l r (a push the same letter).
 */

export type Dir = 'u' | 'd' | 'l' | 'r'
export const DIRS: readonly Dir[] = ['u', 'd', 'l', 'r']
export const STEP: Record<Dir, { dx: number; dy: number }> = { u: { dx: 0, dy: -1 }, d: { dx: 0, dy: 1 }, l: { dx: -1, dy: 0 }, r: { dx: 1, dy: 0 } }

/** A level read: its size, what is fixed (walls, floor, spots), and where crates and the worker start. */
export type Level = { w: number; h: number; walls: boolean[]; floor: boolean[]; spots: boolean[]; crates: number[]; worker: number }

/** A level being played: where crates and the worker are now, and the moves made (pushes in capitals). */
export type Play = { level: Level; crates: number[]; worker: number; facing: Dir; moves: string }

/** The biggest level the editor lays and the screen shows. */
export const MAX_W = 16
export const MAX_H = 12

export function parseLevel(rows: readonly string[]): Level {
  const h = rows.length
  const w = Math.max(...rows.map(row => row.length))
  const walls: boolean[] = Array(w * h).fill(false)
  const floor: boolean[] = Array(w * h).fill(false)
  const spots: boolean[] = Array(w * h).fill(false)
  const crates: number[] = []
  let worker = -1
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const at = y * w + x
      const char = row[x] ?? ' '
      if (char === '#') walls[at] = true
      else if (char !== ' ') floor[at] = true
      if (char === '.' || char === '*' || char === '+') spots[at] = true
      if (char === '$' || char === '*') crates.push(at)
      if (char === '@' || char === '+') worker = at
    }
  })
  return { w, h, walls, floor, spots, crates, worker }
}

/** [level] written back as rows, crates and worker where [play] has them (or where they start). */
export function levelRows(level: Level, crates = level.crates, worker = level.worker): string[] {
  const on = new Set(crates)
  const rows: string[] = []
  for (let y = 0; y < level.h; y++) {
    let row = ''
    for (let x = 0; x < level.w; x++) {
      const at = y * level.w + x
      if (level.walls[at]) row += '#'
      else if (!level.floor[at]) row += ' '
      else if (at === worker) row += level.spots[at] ? '+' : '@'
      else if (on.has(at)) row += level.spots[at] ? '*' : '$'
      else row += level.spots[at] ? '.' : '-'
    }
    rows.push(row.replace(/\s+$/, ''))
  }
  return rows
}

export const startPlay = (level: Level): Play => ({ level, crates: [...level.crates], worker: level.worker, facing: 'd', moves: '' })

const neighbour = (level: Level, at: number, dir: Dir): number => {
  const x = (at % level.w) + STEP[dir].dx
  const y = Math.floor(at / level.w) + STEP[dir].dy
  return x < 0 || y < 0 || x >= level.w || y >= level.h ? -1 : y * level.w + x
}

const open = (level: Level, at: number) => at >= 0 && level.floor[at]!

/** What a step [dir] would do: walk, push a crate, or nothing (a wall, or a crate that cannot go). */
export function stepKind(play: Play, dir: Dir): 'walk' | 'push' | 'blocked' {
  const next = neighbour(play.level, play.worker, dir)
  if (!open(play.level, next)) return 'blocked'
  if (!play.crates.includes(next)) return 'walk'
  const beyond = neighbour(play.level, next, dir)
  return open(play.level, beyond) && !play.crates.includes(beyond) ? 'push' : 'blocked'
}

/** Takes a step [dir] if it can; answers what it did. */
export function move(play: Play, dir: Dir): 'walk' | 'push' | 'blocked' {
  const kind = stepKind(play, dir)
  play.facing = dir
  if (kind === 'blocked') return kind
  const next = neighbour(play.level, play.worker, dir)
  if (kind === 'push') play.crates[play.crates.indexOf(next)] = neighbour(play.level, next, dir)
  play.worker = next
  play.moves += kind === 'push' ? dir.toUpperCase() : dir
  return kind
}

/** Takes the last move back. */
export function undo(play: Play): boolean {
  const last = play.moves.at(-1)
  if (!last) return false
  const dir = last.toLowerCase() as Dir
  const back = ({ u: 'd', d: 'u', l: 'r', r: 'l' } as const)[dir]
  const from = play.worker
  play.worker = neighbour(play.level, from, back)
  if (last !== dir) {
    const crate = neighbour(play.level, from, dir)
    play.crates[play.crates.indexOf(crate)] = from
  }
  play.moves = play.moves.slice(0, -1)
  play.facing = dir
  return true
}

export const solved = (play: Play) => play.crates.every(at => play.level.spots[at])
export const pushes = (moves: string) => [...moves].filter(char => char !== char.toLowerCase()).length

/** Plays [moves] (either case) from the start of [level]; undefined if one of them cannot be made. */
export function replay(level: Level, moves: string): Play | undefined {
  const play = startPlay(level)
  for (const char of moves) if (move(play, char.toLowerCase() as Dir) === 'blocked') return undefined
  return play
}

/** The floor the worker can walk to without pushing anything, from [from]. */
export function reachable(level: Level, crates: readonly number[], from: number): Set<number> {
  const blocked = new Set(crates)
  const seen = new Set([from])
  const queue = [from]
  while (queue.length) {
    const at = queue.pop()!
    for (const dir of DIRS) {
      const next = neighbour(level, at, dir)
      if (open(level, next) && !blocked.has(next) && !seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  return seen
}

/** The shortest walk from the worker to [to] without pushing, as moves; undefined if there is none. */
export function walkTo(play: Play, to: number): string | undefined {
  if (to === play.worker) return ''
  const blocked = new Set(play.crates)
  const came = new Map<number, [number, Dir]>()
  const queue = [play.worker]
  const seen = new Set(queue)
  while (queue.length) {
    const at = queue.shift()!
    if (at === to) break
    for (const dir of DIRS) {
      const next = neighbour(play.level, at, dir)
      if (open(play.level, next) && !blocked.has(next) && !seen.has(next)) {
        seen.add(next)
        came.set(next, [at, dir])
        queue.push(next)
      }
    }
  }
  if (!seen.has(to)) return undefined
  let path = ''
  for (let at = to; at !== play.worker; ) {
    const [from, dir] = came.get(at)!
    path = dir + path
    at = from
  }
  return path
}

/** Stars for solving in [moves] where the known solution takes [par]: three at par or better. */
export const starsFor = (moves: number, par: number) => (moves <= par ? 3 : moves <= Math.ceil(par * 1.5) ? 2 : 1)

// ---- A solver, for the editor (and the tests): fewest pushes, walking between them ----

/**
 * A solution of [level] as moves, searched by pushes up to [limit] positions; undefined when none
 * was found in that many (which does not prove there is none, unless [exhausted] says so).
 */
export function solve(level: Level, limit = 200_000): { moves?: string; exhausted: boolean } {
  const corners = deadSquares(level)
  const keyOf = (crates: readonly number[], region: Set<number>) => `${[...crates].sort((a, b) => a - b).join(',')}|${Math.min(...region)}`
  type Node = { crates: number[]; worker: number; region: Set<number>; key: string }
  const firstRegion = reachable(level, level.crates, level.worker)
  const first: Node = { crates: [...level.crates], worker: level.worker, region: firstRegion, key: keyOf(level.crates, firstRegion) }
  const came = new Map<string, { from: Node; walkTo: number; push: Dir } | null>([[first.key, null]])
  let frontier = [first]
  while (frontier.length) {
    const next: Node[] = []
    for (const node of frontier) {
      if (node.crates.every(at => level.spots[at])) return { moves: rebuild(node), exhausted: false }
      const taken = new Set(node.crates)
      for (const crate of node.crates) {
        for (const dir of DIRS) {
          const back = ({ u: 'd', d: 'u', l: 'r', r: 'l' } as const)[dir]
          const stand = neighbour(level, crate, back)
          const to = neighbour(level, crate, dir)
          if (!node.region.has(stand) || !open(level, to) || taken.has(to) || corners.has(to)) continue
          const crates = node.crates.map(at => (at === crate ? to : at))
          const region = reachable(level, crates, crate)
          const key = keyOf(crates, region)
          if (came.has(key)) continue
          const child: Node = { crates, worker: crate, region, key }
          came.set(key, { from: node, walkTo: stand, push: dir })
          next.push(child)
          if (came.size > limit) return { exhausted: false }
        }
      }
    }
    frontier = next
  }
  return { exhausted: true }

  function rebuild(end: Node): string {
    const steps: { from: Node; walkTo: number; push: Dir }[] = []
    for (let step = came.get(end.key); step; step = came.get(step.from.key)) steps.unshift(step)
    const play = startPlay(level)
    for (const step of steps) {
      for (const dir of walkTo(play, step.walkTo) ?? '') move(play, dir as Dir)
      move(play, step.push)
    }
    return play.moves
  }
}

/** Floor a crate can never leave again once pushed there, unless it is a spot: corners. */
function deadSquares(level: Level): Set<number> {
  const out = new Set<number>()
  for (let at = 0; at < level.floor.length; at++) {
    if (!level.floor[at] || level.spots[at]) continue
    const wall = (dir: Dir) => !open(level, neighbour(level, at, dir))
    if ((wall('u') || wall('d')) && (wall('l') || wall('r'))) out.add(at)
  }
  return out
}

// ---- Levels laid in the editor ----

export type Problem = 'worker' | 'crates' | 'spots' | 'balance' | 'done' | 'open'

/** What keeps a laid level from being played. */
export function problems(level: Level): Problem[] {
  const out: Problem[] = []
  if (level.worker < 0) out.push('worker')
  const spotCount = level.spots.filter(Boolean).length
  if (!level.crates.length) out.push('crates')
  if (!spotCount) out.push('spots')
  if (level.crates.length && spotCount && level.crates.length !== spotCount) out.push('balance')
  if (level.crates.length && level.crates.every(at => level.spots[at])) out.push('done')
  if (level.worker >= 0) {
    // The worker's floor must be closed in by walls: nowhere a step leads off the floor but into a wall.
    for (const at of reachable(level, [], level.worker)) {
      for (const dir of DIRS) {
        const next = neighbour(level, at, dir)
        if (next < 0 || (!level.walls[next] && !level.floor[next])) {
          out.push('open')
          return out
        }
      }
    }
  }
  return out
}

/** A level trimmed to what is used, with walls kept only where they touch floor. */
export function trimRows(rows: readonly string[]): string[] {
  const kept = rows.map(row => row.replace(/\s+$/, ''))
  while (kept.length && !kept[0]!.trim()) kept.shift()
  while (kept.length && !kept.at(-1)!.trim()) kept.pop()
  const left = Math.min(...kept.filter(row => row.trim()).map(row => row.search(/\S/)))
  return kept.map(row => row.slice(Number.isFinite(left) ? left : 0))
}

const PREFIX = 'CS1'
/** A level as text to copy and share: CS1:<rows parted by |>:<name>. */
export const levelText = (name: string, rows: readonly string[]) => `${PREFIX}:${trimRows(rows).join('|')}:${name.replace(/[\s:]+/g, ' ').trim()}`

/** The level in [text], or undefined. */
export function parseLevelText(text: string): { name: string; rows: string[] } | undefined {
  const match = /^CS1:([^:]*):(.*)$/s.exec(text.trim())
  if (!match) return undefined
  const rows = match[1]!.split('|')
  if (!rows.length || rows.length > MAX_H || rows.some(row => row.length > MAX_W || /[^#\-.$*@+ ]/.test(row))) return undefined
  return { name: match[2]!.trim().slice(0, 40), rows }
}

// ---- Kept on this device ----

const BEST_KEY = 'playlog.crates.best'
const LEVEL_KEY = 'playlog.crates.level.'

/** The fewest moves each built-in level was solved in, by its number. */
export function bestMoves(): Record<number, number> {
  try {
    const kept = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}') as Record<number, number>
    return kept && typeof kept === 'object' ? kept : {}
  } catch {
    return {}
  }
}

/** Keeps [moves] for level [index] if it is the best yet; true if it was. */
export function offerBest(index: number, moves: number): boolean {
  const kept = bestMoves()
  if (kept[index] !== undefined && kept[index]! <= moves) return false
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify({ ...kept, [index]: moves }))
  } catch {
    // Then only for now.
  }
  return true
}

export type SavedLevel = { id: string; name: string; rows: string[]; at: number }

export function savedLevels(): SavedLevel[] {
  const out: SavedLevel[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(LEVEL_KEY)) continue
      const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Omit<SavedLevel, 'id'> | null
      if (kept && typeof kept.name === 'string' && Array.isArray(kept.rows)) out.push({ id: key.slice(LEVEL_KEY.length), name: kept.name, rows: kept.rows, at: kept.at ?? 0 })
    }
  } catch {
    // Nothing kept, then.
  }
  return out.sort((a, b) => b.at - a.at)
}

export function keepLevel(name: string, rows: readonly string[], id?: string): string {
  const key = id ?? `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  try {
    localStorage.setItem(LEVEL_KEY + key, JSON.stringify({ name, rows: trimRows(rows), at: Date.now() }))
  } catch {
    // Full or not allowed: then it is not kept.
  }
  return key
}

export function dropLevel(id: string) {
  try {
    localStorage.removeItem(LEVEL_KEY + id)
  } catch {
    // Nothing to drop.
  }
}
