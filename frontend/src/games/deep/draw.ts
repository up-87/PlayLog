import { hash, stamp, write } from '../retro/gfx'
import { TILE } from '../retro/platform'
import { foeStats, isBoss, roomBounds, tileAt, VIEW_H, VIEW_W, type Foe, type Game } from './logic'
import { ROOMS, SCREEN_COLS, SCREEN_ROWS, WORLD_H, WORLD_W, type Room, type Zone } from './world'

/** Signal Deep drawn: the room around the probe, 256 × 192 pixels, a strip of energy over it. */
export const SCREEN_W = VIEW_W
export const SCREEN_H = VIEW_H

type Ctx = CanvasRenderingContext2D
const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), w, h)
}
const INK = '#06070d'

const ZONES: Record<Zone, { wall: string; light: string; dark: string; back: string; far: string; glow: string }> = {
  shaft: { wall: '#3a4a66', light: '#6a80aa', dark: '#1e2738', back: '#0c1220', far: '#141d30', glow: '#ffd23f' },
  hydro: { wall: '#2e5a66', light: '#5a9aa4', dark: '#173038', back: '#07141a', far: '#0f2730', glow: '#3ad6c8' },
  caves: { wall: '#4a3a6a', light: '#8a6ac0', dark: '#241a38', back: '#0d0916', far: '#1a1228', glow: '#d08aff' },
  reactor: { wall: '#5a3030', light: '#a8563f', dark: '#2a1414', back: '#140707', far: '#261010', glow: '#ff7a3a' },
}

// ── Tiles ───────────────────────────────────────────────────────────────────

function tile(c: Ctx, g: Game, z: (typeof ZONES)[Zone], char: string, x: number, y: number, col: number, row: number) {
  const n = hash(col * 13.7 + row * 7.3)
  switch (char) {
    case '#': {
      box(c, z.dark, x, y, 16, 16)
      box(c, z.wall, x + 1, y + 1, 14, 14)
      box(c, z.light, x + 2 + Math.floor(n * 6), y + 3, 4, 2)
      box(c, z.dark, x + 9 - Math.floor(n * 4), y + 9, 3, 3)
      if (tileAt(g, col, row - 1) !== '#' && tileAt(g, col, row - 1) !== '=') box(c, z.light, x, y, 16, 2)
      return
    }
    case '=': {
      box(c, z.wall, x, y, 16, 16)
      box(c, z.dark, x + 15, y, 1, 16)
      box(c, z.dark, x, y + 15, 16, 1)
      box(c, z.light, x, y, 16, 1)
      box(c, z.light, x, y, 1, 16)
      box(c, z.dark, x + 3, y + 3, 1, 1)
      box(c, z.dark, x + 12, y + 3, 1, 1)
      box(c, z.dark, x + 3, y + 12, 1, 1)
      box(c, z.dark, x + 12, y + 12, 1, 1)
      if (n < 0.25) box(c, z.dark, x + 5, y + 7, 6, 2)
      return
    }
    case '-': {
      box(c, z.light, x, y, 16, 3)
      box(c, z.dark, x, y + 3, 16, 2)
      box(c, z.dark, x + 2, y + 5, 2, 3)
      box(c, z.dark, x + 12, y + 5, 2, 3)
      return
    }
    case '^': {
      box(c, z.dark, x, y + 12, 16, 4)
      c.fillStyle = '#c8ccd8'
      for (let i = 0; i < 4; i++) {
        const sx = x + i * 4
        c.fillRect(sx + 1, y + 4, 2, 2)
        c.fillRect(sx, y + 6, 4, 6)
      }
      return
    }
    case 'x': {
      box(c, z.dark, x, y, 16, 16)
      box(c, z.wall, x + 1, y + 1, 14, 14)
      c.fillStyle = z.dark
      for (const [a, b2] of [[4, 2], [5, 4], [7, 5], [8, 8], [10, 9], [11, 12], [3, 10], [5, 11]]) c.fillRect(x + a!, y + b2!, 2, 1)
      return
    }
    case 'z': {
      box(c, '#3a1a5a', x, y, 16, 16)
      c.fillStyle = '#c08aff'
      c.beginPath(); c.moveTo(x + 3, y + 15); c.lineTo(x + 7, y + 1); c.lineTo(x + 10, y + 15); c.fill()
      c.fillStyle = '#e8c8ff'
      c.beginPath(); c.moveTo(x + 9, y + 15); c.lineTo(x + 12, y + 5); c.lineTo(x + 15, y + 15); c.fill()
      box(c, '#ffffff', x + 6, y + 5, 1, 4)
      return
    }
    case '%': {
      box(c, z.far, x + 5, y, 6, 16)
      box(c, z.dark, x + 5, y, 1, 16)
      if (row % 3 === 0) box(c, z.dark, x + 4, y + 6, 8, 3)
      return
    }
  }
}

