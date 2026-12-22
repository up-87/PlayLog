import type { Level as Difficulty } from '../registry'
import { moveBody, TILE, type Body } from '../retro/platform'

/*
 * Leaf Leap: a sprout runs and jumps through levels twelve tiles high, left to right, to the goal
 * flag. A level is rows of characters, one a tile:
 *   .  air            #  ground        B  brick        =  ledge (stood on from above only)
 *   ?  coin box       !  heart box     U  used box     x  crumbling block
 *   ^  spikes         o  coin          S  spring       C  checkpoint      G  goal flag
 *   P  start          e  beetle        h  hedgehog     b  bird
 *   M  platform moving sideways        V  platform moving up and down
 */

export const ROWS = 12
export const SCREEN_W = 320
export const SCREEN_H = ROWS * TILE
export const STEP = 1 / 60

export const PHYS = {
  run: 115, accel: 900, airAccel: 650, friction: 1100,
  jump: 345, gravity: 950, fall: 420, cut: 0.45, spring: 500, stomp: 230,
  coyote: 0.1, buffer: 0.12,
}
const TIME = 240
export const MOVER_ALONG = 10
export const MOVER_UP = 5

export type Input = { x: number; jump: boolean; jumpHeld: boolean }

export type EnemyKind = 'beetle' | 'hedgehog' | 'bird'
export type Enemy = { kind: EnemyKind; body: Body; dir: -1 | 1; alive: boolean; squashed: number; home: { x: number; y: number }; phase: number }
export type Mover = { x: number; y: number; vx: number; vy: number; from: number; to: number; vertical: boolean; dx: number; dy: number }
export type Pop = { x: number; y: number; t: number; kind: 'coin' | 'heart' | 'dust' | 'star' | 'points'; value?: number }

export type Phase = 'play' | 'dying' | 'cleared' | 'over' | 'won'

export type Game = {
  difficulty: Difficulty
  /** Which built-in level (or -1 for one laid in the editor). */
  index: number
  w: number
  tiles: string[][]
  /** Crumbling blocks: tile index → seconds stood on (>0), or seconds until it is back (<0). */
  crumbles: Map<number, number>
  player: Body & { facing: -1 | 1; coyote: number; buffer: number; hurt: number; health: number; jumping: boolean; ridden?: Mover }
  start: { x: number; y: number }
  /** The column of the goal flag: running past it clears the level. */
  goal: number
  checkpoint?: { x: number; y: number; col: number }
  enemies: Enemy[]
  movers: Mover[]
  pops: Pop[]
  camera: number
  time: number
  clock: number
  phase: Phase
  phaseTime: number
  lives: number
  score: number
  coins: number
  /** One-off sounds for the page to play. */
  sounds: string[]
  /** Endless lives, no clock: a level tried out from the editor. */
  trial: boolean
}

export const HEALTH: Record<Difficulty, number> = { easy: 3, medium: 2, hard: 1 }
export const LIVES: Record<Difficulty, number> = { easy: 5, medium: 3, hard: 3 }

const SOLID = new Set(['#', 'B', '?', '!', 'U', 'x'])

export function parseRows(rows: readonly string[]): string[][] {
  const w = Math.max(...rows.map(row => row.length))
  return Array.from({ length: ROWS }, (_, r) => Array.from({ length: w }, (_, c) => rows[r]?.[c] ?? '.'))
}

export type Carry = { score: number; lives: number; coins: number }

