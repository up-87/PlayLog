import { CodeReader, CodeWriter } from '../codes'
import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Port Push: in a walled room the player pushes the ball, one cell a push, into the port. Boxes
 * stand in the way and can be pushed too, one at a time and never into the port; nothing can be
 * pulled. Every room dealt needs a box moved: with the boxes fixed, the ball would not get there.
 */
export type Room = { width: number; height: number; walls: boolean[]; port: number; ball: number; boxes: number[]; player: number }
export type Direction = 'up' | 'down' | 'left' | 'right'

/**
 * Each level's rooms: their size, how many wall pieces (each 1 to 3 cells long) stand inside, the
 * boxes, the pushes the fewest take, and how many of those must be box pushes at least.
 */
export const ROOMS: Record<Level, { width: number; height: number; walls: [number, number]; boxes: [number, number]; pushes: [number, number]; boxPushes: number }> = {
  easy: { width: 7, height: 7, walls: [1, 3], boxes: [2, 2], pushes: [4, 9], boxPushes: 1 },
  medium: { width: 8, height: 8, walls: [3, 5], boxes: [2, 3], pushes: [7, 14], boxPushes: 2 },
  hard: { width: 8, height: 8, walls: [4, 7], boxes: [3, 3], pushes: [12, 40], boxPushes: 4 },
}

export function step(room: Room, cell: number, direction: Direction): number {
  return cell + { up: -room.width, down: room.width, left: -1, right: 1 }[direction]
}

/** What one step of the player does: nothing, a walk, or a push of the ball or a box. */
export function move(room: Room, direction: Direction): { room: Room; pushed?: 'ball' | number } | undefined {
  const to = step(room, room.player, direction)
  if (room.walls[to] || to === room.port) return undefined
  const box = room.boxes.indexOf(to)
  if (to !== room.ball && box < 0) return { room: { ...room, player: to } }
  const beyond = step(room, to, direction)
  if (room.walls[beyond] || beyond === room.ball || room.boxes.includes(beyond)) return undefined
  if (to === room.ball) return { room: { ...room, player: to, ball: beyond }, pushed: 'ball' }
  if (beyond === room.port) return undefined
  return { room: { ...room, player: to, boxes: room.boxes.map((at, index) => index === box ? beyond : at) }, pushed: box }
}

export const solved = (room: Room) => room.ball === room.port


/** The cells the player can walk to from [from] without pushing anything, marked 1 in [into]. */
function walkable(room: Room, blocked: Uint8Array, from: number, into: Uint8Array): number {
  into.fill(0)
  into[from] = 1
  const queue = [from]
  let lowest = from
  const offsets = [-room.width, room.width, -1, 1]
  while (queue.length) {
    const cell = queue.pop()!
    for (const offset of offsets) {
      const next = cell + offset
      if (into[next] || blocked[next]) continue
      into[next] = 1
      if (next < lowest) lowest = next
      queue.push(next)
    }
  }
  return lowest
}

/** What stops the player: walls, the port, the ball and the boxes. */
function blockedBy(room: Room, ball: number, boxes: readonly number[]): Uint8Array {
  const blocked = new Uint8Array(room.walls.length)
  room.walls.forEach((wall, cell) => { if (wall) blocked[cell] = 1 })
  blocked[room.port] = 1
  if (ball !== room.port) blocked[ball] = 1
  for (const box of boxes) blocked[box] = 1
  return blocked
}

const key = (ball: number, boxes: readonly number[], player: number) => `${ball}|${[...boxes].sort((a, b) => a - b).join(',')}|${player}`

/**
 * The fewest pushes that bring the ball into the port, or undefined. With [fixedBoxes] the boxes
 * cannot be moved, as if they were walls.
 */
export function fewestPushes(room: Room, fixedBoxes = false, limit = 60_000): number | undefined {
  return solve(room, fixedBoxes, limit)?.pushes
}

/** The fewest pushes, and how many of them move a box on the first such way found. */
export function solve(room: Room, fixedBoxes = false, limit = 60_000): { pushes: number; boxPushes: number } | undefined {
  const offsets = [-room.width, room.width, -1, 1]
  const reach = new Uint8Array(room.walls.length)
  const scratch = new Uint8Array(room.walls.length)
  type State = { ball: number; boxes: number[]; player: number; boxPushes: number }
  const seen = new Set<string>()
  let frontier: State[] = [{ ball: room.ball, boxes: room.boxes, player: room.player, boxPushes: 0 }]
  seen.add(key(room.ball, room.boxes, walkable(room, blockedBy(room, room.ball, room.boxes), room.player, reach)))
  for (let pushes = 1; frontier.length; pushes++) {
    const next: State[] = []
    for (const state of frontier) {
      const blocked = blockedBy(room, state.ball, state.boxes)
      walkable(room, blocked, state.player, reach)
      const pieces = fixedBoxes ? [-1] : [-1, ...state.boxes.keys()]
      for (const piece of pieces) {
        const at = piece < 0 ? state.ball : state.boxes[piece]!
        for (const offset of offsets) {
          const beyond = at + offset
          if (!reach[at - offset]) continue
          if (beyond === room.port) {
            if (piece < 0) return { pushes, boxPushes: state.boxPushes }
            continue
          }
          if (blocked[beyond]) continue
          const ball = piece < 0 ? beyond : state.ball
          const boxes = piece < 0 ? state.boxes : state.boxes.map((cell, index) => index === piece ? beyond : cell)
          const id = key(ball, boxes, walkable(room, blockedBy(room, ball, boxes), at, scratch))
          if (seen.has(id)) continue
          seen.add(id)
          next.push({ ball, boxes, player: at, boxPushes: state.boxPushes + (piece < 0 ? 0 : 1) })
          if (seen.size > limit) return undefined
        }
      }
    }
    frontier = next
  }
  return undefined
}

