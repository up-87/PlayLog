import { foeSprite, personSprite, shade } from './art'
import { drawGrain } from './battleDraw'
import { bayer } from './shading'
import { borders, relief } from './relief'
import { canopy, trunk } from './canopy'
import { FOES } from './data'
import { chestShown, followers, gateOpen, isNight, pinwheelSpun, tileAt, TILE, VIEW_H, VIEW_W, type Actor, type Game } from './logic'
import { PLACES, type Building, type GameMap, type Theme } from './world'

/** Wellsong's field drawn: the place around the hero, the people in it, light and weather. */

type Ctx = CanvasRenderingContext2D

const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
const h2 = (x: number, y: number) => hash(x * 73.13 + y * 19.71)

type Palette = {
  grass: string; grassD: string; grassL: string; path: string; pathD: string; sand: string; floor: string; floorD: string; floorL: string
  wall: string; wallTop: string; wallD: string; water: string; waterL: string; waterD: string; tree: string; treeD: string; treeL: string; trunk: string
}

const RAW_PALETTES: Record<Theme, Palette> = {
  village: { grass: '#6cc04a', grassD: '#4e9c38', grassL: '#8edc62', path: '#dcbc7c', pathD: '#b8945a', sand: '#ecd898', floor: '#9a9aa6', floorD: '#7a7a88', floorL: '#b8b8c4', wall: '#8a7a6a', wallTop: '#a8988a', wallD: '#5a4a40', water: '#3a8ad8', waterL: '#7ac8f8', waterD: '#2a5aa8', tree: '#2f8f3a', treeD: '#1e6a2a', treeL: '#5ab84a', trunk: '#6b4226' },
  town: { grass: '#7ac850', grassD: '#5aa43a', grassL: '#9ae070', path: '#d0c8b8', pathD: '#a89c8a', sand: '#f0dca0', floor: '#d0c8b8', floorD: '#a89c8a', floorL: '#e8e0d4', wall: '#9a8a78', wallTop: '#b8a894', wallD: '#6a5a4a', water: '#2a9ac8', waterL: '#7ad8f0', waterD: '#1a6a9a', tree: '#3a9a4a', treeD: '#246a30', treeL: '#6ac85a', trunk: '#6b4226' },
  forest: { grass: '#4f9e3c', grassD: '#3a7a2c', grassL: '#6cbc4e', path: '#b8945a', pathD: '#8a6a3a', sand: '#d8c080', floor: '#7a6a4a', floorD: '#5a4a32', floorL: '#9a8a62', wall: '#5a5a4a', wallTop: '#7a7a64', wallD: '#3a3a2a', water: '#2a7ab8', waterL: '#6ab8e8', waterD: '#1a4a88', tree: '#2a7a34', treeD: '#185424', treeL: '#4aa040', trunk: '#5a3a22' },
  world: { grass: '#78c858', grassD: '#5aa840', grassL: '#98e078', path: '#e0c890', pathD: '#c0a46a', sand: '#ecd898', floor: '#9a9aa6', floorD: '#7a7a88', floorL: '#b8b8c4', wall: '#a08a70', wallTop: '#c8b498', wallD: '#6a5a48', water: '#2a7ad0', waterL: '#6ab8f0', waterD: '#1a4a98', tree: '#2f8f3a', treeD: '#1e6a2a', treeL: '#5ab84a', trunk: '#6b4226' },
  interior: { grass: '#6cc04a', grassD: '#4e9c38', grassL: '#8edc62', path: '#d8b878', pathD: '#b8945a', sand: '#ecd898', floor: '#b88250', floorD: '#946238', floorL: '#d09a64', wall: '#ece0c4', wallTop: '#6a4a32', wallD: '#c8b490', water: '#3a8ad8', waterL: '#7ac8f8', waterD: '#2a5aa8', tree: '#2f8f3a', treeD: '#1e6a2a', treeL: '#5ab84a', trunk: '#6b4226' },
  cellar: { grass: '#5a6a4a', grassD: '#4a5a3a', grassL: '#6a7a5a', path: '#7a7a84', pathD: '#5a5a64', sand: '#8a8070', floor: '#6c6c78', floorD: '#56565f', floorL: '#82828e', wall: '#4a4a58', wallTop: '#62626f', wallD: '#2c2c36', water: '#2a5a8a', waterL: '#5a8ab8', waterD: '#1a3a5a', tree: '#3a5a2a', treeD: '#2a4a1a', treeL: '#5a7a3a', trunk: '#4a3a2a' },
  grotto: { grass: '#3a7a6a', grassD: '#2a5a4a', grassL: '#4a9a8a', path: '#5a8aa0', pathD: '#3a6a80', sand: '#9ab0b0', floor: '#4e7a92', floorD: '#3a627a', floorL: '#6a98b0', wall: '#2a4460', wallTop: '#3e6084', wallD: '#16263a', water: '#1a6ab0', waterL: '#5ac0f0', waterD: '#0a3a70', tree: '#2a6a5a', treeD: '#1a4a3a', treeL: '#3a8a7a', trunk: '#3a3a3a' },
  volcano: { grass: '#5a4a3a', grassD: '#4a3a2a', grassL: '#6a5a4a', path: '#6a4a3a', pathD: '#4a3226', sand: '#7a5a4a', floor: '#5c423a', floorD: '#46302a', floorL: '#74564c', wall: '#3a2622', wallTop: '#5a3c34', wallD: '#1e1210', water: '#ff5a1a', waterL: '#ffd23a', waterD: '#b82a0a', tree: '#3a3a2a', treeD: '#2a2a1a', treeL: '#5a5a3a', trunk: '#2a1a10' },
  snow: { grass: '#e4eaf0', grassD: '#c2ccda', grassL: '#ffffff', path: '#b4b0aa', pathD: '#8a8680', sand: '#e8ecf0', floor: '#b8b8c4', floorD: '#8a8a98', floorL: '#d8d8e4', wall: '#6a6e7e', wallTop: '#eef2f8', wallD: '#3a3e4e', water: '#4a8ac8', waterL: '#aad8f8', waterD: '#2a5a98', tree: '#2e5a4a', treeD: '#1a3a32', treeL: '#dfe9ee', trunk: '#5a4232' },
  tower: { grass: '#7a8a9a', grassD: '#5a6a7a', grassL: '#9aaaba', path: '#9a9aa8', pathD: '#7a7a88', sand: '#c8ccd8', floor: '#8e94a6', floorD: '#6c7284', floorL: '#b0b6c8', wall: '#4a5068', wallTop: '#7a8298', wallD: '#262a3a', water: '#4a8ac8', waterL: '#aad8f8', waterD: '#2a5a98', tree: '#3a5a4a', treeD: '#2a4a3a', treeL: '#5a7a6a', trunk: '#4a3a2a' },
  desert: { grass: '#d8b880', grassD: '#b8945a', grassL: '#ecd09a', path: '#c09868', pathD: '#9a744a', sand: '#e4c890', floor: '#c8a878', floorD: '#a08058', floorL: '#e0c498', wall: '#a87a52', wallTop: '#c8986a', wallD: '#6a4a30', water: '#3a8ab8', waterL: '#7ac8e8', waterD: '#1e5a88', tree: '#5a8a3a', treeD: '#3a6a2a', treeL: '#8ab85a', trunk: '#8a6a40' },
  spire: { grass: '#5a6a6a', grassD: '#4a5a5a', grassL: '#6a7a7a', path: '#b89a5a', pathD: '#8a7040', sand: '#d8c08a', floor: '#b8a070', floorD: '#8a744a', floorL: '#d8c490', wall: '#3a6a7a', wallTop: '#6aa8b8', wallD: '#1a3a48', water: '#2a8ab8', waterL: '#8ae0f8', waterD: '#14507a', tree: '#3a6a5a', treeD: '#2a4a3a', treeL: '#5a8a7a', trunk: '#4a3a2a' },
  crown: { grass: '#5a4a7a', grassD: '#4a3a6a', grassL: '#6a5a8a', path: '#4a3e66', pathD: '#3a2e56', sand: '#d8c08a', floor: '#433a5e', floorD: '#342c4c', floorL: '#5a4e7a', wall: '#2a1e44', wallTop: '#4a3a70', wallD: '#140c24', water: '#3a6ad8', waterL: '#8ab8ff', waterD: '#1a3a98', tree: '#3a3a5a', treeD: '#2a2a4a', treeL: '#5a5a7a', trunk: '#2a1a2a' },
}

/** The palettes a little earthier: less sweet, a touch warmer, as worn paint is. */
function earthy(hex: string) {
  if (!hex.startsWith('#') || hex.length !== 7) return hex
  let r = parseInt(hex.slice(1, 3), 16)
  let g = parseInt(hex.slice(3, 5), 16)
  let b = parseInt(hex.slice(5, 7), 16)
  const lum = r * 0.3 + g * 0.59 + b * 0.11
  r += (lum - r) * 0.2
  g += (lum - g) * 0.2
  b += (lum - b) * 0.2
  r *= 1.03
  b *= 0.95
  return `#${[r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`
}
const PALETTES = Object.fromEntries(Object.entries(RAW_PALETTES).map(([theme, p]) => [theme, Object.fromEntries(Object.entries(p).map(([k, v]) => [k, theme === 'volcano' && k.startsWith('water') ? v : earthy(v)]))])) as Record<Theme, Palette>

/** Smooth noise over the whole map (pixel coordinates), so ground tiles blend into each other. */
function worldNoise(px: number, py: number, size: number, seed: number) {
  const gx = px / size
  const gy = py / size
  const ix = Math.floor(gx)
  const iy = Math.floor(gy)
  const fx = gx - ix
  const fy = gy - iy
  const v = (i: number, j: number) => hash(i * 57.3 + j * 131.7 + seed * 977)
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  return (v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx) * (1 - sy) + (v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx) * sy
}

/** Patches of light and shade over a ground tile, dithered: the ground stops looking like a grid. */
function mottle(c: Ctx, x: number, y: number, tx: number, ty: number, light: string, dark: string, amount = 1) {
  for (let by = 0; by < 16; by += 2) for (let bx = 0; bx < 16; bx += 2) {
    const px = tx * 16 + bx
    const py = ty * 16 + by
    const n = worldNoise(px, py, 28, 1) * 0.6 + worldNoise(px, py, 7, 2) * 0.4
    const v = n + (bayer(px >> 1, py >> 1) - 0.5) * 0.3
    if (v > 1 - 0.3 * amount) {
      c.fillStyle = light
      c.fillRect(x + bx, y + by, 2, 2)
    } else if (v < 0.3 * amount) {
      c.fillStyle = dark
      c.fillRect(x + bx, y + by, 2, 2)
    }
  }
}

const OUT = '#1c1424'
const WALLS = new Set(['W', '#', 'H'])

// ── Ground ─────────────────────────────────────────────────────────────────

function grass(c: Ctx, p: Palette, x: number, y: number, tx: number, ty: number) {
  box(c, p.grass, x, y, 16, 16)
  mottle(c, x, y, tx, ty, shade(p.grass, 0.08), shade(p.grass, -0.12))
  const n = h2(tx, ty)
  c.fillStyle = p.grassD
  for (let i = 0; i < 4; i++) {
    const gx = x + Math.floor(hash(n * 10 + i) * 14) + 1
    const gy = y + Math.floor(hash(n * 20 + i) * 13) + 2
    c.fillRect(gx, gy, 1, 2)
    c.fillRect(gx + 1, gy - 1, 1, 2)
  }
  if (n > 0.7) box(c, p.grassL, x + Math.floor(n * 10), y + 5, 3, 1)
  if (n > 0.93) box(c, '#9a9aa6', x + 4, y + 11, 2, 1)
}

function flowers(c: Ctx, p: Palette, x: number, y: number, tx: number, ty: number) {
  grass(c, p, x, y, tx, ty)
  const n = h2(tx, ty)
  const colors = ['#ffffff', '#ffd23f', '#ff8fb8', '#b8a0ff']
  for (let i = 0; i < 3; i++) {
    const fx = x + 2 + Math.floor(hash(n * 7 + i) * 11)
    const fy = y + 2 + Math.floor(hash(n * 9 + i) * 11)
    box(c, colors[Math.floor(hash(n + i) * 4)]!, fx, fy, 2, 2)
    box(c, '#e8a020', fx, fy, 1, 1)
  }
}

function path(c: Ctx, p: Palette, g: Game, x: number, y: number, tx: number, ty: number, theme: Theme) {
  if (theme === 'town') {
    // Cobbles.
    box(c, p.pathD, x, y, 16, 16)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) {
      const ox = (r % 2) * 3
      box(c, h2(tx * 4 + k, ty * 4 + r) > 0.5 ? p.path : shade(p.path, -0.06), x + ox + k * 6 - 2, y + r * 4, 5, 3)
    }
    return
  }
  void g
  box(c, p.path, x, y, 16, 16)
  mottle(c, x, y, tx, ty, shade(p.path, 0.07), shade(p.path, -0.12))
  const n = h2(tx, ty)
  c.fillStyle = p.pathD
  c.fillRect(x + Math.floor(n * 12), y + 4, 2, 1)
  c.fillRect(x + 10 - Math.floor(n * 6), y + 11, 1, 1)
}

function sand(c: Ctx, p: Palette, x: number, y: number, tx: number, ty: number) {
  box(c, p.sand, x, y, 16, 16)
  mottle(c, x, y, tx, ty, shade(p.sand, 0.07), shade(p.sand, -0.1))
  c.fillStyle = shade(p.sand, -0.12)
  const n = h2(tx, ty)
  c.fillRect(x + 2 + Math.floor(n * 10), y + 3, 1, 1)
  c.fillRect(x + 12 - Math.floor(n * 9), y + 9, 1, 1)
  c.fillRect(x + 6, y + 13 - Math.floor(n * 4), 2, 1)
}

function floor(c: Ctx, p: Palette, x: number, y: number, tx: number, ty: number, theme: Theme, worn = false) {
  if (theme === 'interior') {
    box(c, p.floor, x, y, 16, 16)
    c.fillStyle = p.floorD
    c.fillRect(x, y + 3, 16, 1)
    c.fillRect(x, y + 7, 16, 1)
    c.fillRect(x, y + 11, 16, 1)
    c.fillRect(x, y + 15, 16, 1)
    const off = (tx * 5 + ty * 3) % 12
    c.fillRect(x + off, y, 1, 3)
    c.fillRect(x + ((off + 6) % 16), y + 4, 1, 3)
    c.fillRect(x + ((off + 3) % 16), y + 8, 1, 3)
    c.fillRect(x + ((off + 9) % 16), y + 12, 1, 3)
    c.fillStyle = p.floorL
    c.fillRect(x + 2, y + 1, 3, 1)
    return
  }
  box(c, worn ? shade(p.floor, 0.06) : p.floor, x, y, 16, 16)
  mottle(c, x, y, tx, ty, shade(p.floor, 0.06), shade(p.floor, -0.14), 0.8)
  // Flagstones.
  c.fillStyle = p.floorD
  const shift = ty % 2 ? 8 : 0
  c.fillRect(x, y + 7, 16, 1)
  c.fillRect(x + ((shift + 3) % 16), y, 1, 7)
  c.fillRect(x + ((shift + 11) % 16), y + 8, 1, 8)
  c.fillStyle = p.floorL
  c.fillRect(x + ((shift + 4) % 16), y + 1, 3, 1)
  c.fillRect(x + ((shift + 12) % 16), y + 9, 2, 1)
  const n = h2(tx, ty)
  if (n > 0.85) box(c, p.floorD, x + 5, y + 11, 2, 1)
  if (theme === 'crown') {
    if ((tx + ty) % 2 === 0) box(c, shade(p.floor, 0.05), x + 1, y + 1, 6, 5)
    if (worn) box(c, '#b8963a', x, y, 16, 1), box(c, '#b8963a', x, y + 15, 16, 1)
  } else if (worn) {
    box(c, '#00000014', x + 2, y + 2, 12, 12)
  }
}

