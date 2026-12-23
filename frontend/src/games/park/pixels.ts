/**
 * Thrill Acres paints pixel by pixel into a small picture, with no smoothing at its edges, and
 * blows it up on the screen: pixel art. Colours here are packed as the canvas keeps them in
 * memory (alpha, blue, green, red, high to low byte); [rgb] packs a 0xRRGGBB.
 */

export class Pixels {
  w = 0
  h = 0
  data = new Uint32Array(0)
  image?: ImageData

  constructor(w = 0, h = 0) {
    if (w && h) this.resize(w, h)
  }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return
    this.w = w
    this.h = h
    if (typeof ImageData !== 'undefined') {
      this.image = new ImageData(w, h)
      this.data = new Uint32Array(this.image.data.buffer)
    } else this.data = new Uint32Array(w * h)
  }
}

const cache = new Map<number, number>()
export function rgb(hex: number): number {
  let out = cache.get(hex)
  if (out === undefined) {
    out = (0xff000000 | ((hex & 0xff) << 16) | (hex & 0xff00) | ((hex >> 16) & 0xff)) >>> 0
    cache.set(hex, out)
  }
  return out
}
export const css = (hex: string) => rgb(parseInt(hex.slice(1), 16))

/** [c] made darker (f < 1) or lighter (f > 1). */
export function shade(c: number, f: number): number {
  const r = Math.min(255, Math.round((c & 0xff) * f))
  const g = Math.min(255, Math.round(((c >> 8) & 0xff) * f))
  const b = Math.min(255, Math.round(((c >> 16) & 0xff) * f))
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0
}
/** Between [a] and [b], [t] of the way. */
export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 0xff) * (1 - t) + ((b >> s) & 0xff) * t)
  return (0xff000000 | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0
}

/** A row of pixels from x0 up to (not with) x1. */
export function span(px: Pixels, y: number, x0: number, x1: number, c: number) {
  if (y < 0 || y >= px.h) return
  if (x0 < 0) x0 = 0
  if (x1 > px.w) x1 = px.w
  if (x1 <= x0) return
  px.data.fill(c, y * px.w + x0, y * px.w + x1)
}

/** A row darkened or lightened by [f], for shadows and light. */
export function spanShade(px: Pixels, y: number, x0: number, x1: number, f: number) {
  if (y < 0 || y >= px.h) return
  if (x0 < 0) x0 = 0
  if (x1 > px.w) x1 = px.w
  const d = px.data
  for (let i = y * px.w + x0, end = y * px.w + x1; i < end; i++) d[i] = shade(d[i]!, f)
}

/** A row blended with [c], [a] of the way (0–1). */
export function spanBlend(px: Pixels, y: number, x0: number, x1: number, c: number, a: number) {
  if (y < 0 || y >= px.h) return
  if (x0 < 0) x0 = 0
  if (x1 > px.w) x1 = px.w
  const d = px.data
  for (let i = y * px.w + x0, end = y * px.w + x1; i < end; i++) d[i] = mix(d[i]!, c, a)
}

export function dot(px: Pixels, x: number, y: number, c: number) {
  x = Math.round(x)
  y = Math.round(y)
  if (x >= 0 && y >= 0 && x < px.w && y < px.h) px.data[y * px.w + x] = c
}

export function rect(px: Pixels, x: number, y: number, w: number, h: number, c: number) {
  x = Math.round(x)
  y = Math.round(y)
  for (let j = 0; j < h; j++) span(px, y + j, x, x + w, c)
}

type Painter = (y: number, x0: number, x1: number) => void

