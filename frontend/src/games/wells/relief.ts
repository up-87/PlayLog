import { bayer } from './shading'

/**
 * Depth for the still layer of a place, worked on its pixels once when the place is drawn:
 * where two grounds meet (grass and path, grass and sand) the border wanders instead of following
 * the tile grid, everything tall throws a shadow away from the sun (down and to the right), and
 * the ground darkens softly at the foot of walls, trees and houses.
 */

const T = 16

export type ReliefInput = {
  tiles: readonly string[]
  /** How tall what stands on a tile is, in pixels (0 for flat ground), and how much of the tile it covers. */
  tall: (char: string) => { h: number; shape: 'full' | 'round' | 'small' } | undefined
  /** Boxes of houses: pixel rectangles and their height. */
  blocks: { x: number; y: number; w: number; h: number; height: number }[]
  /** How dark the shadows fall, 0–1. */
  strength: number
}

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function noise(px: number, py: number, size: number, seed: number) {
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

export function relief(canvas: HTMLCanvasElement, input: ReliefInput) {
  const c = canvas.getContext('2d')!
  const tw = input.tiles[0]!.length
  const th = input.tiles.length
  const w = tw * T
  const h = th * T
  const image = c.getImageData(0, 0, w, h)
  const d = image.data
  const charAt = (tx: number, ty: number) => (tx < 0 || ty < 0 || tx >= tw || ty >= th ? '#' : input.tiles[ty]![tx]!)

  // Heights at half resolution.
  const cw = w >> 1
  const ch = h >> 1
  const height = new Float32Array(cw * ch)
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const tall = input.tall(charAt(tx, ty))
    if (!tall) continue
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const px = tx * 8 + i
      const py = ty * 8 + j
      let hh = tall.h
      if (tall.shape === 'round') {
        // A crown seen from above: round, standing a little above its tile.
        const dx = i - 3.5
        const dy = j - 2.5
        const r = Math.hypot(dx, dy * 1.1)
        if (r > 4.6) continue
        hh = tall.h * Math.sqrt(1 - (r / 5) ** 2)
      } else if (tall.shape === 'small') {
        if (i < 2 || i > 5 || j < 3) continue
      }
      height[py * cw + px] = Math.max(height[py * cw + px]!, hh)
    }
  }
  for (const b of input.blocks) {
    for (let py = Math.max(0, b.y >> 1); py < Math.min(ch, (b.y + b.h) >> 1); py++)
      for (let px = Math.max(0, b.x >> 1); px < Math.min(cw, (b.x + b.w) >> 1); px++) height[py * cw + px] = Math.max(height[py * cw + px]!, b.height)
  }

  // Shadow: march towards the sun; whatever stands higher than the ray throws its shade here.
  // Two rays a little apart give a soft edge. Ambient shade: how near the closest tall thing is.
  const sunX = -1
  const sunY = -0.75
  const slope = 4
  const reach = 10
  const shadow = new Float32Array(cw * ch)
  const near = new Float32Array(cw * ch)
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const i = py * cw + px
    if (height[i]! > 0) continue
    let hit = 0
    for (const spread of [-0.18, 0.18]) {
      for (let k = 1; k <= reach; k++) {
        const qx = Math.round(px + (sunX + spread * sunY) * k)
        const qy = Math.round(py + (sunY - spread * sunX) * k)
        if (qx < 0 || qy < 0 || qx >= cw || qy >= ch) break
        const hq = height[qy * cw + qx]! / 2
        if (hq > k * slope * 0.5) {
          hit += 0.5
          break
        }
      }
    }
    shadow[i] = hit
    let best = 9
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const qx = px + dx
      const qy = py + dy
      if (qx < 0 || qy < 0 || qx >= cw || qy >= ch) continue
      if (height[qy * cw + qx]! > 0) best = Math.min(best, Math.hypot(dx, dy))
    }
    near[i] = best
  }

  const s = input.strength
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y >> 1) * cw + (x >> 1)
    if (height[i]! > 0) continue
    const p = (y * w + x) * 4
    const t = bayer(x, y)
    let dark = 0
    const sh = shadow[i]!
    if (sh >= 1) dark += 0.24 * s
    else if (sh > 0 && t < 0.5) dark += 0.24 * s
    const n = near[i]!
    if (n < 5) {
      const k = (1 - n / 5) * 0.22 * s
      if (k > t * 0.25) dark += k
    }
    if (!dark) continue
    dark = Math.min(0.5, dark)
    // Shade leans cool and a little blue, as shade outdoors does.
    d[p] = d[p]! * (1 - dark)
    d[p + 1] = d[p + 1]! * (1 - dark * 0.92)
    d[p + 2] = Math.min(255, d[p + 2]! * (1 - dark * 0.7) + dark * 14)
  }
  c.putImageData(image, 0, 0)
}