function water(c: Ctx, p: Palette, g: Game, x: number, y: number, tx: number, ty: number, t: number, shallow: boolean, lava: boolean) {
  const base = lava ? p.water : shallow ? shade(p.water, 0.25) : p.water
  box(c, base, x, y, 16, 16)
  const phase = t * (lava ? 1.2 : 2) + tx * 0.7 + ty * 1.3
  c.fillStyle = lava ? p.waterL : p.waterL
  for (let i = 0; i < 2; i++) {
    const wx = x + ((Math.floor(phase * 2 + i * 7 + tx * 3) % 14) + 14) % 14
    const wy = y + 4 + i * 7 + Math.round(Math.sin(phase + i) * 1)
    c.fillRect(wx, wy, 3, 1)
    if (lava) c.fillRect(wx + 1, wy - 1, 1, 1)
  }
  if (lava) {
    // A crust that drifts on the melt, glowing at its cracks; hot spots flare.
    for (let by = 0; by < 16; by += 2) for (let bx = 0; bx < 16; bx += 2) {
      const px = tx * 16 + bx
      const py = ty * 16 + by
      const v = worldNoise(px + t * 3, py * 1.3, 9, 3) * 0.7 + worldNoise(px - t * 5, py + t * 2, 4, 4) * 0.3
      const color = v < 0.36 ? '#4a1608' : v < 0.43 ? '#9a2c0c' : v > 0.74 ? '#ffd23a' : v > 0.66 ? '#ff9a2a' : undefined
      if (color) {
        c.fillStyle = color
        c.fillRect(x + bx, y + by, 2, 2)
      }
    }
    if (Math.sin(phase * 1.7) > 0.95) box(c, '#fff4a0', x + 7, y + 7, 2, 2)
  }
  if (shallow && !lava) {
    c.fillStyle = shade(base, 0.25)
    c.fillRect(x + 3, y + 10, 1, 1)
    c.fillRect(x + 11, y + 4, 1, 1)
  }
  // Shores: a lighter rim where water meets land above, a dark lip below land.
  const land = (dx: number, dy: number) => { const ch = tileAt(g, tx + dx, ty + dy); return !'~q%i='.includes(ch) }
  if (land(0, -1)) { box(c, lava ? '#2a1008' : p.waterD, x, y, 16, 2); box(c, lava ? p.waterL : '#ffffff88', x, y + 2, 16, 1) }
  if (land(-1, 0)) box(c, lava ? '#2a1008' : shade(base, -0.2), x, y, 1, 16), box(c, lava ? p.waterL : '#ffffff55', x + 1, y, 1, 16)
  if (land(1, 0)) box(c, lava ? '#2a1008' : shade(base, -0.2), x + 15, y, 1, 16)
  if (land(0, 1)) box(c, lava ? p.waterL : '#ffffff66', x, y + 15, 16, 1)
  // Deep water fades into shallows: a dither along the edge.
  if (!shallow && !lava) {
    const light = shade(p.water, 0.25)
    c.fillStyle = light
    const shal = (dx: number, dy: number) => 'qi'.includes(tileAt(g, tx + dx, ty + dy))
    for (let i = 0; i < 16; i += 2) {
      if (shal(0, -1)) c.fillRect(x + i, y, 1, 1), c.fillRect(x + i + 1, y + 1, 1, 1), c.fillRect(x + i, y + 2, 1, 1)
      if (shal(0, 1)) c.fillRect(x + i, y + 15, 1, 1), c.fillRect(x + i + 1, y + 14, 1, 1), c.fillRect(x + i, y + 13, 1, 1)
      if (shal(-1, 0)) c.fillRect(x, y + i, 1, 1), c.fillRect(x + 1, y + i + 1, 1, 1), c.fillRect(x + 2, y + i, 1, 1)
      if (shal(1, 0)) c.fillRect(x + 15, y + i, 1, 1), c.fillRect(x + 14, y + i + 1, 1, 1), c.fillRect(x + 13, y + i, 1, 1)
    }
  }
  // Round the corners where land meets land around the water.
  const theme = g.map.theme
  if (lava || theme === 'interior') return
  const corners: [number, number, number, number][] = [[-1, -1, 0, 0], [1, -1, 16, 0], [-1, 1, 0, 16], [1, 1, 16, 16]]
  for (const [dx, dy, cx, cy] of corners) {
    const soft = (ddx: number, ddy: number) => '.,:_'.includes(tileAt(g, tx + ddx, ty + ddy))
    if (!soft(dx, 0) || !soft(0, dy)) continue
    const r = 6
    c.save()
    c.beginPath()
    c.rect(x + (cx ? 16 - r : 0), y + (cy ? 16 - r : 0), r, r)
    c.clip()
    c.beginPath()
    c.rect(x - 1, y - 1, 18, 18)
    c.arc(x + (cx ? 16 - r : r), y + (cy ? 16 - r : r), r, 0, Math.PI * 2, true)
    c.clip('evenodd')
    under(c, p, g, x, y, tx + dx, ty + dy, theme)
    c.restore()
    // The rim follows the curve.
    c.strokeStyle = cy ? '#ffffff66' : p.waterD
    c.lineWidth = 1
    c.beginPath()
    const ox = x + (cx ? 16 - r : r)
    const oy = y + (cy ? 16 - r : r)
    const start = dx < 0 ? (dy < 0 ? Math.PI : Math.PI / 2) : (dy < 0 ? -Math.PI / 2 : 0)
    c.arc(ox + 0.5 * (cx ? -1 : 1), oy + 0.5 * (cy ? -1 : 1), r - 0.5, start, start + Math.PI / 2)
    c.stroke()
  }
}

function ice(c: Ctx, x: number, y: number) {
  box(c, '#bfefff', x, y, 16, 16)
  box(c, '#e8fbff', x + 1, y + 1, 14, 2)
  box(c, '#8ad4f0', x, y + 14, 16, 2)
  c.fillStyle = '#ffffff'
  c.fillRect(x + 3, y + 5, 4, 1)
  c.fillRect(x + 4, y + 6, 1, 1)
  c.fillRect(x + 10, y + 9, 3, 1)
}

// ── Walls and things ───────────────────────────────────────────────────────

/** Packed stones, each lit from the upper right, with dark gaps: the top of rock seen from above. */
function stones(c: Ctx, x: number, y: number, tx: number, ty: number, base: string, size: number, vein?: string) {
  const light = shade(base, 0.16)
  const dark = shade(base, -0.22)
  const gap = shade(base, -0.45)
  for (let by = 0; by < 16; by += 2) for (let bx = 0; bx < 16; bx += 2) {
    const px = tx * 16 + bx + 1
    const py = ty * 16 + by + 1
    // The nearest and second-nearest stone centres, on a jittered grid.
    const cx = Math.floor(px / size)
    const cy = Math.floor(py / size)
    let d1 = 1e9
    let d2 = 1e9
    let ox = 0
    let oy = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = (cx + i + 0.2 + hash((cx + i) * 17.1 + (cy + j) * 3.7) * 0.6) * size
      const gy = (cy + j + 0.2 + hash((cx + i) * 5.3 + (cy + j) * 11.9) * 0.6) * size
      const d = (px - gx) ** 2 + (py - gy) ** 2
      if (d < d1) d2 = d1, d1 = d, ox = px - gx, oy = py - gy
      else if (d < d2) d2 = d
    }
    const edge = Math.sqrt(d2) - Math.sqrt(d1)
    let color = base
    if (edge < 1.6) color = vein && worldNoise(px, py, 30, 12) > 0.72 ? vein : gap
    else if (ox - oy > size * 0.25) color = light
    else if (oy - ox > size * 0.3) color = dark
    if (color !== base) {
      c.fillStyle = color
      c.fillRect(x + bx, y + by, 2, 2)
    }
  }
}

/** A natural rock face: jagged strata, lit at their lips. */
function rockFace(c: Ctx, x: number, y: number, tx: number, base: string, glow?: string) {
  box(c, shade(base, -0.1), x, y, 16, 16)
  for (let i = 0; i < 16; i++) {
    const px = tx * 16 + i
    const lip = Math.round(worldNoise(px, 0, 5, 7) * 3)
    box(c, shade(base, 0.14), x + i, y + lip, 1, 1)
    const band = 5 + Math.round(worldNoise(px, 10, 7, 8) * 3)
    box(c, shade(base, -0.28), x + i, y + band, 1, 1)
    box(c, shade(base, 0.05), x + i, y + band + 1, 1, 1)
    const band2 = 11 + Math.round(worldNoise(px, 20, 6, 9) * 2)
    box(c, shade(base, -0.32), x + i, y + band2, 1, 1)
    if (glow && worldNoise(px, 30, 4, 10) > 0.8) box(c, glow, x + i, y + band2 - 1, 1, 1)
  }
  box(c, '#00000066', x, y + 15, 16, 1)
}

function wall(c: Ctx, p: Palette, g: Game, x: number, y: number, tx: number, ty: number, theme: Theme, char: string) {
  const below = tileAt(g, tx, ty + 1)
  const face = !WALLS.has(below) && below !== 'Z'
  if (theme === 'interior') {
    if (face) {
      box(c, p.wall, x, y, 16, 16)
      box(c, p.wallD, x, y + 9, 16, 7)
      box(c, shade(p.wallD, -0.15), x, y + 9, 16, 1)
      box(c, shade(p.wallD, -0.3), x, y + 15, 16, 1)
      c.fillStyle = shade(p.wall, -0.06)
      if ((tx % 3) === 1) c.fillRect(x + 7, y + 1, 1, 7)
      const free = !'BbpLc'.includes(below) && WALLS.has(tileAt(g, tx - 1, ty)) && WALLS.has(tileAt(g, tx + 1, ty))
      if (free && tx % 4 === 2) {
        // A window, dark blue at night with the storm behind it.
        const night = isNight(g)
        box(c, OUT, x + 3, y + 1, 10, 10)
        box(c, '#e8d8b8', x + 4, y + 2, 8, 8)
        box(c, night ? '#1a2448' : '#8ad0f8', x + 5, y + 3, 6, 6)
        box(c, night ? '#2a3a6a' : '#c8ecff', x + 5, y + 3, 2, 2)
        box(c, '#e8d8b8', x + 7, y + 3, 1, 6)
        box(c, '#e8d8b8', x + 5, y + 5, 6, 1)
        box(c, '#6a4a32', x + 2, y + 10, 12, 2)
      } else if (free && tx % 4 === 0) {
        // A small picture.
        box(c, OUT, x + 4, y + 2, 8, 7)
        box(c, '#b8903a', x + 5, y + 3, 6, 5)
        box(c, '#6ab0d8', x + 6, y + 4, 4, 2)
        box(c, '#5a9a4a', x + 6, y + 6, 4, 1)
      }
    } else box(c, p.wallTop, x, y, 16, 16), box(c, shade(p.wallTop, 0.15), x, y, 16, 1)
    return
  }
  if (theme === 'village' || theme === 'town' || theme === 'forest' || theme === 'world' || theme === 'desert' || theme === 'snow') {
    // A rock cliff.
    box(c, p.wall, x, y, 16, 16)
    c.fillStyle = p.wallTop
    c.fillRect(x + 1, y + 1, 6, 4)
    c.fillRect(x + 9, y + 3, 5, 3)
    c.fillStyle = p.wallD
    c.fillRect(x, y + 6, 16, 1)
    c.fillRect(x + 7, y, 1, 6)
    c.fillRect(x + 3, y + 7, 1, 9)
    c.fillRect(x + 11, y + 7, 1, 9)
    if (face) box(c, p.wallD, x, y + 14, 16, 2)
    return
  }
  const natural = theme === 'grotto' || theme === 'volcano'
  if (face && natural) {
    rockFace(c, x, y, tx, p.wall, theme === 'volcano' ? '#ff6a2a' : '#6ae8ff')
    box(c, p.wallTop, x, y, 16, 2)
    return
  }
  if (theme === 'spire') return glassWall(c, p, g, x, y, tx, ty, face)
  if (face) {
    // The wall's face, brick on brick, and its cap.
    box(c, p.wall, x, y, 16, 16)
    c.fillStyle = p.wallD
    for (let r = 0; r < 4; r++) {
      c.fillRect(x, y + r * 4 + 3, 16, 1)
      const off = r % 2 ? 4 : 0
      c.fillRect(x + off + 2, y + r * 4, 1, 3)
      c.fillRect(x + off + 10, y + r * 4, 1, 3)
    }
    c.fillStyle = shade(p.wall, 0.12)
    for (let r = 0; r < 4; r++) c.fillRect(x + (r % 2 ? 6 : 3), y + r * 4, 4, 1)
    box(c, p.wallTop, x, y, 16, 2)
    box(c, '#00000055', x, y + 15, 16, 1)
    if (theme === 'grotto' && h2(tx, ty) > 0.7) box(c, '#6ae8ff', x + 6, y + 6, 2, 3), box(c, '#c8f8ff', x + 6, y + 6, 1, 1)
    if (theme === 'volcano' && h2(tx, ty) > 0.75) box(c, '#ff6a2a', x + 4, y + 9, 5, 1)
    if (theme === 'crown' && tx % 4 === 0) box(c, '#b8963a', x + 7, y + 3, 2, 10)
  } else {
    box(c, p.wallTop, x, y, 16, 16)
    stones(c, x, y, tx, ty, p.wallTop, natural ? 10 : 9, theme === 'volcano' ? '#a8381a' : theme === 'grotto' ? '#2e7090' : undefined)
    // A dark edge where the top meets floor beside it.
    const open = (dx: number, dy: number) => !WALLS.has(tileAt(g, tx + dx, ty + dy))
    c.fillStyle = p.wallD
    if (open(-1, 0)) c.fillRect(x, y, 1, 16)
    if (open(1, 0)) c.fillRect(x + 15, y, 1, 16)
    if (open(0, -1)) c.fillRect(x, y, 16, 1)
  }
  void char
}

