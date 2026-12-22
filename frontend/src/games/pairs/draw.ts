import { bake } from '../retro/gfx'
import { extentOf, type Place } from './logic'

/** A stone: its face 14 × 18 pixels, and 2 pixels of side to the right and below; a half stone is 8 × 10. */
export const HX = 8
export const HY = 10
/** How far each layer up is shifted up and to the left. */
export const LIFT = 3
export const W = 206
export const H = 156

/** Nine shapes, each in four colours: thirty-six signs. */
const SHAPES: readonly string[][] = [
  // A ball.
  ['..xxxxx..', '.xxxxxxx.', 'xxwxxxxxx', 'xwxxxxxxx', 'xxxxxxxxx', 'xxxxxxxxx', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..'],
  // A diamond.
  ['....x....', '...xxx...', '..xwxxx..', '.xwxxxxx.', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..', '...xxx...', '....x....'],
  // A heart.
  ['.xx...xx.', 'xwxx.xxxx', 'xwxxxxxxx', 'xxxxxxxxx', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..', '...xxx...', '....x....'],
  // A star.
  ['....x....', '....x....', '...xxx...', 'xxxxwxxxx', '.xxxxxxx.', '..xxxxx..', '..xxxxx..', '.xx...xx.', '.x.....x.'],
  // A leaf.
  ['......xxx', '....xxxxx', '...xxxwxx', '..xxxwxxx', '.xxxwxxx.', '.xxwxxx..', '.xwxxx...', '.wxx.....', 'w........'],
  // A moon.
  ['...xxxx..', '..xxx....', '.xxx.....', '.xxw.....', 'xxxw.....', '.xxx.....', '.xxxx....', '..xxxxxx.', '...xxxx..'],
  // A drop.
  ['....x....', '....x....', '...xxx...', '...xxx...', '..xwxxx..', '.xwxxxxx.', '.xxxxxxx.', '.xxxxxxx.', '..xxxxx..'],
  // A bolt.
  ['.....xxx.', '....xxx..', '...xxx...', '..xxxxxx.', '.xxxxxx..', '....xxx..', '...xxx...', '..xx.....', '.x.......'],
  // A flower.
  ['...xxx...', '..xxxxx..', 'xx.xxx.xx', 'xxxxwxxxx', 'xxxwwwxxx', 'xxxxwxxxx', 'xx.xxx.xx', '..xxxxx..', '...xxx...'],
]
const COLORS = ['#d8343c', '#2a6ad8', '#1c9a4a', '#d89a10']
/** A mark under the sign per colour, so colour is never all that tells two apart: none, a bar, two dots, a ring. */
const MARKS = [[], ['xxxxx'], ['x...x'], ['.xxx.', 'x...x', '.xxx.']] as const

export const signShape = (sign: number) => Math.floor(sign / 4) % SHAPES.length
export const signColor = (sign: number) => sign % 4

export type View = {
  places: readonly Place[]
  signs: readonly number[]
  left: readonly boolean[]
  free: ReadonlySet<number>
  picked?: number
  /** Stones lit by a hint. */
  lit: readonly number[]
  /** Stones just taken, fading and rising: index and how far along (0 to 1). */
  going: readonly { index: number; t: number }[]
  /** A stone shaken for being picked while held. */
  shake?: { index: number; t: number }
  /** Whether stones that cannot be taken now are shown dimmed. */
  dimBlocked: boolean
  time: number
}

/** Where the layout sits on the screen: in the middle. */
export function originOf(places: readonly Place[]) {
  const size = extentOf(places)
  return { x: Math.floor((W - size.w * HX - 2 + (size.layers - 1) * LIFT) / 2), y: Math.floor((H - size.h * HY - 2 + (size.layers - 1) * LIFT) / 2) }
}

/** The screen box of stone [p]'s face. */
export function faceOf(p: Place, origin: { x: number; y: number }) {
  return { x: origin.x + p.x * HX - p.z * LIFT, y: origin.y + p.y * HY - p.z * LIFT, w: HX * 2 - 2, h: HY * 2 - 2 }
}

/** The stone shown at a screen point: the highest whose face holds it. */
export function stoneAt(view: Pick<View, 'places' | 'left'>, x: number, y: number): number {
  const origin = originOf(view.places)
  let best = -1
  view.places.forEach((p, i) => {
    if (!view.left[i]) return
    const f = faceOf(p, origin)
    if (x >= f.x && x < f.x + f.w + 2 && y >= f.y && y < f.y + f.h + 2 && (best < 0 || p.z > view.places[best]!.z)) best = i
  })
  return best
}

function stone(context: CanvasRenderingContext2D, x: number, y: number, sign: number, look: 'plain' | 'picked' | 'lit' | 'dim', alpha = 1) {
  context.globalAlpha = alpha
  const w = HX * 2 - 2
  const h = HY * 2 - 2
  // Side and bottom: the thickness of the stone.
  context.fillStyle = '#6a5a3e'
  context.fillRect(x + 2, y + 2, w, h)
  context.fillStyle = '#8a7650'
  context.fillRect(x + 1, y + 1, w, h)
  // The face.
  context.fillStyle = look === 'picked' ? '#ffe680' : look === 'lit' ? '#bff0c8' : look === 'dim' ? '#cfc6b2' : '#f4ecd8'
  context.fillRect(x, y, w, h)
  context.fillStyle = look === 'picked' ? '#fff7c4' : '#ffffff'
  context.fillRect(x, y, w, 1)
  context.fillRect(x, y, 1, h)
  context.fillStyle = '#1a1410'
  context.fillRect(x - 1, y, 1, h + 2)
  context.fillRect(x, y - 1, w + 2, 1)
  context.fillRect(x + w + 2, y + 1, 1, h + 2)
  context.fillRect(x + 1, y + h + 2, w + 1, 1)
  // The sign, and its colour's mark.
  const color = COLORS[signColor(sign)]!
  const art = bake(SHAPES[signShape(sign)]!, { x: color, w: '#ffffff' })
  context.drawImage(art.image, x + 2, y + 2)
  const mark = MARKS[signColor(sign)]!
  mark.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== 'x') continue
      context.fillStyle = color
      context.fillRect(x + 4 + c, y + 12 + r + (mark.length === 1 ? 1 : 0), 1, 1)
    }
  })
  if (look === 'dim') {
    context.fillStyle = 'rgba(40,30,20,0.28)'
    context.fillRect(x, y, w, h)
  }
  context.globalAlpha = 1
}

