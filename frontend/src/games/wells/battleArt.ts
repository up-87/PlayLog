import { PEOPLE, shade } from './art'
import { volumize } from './shading'
import type { LookId } from './world'

/**
 * The heroes as the battle shows them: seen from behind and a little from the side, looking up
 * and left at the foes, at the battle's own size (not the field's little figures blown up). Built
 * from rounded parts, outlined, then given volume by shading.ts.
 */

const W = 40
const H = 60
const OUTLINE = '#1c1424'

type Part = { color: string; id: number }

class Sprite {
  cells: (Part | undefined)[] = new Array(W * H)
  next = 1

  part(color: string, inside: (x: number, y: number) => boolean) {
    const id = this.next++
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x + 0.5, y + 0.5)) this.cells[y * W + x] = { color, id }
    return id
  }

  ellipse(color: string, cx: number, cy: number, rx: number, ry: number, keep?: (x: number, y: number) => boolean) {
    return this.part(color, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 && (!keep || keep(x, y)))
  }

  poly(color: string, points: readonly (readonly [number, number])[]) {
    return this.part(color, (x, y) => {
      let inside = false
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i]!
        const [xj, yj] = points[j]!
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
      }
      return inside
    })
  }

  line(color: string, x0: number, y0: number, x1: number, y1: number, width: number) {
    const len = Math.hypot(x1 - x0, y1 - y0)
    return this.part(color, (x, y) => {
      const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / (len * len)))
      return Math.hypot(x - (x0 + (x1 - x0) * t), y - (y0 + (y1 - y0) * t)) <= width / 2
    })
  }

  /** Paints the cells: an outline round the whole, and a dark seam where one part lies over another. */
  render(): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const c = canvas.getContext('2d')!
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? undefined : this.cells[y * W + x])
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const cell = at(x, y)
      if (!cell) {
        if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
          c.fillStyle = OUTLINE
          c.fillRect(x, y, 1, 1)
        }
        continue
      }
      const around = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)]
      const seam = around.some(n => n && n.id < cell.id && n.color !== cell.color)
      c.fillStyle = seam ? shade(cell.color, -0.42) : cell.color
      c.fillRect(x, y, 1, 1)
    }
    return volumize(canvas)
  }
}

const WEAPON: Partial<Record<LookId, 'sword' | 'staff' | 'rod' | 'blade' | 'fists'>> = {
  rowan: 'sword', brann: 'fists', kestrel: 'staff', mira: 'rod', saffra: 'blade',
}