/** The Spire's walls: tall panes of greenish glass in brass frames, light sliding down them. */
function glassWall(c: Ctx, p: Palette, g: Game, x: number, y: number, tx: number, ty: number, face: boolean) {
  const brass = '#a87a34'
  if (face) {
    box(c, '#1e4a56', x, y, 16, 16)
    // Two panes a tile, each with a slanted gleam that drifts with the tile.
    for (const px of [1, 9]) {
      box(c, '#2e6a78', x + px, y + 3, 6, 12)
      box(c, '#3e8494', x + px, y + 3, 6, 2)
      const k = (tx * 5 + px) % 9
      for (let i = 0; i < 10; i++) if (k + i - 3 >= 0 && k + i - 3 < 6) box(c, '#9ae8f4', x + px + k + i - 3 - Math.floor(i / 2), y + 4 + i, 1, 1)
    }
    box(c, brass, x, y + 2, 16, 1)
    box(c, brass, x + 8, y + 2, 1, 14)
    box(c, '#e0b45a', x, y + 2, 16, 1)
    box(c, p.wallTop, x, y, 16, 2)
    box(c, '#00000066', x, y + 15, 16, 1)
    return
  }
  // From above: thick glass blocks two tiles wide, each its own shade, with brass seams between.
  const bx = Math.floor((tx + (ty >> 1) % 2) / 2)
  const by = ty >> 1
  const n = h2(bx * 7, by * 3)
  const left = (tx + (by % 2)) % 2 === 0
  const top = ty % 2 === 0
  box(c, shade('#3a7a88', (n - 0.5) * 0.22), x, y, 16, 16)
  // Light falling through: a soft band across the block.
  c.globalAlpha = 0.18
  for (let i = 0; i < 16; i++) box(c, '#c8f8ff', x + i, y + ((i + (left ? 0 : 16) + (top ? 0 : 16) * 0.5 + n * 20) % 24), 1, 3)
  c.globalAlpha = 1
  if (top) box(c, '#6ab4c4', x, y + 1, 16, 1)
  if (left) box(c, '#6ab4c4', x + 1, y, 1, 16)
  if (!top) box(c, '#1e4a56', x, y + 14, 16, 1)
  if (!left) box(c, '#1e4a56', x + 14, y, 1, 16)
  if (top) box(c, '#6a4a1e', x, y, 16, 1)
  if (left) box(c, '#6a4a1e', x, y, 1, 16)
  if (top && left && n > 0.4) box(c, '#c8963a', x, y, 2, 2)
  if (!top && !left && n > 0.6) for (let i = 0; i < 6; i++) box(c, '#b8f0f8', x + 3 + i, y + 10 - i, 1, 1)
  const open = (dx: number, dy: number) => !WALLS.has(tileAt(g, tx + dx, ty + dy))
  c.fillStyle = '#0e2a32'
  if (open(-1, 0)) c.fillRect(x, y, 1, 16)
  if (open(1, 0)) c.fillRect(x + 15, y, 1, 16)
  if (open(0, -1)) c.fillRect(x, y, 16, 1)
}

/** A wind current over the chasm: the dark below, streaks of air racing along it. */
function windTile(c: Ctx, x: number, y: number, char: string, t: number, seed: number, lip?: Palette) {
  box(c, '#06080e', x, y, 16, 16)
  box(c, '#0e1422', x, y, 16, 3)
  if (lip) {
    box(c, lip.floorD, x, y, 16, 6)
    box(c, shade(lip.floorD, -0.25), x, y + 3, 16, 3)
    box(c, lip.floorL, x, y, 16, 1)
    box(c, '#00000088', x, y + 6, 16, 2)
  }
  const along = char === 'A' || char === 'V'
  const sign = char === 'A' || char === '<' ? -1 : 1
  c.save()
  c.globalCompositeOperation = 'lighter'
  box(c, '#1a3a5a', along ? x + 3 : x, along ? y : y + 3, along ? 10 : 16, along ? 16 : 10)
  for (let i = 0; i < 5; i++) {
    const k = ((t * 1.6 * sign + hash(seed * 7 + i)) % 1 + 1) % 1
    const p = Math.floor(k * 22) - 3
    const q = 3 + Math.floor(hash(seed + i * 3) * 10)
    c.globalAlpha = 0.5
    if (along) box(c, '#c8e8ff', x + q, y + p, 1, 5)
    else box(c, '#c8e8ff', x + p, y + q, 5, 1)
  }
  // Chevrons that show which way it blows.
  c.globalAlpha = 0.35 + Math.sin(t * 6 + seed) * 0.15
  for (let i = 0; i < 3; i++) {
    const o = 8 + sign * (i - 1) * 3 - sign
    if (along) box(c, '#8ad0ff', x + 6 - i, y + o, 1, 1), box(c, '#8ad0ff', x + 9 + i, y + o, 1, 1)
    else box(c, '#8ad0ff', x + o, y + 6 - i, 1, 1), box(c, '#8ad0ff', x + o, y + 9 + i, 1, 1)
  }
  c.restore()
}

/** A date palm: a ringed trunk leaning a little, fronds drooping all round. */
function palm(c: Ctx, x: number, y: number, tx: number, ty: number) {
  const lean = h2(tx, ty) > 0.5 ? 1 : -1
  box(c, '#00000033', x + 1, y + 13, 14, 3)
  for (let i = 0; i < 14; i++) {
    const px = x + 7 + Math.round((i / 14) * lean * 2)
    box(c, OUT, px - 1, y + 15 - i, 4, 1)
    box(c, i % 3 ? '#9a7448' : '#6a4a2a', px, y + 15 - i, 2, 1)
  }
  const cx = x + 8 + lean * 2
  const cy = y - 1
  const fronds: [number, number][] = [[-8, 3], [8, 3], [-6, -3], [6, -3], [0, -5], [-9, 7], [9, 7]]
  for (const [fx, fy] of fronds) {
    c.strokeStyle = OUT
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(cx, cy)
    c.quadraticCurveTo(cx + fx * 0.6, cy + fy - 4, cx + fx, cy + fy)
    c.stroke()
    c.strokeStyle = fy > 2 ? '#3e6a2a' : '#5a8a3a'
    c.lineWidth = 1.5
    c.stroke()
  }
  box(c, '#7a5a2a', cx - 1, cy, 3, 3)
}

/** Dry scrub on the sand. */
function scrub(c: Ctx, p: Palette, x: number, y: number, tx: number, ty: number) {
  grass(c, p, x, y, tx, ty)
  const n = h2(tx, ty)
  for (let i = 0; i < 5; i++) {
    const sx = x + 4 + Math.floor(hash(n * 3 + i) * 8)
    box(c, i % 2 ? '#8a7a3a' : '#6a5a2a', sx, y + 6 + (i % 3), 1, 5 - (i % 3))
  }
  box(c, '#5a4a24', x + 4, y + 11, 9, 1)
}

/** Ilvane's ward: a wall of glassy light across the stair, humming. */
function ward(c: Ctx, x: number, y: number, t: number, tx: number) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 16; i++) {
    const h = 18 + Math.sin(t * 3 + (tx * 16 + i) * 0.4) * 3
    c.globalAlpha = 0.25 + Math.sin(t * 5 + i * 0.7 + tx) * 0.1
    box(c, '#6ae8ff', x + i, y + 16 - h, 1, h)
  }
  c.globalAlpha = 0.8
  box(c, '#c8f8ff', x, y + 14, 16, 1)
  box(c, '#c8f8ff', x + ((Math.floor(t * 20) + tx * 5) % 16), y - 2, 1, 16)
  c.restore()
}

function tree(c: Ctx, p: Palette, x0: number, y: number, tx: number, ty: number) {
  // Each tree a little its own: its shade, its lean, where the light catches it.
  const n = h2(tx, ty)
  const m = h2(ty * 3 + 1, tx * 5 + 2)
  const x = x0 + (m < 0.25 ? -1 : m > 0.75 ? 1 : 0)
  const tone = (n - 0.5) * 0.12
  const leaf = shade(p.tree, tone)
  const leafL = shade(p.treeL, tone)
  const leafD = shade(p.treeD, tone)
  box(c, '#00000033', x0 + 2, y + 13, 13, 3)
  box(c, p.trunk, x0 + 6, y + 9, 4, 6)
  box(c, shade(p.trunk, -0.3), x0 + 9, y + 9, 1, 6)
  const lift = n > 0.5 ? 1 : 0
  c.fillStyle = OUT
  c.fillRect(x, y - 5 - lift, 16, 14)
  c.fillRect(x + 2, y - 7 - lift, 12, 18)
  c.fillStyle = leaf
  c.fillRect(x + 1, y - 4 - lift, 14, 12)
  c.fillRect(x + 3, y - 6 - lift, 10, 16)
  c.fillStyle = leafL
  if (m < 0.5) {
    c.fillRect(x + 3, y - 4 - lift, 6, 3)
    c.fillRect(x + 2, y - 2 - lift, 3, 3)
    c.fillRect(x + 9, y - 1 - lift, 3, 2)
  } else {
    c.fillRect(x + 5, y - 5 - lift, 5, 2)
    c.fillRect(x + 3, y - 3 - lift, 4, 3)
    c.fillRect(x + 8, y + 1 - lift, 2, 2)
  }
  c.fillStyle = leafD
  c.fillRect(x + 2, y + 5 - lift, 12, 3)
  c.fillRect(x + 11, y - 1 - lift, 3, 6)
  c.fillRect(x + 6, y + 2 - lift, 2, 1)
  if (n > 0.85) box(c, '#e84a3a', x + 5, y + 1, 2, 2), box(c, '#e84a3a', x + 10, y + 3, 2, 2)
}

function pine(c: Ctx, p: Palette, x: number, y: number) {
  box(c, '#00000033', x + 3, y + 13, 11, 3)
  box(c, p.trunk, x + 7, y + 11, 3, 4)
  const layers = [[-8, 3], [-3, 5], [2, 7]] as const
  for (const [dy, half] of layers) {
    c.fillStyle = OUT
    for (let i = 0; i <= 6; i++) c.fillRect(x + 8 - Math.round(half * i / 6) - 1, y + dy + i, Math.round(half * i / 6) * 2 + 2, 1)
    c.fillStyle = shade(p.tree, -0.1)
    for (let i = 1; i <= 6; i++) c.fillRect(x + 8 - Math.round(half * i / 6), y + dy + i, Math.round(half * i / 6) * 2, 1)
    c.fillStyle = p.treeL
    for (let i = 2; i <= 5; i++) c.fillRect(x + 8 - Math.round(half * i / 6), y + dy + i, Math.max(1, Math.round(half * i / 12)), 1)
  }
}

function pillar(c: Ctx, x: number, y: number, theme: Theme, onPlate: boolean) {
  // A carved column: capital, fluted shaft, base, and the sign of stone glowing on it.
  const stone = theme === 'crown' ? '#8a7ab0' : theme === 'volcano' ? '#7a6a64' : theme === 'grotto' ? '#7aa0b8' : '#a89a88'
  const light = shade(stone, 0.25)
  const dark = shade(stone, -0.25)
  box(c, '#00000055', x + 1, y + 13, 15, 3)
  box(c, OUT, x + 1, y + 9, 14, 6)
  box(c, stone, x + 2, y + 10, 12, 4)
  box(c, dark, x + 2, y + 13, 12, 1)
  box(c, OUT, x + 3, y - 6, 10, 16)
  box(c, stone, x + 4, y - 5, 8, 15)
  box(c, light, x + 4, y - 5, 2, 15)
  box(c, dark, x + 10, y - 5, 2, 15)
  box(c, shade(stone, -0.1), x + 7, y - 5, 1, 15)
  box(c, OUT, x + 1, y - 10, 14, 6)
  box(c, stone, x + 2, y - 9, 12, 4)
  box(c, light, x + 2, y - 9, 12, 1)
  box(c, dark, x + 2, y - 6, 12, 1)
  const rune = onPlate ? '#ffe86a' : '#e0a040'
  if (onPlate) {
    c.globalAlpha = 0.35
    box(c, rune, x + 4, y - 2, 8, 9)
    c.globalAlpha = 1
  }
  box(c, rune, x + 7, y - 1, 2, 7)
  box(c, rune, x + 5, y + 1, 6, 1)
  box(c, rune, x + 6, y + 5, 4, 1)
}

function plate(c: Ctx, x: number, y: number) {
  // A sunken slab with a ring carved in it, waiting for a weight.
  box(c, '#24222c', x + 1, y + 1, 14, 14)
  box(c, '#6a6676', x + 2, y + 2, 12, 12)
  box(c, '#8a8696', x + 2, y + 2, 12, 1)
  box(c, '#c8a050', x + 5, y + 4, 6, 1)
  box(c, '#c8a050', x + 5, y + 11, 6, 1)
  box(c, '#c8a050', x + 4, y + 5, 1, 6)
  box(c, '#c8a050', x + 11, y + 5, 1, 6)
  box(c, '#e8c870', x + 7, y + 7, 2, 2)
}

function bramble(c: Ctx, p: Palette, x: number, y: number, tx: number, ty: number, theme: Theme) {
  // A tangle of thorny vines, tall enough to bar the way.
  const thorn = theme === 'crown' ? '#5a2a5a' : theme === 'volcano' ? '#4a3a2a' : '#3a6a2a'
  const n = h2(tx, ty)
  box(c, '#00000033', x, y + 12, 16, 4)
  box(c, OUT, x, y - 1, 16, 15)
  box(c, shade(thorn, -0.35), x + 1, y, 14, 13)
  for (let i = 0; i < 9; i++) {
    const bx = x + 1 + Math.floor(hash(n * 5 + i) * 11)
    const by = y + Math.floor(hash(n * 3 + i) * 10)
    box(c, thorn, bx, by, 4, 3)
    box(c, shade(thorn, 0.3), bx, by, 2, 1)
    box(c, '#e8e0c0', bx + (i % 2 ? -1 : 4), by + 1, 1, 1)
  }
  box(c, OUT, x + 2, y - 3, 3, 3)
  box(c, thorn, x + 3, y - 2, 1, 2)
  box(c, OUT, x + 10, y - 4, 3, 4)
  box(c, thorn, x + 11, y - 3, 1, 3)
  box(c, '#d84a6a', x + 5, y + 4, 2, 2)
  box(c, '#d84a6a', x + 11, y + 8, 2, 2)
  void p
}

