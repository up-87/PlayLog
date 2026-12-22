import { hash, stamp } from '../retro/gfx'
import { MAX_H, MAX_W, type Dir, type Level } from './logic'

/** The screen: room for the biggest level, 16 pixels a tile. */
export const T = 16
export const W = MAX_W * T
export const H = MAX_H * T

/** What the screen shows besides the level: where the worker and the crate moving are drawn (between tiles while they move). */
export type Scene = {
  level: Level
  crates: { x: number; y: number }[]
  worker: { x: number; y: number }
  facing: Dir
  /** Whether the worker is pushing (arms out) or walking, and how far into the step (for the legs). */
  pushing: boolean
  stride: number
  /** A cheer once solved: the crates glow. */
  solved: boolean
  time: number
}

/** Where the level sits on the screen, in the middle, and how much it is enlarged: twice where a small one fits. */
export function offsetOf(level: Level) {
  const z = level.w * 2 <= MAX_W && level.h * 2 <= MAX_H ? 2 : 1
  return { x: Math.floor((W / z - level.w * T) / 2), y: Math.floor((H / z - level.h * T) / 2), z }
}

const PAL = {
  outside: '#1c1a24',
  floorA: '#5b5f6b', floorB: '#555965', floorLine: '#4a4e59', floorDot: '#666a77',
  brick: '#8c4a3a', brickDark: '#6a3428', brickLight: '#a8604c', mortar: '#3a2a28', wallTop: '#b87862',
  spot: '#ffd23f', spotDark: '#b8901c',
}

const CRATE = [
  'kkkkkkkkkkkkkk',
  'kwwwwwwwwwwwwk',
  'kwbbbbbbbbbbwk',
  'kwbwwbbbbwwbwk',
  'kwbbwwbbwwbbwk',
  'kwbbbwwwwbbbwk',
  'kwbbbbwwbbbbwk',
  'kwbbbbwwbbbbwk',
  'kwbbbwwwwbbbwk',
  'kwbbwwbbwwbbwk',
  'kwbwwbbbbwwbwk',
  'kwbbbbbbbbbbwk',
  'kwwwwwwwwwwwwk',
  'kkkkkkkkkkkkkk',
]
const CRATE_COLORS = { k: '#2a1a10', w: '#c8843c', b: '#8a5424' }
const CRATE_ON = { k: '#2a1a10', w: '#ffd23f', b: '#3aa860' }
const CRATE_GLOW = { k: '#2a1a10', w: '#fff3a8', b: '#5ad880' }

/** The worker: a cap, a jacket, boots; facing down, up and to the side (mirrored for left). */
const WORKER: Record<'d' | 'u' | 's', string[][]> = {
  d: [[
    '....yyyy....',
    '...yyyyyy...',
    '..yyyyyyyy..',
    '...ssssss...',
    '...sksskss..',
    '...ssssss...',
    '....ssss....',
    '..oooooooo..',
    '.soooooooos.',
    '.soobooboos.',
    '..oooooooo..',
    '...bbbbbb...',
    '...bb..bb...',
    '...kk..kk...',
  ], [
    '....yyyy....',
    '...yyyyyy...',
    '..yyyyyyyy..',
    '...ssssss...',
    '...sksskss..',
    '...ssssss...',
    '....ssss....',
    '..oooooooo..',
    '.soooooooos.',
    '.soobooboos.',
    '..oooooooo..',
    '...bbbbbb...',
    '...bb...bb..',
    '...kk...kk..',
  ]],
  u: [[
    '....yyyy....',
    '...yyyyyy...',
    '..yyyyyyyy..',
    '...hhhhhh...',
    '...hhhhhh...',
    '...hhhhhh...',
    '....ssss....',
    '..oooooooo..',
    '.soooooooos.',
    '.soooooooos.',
    '..oooooooo..',
    '...bbbbbb...',
    '...bb..bb...',
    '...kk..kk...',
  ], [
    '....yyyy....',
    '...yyyyyy...',
    '..yyyyyyyy..',
    '...hhhhhh...',
    '...hhhhhh...',
    '...hhhhhh...',
    '....ssss....',
    '..oooooooo..',
    '.soooooooos.',
    '.soooooooos.',
    '..oooooooo..',
    '...bbbbbb...',
    '..bb...bb...',
    '..kk...kk...',
  ]],
  s: [[
    '....yyyy....',
    '...yyyyyyy..',
    '..yyyyyyyyyy',
    '...hhsssss..',
    '...hhssksss.',
    '...hhsssss..',
    '....ssss....',
    '...oooooo...',
    '...ooooooss.',
    '...oooooo...',
    '...oooooo...',
    '...bbbbbb...',
    '...bb..bb...',
    '...kk..kk...',
  ], [
    '....yyyy....',
    '...yyyyyyy..',
    '..yyyyyyyyyy',
    '...hhsssss..',
    '...hhssksss.',
    '...hhsssss..',
    '....ssss....',
    '...oooooo...',
    '...ooooooss.',
    '...oooooo...',
    '...oooooo...',
    '...bbbbbb...',
    '..bb....bb..',
    '..kk....kk..',
  ]],
}
/** Pushing: arms out in front. */
const PUSH_SIDE = [
  '....yyyy....',
  '...yyyyyyy..',
  '..yyyyyyyyyy',
  '...hhsssss..',
  '...hhssksss.',
  '...hhsssss..',
  '....ssss....',
  '...oooooooss',
  '...oooooooss',
  '...oooooo...',
  '...oooooo...',
  '...bbbbbb...',
  '..bb....bb..',
  '..kk....kk..',
]
const WORKER_COLORS = { y: '#ffd23f', s: '#f0b890', k: '#1a1a1a', o: '#e8642c', b: '#2c3a6a', h: '#5a3a24' }

