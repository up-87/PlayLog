import { Buf } from './paint'
import {
  darkRoom, npcsHere, TILE, tileAt, VIEW_H, VIEW_W,
  type Block, type Drop, type Effect, type Foe, type Game, type Npc, type Shot,
} from './engine'

/**
 * Drawing an adventure game: the map in chunks painted once and kept, the things that move
 * drawn over it in order of depth, darkness, the bar at the top. What each thing looks like is
 * the game's own [Look].
 */
export const HUD_H = 16
export const SCREEN_W = VIEW_W
export const SCREEN_H = VIEW_H + HUD_H
const CHUNK = 16

export type Look = {
  /** The ground of the tile at [col], [row], painted at [x], [y] of [b]. */
  ground(b: Buf, g: Game, col: number, row: number, x: number, y: number): void
  /** What stands up from the tile (a tree, a roof): it may reach into the tile above. */
  tall?(b: Buf, g: Game, col: number, row: number, x: number, y: number): void
  /** Tiles drawn every frame over the kept map (flames, water, pegs that rise and fall). */
  live: string
  liveTile(context: CanvasRenderingContext2D, g: Game, char: string, col: number, row: number, x: number, y: number, t: number): void
  hero(context: CanvasRenderingContext2D, g: Game, x: number, y: number, t: number): void
  foe(context: CanvasRenderingContext2D, g: Game, foe: Foe, x: number, y: number, t: number): void
  npc(context: CanvasRenderingContext2D, g: Game, npc: Npc, x: number, y: number, t: number): void
  shot(context: CanvasRenderingContext2D, g: Game, shot: Shot, x: number, y: number, t: number): void
  drop(context: CanvasRenderingContext2D, g: Game, drop: Drop, x: number, y: number, t: number): void
  effect(context: CanvasRenderingContext2D, g: Game, effect: Effect, x: number, y: number, t: number): void
  block(context: CanvasRenderingContext2D, g: Game, block: Block, x: number, y: number): void
  hud(context: CanvasRenderingContext2D, g: Game, t: number): void
  /** Over everything (a scene's lightning, the light coming home). */
  over?(context: CanvasRenderingContext2D, g: Game, t: number): void
  /** The colour of the void outside a room. */
  void: string
  darkness: string
  /** How far the hero sees in a dark room. */
  sight(g: Game): number
}

type Kept = { canvas: HTMLCanvasElement; version: number }
const kept = new Map<string, Kept>()
let keptFor = ''

function chunkCanvas(look: Look, g: Game, cx: number, cy: number): HTMLCanvasElement {
  const id = `${g.uid}:${g.save.area}:${g.save.flags.length}`
  if (id.split(':').slice(0, 2).join(':') !== keptFor.split(':').slice(0, 2).join(':')) kept.clear()
  keptFor = id
  const k = `${g.save.area}:${cx},${cy}`
  const version = g.chunks[`${cx},${cy}`] ?? 0
  const have = kept.get(k)
  if (have && have.version === version) return have.canvas
  const size = CHUNK * TILE
  const b = new Buf(size, size)
  const col0 = cx * CHUNK
  const row0 = cy * CHUNK
  for (let row = 0; row < CHUNK; row++) for (let col = 0; col < CHUNK; col++) look.ground(b, g, col0 + col, row0 + row, col * TILE, row * TILE)
  if (look.tall) {
    // Tall things from a row or two below the chunk reach up into it.
    for (let row = -1; row < CHUNK + 2; row++) for (let col = -1; col <= CHUNK; col++) look.tall(b, g, col0 + col, row0 + row, col * TILE, row * TILE)
  }
  const canvas = b.canvas()
  kept.set(k, { canvas, version })
  if (kept.size > 80) kept.delete(kept.keys().next().value!)
  return canvas
}

/** Forgets every painted chunk (a game started anew, a look changed). */
export function forgetChunks() {
  kept.clear()
}

let darkCanvas: HTMLCanvasElement | undefined