/** Whether every floor cell can be reached from every other. */
function connected(walls: boolean[], width: number): boolean {
  const start = walls.indexOf(false)
  if (start < 0) return false
  const seen = new Uint8Array(walls.length)
  seen[start] = 1
  const queue = [start]
  let count = 1
  while (queue.length) {
    const cell = queue.pop()!
    for (const next of [cell - width, cell + width, cell - 1, cell + 1]) {
      if (next < 0 || next >= walls.length || walls[next] || seen[next]) continue
      seen[next] = 1
      count++
      queue.push(next)
    }
  }
  return count === walls.filter((wall) => !wall).length
}

/** A room's walls, port and boxes, with the ball already in the port. */
export function layout(random: Random, level: Level): Room {
  const rules = ROOMS[level]
  const { width, height } = rules
  const walls = [...Array(width * height).keys()].map((cell) => {
    const row = Math.floor(cell / width)
    const col = cell % width
    return row === 0 || col === 0 || row === height - 1 || col === width - 1
  })
  const inside = () => (1 + random.int(height - 2)) * width + 1 + random.int(width - 2)
  // Wall pieces of 1 to 3 cells, straight or bent: corridors and corners; none that cuts the floor in two.
  for (let piece = random.between(...rules.walls); piece > 0; piece--) {
    const cells = [inside()]
    for (let length = random.between(1, 3); cells.length < length;) {
      const last = cells.at(-1)!
      const next = last + random.pick([-width, width, -1, 1])
      if (walls[next]) break
      cells.push(next)
    }
    const before = cells.map((cell) => walls[cell])
    cells.forEach((cell) => { walls[cell] = true })
    if (!connected(walls, width)) cells.forEach((cell, index) => { walls[cell] = before[index]! })
  }
  const taken = new Set<number>()
  const place = () => {
    for (;;) {
      const cell = inside()
      if (!walls[cell] && !taken.has(cell)) {
        taken.add(cell)
        return cell
      }
    }
  }
  const port = place()
  const boxes = [...Array(random.between(...rules.boxes))].map(place)
  return { width, height, walls, port, ball: port, boxes, player: place() }
}

/**
 * Works back from [solved], the ball in the port: pulls the ball and the boxes about, as far as
 * [limit] positions, and keeps the positions farthest back, as many pulls back as pushes forward.
 */
function farthest(solved: Room, limit: number): { room: Room; pushes: number }[] {
  const { width } = solved
  const offsets = [-width, width, -1, 1]
  const reach = new Uint8Array(solved.walls.length)
  const scratch = new Uint8Array(solved.walls.length)
  type State = { ball: number; boxes: number[]; player: number }
  const seen = new Set<string>()
  let frontier: State[] = []
  // The last push came from a cell beside the port, the player one further.
  for (const offset of offsets) {
    const from = solved.port - offset
    const player = from - offset
    if ([from, player].some((cell) => solved.walls[cell] || solved.boxes.includes(cell))) continue
    const blocked = blockedBy(solved, from, solved.boxes)
    const state = { ball: from, boxes: solved.boxes, player }
    const id = key(from, solved.boxes, walkable(solved, blocked, player, reach))
    if (!seen.has(id)) {
      seen.add(id)
      frontier.push(state)
    }
  }
  let depth = 1
  let last: { state: State; depth: number }[] = frontier.map((state) => ({ state, depth }))
  while (frontier.length && seen.size < limit) {
    const next: State[] = []
    for (const state of frontier) {
      const blocked = blockedBy(solved, state.ball, state.boxes)
      walkable(solved, blocked, state.player, reach)
      for (let piece = -1; piece < state.boxes.length; piece++) {
        const at = piece < 0 ? state.ball : state.boxes[piece]!
        for (const offset of offsets) {
          // A pull: the player beside the piece steps back, and the piece follows into its place.
          const stand = at + offset
          const back = stand + offset
          if (!reach[stand] || blocked[back]) continue
          const ball = piece < 0 ? stand : state.ball
          const boxes = piece < 0 ? state.boxes : state.boxes.map((cell, index) => index === piece ? stand : cell)
          const id = key(ball, boxes, walkable(solved, blockedBy(solved, ball, boxes), back, scratch))
          if (seen.has(id)) continue
          seen.add(id)
          next.push({ ball, boxes, player: back })
        }
      }
    }
    if (!next.length) break
    depth++
    frontier = next
    last = next.map((state) => ({ state, depth }))
  }
  return last.map(({ state, depth }) => ({ room: { ...solved, ball: state.ball, boxes: state.boxes, player: state.player }, pushes: depth }))
}

