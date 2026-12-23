import { textWidth, write } from '../retro/gfx'
import { COLUMN, type Core, H, W } from './core'

/** Drawing that the side-scrolling shooters share: crisp discs, the walls, sparks, big words. */

/** A filled disc of whole pixels. */
export function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  const cx = Math.round(x)
  const cy = Math.round(y)
  const rr = Math.max(0.5, r)
  for (let dy = -Math.ceil(rr); dy <= Math.ceil(rr); dy++) {
    const half = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)) + 0.35)
    if (half <= 0 && Math.abs(dy) >= rr) continue
    c.fillRect(cx - half, cy + dy, half * 2 + 1, 1)
  }
}

/** A ring of whole pixels. */
export function ring(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  const n = Math.max(8, Math.round(r * 6))
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    c.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1)
  }
}

export function rect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

/** A line of whole pixels. */
export function line(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string) {
  c.fillStyle = color
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
  for (let k = 0; k <= n; k++) c.fillRect(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), 1, 1)
}

/**
 * The walls of the stage as they stand on the screen: [fill] inside, [edge] along the rim and
 * [detail] called for each column to add texture (given screen x, the wall's top and bottom y, the
 * world column, and whether it is the ceiling).
 */
export function walls(c: CanvasRenderingContext2D, core: Core, fill: string, edge: string, detail?: (x: number, y0: number, y1: number, column: number, ceiling: boolean) => void) {
  const w = core.stage.walls
  if (!w) return
  const first = Math.floor(core.scroll / COLUMN)
  const offset = Math.round(core.scroll - first * COLUMN)
  for (let k = 0; k <= W / COLUMN + 1; k++) {
    const column = first + k
    const x = k * COLUMN - offset
    const top = w.top[column] ?? 0
    const bottom = w.bottom[column] ?? 0
    if (top > 0) {
      rect(c, x, 0, COLUMN, top, fill)
      rect(c, x, top - 2, COLUMN, 2, edge)
      detail?.(x, 0, top, column, true)
    }
    if (bottom > 0) {
      rect(c, x, H - bottom, COLUMN, bottom, fill)
      rect(c, x, H - bottom, COLUMN, 2, edge)
      detail?.(x, H - bottom, H, column, false)
    }
  }
}

export function bits(c: CanvasRenderingContext2D, core: Core) {
  for (const bit of core.bits) {
    if (bit.life < 0.1 && Math.floor(bit.life * 60) % 2) continue
    rect(c, bit.x, bit.y, bit.size, bit.size, bit.color)
  }
}

/** Words twice the size of the pixel font, centred at [y]. */
export function banner(c: CanvasRenderingContext2D, text: string, y: number, color: string, shadow = '#000', scale = 2) {
  c.save()
  c.scale(scale, scale)
  const x = (W / scale - textWidth(text)) / 2
  write(c, text, x, y / scale, color, shadow)
  c.restore()
}

/** Stars drifting left at three speeds. */
export function stars(c: CanvasRenderingContext2D, scroll: number, time: number, colors: readonly string[], count = 60) {
  for (let k = 0; k < count; k++) {
    const layer = k % 3
    const speed = [0.15, 0.35, 0.7][layer]!
    const hx = (Math.sin(k * 91.7) * 43758.5453) % 1
    const hy = (Math.sin(k * 37.3) * 12543.12) % 1
    const x = ((Math.abs(hx) * W * 3 - (scroll + time * 20) * speed) % W + W) % W
    const y = Math.abs(hy) * H
    rect(c, x, y, layer === 2 ? 2 : 1, 1, colors[layer]!)
  }
}
