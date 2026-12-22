import { hash, stamp, write } from '../retro/gfx'
import { bladeAngle, CHARGE, darkRoom, foeHalf, isBoss, npcsHere, SPIN, TILE, tileAt, VEC, VIEW_H, VIEW_W, type Dir, type Foe, type Game } from './logic'
import { AREAS, LIGHTHOUSE_DOOR, PLACES, ROOM_H, ROOM_W, type AreaId } from './world'

/** Lantern Isle drawn: a bar of hearts and things on top, the room below it, 256 × 192 pixels. */
export const SCREEN_W = VIEW_W
export const HUD_H = 16
export const SCREEN_H = VIEW_H + HUD_H

type Ctx = CanvasRenderingContext2D
const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}

/** Each dungeon's stone: floor, its lines, wall, the wall's light edge and its dark joints. */
const STONE: Record<Exclude<AreaId, 'over'>, { floor: string; line: string; wall: string; light: string; dark: string; carpet: string }> = {
  well: { floor: '#5d6b5a', line: '#4c5949', wall: '#3b4a3c', light: '#56695a', dark: '#26302a', carpet: '#7a4a3a' },
  shrine: { floor: '#4f6f86', line: '#40596d', wall: '#2e4a63', light: '#46688a', dark: '#1b2c3c', carpet: '#2f6f6a' },
  spire: { floor: '#a08a68', line: '#8a7556', wall: '#6e5a40', light: '#8f7a58', dark: '#47392a', carpet: '#7a3a5a' },
  tower: { floor: '#7a7f96', line: '#676b80', wall: '#3e4258', light: '#5a5f7a', dark: '#24263a', carpet: '#6a2a3a' },
  lamp: { floor: '#8a5a36', line: '#6e4426', wall: '#d8d0c0', light: '#f4ecdc', dark: '#9a8e7a', carpet: '#7a2a2a' },
  caves: { floor: '#4a5a6a', line: '#3c4a58', wall: '#2c3a48', light: '#46607a', dark: '#1a242e', carpet: '#3a6a7a' },
}

const GRASS = '#78c850'
const GRASS_DARK = '#5ea83c'
const OUTLINE = '#1a1420'

// ── Tiles ───────────────────────────────────────────────────────────────────

/** What lies under a thing standing on the ground above: grass, or sand by the sea. */
function groundUnder(g: Game, col: number, row: number) {
  const around = [tileAt(g, col - 1, row), tileAt(g, col + 1, row), tileAt(g, col, row + 1), tileAt(g, col, row - 1)]
  return around.includes('_') && !around.includes('.') ? '_' : '.'
}

function grass(c: Ctx, x: number, y: number, col: number, row: number) {
  box(c, GRASS, x, y, 16, 16)
  const n = hash(col * 31 + row * 17)
  // A little unevenness: lighter tufts and the odd pebble or daisy.
  if (n > 0.82) box(c, '#94dc6a', x + 2 + Math.floor(n * 9), y + 8, 3, 1)
  if (n < 0.06) { box(c, '#ffffff', x + 11, y + 4, 1, 1); box(c, '#ffd23f', x + 11, y + 5, 1, 1) }
  if (n > 0.6 && n < 0.64) box(c, '#9a9aa6', x + 6, y + 12, 2, 1)
  c.fillStyle = GRASS_DARK
  if (n < 0.5) { c.fillRect(x + 3 + Math.floor(n * 8), y + 4, 1, 2); c.fillRect(x + 4 + Math.floor(n * 8), y + 3, 1, 2) }
  if (n > 0.3) { c.fillRect(x + 10 - Math.floor(n * 6), y + 11, 1, 2); c.fillRect(x + 11 - Math.floor(n * 6), y + 10, 1, 2) }
}

function sand(c: Ctx, x: number, y: number, col: number, row: number) {
  box(c, '#ead58f', x, y, 16, 16)
  c.fillStyle = '#d4bc72'
  const n = hash(col * 13 + row * 7)
  c.fillRect(x + 2 + Math.floor(n * 10), y + 3, 1, 1)
  c.fillRect(x + 12 - Math.floor(n * 9), y + 9, 1, 1)
  c.fillRect(x + 6, y + 13 - Math.floor(n * 4), 1, 1)
}

function ground(c: Ctx, g: Game, x: number, y: number, col: number, row: number) {
  if (groundUnder(g, col, row) === '_') sand(c, x, y, col, row)
  else grass(c, x, y, col, row)
}