export function drawWorld(context: CanvasRenderingContext2D, look: Look, g: Game, t: number) {
  context.save()
  context.fillStyle = look.void
  context.fillRect(0, 0, SCREEN_W, SCREEN_H)
  let shakeX = 0
  let shakeY = 0
  if (g.shake > 0) {
    shakeX = Math.round(Math.sin(t * 90) * 2)
    shakeY = Math.round(Math.cos(t * 70) * 2)
  }
  const camX = Math.round(g.camera.x) - shakeX
  const camY = Math.round(g.camera.y) - shakeY
  context.beginPath()
  context.rect(0, HUD_H, VIEW_W, VIEW_H)
  context.clip()
  context.translate(-camX, HUD_H - camY)
  const size = CHUNK * TILE
  const cols = g.tiles[0]?.length ?? 0
  const rows = g.tiles.length
  for (let cy = Math.max(0, Math.floor(camY / size)); cy <= Math.floor((camY + VIEW_H) / size); cy++) {
    for (let cx = Math.max(0, Math.floor(camX / size)); cx <= Math.floor((camX + VIEW_W) / size); cx++) {
      if (cx * CHUNK >= cols || cy * CHUNK >= rows) continue
      context.drawImage(chunkCanvas(look, g, cx, cy), cx * size, cy * size)
    }
  }
  // Tiles alive this frame.
  const c0 = Math.max(0, Math.floor(camX / TILE) - 1)
  const r0 = Math.max(0, Math.floor(camY / TILE) - 1)
  for (let row = r0; row <= Math.min(rows - 1, r0 + VIEW_H / TILE + 2); row++) {
    for (let col = c0; col <= Math.min(cols - 1, c0 + VIEW_W / TILE + 2); col++) {
      const char = tileAt(g, col, row)
      if (look.live.includes(char)) look.liveTile(context, g, char, col, row, col * TILE, row * TILE, t)
    }
  }
  // Things that move, the nearer (lower) over the farther.
  const things: { y: number; draw: () => void }[] = []
  for (const drop of g.drops) things.push({ y: drop.y - 4, draw: () => look.drop(context, g, drop, drop.x, drop.y, t) })
  for (const block of g.blocks) {
    const slide = block.slide ?? 0
    const x = (block.col - block.dx * slide) * TILE + TILE / 2
    const y = (block.row - block.dy * slide) * TILE + TILE / 2
    things.push({ y: y - 6, draw: () => look.block(context, g, block, x, y) })
  }
  for (const npc of npcsHere(g)) {
    const x = npc.at.col * TILE + TILE / 2
    const y = npc.at.row * TILE + TILE / 2
    things.push({ y, draw: () => look.npc(context, g, npc, x, y, t) })
  }
  for (const foe of g.foes) if (foe.hp > 0 || foe.def.boss) things.push({ y: foe.y, draw: () => look.foe(context, g, foe, foe.x, foe.y, t) })
  things.push({ y: g.save.y, draw: () => look.hero(context, g, g.save.x, g.save.y, t) })
  things.sort((a, b) => a.y - b.y)
  for (const thing of things) thing.draw()
  for (const bomb of g.bombsOut) look.shot(context, g, { x: bomb.x, y: bomb.y, vx: 0, vy: 0, kind: 'bomb' as never, life: bomb.fuse, mine: true, t: 0 }, bomb.x, bomb.y, t)
  for (const shot of g.shots) look.shot(context, g, shot, shot.x, shot.y, t)
  for (const effect of g.effects) look.effect(context, g, effect, effect.x, effect.y, t)
  context.restore()
  if (darkRoom(g) && g.phase !== 'fade') drawDark(context, look, g, camX, camY)
  if (g.phase === 'fade') {
    const k = g.fade < 0.5 ? g.fade * 2 : (1 - g.fade) * 2
    context.fillStyle = `rgba(0,0,0,${Math.min(1, k * 1.15).toFixed(3)})`
    context.fillRect(0, HUD_H, VIEW_W, VIEW_H)
  }
  look.over?.(context, g, t)
  look.hud(context, g, t)
}

function drawDark(context: CanvasRenderingContext2D, look: Look, g: Game, camX: number, camY: number) {
  darkCanvas ??= document.createElement('canvas')
  darkCanvas.width = VIEW_W
  darkCanvas.height = VIEW_H
  const dark = darkCanvas.getContext('2d')
  if (!dark) return
  dark.fillStyle = look.darkness
  dark.fillRect(0, 0, VIEW_W, VIEW_H)
  dark.globalCompositeOperation = 'destination-out'
  const holes = [{ x: g.save.x - camX, y: g.save.y - camY, r: look.sight(g) }]
  // Every lit flame in sight gives a little light of its own.
  const c0 = Math.floor(camX / TILE)
  const r0 = Math.floor(camY / TILE)
  for (let row = r0; row <= r0 + VIEW_H / TILE; row++) {
    for (let col = c0; col <= c0 + VIEW_W / TILE; col++) {
      if ('lF'.includes(tileAt(g, col, row))) holes.push({ x: col * TILE + 8 - camX, y: row * TILE + 8 - camY, r: 30 })
    }
  }
  for (const shot of g.shots) if (shot.kind === 'flame') holes.push({ x: shot.x - camX, y: shot.y - camY, r: 26 })
  for (const hole of holes) {
    // Hard rings of light, three steps, as an old screen would show it.
    for (const [r, a] of [[hole.r, 0.45], [hole.r * 0.8, 0.75], [hole.r * 0.6, 1]] as const) {
      dark.fillStyle = `rgba(0,0,0,${a})`
      dark.beginPath()
      for (let y = -r; y <= r; y += 2) {
        const w = Math.round(Math.sqrt(Math.max(0, r * r - y * y)) / 2) * 2
        dark.rect(Math.round(hole.x - w), Math.round(hole.y + y), w * 2, 2)
      }
      dark.fill()
    }
  }
  dark.globalCompositeOperation = 'source-over'
  context.drawImage(darkCanvas, 0, HUD_H)
}
