import { bake, hash, write, textWidth, type Art } from '../retro/gfx'
import { BEE_X, GROUND, H, LASTS, radius, RULES, STALK_W, W, type Flight, type ItemKind } from './logic'

export const SCREEN_W = W
export const SCREEN_H = H

const BEE = [
  ['....ww.ww...', '...wwwwwww..', '..kyykyykk..', '.kyykyykyyk.', 'kyykyykyykwk', 'kyykyykyykkk', '.kyykyykyyk.', '..kkkkkkkk..', '...k...k....'],
  ['............', '............', '..kyykyykk..', '.kyykyykyyk.', 'kyykyykyykwk', 'kyykyykyykkk', '.kyykyykyyk.', '..kkwwwkkk..', '...wwwwww...'],
]
const BEE_COLORS = { k: '#2a1a10', y: '#ffc72a', w: '#e8f4ff' }
const ICONS: Record<ItemKind, string[]> = {
  shield: ['.bbbbb.', 'bwwbbbb', 'bwbbbbb', 'bbbbbbb', '.bbbbb.', '..bbb..', '...b...'],
  slow: ['ggggggg', '.g...g.', '..gyg..', '...g...', '..g.g..', '.gyyyg.', 'ggggggg'],
  tiny: ['...r...', '..rrr..', '.rwrrr.', 'rrrrwrr', '...p...', '...p...', '..ppp..'],
  double: ['y.y.yyy', 'y.y...y', '.y..yyy', 'y.y.y..', 'y.y.yyy', '.......', '.......'],
}
const ICON_COLORS = { b: '#3aa8ff', w: '#ffffff', g: '#8a5a2a', y: '#ffd23f', r: '#ff4a5a', p: '#f4e8d8' }
const ITEM_RING: Record<ItemKind, string> = { shield: '#3aa8ff', slow: '#c88a3a', tiny: '#ff4a5a', double: '#ffd23f' }

let bees: Art[] | undefined
let icons: Record<ItemKind, Art> | undefined

export type Extras = { time: number; bits: { x: number; y: number; vx: number; vy: number; life: number; color: string }[]; flapAt: number }

export function paint(context: CanvasRenderingContext2D, flight: Flight, extras: Extras) {
  bees ??= BEE.map(rows => bake(rows, BEE_COLORS))
  icons ??= Object.fromEntries(Object.entries(ICONS).map(([kind, rows]) => [kind, bake(rows, ICON_COLORS)])) as Record<ItemKind, Art>
  backdrop(context, flight)
  for (const stalk of flight.stalks) bamboo(context, stalk.x - flight.dist, stalk.gapY, RULES[flight.level].gap)
  for (const item of flight.things) {
    if (item.taken) continue
    const x = Math.round(item.x - flight.dist)
    const y = Math.round(item.y + Math.sin(extras.time * 4 + item.x) * 2)
    bubble(context, x, y, ITEM_RING[item.kind])
    context.drawImage(icons[item.kind].image, x - 3, y - 3)
  }
  ground(context, flight)
  bee(context, flight, extras)
  for (const bit of extras.bits) {
    context.globalAlpha = Math.min(1, bit.life * 2)
    context.fillStyle = bit.color
    context.fillRect(Math.round(bit.x), Math.round(bit.y), 2, 2)
  }
  context.globalAlpha = 1
  hud(context, flight, extras)
}