/** One tile above ground, drawn once into the room's layer (water moves, so it is drawn each frame). */
function overTile(c: Ctx, g: Game, char: string, x: number, y: number, col: number, row: number) {
  switch (char) {
    case '.': return grass(c, x, y, col, row)
    case ',': {
      grass(c, x, y, col, row)
      const n = hash(col * 7 + row * 3)
      for (const [fx, fy, color] of [[3, 4, '#ffffff'], [10, 9, n < 0.5 ? '#ff8fb8' : '#ffd23f'], [6, 12, '#ffffff']] as const) {
        box(c, color, x + fx, y + fy, 2, 2)
        box(c, '#e8a020', x + fx, y + fy, 1, 1)
      }
      return
    }
    case ';': {
      ground(c, g, x, y, col, row)
      for (let i = 0; i < 5; i++) {
        const bx = x + i * 3 + ((row + i) % 2)
        const by = y + 2 + ((i * 5 + col) % 3) * 2
        c.fillStyle = '#2f7a24'
        c.fillRect(bx, by + 3, 1, 10 - (by - y)); c.fillRect(bx + 1, by, 1, 13 - (by - y)); c.fillRect(bx + 2, by + 3, 1, 10 - (by - y))
        c.fillStyle = '#58b048'
        c.fillRect(bx + 1, by, 1, 3)
      }
      return
    }
    case 'T': {
      grass(c, x, y, col, row)
      box(c, '#00000033', x + 2, y + 13, 13, 3)
      box(c, '#6b4226', x + 6, y + 11, 4, 5)
      box(c, OUTLINE, x + 1, y + 2, 14, 10)
      box(c, OUTLINE, x + 2, y + 1, 12, 12)
      box(c, '#2f8f3a', x + 2, y + 2, 12, 10)
      box(c, '#2f8f3a', x + 3, y + 1, 10, 1)
      box(c, '#58b84a', x + 4, y + 3, 5, 3)
      box(c, '#58b84a', x + 9, y + 6, 3, 2)
      box(c, '#1f6a2a', x + 3, y + 9, 10, 2)
      return
    }
    case 'b': {
      ground(c, g, x, y, col, row)
      box(c, OUTLINE, x + 2, y + 3, 12, 11)
      box(c, OUTLINE, x + 3, y + 2, 10, 13)
      box(c, '#3f9f3f', x + 3, y + 3, 10, 11)
      box(c, '#6cc85a', x + 5, y + 5, 3, 2)
      box(c, '#6cc85a', x + 9, y + 8, 2, 2)
      box(c, '#2a7a2a', x + 4, y + 11, 8, 2)
      return
    }
    case 'r':
    case 'R': {
      ground(c, g, x, y, col, row)
      box(c, '#00000033', x + 2, y + 13, 13, 2)
      box(c, '#4a4a52', x + 1, y + 3, 14, 11)
      box(c, '#4a4a52', x + 2, y + 2, 12, 13)
      box(c, '#9a9aa6', x + 2, y + 3, 12, 10)
      box(c, '#c8c8d2', x + 4, y + 4, 4, 2)
      box(c, '#76767f', x + 3, y + 11, 10, 2)
      if (char === 'R') {
        c.fillStyle = '#3a3a40'
        for (const [cx, cy] of [[7, 3], [8, 4], [7, 5], [9, 6], [8, 7], [10, 8], [9, 9], [6, 8], [5, 9]]) c.fillRect(x + cx!, y + cy!, 1, 1)
      }
      return
    }
    case '_': return sand(c, x, y, col, row)
    case 'p': {
      box(c, '#d8b47a', x, y, 16, 16)
      const n = hash(col * 11 + row * 5)
      box(c, '#c09a62', x + 2 + Math.floor(n * 10), y + 5, 2, 1)
      box(c, '#c09a62', x + 10 - Math.floor(n * 7), y + 12, 2, 1)
      return
    }
    case '#': {
      box(c, '#a07850', x, y, 16, 16)
      box(c, '#7a5a38', x, y + 5, 16, 1)
      box(c, '#7a5a38', x, y + 11, 16, 1)
      box(c, '#7a5a38', x + ((col + row) % 2 ? 5 : 10), y, 1, 5)
      box(c, '#7a5a38', x + ((col + row) % 2 ? 11 : 3), y + 6, 1, 5)
      box(c, '#c09a6c', x, y, 16, 1)
      return
    }
    case 'm': {
      box(c, '#c8483c', x, y, 16, 16)
      c.fillStyle = '#9a3028'
      for (let i = 0; i < 16; i += 4) c.fillRect(x, y + i + 3, 16, 1)
      for (let i = 0; i < 16; i += 4) c.fillRect(x + ((i / 4) % 2 ? 4 : 0) + 6, y + i, 1, 3)
      return
    }
    case 'h':
    case 'n': {
      box(c, '#f0e6d2', x, y, 16, 16)
      box(c, '#8a6a4a', x, y, 16, 2)
      box(c, '#8a6a4a', x, y + 14, 16, 2)
      if (char === 'h') {
        box(c, '#8a6a4a', x + 7, y, 2, 16)
        box(c, '#5aa0d0', x + 2, y + 5, 4, 4)
        box(c, '#5aa0d0', x + 10, y + 5, 4, 4)
      } else {
        box(c, '#5a3a22', x + 3, y + 3, 10, 13)
        box(c, '#7a5232', x + 4, y + 4, 8, 12)
        box(c, '#ffd23f', x + 10, y + 10, 1, 1)
      }
      return
    }
    case 'x': {
      ground(c, g, x, y, col, row)
      c.fillStyle = '#4a2050'
      for (let i = 0; i < 16; i += 2) {
        c.fillRect(x + i, y + 3 + ((i * 3) % 9), 2, 1)
        c.fillRect(x + ((i * 5) % 16), y + i, 1, 2)
      }
      c.fillStyle = '#9a4daa'
      for (let i = 0; i < 6; i++) c.fillRect(x + ((i * 7 + 3) % 15), y + ((i * 11 + 2) % 14), 2, 2)
      c.fillStyle = '#e8d0f0'
      for (let i = 0; i < 4; i++) c.fillRect(x + ((i * 9 + 1) % 15), y + ((i * 5 + 6) % 14), 1, 1)
      return
    }
    case 'o': return post(c, x, y, () => ground(c, g, x, y, col, row))
    case 'S': {
      grass(c, x, y, col, row)
      box(c, '#6b4226', x + 7, y + 9, 2, 6)
      box(c, OUTLINE, x + 2, y + 2, 12, 8)
      box(c, '#c8945a', x + 3, y + 3, 10, 6)
      box(c, '#8a5a2a', x + 4, y + 5, 8, 1)
      box(c, '#8a5a2a', x + 4, y + 7, 6, 1)
      return
    }
    case 'E': {
      box(c, '#101014', x, y, 16, 16)
      box(c, '#2a2a30', x + 2, y + 4, 12, 2)
      box(c, '#24242a', x + 3, y + 8, 10, 2)
      box(c, '#1c1c22', x + 4, y + 12, 8, 2)
      return
    }
    case 'y': {
      const lighthouse = Math.floor(col / ROOM_W) === Math.floor(LIGHTHOUSE_DOOR.col / ROOM_W) && Math.floor(row / ROOM_H) === Math.floor(LIGHTHOUSE_DOOR.row / ROOM_H)
      const band = lighthouse && row % 2 === 0
      box(c, band ? '#d84a3a' : '#e8e0d0', x, y, 16, 16)
      c.fillStyle = band ? '#a8302a' : '#b8ae9c'
      c.fillRect(x, y + 7, 16, 1)
      c.fillRect(x + (row % 2 ? 4 : 11), y, 1, 7)
      c.fillRect(x + (row % 2 ? 12 : 6), y + 8, 1, 8)
      return
    }
    case 'L': {
      box(c, '#e8e0d0', x, y, 16, 16)
      box(c, OUTLINE, x + 1, y + 1, 14, 15)
      box(c, '#5a3a22', x + 2, y + 2, 12, 14)
      return
    }
    case 'F': {
      grass(c, x, y, col, row)
      box(c, '#f4f0e8', x, y + 5, 16, 2)
      box(c, '#f4f0e8', x, y + 10, 16, 2)
      box(c, '#d8d0c0', x + 2, y + 3, 2, 11)
      box(c, '#d8d0c0', x + 11, y + 3, 2, 11)
      return
    }
    case 'W': {
      grass(c, x, y, col, row)
      box(c, '#4a4a52', x + 1, y + 1, 14, 14)
      box(c, '#9a9aa6', x + 2, y + 2, 12, 12)
      box(c, '#76767f', x + 2, y + 7, 12, 1)
      box(c, '#76767f', x + 7, y + 2, 1, 5)
      box(c, '#76767f', x + 4, y + 8, 1, 6)
      return
    }
    case 'C':
    case 'O': return chest(c, x, y, char === 'O', () => ground(c, g, x, y, col, row))
    case '=': {
      box(c, '#a8743a', x, y, 16, 16)
      c.fillStyle = '#7a5226'
      for (let i = 0; i < 16; i += 4) c.fillRect(x, y + i, 16, 1)
      box(c, '#5a3a1a', x, y, 1, 16)
      box(c, '#5a3a1a', x + 15, y, 1, 16)
      return
    }
    case 'g': {
      // A gravestone, mossy and leaning a little.
      ground(c, g, x, y, col, row)
      box(c, '#00000033', x + 3, y + 13, 11, 2)
      box(c, OUTLINE, x + 3, y + 3, 10, 12)
      box(c, OUTLINE, x + 4, y + 2, 8, 1)
      box(c, '#a8a8b4', x + 4, y + 3, 8, 11)
      box(c, '#c8c8d2', x + 5, y + 4, 3, 1)
      box(c, '#6a6a76', x + 7, y + 6, 2, 5)
      box(c, '#6a6a76', x + 5, y + 7, 6, 2)
      if (hash(col * 3 + row) < 0.5) box(c, '#5a8a3a', x + 4, y + 12, 5, 2)
      return
    }
    case 'B': case 'l': {
      // The first keeper's grave, a candle in a glass before it.
      ground(c, g, x, y, col, row)
      box(c, OUTLINE, x + 5, y + 7, 6, 8)
      box(c, '#d8d0c0', x + 6, y + 8, 4, 6)
      box(c, '#9a9aa6', x + 4, y + 13, 8, 2)
      return
    }
    case 'V': {
      // The windmill's tower: white boards, a door at the foot, the blades drawn moving above.
      grass(c, x, y, col, row)
      const left = tileAt(g, col - 1, row) !== 'V'
      const foot = tileAt(g, col, row + 1) !== 'V'
      box(c, OUTLINE, x + (left ? 1 : 0), y, left ? 15 : 15, 16)
      box(c, '#f0e8d8', x + (left ? 2 : 0), y, left ? 14 : 14, 16)
      c.fillStyle = '#c8bca8'
      for (let i = 3; i < 16; i += 4) c.fillRect(x + (left ? 2 : 0), y + i, 14, 1)
      if (foot && !left) { box(c, '#5a3a22', x, y + 7, 5, 9); box(c, '#7a5232', x, y + 8, 4, 8) }
      if (tileAt(g, col, row - 1) !== 'V') { box(c, '#9a3028', x + (left ? 1 : 0), y, 15, 4); box(c, '#c8483c', x + (left ? 2 : 0), y + 1, 14, 2) }
      return
    }
    case 'k': {
      // Rows of cabbages in dark soil.
      box(c, '#7a5a3a', x, y, 16, 16)
      box(c, '#6a4a2e', x, y + 7, 16, 2)
      box(c, '#6a4a2e', x, y + 15, 16, 1)
      for (const [kx, ky] of [[2, 2], [9, 2], [5, 10], [12, 10]]) {
        box(c, '#2f7a2a', kx! + x, ky! + y, 4, 4)
        box(c, '#78c850', kx! + x + 1, ky! + y + 1, 2, 2)
      }
      return
    }
    case 'u': return box(c, '#3c8ce0', x, y, 16, 16)
    case 'J': {
      // The wreck: grey, broken planks, a ribbed hull half in the sand.
      sand(c, x, y, col, row)
      const left = tileAt(g, col - 1, row) !== 'J'
      const right = tileAt(g, col + 1, row) !== 'J'
      box(c, '#3a2a1e', x + (left ? 3 : 0), y + 1, 16 - (left ? 3 : 0) - (right ? 3 : 0), 14)
      c.fillStyle = '#7a6450'
      for (let i = 2; i < 15; i += 4) c.fillRect(x + (left ? 4 : 0), y + i, 16 - (left ? 4 : 0) - (right ? 4 : 0), 2)
      if ((col + row) % 3 === 0) box(c, '#ead58f', x + 6, y + 6, 4, 3)
      if (tileAt(g, col, row - 1) !== 'J' && (col % 2)) box(c, '#5a4636', x + 7, y - 2, 2, 6)
      return
    }
    case 'i': {
      ground(c, g, x, y, col, row)
      box(c, '#00000033', x + 5, y + 13, 7, 2)
      box(c, OUTLINE, x + 7, y + 4, 3, 11)
      box(c, '#3a3a4a', x + 6, y + 13, 5, 2)
      box(c, OUTLINE, x + 5, y, 7, 6)
      box(c, '#ffe8a0', x + 6, y + 1, 5, 4)
      return
    }
    case 'z': {
      // A market stall under a striped awning.
      grass(c, x, y, col, row)
      box(c, OUTLINE, x, y + 1, 16, 9)
      for (let i = 0; i < 16; i += 4) box(c, (i / 4 + col) % 2 ? '#f4f0e8' : '#d84a3a', x + i, y + 2, 4, 6)
      box(c, '#8a5a2a', x + 1, y + 9, 14, 6)
      box(c, '#ffb020', x + 3, y + 10, 3, 2)
      box(c, '#78c850', x + 8, y + 10, 3, 2)
      box(c, '#ff5a6a', x + 12, y + 10, 2, 2)
      return
    }
    default: return grass(c, x, y, col, row)
  }
}

function post(c: Ctx, x: number, y: number, under: () => void) {
  under()
  box(c, '#00000033', x + 4, y + 13, 9, 2)
  box(c, OUTLINE, x + 4, y + 2, 8, 13)
  box(c, '#8a5a2a', x + 5, y + 3, 6, 11)
  box(c, '#c08a4a', x + 5, y + 3, 6, 2)
  box(c, '#5a3a1a', x + 5, y + 8, 6, 1)
}

function chest(c: Ctx, x: number, y: number, open: boolean, under: () => void) {
  under()
  box(c, OUTLINE, x + 1, y + 3, 14, 12)
  box(c, open ? '#3a2412' : '#a8682a', x + 2, y + 4, 12, 4)
  box(c, '#8a5020', x + 2, y + 8, 12, 6)
  box(c, '#e8b830', x + 2, y + 8, 12, 1)
  if (!open) box(c, '#ffe070', x + 7, y + 7, 2, 3)
}

