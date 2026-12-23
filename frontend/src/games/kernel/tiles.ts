import { area, redUp, tileAt, TILE, type Game } from '../quest/engine'
import { Buf, dither, field2, noise, rgb, shade, type Color } from '../quest/paint'

/**
 * Kernel Quest's ground, painted a pixel at a time: the Grid is a dark circuit board with traces
 * that glow where they join, streams of data with bright edges, server towers with blinking
 * lights, and the void beyond; the sectors are rooms of panels and walls of their own colour.
 */
type Theme = { floor: string; grout: string; wall: string; top: string; light: string; void: string; accent: string }

export const THEMES: Record<string, Theme> = {
  over: { floor: '#14263a', grout: '#0c1828', wall: '#2c4258', top: '#1a2a3c', light: '#5a8aaa', void: '#02040a', accent: '#36e0a0' },
  cache: { floor: '#1d3a36', grout: '#12261f', wall: '#2a5a50', top: '#163830', light: '#5ac8a8', void: '#020a08', accent: '#40f0b0' },
  archive: { floor: '#2a2844', grout: '#1a182e', wall: '#3e3a66', top: '#24203e', light: '#8a80d0', void: '#05040c', accent: '#b080ff' },
  firewall: { floor: '#3a1e1c', grout: '#261210', wall: '#5e2a22', top: '#381612', light: '#e06a40', void: '#0c0302', accent: '#ff8a30' },
  kernel: { floor: '#262a30', grout: '#16181e', wall: '#40464e', top: '#22262c', light: '#d0d8e8', void: '#000000', accent: '#f0f0ff' },
  caves: { floor: '#1c2026', grout: '#101318', wall: '#2c323a', top: '#181c22', light: '#6a7888', void: '#030406', accent: '#40a0ff' },
  inside: { floor: '#24303e', grout: '#18202a', wall: '#3a4a5c', top: '#1e2833', light: '#8aa8c8', void: '#04060a', accent: '#40c8ff' },
}

const C = (hex: string) => rgb(hex)
const P = {
  board: C('#14263a'), boardDark: C('#0e1d2e'), boardLight: C('#1c3450'), boardLine: C('#18304a'),
  trace: C('#1f8a5a'), traceLight: C('#46e8a0'), traceDark: C('#105a3a'), pad: C('#c8a040'), padDark: C('#8a6a20'),
  glyph: C('#1f5a6a'), glyphLight: C('#3ab0c8'),
  stream: C('#0f3f8a'), streamDark: C('#0a2c66'), streamLight: C('#2a78d8'), edge: C('#80e8ff'), bit: C('#a0f0ff'),
  void: C('#02040a'), star: C('#3a4a6a'),
  plate: C('#3a4a5c'), plateDark: C('#26323e'), plateLight: C('#5a6e84'),
  rack: C('#1e2530'), rackDark: C('#10141a'), rackLight: C('#3a4658'), rackEdge: C('#55667a'),
  ledGreen: C('#40ff90'), ledAmber: C('#ffc040'), ledRed: C('#ff4a4a'), ledBlue: C('#40a8ff'),
  roof: C('#34404e'), roofDark: C('#222a34'), roofLight: C('#4c5a6a'), vent: C('#141a20'),
  wallPanel: C('#2a3442'), wallDark: C('#1a2028'), screen: C('#1a5a7a'), screenLight: C('#60d8ff'),
  metal: C('#8a98a8'), metalDark: C('#4a5462'), metalLight: C('#c8d4e0'), gold: C('#f0c040'), goldDark: C('#a87818'),
  black: C('#000000'), shadow: C('#00000040'), shadowHard: C('#00000066'), white: C('#ffffff'),
  junk: C('#d8dce4'), junkDark: C('#8a909c'), junkLine: C('#5a606a'),
  red: C('#c83030'), redLight: C('#ff6060'), redDark: C('#6a1010'),
  wire: C('#e0a020'), spark: C('#ffffa0'),
  pit: C('#000004'),
}

const n = (col: number, row: number, k = 0) => noise(col * 17 + k, row * 31 + k * 7)
const isStream = (c: string) => c === 'w' || c === 's'

// ── The Grid ────────────────────────────────────────────────────────────────

/** The board: dark with a fine grid, a pad or a short trace stub here and there. */
function board(b: Buf, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.board)
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
    const wx = col * TILE + i
    const wy = row * TILE + j
    // The board's copper planes: broad darker and lighter fields under the varnish.
    const f = field2(wx, wy, 72, 5)
    if (f < 0.4 && dither(wx, wy, (0.4 - f) * 4)) b.px(x + i, y + j, P.boardDark)
    else if (f > 0.62 && dither(wx, wy, (f - 0.62) * 3)) b.px(x + i, y + j, P.boardLight)
    const v = noise(wx, wy, 2)
    if (v < 0.02) b.px(x + i, y + j, P.boardDark)
    else if (v > 0.99) b.px(x + i, y + j, P.boardLight)
  }
  // A faint grid every 8 pixels.
  for (let k = 0; k < TILE; k += 2) { b.px(x + k, y, P.boardLine); b.px(x, y + k, P.boardLine); b.px(x + k, y + 8, P.boardLine); b.px(x + 8, y + k, P.boardLine) }
  if (n(col, row, 3) < 0.16) {
    // A little solder pad with a via in it.
    const px = x + 3 + Math.floor(n(col, row, 4) * 9)
    const py = y + 3 + Math.floor(n(col, row, 5) * 9)
    b.rect(px, py, 3, 3, P.padDark); b.px(px + 1, py + 1, P.board); b.px(px, py, P.pad)
  } else if (n(col, row, 6) < 0.12) {
    const py = y + 4 + Math.floor(n(col, row, 7) * 8)
    b.hline(x + 2, py, 7, P.traceDark); b.vline(x + 9, py, 4, P.traceDark); b.rect(x + 8, py + 4, 3, 2, P.padDark)
  }
}

