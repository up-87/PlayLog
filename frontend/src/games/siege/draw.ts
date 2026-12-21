import { hash, write } from '../retro/gfx'
import { GROUND, H, SHOTS, SLING, W, type Game, type Material, type Piece, type ShotKind } from './logic'

/**
 * Snowball Siege's screen: a winter valley at one of three times of day (by the fort), the
 * slingshot, the fort's blocks with cracks as they weaken, the snowmen, the snowballs, and what
 * flies about.
 */

type Sky = { top: string; bottom: string; far: string; near: string; snow: string; shade: string; stars: boolean }
const SKIES: readonly Sky[] = [
  { top: '#7ec4f0', bottom: '#e4f4ff', far: '#9cb8d8', near: '#6f93b8', snow: '#ffffff', shade: '#d4e6f4', stars: false },
  { top: '#5a5a9e', bottom: '#f6b89a', far: '#8a7aa8', near: '#5e5a88', snow: '#fff2ec', shade: '#e8c8cc', stars: false },
  { top: '#0c1430', bottom: '#2a3a6a', far: '#2c3c64', near: '#1e2a4c', snow: '#c8d8f0', shade: '#94a8cc', stars: true },
]

export const skyOf = (game: Game) => SKIES[game.scenery % SKIES.length]!

const LOOKS: Record<Material, { fill: string; light: string; dark: string; line: string }> = {
  ice: { fill: '#a8e4f8', light: '#e8fbff', dark: '#5ab0d8', line: '#7ccbe8' },
  wood: { fill: '#c08a4a', light: '#dcaa68', dark: '#7a5028', line: '#9a6a36' },
  stone: { fill: '#9aa0a8', light: '#c4c8ce', dark: '#5e646c', line: '#80868e' },
}
const BALL_COLORS: Record<ShotKind, { fill: string; shade: string }> = {
  snow: { fill: '#ffffff', shade: '#c4d8ec' },
  split: { fill: '#d8ecff', shade: '#88b4e8' },
  ice: { fill: '#9ee8ff', shade: '#3aa8d8' },
  boom: { fill: '#fff4f0', shade: '#e0a8a0' },
}

/** A bit flying about: a shard, a puff of snow, a spark. */
export type Bit = { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number; fall: number }
export type Pop = { x: number; y: number; text: string; color: string; life: number }
export type Flash = { x: number; y: number; life: number; radius: number }

export type View = {
  /** The pull being made, if aiming: from the pouch's rest. */
  pull?: { dx: number; dy: number }
  dots: { x: number; y: number }[]
  bits: Bit[]
  pops: Pop[]
  flashes: Flash[]
  /** A tap would do the snowball's trick now. */
  trick: boolean
  time: number
}

/** The backdrop, drawn once per fort: sky, mountains, the pines, the snowy ground. */
export function backdrop(game: Game): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const context = canvas.getContext('2d')!
  const sky = skyOf(game)
  const gradient = context.createLinearGradient(0, 0, 0, GROUND)
  gradient.addColorStop(0, sky.top)
  gradient.addColorStop(1, sky.bottom)
  context.fillStyle = gradient
  context.fillRect(0, 0, W, H)
  const seed = game.scenery
  if (sky.stars) {
    for (let n = 0; n < 60; n++) {
      context.fillStyle = hash(seed + n) > 0.8 ? '#ffffff' : '#8ea0d0'
      context.fillRect(Math.floor(hash(seed + n * 3.1) * W), Math.floor(hash(seed + n * 7.7) * 90), 1, 1)
    }
    // The moon.
    context.fillStyle = '#f4f0d8'
    disc(context, 260 - (seed % 60), 26, 7)
    context.fillStyle = sky.top
    disc(context, 263 - (seed % 60), 24, 6)
  } else {
    context.fillStyle = game.scenery % 3 === 1 ? '#ffd8a0' : '#fffbe0'
    disc(context, 60 + (seed % 200), 24 + (seed % 3) * 6, 8)
  }
  // Far mountains with snowy caps.
  for (let x = 0; x < W; x++) {
    const height = 46 + Math.sin((x + seed) * 0.03) * 16 + Math.sin((x + seed) * 0.071) * 9 + Math.abs(Math.sin((x + seed) * 0.013)) * 18
    const top = GROUND - 22 - height
    context.fillStyle = sky.far
    context.fillRect(x, Math.round(top), 1, GROUND - top)
    context.fillStyle = sky.snow
    context.fillRect(x, Math.round(top), 1, Math.max(1, Math.round(6 - (GROUND - top - 60) * 0.1)))
  }
  // Near hills.
  for (let x = 0; x < W; x++) {
    const top = GROUND - 20 - Math.sin((x + seed * 2) * 0.02) * 8 - Math.sin((x + seed) * 0.05) * 4
    context.fillStyle = sky.shade
    context.fillRect(x, Math.round(top), 1, GROUND - top)
  }
  // Pines along the hills.
  for (let n = 0; n < 16; n++) {
    const x = Math.floor(hash(seed + n * 13.3) * W)
    if (x > 150 && x < 316 && hash(seed + n) < 0.6) continue
    const height = 10 + Math.floor(hash(seed + n * 5.5) * 12)
    pine(context, x, GROUND - 14 - Math.floor(hash(seed + n * 2.2) * 6), height, sky.near, sky.snow)
  }
  // The ground: snow, with a shaded edge and a few drifts.
  context.fillStyle = sky.snow
  context.fillRect(0, GROUND, W, H - GROUND)
  context.fillStyle = sky.shade
  context.fillRect(0, GROUND, W, 1)
  for (let n = 0; n < 12; n++) {
    const x = Math.floor(hash(seed + n * 9.1) * W)
    const y = GROUND + 4 + Math.floor(hash(seed + n * 4.3) * (H - GROUND - 6))
    context.fillRect(x, y, 6 + Math.floor(hash(seed + n) * 10), 1)
  }
  slingBase(context)
  return canvas
}

