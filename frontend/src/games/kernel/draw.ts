import { hash, write } from '../retro/gfx'
import { allChips, bladeAngle, bladePoints, foeHalf, isBoss, npcsHere, TILE, tileAt, VEC, VIEW_H, VIEW_W, type Foe, type Game } from './logic'
import { AREAS, CHIPS, ROOM_H, ROOM_W, type AreaId, type Item } from './world'

/** Kernel Quest drawn: a bar of cells and tools on top, the room below it, 256 × 192 pixels of green light. */
export const SCREEN_W = VIEW_W
export const HUD_H = 16
export const SCREEN_H = VIEW_H + HUD_H

type Ctx = CanvasRenderingContext2D
const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), w, h)
}

const GREEN = '#39ff7a'
const MID = '#1fae52'
const DIM = '#0f5a2c'
const CYAN = '#4ff4ff'
const MAGENTA = '#ff3ad8'
const RED = '#ff3a4a'
const AMBER = '#ffb020'
const INK = '#000000'

/** Each place's light: floor, its grid, wall, the wall's lit edge, its shadow, and what glows. */
type Theme = { floor: string; line: string; wall: string; edge: string; dark: string; glow: string }
const THEME: Record<AreaId, Theme> = {
  over: { floor: '#020a05', line: '#0a2414', wall: '#0b1e14', edge: '#1fae52', dark: '#03100a', glow: GREEN },
  cache: { floor: '#04110a', line: '#0d2a19', wall: '#0e2c1b', edge: GREEN, dark: '#031009', glow: GREEN },
  archive: { floor: '#050c18', line: '#0f2240', wall: '#0d2142', edge: '#4fb8ff', dark: '#030914', glow: CYAN },
  firewall: { floor: '#120505', line: '#2c0c0c', wall: '#3a1008', edge: '#ff6a2a', dark: '#100303', glow: AMBER },
  kernel: { floor: '#0c0515', line: '#230f38', wall: '#2a1048', edge: '#c06aff', dark: '#090311', glow: '#e08aff' },
}
const theme = (g: Game) => THEME[g.save.area]

const GLYPHS = '01AFXZ7KE3'
const glyphAt = (n: number) => GLYPHS[Math.floor(n * GLYPHS.length) % GLYPHS.length]!

// ── Tiles ───────────────────────────────────────────────────────────────────

function floor(c: Ctx, t: Theme, x: number, y: number, col: number, row: number) {
  box(c, t.floor, x, y, 16, 16)
  c.fillStyle = t.line
  c.fillRect(x, y, 16, 1)
  c.fillRect(x, y, 1, 16)
  const n = hash(col * 31 + row * 17)
  if (n > 0.9) box(c, t.line, x + 4 + Math.floor(n * 40) % 8, y + 6 + Math.floor(n * 70) % 6, 2, 2)
}

/** A trace on the circuit floor, joined to the traces beside it. */
function trace(c: Ctx, g: Game, t: Theme, x: number, y: number, col: number, row: number) {
  floor(c, t, x, y, col, row)
  const joins = (cc: number, rr: number) => 'pE'.includes(tileAt(g, cc, rr))
  const n = joins(col, row - 1)
  const s = joins(col, row + 1)
  const w = joins(col - 1, row)
  const e = joins(col + 1, row)
  c.fillStyle = DIM
  if (n) c.fillRect(x + 7, y, 2, 9)
  if (s) c.fillRect(x + 7, y + 7, 2, 9)
  if (w) c.fillRect(x, y + 7, 9, 2)
  if (e) c.fillRect(x + 7, y + 7, 9, 2)
  const count = [n, s, w, e].filter(Boolean).length
  if (count === 1) {
    box(c, MID, x + 6, y + 6, 4, 4)
    box(c, t.floor, x + 7, y + 7, 2, 2)
  }
}

function wall(c: Ctx, g: Game, t: Theme, x: number, y: number, col: number, row: number) {
  box(c, t.wall, x, y, 16, 16)
  box(c, t.dark, x + 1, y + 1, 14, 14)
  box(c, t.wall, x + 2, y + 2, 12, 12)
  const n = hash(col * 13 + row * 7)
  c.fillStyle = t.dark
  if (n < 0.5) { c.fillRect(x + 4, y + 5, 8, 1); c.fillRect(x + 4, y + 8, 8, 1); c.fillRect(x + 4, y + 11, 8, 1) }
  else { c.fillRect(x + 5, y + 4, 1, 8); c.fillRect(x + 10, y + 4, 1, 8) }
  // A glowing seam where wall meets floor.
  const open = (cc: number, rr: number) => !'#TrRKLcZF'.includes(tileAt(g, cc, rr))
  c.fillStyle = t.edge
  c.globalAlpha = 0.55
  if (open(col, row + 1)) c.fillRect(x, y + 15, 16, 1)
  if (open(col, row - 1)) c.fillRect(x, y, 16, 1)
  if (open(col - 1, row)) c.fillRect(x, y, 1, 16)
  if (open(col + 1, row)) c.fillRect(x + 15, y, 1, 16)
  c.globalAlpha = 1
}

function chest(c: Ctx, t: Theme, x: number, y: number, open: boolean) {
  box(c, INK, x + 1, y + 3, 14, 12)
  box(c, '#1a2a3a', x + 2, y + 4, 12, 10)
  box(c, t.glow, x + 2, y + 4, 12, 1)
  box(c, t.glow, x + 2, y + 13, 12, 1)
  box(c, t.glow, x + 2, y + 4, 1, 10)
  box(c, t.glow, x + 13, y + 4, 1, 10)
  if (open) {
    box(c, INK, x + 4, y + 6, 8, 6)
    box(c, t.line, x + 5, y + 7, 6, 4)
  } else {
    box(c, AMBER, x + 7, y + 7, 2, 3)
    box(c, '#ffffff', x + 7, y + 7, 1, 1)
  }
}

