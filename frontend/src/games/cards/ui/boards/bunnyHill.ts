/**
 * Bunny Hill's picture: a hill seen from the side, the path winding up its face in switchbacks from
 * the meadow to the clover on top. Higher up is farther off, so stones and bunnies grow smaller.
 */
export const W = 160
export const H = 124
/** The summit, where the clover grows. */
export const PEAK = { x: 80, y: 21 }
/** The hill's outline, foot to foot over the top. */
export const HILL = `M-12,114 C14,108 34,70 52,44 C62,28 70,${PEAK.y - 6} 80,${PEAK.y - 6} C90,${PEAK.y - 6} 98,28 108,44 C126,70 146,108 172,114 Z`

/** The switchbacks: each row's height and half width, the first starting at the right going left. */
const ROWS = [
  { y: 101, half: 64 },
  { y: 87, half: 54 },
  { y: 74, half: 44 },
  { y: 62, half: 34 },
  { y: 51, half: 25 },
  { y: 41, half: 16 },
]

/** How big things are drawn at height [y]: 1 at the foot, smaller towards the top. */
export const scaleAt = (y: number) => 0.5 + 0.5 * Math.min(Math.max((y - PEAK.y) / (ROWS[0]!.y - PEAK.y), 0), 1)

type Point = { x: number; y: number }

function cubic(a: Point, b: Point, c: Point, d: Point, steps: number): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps
    const u = 1 - t
    return { x: u ** 3 * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t ** 3 * d.x, y: u ** 3 * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t ** 3 * d.y }
  })
}

/** The path's centre line, finely sampled, from the meadow to the summit. */
export const LINE: Point[] = (() => {
  const points: Point[] = [{ x: 118, y: ROWS[0]!.y + 9 }, { x: 118, y: ROWS[0]!.y }]
  ROWS.forEach((row, index) => {
    const dir = index % 2 === 0 ? -1 : 1
    const end = { x: 80 + dir * row.half, y: row.y }
    const from = points.at(-1)!
    const steps = Math.ceil(Math.abs(end.x - from.x) / 1.5)
    for (let i = 1; i <= steps; i++) points.push({ x: from.x + ((end.x - from.x) * i) / steps, y: row.y })
    const next = ROWS[index + 1]
    if (next) {
      // Round the bend, bulging outwards, up to the next row.
      const start = { x: 80 + dir * next.half, y: next.y }
      const r = (row.y - next.y) * 0.75
      points.push(...cubic(end, { x: end.x + dir * r, y: end.y }, { x: start.x + dir * r, y: start.y }, start, 14))
    } else {
      points.push(...cubic(end, { x: end.x + dir * 8, y: end.y }, { x: PEAK.x + dir * 8, y: PEAK.y + 2 }, { x: PEAK.x, y: PEAK.y + 2 }, 14))
    }
  })
  return points
})()

/** Stones [count] along the line, spaced evenly as seen from close by (closer together far off). */
export function stonesAlong(count: number): Point[] {
  const start = 2
  const weights = [0]
  for (let i = start + 1; i < LINE.length; i++) {
    const a = LINE[i - 1]!
    const b = LINE[i]!
    weights.push(weights.at(-1)! + Math.hypot(b.x - a.x, b.y - a.y) / scaleAt((a.y + b.y) / 2))
  }
  const total = weights.at(-1)!
  const out: Point[] = []
  // The last stone stays a step short of the summit.
  for (let n = 0; n < count; n++) {
    const target = (n / count) * total * 0.985 + total * 0.004
    let i = weights.findIndex((w) => w >= target)
    if (i < 1) i = 1
    const f = (target - weights[i - 1]!) / (weights[i]! - weights[i - 1]! || 1)
    const a = LINE[start + i - 1]!
    const b = LINE[start + i]!
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })
  }
  return out
}