function disc(context: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r - y * y))
    context.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1)
  }
}

function pine(context: CanvasRenderingContext2D, x: number, foot: number, height: number, green: string, snow: string) {
  context.fillStyle = '#4a3424'
  context.fillRect(x, foot - 2, 1, 3)
  for (let y = 0; y < height; y++) {
    const half = Math.floor((y / height) * (height / 3)) + (y % 3 === 2 ? 1 : 0)
    context.fillStyle = y % 3 === 0 ? snow : green
    context.fillRect(x - half, foot - 2 - height + y, half * 2 + 1, 1)
  }
}

/** The slingshot's trunk, part of the backdrop; its fork's tips are drawn over the snowball. */
function slingBase(context: CanvasRenderingContext2D) {
  context.fillStyle = '#5a3a1e'
  context.fillRect(SLING.x - 2, SLING.y + 4, 4, GROUND - SLING.y - 4)
  context.fillStyle = '#7a5230'
  context.fillRect(SLING.x - 1, SLING.y + 4, 2, GROUND - SLING.y - 4)
  // The fork's two arms.
  for (let n = 0; n < 8; n++) {
    context.fillStyle = '#5a3a1e'
    context.fillRect(SLING.x - 2 - Math.floor(n / 2), SLING.y + 4 - n, 2, 1)
    context.fillRect(SLING.x + Math.floor(n / 2), SLING.y + 4 - n, 2, 1)
  }
}

const FORK_BACK = { x: SLING.x + 4, y: SLING.y - 4 }
const FORK_FRONT = { x: SLING.x - 5, y: SLING.y - 4 }

function band(context: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }) {
  context.strokeStyle = '#5a2a1a'
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(from.x, from.y)
  context.lineTo(to.x, to.y)
  context.stroke()
}

function ball(context: CanvasRenderingContext2D, kind: ShotKind, x: number, y: number, r: number, time: number, lit = false) {
  const colors = BALL_COLORS[kind]
  context.fillStyle = colors.shade
  disc(context, x, y, r)
  context.fillStyle = colors.fill
  disc(context, x - 0.6, y - 0.6, Math.max(1, r - 1))
  if (kind === 'split') {
    context.fillStyle = colors.shade
    context.fillRect(Math.round(x) - 2, Math.round(y), 1, 1)
    context.fillRect(Math.round(x), Math.round(y) - 1, 1, 1)
    context.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1)
  } else if (kind === 'ice') {
    context.fillStyle = '#ffffff'
    context.fillRect(Math.round(x) - 1, Math.round(y) - 2, 1, 1)
  } else if (kind === 'boom') {
    // The firecracker's stick and its fuse.
    context.fillStyle = '#d8323c'
    context.fillRect(Math.round(x) + 1, Math.round(y - r) - 2, 2, 3)
    context.fillStyle = lit && Math.floor(time * 20) % 2 ? '#ffe066' : '#3a2a2a'
    context.fillRect(Math.round(x) + 2, Math.round(y - r) - 3, 1, 1)
    if (lit) {
      context.fillStyle = '#ff9a3a'
      context.fillRect(Math.round(x) + 3, Math.round(y - r) - 4, 1, 1)
    }
  }
}

