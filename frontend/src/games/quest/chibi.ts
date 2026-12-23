import type { Dir } from './engine'
import { Buf, drawing, mix, rgb, shade, type Color } from './paint'

/**
 * People drawn the way the handheld adventures drew them: a big round head, eyes with a shine in
 * them, a small body, every part shaded round from a light up and to the left, the shadows
 * leaning towards plum and the lights towards gold, and an outline coloured by what it borders
 * (dark only at the feet). One painter for every person of both games; a person is a list of
 * colours and what they wear.
 */
export type Chibi = {
  skin: string
  hair?: string
  hairStyle?: 'short' | 'long' | 'bun' | 'bald' | 'spiky' | 'tail' | 'none'
  hat?: 'hood' | 'cap' | 'hat' | 'veil' | 'helm' | 'crt' | 'antenna' | 'band'
  hatColor?: string
  hatTrim?: string
  top: string
  /** The belt, a sash. */
  trim?: string
  legs?: string
  shoes?: string
  /** A robe or a dress down to the shoes. */
  robe?: boolean
  apron?: string
  beard?: string
  /** A visor across the face instead of eyes (a helmet's). */
  visor?: string
  glasses?: boolean
  eyes?: string
  held?: 'staff' | 'spear' | 'net' | 'spyglass' | 'pipe' | 'scroll' | 'clock' | 'wrench' | 'cart'
  heldColor?: string
  size?: 'kid' | 'hero' | 'adult' | 'tall'
  /** No blush on the cheeks (programs, spirits). */
  pale?: boolean
}

export const CHIBI_W = 24
export const CHIBI_H = 30
const CX = 12
const FOOT = 28

const SIZES = {
  kid: { legLen: 1, torsoLen: 5, rx: 5.5, ry: 5 },
  hero: { legLen: 2, torsoLen: 6, rx: 6, ry: 5.5 },
  adult: { legLen: 3, torsoLen: 7, rx: 5.5, ry: 5 },
  tall: { legLen: 4, torsoLen: 8, rx: 5.5, ry: 5 },
}

// ── Tones ───────────────────────────────────────────────────────────────────

const ramps = new Map<string, Color[]>()

/** Four tones of [hex]: deep shadow (towards plum), shadow, the colour, light (towards gold). */
export function ramp(hex: string): Color[] {
  let r = ramps.get(hex)
  if (!r) {
    const base = hex.slice(0, 7)
    r = [mix(shade(base, -0.55), '#24143a', 0.32), mix(shade(base, -0.26), '#3a2458', 0.12), base, mix(shade(base, 0.34), '#fff4cc', 0.28)].map(rgb)
    ramps.set(hex, r)
  }
  return r
}

/** Which of the four tones a surface facing [nx], [ny] (and out of the picture) takes. */
function tone(nx: number, ny: number, lx: number, bias = 0): number {
  const len = nx * nx + ny * ny
  if (len > 0.98) {
    const k = Math.sqrt(0.98 / len)
    nx *= k
    ny *= k
  }
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
  const d = nx * lx * 0.5 + ny * -0.62 + nz * 0.6 + bias
  return d > 0.86 ? 3 : d > 0.42 ? 2 : d > 0.02 ? 1 : 0
}

type Round = { cx: number; cy: number; rx: number; ry: number }

/**
 * Paints the pixels of [inside] within the box, each in the tone its place on the round [n] gives.
 * Where it lies over something painted before, its edge is drawn in its deepest tone: the line
 * between an arm and the body, a chin and the chest.
 */
function fill(b: Buf, lx: number, x0: number, y0: number, x1: number, y1: number, inside: (x: number, y: number) => boolean, n: Round, colors: Color[], bias = 0, edge = true) {
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
    for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
      if (!inside(x, y)) continue
      const rim = edge && b.get(x, y) !== 0 && (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1))
      b.px(x, y, rim ? colors[0]! : colors[tone((x + 0.5 - n.cx) / n.rx, (y + 0.5 - n.cy) / n.ry, lx, bias)]!)
    }
  }
}

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => {
  const dx = (x + 0.5 - cx) / rx
  const dy = (y + 0.5 - cy) / ry
  return dx * dx + dy * dy <= 1
}

/** A shaded ball of [hex]: for the foes' bodies too. */
export function ball(b: Buf, cx: number, cy: number, rx: number, ry: number, hex: string, edge = false) {
  fill(b, -1, cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, (x, y) => inEllipse(x, y, cx, cy, rx, ry), { cx, cy, rx, ry }, ramp(hex), 0, edge)
}

// ── Outlines ────────────────────────────────────────────────────────────────

