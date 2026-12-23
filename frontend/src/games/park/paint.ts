import { dot, ellipse, ellipseShade, line, Pixels, poly, rect, rgb, shade, span, sprite } from './pixels'

/**
 * The pen Thrill Acres draws with: where it draws (a picture and where its corner lies in the
 * world), the time, and shapes stood on the land (boxes, cylinders, discs, poles, lines) projected
 * at an angle and shaded as if lit from the upper left. Coordinates are tiles across and metres up.
 */

/** Half a tile's width and height on the picture, and pixels to a metre up. */
export const HW = 24
export const HH = 12
export const ZPX = 6
const SQ2 = Math.SQRT2

export const pen = {
  px: new Pixels(1, 1),
  /** The world's pixel at the picture's corner. */
  ox: 0,
  oy: 0,
  /** Seconds, for things that move on their own, and the park's clock, for the rides. */
  time: 0,
  clock: 0,
}

export function P(x: number, y: number, z = 0): [number, number] {
  return [(x - y) * HW - pen.ox, (x + y) * HH - z * ZPX - pen.oy]
}

/** A polygon through points on the land, [x, y, z] each. */
export function face(points: [number, number, number][], c: number) {
  const pts: number[] = []
  for (const [x, y, z] of points) {
    const [sx, sy] = P(x, y, z)
    pts.push(sx, sy)
  }
  poly(pen.px, pts, c)
}

/** A flat rectangle at height [z]. */
export function top(x0: number, y0: number, x1: number, y1: number, z: number, c: number) {
  face([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], c)
}

/** A box, its two near sides shaded, a light edge along its top. */
export function box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: number, edge = true) {
  face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(c, 0.8))
  face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shade(c, 0.62))
  top(x0, y0, x1, y1, z1, c)
  if (edge) {
    seg(x0, y1, z1, x1, y1, z1, shade(c, 1.18))
    seg(x1, y0, z1, x1, y1, z1, shade(c, 1.05))
  }
}

/** A standing cylinder of radius [r] tiles, shaded across in bands. */
export function cyl(cx: number, cy: number, r: number, z0: number, z1: number, c: number, cap = true) {
  const px = pen.px
  const [sx, sy0] = P(cx, cy, z0)
  const sy1 = P(cx, cy, z1)[1]
  const rx = r * HW * SQ2
  const ry = r * HH * SQ2
  const bands = [shade(c, 1.14), c, shade(c, 0.8), shade(c, 0.64)]
  const left = sx - rx
  const cuts = [left + rx * 0.45, left + rx * 1.2, left + rx * 1.7].map(Math.round)
  for (let y = Math.round(sy1); y <= Math.round(sy0 + ry); y++) {
    let half = rx
    if (y + 0.5 > sy0) {
      const t = (y + 0.5 - sy0) / ry
      if (t >= 1) continue
      half = rx * Math.sqrt(1 - t * t)
    }
    const x0 = Math.round(sx - half)
    const x1 = Math.round(sx + half)
    let from = x0
    for (let b = 0; b < 4; b++) {
      const to = b < 3 ? Math.min(x1, cuts[b]!) : x1
      if (to > from) span(px, y, from, to, bands[b]!)
      from = Math.max(from, to)
    }
  }
  if (cap) ellipse(px, sx, sy1, rx, ry, shade(c, 1.06))
}

export function disc(cx: number, cy: number, r: number, z: number, c: number) {
  const [sx, sy] = P(cx, cy, z)
  ellipse(pen.px, sx, sy, r * HW * SQ2, r * HH * SQ2, c)
}

/** A soft shadow on the ground. */
export function shadow(cx: number, cy: number, r: number, f = 0.72) {
  const [sx, sy] = P(cx, cy, 0)
  ellipseShade(pen.px, sx, sy, r * HW * SQ2, r * HH * SQ2, f)
}

export function seg(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number, w = 1) {
  const [ax, ay] = P(x0, y0, z0)
  const [bx, by] = P(x1, y1, z1)
  line(pen.px, ax, ay, bx, by, c, w)
}