function leaves(c: Ctx, x: number, y: number, theme: Theme) {
  if (theme === 'world' || theme === 'snow' || theme === 'tower') {
    // A drift of snow, wind-carved, its lee in blue shade.
    box(c, '#10182840', x + 2, y + 12, 14, 4)
    c.fillStyle = OUT
    c.beginPath()
    c.ellipse(x + 8, y + 10, 8, 6, 0, Math.PI, 0)
    c.fill()
    box(c, OUT, x, y + 9, 16, 5)
    for (let i = 1; i < 15; i++) {
      const hh = Math.round(Math.sqrt(Math.max(0, 1 - ((i - 8) / 7.5) ** 2)) * 5) + 3
      box(c, i < 7 ? '#ffffff' : i < 11 ? '#e4ecf4' : '#b8c8dc', x + i, y + 13 - hh, 1, hh)
    }
    box(c, '#9aaec8', x + 1, y + 12, 14, 1)
    return
  }
  const colors = theme === 'forest' ? ['#c87a2a', '#e8a040', '#a85a1a'] : ['#7a7a80', '#a0a0a8', '#5a5a60']
  box(c, '#00000033', x + 1, y + 11, 14, 4)
  box(c, OUT, x + 1, y + 4, 14, 11)
  box(c, colors[0]!, x + 2, y + 5, 12, 9)
  box(c, colors[1]!, x + 3, y + 5, 5, 3)
  box(c, colors[1]!, x + 9, y + 8, 3, 2)
  box(c, colors[2]!, x + 2, y + 11, 12, 3)
  box(c, OUT, x + 4, y + 2, 7, 3)
  box(c, colors[0]!, x + 5, y + 3, 5, 2)
}

function brazier(c: Ctx, x: number, y: number, lit: boolean, t: number) {
  box(c, '#00000044', x + 2, y + 12, 12, 3)
  box(c, OUT, x + 3, y + 4, 10, 10)
  box(c, '#6a5a50', x + 4, y + 5, 8, 8)
  box(c, '#8a7a6a', x + 4, y + 5, 8, 2)
  box(c, '#3a2a24', x + 5, y + 7, 6, 1)
  box(c, '#4a3a30', x + 6, y + 13, 4, 2)
  if (!lit) return
  const f = Math.floor(t * 10) % 3
  box(c, '#ff5a1a', x + 4, y - 2 + f % 2, 8, 7)
  box(c, '#ffb03a', x + 5, y - 4 + f, 6, 7)
  box(c, '#fff4a0', x + 7, y - 1, 2, 4)
}

function pinwheel(c: Ctx, x: number, y: number, spun: boolean, t: number) {
  box(c, '#6a4a2a', x + 7, y + 6, 2, 10)
  box(c, '#00000033', x + 4, y + 13, 8, 2)
  const a = spun ? t * 10 : 0.3
  const cx = x + 8
  const cy = y + 5
  const colors = ['#e84a6a', '#ffd23a', '#4ab8e8', '#7ad84a']
  for (let i = 0; i < 4; i++) {
    const ang = a + (i * Math.PI) / 2
    for (let r = 1; r <= 5; r++) {
      const px = Math.round(cx + Math.cos(ang) * r)
      const py = Math.round(cy + Math.sin(ang) * r)
      box(c, colors[i]!, px, py, 2, 2)
    }
  }
  box(c, '#ffffff', cx, cy, 2, 2)
}

function gate(c: Ctx, p: Palette, x: number, y: number, open: boolean) {
  if (open) {
    box(c, shade(p.floor, -0.15), x, y, 16, 16)
    box(c, '#00000044', x, y, 16, 3)
    return
  }
  box(c, OUT, x, y - 2, 16, 18)
  box(c, '#5a5a6a', x + 1, y - 1, 14, 16)
  for (let i = 0; i < 4; i++) box(c, '#8a8a9a', x + 2 + i * 4, y, 2, 14), box(c, '#b8b8c8', x + 2 + i * 4, y, 1, 14)
  box(c, '#3a3a48', x + 1, y + 5, 14, 2)
  box(c, '#e0a040', x + 7, y + 4, 2, 4)
}

function chest(c: Ctx, x: number, y: number, open: boolean, wisp: boolean) {
  const wood = wisp ? '#4a6ab8' : '#a8642a'
  box(c, '#00000044', x + 2, y + 12, 13, 3)
  box(c, OUT, x + 2, y + 3, 12, 11)
  box(c, wood, x + 3, y + 4, 10, 9)
  box(c, shade(wood, -0.3), x + 3, y + 9, 10, 4)
  box(c, '#f0c040', x + 3, y + 8, 10, 1)
  if (open) {
    box(c, '#1c1424', x + 3, y + 4, 10, 4)
    box(c, shade(wood, 0.2), x + 3, y + 1, 10, 3)
  } else {
    box(c, shade(wood, 0.2), x + 3, y + 4, 10, 2)
    box(c, '#ffe070', x + 7, y + 7, 2, 3)
  }
}

function wellstone(c: Ctx, x: number, y: number, t: number) {
  box(c, '#00000044', x + 1, y + 12, 14, 3)
  box(c, OUT, x + 3, y - 6, 10, 20)
  box(c, '#8a92a8', x + 4, y - 5, 8, 18)
  box(c, '#b8c0d4', x + 4, y - 5, 3, 18)
  const glow = 0.6 + Math.sin(t * 3) * 0.4
  c.globalAlpha = glow
  box(c, '#7ae8ff', x + 7, y - 2, 2, 10)
  box(c, '#ffffff', x + 7, y + 1, 2, 2)
  c.globalAlpha = 1
}

function theWell(c: Ctx, p: Palette, g: Game, x: number, y: number, tx: number, ty: number, t: number, theme: Theme) {
  const colors: Partial<Record<Theme, string>> = { cellar: '#e0a040', grotto: '#4cc8ff', volcano: '#ff6a2a', crown: '#c8a8ff' }
  const glow = colors[theme] ?? '#e0a040'
  box(c, shade(glow, -0.5), x, y, 16, 16)
  const phase = t * 2 + tx + ty
  box(c, shade(glow, -0.2), x + 1, y + 1, 14, 14)
  c.globalAlpha = 0.5 + Math.sin(phase) * 0.3
  box(c, glow, x + 3, y + 3, 10, 10)
  box(c, shade(glow, 0.5), x + 6 + Math.round(Math.sin(phase) * 2), y + 6, 3, 3)
  c.globalAlpha = 1
  const rim = (dx: number, dy: number) => tileAt(g, tx + dx, ty + dy) !== 'E'
  c.fillStyle = '#a8a0a0'
  if (rim(0, -1)) box(c, '#c8c0b8', x, y, 16, 3)
  if (rim(0, 1)) box(c, '#6a6060', x, y + 13, 16, 3)
  if (rim(-1, 0)) box(c, '#b8b0a8', x, y, 3, 16)
  if (rim(1, 0)) box(c, '#8a8280', x + 13, y, 3, 16)
  void p
}

/** One rug over all its tiles: a border where it ends, a pattern inside. */
function rug(c: Ctx, x: number, y: number, at: (dx: number, dy: number) => string) {
  const inRug = (dx: number, dy: number) => at(dx, dy) === 'r' || at(dx, dy) === 'k'
  box(c, '#9a3434', x, y, 16, 16)
  const top = !inRug(0, -1)
  const bottom = !inRug(0, 1)
  const left = !inRug(-1, 0)
  const right = !inRug(1, 0)
  // Fringe and border where the rug ends.
  if (top) box(c, '#f0d8a0', x, y, 16, 1), box(c, '#e8b048', x, y + 2, 16, 1)
  if (bottom) box(c, '#f0d8a0', x, y + 15, 16, 1), box(c, '#e8b048', x, y + 13, 16, 1)
  if (left) box(c, '#e8b048', x + 2, y + (top ? 2 : 0), 1, 16 - (top ? 2 : 0) - (bottom ? 2 : 0))
  if (right) box(c, '#e8b048', x + 13, y + (top ? 2 : 0), 1, 16 - (top ? 2 : 0) - (bottom ? 2 : 0))
  // A diamond on the inner tiles.
  if (!top && !bottom || !left && !right) {
    box(c, '#c85a3a', x + 6, y + 4, 4, 8)
    box(c, '#c85a3a', x + 4, y + 6, 8, 4)
    box(c, '#e8b048', x + 7, y + 7, 2, 2)
  } else {
    box(c, '#b84a3a', x + 7, y + 7, 2, 2)
  }
}

function furniture(c: Ctx, p: Palette, char: string, x: number, y: number, tx: number, ty: number, at: (dx: number, dy: number) => string) {
  switch (char) {
    case 'B':
      box(c, OUT, x, y - 4, 16, 20)
      box(c, '#6a4228', x + 1, y - 3, 14, 18)
      for (let r = 0; r < 3; r++) {
        box(c, '#3a2214', x + 2, y - 2 + r * 6, 12, 4)
        for (let k = 0; k < 5; k++) box(c, ['#c84a3a', '#3a7ac8', '#e8c040', '#4a9a4a', '#8a4ab8'][(k + r + tx) % 5]!, x + 2 + k * 2 + (k > 2 ? 1 : 0), y - 2 + r * 6 + (k % 2), 2, 4 - (k % 2))
      }
      return
    case 'b': {
      // A bed over two tiles: the head with its pillow above, the blanket and foot below.
      const head = at(0, -1) !== 'b'
      const foot = at(0, 1) !== 'b'
      box(c, '#00000033', x + 2, y + 14, 13, 2)
      box(c, OUT, x + 1, head ? y - 3 : y, 14, (head ? 3 : 0) + (foot ? 16 : 16))
      box(c, '#7a4a2a', x + 2, head ? y - 2 : y, 12, (head ? 2 : 0) + (foot ? 15 : 16))
      if (head) {
        box(c, '#5a3420', x + 2, y - 2, 12, 3)
        box(c, OUT, x + 3, y + 1, 10, 6)
        box(c, '#f4f0e8', x + 4, y + 2, 8, 4)
        box(c, '#d8d0c8', x + 4, y + 5, 8, 1)
      }
      const from = head ? y + 7 : y
      const to = foot ? y + 13 : y + 16
      box(c, '#3a62c0', x + 3, from, 10, to - from)
      box(c, '#5a86e0', x + 3, from, 10, 2)
      box(c, '#2a4aa0', x + 12, from, 1, to - from)
      if (foot) box(c, '#5a3420', x + 2, y + 13, 12, 2)
      return
    }
    case 'k': {
      // A counter or table: joined into one top along its row.
      const l = at(-1, 0) === 'k'
      const r = at(1, 0) === 'k'
      box(c, '#00000033', x, y + 14, 16, 2)
      box(c, OUT, l ? x : x + 1, y + 1, 16 - (l ? 0 : 1) - (r ? 0 : 1), 14)
      box(c, '#8a5a30', l ? x : x + 2, y + 2, 16 - (l ? 0 : 2) - (r ? 0 : 2), 12)
      box(c, '#c08a50', l ? x : x + 2, y + 2, 16 - (l ? 0 : 2) - (r ? 0 : 2), 5)
      box(c, '#d8a468', l ? x : x + 2, y + 2, 16 - (l ? 0 : 2) - (r ? 0 : 2), 1)
      box(c, '#5a3a1e', l ? x : x + 2, y + 12, 16 - (l ? 0 : 2) - (r ? 0 : 2), 2)
      return
    }
    case 'c':
      // A barrel: round top, staves and hoops.
      box(c, '#00000044', x + 2, y + 13, 13, 3)
      box(c, OUT, x + 3, y, 10, 16)
      box(c, OUT, x + 2, y + 2, 12, 12)
      box(c, '#9a6432', x + 3, y + 3, 10, 10)
      box(c, '#9a6432', x + 4, y + 1, 8, 14)
      box(c, '#b87c42', x + 5, y + 1, 2, 14)
      box(c, '#7a4a24', x + 10, y + 1, 1, 14)
      box(c, '#4a4a54', x + 3, y + 4, 10, 1)
      box(c, '#4a4a54', x + 3, y + 11, 10, 1)
      box(c, '#c8945a', x + 4, y + 1, 8, 2)
      box(c, '#7a4a24', x + 5, y + 1, 6, 1)
      return
    case 'p':
      box(c, OUT, x + 4, y + 7, 8, 8)
      box(c, '#b8643a', x + 5, y + 8, 6, 6)
      box(c, OUT, x + 2, y - 2, 12, 10)
      box(c, '#3a9a4a', x + 3, y - 1, 10, 8)
      box(c, '#6ac85a', x + 4, y, 4, 3)
      return
    case 'L':
      box(c, '#00000033', x + 4, y + 13, 8, 2)
      box(c, OUT, x + 6, y - 6, 4, 21)
      box(c, '#3a3a48', x + 7, y - 5, 2, 19)
      box(c, OUT, x + 4, y - 10, 8, 6)
      box(c, '#ffe89a', x + 5, y - 9, 6, 4)
      return
    case '*':
      box(c, OUT, x + 4, y - 2, 8, 16)
      box(c, '#6ae8ff', x + 5, y - 1, 6, 14)
      box(c, '#c8f8ff', x + 5, y - 1, 2, 10)
      box(c, '#3aa8d8', x + 9, y + 2, 2, 11)
      return
    case 'R':
      box(c, '#00000044', x + 1, y + 11, 15, 4)
      box(c, OUT, x + 1, y + 2, 14, 13)
      box(c, '#8a8070', x + 2, y + 3, 12, 11)
      box(c, '#a8a090', x + 3, y + 4, 5, 3)
      box(c, '#5a5048', x + 2, y + 11, 12, 3)
      box(c, '#6a6058', x + 8, y + 6, 1, 5)
      return
    case 'F': {
      // A fence: rails along its row, or up and down its column.
      const across = at(-1, 0) === 'F' || at(1, 0) === 'F' || !(at(0, -1) === 'F' || at(0, 1) === 'F')
      if (across) {
        box(c, '#00000033', x, y + 12, 16, 2)
        box(c, OUT, x, y + 3, 16, 3)
        box(c, '#c8a06a', x, y + 4, 16, 1)
        box(c, OUT, x, y + 8, 16, 3)
        box(c, '#c8a06a', x, y + 9, 16, 1)
        box(c, OUT, x + 2, y, 3, 14)
        box(c, '#e0bc84', x + 3, y + 1, 1, 12)
        box(c, OUT, x + 11, y, 3, 14)
        box(c, '#e0bc84', x + 12, y + 1, 1, 12)
      } else {
        box(c, '#00000033', x + 9, y, 3, 16)
        box(c, OUT, x + 5, y - (at(0, -1) === 'F' ? 0 : 2), 3, 16 + (at(0, -1) === 'F' ? 0 : 2))
        box(c, '#c8a06a', x + 6, y - (at(0, -1) === 'F' ? 0 : 1), 1, 16)
        box(c, OUT, x + 9, y - (at(0, -1) === 'F' ? 0 : 2), 3, 16 + (at(0, -1) === 'F' ? 0 : 2))
        box(c, '#c8a06a', x + 10, y - (at(0, -1) === 'F' ? 0 : 1), 1, 16)
        box(c, OUT, x + 4, y + 4, 9, 4)
        box(c, '#e0bc84', x + 5, y + 5, 7, 1)
      }
      return
    }
    case 'v': {
      const pit = (dx: number, dy: number) => at(dx, dy) === 'v'
      if (p === PALETTES.desert) {
        // The dry cistern: one dark shaft with a rim of worn stone, darker towards the middle.
        const inner = (pit(0, -1) ? 1 : 0) + (pit(0, 1) ? 1 : 0) + (pit(-1, 0) ? 1 : 0) + (pit(1, 0) ? 1 : 0)
        box(c, inner === 4 ? '#0e0704' : '#1e120a', x, y, 16, 16)
        if (pit(0, -1)) box(c, '#00000022', x, y, 16, 16)
        if (!pit(0, -1)) box(c, '#3a2614', x, y + 4, 16, 4), box(c, '#a8845a', x, y, 16, 4), box(c, '#c8a474', x, y, 16, 1), box(c, '#5a3e24', x, y + 4, 16, 1)
        if (!pit(0, 1)) box(c, '#8a6a46', x, y + 13, 16, 3), box(c, '#b89468', x, y + 13, 16, 1)
        if (!pit(-1, 0)) box(c, '#9a7a50', x, y, 3, 16), box(c, '#c8a474', x, y, 1, 16), box(c, '#2a1a0e', x + 3, y, 2, 16)
        if (!pit(1, 0)) box(c, '#7a5a3a', x + 13, y, 3, 16)
        if (!pit(0, -1)) for (let i = 1; i < 16; i += 5) box(c, '#6a4a2e', x + i, y, 1, 4)
        return
      }
      box(c, '#05030a', x, y, 16, 16)
      box(c, '#140c24', x, y, 16, 2)
      const deep = (dx: number, dy: number) => { const ch = at(dx, dy); return ch === 'v' || ch === 'A' || ch === 'V' || ch === '<' || ch === '>' }
      if (!deep(0, -1)) {
        // The floor's edge, its face dropping into the dark.
        box(c, p.floorD, x, y, 16, 6)
        box(c, shade(p.floorD, -0.25), x, y + 3, 16, 3)
        box(c, p.floorL, x, y, 16, 1)
        for (let i = 2; i < 16; i += 5) box(c, shade(p.floorD, -0.4), x + i, y + 1, 1, 5)
        box(c, '#00000088', x, y + 6, 16, 2)
      }
      return
    }
  }
  void p
  void ty
}