export function newGame(rows: readonly string[], difficulty: Difficulty, index: number, carry?: Carry, trial = false): Game {
  const tiles = parseRows(rows)
  const w = tiles[0]!.length
  let start = { x: 2 * TILE, y: 10 * TILE }
  const enemies: Enemy[] = []
  const movers: Mover[] = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < w; c++) {
      const char = tiles[r]![c]!
      const x = c * TILE + TILE / 2
      const y = (r + 1) * TILE
      if (char === 'P') {
        start = { x, y }
        tiles[r]![c] = '.'
      } else if (char === 'e' || char === 'h' || char === 'b') {
        const kind = ({ e: 'beetle', h: 'hedgehog', b: 'bird' } as const)[char]
        enemies.push({ kind, body: { x, y, hw: 6, h: kind === 'bird' ? 10 : 11, vx: 0, vy: 0, ground: false, wall: 0, ceiling: false }, dir: -1, alive: true, squashed: 0, home: { x, y }, phase: c })
        tiles[r]![c] = '.'
      } else if (char === 'M' || char === 'V') {
        const vertical = char === 'V'
        // A platform two tiles wide, its top at the top of the tile: it goes ten tiles along (five up), stopped early by anything solid.
        const left = c * TILE
        const top = r * TILE
        let to = vertical ? top - MOVER_UP * TILE : left + MOVER_ALONG * TILE
        if (!vertical) for (let k = 2; k <= MOVER_ALONG + 1; k++) if (SOLID.has(tiles[r]![c + k] ?? '#')) { to = left + (k - 2) * TILE; break }
        if (vertical) for (let k = 1; k <= MOVER_UP; k++) if (SOLID.has(tiles[r - k]?.[c] ?? '#') || SOLID.has(tiles[r - k]?.[c + 1] ?? '#')) { to = top - (k - 1) * TILE; break }
        movers.push({ x: left, y: top, vx: vertical ? 0 : 40, vy: vertical ? -32 : 0, from: vertical ? top : left, to, vertical, dx: 0, dy: 0 })
        tiles[r]![c] = '.'
      }
    }
  }
  const health = HEALTH[difficulty]
  const goal = Math.min(...tiles.map(row => row.indexOf('G')).filter(col => col >= 0))
  return {
    difficulty, index, w, tiles, crumbles: new Map(), enemies, movers, pops: [],
    player: { x: start.x, y: start.y, hw: 5, h: 14, vx: 0, vy: 0, ground: false, wall: 0, ceiling: false, facing: 1, coyote: 0, buffer: 0, hurt: 0, health, jumping: false },
    start, goal, camera: 0, time: 0, clock: TIME, phase: 'play', phaseTime: 0,
    lives: carry?.lives ?? LIVES[difficulty], score: carry?.score ?? 0, coins: carry?.coins ?? 0, sounds: [], trial,
  }
}

const tileAt = (game: Game, col: number, row: number) => (row < 0 ? '.' : row >= ROWS || col < 0 || col >= game.w ? (col < 0 || col >= game.w ? '#' : '.') : game.tiles[row]![col]!)

function solidAt(game: Game, col: number, row: number): boolean {
  const char = tileAt(game, col, row)
  if (char === 'x') return (game.crumbles.get(row * game.w + col) ?? 0) >= 0
  return SOLID.has(char)
}
const ledgeAt = (game: Game, col: number, row: number) => tileAt(game, col, row) === '='

/** Platforms that move: a body coming down onto one's top stands on it. */
function onMover(game: Game, body: Body, before: number): Mover | undefined {
  if (body.vy < 0) return undefined
  for (const mover of game.movers) {
    if (body.x + body.hw <= mover.x || body.x - body.hw >= mover.x + 2 * TILE) continue
    if (before <= mover.y + 1 && body.y >= mover.y) return mover
  }
  return undefined
}

function overlap(a: Body, b: Body) {
  return Math.abs(a.x - b.x) < a.hw + b.hw && a.y - a.h < b.y && b.y - b.h < a.y
}

function addScore(game: Game, points: number, x: number, y: number) {
  game.score += points
  game.pops.push({ x, y, t: 0, kind: 'points', value: points })
}

function takeCoin(game: Game, x: number, y: number) {
  game.coins++
  game.score += 10
  game.sounds.push('coin')
  game.pops.push({ x, y, t: 0, kind: 'coin' })
  if (game.coins % 50 === 0) {
    game.lives++
    game.sounds.push('heart')
  }
}

function hurt(game: Game) {
  const p = game.player
  if (p.hurt > 0 || game.phase !== 'play') return
  p.health--
  if (p.health <= 0) return die(game)
  p.hurt = 1.4
  p.vy = -200
  p.vx = -p.facing * 120
  game.sounds.push('hurt')
}

function die(game: Game) {
  if (game.phase !== 'play') return
  game.phase = 'dying'
  game.phaseTime = 0
  game.player.vy = -300
  game.player.vx = 0
  game.sounds.push('fall')
}

/** Back to the last flag after a life is lost: health full, enemies back where they were (those squashed stay squashed). */
function respawn(game: Game) {
  const p = game.player
  const at = game.checkpoint ?? game.start
  Object.assign(p, { x: at.x, y: at.y, vx: 0, vy: 0, hurt: 1, health: HEALTH[game.difficulty], jumping: false, ridden: undefined })
  for (const enemy of game.enemies) {
    if (enemy.squashed) continue
    enemy.alive = true
    Object.assign(enemy.body, { x: enemy.home.x, y: enemy.home.y, vx: 0, vy: 0 })
  }
  game.clock = Math.max(game.clock, 100)
  game.phase = 'play'
  game.camera = Math.max(0, p.x - SCREEN_W / 3)
}