/** A post from [z0] up to [z1], lit on its left. */
export function pole(x: number, y: number, z0: number, z1: number, c: number, w = 1) {
  const [sx, sy0] = P(x, y, z0)
  const sy1 = P(x, y, z1)[1]
  const x0 = Math.round(sx - w / 2)
  for (let k = 0; k < w; k++) {
    const col = w > 1 && k === w - 1 ? shade(c, 0.7) : w > 2 && k === 0 ? shade(c, 1.15) : c
    for (let y = Math.round(sy1); y <= Math.round(sy0); y++) dot(pen.px, x0 + k, y, col)
  }
}

export function pixel(x: number, y: number, z: number, c: number) {
  const [sx, sy] = P(x, y, z)
  dot(pen.px, sx, sy, c)
}

/** A flag of [w] by [h] pixels at the top of something, waving. */
export function flag(x: number, y: number, z: number, c: number, w = 6, h = 4) {
  const [sx, sy] = P(x, y, z)
  const px = pen.px
  line(px, sx, sy, sx, sy + h + 4, rgb(0x5a5a62))
  for (let i = 0; i < w; i++) {
    const wave = Math.round(Math.sin(pen.time * 6 - i * 0.9) * 1)
    for (let j = 0; j < h; j++) dot(px, sx + 1 + i, sy + j + wave, j === 0 ? shade(c, 1.15) : c)
  }
}

// ── People ──────────────────────────────────────────────────────────────────

const SKINS = [0xf2c79a, 0xd9a173, 0xa8704a, 0x7a4e32, 0xffdcb8].map(rgb)
const HAIRS = [0x2a1e16, 0x6b4426, 0xd8b048, 0x1a1a1a, 0xa04a24, 0x8a8a8a].map(rgb)
const PANTS = [0x2a3a6a, 0x3a3a42, 0x5a4a32, 0x2a4a3a, 0x6a2a3a, 0xc8b890].map(rgb)
export const skinOf = (id: number) => SKINS[(id * 7) % SKINS.length]!
export const hairOf = (id: number) => HAIRS[(id * 13) % HAIRS.length]!
export const pantsOf = (id: number) => PANTS[(id * 5) % PANTS.length]!

export type Pose = 'walk' | 'stand' | 'sit' | 'wave' | 'sweep' | 'fix'

/**
 * A person standing at screen point (sx, sy), their feet there: legs, shirt, arms, head and hair,
 * facing toward the viewer or away, [frame] stepping their walk.
 */
export function person(sx: number, sy: number, id: number, shirt: number, opts: { pose: Pose; frame: number; away: boolean; flip: boolean; pants?: number; hat?: number; skin?: number; hair?: number }) {
  const px = pen.px
  sx = Math.round(sx)
  sy = Math.round(sy)
  const skin = opts.skin ?? skinOf(id)
  const hair = opts.hair ?? hairOf(id)
  const pants = opts.pants ?? pantsOf(id)
  const shoe = rgb(0x22201e)
  const dark = shade(shirt, 0.72)
  const f = opts.flip ? -1 : 1
  const sit = opts.pose === 'sit'
  // Legs, stepping.
  const step = opts.pose === 'walk' ? [0, 1, 0, -1][opts.frame % 4]! : 0
  const legTop = sit ? sy - 3 : sy - 5
  if (sit) {
    rect(px, sx - 2, sy - 3, 4, 1, pants)
    rect(px, sx - 2 + (f > 0 ? 3 : -1), sy - 3, 1, 3, pants)
  } else {
    for (let j = 0; j < 4; j++) {
      dot(px, sx - 1, legTop + j + (j === 3 && step < 0 ? -1 : 0), pants)
      dot(px, sx + 1, legTop + j + (j === 3 && step > 0 ? -1 : 0), pants)
    }
    dot(px, sx - 1 - (step < 0 ? 0 : 0), sy - 1 + (step < 0 ? -1 : 0), shoe)
    dot(px, sx + 1, sy - 1 + (step > 0 ? -1 : 0), shoe)
    if (step) dot(px, sx + step, legTop + 2, pants)
  }
  // Shirt.
  const body = legTop - 5
  rect(px, sx - 2, body, 5, 5, shirt)
  rect(px, sx + (f > 0 ? 2 : -2), body + 1, 1, 4, dark)
  // Arms: swinging, waving, sweeping.
  const swing = opts.pose === 'walk' ? [1, 0, -1, 0][opts.frame % 4]! : 0
  if (opts.pose === 'wave') {
    const up = opts.frame % 2
    dot(px, sx + 3 * f, body - 1 - up, skin)
    dot(px, sx + 3 * f, body, shirt)
    dot(px, sx - 3 * f, body + 1, shirt)
    dot(px, sx - 3 * f, body + 3, skin)
  } else {
    for (const side of [-1, 1]) {
      const s = side * f
      const off = side > 0 ? swing : -swing
      dot(px, sx + 3 * s, body + 1, shirt)
      dot(px, sx + 3 * s, body + 2 + (off > 0 ? -1 : 0), shirt)
      dot(px, sx + 3 * s, body + 3 + (off > 0 ? -1 : off < 0 ? 1 : 0), skin)
    }
  }
  // Head.
  const head = body - 4
  rect(px, sx - 1, head, 3, 3, skin)
  dot(px, sx - 2, head + 1, skin)
  dot(px, sx + 2, head + 1, skin)
  if (opts.hat !== undefined) {
    rect(px, sx - 2, head - 1, 5, 1, opts.hat)
    rect(px, sx - 1, head - 2, 3, 1, opts.hat)
  } else {
    rect(px, sx - 1, head - 1, 3, 1, hair)
    dot(px, sx - 2, head, hair)
    dot(px, sx + 2, head, hair)
  }
  if (opts.away) {
    rect(px, sx - 1, head, 3, 2, opts.hat ?? hair)
    dot(px, sx - 2, head + 1, hair)
    dot(px, sx + 2, head + 1, hair)
  } else {
    // Eyes, looking the way they go.
    dot(px, sx - 1 + (f > 0 ? 1 : 0), head + 1, rgb(0x2a1e16))
    dot(px, sx + 1 + (f > 0 ? 1 : 0), head + 1, rgb(0x2a1e16))
  }
}