/** The room the editor lays: 8 × 8, walled round, 6 × 6 inside. */
export const EDITOR_SIZE = 8
const insideCells = () => [...Array(EDITOR_SIZE * EDITOR_SIZE).keys()].filter((cell) => {
  const row = Math.floor(cell / EDITOR_SIZE)
  const col = cell % EDITOR_SIZE
  return row > 0 && col > 0 && row < EDITOR_SIZE - 1 && col < EDITOR_SIZE - 1
})

/** An empty room for the editor: the port, the ball and the player in a row. */
export function emptyRoom(): Room {
  const size = EDITOR_SIZE
  const walls = [...Array(size * size).keys()].map((cell) => {
    const row = Math.floor(cell / size)
    const col = cell % size
    return row === 0 || col === 0 || row === size - 1 || col === size - 1
  })
  return { width: size, height: size, walls, port: 2 * size + 5, ball: 2 * size + 3, boxes: [], player: 2 * size + 1 }
}

/**
 * A room laid in the editor as a code (see [CodeWriter]): where the port, the ball and the player
 * are among the inside cells, then for every other inside cell floor, wall or box.
 */
export function layoutCode(room: Room): string {
  const writer = new CodeWriter()
  const free = insideCells()
  for (const cell of [room.port, room.ball, room.player]) {
    writer.write(free.indexOf(cell), free.length)
    free.splice(free.indexOf(cell), 1)
  }
  for (const cell of free) writer.write(room.walls[cell] ? 1 : room.boxes.includes(cell) ? 2 : 0, 3)
  return writer.code()
}

/** The room of a code from the editor, or undefined for any other seed. */
export function layoutOf(seed: string): Room | undefined {
  const reader = CodeReader.of(seed)
  if (!reader) return undefined
  const room = emptyRoom()
  const free = insideCells()
  const [port, ball, player] = [0, 0, 0].map(() => free.splice(reader.read(free.length), 1)[0]!)
  const boxes: number[] = []
  const walls = [...room.walls]
  for (const cell of free) {
    const kind = reader.read(3)
    if (kind === 1) walls[cell] = true
    if (kind === 2) boxes.push(cell)
  }
  return reader.done ? { ...room, walls, port: port!, ball: ball!, player: player!, boxes } : undefined
}

/**
 * The room for [seed] and [level], with the fewest pushes it takes: from rooms worked back from a
 * solved one, one far away that needs a box moved. Working back from one placement of the boxes
 * overstates the pushes where another would do, so the fewest are counted forward, for a few
 * candidates each layout.
 */
export function room(seed: string, level: Level): { room: Room; best: number } {
  const own = layoutOf(seed)
  if (own) return { room: own, best: fewestPushes(own) ?? 0 }
  const random = new Random(seed, `push|${level}`)
  const [min, max] = ROOMS[level].pushes
  let fallback: { room: Room; best: number } | undefined
  // The best of a few that fit: the more boxes have to be moved, the better the puzzle.
  let chosen: { room: Room; best: number; score: number } | undefined
  let fitting = 0
  // Fewer on the harder levels, whose rooms take longer to solve: a phone deals within a second.
  const enough = level === 'easy' ? 4 : 2
  for (let attempt = 0; attempt < 60 && fitting < enough; attempt++) {
    const candidates = random.shuffle(farthest(layout(random, level), 20_000)).slice(0, 3)
    for (const candidate of candidates) {
      if (candidate.pushes < min || fewestPushes(candidate.room, true) !== undefined) continue
      const solution = solve(candidate.room, false, 20_000)
      if (!solution) continue
      const found = { room: candidate.room, best: solution.pushes }
      if (solution.pushes >= min && solution.pushes <= max && solution.boxPushes >= ROOMS[level].boxPushes) {
        fitting++
        const score = solution.pushes + 3 * solution.boxPushes
        if (!chosen || score > chosen.score) chosen = { ...found, score }
        break
      }
      if (!fallback || solution.pushes > fallback.best) fallback = found
    }
  }
  if (chosen) return { room: chosen.room, best: chosen.best }
  // Not met in 40 layouts (no seed tried in the tests): the farthest found, or else the easiest kind.
  return fallback ?? room(seed + '+', level === 'hard' ? 'medium' : 'easy')
}
