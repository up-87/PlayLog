/**
 * Bunny Hill's picture: a round hill seen from above at a slant, the path circling it two and a half times
 * from the meadow in front up to the clover on top. The slant is steep enough that every stone stays
 * in sight, even round the back; what lies farther off is drawn smaller.
 */
export const W = 160
export const H = 126
/** The middle of the hill's foot, its radii there, and how high it rises. */
const BX = 80
const BY = 72
const RX = 72
const RY = 42
const HT = 26
const TURNS = 2.5
/** The summit, where the clover grows. */
export const PEAK = { x: BX, y: BY - HT }
/** The hill's foot. */
export const FOOT = { cx: BX, cy: BY, rx: RX, ry: RY }
type Point = { x: number; y: number }

/** A point on the hill [h] of the way up, round at [angle] (π/2 at the front). */
export function onHill(h: number, angle: number): Point {
  const r = 1 - h
  return { x: BX + Math.cos(angle) * r * RX, y: BY - h * HT + Math.sin(angle) * r * RY }
}

/** How big things are drawn at height [y] on the picture: 1 in front, smaller farther off. */
export const scaleAt = (y: number) => 0.58 + 0.42 * Math.min(Math.max((y - (BY - RY)) / (2 * RY), 0), 1)

/** The path's centre line, finely sampled: in from the meadow, then circling up to the summit. */
export const LINE: Point[] = (() => {
  const points: Point[] = [{ x: BX, y: BY + RY + 10 }]
  const steps = 900
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    points.push(onHill(u * 0.93, Math.PI / 2 + u * TURNS * Math.PI * 2))
  }
  return points
})()

/** Stones [count] along the line, spaced evenly as seen from close by (closer together far off). */
export function stonesAlong(count: number): Point[] {
  const start = 1
  const weights = [0]
  for (let i = start + 1; i < LINE.length; i++) {
    const a = LINE[i - 1]!
    const b = LINE[i]!
    weights.push(weights.at(-1)! + Math.hypot(b.x - a.x, b.y - a.y) / scaleAt((a.y + b.y) / 2))
  }
  const total = weights.at(-1)!
  const out: Point[] = []
  for (let n = 0; n < count; n++) {
    const target = (n / count) * total * 0.97 + total * 0.01
    let i = weights.findIndex(w => w >= target)
    if (i < 1) i = 1
    const f = (target - weights[i - 1]!) / (weights[i]! - weights[i - 1]! || 1)
    const a = LINE[start + i - 1]!
    const b = LINE[start + i]!
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })
  }
  return out
}