function tile(c: Ctx, g: Game, char: string, x: number, y: number, col: number, row: number) {
  const t = theme(g)
  const above = g.save.area === 'over'
  switch (char) {
    case ',': {
      floor(c, t, x, y, col, row)
      c.globalAlpha = 0.6
      write(c, glyphAt(hash(col * 3 + row * 11)), x + 6, y + 5, DIM)
      c.globalAlpha = 1
      return
    }
    case 'p': return trace(c, g, t, x, y, col, row)
    case '#': return wall(c, g, t, x, y, col, row)
    case 'T': {
      floor(c, t, x, y, col, row)
      box(c, '#00000088', x + 3, y + 13, 12, 3)
      box(c, INK, x + 2, y, 12, 15)
      box(c, '#0e1a22', x + 3, y + 1, 10, 13)
      for (let i = 0; i < 4; i++) box(c, '#06100c', x + 4, y + 2 + i * 3, 8, 2)
      box(c, MID, x + 3, y + 1, 10, 1)
      return
    }
    case 'b': {
      floor(c, t, x, y, col, row)
      box(c, INK, x + 3, y + 2, 10, 13)
      box(c, '#5a6a62', x + 4, y + 3, 8, 11)
      box(c, '#2a3a32', x + 9, y + 3, 3, 3)
      box(c, '#8a9a92', x + 9, y + 3, 1, 1)
      c.fillStyle = '#2f4038'
      for (let i = 0; i < 3; i++) c.fillRect(x + 5, y + 7 + i * 2, 4 + ((col + row + i) % 3), 1)
      if (hash(col + row * 5) > 0.5) box(c, MAGENTA, x + 4, y + 9, 3, 1)
      return
    }
    case 'r':
    case 'R': {
      floor(c, t, x, y, col, row)
      c.fillStyle = '#8a9a9a'
      for (let i = 0; i < 4; i++) {
        c.fillRect(x + 4 + i * 2 + i, y + 1, 1, 2)
        c.fillRect(x + 4 + i * 2 + i, y + 13, 1, 2)
        c.fillRect(x + 1, y + 4 + i * 2 + i, 2, 1)
        c.fillRect(x + 13, y + 4 + i * 2 + i, 2, 1)
      }
      box(c, INK, x + 3, y + 3, 10, 10)
      box(c, '#14181c', x + 4, y + 4, 8, 8)
      box(c, '#3a4048', x + 5, y + 5, 2, 2)
      if (char === 'R') {
        c.fillStyle = MAGENTA
        for (const [cx, cy] of [[8, 4], [9, 5], [8, 6], [10, 7], [9, 8], [7, 9], [6, 10], [11, 9]]) c.fillRect(x + cx!, y + cy!, 1, 1)
        box(c, MAGENTA, x + 1, y + 8, 3, 1)
        box(c, CYAN, x + 12, y + 5, 3, 1)
      }
      return
    }
    case 'w': return box(c, '#01181c', x, y, 16, 16)
    case 'v': return box(c, '#000000', x, y, 16, 16)
    case 'o': {
      const wet = tileAt(g, col + 1, row) === 'w' || tileAt(g, col - 1, row) === 'w'
      if (wet) box(c, '#01181c', x, y, 16, 16)
      else floor(c, t, x, y, col, row)
      box(c, INK, x + 2, y + 2, 12, 12)
      box(c, '#1a3a4a', x + 3, y + 3, 10, 10)
      box(c, CYAN, x + 4, y + 4, 8, 8)
      box(c, '#06202a', x + 6, y + 6, 4, 4)
      box(c, '#ffffff', x + 4, y + 4, 2, 1)
      return
    }
    case 'N':
    case 'n': {
      box(c, '#000000', x, y, 16, 16)
      box(c, INK, x + 3, y + 9, 10, 6)
      box(c, '#2a3440', x + 4, y + 10, 8, 4)
      return
    }
    case 'G':
    case 'H':
    case 'D':
    case '.':
    case 'Q':
    case 'Y':
    case 'X':
    case '^':
      floor(c, t, x, y, col, row)
      if (char === 'D') box(c, t.dark, x + 1, y + 1, 15, 15)
      if (char === 'X') {
        box(c, INK, x + 2, y + 2, 12, 12)
        box(c, t.line, x + 3, y + 3, 10, 10)
        box(c, t.edge, x + 6, y + 6, 4, 4)
      }
      return
    case 'E': {
      box(c, '#000000', x, y, 16, 16)
      for (let i = 0; i < 4; i++) {
        c.globalAlpha = 1 - i * 0.22
        box(c, GREEN, x + 2 + i, y + 3 + i * 3, 12 - i * 2, 1)
      }
      c.globalAlpha = 1
      box(c, MID, x, y, 16, 1)
      box(c, MID, x, y, 1, 16)
      box(c, MID, x + 15, y, 1, 16)
      return
    }
    case 'S': {
      if (above) {
        floor(c, t, x, y, col, row)
        box(c, INK, x + 2, y + 2, 12, 10)
        box(c, '#06140c', x + 3, y + 3, 10, 8)
        box(c, MID, x + 4, y + 5, 6, 1)
        box(c, MID, x + 4, y + 7, 4, 1)
        box(c, INK, x + 6, y + 12, 4, 3)
        return
      }
      floor(c, t, x, y, col, row)
      for (let i = 0; i < 4; i++) box(c, i % 2 ? t.edge : t.wall, x + 2, y + 2 + i * 3, 12, 2)
      return
    }
    case 'K': {
      box(c, '#14061e', x, y, 16, 16)
      box(c, '#7a2ac0', x + 1, y + 1, 14, 14)
      box(c, '#2a0a40', x + 2, y + 2, 12, 12)
      return
    }
    case 'C': return (floor(c, t, x, y, col, row), chest(c, t, x, y, false))
    case 'O': return (floor(c, t, x, y, col, row), chest(c, t, x, y, true))
    case 'L':
    case 'c': {
      wall(c, g, t, x, y, col, row)
      if (char === 'L') {
        box(c, INK, x + 2, y + 2, 12, 12)
        box(c, '#2a2010', x + 3, y + 3, 10, 10)
        box(c, AMBER, x + 6, y + 5, 4, 3)
        box(c, AMBER, x + 7, y + 8, 2, 3)
      } else {
        c.fillStyle = t.dark
        for (const [cx, cy] of [[7, 2], [8, 3], [7, 4], [9, 5], [8, 6], [10, 7], [9, 8], [6, 7], [5, 8], [8, 10], [7, 11], [9, 12]]) c.fillRect(x + cx!, y + cy!, 2, 1)
      }
      return
    }
    case 'Z': {
      floor(c, t, x, y, col, row)
      box(c, INK, x + 1, y + 1, 14, 12)
      box(c, '#101820', x + 2, y + 2, 12, 10)
      box(c, '#06100c', x + 3, y + 3, 10, 8)
      box(c, INK, x + 5, y + 13, 6, 2)
      return
    }
    case 'F': {
      floor(c, t, x, y, col, row)
      box(c, INK, x + 4, y + 1, 8, 15)
      box(c, t.wall, x + 5, y + 2, 6, 13)
      return
    }
    default:
      floor(c, t, x, y, col, row)
  }
}

const layers = new Map<string, { canvas: HTMLCanvasElement; version: number }>()

function roomLayer(g: Game, cx: number, cy: number): HTMLCanvasElement {
  const id = `${g.save.area}:${cx},${cy}`
  let layer = layers.get(id)
  if (!layer) {
    const canvas = document.createElement('canvas')
    canvas.width = VIEW_W
    canvas.height = VIEW_H
    layer = { canvas, version: -1 }
    layers.set(id, layer)
  }
  if (layer.version !== g.version) {
    layer.version = g.version
    const c = layer.canvas.getContext('2d')!
    for (let r = 0; r < ROOM_H; r++) {
      for (let q = 0; q < ROOM_W; q++) tile(c, g, tileAt(g, cx * ROOM_W + q, cy * ROOM_H + r), q * TILE, r * TILE, cx * ROOM_W + q, cy * ROOM_H + r)
    }
  }
  return layer.canvas
}