function block(context: CanvasRenderingContext2D, piece: Piece) {
  const body = piece.body
  if (body.shape.kind !== 'box' || !piece.material) return
  const { hw, hh } = body.shape
  const look = LOOKS[piece.material]
  context.save()
  context.translate(body.x, body.y)
  context.rotate(body.a)
  context.fillStyle = look.dark
  context.fillRect(-hw, -hh, hw * 2, hh * 2)
  context.fillStyle = look.fill
  context.fillRect(-hw + 1, -hh + 1, hw * 2 - 2, hh * 2 - 2)
  context.fillStyle = look.light
  context.fillRect(-hw + 1, -hh + 1, hw * 2 - 2, 1)
  const long = hw >= hh
  context.fillStyle = look.line
  if (piece.material === 'wood') {
    // Grain along the board.
    if (long) for (let y = -hh + 2; y < hh - 1; y += 2) context.fillRect(-hw + 2, y, hw * 2 - 4, 1)
    else for (let x = -hw + 2; x < hw - 1; x += 2) context.fillRect(x, -hh + 2, 1, hh * 2 - 4)
  } else if (piece.material === 'stone') {
    for (let n = 0; n < (hw * hh) / 6; n++) context.fillRect(Math.floor(-hw + 1 + hash(body.id * 7 + n) * (hw * 2 - 2)), Math.floor(-hh + 1 + hash(body.id * 3 + n * 5) * (hh * 2 - 2)), 1, 1)
  } else {
    // A glint across the ice.
    context.fillStyle = '#ffffff'
    if (long) context.fillRect(-hw + 2, -hh + 1, Math.min(4, hw), 1)
    else context.fillRect(-hw + 1, -hh + 2, 1, Math.min(4, hh))
  }
  // Cracks as it weakens.
  const worn = 1 - piece.hp / piece.maxHp
  context.fillStyle = look.dark
  const cracks = worn > 0.66 ? 3 : worn > 0.33 ? 2 : worn > 0.05 ? 1 : 0
  for (let n = 0; n < cracks; n++) {
    const along = (hash(body.id + n * 11) - 0.5) * (long ? hw * 2 - 4 : hh * 2 - 4)
    for (let k = 0; k < (long ? hh * 2 : hw * 2); k++) {
      const wiggle = Math.round(hash(body.id * 5 + n * 3 + k) * 2 - 1)
      if (long) context.fillRect(Math.round(along) + wiggle, -hh + k, 1, 1)
      else context.fillRect(-hw + k, Math.round(along) + wiggle, 1, 1)
    }
  }
  context.restore()
}

function snowman(context: CanvasRenderingContext2D, piece: Piece, time: number) {
  const body = piece.body
  const r = body.shape.kind === 'circle' ? body.shape.r : 5
  context.save()
  context.translate(body.x, body.y)
  context.rotate(body.a)
  context.fillStyle = '#9ab0c8'
  disc(context, 0, 0, r)
  context.fillStyle = '#ffffff'
  disc(context, -0.5, -0.5, r - 1)
  // A hat: a black top hat or a red bobble hat.
  if (body.id % 2) {
    context.fillStyle = '#1e1e24'
    context.fillRect(-4, -r - 1, 8, 1)
    context.fillRect(-3, -r - 5, 6, 4)
    context.fillStyle = '#c8323c'
    context.fillRect(-3, -r - 2, 6, 1)
  } else {
    context.fillStyle = '#d8323c'
    context.fillRect(-4, -r - 1, 8, 2)
    context.fillRect(-3, -r - 3, 6, 2)
    context.fillStyle = '#ffffff'
    context.fillRect(-1, -r - 5, 2, 2)
  }
  const hurt = piece.hp < piece.maxHp
  const blink = Math.floor(time * 1.3 + body.id) % 5 === 0 && Math.floor(time * 8) % 3 === 0
  context.fillStyle = '#1e1e24'
  if (hurt) {
    // Dizzy little crosses.
    for (const x of [-3, 1]) {
      context.fillRect(x, -2, 1, 1)
      context.fillRect(x + 1, -1, 1, 1)
      context.fillRect(x, 0, 1, 1)
      context.fillRect(x + 1, -2, 1, 1)
    }
  } else if (blink) {
    context.fillRect(-3, -1, 2, 1)
    context.fillRect(1, -1, 2, 1)
  } else {
    context.fillRect(-3, -2, 1, 2)
    context.fillRect(1, -2, 1, 2)
  }
  // The carrot, pointing at the slingshot.
  context.fillStyle = '#ff8a1a'
  context.fillRect(-4, 0, 3, 1)
  context.fillRect(-6, 1, 5, 1)
  // A coal smile.
  context.fillStyle = '#1e1e24'
  context.fillRect(-2, 3, 1, 1)
  context.fillRect(0, 3, 1, 1)
  context.fillRect(2, 2, 1, 1)
  context.restore()
}

