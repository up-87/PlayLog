/**
 * Painting pixel by pixel into a buffer, for the adventure games' tiles: no smoothing, no
 * blurred edges, every pixel placed. A chunk of map is painted once into a buffer and kept as a
 * canvas until a tile in it changes.
 */
export type Color = number

const cache = new Map<string, Color>()

/** A colour from '#rrggbb' (or '#rrggbbaa'), as the buffer keeps it. */
export function rgb(hex: string): Color {
  let c = cache.get(hex)
  if (c !== undefined) return c
  const n = parseInt(hex.slice(1, 7), 16)
  const a = hex.length > 7 ? parseInt(hex.slice(7, 9), 16) : 255
  c = ((a << 24) | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0
  cache.set(hex, c)
  return c
}

/** [hex] made lighter (amount > 0) or darker (< 0), as a '#rrggbb'. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1, 7), 16)
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount))))
  const r = f(n >> 16)
  const g = f((n >> 8) & 0xff)
  const b = f(n & 0xff)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

/** A number from 0 to 1, always the same for the same [a], [b], [c]. */
export function noise(a: number, b: number, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Smooth noise from 0 to 1 that changes slowly over [scale] pixels: patches, not speckles. */
export function field(x: number, y: number, scale: number, seed = 0): number {
  const fx = x / scale
  const fy = y / scale
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const tx = fx - x0
  const ty = fy - y0
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)
  const a = noise(x0, y0, seed)
  const b = noise(x0 + 1, y0, seed)
  const c = noise(x0, y0 + 1, seed)
  const d = noise(x0 + 1, y0 + 1, seed)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

/** Two octaves of [field], for ground that varies both broadly and a little. */
export const field2 = (x: number, y: number, scale: number, seed = 0) => field(x, y, scale, seed) * 0.7 + field(x, y, scale / 3, seed + 7) * 0.3

/** A colour between [a] and [b] (both '#rrggbb'), [t] from 0 to 1. */
export function mix(a: string, b: string, t: number): string {
  const na = parseInt(a.slice(1, 7), 16)
  const nb = parseInt(b.slice(1, 7), 16)
  const ch = (shift: number) => Math.round(((na >> shift) & 0xff) * (1 - t) + ((nb >> shift) & 0xff) * t)
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`
}

/** Ordered dither: whether a pixel at [x], [y] should take the next tone at level [t] (0–1). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const dither = (x: number, y: number, t: number) => t * 16 > BAYER[(y & 3) * 4 + (x & 3)]! + 0.5

export class Buf {
  readonly data: Uint32Array
  readonly image: ImageData
  readonly w: number
  readonly h: number
  /** How dark each pixel's shadow already is (0–255), so shadows that overlap do not darken twice. */
  readonly shadows: Uint8Array
  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.image = new ImageData(w, h)
    this.data = new Uint32Array(this.image.data.buffer)
    this.shadows = new Uint8Array(w * h)
  }

  /**
   * Lays a shadow of strength [k] (0–1) on a pixel, tinted cool, as the sun throws it: where a
   * shadow lies already, only the darker of the two counts.
   */
  shade(x: number, y: number, k: number) {
    x |= 0
    y |= 0
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    const i = y * this.w + x
    const want = Math.round(k * 255)
    const had = this.shadows[i]!
    if (want <= had) return
    const c = this.data[i]!
    // Undo the shadow there was, then lay the deeper one: dim, and lean towards blue.
    const f = (v: number, blue: boolean, level: number) => {
      const d = level / 255
      return v * (1 - d * (blue ? 0.42 : 0.55))
    }
    const unf = (v: number, blue: boolean, level: number) => {
      const d = level / 255
      return v / (1 - d * (blue ? 0.42 : 0.55))
    }
    const ch = (shift: number, blue: boolean) => {
      const base = unf((c >>> shift) & 0xff, blue, had)
      return Math.max(0, Math.min(255, Math.round(f(base, blue, want))))
    }
    this.data[i] = ((c & 0xff000000) | (ch(16, true) << 16) | (ch(8, false) << 8) | ch(0, false)) >>> 0
    this.shadows[i] = want
  }

  /** A soft-edged shadow ellipse, darkest in its middle. */
  shadowOval(cx: number, cy: number, rx: number, ry: number, k: number) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx + 0.5) / rx
        const dy = (y - cy + 0.5) / ry
        const d = dx * dx + dy * dy
        if (d > 1) continue
        this.shade(x, y, d > 0.7 ? k * 0.6 : k)
      }
    }
  }

  /** A shadow over a box, its edge a little softer. */
  shadowRect(x0: number, y0: number, w: number, h: number, k: number) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const edge = x === x0 || y === y0 + h - 1 || x === x0 + w - 1
      this.shade(x, y, edge ? k * 0.6 : k)
    }
  }

  px(x: number, y: number, c: Color) {
    x |= 0
    y |= 0
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    if (c >>> 24 === 255) {
      // Paint laid fresh over a shadow takes the light again.
      this.data[y * this.w + x] = c
      this.shadows[y * this.w + x] = 0
    } else if (c >>> 24) this.data[y * this.w + x] = blend(this.data[y * this.w + x]!, c)
  }

  get(x: number, y: number): Color {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0
    return this.data[(y | 0) * this.w + (x | 0)]!
  }

  rect(x: number, y: number, w: number, h: number, c: Color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c)
  }

  /** A filled disc, pixel-exact. */
  disc(cx: number, cy: number, r: number, c: Color) {
    const r2 = r * r + r * 0.8
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx + 0.5
        const dy = y - cy + 0.5
        if (dx * dx + dy * dy <= r2) this.px(x, y, c)
      }
    }
  }

  /** A filled ellipse. */
  oval(cx: number, cy: number, rx: number, ry: number, c: Color) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx + 0.5) / rx
        const dy = (y - cy + 0.5) / ry
        if (dx * dx + dy * dy <= 1.05) this.px(x, y, c)
      }
    }
  }

  hline(x: number, y: number, w: number, c: Color) {
    for (let i = 0; i < w; i++) this.px(x + i, y, c)
  }

  vline(x: number, y: number, h: number, c: Color) {
    for (let j = 0; j < h; j++) this.px(x, y + j, c)
  }

  /** Rows of letters, a letter a colour, '.' nothing, stamped at [x], [y]. */
  art(rows: readonly string[], colors: Record<string, Color>, x: number, y: number, mirror = false) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = colors[row[i]!]
        if (c !== undefined) this.px(mirror ? x + row.length - 1 - i : x + i, y + j, c)
      }
    })
  }

  /** Everything painted so far gets a one-pixel outline in [c] where it meets nothing. */
  outline(x0: number, y0: number, w: number, h: number, c: Color) {
    const marks: number[] = []
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (this.get(x, y)) continue
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) marks.push(x, y)
      }
    }
    for (let i = 0; i < marks.length; i += 2) this.px(marks[i]!, marks[i + 1]!, c)
  }

  canvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = this.w
    canvas.height = this.h
    canvas.getContext('2d')?.putImageData(this.image, 0, 0)
    return canvas
  }
}

function blend(under: Color, over: Color): Color {
  const a = (over >>> 24) / 255
  const mix = (shift: number) => Math.round(((over >>> shift) & 0xff) * a + ((under >>> shift) & 0xff) * (1 - a))
  return ((Math.max(under >>> 24, over >>> 24) << 24) | (mix(16) << 16) | (mix(8) << 8) | mix(0)) >>> 0
}

/** A sprite's rows and palette, baked to a canvas once (and once mirrored). */
const sprites = new WeakMap<readonly string[], Map<string, HTMLCanvasElement>>()

export function sprite(rows: readonly string[], colors: Record<string, string>, mirror = false): HTMLCanvasElement {
  let byKey = sprites.get(rows)
  if (!byKey) sprites.set(rows, (byKey = new Map()))
  const k = `${mirror ? 1 : 0}${JSON.stringify(colors)}`
  let canvas = byKey.get(k)
  if (!canvas) {
    const w = Math.max(...rows.map(r => r.length))
    const b = new Buf(w, rows.length)
    const palette: Record<string, Color> = {}
    for (const [letter, hex] of Object.entries(colors)) palette[letter] = rgb(hex)
    b.art(rows.map(r => r.padEnd(w, '.')), palette, 0, 0, mirror)
    canvas = b.canvas()
    byKey.set(k, canvas)
  }
  return canvas
}

/** Draws [rows] centred on [x] with its feet at [y]. */
export function put(context: CanvasRenderingContext2D, rows: readonly string[], colors: Record<string, string>, x: number, y: number, mirror = false) {
  const canvas = sprite(rows, colors, mirror)
  context.drawImage(canvas, Math.round(x - canvas.width / 2), Math.round(y - canvas.height))
}

/** A drawing made by [paint] on a [w] × [h] buffer, kept under [key]. */
const made = new Map<string, HTMLCanvasElement>()
export function drawing(key: string, w: number, h: number, paint: (b: Buf) => void): HTMLCanvasElement {
  let canvas = made.get(key)
  if (!canvas) {
    const b = new Buf(w, h)
    paint(b)
    canvas = b.canvas()
    made.set(key, canvas)
    if (made.size > 600) made.delete(made.keys().next().value!)
  }
  return canvas
}