/** The tiles that move: streams of digits, voids, gates, nodes, towers' lights, the seal. */
function liveTiles(c: Ctx, g: Game, cx: number, cy: number, ox: number, oy: number, time: number) {
  const t = theme(g)
  const shut = g.phase === 'play' && g.foes.some(foe => foe.hp > 0)
  for (let r = 0; r < ROOM_H; r++) {
    for (let q = 0; q < ROOM_W; q++) {
      const col = cx * ROOM_W + q
      const row = cy * ROOM_H + r
      const char = tileAt(g, col, row)
      const x = ox + q * TILE
      const y = oy + r * TILE
      if (x < -16 || y < -16 || x > SCREEN_W || y > SCREEN_H) continue
      if (char === 'w') {
        // Digits pour down the stream.
        for (let i = 0; i < 2; i++) {
          const n = hash(col * 7 + i * 13)
          const fall = (time * (22 + n * 18) + n * 64 + row * 16) % 32
          const gy = y + fall - 8
          if (gy < y - 4 || gy > y + 12) continue
          c.globalAlpha = 0.45 + n * 0.4
          write(c, glyphAt(hash(Math.floor(time * 3 + col + i * 5))), x + 2 + i * 7, gy, i ? CYAN : '#2adfa0')
        }
        c.globalAlpha = 1
        const edge = (cc: number, rr: number) => !'wvo'.includes(tileAt(g, cc, rr))
        c.fillStyle = CYAN
        c.globalAlpha = 0.5 + Math.sin(time * 3 + col + row) * 0.2
        if (edge(col, row - 1)) c.fillRect(x, y, 16, 1)
        if (edge(col, row + 1)) c.fillRect(x, y + 15, 16, 1)
        if (edge(col - 1, row)) c.fillRect(x, y, 1, 16)
        if (edge(col + 1, row)) c.fillRect(x + 15, y, 1, 16)
        c.globalAlpha = 1
      } else if (char === 'v') {
        const n = hash(col * 11 + row * 3)
        const fall = (time * (8 + n * 6) + n * 40) % 20
        c.globalAlpha = 0.25
        write(c, glyphAt(n), x + 6, y + fall - 3, t.edge)
        c.globalAlpha = 1
      } else if (char === 'N' || char === 'n') {
        const lit = char === 'n'
        const pulse = Math.sin(time * (lit ? 6 : 2) + col) * 0.5 + 0.5
        box(c, INK, x + 4, y + 2, 8, 8)
        box(c, lit ? GREEN : '#1a3a28', x + 5, y + 3, 6, 6)
        if (lit) {
          c.globalAlpha = 0.25 + pulse * 0.3
          c.fillStyle = GREEN
          c.beginPath(); c.arc(x + 8, y + 6, 8 + pulse * 2, 0, Math.PI * 2); c.fill()
          c.globalAlpha = 1
          box(c, '#ffffff', x + 6, y + 4, 2, 2)
        } else box(c, pulse > 0.5 ? MID : DIM, x + 7, y + 5, 2, 2)
      } else if (char === 'G' || (char === 'H' && shut && Math.floor(col / ROOM_W) === g.room.cx && Math.floor(row / ROOM_H) === g.room.cy)) {
        const flick = Math.sin(time * 30 + col * 2) > -0.6
        c.fillStyle = RED
        c.globalAlpha = flick ? 0.95 : 0.55
        for (let i = 2; i < 15; i += 4) c.fillRect(x + i, y, 1, 16)
        c.globalAlpha = 0.25
        box(c, RED, x, y, 16, 16)
        c.globalAlpha = 1
        box(c, '#ffd0d0', x + 6, y + 7, 4, 2)
      } else if (char === 'T') {
        for (let i = 0; i < 4; i++) {
          const on = hash(Math.floor(time * (2 + i)) + col * 5 + row * 3 + i) > 0.45
          box(c, on ? (i % 3 === 2 ? AMBER : GREEN) : DIM, x + 5 + ((col + i) % 3) * 2, y + 2 + i * 3, 1, 1)
          box(c, on ? MID : DIM, x + 10, y + 2 + i * 3, 1, 1)
        }
      } else if (char === 'E') {
        const k = (time * 1.5) % 1
        c.globalAlpha = 1 - k
        box(c, GREEN, x + 2 + k * 5, y + 3 + k * 9, 12 - k * 10, 1)
        c.globalAlpha = 1
      } else if (char === 'K') {
        const ready = allChips(g)
        const pulse = Math.sin(time * (ready ? 6 : 1.5)) * 0.5 + 0.5
        box(c, ready ? '#e08aff' : '#5a2a8a', x + 4, y + 4, 8, 8)
        c.globalAlpha = 0.4 + pulse * 0.5
        box(c, '#ffffff', x + 7, y + 6, 2, 4)
        c.globalAlpha = 1
        // Three slots in the seal, lit for each chip home.
        if (tileAt(g, col - 1, row) !== 'K') {
          CHIPS.forEach((chip, i) => box(c, g.save.chips.includes(chip) ? AMBER : '#1a0a28', x + 9 + i * 5, y + 13, 3, 2))
        }
      } else if (char === 'F') {
        const pulse = Math.sin(time * 2.5 + col + row) * 0.5 + 0.5
        box(c, t.glow, x + 6, y + 3, 4, 3)
        c.globalAlpha = 0.25 + pulse * 0.35
        box(c, t.glow, x + 4, y + 1, 8, 7)
        c.globalAlpha = 1
        box(c, t.edge, x + 7, y + 7, 2, 7)
      } else if (char === 'Z') {
        const lines = Math.floor(time * 2 + col) % 4
        for (let i = 0; i < 3; i++) box(c, i === lines % 3 ? t.glow : t.edge, x + 4, y + 4 + i * 2, 3 + ((col + i + lines) % 5), 1)
      } else if (char === '^') {
        const on = Math.sin(time * 9 + col * 0.7 + row) > 0
        c.fillStyle = on ? AMBER : '#5a3a08'
        for (let i = 0; i < 3; i++) {
          const yy = y + 3 + i * 5
          for (let k = 0; k < 14; k += 2) c.fillRect(x + 1 + k, yy + ((k / 2 + i) % 2), 2, 1)
        }
      } else if (char === 'X') {
        if (g.blocks.some(block => block.col === col && block.row === row)) box(c, GREEN, x + 6, y + 6, 4, 4)
      } else if (char === 'O' || char === 'C') {
        if (char === 'C') {
          const pulse = Math.sin(time * 3 + col) * 0.5 + 0.5
          c.globalAlpha = 0.2 + pulse * 0.3
          box(c, t.glow, x + 1, y + 3, 14, 12)
          c.globalAlpha = 1
        }
      }
    }
  }
}

/** The rain of digits over the Grid, faint, behind everything that moves. */
function drawRain(c: Ctx, time: number) {
  for (let i = 0; i < 22; i++) {
    const n = hash(i * 37 + 5)
    const x = Math.floor(n * 64) * 4
    const speed = 30 + n * 50
    const head = ((time * speed + n * 400) % (VIEW_H + 60)) - 30
    for (let k = 0; k < 6; k++) {
      const y = head - k * 7
      if (y < -6 || y > VIEW_H) continue
      c.globalAlpha = (k === 0 ? 0.32 : 0.18 - k * 0.025)
      write(c, glyphAt(hash(Math.floor(time * 4) + i * 3 + k)), x, HUD_H + y, k === 0 ? '#c8ffd8' : GREEN)
    }
  }
  c.globalAlpha = 1
}

// ── Echo, its blade and the foes ────────────────────────────────────────────