/** One tile below ground. */
function belowTile(c: Ctx, g: Game, char: string, x: number, y: number, col: number, row: number) {
  const st = STONE[g.save.area as Exclude<AreaId, 'over'>] ?? STONE.well
  const floor = () => {
    box(c, st.floor, x, y, 16, 16)
    box(c, st.line, x + 15, y, 1, 16)
    box(c, st.line, x, y + 15, 16, 1)
    if (hash(col * 5 + row * 9) < 0.15) box(c, st.line, x + 4, y + 6, 3, 1)
  }
  const wall = () => {
    box(c, st.wall, x, y, 16, 16)
    c.fillStyle = st.dark
    c.fillRect(x, y + 7, 16, 1)
    c.fillRect(x, y + 15, 16, 1)
    c.fillRect(x + (row % 2 ? 4 : 11), y, 1, 7)
    c.fillRect(x + (row % 2 ? 12 : 6), y + 8, 1, 7)
    c.fillStyle = st.light
    c.fillRect(x, y, 16, 1)
    c.fillRect(x, y + 8, 16, 1)
  }
  /** A door in the wall: which side of its room it is on tells which way it faces. */
  const doorway = (fill: () => void) => {
    wall()
    const inCol = col % ROOM_W
    const inRow = row % ROOM_H
    const vertical = inRow === 0 || inRow === ROOM_H - 1
    if (vertical) box(c, OUTLINE, x, y, 16, 16)
    else box(c, OUTLINE, x, y + 1, 16, 14)
    fill()
    void inCol
  }
  switch (char) {
    case '.': case 'Q': return floor()
    case ',': box(c, st.carpet, x, y, 16, 16); box(c, '#e8b830', x, y, 16, 1); return
    case '#': return wall()
    case 'c': {
      wall()
      c.fillStyle = st.dark
      for (const [cx, cy] of [[8, 1], [7, 2], [7, 3], [8, 4], [9, 5], [8, 6], [6, 9], [7, 10], [8, 11], [9, 12], [8, 13]]) c.fillRect(x + cx!, y + cy!, 2, 1)
      return
    }
    case 'v': {
      box(c, '#050508', x, y, 16, 16)
      if (tileAt(g, col, row - 1) !== 'v') box(c, st.dark, x, y, 16, 4)
      return
    }
    case 'o': return post(c, x, y, floor)
    case 'X': floor(); box(c, st.dark, x + 3, y + 3, 10, 10); box(c, '#c8a040', x + 4, y + 4, 8, 8); return
    case 'B': case 'l': {
      floor()
      box(c, OUTLINE, x + 2, y + 6, 12, 8)
      box(c, '#5a5a62', x + 3, y + 7, 10, 6)
      box(c, '#8a8a92', x + 3, y + 7, 10, 1)
      return
    }
    case 'F': {
      floor()
      box(c, OUTLINE, x + 6, y + 6, 4, 9)
      box(c, '#8a8a92', x + 7, y + 7, 2, 7)
      return
    }
    case 'Z': {
      floor()
      box(c, '#00000033', x + 2, y + 13, 13, 2)
      box(c, OUTLINE, x + 2, y + 1, 12, 14)
      box(c, st.light, x + 3, y + 2, 10, 12)
      box(c, st.wall, x + 3, y + 10, 10, 4)
      box(c, OUTLINE, x + 5, y + 5, 2, 2)
      box(c, OUTLINE, x + 9, y + 5, 2, 2)
      return
    }
    case 'C': case 'O': return chest(c, x, y, char === 'O', floor)
    case 'D': return doorway(() => box(c, st.floor, x + 2, y + 2, 12, 12))
    case 'L': return doorway(() => {
      box(c, '#6a4222', x + 1, y + 1, 14, 14)
      box(c, '#8a5a2a', x + 2, y + 2, 12, 12)
      box(c, OUTLINE, x + 7, y + 6, 2, 2)
      box(c, OUTLINE, x + 7, y + 8, 2, 3)
      box(c, '#e8b830', x + 6, y + 5, 4, 1)
    })
    case 'K': return doorway(() => {
      box(c, '#6a1a1a', x + 1, y + 1, 14, 14)
      box(c, '#9a2a2a', x + 2, y + 2, 12, 12)
      box(c, '#e8b830', x + 2, y + 7, 12, 2)
      box(c, '#e8b830', x + 6, y + 4, 4, 8)
      box(c, OUTLINE, x + 7, y + 7, 2, 3)
    })
    case 'H': case 'G': return doorway(() => box(c, st.floor, x + 2, y + 2, 12, 12))
    case 'S': {
      floor()
      for (let i = 0; i < 4; i++) {
        box(c, st.light, x + 1, y + 1 + i * 4, 14, 2)
        box(c, st.dark, x + 1, y + 3 + i * 4, 14, 2)
      }
      return
    }
    case '^': {
      floor()
      c.fillStyle = '#c8c8d2'
      for (const [sx, sy] of [[2, 3], [9, 3], [5, 9], [12, 9]]) { c.fillRect(x + sx! + 1, y + sy!, 1, 1); c.fillRect(x + sx!, y + sy! + 1, 3, 2) }
      return
    }
    case 'w': return box(c, '#2a5a9a', x, y, 16, 16)
    case 'q': return wall()
    case 'A': return floor()
    case 'd': {
      floor()
      box(c, OUTLINE, x + 1, y + 2, 14, 12)
      box(c, '#5a3a22', x + 2, y + 3, 12, 10)
      box(c, '#3a2412', x + 2, y + 7, 12, 1)
      box(c, '#c8901a', x + 11, y + 5, 2, 2)
      return
    }
    default: return floor()
  }
}

// The layer of tiles that stay still, drawn once per room until a tile changes.
const layers = new Map<string, { canvas: HTMLCanvasElement; version: string }>()

function roomLayer(g: Game, cx: number, cy: number): HTMLCanvasElement {
  const id = `${g.save.area}:${cx},${cy}`
  const version = `${g.version}`
  let layer = layers.get(id)
  if (!layer) {
    const canvas = document.createElement('canvas')
    canvas.width = VIEW_W
    canvas.height = VIEW_H
    layer = { canvas, version: '' }
    layers.set(id, layer)
  }
  if (layer.version !== version) {
    layer.version = version
    const c = layer.canvas.getContext('2d')!
    const above = g.save.area === 'over'
    for (let r = 0; r < ROOM_H; r++) {
      for (let q = 0; q < ROOM_W; q++) {
        const col = cx * ROOM_W + q
        const row = cy * ROOM_H + r
        const char = tileAt(g, col, row)
        if (above) overTile(c, g, char, q * TILE, r * TILE, col, row)
        else belowTile(c, g, char, q * TILE, r * TILE, col, row)
      }
    }
  }
  return layer.canvas
}

/** The tiles that move or change by the moment: water, fire, shutters, switches, the lighthouse door. */
function liveTiles(c: Ctx, g: Game, cx: number, cy: number, ox: number, oy: number, time: number) {
  const above = g.save.area === 'over'
  for (let r = 0; r < ROOM_H; r++) {
    for (let q = 0; q < ROOM_W; q++) {
      const col = cx * ROOM_W + q
      const row = cy * ROOM_H + r
      const char = tileAt(g, col, row)
      const x = ox + q * TILE
      const y = oy + r * TILE
      if (char === 'w' || char === 'u') {
        box(c, above ? '#3c8ce0' : '#2a5a9a', x, y, 16, 16)
        c.fillStyle = above ? '#7cc0ff' : '#4a7aba'
        const shift = Math.floor(time * 4 + (col + row) * 0.7) % 8
        c.fillRect(x + ((shift + 2) % 14), y + 4, 3, 1)
        c.fillRect(x + ((shift * 3 + 7) % 13), y + 11, 3, 1)
        if (above) {
          // Foam where the sea meets the land, breathing in and out.
          const wet = (cc: number, rr: number) => 'wu'.includes(tileAt(g, cc, rr))
          const foam = Math.sin(time * 2 + col * 0.6 + row * 0.4) > 0 ? 2 : 1
          c.fillStyle = '#e8f6ff'
          if (row > 0 && !wet(col, row - 1)) c.fillRect(x, y, 16, foam)
          if (!wet(col - 1, row) && col % ROOM_W !== 0) c.fillRect(x, y, foam, 16)
          if (!wet(col + 1, row) && col % ROOM_W !== ROOM_W - 1) c.fillRect(x + 16 - foam, y, foam, 16)
          if (!wet(col, row + 1) && row % ROOM_H !== ROOM_H - 1) c.fillRect(x, y + 16 - foam, 16, foam)
        }
        if (char === 'u' && tileAt(g, col, row - 1) !== 'u') {
          // A fishing boat bobbing at its mooring.
          const bob = Math.round(Math.sin(time * 1.6 + col) * 1.5)
          box(c, OUTLINE, x + 1, y + 2 + bob, 14, 28)
          box(c, '#c8483c', x + 2, y + 3 + bob, 12, 26)
          box(c, '#8a5a2a', x + 4, y + 6 + bob, 8, 20)
          box(c, '#f4f0e8', x + 2, y + 3 + bob, 12, 2)
          box(c, '#5a3a22', x + 7, y + 10 + bob, 2, 10)
        }
      } else if (char === 'V' && above && tileAt(g, col - 1, row) !== 'V' && tileAt(g, col, row - 1) !== 'V') {
        // The windmill's sails: still since the storm, turning once the Gale is home.
        const turning = g.save.flames.includes('gale')
        const a = turning ? time * 1.4 : 0.35 + Math.sin(time * 0.7) * 0.04
        const hx = x + 16
        const hy = y + 10
        for (let i = 0; i < 4; i++) {
          const ang = a + (i * Math.PI) / 2
          for (let r = 3; r < 24; r++) {
            const px = Math.round(hx + Math.cos(ang) * r)
            const py = Math.round(hy + Math.sin(ang) * r)
            box(c, OUTLINE, px - 1, py - 1, 3, 3)
          }
          for (let r = 3; r < 24; r++) {
            const px = Math.round(hx + Math.cos(ang) * r)
            const py = Math.round(hy + Math.sin(ang) * r)
            box(c, '#8a5a2a', px, py, 1, 1)
            if (r > 8) box(c, '#f4f0e8', Math.round(px - Math.sin(ang) * 3), Math.round(py + Math.cos(ang) * 3), 2, 2)
          }
        }
        box(c, OUTLINE, hx - 2, hy - 2, 5, 5)
        box(c, '#c8901a', hx - 1, hy - 1, 3, 3)
      } else if (char === 'q') {
        drawWindow(c, g, x, y, col, row, time)
      } else if (char === 'A' && tileAt(g, col - 1, row) !== 'A' && tileAt(g, col, row - 1) !== 'A') {
        drawLamp(c, g, x, y, time)
      } else if (char === 'l' || char === 'F') {
        const flick = Math.floor(time * 10 + col * 3) % 3
        const fy = char === 'l' ? y + 1 : y + 1
        box(c, '#ff7a1a', x + 5, fy + 2 - flick % 2, 6, 6)
        box(c, '#ffd23f', x + 6, fy + 4, 4, 4)
        box(c, '#fff4c0', x + 7, fy + 5 + (flick === 2 ? 1 : 0), 2, 2)
      } else if (char === 'H' || char === 'G') {
        const shut = char === 'G' || (g.phase === 'play' && g.foes.some(foe => foe.hp > 0) && Math.floor(col / ROOM_W) === g.room.cx && Math.floor(row / ROOM_H) === g.room.cy)
        if (shut) {
          box(c, '#2a2a30', x + 1, y + 1, 14, 14)
          c.fillStyle = '#9a9aa6'
          for (let i = 2; i < 15; i += 3) c.fillRect(x + i, y + 1, 1, 14)
          box(c, '#c8c8d2', x + 1, y + 7, 14, 1)
        }
      } else if (char === 'X') {
        const down = g.blocks.some(block => block.col === col && block.row === row)
        if (down) box(c, '#8a7030', x + 4, y + 4, 8, 8)
      } else if (char === 'L' && above) {
        // The lighthouse door's three hollows, lit as the flames come home.
        const colors = { ember: '#ff7a1a', tide: '#3cb8ff', gale: '#b8ffb0' }
        ;(['ember', 'tide', 'gale'] as const).forEach((flame, i) => {
          box(c, g.save.flames.includes(flame) ? colors[flame] : '#2a1a10', x + 3 + i * 4, y + 6, 2, 4)
        })
      }
    }
  }
}

/** The lantern room's windows: the storm outside, or at the end the sea at dawn. */
function drawWindow(c: Ctx, g: Game, x: number, y: number, col: number, row: number, time: number) {
  const dawn = g.save.flags.includes('stone') || g.scene?.id === 'relight'
  box(c, OUTLINE, x, y, 16, 16)
  const sky = c.createLinearGradient(0, y, 0, y + 16)
  sky.addColorStop(0, dawn ? '#ffb070' : '#141a30')
  sky.addColorStop(1, dawn ? '#ffe0a0' : '#2a3450')
  c.fillStyle = sky
  c.fillRect(x + 1, y + 1, 14, 14)
  if (!dawn) {
    c.fillStyle = '#8aa0c8'
    for (let i = 0; i < 3; i++) {
      const rx = (col * 7 + i * 5 + Math.floor(time * 30)) % 14
      const ry = (row * 3 + i * 6 + Math.floor(time * 90)) % 14
      c.fillRect(x + 1 + rx, y + 1 + ry, 1, 3)
    }
  } else box(c, '#3c8ce0', x + 1, y + 11, 14, 4)
  box(c, '#c8bca8', x + 7, y, 2, 16)
}

