import type { Actor } from './cine'
import { Buf } from './paint'
import {
  area, darkRoom, npcsHere, setViewCols, TILE, tileAt, VIEW_H, VIEW_W,
  type Block, type Drop, type Effect, type Foe, type Game, type Npc, type Shot,
} from './engine'

/**
 * Drawing an adventure game: the map in chunks painted once and kept, the things that move
 * drawn over it in order of depth, darkness, the bar at the top. What each thing looks like is
 * the game's own [Look].
 */
export const HUD_H = 16
export let SCREEN_W = VIEW_W
export const SCREEN_H = VIEW_H + HUD_H

/**
 * The screen's width for a window [room] pixels wide at the screen's scale: as many columns as fit,
 * from 16 (the old square screen) to 32 (a wide full screen, with room to spare).
 */
export function fitScreen(room: number) {
  setViewCols(Math.min(32, Math.max(16, Math.floor(room / TILE))))
  SCREEN_W = VIEW_W
  return SCREEN_W
}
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
  /** The shadow a tile throws on the ground (Buf.shade), painted after all the ground. */
  shadow?(b: Buf, g: Game, col: number, row: number, x: number, y: number): void
  /** A cut scene's stand-in (quest/cine.ts). */
  actor?(context: CanvasRenderingContext2D, g: Game, actor: Actor, x: number, y: number, t: number): void
  /** Lights in the world this frame, added over everything as a soft glow. */
  lights?(g: Game, t: number): Light[]
  /** The colour of the place and the hour: laid over the view, and a darkening at its edges. */
  grade?(g: Game, t: number): Grade | undefined
  /** Over the things of the world, in world space: drifting leaves, motes, sparks. */
  ambient?(context: CanvasRenderingContext2D, g: Game, t: number): void
  /** Over the world in view space, under the darkness: cloud shadows, rain, scan lines. */
  sky?(context: CanvasRenderingContext2D, g: Game, t: number): void
}

export type Light = { x: number; y: number; r: number; color: string; k?: number }
export type Grade = { multiply?: string; screen?: string; overlay?: string; vignette?: number }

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
  // Shadows thrown down and to the right, by things up to two tiles off the chunk too.
  if (look.shadow) for (let row = -2; row < CHUNK; row++) for (let col = -2; col < CHUNK; col++) look.shadow(b, g, col0 + col, row0 + row, col * TILE, row * TILE)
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
  for (const actor of g.cine?.actors ?? []) things.push({ y: actor.y, draw: () => look.actor?.(context, g, actor, actor.x, actor.y, t) })
  things.sort((a, b) => a.y - b.y)
  for (const thing of things) thing.draw()
  for (const bomb of g.bombsOut) look.shot(context, g, { x: bomb.x, y: bomb.y, vx: 0, vy: 0, kind: 'bomb' as never, life: bomb.fuse, mine: true, t: 0 }, bomb.x, bomb.y, t)
  for (const shot of g.shots) look.shot(context, g, shot, shot.x, shot.y, t)
  for (const effect of g.effects) look.effect(context, g, effect, effect.x, effect.y, t)
  look.ambient?.(context, g, t)
  dimOthers(context, look, g, camX, camY)
  context.restore()
  context.save()
  context.beginPath()
  context.rect(0, HUD_H, VIEW_W, VIEW_H)
  context.clip()
  look.sky?.(context, g, t)
  const lights = look.lights?.(g, t) ?? []
  if (darkRoom(g) && g.phase !== 'fade') drawDark(context, look, g, camX, camY)
  // The place's colour first, then the lights over it in their own colour, the edges last.
  const grade = look.grade?.(g, t)
  if (grade) drawGrade(context, grade)
  drawLights(context, lights, camX, camY)
  if (grade?.vignette) context.drawImage(vignette(grade.vignette), 0, HUD_H)
  context.restore()
  drawCine(context, g)
  if (g.phase === 'fade') {
    const k = g.fade < 0.5 ? g.fade * 2 : (1 - g.fade) * 2
    context.fillStyle = `rgba(0,0,0,${Math.min(1, k * 1.15).toFixed(3)})`
    context.fillRect(0, HUD_H, VIEW_W, VIEW_H)
  }
  look.over?.(context, g, t)
  look.hud(context, g, t)
}

/**
 * A wide view shows more than the room the hero is in: the rooms beside it stay in sight but dim,
 * the way a lamp lights one room of a house (both rooms while the view slides between them).
 */
function dimOthers(context: CanvasRenderingContext2D, look: Look, g: Game, camX: number, camY: number) {
  if (area(g).open) return
  const r = g.rooms[g.room]
  if (!r) return
  let { c0, r0, c1, r1 } = r
  const was = g.shift?.fromRoom !== undefined ? g.rooms[g.shift.fromRoom] : undefined
  if (was && g.phase === 'shift') { c0 = Math.min(c0, was.c0); r0 = Math.min(r0, was.r0); c1 = Math.max(c1, was.c1); r1 = Math.max(r1, was.r1) }
  const x0 = c0 * TILE
  const y0 = r0 * TILE
  const x1 = (c1 + 1) * TILE
  const y1 = (r1 + 1) * TILE
  if (x0 <= camX && y0 <= camY && x1 >= camX + VIEW_W && y1 >= camY + VIEW_H) return
  context.fillStyle = look.void
  context.globalAlpha = 0.74
  const L = camX - 2
  const T = camY - 2
  const R = camX + VIEW_W + 2
  const B = camY + VIEW_H + 2
  if (y0 > T) context.fillRect(L, T, R - L, y0 - T)
  if (y1 < B) context.fillRect(L, y1, R - L, B - y1)
  if (x0 > L) context.fillRect(L, Math.max(T, y0), x0 - L, Math.min(B, y1) - Math.max(T, y0))
  if (x1 < R) context.fillRect(x1, Math.max(T, y0), R - x1, Math.min(B, y1) - Math.max(T, y0))
  context.globalAlpha = 1
}