/** Floor with a glyph: a row or two of dim binary digits. */
function glyphs(b: Buf, col: number, row: number, x: number, y: number) {
  board(b, col, row, x, y)
  const ONE = ['.x', 'xx', '.x', '.x', 'xx']
  const ZERO = ['xx', 'x.', 'x.', 'x.', 'xx']
  for (let k = 0; k < 4; k++) {
    const gx = x + 1 + k * 4
    const gy = y + 3 + (k % 2) * 6
    const d = n(col, row, k + 10) < 0.5 ? ONE : ZERO
    d.forEach((line, j) => { for (let i = 0; i < 2; i++) if (line[i] === 'x') b.px(gx + i, gy + j, k === 1 ? P.glyphLight : P.glyph) })
  }
}

/** A trace: a bright line through the tile's middle to each neighbour that is a trace too. */
function trace(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  board(b, col, row, x, y)
  const joins = (dc: number, dr: number) => 'p=SnEL'.includes(tileAt(g, col + dc, row + dr))
  const draw = (x0: number, y0: number, w: number, h: number) => {
    b.rect(x0 - 1, y0 - 1, w + 2, h + 2, P.traceDark)
    b.rect(x0, y0, w, h, P.trace)
  }
  const up = joins(0, -1)
  const down = joins(0, 1)
  const left = joins(-1, 0)
  const right = joins(1, 0)
  if (up) draw(x + 6, y, 4, 8)
  if (down) draw(x + 6, y + 8, 4, 8)
  if (left) draw(x, y + 6, 8, 4)
  if (right) draw(x + 8, y + 6, 8, 4)
  if (!(up || down || left || right)) draw(x + 4, y + 6, 8, 4)
  // The light runs along the middle.
  if (up || down) b.vline(x + 7, up ? y : y + 8, up && down ? TILE : 8, P.traceLight)
  if (left || right) b.hline(left ? x : x + 8, y + 7, left && right ? TILE : 8, P.traceLight)
  if ((up || down) && (left || right)) { b.rect(x + 5, y + 5, 6, 6, P.padDark); b.rect(x + 6, y + 6, 4, 4, P.pad); b.rect(x + 7, y + 7, 2, 2, P.board) }
}

/** A stream of data: deep blue with bands of light, a bright rim where it meets the board. */
function stream(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.stream)
  for (let j = 0; j < TILE; j++) {
    const band = (row * TILE + j) % 6
    if (band === 0) b.hline(x, y + j, TILE, P.streamDark)
    for (let i = 0; i < TILE; i++) if (noise(col * TILE + i, row * TILE + j, 4) > 0.985) b.px(x + i, y + j, P.streamLight)
  }
  // Bits floating in it.
  for (let k = 0; k < 2; k++) if (n(col, row, k + 60) < 0.4) {
    const bx = x + 2 + Math.floor(n(col, row, k + 61) * 11)
    const by = y + 2 + Math.floor(n(col, row, k + 62) * 11)
    b.rect(bx, by, 2, 3, P.streamLight)
  }
  const dry = (dc: number, dr: number) => {
    const c = tileAt(g, col + dc, row + dr)
    return !isStream(c) && c !== '=' && c !== '~'
  }
  if (dry(0, -1)) { b.hline(x, y, TILE, P.edge); b.hline(x, y + 1, TILE, P.streamLight) }
  if (dry(0, 1)) { b.hline(x, y + TILE - 1, TILE, P.edge); b.hline(x, y + TILE - 2, TILE, P.streamLight) }
  if (dry(-1, 0)) { b.vline(x, y, TILE, P.edge); b.vline(x + 1, y, TILE, P.streamLight) }
  if (dry(1, 0)) { b.vline(x + TILE - 1, y, TILE, P.edge); b.vline(x + TILE - 2, y, TILE, P.streamLight) }
}

/** The void outside the board: black, with far points of light. */
function voidTile(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.void)
  for (let k = 0; k < 2; k++) if (n(col, row, k + 70) < 0.3) b.px(x + Math.floor(n(col, row, k + 71) * 16), y + Math.floor(n(col, row, k + 72) * 16), P.star)
  // The board's edge, where it ends.
  if (tileAt(g, col, row - 1) !== '~' && row > 0) { b.hline(x, y, TILE, P.boardLine); b.hline(x, y + 1, TILE, C('#0a1420')) }
}

