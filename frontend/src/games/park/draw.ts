import { at, endOf, sample } from './coaster'
import { type Building, type Guest, onMap, type Park, RIDES, type RideKind, SIZE, STAFF, type Staff, STALLS, type StallKind, tileIndex } from './park'

/**
 * Thrill Acres drawn on a 2D canvas, the land seen from above at an angle: tiles as diamonds,
 * everything on them in boxes, discs and lines, painted back to front, rides turning while they run.
 */

const HW = 16
const HH = 8
/** Screen pixels to a metre up, at zoom 1. */
const ZPX = 4.2

export type View = { x: number; y: number; zoom: number; width: number; height: number }

export function fitView(width: number, height: number): View {
  const zoom = Math.max(0.5, Math.min(2.5, Math.min(width / (SIZE * HW * 2 * 0.95), height / (SIZE * HH * 2 * 0.95))))
  return { x: 0, y: SIZE * HH, zoom, width, height }
}

export function project(v: View, x: number, y: number, z = 0): [number, number] {
  return [v.width / 2 + ((x - y) * HW - v.x) * v.zoom, v.height / 2 + ((x + y) * HH - z * ZPX - v.y) * v.zoom]
}

/** The tile under a point on the canvas. */
export function tileAt(v: View, sx: number, sy: number): [number, number] {
  const wx = (sx - v.width / 2) / v.zoom + v.x
  const wy = (sy - v.height / 2) / v.zoom + v.y
  return [Math.floor((wx / HW + wy / HH) / 2), Math.floor((wy / HH - wx / HW) / 2)]
}

/** Keeps the camera over the park. */
export function clampView(v: View) {
  v.zoom = Math.max(0.5, Math.min(3, v.zoom))
  v.x = Math.max(-SIZE * HW, Math.min(SIZE * HW, v.x))
  v.y = Math.max(0, Math.min(SIZE * HH * 2, v.y))
}

const shades = new Map<string, string>()
function shade(hex: string, f: number): string {
  const key = hex + f
  let out = shades.get(key)
  if (out) return out
  const n = parseInt(hex.slice(1), 16)
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)))
  out = `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`
  shades.set(key, out)
  return out
}

export type Preview = { tiles: { x: number; y: number }[]; ok: boolean }

export type Scene = {
  park: Park
  view: View
  /** Seconds, for water and lights; the park's clock moves the rides. */
  time: number
  preview?: Preview
  selected?: number
  /** The coaster being built, to show where its next piece goes. */
  building?: Building
  thoughts: boolean
}

type Drawable = { depth: number; draw: () => void }