/** Ground drawn under a thing that stands on it. */
function under(c: Ctx, p: Palette, g: Game, x: number, y: number, tx: number, ty: number, theme: Theme) {
  if (theme === 'interior') return floor(c, p, x, y, tx, ty, theme)
  if (theme === 'village' || theme === 'town' || theme === 'forest' || theme === 'world' || theme === 'desert' || theme === 'snow') {
    const near = [tileAt(g, tx, ty + 1), tileAt(g, tx - 1, ty), tileAt(g, tx + 1, ty)]
    if (near.includes('_') && !near.includes('.')) return sand(c, p, x, y, tx, ty)
    if (near.filter(n => n === ':').length >= 2) return path(c, p, g, x, y, tx, ty, theme)
    return grass(c, p, x, y, tx, ty)
  }
  return floor(c, p, x, y, tx, ty, theme)
}

// ── The world map ──────────────────────────────────────────────────────────

function mountain(c: Ctx, x: number, y: number, tx: number, ty: number, snow: boolean) {
  const n = h2(tx, ty)
  box(c, '#6aa848', x, y, 16, 16)
  c.fillStyle = OUT
  for (let i = 0; i < 12; i++) c.fillRect(x + 8 - Math.ceil(i * 0.75) - 1, y + 2 + i, Math.ceil(i * 0.75) * 2 + 2, 1)
  for (let i = 0; i < 12; i++) {
    const half = Math.ceil(i * 0.75)
    box(c, '#a08a70', x + 8 - half, y + 3 + i, half, 1)
    box(c, '#7a6650', x + 8, y + 3 + i, half, 1)
  }
  if (snow || n > 0.6) {
    box(c, '#ffffff', x + 7, y + 3, 2, 2)
    box(c, '#e8eef8', x + 6, y + 5, 2, 1)
  }
}

function worldForest(c: Ctx, p: Palette, x: number, y: number, tx: number, ty: number) {
  grass(c, p, x, y, tx, ty)
  for (const [dx, dy] of [[1, 2], [8, 0], [4, 7], [10, 8]] as const) {
    box(c, OUT, x + dx, y + dy, 7, 7)
    box(c, p.tree, x + dx + 1, y + dy + 1, 5, 5)
    box(c, p.treeL, x + dx + 1, y + dy + 1, 2, 2)
  }
}

function placeIcon(c: Ctx, kind: string, x: number, y: number, t: number) {
  box(c, '#00000033', x - 2, y + 12, 20, 4)
  switch (kind) {
    case 'village':
    case 'town': {
      const roofs = kind === 'town' ? ['#2a8a9a', '#c86a3a', '#e8e0d0'] : ['#b8432f', '#3a6ab0', '#4a8a3a']
      for (const [i, [dx, dy]] of ([[-2, 4], [6, 0], [10, 6]] as const).entries()) {
        box(c, OUT, x + dx, y + dy, 9, 9)
        box(c, '#f0e0c0', x + dx + 1, y + dy + 4, 7, 4)
        box(c, roofs[i]!, x + dx + 1, y + dy + 1, 7, 3)
        box(c, '#4a3020', x + dx + 3, y + dy + 6, 2, 2)
      }
      return
    }
    case 'forest':
      box(c, OUT, x + 2, y + 1, 12, 14)
      box(c, '#1e5a24', x + 3, y + 2, 10, 12)
      box(c, '#0a1a0a', x + 6, y + 8, 4, 6)
      return
    case 'volcano':
      box(c, OUT, x - 2, y + 2, 20, 14)
      box(c, '#5a3a2a', x - 1, y + 4, 18, 11)
      box(c, '#7a5038', x + 1, y + 6, 6, 8)
      box(c, '#ff5a1a', x + 5, y + 2, 6, 3)
      box(c, '#ffd23a', x + 6, y + 2, 4, 1)
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.6 + i / 3) % 1
        c.globalAlpha = 1 - k
        box(c, '#8a8a8a', x + 6 + Math.sin(k * 6 + i) * 3, y - k * 14, 4, 3)
        c.globalAlpha = 1
      }
      return
    case 'peak':
      // Snowy peaks and a pale tower between them.
      box(c, OUT, x - 2, y + 2, 20, 14)
      box(c, '#7a7e8e', x - 1, y + 4, 18, 11)
      box(c, '#ffffff', x - 1, y + 4, 6, 3)
      box(c, '#ffffff', x + 11, y + 4, 6, 3)
      box(c, OUT, x + 5, y - 8, 7, 22)
      box(c, '#c8ccd8', x + 6, y - 7, 5, 20)
      box(c, '#eef2f8', x + 6, y - 7, 2, 20)
      box(c, '#5a6a8a', x + 5, y - 10, 7, 3)
      box(c, '#8ad0ff', x + 8, y - 4 + Math.round(Math.sin(t * 3)), 1, 2)
      return
    case 'oasis': {
      // Sand-coloured houses with flat roofs, and a palm.
      for (const [dx, dy] of [[-2, 5], [6, 1], [10, 7]] as const) {
        box(c, OUT, x + dx, y + dy, 9, 8)
        box(c, '#e0c090', x + dx + 1, y + dy + 1, 7, 6)
        box(c, '#c8a070', x + dx + 1, y + dy + 1, 7, 1)
        box(c, '#4a3020', x + dx + 3, y + dy + 4, 2, 3)
      }
      box(c, '#7a5a2a', x + 15, y + 1, 1, 7)
      box(c, '#4a7a2a', x + 12, y, 7, 2)
      return
    }
    case 'spire':
      // A tower of glass and brass, catching the light.
      box(c, OUT, x + 4, y - 10, 9, 26)
      box(c, '#3a7a8a', x + 5, y - 9, 7, 24)
      box(c, '#8ae8f8', x + 5, y - 9, 2, 24)
      box(c, '#c8963a', x + 4, y + 2, 9, 2)
      box(c, '#c8963a', x + 4, y - 4, 9, 1)
      box(c, '#e8fbff', x + 7, y - 13 + Math.round(Math.sin(t * 3)), 3, 3)
      return
    case 'crown':
      box(c, OUT, x + 3, y - 8, 10, 24)
      box(c, '#4a3a70', x + 4, y - 7, 8, 22)
      box(c, '#6a5a98', x + 4, y - 7, 3, 22)
      box(c, '#d8b040', x + 3, y - 10, 10, 3)
      box(c, '#c8a8ff', x + 7, y - 3 + Math.round(Math.sin(t * 2)), 2, 3)
      return
  }
}

// ── Buildings ──────────────────────────────────────────────────────────────

/** The tiles along a building's front that have a window. */
function windowsOf(g: Game, b: Building): number[] {
  if (b.kind === 'shrine') return []
  const list: number[] = []
  for (let i = 0; i < b.w; i += 2) if (tileAt(g, b.x + i, b.y + b.h - 1) !== 'D') list.push(b.x + i)
  return list
}

function building(c: Ctx, g: Game, b: Building, ox: number, oy: number, t: number, part: 'all' | 'roof') {
  const x = b.x * TILE + ox
  const y = b.y * TILE + oy
  const w = b.w * TILE
  const h = b.h * TILE
  const wallH = 26
  const roofTop = y - 6
  const adobe = g.map.theme === 'desert'
  const walls = adobe ? '#dcb88c' : b.kind === 'shrine' ? '#b8b4ac' : b.kind === 'temple' ? '#f4f0e8' : b.kind === 'forge' ? '#7a6a62' : '#f0e0c0'
  const wallsD = shade(walls, -0.25)
  if (part === 'all') {
    box(c, '#00000040', x + 3, y + h - 2, w, 4)
    box(c, OUT, x, y + h - wallH - 1, w, wallH + 1)
    box(c, walls, x + 1, y + h - wallH, w - 2, wallH - 1)
    box(c, wallsD, x + 1, y + h - 4, w - 2, 3)
    // Weather: stains on the plaster, darker low down, and a footing of stones.
    for (let by = y + h - wallH + 2; by < y + h - 4; by += 2) for (let bx = x + 1; bx < x + w - 1; bx += 2) {
      const n = worldNoise(bx, by, 9, 4) + (bayer(bx >> 1, by >> 1) - 0.5) * 0.25 + (by - (y + h - wallH)) / wallH * 0.18
      if (n > 0.78) box(c, shade(walls, -0.1), bx, by, 2, 2)
      else if (n < 0.2) box(c, shade(walls, 0.06), bx, by, 2, 2)
    }
    for (let sx = x + 1; sx < x + w - 1; sx += 5) {
      const n = hash(sx * 0.7 + b.y)
      box(c, shade('#8a8478', (n - 0.5) * 0.3), sx, y + h - 4, Math.min(4, x + w - 1 - sx), 3)
      box(c, '#4a443c', sx + 4, y + h - 4, 1, 3)
    }
    // The eaves' shadow on the wall.
    c.globalAlpha = 0.35
    box(c, '#000', x + 1, y + h - wallH, w - 2, 3)
    c.globalAlpha = 1
    if ((b.kind === 'house' || b.kind === 'store' || b.kind === 'inn') && !adobe) {
      // Timber frame: a beam under the eaves, posts, and a brace in each bay, lit on the left.
      const beam = '#6a4228'
      const beamL = '#8a5a36'
      box(c, beam, x + 1, y + h - wallH, w - 2, 3)
      box(c, beamL, x + 1, y + h - wallH, w - 2, 1)
      box(c, beam, x + 1, y + h - 6, w - 2, 2)
      for (let i = 0; i <= b.w; i++) {
        const px = x + Math.min(w - 3, i * 16)
        box(c, beam, px, y + h - wallH, 2, wallH - 4)
        box(c, beamL, px, y + h - wallH, 1, wallH - 4)
      }
      for (let i = 0; i < b.w; i++) {
        if (windowsOf(g, b).includes(b.x + i) || tileAt(g, b.x + i, b.y + b.h - 1) === 'D') continue
        // A brace across the empty bay.
        const bx = x + i * 16 + 2
        for (let k = 0; k < 13; k++) box(c, beam, bx + k, y + h - wallH + 3 + Math.round(k * 1.3), 2, 1)
      }
    }
    if (adobe) {
      // Mud plaster: rounded corners, beam ends poking out under the roof.
      box(c, shade(walls, 0.1), x + 1, y + h - wallH, 2, wallH - 4)
      box(c, shade(walls, -0.18), x + w - 3, y + h - wallH, 2, wallH - 4)
      for (let bx = x + 6; bx < x + w - 6; bx += 12) box(c, OUT, bx - 1, y + h - wallH + 1, 4, 4), box(c, '#8a6a40', bx, y + h - wallH + 2, 2, 2)
    }
    if (b.kind === 'shrine' || b.kind === 'temple') {
      for (let i = 0; i < b.w; i++) {
        box(c, shade(walls, 0.12), x + i * 16 + 3, y + h - wallH + 2, 3, wallH - 5)
        box(c, wallsD, x + i * 16 + 5, y + h - wallH + 2, 1, wallH - 5)
      }
    }
    // Windows, lit at night.
    const night = isNight(g)
    for (const tile of windowsOf(g, b)) {
      const i = tile - b.x
      {
        const wx = x + i * 16 + 4
        const wy = y + h - wallH + 7
        // Shutters in the roof's colour, a sill, and now and then a box of flowers.
        if (!adobe && b.kind !== 'shrine' && b.kind !== 'temple' && b.kind !== 'forge') {
          const sh = shade(b.roof, -0.05)
          box(c, OUT, wx - 4, wy - 1, 4, 10), box(c, OUT, wx + 9, wy - 1, 4, 10)
          box(c, sh, wx - 3, wy, 3, 8), box(c, shade(sh, -0.25), wx + 9, wy, 3, 8)
          box(c, shade(sh, 0.2), wx - 3, wy, 1, 8)
          box(c, shade(sh, -0.3), wx - 3, wy + 3, 3, 1), box(c, shade(sh, -0.45), wx + 9, wy + 3, 3, 1)
        }
        box(c, OUT, wx, wy - 1, 9, 10)
        box(c, night ? '#ffd87a' : '#4a7aa8', wx + 1, wy, 7, 8)
        box(c, night ? '#ffe8a8' : '#8ac0e8', wx + 1, wy, 3, 3)
        box(c, night ? '#ffe8a8' : '#b8e0ff', wx + 1, wy, 1, 1)
        box(c, OUT, wx + 4, wy, 1, 8)
        box(c, OUT, wx + 1, wy + 4, 7, 1)
        box(c, '#00000055', wx + 1, wy, 7, 1)
        box(c, '#8a6a4a', wx - 1, wy + 8, 11, 2)
        box(c, '#b8946a', wx - 1, wy + 8, 11, 1)
        if (!adobe && hash(tile * 3.1 + b.y) > 0.45 && b.kind !== 'forge') {
          box(c, OUT, wx - 1, wy + 9, 11, 4)
          box(c, '#7a4a2a', wx, wy + 10, 9, 2)
          for (let f = 0; f < 4; f++) {
            box(c, '#3e7a32', wx + f * 2 + 1, wy + 7, 2, 3)
            box(c, ['#ff6a8a', '#ffd23f', '#ffffff', '#e84a3a'][(f + tile) % 4]!, wx + f * 2 + 1, wy + 7 - (f % 2), 1, 1)
          }
        }
      }
    }
    // Door.
    for (let i = 0; i < b.w; i++) {
      if (tileAt(g, b.x + i, b.y + b.h - 1) !== 'D') continue
      const dx = x + i * 16 + 2
      const dy = y + h - 19
      if (b.kind === 'shrine') {
        box(c, OUT, dx - 1, dy - 2, 14, 21)
        box(c, '#140c10', dx, dy - 1, 12, 20)
        box(c, '#e0a040', dx + 5, dy - 6, 2, 3)
      } else {
        const wood = b.kind === 'temple' ? '#2a8ab8' : adobe ? '#6a4a2a' : '#8a5430'
        box(c, OUT, dx - 1, dy - 2, 14, 21)
        box(c, adobe ? '#b8946a' : '#9a8a78', dx, dy - 1, 12, 20)
        box(c, OUT, dx + 1, dy, 10, 19)
        box(c, wood, dx + 2, dy + 1, 8, 18)
        for (let k = 0; k < 3; k++) box(c, shade(wood, -0.2), dx + 4 + k * 2, dy + 1, 1, 18)
        box(c, shade(wood, 0.22), dx + 2, dy + 1, 1, 18)
        box(c, '#00000066', dx + 2, dy + 1, 8, 2)
        box(c, '#e0b040', dx + 8, dy + 10, 1, 2)
        // A worn step before it.
        box(c, OUT, dx - 2, dy + 18, 16, 3)
        box(c, '#a8a098', dx - 1, dy + 18, 14, 2)
        box(c, '#c8c0b8', dx - 1, dy + 18, 14, 1)
      }
      // A sign over shop doors.
      if (b.kind === 'store' || b.kind === 'inn' || b.kind === 'forge') {
        box(c, OUT, dx + 14, dy - 2, 10, 8)
        box(c, '#e8d8a8', dx + 15, dy - 1, 8, 6)
        box(c, b.kind === 'inn' ? '#3a6ab0' : b.kind === 'forge' ? '#5a5a6a' : '#3a9a4a', dx + 17, dy + 1, 4, 2)
      }
    }
  }
  // Roof: a band per row of tiles, eaves over the walls.
  const roof = b.roof
  if (b.kind === 'temple') {
    c.drawImage(roofSprite(b, false), x - 4, roofTop - 1)
    // A dome over the middle, glazed blue, its lantern gilt.
    const dx = x + w / 2
    c.fillStyle = OUT
    c.beginPath()
    c.ellipse(dx, roofTop + 2, 11, 10, 0, Math.PI, 0)
    c.fill()
    box(c, OUT, dx - 11, roofTop + 1, 22, 4)
    for (let i = -9; i <= 9; i++) {
      const hh = Math.round(Math.sqrt(Math.max(0, 81 - i * i)) * 0.95)
      const k = i < -3 ? 0.25 : i < 3 ? 0 : -0.3
      box(c, shade('#2a9ac8', k), dx + i, roofTop + 2 - hh, 1, hh + 2)
    }
    box(c, '#9ae8ff', dx - 6, roofTop - 5, 2, 3)
    box(c, '#d8b040', dx - 10, roofTop + 3, 20, 2)
    box(c, OUT, dx - 2, roofTop - 14, 4, 6)
    box(c, '#f0c040', dx - 1, roofTop - 13, 2, 5)
    void roof
  } else {
    c.drawImage(roofSprite(b, g.map.theme === 'desert', g.map.theme === 'snow'), x - 4, roofTop - 1)
  }
  if ((b.kind === 'forge' || b.kind === 'house') && g.map.theme !== 'desert') {
    // A brick chimney with a cap, lit on its left.
    const cx = x + w - 14
    box(c, OUT, cx - 2, roofTop - 10, 10, 15)
    box(c, '#8a5a48', cx - 1, roofTop - 7, 8, 11)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) box(c, r % 2 === k % 2 ? '#a8705a' : '#7a4e3e', cx - 1 + k * 4 + (r % 2) * 2, roofTop - 7 + r * 3, 3, 2)
    box(c, '#c8907a', cx - 1, roofTop - 7, 1, 11)
    box(c, '#5a3a2e', cx + 6, roofTop - 7, 1, 11)
    box(c, '#6a6a72', cx - 2, roofTop - 10, 10, 3)
    box(c, '#9a9aa2', cx - 2, roofTop - 10, 10, 1)
    box(c, '#1a1414', cx + 1, roofTop - 9, 4, 1)
    void t
  }
  if (b.kind === 'shrine') {
    box(c, OUT, x + w / 2 - 5, roofTop - 7, 10, 9)
    box(c, '#e0a040', x + w / 2 - 4, roofTop - 6, 8, 7)
    box(c, '#ffd27a', x + w / 2 - 4, roofTop - 6, 3, 2)
  }
}

