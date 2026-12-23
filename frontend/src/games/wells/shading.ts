/**
 * Volume for flat pixel art: a sprite is read as a rounded form (how far each pixel lies inside its
 * outline), lit from one side, and given light and shadow with an ordered dither, the grain painted
 * sprites of the old handhelds had. Outlines and the darkest pixels are left as they are.
 */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)

/** The ordered-dither threshold at a pixel, 0–1. */
export function bayer(x: number, y: number) {
  return BAYER[(y & 3) * 4 + (x & 3)]!
}

export type Light = { x: number; y: number; strength: number }

/** Light from the upper right, as the battle and the field are lit. */
export const LIGHT: Light = { x: 0.55, y: -0.8, strength: 1 }

/**
 * A copy of [source] with volume: highlights towards the light, shadow away from it, a soft
 * dark rim on the far side, all dithered.
 */
export function volumize(source: HTMLCanvasElement, light: Light = LIGHT): HTMLCanvasElement {
  const w = source.width
  const h = source.height
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const c = out.getContext('2d')!
  c.drawImage(source, 0, 0)
  if (!w || !h) return out
  const image = c.getImageData(0, 0, w, h)
  const d = image.data
  // Depth: the distance of each pixel from the nearest empty one, by two passes (a chamfer map).
  const depth = new Float32Array(w * h)
  const big = 1e6
  for (let i = 0; i < w * h; i++) depth[i] = d[i * 4 + 3]! > 40 ? big : 0
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : depth[y * w + x]!)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    if (!depth[i]) continue
    depth[i] = Math.min(depth[i]!, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4)
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x
    if (!depth[i]) continue
    depth[i] = Math.min(depth[i]!, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4)
  }
  // A rounded height from the depth, so the slope is steep at the rim and flat in the middle.
  let deepest = 1
  for (let i = 0; i < w * h; i++) deepest = Math.max(deepest, depth[i]!)
  const scale = Math.min(6, deepest)
  const height = (x: number, y: number) => {
    const v = Math.min(1, at(x, y) / scale)
    return Math.sqrt(Math.max(0, 1 - (1 - v) * (1 - v)))
  }
  const len = Math.hypot(light.x, light.y)
  const lx = light.x / len
  const ly = light.y / len
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4
    if (d[i + 3]! < 40) continue
    const r = d[i]!
    const g = d[i + 1]!
    const b = d[i + 2]!
    const lum = r * 0.3 + g * 0.59 + b * 0.11
    // Outlines stay outlines.
    if (lum < 34) continue
    const nx = height(x - 1, y) - height(x + 1, y)
    const ny = height(x, y - 1) - height(x, y + 1)
    const facing = -(nx * lx + ny * ly) * 2.2
    // Overall, the side towards the light is brighter, the far side and the lower half darker.
    const across = ((x / w - 0.5) * lx + (y / h - 0.5) * ly) * 0.9
    const k = Math.max(-1, Math.min(1, (facing + across) * light.strength))
    const t = bayer(x, y)
    let amount = 0
    if (k > 0.25) amount = k - 0.25 > t * 0.75 ? 0.22 : 0.08
    else if (k < -0.2) amount = -0.2 - k > t * 0.8 ? -0.3 : -0.12
    if (!amount) continue
    if (amount > 0) {
      d[i] = r + (255 - r) * amount
      d[i + 1] = g + (255 - g) * amount
      d[i + 2] = b + (255 - b) * amount * 0.8
    } else {
      // Shadows lean cool.
      d[i] = r * (1 + amount)
      d[i + 1] = g * (1 + amount)
      d[i + 2] = Math.min(255, b * (1 + amount * 0.7) + 6)
    }
  }
  c.putImageData(image, 0, 0)
  return out
}