const channel = (c: Color, shift: number) => (c >>> shift) & 0xff
function blendDark(c: Color, out: Color, keep: number, toward: number): Color {
  const ch = (shift: number) => Math.round(channel(c, shift) * keep * (1 - toward) + channel(out, shift) * toward)
  return ((0xff << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0
}

/**
 * A one-pixel outline round everything painted, coloured by what it borders: lighter on the
 * lit side (top and left), darker on the other, and dark under the feet. Returns which pixels it laid.
 */
export function selout(b: Buf, out: Color, floor = b.h): Set<number> {
  const marks: [number, number, Color][] = []
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      if (b.get(x, y)) continue
      const up = b.get(x, y - 1)
      const left = b.get(x - 1, y)
      const down = b.get(x, y + 1)
      const right = b.get(x + 1, y)
      const from = up || left || down || right
      if (!from) continue
      // Below or right of the shape: on its shaded side.
      const dark = y >= floor || (up && !down) || (left && !right)
      marks.push([x, y, dark ? blendDark(from, out, 0.3, 0.62) : blendDark(from, out, 0.48, 0.38)])
    }
  }
  const laid = new Set<number>()
  for (const [x, y, c] of marks) {
    b.px(x, y, c)
    laid.add(y * b.w + x)
  }
  return laid
}

/** Pixels of [out] that border nothing get the coloured outline instead (for shapes outlined already). */
export function recolorOutline(b: Buf, out: Color) {
  const marks: [number, Color][] = []
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      if (b.get(x, y) !== out) continue
      const n = [b.get(x, y - 1), b.get(x - 1, y), b.get(x, y + 1), b.get(x + 1, y)]
      if (!n.includes(0)) continue
      const from = n.find(c => c && c !== out)
      if (!from) continue
      const dark = !b.get(x, y + 1) || !b.get(x + 1, y)
      marks.push([y * b.w + x, dark ? blendDark(from, out, 0.3, 0.62) : blendDark(from, out, 0.48, 0.38)])
    }
  }
  for (const [i, c] of marks) b.data[i] = c
}

// ── A person ────────────────────────────────────────────────────────────────

export type Pose = {
  dir: Dir
  /** 0 standing; 1–4 the steps of a walk; 5 breathing in (a person standing about). */
  frame: number
  swim?: boolean
  flash?: boolean
}

/** [p] in [pose], as a canvas [CHIBI_W] × [CHIBI_H] with the feet at the bottom (cut at the shoulders when swimming). */
export function chibi(key: string, p: Chibi, pose: Pose, out: string): HTMLCanvasElement {
  const s = SIZES[p.size ?? 'adult']
  const headBottom = Math.ceil(FOOT - 1 - s.legLen - s.torsoLen + 1 + 1.5 + 1)
  const h = pose.swim ? headBottom + 2 : CHIBI_H
  return drawing(`chibi:${key}:${pose.dir}:${pose.frame}:${pose.swim ? 1 : 0}:${pose.flash ? 1 : 0}`, CHIBI_W, h, b => {
    const mirror = pose.dir === 'left'
    paintPerson(b, p, pose.dir === 'left' ? 'right' : pose.dir, pose.frame, !!pose.swim, mirror ? 1 : -1)
    const o = rgb(out)
    const laid = selout(b, o, pose.swim ? h : FOOT + 1)
    if (pose.flash) for (let i = 0; i < b.data.length; i++) if (b.data[i] && !laid.has(i)) b.data[i] = 0xffffffff
    if (mirror) for (let y = 0; y < b.h; y++) b.data.subarray(y * b.w, (y + 1) * b.w).reverse()
  })
}