export function step(game: Game, input: Input) {
  const dt = STEP
  game.time += dt
  game.phaseTime += dt
  for (const pop of game.pops) pop.t += dt
  game.pops = game.pops.filter(pop => pop.t < 0.8)

  if (game.phase === 'dying') {
    const p = game.player
    p.vy += PHYS.gravity * dt
    p.y += p.vy * dt
    if (game.phaseTime > 1.6) {
      if (game.trial) respawn(game)
      else {
        game.lives--
        if (game.lives <= 0) {
          game.phase = 'over'
          game.sounds.push('alarm')
        } else respawn(game)
      }
    }
    return
  }
  if (game.phase !== 'play') return

  if (!game.trial) {
    game.clock -= dt
    if (game.clock <= 0) {
      game.clock = 0
      return die(game)
    }
  }

  moveMovers(game, dt)
  stepCrumbles(game, dt)
  stepPlayer(game, input, dt)
  if (game.phase !== 'play') return
  stepEnemies(game, dt)
  // The camera keeps the sprout in the left third while running on, and never shows past the ends.
  const want = game.player.x - SCREEN_W * 0.4
  game.camera = Math.max(0, Math.min(game.w * TILE - SCREEN_W, game.camera + (want - game.camera) * Math.min(1, dt * 8)))
}

function moveMovers(game: Game, dt: number) {
  for (const m of game.movers) {
    const bx = m.x
    const by = m.y
    if (m.vertical) {
      m.y += m.vy * dt
      if (m.y <= m.to) { m.y = m.to; m.vy = Math.abs(m.vy) }
      if (m.y >= m.from) { m.y = m.from; m.vy = -Math.abs(m.vy) }
    } else {
      m.x += m.vx * dt
      if (m.x >= m.to) { m.x = m.to; m.vx = -Math.abs(m.vx) }
      if (m.x <= m.from) { m.x = m.from; m.vx = Math.abs(m.vx) }
    }
    m.dx = m.x - bx
    m.dy = m.y - by
  }
}

function stepCrumbles(game: Game, dt: number) {
  for (const [at, t] of game.crumbles) {
    if (t > 0) {
      const next = t + dt
      if (next > 0.45) {
        game.crumbles.set(at, -4)
        game.pops.push({ x: (at % game.w) * TILE + 8, y: Math.floor(at / game.w) * TILE + 8, t: 0, kind: 'dust' })
        game.sounds.push('push')
      } else game.crumbles.set(at, next)
    } else {
      const next = t + dt
      // Back only when nothing stands in its place.
      const col = at % game.w
      const row = Math.floor(at / game.w)
      const p = game.player
      const inside = Math.abs(p.x - (col * TILE + 8)) < 8 + p.hw && p.y > row * TILE && p.y - p.h < (row + 1) * TILE
      if (next >= 0 && !inside) game.crumbles.delete(at)
      else game.crumbles.set(at, Math.min(next, -0.01))
    }
  }
}