/** A metal plate (the islet in the pool). */
function plate(b: Buf, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.plate)
  b.hline(x, y, TILE, P.plateLight); b.vline(x, y, TILE, P.plateLight)
  b.hline(x, y + TILE - 1, TILE, P.plateDark); b.vline(x + TILE - 1, y, TILE, P.plateDark)
  for (const [i, j] of [[2, 2], [13, 2], [2, 13], [13, 13]] as const) b.px(x + i, y + j, P.metalLight)
  if (n(col, row, 1) < 0.3) b.hline(x + 4, y + 8, 8, P.plateDark)
}

/** The Grid's walls: blocks of dark metal with a lit top where the board lies below. */
function barrier(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const below = tileAt(g, col, row + 1)
  const face = below !== '#' && below !== 'E' && below !== 'R'
  if (face) {
    b.rect(x, y, TILE, TILE, P.wallPanel)
    b.hline(x, y, TILE, P.metalDark)
    b.hline(x, y + 1, TILE, P.rackEdge)
    for (let i = 0; i < TILE; i += 8) b.vline(x + i, y + 2, 13, P.wallDark)
    b.rect(x + 3, y + 6, 2, 2, (col + row) % 3 ? P.ledGreen : P.ledAmber)
    b.hline(x, y + 15, TILE, P.black)
  } else {
    b.rect(x, y, TILE, TILE, P.roofDark)
    for (let j = 0; j < TILE; j += 4) b.hline(x, y + j, TILE, P.roof)
    if (tileAt(g, col, row - 1) !== '#') b.hline(x, y, TILE, P.metalLight)
    if (tileAt(g, col - 1, row) !== '#') b.vline(x, y, TILE, P.roofLight)
    if (tileAt(g, col + 1, row) !== '#') b.vline(x + 15, y, TILE, P.vent)
  }
}

/** A server building's roof: panels with vents, its edge lit. */
function roof(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.roof)
  b.hline(x, y + 7, TILE, P.roofDark)
  b.hline(x, y + 15, TILE, P.roofDark)
  if ((col + row) % 2 === 0) for (let k = 0; k < 4; k++) b.hline(x + 4, y + 2 + k, 8, k % 2 ? P.vent : P.roofDark)
  else b.rect(x + 5, y + 9, 6, 4, P.roofLight)
  if (tileAt(g, col, row - 1) !== 'm') { b.hline(x, y, TILE, P.metalLight); b.hline(x, y + 1, TILE, P.roofLight) }
  if (tileAt(g, col - 1, row) !== 'm') b.vline(x, y, TILE, P.roofLight)
  if (tileAt(g, col + 1, row) !== 'm') b.vline(x + 15, y, TILE, P.vent)
}

/** A server building's front: dark panels with screens in them. */
function serverWall(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.wallPanel)
  b.vline(x, y, TILE, P.wallDark)
  const top = tileAt(g, col, row - 1) === 'm'
  if (top) b.hline(x, y, TILE, P.black)
  if (top && (col % 3) !== 1) {
    b.rect(x + 3, y + 4, 10, 7, P.black)
    b.rect(x + 4, y + 5, 8, 5, P.screen)
    b.hline(x + 5, y + 6, 4 + (col % 3), P.screenLight)
    b.hline(x + 5, y + 8, 3, P.screenLight)
  } else {
    b.hline(x + 2, y + 6, 12, P.wallDark)
    b.rect(x + 3, y + 9, 2, 2, P.ledGreen)
  }
  if (tileAt(g, col, row + 1) !== 'h') { b.hline(x, y + 15, TILE, P.black); b.hline(x - 0, y + 14, TILE, P.wallDark) }
}

/** A door into a server: a frame of light around the dark. */
function serverDoor(b: Buf, x: number, y: number, locked: boolean) {
  b.rect(x, y, TILE, TILE, P.wallPanel)
  b.rect(x + 2, y + 1, 12, 15, locked ? C('#3a1a4a') : P.black)
  b.vline(x + 2, y + 1, 15, locked ? C('#c060ff') : P.screenLight)
  b.vline(x + 13, y + 1, 15, locked ? C('#c060ff') : P.screenLight)
  b.hline(x + 2, y + 1, 12, locked ? C('#c060ff') : P.screenLight)
  if (locked) for (const cx of [5, 8, 11]) { b.disc(x + cx - 1, y + 8, 1.5, C('#7a3a9a')) }
}

/** A way down on the Grid: a dark socket with steps of light. */
function portal(b: Buf, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.wallPanel)
  b.rect(x + 2, y + 2, 12, 14, P.black)
  for (let j = 0; j < 4; j++) b.hline(x + 3, y + 4 + j * 3, 10, C(shade('#40c8ff', -0.2 - j * 0.18)))
  b.hline(x + 2, y + 2, 12, P.screenLight)
}