function paintPerson(b: Buf, p: Chibi, dir: Dir, frame: number, swim: boolean, lx: number) {
  const s = SIZES[p.size ?? 'adult']
  const f = frame
  const bob = f === 2 || f === 4 ? -1 : f === 5 ? 1 : 0
  const side = dir === 'left' || dir === 'right'
  const up = dir === 'up'
  const shoeTop = FOOT - 1
  const legTop = shoeTop - s.legLen
  const torsoTop = legTop - s.torsoLen + 1 + bob
  const torsoBot = p.robe ? shoeTop : legTop + Math.min(0, bob)
  const { rx, ry } = s
  const cy = torsoTop - ry + 1.5
  const skin = ramp(p.skin)
  const hair = ramp(p.hair ?? '#5a3a24')
  const top = ramp(p.top)
  const hatHex = p.hatColor ?? p.top
  const hat = ramp(hatHex)
  const legs = ramp(p.legs ?? shade(p.top, -0.35))
  const shoes = ramp(p.shoes ?? '#5a3a24')
  const swing = f === 1 ? 1 : f === 3 ? -1 : 0
  const armLen = Math.max(2, s.torsoLen - 3)
  const inHead = (x: number, y: number, grow = 0, dy = 0) => inEllipse(x, y, CX, cy + dy, rx + grow, ry + grow)
  const headRound: Round = { cx: CX, cy, rx: rx + 0.5, ry: ry + 0.5 }
  const bang = (x: number) => [0, 1, 2, 1][((x % 4) + 4) % 4]!
  const long = p.hairStyle === 'long' || p.hat === 'veil'
  const longColors = p.hat === 'veil' ? hat : hair

  if (!swim) {
    // Things held behind when seen from behind.
    if (up) held(b, p, lx, cy, ry, torsoTop, legTop, 'up')
    // Long hair or a veil falling behind the shoulders.
    if (long && !up) {
      const bottom = torsoTop + 4
      fill(b, lx, CX - rx, cy, CX + rx, bottom, (x, y) => y >= cy && y <= bottom && Math.abs(x + 0.5 - (side ? CX - 1.5 : CX)) <= rx - (side ? 1.8 : 0.4) - Math.max(0, y - torsoTop) * 0.6, { cx: CX, cy: cy + 2, rx: rx, ry: 6 }, longColors, -0.1, false)
    }
    // The far arm, behind the body, seen from the side.
    if (side) arm(b, lx, CX - 1 - swing * 2, torsoTop + 1, armLen, top, skin, -swing, -0.25)
    // Legs and shoes.
    if (side) {
      const spread = f === 1 ? 2 : f === 3 ? -2 : 0
      for (const [k, near] of [[-1, false], [1, true]] as const) {
        const off = Math.round((spread * k) / 2)
        const lx0 = CX - 2 + off
        const legC = near ? legs : ramp(shade(p.legs ?? shade(p.top, -0.35), -0.2))
        const shoeC = near ? shoes : ramp(shade(p.shoes ?? '#5a3a24', -0.2))
        if (!p.robe) fill(b, lx, lx0, legTop, lx0 + 1, shoeTop - 1, (x, y) => x >= lx0 && x <= lx0 + 1 && y >= legTop && y < shoeTop, { cx: lx0 + 1, cy: legTop, rx: 1.6, ry: 4 }, legC)
        const sx = CX - 2 + off * 2
        fill(b, lx, sx, shoeTop, sx + 3, FOOT, (x, y) => x >= sx && x <= sx + 3 && y >= shoeTop && y <= FOOT && !(x === sx + 3 && y === shoeTop), { cx: sx + 1.5, cy: shoeTop + 0.5, rx: 2.5, ry: 2 }, shoeC)
      }
    } else {
      for (const [i, x0] of [[0, CX - 3], [1, CX + 1]] as const) {
        const lift = (f === 1 && i === 0) || (f === 3 && i === 1) ? 1 : 0
        if (!p.robe) fill(b, lx, x0, legTop, x0 + 1, shoeTop - 1 - lift, (x, y) => x >= x0 && x <= x0 + 1 && y >= legTop && y < shoeTop - lift, { cx: x0 + 1, cy: legTop, rx: 1.6, ry: 4 }, legs)
        const sx = i === 0 ? x0 - 1 : x0
        fill(b, lx, sx, shoeTop - lift, sx + 2, FOOT - lift, (x, y) => x >= sx && x <= sx + 2 && y >= shoeTop - lift && y <= FOOT - lift, { cx: sx + 1.5, cy: shoeTop - lift + 0.3, rx: 2, ry: 2 }, shoes)
      }
    }
    // The body: a tunic widening to its hem, or a robe to the ground.
    const len = torsoBot - torsoTop + 1
    const half = (y: number) => (side ? 3 : 3.6) + ((y - torsoTop) / len) * (p.robe ? 2.4 : 1.4)
    const bcx = side ? CX - 0.5 : CX
    const inBody = (x: number, y: number) => y >= torsoTop && y <= torsoBot && Math.abs(x + 0.5 - bcx) <= half(y)
    fill(b, lx, CX - 7, torsoTop, CX + 7, torsoBot, inBody, { cx: bcx, cy: torsoTop + len * 0.3, rx: side ? 4.5 : 5.5, ry: len * 0.95 }, top, 0, false)
    if (p.robe) for (let x = CX - 7; x <= CX + 7; x++) if (inBody(x, torsoBot) && (x + torsoBot) % 3 === 0) b.px(x, torsoBot - 1, top[1]!)
    if (p.apron && !up) {
      const ap = ramp(p.apron)
      const a0 = legTop - 4 + bob
      fill(b, lx, CX - 4, a0, CX + 4, torsoBot, (x, y) => inBody(x, y) && y >= a0 && Math.abs(x + 0.5 - (side ? CX + 1 : CX)) <= (side ? 1.6 : 2.6), { cx: CX, cy: a0 + 1, rx: 4, ry: 6 }, ap, 0.1, false)
    }
    if (p.trim) {
      const belt = p.robe ? torsoTop + 3 : legTop - 1 + bob
      const tr = ramp(p.trim)
      for (let x = CX - 7; x <= CX + 7; x++) if (inBody(x, belt)) b.px(x, belt, tr[tone((x + 0.5 - bcx) / 4.5, -0.2, lx)]!)
      if (!up && !side) { b.px(CX - 1, belt, tr[3]!); b.px(CX, belt, tr[3]!) }
    }
    // The near arms.
    if (side) {
      arm(b, lx, CX - 1 + swing * 1, torsoTop + 1, armLen, top, skin, swing, 0)
    } else {
      arm(b, lx, CX - 6, torsoTop + 1 + swing, armLen, top, skin, 0, 0.05)
      arm(b, lx, CX + 4, torsoTop + 1 - swing, armLen, top, skin, 0, -0.1)
    }
    // A hood's cowl over the shoulders.
    if (p.hat === 'hood') {
      const end = torsoTop + (up ? 5 : 3)
      fill(b, lx, CX - 6, torsoTop, CX + 6, end, (x, y) => y >= torsoTop && y <= end && Math.abs(x + 0.5 - (side ? CX - 1 : CX)) <= 5 - (y - torsoTop) * (up ? 0.7 : 1), { cx: CX, cy: torsoTop - 1, rx: 6, ry: 5 }, hat, 0, false)
    }
  }

  // The head.
  if (p.hat === 'crt') return crtHead(b, p, dir, cy, lx, swim)
  const full = p.hat === 'helm' && !!p.visor
  const headColors = full ? hat : up && p.hairStyle !== 'bald' && p.hairStyle !== 'none' && !p.hat ? hair : skin
  fill(b, lx, CX - rx - 1, cy - ry - 1, CX + rx + 1, cy + ry + 1, (x, y) => inHead(x, y), headRound, headColors, full ? 0.08 : headColors === skin ? 0.14 : 0)
  const ey = Math.round(cy)

  // The face.
  if (!up && !full) face(b, p, side, ey, cy, rx, ry, skin)

  // Hair.
  const style = p.hat === 'hood' || p.hat === 'veil' || full ? 'none' : p.hairStyle ?? 'short'
  if (style !== 'none') {
    let inHair: (x: number, y: number) => boolean
    if (style === 'bald') {
      inHair = (x, y) => inHead(x, y, 0.4) && y + 0.5 > cy - 1.5 && y + 0.5 < cy + 2 && (up ? true : side ? x + 0.5 < CX - 1.5 : Math.abs(x + 0.5 - CX) > rx - 1.4)
    } else if (up) {
      inHair = (x, y) => inHead(x, y, 0.6, -0.4) && y + 0.5 < cy + ry - 0.5
    } else if (side) {
      inHair = (x, y) => inHead(x, y, 0.6, -0.4) && (y + 0.5 < cy - 1.2 + bang(x) * 0.9 || x + 0.5 < CX + 0.5 - (y > cy + 2 ? 1 : 0))
    } else {
      inHair = (x, y) => inHead(x, y, 0.6, -0.4) && (y + 0.5 < cy - 1.2 + bang(x) * 0.9 || (Math.abs(x + 0.5 - CX) > rx - 1.6 && y + 0.5 < cy + 1.5))
    }
    fill(b, lx, CX - rx - 2, cy - ry - 2, CX + rx + 2, cy + ry, inHair, { cx: CX, cy: cy - 1, rx: rx + 0.6, ry: ry + 0.6 }, hair, 0.04)
    if (style === 'spiky') for (const sx of [-4, -1, 2]) for (let k = 0; k < 2; k++) b.hline(CX + sx + k, Math.floor(cy - ry - 1 - (1 - k)), 2 - k, hair[k ? 2 : 3]!)
    if (style === 'bun') ball(b, up ? CX : side ? CX - 3 : CX, cy - ry + (side ? 0 : -0.5), 2.4, 2.2, p.hair ?? '#5a3a24', true)
    if (style === 'tail' && (up || side)) {
      const tx = up ? CX : CX - rx
      fill(b, lx, tx - 2, cy, tx + 2, cy + 6, (x, y) => y >= cy && y <= cy + 6 && Math.abs(x + 0.5 - tx) <= 1.6 - (y - cy) * 0.15, { cx: tx, cy: cy + 2, rx: 2, ry: 5 }, hair)
    }
    if (long && up) {
      const bottom = torsoTop + 4
      fill(b, lx, CX - rx, cy, CX + rx, bottom, (x, y) => y >= cy && y <= bottom && Math.abs(x + 0.5 - CX) <= rx - 0.8 - Math.max(0, y - torsoTop) * 0.5, { cx: CX, cy: cy, rx: rx, ry: 7 }, hair, 0, true)
    }
  }

  // Headwear.
  switch (p.hat) {
    case 'hood': case 'veil': {
      const open = side
        ? (x: number, y: number) => inEllipse(x, y, CX + 2.6, cy + 1.6, rx - 2.4, ry - 1.7)
        : (x: number, y: number) => inEllipse(x, y, CX, cy + 1.7, rx - 1.5, ry - 1.7)
      const inHood = (x: number, y: number) => inHead(x, y, 1.1, -0.6) && (up || !open(x, y))
      fill(b, lx, CX - rx - 2, cy - ry - 2, CX + rx + 2, cy + ry + 1, inHood, { cx: CX, cy: cy - 1, rx: rx + 1.2, ry: ry + 1.2 }, hat, 0.05)
      if (!up) {
        // A fringe of hair under the hood.
        fill(b, lx, CX - rx, cy - ry, CX + rx, cy + 1, (x, y) => open(x, y) && inHead(x, y) && y + 0.5 < cy - 0.4 + bang(x) * 0.8, headRound, hair, 0.05)
      }
      if (p.hat === 'veil') {
        const band = ramp(p.hatTrim ?? '#f0f0f0')
        const by = Math.round(cy - ry + 1.2)
        for (let x = CX - rx - 1; x <= CX + rx + 1; x++) if (inHood(x, by) || inHood(x, by + 1)) b.px(x, inHood(x, by) ? by : by + 1, band[tone((x + 0.5 - CX) / rx, -0.6, lx)]!)
        if (long && up) {
          const bottom = torsoTop + 5
          fill(b, lx, CX - rx, cy, CX + rx, bottom, (x, y) => y >= cy && y <= bottom && Math.abs(x + 0.5 - CX) <= rx - Math.max(0, y - torsoTop) * 0.4, { cx: CX, cy: cy, rx: rx, ry: 8 }, hat, 0, true)
        }
      } else {
        // The hood's point, flopping back.
        const pts: [number, number][] = up
          ? [[CX - 1, cy + ry], [CX - 1, cy + ry + 1], [CX - 1, cy + ry + 2], [CX - 1, cy + ry + 3]]
          : side ? [[CX - rx - 1, cy - ry + 2], [CX - rx - 2, cy - ry + 3], [CX - rx - 3, cy - ry + 5], [CX - rx - 3, cy - ry + 7]]
            : [[CX + rx - 1, cy - ry + 1], [CX + rx, cy - ry + 2], [CX + rx + 1, cy - ry + 4], [CX + rx + 2, cy - ry + 6]]
        pts.forEach(([x, y], i) => {
          const w = i < 2 ? 2 : 1
          for (let k = 0; k < w; k++) for (let j = 0; j < 2; j++) b.px(Math.round(x) + k, Math.round(y) + j, hat[i === 3 ? 1 : k === 0 && j === 0 ? 3 : 2]!)
        })
        if (p.hatTrim) b.px(Math.round(pts[3]![0]), Math.round(pts[3]![1]) + 2, ramp(p.hatTrim)[3]!)
      }
      break
    }
    case 'cap': {
      const line = cy - 1.2
      fill(b, lx, CX - rx - 1, cy - ry - 2, CX + rx + 1, line, (x, y) => inHead(x, y, 0.7, -0.5) && y + 0.5 < line, { cx: CX, cy: cy - 2, rx: rx + 0.7, ry: ry }, hat, 0.05)
      const by = Math.floor(line)
      const brim = ramp(shade(hatHex, -0.2))
      if (!up) {
        const x0 = side ? CX - 2 : CX - rx
        const x1 = side ? CX + rx + 2 : CX + rx - 1
        for (let x = x0; x <= x1; x++) b.px(x, by, brim[x > CX + 1 ? 1 : 2]!)
      }
      if (p.hatTrim) b.px(up ? CX : side ? CX - 1 : CX, Math.round(cy - ry), ramp(p.hatTrim)[3]!)
      break
    }
    case 'hat': {
      const crownTop = cy - ry - 3
      const crownBot = cy - ry + 2
      const ccx = side ? CX - 0.5 : CX
      fill(b, lx, CX - 5, crownTop, CX + 5, crownBot, (x, y) => y >= crownTop && y <= crownBot && Math.abs(x + 0.5 - ccx) <= 3.6 - (y < crownTop + 1 ? 0.8 : 0), { cx: ccx, cy: crownTop + 2, rx: 4.5, ry: 4 }, hat, 0, false)
      fill(b, lx, CX - rx - 4, crownBot - 1, CX + rx + 4, crownBot + 2, (x, y) => inEllipse(x, y, CX, crownBot + 0.8, rx + 3.2, 1.7), { cx: CX, cy: crownBot, rx: rx + 3, ry: 3 }, ramp(shade(hatHex, -0.12)), 0.1)
      if (p.hatTrim) for (let x = Math.floor(ccx - 3.5); x <= ccx + 3; x++) b.px(x, Math.floor(crownBot - 1), ramp(p.hatTrim)[2]!)
      break
    }
    case 'helm': {
      const metal = hat
      if (full) {
        const vis = ramp(p.visor!)
        if (up) {
          for (let y = Math.floor(cy - ry); y <= cy + ry - 1; y++) for (const x of [CX - 1, CX]) if (inHead(x, y)) b.px(x, y, ramp(p.hatTrim ?? p.visor!)[x === CX - 1 ? 3 : 2]!)
        } else {
          const inVisor = side
            ? (x: number, y: number) => inHead(x, y) && y >= ey - 1 && y <= ey + 1 && x + 0.5 > CX + 0.5
            : (x: number, y: number) => inHead(x, y) && y >= ey - 1 && y <= ey + 1 && Math.abs(x + 0.5 - CX) <= rx - 1
          fill(b, lx, CX - rx, ey - 1, CX + rx, ey + 1, inVisor, { cx: CX - 1, cy: ey - 1, rx: rx, ry: 3 }, vis, 0.15)
          for (let x = CX - rx; x <= CX + rx; x++) if (inVisor(x, ey + 1) && !inVisor(x, ey + 2)) b.px(x, ey + 2, metal[0]!)
          // Glints on the glass.
          const gx = side ? CX + 2 : CX - 3
          b.px(gx, ey - 1, rgb('#ffffff')); b.px(gx + 1, ey - 1, rgb('#ffffff')); b.px(gx + (side ? 2 : 3), ey, vis[3]!)
        }
      } else {
        const line = cy - 0.6
        fill(b, lx, CX - rx - 1, cy - ry - 1, CX + rx + 1, line, (x, y) => inHead(x, y, 0.7, -0.4) && y + 0.5 < line, { cx: CX, cy: cy - 2, rx: rx + 0.7, ry: ry }, metal, 0.1)
        const tr = ramp(p.hatTrim ?? '#c8a040')
        for (let x = CX - rx - 1; x <= CX + rx + 1; x++) if (inHead(x, Math.floor(line), 0.7, -0.4)) b.px(x, Math.floor(line), tr[tone((x + 0.5 - CX) / rx, 0, lx)]!)
      }
      break
    }
    case 'antenna': {
      const ty = Math.round(cy - ry - 4)
      b.vline(CX, ty + 1, 4, ramp('#8a98a8')[2]!)
      ball(b, CX + 0.5, ty + 0.5, 1.4, 1.4, p.hatTrim ?? '#ffffff')
      break
    }
    case 'band': {
      const tr = ramp(p.hatTrim ?? p.trim ?? '#c83a3a')
      const by = Math.round(cy - 2)
      for (let x = CX - rx - 1; x <= CX + rx + 1; x++) if (inHead(x, by, 0.6, -0.4)) b.px(x, by, tr[tone((x + 0.5 - CX) / rx, -0.3, lx)]!)
      break
    }
  }

  // A beard over the chin.
  if (p.beard && !up) {
    const bc = ramp(p.beard)
    const bx = side ? CX + 1.5 : CX
    fill(b, lx, CX - rx, cy + 1, CX + rx, cy + ry + 3, (x, y) => (inHead(x, y, 0.2) && y + 0.5 > cy + 2.2 && (!side || x + 0.5 > CX - 0.5)) || inEllipse(x, y, bx, cy + ry - 0.2, side ? 2.6 : rx - 1.6, 2.6), { cx: bx, cy: cy + 2, rx: rx, ry: 5 }, bc, 0.15)
    if (!side) for (let x = CX - 3; x <= CX + 2; x++) b.px(x, ey + 3, bc[x < CX ? 3 : 2]!)
  }
  if (!swim && !up) held(b, p, lx, cy, ry, torsoTop, legTop, side ? 'side' : 'down')
}

