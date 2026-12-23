import { addPiece, at, type Coaster, COASTERS, type CoasterType, endOf, newCoaster, readTrack, type Sample, sample } from './coaster'
import { type Building, type Guest, ON_PATH, onMap, type Park, RIDES, type RideKind, type Scenery, type SceneryKind, SIZE, STAFF, type Staff, STALLS, type StallKind, tileIndex } from './park'
import { box, bubble, cyl, disc, face, flag, HH, HW, P, pen, person, pole, rider, seg, shadow, THOUGHT_ICON, top, ZPX } from './paint'
import { css, dot, ellipse, ellipseShade, line, mix, Pixels, poly, polyBlend, rect, rgb, shade } from './pixels'
import { diamond, drawRide, drawStall, type Rider } from './ridedraw'
import { cityStreet, drawGateStyle, drawThemed, house, rock } from './themedraw'

/**
 * Thrill Acres in pixel art: the land seen from above at an angle, painted pixel by pixel into a
 * small picture and blown up on the screen without smoothing. The grass, paths and water are
 * painted once and kept; trees, rides, coasters and people are painted over them each frame from
 * the back to the front, the rides turning, the trains running, the guests walking.
 */

// ── The view ─────────────────────────────────────────────────────────────────

/**
 * Where the camera is ([x], [y]: the world's pixel at the centre), how big a pixel is on the screen
 * ([zoom], in CSS pixels; [want] is where the wheel or pinch has got to), and the screen's size.
 */
export type View = { x: number; y: number; zoom: number; want: number; width: number; height: number; dpr: number }

/** Screen pixels to a picture pixel: whole numbers, so the pixels stay square and sharp, and two below one. */
const LEVELS = [0.5, 0.75, 1, 2, 3, 4, 5, 6]

export function fitView(width: number, height: number, dpr = 1): View {
  const level = Math.max(1, Math.round(dpr))
  // Over the land just inside the gate.
  const v: View = { x: -SIZE * HW * 0.2, y: SIZE * HH * 1.45, zoom: level / dpr, want: level / dpr, width, height, dpr }
  clampView(v)
  return v
}

export function project(v: View, x: number, y: number, z = 0): [number, number] {
  return [v.width / 2 + ((x - y) * HW - v.x) * v.zoom, v.height / 2 + ((x + y) * HH - z * ZPX - v.y) * v.zoom]
}

/** The tile under a point on the screen. */
export function tileAt(v: View, sx: number, sy: number): [number, number] {
  const wx = (sx - v.width / 2) / v.zoom + v.x
  const wy = (sy - v.height / 2) / v.zoom + v.y
  return [Math.floor((wx / HW + wy / HH) / 2), Math.floor((wy / HH - wx / HW) / 2)]
}

/** Keeps the camera over the park, and the zoom on a whole step. */
export function clampView(v: View) {
  const lo = LEVELS[0]! / v.dpr
  const hi = LEVELS.at(-1)! / v.dpr
  v.want = Math.max(lo, Math.min(hi, v.want))
  const want = v.want * v.dpr
  let best = LEVELS[0]!
  for (const level of LEVELS) if (Math.abs(Math.log(level / want)) < Math.abs(Math.log(best / want))) best = level
  v.zoom = best / v.dpr
  v.x = Math.max(-SIZE * HW, Math.min(SIZE * HW, v.x))
  v.y = Math.max(0, Math.min(SIZE * HH * 2, v.y))
}

/** One zoom step in or out. */
export function zoomStep(v: View, by: number) {
  const level = v.zoom * v.dpr
  const i = LEVELS.findIndex(l => Math.abs(l - level) < 1e-6)
  const next = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, (i < 0 ? 3 : i) + by))]!
  v.want = next / v.dpr
  clampView(v)
}

// ── Noise ────────────────────────────────────────────────────────────────────