/** The great lamp: its brass cage and glass, the flame inside while it burns. */
function drawLamp(c: Ctx, g: Game, x: number, y: number, time: number) {
  const scene = g.scene
  const burning = !g.save.flags.includes('stone') ? !(scene?.id === 'storm' && scene.t > 2.4) && !g.save.flags.includes('storm') : g.save.flags.includes('relit') || (scene?.id === 'relight' && scene.t > 2.4)
  box(c, '#00000040', x + 1, y + 26, 30, 5)
  box(c, OUTLINE, x + 3, y + 1, 26, 30)
  box(c, '#c8901a', x + 4, y + 2, 24, 4)
  box(c, '#c8901a', x + 4, y + 25, 24, 5)
  box(c, '#e8b830', x + 4, y + 25, 24, 1)
  box(c, burning ? '#fff4c0' : '#2a3040', x + 6, y + 6, 20, 19)
  c.fillStyle = '#c8901a'
  for (const bx of [6, 15, 25]) c.fillRect(x + bx, y + 6, 1, 19)
  if (burning) {
    const f = Math.floor(time * 10) % 3
    box(c, '#ff9a2a', x + 11, y + 10 - f, 10, 14 + f)
    box(c, '#ffd23f', x + 13, y + 13, 6, 10)
    box(c, '#ffffff', x + 15, y + 17, 2, 5)
  } else {
    // Only the empty wick-holder, where the Wick stood.
    box(c, '#4a4a52', x + 15, y + 14, 2, 10)
  }
}

/** A scene over the lantern room: lightning, the drowned king at the glass, the flame torn and split; or the light come home. */
function drawScene(c: Ctx, g: Game, ox: number, oy: number) {
  const scene = g.scene
  if (!scene) return
  const t = scene.t
  const lamp = { x: 8 * TILE - ox, y: 4 * TILE + 14 - oy }
  const colors = ['#ff7a1a', '#3cb8ff', '#a8f0a0']
  if (scene.id === 'storm') {
    // The room goes dark once the flame is gone.
    if (t > 2.4) {
      c.globalAlpha = Math.min(0.6, (t - 2.4) * 0.8)
      box(c, '#05081a', 0, HUD_H, SCREEN_W, VIEW_H)
      c.globalAlpha = 1
    }
    // The king rises at the top windows: a crown, two pale eyes, an arm of weed and water.
    if (t > 1.2) {
      const rise = Math.min(1, (t - 1.2) / 0.8)
      const kx = SCREEN_W / 2
      const ky = HUD_H + 34 - (1 - rise) * 30
      c.globalAlpha = Math.min(1, rise) * (t > 4.8 ? Math.max(0, 1 - (t - 4.8) * 2) : 1)
      c.fillStyle = '#0a1a24'
      c.beginPath(); c.ellipse(kx, ky + 4, 46, 26, 0, 0, Math.PI * 2); c.fill()
      for (let i = 0; i < 5; i++) box(c, '#c8a040', kx - 22 + i * 10, ky - 24, 6, 8 - (i % 2) * 3)
      box(c, '#c8a040', kx - 24, ky - 18, 48, 4)
      box(c, '#9af0ff', kx - 14, ky - 4, 6, 3)
      box(c, '#9af0ff', kx + 8, ky - 4, 6, 3)
      if (t > 1.8 && t < 3.0) {
        // The arm reaching in for the flame.
        const reach = Math.min(1, (t - 1.8) / 0.6)
        c.strokeStyle = '#1a3a3a'
        c.lineWidth = 7
        c.beginPath(); c.moveTo(kx + 20, ky + 10); c.lineTo(kx + 20 + (lamp.x - kx - 20) * reach, ky + 10 + (lamp.y - ky - 10) * reach); c.stroke()
        c.strokeStyle = '#2a6a4a'
        c.lineWidth = 2
        c.beginPath(); c.moveTo(kx + 18, ky + 10); c.lineTo(kx + 18 + (lamp.x - kx - 18) * reach, ky + 12 + (lamp.y - ky - 12) * reach); c.stroke()
      }
      c.globalAlpha = 1
    }
    // The flame, torn out, split in three and flung away.
    if (t > 2.4 && t < 4.4) {
      const k = Math.min(1, (t - 2.4) / 0.8)
      const fx = lamp.x
      const fy = lamp.y - k * 40
      if (t < 3.2) {
        box(c, '#ffd23f', fx - 5, fy - 6, 10, 12)
        box(c, '#ffffff', fx - 2, fy - 2, 4, 6)
      } else {
        const fly = (t - 3.2) / 1.2
        ;[-2.4, -1.5, -0.6].forEach((ang, i) => {
          const px = fx + Math.cos(ang) * fly * 200
          const py = fy + Math.sin(ang) * fly * 120
          c.fillStyle = colors[i]!
          c.beginPath(); c.arc(px, py, 5, 0, Math.PI * 2); c.fill()
          box(c, '#ffffff', px - 1, py - 1, 2, 2)
          for (let j = 1; j < 5; j++) box(c, colors[i]!, px - Math.cos(ang) * j * 6, py - Math.sin(ang) * j * 4, 2, 2)
        })
      }
    }
    // Lightning, and at last the wave over everything.
    const flash = [0.2, 0.35, 1.2, 2.4, 4.6].some(m => t > m && t < m + 0.08)
    if (flash) box(c, '#ffffff', 0, HUD_H, SCREEN_W, VIEW_H)
    if (t > 4.6) {
      c.globalAlpha = Math.min(1, (t - 4.6) * 1.5)
      box(c, '#d8f0ff', 0, HUD_H, SCREEN_W, VIEW_H)
      c.globalAlpha = 1
    }
    return
  }
  // The light comes home: three flames out of the Wick into the lamp, a blaze, the beam turning.
  const hero = { x: g.save.x - ox, y: g.save.y - oy - 14 }
  ;[0.4, 1.0, 1.6].forEach((start, i) => {
    if (t < start || t > start + 0.7) return
    const k = (t - start) / 0.7
    const px = hero.x + (lamp.x - hero.x) * k
    const py = hero.y + (lamp.y - hero.y) * k - Math.sin(k * Math.PI) * 24
    c.fillStyle = colors[i]!
    c.beginPath(); c.arc(px, py, 5, 0, Math.PI * 2); c.fill()
    box(c, '#ffffff', px - 1, py - 1, 2, 2)
  })
  if (t > 2.4) {
    const a = (t - 2.4) * 2
    c.save()
    c.globalAlpha = Math.min(0.5, (t - 2.4) * 0.6)
    c.fillStyle = '#fff4c0'
    c.beginPath()
    c.moveTo(lamp.x, lamp.y)
    c.arc(lamp.x, lamp.y, 300, a, a + 0.35)
    c.closePath()
    c.fill()
    c.beginPath()
    c.moveTo(lamp.x, lamp.y)
    c.arc(lamp.x, lamp.y, 300, a + Math.PI, a + Math.PI + 0.35)
    c.closePath()
    c.fill()
    c.restore()
  }
  if (t > 2.4 && t < 2.5) box(c, '#ffffff', 0, HUD_H, SCREEN_W, VIEW_H)
}