function drawHero(c: Ctx, g: Game, x: number, y: number, time: number) {
  if (g.hurt > 0 && Math.floor(time * 16) % 2) return
  if (g.phase === 'dead') {
    // Echo comes apart in a shower of pixels.
    const k = Math.min(1, g.dead / 1.2)
    for (let i = 0; i < 14; i++) box(c, i % 2 ? CYAN : GREEN, x - 5 + (i % 5) * 2 + Math.cos(i) * k * 18, y - 10 + Math.floor(i / 5) * 4 - k * 10 + Math.sin(i * 2) * k * 10, 2, 2)
    return
  }
  let fall = 1
  if (g.falling > 0) fall = g.falling / 0.5
  const s = g.save
  const dir = s.dir
  const step = Math.floor(g.walk * 8) % 2
  c.save()
  c.translate(x, y)
  c.scale(fall, fall)
  box(c, '#00000088', -5, 4, 10, 2)
  // Legs.
  const legA = dir === 'left' || dir === 'right' ? (step ? 1 : -1) : step ? 1 : 0
  box(c, INK, -4, 1, 4, 5 + (legA > 0 ? 0 : -1))
  box(c, INK, 0, 1, 4, 5 + (legA > 0 ? -1 : 0))
  box(c, '#1a2a3a', -3, 2, 2, 3)
  box(c, '#1a2a3a', 1, 2, 2, 3)
  // The coat, with its glowing seams.
  box(c, INK, -6, -6, 12, 9)
  box(c, '#18222e', -5, -5, 10, 7)
  box(c, GREEN, dir === 'up' ? -1 : -5, -5, 1, 7)
  box(c, GREEN, dir === 'up' ? 0 : 4, -5, 1, 7)
  if (dir !== 'up') box(c, '#0e141c', -1, -5, 2, 7)
  // Arms swinging.
  const arm = step ? 1 : -1
  if (dir === 'down' || dir === 'up') { box(c, INK, -7, -5 + arm, 2, 6); box(c, INK, 5, -5 - arm, 2, 6) }
  // The hood and the visor.
  box(c, INK, -5, -13, 10, 8)
  box(c, '#232f3e', -4, -12, 8, 6)
  if (dir === 'down') {
    box(c, '#0a0e14', -3, -10, 6, 4)
    box(c, CYAN, -3, -9, 6, 2)
    box(c, '#ffffff', -2, -9, 1, 1)
  } else if (dir === 'up') {
    box(c, GREEN, -1, -12, 2, 5)
  } else {
    const side = dir === 'right' ? 1 : -1
    box(c, '#0a0e14', side > 0 ? 0 : -4, -10, 4, 4)
    box(c, CYAN, side > 0 ? 1 : -4, -9, 3, 2)
    box(c, INK, side > 0 ? -5 : 3, -11, 2, 5)
  }
  c.restore()
  // Holding up what was found.
  if (g.holding) drawHeld(c, g, x, y - 20, time)
}

function drawHeld(c: Ctx, g: Game, x: number, y: number, time: number) {
  const what = g.holding!
  c.globalAlpha = 0.35
  c.fillStyle = theme(g).glow
  c.beginPath(); c.arc(x, y, 9 + Math.sin(time * 8), 0, Math.PI * 2); c.fill()
  c.globalAlpha = 1
  if (what === 'chip') return drawChip(c, x, y, time, 2)
  if (what === 'heart') return drawCell(c, x - 6, y - 5, 2, 2)
  if (what === 'key') return drawKey(c, x - 4, y - 4)
  if (what === 'bits') return write(c, '01', x - 4, y - 2, GREEN, INK)
  drawItemIcon(c, what, x - 6, y - 6)
}

function drawItemIcon(c: Ctx, item: Item, x: number, y: number) {
  if (item === 'blade') {
    box(c, INK, x + 5, y, 3, 10)
    box(c, CYAN, x + 6, y + 1, 1, 8)
    box(c, '#ffffff', x + 6, y + 1, 1, 3)
    box(c, INK, x + 3, y + 9, 7, 3)
    box(c, GREEN, x + 4, y + 10, 5, 1)
  } else if (item === 'ping') {
    c.strokeStyle = CYAN
    c.lineWidth = 1
    for (const r of [2, 4, 6]) { c.beginPath(); c.arc(x + 3, y + 9, r, -Math.PI / 2, 0); c.stroke() }
    box(c, '#ffffff', x + 2, y + 8, 2, 2)
  } else if (item === 'bombs') {
    box(c, INK, x + 2, y + 3, 9, 9)
    box(c, '#3a3a5a', x + 3, y + 4, 7, 7)
    box(c, MAGENTA, x + 4, y + 6, 5, 1)
    box(c, AMBER, x + 8, y + 1, 2, 2)
  } else if (item === 'pointer') {
    box(c, INK, x + 1, y + 1, 10, 10)
    box(c, '#c8d8e0', x + 2, y + 2, 2, 7)
    box(c, '#c8d8e0', x + 2, y + 2, 7, 2)
    box(c, '#c8d8e0', x + 4, y + 4, 2, 2)
    box(c, '#c8d8e0', x + 6, y + 6, 2, 2)
    box(c, '#c8d8e0', x + 8, y + 8, 2, 2)
  }
}

/** The blade: a line of light that sweeps round. */
function drawBlade(c: Ctx, g: Game, ox: number, oy: number) {
  if (g.swing <= 0) return
  const points = bladePoints(g)
  const a = bladeAngle(g)
  // A faint trail behind the swing.
  c.globalAlpha = 0.3
  c.strokeStyle = CYAN
  c.lineWidth = 4
  c.beginPath()
  c.arc(g.save.x - ox, g.save.y - 2 - oy, 16, a - 0.9, a)
  c.stroke()
  c.globalAlpha = 1
  for (const [i, p] of points.entries()) {
    box(c, INK, p.x - ox - 2, p.y - oy - 2, 4, 4)
    box(c, i === 0 ? GREEN : CYAN, p.x - ox - 1, p.y - oy - 1, 3, 3)
  }
  const tip = points[points.length - 1]!
  box(c, '#ffffff', tip.x - ox - 1, tip.y - oy - 1, 2, 2)
}