/** A door in a wall: its colour, or an open frame. */
function hatch(c: Ctx, g: Game, char: string, x: number, y: number, col: number, row: number) {
  const top = tileAt(g, col, row - 1) !== char
  const bottom = tileAt(g, col, row + 1) !== char
  box(c, INK, x + 2, y, 12, 16)
  if (char === '_') {
    box(c, '#5a6478', x + 2, y, 2, 16)
    box(c, '#5a6478', x + 12, y, 2, 16)
  } else {
    const color = char === 'R' ? '#e0403a' : '#3a8aff'
    const light = char === 'R' ? '#ff8a6a' : '#8ac8ff'
    box(c, color, x + 3, y + (top ? 2 : 0), 10, 16 - (top ? 2 : 0) - (bottom ? 2 : 0))
    box(c, light, x + 5, y + (top ? 2 : 0), 2, 16 - (top ? 2 : 0) - (bottom ? 2 : 0))
  }
  if (top) box(c, '#8a94a8', x, y, 16, 3)
  if (bottom) box(c, '#8a94a8', x, y + 13, 16, 3)
}

const layers = new Map<string, { canvas: HTMLCanvasElement; version: number }>()

function roomLayer(g: Game, room: Room): HTMLCanvasElement {
  let layer = layers.get(room.id)
  if (!layer) {
    const canvas = document.createElement('canvas')
    canvas.width = room.w * VIEW_W
    canvas.height = room.h * VIEW_H
    layer = { canvas, version: -1 }
    layers.set(room.id, layer)
  }
  if (layer.version !== g.version) {
    layer.version = g.version
    const c = layer.canvas.getContext('2d')!
    const z = ZONES[room.zone]
    c.clearRect(0, 0, layer.canvas.width, layer.canvas.height)
    for (let r = 0; r < room.h * SCREEN_ROWS; r++) {
      for (let q = 0; q < room.w * SCREEN_COLS; q++) {
        const col = room.x * SCREEN_COLS + q
        const row = room.y * SCREEN_ROWS + r
        const char = tileAt(g, col, row)
        if ('DR_'.includes(char)) hatch(c, g, char, q * TILE, r * TILE, col, row)
        else tile(c, g, z, char, q * TILE, r * TILE, col, row)
      }
    }
  }
  return layer.canvas
}

function background(c: Ctx, g: Game, z: (typeof ZONES)[Zone]) {
  box(c, z.back, 0, 0, SCREEN_W, SCREEN_H)
  // Girders and pipes far behind, sliding slower than the room.
  const far = g.cam.x * 0.4
  const farY = g.cam.y * 0.4
  for (let i = Math.floor(far / 48) - 1; i < Math.floor(far / 48) + 8; i++) {
    const x = i * 48 - far
    const n = hash(i * 3.1)
    box(c, z.far, x, 0, 10 + Math.floor(n * 8), SCREEN_H)
    for (let j = Math.floor(farY / 40) - 1; j < Math.floor(farY / 40) + 7; j++) {
      if (hash(i * 7 + j * 13) < 0.4) box(c, z.far, x - 6, j * 40 - farY, 30, 4)
    }
  }
  if (g.room.zone === 'caves') {
    for (let i = 0; i < 30; i++) {
      const x = (hash(i) * 600 - g.cam.x * 0.2) % SCREEN_W
      const y = (hash(i * 9) * 400 - g.cam.y * 0.2) % SCREEN_H
      box(c, '#5a3a8a', (x + SCREEN_W) % SCREEN_W, (y + SCREEN_H) % SCREEN_H, 2, 2)
    }
  }
}