function backdrop(context: CanvasRenderingContext2D, flight: Flight) {
  const slow = flight.slow > 0
  const bands = slow ? ['#9a8ac8', '#aa9ad4', '#baaade', '#cabae8'] : ['#6ac0f0', '#84ccf2', '#9ed8f4', '#bce4f6']
  bands.forEach((color, i) => {
    context.fillStyle = color
    context.fillRect(0, i * 30, W, 30)
  })
  context.fillStyle = bands[3]!
  context.fillRect(0, 120, W, GROUND - 120)
  // Clouds far off, hills nearer, bushes nearest: each moves slower the further it is.
  for (let i = 0; i < 6; i++) {
    const x = Math.round(((i * 71 - flight.dist * 0.15) % (W + 80) + W + 80) % (W + 80) - 40)
    const y = 14 + Math.floor(hash(i) * 50)
    context.fillStyle = '#ffffff'
    context.fillRect(x, y, 30, 6)
    context.fillRect(x + 5, y - 4, 16, 4)
    context.fillRect(x + 4, y + 6, 22, 2)
  }
  for (let x = 0; x < W; x++) {
    const far = x + flight.dist * 0.3
    const top = 118 - Math.round(Math.sin(far / 37) * 9 + Math.sin(far / 13) * 3)
    context.fillStyle = slow ? '#7a8aa8' : '#8ac88a'
    context.fillRect(x, top, 1, GROUND - top)
    const near = x + flight.dist * 0.55
    const top2 = 140 - Math.round(Math.abs(Math.sin(near / 11)) * 7 + Math.sin(near / 31) * 4)
    context.fillStyle = slow ? '#5a7a8a' : '#5aa85a'
    context.fillRect(x, top2, 1, GROUND - top2)
  }
}

/** A bamboo stalk from above down to the gap, and one from the gap down to the ground, with leaves where they end. */
function bamboo(context: CanvasRenderingContext2D, x: number, gapY: number, gap: number) {
  x = Math.round(x)
  if (x > W || x + STALK_W < 0) return
  const top = gapY - gap / 2
  const bottom = gapY + gap / 2
  const part = (from: number, to: number, base: number) => {
    context.fillStyle = '#3a8a2a'
    context.fillRect(x, from, STALK_W, to - from)
    context.fillStyle = '#6ac04a'
    context.fillRect(x + 4, from, 5, to - from)
    context.fillStyle = '#a8e07a'
    context.fillRect(x + 6, from, 2, to - from)
    context.fillStyle = '#2a6a1a'
    context.fillRect(x + STALK_W - 4, from, 4, to - from)
    // Nodes every 18 pixels, counted from where the stalk ends so they don't slide.
    for (let y = base; y > from - 18 && y < to + 18; y += base > from ? -18 : 18) {
      if (y < from || y > to - 3) continue
      context.fillStyle = '#2a6a1a'
      context.fillRect(x - 1, y, STALK_W + 2, 3)
      context.fillStyle = '#8ad06a'
      context.fillRect(x - 1, y, STALK_W + 2, 1)
    }
  }
  part(0, top, top - 3)
  part(bottom, GROUND, bottom)
  // The cut ends, and a leaf at each.
  for (const [y, dir] of [[top - 4, -1], [bottom, 1]] as const) {
    context.fillStyle = '#2a6a1a'
    context.fillRect(x - 2, y, STALK_W + 4, 4)
    context.fillStyle = '#c8f09a'
    context.fillRect(x - 2, dir < 0 ? y + 3 : y, STALK_W + 4, 1)
    context.fillStyle = '#4aa83a'
    const ly = y + (dir < 0 ? -6 : 9)
    context.fillRect(x + STALK_W + 1, ly, 7, 2)
    context.fillRect(x + STALK_W + 6, ly - dir * 2, 4, 2)
  }
}

function bubble(context: CanvasRenderingContext2D, x: number, y: number, ring: string) {
  for (let dy = -7; dy <= 7; dy++) {
    const w = Math.round(Math.sqrt(49 - dy * dy))
    context.fillStyle = 'rgba(255,255,255,0.45)'
    context.fillRect(x - w, y + dy, w * 2 + 1, 1)
    context.fillStyle = ring
    context.fillRect(x - w, y + dy, 1, 1)
    context.fillRect(x + w, y + dy, 1, 1)
  }
  context.fillStyle = ring
  context.fillRect(x - 3, y - 7, 7, 1)
  context.fillRect(x - 3, y + 7, 7, 1)
  context.fillStyle = '#ffffff'
  context.fillRect(x - 4, y - 5, 2, 2)
}