/** Night in the lantern room: dark but for the great lamp's glow, while it burns, and the Wick's. */
function drawLampLight(c: Ctx, g: Game, ox: number, oy: number, time: number) {
  const scene = g.scene
  const relit = g.save.flags.includes('relit') || (scene?.id === 'relight' && scene.t > 2.4)
  const stolen = g.save.flags.includes('storm') || (scene?.id === 'storm' && scene.t > 2.4)
  const morning = g.save.flags.includes('stone')
  if (relit || (morning && !scene)) return
  const d = darkness!.getContext('2d')!
  darkness!.width = SCREEN_W
  darkness!.height = VIEW_H
  d.fillStyle = morning ? 'rgba(20,16,40,0.35)' : 'rgba(6,8,24,0.62)'
  d.fillRect(0, 0, SCREEN_W, VIEW_H)
  d.globalCompositeOperation = 'destination-out'
  const light = (x: number, y: number, r: number) => {
    const glow = d.createRadialGradient(x, y, r * 0.3, x, y, r)
    glow.addColorStop(0, 'rgba(0,0,0,1)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    d.fillStyle = glow
    d.beginPath(); d.arc(x, y, r, 0, Math.PI * 2); d.fill()
  }
  if (!stolen) light(8 * TILE - ox, 5 * TILE - oy - HUD_H, 96 + Math.sin(time * 9) * 3)
  if (g.save.items.includes('sword')) light(g.save.x - ox, g.save.y - oy - HUD_H, 30)
  c.drawImage(darkness!, 0, HUD_H)
}

// ── Above ground: the weather and what lives there ──────────────────────────

/** How grey the island is: grey and wet with no flame home, warmer with each. */
function gloom(g: Game) {
  return g.save.area === 'over' ? (3 - g.save.flames.length) / 3 : 0
}

function drawAmbient(c: Ctx, g: Game, ox: number, oy: number, time: number) {
  if (g.save.area !== 'over') return
  const f = g.save.flames.length
  const place = PLACES[g.room.cy]?.[g.room.cx]
  const top = HUD_H
  // Smoke from the chimneys, where a roof meets the sky.
  for (let row = g.room.cy * ROOM_H; row < (g.room.cy + 1) * ROOM_H; row++) {
    for (let col = g.room.cx * ROOM_W; col < (g.room.cx + 1) * ROOM_W; col++) {
      if (tileAt(g, col, row) !== 'm' || tileAt(g, col, row - 1) === 'm' || tileAt(g, col + 1, row) !== 'm' || tileAt(g, col - 1, row) === 'm') continue
      const x = col * TILE + 10 - ox
      const y = row * TILE - oy
      box(c, '#6a3028', x - 1, y - 3, 4, 5)
      for (let i = 0; i < 4; i++) {
        const k = ((time * 0.6 + i / 4 + col * 0.13) % 1)
        c.globalAlpha = (1 - k) * 0.6
        box(c, '#e8e4ec', x + Math.sin(k * 6 + col) * 3 + k * 6, y - 4 - k * 22, 3 + k * 3, 3 + k * 3)
      }
      c.globalAlpha = 1
    }
  }
  // Butterflies over the meadows, once there is some sun.
  if (f >= 1 && (place === 'meadow' || place === 'glade' || place === 'windmill' || place === 'graveyard' || place === 'cliffs')) {
    for (let i = 0; i < 3; i++) {
      const bx = (Math.sin(time * 0.4 + i * 2.1) * 0.5 + 0.5) * (VIEW_W - 40) + 20
      const by = top + (Math.cos(time * 0.33 + i * 1.7) * 0.5 + 0.5) * (VIEW_H - 50) + 20
      const flap = Math.floor(time * 8 + i) % 2
      const col = ['#ffd23f', '#ffffff', '#ff8fb8'][i]!
      box(c, col, bx - 2, by - (flap ? 2 : 0), 2, flap ? 3 : 2)
      box(c, col, bx + 1, by - (flap ? 2 : 0), 2, flap ? 3 : 2)
      box(c, OUTLINE, bx, by, 1, 2)
    }
  }
  // Gulls over the sea come back with the light.
  const seaward = ['beach', 'harbour', 'shore', 'wreck', 'dunes', 'cliffs', 'tidepools', 'sandbar', 'breakwater', 'point', 'cove', 'island'].includes(place ?? '')
  if (seaward && f >= 1) {
    for (let i = 0; i < 2 + f; i++) {
      const gx = ((time * (14 + i * 3) + i * 97) % (VIEW_W + 60)) - 30
      const gy = top + 16 + i * 18 + Math.sin(time * 1.5 + i) * 6
      const flap = Math.floor(time * 4 + i) % 2
      c.fillStyle = '#f4f0e8'
      c.fillRect(gx - 4, gy + (flap ? -1 : 1), 3, 1)
      c.fillRect(gx + 2, gy + (flap ? -1 : 1), 3, 1)
      c.fillRect(gx - 1, gy, 3, 1)
    }
  }
  // Cloud shadows drifting over, while it is still grey.
  if (f < 3) {
    c.globalAlpha = 0.06 * (3 - f)
    for (let i = 0; i < 3; i++) {
      const cx = ((time * 8 + i * 150) % (VIEW_W + 160)) - 80
      c.fillStyle = '#102030'
      c.beginPath(); c.ellipse(cx, top + 40 + i * 50, 60, 22, 0, 0, Math.PI * 2); c.fill()
    }
    c.globalAlpha = 1
  }
  // Rain, until the first flame is home.
  if (f === 0) {
    c.fillStyle = 'rgba(200,220,255,0.55)'
    for (let i = 0; i < 60; i++) {
      const rx = (hash(i * 7) * VIEW_W + time * 40) % VIEW_W
      const ry = (hash(i * 13) * VIEW_H + time * 240) % VIEW_H
      c.fillRect(Math.round(rx), Math.round(top + ry), 1, 4)
    }
  }
}

// ── Sprites ─────────────────────────────────────────────────────────────────

const HERO_COLORS = { o: OUTLINE, y: '#ffd23f', Y: '#d49a17', s: '#f2c8a0', h: '#6b3d1f', b: '#5a3a22', w: '#ffffff' }
const HERO_DOWN = [
  '....oooooo....',
  '...oyyyyyyo...',
  '..oyyyyyyyyo..',
  '..oyhhhhhhyo..',
  '..ohsssssssho.',
  '..ossossosso..',
  '..osssssssso..',
  '...oYssssYo...',
  '..oYyyyyyyYo..',
  '.osyyyyyyyyso.',
  '.ooyyyyyyyyoo.',
  '..oYYYYYYYYo..',
]
const HERO_UP = [
  '....oooooo....',
  '...oyyyyyyo...',
  '..oyyyyyyyyo..',
  '..oyyyyyyyyo..',
  '..oyyYYYYyyo..',
  '..oyyyyyyyyo..',
  '..oYyyyyyyYo..',
  '...oYyyyyYo...',
  '..oYyyyyyyYo..',
  '.osyyyyyyyyso.',
  '.ooyyyyyyyyoo.',
  '..oYYYYYYYYo..',
]
const HERO_SIDE = [
  '....ooooo.....',
  '...oyyyyyo....',
  '..oyyyyyyyo...',
  '..oyyyyhhhyo..',
  '..oyyyhssso...',
  '..oyyhssoso...',
  '..oyyhsssso...',
  '...oYyssoo....',
  '..oYyyyyo.....',
  '..oyyyyyso....',
  '..oyyyyyyo....',
  '..oYYYYYYo....',
]
const LEGS = [['...obb..bbo...', '...ooo..ooo...'], ['....obbbbo....', '....oooooo....']]
const SIDE_LEGS = [['...obbobbo....', '...oo..oo.....'], ['....obbbo.....', '....oooo......']]

function drawHero(c: Ctx, g: Game, x: number, y: number, time: number) {
  const pose = g
  const s = g.save
  if (g.hurt > 0 && Math.floor(time * 20) % 2 === 0 && g.phase === 'play') return
  let dir: Dir = s.dir
  if (g.phase === 'dead') dir = (['down', 'left', 'up', 'right'] as Dir[])[Math.floor(time * 10) % 4]!
  const frame = Math.floor(pose.walk * 8) % 2
  const body = dir === 'down' ? HERO_DOWN : dir === 'up' ? HERO_UP : HERO_SIDE
  const legs = dir === 'left' || dir === 'right' ? SIDE_LEGS[frame]! : LEGS[frame]!
  const rows = [...body, ...legs]
  if (g.falling > 0) {
    // Shrinking into the pit.
    const k = Math.max(0.1, g.falling / 0.5)
    c.save()
    c.translate(x, y)
    c.scale(k, k)
    stamp(c, rows, HERO_COLORS, -7, -11, dir === 'left')
    c.restore()
    return
  }
  box(c, '#00000040', x - 5, y + 2, 10, 2)
  if (g.holding) {
    // Holding up what was found, arms high.
    stamp(c, [...HERO_DOWN, ...LEGS[0]!], HERO_COLORS, x - 7, y - 11)
    box(c, OUTLINE, x - 8, y - 12, 4, 5); box(c, HERO_COLORS.s, x - 7, y - 11, 2, 3)
    box(c, OUTLINE, x + 4, y - 12, 4, 5); box(c, HERO_COLORS.s, x + 5, y - 11, 2, 3)
    drawHeld(c, g, x, y - 20, time)
    return
  }
  const bob = g.walk > 0 && Math.floor(g.walk * 8) % 2 ? 1 : 0
  stamp(c, rows, HERO_COLORS, x - 7, y - 11 - bob, dir === 'left')
  if (g.charge > 0.12) {
    // The Wick gathering its fire, brighter until ready.
    const ready = g.charge >= CHARGE
    const v = VEC[s.dir]
    const tx = x + v.x * 14
    const ty = y - 2 + v.y * 14
    box(c, OUTLINE, tx - 2, ty - 2, 4, 4)
    box(c, ready && Math.floor(time * 16) % 2 ? '#ffffff' : '#ff9a4a', tx - 1, ty - 1, 2, 2)
    if (ready) for (let i = 0; i < 4; i++) box(c, '#ffd23f', tx + Math.cos(time * 9 + i * 1.6) * 6, ty + Math.sin(time * 9 + i * 1.6) * 6, 1, 1)
  }
}

/** What Wren holds up: the Wick, a flame, or the thing from the chest. */
function drawHeld(c: Ctx, g: Game, x: number, y: number, time: number) {
  const held = g.holding!
  if (held === 'sword') {
    box(c, OUTLINE, x - 2, y - 10, 4, 18)
    box(c, wickColor(g), x - 1, y - 9, 2, 14)
    box(c, '#c8901a', x - 4, y + 4, 8, 2)
  } else if (held === 'flame') {
    const flame = AREAS[g.save.area].flame ?? 'ember'
    stamp(c, FLAME[Math.floor(time * 6) % 2]!, { o: OUTLINE, y: FLAME_COLORS[flame]!, w: '#ffffff' }, x - 3, y - 4)
  } else if (held === 'heart') stamp(c, HEART, { o: OUTLINE, r: '#ff3a5a' }, x - 3, y - 3)
  else if (held === 'key' || held === 'bosskey') stamp(c, KEY, { o: OUTLINE, y: held === 'key' ? '#ffd23f' : '#ff5a3a' }, x - 4, y - 2)
  else if (held === 'shells') stamp(c, SHELL, { o: OUTLINE, w: '#fff4e0', p: '#ff9ab0' }, x - 3, y - 2)
  else {
    const icon = ITEM_ICONS[held]
    if (icon) stamp(c, icon.rows, icon.colors, x - 4, y - 4)
  }
  // Glints around it.
  for (let i = 0; i < 4; i++) {
    const a = time * 3 + (i * Math.PI) / 2
    box(c, '#ffffff', x + Math.cos(a) * 9, y + Math.sin(a) * 7, 1, 1)
  }
}

/** The Wick's colour: dull iron, then the colour of the flames it carries. */
function wickColor(g: Game) {
  const f = g.save.flames
  if (f.length >= 3) return '#ffffff'
  const last = f[f.length - 1]
  return last ? FLAME_COLORS[last]! : '#b8bcc8'
}

/** The sword out: a blade sweeping a half circle before the hero, with a pale trail behind it. */
function drawSword(c: Ctx, g: Game, x: number, y: number) {
  if (g.swing <= 0 && g.spin <= 0) return
  const now = bladeAngle(g)
  const v = VEC[g.save.dir]
  const spinning = g.spin > 0
  const from = Math.atan2(v.y, v.x) - (spinning ? 0 : Math.PI / 2)
  const span = spinning ? Math.PI * 2 * (1 - g.spin / SPIN) : now - from
  const cy = y - 2
  const glow = wickColor(g)
  const [gr, gg, gb] = [1, 3, 5].map(i => parseInt(glow.slice(i, i + 2), 16))
  // The trail: the arc swept so far, in fading pixels of the Wick's colour.
  for (let a = from; a < from + span; a += 0.12) {
    const fade = 1 - (from + span - a) / (spinning ? Math.PI * 2 : Math.PI)
    c.fillStyle = `rgba(${gr}, ${gg}, ${gb}, ${(0.15 + fade * 0.5).toFixed(2)})`
    for (const r of [15, 18, 20]) c.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(cy + Math.sin(a) * r) - 1, 2, 2)
  }
  const dx = Math.cos(now)
  const dy = Math.sin(now)
  const dot = (r: number, color: string, size: number) => {
    c.fillStyle = color
    c.fillRect(Math.round(x + dx * r - size / 2), Math.round(cy + dy * r - size / 2), size, size)
  }
  for (let r = 6; r <= 21; r++) dot(r, OUTLINE, 4)
  for (let r = 7; r <= 20; r++) dot(r, r > 18 ? '#ffffff' : glow, 2)
  for (let r = 8; r <= 19; r += 3) dot(r, '#5a5e6a', 1)
  // The cross-guard, square to the blade.
  for (const side of [-3, -1.5, 0, 1.5, 3]) {
    c.fillStyle = '#c8901a'
    c.fillRect(Math.round(x + dx * 6 - dy * side - 1), Math.round(cy + dy * 6 + dx * side - 1), 2, 2)
  }
}