/** What glows or moves on the tiles: acid, save stations, terminals, pickups, the ship. */
function liveTiles(c: Ctx, g: Game, room: Room, ox: number, oy: number, time: number) {
  const z = ZONES[room.zone]
  const col0 = Math.max(room.x * SCREEN_COLS, Math.floor(g.cam.x / TILE))
  const row0 = Math.max(room.y * SCREEN_ROWS, Math.floor(g.cam.y / TILE))
  for (let row = row0; row <= row0 + SCREEN_ROWS; row++) {
    for (let col = col0; col <= col0 + SCREEN_COLS; col++) {
      const char = tileAt(g, col, row)
      const x = col * TILE - ox
      const y = row * TILE - oy
      if (char === '~') {
        box(c, '#4ac83a', x, y + 3, 16, 13)
        box(c, '#a8ff6a', x + ((Math.floor(time * 6) + col * 5) % 14), y + 3 + (Math.floor(time * 3 + col) % 2), 3, 1)
        if (hash(col + Math.floor(time * 2)) < 0.3) box(c, '#c8ff9a', x + 6, y + 6 - ((time * 8) % 5), 2, 2)
      } else if (char === 'S') {
        box(c, INK, x - 4, y + 12, 24, 4)
        box(c, '#8a94a8', x - 3, y + 12, 22, 2)
        const on = g.save.escape === undefined
        c.globalAlpha = on ? 0.25 + Math.sin(time * 4) * 0.15 : 0.08
        box(c, z.glow, x - 2, y - 20, 20, 32)
        c.globalAlpha = 1
        box(c, on ? z.glow : '#5a5a5a', x + 2, y - 22, 12, 3)
      } else if (char === 'T') {
        box(c, INK, x + 2, y + 1, 12, 15)
        box(c, '#4a5468', x + 3, y + 2, 10, 13)
        box(c, '#0a2a1a', x + 4, y + 3, 8, 6)
        const read = (g.save.logs.length > 0) && Math.floor(time * 2) % 2
        box(c, read ? '#3aff8a' : '#1a8a4a', x + 5, y + 4, 4, 1)
        box(c, '#3aff8a', x + 5, y + 6, 6, 1)
      } else if (char === 'U' || char === 'E' || char === 'P') {
        const bob = Math.sin(time * 4 + col) * 2
        const color = char === 'U' ? '#ffd23f' : char === 'E' ? '#ff5aa0' : '#ff8a3a'
        box(c, INK, x + 2, y + 2 + bob, 12, 12)
        box(c, color, x + 3, y + 3 + bob, 10, 10)
        box(c, '#ffffff', x + 5, y + 5 + bob, 3, 3)
        if (char === 'E') write(c, 'E', x + 7, y + 6 + bob, INK)
        if (char === 'P') write(c, 'R', x + 7, y + 6 + bob, INK)
      } else if (char === 'H') {
        drawShip(c, x + 8, y + 16, time, g.save.escape !== undefined)
      }
    }
  }
}

function drawShip(c: Ctx, x: number, y: number, time: number, waiting: boolean) {
  box(c, INK, x - 22, y - 22, 44, 18)
  box(c, '#c8ccd8', x - 21, y - 21, 42, 16)
  box(c, '#8a94a8', x - 21, y - 9, 42, 4)
  box(c, '#ffd23f', x - 21, y - 15, 42, 2)
  box(c, INK, x - 8, y - 30, 16, 9)
  box(c, '#3ad6ff', x - 7, y - 29, 14, 7)
  box(c, '#ffffff', x - 5, y - 28, 4, 2)
  box(c, INK, x - 20, y - 5, 4, 5)
  box(c, INK, x + 16, y - 5, 4, 5)
  if (waiting && Math.floor(time * 4) % 2) box(c, '#ff3a3a', x + 14, y - 20, 4, 3)
}