const roofCache = new Map<string, HTMLCanvasElement>()

/**
 * A hipped roof seen from above and in front, drawn a pixel at a time: the back slope and the
 * left hip catch the sun, the front slope takes it at an angle, the right hip lies in shade.
 * Shingles in staggered rows, each its own, weathered and mossy towards the eaves; a ridge cap
 * and hip lines lit along their top. Flat-topped adobe for the Waste.
 */
function roofSprite(b: Building, adobe: boolean, snowy = false): HTMLCanvasElement {
  const key = `${b.x},${b.y},${b.w},${b.h},${b.roof},${b.kind},${adobe},${snowy}`
  const cached = roofCache.get(key)
  if (cached) return cached
  const w = b.w * TILE
  const h = b.h * TILE
  const wallH = 26
  const RW = w + 8
  const RH = h - wallH + 8
  const canvas = document.createElement('canvas')
  canvas.width = RW
  canvas.height = RH
  const c = canvas.getContext('2d')!
  const image = c.createImageData(RW, RH)
  const d = image.data
  const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)] as const
  const base = rgb(b.roof)
  const out = rgb(OUT)
  const put = (x: number, y: number, k: number, tint: readonly [number, number, number] = base) => {
    const i = (y * RW + x) * 4
    const f = (v: number) => Math.max(0, Math.min(255, k >= 1 ? v + (255 - v) * (k - 1) * 0.9 : v * k))
    d[i] = f(tint[0]!)
    d[i + 1] = f(tint[1]!)
    d[i + 2] = k < 1 ? Math.min(255, f(tint[2]!) + (1 - k) * 18) : f(tint[2]!)
    d[i + 3] = 255
  }
  const seed = b.x * 13 + b.y * 7
  if (adobe) {
    // A flat roof behind a low parapet, sun-baked, with a water jar and a ladder hole.
    const clay = rgb('#d8b48a')
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
      const edge = x < 2 || y < 2 || x >= RW - 2 || y >= RH - 2
      if (edge) { put(x, y, 1, out); continue }
      const lip = x < 6 || y < 5 || x >= RW - 6 || y >= RH - 7
      const n = worldNoise(x + seed * 9, y, 7, 5) + (bayer(x, y) - 0.5) * 0.3
      let k = lip ? (x < 6 || y < 5 ? 1.12 : y >= RH - 7 ? 0.82 : 0.78) : 0.94 + (n - 0.5) * 0.12
      if (!lip && (x === 6 || y === 5)) k = 0.7
      put(x, y, k, clay)
    }
    c.putImageData(image, 0, 0)
    c.fillStyle = OUT
    c.fillRect(RW - 22, 10, 9, 9)
    c.fillStyle = '#a8643a'
    c.fillRect(RW - 21, 11, 7, 7)
    c.fillStyle = '#c88a5a'
    c.fillRect(RW - 21, 11, 3, 2)
    c.fillStyle = '#2a1a10'
    c.fillRect(12, RH - 18, 8, 6)
    roofCache.set(key, canvas)
    return canvas
  }
  const ridge = Math.round(RH * 0.36)
  const inset = Math.round(Math.min(RH * 0.7, RW * 0.32))
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    // Which face this pixel is on.
    const reach = y < ridge ? (y / ridge) * inset : ((RH - 1 - y) / (RH - 1 - ridge)) * inset
    const face = x < reach ? 'left' : RW - 1 - x < reach ? 'right' : y < ridge ? 'back' : 'front'
    if (x === 0 || y === 0 || x === RW - 1 || y === RH - 1) { put(x, y, 1, out); continue }
    let k = face === 'left' ? 1.16 : face === 'back' ? 1.1 : face === 'front' ? 0.94 : 0.7
    // Shingle rows run along the eaves; the hips' rows bend round the corner.
    const along = face === 'left' ? x : face === 'right' ? RW - 1 - x : face === 'back' ? y : RH - 1 - y
    const row = Math.floor(along / 4)
    const inRow = along % 4
    const across = face === 'left' || face === 'right' ? y : x
    const col = Math.floor((across + (row % 2) * 3) / 6)
    const n = hash(seed + row * 31.7 + col * 7.3 + (face === 'left' ? 100 : face === 'right' ? 200 : face === 'back' ? 300 : 0))
    k += (n - 0.5) * 0.12
    if (inRow === 0) k *= 0.74
    else if (inRow === 1) k *= 1.04
    if ((across + (row % 2) * 3) % 6 === 0) k *= 0.86
    // Towards the eaves the shingles weather: darker, dithered, moss in the hollows.
    const eave = face === 'front' ? (y - ridge) / (RH - ridge) : face === 'back' ? 1 - y / ridge : 0.5
    const wn = worldNoise(x + seed * 5, y, 6, 8) + (bayer(x, y) - 0.5) * 0.35
    if (eave > 0.55 && wn > 0.72) k *= 0.85
    let tint = base
    if (face === 'front' && eave > 0.6 && wn < 0.16 && inRow > 0 && !snowy) tint = [96, 122, 66], k = 0.9 + n * 0.15
    if (snowy) {
      // Snow lies thick on the slopes away from the wind, thinner towards the eaves, in drifts.
      const sn = worldNoise(x * 1.3 + seed * 3, y * 1.6, 5, 9) + (bayer(x, y) - 0.5) * 0.3
      const cover = face === 'back' ? 0.95 : face === 'left' ? 0.8 : face === 'front' ? 0.7 - eave * 0.45 : 0.45
      if (sn < cover) {
        tint = face === 'right' ? [176, 192, 214] : face === 'front' ? [222, 230, 240] : [246, 250, 255]
        k = 1 - (inRow === 0 ? 0.06 : 0)
      }
    }
    put(x, y, k, tint)
  }
  // The ridge cap and the hips, each a raised line lit on top.
  for (let x = inset; x < RW - inset; x++) put(x, ridge - 1, 1.3), put(x, ridge, 1.15), put(x, ridge + 1, 0.6)
  for (let y = 1; y < RH - 1; y++) {
    const reach = Math.round(y < ridge ? (y / ridge) * inset : ((RH - 1 - y) / (RH - 1 - ridge)) * inset)
    if (reach < 1) continue
    put(reach, y, 1.32)
    put(Math.min(RW - 2, reach + 1), y, 0.7)
    put(RW - 1 - reach, y, 0.95)
    put(Math.max(1, RW - 2 - reach), y, 1.08)
  }
  // The eaves: a lit fascia and a deep shadow under the shingles' lip.
  for (let x = 1; x < RW - 1; x++) put(x, RH - 3, 1.06), put(x, RH - 2, 0.5)
  c.putImageData(image, 0, 0)
  roofCache.set(key, canvas)
  return canvas
}

// ── Putting it together ────────────────────────────────────────────────────

const OUTDOOR = new Set<Theme>(['village', 'town', 'forest', 'world', 'desert', 'snow'])
const CANOPY = new Set<Theme>(['village', 'town', 'forest', 'world', 'snow'])
const isTree = (char: string) => char === 'T' || char === 't'
const GROUND_KIND: Record<string, string> = { '.': 'grass', ',': 'grass', ':': 'path', '_': 'sand' }
type Tall = { h: number; shape: 'full' | 'round' | 'small' }
const full = (h: number): Tall => ({ h, shape: 'full' })
const small = (h: number): Tall => ({ h, shape: 'small' })
const TALL_OUT: Record<string, Tall> = {
  '#': full(18), W: full(18), H: full(18), Z: full(30), T: { h: 24, shape: 'round' }, t: { h: 22, shape: 'round' },
  P: small(16), Q: small(16), L: small(18), '*': small(10), Y: small(16), u: small(8), U: small(8), f: small(14), k: small(8), c: small(8), b: small(8), B: small(14), R: small(10),
}
const TALL_IN: Record<string, Tall> = {
  '#': full(20), W: full(20), H: full(20), P: small(16), Q: small(16), L: small(16), '*': small(12), Y: small(16), u: small(8), U: small(8), f: small(12), B: small(16), k: small(8), c: small(8), b: small(10), G: full(14),
}

const TALL = new Set(['T', 't', 'P', 'Q', 'L', '*', 'B', 'Y', 'U', 'u', 'f', 'w'])