function hash(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function smooth(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const u = fx * fx * (3 - 2 * fx)
  const w = fy * fy * (3 - 2 * fy)
  const a = hash(ix, iy)
  const b = hash(ix + 1, iy)
  const c = hash(ix, iy + 1)
  const d = hash(ix + 1, iy + 1)
  return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w
}

// ── The ground, painted once ─────────────────────────────────────────────────

const MARGIN = 220
const GX0 = -SIZE * HW - MARGIN
const GY0 = -MARGIN
const GW = SIZE * HW * 2 + MARGIN * 2
const GH = SIZE * HH * 2 + MARGIN * 2
const ground = new Pixels()
let groundKey = ''
/** The colour past the painted ground. */
let beyond = 0

const GRASS = [0x4c9a3a, 0x56a640, 0x60b046, 0x6aba4c, 0x48903a].map(rgb)
const WILD = [0x3e8030, 0x468a36, 0x3a7a2e, 0x50923a].map(rgb)
const PAVING = [0xcdb894, 0xc4ae88, 0xd6c29e, 0xbfa880].map(rgb)
const GROUT = rgb(0x9c8866)
const KERB = rgb(0xe8e0cc)
const KERB_DARK = rgb(0x8a8070)
const WATER = [0x2a6ec0, 0x3078c8, 0x3a86d4].map(rgb)
const FOAM = rgb(0xbfe4ff)
const BANK = rgb(0x6a5032)
const OUTSIDE = WILD[0]!
const SAND = [0xe8d4a0, 0xdcc690, 0xf0dcac, 0xd4bc84].map(rgb)
const DESERT = [0xd8a868, 0xcc9a5a, 0xe0b474, 0xc49050].map(rgb)
const PLANKS = [0xa87a4a, 0x9a6e40, 0xb4875a, 0x8e6438].map(rgb)
const COBBLE = [0xa8a4a0, 0x9a9690, 0xb8b4ae, 0x8e8a86].map(rgb)
const DIRT = [0xb08858, 0xa47c4e, 0xbc9464, 0x9c7448].map(rgb)
const ASPHALT = [0x4a4c54, 0x50525a, 0x464850].map(rgb)
const SIDEWALK = rgb(0x9a9a9e)

/** The tile, with its fraction, that a world pixel lies on. */
function tileOfPixel(ax: number, ay: number): [number, number] {
  return [(ax / HW + ay / HH) / 2, (ay / HH - ax / HW) / 2]
}

function paintGround(park: Park) {
  ground.resize(GW, GH)
  const d = ground.data
  const look = park.look
  beyond = look.surround === 'water' ? WATER[1]! : look.surround === 'desert' ? DESERT[0]! : look.surround === 'city' ? SIDEWALK : OUTSIDE
  // Beyond the map, the land goes on as its edge: the sea or lake where that is water, else what lies beyond the fence.
  const tileOf = (x: number, y: number) => {
    if (onMap(x, y)) return park.tiles[tileIndex(x, y)] === 'out' ? 'outside' : park.tiles[tileIndex(x, y)]!
    // Round a park in a lake, all is water but a causeway on from the gate.
    if (look.surround === 'water') return y >= SIZE && Math.abs(x - park.entrance.x) <= 3 && x >= 0 && x < SIZE ? 'outside' : 'water'
    const edge = park.tiles[tileIndex(Math.max(0, Math.min(SIZE - 1, x)), Math.max(0, Math.min(SIZE - 1, y)))]
    return edge === 'water' ? 'water' : 'outside'
  }
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const ax = gx + GX0
      const ay = gy + GY0
      const [tx, ty] = tileOfPixel(ax + 0.5, ay + 0.5)
      const ix = Math.floor(tx)
      const iy = Math.floor(ty)
      const fx = tx - ix
      const fy = ty - iy
      const tile = tileOf(ix, iy)
      const n = smooth(ax / 22, ay / 11) * 0.7 + hash(ax, ay) * 0.3
      let c: number
      if (tile === 'outside') {
        if (look.surround === 'desert') c = DESERT[Math.min(3, Math.floor(n * 4.2))]!
        else if (look.surround === 'city') {
          c = cityStreet(ix, iy) ? ASPHALT[Math.min(2, Math.floor(n * 3.2))]! : SIDEWALK
          if (cityStreet(ix, iy) && ((ix % 6) + 6) % 6 === 0 && Math.abs(fx - 0.5) < 0.04 && Math.floor(fy * 6) % 2) c = rgb(0xe8e0a0)
        } else c = WILD[Math.min(3, Math.floor(n * 4.2))]!
      } else if (tile === 'sand') {
        c = SAND[Math.min(3, Math.floor(n * 4.2))]!
        if (Math.sin(ax * 0.12 + ay * 0.3 + smooth(ax / 40, ay / 20) * 5) > 0.92) c = shade(c, 0.92)
        if (hash(ax * 5, ay * 3) > 0.99) c = rgb(0xffffff)
      } else if (tile === 'grass') {
        c = GRASS[Math.min(4, Math.floor(n * 4.6))]!
        // Tufts: a dark blade here and there, a light one.
        if (hash(ax * 3, ay * 7) > 0.985) c = rgb(0x3a7a2a)
        else if (hash(ax * 3, ay * 7 + 1) > 0.992) c = rgb(0x8ad05a)
      } else if (tile === 'path') {
        c = pavingAt(look.paving, ix, iy, fx, fy, ax, ay)
        const edge = 0.07
        if (fy < edge && tileOf(ix, iy - 1) !== 'path') c = KERB
        if (fx < edge && tileOf(ix - 1, iy) !== 'path') c = KERB
        if (fy > 1 - edge && tileOf(ix, iy + 1) !== 'path') c = KERB_DARK
        if (fx > 1 - edge && tileOf(ix + 1, iy) !== 'path') c = KERB_DARK
      } else {
        const wave = Math.sin(ax * 0.18 + ay * 0.5 + smooth(ax / 30, ay / 15) * 6)
        c = WATER[wave > 0.75 ? 2 : wave > -0.2 ? 1 : 0]!
        const land = (x: number, y: number) => tileOf(x, y) !== 'water'
        // Banks of earth at the far edges, foam at the near ones.
        const backY = fy < 0.12 && land(ix, iy - 1)
        const backX = fx < 0.12 && land(ix - 1, iy)
        if (backY || backX) c = (backY && fy < 0.05) || (backX && fx < 0.05) ? shade(BANK, 1.25) : BANK
        else if ((fy > 0.9 && land(ix, iy + 1)) || (fx > 0.9 && land(ix + 1, iy))) c = FOAM
      }
      d[gy * GW + gx] = c
    }
  }
  // Woods round the park, and its fence.
  const old = { px: pen.px, ox: pen.ox, oy: pen.oy, time: pen.time }
  pen.px = ground
  pen.ox = GX0
  pen.oy = GY0
  pen.time = 0
  const items: Item[] = []
  const reach = look.surround === 'city' ? 10 : 8
  for (let y = -reach; y < SIZE + reach; y++) for (let x = -reach; x < SIZE + reach; x++) {
    if (tileOf(x, y) !== 'outside') continue
    if (look.surround === 'city') {
      if (!cityStreet(x, y)) items.push({ depth: x + y + 1, draw: () => house(x, y) })
      continue
    }
    if (hash(x * 5 + 1, y * 3 + 2) < (look.surround === 'desert' ? 0.8 : 0.55)) continue
    const tx = x + 0.2 + hash(x, y + 9) * 0.6
    const ty = y + 0.2 + hash(x + 9, y) * 0.6
    const k = Math.floor(hash(x + 3, y + 5) * 1000)
    if (look.surround === 'desert') items.push({ depth: x + y + 1, draw: () => (k % 3 ? rock(x, y) : drawThemed('cactus', x, y, k)) })
    else items.push({ depth: tx + ty, draw: () => (k % 3 ? leafyTree(tx, ty, k, false) : pineTree(tx, ty, k)) })
  }
  // The fence: wherever the park's land meets what is beyond it, but at the gate.
  const wood = look.surround === 'city' ? rgb(0x2a2e36) : rgb(0x8a5a30)
  const gate = park.entrance
  const land = (x: number, y: number) => {
    const t = tileOf(x, y)
    return t !== 'outside' && t !== 'water'
  }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (!land(x, y)) continue
    const sides: [number, number, number, number, boolean][] = [
      [x, y, x + 1, y, tileOf(x, y - 1) === 'outside'],
      [x, y, x, y + 1, tileOf(x - 1, y) === 'outside'],
      [x, y + 1, x + 1, y + 1, tileOf(x, y + 1) === 'outside' && !(x === gate.x && y === gate.y)],
      [x + 1, y, x + 1, y + 1, tileOf(x + 1, y) === 'outside'],
    ]
    for (const [x0, y0, x1, y1, on] of sides) {
      if (!on) continue
      const mx = (x0 + x1) / 2
      const my = (y0 + y1) / 2
      items.push({ depth: x0 + y0 - 0.5, draw: () => fence(x0, y0, mx, my, wood) })
      items.push({ depth: mx + my - 0.5, draw: () => fence(mx, my, x1, y1, wood) })
    }
  }
  items.sort((a, b) => a.depth - b.depth)
  for (const item of items) item.draw()
  Object.assign(pen, old)
}

function fence(x0: number, y0: number, x1: number, y1: number, c: number) {
  pole(x0, y0, 0, 1.1, shade(c, 0.8), 2)
  seg(x0, y0, 0.9, x1, y1, 0.9, c)
  seg(x0, y0, 0.45, x1, y1, 0.45, shade(c, 0.85))
}

function groundKeyOf(park: Park) {
  let h = 0
  for (let k = 0; k < park.tiles.length; k++) h = (Math.imul(h, 31) + park.tiles[k]!.charCodeAt(0) * (k + 1)) | 0
  return `${park.seed}:${park.scenario}:${h}`
}

/** A path's surface at a point of its tile: paving stones, boards, cobbles or beaten earth. */
function pavingAt(paving: Park['look']['paving'], ix: number, iy: number, fx: number, fy: number, ax: number, ay: number): number {
  if (paving === 'planks') {
    // Boards across, gaps between, a nail at each end.
    const b = Math.floor(fy * 5)
    let c = PLANKS[Math.floor(hash(ix * 5 + b, iy) * 4)]!
    if (Math.abs(fy * 5 - Math.round(fy * 5)) < 0.1) c = rgb(0x5a3a20)
    else if (hash(ax, ay) > 0.9) c = shade(c, 0.9)
    if ((Math.abs(fx - 0.1) < 0.03 || Math.abs(fx - 0.9) < 0.03) && Math.abs((fy * 5) % 1 - 0.5) < 0.12) c = rgb(0x3a3a3a)
    return c
  }
  if (paving === 'cobble') {
    const sx = fx * 5 + (Math.floor(fy * 5) % 2) * 0.5
    const sy = fy * 5
    const cx = sx - Math.floor(sx) - 0.5
    const cy = sy - Math.floor(sy) - 0.5
    if (cx * cx + cy * cy * 2.2 > 0.2) return rgb(0x6a6660)
    const c = COBBLE[Math.floor(hash(Math.floor(sx) + ix * 7, Math.floor(sy) + iy * 7) * 4)]!
    return cx + cy < -0.35 ? shade(c, 1.15) : c
  }
  if (paving === 'dirt') {
    let c = DIRT[Math.floor(hash(ax >> 1, ay >> 1) * 4)]!
    if (Math.abs(fx - 0.3) < 0.04 || Math.abs(fx - 0.7) < 0.04) c = shade(c, 0.88)
    if (hash(ax * 3, ay * 5) > 0.985) c = rgb(0x8a8078)
    return c
  }
  // Paving stones, a third of a tile each way, grout between.
  const sx = Math.floor(fx * 3)
  const sy = Math.floor(fy * 3)
  let c = PAVING[Math.floor(hash(ix * 3 + sx, iy * 3 + sy) * 4)]!
  const gxEdge = Math.abs(fx * 3 - Math.round(fx * 3)) < 0.06
  const gyEdge = Math.abs(fy * 3 - Math.round(fy * 3)) < 0.12
  if (gxEdge || gyEdge) c = GROUT
  if (hash(ax, ay) > 0.93) c = shade(c, 0.93)
  return c
}

// ── Trees and the rest of the scenery ────────────────────────────────────────