function stepPlayer(game: Game, input: Input, dt: number) {
  const p = game.player
  if (p.hurt > 0) p.hurt -= dt
  // Carried by the platform stood on.
  if (p.ridden) {
    p.x += p.ridden.dx
    p.y = p.ridden.y
  }
  const steer = p.hurt > 1.1 ? 0 : input.x
  if (steer) {
    p.facing = steer > 0 ? 1 : -1
    const accel = p.ground || p.ridden ? PHYS.accel : PHYS.airAccel
    p.vx += steer * accel * dt
    if (Math.abs(p.vx) > PHYS.run) p.vx = Math.sign(p.vx) * PHYS.run
  } else if (p.ground || p.ridden) {
    const slow = PHYS.friction * dt
    p.vx = Math.abs(p.vx) <= slow ? 0 : p.vx - Math.sign(p.vx) * slow
  }
  const standing = p.ground || !!p.ridden
  p.coyote = standing ? PHYS.coyote : Math.max(0, p.coyote - dt)
  p.buffer = input.jump ? PHYS.buffer : Math.max(0, p.buffer - dt)
  if (p.buffer > 0 && p.coyote > 0) {
    p.vy = -PHYS.jump
    p.buffer = 0
    p.coyote = 0
    p.jumping = true
    p.ridden = undefined
    game.sounds.push('jump')
  }
  if (p.jumping && !input.jumpHeld && p.vy < 0) {
    p.vy *= PHYS.cut
    p.jumping = false
  }
  if (p.vy >= 0) p.jumping = false
  if (!p.ridden) p.vy = Math.min(PHYS.fall, p.vy + PHYS.gravity * dt)

  const before = p.y
  const vyBefore = p.vy
  if (p.ridden) {
    p.vy = 0
    const keep = p.ridden
    moveBody(p, dt, (c, r) => solidAt(game, c, r), (c, r) => ledgeAt(game, c, r))
    p.y = keep.y
    p.ground = true
    // Walked off its end?
    if (p.x + p.hw <= keep.x || p.x - p.hw >= keep.x + 2 * TILE) p.ridden = undefined
  } else {
    moveBody(p, dt, (c, r) => solidAt(game, c, r), (c, r) => ledgeAt(game, c, r))
    const mover = onMover(game, p, before)
    if (mover) {
      p.ridden = mover
      p.y = mover.y
      p.vy = 0
      p.ground = true
    }
  }
  if (p.x - p.hw < 0) {
    p.x = p.hw
    p.vx = 0
  }

  // Bumped a box from below.
  if (p.ceiling && vyBefore < 0) {
    const row = Math.floor((p.y - p.h - 1) / TILE)
    const col = Math.floor(p.x / TILE)
    for (const c of [col, Math.floor((p.x - p.hw + 1) / TILE), Math.floor((p.x + p.hw - 1) / TILE)]) {
      const char = tileAt(game, c, row)
      if (char === '?' || char === '!') {
        game.tiles[row]![c] = 'U'
        if (char === '?') takeCoin(game, c * TILE + 8, row * TILE - 4)
        else {
          p.health = Math.min(HEALTH[game.difficulty] + 1, p.health + 1)
          game.pops.push({ x: c * TILE + 8, y: row * TILE - 4, t: 0, kind: 'heart' })
          game.sounds.push('heart')
        }
        break
      }
      if (char === 'B' || char === 'U') {
        game.sounds.push('hit')
        break
      }
    }
  }

  // Standing on crumbling blocks starts them going.
  if (p.ground && !p.ridden) {
    const row = Math.floor((p.y + 1) / TILE)
    for (const c of [Math.floor((p.x - p.hw + 0.5) / TILE), Math.floor((p.x + p.hw - 0.5) / TILE)]) {
      if (tileAt(game, c, row) === 'x' && !game.crumbles.has(row * game.w + c)) game.crumbles.set(row * game.w + c, 0.001)
    }
  }

  // What the sprout touches: coins, springs, spikes, flags.
  const top = Math.floor((p.y - p.h) / TILE)
  const bottom = Math.floor((p.y - 0.5) / TILE)
  for (let r = top; r <= bottom; r++) {
    for (let c = Math.floor((p.x - p.hw) / TILE); c <= Math.floor((p.x + p.hw - 0.01) / TILE); c++) {
      const char = tileAt(game, c, r)
      if (char === 'o') {
        game.tiles[r]![c] = '.'
        takeCoin(game, c * TILE + 8, r * TILE + 8)
      } else if (char === '^' && p.y > r * TILE + 8) hurt(game)
      else if (char === 'S' && p.vy >= 0 && p.y >= r * TILE + 8) {
        p.vy = -PHYS.spring
        p.jumping = false
        p.y = r * TILE + 8
        game.sounds.push('dash')
      } else if (char === 'C' && game.checkpoint?.col !== c) {
        game.checkpoint = { x: c * TILE + 8, y: (r + 1) * TILE, col: c }
        game.sounds.push('save')
        game.pops.push({ x: c * TILE + 8, y: r * TILE, t: 0, kind: 'star' })
      }
    }
  }
  if (p.x >= game.goal * TILE + 6) {
    clear(game)
    return
  }
  if (p.y - p.h > SCREEN_H + 8) die(game)
}

function clear(game: Game) {
  game.phase = 'cleared'
  game.phaseTime = 0
  if (!game.trial) {
    const bonus = Math.ceil(game.clock) * 5
    game.score += bonus
  }
  game.sounds.push('item')
}