// ── Light and colour ────────────────────────────────────────────────────────

const glows = new Map<string, HTMLCanvasElement>()

/** A round glow in stepped rings, as an old screen would show light. */
function glow(color: string, r: number): HTMLCanvasElement {
  const radius = Math.max(4, Math.round(r / 4) * 4)
  const key = `${color}:${radius}`
  let canvas = glows.get(key)
  if (canvas) return canvas
  canvas = document.createElement('canvas')
  canvas.width = canvas.height = radius * 2
  const c = canvas.getContext('2d')
  if (c) {
    c.fillStyle = color
    for (const [k, a] of [[1, 0.16], [0.75, 0.2], [0.5, 0.26], [0.28, 0.34]] as const) {
      c.globalAlpha = a
      c.beginPath()
      const rr = radius * k
      for (let y = -rr; y <= rr; y += 2) {
        const w = Math.round(Math.sqrt(Math.max(0, rr * rr - y * y)) / 2) * 2
        c.rect(radius - w, radius + y, w * 2, 2)
      }
      c.fill()
    }
  }
  glows.set(key, canvas)
  return canvas
}

function drawLights(context: CanvasRenderingContext2D, lights: Light[], camX: number, camY: number) {
  if (!lights.length) return
  context.globalCompositeOperation = 'lighter'
  for (const light of lights) {
    const x = light.x - camX
    const y = light.y - camY + HUD_H
    if (x < -light.r || y < HUD_H - light.r || x > VIEW_W + light.r || y > SCREEN_H + light.r) continue
    const canvas = glow(light.color, light.r)
    context.globalAlpha = light.k ?? 1
    context.drawImage(canvas, Math.round(x - canvas.width / 2), Math.round(y - canvas.height / 2))
  }
  context.globalAlpha = 1
  context.globalCompositeOperation = 'source-over'
}

const vignettes = new Map<number, HTMLCanvasElement>()

/** The view's edges darkened softly. */
function vignette(k: number): HTMLCanvasElement {
  const key = Math.round(k * 20) * 1000 + VIEW_W
  let canvas = vignettes.get(key)
  if (canvas) return canvas
  canvas = document.createElement('canvas')
  canvas.width = VIEW_W
  canvas.height = VIEW_H
  const c = canvas.getContext('2d')
  if (c) {
    const image = c.createImageData(VIEW_W, VIEW_H)
    for (let y = 0; y < VIEW_H; y++) {
      for (let x = 0; x < VIEW_W; x++) {
        const dx = (x - VIEW_W / 2) / (VIEW_W / 2)
        const dy = (y - VIEW_H / 2) / (VIEW_H / 2)
        const d = Math.max(0, Math.sqrt(dx * dx * 0.8 + dy * dy) - 0.55) / 0.6
        const level = Math.min(1, d) * Math.round(k * 20) / 20
        // Smooth, eased in: a dither here crawled over the ground at the edges like sand.
        image.data[(y * VIEW_W + x) * 4 + 3] = Math.round(Math.min(1, level * level * (3 - 2 * level)) * 200)
      }
    }
    c.putImageData(image, 0, 0)
  }
  vignettes.set(key, canvas)
  return canvas
}

function drawGrade(context: CanvasRenderingContext2D, grade: Grade) {
  for (const [mode, color] of [['multiply', grade.multiply], ['screen', grade.screen], ['overlay', grade.overlay]] as const) {
    if (!color) continue
    context.globalCompositeOperation = mode
    context.fillStyle = color
    context.fillRect(0, HUD_H, VIEW_W, VIEW_H)
  }
  context.globalCompositeOperation = 'source-over'
}

/** A cut scene's bars, fade and flash. */
function drawCine(context: CanvasRenderingContext2D, g: Game) {
  const c = g.cine
  const bars = c?.bars ?? (g.scene ? 1 : 0)
  if (c?.dark) {
    context.fillStyle = `rgba(0,0,0,${c.dark.toFixed(3)})`
    context.fillRect(0, HUD_H, VIEW_W, VIEW_H)
  }
  if (c?.flash) {
    context.fillStyle = `rgba(255,255,255,${Math.min(1, c.flash).toFixed(3)})`
    context.fillRect(0, HUD_H, VIEW_W, VIEW_H)
  }
  if (bars > 0) {
    const h = Math.round(20 * bars)
    context.fillStyle = '#000000'
    context.fillRect(0, HUD_H, VIEW_W, h)
    context.fillRect(0, SCREEN_H - h, VIEW_W, h)
  }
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