function junk(b: Buf, x: number, y: number) {
  // A crumpled file: a page with a folded corner and lines of text.
  b.oval(x + 8, y + 14, 6, 2, P.shadowHard)
  b.rect(x + 3, y + 2, 10, 12, P.junkDark)
  b.rect(x + 3, y + 2, 9, 11, P.junk)
  b.rect(x + 10, y + 2, 2, 2, P.junkDark)
  for (let k = 0; k < 4; k++) b.hline(x + 5, y + 5 + k * 2, 5 - (k % 2) * 2, P.junkLine)
  b.px(x + 4, y + 12, P.red)
}

function dataBlock(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 7, 2, P.shadowHard)
  b.rect(x + 2, y + 3, 12, 11, P.metalDark)
  b.rect(x + 2, y + 3, 12, 4, P.metal)
  b.hline(x + 2, y + 3, 12, P.metalLight)
  b.rect(x + 5, y + 9, 6, 2, P.ledBlue)
}

function corrupt(b: Buf, col: number, row: number, x: number, y: number) {
  // A chip gone bad: black, its legs bent, red cracks glowing.
  b.rect(x + 1, y + 1, 14, 14, C('#0a0a0e'))
  for (let k = 2; k < 14; k += 3) { b.px(x + k, y, P.metalDark); b.px(x + k, y + 15, P.metalDark); b.px(x, y + k, P.metalDark); b.px(x + 15, y + k, P.metalDark) }
  for (let s = 0; s < 10; s++) b.px(x + 3 + s, y + 4 + Math.round(Math.sin(s * 1.7 + col) * 2 + s * 0.6), s % 2 ? P.redLight : P.red)
  b.px(x + 4 + (row % 5), y + 11, P.redLight)
}

function port(b: Buf, x: number, y: number) {
  // A socket on a short post: the pointer locks onto it.
  b.oval(x + 8, y + 14, 5, 2, P.shadowHard)
  b.rect(x + 5, y + 6, 6, 8, P.metalDark)
  b.rect(x + 3, y + 2, 10, 6, P.metal)
  b.rect(x + 5, y + 4, 6, 2, P.black)
  b.hline(x + 3, y + 2, 10, P.metalLight)
  b.px(x + 7, y + 4, P.ledGreen); b.px(x + 8, y + 4, P.ledGreen)
}

function terminal(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 6, 2, P.shadowHard)
  b.rect(x + 7, y + 9, 2, 5, P.metalDark)
  b.rect(x + 2, y + 1, 12, 9, P.metalDark)
  b.rect(x + 3, y + 2, 10, 7, P.screen)
  b.hline(x + 4, y + 3, 6, P.screenLight); b.hline(x + 4, y + 5, 4, P.screenLight); b.hline(x + 4, y + 7, 7, P.screenLight)
}

function stall(b: Buf, col: number, x: number, y: number) {
  const neon = [C('#ff50c8'), C('#50f0ff'), C('#ffd040'), C('#60ff80')][col % 4]!
  b.rect(x, y + 6, TILE, 10, P.wallPanel)
  b.rect(x, y + 2, TILE, 5, neon)
  for (let i = 0; i < TILE; i += 4) b.rect(x + i, y + 2, 2, 5, C(shade('#202020', 0)))
  b.hline(x, y + 7, TILE, P.black)
  b.rect(x + 3, y + 9, 10, 4, P.screen)
  b.hline(x + 4, y + 10, 5, P.screenLight)
}

function bridge(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  stream(b, g, col, row, x, y)
  const across = tileAt(g, col - 1, row) === '=' || tileAt(g, col + 1, row) === '=' || !isStream(tileAt(g, col, row - 1))
  if (across) {
    b.rect(x, y + 3, TILE, 10, C('#1a3a5a'))
    b.hline(x, y + 3, TILE, P.edge); b.hline(x, y + 12, TILE, P.edge)
    for (let i = 1; i < TILE; i += 4) b.vline(x + i, y + 5, 6, C('#2a5a8a'))
  } else {
    b.rect(x + 3, y, 10, TILE, C('#1a3a5a'))
    b.vline(x + 3, y, TILE, P.edge); b.vline(x + 12, y, TILE, P.edge)
    for (let j = 1; j < TILE; j += 4) b.hline(x + 5, y + j, 6, C('#2a5a8a'))
  }
}

/** A server tower, drawn in the tall pass: a rack a tile wide that rises into the tile above. */
function tower(b: Buf, col: number, row: number, x: number, y: number) {
  const top = y - 10
  b.oval(x + 8, y + 15, 8, 2, P.shadowHard)
  b.rect(x + 1, top, 14, y + 16 - top, P.rackDark)
  b.rect(x + 2, top + 1, 12, y + 14 - top, P.rack)
  b.hline(x + 2, top + 1, 12, P.rackEdge)
  b.vline(x + 2, top + 1, y + 14 - top, P.rackLight)
  for (let j = top + 4; j < y + 13; j += 4) {
    b.hline(x + 3, j, 10, P.rackDark)
    const k = Math.floor(noise(col, j, row) * 4)
    b.px(x + 4, j + 2, [P.ledGreen, P.ledGreen, P.ledAmber, P.ledBlue][k]!)
    if (noise(col, j, row + 1) < 0.5) b.px(x + 6, j + 2, P.ledGreen)
    b.hline(x + 8, j + 2, 4, P.rackLight)
  }
}

