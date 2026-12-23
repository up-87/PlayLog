import { box, cyl, disc, face, flag, P, pen, pole, seg, shadow, top } from './paint'
import type { Look, SceneryKind } from './park'
import { dot, ellipse, line, mix, poly, polyBlend, rect, rgb, shade } from './pixels'

/**
 * Thrill Acres' themed scenery in pixels (pirates, the West, a castle, space, a garden, the
 * seaside), what lies beyond a scenario's fence (a city's houses, desert rocks), and its gates.
 */

function hash(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const C = {
  wood: rgb(0x8a5a30), darkWood: rgb(0x5a3a20), light: rgb(0xc8a070), stone: rgb(0x9a9aa4), darkStone: rgb(0x6a6a74), white: rgb(0xf2f2f2), red: rgb(0xd8322c),
  gold: rgb(0xffd23f), black: rgb(0x22222a), green: rgb(0x3a8a3a), leaf: rgb(0x4aa040), pink: rgb(0xff9fc8), iron: rgb(0x3a3e48),
}

/** One of the themed pieces of scenery, on the tile (x, y); [k] varies it, [axis] is the way a wall runs. */
export function drawThemed(kind: SceneryKind, x: number, y: number, k: number, axis: 'x' | 'y' = 'x') {
  const cx = x + 0.5
  const cy = y + 0.5
  const px = pen.px
  const t = pen.time
  switch (kind) {
    case 'palm': {
      shadow(cx + 0.2, cy + 0.15, 0.38)
      const sway = Math.sin(t * 1.1 + k) * 0.06
      // A trunk bending as it rises, in rings.
      let [ax, ay] = P(cx, cy, 0)
      for (let i = 1; i <= 8; i++) {
        const u = i / 8
        const [bx, by] = P(cx + (u * u * 0.35 + sway * u), cy - u * u * 0.1, u * 5.2)
        line(px, ax, ay, bx, by, i % 2 ? rgb(0x9a7044) : rgb(0x7a5432), 3)
        ;[ax, ay] = [bx, by]
      }
      for (let f = 0; f < 7; f++) {
        const a = (f / 7) * Math.PI * 2 + k
        const len = 11 + (f % 2) * 3
        const droop = Math.round(Math.sin(t * 2 + f + k) * 1)
        for (let i = 0; i <= len; i++) {
          const u = i / len
          const fx = ax + Math.cos(a) * i
          const fy = ay + Math.sin(a) * i * 0.45 + u * u * 6 + droop * u
          dot(px, fx, fy, u < 0.5 ? rgb(0x2e7a2a) : rgb(0x4aa040))
          if (i % 2 && i > 2) dot(px, fx, fy + 1, rgb(0x246a22))
        }
      }
      ellipse(px, ax - 1, ay + 2, 1.5, 1.5, rgb(0x6a4422))
      ellipse(px, ax + 2, ay + 2, 1.5, 1.5, rgb(0x5a3a1e))
      break
    }
    case 'cannon': {
      shadow(cx, cy + 0.1, 0.36)
      box(cx - 0.25, cy - 0.15, cx + 0.2, cy + 0.15, 0, 0.5, C.wood)
      seg(cx - 0.3, cy, 0.7, cx + 0.42, cy - 0.1, 1.25, C.black, 4)
      seg(cx - 0.3, cy, 0.75, cx + 0.42, cy - 0.1, 1.3, rgb(0x4a4a54), 1)
      for (const side of [-0.18, 0.2]) {
        const [wx, wy] = P(cx - 0.05, cy + side, 0.25)
        ellipse(px, wx, wy, 2.5, 3, C.darkWood)
        dot(px, wx, wy, C.gold)
      }
      for (const [bx, by, bz] of [[0.3, 0.3, 0.1], [0.42, 0.3, 0.1], [0.36, 0.38, 0.32]] as const) {
        const [sx, sy] = P(x + bx, y + by + 0.2, bz)
        ellipse(px, sx, sy, 1.5, 1.5, C.black)
      }
      break
    }
    case 'chest': {
      shadow(cx, cy, 0.3)
      box(cx - 0.22, cy - 0.15, cx + 0.22, cy + 0.15, 0, 0.55, C.wood)
      box(cx - 0.22, cy - 0.15, cx + 0.22, cy + 0.15, 0.2, 0.26, C.gold, false)
      // The lid open behind, gold heaped inside, a glint going round.
      face([[cx - 0.22, cy - 0.15, 0.55], [cx + 0.22, cy - 0.15, 0.55], [cx + 0.22, cy - 0.3, 1.1], [cx - 0.22, cy - 0.3, 1.1]], C.darkWood)
      top(cx - 0.2, cy - 0.13, cx + 0.2, cy + 0.13, 0.6, rgb(0xe8b828))
      for (let i = 0; i < 6; i++) {
        const [sx, sy] = P(cx - 0.15 + hash(k, i) * 0.3, cy - 0.1 + hash(i, k) * 0.2, 0.65)
        dot(px, sx, sy, (i + Math.floor(t * 3)) % 6 === 0 ? C.white : rgb(0xfff080))
      }
      break
    }
    case 'mast': {
      shadow(cx, cy, 0.25)
      box(cx - 0.12, cy - 0.12, cx + 0.12, cy + 0.12, 0, 0.4, C.darkWood)
      pole(cx, cy, 0.4, 8, C.wood, 2)
      seg(cx - 0.55, cy + 0.2, 6.6, cx + 0.55, cy - 0.2, 6.6, C.wood, 2)
      const billow = Math.sin(t * 1.4 + k) * 0.05
      face([[cx - 0.5, cy + 0.18, 6.5], [cx + 0.5, cy - 0.18, 6.5], [cx + 0.5 + billow, cy - 0.1, 3.2], [cx - 0.5 + billow, cy + 0.26, 3.2]], rgb(0xe8dcc0))
      seg(cx - 0.5, cy + 0.26, 3.2, cx + 0.5, cy - 0.1, 3.2, rgb(0xb8ac90))
      box(cx - 0.12, cy - 0.12, cx + 0.12, cy + 0.12, 7, 7.4, C.darkWood, false)
      flag(cx, cy, 8.6, C.black, 8, 5)
      const [fx, fy] = P(cx, cy, 8.6)
      dot(px, fx + 4 + Math.round(Math.sin(t * 6 - 3) * 1), fy + 2, C.white)
      break
    }
    case 'cactus': {
      shadow(cx + 0.1, cy + 0.1, 0.22)
      const g = rgb(0x4a9a4a)
      cyl(cx, cy, 0.1, 0, 3.2, g)
      cyl(cx - 0.17, cy + 0.12, 0.07, 1.2, 2.4, g)
      seg(cx - 0.17, cy + 0.12, 1.2, cx - 0.04, cy + 0.04, 1.2, g, 3)
      if (k % 2) {
        cyl(cx + 0.16, cy - 0.12, 0.07, 1.7, 2.8, g)
        seg(cx + 0.16, cy - 0.12, 1.7, cx + 0.04, cy - 0.04, 1.7, g, 3)
      }
      for (let i = 0; i < 8; i++) pixelAt(cx + (hash(k, i) - 0.5) * 0.16, cy, 0.3 + hash(i, k) * 2.8, rgb(0xd8e8a0))
      if (k % 3 === 0) {
        const [sx, sy] = P(cx, cy, 3.3)
        dot(px, sx, sy, rgb(0xff6b9a))
        dot(px, sx + 1, sy, rgb(0xffd23f))
      }
      break
    }
    case 'wagon': {
      shadow(cx, cy, 0.42)
      box(cx - 0.4, cy - 0.16, cx + 0.4, cy + 0.16, 0.5, 0.9, C.wood)
      // The canvas hooped over it.
      for (let i = 0; i <= 6; i++) {
        const u = i / 6
        const a = u * Math.PI
        const z = 0.9 + Math.sin(a) * 0.9
        const off = Math.cos(a) * 0.17
        seg(cx - 0.38, cy - off, z, cx + 0.38, cy - off, z, mix(rgb(0xf0e8d0), rgb(0xb8ac90), u), 2)
      }
      for (const wx of [-0.28, 0.28]) {
        const [sx, sy] = P(cx + wx, cy + 0.18, 0.38)
        ellipse(px, sx, sy, 3.5, 4, C.darkWood)
        ellipse(px, sx, sy, 2, 2.5, rgb(0xc8a070))
        dot(px, sx, sy, C.darkWood)
      }
      break
    }
    case 'saloon': {
      // A false front over a plank building, a porch, a sign and swinging doors.
      box(x + 0.1, y + 0.15, x + 0.9, y + 0.85, 0, 3, C.light)
      for (let i = 1; i < 6; i++) seg(x + 0.1 + i * 0.13, y + 0.85, 0, x + 0.1 + i * 0.13, y + 0.85, 3, shade(C.light, 0.72))
      face([[x + 0.05, y + 0.86, 3], [x + 0.95, y + 0.86, 3], [x + 0.95, y + 0.86, 4.4], [x + 0.65, y + 0.86, 4.8], [x + 0.35, y + 0.86, 4.8], [x + 0.05, y + 0.86, 4.4]], shade(C.wood, 0.95))
      const [sx, sy] = P(cx, y + 0.86, 3.9)
      rect(px, sx - 8, sy - 2, 16, 5, rgb(0x2a1a10))
      for (let i = 0; i < 6; i++) rect(px, sx - 6 + i * 2.2, sy - 1, 1, 3, C.gold)
      box(x + 0.05, y + 0.86, x + 0.95, y + 1, 2.2, 2.35, C.darkWood, false)
      pole(x + 0.1, y + 0.98, 0, 2.2, C.darkWood)
      pole(x + 0.9, y + 0.98, 0, 2.2, C.darkWood)
      const swing = Math.round(Math.sin(t * 2 + k) * 1)
      const [dx, dy] = P(cx, y + 0.86, 1.3)
      rect(px, dx - 4 + swing, dy - 3, 3, 5, C.wood)
      rect(px, dx + 1 - swing, dy - 3, 3, 5, C.wood)
      const [w1, w2] = P(x + 0.25, y + 0.86, 1.6)
      rect(px, w1 - 1, w2 - 3, 3, 3, rgb(0xffd88a))
      break
    }
    case 'windmill': {
      shadow(cx, cy, 0.34)
      for (const [lx, ly] of [[-0.25, -0.25], [0.25, -0.25], [0.25, 0.25], [-0.25, 0.25]] as const) seg(cx + lx, cy + ly, 0, cx + lx * 0.2, cy + ly * 0.2, 6, C.iron)
      for (const z of [2, 4]) {
        const r = 0.25 * (1 - z / 7.5)
        seg(cx - r, cy + r, z, cx + r, cy + r, z, C.iron)
        seg(cx + r, cy - r, z, cx + r, cy + r, z, C.iron)
      }
      const [hx, hy] = P(cx, cy + 0.05, 6.4)
      const spin = t * 3 + k
      for (let b = 0; b < 12; b++) {
        const a = spin + (b / 12) * Math.PI * 2
        line(px, hx + Math.cos(a) * 3, hy + Math.sin(a) * 3, hx + Math.cos(a) * 11, hy + Math.sin(a) * 11, b % 2 ? rgb(0xd8d8dc) : rgb(0xb83a2a), 1)
      }
      ellipse(px, hx, hy, 2, 2, C.iron)
      seg(cx, cy + 0.05, 6.4, cx + 0.5, cy - 0.3, 6.4, C.iron, 2)
      face([[cx + 0.35, cy - 0.2, 6.9], [cx + 0.6, cy - 0.38, 6.9], [cx + 0.6, cy - 0.38, 6], [cx + 0.35, cy - 0.2, 6]], rgb(0xb83a2a))
      break
    }
    case 'wall': {
      // A stretch of curtain wall, running the way the walls and towers next to it do.
      if (axis === 'y') {
        box(x + 0.3, y, x + 0.7, y + 1, 0, 3, C.stone)
        for (let i = 0; i < 3; i++) box(x + 0.3, y + 0.04 + i * 0.33, x + 0.7, y + 0.2 + i * 0.33, 3, 3.6, C.stone)
        for (let i = 0; i < 10; i++) pixelAt(x + 0.7, y + 0.1 + hash(k, i) * 0.8, 0.2 + hash(i, k + 1) * 2.6, C.darkStone)
      } else {
        box(x, y + 0.3, x + 1, y + 0.7, 0, 3, C.stone)
        for (let i = 0; i < 3; i++) box(x + 0.04 + i * 0.33, y + 0.3, x + 0.2 + i * 0.33, y + 0.7, 3, 3.6, C.stone)
        for (let i = 0; i < 10; i++) pixelAt(x + 0.1 + hash(k, i) * 0.8, y + 0.7, 0.2 + hash(i, k + 1) * 2.6, C.darkStone)
      }
      break
    }
    case 'turret': {
      shadow(cx, cy, 0.48)
      cyl(cx, cy, 0.4, 0, 6.4, C.stone)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        if (Math.sin(a) < -0.2) continue
        box(cx + Math.cos(a) * 0.4 - 0.05, cy + Math.sin(a) * 0.4 - 0.05, cx + Math.cos(a) * 0.4 + 0.05, cy + Math.sin(a) * 0.4 + 0.05, 6.4, 6.9, C.stone, false)
      }
      // A pointed roof, a slit window, a flag.
      const [rx, ry] = P(cx, cy, 6.5)
      const [, tipY] = P(cx, cy, 10.5)
      poly(px, [rx - 15, ry, rx, tipY, rx, ry + 6], rgb(0x3a5ac8))
      poly(px, [rx, tipY, rx + 15, ry, rx, ry + 6], rgb(0x2a409a))
      const [wx, wy] = P(cx, cy + 0.4, 3.6)
      rect(px, wx - 1, wy - 3, 2, 5, C.black)
      flag(cx, cy, 10.5, C.red)
      break
    }
    case 'banner': {
      pole(cx, cy, 0, 5, rgb(0x5a5a62), 1)
      const [sx, sy] = P(cx, cy, 4.8)
      for (let j = 0; j < 18; j++) {
        const wave = Math.round(Math.sin(t * 3 - j * 0.35 + k) * (j / 10))
        for (let i = 0; i < 6; i++) dot(px, sx + 1 + i + wave, sy + j, j > 14 && (i < 1 || i > 4) ? 0 : i === 2 || i === 3 ? C.gold : k % 2 ? C.red : rgb(0x3a5ac8))
      }
      dot(px, sx, sy - 1, C.gold)
      break
    }
    case 'knight': {
      box(cx - 0.22, cy - 0.22, cx + 0.22, cy + 0.22, 0, 0.6, C.darkStone)
      const [sx, sy] = P(cx, cy, 0.6)
      const steel = rgb(0xb8bcc8)
      rect(px, sx - 2, sy - 7, 2, 7, steel)
      rect(px, sx + 1, sy - 7, 2, 7, shade(steel, 0.8))
      rect(px, sx - 3, sy - 14, 7, 8, steel)
      rect(px, sx - 2, sy - 19, 5, 5, steel)
      rect(px, sx - 1, sy - 17, 3, 1, C.black)
      dot(px, sx, sy - 20, C.red)
      dot(px, sx, sy - 21, C.red)
      rect(px, sx - 6, sy - 13, 3, 6, rgb(0x3a5ac8))
      dot(px, sx - 5, sy - 11, C.gold)
      line(px, sx + 5, sy - 20, sx + 5, sy - 6, rgb(0xe8e8f0))
      rect(px, sx + 4, sy - 10, 3, 1, C.gold)
      break
    }
    case 'rocket': {
      shadow(cx, cy, 0.42)
      for (const a of [0, 2.1, 4.2]) {
        const fx = Math.cos(a) * 0.34
        const fy = Math.sin(a) * 0.34
        face([[cx, cy, 2.2], [cx + fx, cy + fy, 0], [cx + fx * 0.5, cy + fy * 0.5, 0]], C.red)
      }
      cyl(cx, cy, 0.18, 0.2, 6, C.white)
      const [nx, ny] = P(cx, cy, 6)
      const [, tipY] = P(cx, cy, 8.4)
      poly(px, [nx - 6, ny, nx, tipY, nx + 6, ny, nx, ny + 3], C.red)
      const [wx, wy] = P(cx, cy + 0.18, 4.2)
      ellipse(px, wx, wy, 2.5, 2.5, rgb(0x2a4a8a))
      dot(px, wx - 1, wy - 1, rgb(0x9ad0ff))
      if (Math.floor(t * 2 + k) % 2) dot(px, nx, tipY - 1, rgb(0xff4040))
      // A little smoke round its foot, drifting.
      for (let i = 0; i < 4; i++) {
        const u = (t * 0.5 + i / 4 + k * 0.1) % 1
        const [sx, sy] = P(cx + (i - 1.5) * 0.15, cy + 0.25, u * 0.8)
        ellipse(px, sx, sy, 2 + u * 2, 1.5 + u, mix(rgb(0xe8e8e8), rgb(0x9a9aa4), u))
      }
      break
    }
    case 'dish': {
      shadow(cx, cy, 0.34)
      box(cx - 0.15, cy - 0.15, cx + 0.15, cy + 0.15, 0, 0.5, C.darkStone)
      pole(cx, cy, 0.5, 2.4, C.iron, 2)
      const turn = Math.sin(t * 0.4 + k) * 4
      const [sx, sy] = P(cx, cy, 3.2)
      ellipse(px, sx + turn * 0.3, sy, 10, 7, rgb(0xd8dce4))
      ellipse(px, sx + 1 + turn * 0.3, sy + 1, 8, 5, rgb(0xb8bcc8))
      line(px, sx + turn * 0.3, sy, sx + turn, sy - 8, C.iron)
      dot(px, sx + turn, sy - 9, Math.floor(t * 2.5 + k) % 2 ? rgb(0xff4040) : rgb(0x6a1a1a))
      break
    }
    case 'crystal': {
      shadow(cx, cy, 0.3)
      const glow = 0.85 + Math.sin(t * 2 + k) * 0.15
      const tones = [rgb(0x9b7bff), rgb(0x30d8c0), rgb(0xff6bd8)]
      for (let i = 0; i < 4; i++) {
        const ox = (hash(k, i) - 0.5) * 0.4
        const oy = (hash(i, k) - 0.5) * 0.4
        const h = 1 + hash(k + i, 3) * 2.2
        const [bx, by] = P(cx + ox, cy + oy, 0)
        const [, ty] = P(cx + ox, cy + oy, h)
        const c = tones[(k + i) % 3]!
        poly(px, [bx - 3, by, bx, ty, bx, by + 2], shade(c, 1.2 * glow))
        poly(px, [bx, ty, bx + 3, by, bx, by + 2], shade(c, 0.75 * glow))
      }
      const [sx, sy] = P(cx, cy, 1.5 + ((t + k) % 1) * 2)
      dot(px, sx + Math.round(Math.sin(t * 3 + k) * 4), sy, C.white)
      break
    }
    case 'planet': {
      box(cx - 0.12, cy - 0.12, cx + 0.12, cy + 0.12, 0, 0.3, C.darkStone)
      pole(cx, cy, 0.3, 1.8, C.iron, 2)
      const [sx, sy] = P(cx, cy, 3)
      ellipse(px, sx, sy, 8, 8, rgb(0xe8803a))
      for (let j = -8; j <= 8; j++) {
        const band = Math.floor((j + 8 + t * 2) / 3) % 2
        if (band) for (let i = -8; i <= 8; i++) if (i * i + j * j < 60) dot(px, sx + i, sy + j, rgb(0xd8602a))
      }
      ellipse(px, sx - 3, sy - 3, 2, 2, rgb(0xffb070))
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2
        const rx = sx + Math.cos(a) * 13
        const ry = sy + Math.sin(a) * 4
        if (Math.sin(a) < 0 && Math.abs(Math.cos(a) * 13) < 8) continue
        dot(px, rx, ry, rgb(0xe8d8a0))
      }
      break
    }
    case 'pagoda': {
      shadow(cx, cy, 0.5)
      const reds = rgb(0xc8302a)
      const roof = rgb(0x2a6a4a)
      for (let tier = 0; tier < 3; tier++) {
        const r = 0.34 - tier * 0.07
        const z0 = tier * 1.9
        box(cx - r, cy - r, cx + r, cy + r, z0, z0 + 1.4, reds)
        const [wx, wy] = P(cx, cy + r, z0 + 0.7)
        rect(px, wx - 2, wy - 2, 4, 3, rgb(0xffd88a))
        const R = r + 0.18
        const z = z0 + 1.4
        const [lx, ly] = P(cx - R, cy + R, z + 0.2)
        const [fx, fy] = P(cx + R, cy + R, z)
        const [rx, ry] = P(cx + R, cy - R, z + 0.2)
        const [tx, ty] = P(cx, cy, z + 0.9)
        poly(px, [lx, ly - 2, fx, fy, tx, ty], roof)
        poly(px, [fx, fy, rx, ry - 2, tx, ty], shade(roof, 0.75))
        dot(px, lx, ly - 3, C.gold)
        dot(px, rx, ry - 3, C.gold)
      }
      pole(cx, cy, 6.6, 7.8, C.gold, 1)
      break
    }
    case 'lantern': {
      // On a path: a post at the tile's corner, a paper lantern hanging, glowing.
      const lx = x + 0.15
      const ly = y + 0.15
      pole(lx, ly, 0, 2.6, C.darkWood, 1)
      seg(lx, ly, 2.6, lx + 0.15, ly - 0.15, 2.6, C.darkWood)
      const [sx, sy] = P(lx + 0.15, ly - 0.15, 2.1)
      const sw = Math.round(Math.sin(t * 1.5 + k) * 1)
      const glow = Math.floor(t * 4 + k) % 7 ? 0xff5a3a : 0xff7a4a
      ellipse(px, sx + sw, sy, 2.5, 3, rgb(glow))
      dot(px, sx + sw - 1, sy - 1, rgb(0xffd0a0))
      rect(px, sx + sw - 1, sy - 4, 3, 1, C.black)
      dot(px, sx + sw, sy + 4, C.gold)
      break
    }
    case 'blossom': {
      shadow(cx + 0.12, cy + 0.12, 0.4)
      pole(cx, cy, 0, 2, rgb(0x5a3a2a), 2)
      seg(cx, cy, 1.6, cx - 0.2, cy, 2.6, rgb(0x5a3a2a))
      const [sx, sy] = P(cx, cy, 3.4)
      const pinks = [0xffc0d8, 0xff9fc8, 0xff80b0, 0xffe0ec].map(rgb)
      ellipse(px, sx, sy + 2, 10, 7, pinks[2]!)
      ellipse(px, sx - 2, sy, 8, 6, pinks[1]!)
      ellipse(px, sx - 3, sy - 2, 5, 4, pinks[0]!)
      for (let i = 0; i < 10; i++) dot(px, sx - 9 + hash(k, i) * 18, sy - 5 + hash(i, k) * 12, pinks[3]!)
      // Petals drifting down.
      for (let i = 0; i < 3; i++) {
        const u = (t * 0.3 + i / 3 + k * 0.17) % 1
        dot(px, sx - 6 + i * 6 + Math.round(Math.sin(t * 2 + i) * 3), sy + 4 + u * 22, pinks[1]!)
      }
      break
    }
    case 'bamboo': {
      for (let i = 0; i < 5; i++) {
        const bx = x + 0.2 + hash(k, i) * 0.6
        const by = y + 0.2 + hash(i, k) * 0.6
        const h = 2.5 + hash(k + i, 1) * 2
        const lean = Math.sin(t * 1.2 + i + k) * 0.04
        const [ax, ay] = P(bx, by, 0)
        const [tx, ty] = P(bx + lean, by, h)
        line(px, ax, ay, tx, ty, i % 2 ? rgb(0x6ab04a) : rgb(0x5a9a3a), 2)
        for (let z = 0.6; z < h; z += 0.7) {
          const [nx, ny] = P(bx + (lean * z) / h, by, z)
          dot(px, nx, ny, rgb(0x3a7a2a))
          dot(px, nx + 1, ny, rgb(0x3a7a2a))
        }
        for (let l = 0; l < 3; l++) line(px, tx, ty + l * 3, tx + (l % 2 ? -5 : 5), ty + l * 3 + 2, rgb(0x4a9a3a))
      }
      break
    }
    case 'parasol': {
      const towel = [rgb(0xff6b9a), rgb(0x4aa8ff), rgb(0xffd23f)][k % 3]!
      top(x + 0.15, y + 0.4, x + 0.75, y + 0.75, 0.02, towel)
      top(x + 0.15, y + 0.5, x + 0.75, y + 0.55, 0.03, C.white)
      pole(cx, cy - 0.1, 0, 2.6, rgb(0xe8e8e8), 1)
      const [sx, sy] = P(cx, cy - 0.1, 2.8)
      const colours = [C.red, C.white, rgb(0x4aa8ff), C.white]
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2
        const a1 = ((i + 1) / 8) * Math.PI * 2
        poly(px, [sx, sy - 4, sx + Math.cos(a0) * 13, sy + Math.sin(a0) * 6, sx + Math.cos(a1) * 13, sy + Math.sin(a1) * 6], shade(colours[(i + k) % 4]!, Math.sin((a0 + a1) / 2) > 0 ? 0.85 : 1))
      }
      break
    }
    case 'lighthouse': {
      shadow(cx, cy, 0.5)
      box(cx - 0.4, cy - 0.4, cx + 0.4, cy + 0.4, 0, 0.6, C.darkStone)
      for (let i = 0; i < 6; i++) {
        const z0 = 0.6 + i * 1.4
        const r = 0.32 - i * 0.025
        cyl(cx, cy, r, z0, z0 + 1.4, i % 2 ? C.white : C.red, false)
      }
      disc(cx, cy, 0.24, 9, C.black)
      cyl(cx, cy, 0.17, 9, 10.2, rgb(0xfff0a0))
      const [rx, ry] = P(cx, cy, 10.2)
      poly(px, [rx - 7, ry, rx, ry - 7, rx + 7, ry, rx, ry + 3], C.red)
      // The beam going round.
      const a = t * 1.6 + k
      const [lx, ly] = P(cx, cy, 9.6)
      const ex = lx + Math.cos(a) * 60
      const ey = ly + Math.sin(a) * 18
      polyBlend(px, [lx, ly - 1, ex, ey - 6, ex, ey + 6, lx, ly + 1], rgb(0xfff8c0), 0.35)
      break
    }
    case 'anchor': {
      box(cx - 0.25, cy - 0.2, cx + 0.25, cy + 0.2, 0, 0.4, C.stone)
      const [sx, sy] = P(cx, cy, 0.4)
      const iron = rgb(0x2a2e36)
      line(px, sx, sy - 22, sx, sy - 3, iron, 2)
      line(px, sx - 6, sy - 18, sx + 6, sy - 18, iron, 2)
      ellipse(px, sx, sy - 24, 3, 3, iron)
      ellipse(px, sx, sy - 24, 1, 1, C.stone)
      for (let i = -9; i <= 9; i++) dot(px, sx + i, sy - 3 - Math.round(Math.sqrt(81 - i * i) * 0.5) + 4, iron)
      line(px, sx - 9, sy - 1, sx - 11, sy - 5, iron, 2)
      line(px, sx + 9, sy - 1, sx + 11, sy - 5, iron, 2)
      break
    }
    case 'hut': {
      const stripe = [rgb(0x4aa8ff), rgb(0xff6b9a), rgb(0x3ddc84), rgb(0xffd23f)][k % 4]!
      box(x + 0.2, y + 0.25, x + 0.8, y + 0.8, 0, 2, C.white)
      for (let i = 0; i < 5; i += 2) {
        face([[x + 0.2 + i * 0.12, y + 0.8, 0], [x + 0.32 + i * 0.12, y + 0.8, 0], [x + 0.32 + i * 0.12, y + 0.8, 2], [x + 0.2 + i * 0.12, y + 0.8, 2]], stripe)
        face([[x + 0.8, y + 0.25 + i * 0.11, 0], [x + 0.8, y + 0.36 + i * 0.11, 0], [x + 0.8, y + 0.36 + i * 0.11, 2], [x + 0.8, y + 0.25 + i * 0.11, 2]], shade(stripe, 0.7))
      }
      face([[x + 0.15, y + 0.85, 2], [x + 0.85, y + 0.85, 2], [x + 0.85, y + 0.52, 2.9], [x + 0.15, y + 0.52, 2.9]], C.red)
      face([[x + 0.15, y + 0.2, 2], [x + 0.85, y + 0.2, 2], [x + 0.85, y + 0.52, 2.9], [x + 0.15, y + 0.52, 2.9]], shade(C.red, 0.7))
      face([[x + 0.85, y + 0.2, 2], [x + 0.85, y + 0.85, 2], [x + 0.85, y + 0.52, 2.9]], shade(C.white, 0.8))
      const [dx, dy] = P(cx, y + 0.8, 1)
      rect(px, dx - 2, dy - 5, 4, 7, shade(stripe, 0.6))
      break
    }
  }
}