function leafyTree(x: number, y: number, k: number, sway = true) {
  const px = pen.px
  shadow(x + 0.15, y + 0.15, 0.36, 0.74)
  pole(x, y, 0, 2.4, rgb(0x6b4426), 2)
  const wob = sway ? Math.round(Math.sin(pen.time * 1.3 + k) * 0.7) : 0
  const greens = k % 4 === 0 ? [0x2e6e2a, 0x3e8a35, 0x5aa84a, 0x86c862] : k % 4 === 1 ? [0x3a6e22, 0x4e8a2a, 0x6aa83a, 0x9ac85a] : [0x2a6a3a, 0x3a8448, 0x52a05a, 0x7ec07a]
  const [sx, sy] = P(x, y, 4.2)
  const big = 8 + (k % 3)
  ellipse(px, sx + wob, sy + 2, big, big * 0.8, rgb(greens[0]!))
  ellipse(px, sx - 2 + wob, sy, big - 2, big * 0.7, rgb(greens[1]!))
  ellipse(px, sx - 3 + wob, sy - 2, big - 5, big * 0.5, rgb(greens[2]!))
  for (let n = 0; n < 9; n++) {
    const a = hash(k, n)
    const b = hash(n, k)
    dot(px, sx - big + 2 + a * (big * 1.6) + wob, sy - big * 0.6 + b * big * 1.1, rgb(n % 3 ? greens[3]! : greens[0]!))
  }
}

function pineTree(x: number, y: number, k: number) {
  const px = pen.px
  shadow(x + 0.12, y + 0.12, 0.3, 0.74)
  pole(x, y, 0, 1.4, rgb(0x5a3a20), 2)
  const tall = 1 + (k % 3) * 0.12
  for (let t = 0; t < 3; t++) {
    const [ax, ay] = P(x, y, (2.6 + t * 1.7 + 2.1) * tall)
    const [, by] = P(x, y, (0.9 + t * 1.7) * tall)
    const half = 9 - t * 2
    poly(px, [ax, ay, ax - half, by, ax, by + 2], rgb(0x3a8040))
    poly(px, [ax, ay, ax + half, by, ax, by + 2], rgb(0x245a2c))
    dot(px, ax - 2, by - 2, rgb(0x5aa05a))
  }
}

const WALLED = new Set<string>(['wall', 'turret'])
/** The kind of scenery on each tile of the park being painted, for walls to see which way they run. */
let sceneryAt: Map<number, string> = new Map()
const sceneryKindAt = (x: number, y: number) => sceneryAt.get(tileIndex(x, y)) ?? ''

function drawScenery(s: Scenery) {
  const cx = s.x + 0.5
  const cy = s.y + 0.5
  const px = pen.px
  switch (s.kind) {
    case 'tree':
      leafyTree(cx, cy, s.id)
      break
    case 'pine':
      pineTree(cx, cy, s.id)
      break
    case 'flowers': {
      top(s.x + 0.12, s.y + 0.12, s.x + 0.88, s.y + 0.88, 0.05, rgb(0x6a4a2a))
      top(s.x + 0.18, s.y + 0.18, s.x + 0.82, s.y + 0.82, 0.06, rgb(0x7a5632))
      const colors = [0xff6b9a, 0xffd23f, 0xffffff, 0x9b7bff, 0xff7a3a].map(rgb)
      for (let k = 0; k < 14; k++) {
        const [sx, sy] = P(s.x + 0.22 + hash(s.id, k) * 0.56, s.y + 0.22 + hash(k, s.id) * 0.56, 0.1)
        dot(px, sx, sy, rgb(0x3a8a2a))
        dot(px, sx, sy - 1, rgb(0x3a8a2a))
        const c = colors[(s.id + k) % colors.length]!
        dot(px, sx, sy - 2, c)
        dot(px, sx - 1, sy - 2, shade(c, 0.85))
        dot(px, sx + 1, sy - 2, shade(c, 0.85))
        dot(px, sx, sy - 3, shade(c, 1.15))
      }
      break
    }
    case 'bench': {
      const wood = rgb(0xa8743a)
      pole(cx - 0.25, cy - 0.05, 0, 0.5, rgb(0x3a3a42))
      pole(cx + 0.25, cy - 0.05, 0, 0.5, rgb(0x3a3a42))
      box(cx - 0.3, cy - 0.12, cx + 0.3, cy + 0.1, 0.45, 0.6, wood, false)
      box(cx - 0.3, cy - 0.14, cx + 0.3, cy - 0.08, 0.6, 1.15, shade(wood, 0.9), false)
      break
    }
    case 'bin':
      cyl(cx + 0.3, cy + 0.3, 0.1, 0, 0.9, rgb(0x4a6a4a))
      disc(cx + 0.3, cy + 0.3, 0.11, 0.95, rgb(0x2a3a2a))
      break
    case 'lamp': {
      pole(cx + 0.3, cy - 0.3, 0, 3.4, rgb(0x2a2e36), 1)
      const [sx, sy] = P(cx + 0.3, cy - 0.3, 3.6)
      rect(px, sx - 1, sy - 2, 3, 3, rgb(0xfff0b0))
      rect(px, sx - 2, sy - 3, 5, 1, rgb(0x2a2e36))
      dot(px, sx, sy + 1, rgb(0x2a2e36))
      break
    }
    case 'fountain': {
      cyl(cx, cy, 0.44, 0, 0.5, rgb(0xc0c4cc))
      disc(cx, cy, 0.36, 0.5, rgb(0x4a98e0))
      const [wx, wy] = P(cx, cy, 0.5)
      for (let k = 0; k < 5; k++) dot(px, wx - 6 + hash(k, Math.floor(pen.time * 4)) * 12, wy - 2 + hash(Math.floor(pen.time * 4), k) * 4, FOAM)
      cyl(cx, cy, 0.06, 0.5, 1.4, rgb(0xc0c4cc))
      // Jets: drops thrown up and out, falling back.
      for (let k = 0; k < 24; k++) {
        const u = (pen.time * 0.8 + k / 24) % 1
        const a = (k * Math.PI * 2) / 8
        const r = u * 0.3
        const z = 1.4 + u * 3.2 - u * u * 3.8
        const [sx, sy] = P(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z)
        dot(px, sx, sy, k % 3 ? rgb(0xcfeaff) : rgb(0xffffff))
      }
      break
    }
    default: {
      const walled = (x: number, y: number) => onMap(x, y) && WALLED.has(sceneryKindAt(x, y))
      drawThemed(s.kind, s.x, s.y, s.id, walled(s.x, s.y - 1) || walled(s.x, s.y + 1) ? 'y' : 'x')
      break
    }
    case 'hedge': {
      box(s.x + 0.06, s.y + 0.06, s.x + 0.94, s.y + 0.94, 0, 1.1, rgb(0x3c8a3a), false)
      for (let k = 0; k < 26; k++) {
        const [sx, sy] = P(s.x + 0.1 + hash(s.id, k) * 0.8, s.y + 0.1 + hash(k, s.id + 1) * 0.8, 1.1)
        dot(px, sx, sy, k % 2 ? rgb(0x5aaa4a) : rgb(0x2a6a2a))
      }
      for (let k = 0; k < 14; k++) {
        const [sx, sy] = P(s.x + 0.08 + hash(s.id + 2, k) * 0.86, s.y + 0.94, 0.1 + hash(k, s.id + 3) * 0.9)
        dot(px, sx, sy, rgb(0x2e702e))
      }
      break
    }
  }
}

// ── Coasters ─────────────────────────────────────────────────────────────────

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const addV = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]]
const dotV = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** Metres in the world (x and y four to a tile) to a point drawn. */
const PM = (m: V3) => P(m[0] / 4, m[1] / 4, m[2])
/** Toward the eye, and toward the light. */
const VIEW: V3 = norm([1, 1, 1.25])
const LIGHT_DIR: V3 = norm([-0.6, 0.3, 1])

/** A box in any direction: [f] forward, [l] to the side, [u] up, and half its size along each. */
function orientedBox(c: V3, f: V3, l: V3, u: V3, hf: number, hl: number, hu: number, color: number, topColor = color) {
  const faces: [V3, V3, number, V3, number, V3, number][] = [
    [u, f, hf, l, hl, u, hu], [neg(u), f, hf, l, hl, u, hu], [f, u, hu, l, hl, f, hf], [neg(f), u, hu, l, hl, f, hf], [l, f, hf, u, hu, l, hl], [neg(l), f, hf, u, hu, l, hl],
  ]
  for (const [n, a, ha, b, hb, , h] of faces) {
    if (dotV(n, VIEW) <= 0) continue
    const mid = addV(c, n, h)
    const corners = [addV(addV(mid, a, ha), b, hb), addV(addV(mid, a, ha), b, -hb), addV(addV(mid, a, -ha), b, -hb), addV(addV(mid, a, -ha), b, hb)]
    const light = 0.72 + 0.38 * Math.max(0, dotV(n, LIGHT_DIR))
    const pts: number[] = []
    for (const m of corners) pts.push(...PM(m))
    poly(pen.px, pts, shade(n === u ? topColor : color, light))
  }
}