export function drawPark(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { park, view: v } = scene
  ctx.fillStyle = '#2f6b3a'
  ctx.fillRect(0, 0, v.width, v.height)
  ctx.lineJoin = 'round'
  const P = (x: number, y: number, z = 0) => project(v, x, y, z)
  const z = v.zoom

  function poly(points: [number, number][], fill: string, stroke?: string) {
    ctx.beginPath()
    ctx.moveTo(points[0]![0], points[0]![1])
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]![0], points[i]![1])
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(0.5, z * 0.6)
      ctx.stroke()
    }
  }
  function box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, color: string) {
    poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], shade(color, 0.78))
    poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], shade(color, 0.62))
    poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], color)
  }
  function disc(cx: number, cy: number, r: number, zz: number, fill: string, stroke?: string) {
    const [sx, sy] = P(cx, cy, zz)
    ctx.beginPath()
    ctx.ellipse(sx, sy, r * HW * Math.SQRT2 * z, r * HH * Math.SQRT2 * z, 0, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(0.5, z * 0.6)
      ctx.stroke()
    }
  }
  function cylinder(cx: number, cy: number, r: number, z0: number, z1: number, color: string) {
    const [sx, sy0] = P(cx, cy, z0)
    const [, sy1] = P(cx, cy, z1)
    const rx = r * HW * Math.SQRT2 * z
    const ry = r * HH * Math.SQRT2 * z
    ctx.fillStyle = shade(color, 0.7)
    ctx.beginPath()
    ctx.ellipse(sx, sy0, rx, ry, 0, 0, Math.PI)
    ctx.lineTo(sx - rx, sy1)
    ctx.ellipse(sx, sy1, rx, ry, 0, Math.PI, 0, true)
    ctx.closePath()
    ctx.fill()
    disc(cx, cy, r, z1, color)
  }
  function line(a: [number, number], b: [number, number], color: string, width: number) {
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(0.6, width * z)
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.stroke()
  }
  function icon(text: string, x: number, y: number, zz: number, size: number) {
    const [sx, sy] = P(x, y, zz)
    ctx.font = `${Math.round(size * z)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, sx, sy)
  }
  function bubble(text: string, x: number, y: number, zz: number) {
    const [sx, sy] = P(x, y, zz)
    const r = 7 * z
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    ctx.beginPath()
    ctx.arc(sx, sy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(sx - 2 * z, sy + r - 1)
    ctx.lineTo(sx, sy + r + 3 * z)
    ctx.lineTo(sx + 2 * z, sy + r - 1)
    ctx.fill()
    ctx.font = `${Math.round(9 * z)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, sx, sy + 0.5)
  }

  // ── The ground ──
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = tileIndex(x, y)
    const tile = park.tiles[k]
    const corners: [number, number][] = [P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)]
    if (corners[1]![0] < -40 || corners[3]![0] > v.width + 40 || corners[2]![1] < -40 || corners[0]![1] > v.height + 40) continue
    if (tile === 'water') {
      const wave = Math.sin(scene.time * 1.5 + x * 0.9 + y * 0.7) * 0.06
      poly(corners, shade('#3f8fd6', 1 + wave))
    } else if (tile === 'path') {
      poly(corners, '#c9b79a')
      // Kerbs where the path ends.
      const edge = (nx: number, ny: number) => !onMap(nx, ny) || park.tiles[tileIndex(nx, ny)] !== 'path'
      if (edge(x, y - 1)) line(corners[0]!, corners[1]!, '#9c8a70', 1)
      if (edge(x + 1, y)) line(corners[1]!, corners[2]!, '#9c8a70', 1)
      if (edge(x, y + 1)) line(corners[2]!, corners[3]!, '#8a7860', 1.2)
      if (edge(x - 1, y)) line(corners[3]!, corners[0]!, '#8a7860', 1.2)
      const mess = park.mess[k]
      if (mess) {
        for (let m = 0; m < mess; m++) {
          const [sx, sy] = P(x + 0.25 + ((m * 37) % 50) / 100, y + 0.25 + ((m * 61) % 50) / 100)
          ctx.fillStyle = m % 3 === 2 ? '#8fbf3a' : m % 2 ? '#ffffff' : '#e05a3a'
          ctx.fillRect(sx - 1.2 * z, sy - 0.8 * z, 2.4 * z, 1.6 * z)
        }
      }
    } else {
      poly(corners, (x + y) % 2 ? '#5fae4e' : '#59a84a')
    }
  }
  // The park's fence, and the gate.
  const fence = '#6b4a2a'
  line(P(0, 0, 0.8), P(SIZE, 0, 0.8), fence, 1)
  line(P(0, 0, 0.8), P(0, SIZE, 0.8), fence, 1)

  const items: Drawable[] = []
  const add = (depth: number, draw: () => void) => items.push({ depth, draw })

  // ── Scenery ──
  for (const s of park.scenery) {
    const cx = s.x + 0.5
    const cy = s.y + 0.5
    add(s.x + s.y + 1, () => {
      switch (s.kind) {
        case 'tree':
          box(cx - 0.06, cy - 0.06, cx + 0.06, cy + 0.06, 0, 2, '#7a4f2a')
          disc(cx, cy, 0.42, 3.2, '#3e8a35')
          disc(cx - 0.08, cy - 0.08, 0.3, 4.1, '#4fa443')
          break
        case 'pine':
          box(cx - 0.05, cy - 0.05, cx + 0.05, cy + 0.05, 0, 1.2, '#6b4426')
          for (let k = 0; k < 3; k++) {
            const [ax, ay] = P(cx, cy, 2.2 + k * 1.6 + 1.8)
            const [bx, by] = P(cx, cy, 1.2 + k * 1.6)
            const half = (0.38 - k * 0.09) * HW * 1.6 * z
            poly([[ax, ay], [bx - half, by], [bx + half, by]], shade('#2f7a3a', 1 - k * 0.05 + 0.1 * k))
          }
          break
        case 'flowers':
          for (let k = 0; k < 7; k++) {
            const [sx, sy] = P(s.x + 0.2 + ((k * 43) % 60) / 100, s.y + 0.2 + ((k * 71) % 60) / 100, 0.2)
            ctx.fillStyle = ['#ff6b9a', '#ffd23f', '#ffffff', '#9b7bff'][k % 4]!
            ctx.beginPath()
            ctx.arc(sx, sy, 1.6 * z, 0, Math.PI * 2)
            ctx.fill()
          }
          break
        case 'bench':
          box(cx - 0.3, cy - 0.1, cx + 0.3, cy + 0.1, 0.4, 0.6, '#9a6a3a')
          box(cx - 0.3, cy - 0.1, cx + 0.3, cy - 0.04, 0.6, 1.1, '#8a5a2a')
          break
        case 'bin':
          cylinder(cx + 0.3, cy + 0.3, 0.1, 0, 0.9, '#5a6b5a')
          break
        case 'lamp':
          box(cx + 0.28, cy - 0.32, cx + 0.32, cy - 0.28, 0, 3.4, '#33383f')
          disc(cx + 0.3, cy - 0.3, 0.1, 3.5, '#ffe9a0')
          break
        case 'fountain': {
          cylinder(cx, cy, 0.42, 0, 0.5, '#b8bcc4')
          disc(cx, cy, 0.34, 0.5, '#5fb0ee')
          const jet = 2 + Math.sin(scene.time * 3) * 0.4
          line(P(cx, cy, 0.5), P(cx, cy, jet), '#cfeaff', 1.6)
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + scene.time
            line(P(cx, cy, jet), P(cx + Math.cos(a) * 0.28, cy + Math.sin(a) * 0.28, 0.6), 'rgba(207,234,255,0.8)', 0.8)
          }
          break
        }
        case 'hedge':
          box(s.x + 0.05, s.y + 0.05, s.x + 0.95, s.y + 0.95, 0, 1.1, '#3c8a3a')
          break
      }
    })
  }

  // ── Rides and stalls ──
  for (const b of park.buildings) {
    if (b.kind === 'coaster') {
      drawCoaster(b)
      continue
    }
    const running = b.cycle >= 0
    const spin = running ? park.clock * 1.6 : 0
    const cx = b.x + b.w / 2
    const cy = b.y + b.d / 2
    const front = b.x + b.w - 1 + b.y + b.d - 1 + 1.2
    add(front, () => {
      if (b.kind in STALLS) {
        const spec = STALLS[b.kind as StallKind]
        box(b.x + 0.12, b.y + 0.12, b.x + 0.88, b.y + 0.88, 0, 2.4, spec.color)
        box(b.x + 0.06, b.y + 0.06, b.x + 0.94, b.y + 0.94, 2.4, 2.8, '#ffffff')
        icon({ burger: '🍔', drinks: '🥤', icecream: '🍦', balloons: '🎈', toilets: '🚻' }[b.kind as StallKind], cx, cy, 4.6, 12)
      } else drawRide(b, b.kind as RideKind, cx, cy, spin, running)
      if (b.id === scene.selected) {
        ctx.setLineDash([4 * z, 3 * z])
        poly([P(b.x, b.y), P(b.x + b.w, b.y), P(b.x + b.w, b.y + b.d), P(b.x, b.y + b.d)], 'rgba(255,230,80,0.12)', '#ffe650')
        ctx.setLineDash([])
      }
      if (b.broken && Math.floor(scene.time * 2) % 2) bubble('🔧', cx, cy, 9)
      else if (!b.open) bubble('⛔', cx, cy, 8)
      else if (!b.door) bubble('🚶', cx, cy, 8)
    })
  }

  function drawRide(b: Building, kind: RideKind, cx: number, cy: number, spin: number, running: boolean) {
    const [main, second] = RIDES[kind].colors
    const along = b.w >= b.d
    switch (kind) {
      case 'carousel': {
        cylinder(cx, cy, 1.35, 0, 0.5, '#d8d0c0')
        for (let k = 0; k < 8; k++) {
          const a = spin + (k * Math.PI) / 4
          const hx = cx + Math.cos(a) * 0.95
          const hy = cy + Math.sin(a) * 0.95
          const bob = running ? Math.sin(park.clock * 4 + k) * 0.3 : 0
          line(P(hx, hy, 0.5), P(hx, hy, 4), '#e8c060', 0.8)
          box(hx - 0.12, hy - 0.12, hx + 0.12, hy + 0.12, 1.4 + bob, 2.1 + bob, k % 2 ? '#ffffff' : '#c9884a')
        }
        cylinder(cx, cy, 0.25, 0.5, 4, second)
        const [ax, ay] = P(cx, cy, 6.6)
        for (let k = 0; k < 12; k++) {
          const a0 = (k * Math.PI) / 6 + spin * 0.5
          const a1 = a0 + Math.PI / 6
          if (Math.sin((a0 + a1) / 2 + Math.PI / 4) < -0.2) continue
          poly([[ax, ay], P(cx + Math.cos(a0) * 1.45, cy + Math.sin(a0) * 1.45, 4), P(cx + Math.cos(a1) * 1.45, cy + Math.sin(a1) * 1.45, 4)], k % 2 ? main : '#ffffff')
        }
        break
      }
      case 'wheel': {
        const r = 1.25
        const zc = 7
        const ex = along ? 1 : 0
        const ey = along ? 0 : 1
        const pt = (a: number, rr: number) => P(cx + Math.cos(a) * rr * ex, cy + Math.cos(a) * rr * ey, zc + Math.sin(a) * rr * 4)
        box(cx - 0.5 * ey - 0.1, cy - 0.5 * ex - 0.1, cx + 0.5 * ey + 0.1, cy + 0.5 * ex + 0.1, 0, 0.4, '#7a7f88')
        line(P(cx - ex * 0.8, cy - ey * 0.8, 0.3), P(cx, cy, zc), '#6a6f78', 1.6)
        line(P(cx + ex * 0.8, cy + ey * 0.8, 0.3), P(cx, cy, zc), '#6a6f78', 1.6)
        const turn = running ? park.clock * 0.5 : 0
        for (let k = 0; k < 16; k++) {
          const a = turn + (k * Math.PI) / 8
          line(pt(a, r), pt(a + Math.PI / 8, r), second, 1.4)
          if (k % 2 === 0) line(P(cx, cy, zc), pt(a, r), '#c8ccd4', 0.6)
        }
        for (let k = 0; k < 8; k++) {
          const a = turn + (k * Math.PI) / 4
          const [sx, sy] = pt(a, r)
          ctx.fillStyle = k % 2 ? main : '#ffd23f'
          ctx.fillRect(sx - 2.5 * z, sy, 5 * z, 4 * z)
        }
        break
      }
      case 'cups': {
        cylinder(cx, cy, 1.4, 0, 0.3, second)
        for (let k = 0; k < 3; k++) {
          const a = spin * 0.6 + (k * Math.PI * 2) / 3
          const px = cx + Math.cos(a) * 0.75
          const py = cy + Math.sin(a) * 0.75
          for (let c = 0; c < 3; c++) {
            const b2 = spin * 2.2 + (c * Math.PI * 2) / 3
            cylinder(px + Math.cos(b2) * 0.28, py + Math.sin(b2) * 0.28, 0.16, 0.3, 1.2, [main, '#ffd23f', '#4aa8ff'][c]!)
          }
        }
        break
      }
      case 'bumper': {
        box(b.x + 0.1, b.y + 0.1, b.x + b.w - 0.1, b.y + b.d - 0.1, 0, 0.3, '#3a3f4a')
        for (let k = 0; k < 6; k++) {
          const t = running ? park.clock * (0.4 + k * 0.07) : k
          const px = cx + Math.sin(t + k * 1.7) * (b.w / 2 - 0.6)
          const py = cy + Math.cos(t * 1.3 + k) * (b.d / 2 - 0.6)
          box(px - 0.22, py - 0.22, px + 0.22, py + 0.22, 0.3, 0.9, k % 2 ? main : second)
          line(P(px, py, 0.9), P(px, py, 3.6), '#888', 0.4)
        }
        // A net of poles over the floor.
        box(b.x + 0.1, b.y + 0.1, b.x + b.w - 0.1, b.y + 0.2, 0.3, 1, '#ffd23f')
        box(b.x + b.w - 0.2, b.y + 0.1, b.x + b.w - 0.1, b.y + b.d - 0.1, 0.3, 1, '#ffd23f')
        break
      }
      case 'ship': {
        const ex = along ? 1 : 0
        const ey = along ? 0 : 1
        const long = (along ? b.w : b.d) / 2 - 0.3
        const pivot = 7
        const swing = running ? Math.sin(park.clock * 1.4) * Math.min(1, b.cycle / 6) * 1.1 : 0
        for (const side of [-1, 1]) {
          const ox = side * 0.6 * ey
          const oy = side * 0.6 * ex
          line(P(cx + ox - ex * 1, cy + oy - ey * 1, 0), P(cx + ox, cy + oy, pivot), '#7a7f88', 1.6)
          line(P(cx + ox + ex * 1, cy + oy + ey * 1, 0), P(cx + ox, cy + oy, pivot), '#7a7f88', 1.6)
        }
        const hull: [number, number][] = []
        for (let k = -4; k <= 4; k++) {
          const along2 = (k / 4) * long
          const down = 5.6 - Math.abs(k / 4) * 1.6
          const a = swing
          const dx = along2 * Math.cos(a) - 0 * Math.sin(a)
          const dz = -down * Math.cos(a) + (along2 * 4) * Math.sin(a) * 0.25
          hull.push(P(cx + ex * dx, cy + ey * dx, pivot + dz))
        }
        const keel = P(cx + ex * Math.sin(swing) * 1.6, cy + ey * Math.sin(swing) * 1.6, pivot - 6.8 * Math.cos(swing))
        poly([...hull, keel], main, shade(main, 0.6))
        line(P(cx, cy, pivot), hull[4]!, '#c8ccd4', 1)
        poly([hull[3]!, hull[4]!, hull[5]!, P(cx, cy, pivot - 1)], second)
        break
      }
      case 'tower': {
        cylinder(cx, cy, 0.85, 0, 0.4, '#a0a4ac')
        box(cx - 0.18, cy - 0.18, cx + 0.18, cy + 0.18, 0.4, 22, main)
        const t = running ? b.cycle / RIDES.tower.cycle : 0
        // Up slow, down fast.
        const h = running ? (t < 0.6 ? 1 + (t / 0.6) * 18 : 19 - Math.min(1, (t - 0.6) / 0.12) * 18) : 1
        cylinder(cx, cy, 0.7, h, h + 1.2, second)
        disc(cx, cy, 0.3, 22.2, '#ff4a4a')
        break
      }
    }
  }

  // ── Coasters ──
  function drawCoaster(b: Building) {
    const coaster = b.coaster!
    const path = coaster.path ?? sample(coaster)
    const n = path.length
    const steel = b.id === scene.selected ? '#ffe650' : '#d0d4dc'
    // The station's roof and platform.
    for (const p of coaster.pieces.slice(0, 3)) {
      add(p.x + p.y + 0.9, () => {
        box(p.x + 0.05, p.y + 0.05, p.x + 0.95, p.y + 0.95, 0, 0.3, '#a89a80')
        for (const [dx, dy] of [[0.1, 0.1], [0.9, 0.9]]) line(P(p.x + dx!, p.y + dy!, 0.3), P(p.x + dx!, p.y + dy!, 3.6), '#7a5a3a', 1)
      })
      add(p.x + p.y + 1.6, () => box(p.x, p.y, p.x + 1, p.y + 1, 3.6, 3.9, '#c0392b'))
    }
    for (let i = 0; i < n - (coaster.closed ? 0 : 1); i++) {
      const a = path[i]!
      const c = path[(i + 1) % n]!
      const dx = c.x - a.x
      const dy = c.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const nx = (-dy / len) * 0.12
      const ny = (dx / len) * 0.12
      add(a.x + c.x - 0.6 + (a.h > 0 ? 0.3 : 0), () => {
        if (i % 2 === 0 && a.h > 0.6) line(P(a.x, a.y, 0), P(a.x, a.y, a.h), '#8a8e96', 0.9)
        line(P(a.x + nx, a.y + ny, a.h + 0.3), P(c.x + nx, c.y + ny, c.h + 0.3), steel, 1.1)
        line(P(a.x - nx, a.y - ny, a.h + 0.3), P(c.x - nx, c.y - ny, c.h + 0.3), steel, 1.1)
        if (a.chain) line(P(a.x, a.y, a.h + 0.32), P(c.x, c.y, c.h + 0.32), Math.floor(park.clock * 6 + i) % 2 ? '#444' : '#888', 0.6)
        else line(P(a.x + nx, a.y + ny, a.h + 0.25), P(a.x - nx, a.y - ny, a.h + 0.25), '#7a6040', 0.6)
      })
    }
    // The train: three cars.
    if (coaster.closed && coaster.path) {
      const riders = b.riding.length
      for (let car = 0; car < 3; car++) {
        const s = coaster.train.s + 4.2 - car * 1.5
        const here = at(coaster.path, s)
        const next = at(coaster.path, s + 0.5)
        add(here.x + here.y + 0.7, () => {
          const [sx, sy] = P(here.x, here.y, here.h + 0.9)
          const [tx, ty] = P(next.x, next.y, next.h + 0.9)
          const a = Math.atan2(ty - sy, tx - sx)
          ctx.save()
          ctx.translate(sx, sy)
          ctx.rotate(a)
          ctx.fillStyle = car === 0 ? '#ff4a4a' : '#ffd23f'
          ctx.fillRect(-4 * z, -2.4 * z, 8 * z, 4.8 * z)
          ctx.restore()
          for (let k = 0; k < 4 && car * 4 + k < riders; k++) {
            ctx.fillStyle = '#f2c79a'
            ctx.beginPath()
            ctx.arc(sx + (k - 1.5) * 1.8 * z * Math.cos(a), sy - 3 * z + (k - 1.5) * 1.8 * z * Math.sin(a), 1.2 * z, 0, Math.PI * 2)
            ctx.fill()
          }
        })
      }
    }
    if (scene.building === b && !coaster.closed) {
      const end = endOf(coaster)
      add(end.x + end.y + 2, () => {
        const cx = end.x + 0.5
        const cy = end.y + 0.5
        poly([P(end.x, end.y, end.h), P(end.x + 1, end.y, end.h), P(end.x + 1, end.y + 1, end.h), P(end.x, end.y + 1, end.h)], 'rgba(255,230,80,0.35)', '#ffe650')
        const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][end.dir]!
        line(P(cx - dx! * 0.3, cy - dy! * 0.3, end.h + 0.4), P(cx + dx! * 0.35, cy + dy! * 0.35, end.h + 0.4), '#ffe650', 2.2)
        if (end.h > 0) line(P(cx, cy, 0), P(cx, cy, end.h), 'rgba(255,230,80,0.6)', 0.8)
      })
    }
    if (b.broken && Math.floor(scene.time * 2) % 2) add(b.x + b.y + 2, () => bubble('🔧', b.x + 0.5, b.y + 0.5, 6))
    else if (!b.open && coaster.closed) add(b.x + b.y + 2, () => bubble('⛔', b.x + 0.5, b.y + 0.5, 6))
  }

  // ── People ──
  const queued = new Map<number, number>()
  for (const g of park.guests) {
    if (g.state === 'riding') continue
    let gx = g.x + (g.tx - g.x) * g.along
    let gy = g.y + (g.ty - g.y) * g.along
    if (g.state === 'queueing') {
      // Lined up on the door tile.
      const k = queued.get(g.goal ?? 0) ?? 0
      queued.set(g.goal ?? 0, k + 1)
      if (k > 8) continue
      gx = g.x + 0.2 + (k % 3) * 0.3
      gy = g.y + 0.2 + Math.floor(k / 3) * 0.3
    } else {
      const side = ((g.id * 7) % 5 - 2) * 0.1
      gx += 0.5 + side * Math.abs(g.ty - g.y)
      gy += 0.5 + side * Math.abs(g.tx - g.x)
    }
    add(gx + gy - 0.5, () => person(gx, gy, g.shirt, '#33384a', g))
  }
  for (const s of park.staff) {
    const sx = s.x + (s.tx - s.x) * s.along + 0.5
    const sy = s.y + (s.ty - s.y) * s.along + 0.5
    add(sx + sy - 0.5, () => person(sx, sy, STAFF[s.kind].color, '#2a3a2a', undefined, s))
  }

  function person(x: number, y: number, shirt: string, legs: string, g?: Guest, staff?: Staff) {
    const [sx, sy] = P(x, y)
    const bob = g && g.state === 'walking' ? Math.abs(Math.sin(g.along * Math.PI * 2)) * 0.6 * z : 0
    ctx.fillStyle = legs
    ctx.fillRect(sx - 1.2 * z, sy - 3.5 * z, 2.4 * z, 3.5 * z)
    ctx.fillStyle = shirt
    ctx.fillRect(sx - 1.6 * z, sy - 7 * z - bob, 3.2 * z, 3.8 * z)
    ctx.fillStyle = '#f2c79a'
    ctx.beginPath()
    ctx.arc(sx, sy - 8.6 * z - bob, 1.5 * z, 0, Math.PI * 2)
    ctx.fill()
    if (staff) {
      ctx.fillStyle = shade(shirt, 0.6)
      ctx.fillRect(sx - 1.8 * z, sy - 10.4 * z, 3.6 * z, 1.2 * z)
      if (staff.work > 0 && staff.kind === 'handyman') line([sx + 2 * z, sy - 6 * z], [sx + 3.5 * z, sy], '#a07040', 0.7)
    }
    if (g?.balloon) {
      line([sx + 1.5 * z, sy - 6 * z], [sx + 3 * z, sy - 15 * z], '#ddd', 0.4)
      ctx.fillStyle = g.balloon
      ctx.beginPath()
      ctx.ellipse(sx + 3 * z, sy - 17 * z, 2.2 * z, 2.7 * z, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    if (g?.thought && scene.thoughts) bubble(g.thought.icon, x - 0.4, y - 0.4, 4.6)
  }

  // ── The gate ──
  const e = park.entrance
  add(e.x + e.y + 1.5, () => {
    box(e.x - 0.15, e.y + 0.3, e.x + 0.15, e.y + 0.7, 0, 4.4, '#c0392b')
    box(e.x + 0.85, e.y + 0.3, e.x + 1.15, e.y + 0.7, 0, 4.4, '#c0392b')
    box(e.x - 0.15, e.y + 0.35, e.x + 1.15, e.y + 0.65, 4.4, 5.4, '#ffd23f')
    icon('🎢', e.x + 0.5, e.y + 0.5, 6.8, 12)
  })

  // ── What is about to be built ──
  if (scene.preview) {
    const { tiles, ok } = scene.preview
    add(1e6, () => {
      for (const t of tiles) {
        poly([P(t.x, t.y), P(t.x + 1, t.y), P(t.x + 1, t.y + 1), P(t.x, t.y + 1)], ok ? 'rgba(80,255,140,0.35)' : 'rgba(255,70,70,0.35)', ok ? '#50ff8c' : '#ff4646')
      }
    })
  }

  items.sort((a, b) => a.depth - b.depth)
  for (const item of items) item.draw()
}