function drawTile(c: Ctx, g: Game, map: GameMap, char: string, x: number, y: number, tx: number, ty: number, t: number, stat: boolean) {
  const theme = map.theme
  const p = PALETTES[theme]
  const outdoor = theme === 'village' || theme === 'town' || theme === 'forest' || theme === 'world' || theme === 'desert' || theme === 'snow'
  switch (char) {
    case '.': return outdoor ? grass(c, p, x, y, tx, ty) : floor(c, p, x, y, tx, ty, theme)
    case ',': return theme === 'desert' || theme === 'snow' ? scrub(c, p, x, y, tx, ty) : outdoor ? flowers(c, p, x, y, tx, ty) : floor(c, p, x, y, tx, ty, theme, true)
    case ':': return path(c, p, g, x, y, tx, ty, theme)
    case '_': return sand(c, p, x, y, tx, ty)
    case 'h': return floor(c, p, x, y, tx, ty, 'interior')
    case 'r': return rug(c, x, y, (dx, dy) => tileAt(g, tx + dx, ty + dy))
    case 'o': return floor(c, p, x, y, tx, ty, theme)
    case 'O': return floor(c, p, x, y, tx, ty, theme, true)
    case 'X': floor(c, p, x, y, tx, ty, theme); return plate(c, x, y)
    case 'i': return ice(c, x, y)
    case 'S': {
      floor(c, p, x, y, tx, ty, theme)
      for (let i = 0; i < 4; i++) box(c, shade(p.floorD, -0.1 - i * 0.12), x, y + i * 4, 16, 3), box(c, p.floorL, x, y + i * 4, 16, 1)
      return
    }
    case 'D': return floor(c, p, x, y, tx, ty, theme)
    case 'C': {
      wall(c, p, g, x, y, tx, ty, theme, '#')
      box(c, OUT, x + 1, y + 1, 14, 15)
      box(c, '#0a0608', x + 2, y + 2, 12, 14)
      return
    }
    case 'n': return worldForest(c, p, x, y, tx, ty)
    case '^': return mountain(c, x, y, tx, ty, ty < 3)
    case '=':
      if (theme === 'world' || theme === 'town' || theme === 'village') {
        if (stat) water(c, p, g, x, y, tx, ty, 0, false, false)
        box(c, '#7a5030', x, y, 16, 16)
        for (let i = 0; i < 4; i++) box(c, '#a8743a', x + 1, y + i * 4, 14, 3)
        box(c, '#5a3a20', x, y, 1, 16)
        box(c, '#5a3a20', x + 15, y, 1, 16)
      }
      return
    case '~': return water(c, p, g, x, y, tx, ty, t, false, false)
    case 'q': return water(c, p, g, x, y, tx, ty, t, true, false)
    case '%': return water(c, p, g, x, y, tx, ty, t, false, true)
    case 'W': case 'H': return wall(c, p, g, x, y, tx, ty, theme, char)
    case '#': return wall(c, p, g, x, y, tx, ty, theme === 'world' ? 'village' : theme, char)
    case 'Z': return under(c, p, g, x, y, tx, ty, theme)
    case 'T': case 't':
      under(c, p, g, x, y, tx, ty, theme)
      if (theme === 'desert') return palm(c, x, y, tx, ty)
      // Crowns are drawn later, all together; here only the trunk where it shows below.
      if (CANOPY.has(theme)) return isTree(tileAt(g, tx, ty + 1)) ? undefined : trunk(c, x, y, p.trunk)
      return char === 'T' ? tree(c, p, x, y, tx, ty) : pine(c, p, x, y)
    case 'P': under(c, p, g, x, y, tx, ty, theme); return pillar(c, x, y, theme, false)
    case 'Q': under(c, p, g, x, y, tx, ty, theme); plate(c, x, y); return pillar(c, x, y, theme, true)
    case 'w': under(c, p, g, x, y, tx, ty, theme); return bramble(c, p, x, y, tx, ty, theme)
    case 'l': under(c, p, g, x, y, tx, ty, theme); return leaves(c, x, y, theme)
    case 'u': under(c, p, g, x, y, tx, ty, theme); return brazier(c, x, y, false, t)
    case 'U': under(c, p, g, x, y, tx, ty, theme); return brazier(c, x, y, true, t)
    case 'f': under(c, p, g, x, y, tx, ty, theme); return pinwheel(c, x, y, pinwheelSpun(g, tx, ty), t)
    case 'G':
      under(c, p, g, x, y, tx, ty, theme)
      if (map.id === 'crown' && ty === 25) return gateOpen(g, tx, ty) ? undefined : ward(c, x, y, t, tx)
      return gate(c, p, x, y, gateOpen(g, tx, ty))
    case 'Y': under(c, p, g, x, y, tx, ty, theme); return wellstone(c, x, y, t)
    case 'E': return theWell(c, p, g, x, y, tx, ty, t, theme)
    case 'A': case 'V': case '<': case '>': return windTile(c, x, y, char, t, tx + ty, 'vAV<>'.includes(tileAt(g, tx, ty - 1)) ? undefined : p)
    default: {
      const at = (dx: number, dy: number) => tileAt(g, tx + dx, ty + dy)
      if (char === 'k' && theme === 'interior' && [at(-1, 0), at(1, 0), at(0, -1), at(0, 1)].includes('r')) rug(c, x, y, at)
      else under(c, p, g, x, y, tx, ty, theme)
      return furniture(c, p, char, x, y, tx, ty, at)
    }
  }
}

/** Tiles that move: drawn every frame over the still layer. */
const MOVING = new Set(['~', 'q', '%', 'U', 'f', 'Y', 'E', 'G', 'A', 'V', '<', '>'])

type Layer = { key: string; ground: HTMLCanvasElement; over: HTMLCanvasElement }
let layer: Layer | undefined

function layerKey(g: Game) {
  return `${g.map.id}|${JSON.stringify(g.save.changes[g.map.id] ?? {})}|${Object.keys(g.save.flags).length}|${g.save.opened.length}|${g.slides.map(slide => `${slide.x},${slide.y}`).join(';')}`
}

/** The still parts of the place, drawn once: the ground, and what stands tall over walkers behind it. */
function buildLayer(g: Game): Layer {
  const map = g.map
  const w = map.tiles[0]!.length * TILE
  const h = map.tiles.length * TILE
  const ground = document.createElement('canvas')
  ground.width = w
  ground.height = h + TILE
  const over = document.createElement('canvas')
  over.width = w
  over.height = h + TILE
  const c = ground.getContext('2d')!
  const o = over.getContext('2d')!
  const tiles = map.tiles.map((row, ty) => [...row].map((_, tx) => g.slides.find(slide => slide.x === tx && slide.y === ty)?.under ?? tileAt(g, tx, ty)).join(''))
  const outdoor = OUTDOOR.has(map.theme)
  const flat = (char: string) => GROUND_KIND[char]
  if (outdoor) {
    // The ground first, everywhere, so its borders can wander before anything stands on it.
    for (let ty = 0; ty < tiles.length; ty++) for (let tx = 0; tx < tiles[ty]!.length; tx++) {
      const char = tiles[ty]![tx]!
      if (flat(char)) drawTile(c, g, map, char, tx * TILE, ty * TILE, tx, ty, 0, true)
    }
    if (map.theme !== 'world') borders(ground, tiles, flat)
  }
  for (let ty = 0; ty < map.tiles.length; ty++) {
    for (let tx = 0; tx < map.tiles[ty]!.length; tx++) {
      const char = tiles[ty]![tx]!
      if (outdoor && flat(char)) continue
      if (char === '=' && map.theme !== 'interior') water(c, PALETTES[map.theme], g, tx * TILE, ty * TILE, tx, ty, 0, false, false)
      drawTile(c, g, map, char, tx * TILE, ty * TILE, tx, ty, 0, true)
      if (TALL.has(char) && !(isTree(char) && CANOPY.has(map.theme))) {
        // What rises above its own tile is drawn again over the walkers.
        o.save()
        o.beginPath()
        o.rect(tx * TILE - 4, ty * TILE - 16, TILE + 8, 16)
        o.clip()
        drawTile(o, g, map, char, tx * TILE, ty * TILE, tx, ty, 0, true)
        o.restore()
      }
    }
  }
  for (const b of map.buildings ?? []) {
    building(c, g, b, 0, 0, 0, 'all')
    o.save()
    o.beginPath()
    o.rect(b.x * TILE - 4, b.y * TILE - 24, b.w * TILE + 8, 24 + (b.h - 2) * TILE - 6)
    o.clip()
    building(o, g, b, 0, 0, 0, 'roof')
    o.restore()
  }
  for (const chestDef of map.chests) {
    if (!chestShown(g, chestDef)) continue
    chest(c, chestDef.x * TILE, chestDef.y * TILE, g.save.opened.includes(chestDef.id), !!chestDef.wisp)
  }
  if (map.theme !== 'world') {
    relief(ground, {
      tiles,
      tall: char => (outdoor ? TALL_OUT : TALL_IN)[char],
      blocks: (map.buildings ?? []).map(b => ({ x: b.x * TILE, y: b.y * TILE - 6, w: b.w * TILE, h: b.h * TILE + 4, height: b.kind === 'temple' || b.kind === 'shrine' ? 44 : 38 })),
      strength: outdoor ? 1 : map.theme === 'interior' ? 0.55 : 0.8,
    })
  }
  if (CANOPY.has(map.theme)) {
    const p = PALETTES[map.theme]
    canopy(c, o, tiles, { leaf: p.tree, leafD: p.treeD, leafL: p.treeL, trunk: p.trunk }, () => true)
  }
  if (map.theme === 'world') for (const place of PLACES) placeIcon(c, place.kind, place.x * TILE, place.y * TILE, 0)
  return { key: layerKey(g), ground, over }
}

export function camera(g: Game) {
  const w = g.map.tiles[0]!.length * TILE
  const h = g.map.tiles.length * TILE
  const cx = w <= VIEW_W ? (w - VIEW_W) / 2 : Math.max(0, Math.min(w - VIEW_W, g.hero.x - VIEW_W / 2))
  const cy = h <= VIEW_H ? (h - VIEW_H) / 2 : Math.max(0, Math.min(h - VIEW_H, g.hero.y - VIEW_H / 2 - 8))
  return { x: Math.round(cx), y: Math.round(cy) }
}

export function drawField(c: Ctx, g: Game, t: number) {
  const key = layerKey(g)
  if (!layer || layer.key !== key) layer = buildLayer(g)
  const cam = camera(g)
  const shake = g.shake > 0 ? Math.round(Math.sin(t * 60) * 3 * Math.min(1, g.shake * 3)) : 0
  const ox = -cam.x + shake
  const oy = -cam.y
  box(c, '#000', 0, 0, VIEW_W, VIEW_H)
  c.drawImage(layer.ground, ox, oy)

  // Moving tiles in view.
  const map = g.map
  const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1)
  const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1)
  const x1 = Math.min(map.tiles[0]!.length - 1, x0 + VIEW_W / TILE + 2)
  const y1 = Math.min(map.tiles.length - 1, y0 + VIEW_H / TILE + 2)
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const char = tileAt(g, tx, ty)
    if (MOVING.has(char)) drawTile(c, g, map, char, tx * TILE + ox, ty * TILE + oy, tx, ty, t, false)
  }
  for (const b of map.buildings ?? []) if (b.kind === 'forge' || (b.kind === 'house' && isNight(g))) {
    // Smoke, over the still roof.
    const cx = b.x * TILE + b.w * TILE - 14 + ox
    const top = b.y * TILE - 6 + oy
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.5 + i / 3) % 1
      c.globalAlpha = (1 - k) * 0.6
      box(c, '#a8a8b4', cx + 1 + Math.sin(k * 5 + i) * 3, top - 10 - k * 18, 4 + k * 3, 3 + k * 2)
    }
    c.globalAlpha = 1
  }
  if (map.theme === 'world') for (const place of PLACES) if (place.kind === 'volcano' || place.kind === 'crown') placeIcon(c, place.kind, place.x * TILE + ox, place.y * TILE + oy, t)

  // Walkers, back to front.
  const walkers: { y: number; draw: () => void }[] = []
  for (const actor of g.actors) if (!actor.hidden) walkers.push({ y: actor.y, draw: () => drawActor(c, actor, ox, oy, t) })
  for (const f of followers(g)) walkers.push({ y: f.y, draw: () => drawWalker(c, f.look, f.x + ox, f.y + oy, f.dir, f.walk, t, false) })
  walkers.push({ y: g.hero.y, draw: () => drawActor(c, g.hero, ox, oy, t) })
  for (const slide of g.slides) {
    // A pillar sliding into place, or sinking into the lava.
    const k = Math.min(1, slide.t / slide.time)
    const ease = 1 - (1 - k) * (1 - k)
    const px = (slide.x - slide.dx * (1 - ease)) * TILE + ox
    const py = (slide.y - slide.dy * (1 - ease)) * TILE + oy
    walkers.push({ y: py - oy + 10, draw: () => {
      if (!slide.sink || k < 0.6) return pillar(c, Math.round(px), Math.round(py), map.theme, slide.char === 'Q')
      c.save()
      c.beginPath()
      c.rect(px - 4, py - 16, TILE + 8, 30)
      c.clip()
      pillar(c, Math.round(px), Math.round(py + (k - 0.6) / 0.4 * 18), map.theme, false)
      c.restore()
    } })
  }
  walkers.sort((a, b) => a.y - b.y)
  for (const w of walkers) w.draw()

  c.drawImage(layer.over, ox, oy)

  drawLight(c, g, ox, oy, t)
  // Effects glow: drawn over the dark.
  for (const effect of g.effects) drawEffect(c, effect, ox, oy)
  drawWeather(c, g, t, cam)
  drawGrain(c, 0.3)
  for (const actor of [g.hero, ...g.actors]) if (actor.bubble) drawBubble(c, actor.bubble.text, actor.x + ox, actor.y + oy - 28)

  if (g.flash > 0) {
    c.globalAlpha = Math.min(1, g.flash)
    box(c, '#ffffff', 0, 0, VIEW_W, VIEW_H)
    c.globalAlpha = 1
  }
  if (g.dark > 0) {
    if (g.fade?.kind === 'battle') {
      // Into battle: the screen breaks into shards that flash white.
      const k = g.dark
      c.fillStyle = '#ffffff'
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + k * 2
        c.globalAlpha = k
        c.beginPath()
        c.moveTo(VIEW_W / 2, VIEW_H / 2)
        c.arc(VIEW_W / 2, VIEW_H / 2, 400 * k, a, a + (Math.PI / 12) * k * 1.6)
        c.fill()
      }
      c.globalAlpha = 1
    } else {
      c.globalAlpha = g.dark
      box(c, '#000', 0, 0, VIEW_W, VIEW_H)
      c.globalAlpha = 1
    }
  }
}

function drawActor(c: Ctx, actor: Actor, ox: number, oy: number, t: number) {
  if (actor.look === 'thornmaw' || actor.look === 'warden') {
    const sprite = personSprite(actor.look, 'down', Math.floor(t * 2) % 2)
    box(c, '#00000044', actor.x + ox - sprite.width / 2 + 4, actor.y + oy + 2, sprite.width - 8, 4)
    c.drawImage(sprite, Math.round(actor.x + ox - sprite.width / 2), Math.round(actor.y + oy + 6 - sprite.height))
    return
  }
  drawWalker(c, actor.look, actor.x + ox, actor.y + oy, actor.dir, actor.walk, t, !!actor.float)
}