const carLength = (type: CoasterType) => (COASTERS[type].look.mouse ? 2.4 : 1.8)

/** Where on the track the train's cars are: their middles, front car first. */
export function carPlaces(coaster: Coaster): number[] {
  const spec = COASTERS[coaster.type]
  const len = carLength(coaster.type)
  return Array.from({ length: spec.cars }, (_, k) => coaster.train.s + 0.8 + (spec.cars - k - 0.5) * len)
}

type Item = { depth: number; draw: () => void }
type Look = (typeof COASTERS)[CoasterType]['look']

function drawCoaster(b: Building, add: (depth: number, draw: () => void) => void, riders: Rider[], selected: boolean, building: boolean, ghost?: Scene['ghost']) {
  const coaster = b.coaster!
  const spec = COASTERS[coaster.type]
  const look = spec.look
  const path = coaster.path ?? sample(coaster)
  const n = path.length
  const blink = selected && Math.floor(pen.time * 3) % 2 === 0
  const rail = blink ? mix(rgb(look.rail), rgb(0xffffff), 0.55) : rgb(look.rail)
  const tie = rgb(look.tie)
  const support = rgb(look.support)
  const hang = !!look.hangs
  const railZ = (h: number) => (hang ? h + 2.6 : h + 0.4)
  // The station: a platform, posts and a roof.
  const roofZ = hang ? 5.4 : 3.8
  const roofColor = look.mine ? rgb(0x6a4426) : rgb(look.car)
  const post = look.mine ? rgb(0x6a4426) : rgb(0x7a7e86)
  for (const p of coaster.pieces.slice(0, 3)) {
    add(p.x + p.y + 0.85, () => {
      box(p.x + 0.04, p.y + 0.04, p.x + 0.96, p.y + 0.96, 0, 0.35, look.mine ? rgb(0x8a6a4a) : rgb(0xb8b0a0), false)
      pole(p.x + 0.08, p.y + 0.08, 0.35, roofZ, post, 2)
    })
    add(p.x + p.y + 1.7, () => {
      pole(p.x + 0.92, p.y + 0.92, 0.35, roofZ, post, 2)
      box(p.x - 0.02, p.y - 0.02, p.x + 1.02, p.y + 1.02, roofZ, roofZ + 0.35, roofColor)
      for (let k = 0; k < 4; k++) seg(p.x + 0.05 + k * 0.25, p.y + 1.02, roofZ + 0.18, p.x + 0.15 + k * 0.25, p.y + 1.02, roofZ + 0.18, look.mine ? shade(roofColor, 0.7) : rgb(look.trim))
    })
  }
  // The track, a piece a metre.
  for (let i = 0; i < n - (coaster.closed ? 0 : 1); i++) {
    const a = path[i]!
    const c = path[(i + 1) % n]!
    const dx = c.x - a.x
    const dy = c.y - a.y
    const len = Math.hypot(dx, dy) || 1
    // Across the rails: square to the heading, steady through a loop, tipped by the bank.
    const nx = a.loop !== undefined ? -a.dy * 0.1 : (-dy / len) * 0.1
    const ny = a.loop !== undefined ? a.dx * 0.1 : (dx / len) * 0.1
    const az = railZ(a.h)
    const cz = railZ(c.h)
    add(a.x + a.y + 0.4 + (a.h > 0 ? 0.25 : 0), () => {
      drawSupport(a, i, path, nx, ny, az, look, support)
      drawRails(a, c, nx, ny, az, cz, look, rail, tie, i)
      if (a.chain) seg(a.x, a.y, az + 0.02, c.x, c.y, cz + 0.02, (Math.floor(pen.clock * 10) + i) % 2 ? rgb(0x3a3a42) : rgb(0x9a9ea6))
      if (a.launch) {
        const [sx, sy] = P(a.x, a.y, az + 0.04)
        dot(pen.px, sx, sy, (i + Math.floor(pen.time * 16)) % 3 ? rgb(0xc0c8d8) : rgb(0xff4ad8))
      }
    })
  }
  // The train.
  if (coaster.closed && coaster.path) {
    const thrill = coaster.train.state === 'running' && coaster.train.v > 9
    carPlaces(coaster).forEach((s, k) => {
      const here = at(path, s)
      const fore = at(path, s + 0.6)
      const aft = at(path, s - 0.6)
      add(here.x + here.y + 0.6 + (here.h > 0 ? 0.3 : 0), () => drawCar(coaster.type, k, here, fore, aft, riders.slice(k * spec.seats, (k + 1) * spec.seats), thrill || here.slope < -0.3 || here.loop !== undefined))
    })
  }
  // Where the next piece goes, while it is built.
  if (building && !coaster.closed) {
    const end = endOf(coaster)
    add(end.x + end.y + 2, () => {
      const pulse = Math.floor(pen.time * 4) % 2 ? rgb(0xffe650) : rgb(0xffffff)
      const pts = diamond(end.x, end.y, end.h)
      polyBlend(pen.px, pts, rgb(0xffe650), 0.3)
      outline(pts, pulse)
      const [ddx, ddy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][end.dir]!
      seg(end.x + 0.5 - ddx! * 0.3, end.y + 0.5 - ddy! * 0.3, end.h + 0.4, end.x + 0.5 + ddx! * 0.35, end.y + 0.5 + ddy! * 0.35, end.h + 0.4, pulse, 3)
      if (end.h > 0) pole(end.x + 0.5, end.y + 0.5, 0, end.h, rgb(0xffe650))
    })
    // The piece pointed at in the builder, see-through: yellow where it fits, red where it does not.
    if (ghost) {
      const color = ghost.ok ? rgb(0xffe650) : rgb(0xff4a4a)
      const g = ghost.samples
      for (let i = 0; i + 1 < g.length; i++) {
        const a = g[i]!
        const c = g[i + 1]!
        const len = Math.hypot(c.x - a.x, c.y - a.y) || 1
        const nx = a.loop !== undefined ? -a.dy * 0.1 : (-(c.y - a.y) / len) * 0.1
        const ny = a.loop !== undefined ? a.dx * 0.1 : ((c.x - a.x) / len) * 0.1
        add(a.x + a.y + 1.2 + (a.h > 0 ? 0.25 : 0), () => {
          drawRails(a, c, nx, ny, railZ(a.h), railZ(c.h), { ...look, spine: undefined, wood: false }, color, shade(color, 0.6), i)
          if (i % 6 === 0 && a.h > 0.5) pole(a.x, a.y, 0, railZ(a.h) - 0.3, shade(color, 0.7))
        })
      }
    }
  }
}

/**
 * Two rails from sample [a] to [c], their sleepers and spine, rolled by the bank: the rail on the
 * outside of a banked turn rides high. [nx, ny] is half the gauge across, in tiles.
 */
function drawRails(a: Sample, c: Sample, nx: number, ny: number, az: number, cz: number, look: Look, rail: number, tie: number, i: number) {
  const ca = Math.cos(a.roll)
  const sa = Math.sin(a.roll) * 0.4
  const cc = Math.cos(c.roll)
  const sc = Math.sin(c.roll) * 0.4
  // To the right (+n) and left (−n) of the middle: the right drops when it banks right.
  const ra = [a.x + nx * ca, a.y + ny * ca, az - sa] as const
  const la = [a.x - nx * ca, a.y - ny * ca, az + sa] as const
  const rc = [c.x + nx * cc, c.y + ny * cc, cz - sc] as const
  const lc = [c.x - nx * cc, c.y - ny * cc, cz + sc] as const
  if (look.wood || i % 2 === 0) seg(a.x + nx * 1.7 * ca, a.y + ny * 1.7 * ca, az - 0.08 - sa * 1.7, a.x - nx * 1.7 * ca, a.y - ny * 1.7 * ca, az - 0.08 + sa * 1.7, tie, look.wood ? 2 : 1)
  if (look.spine !== undefined) {
    // The spine hangs under the rails, on the side away from the riders.
    const down = 0.28
    const sx0 = a.x - nx * Math.sin(a.roll) * 0.7
    const sy0 = a.y - ny * Math.sin(a.roll) * 0.7
    const sx1 = c.x - nx * Math.sin(c.roll) * 0.7
    const sy1 = c.y - ny * Math.sin(c.roll) * 0.7
    seg(sx0, sy0, az - down * ca, sx1, sy1, cz - down * cc, shade(rgb(look.spine), 0.62), 4)
    seg(sx0, sy0, az - down * ca + 0.06, sx1, sy1, cz - down * cc + 0.06, rgb(look.spine), 2)
  }
  // Each rail a tube: its dark underside, then its lit top.
  seg(ra[0], ra[1], ra[2] - 0.12, rc[0], rc[1], rc[2] - 0.12, shade(rail, 0.5))
  seg(la[0], la[1], la[2] - 0.12, lc[0], lc[1], lc[2] - 0.12, shade(rail, 0.6))
  seg(ra[0], ra[1], ra[2], rc[0], rc[1], rc[2], shade(rail, 0.85))
  seg(la[0], la[1], la[2], lc[0], lc[1], lc[2], rail)
}