/** A rider's head and shoulders seen in a seat; arms up when the ride throws them about. */
export function rider(sx: number, sy: number, id: number, shirt: number, arms = false) {
  const px = pen.px
  sx = Math.round(sx)
  sy = Math.round(sy)
  rect(px, sx - 1, sy - 1, 3, 2, shirt)
  rect(px, sx - 1, sy - 3, 2, 2, skinOf(id))
  dot(px, sx - 1, sy - 4, hairOf(id))
  dot(px, sx, sy - 4, hairOf(id))
  if (arms) {
    dot(px, sx - 2, sy - 3, skinOf(id))
    dot(px, sx - 2, sy - 4, skinOf(id))
    dot(px, sx + 1, sy - 3, skinOf(id))
    dot(px, sx + 1, sy - 4, skinOf(id))
  }
}

// ── Icons: thoughts and signs ───────────────────────────────────────────────

const K: Record<string, number> = {
  k: rgb(0x22201e), w: rgb(0xffffff), y: rgb(0xffd23f), o: rgb(0xd8903a), r: rgb(0xe8402e), g: rgb(0x5ac83a), G: rgb(0x2a7a2a), b: rgb(0x7a4a26),
  u: rgb(0x3a8ae8), U: rgb(0x9ad0ff), s: rgb(0xf2c79a), p: rgb(0xff8ac8), z: rgb(0x8a8e96), Z: rgb(0x5a5e66), c: rgb(0xf8e8c8), m: rgb(0x8a3a22),
}
const ICONS: Record<string, string[]> = {
  happy: ['.yyyyy.', 'yyyyyyy', 'ykyyyky', 'yyyyyyy', 'ykyyyky', 'yykkkyy', '.yyyyy.'],
  sad: ['.UUUUU.', 'UUUUUUU', 'UkUUUkU', 'UUUUUUU', 'UUkkkUU', 'UkUUUkU', '.UUUUU.'],
  angry: ['.rrrrr.', 'rkrrrkr', 'rrkrkrr', 'rrrrrrr', 'rrkkkrr', 'rkrrrkr', '.rrrrr.'],
  sick: ['.ggggg.', 'ggggggg', 'gkgggkg', 'ggggggg', 'gkgkgkg', 'ggkgkgg', '.ggggg.'],
  sleepy: ['kkkk...', '..k....', '.k.kkk.', 'kkkk.k.', '....k..', '...kkk.', '.......'],
  lost: ['.kkkk..', 'kk..kk.', '....kk.', '...kk..', '..kk...', '.......', '..kk...'],
  money: ['..yyy..', '.yykyy.', 'yykkkyy', 'yykyyyy', 'yyykkyy', '.ykkkyy', '..yky..'],
  trash: ['.zzzzz.', 'zzzzzzz', '.ZzZzZ.', '.ZzZzZ.', '.ZzZzZ.', '.ZzZzZ.', '..ZZZ..'],
  burger: ['..ooo..', '.ocooco', 'ooooooo', 'ggggggg', 'mmmmmmm', 'yyyyyyy', '.ooooo.'],
  drink: ['....r..', '...r...', '.uwwwu.', '.uuuuu.', '.uwuuu.', '..uuu..', '..uuu..'],
  toilet: ['.ww....', '.ww....', '.ww....', 'wwwwww.', 'wzzzzw.', '.wwww..', '..ww...'],
  icecream: ['..ppp..', '.ppwpp.', '.ppppp.', '.ooooo.', '..ooo..', '..ooo..', '...o...'],
  balloon: ['..rrr..', '.rrwrr.', '.rrrrr.', '.rrrrr.', '..rrr..', '...k...', '....k..'],
  wrench: ['.z...z.', '.zz.zz.', '..zzz..', '...z...', '...z...', '...Z...', '...Z...'],
  stop: ['.rrrrr.', 'rrrrrrr', 'rrrrrrr', 'rwwwwwr', 'rrrrrrr', 'rrrrrrr', '.rrrrr.'],
  walk: ['...s...', '..uuu..', '.u.u.u.', '...u...', '..k.k..', '.k...k.', '.......'],
  heart: ['.rr.rr.', 'rrrrrrr', 'rwrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  coaster: ['......r', '.....r.', 'r...r..', '.r.r...', '..r....', 'kkkkkkk', 'k.k.k.k'],
}
const icons = new Map<string, Pixels>()
export function icon(name: keyof typeof ICONS | string): Pixels {
  let out = icons.get(name)
  if (!out) {
    out = sprite(ICONS[name] ?? ICONS.lost!, K)
    icons.set(name, out)
  }
  return out
}

/** What a guest's thought (kept as an emoji) looks like in pixels. */
export const THOUGHT_ICON: Record<string, string> = {
  '😄': 'happy', '😞': 'sad', '😠': 'angry', '🤢': 'sick', '😴': 'sleepy', '❓': 'lost', '💸': 'money', '🗑️': 'trash',
  '🍔': 'burger', '🥤': 'drink', '🚻': 'toilet', '🎈': 'balloon', '😍': 'heart',
}

/** A white bubble with an icon in it, its tail pointing down to (sx, sy). */
export function bubble(sx: number, sy: number, name: string) {
  const px = pen.px
  sx = Math.round(sx)
  sy = Math.round(sy)
  const white = rgb(0xffffff)
  const edge = rgb(0x3a3a42)
  const x = sx - 5
  const y = sy - 13
  rect(px, x + 1, y - 1, 9, 1, edge)
  rect(px, x + 1, y + 9, 9, 1, edge)
  rect(px, x - 1 + 1, y, 1, 9, edge)
  rect(px, x + 10, y, 1, 9, edge)
  rect(px, x + 1, y, 9, 9, white)
  dot(px, sx - 1, sy - 4, edge)
  dot(px, sx, sy - 3, edge)
  dot(px, sx, sy - 4, white)
  const art = icon(name)
  for (let j = 0; j < art.h; j++) for (let i = 0; i < art.w; i++) {
    const c = art.data[j * art.w + i]!
    if (c >>> 24) dot(px, x + 2 + i, y + 1 + j, c)
  }
}

/** A sign board with an icon, for stalls. */
export function sign(sx: number, sy: number, name: string, board: number) {
  const px = pen.px
  sx = Math.round(sx)
  sy = Math.round(sy)
  rect(px, sx - 5, sy - 9, 11, 9, shade(board, 0.6))
  rect(px, sx - 4, sy - 8, 9, 7, board)
  const art = icon(name)
  for (let j = 0; j < art.h; j++) for (let i = 0; i < art.w; i++) {
    const c = art.data[j * art.w + i]!
    if (c >>> 24) dot(px, sx - 3 + i, sy - 8 + j, c)
  }
}