/**
 * Where tiles of different ground meet, pixels near the edge take the other ground's look, along
 * a line that wanders: the tile centres blended smoothly, nudged by noise. A pixel that changes
 * takes its colour from the neighbouring tile, mirrored across the edge, so the texture carries on.
 */
export function borders(canvas: HTMLCanvasElement, tiles: readonly string[], ground: (char: string) => string | undefined) {
  const c = canvas.getContext('2d')!
  const tw = tiles[0]!.length
  const th = tiles.length
  const w = tw * T
  const image = c.getImageData(0, 0, w, th * T)
  const d = image.data
  const charAt = (tx: number, ty: number) => tiles[ty]![tx]!
  const kind: (string | undefined)[] = []
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) kind.push(ground(charAt(tx, ty)))
  const kindAt = (tx: number, ty: number) => (tx < 0 || ty < 0 || tx >= tw || ty >= th ? undefined : kind[ty * tw + tx])
  const src = new Uint8ClampedArray(d)
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const here = kindAt(tx, ty)
    if (!here) continue
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
    if (!sides.some(([dx, dy]) => { const k = kindAt(tx + dx, ty + dy); return k && k !== here })) continue
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const px = tx * T + i
      const py = ty * T + j
      // How much this pixel belongs to its own ground: tile centres blended.
      const fx = px / T - 0.5
      const fy = py / T - 0.5
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const ax = fx - x0
      const ay = fy - y0
      const own = (x: number, y: number) => { const k = kindAt(x, y); return !k || k === here ? 1 : 0 }
      const v = (own(x0, y0) * (1 - ax) + own(x0 + 1, y0) * ax) * (1 - ay) + (own(x0, y0 + 1) * (1 - ax) + own(x0 + 1, y0 + 1) * ax) * ay
      const wobble = (noise(px, py, 6, 3) - 0.5) * 0.5 + (noise(px, py, 2.5, 4) - 0.5) * 0.18
      if (v + wobble >= 0.5) continue
      // Take the look of the nearest other ground across an edge.
      let best: [number, number] | undefined
      let bestDist = 99
      for (const [dx, dy] of sides) {
        const k = kindAt(tx + dx, ty + dy)
        if (!k || k === here) continue
        const dist = dx === 1 ? T - 1 - i : dx === -1 ? i : dy === 1 ? T - 1 - j : j
        if (dist < bestDist) {
          bestDist = dist
          best = [dx, dy]
        }
      }
      if (!best) {
        // A corner: mirror through it.
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
          const k = kindAt(tx + dx, ty + dy)
          if (k && k !== here) best = [dx, dy]
        }
        if (!best) continue
      }
      const [dx, dy] = best
      const mx = dx === 1 ? 2 * (tx + 1) * T - px - 1 : dx === -1 ? 2 * tx * T - px - 1 : px
      const my = dy === 1 ? 2 * (ty + 1) * T - py - 1 : dy === -1 ? 2 * ty * T - py - 1 : py
      const p = (py * w + px) * 4
      const q = (my * w + mx) * 4
      d[p] = src[q]!
      d[p + 1] = src[q + 1]!
      d[p + 2] = src[q + 2]!
    }
  }
  c.putImageData(image, 0, 0)
}