function outline(pts: number[], c: number) {
  for (let k = 0; k < 4; k++) line(pen.px, pts[k * 2]!, pts[k * 2 + 1]!, pts[((k + 1) % 4) * 2]!, pts[((k + 1) % 4) * 2 + 1]!, c)
}

function drawSupport(a: Sample, i: number, path: Sample[], nx: number, ny: number, az: number, look: Look, support: number) {
  if (a.station) return
  // A loop stands on its own, but for a strut at its bottom.
  if (a.loop !== undefined && !(Math.abs(Math.sin(a.loop)) < 0.2 && Math.cos(a.loop) > 0)) return
  if (look.wood) {
    // A bent every three metres: two legs, ledgers across every two metres, crossed between them.
    if (i % 3 || a.h < 0.6) return
    for (const side of [1, -1]) pole(a.x + nx * 2.4 * side, a.y + ny * 2.4 * side, 0, az - 0.1, support, 2)
    let low = 0
    for (let z = 2; z < az - 0.4; z += 2) {
      seg(a.x + nx * 2.4, a.y + ny * 2.4, z, a.x - nx * 2.4, a.y - ny * 2.4, z, shade(support, 0.85))
      seg(a.x + nx * 2.4, a.y + ny * 2.4, low, a.x - nx * 2.4, a.y - ny * 2.4, z, shade(support, 0.7))
      low = z
    }
    // Crossed braces back to the bent before.
    const back = path[(i - 3 + path.length) % path.length]!
    if (back.h > 0.6 && back.loop === undefined) {
      const bz = back.h + 0.3
      seg(a.x - nx * 2.4, a.y - ny * 2.4, 0.2, back.x - nx * 2.4, back.y - ny * 2.4, bz, shade(support, 0.75))
      seg(back.x - nx * 2.4, back.y - ny * 2.4, 0.2, a.x - nx * 2.4, a.y - ny * 2.4, az - 0.2, shade(support, 0.75))
    }
    return
  }
  // Steel coasters stand on tube columns every eight metres or so, on concrete footings, a
  // saddle across under the track; a tall stretch on two columns splayed apart.
  if (i % 8 || a.h < 0.5) return
  const w = look.mouse ? 2 : 4
  const footing = (x: number, y: number) => {
    const [fx, fy] = P(x, y, 0)
    rect(pen.px, fx - 3, fy - 1, 7, 3, rgb(0x9a9ea6))
    rect(pen.px, fx - 3, fy + 2, 7, 1, rgb(0x6a6e76))
  }
  if (look.hangs) {
    // A column beside the track and an arm out over it.
    const ox = a.x + nx * 5
    const oy = a.y + ny * 5
    footing(ox, oy)
    pole(ox, oy, 0, az + 0.8, support, w)
    seg(ox, oy, az + 0.8, a.x, a.y, az + 0.4, support, 3)
    seg(ox, oy, az + 0.8, a.x, a.y, az + 0.4, shade(support, 0.7), 1)
    return
  }
  const top = az - 0.35
  if (a.h > 18 && !look.mouse) {
    for (const side of [1, -1]) {
      const gx = a.x + nx * 7 * side
      const gy = a.y + ny * 7 * side
      footing(gx, gy)
      seg(gx, gy, 0, a.x + nx * side, a.y + ny * side, top, shade(support, 0.72), 4)
      seg(gx, gy, 0, a.x + nx * side, a.y + ny * side, top, support, 2)
    }
    for (let z = 6; z < top - 3; z += 8) {
      const f = 1 - z / top
      seg(a.x + nx * 7 * f, a.y + ny * 7 * f, z, a.x - nx * 7 * f, a.y - ny * 7 * f, z, shade(support, 0.8), 2)
    }
  } else {
    footing(a.x, a.y)
    pole(a.x, a.y, 0, top, support, w)
  }
  const roll = Math.sin(a.roll) * 0.4
  seg(a.x + nx * 1.6, a.y + ny * 1.6, top - roll * 1.6, a.x - nx * 1.6, a.y - ny * 1.6, top + roll * 1.6, shade(support, 0.8), 2)
}

function drawCar(type: CoasterType, k: number, here: Sample, fore: Sample, aft: Sample, riders: Rider[], arms: boolean) {
  const look = COASTERS[type].look
  const hang = !!look.hangs
  const m = (s: Sample): V3 => [s.x * 4, s.y * 4, hang ? s.h + 2.6 : s.h + 0.4]
  const f = norm(sub(m(fore), m(aft)))
  const flatL = norm([-here.dy, here.dx, 0])
  let flatU = norm(cross(f, flatL))
  if (!Number.isFinite(flatU[0])) flatU = [0, 0, 1]
  // Rolled with the track: banked into a turn, over in a corkscrew.
  const ca = Math.cos(here.roll)
  const sa = Math.sin(here.roll)
  const l = norm(addV([flatL[0] * ca, flatL[1] * ca, flatL[2] * ca], flatU, -sa))
  const u = norm(addV([flatU[0] * ca, flatU[1] * ca, flatU[2] * ca], flatL, sa))
  const len = carLength(type)
  const hf = len * 0.42
  const hl = look.mouse ? 0.7 : 0.6
  const hu = 0.32
  const c = hang ? addV(m(here), u, -1.5) : addV(m(here), u, 0.42)
  const color = k === 0 && look.mine ? rgb(0x3a3a42) : rgb(look.car)
  const px = pen.px
  if (hang) {
    // Hung from the rail by a post.
    const [ax, ay] = PM(addV(m(here), u, -0.1))
    const [bx, by] = PM(addV(c, u, hu))
    line(px, ax, ay, bx, by, rgb(0x5a5e66), 2)
  }
  orientedBox(c, f, l, u, hf, hl, hu, color, look.mine ? shade(color, 0.7) : color)
  // A stripe of trim along its side.
  const side = addV(addV(c, l, hl + 0.01), u, 0.05)
  const [s0x, s0y] = PM(addV(side, f, -hf))
  const [s1x, s1y] = PM(addV(side, f, hf))
  line(px, s0x, s0y, s1x, s1y, rgb(look.trim))
  if (k === 0) {
    // The front car's face: a mouse's ears, a little engine's stack, a caterpillar's eyes.
    const nose = addV(addV(c, f, hf), u, hu)
    const [nx, ny] = PM(nose)
    if (look.mouse) {
      for (const s of [0.4, -0.4]) {
        const [ex, ey] = PM(addV(addV(nose, l, s), u, 0.4))
        ellipse(px, ex, ey, 2, 2, rgb(0x30303a))
      }
    } else if (look.mine) {
      const [tx, ty] = PM(addV(nose, u, 0.9))
      line(px, nx, ny, tx, ty, rgb(0x22252c), 2)
      if (Math.floor(pen.time * 3) % 2) dot(px, tx, ty - 2, rgb(0xb0b0b8))
    } else if (type === 'family') {
      dot(px, nx - 1, ny - 1, rgb(0xffffff))
      dot(px, nx + 1, ny - 1, rgb(0xffffff))
      dot(px, nx - 1, ny, rgb(0x22201e))
      dot(px, nx + 1, ny, rgb(0x22201e))
    }
  }
  // Riders, two by two.
  const upright = u[2] > -0.2
  const rows = Math.max(1, Math.ceil(COASTERS[type].seats / 2))
  riders.forEach((who, i) => {
    const row = Math.floor(i / 2)
    const along = rows === 1 ? 0 : (row / (rows - 1) - 0.5) * hf * 1.2
    const head = addV(addV(addV(c, u, hang ? -hu - 0.1 : hu + 0.05), f, along), l, i % 2 ? 0.28 : -0.28)
    const [sx, sy] = PM(head)
    if (hang) {
      // Seats under the car, feet dangling.
      dot(px, sx, sy - 1, rgb(0xf2c79a))
      dot(px, sx, sy + 1, who.shirt)
      dot(px, sx, sy + 3, rgb(0x2a3a6a))
      dot(px, sx, sy + 4, rgb(0x22201e))
    } else if (upright) rider(sx, sy, who.id, who.shirt, arms)
    else {
      dot(px, sx, sy, who.shirt)
      dot(px, sx, sy + 1, rgb(0xf2c79a))
      dot(px, sx, sy + 2, rgb(0x2a1e16))
    }
  })
}