function drawFloor(context: CanvasRenderingContext2D, x: number, y: number, at: number) {
  context.fillStyle = (Math.floor(at / 1) + Math.floor(at / 17)) % 2 ? PAL.floorA : PAL.floorB
  context.fillRect(x, y, T, T)
  context.fillStyle = PAL.floorLine
  context.fillRect(x, y, T, 1)
  context.fillRect(x, y, 1, T)
  context.fillStyle = PAL.floorDot
  const n = hash(at)
  context.fillRect(x + 3 + Math.floor(n * 9), y + 4 + Math.floor(hash(at + 99) * 8), 1, 1)
}

function drawWall(context: CanvasRenderingContext2D, x: number, y: number, at: number, below: boolean) {
  context.fillStyle = PAL.mortar
  context.fillRect(x, y, T, T)
  // Bricks in rows of four pixels, every other row shifted.
  for (let row = 0; row < 4; row++) {
    const shift = row % 2 ? 4 : 0
    for (let col = -1; col < 2; col++) {
      const bx = x + col * 8 + shift
      const left = Math.max(x, bx)
      const right = Math.min(x + T, bx + 7)
      if (right <= left) continue
      context.fillStyle = hash(at * 7 + row * 3 + col) > 0.7 ? PAL.brickDark : PAL.brick
      context.fillRect(left, y + row * 4, right - left, 3)
      context.fillStyle = PAL.brickLight
      context.fillRect(left, y + row * 4, right - left, 1)
    }
  }
  // A lit top edge where the wall meets floor below: the walls stand up.
  if (below) {
    context.fillStyle = 'rgba(0,0,0,0.35)'
    context.fillRect(x, y + T - 2, T, 2)
  }
}

function drawSpot(context: CanvasRenderingContext2D, x: number, y: number, time: number) {
  const pulse = Math.sin(time * 4) > 0
  context.fillStyle = pulse ? PAL.spot : PAL.spotDark
  // A square ring of dashes.
  for (let i = 0; i < 4; i++) {
    context.fillRect(x + 3 + i * 3, y + 3, 2, 1)
    context.fillRect(x + 3 + i * 3, y + 12, 2, 1)
    context.fillRect(x + 3, y + 3 + i * 3, 1, 2)
    context.fillRect(x + 12, y + 3 + i * 3, 1, 2)
  }
  context.fillRect(x + 7, y + 7, 2, 2)
}

/** Paints the level with everything on it. */
export function paint(context: CanvasRenderingContext2D, scene: Scene) {
  const { level } = scene
  context.fillStyle = PAL.outside
  context.fillRect(0, 0, W, H)
  const off = offsetOf(level)
  context.save()
  context.scale(off.z, off.z)
  for (let y = 0; y < level.h; y++) {
    for (let x = 0; x < level.w; x++) {
      const at = y * level.w + x
      const px = off.x + x * T
      const py = off.y + y * T
      if (level.walls[at]) drawWall(context, px, py, at, level.floor[at + level.w] ?? false)
      else if (level.floor[at]) {
        drawFloor(context, px, py, at)
        if (level.spots[at]) drawSpot(context, px, py, scene.time)
      }
    }
  }
  // Crates and worker: shadows first, then from the top row down so the lower overlaps.
  const things: { y: number; draw: () => void }[] = []
  for (const crate of scene.crates) {
    const px = off.x + crate.x * T
    const py = off.y + crate.y * T
    const onSpot = Number.isInteger(crate.x) && Number.isInteger(crate.y) && level.spots[crate.y * level.w + crate.x]
    things.push({
      y: crate.y,
      draw: () => {
        context.fillStyle = 'rgba(0,0,0,0.35)'
        context.fillRect(px + 3, py + 3, 13, 13)
        stamp(context, CRATE, scene.solved ? (Math.sin(scene.time * 8 + crate.x) > 0 ? CRATE_GLOW : CRATE_ON) : onSpot ? CRATE_ON : CRATE_COLORS, px + 1, py + 1)
      },
    })
  }
  const wx = off.x + scene.worker.x * T + 2
  const wy = off.y + scene.worker.y * T + 1
  things.push({
    y: scene.worker.y + 0.01,
    draw: () => {
      context.fillStyle = 'rgba(0,0,0,0.3)'
      context.fillRect(wx + 2, wy + 12, 9, 3)
      const frame = Math.floor(scene.stride * 2) % 2
      const side = scene.facing === 'l' || scene.facing === 'r'
      const rows = side && scene.pushing ? PUSH_SIDE : WORKER[side ? 's' : scene.facing === 'u' ? 'u' : 'd'][frame]!
      stamp(context, rows, WORKER_COLORS, wx, wy, scene.facing === 'l')
    },
  })
  for (const thing of things.sort((a, b) => a.y - b.y)) thing.draw()
  context.restore()
}

/** A small picture of a level for the list: a pixel a tile. */
export function thumbnail(context: CanvasRenderingContext2D, level: Level) {
  context.clearRect(0, 0, context.canvas.width, context.canvas.height)
  const crates = new Set(level.crates)
  for (let at = 0; at < level.w * level.h; at++) {
    const x = (at % level.w) * 3
    const y = Math.floor(at / level.w) * 3
    const color = level.walls[at] ? PAL.brick : at === level.worker ? WORKER_COLORS.o : crates.has(at) ? (level.spots[at] ? PAL.spot : CRATE_COLORS.w) : level.spots[at] ? PAL.spot : level.floor[at] ? PAL.floorA : undefined
    if (!color) continue
    context.fillStyle = color
    context.fillRect(x, y, level.spots[at] && !crates.has(at) && at !== level.worker ? 2 : 3, level.spots[at] && !crates.has(at) && at !== level.worker ? 2 : 3)
  }
}