function groundOver(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const char = tileAt(g, col, row)
  switch (char) {
    case ',': return glyphs(b, col, row, x, y)
    case 'p': return trace(b, g, col, row, x, y)
    case 'w': case 's': return stream(b, g, col, row, x, y)
    case '~': return voidTile(b, g, col, row, x, y)
    case '_': return plate(b, col, row, x, y)
    case '=': return bridge(b, g, col, row, x, y)
    case '#': return barrier(b, g, col, row, x, y)
    case 'm': return roof(b, g, col, row, x, y)
    case 'h': return serverWall(b, g, col, row, x, y)
    case 'n': return serverDoor(b, x, y, false)
    case 'L': return serverDoor(b, x, y, true)
    case 'E': return portal(b, x, y)
    case 'v': board(b, col, row, x, y); return pit(b, g, THEMES.over!, col, row, x, y)
  }
  board(b, col, row, x, y)
  if (char === 'T') return
  if (char === ';') return fibers(b, col, row, x, y)
  object(b, g, char, col, row, x, y)
}

/** Tall static: glowing filaments the blade cuts, hiding what lies under them. */
function fibers(b: Buf, col: number, row: number, x: number, y: number) {
  for (let k = 0; k < 7; k++) {
    const tx = x + 1 + ((k * 5 + Math.floor(n(col, row, k) * 3)) % 14)
    const ty = y + 5 + Math.floor(n(col, row, k + 3) * 9)
    for (let h = 0; h < 6; h++) b.px(tx + (h > 3 ? (k % 2 ? 1 : -1) : 0), ty - h, h === 5 ? P.bit : h > 2 ? P.glyphLight : P.glyph)
  }
}

// ── Things that stand anywhere ──────────────────────────────────────────────

function object(b: Buf, g: Game, char: string, col: number, row: number, x: number, y: number) {
  const th = THEMES[g.save.area] ?? THEMES.over!
  switch (char) {
    case 'b': return junk(b, x, y)
    case 'r': return dataBlock(b, x, y)
    case 'R': return corrupt(b, col, row, x, y)
    case 'o': return port(b, x, y)
    case 'S': return terminal(b, x, y)
    case 'z': return stall(b, col, x, y)
    case '^': return wires(b, x, y)
    case 'k': return capsule(b, x, y)
    case 'Z': return monitor(b, x, y)
    case 'F': return pillar(b, x, y)
    case 'B': case 'l': return beacon(b, x, y)
    case 'C': case 'O': return cache(b, x, y, char === 'O', th)
    case 'X': return switchPlate(b, x, y, th)
    case 'P': case 'I': return pegHole(b, x, y)
    case 'J': return
  }
}

function wires(b: Buf, x: number, y: number) {
  b.rect(x + 1, y + 1, 14, 14, C('#1a1414'))
  for (let k = 0; k < 3; k++) {
    const wy = y + 3 + k * 5
    for (let i = 1; i < 15; i++) b.px(x + i, wy + Math.round(Math.sin(i * 0.9 + k) * 1.2), k === 1 ? P.wire : C('#a87020'))
    b.px(x + 4 + k * 4, wy - 1, P.spark)
  }
}

function capsule(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 6, 2, P.shadowHard)
  b.rect(x + 3, y + 4, 10, 10, P.metalDark)
  b.rect(x + 4, y + 4, 8, 9, P.metal)
  b.oval(x + 8, y + 4, 5, 2, P.metalLight)
  b.rect(x + 4, y + 8, 8, 2, P.ledBlue)
}

function monitor(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 15, 6, 2, P.shadowHard)
  b.rect(x + 6, y + 10, 4, 5, P.metalDark)
  b.rect(x + 1, y, 14, 11, P.metalDark)
  b.rect(x + 2, y + 1, 12, 9, C('#0a2030'))
  b.rect(x + 4, y + 3, 3, 3, P.screenLight); b.rect(x + 9, y + 3, 3, 3, P.screenLight)
  b.hline(x + 5, y + 7, 6, P.screenLight)
}

function pillar(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 5, 2, P.shadowHard)
  b.rect(x + 5, y + 5, 6, 10, P.metalDark)
  b.rect(x + 6, y + 5, 4, 9, P.metal)
  b.rect(x + 4, y + 3, 8, 3, P.metalLight)
}

function beacon(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 5, 2, P.shadowHard)
  b.rect(x + 6, y + 8, 4, 6, P.metalDark)
  b.rect(x + 4, y + 13, 8, 2, P.metalDark)
  b.disc(x + 8, y + 6, 4, P.metalDark)
  b.disc(x + 8, y + 6, 3, C('#1a2a3a'))
}