// ── People ───────────────────────────────────────────────────────────────────

const STAFF_HAT: Record<string, number> = { handyman: rgb(0x2a8a4a), mechanic: rgb(0x2a5ab0) }

/** Which way someone walking from one tile to the next faces on the screen. */
function facing(dx: number, dy: number) {
  // Down the screen is toward the eye; left on the screen is −x or +y.
  return { away: dx < 0 || dy < 0, flip: dy > 0 || dx < 0 }
}

function drawGuest(g: Guest, gx: number, gy: number, thoughts: boolean) {
  const [sx, sy] = P(gx, gy)
  const w = facing(g.tx - g.x, g.ty - g.y)
  const pose = g.state === 'sitting' ? 'sit' : g.state === 'queueing' ? 'stand' : 'walk'
  const frame = pose === 'walk' ? Math.floor(g.along * 8) % 4 : 0
  person(sx, sy, g.id, css(g.shirt), { pose, frame, away: w.away && pose === 'walk', flip: w.flip })
  const px = pen.px
  if (g.balloon) {
    const bob = Math.round(Math.sin(pen.time * 2 + g.id))
    const hand = w.flip ? -3 : 3
    line(px, sx + hand, sy - 8, sx + hand + 1, sy - 18 + bob, rgb(0xdddddd))
    const c = css(g.balloon)
    ellipse(px, sx + hand + 1, sy - 21 + bob, 2, 3, c)
    dot(px, sx + hand, sy - 22 + bob, shade(c, 1.4))
  }
  if (thoughts && g.thought) bubble(sx, sy - 15, THOUGHT_ICON[g.thought.icon] ?? 'lost')
}

function drawStaff(s: Staff) {
  const gx = s.x + (s.tx - s.x) * s.along + 0.5
  const gy = s.y + (s.ty - s.y) * s.along + 0.5
  const [sx, sy] = P(gx, gy)
  const w = facing(s.tx - s.x, s.ty - s.y)
  const working = s.work > 0
  const frame = working ? Math.floor(pen.time * 6) % 4 : Math.floor(s.along * 8) % 4
  const shirt = css(STAFF[s.kind].color)
  const px = pen.px
  if (s.kind === 'entertainer') {
    // A panda suit: a big round head, black ears and eyes, waving.
    person(sx, sy, s.id, rgb(0x22252c), { pose: frame % 2 ? 'wave' : 'walk', frame, away: false, flip: w.flip, pants: rgb(0x22252c), skin: rgb(0xffffff), hair: rgb(0xffffff), hat: rgb(0xffffff) })
    ellipse(px, sx, sy - 14, 3, 3, rgb(0xffffff))
    dot(px, sx - 3, sy - 17, rgb(0x22252c))
    dot(px, sx + 3, sy - 17, rgb(0x22252c))
    dot(px, sx - 1, sy - 14, rgb(0x22252c))
    dot(px, sx + 1, sy - 14, rgb(0x22252c))
    return
  }
  person(sx, sy, s.id, shirt, { pose: working ? 'stand' : 'walk', frame, away: w.away && !working, flip: w.flip, hat: STAFF_HAT[s.kind], pants: shade(shirt, 0.6) })
  if (s.kind === 'handyman') {
    // A broom, swept back and forth over the litter.
    const swing = working ? [-2, 0, 2, 0][frame]! : 0
    const hx = sx + (w.flip ? -3 : 3)
    line(px, hx, sy - 8, hx + swing + (w.flip ? -2 : 2), sy - 1, rgb(0x8a5a30))
    rect(px, hx + swing + (w.flip ? -4 : 1), sy - 1, 4, 1, rgb(0xe0c050))
  } else if (working) {
    // A spanner going, sparks flying.
    const hx = sx + (w.flip ? -4 : 4)
    line(px, hx, sy - 9 + (frame % 2), hx + (w.flip ? -2 : 2), sy - 11 + (frame % 2) * 2, rgb(0xa0a4ac))
    if (frame % 2) {
      dot(px, hx + (w.flip ? -3 : 3), sy - 12, rgb(0xfff2a0))
      dot(px, hx + (w.flip ? -4 : 4), sy - 11, rgb(0xffffff))
    }
  }
}

// ── The whole picture ────────────────────────────────────────────────────────

export type Preview = { tiles: { x: number; y: number }[]; ok: boolean }

export type Scene = {
  park: Park
  view: View
  /** Seconds, for water and lights; the park's clock moves the rides. */
  time: number
  preview?: Preview
  selected?: number
  /** The coaster being built, to show where its next piece goes. */
  building?: Building
  /** The piece the builder points at, as it would lie, and whether it can go there. */
  ghost?: { samples: Sample[]; ok: boolean }
  thoughts: boolean
}

const picture = new Pixels()
let canvas: HTMLCanvasElement | undefined

export function drawPark(ctx: CanvasRenderingContext2D, scene: Scene) {
  const v = scene.view
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  const s = v.zoom * v.dpr
  const bw = Math.ceil(W / s) + 2
  const bh = Math.ceil(H / s) + 2
  const ox = Math.floor(v.x - W / 2 / s)
  const oy = Math.floor(v.y - H / 2 / s)
  picture.resize(bw, bh)
  paintPark(picture, scene, ox, oy)
  // Onto the screen, each picture pixel a square of screen pixels.
  if (!canvas) canvas = document.createElement('canvas')
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw
    canvas.height = bh
  }
  if (picture.image) canvas.getContext('2d')?.putImageData(picture.image, 0, 0)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = s < 1
  const fx = (ox - (v.x - W / 2 / s)) * s
  const fy = (oy - (v.y - H / 2 / s)) * s
  ctx.drawImage(canvas, 0, 0, bw, bh, Math.round(fx), Math.round(fy), bw * s, bh * s)
  ctx.restore()
}