function ground(context: CanvasRenderingContext2D, flight: Flight) {
  context.fillStyle = '#c8a05a'
  context.fillRect(0, GROUND, W, H - GROUND)
  context.fillStyle = '#4aa83a'
  context.fillRect(0, GROUND, W, 4)
  const off = Math.floor(flight.dist) % 12
  for (let x = -off; x < W; x += 12) {
    context.fillStyle = '#3a8a2a'
    context.fillRect(x, GROUND + 4, 6, 2)
    context.fillStyle = '#b08848'
    context.fillRect(x + 3, GROUND + 9, 3, 2)
  }
  // Flowers on the grass now and then.
  const step = 37
  for (let n = Math.floor(flight.dist / step); n * step < flight.dist + W; n++) {
    if (hash(n) < 0.5) continue
    const x = Math.round(n * step - flight.dist)
    context.fillStyle = '#3a8a2a'
    context.fillRect(x + 1, GROUND - 3, 1, 3)
    context.fillStyle = hash(n + 7) > 0.5 ? '#ff6a9a' : '#ffffff'
    context.fillRect(x, GROUND - 5, 3, 2)
    context.fillStyle = '#ffd23f'
    context.fillRect(x + 1, GROUND - 5, 1, 1)
  }
}

function bee(context: CanvasRenderingContext2D, flight: Flight, extras: Extras) {
  if (flight.safe > 0 && Math.floor(extras.time * 14) % 2 === 0) return
  const over = flight.phase === 'over'
  const wings = over ? 0 : extras.time - extras.flapAt < 0.15 || Math.floor(extras.time * 12) % 2 ? 1 : 0
  const scale = radius(flight) / 5
  const tilt = flight.phase === 'ready' ? 0 : over ? Math.min(1.6, flight.vy / 150) : Math.max(-0.5, Math.min(1.1, flight.vy / 300))
  context.save()
  context.translate(BEE_X, Math.round(flight.y))
  context.rotate(tilt)
  context.scale(over ? -scale : scale, scale)
  context.drawImage(bees![wings]!.image, -6, -5)
  context.restore()
  if (flight.shield) {
    const r = radius(flight) + 5
    context.strokeStyle = 'rgba(90,180,255,0.9)'
    context.lineWidth = 1
    context.beginPath()
    context.arc(BEE_X + 0.5, Math.round(flight.y) + 0.5, r + Math.sin(extras.time * 6) * 0.6, 0, Math.PI * 2)
    context.stroke()
  }
}

/** The score big in the middle; what is on now as icons with a bar running out. */
function hud(context: CanvasRenderingContext2D, flight: Flight, extras: Extras) {
  const text = String(flight.score)
  context.save()
  context.scale(3, 3)
  const x = Math.round((W / 3 - textWidth(text)) / 2)
  write(context, text, x, 3, flight.double > 0 ? '#ffd23f' : '#ffffff', '#2a1a10')
  context.restore()
  let ix = 4
  const on: [ItemKind, number][] = []
  if (flight.shield) on.push(['shield', 1])
  for (const kind of ['slow', 'tiny', 'double'] as const) if (flight[kind] > 0) on.push([kind, flight[kind] / LASTS[kind]])
  for (const [kind, left] of on) {
    context.fillStyle = 'rgba(0,0,0,0.35)'
    context.fillRect(ix - 1, 3, 11, 13)
    context.drawImage(icons![kind].image, ix + 1, 4)
    context.fillStyle = ITEM_RING[kind]
    context.fillRect(ix, 13, Math.max(1, Math.round(9 * left)), 2)
    ix += 13
  }
  if (flight.phase === 'ready') {
    // A finger tapping, just under the bee.
    const down = Math.floor(extras.time * 2.5) % 2
    const fx = BEE_X - 3
    const fy = Math.round(flight.y) + 18 + down * 2
    context.fillStyle = '#ffffff'
    context.fillRect(fx + 2, fy, 3, 8)
    context.fillRect(fx, fy + 5, 9, 7)
    context.fillStyle = '#2a1a10'
    context.fillRect(fx + 2, fy - 1, 3, 1)
    context.fillRect(fx + 1, fy, 1, 5)
    context.fillRect(fx + 5, fy, 1, 5)
    if (!down) {
      context.fillStyle = '#ffffff'
      context.fillRect(fx - 4, fy - 3, 2, 1)
      context.fillRect(fx + 9, fy - 3, 2, 1)
      context.fillRect(fx + 3, fy - 6, 1, 2)
    }
  }
}