const PERSON = [
  '....oooooo....',
  '...ohhhhhho...',
  '..ohhhhhhhho..',
  '..ohssssssho..',
  '..ossossosso..',
  '..osssssssso..',
  '...osssssso...',
  '..occcccccco..',
  '.osccccccccso.',
  '.ooccccccccoo.',
  '..occcccccco..',
  '..oppppppppo..',
  '...opp..ppo...',
  '...ooo..ooo...',
]
const LOOKS: Record<string, Record<string, string>> = {
  keeper: { o: OUTLINE, h: '#e8e8e8', s: '#e8b890', c: '#2a4a7a', p: '#3a3a4a' },
  baker: { o: OUTLINE, h: '#a86a2a', s: '#f2c8a0', c: '#f4f0e8', p: '#7a5a3a' },
  kid: { o: OUTLINE, h: '#e8902a', s: '#f2c8a0', c: '#4ab84a', p: '#3a5aa8' },
  gran: { o: OUTLINE, h: '#c8c8d8', s: '#e8c0a0', c: '#9a4a8a', p: '#5a3a5a' },
  merchant: { o: OUTLINE, h: '#3a8a8a', s: '#c8946a', c: '#d8a030', p: '#6a3a2a' },
  fisher: { o: OUTLINE, h: '#ffd23f', s: '#e8b890', c: '#3a6a9a', p: '#2a3a4a' },
  miller: { o: OUTLINE, h: '#f4f0e8', s: '#e8b890', c: '#8a6a3a', p: '#4a3a2a' },
  stone: { o: OUTLINE, h: '#b8b8c0', s: '#a8a8b0', c: '#8a8a94', p: '#6a6a74' },
}
const CAT = ['o...o.', 'oo.oo.', 'owwwwo', 'oowowo', '.owwwo..o', '.owwwwooo', '.owwwwwo.', '.o.o.o.o.']
const SEAL = ['....ooo...', '...owwwo..', '..owowowo.', '..owwwwwo.', '.owwwwwwo.', 'owwwwwwwwo', 'owwwwwwwwwo', '.ooooooooo.']

const SLIME = [
  ['............', '....oooo....', '..oogggggo..', '.oggwggwggo.', '.oggoggoggo.', 'oggggggggggo', 'oGggggggggGo', '.oGGGGGGGGo.', '..oooooooo..'],
  ['............', '............', '...oooooo...', '.ooggggggoo.', 'oggwggggwggo', 'oggoggggoggo', 'oGggggggggGo', 'oGGGGGGGGGGo', '.oooooooooo.'],
]
const MOTH = [
  ['o..........o', 'oo........oo', 'owwo.oo.owwo', 'owppoppoppwo', '.opwpppppwo.', '..oppeepo...', '...oppppo...', '..owo..owo..', '..oo....oo..'],
  ['............', 'oo..oooo..oo', 'owwoppppowwo', 'owpwppppwpwo', '.oppeppeppo.', '..oppppppo..', '...oppppo...', '....o..o....', '............'],
]
const CRAB = [
  ['.oo......oo.', 'orro....orro', 'orrro..orrro', '.oroooooooro.', '..orrwrwrro.', '.orrrrrrrrro', 'orrrRRRRrrro', '.oRo.oo.oRo.', 'oo........oo'],
  ['.oo......oo.', 'orro....orro', '.orro..orro.', '..oooooooo..', '..orrwrwrro.', '.orrrrrrrrro', 'orrrRRRRrrro', 'oo.oRooRo.oo', '...oo..oo...'],
]
const SPITTER = ['...oooooo...', '..obbbbbbo..', '.obbwbbwbbo.', '.obbobbobbo.', 'obbbbbbbbbbo', 'obbbooooobbo', 'obbbo..obbbo', '.obbbooobbo.', '..obbbbbbo..', '.oo.oooo.oo.']
const SKELETON = [
  ['...oooooo...', '..owwwwwwo..', '..owoowooo..', '..owwwwwwo..', '...owowow...', '....oooo....', '..owwwwwwo..', '.ow.owwo.wo.', '...owwwwo...', '...ow..wo...', '..oww..wwo..'],
  ['...oooooo...', '..owwwwwwo..', '..owoowooo..', '..owwwwwwo..', '...owowow...', '....oooo....', '.owwwwwwwwo.', '...owwwwo...', '...owwwwo...', '..ow....wo..', '.oo......oo.'],
]
const GHOST = ['....oooo....', '..oowwwwoo..', '.owwwwwwwwo.', '.owoowwoowo.', 'owwoowwoowwo', 'owwwwwwwwwwo', 'owwwwoowwwwo', 'owwwwwwwwwwo', 'owwwwwwwwwwo', 'owowwowwowwo', 'oo.oo.oo.oo.']

function drawFoe(c: Ctx, foe: Foe, x: number, y: number, time: number) {
  if (foe.hp <= 0) return
  if (foe.hurt > 0 && Math.floor(time * 30) % 2 === 0) return
  const frame = Math.floor(time * 4 + foe.seed * 4) % 2
  if (isBoss(foe.kind)) return drawBoss(c, foe, x, y, time)
  box(c, '#00000040', x - 5, y + 4, 10, 2)
  const lift = foe.kind === 'moth' ? 6 + Math.sin(time * 8 + foe.seed * 6) * 2 : 0
  switch (foe.kind) {
    case 'slime': return stamp(c, SLIME[frame]!, { o: OUTLINE, g: '#4ad06a', G: '#2a9a4a', w: '#ffffff' }, x - 6, y - 4)
    case 'moth': return stamp(c, MOTH[frame]!, { o: OUTLINE, w: '#e8e0ff', p: '#8a6ad8', e: '#ff4a4a' }, x - 6, y - 8 - lift)
    case 'crab': return stamp(c, CRAB[frame]!, { o: OUTLINE, r: '#e8583a', R: '#a8302a', w: '#ffffff' }, x - 6, y - 5)
    case 'spitter': {
      const rows = foe.dir === 'up' ? [...SPITTER].reverse() : SPITTER
      return stamp(c, rows, { o: OUTLINE, b: foe.mode === 'aim' ? '#ff8a3a' : '#c8582a', w: '#ffffff' }, x - 6, y - 6, foe.dir === 'left')
    }
    case 'skeleton': return stamp(c, SKELETON[frame]!, { o: OUTLINE, w: '#ecece0' }, x - 6, y - 8)
    case 'ghost': {
      c.globalAlpha = 0.55 + Math.sin(time * 5 + foe.seed * 9) * 0.25
      stamp(c, GHOST, { o: '#3a3a6a', w: '#c8d8ff' }, x - 6, y - 9 + Math.sin(time * 3) * 2)
      c.globalAlpha = 1
      return
    }
  }
}

function drawBoss(c: Ctx, foe: Foe, x: number, y: number, time: number) {
  const half = foeHalf(foe.kind)
  box(c, '#00000050', x - half, y + half - 4, half * 2, 4)
  const top = y - foe.air
  switch (foe.kind) {
    case 'mire': {
      const squash = foe.mode === 'idle' ? Math.sin(time * 6) * 1.5 : -2
      const w = 30 + squash
      const h = 24 - squash
      c.fillStyle = OUTLINE
      c.beginPath(); c.ellipse(x, top + 2 - h / 2 + 8, w / 2 + 1, h / 2 + 1, 0, 0, Math.PI * 2); c.fill()
      c.fillStyle = foe.hp <= foe.max / 2 ? '#2ab85a' : '#3ad06a'
      c.beginPath(); c.ellipse(x, top + 2 - h / 2 + 8, w / 2, h / 2, 0, 0, Math.PI * 2); c.fill()
      box(c, '#a8ffb8', x - 9, top - 8, 5, 3)
      box(c, '#ffffff', x - 7, top - 2, 5, 5); box(c, '#ffffff', x + 3, top - 2, 5, 5)
      box(c, OUTLINE, x - 5, top, 2, 3); box(c, OUTLINE, x + 5, top, 2, 3)
      box(c, '#1a6a3a', x - 5, top + 6, 10, 2)
      return
    }
    case 'sentinel': {
      const stunned = foe.mode === 'stun'
      box(c, OUTLINE, x - 13, top - 18, 26, 30)
      box(c, '#8a8a9a', x - 12, top - 17, 24, 28)
      box(c, '#a8a8b8', x - 12, top - 17, 24, 3)
      box(c, '#6a6a7a', x - 12, top + 6, 24, 5)
      box(c, OUTLINE, x - 17, top - 8, 5, 14); box(c, '#7a7a8a', x - 16, top - 7, 3, 12)
      box(c, OUTLINE, x + 12, top - 8, 5, 14); box(c, '#7a7a8a', x + 13, top - 7, 3, 12)
      const eye = stunned ? '#4a4a5a' : Math.floor(time * 6) % 2 ? '#ff3a3a' : '#ffaa3a'
      box(c, OUTLINE, x - 7, top - 11, 14, 6)
      box(c, eye, x - 6, top - 10, 12, 4)
      if (stunned) for (let i = 0; i < 3; i++) box(c, '#ffd23f', x - 10 + i * 9 + Math.sin(time * 8 + i) * 2, top - 24, 2, 2)
      // Cracks as it weakens.
      c.fillStyle = OUTLINE
      for (let i = 0; i < foe.max - foe.hp; i++) c.fillRect(x - 10 + i * 4, top - 4 + (i % 2) * 6, 1, 5)
      return
    }
    case 'hawk': {
      const flap = foe.mode === 'down' ? 0 : Math.sin(time * 14) * 6
      c.fillStyle = OUTLINE
      c.beginPath(); c.moveTo(x - 4, top - 4); c.lineTo(x - 22, top - 10 - flap); c.lineTo(x - 18, top + 4); c.closePath(); c.fill()
      c.beginPath(); c.moveTo(x + 4, top - 4); c.lineTo(x + 22, top - 10 - flap); c.lineTo(x + 18, top + 4); c.closePath(); c.fill()
      c.fillStyle = '#d8d0b8'
      c.beginPath(); c.moveTo(x - 4, top - 3); c.lineTo(x - 20, top - 9 - flap); c.lineTo(x - 17, top + 2); c.closePath(); c.fill()
      c.beginPath(); c.moveTo(x + 4, top - 3); c.lineTo(x + 20, top - 9 - flap); c.lineTo(x + 17, top + 2); c.closePath(); c.fill()
      box(c, OUTLINE, x - 6, top - 10, 12, 18)
      box(c, '#8a6a4a', x - 5, top - 9, 10, 16)
      box(c, '#f4f0e8', x - 4, top - 9, 8, 5)
      box(c, OUTLINE, x - 3, top - 7, 2, 2); box(c, OUTLINE, x + 1, top - 7, 2, 2)
      box(c, '#ffb020', x - 1, top - 5, 2, 3)
      if (foe.mode === 'down') for (let i = 0; i < 3; i++) box(c, '#ffffff', x - 8 + i * 8 + Math.sin(time * 9 + i) * 2, top - 16, 2, 2)
      return
    }
    case 'king': {
      const stunned = foe.mode === 'stun'
      c.globalAlpha = stunned ? 1 : 0.9
      c.fillStyle = OUTLINE
      c.beginPath(); c.moveTo(x - 12, top + 10); c.lineTo(x - 7, top - 10); c.lineTo(x + 7, top - 10); c.lineTo(x + 12, top + 10); c.closePath(); c.fill()
      c.fillStyle = '#2a3a5a'
      c.beginPath(); c.moveTo(x - 10, top + 9); c.lineTo(x - 6, top - 9); c.lineTo(x + 6, top - 9); c.lineTo(x + 10, top + 9); c.closePath(); c.fill()
      // Seaweed hanging off the robe.
      c.fillStyle = '#2a8a5a'
      for (let i = -8; i <= 8; i += 4) c.fillRect(x + i, top + 4 + Math.sin(time * 4 + i) * 1.5, 1, 7)
      box(c, OUTLINE, x - 6, top - 19, 12, 11)
      box(c, '#1a1a2a', x - 5, top - 18, 10, 9)
      const eye = stunned ? '#5a5a7a' : '#7af0ff'
      box(c, eye, x - 4, top - 15, 2, 2); box(c, eye, x + 2, top - 15, 2, 2)
      box(c, '#e8b830', x - 6, top - 22, 12, 3)
      box(c, '#e8b830', x - 6, top - 25, 2, 3); box(c, '#e8b830', x - 1, top - 26, 2, 4); box(c, '#e8b830', x + 4, top - 25, 2, 3)
      c.globalAlpha = 1
      if (stunned) for (let i = 0; i < 3; i++) box(c, '#ffd23f', x - 9 + i * 9 + Math.sin(time * 8 + i) * 2, top - 30, 2, 2)
      return
    }
  }
}