/** Paints the park into [px], whose corner is the world's pixel (ox, oy). */
export function paintPark(px: Pixels, scene: Scene, ox: number, oy: number) {
  const park = scene.park
  const bw = px.w
  const bh = px.h
  pen.px = px
  pen.ox = ox
  pen.oy = oy
  pen.time = scene.time
  pen.clock = park.clock

  // The ground, from the kept picture.
  const key = groundKeyOf(park)
  if (key !== groundKey) {
    paintGround(park)
    groundKey = key
  }
  const d = px.data
  for (let y = 0; y < bh; y++) {
    const gy = oy + y - GY0
    const row = y * bw
    if (gy < 0 || gy >= GH) {
      d.fill(beyond, row, row + bw)
      continue
    }
    const gx0 = ox - GX0
    const from = Math.max(0, -gx0)
    const to = Math.min(bw, GW - gx0)
    if (from > 0) d.fill(beyond, row, row + Math.min(bw, from))
    if (to < bw) d.fill(beyond, row + Math.max(0, to), row + bw)
    if (to > from) d.set(ground.data.subarray(gy * GW + gx0 + from, gy * GW + gx0 + to), row + from)
  }
  drawGroundLife(park)

  const items: Item[] = []
  const add = (depth: number, draw: () => void) => items.push({ depth, draw })
  const guests = new Map<number, Guest>()
  for (const g of park.guests) guests.set(g.id, g)
  const ridersOf = (b: Building): Rider[] => b.riding.map(id => guests.get(id)).filter((g): g is Guest => !!g).map(g => ({ id: g.id, shirt: css(g.shirt) }))

  sceneryAt = new Map(park.scenery.map(sc => [tileIndex(sc.x, sc.y), sc.kind]))
  for (const sc of park.scenery) add(sc.x + sc.y + (ON_PATH.includes(sc.kind) ? 0.6 : 1), () => drawScenery(sc))

  for (const b of park.buildings) {
    if (b.coaster) {
      drawCoaster(b, add, ridersOf(b), b.id === scene.selected, scene.building === b, scene.building === b ? scene.ghost : undefined)
      if (b.broken || (!b.open && b.coaster.closed) || !b.door) add(b.x + b.y + 3, () => status(b, b.x + 0.5, b.y + 0.5, 6))
    } else {
      const cx = b.x + b.w / 2
      const cy = b.y + b.d / 2
      add(b.x + b.w - 1 + b.y + b.d - 1 + 1.2, () => {
        if (b.kind in STALLS) drawStall(b)
        else drawRide(b, ridersOf(b))
        status(b, cx, cy, b.kind in STALLS ? 5 : 9)
      })
    }
    if (b.id === scene.selected) add(1e5, () => ants(b))
  }

  // People.
  const queued = new Map<number, number>()
  for (const g of park.guests) {
    if (g.state === 'riding' || g.state === 'gone') continue
    let gx = g.x + (g.tx - g.x) * g.along
    let gy = g.y + (g.ty - g.y) * g.along
    if (g.state === 'queueing') {
      const k = queued.get(g.goal ?? 0) ?? 0
      queued.set(g.goal ?? 0, k + 1)
      if (k > 8) continue
      gx = g.x + 0.2 + (k % 3) * 0.3
      gy = g.y + 0.2 + Math.floor(k / 3) * 0.3
    } else if (g.state === 'sitting') {
      gx = g.x + 0.5
      gy = g.y + 0.42
    } else {
      const side = (((g.id * 7) % 5) - 2) * 0.09
      gx += 0.5 + side * Math.abs(g.ty - g.y)
      gy += 0.5 + side * Math.abs(g.tx - g.x)
    }
    add(gx + gy - 0.45, () => drawGuest(g, gx, gy, scene.thoughts))
  }
  for (const st of park.staff) {
    const gx = st.x + (st.tx - st.x) * st.along + 0.5
    const gy = st.y + (st.ty - st.y) * st.along + 0.5
    add(gx + gy - 0.45, () => drawStaff(st))
  }

  const e = park.entrance
  add(e.x + e.y + 1.6, () => drawGate(park))

  if (scene.preview) {
    const { tiles, ok } = scene.preview
    add(2e5, () => {
      const c = ok ? rgb(0x50ff8c) : rgb(0xff4646)
      for (const t of tiles) {
        const pts = diamond(t.x, t.y)
        polyBlend(pen.px, pts, c, 0.35)
        outline(pts, c)
      }
    })
  }

  items.sort((a, b) => a.depth - b.depth)
  for (const item of items) item.draw()
  drawSky(park)
}

/** A ride's trouble over it: broken (and smoking), closed, or with no path to its door. */
function status(b: Building, cx: number, cy: number, z: number) {
  const [sx, sy] = P(cx, cy, z)
  if (b.broken) {
    for (let k = 0; k < 4; k++) {
      const u = (pen.time * 0.5 + k / 4) % 1
      const [px0, py0] = P(cx + Math.sin(u * 6 + k) * 0.2, cy, z - 3 + u * 5)
      ellipse(pen.px, px0, py0, 2 + u * 3, 2 + u * 2, mix(rgb(0x5a5a5a), rgb(0xc8c8c8), u))
    }
    if (Math.floor(pen.time * 2) % 2) bubble(sx, sy - 6, 'wrench')
  } else if (!b.open && (!b.coaster || b.coaster.closed)) bubble(sx, sy, 'stop')
  else if (!b.door) bubble(sx, sy, 'walk')
}

/** Marching ants round what is picked. */
function ants(b: Building) {
  const tiles = b.coaster ? b.coaster.pieces.slice(0, 3).map(p => [p.x, p.y, 1, 1] as const) : [[b.x, b.y, b.w, b.d] as const]
  for (const [x, y, w, d] of tiles) {
    const corners = [P(x, y), P(x + w, y), P(x + w, y + d), P(x, y + d)]
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = corners[k]!
      const [bx, by] = corners[(k + 1) % 4]!
      const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay))
      for (let i = 0; i <= steps; i++) {
        const t = i / (steps || 1)
        dot(pen.px, ax + (bx - ax) * t, ay + (by - ay) * t, (i + Math.floor(pen.time * 12)) % 6 < 3 ? rgb(0xffe650) : rgb(0x22201e))
      }
    }
  }
}

function drawGate(park: Park) {
  const e = park.entrance
  if (park.look.gate !== 'classic') return drawGateStyle(park.look.gate, e.x, e.y)
  const red = rgb(0xc0392b)
  const yellow = rgb(0xffd23f)
  const px = pen.px
  for (const gx of [e.x - 0.15, e.x + 0.85]) {
    box(gx, e.y + 0.3, gx + 0.3, e.y + 0.7, 0, 4.6, red)
    for (let k = 0; k < 4; k++) {
      const [sx, sy] = P(gx + 0.15, e.y + 0.7, 0.8 + k)
      dot(px, sx, sy, yellow)
    }
    face([[gx - 0.05, e.y + 0.25, 4.6], [gx + 0.35, e.y + 0.25, 4.6], [gx + 0.15, e.y + 0.5, 6.4]], shade(yellow, 0.95))
    face([[gx + 0.35, e.y + 0.25, 4.6], [gx + 0.35, e.y + 0.75, 4.6], [gx + 0.15, e.y + 0.5, 6.4]], shade(yellow, 0.7))
    face([[gx - 0.05, e.y + 0.75, 4.6], [gx + 0.35, e.y + 0.75, 4.6], [gx + 0.15, e.y + 0.5, 6.4]], yellow)
    flag(gx + 0.15, e.y + 0.5, 6.4, gx < e.x ? rgb(0x4aa8ff) : rgb(0xff6b9a))
  }
  box(e.x - 0.15, e.y + 0.38, e.x + 1.15, e.y + 0.62, 4.6, 5.6, yellow)
  // The sign: a little coaster's hills on red.
  const [sx, sy] = P(e.x + 0.5, e.y + 0.62, 5.1)
  rect(px, sx - 7, sy - 4, 14, 7, red)
  for (let i = 0; i < 12; i++) dot(px, sx - 6 + i, sy - Math.round(Math.sin(i * 0.6 + 0.4) * 2), rgb(0xffffff))
  // A bunch of balloons tied to the gate.
  for (let k = 0; k < 4; k++) {
    const [bx, by] = P(e.x + 1.15, e.y + 0.4, 5.6)
    const x = bx + 2 + (k % 2) * 4
    const y = by - 6 - Math.floor(k / 2) * 5 + Math.round(Math.sin(pen.time * 1.7 + k))
    line(px, bx, by, x, y + 3, rgb(0xdddddd))
    const c = [rgb(0xff4a4a), rgb(0x4aa8ff), rgb(0xffd23f), rgb(0x3ddc84)][k]!
    ellipse(px, x, y, 2, 3, c)
    dot(px, x - 1, y - 1, shade(c, 1.4))
  }
}

