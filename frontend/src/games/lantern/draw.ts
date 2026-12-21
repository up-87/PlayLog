import { hash, stamp, write } from '../retro/gfx'
import { darkRoom, foeHalf, isBoss, swordAngle, TILE, tileAt, VEC, VIEW_H, VIEW_W, type Dir, type Foe, type Game } from './logic'
import { AREAS, LIGHTHOUSE_DOOR, ROOM_H, ROOM_W, type AreaId } from './world'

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
      grass(c, x, y, col, row)
      c.fillStyle = '#3e8a2c'
      for (let i = 0; i < 4; i++) {
        const bx = x + 1 + i * 4
        const by = y + 4 + ((i * 5 + col) % 3) * 3
        c.fillRect(bx, by + 2, 1, 3); c.fillRect(bx + 1, by, 1, 5); c.fillRect(bx + 2, by + 2, 1, 3)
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
      if (char === 'w') {
        box(c, above ? '#3c8ce0' : '#2a5a9a', x, y, 16, 16)
        c.fillStyle = above ? '#7cc0ff' : '#4a7aba'
        const shift = Math.floor(time * 4 + (col + row) * 0.7) % 8
        c.fillRect(x + ((shift + 2) % 14), y + 4, 3, 1)
        c.fillRect(x + ((shift * 3 + 7) % 13), y + 11, 3, 1)
        // A shore line where water meets land above.
        if (above && tileAt(g, col, row - 1) !== 'w' && row > 0) box(c, '#c8e8ff', x, y, 16, 1)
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
  stamp(c, rows, HERO_COLORS, x - 7, y - 11, dir === 'left')
}

/** The sword out: a blade sweeping a half circle before the hero, with a pale trail behind it. */
function drawSword(c: Ctx, g: Game, x: number, y: number) {
  if (g.swing <= 0) return
  const now = swordAngle(g)
  const v = VEC[g.save.dir]
  const from = Math.atan2(v.y, v.x) - Math.PI / 2
  const cy = y - 2
  // The trail: the arc swept so far, in fading pixels.
  for (let a = from; a < now; a += 0.12) {
    const fade = 1 - (now - a) / Math.PI
    c.fillStyle = `rgba(255, 248, 200, ${(0.15 + fade * 0.45).toFixed(2)})`
    for (const r of [15, 18, 20]) c.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(cy + Math.sin(a) * r) - 1, 2, 2)
  }
  const dx = Math.cos(now)
  const dy = Math.sin(now)
  const dot = (r: number, color: string, size: number) => {
    c.fillStyle = color
    c.fillRect(Math.round(x + dx * r - size / 2), Math.round(cy + dy * r - size / 2), size, size)
  }
  for (let r = 6; r <= 21; r++) dot(r, OUTLINE, 4)
  for (let r = 7; r <= 20; r++) dot(r, r > 18 ? '#ffffff' : '#e8eef6', 2)
  for (let r = 8; r <= 19; r += 3) dot(r, '#8a96a8', 1)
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
}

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
    } else if (e.kind === 'sparkle' || e.kind === 'clink') {
      c.fillStyle = '#ffffff'
      const r = 2 + k * 6
      c.fillRect(x - r, y, r * 2, 1)
      c.fillRect(x, y - r, 1, r * 2)
    }
  }
}

function drawPeople(c: Ctx, g: Game, ox: number, oy: number, time: number) {
  for (const npc of AREAS[g.save.area].npcs) {
    const x = npc.at.col * TILE + 8 - ox
    const y = npc.at.row * TILE + 8 - oy
    if (x < -16 || y < -16 || x > VIEW_W + 16 || y > VIEW_H + 16) continue
    const look = LOOKS[npc.look]!
    const facing = Math.abs(g.save.x - (x + ox)) < 40 && Math.abs(g.save.y - (y + oy)) < 40
    box(c, '#00000040', x - 5, y + 4, 10, 2)
    stamp(c, PERSON, look, x - 7, y - 10 + (Math.floor(time * 2 + npc.at.col) % 2 && !facing ? 1 : 0))
    if (npc.look === 'keeper') box(c, '#e8e8e8', x - 3, y - 4, 6, 3)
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
  if (s.area !== 'over') {
    stamp(c, KEY, { o: '#000000', y: '#ffd23f' }, x, 5)
    write(c, String(s.keys[s.area] ?? 0), x + 10, 6, '#ffffff')
    x += 16
    if (s.bossKeys.includes(s.area)) { stamp(c, KEY, { o: '#000000', y: '#ff5a3a' }, x, 5); x += 12 }
  }
  // The three flames, dark until found.
  ;(['ember', 'tide', 'gale'] as const).forEach((flame, i) => {
    stamp(c, FLAME[0]!, { o: '#000000', y: s.flames.includes(flame) ? FLAME_COLORS[flame]! : '#3a3040', w: s.flames.includes(flame) ? '#ffffff' : '#3a3040' }, 196 + i * 9, 4)
  })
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
  for (const room of rooms) {
    c.drawImage(roomLayer(g, room.cx, room.cy), room.cx * VIEW_W - ox, room.cy * VIEW_H - oy)
    liveTiles(c, g, room.cx, room.cy, room.cx * VIEW_W - ox, room.cy * VIEW_H - oy, time)
  }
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
    light(g.save.x - ox, g.save.y - oy - HUD_H, g.save.items.includes('lantern') ? 44 : 26)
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