function pixelAt(x: number, y: number, z: number, c: number) {
  const [sx, sy] = P(x, y, z)
  dot(pen.px, sx, sy, c)
}

// ── Beyond the fence ─────────────────────────────────────────────────────────

const HOUSES = [0xb85a3a, 0xd8c8a8, 0x9a9aa4, 0xc8784a, 0xe8dcc0, 0x7a8a9a].map(rgb)
const ROOFS = [0x6a4a3a, 0x4a4a54, 0x8a3a2a].map(rgb)

/** Whether a tile beyond the fence in a city is street (else a house stands on it). */
export const cityStreet = (x: number, y: number) => ((x % 6) + 6) % 6 === 0 || ((y % 5) + 5) % 5 === 0

/** A city's house on the tile (x, y): floors of windows, some lit, a roof. */
export function house(x: number, y: number) {
  const k = Math.floor(hash(Math.floor(x / 2), Math.floor(y / 2)) * 1000)
  // Houses in front of the park stay low, so it can be seen over them.
  const front = x + y > 40
  const floors = front ? 1 + (k % 2) : 2 + (k % 5)
  const h = floors * 3
  const c = HOUSES[k % HOUSES.length]!
  box(x, y, x + 1, y + 1, 0, h, c, false)
  const px = pen.px
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < 2; i++) {
      const lit = hash(x * 7 + i, y * 5 + f) > 0.7
      const win = lit ? rgb(0xffe8a0) : rgb(0x3a4a6a)
      const [ax, ay] = P(x + 0.25 + i * 0.5, y + 1, f * 3 + 1.2)
      rect(px, ax - 2, ay - 4, 4, 5, win)
      const [bx, by] = P(x + 1, y + 0.25 + i * 0.5, f * 3 + 1.2)
      rect(px, bx - 2, by - 4, 4, 5, shade(win, 0.75))
    }
  }
  if (k % 3 === 0) {
    const r = ROOFS[k % ROOFS.length]!
    face([[x, y + 1, h], [x + 1, y + 1, h], [x + 1, y + 0.5, h + 2], [x, y + 0.5, h + 2]], r)
    face([[x + 1, y, h], [x + 1, y + 1, h], [x + 1, y + 0.5, h + 2]], shade(c, 0.6))
    face([[x, y, h], [x + 1, y, h], [x + 1, y + 0.5, h + 2], [x, y + 0.5, h + 2]], shade(r, 1.15))
  } else {
    box(x + 0.6, y + 0.2, x + 0.85, y + 0.45, h, h + 0.8, rgb(0x8a8a94), false)
  }
}