// ── The probe ───────────────────────────────────────────────────────────────

const PROBE = [
  '.....ooooo......',
  '....owwwwwo.....',
  '...owwwwwwwo....',
  '...owwwvvvvvo...',
  '...owwwvvvvvo...',
  '...owwwwwwwwo...',
  '....owwwwwwo....',
  '...oyyyyyyyo....',
  '..owwwwwwwwwo...',
  '..owwyywwwwwo...',
  '..owwwwwwwwwo...',
  '..ogwwwwwwwgo...',
  '...owwwwwwwo....',
  '...oyyyyyyyo....',
  '...owwwwwwwo....',
]
const LEGS = {
  stand: ['...owwwoowwwo...', '...owwo..owwo...', '...owwo..owwo...', '...owwo..owwo...', '...oggo..oggo...', '..ogggo..ogggo..', '..ooooo..ooooo..'],
  runA: ['...owwwwwwwo....', '..owwo..owwo....', '.owwo....owwo...', '.owo......owo...', 'oggo......oggo..', 'oooo.......ooo..', '................'],
  runB: ['...owwwwwwo.....', '....owwwwo......', '....owwowwo.....', '....owo.owo.....', '...oggo.oggo....', '...oooo.oooo....', '................'],
  jump: ['...owwwwwwwo....', '...owwo.owwo....', '..oggo..oggo....', '..ooo...ooo.....', '................', '................', '................'],
}
const PROBE_COLORS = { o: INK, w: '#e8eef6', g: '#8a94a8', y: '#ffd23f', v: '#3ad6ff' }

function drawProbe(c: Ctx, g: Game, x: number, y: number, time: number) {
  if (g.phase === 'dead') return
  if (g.hurt > 0 && Math.floor(time * 24) % 2) return
  const b = g.body
  const legs = !b.ground ? LEGS.jump : Math.abs(b.vx) > 5 ? (Math.floor(g.run * 9) % 2 ? LEGS.runA : LEGS.runB) : LEGS.stand
  const left = g.facing < 0
  const colors = g.dash > 0 ? { ...PROBE_COLORS, w: '#ffe88a' } : g.armed ? PROBE_COLORS : PROBE_COLORS
  if (g.dash > 0) {
    c.globalAlpha = 0.35
    stamp(c, [...PROBE, ...legs], colors, x - 8 - g.facing * 8, y - 22, left)
    c.globalAlpha = 1
  }
  stamp(c, [...PROBE, ...legs], colors, x - 8, y - 22, left)
  // The arm cannon, where it aims.
  const cannon = g.armed ? '#ff8a3a' : '#ffd23f'
  if (g.aim === 'up') {
    box(c, INK, x + g.facing * 3 - 2, y - 32, 5, 12)
    box(c, '#8a94a8', x + g.facing * 3 - 1, y - 31, 3, 10)
    box(c, cannon, x + g.facing * 3 - 1, y - 32, 3, 2)
  } else if (g.aim === 'down') {
    box(c, INK, x - 2, y - 12, 5, 14)
    box(c, '#8a94a8', x - 1, y - 11, 3, 12)
    box(c, cannon, x - 1, y, 3, 2)
  } else {
    const ax = left ? x - 14 : x + 2
    box(c, INK, ax, y - 16, 12, 5)
    box(c, '#8a94a8', ax + 1, y - 15, 10, 3)
    box(c, cannon, left ? ax : ax + 10, y - 15, 2, 3)
  }
}

// ── Foes ────────────────────────────────────────────────────────────────────