/** Fills a polygon, given as x, y, x, y…, row by row through the pixels' centres. */
export function fillPoly(pts: number[], paint: Painter, clipH = 1e9) {
  const n = pts.length / 2
  if (n < 3) return
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 1; i < pts.length; i += 2) {
    if (pts[i]! < minY) minY = pts[i]!
    if (pts[i]! > maxY) maxY = pts[i]!
  }
  const y0 = Math.max(0, Math.ceil(minY - 0.5))
  const y1 = Math.min(clipH - 1, Math.floor(maxY - 0.5))
  const xs: number[] = []
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5
    xs.length = 0
    for (let i = 0; i < n; i++) {
      const ax = pts[i * 2]!
      const ay = pts[i * 2 + 1]!
      const bx = pts[((i + 1) % n) * 2]!
      const by = pts[((i + 1) % n) * 2 + 1]!
      if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) paint(y, Math.round(xs[k]!), Math.round(xs[k + 1]!))
  }
}

export function poly(px: Pixels, pts: number[], c: number) {
  fillPoly(pts, (y, x0, x1) => span(px, y, x0, x1, c), px.h)
}
export function polyShade(px: Pixels, pts: number[], f: number) {
  fillPoly(pts, (y, x0, x1) => spanShade(px, y, x0, x1, f), px.h)
}
export function polyBlend(px: Pixels, pts: number[], c: number, a: number) {
  fillPoly(pts, (y, x0, x1) => spanBlend(px, y, x0, x1, c, a), px.h)
}

/** A filled ellipse; [paint] may shade each row by where it is across. */
export function ellipse(px: Pixels, cx: number, cy: number, rx: number, ry: number, c: number) {
  ellipseRows(cx, cy, rx, ry, (y, x0, x1) => span(px, y, x0, x1, c))
}
export function ellipseShade(px: Pixels, cx: number, cy: number, rx: number, ry: number, f: number) {
  ellipseRows(cx, cy, rx, ry, (y, x0, x1) => spanShade(px, y, x0, x1, f))
}
export function ellipseRows(cx: number, cy: number, rx: number, ry: number, paint: Painter) {
  if (rx < 0.5 || ry < 0.5) {
    paint(Math.round(cy), Math.round(cx), Math.round(cx) + 1)
    return
  }
  const y0 = Math.ceil(cy - ry - 0.5)
  const y1 = Math.floor(cy + ry - 0.5)
  for (let y = y0; y <= y1; y++) {
    const t = (y + 0.5 - cy) / ry
    const half = rx * Math.sqrt(Math.max(0, 1 - t * t))
    paint(y, Math.round(cx - half), Math.round(cx + half))
  }
}

/** A line [w] pixels thick, with no smoothing. */
export function line(px: Pixels, x0: number, y0: number, x1: number, y1: number, c: number, w = 1) {
  x0 = Math.round(x0)
  y0 = Math.round(y0)
  x1 = Math.round(x1)
  y1 = Math.round(y1)
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  const half = Math.floor((w - 1) / 2)
  const d = px.data
  for (let guard = 0; guard < 4000; guard++) {
    if (w === 1) {
      if (x0 >= 0 && y0 >= 0 && x0 < px.w && y0 < px.h) d[y0 * px.w + x0] = c
    } else rect(px, x0 - half, y0 - half, w, w, c)
    if (x0 === x1 && y0 === y1) break
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x0 += sx
    }
    if (e2 <= dx) {
      err += dx
      y0 += sy
    }
  }
}

/** Copies [src] onto [dst] at (x, y), skipping its clear pixels. */
export function blit(dst: Pixels, src: Pixels, x: number, y: number) {
  x = Math.round(x)
  y = Math.round(y)
  for (let j = 0; j < src.h; j++) {
    const ty = y + j
    if (ty < 0 || ty >= dst.h) continue
    for (let i = 0; i < src.w; i++) {
      const tx = x + i
      if (tx < 0 || tx >= dst.w) continue
      const c = src.data[j * src.w + i]!
      if (c >>> 24) dst.data[ty * dst.w + tx] = c
    }
  }
}

/** A little picture from rows of letters, each letter a colour from [palette] ('.' is clear). */
export function sprite(rows: string[], palette: Record<string, number>): Pixels {
  const out = new Pixels(rows[0]!.length, rows.length)
  out.data.fill(0)
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = palette[row[x]!]
      if (c !== undefined) out.data[y * out.w + x] = c
    }
  })
  return out
}