function cache(b: Buf, x: number, y: number, open: boolean, th: Theme) {
  b.oval(x + 8, y + 14, 7, 2, P.shadowHard)
  b.rect(x + 1, y + 4, 14, 11, P.black)
  b.rect(x + 2, y + 8, 12, 6, P.metalDark)
  b.hline(x + 2, y + 9, 12, P.metal)
  b.rect(x + 2, y + 5, 12, 3, open ? C('#05080c') : P.metal)
  if (open) { b.rect(x + 2, y + 1, 12, 4, P.metalDark); b.hline(x + 2, y + 1, 12, P.metalLight) }
  b.vline(x + 4, y + 4, 11, C(th.accent))
  b.vline(x + 11, y + 4, 11, C(th.accent))
  if (!open) { b.rect(x + 7, y + 7, 2, 3, C(th.accent)); b.px(x + 7, y + 9, P.white) }
}

function switchPlate(b: Buf, x: number, y: number, th: Theme) {
  b.rect(x + 2, y + 2, 12, 12, C(shade(th.floor, -0.4)))
  b.rect(x + 3, y + 3, 10, 10, C(shade(th.accent, -0.4)))
  b.rect(x + 5, y + 5, 6, 6, C(th.accent))
  b.hline(x + 5, y + 5, 6, P.white)
}

function pegHole(b: Buf, x: number, y: number) {
  b.rect(x + 2, y + 3, 12, 10, P.black)
  b.rect(x + 3, y + 4, 10, 8, C('#141820'))
}

function pit(b: Buf, g: Game, th: Theme, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.pit)
  // The grid falling away into nothing.
  for (let k = 2; k < TILE; k += 5) b.px(x + k, y + ((k * 3 + col) % 16), C('#0a1830'))
  const edge = (dc: number, dr: number) => tileAt(g, col + dc, row + dr) !== 'v'
  if (edge(0, -1)) {
    b.rect(x, y, TILE, 5, C(shade(th.floor, -0.45)))
    b.hline(x, y, TILE, C(th.accent))
    b.hline(x, y + 5, TILE, C(shade(th.floor, -0.75)))
  }
  if (edge(-1, 0)) b.vline(x, y, TILE, C(shade(th.accent, -0.4)))
  if (edge(1, 0)) b.vline(x + TILE - 1, y, TILE, C(shade(th.accent, -0.4)))
  if (edge(0, 1)) b.hline(x, y + TILE - 1, TILE, C(shade(th.accent, -0.2)))
}

// ── Inside: the sectors, caves, rooms ───────────────────────────────────────

const wallish = (c: string) => c === '#' || c === 'c'
const doorish = (c: string) => 'DLKHGE'.includes(c)

function floorAt(b: Buf, th: Theme, col: number, row: number, x: number, y: number) {
  // Panels, a tile each, with a lit seam on two sides and a faint pattern.
  const floor = C(th.floor)
  const grout = C(th.grout)
  const light = C(shade(th.floor, 0.14))
  b.rect(x, y, TILE, TILE, floor)
  const lower = C(shade(th.floor, -0.12))
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
    const wx = col * TILE + i
    const wy = row * TILE + j
    const f = field2(wx, wy, 64, 9)
    if (f < 0.45 && dither(wx, wy, (0.45 - f) * 3)) b.px(x + i, y + j, lower)
    else if (noise(wx, wy, 6) < 0.03) b.px(x + i, y + j, lower)
  }
  b.hline(x, y, TILE, light)
  b.vline(x, y, TILE, light)
  b.hline(x, y + 15, TILE, grout)
  b.vline(x + 15, y, TILE, grout)
  if ((col + row) % 2 === 0) { b.hline(x + 4, y + 8, 8, grout); b.px(x + 8, y + 4, C(shade(th.accent, -0.5))) }
}

function wallAt(b: Buf, g: Game, th: Theme, col: number, row: number, x: number, y: number, cracked: boolean) {
  const open = (c: string) => !wallish(c) && !doorish(c)
  const near = (dc: number, dr: number) => open(tileAt(g, col + dc, row + dr))
  const below = near(0, 1)
  const anyNear = below || near(0, -1) || near(-1, 0) || near(1, 0) || near(-1, -1) || near(1, -1) || near(-1, 1) || near(1, 1)
  const face = C(th.wall)
  const dark = C(shade(th.wall, -0.4))
  const light = C(th.light)
  if (below) {
    // A face of panels with a lit line of circuitry through it.
    b.rect(x, y, TILE, TILE, face)
    b.hline(x, y, TILE, light)
    b.hline(x, y + 1, TILE, C(shade(th.wall, 0.2)))
    for (let i = 0; i < TILE; i += 8) b.vline(x + i, y + 2, 13, dark)
    b.hline(x, y + 9, TILE, C(shade(th.accent, -0.3)))
    if ((col % 3) === 0) b.rect(x + 3, y + 8, 3, 3, C(th.accent))
    for (let j = 10; j < TILE - 1; j++) for (let i = 0; i < TILE; i++) if (dither(i, j, (j - 9) / 7)) b.shade(x + i, y + j, 0.35)
    b.hline(x, y + TILE - 1, TILE, C(shade(th.wall, -0.6)))
  } else if (anyNear) {
    b.rect(x, y, TILE, TILE, C(th.top))
    for (let k = 2; k < TILE; k += 4) b.px(x + k, y + k, C(shade(th.top, 0.15)))
    if (near(0, -1)) { b.hline(x, y, TILE, dark); b.hline(x, y + 1, TILE, light) }
    if (near(-1, 0)) b.vline(x, y, TILE, light)
    if (near(1, 0)) b.vline(x + TILE - 1, y, TILE, light)
    b.hline(x, y + TILE - 1, TILE, C(shade(th.top, 0.25)))
  } else {
    b.rect(x, y, TILE, TILE, C(th.void))
    if (tileAt(g, col, row + 1) === '#' && open(tileAt(g, col, row + 2))) b.hline(x, y + TILE - 1, TILE, C(th.top))
  }
  if (cracked) {
    for (let s = 0; s < 12; s++) {
      b.px(x + 2 + s, y + 3 + Math.round(Math.sin(s * 1.3) * 2 + s * 0.5), P.black)
      if (s % 3 === 0) b.px(x + 2 + s, y + 9 - Math.round(s * 0.3), C(th.accent))
    }
  }
}