function drawFoe(c: Ctx, foe: Foe, x: number, y: number, time: number) {
  if (foe.hp <= 0 && !isBoss(foe.kind)) return
  if (foe.hp <= 0) return
  const flash = foe.hurt > 0
  const s = foeStats(foe.kind)
  switch (foe.kind) {
    case 'crawler':
    case 'armored': {
      const body = foe.kind === 'armored' ? '#8a8aa0' : '#5ac85a'
      const dark = foe.kind === 'armored' ? '#4a4a5a' : '#2a7a3a'
      box(c, INK, x - 8, y - 11, 16, 11)
      box(c, flash ? '#ffffff' : body, x - 7, y - 10, 14, 7)
      box(c, dark, x - 7, y - 4, 14, 2)
      for (let i = 0; i < 3; i++) box(c, INK, x - 6 + i * 5, y - 2 + ((Math.floor(time * 8) + i) % 2), 2, 2)
      box(c, '#ff3a3a', x + foe.dir * 5 - 1, y - 8, 2, 2)
      if (foe.kind === 'armored') { box(c, '#c8ccd8', x - 6, y - 10, 12, 2); box(c, '#c8ccd8', x - 2, y - 12, 4, 2) }
      return
    }
    case 'drone': {
      const wing = Math.floor(time * 16) % 2
      box(c, INK, x - 7, y - 11, 14, 9)
      box(c, flash ? '#ffffff' : '#9aa4b8', x - 6, y - 10, 12, 7)
      box(c, '#ff3a3a', x - 2, y - 8, 4, 3)
      box(c, '#c8ccd8', x - 10, y - 13 + wing, 6, 2)
      box(c, '#c8ccd8', x + 4, y - 13 + wing, 6, 2)
      return
    }
    case 'sentry': {
      box(c, INK, x - 7, y - 14, 14, 14)
      box(c, flash ? '#ffffff' : '#a8563f', x - 6, y - 13, 12, 12)
      const eye = foe.t > 1.4 ? '#ffffff' : '#ffd23f'
      box(c, eye, x - 3, y - 10, 6, 6)
      box(c, INK, x - 1, y - 8, 2, 2)
      return
    }
    case 'hopper': {
      const crouch = foe.ground ? 2 : 0
      box(c, INK, x - 8, y - 14 + crouch, 16, 12)
      box(c, flash ? '#ffffff' : '#e8903a', x - 7, y - 13 + crouch, 14, 10)
      box(c, '#ffffff', x - 4, y - 11 + crouch, 3, 3)
      box(c, '#ffffff', x + 2, y - 11 + crouch, 3, 3)
      box(c, INK, x - 8, y - 3, 4, 3)
      box(c, INK, x + 4, y - 3, 4, 3)
      return
    }
    case 'pod': {
      const pulse = Math.sin(time * 3 + foe.seed * 6) * 1.5
      c.fillStyle = INK
      c.beginPath(); c.ellipse(x, y - 8, 9 + pulse, 9, 0, 0, Math.PI * 2); c.fill()
      c.fillStyle = flash ? '#ffffff' : '#b05ad0'
      c.beginPath(); c.ellipse(x, y - 8, 8 + pulse, 8, 0, 0, Math.PI * 2); c.fill()
      box(c, '#ffb8ff', x - 3, y - 12, 3, 3)
      box(c, '#5a2a6a', x - 1, y - 1, 2, 4)
      return
    }
    case 'warden': {
      const open = foe.mode === 'open'
      const step = Math.floor(foe.x / 6) % 2
      box(c, INK, x - 24, y - 34, 48, 26)
      box(c, flash ? '#ffffff' : '#5a7088', x - 23, y - 33, 46, 24)
      box(c, '#8aa0b8', x - 23, y - 33, 46, 3)
      box(c, '#2e5a66', x - 23, y - 14, 46, 4)
      // Its core, behind plates that slide apart while it cools.
      box(c, INK, x - 9, y - 28, 18, 13)
      box(c, open ? (Math.floor(time * 10) % 2 ? '#ff5a3a' : '#ffd23f') : '#3a4a5a', x - 8, y - 27, 16, 11)
      if (!open) { box(c, '#8aa0b8', x - 8, y - 27, 7, 11); box(c, '#8aa0b8', x + 1, y - 27, 7, 11) }
      for (let i = 0; i < 4; i++) {
        const lx = x - 20 + i * 13
        box(c, INK, lx, y - 10, 4, 10 - ((i + step) % 2) * 2)
      }
      box(c, INK, x + foe.dir * 22 - 5, y - 40, 10, 12)
      box(c, '#c8ccd8', x + foe.dir * 22 - 4, y - 39, 8, 10)
      return
    }
    case 'wyrm': {
      if (foe.mode === 'hide') return
      const trail = foe.trail ?? []
      for (let i = trail.length - 1; i >= 4; i -= 4) {
        const p = trail[i]!
        const r = 7 - i / 10
        c.fillStyle = INK
        c.beginPath(); c.arc(p.x - (x - foe.x) * 0 - (foe.x - x), p.y - (foe.y - y), r + 1, 0, Math.PI * 2); c.fill()
        c.fillStyle = i % 8 ? '#8a5ac8' : '#c08aff'
        c.beginPath(); c.arc(p.x - (foe.x - x), p.y - (foe.y - y), r, 0, Math.PI * 2); c.fill()
      }
      const hx = x
      const hy = y - s.h / 2
      c.fillStyle = INK
      c.beginPath(); c.arc(hx, hy, 11, 0, Math.PI * 2); c.fill()
      c.fillStyle = flash ? '#ffffff' : '#e8c8ff'
      c.beginPath(); c.arc(hx, hy, 10, 0, Math.PI * 2); c.fill()
      box(c, '#ff3a8a', hx + foe.dir * 4 - 2, hy - 4, 4, 4)
      box(c, '#c08aff', hx - 2, hy - 15, 4, 6)
      box(c, '#c08aff', hx - 8, hy - 12, 3, 5)
      box(c, '#c08aff', hx + 5, hy - 12, 3, 5)
      return
    }
    case 'heart': {
      const open = foe.mode === 'open'
      const beat = 1 + Math.sin(time * (open ? 9 : 5)) * 0.06
      const cy = y - 30
      c.save()
      c.translate(x, cy)
      c.scale(beat, beat)
      // Vines into the wall.
      c.fillStyle = '#5a2a3a'
      for (let i = -2; i <= 2; i++) c.fillRect(0, i * 12, 40, 4)
      c.fillStyle = INK
      c.beginPath(); c.ellipse(0, 0, 25, 31, 0, 0, Math.PI * 2); c.fill()
      c.fillStyle = flash ? '#ffffff' : '#c83a5a'
      c.beginPath(); c.ellipse(0, 0, 24, 30, 0, 0, Math.PI * 2); c.fill()
      c.fillStyle = '#ff8aa0'
      c.beginPath(); c.ellipse(-8, -10, 6, 8, 0, 0, Math.PI * 2); c.fill()
      // Crystal petals close over it, then part.
      const part = open ? 22 : 4
      c.fillStyle = '#c08aff'
      for (const side of [-1, 1]) {
        c.beginPath(); c.moveTo(-26, side * part); c.lineTo(-6, side * (part + 26)); c.lineTo(14, side * part); c.closePath(); c.fill()
      }
      if (open) { c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(-4, 0, 6 + Math.sin(time * 12) * 1.5, 0, Math.PI * 2); c.fill() }
      c.restore()
      return
    }
  }
}