function drawFoe(c: Ctx, foe: Foe, x: number, y: number, time: number) {
  if (foe.hp <= 0 && !isBoss(foe.kind)) return
  if (foe.hurt > 0 && Math.floor(time * 20) % 2) {
    c.globalAlpha = 0.5
  }
  const wob = Math.floor(time * 6 + foe.seed * 10) % 2
  const stunned = foe.stun > 0
  switch (foe.kind) {
    case 'bug': {
      box(c, '#00000088', x - 6, y + 4, 12, 2)
      c.fillStyle = INK
      for (let i = -1; i <= 1; i++) { c.fillRect(x - 8, y + i * 3 + wob, 3, 1); c.fillRect(x + 5, y + i * 3 - wob, 3, 1) }
      box(c, INK, x - 6, y - 6, 12, 11)
      box(c, '#6a8a1a', x - 5, y - 5, 10, 9)
      box(c, '#b8e03a', x - 4, y - 4, 3, 2)
      box(c, INK, x, y - 5, 1, 9)
      box(c, stunned ? '#ffffff' : RED, x - 3, y + 2, 2, 2)
      box(c, stunned ? '#ffffff' : RED, x + 1, y + 2, 2, 2)
      break
    }
    case 'spam': {
      const flap = Math.floor(time * 14 + foe.seed * 5) % 2
      box(c, INK, x - 9, y - 4 - flap * 3, 5, 4)
      box(c, INK, x + 4, y - 4 - flap * 3, 5, 4)
      box(c, '#ffd0f0', x - 8, y - 3 - flap * 3, 3, 2)
      box(c, '#ffd0f0', x + 5, y - 3 - flap * 3, 3, 2)
      box(c, INK, x - 5, y - 4, 10, 8)
      box(c, '#f4f0ff', x - 4, y - 3, 8, 6)
      c.fillStyle = MAGENTA
      for (let i = 0; i < 4; i++) { c.fillRect(x - 4 + i, y - 3 + i, 1, 1); c.fillRect(x + 3 - i, y - 3 + i, 1, 1) }
      break
    }
    case 'worm': {
      const v = VEC[foe.dir]
      for (let i = 3; i >= 0; i--) {
        const sx = x - v.x * i * 5 + (v.y ? Math.sin(time * 10 + i) * 2 : 0)
        const sy = y - v.y * i * 5 + (v.x ? Math.sin(time * 10 + i) * 2 : 0)
        box(c, INK, sx - 4, sy - 4, 8, 8)
        box(c, i === 0 ? '#ff5ab8' : i % 2 ? '#b02a80' : '#d03a98', sx - 3, sy - 3, 6, 6)
      }
      box(c, stunned ? '#ffffff' : '#fff04a', x - 2 + v.x * 2, y - 2 + v.y * 2, 2, 2)
      box(c, stunned ? '#ffffff' : '#fff04a', x + 1 + v.x * 2, y - 2 + v.y * 2, 2, 2)
      if (foe.mode === 'charge') box(c, RED, x - 1 + v.x * 4, y - 1 + v.y * 4, 2, 2)
      break
    }
    case 'watcher': {
      const v = VEC[foe.dir]
      box(c, INK, x - 4, y + 2, 8, 5)
      box(c, '#3a4450', x - 3, y + 3, 6, 3)
      box(c, INK, x - 6, y - 8, 12, 11)
      box(c, '#e8f0f4', x - 5, y - 7, 10, 9)
      const charging = foe.mode === 'charge'
      box(c, charging ? '#ffffff' : RED, x - 2 + v.x * 2, y - 4 + v.y * 2, 4, 4)
      box(c, INK, x - 1 + v.x * 3, y - 3 + v.y * 3, 2, 2)
      if (charging) {
        c.globalAlpha = 0.4
        c.fillStyle = RED
        c.beginPath(); c.arc(x, y - 3, 9, 0, Math.PI * 2); c.fill()
        c.globalAlpha = 1
      }
      break
    }
    case 'virus':
    case 'mite': {
      const big = foe.kind === 'virus'
      const r = big ? 5 : 3
      const spikes = big ? 8 : 6
      c.fillStyle = INK
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * Math.PI * 2 + time * (big ? 1.5 : 4)
        const far = r + 2 + (wob ? 1 : 0)
        c.fillRect(Math.round(x + Math.cos(a) * far) - 1, Math.round(y - 2 + Math.sin(a) * far) - 1, 3, 3)
      }
      c.fillStyle = big ? RED : '#ff7a5a'
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * Math.PI * 2 + time * (big ? 1.5 : 4)
        const far = r + 2 + (wob ? 1 : 0)
        c.fillRect(Math.round(x + Math.cos(a) * far), Math.round(y - 2 + Math.sin(a) * far), 1, 1)
      }
      box(c, INK, x - r - 1, y - 2 - r - 1, r * 2 + 2, r * 2 + 2)
      box(c, big ? '#c0182a' : '#e04a3a', x - r, y - 2 - r, r * 2, r * 2)
      box(c, '#ffb0b0', x - r + 1, y - 2 - r + 1, 2, 2)
      break
    }
    case 'glitch': {
      if (foe.mode === 'hidden') break
      const appear = foe.mode === 'appear'
      for (let i = 0; i < 6; i++) {
        if (appear && hash(Math.floor(time * 30) + i) > 0.5) continue
        const shift = Math.round((hash(Math.floor(time * 12) + i * 7) - 0.5) * (appear ? 10 : 4))
        box(c, i % 2 ? MAGENTA : CYAN, x - 6 + shift, y - 12 + i * 3, 12, 2)
      }
      if (!appear) {
        box(c, INK, x - 3, y - 8, 2, 2)
        box(c, INK, x + 1, y - 8, 2, 2)
      }
      break
    }
    default:
      drawBoss(c, foe, x, y, time)
  }
  c.globalAlpha = 1
  if (stunned) {
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + (i * Math.PI * 2) / 3
      box(c, AMBER, x + Math.cos(a) * 6, y - foeHalf(foe.kind) - 6 + Math.sin(a) * 2, 2, 2)
    }
  }
}

function drawBoss(c: Ctx, foe: Foe, x: number, y: number, time: number) {
  const alpha = c.globalAlpha
  const angry = foe.hp <= foe.max / 2
  if (foe.hp <= 0) {
    // Deleted: the master comes apart, line by line.
    for (let i = 0; i < 10; i++) {
      if (hash(Math.floor(time * 20) + i) > 0.5) continue
      box(c, i % 2 ? GREEN : '#ffffff', x - 14, y - 16 + i * 3, 28, 1)
    }
    return
  }
  switch (foe.kind) {
    case 'overflow': {
      const squash = foe.air > 0 ? 0 : Math.sin(time * 6) * 1.5
      c.globalAlpha = alpha * 0.5
      box(c, INK, x - 12, y + 6, 24, 4)
      c.globalAlpha = alpha
      const top = y - foe.air
      box(c, INK, x - 14 - squash, top - 18 + squash, 28 + squash * 2, 26 - squash)
      box(c, angry ? '#2ad060' : '#1a9a48', x - 13 - squash, top - 17 + squash, 26 + squash * 2, 24 - squash)
      // Data spilling out of it.
      for (let i = 0; i < 6; i++) write(c, glyphAt(hash(Math.floor(time * 4) + i)), x - 11 + (i % 3) * 8, top - 14 + Math.floor(i / 3) * 8, i % 2 ? '#c8ffd8' : '#0a3a1a')
      box(c, INK, x - 7, top - 4, 4, 4)
      box(c, INK, x + 3, top - 4, 4, 4)
      box(c, '#ffffff', x - 6, top - 3, 2, 2)
      box(c, '#ffffff', x + 4, top - 3, 2, 2)
      break
    }
    case 'crawler': {
      c.fillStyle = '#7a5aa8'
      for (let i = 0; i < 4; i++) {
        const lift = Math.sin(time * 14 + i * 1.6) * 2
        for (const side of [-1, 1]) {
          const kx = x + side * (10 + i)
          const ky = y - 8 + i * 5 + lift * side
          c.fillRect(Math.min(x, kx), ky, Math.abs(kx - x), 2)
          c.fillRect(kx + (side > 0 ? 0 : -2), ky, 2, 6)
        }
      }
      box(c, INK, x - 9, y - 12, 18, 18)
      box(c, foe.mode === 'stun' ? '#4a4a5a' : '#2a1a3a', x - 8, y - 11, 16, 16)
      box(c, '#4a2a6a', x - 6, y - 9, 12, 4)
      const eye = foe.mode === 'stun' ? '#ffffff' : angry ? '#ffffff' : RED
      for (const [ex, ey] of [[-5, -3], [-2, -4], [1, -4], [4, -3]]) box(c, eye, x + ex!, y + ey!, 2, 2)
      break
    }
    case 'rootkit': {
      if (foe.mode === 'hidden') break
      const appear = foe.mode === 'appear'
      const bob = Math.sin(time * 3) * 2
      if (appear && Math.floor(time * 24) % 2) break
      box(c, INK, x - 9, y - 20 + bob, 18, 24)
      box(c, '#3a1a5a', x - 8, y - 19 + bob, 16, 22)
      box(c, '#1a0a2a', x - 5, y - 17 + bob, 10, 8)
      box(c, foe.mode === 'linger' ? AMBER : MAGENTA, x - 4, y - 14 + bob, 2, 2)
      box(c, foe.mode === 'linger' ? AMBER : MAGENTA, x + 2, y - 14 + bob, 2, 2)
      for (let i = 0; i < 4; i++) box(c, '#3a1a5a', x - 8 + i * 4 + (Math.floor(time * 8 + i) % 2), y + 3 + bob, 3, 2)
      if (foe.mode === 'cast') {
        c.globalAlpha = 0.5
        c.fillStyle = MAGENTA
        c.beginPath(); c.arc(x, y - 8 + bob, 14 + Math.sin(time * 20) * 2, 0, Math.PI * 2); c.fill()
        c.globalAlpha = 1
      }
      break
    }
    case 'null': {
      const r = 13
      if (foe.mode === 'shield') {
        c.globalAlpha = 0.3 + Math.sin(time * 12) * 0.1
        c.fillStyle = '#ffffff'
        c.beginPath(); c.arc(x, y - 6, r + 6, 0, Math.PI * 2); c.fill()
        c.globalAlpha = 1
      }
      c.fillStyle = INK
      c.beginPath(); c.arc(x, y - 6, r + 1, 0, Math.PI * 2); c.fill()
      c.strokeStyle = angry ? RED : '#e8e8ff'
      c.lineWidth = 1
      for (let i = 0; i < 3; i++) {
        c.globalAlpha = 0.6 - i * 0.15
        c.beginPath(); c.ellipse(x, y - 6, r + 3 + i * 3, 4 + i, time * (0.8 + i * 0.4), 0, Math.PI * 2); c.stroke()
      }
      c.globalAlpha = 1
      // An empty eye that looks at nothing.
      box(c, '#ffffff', x - 4, y - 9, 8, 6)
      box(c, INK, x - 1 + Math.round(Math.sin(time) * 2), y - 8, 2, 4)
      for (let i = 0; i < 5; i++) {
        if (hash(Math.floor(time * 16) + i) > 0.6) box(c, i % 2 ? MAGENTA : CYAN, x - r + hash(i * 3 + Math.floor(time * 9)) * r, y - 18 + i * 5, 8, 1)
      }
      break
    }
  }
}

