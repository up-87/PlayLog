import { bayer } from './shading'

/**
 * Tree crowns drawn as one mass: each tree a round crown made of smaller clumps of leaves, lit
 * from the upper left, crowns that touch running into each other, an outline only round the
 * whole. Pixels that lie above their own tree's tile also go to [over], drawn above walkers, so
 * someone behind a tree is hidden by it.
 */

type Crown = { x: number; y: number; r: number; top: number; tone: number; pine: boolean; fruit: boolean }

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)] as [number, number, number]

export type CanopyColors = { leaf: string; leafD: string; leafL: string; trunk: string }

export function trunk(c: CanvasRenderingContext2D, x: number, y: number, color: string) {
  // A short trunk and roots, mostly hidden by the crown above.
  const dark = '#2a1a10'
  c.fillStyle = dark
  c.fillRect(x + 5, y + 6, 6, 9)
  c.fillRect(x + 3, y + 13, 10, 2)
  c.fillStyle = color
  c.fillRect(x + 6, y + 6, 4, 8)
  c.fillRect(x + 4, y + 13, 2, 1)
  c.fillRect(x + 10, y + 13, 2, 1)
  c.fillStyle = '#00000044'
  c.fillRect(x + 8, y + 6, 2, 8)
}

export function canopy(ground: CanvasRenderingContext2D, over: CanvasRenderingContext2D, tiles: readonly string[], colors: CanopyColors, ok: (tx: number, ty: number) => boolean) {
  const T = 16
  const tw = tiles[0]!.length
  const th = tiles.length
  const crowns: Crown[] = []
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const ch = tiles[ty]![tx]!
    if ((ch !== 'T' && ch !== 't') || !ok(tx, ty)) continue
    const n = hash(tx * 7.1 + ty * 13.3)
    const m = hash(tx * 3.7 + ty * 5.9 + 1)
    const pine = ch === 't'
    const isT = (x: number, y: number) => { const c = tiles[y]?.[x]; return c === 'T' || c === 't' }
    const dense = isT(tx - 1, ty) && isT(tx + 1, ty) && isT(tx, ty - 1) && isT(tx, ty + 1)
    const j = dense ? 7 : 3
    crowns.push({ x: tx * T + 8 + (n - 0.5) * j, y: ty * T + (pine ? 1 : 2) + (m - 0.5) * (dense ? 5 : 2), r: pine ? 8.5 + n : 10 + n * 2.6, top: ty * T, tone: (m - 0.5) * 0.16 + (pine ? -0.12 : 0), pine, fruit: !pine && n > 0.9 })
    // Where four trees meet, another crown fills the gap now and then, so a wood is no grid.
    if (isT(tx + 1, ty) && isT(tx, ty + 1) && isT(tx + 1, ty + 1) && hash(tx * 9.7 + ty * 4.3) > 0.45) {
      const q = hash(tx * 2.3 + ty * 8.1)
      crowns.push({ x: tx * T + 16 + (q - 0.5) * 6, y: ty * T + 10 + (n - 0.5) * 4, r: 9 + q * 3, top: ty * T + 8, tone: (q - 0.5) * 0.16 + (pine ? -0.1 : 0), pine, fruit: false })
    }
  }
  if (!crowns.length) return
  const w = tw * T
  const h = th * T
  // Which crown covers each pixel: the one standing nearest the viewer (lowest), then the highest.
  const owner = new Int32Array(w * h).fill(-1)
  const lift = new Float32Array(w * h)
  crowns.forEach((cr, k) => {
    const x0 = Math.max(0, Math.floor(cr.x - cr.r - 1))
    const x1 = Math.min(w - 1, Math.ceil(cr.x + cr.r + 1))
    const y0 = Math.max(0, Math.floor(cr.y - cr.r * 1.15 - 1))
    const y1 = Math.min(h - 1, Math.ceil(cr.y + cr.r + 1))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cr.x
      const dy = y + 0.5 - cr.y
      // A pine narrows towards its tip.
      const rr = cr.pine ? cr.r * Math.max(0.15, Math.min(1, 0.55 + dy / (cr.r * 1.6))) : cr.r
      // The edge is broken by clumps.
      const ang = Math.atan2(dy, dx)
      const bumpy = rr * (1 + 0.09 * Math.sin(ang * 7 + k) + 0.05 * Math.sin(ang * 13 + k * 3))
      const dist = Math.hypot(dx, dy * (cr.pine ? 0.8 : 1.05))
      if (dist > bumpy) continue
      const height = Math.sqrt(Math.max(0, 1 - (dist / bumpy) ** 2)) * cr.r + cr.y * 0.35
      const i = y * w + x
      if (owner[i] === -1 || height > lift[i]!) {
        owner[i] = k
        lift[i] = height
      }
    }
  })
  const leaf = rgb(colors.leaf)
  const leafD = rgb(colors.leafD)
  const leafL = rgb(colors.leafL)
  const deep = leafD.map(v => v * 0.55) as [number, number, number]
  const outline = leafD.map(v => v * 0.3) as [number, number, number]
  const ramp = [outline, deep, leafD, leaf, leafL, leafL.map(v => Math.min(255, v + 30)) as [number, number, number]]
  const gImg = ground.getImageData(0, 0, w, h)
  const oImg = over.getImageData(0, 0, w, h)
  const gd = gImg.data
  const od = oImg.data
  const lx = -0.55
  const ly = -0.65
  const lz = 0.52
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    const k = owner[i]!
    if (k < 0) continue
    const cr = crowns[k]!
    const edge = (xx: number, yy: number) => xx < 0 || yy < 0 || xx >= w || yy >= h || owner[yy * w + xx] === -1
    let level: number
    if (edge(x - 1, y) || edge(x + 1, y) || edge(x, y - 1) || edge(x, y + 1)) level = 0
    else {
      // The crown's own roundness, then the clump this pixel sits in.
      const dx = (x + 0.5 - cr.x) / cr.r
      const dy = (y + 0.5 - cr.y) / cr.r
      const dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy))
      const cs = cr.pine ? 3.2 : 4.2
      const cx = Math.floor((x + (Math.floor(y / cs) % 2) * cs * 0.5) / cs)
      const cy = Math.floor(y / cs)
      const jx = (cx + hash(cx * 1.3 + cy * 7.7) * 0.6 + 0.2) * cs - (Math.floor(y / cs) % 2) * cs * 0.5
      const jy = (cy + hash(cx * 5.1 + cy * 2.9) * 0.6 + 0.2) * cs
      const bx = (x + 0.5 - jx) / (cs * 0.75)
      const by = (y + 0.5 - jy) / (cs * 0.75)
      const bz = Math.sqrt(Math.max(0, 1 - Math.min(1, bx * bx + by * by)))
      const nx = dx * 0.7 + bx * 0.45
      const ny = dy * 0.7 + by * 0.45
      const nz = dz * 0.7 + bz * 0.45
      const len = Math.hypot(nx, ny, nz) || 1
      let light = (nx * lx + ny * ly + nz * lz) / len
      // The underside, and where another crown rises in front, sink into shade.
      light -= Math.max(0, dy) * 0.25
      if (owner[(y + 1) * w + x] !== k && y + 1 < h) light -= 0.35
      if (owner[y * w + x - 1] !== k) light -= 0.2
      light += cr.tone
      const v = light * 4.2 + 1.2 + (bayer(x, y) - 0.5) * 0.9
      level = Math.max(1, Math.min(5, Math.round(v)))
    }
    const col = ramp[level]!
    let r = col[0]
    let g = col[1]
    let b = col[2]
    if (level > 0 && cr.tone) {
      const f = 1 + cr.tone
      r *= f
      g *= f
      b *= f
    }
    if (cr.fruit && level >= 3 && hash(x * 3.3 + y * 7.1) > 0.97) {
      r = 222
      g = 64
      b = 48
    }
    const p = i * 4
    gd[p] = r
    gd[p + 1] = g
    gd[p + 2] = b
    gd[p + 3] = 255
    if (y < cr.top + 2) {
      od[p] = r
      od[p + 1] = g
      od[p + 2] = b
      od[p + 3] = 255
    }
  }
  ground.putImageData(gImg, 0, 0)
  over.putImageData(oImg, 0, 0)
}