function arm(b: Buf, lx: number, x0: number, y0: number, len: number, sleeve: Color[], skin: Color[], lean: number, bias: number) {
  const at = (y: number) => x0 + Math.round((lean * (y - y0)) / Math.max(1, len))
  fill(b, lx, x0 - 3, y0, x0 + 4, y0 + len - 1, (x, y) => y >= y0 && y < y0 + len && x >= at(y) && x <= at(y) + 1, { cx: x0 + 1, cy: y0, rx: 1.8, ry: len + 1 }, sleeve, bias)
  const hx = at(y0 + len)
  fill(b, lx, hx - 1, y0 + len, hx + 2, y0 + len + 1, (x, y) => y >= y0 + len && y <= y0 + len + 1 && x >= hx && x <= hx + 1, { cx: hx + 1, cy: y0 + len, rx: 1.6, ry: 1.6 }, skin, bias + 0.1)
}

function face(b: Buf, p: Chibi, side: boolean, ey: number, cy: number, rx: number, ry: number, skin: Color[]) {
  const iris = rgb(p.eyes ?? '#3a2c6a')
  const dark = rgb('#1a1028')
  const glint = rgb('#ffffff')
  const eye = (ex: number) => {
    b.px(ex, ey, dark); b.px(ex + 1, ey, dark)
    b.px(ex, ey + 1, glint); b.px(ex + 1, ey + 1, iris)
    b.px(ex, ey + 2, iris); b.px(ex + 1, ey + 2, dark)
  }
  const blush = rgb(mix(p.skin.slice(0, 7), '#ff6a80', 0.38))
  if (side) {
    eye(CX + 2)
    if (!p.pale && !p.beard) b.px(CX + 2, ey + 3, blush)
    // The nose, just past the cheek.
    const nr = ey + 2
    const edge = CX + Math.floor(rx * Math.sqrt(Math.max(0, 1 - ((nr + 0.5 - cy) / ry) ** 2)) - 0.5)
    b.px(edge + 1, nr, skin[2]!)
    if (p.glasses) { const g = rgb('#2a2a3a'); b.hline(CX + 1, ey - 1, 4, g); b.vline(CX + 4, ey, 3, g); b.hline(CX - 1, ey, 2, g) }
  } else {
    eye(CX - 4)
    eye(CX + 2)
    if (!p.pale && !p.beard) { b.px(CX - 5, ey + 3, blush); b.px(CX + 4, ey + 3, blush) }
    b.px(CX - 1, ey + 3, skin[1]!)
    if (p.glasses) {
      const g = rgb('#2a2a3a')
      for (const ex of [CX - 4, CX + 2]) { b.hline(ex - 1, ey - 1, 4, g); b.vline(ex - 1, ey, 3, g); b.vline(ex + 2, ey, 3, g); b.hline(ex - 1, ey + 3, 4, g) }
      b.hline(CX - 1, ey, 2, g)
    }
  }
}