export function paint(context: CanvasRenderingContext2D, view: View) {
  // A felt table.
  context.fillStyle = '#1e4a3a'
  context.fillRect(0, 0, W, H)
  context.fillStyle = '#22533f'
  for (let y = 0; y < H; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < W; x += 4) context.fillRect(x, y, 1, 1)
  const origin = originOf(view.places)
  // Lower layers first; in a layer, from the right and the bottom up, so each stone's sides lie under its neighbours'.
  const order = view.places.map((_, i) => i).sort((a, b) => {
    const p = view.places[a]!
    const q = view.places[b]!
    return p.z - q.z || q.x - p.x || p.y - q.y
  })
  for (const i of order) {
    if (!view.left[i]) continue
    const f = faceOf(view.places[i]!, origin)
    const dx = view.shake?.index === i ? Math.round(Math.sin(view.shake.t * 40) * 2 * (1 - view.shake.t)) : 0
    const look = view.picked === i ? 'picked' : view.lit.includes(i) && Math.sin(view.time * 8) > -0.3 ? 'lit' : view.dimBlocked && !view.free.has(i) ? 'dim' : 'plain'
    stone(context, f.x + dx, f.y, view.signs[i]!, look)
  }
  for (const going of view.going) {
    const f = faceOf(view.places[going.index]!, origin)
    stone(context, f.x, f.y - Math.round(going.t * 10), view.signs[going.index]!, 'picked', 1 - going.t)
  }
}