function doorVertical(g: Game, col: number, row: number) {
  for (const dr of [-1, -2, 1, 2]) {
    const c = tileAt(g, col, row + dr)
    if (!wallish(c) && !doorish(c)) return true
  }
  return false
}

function door(b: Buf, g: Game, th: Theme, char: string, col: number, row: number, x: number, y: number) {
  floorAt(b, th, col, row, x, y)
  const vertical = doorVertical(g, col, row)
  const face = C(th.wall)
  const dark = C(shade(th.wall, -0.4))
  const accent = C(th.accent)
  const same = (dc: number, dr: number) => tileAt(g, col + dc, row + dr) === char || doorish(tileAt(g, col + dc, row + dr))
  if (vertical) {
    if (!same(-1, 0)) { b.rect(x, y, 3, TILE, face); b.vline(x + 2, y, TILE, accent); b.vline(x, y, TILE, dark) }
    if (!same(1, 0)) { b.rect(x + 13, y, 3, TILE, face); b.vline(x + 13, y, TILE, accent); b.vline(x + 15, y, TILE, dark) }
  } else {
    if (!same(0, -1)) { b.rect(x, y, TILE, 3, face); b.hline(x, y + 2, TILE, accent); b.hline(x, y, TILE, dark) }
    if (!same(0, 1)) { b.rect(x, y + 13, TILE, 3, face); b.hline(x, y + 13, TILE, accent) }
  }
  if (char === 'L' || char === 'K') {
    // A locked door: a field of light, a lock in the middle.
    const field = char === 'K' ? C('#8a2ad0') : C('#2a6a8a')
    const lit = char === 'K' ? C('#e090ff') : C('#80e0ff')
    b.rect(x + (vertical ? 2 : 0), y + (vertical ? 0 : 2), vertical ? 12 : TILE, vertical ? TILE : 12, field)
    for (let k = 0; k < 4; k++) {
      if (vertical) b.vline(x + 3 + k * 3, y, TILE, lit)
      else b.hline(x, y + 3 + k * 3, TILE, lit)
    }
    b.rect(x + 5, y + 5, 6, 6, char === 'K' ? P.gold : P.metal)
    b.rect(x + 7, y + 6, 2, 3, P.black)
    b.px(x + 7, y + 9, P.black)
  } else if (char === 'G') {
    for (let k = 1; k < TILE; k += 3) {
      if (vertical) { b.vline(x + k, y, TILE, P.metalDark); b.vline(x + k + 1, y, TILE, accent) }
      else { b.hline(x, y + k, TILE, P.metalDark); b.hline(x, y + k + 1, TILE, accent) }
    }
  } else if (char === 'E') {
    for (let j = 0; j < 4; j++) {
      b.rect(x + 2, y + j * 4, 12, 4, C(shade(th.floor, -0.15 - j * 0.15)))
      b.hline(x + 2, y + j * 4, 12, C(shade(th.accent, -0.3 - j * 0.15)))
    }
  }
}

function groundInside(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const th = THEMES[g.save.area] ?? THEMES.cache!
  const char = tileAt(g, col, row)
  if (char === '#') return wallAt(b, g, th, col, row, x, y, false)
  if (char === 'c') return wallAt(b, g, th, col, row, x, y, true)
  if (doorish(char)) return door(b, g, th, char, col, row, x, y)
  if (char === 'w' || char === 's') return stream(b, g, col, row, x, y)
  floorAt(b, th, col, row, x, y)
  if (char !== 'v') {
    if (wallish(tileAt(g, col, row - 1)) || doorish(tileAt(g, col, row - 1))) for (let j = 0; j < 7; j++) for (let i = 0; i < TILE; i++) b.shade(x + i, y + j, 0.62 - j * 0.085)
    if (wallish(tileAt(g, col - 1, row))) for (let i = 0; i < 4; i++) for (let j = 0; j < TILE; j++) b.shade(x + i, y + j, 0.45 - i * 0.1)
  }
  switch (char) {
    case 'v': return pit(b, g, th, col, row, x, y)
    case 'q': return screenWall(b, x, y)
    case 'N': return rackInside(b, col, row, x, y)
    case 'j': return desk(b, g, col, row, x, y)
    case 'd': return pod(b, g, col, row, x, y)
    case '&': return crate(b, x, y)
    case ',': return rug(b, x, y, th)
    case '.': case 'Q': case 'Y': return
    default: object(b, g, char, col, row, x, y)
  }
}