/** The whole screen for this moment. */
export function paint(context: CanvasRenderingContext2D, game: Game, view: View, back: HTMLCanvasElement) {
  context.drawImage(back, 0, 0)
  const time = view.time
  const sky = skyOf(game)
  // The last fling's path, faint, and this one's.
  context.fillStyle = 'rgba(255, 255, 255, 0.35)'
  for (const dot of game.lastTrail) context.fillRect(Math.round(dot.x), Math.round(dot.y), 1, 1)
  context.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (const dot of game.trail) context.fillRect(Math.round(dot.x), Math.round(dot.y), 2, 2)
  // The rock the fort may stand on, then the fort.
  for (const piece of game.pieces.values()) {
    if (piece.role !== 'ground' || piece.body.shape.kind !== 'box' || piece.body.shape.hw >= W) continue
    const { x, y } = piece.body
    const { hw, hh } = piece.body.shape
    context.fillStyle = '#6a7078'
    context.fillRect(Math.round(x - hw), Math.round(y - hh), hw * 2, GROUND - (y - hh))
    context.fillStyle = '#8a9098'
    context.fillRect(Math.round(x - hw) + 1, Math.round(y - hh) + 2, hw * 2 - 2, 2)
    context.fillStyle = sky.snow
    context.fillRect(Math.round(x - hw), Math.round(y - hh), hw * 2, 2)
  }
  for (const piece of game.pieces.values()) if (piece.role === 'block') block(context, piece)
  for (const piece of game.pieces.values()) if (piece.role === 'head') snowman(context, piece, time)
  // The slingshot: the back band, the snowball in the pouch, the front band.
  const ready = game.phase === 'aim' && game.queue.length > 0
  const pouchAt = view.pull ? { x: SLING.x + view.pull.dx, y: SLING.y + view.pull.dy } : SLING
  if (ready) band(context, FORK_BACK, pouchAt)
  else band(context, FORK_BACK, FORK_FRONT)
  if (ready) ball(context, game.queue[0]!, pouchAt.x, pouchAt.y, SHOTS[game.queue[0]!].r, time)
  for (const piece of game.pieces.values()) if (piece.role === 'ball' && piece.shot) ball(context, piece.shot, piece.body.x, piece.body.y, piece.body.shape.kind === 'circle' ? piece.body.shape.r : 3, time, piece.fuse !== undefined)
  if (ready) band(context, FORK_FRONT, pouchAt)
  // The fork's tips over the band.
  context.fillStyle = '#5a3a1e'
  context.fillRect(FORK_BACK.x - 1, FORK_BACK.y - 1, 2, 3)
  context.fillRect(FORK_FRONT.x, FORK_FRONT.y - 1, 2, 3)
  // The snowballs still to come, waiting by the slingshot.
  let x = SLING.x - 10
  for (const kind of game.queue.slice(ready ? 1 : 0)) {
    const r = SHOTS[kind].r
    ball(context, kind, x - r, GROUND - r - 1, r, time)
    x -= r * 2 + 2
    if (x < 4) break
  }
  // Where the pull would send it.
  context.fillStyle = '#ffffff'
  for (const [n, dot] of view.dots.entries()) if (n % 2 === 0) context.fillRect(Math.round(dot.x), Math.round(dot.y), 1, 1)
  for (const bit of view.bits) {
    context.fillStyle = bit.color
    context.fillRect(Math.round(bit.x), Math.round(bit.y), bit.size, bit.size)
  }
  for (const flash of view.flashes) {
    context.fillStyle = `rgba(255, 230, 140, ${Math.min(1, flash.life * 3)})`
    disc(context, flash.x, flash.y, Math.round(flash.radius * (1.2 - flash.life)))
  }
  // Snow falling over it all.
  context.fillStyle = sky.stars ? '#c8d8f0' : '#ffffff'
  for (let n = 0; n < 40; n++) {
    const fx = (hash(n * 3.3) * W + time * (6 + hash(n) * 8) + Math.sin(time + n) * 4) % W
    const fy = (hash(n * 1.7) * H + time * (12 + hash(n * 2) * 10)) % H
    context.fillRect(Math.floor(fx), Math.floor(fy), 1, 1)
  }
  for (const pop of view.pops) write(context, pop.text, pop.x - (pop.text.length * 4) / 2, pop.y, pop.color, '#1e1e24')
  if (view.trick) {
    const lead = game.flying[0]
    if (lead && Math.floor(time * 6) % 2) write(context, 'TAP!', lead.body.x - 7, lead.body.y - 14, '#ffe066', '#1e1e24')
  }
  if (game.phase === 'cleared' || game.phase === 'failed') {
    context.fillStyle = 'rgba(10, 20, 40, 0.35)'
    context.fillRect(0, 70, W, 30)
    const words = game.phase === 'cleared' ? 'FORT TAKEN!' : 'TRY AGAIN'
    context.save()
    context.scale(2, 2)
    write(context, words, (W / 2 - words.length * 4) / 2 + 0.5, 40, game.phase === 'cleared' ? '#ffe066' : '#ff8a8a', '#1e1e24')
    context.restore()
  }
}