function crtHead(b: Buf, p: Chibi, dir: Dir, cy: number, lx: number, swim: boolean) {
  void swim
  const side = dir === 'left' || dir === 'right'
  const x0 = side ? CX - 4 : CX - 6
  const x1 = side ? CX + 4 : CX + 5
  const y0 = Math.round(cy - 5)
  const y1 = Math.round(cy + 4)
  const box = ramp(p.hatColor ?? '#6a7484')
  fill(b, lx, x0, y0, x1, y1, (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && !((x === x0 || x === x1) && (y === y0 || y === y1)), { cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, rx: (x1 - x0) / 1.6, ry: (y1 - y0) / 1.6 }, box, 0.1)
  if (dir === 'up') {
    for (let y = y0 + 2; y <= y1 - 2; y += 2) b.hline(x0 + 2, y, x1 - x0 - 3, box[0]!)
    return
  }
  const sx0 = side ? CX + 1 : x0 + 1
  const sx1 = x1 - 1
  const screen = rgb('#0a2018')
  const glow = rgb(p.skin)
  for (let y = y0 + 1; y <= y1 - 2; y++) for (let x = sx0; x <= sx1; x++) b.px(x, y, (y & 1) ? screen : rgb('#0e2a20'))
  if (side) {
    b.px(sx1 - 1, y0 + 3, glow); b.hline(sx0 + 1, y0 + 6, 2, glow)
  } else {
    b.px(CX - 3, y0 + 3, glow); b.px(CX - 2, y0 + 2, glow); b.px(CX - 1, y0 + 3, glow)
    b.px(CX + 1, y0 + 3, glow); b.px(CX + 2, y0 + 2, glow); b.px(CX + 3, y0 + 3, glow)
    b.hline(CX - 2, y0 + 6, 4, glow); b.px(CX - 3, y0 + 5, glow); b.px(CX + 2, y0 + 5, glow)
    b.px(sx0, y0 + 1, rgb('#ffffff'))
  }
}

function held(b: Buf, p: Chibi, lx: number, cy: number, ry: number, torsoTop: number, legTop: number, view: 'down' | 'up' | 'side') {
  if (!p.held) return
  const hand = torsoTop + 1 + Math.max(2, (SIZES[p.size ?? 'adult'].torsoLen - 3))
  const wood = ramp('#8a5a32')
  const metal = ramp('#c8ccd8')
  const brass = ramp('#d0a040')
  const hx = view === 'side' ? CX + 2 : view === 'up' ? CX - 7 : CX + 6
  switch (p.held) {
    case 'staff': {
      const top = Math.round(cy - ry - 1)
      fill(b, lx, hx, top, hx, FOOT - 1, (x, y) => x === hx && y >= top && y < FOOT, { cx: hx, cy: top, rx: 1.4, ry: 30 }, wood)
      ball(b, hx + 0.5, top - 1, 1.9, 1.9, p.heldColor ?? '#a0e0ff')
      if (view !== 'up') b.px(hx, top - 2, rgb('#ffffff'))
      break
    }
    case 'spear': {
      const top = Math.round(cy - ry - 3)
      fill(b, lx, hx, top, hx, FOOT - 1, (x, y) => x === hx && y >= top && y < FOOT, { cx: hx, cy: top, rx: 1.4, ry: 30 }, wood)
      fill(b, lx, hx - 1, top - 4, hx + 1, top, (x, y) => y >= top - 4 && y <= top && Math.abs(x - hx) <= (y === top - 4 ? 0 : y === top ? 0 : 1), { cx: hx, cy: top - 3, rx: 1.5, ry: 2.5 }, metal)
      break
    }
    case 'net': {
      const nx = view === 'side' ? CX - 1 : CX - 7
      const knot = ramp('#d8c8a0')
      for (let y = hand - 3; y <= hand + 2; y++) for (let x = nx - 1; x <= nx + 2; x++) if ((x + y) % 2 === 0 || y === hand - 3) b.px(x, y, knot[(x + y) % 4 === 0 ? 3 : 1]!)
      break
    }
    case 'spyglass':
      if (view === 'up') break
      for (let x = hx - 2; x <= hx + 3; x++) { b.px(x, hand - 1, brass[x === hx - 2 ? 1 : 3]!); b.px(x, hand, brass[x > hx + 1 ? 0 : 1]!) }
      b.px(hx + 3, hand - 1, rgb('#a0e0ff'))
      break
    case 'pipe': {
      if (view === 'up') break
      const py = Math.round(cy) + 4
      const px0 = view === 'side' ? CX + 4 : CX + 1
      b.hline(px0, py, 3, wood[1]!)
      b.rect(px0 + 3, py - 2, 2, 3, wood[2]!)
      b.px(px0 + 3, py - 2, wood[0]!)
      break
    }
    case 'scroll': {
      const sx = view === 'up' ? CX - 8 : hx - 2
      fill(b, lx, sx, hand - 4, sx + 4, hand + 1, (x, y) => x >= sx && x <= sx + 3 && y >= hand - 4 && y <= hand + 1, { cx: sx + 1, cy: hand - 3, rx: 3, ry: 4 }, ramp('#f0e4c0'))
      for (const y of [hand - 4, hand + 1]) b.hline(sx - 1, y, 6, ramp('#a08a5a')[2]!)
      break
    }
    case 'clock': {
      const cx = view === 'side' ? CX + 3 : CX - 6
      ball(b, cx, hand - 1, 2.4, 2.4, '#ffc040')
      ball(b, cx, hand - 1, 1.5, 1.5, '#f8f0e0')
      b.px(Math.floor(cx), hand - 2, rgb('#1a1028')); b.px(Math.floor(cx), hand - 1, rgb('#1a1028'))
      break
    }
    case 'wrench': {
      fill(b, lx, hx, hand - 6, hx, hand + 1, (x, y) => x === hx && y >= hand - 6 && y <= hand + 1, { cx: hx, cy: hand - 5, rx: 1.4, ry: 8 }, metal)
      b.hline(hx - 1, hand - 7, 3, metal[2]!); b.px(hx - 1, hand - 8, metal[3]!); b.px(hx + 1, hand - 8, metal[1]!)
      break
    }
    case 'cart': {
      if (view === 'up') break
      const x0 = view === 'side' ? CX + 4 : CX + 5
      const c = ramp(p.heldColor ?? p.trim ?? '#ff50c8')
      fill(b, lx, x0, legTop - 2, x0 + 5, FOOT - 2, (x, y) => x >= x0 && x <= x0 + 5 && y >= legTop - 2 && y <= FOOT - 2, { cx: x0 + 2, cy: legTop - 1, rx: 4, ry: 4 }, c, 0, false)
      for (const wx of [x0 + 1, x0 + 4]) b.px(wx, FOOT, rgb('#1a1028'))
      break
    }
  }
}