const HEART = ['.oo.oo.', 'orrorro', 'orrrrro', '.orrro.', '..oro..', '...o...']
const HALF_HEART = ['.oo.oo.', 'orro..o', 'orrr..o', '.orr.o.', '..or...', '...o...']
const EMPTY_HEART = ['.oo.oo.', 'o..o..o', 'o.....o', '.o...o.', '..o.o..', '...o...']
const SHELL = ['..oo..', '.owwo.', 'owpwpo', 'owpwpo', '.oooo.']
const BOMB = ['....of', '...o..', '.oooo.', 'obbbbo', 'obwbbo', 'obbbbo', '.oooo.']
const KEY = ['.ooo....', 'oy.yo...', 'oy.yoooo', '.ooo.yoy', '.....o.o']
const FLAME = [['...o...', '..oyo..', '.oyyyo.', 'oyywyyo', 'oywwwyo', '.oyyyo.', '..ooo..'], ['..o....', '..oyo..', '.oyyyo.', '.oywyyo', 'oywwwyo', '.oyyyo.', '..ooo..']]
const FLAME_COLORS: Record<string, string> = { ember: '#ff7a1a', tide: '#3cb8ff', gale: '#a8f0a0' }

function drawDrop(c: Ctx, g: Game, drop: Game['drops'][number], x: number, y: number, time: number) {
  if (drop.life < 2 && drop.life !== Infinity && Math.floor(time * 10) % 2) return
  const bob = Math.sin(drop.t * 5) * 1.5
  if (drop.kind === 'heart') stamp(c, HEART, { o: OUTLINE, r: '#ff3a5a' }, x - 3, y - 4 + bob)
  else if (drop.kind === 'shell' || drop.kind === 'shells5') stamp(c, SHELL, { o: OUTLINE, w: '#fff4e0', p: drop.kind === 'shell' ? '#ff9ab0' : '#5ac8ff' }, x - 3, y - 3 + bob)
  else if (drop.kind === 'bombs') stamp(c, BOMB, { o: OUTLINE, b: '#3a3a5a', w: '#9a9ac8', f: '#ffb020' }, x - 3, y - 4 + bob)
  else if (drop.kind === 'container') {
    c.save(); c.translate(x, y + bob); c.scale(2, 2)
    stamp(c, HEART, { o: OUTLINE, r: '#ff3a5a' }, -3.5, -4)
    c.restore()
    box(c, '#ffffff', x - 4, y - 6 + bob, 2, 2)
  } else if (drop.kind === 'flame') {
    const flame = AREAS[g.save.area].flame ?? 'ember'
    c.save(); c.translate(x, y + bob); c.scale(2, 2)
    stamp(c, FLAME[Math.floor(time * 6) % 2]!, { o: OUTLINE, y: FLAME_COLORS[flame]!, w: '#ffffff' }, -3.5, -5)
    c.restore()
  }
}

function drawShots(c: Ctx, g: Game, ox: number, oy: number, time: number) {
  for (const shot of g.shots) {
    const x = Math.round(shot.x - ox)
    const y = Math.round(shot.y - oy)
    if (shot.kind === 'rock') { box(c, OUTLINE, x - 3, y - 3, 6, 6); box(c, '#9a9aa6', x - 2, y - 2, 4, 4) }
    else if (shot.kind === 'flame') {
      const f = Math.floor(time * 20) % 2
      box(c, '#ff5a1a', x - 4, y - 4 + f, 8, 7)
      box(c, '#ffd23f', x - 2, y - 2, 4, 4)
    } else if (shot.kind === 'orb') {
      const color = shot.mine ? '#9af0ff' : '#8a3aff'
      c.fillStyle = color
      c.globalAlpha = 0.35
      c.beginPath(); c.arc(x, y, 8 + Math.sin(time * 20) * 1.5, 0, Math.PI * 2); c.fill()
      c.globalAlpha = 1
      c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill()
      box(c, '#ffffff', x - 1, y - 2, 2, 2)
    } else if (shot.kind === 'beam') {
      const color = wickColor(g)
      const along = Math.abs(shot.vx) > Math.abs(shot.vy)
      box(c, OUTLINE, x - (along ? 7 : 3), y - (along ? 3 : 7), along ? 14 : 6, along ? 6 : 14)
      box(c, color, x - (along ? 6 : 2), y - (along ? 2 : 6), along ? 12 : 4, along ? 4 : 12)
      box(c, '#ffffff', x - (along ? 3 : 1), y - (along ? 1 : 3), along ? 6 : 2, along ? 2 : 6)
    } else if (shot.kind === 'feather') {
      box(c, OUTLINE, x - 3, y - 1, 6, 3)
      box(c, '#f4f0e8', x - 2, y, 4, 1)
    }
  }
  for (const bomb of g.bombsOut) {
    const x = Math.round(bomb.x - ox)
    const y = Math.round(bomb.y - oy)
    const flash = bomb.fuse < 0.5 && Math.floor(time * 16) % 2
    stamp(c, BOMB, { o: OUTLINE, b: flash ? '#ff3a3a' : '#3a3a5a', w: '#9a9ac8', f: Math.floor(time * 20) % 2 ? '#ffb020' : '#ffffff' }, x - 3, y - 5)
  }
  const hook = g.hook
  if (hook) {
    const v = VEC[hook.dir]
    const hx = Math.round(g.save.x - ox)
    const hy = Math.round(g.save.y - oy - 2)
    const tx = Math.round(hook.x - ox)
    const ty = Math.round(hook.y - oy - 2)
    c.fillStyle = '#c8c8d2'
    const steps = Math.max(1, Math.floor(hook.dist / 5))
    for (let i = 1; i < steps; i++) c.fillRect(Math.round(hx + (tx - hx) * (i / steps)) - 1, Math.round(hy + (ty - hy) * (i / steps)) - 1, 2, 2)
    box(c, OUTLINE, tx - 3, ty - 3, 6, 6)
    box(c, '#e8eef6', tx - 2 + v.x, ty - 2 + v.y, 4, 4)
  }
}

function drawEffects(c: Ctx, g: Game, ox: number, oy: number) {
  for (const e of g.effects) {
    const x = Math.round(e.x - ox)
    const y = Math.round(e.y - oy)
    const k = e.t / 0.5
    if (e.kind === 'poof') {
      c.fillStyle = '#f4f0e8'
      const r = 3 + k * 9
      for (let i = 0; i < 6; i++) c.fillRect(Math.round(x + Math.cos(i) * r) - 1, Math.round(y + Math.sin(i) * r) - 1, 3, 3)
    } else if (e.kind === 'blast') {
      c.fillStyle = k < 0.3 ? '#ffffff' : '#ffb020'
      c.globalAlpha = 1 - k
      c.beginPath(); c.arc(x, y, 8 + k * 22, 0, Math.PI * 2); c.fill()
      c.globalAlpha = 1
    } else if (e.kind === 'burn') {
      box(c, '#ff7a1a', x - 6, y - 6 - k * 6, 12, 10)
      box(c, '#ffd23f', x - 3, y - 3 - k * 6, 6, 6)
    } else if (e.kind === 'leaves') {
      for (let i = 0; i < 6; i++) {
        const a = i * 1.1 + 0.3
        box(c, i % 2 ? '#3e8a2c' : '#78c850', x + Math.cos(a) * k * 14, y + Math.sin(a) * k * 8 + k * k * 10 - 3, 2, 2)
      }
    } else if (e.kind === 'dust') {
      if (k < 0.6) { c.globalAlpha = 0.5 * (1 - k / 0.6); box(c, '#e8dcc0', x - 1 - k * 4, y - k * 3, 2 + k * 3, 2); c.globalAlpha = 1 }
    } else if (e.kind === 'spin') {
      c.strokeStyle = wickColor(g)
      c.globalAlpha = 1 - k
      c.lineWidth = 2
      c.beginPath(); c.arc(x, y - 2, 10 + k * 16, 0, Math.PI * 2); c.stroke()
      c.globalAlpha = 1
    } else if (e.kind === 'hit') {
      if (k < 0.35) {
        c.fillStyle = '#ffffff'
        const r = 3 + k * 20
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4
          c.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 1, 2, 2)
        }
      }
    } else if (e.kind === 'sparkle' || e.kind === 'clink') {
      c.fillStyle = '#ffffff'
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
    if (x < -16 || y < -16 || x > VIEW_W + 16 || y > VIEW_H + 16) continue
    if (npc.look === 'cat') {
      const tail = Math.floor(time * 3) % 2
      box(c, '#00000040', x - 4, y + 4, 9, 2)
      stamp(c, CAT, { o: OUTLINE, w: '#3a3040' }, x - 4, y - 4 + (tail ? 0 : 0))
      box(c, '#ffd23f', x - 2, y - 1, 1, 1)
      box(c, '#ffd23f', x + 1, y - 1, 1, 1)
      continue
    }
    if (npc.look === 'seal') {
      const roll = Math.round(Math.sin(time * 1.3) * 1)
      box(c, '#00000040', x - 5, y + 4, 11, 2)
      stamp(c, SEAL, { o: OUTLINE, w: '#7a8494' }, x - 5, y - 4 + roll)
      continue
    }
    const stone = npc.id === 'moss' && g.save.flags.includes('stone') && !g.save.flags.includes('relit')
    const look = stone ? LOOKS.stone! : LOOKS[npc.look]!
    const facing = Math.abs(g.save.x - (x + ox)) < 40 && Math.abs(g.save.y - (y + oy)) < 40
    box(c, '#00000040', x - 5, y + 4, 10, 2)
    stamp(c, PERSON, look, x - 7, y - 10 + (Math.floor(time * 2 + npc.at.col) % 2 && !facing ? 1 : 0))
    if (npc.look === 'keeper') box(c, stone ? '#a8a8b0' : '#e8e8e8', x - 3, y - 4, 6, 3)
    if (npc.look === 'miller') { box(c, '#f4f0e8', x - 6, y - 12, 12, 3); box(c, '#f4f0e8', x - 4, y - 15, 8, 3) }
    if (npc.look === 'merchant') { box(c, OUTLINE, x + 5, y - 6, 5, 8); box(c, '#8a5a2a', x + 6, y - 5, 3, 6) }
    if (npc.look === 'fisher') { box(c, '#6b4226', x + 7, y - 14, 1, 14); box(c, '#c8c8d2', x + 8, y - 14, 4, 1) }
  }
}