function drawChip(c: Ctx, x: number, y: number, time: number, scale = 1) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.fillStyle = '#c8b070'
  for (let i = 0; i < 3; i++) {
    c.fillRect(-4 + i * 3, -7, 1, 2)
    c.fillRect(-4 + i * 3, 5, 1, 2)
    c.fillRect(-7, -4 + i * 3, 2, 1)
    c.fillRect(5, -4 + i * 3, 2, 1)
  }
  c.fillStyle = INK
  c.fillRect(-5, -5, 10, 10)
  c.fillStyle = '#2a2010'
  c.fillRect(-4, -4, 8, 8)
  c.fillStyle = Math.sin(time * 6) > 0 ? '#ffe070' : AMBER
  c.fillRect(-2, -2, 4, 4)
  c.restore()
}

/** One cell of integrity: full, half or empty. */
function drawCell(c: Ctx, x: number, y: number, fill: number, scale = 1) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.fillStyle = INK
  c.fillRect(1, 0, 5, 1); c.fillRect(0, 1, 7, 4); c.fillRect(1, 5, 5, 1)
  c.fillStyle = '#0a2a30'
  c.fillRect(1, 1, 5, 4)
  c.fillStyle = CYAN
  if (fill >= 2) c.fillRect(1, 1, 5, 4)
  else if (fill === 1) c.fillRect(1, 1, 2, 4)
  if (fill >= 1) { c.fillStyle = '#ffffff'; c.fillRect(1, 1, 1, 1) }
  c.restore()
}

function drawKey(c: Ctx, x: number, y: number) {
  box(c, INK, x, y, 5, 5)
  box(c, AMBER, x + 1, y + 1, 3, 3)
  box(c, INK, x + 2, y + 2, 1, 1)
  box(c, AMBER, x + 2, y + 5, 1, 4)
  box(c, AMBER, x + 3, y + 7, 2, 1)
}

function drawDrop(c: Ctx, g: Game, drop: Game['drops'][number], x: number, y: number, time: number) {
  if (drop.life < 2 && drop.life !== Infinity && Math.floor(time * 10) % 2) return
  const bob = Math.sin(drop.t * 5) * 1.5
  if (drop.kind === 'heart') drawCell(c, x - 3, y - 3 + bob, 2)
  else if (drop.kind === 'bit') write(c, hash(drop.x + drop.y) > 0.5 ? '1' : '0', x - 1, y - 3 + bob, GREEN, INK)
  else if (drop.kind === 'bits5') { box(c, INK, x - 4, y - 5 + bob, 9, 9); box(c, '#0a3a1a', x - 3, y - 4 + bob, 7, 7); write(c, '5', x - 1, y - 3 + bob, GREEN) }
  else if (drop.kind === 'bombs') drawItemIcon(c, 'bombs', x - 6, y - 7 + bob)
  else if (drop.kind === 'container') drawCell(c, x - 7, y - 6 + bob, 2, 2)
  else if (drop.kind === 'chip') {
    c.globalAlpha = 0.3
    c.fillStyle = AMBER
    c.beginPath(); c.arc(x, y + bob, 12 + Math.sin(time * 4) * 2, 0, Math.PI * 2); c.fill()
    c.globalAlpha = 1
    drawChip(c, x, y + bob, time, 1.6)
  }
  void g
}

function drawShots(c: Ctx, g: Game, ox: number, oy: number, time: number) {
  for (const shot of g.shots) {
    const x = Math.round(shot.x - ox)
    const y = Math.round(shot.y - oy)
    const along = Math.abs(shot.vx) > Math.abs(shot.vy)
    if (shot.kind === 'packet') { box(c, INK, x - 3, y - 3, 6, 6); box(c, '#b8e03a', x - 2, y - 2, 4, 4); box(c, '#ffffff', x - 2, y - 2, 1, 1) }
    else if (shot.kind === 'laser') {
      box(c, RED, x - (along ? 6 : 1), y - (along ? 1 : 6), along ? 12 : 2, along ? 2 : 12)
      box(c, '#ffd0d0', x - (along ? 4 : 0), y - (along ? 0 : 4), along ? 8 : 1, along ? 1 : 8)
    } else if (shot.kind === 'orb') {
      c.fillStyle = MAGENTA
      c.globalAlpha = 0.35
      c.beginPath(); c.arc(x, y, 7 + Math.sin(time * 20) * 1.5, 0, Math.PI * 2); c.fill()
      c.globalAlpha = 1
      c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fill()
      box(c, '#ffffff', x - 1, y - 1, 2, 2)
    } else if (shot.kind === 'web') {
      c.fillStyle = '#e8e8f0'
      c.fillRect(x - 3, y, 7, 1); c.fillRect(x, y - 3, 1, 7)
      c.fillRect(x - 2, y - 2, 1, 1); c.fillRect(x + 2, y + 2, 1, 1); c.fillRect(x + 2, y - 2, 1, 1); c.fillRect(x - 2, y + 2, 1, 1)
    } else if (shot.kind === 'beam') {
      box(c, INK, x - (along ? 7 : 3), y - (along ? 3 : 7), along ? 14 : 6, along ? 6 : 14)
      box(c, CYAN, x - (along ? 6 : 2), y - (along ? 2 : 6), along ? 12 : 4, along ? 4 : 12)
      box(c, '#ffffff', x - (along ? 3 : 1), y - (along ? 1 : 3), along ? 6 : 2, along ? 2 : 6)
    }
  }
  for (const bomb of g.bombsOut) {
    const x = Math.round(bomb.x - ox)
    const y = Math.round(bomb.y - oy)
    const flash = bomb.fuse < 0.5 && Math.floor(time * 16) % 2
    box(c, INK, x - 5, y - 6, 10, 10)
    box(c, flash ? RED : '#3a3a5a', x - 4, y - 5, 8, 8)
    write(c, String(Math.ceil(bomb.fuse * 2)), x - 1, y - 3, flash ? '#ffffff' : MAGENTA)
  }
  const ping = g.ping
  if (ping) {
    const x = Math.round(ping.x - ox)
    const y = Math.round(ping.y - oy)
    c.strokeStyle = CYAN
    c.lineWidth = 1
    const r = 3 + ((time * 20) % 4)
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke()
    box(c, '#ffffff', x - 1, y - 1, 3, 3)
  }
  const ptr = g.pointer
  if (ptr) {
    const v = VEC[ptr.dir]
    const hx = Math.round(g.save.x - ox)
    const hy = Math.round(g.save.y - oy - 2)
    const tx = Math.round(ptr.x - ox)
    const ty = Math.round(ptr.y - oy - 2)
    c.fillStyle = GREEN
    const steps = Math.max(1, Math.floor(ptr.dist / 4))
    for (let i = 1; i < steps; i++) c.fillRect(Math.round(hx + (tx - hx) * (i / steps)), Math.round(hy + (ty - hy) * (i / steps)), 1, 1)
    box(c, INK, tx - 3, ty - 3, 6, 6)
    box(c, '#e8eef6', tx - 2 + v.x, ty - 2 + v.y, 4, 4)
  }
}