function stepEnemies(game: Game, dt: number) {
  const p = game.player
  for (const enemy of game.enemies) {
    if (!enemy.alive) {
      if (enemy.squashed > 0) enemy.squashed += dt
      continue
    }
    const b = enemy.body
    // Far off screen, they wait.
    if (Math.abs(b.x - p.x) > SCREEN_W) continue
    if (enemy.kind === 'bird') {
      enemy.phase += dt
      b.x += enemy.dir * 30 * dt
      if (Math.abs(b.x - enemy.home.x) > 3 * TILE) {
        enemy.dir = b.x > enemy.home.x ? -1 : 1
        b.x = enemy.home.x + Math.sign(b.x - enemy.home.x) * 3 * TILE
      }
      b.y = enemy.home.y + Math.sin(enemy.phase * 2.2) * 10
    } else {
      const speed = enemy.kind === 'beetle' ? 28 : 22
      b.vx = enemy.dir * speed
      b.vy = Math.min(PHYS.fall, b.vy + PHYS.gravity * dt)
      moveBody(b, dt, (c, r) => solidAt(game, c, r), (c, r) => ledgeAt(game, c, r))
      // Turn at walls, and at the edge of a drop.
      const ahead = Math.floor((b.x + enemy.dir * (b.hw + 2)) / TILE)
      const below = Math.floor((b.y + 2) / TILE)
      if (b.wall || (b.ground && !solidAt(game, ahead, below) && !ledgeAt(game, ahead, below))) enemy.dir = enemy.dir === 1 ? -1 : 1
      if (b.y > SCREEN_H + 20) enemy.alive = false
    }
    if (game.phase !== 'play' || !overlap(p, b)) continue
    const fromAbove = p.vy > 0 && p.y - b.y < 0 && p.y - (b.y - b.h) < 8
    if (fromAbove && enemy.kind !== 'hedgehog') {
      enemy.alive = false
      enemy.squashed = 0.001
      p.vy = -PHYS.stomp
      p.jumping = true
      addScore(game, 50, b.x, b.y - b.h)
      game.sounds.push('kill')
    } else hurt(game)
  }
}

/** What the page carries from one level to the next. */
export const carryOf = (game: Game): Carry => ({ score: game.score, lives: game.lives, coins: game.coins })

// ---- Levels laid in the editor ----

export const MAX_COLS = 200
export const MIN_COLS = 24
export const TILE_CHARS = '.#B=?!x^oSCGPehbMV'

export type Problem = 'start' | 'goal' | 'chars'

export function problems(rows: readonly string[]): Problem[] {
  const out: Problem[] = []
  const all = rows.join('')
  if ((all.match(/P/g) ?? []).length !== 1) out.push('start')
  if (!all.includes('G')) out.push('goal')
  if ([...all].some(char => !TILE_CHARS.includes(char) && char !== 'U')) out.push('chars')
  return out
}

/** A level as text to share: LL1:<rows, runs of a tile written as the tile and how many>:<name>. */
export function levelText(name: string, rows: readonly string[]): string {
  const packed = rows.map(row => row.replace(/(.)\1*/g, run => (run.length > 2 ? `${run[0]}${run.length}` : run))).join('|')
  return `LL1:${packed}:${name.replace(/[\s:]+/g, ' ').trim()}`
}

export function parseLevelText(text: string): { name: string; rows: string[] } | undefined {
  const match = /^LL1:([^:]*):(.*)$/s.exec(text.trim())
  if (!match) return undefined
  const packed = match[1]!.replace(/\s+/g, '').split('|')
  if (packed.length !== ROWS) return undefined
  const rows = packed.map(row => row.replace(/(\D)(\d+)/g, (_, char: string, n: string) => char.repeat(Math.min(MAX_COLS, Number(n)))))
  if (rows.some(row => row.length > MAX_COLS || [...row].some(char => !TILE_CHARS.includes(char)))) return undefined
  const w = Math.max(...rows.map(row => row.length))
  return { name: match[2]!.trim().slice(0, 40), rows: rows.map(row => row.padEnd(w, '.')) }
}

export type SavedLevel = { id: string; name: string; rows: string[]; at: number }
const LEVEL_KEY = 'playlog.leap.level.'

export function savedLevels(): SavedLevel[] {
  const out: SavedLevel[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(LEVEL_KEY)) continue
      const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Omit<SavedLevel, 'id'> | null
      if (kept && typeof kept.name === 'string' && Array.isArray(kept.rows) && kept.rows.length === ROWS) out.push({ id: key.slice(LEVEL_KEY.length), name: kept.name, rows: kept.rows, at: kept.at ?? 0 })
    }
  } catch {
    // Nothing kept.
  }
  return out.sort((a, b) => b.at - a.at)
}

export function keepLevel(name: string, rows: readonly string[], id?: string): string {
  const key = id ?? `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  try {
    localStorage.setItem(LEVEL_KEY + key, JSON.stringify({ name, rows, at: Date.now() }))
  } catch {
    // Not kept.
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

/** A fresh level for the editor: ground, the start and the goal. */
export function blankRows(cols = 60): string[] {
  return Array.from({ length: ROWS }, (_, r) => {
    if (r >= 10) return '#'.repeat(cols)
    if (r === 9) return `..P${'.'.repeat(cols - 6)}G..`
    return '.'.repeat(cols)
  })
}