// ── The HUD ─────────────────────────────────────────────────────────────────

const ITEM_ICONS: Record<string, { rows: string[]; colors: Record<string, string> }> = {
  lantern: { rows: ['..ooo...', '.o...o..', 'oooooooo', 'oyywyyyo', 'oywwwyyo', 'oyywyyyo', 'oooooooo', '..oooo..'], colors: { o: OUTLINE, y: '#ffb020', w: '#fff4c0' } },
  bombs: { rows: BOMB, colors: { o: OUTLINE, b: '#3a3a5a', w: '#9a9ac8', f: '#ffb020' } },
  hook: { rows: ['....ooo.', '...owwo.', '..owwo..', '.oco....', 'oco.....', 'co......', 'o.......'], colors: { o: OUTLINE, w: '#e8eef6', c: '#c8c8d2' } },
}

function drawHud(c: Ctx, g: Game, time: number) {
  const s = g.save
  box(c, '#141018', 0, 0, SCREEN_W, HUD_H)
  box(c, '#ffd23f', 0, HUD_H - 1, SCREEN_W, 1)
  const hearts = s.maxHp / 2
  for (let i = 0; i < hearts; i++) {
    const left = s.hp - i * 2
    const rows = left >= 2 ? HEART : left === 1 ? HALF_HEART : EMPTY_HEART
    const low = s.hp <= 2 && Math.floor(time * 4) % 2
    stamp(c, rows, { o: '#000000', r: low ? '#ff9aaa' : '#ff3a5a' }, 4 + (i % 10) * 8, hearts > 10 ? 1 + Math.floor(i / 10) * 7 : 5)
  }
  let x = 92
  stamp(c, SHELL, { o: '#000000', w: '#fff4e0', p: '#ff9ab0' }, x, 5)
  write(c, String(s.shells).padStart(3, '0'), x + 8, 6, '#ffffff')
  x += 26
  if (s.items.includes('bombs')) {
    stamp(c, BOMB, { o: '#000000', b: '#5a5a7a', w: '#9a9ac8', f: '#ffb020' }, x, 4)
    write(c, String(s.bombs).padStart(2, '0'), x + 8, 6, '#ffffff')
    x += 22
  }
  if (s.area !== 'over' && s.area !== 'lamp' && s.area !== 'caves') {
    stamp(c, KEY, { o: '#000000', y: '#ffd23f' }, x, 5)
    write(c, String(s.keys[s.area] ?? 0), x + 10, 6, '#ffffff')
    x += 16
    if (s.bossKeys.includes(s.area)) { stamp(c, KEY, { o: '#000000', y: '#ff5a3a' }, x, 5); x += 12 }
  }
  // The three flames, dark until found.
  ;(['ember', 'tide', 'gale'] as const).forEach((flame, i) => {
    stamp(c, FLAME[0]!, { o: '#000000', y: s.flames.includes(flame) ? FLAME_COLORS[flame]! : '#3a3040', w: s.flames.includes(flame) ? '#ffffff' : '#3a3040' }, 170 + i * 9, 4)
  })
  // The Wick on A, in the colour of what it carries.
  if (s.items.includes('sword')) {
    box(c, '#ffd23f', 199, 1, 25, 14)
    box(c, '#141018', 200, 2, 23, 12)
    write(c, 'A', 202, 6, '#ffd23f')
    box(c, OUTLINE, 210, 3, 4, 11)
    box(c, wickColor(g), 211, 4, 2, 7)
    box(c, '#c8901a', 209, 10, 6, 2)
  }
  // The thing on B.
  box(c, '#ffd23f', 226, 1, 26, 14)
  box(c, '#141018', 227, 2, 24, 12)
  write(c, 'B', 229, 6, '#ffd23f')
  const icon = s.selected ? ITEM_ICONS[s.selected] : undefined
  if (icon) stamp(c, icon.rows, icon.colors, 238, 4)
}

// ── The whole screen ────────────────────────────────────────────────────────

const darkness = typeof document === 'undefined' ? undefined : document.createElement('canvas')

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
  if (g.shake > 0) { camX += Math.round(Math.sin(time * 60) * 2); camY += Math.round(Math.cos(time * 50) * 1) }
  const ox = Math.round(camX)
  const oy = Math.round(camY) - HUD_H
  const rooms = g.phase === 'scroll' ? [g.from, g.room] : [g.room]
  const grey = gloom(g)
  if (grey > 0) c.filter = `saturate(${(1 - grey * 0.55).toFixed(2)}) brightness(${(1 - grey * 0.12).toFixed(2)})`
  for (const room of rooms) {
    c.drawImage(roomLayer(g, room.cx, room.cy), room.cx * VIEW_W - ox, room.cy * VIEW_H - oy)
    liveTiles(c, g, room.cx, room.cy, room.cx * VIEW_W - ox, room.cy * VIEW_H - oy, time)
  }
  c.filter = 'none'
  for (const block of g.blocks) {
    const bx = (block.col - block.dx * block.slide) * TILE - ox
    const by = (block.row - block.dy * block.slide) * TILE - oy
    if (bx < -16 || by < -16 || bx > SCREEN_W || by > SCREEN_H) continue
    const st = STONE[g.save.area as Exclude<AreaId, 'over'>] ?? STONE.well
    box(c, OUTLINE, bx, by, 16, 16)
    box(c, st.light, bx + 1, by + 1, 14, 14)
    box(c, st.wall, bx + 3, by + 3, 10, 10)
    box(c, st.light, bx + 4, by + 4, 8, 1)
  }
  for (const drop of g.drops) drawDrop(c, g, drop, drop.x - ox, drop.y - oy, time)
  drawPeople(c, g, ox, oy, time)
  // Things lower on the screen stand in front.
  const sprites: { y: number; draw: () => void }[] = g.foes.map(foe => ({ y: foe.y, draw: () => drawFoe(c, foe, Math.round(foe.x - ox), Math.round(foe.y - oy), time) }))
  sprites.push({ y: g.save.y, draw: () => {
    const hx = Math.round(g.save.x - ox)
    const hy = Math.round(g.save.y - oy)
    if (g.save.dir === 'up') drawSword(c, g, hx, hy)
    drawHero(c, g, hx, hy, time)
    if (g.save.dir !== 'up') drawSword(c, g, hx, hy)
  } })
  sprites.sort((a, b) => a.y - b.y).forEach(sprite => sprite.draw())
  drawShots(c, g, ox, oy, time)
  drawEffects(c, g, ox, oy)
  c.filter = 'none'
  if (g.phase !== 'scroll') drawAmbient(c, g, ox, oy, time)
  if (grey > 0) {
    c.globalAlpha = grey * 0.18
    box(c, '#203050', 0, HUD_H, SCREEN_W, VIEW_H)
    c.globalAlpha = 1
  }
  if (g.save.area === 'lamp' && darkness) drawLampLight(c, g, ox, oy, time)
  drawScene(c, g, ox, oy)
  if (darkRoom(g) && darkness && g.phase !== 'scroll') {
    darkness.width = SCREEN_W
    darkness.height = VIEW_H
    const d = darkness.getContext('2d')!
    d.globalCompositeOperation = 'source-over'
    d.fillStyle = '#05050a'
    d.fillRect(0, 0, SCREEN_W, VIEW_H)
    d.globalCompositeOperation = 'destination-out'
    const light = (x: number, y: number, r: number) => {
      const glow = d.createRadialGradient(x, y, r * 0.4, x, y, r)
      glow.addColorStop(0, 'rgba(0,0,0,1)')
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      d.fillStyle = glow
      d.beginPath(); d.arc(x, y, r, 0, Math.PI * 2); d.fill()
    }
    // The Wick's own glow grows with each flame it carries; the lantern adds to it.
    light(g.save.x - ox, g.save.y - oy - HUD_H, 26 + g.save.flames.length * 7 + (g.save.items.includes('lantern') ? 16 : 0))
    for (let row = g.room.cy * ROOM_H; row < (g.room.cy + 1) * ROOM_H; row++) {
      for (let col = g.room.cx * ROOM_W; col < (g.room.cx + 1) * ROOM_W; col++) {
        if (tileAt(g, col, row) === 'l') light(col * TILE + 8 - ox, row * TILE + 8 - oy - HUD_H, 56)
      }
    }
    for (const shot of g.shots) if (shot.kind === 'flame') light(shot.x - ox, shot.y - oy - HUD_H, 24)
    c.drawImage(darkness, 0, HUD_H)
  }
  if (g.phase === 'fade') {
    c.globalAlpha = g.fade < 0.5 ? g.fade * 2 : (1 - g.fade) * 2
    box(c, '#000000', 0, HUD_H, SCREEN_W, VIEW_H)
    c.globalAlpha = 1
  }
  if (g.phase === 'dead') {
    c.globalAlpha = Math.min(0.85, g.dead / 1.2)
    box(c, '#3a0010', 0, HUD_H, SCREEN_W, VIEW_H)
    c.globalAlpha = 1
  }
  c.restore()
}

/** The dungeon's map for the pause screen: rooms seen, the one the hero is in, the master's. */
export function drawMap(c: Ctx, g: Game, time: number) {
  const s = g.save
  const map = AREAS[s.area]
  const cols = map.cols / ROOM_W
  const rows = map.rows / ROOM_H
  const cell = s.area === 'over' ? 28 : 34
  const w = cell * cols
  const h = Math.round(cell * 0.7) * rows
  const left = Math.round((SCREEN_W - w) / 2)
  const top = HUD_H + 30
  const ch = Math.round(cell * 0.7)
  box(c, '#000000cc', 0, HUD_H, SCREEN_W, VIEW_H)
  const visited = s.visited[s.area] ?? []
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const seen = visited.includes(`${cx},${cy}`)
      const here = cx === g.room.cx && cy === g.room.cy
      const x = left + cx * cell
      const y = top + cy * ch
      const anyFloor = map.tiles[cy * ROOM_H + 5]?.slice(cx * ROOM_W, cx * ROOM_W + ROOM_W).replace(/#/g, '').length
      if (!anyFloor && s.area !== 'over') continue
      box(c, seen ? '#ffd23f' : '#3a3440', x + 1, y + 1, cell - 2, ch - 2)
      box(c, seen ? '#3a2a10' : '#1a161e', x + 2, y + 2, cell - 4, ch - 4)
      if (here && Math.floor(time * 3) % 2) box(c, '#ffd23f', x + cell / 2 - 3, y + ch / 2 - 3, 6, 6)
      const bossHere = (g.spawns[`${cx},${cy}`] ?? []).some(spawn => isBoss(spawn.kind))
      if (bossHere && (seen || s.bossKeys.includes(s.area))) box(c, s.beaten.includes(map.boss!) ? '#6a6a6a' : '#ff3a3a', x + 4, y + 4, 4, 4)
    }
  }
  return { top: top + h + 8 }
}