function screenWall(b: Buf, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.metalDark)
  b.rect(x + 1, y + 2, 14, 10, C('#082030'))
  b.hline(x + 3, y + 4, 8, P.screenLight); b.hline(x + 3, y + 6, 5, P.screen); b.hline(x + 3, y + 8, 9, P.screenLight)
  b.rect(x + 6, y + 12, 4, 3, P.metal)
}

function rackInside(b: Buf, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.rackDark)
  b.rect(x + 1, y, 14, 15, P.rack)
  for (let j = 2; j < TILE; j += 4) {
    b.hline(x + 2, j + y, 12, P.rackDark)
    b.px(x + 3, y + j + 2, noise(col, row, j) < 0.5 ? P.ledGreen : P.ledAmber)
    b.hline(x + 6, y + j + 2, 6, P.rackLight)
  }
}

function desk(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const left = tileAt(g, col - 1, row) === 'j'
  const right = tileAt(g, col + 1, row) === 'j'
  b.rect(x + (left ? 0 : 1), y + 4, TILE - (left ? 0 : 1) - (right ? 0 : 1), 10, P.metalDark)
  b.rect(x + (left ? 0 : 1), y + 4, TILE - (left ? 0 : 1) - (right ? 0 : 1), 3, P.metal)
  if ((col % 2) === 0) { b.rect(x + 4, y, 8, 6, P.black); b.rect(x + 5, y + 1, 6, 4, P.screen); b.hline(x + 6, y + 2, 3, P.screenLight) }
}

function pod(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const head = tileAt(g, col, row - 1) !== 'd'
  b.rect(x + 1, y + (head ? 1 : 0), 14, TILE - (head ? 1 : 0), P.metalDark)
  b.rect(x + 2, y + (head ? 2 : 0), 12, TILE - (head ? 3 : 1), C('#1a4a6a'))
  if (head) b.hline(x + 3, y + 3, 10, P.screenLight)
}

function crate(b: Buf, x: number, y: number) {
  b.rect(x + 1, y + 2, 14, 13, P.metalDark)
  b.rect(x + 2, y + 3, 12, 11, C('#3a4656'))
  b.hline(x + 2, y + 3, 12, P.metal)
  b.vline(x + 8, y + 3, 11, P.metalDark)
}

function rug(b: Buf, x: number, y: number, th: Theme) {
  b.rect(x + 2, y + 2, 12, 12, C(shade(th.accent, -0.6)))
  b.rect(x + 4, y + 4, 8, 8, C(shade(th.accent, -0.3)))
  b.rect(x + 7, y + 7, 2, 2, C(th.accent))
}

// ── Choosing ────────────────────────────────────────────────────────────────

export function groundTile(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  if (area(g).open) groundOver(b, g, col, row, x, y)
  else groundInside(b, g, col, row, x, y)
}

export function tallTile(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  if (tileAt(g, col, row) === 'T') tower(b, col, row, x, y)
}

// ── Shadows ─────────────────────────────────────────────────────────────────

const hall = (c: string) => c === 'm' || c === 'h' || c === 'n' || c === 'L'

/** The Grid's light falls from the upper left too: towers and halls throw their shade down and right. */
export function shadowTile(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  if (!area(g).open) return
  const char = tileAt(g, col, row)
  switch (char) {
    case 'T':
      // A long shade from a tall tower, slanting away.
      for (let j = -6; j < 18; j++) for (let i = 0; i < 9; i++) b.shade(x + 15 + i + Math.floor((j + 6) / 4), y + j, i > 6 ? 0.3 : 0.55)
      return
    case 'm': case 'h': case 'n': case 'L':
      if (!hall(tileAt(g, col + 1, row))) {
        const top = !hall(tileAt(g, col, row - 1))
        for (let j = top ? 5 : 0; j < TILE; j++) for (let i = 0; i < 8; i++) b.shade(x + TILE + i, y + j, i > 5 ? 0.3 : 0.55)
        if (!hall(tileAt(g, col, row + 1))) for (let j = 0; j < 4; j++) for (let i = j; i < 8; i++) b.shade(x + TILE + i, y + TILE + j, 0.5 - j * 0.1)
      }
      return
    case '#':
      if (tileAt(g, col + 1, row) !== '#') for (let j = 0; j < TILE; j++) for (let i = 0; i < 5; i++) b.shade(x + TILE + i, y + 3 + j, 0.5)
      if (tileAt(g, col, row + 1) !== '#') for (let i = 0; i < TILE; i++) { b.shade(x + i + 2, y + TILE, 0.45); b.shade(x + i + 3, y + TILE + 1, 0.25) }
      return
    case 'b': case 'r': case 'o': case 'S': case 'Z': case 'F': case 'k': case 'z': case 'R':
      b.shadowOval(x + 11, y + 14, 6, 2.5, 0.45)
      return
  }
}

export const pegsUp = (g: Game, char: string) => (char === 'P' ? redUp(g) : !redUp(g))
export type { Color }