/** A rock of the desert on the tile (x, y): a flat-topped mesa or a boulder. */
export function rock(x: number, y: number) {
  const k = Math.floor(hash(x + 7, y + 3) * 1000)
  const reds = [0xb8603a, 0xa8502e, 0xc8784a].map(rgb)
  const c = reds[k % 3]!
  if (k % 4 === 0) {
    const h = 3 + (k % 5)
    box(x + 0.05, y + 0.05, x + 0.95, y + 0.95, 0, h, c, false)
    for (let z = 1; z < h; z += 1.3) seg(x + 0.05, y + 0.95, z, x + 0.95, y + 0.95, z, shade(c, 0.7))
    top(x + 0.05, y + 0.05, x + 0.95, y + 0.95, h, shade(c, 1.15))
  } else {
    const [sx, sy] = P(x + 0.5, y + 0.5, 0.4)
    ellipse(pen.px, sx, sy, 7 + (k % 4), 5, c)
    ellipse(pen.px, sx - 2, sy - 2, 4, 2.5, shade(c, 1.2))
  }
}

// ── Gates ────────────────────────────────────────────────────────────────────

/** The gate of a scenario, over the path in at (ex, ey). */
export function drawGateStyle(style: Look['gate'], ex: number, ey: number) {
  const px = pen.px
  const t = pen.time
  const l = ex - 0.2
  const r = ex + 1.2
  const y0 = ey + 0.3
  const y1 = ey + 0.7
  switch (style) {
    case 'arch': {
      // White iron pillars and an arch of bulbs, chasing.
      for (const gx of [l, r - 0.2]) box(gx, y0, gx + 0.2, y1, 0, 5, C.white)
      const [ax, ay] = P(l + 0.1, ey + 0.5, 5)
      const [bx, by] = P(r - 0.1, ey + 0.5, 5)
      const mx = (ax + bx) / 2
      const my = (ay + by) / 2
      const half = Math.hypot(bx - ax, by - ay) / 2
      for (let i = 0; i <= 24; i++) {
        const a = Math.PI - (i / 24) * Math.PI
        const x = mx + Math.cos(a) * half * (bx > ax ? 1 : -1)
        const y = my + ((by - ay) / 2) * -Math.cos(a) - Math.sin(a) * 18
        dot(px, x, y, C.white)
        dot(px, x, y - 1, (i + Math.floor(t * 8)) % 3 ? rgb(0xfff0a0) : rgb(0xff6b4a))
      }
      const [sx, sy] = P(ex + 0.5, ey + 0.5, 6.4)
      rect(px, sx - 10, sy - 3, 20, 6, C.red)
      for (let i = 0; i < 9; i++) dot(px, sx - 8 + i * 2, sy, C.gold)
      break
    }
    case 'castle': {
      for (const gx of [l - 0.2, r - 0.2]) {
        cyl(gx + 0.2, ey + 0.5, 0.32, 0, 6, C.stone)
        const [rx, ry] = P(gx + 0.2, ey + 0.5, 6)
        const [, tip] = P(gx + 0.2, ey + 0.5, 9.5)
        poly(px, [rx - 13, ry, rx, tip, rx, ry + 4], rgb(0x3a5ac8))
        poly(px, [rx, tip, rx + 13, ry, rx, ry + 4], rgb(0x2a409a))
        flag(gx + 0.2, ey + 0.5, 9.5, gx < ex ? C.red : C.gold)
      }
      box(l, y0, r, y1, 4, 5.4, C.stone)
      for (let i = 0; i < 5; i++) box(l + i * 0.3, y0, l + i * 0.3 + 0.15, y1, 5.4, 5.9, C.stone, false)
      // The portcullis, raised.
      for (let i = 0; i < 5; i++) seg(ex + 0.1 + i * 0.2, y1, 4, ex + 0.1 + i * 0.2, y1, 3.2, C.iron)
      seg(ex, y1, 3.3, ex + 1, y1, 3.3, C.iron)
      break
    }
    case 'fort': {
      for (const gx of [l - 0.15, r - 0.25]) {
        box(gx, y0 - 0.1, gx + 0.4, y1 + 0.1, 0, 5, C.wood)
        for (let i = 0; i < 3; i++) {
          const [sx, sy] = P(gx + 0.07 + i * 0.13, y1 + 0.1, 5)
          poly(px, [sx - 2, sy, sx, sy - 5, sx + 2, sy], C.darkWood)
        }
      }
      box(l, y0, r, y1, 4, 4.6, C.darkWood)
      const [sx, sy] = P(ex + 0.5, y1, 4.3)
      rect(px, sx - 11, sy - 3, 22, 6, C.light)
      for (let i = 0; i < 7; i++) rect(px, sx - 9 + i * 3, sy - 1, 2, 2, C.darkWood)
      flag(r - 0.05, ey + 0.5, 6.5, rgb(0x3a5ac8))
      break
    }
    case 'pagoda': {
      const red = rgb(0xc8302a)
      for (const gx of [l, r - 0.2]) box(gx, y0, gx + 0.2, y1, 0, 4.6, red)
      box(l - 0.1, y0, r + 0.1, y1, 4.2, 4.6, red)
      const roof = rgb(0x2a6a4a)
      for (const [z, over] of [[4.6, 0.35], [5.6, 0.2]] as const) {
        const [ax, ay] = P(l - over, ey + 0.5, z + 0.4)
        const [bx, by] = P(r + over, ey + 0.5, z + 0.4)
        const [cx2, cy2] = P(ex + 0.5, ey + 0.5, z + 1.1)
        poly(px, [ax, ay - 2, bx, by - 2, bx - 4, by + 2, ax + 4, ay + 2], shade(roof, 0.8))
        poly(px, [ax, ay - 2, cx2, cy2, bx, by - 2], roof)
      }
      for (const gx of [l + 0.1, r - 0.1]) {
        const [sx, sy] = P(gx, ey + 0.9, 3.6)
        const sw = Math.round(Math.sin(t * 1.5 + gx) * 1)
        ellipse(px, sx + sw, sy, 2.5, 3, rgb(0xff5a3a))
      }
      break
    }
    default:
      break
  }
}