function drawShots(c: Ctx, g: Game, ox: number, oy: number, time: number) {
  for (const shot of g.shots) {
    const x = Math.round(shot.x - ox)
    const y = Math.round(shot.y - oy)
    if (shot.kind === 'beam') {
      const along = Math.abs(shot.vx) > Math.abs(shot.vy)
      box(c, '#ffd23f', x - (along ? 4 : 1), y - (along ? 1 : 4), along ? 8 : 3, along ? 3 : 8)
      box(c, '#ffffff', x - 1, y - 1, 2, 2)
    } else if (shot.kind === 'rocket') {
      const along = Math.abs(shot.vx) > Math.abs(shot.vy)
      box(c, INK, x - (along ? 6 : 2), y - (along ? 2 : 6), along ? 12 : 5, along ? 5 : 12)
      box(c, '#ff8a3a', x - (along ? 5 : 1), y - (along ? 1 : 5), along ? 10 : 3, along ? 3 : 10)
      box(c, Math.floor(time * 30) % 2 ? '#ffd23f' : '#ffffff', x - Math.sign(shot.vx) * 6 - 1, y - Math.sign(shot.vy) * 6 - 1, 3, 3)
    } else if (shot.kind === 'bolt') {
      box(c, '#ff3a5a', x - 3, y - 3, 6, 6)
      box(c, '#ffffff', x - 1, y - 1, 2, 2)
    } else if (shot.kind === 'spore') {
      c.fillStyle = '#d08aff'
      c.beginPath(); c.arc(x, y, 4 + Math.sin(time * 10) * 0.8, 0, Math.PI * 2); c.fill()
      box(c, '#ffffff', x - 1, y - 2, 2, 2)
    } else if (shot.kind === 'shard') {
      box(c, '#e8c8ff', x - 4, y - 2, 8, 4)
    }
  }
  for (const drop of g.drops) {
    const x = Math.round(drop.x - ox)
    const y = Math.round(drop.y - oy + Math.sin(time * 6) * 1.5)
    if (drop.life < 2 && Math.floor(time * 10) % 2) continue
    if (drop.kind === 'energy') { box(c, INK, x - 4, y - 4, 8, 8); box(c, '#ff5aa0', x - 3, y - 3, 6, 6); box(c, '#ffffff', x - 2, y - 2, 2, 2) }
    else if (drop.kind === 'rocket') { box(c, INK, x - 2, y - 5, 5, 10); box(c, '#ff8a3a', x - 1, y - 4, 3, 8) }
    else { box(c, INK, x - 7, y - 7, 14, 14); box(c, Math.floor(time * 6) % 2 ? '#ffd23f' : '#ffffff', x - 6, y - 6, 12, 12); box(c, INK, x - 2, y - 2, 4, 4) }
  }
}