/** What moves on the ground: litter, glints on the water, ducks, butterflies and the shadows of clouds. */
function drawGroundLife(park: Park) {
  const px = pen.px
  for (const key of Object.keys(park.mess)) {
    const k = Number(key)
    const x = k % SIZE
    const y = Math.floor(k / SIZE)
    const mess = park.mess[k]!
    for (let m = 0; m < mess; m++) {
      const [sx, sy] = P(x + 0.2 + hash(k, m) * 0.6, y + 0.2 + hash(m, k) * 0.6)
      if (m % 3 === 2) {
        ellipse(px, sx, sy, 3, 1.5, rgb(0x9ac83a))
        dot(px, sx - 1, sy, rgb(0x7aa82a))
      } else {
        rect(px, sx - 1, sy - 1, 2, 2, m % 2 ? rgb(0xffffff) : rgb(0xe05a3a))
        dot(px, sx + 1, sy, rgb(0xb8b0a0))
      }
    }
  }
  const waters: number[] = []
  for (let k = 0; k < park.tiles.length; k++) if (park.tiles[k] === 'water') waters.push(k)
  const tick = Math.floor(pen.time * 3)
  for (const k of waters) {
    const x = k % SIZE
    const y = Math.floor(k / SIZE)
    for (let n = 0; n < 2; n++) {
      const [sx, sy] = P(x + 0.15 + hash(k + tick, n) * 0.7, y + 0.15 + hash(n, k + tick) * 0.7)
      dot(px, sx, sy, rgb(0xe8f6ff))
      dot(px, sx + 1, sy, rgb(0x9ad0ff))
    }
  }
  // Ducks paddling round.
  for (let n = 0; n < Math.min(6, Math.floor(waters.length / 10)); n++) {
    const home = waters[Math.floor(hash(n, 7) * waters.length)]!
    const hx = (home % SIZE) + 0.5
    const hy = Math.floor(home / SIZE) + 0.5
    const a = pen.time * 0.25 + n * 2
    let x = hx + Math.cos(a) * 0.9
    let y = hy + Math.sin(a * 0.8) * 0.9
    if (park.tiles[tileIndex(Math.floor(x), Math.floor(y))] !== 'water') {
      x = hx
      y = hy
    }
    const [sx, sy] = P(x, y)
    const left = Math.sin(a) > 0
    rect(px, sx - 2, sy - 2, 4, 2, rgb(0xffffff))
    dot(px, sx + (left ? -2 : 1), sy - 3, rgb(0x2a7a3a))
    dot(px, sx + (left ? -3 : 2), sy - 3, rgb(0xff9a2a))
    if (Math.floor(pen.time * 2 + n) % 3 === 0) {
      dot(px, sx - 3, sy, rgb(0x9ad0ff))
      dot(px, sx + 3, sy, rgb(0x9ad0ff))
    }
  }
  // Butterflies by the flower beds.
  let flies = 0
  for (const s of park.scenery) {
    if (s.kind !== 'flowers' || flies++ > 12) continue
    const t = pen.time + s.id
    const [sx, sy] = P(s.x + 0.5 + Math.sin(t * 0.9) * 0.4, s.y + 0.5 + Math.cos(t * 0.7) * 0.4, 1.2 + Math.sin(t * 2.3) * 0.4)
    const c = s.id % 2 ? rgb(0xffffff) : rgb(0xffd23f)
    const open = Math.floor(pen.time * 10 + s.id) % 2
    dot(px, sx - 1, sy - open, c)
    dot(px, sx + 1, sy - open, c)
    dot(px, sx, sy, rgb(0x22201e))
  }
  // Clouds' shadows drifting over.
  for (let k = 0; k < 3; k++) {
    const x = ((pen.time * 0.12 + k * 19) % (SIZE + 30)) - 15
    const y = ((k * 23) % SIZE) + Math.sin(pen.time * 0.05 + k) * 4
    const [sx, sy] = P(x, y)
    ellipseShade(px, sx, sy, 120 + k * 20, 50 + k * 8, 0.9)
    ellipseShade(px, sx + 60, sy - 14, 70, 30, 0.95)
  }
}

/** Birds high up, and fireworks over a park that has made it. */
function drawSky(park: Park) {
  const px = pen.px
  for (let n = 0; n < 4; n++) {
    const t = pen.time * 0.6 + n * 9
    const x = (t % (SIZE + 20)) - 10
    const y = ((n * 11) % SIZE) + Math.sin(t * 0.3) * 2
    const [sx, sy] = P(x, y, 34 + n * 2)
    const up = Math.floor(pen.time * 6 + n) % 2
    const c = rgb(0x2a2e36)
    dot(px, sx, sy, c)
    dot(px, sx - 1, sy - up, c)
    dot(px, sx + 1, sy - up, c)
    dot(px, sx - 2, sy - 1 + up * 2, c)
    dot(px, sx + 2, sy - 1 + up * 2, c)
  }
  if (park.outcome === 'WON') {
    for (let n = 0; n < 5; n++) {
      const u = (pen.time * 0.7 + n / 5) % 1
      const k = Math.floor(pen.time * 0.7 + n / 5)
      const [sx, sy] = P(10 + hash(k, n) * 20, 10 + hash(n, k) * 20, 30 + hash(k + n, 3) * 20)
      const c = [rgb(0xff4a4a), rgb(0xffd23f), rgb(0x4aa8ff), rgb(0x3ddc84), rgb(0xff8ac8)][(k + n) % 5]!
      for (let a = 0; a < 16; a++) {
        const ang = (a * Math.PI * 2) / 16
        const r = u * 26
        dot(px, sx + Math.cos(ang) * r, sy + Math.sin(ang) * r + u * u * 10, u > 0.8 ? shade(c, 0.6) : c)
      }
    }
  }
}

// ── Pictures for the menus ───────────────────────────────────────────────────

const thumbs = new Map<string, string>()

/** A picture of a ride, a stall, a kind of coaster or of scenery, painted as in the park, as a data URL. */
export function thumbnail(what: { ride: RideKind } | { stall: StallKind } | { coaster: CoasterType } | { scenery: SceneryKind }): string {
  const key = JSON.stringify(what)
  const kept = thumbs.get(key)
  if (kept !== undefined) return kept
  if (typeof document === 'undefined' || typeof ImageData === 'undefined') return ''
  const old = { ...pen }
  const px = new Pixels(240, 220)
  px.data.fill(0)
  pen.px = px
  pen.time = 1.3
  pen.clock = 0
  const fake = (kind: Building['kind'], w: number, d: number): Building => ({
    id: 7, kind, x: 0, y: 0, w, d, turn: 0, price: 0, open: true, queue: [], riding: [], cycle: -1, broken: false, brokeAt: 0, reliability: 1, riders: 0, takings: 0,
    excitement: 0, intensity: 0, nausea: 0,
  })
  const shirts = [0xff4a4a, 0x4aa8ff, 0x3ddc84, 0xffd23f, 0x9b7bff, 0xff9f43].map(rgb)
  const riders = Array.from({ length: 28 }, (_, k) => ({ id: k + 3, shirt: shirts[k % shirts.length]! }))
  const aim = (x: number, y: number, z: number) => {
    pen.ox = Math.round((x - y) * HW - px.w / 2)
    pen.oy = Math.round((x + y) * HH - z * ZPX - px.h / 2)
  }
  if ('scenery' in what) {
    aim(0.5, 0.5, 2.5)
    pen.time = 0.4
    poly(px, diamond(0, 0), ON_PATH.includes(what.scenery) ? PAVING[0]! : GRASS[2]!)
    drawScenery({ id: 5, kind: what.scenery, x: 0, y: 0 })
  } else if ('coaster' in what) {
    // A station and a hill or two, a train on it.
    const c = newCoaster(0, 1, 0, what.coaster)
    const spec = COASTERS[what.coaster]
    const track = spec.launch ? 'x u u s d d d d' : spec.steep ? 'u u s d d d d' : 'u s d s d s u'
    for (const { kind, chain } of readTrack(track)) addPiece(c, kind, chain, () => 'free')
    c.path = sample(c)
    c.closed = true
    c.train.s = 1
    const b = fake('coaster', 1, 1)
    b.coaster = c
    aim((c.pieces.length + 2) / 2, 1.5, 3)
    const items: Item[] = []
    drawCoaster(b, (depth, draw) => items.push({ depth, draw }), riders, false, false)
    items.sort((a, b2) => a.depth - b2.depth)
    for (const item of items) item.draw()
  } else {
    const kind = 'ride' in what ? what.ride : what.stall
    const spec = 'ride' in what ? RIDES[what.ride] : { w: 1, d: 1 }
    const b = fake(kind, spec.w, spec.d)
    if ('ride' in what) b.cycle = RIDES[what.ride].cycle / 2
    const tall = 'ride' in what ? (({ tower: 12, sky: 12, pendulum: 7, wheel: 5, flipper: 4, slide: 4 }) as Partial<Record<RideKind, number>>)[what.ride] ?? 2.5 : 1.5
    aim(spec.w / 2, spec.d / 2, tall)
    for (let y = 0; y < spec.d; y++) for (let x = 0; x < spec.w; x++) poly(px, diamond(x, y), (x + y) % 2 ? GRASS[1]! : GRASS[2]!)
    if ('ride' in what) drawRide(b, riders.slice(0, 10))
    else drawStall(b)
  }
  // Cut down to what was painted.
  let x0 = px.w
  let y0 = px.h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
    if (!(px.data[y * px.w + x]! >>> 24)) continue
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  Object.assign(pen, old)
  if (x1 < x0 || !px.image) return ''
  const out = document.createElement('canvas')
  out.width = x1 - x0 + 1
  out.height = y1 - y0 + 1
  const g = out.getContext('2d')
  if (!g) return ''
  g.putImageData(px.image, -x0, -y0)
  const url = out.toDataURL()
  thumbs.set(key, url)
  return url
}