function drawEffects(c: Ctx, g: Game, ox: number, oy: number) {
  const glow = theme(g).glow
  for (const e of g.effects) {
    const x = Math.round(e.x - ox)
    const y = Math.round(e.y - oy)
    const k = e.t / 0.5
    if (e.kind === 'poof') {
      for (let i = 0; i < 8; i++) {
        const a = i * 0.8
        box(c, i % 2 ? glow : '#ffffff', x + Math.cos(a) * (3 + k * 12), y + Math.sin(a) * (3 + k * 12), 2, 2)
      }
    } else if (e.kind === 'blast') {
      c.fillStyle = k < 0.3 ? '#ffffff' : MAGENTA
      c.globalAlpha = 1 - k
      c.beginPath(); c.arc(x, y, 8 + k * 22, 0, Math.PI * 2); c.fill()
      c.globalAlpha = 1
    } else if (e.kind === 'shred') {
      for (let i = 0; i < 6; i++) {
        const a = i * 1.1 + 0.3
        box(c, i % 2 ? '#8a9a92' : MAGENTA, x + Math.cos(a) * k * 14, y + Math.sin(a) * k * 8 + k * k * 10 - 3, 2, 2)
      }
    } else if (e.kind === 'hit') {
      if (k < 0.35) {
        c.fillStyle = '#ffffff'
        const r = 3 + k * 20
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4
          c.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 1, 2, 2)
        }
      }
    } else if (e.kind === 'warp') {
      c.globalAlpha = 1 - k
      for (let i = 0; i < 5; i++) box(c, glow, x - 8 + i * 4, y - 12 + ((i * 7 + k * 30) % 24), 1, 6)
      c.globalAlpha = 1
    } else {
      c.fillStyle = e.kind === 'sparkle' ? glow : '#ffffff'
      const r = 2 + k * 6
      c.fillRect(x - r, y, r * 2, 1)
      c.fillRect(x, y - r, 1, r * 2)
    }
  }
}

function drawPeople(c: Ctx, g: Game, ox: number, oy: number, time: number) {
  for (const npc of npcsHere(g)) {
    const x = npc.at.col * TILE + 8 - ox
    const y = npc.at.row * TILE + 8 - oy
    if (x < -16 || y < -16 || x > VIEW_W + 16 || y > SCREEN_H + 16) continue
    const bob = Math.round(Math.sin(time * 2 + npc.at.col) * 0.6)
    box(c, '#00000088', x - 5, y + 4, 10, 2)
    if (npc.id === 'sudo') {
      // An old program in a grey robe, its beard of cables, its amber visor.
      box(c, INK, x - 6, y - 13 + bob, 12, 18)
      box(c, '#5a6068', x - 5, y - 12 + bob, 10, 16)
      box(c, '#3a4048', x - 5, y - 4 + bob, 10, 1)
      box(c, '#20242a', x - 3, y - 10 + bob, 6, 4)
      box(c, AMBER, x - 3, y - 9 + bob, 6, 2)
      c.fillStyle = '#c8c8d0'
      for (let i = 0; i < 4; i++) c.fillRect(x - 3 + i * 2, y - 6 + bob, 1, 3 + (i % 2))
      box(c, INK, x + 6, y - 14, 2, 19)
      box(c, GREEN, x + 6, y - 15 + (Math.floor(time * 2) % 2), 2, 2)
    } else if (npc.id === 'vendor') {
      // A box on wheels with a screen for a face.
      box(c, INK, x - 7, y - 12 + bob, 14, 16)
      box(c, '#2a4a5a', x - 6, y - 11 + bob, 12, 14)
      box(c, INK, x - 5, y - 10 + bob, 10, 7)
      box(c, '#06201a', x - 4, y - 9 + bob, 8, 5)
      write(c, Math.floor(time) % 4 === 0 ? '$$' : '^^', x - 3, y - 9 + bob, GREEN)
      box(c, INK, x - 5, y + 3, 3, 3)
      box(c, INK, x + 2, y + 3, 3, 3)
    } else {
      // A tall archivist in blue, with round lenses.
      box(c, INK, x - 5, y - 15 + bob, 10, 20)
      box(c, '#1a3a7a', x - 4, y - 14 + bob, 8, 18)
      box(c, '#d8c0a0', x - 3, y - 12 + bob, 6, 5)
      box(c, INK, x - 3, y - 11 + bob, 2, 2)
      box(c, INK, x + 1, y - 11 + bob, 2, 2)
      box(c, CYAN, x - 3, y - 11 + bob, 1, 1)
      box(c, CYAN, x + 1, y - 11 + bob, 1, 1)
      box(c, '#e8e0c8', x - 6, y - 4 + bob, 4, 5)
    }
  }
}

// ── The bar on top ──────────────────────────────────────────────────────────

function drawHud(c: Ctx, g: Game, time: number) {
  const s = g.save
  box(c, '#000000', 0, 0, SCREEN_W, HUD_H)
  box(c, DIM, 0, HUD_H - 1, SCREEN_W, 1)
  const cells = s.maxHp / 2
  for (let i = 0; i < cells; i++) {
    const left = s.hp - i * 2
    const low = s.hp <= 2 && Math.floor(time * 4) % 2
    if (low && left > 0) continue
    drawCell(c, 3 + (i % 10) * 8, cells > 10 ? 1 + Math.floor(i / 10) * 7 : 5, left >= 2 ? 2 : left === 1 ? 1 : 0)
  }
  let x = 86
  write(c, '01', x, 6, MID)
  write(c, String(s.bits).padStart(3, '0'), x + 9, 6, '#ffffff')
  x += 24
  if (s.items.includes('bombs')) {
    drawItemIcon(c, 'bombs', x - 2, 1)
    write(c, String(s.bombs).padStart(2, '0'), x + 10, 6, '#ffffff')
    x += 20
  }
  if (s.area !== 'over') {
    drawKey(c, x, 3)
    write(c, String(s.keys[s.area] ?? 0), x + 7, 6, '#ffffff')
    x += 14
  }
  // The three chips, dark until found.
  CHIPS.forEach((chip, i) => {
    if (s.chips.includes(chip)) drawChip(c, 172 + i * 10, 8, time, 0.8)
    else { box(c, '#1a1a10', 168 + i * 10, 4, 8, 8); box(c, '#2a2a18', 170 + i * 10, 6, 4, 4) }
  })
  const slot = (left: number, letter: string) => {
    box(c, MID, left, 1, 24, 14)
    box(c, '#000000', left + 1, 2, 22, 12)
    write(c, letter, left + 2, 6, GREEN)
  }
  slot(201, 'A')
  if (s.items.includes('blade')) drawItemIcon(c, 'blade', 209, 2)
  slot(228, 'B')
  if (s.selected) drawItemIcon(c, s.selected, 237, 2)
}