function drawBack(look: LookId, frame: number): HTMLCanvasElement {
  const p = PEOPLE[look]!
  const s = new Sprite()
  const breath = frame === 1 || frame === 2 ? 1 : 0
  const sway = [0, 1, 2, 1][frame]!
  const broad = p.broad ? 2 : 0
  const up = (y: number) => y + breath

  // Legs, or a robe falling to the boots.
  if (p.robe) {
    s.poly(p.legs, [[11 - broad, 38], [29 + broad, 38], [32 + broad, 56], [8 - broad, 56]])
    s.ellipse(p.boots, 14, 57, 4, 2.5)
    s.ellipse(p.boots, 26, 57, 4, 2.5)
  } else {
    s.poly(p.legs, [[12 - broad / 2, 40], [19, 40], [19, 54], [13 - broad / 2, 54]])
    s.poly(shade(p.legs, -0.12), [[21, 40], [28 + broad / 2, 40], [27 + broad / 2, 54], [21, 54]])
    s.ellipse(p.boots, 15.5, 56.5, 4.5, 3)
    s.ellipse(p.boots, 24.5, 56.5, 4.5, 3)
  }
  // The arm on the far side, behind the body.
  s.ellipse(p.top, 31 + broad, up(33), 3.6, 8.5)
  s.ellipse(p.skin, 31.5 + broad, up(42.5), 2.6, 2.6)
  // Neck, body and belt.
  s.part(p.skin, (x, y) => x >= 16 && x < 23 && y >= up(19) && y < up(25))
  s.ellipse(p.top, 20, up(33), 10 + broad, 11.5)
  s.part(p.trim, (x, y) => y >= up(39.5) && y < up(41.5) && ((x - 20) / (10 + broad)) ** 2 + ((y - up(33)) / 11.5) ** 2 <= 1)
  if (p.cape) s.poly(p.cape, [[11 - broad, up(24)], [29 + broad, up(24)], [33 + broad + sway * 0.5, 51], [7 - broad + sway * 0.5, 51]])
  // The near arm, a little forward.
  s.ellipse(shade(p.top, 0.05), 8.5 - broad, up(34), 3.6, 8.5)
  s.ellipse(p.skin, 8 - broad, up(43), 2.6, 2.6)
  if (WEAPON[look] === 'fists') {
    s.ellipse(p.trim, 8 - broad, up(43), 3.2, 3)
    s.ellipse(p.trim, 31.5 + broad, up(42.5), 3.2, 3)
  }
  if (p.scarf) {
    s.part(p.scarf, (x, y) => y >= up(21) && y < up(25) && x >= 13 && x < 28)
    s.poly(p.scarf, [[24, up(23)], [29, up(24)], [33 + sway, up(31)], [30 + sway, up(33)]])
  }

  // The head, from behind: hair, with the cheek and ear showing on the near side.
  const hx = 19.5
  const hy = up(13.5)
  s.ellipse(p.skin, hx, hy, 8, 8.5)
  const hair = s.ellipse(p.hair, hx + 0.5, hy - 0.5, 8.2, 8.5, (x, y) => !(x < hx - 3 && y > hy + 0.5))
  void hair
  s.ellipse(shade(p.skin, -0.08), hx - 7.2, hy + 2, 1.6, 2.4)
  switch (p.style) {
    case 'spiky':
      for (const [bx, by, tx, ty] of [[13, 8, 10, 1], [18, 6, 18, -1], [23, 7, 27, 0], [26, 11, 32, 8], [26, 16, 31, 17]] as const) s.poly(p.hair, [[bx - 3, up(by + 2)], [bx + 3, up(by)], [tx, up(ty)]])
      break
    case 'wild':
      s.ellipse(p.hair, hx + 0.5, hy - 1, 9.6, 9.2)
      for (const [bx, by, tx, ty] of [[12, 9, 7, 3], [16, 6, 14, -1], [22, 6, 24, -1], [26, 9, 32, 4], [27, 15, 33, 15]] as const) s.poly(p.hair, [[bx - 3, up(by + 3)], [bx + 3, up(by)], [tx, up(ty)]])
      break
    case 'pony':
      s.ellipse(p.trim, 24, up(19), 2, 1.6)
      s.ellipse(p.hair, 25 + sway * 0.4, up(27), 3.2, 8)
      break
    case 'long':
      s.poly(p.hair, [[12, up(14)], [28, up(14)], [29, up(36)], [20, up(38)], [11, up(36)]])
      break
    case 'circlet':
      s.poly(p.hair, [[12, up(14)], [28, up(14)], [27, up(29)], [13, up(29)]])
      s.part(p.trim, (x, y) => y >= hy - 4.5 && y < hy - 3 && ((x - hx) / 8.6) ** 2 + ((y - hy) / 8.8) ** 2 <= 1)
      break
    default:
      break
  }

  // What each carries.
  switch (WEAPON[look]) {
    case 'sword':
      s.line('#c8d0dc', 10, up(46), 29, up(20), 2.4)
      s.line('#8a6a3a', 28, up(21), 32, up(16), 2.4)
      s.line(p.scarf ?? p.trim, 26, up(25), 31, up(22), 1.6)
      break
    case 'staff':
      s.line('#8a6a3a', 34 + broad, up(14), 32 + broad, 57, 2)
      s.ellipse('#d8b8ff', 34 + broad, up(12), 3, 3)
      break
    case 'rod':
      s.line('#b8c8d8', 5, up(14), 7, 57, 2)
      s.ellipse('#7ae0ff', 5, up(12), 3, 3)
      break
    case 'blade':
      s.line('#e8d0b0', 33, up(44), 37, up(52), 2.2)
      break
    default:
      break
  }
  return s.render()
}

const cache = new Map<string, HTMLCanvasElement>()

/** A hero in battle, frame 0–3 (breathing, a scarf or cape stirring). */
export function battleBack(look: LookId, frame: number): HTMLCanvasElement {
  const key = `${look}:${frame}`
  let canvas = cache.get(key)
  if (!canvas) {
    canvas = drawBack(look, frame)
    cache.set(key, canvas)
  }
  return canvas
}