function drawWalker(c: Ctx, look: Actor['look'], x: number, y: number, dir: Actor['dir'], walk: number, t: number, float: boolean) {
  const frame = walk > 0 ? Math.floor(walk / 5) % 4 : 0
  const sprite = personSprite(look, dir, float ? Math.floor(t * 4) % 2 : frame)
  const lift = float ? Math.round(Math.sin(t * 3) * 2) + 4 : 0
  // A shadow at the feet, leaning a little away from the sun.
  c.fillStyle = '#10182866'
  c.beginPath()
  c.ellipse(Math.round(x + 1), Math.round(y + 5), float ? 4 : 6, float ? 1.5 : 2.5, 0, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = '#10182833'
  c.beginPath()
  c.ellipse(Math.round(x + 4), Math.round(y + 5), float ? 3 : 5, 2, 0, 0, Math.PI * 2)
  c.fill()
  if (float) {
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = 0.35 + Math.sin(t * 4) * 0.15
    c.fillStyle = look === 'wispFlame' ? '#ff5a3c' : look === 'wispGale' ? '#b48cff' : look === 'wispTide' ? '#4cc8ff' : '#e0a040'
    c.beginPath()
    c.arc(Math.round(x), Math.round(y - 6 - lift), 10, 0, Math.PI * 2)
    c.fill()
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  c.drawImage(sprite, Math.round(x - sprite.width / 2), Math.round(y + 6 - sprite.height - lift))
}

function drawBubble(c: Ctx, text: string, x: number, y: number) {
  const w = text.length * 4 + 6
  box(c, OUT, x - w / 2 - 1, y - 1, w + 2, 11)
  box(c, '#ffffff', x - w / 2, y, w, 9)
  box(c, '#ffffff', x - 1, y + 9, 3, 2)
  c.fillStyle = OUT
  c.font = 'bold 8px monospace'
  c.textAlign = 'center'
  c.textBaseline = 'top'
  c.fillText(text, Math.round(x) + 0.5, y + 1)
  c.textAlign = 'left'
}

const ART_COLORS: Record<string, string> = { shift: '#e0a040', kindle: '#ff6a2a', gust: '#c8b0ff', chill: '#8ae8ff', listen: '#ffffff' }

function drawEffect(c: Ctx, e: Game['effects'][number], ox: number, oy: number) {
  const k = e.t / e.life
  const x = e.x + ox
  const y = e.y + oy
  c.globalCompositeOperation = 'lighter'
  switch (e.kind) {
    case 'shift':
    case 'kindle':
    case 'gust':
    case 'chill':
    case 'listen': {
      // A glowing hand and a ring of the art's colour pushed forward.
      const color = ART_COLORS[e.kind]!
      const v = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[e.dir]
      c.globalAlpha = 1 - k
      c.fillStyle = color
      c.beginPath()
      c.arc(x + v[0]! * 8, y - 8 + v[1]! * 8, 5 + Math.sin(k * 20) * 2, 0, Math.PI * 2)
      c.fill()
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + k * 6
        const r = 6 + k * 20
        box(c, color, x + v[0]! * (8 + k * 30) + Math.cos(a) * r * 0.5, y - 8 + v[1]! * (8 + k * 30) + Math.sin(a) * r * 0.5, 2, 2)
      }
      break
    }
    case 'sparkle':
    case 'wispJoin':
    case 'heal':
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2
        const r = 4 + k * 16
        c.globalAlpha = 1 - k
        box(c, e.color ?? (e.kind === 'heal' ? '#7ae8ff' : '#fff4a0'), x + Math.cos(a + k * 3) * r, y + Math.sin(a + k * 3) * r - k * 10, 2, 2)
      }
      break
    case 'burst': {
      // A flare: a bright core, a ring thrown out, and sparks that rise.
      const color = e.color ?? '#ffb03a'
      const grad = c.createRadialGradient(x, y, 0, x, y, 10 + k * 22)
      grad.addColorStop(0, `${color}cc`)
      grad.addColorStop(1, `${color}00`)
      c.globalAlpha = 1 - k
      c.fillStyle = grad
      c.beginPath()
      c.arc(x, y, 10 + k * 22, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#ffffff'
      c.beginPath()
      c.arc(x, y, Math.max(0, 5 - k * 6), 0, Math.PI * 2)
      c.fill()
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + i
        const r = 4 + k * (18 + (i % 4) * 4)
        box(c, i % 3 ? color : '#ffffff', x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7 - k * k * 18, 2, 2)
      }
      break
    }
    case 'smoke':
      c.globalCompositeOperation = 'source-over'
      for (let i = 0; i < 6; i++) {
        c.globalAlpha = (1 - k) * 0.7
        box(c, i % 2 ? (e.color ?? '#a8a8a8') : '#d8d8d8', x - 6 + i * 2 + Math.sin(i + k * 4) * 4, y - k * 14 - i, 4, 4)
      }
      break
    case 'blow': {
      // Leaves (or ash) thrown off by the wind, the way it blew.
      c.globalCompositeOperation = 'source-over'
      const v = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[e.dir]
      const colors = e.color === 'ash' ? ['#8a8a8a', '#b0b0b8', '#5a5a60'] : ['#c87a2a', '#e8a040', '#a85a1a']
      for (let i = 0; i < 12; i++) {
        const spread = (hash(i * 7) - 0.5) * 18
        const d = k * (24 + hash(i) * 30)
        const px = x + v[0]! * d + (v[1] ? spread : 0) + Math.sin(k * 12 + i) * 3
        const py = y + v[1]! * d + (v[0] ? spread : 0) - Math.sin(k * Math.PI) * 8
        c.globalAlpha = 1 - k * k
        box(c, colors[i % 3]!, px, py, 2 + (i % 2), 2)
      }
      break
    }
    case 'glint':
      c.globalAlpha = 1 - k
      box(c, e.color ?? '#ffffff', x - 4, y, 8, 1)
      box(c, e.color ?? '#ffffff', x, y - 4, 1, 8)
      break
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
}

// ── Light and weather ──────────────────────────────────────────────────────

const lightCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : undefined

function drawLight(c: Ctx, g: Game, ox: number, oy: number, t: number) {
  const theme = g.map.theme
  const night = isNight(g)
  // The dark is multiplied over the picture (a blue night keeps its colours, only deeper); lights cut holes in it.
  const darkness: Partial<Record<Theme, string>> = { cellar: '#504c74', grotto: '#6a88c0', volcano: '#c07a6a', crown: '#7a68a8', forest: '#d0e0c8' }
  const shadow = night ? (theme === 'interior' ? '#8088c0' : '#36407e') : darkness[theme]
  if (!shadow || !lightCanvas) return
  lightCanvas.width = VIEW_W
  lightCanvas.height = VIEW_H
  const l = lightCanvas.getContext('2d')!
  l.fillStyle = shadow
  l.fillRect(0, 0, VIEW_W, VIEW_H)
  l.globalCompositeOperation = 'destination-out'
  const glows: { x: number; y: number; r: number; color: string }[] = []
  const hole = (x: number, y: number, r: number, strength = 1) => {
    const grad = l.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, `rgba(0,0,0,${strength})`)
    grad.addColorStop(0.5, `rgba(0,0,0,${strength * 0.6})`)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    l.fillStyle = grad
    l.beginPath()
    l.arc(x, y, r, 0, Math.PI * 2)
    l.fill()
  }
  const flicker = 1 + Math.sin(t * 9) * 0.04
  // Outside at night the heroes carry no light; underground they see a little way about them.
  if (night) hole(g.hero.x + ox, g.hero.y + oy - 8, 34, theme === 'interior' ? 0.7 : 0.35)
  else hole(g.hero.x + ox, g.hero.y + oy - 8, (theme === 'forest' ? 70 : 54) * flicker)
  const map = g.map
  for (let ty = 0; ty < map.tiles.length; ty++) for (let tx = 0; tx < map.tiles[ty]!.length; tx++) {
    const ch = tileAt(g, tx, ty)
    const x = tx * TILE + 8 + ox
    const y = ty * TILE + 8 + oy
    if (x < -60 || y < -60 || x > VIEW_W + 60 || y > VIEW_H + 60) continue
    if (ch === 'L') hole(x, y - 10, 46 * flicker, 0.85), glows.push({ x, y: y - 10, r: 26, color: '#ffc860' })
    else if (ch === 'U') hole(x, y - 4, 46 * flicker), glows.push({ x, y: y - 4, r: 20, color: '#ff8a2a' })
    else if (ch === 'Y') hole(x, y - 4, 36), glows.push({ x, y: y - 4, r: 16, color: '#7ae8ff' })
    else if (ch === 'E') hole(x, y, 34), glows.push({ x, y, r: 14, color: theme === 'volcano' ? '#ff6a2a' : theme === 'grotto' ? '#4cc8ff' : theme === 'crown' ? '#c8a8ff' : '#e0a040' })
    else if (ch === '%' && (tx + ty) % 2 === 0) hole(x, y, 26), glows.push({ x, y, r: 12, color: '#ff4a0a' })
    else if (ch === '*') hole(x, y, 24), glows.push({ x, y, r: 10, color: '#6ae8ff' })
  }
  if (night && theme !== 'interior') for (const b of map.buildings ?? []) for (const wx of windowsOf(g, b)) {
    // Lit windows throw warm light on the ground before them.
    const x = wx * TILE + 8 + ox
    const y = (b.y + b.h) * TILE - 6 + oy
    hole(x, y, 26, 0.75)
    glows.push({ x, y: y - 4, r: 16, color: '#ffb84a' })
  }
  if (night && theme === 'interior') for (let ty = 0; ty < map.tiles.length; ty++) for (let tx = 0; tx < map.tiles[ty]!.length; tx++) {
    // Indoors at night a lamp burns on the table.
    if (tileAt(g, tx, ty) === 'k' && tileAt(g, tx - 1, ty) !== 'k') hole(tx * TILE + 16 + ox, ty * TILE + 4 + oy, 70, 0.85), glows.push({ x: tx * TILE + 16 + ox, y: ty * TILE + 4 + oy, r: 26, color: '#ffc060' })
  }
  for (const actor of g.actors) if (actor.float) hole(actor.x + ox, actor.y + oy - 8, 26)
  for (const e of g.effects) if (e.kind === 'burst' || e.kind === 'kindle') hole(e.x + ox, e.y + oy - 4, 60 * (1 - e.t / e.life), 0.9)
  l.globalCompositeOperation = 'source-over'
  c.globalCompositeOperation = 'multiply'
  c.drawImage(lightCanvas, 0, 0)
  c.globalCompositeOperation = 'lighter'
  for (const glow of glows) {
    const grad = c.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, glow.r)
    grad.addColorStop(0, `${glow.color}55`)
    grad.addColorStop(1, `${glow.color}00`)
    c.fillStyle = grad
    c.beginPath()
    c.arc(glow.x, glow.y, glow.r, 0, Math.PI * 2)
    c.fill()
  }
  c.globalCompositeOperation = 'source-over'
}

function drawWeather(c: Ctx, g: Game, t: number, cam: { x: number; y: number }) {
  const theme = g.map.theme
  if (isNight(g) && theme === 'village') {
    // The storm: rain and the odd flash of lightning.
    c.fillStyle = '#a8c0ff88'
    for (let i = 0; i < 70; i++) {
      const x = (hash(i) * VIEW_W + t * 60 + cam.x * 0.2) % VIEW_W
      const y = (hash(i + 99) * VIEW_H + t * 380) % VIEW_H
      c.fillRect(Math.round(x), Math.round(y), 1, 5)
    }
    const bolt = Math.sin(t * 0.7) > 0.995 || Math.sin(t * 1.3 + 2) > 0.997
    if (bolt) {
      c.globalAlpha = 0.35
      box(c, '#e8f0ff', 0, 0, VIEW_W, VIEW_H)
      c.globalAlpha = 1
    }
  }
  if (theme === 'snow' || theme === 'tower') {
    // Snow on the wind: big near flakes and small far ones, blowing sideways.
    for (let i = 0; i < (theme === 'snow' ? 60 : 30); i++) {
      const near = i % 3 === 0
      const speed = near ? 40 : 22
      const x = ((hash(i) * (VIEW_W + 40) + t * speed * 1.4 - cam.x * (near ? 0.4 : 0.15)) % (VIEW_W + 40) + VIEW_W + 40) % (VIEW_W + 40) - 20
      const y = ((hash(i + 51) * VIEW_H + t * speed - cam.y * (near ? 0.4 : 0.15)) % VIEW_H + VIEW_H) % VIEW_H
      c.globalAlpha = near ? 0.9 : 0.55
      box(c, '#ffffff', Math.round(x + Math.sin(t * 2 + i) * 3), Math.round(y), near ? 2 : 1, near ? 2 : 1)
    }
    c.globalAlpha = 1
  }
  if (theme === 'forest') {
    // Shafts of light and drifting motes.
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 4; i++) {
      const x = ((i * 97 - cam.x * 0.5) % (VIEW_W + 80) + VIEW_W + 80) % (VIEW_W + 80) - 40
      c.globalAlpha = 0.06 + Math.sin(t * 0.5 + i) * 0.02
      c.fillStyle = '#fff8c0'
      c.beginPath()
      c.moveTo(x, 0)
      c.lineTo(x + 24, 0)
      c.lineTo(x + 84, VIEW_H)
      c.lineTo(x + 50, VIEW_H)
      c.fill()
    }
    c.globalAlpha = 1
    for (let i = 0; i < 14; i++) {
      const x = (hash(i * 3) * VIEW_W + Math.sin(t * 0.7 + i) * 20 - cam.x * 0.3 + VIEW_W * 4) % VIEW_W
      const y = (hash(i * 7) * VIEW_H + Math.cos(t * 0.5 + i) * 12 + VIEW_H) % VIEW_H
      c.globalAlpha = 0.5 + Math.sin(t * 3 + i) * 0.5
      box(c, '#f8ff9a', x, y, 1, 1)
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  if (theme === 'volcano') {
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 24; i++) {
      const x = (hash(i * 5) * VIEW_W + Math.sin(t + i) * 10) % VIEW_W
      const y = VIEW_H - ((hash(i * 11) * VIEW_H + t * 30) % VIEW_H)
      c.globalAlpha = 0.6
      box(c, i % 3 ? '#ff8a2a' : '#ffd23a', x, y, 1, 1)
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  if (theme === 'grotto') {
    for (let i = 0; i < 10; i++) {
      const x = hash(i * 13) * VIEW_W
      const y = (hash(i * 17) * VIEW_H + t * 50) % VIEW_H
      c.globalAlpha = 0.5
      box(c, '#a8e8ff', x, y, 1, 2)
    }
    c.globalAlpha = 1
  }
  if (theme === 'crown') {
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 18; i++) {
      const x = (hash(i * 5) * VIEW_W + Math.sin(t * 0.4 + i) * 16 + VIEW_W) % VIEW_W
      const y = VIEW_H - ((hash(i * 9) * VIEW_H + t * 12) % VIEW_H)
      c.globalAlpha = 0.4 + Math.sin(t * 2 + i) * 0.3
      box(c, ['#e0a040', '#ff5a3c', '#b48cff', '#4cc8ff'][i % 4]!, x, y, 1, 1)
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  if (theme === 'town' || theme === 'world') {
    // Clouds' shadows drift over the land.
    c.globalAlpha = 0.08
    for (let i = 0; i < 3; i++) {
      const x = ((t * 8 + i * 140 - cam.x * 0.6) % (VIEW_W + 160) + VIEW_W + 160) % (VIEW_W + 160) - 80
      const y = ((i * 70 - cam.y * 0.6) % VIEW_H + VIEW_H) % VIEW_H
      c.fillStyle = '#000'
      c.beginPath()
      c.ellipse(x, y, 50, 20, 0, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
  }
}

/** A foe as it stands in the field (the bosses waiting). */
export function fieldFoe(id: keyof typeof FOES) {
  const foe = FOES[id]
  return foeSprite(foe.look, foe.colors, 0, 0.5)
}