// ── The whole screen ────────────────────────────────────────────────────────

export function drawGame(c: Ctx, g: Game, time: number) {
  c.imageSmoothingEnabled = false
  box(c, '#000000', 0, 0, SCREEN_W, SCREEN_H)
  drawHud(c, g, time)
  c.save()
  c.beginPath()
  c.rect(0, HUD_H, SCREEN_W, VIEW_H)
  c.clip()
  let camX = g.room.cx * VIEW_W
  let camY = g.room.cy * VIEW_H
  if (g.phase === 'scroll') {
    const k = g.scroll < 0.5 ? 2 * g.scroll * g.scroll : 1 - (-2 * g.scroll + 2) ** 2 / 2
    camX = (g.from.cx + (g.room.cx - g.from.cx) * k) * VIEW_W
    camY = (g.from.cy + (g.room.cy - g.from.cy) * k) * VIEW_H
  }
  if (g.shake > 0) { camX += Math.round(Math.sin(time * 60) * 2); camY += Math.round(Math.cos(time * 50)) }
  const ox = Math.round(camX)
  const oy = Math.round(camY) - HUD_H
  const rooms = g.phase === 'scroll' ? [g.from, g.room] : [g.room]
  for (const room of rooms) {
    c.drawImage(roomLayer(g, room.cx, room.cy), room.cx * VIEW_W - ox, room.cy * VIEW_H - oy)
    liveTiles(c, g, room.cx, room.cy, room.cx * VIEW_W - ox, room.cy * VIEW_H - oy, time)
  }
  if (g.save.area === 'over') drawRain(c, time)
  const t = theme(g)
  for (const block of g.blocks) {
    const bx = (block.col - block.dx * block.slide) * TILE - ox
    const by = (block.row - block.dy * block.slide) * TILE - oy
    if (bx < -16 || by < -16 || bx > SCREEN_W || by > SCREEN_H) continue
    box(c, INK, bx, by, 16, 16)
    box(c, t.edge, bx + 1, by + 1, 14, 14)
    box(c, t.wall, bx + 2, by + 2, 12, 12)
    box(c, t.dark, bx + 4, by + 4, 8, 8)
    box(c, t.edge, bx + 7, by + 7, 2, 2)
  }
  for (const drop of g.drops) drawDrop(c, g, drop, drop.x - ox, drop.y - oy, time)
  drawPeople(c, g, ox, oy, time)
  const sprites: { y: number; draw: () => void }[] = g.foes.map(foe => ({ y: foe.y, draw: () => drawFoe(c, foe, Math.round(foe.x - ox), Math.round(foe.y - oy), time) }))
  sprites.push({ y: g.save.y, draw: () => {
    const up = g.save.dir === 'up'
    if (up) drawBlade(c, g, ox, oy)
    drawHero(c, g, Math.round(g.save.x - ox), Math.round(g.save.y - oy), time)
    if (!up) drawBlade(c, g, ox, oy)
  } })
  sprites.sort((a, b) => a.y - b.y).forEach(sprite => sprite.draw())
  drawShots(c, g, ox, oy, time)
  drawEffects(c, g, ox, oy)
  // The master's strength, along the bottom.
  const boss = g.foes.find(foe => isBoss(foe.kind) && foe.hp > 0)
  if (boss && g.phase !== 'scroll') {
    box(c, INK, 47, SCREEN_H - 8, 162, 5)
    box(c, '#2a0a10', 48, SCREEN_H - 7, 160, 3)
    box(c, RED, 48, SCREEN_H - 7, Math.round((160 * boss.hp) / boss.max), 3)
  }
  // Scan lines, faint, over everything.
  c.globalAlpha = 0.08
  c.fillStyle = '#000000'
  for (let y = HUD_H; y < SCREEN_H; y += 2) c.fillRect(0, y, SCREEN_W, 1)
  c.globalAlpha = 1
  if (g.reboot !== undefined) {
    // The reboot: a line of light sweeps down and leaves the room bright behind it.
    const k = Math.min(1, g.reboot / 3)
    const line = HUD_H + k * VIEW_H
    c.globalAlpha = 0.35
    box(c, GREEN, 0, HUD_H, SCREEN_W, line - HUD_H)
    c.globalAlpha = 1
    box(c, '#ffffff', 0, line - 1, SCREEN_W, 2)
    if (g.reboot > 3) {
      c.globalAlpha = Math.min(1, (g.reboot - 3) / 1.2)
      box(c, '#d8ffe4', 0, HUD_H, SCREEN_W, VIEW_H)
      c.globalAlpha = 1
    }
  }
  if (g.save.flags.includes('rebooted') && g.phase !== 'play') {
    c.globalAlpha = 0.6
    box(c, '#d8ffe4', 0, HUD_H, SCREEN_W, VIEW_H)
    c.globalAlpha = 1
  }
  if (g.phase === 'fade') {
    c.globalAlpha = g.fade < 0.5 ? g.fade * 2 : (1 - g.fade) * 2
    box(c, '#000000', 0, HUD_H, SCREEN_W, VIEW_H)
    c.globalAlpha = 1
  }
  if (g.phase === 'dead') {
    c.globalAlpha = Math.min(0.85, g.dead / 1.2)
    box(c, '#100008', 0, HUD_H, SCREEN_W, VIEW_H)
    c.globalAlpha = 1
    write(c, 'SEGMENTATION FAULT', SCREEN_W / 2 - 36, HUD_H + VIEW_H / 2 - 2, RED)
  }
  c.restore()
}

/** The map for the pause screen: screens or rooms seen, the one Echo is in, the master's. */
export function drawMap(c: Ctx, g: Game, time: number) {
  const s = g.save
  const map = AREAS[s.area]
  const cols = map.cols / ROOM_W
  const rows = map.rows / ROOM_H
  const cell = s.area === 'over' ? 30 : 34
  const ch = Math.round(cell * 0.7)
  const left = Math.round((SCREEN_W - cell * cols) / 2)
  const top = HUD_H + 26
  box(c, '#000000dd', 0, HUD_H, SCREEN_W, VIEW_H)
  const visited = s.visited[s.area] ?? []
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const roomHere = map.tiles[cy * ROOM_H + 5]?.slice(cx * ROOM_W + 1, cx * ROOM_W + ROOM_W - 1).replace(/#/g, '').length
      if (!roomHere && s.area !== 'over') continue
      const seen = visited.includes(`${cx},${cy}`)
      const here = cx === g.room.cx && cy === g.room.cy
      const x = left + cx * cell
      const y = top + cy * ch
      box(c, seen ? GREEN : '#1a2a20', x + 1, y + 1, cell - 2, ch - 2)
      box(c, seen ? '#052a12' : '#050a07', x + 2, y + 2, cell - 4, ch - 4)
      if (here && Math.floor(time * 3) % 2) box(c, CYAN, x + cell / 2 - 3, y + ch / 2 - 3, 6, 6)
      const bossHere = (g.spawns[`${cx},${cy}`] ?? []).some(spawn => isBoss(spawn.kind))
      if (bossHere && seen) box(c, s.beaten.includes(map.boss!) ? '#4a4a4a' : RED, x + 4, y + 4, 4, 4)
      if (s.area === 'over') {
        const ways = Object.keys(map.warps).some(k => { const [col, row] = k.split(',').map(Number); return Math.floor(col! / ROOM_W) === cx && Math.floor(row! / ROOM_H) === cy })
        if (ways && seen) box(c, AMBER, x + cell - 8, y + 4, 4, 4)
      }
    }
  }
}