function drawEffects(c: Ctx, g: Game, ox: number, oy: number) {
  for (const e of g.effects) {
    if (e.t < 0) continue
    const x = e.x - ox
    const y = e.y - oy
    const k = e.t / 0.45
    if (e.kind === 'boom') {
      c.globalAlpha = 1 - k
      c.fillStyle = k < 0.3 ? '#ffffff' : '#ff8a3a'
      c.beginPath(); c.arc(x, y, 6 + k * 16, 0, Math.PI * 2); c.fill()
      c.globalAlpha = 1
    } else if (e.kind === 'spark') {
      c.fillStyle = '#ffd23f'
      const r = 2 + k * 6
      for (let i = 0; i < 4; i++) c.fillRect(Math.round(x + Math.cos(i * 1.6) * r), Math.round(y + Math.sin(i * 1.6) * r), 2, 2)
    } else {
      c.globalAlpha = 1 - k
      box(c, '#c8ccd8', x - 6 - k * 6, y - 2, 4, 2)
      box(c, '#c8ccd8', x + 2 + k * 6, y - 2, 4, 2)
      c.globalAlpha = 1
    }
  }
}

function drawHud(c: Ctx, g: Game, time: number) {
  const s = g.save
  box(c, '#000000a0', 0, 0, SCREEN_W, 13)
  write(c, 'EN', 4, 4, '#ffd23f')
  const tanks = Math.floor((s.maxEnergy - 99) / 50)
  write(c, String(Math.max(0, Math.ceil(s.energy))).padStart(3, '0'), 14, 4, s.energy < 30 && Math.floor(time * 4) % 2 ? '#ff3a3a' : '#ffffff')
  const bar = Math.max(0, Math.min(1, s.energy / s.maxEnergy))
  box(c, '#2a2a3a', 30, 4, 50, 5)
  box(c, s.energy < 30 ? '#ff3a3a' : '#3ad6ff', 30, 4, Math.round(50 * bar), 5)
  for (let i = 0; i < tanks; i++) box(c, '#ff5aa0', 84 + i * 6, 4, 4, 5)
  if (s.maxRockets) {
    const x = 112
    box(c, g.armed ? '#ffd23f' : '#3a3a4a', x - 2, 2, 26, 9)
    box(c, '#000000', x - 1, 3, 24, 7)
    box(c, '#ff8a3a', x, 4, 6, 5)
    write(c, String(s.rockets).padStart(2, '0'), x + 9, 4, '#ffffff')
  }
  if (s.escape !== undefined) {
    const left = Math.max(0, s.escape)
    const text = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`
    box(c, '#ff3a3a', 186, 1, 66, 11)
    write(c, 'ESCAPE', 190, 4, '#ffffff')
    write(c, text, 220 + (left < 60 ? 4 : 0), 4, Math.floor(time * 4) % 2 ? '#ffd23f' : '#ffffff')
  }
}

// ── The whole screen ────────────────────────────────────────────────────────

export function drawGame(c: Ctx, g: Game, time: number) {
  c.imageSmoothingEnabled = false
  const z = ZONES[g.room.zone]
  let cx = g.cam.x
  let cy = g.cam.y
  if (g.shake > 0) { cx += Math.sin(time * 70) * 2; cy += Math.cos(time * 60) * 2 }
  const ox = Math.round(cx)
  const oy = Math.round(cy)
  background(c, g, z)
  if (g.save.escape !== undefined) {
    c.globalAlpha = 0.12 + Math.sin(time * 6) * 0.08
    box(c, '#ff2a1a', 0, 0, SCREEN_W, SCREEN_H)
    c.globalAlpha = 1
  }
  const b = roomBounds(g.room)
  c.drawImage(roomLayer(g, g.room), b.left - ox, b.top - oy)
  liveTiles(c, g, g.room, ox, oy, time)
  for (const foe of g.foes) drawFoe(c, foe, Math.round(foe.x - ox), Math.round(foe.y - oy), time)
  drawProbe(c, g, Math.round(g.body.x - ox), Math.round(g.body.y - oy), time)
  drawShots(c, g, ox, oy, time)
  drawEffects(c, g, ox, oy)
  if (g.phase === 'dead') {
    c.globalAlpha = Math.min(0.8, g.dead / 1.4)
    box(c, '#000000', 0, 0, SCREEN_W, SCREEN_H)
    c.globalAlpha = 1
  }
  drawHud(c, g, time)
}

/** The station's map: the screens seen, each room's outline, where the probe is. */
export function drawMap(c: Ctx, g: Game, time: number) {
  box(c, '#000000e0', 0, 0, SCREEN_W, SCREEN_H)
  const cell = 24
  const ch = 18
  const left = Math.round((SCREEN_W - WORLD_W * cell) / 2)
  const top = 30
  const seen = new Set(g.save.explored)
  for (const room of ROOMS) {
    const z = ZONES[room.zone]
    for (let y = 0; y < room.h; y++) {
      for (let x = 0; x < room.w; x++) {
        if (!seen.has(`${room.x + x},${room.y + y}`)) continue
        box(c, z.wall, left + (room.x + x) * cell, top + (room.y + y) * ch, cell, ch)
      }
    }
    const any = Array.from({ length: room.w * room.h }, (_, i) => `${room.x + (i % room.w)},${room.y + Math.floor(i / room.w)}`).some(k => seen.has(k))
    if (!any) continue
    c.strokeStyle = z.light
    c.lineWidth = 1
    c.strokeRect(left + room.x * cell + 0.5, top + room.y * ch + 0.5, room.w * cell - 1, room.h * ch - 1)
    room.tiles.forEach((line, r) => [...line].forEach((char, q) => {
      const x = left + room.x * cell + (q / SCREEN_COLS) * cell
      const y = top + room.y * ch + (r / SCREEN_ROWS) * ch
      if (char === 'S') box(c, '#ffd23f', x - 1, y - 1, 3, 3)
      if (char === 'Y' && room.boss && !g.save.bosses.includes(room.boss)) box(c, '#ff3a3a', x - 1, y - 2, 3, 3)
      if (char === 'H') box(c, '#ffffff', x - 2, y - 1, 5, 3)
    }))
  }
  const px = left + (g.body.x / VIEW_W) * cell
  const py = top + ((g.body.y - 11) / VIEW_H) * ch
  if (Math.floor(time * 4) % 2) box(c, '#ffffff', px - 2, py - 2, 4, 4)
  void WORLD_H
}
