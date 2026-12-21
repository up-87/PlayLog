import { eachDot, grouped, textWidth } from './font'
import {
  frenzy, supernova,
  BALL_R, FLAP, FLIPPER_R, GATE, HEIGHT, INNER_ARC, LANE_POSTS, LANE_X, LANES, LEFT_GUIDE, LEFT_SLING, LEFT_WALL, OUTER_ARC, PLUNGER,
  POST_SPAN, POSTS, RAMP, RIGHT_GUIDE, RIGHT_SLING, RIGHT_WALL, SCOOP, SPINNER_Y, TARGET_LENGTH, TARGETS, tipOf, WIDTH,
  type Event, type Flipper, type Pinball, type Vec,
} from './logic'

/**
 * How Pixel Pinball looks, after real tables: a painted playfield (night sky, a ringed planet, the
 * title) with light inserts in front of every shot, coloured by shot, chrome rails, white rubbers,
 * plastics over the slingshots, a clear ramp that ends in a wire, pop bumpers with coloured caps,
 * an apron at the bottom. The playfield is drawn once; lights, moving parts, the ball and effects
 * every frame. Above the table a dot-matrix display shows the score and what happens. The table can
 * be seen whole or, on a short screen, through a window that follows the ball.
 */
export const DMD_H = 36

type Words = (kind: string, value?: number) => string | undefined
type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string }
type Popup = { x: number; y: number; text: string; life: number; color: string }
type Message = { big: string; small: string; until: number; blink?: boolean }

const RED = '#ff3b4e'
const ORANGE = '#ff9124'
const YELLOW = '#ffd23f'
const GREEN = '#3ee07a'
const CYAN = '#4fe3ff'
const BLUE = '#4f8bff'
const WHITE = '#ffffff'
const PURPLE = '#c070ff'

/** [color] mixed with [other] by [share] (0 none of the other). */
function mix(color: string, other: string, share: number) {
  const parse = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
  const a = parse(color)
  const b = parse(other)
  return `#${a.map((value, n) => Math.round(value + (b[n]! - value) * share).toString(16).padStart(2, '0')).join('')}`
}
const unlit = (color: string) => mix(color, '#101838', 0.68)

function canvas(width: number, height: number) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  return { element, context: element.getContext('2d')! }
}

function stroke(context: CanvasRenderingContext2D, a: Vec, b: Vec, size: number, color: string, ox = 0, oy = 0) {
  context.fillStyle = color
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2))
  const half = size / 2
  for (let n = 0; n <= steps; n++) {
    const x = a.x + ((b.x - a.x) * n) / steps + ox
    const y = a.y + ((b.y - a.y) * n) / steps + oy
    context.fillRect(Math.round(x - half), Math.round(y - half), size, size)
  }
}
function strokeChain(context: CanvasRenderingContext2D, points: readonly Vec[], size: number, color: string, ox = 0, oy = 0) {
  for (let n = 1; n < points.length; n++) stroke(context, points[n - 1]!, points[n]!, size, color, ox, oy)
}
/** A chrome rail: a shadow on the playfield, the steel, a bright top edge. */
function rail(context: CanvasRenderingContext2D, points: readonly Vec[], size = 3) {
  strokeChain(context, points, size + 1, 'rgba(0,0,0,0.55)', 1.5, 1.5)
  strokeChain(context, points, size + 1, '#1a1e2e')
  strokeChain(context, points, size, '#8d94b0')
  strokeChain(context, points, Math.max(1, size - 2), '#e9edf8', -0.5, -0.5)
}
function disc(context: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  context.fillStyle = color
  for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) {
    const half = Math.sqrt(Math.max(0, r * r - y * y))
    if (half <= 0 && y !== 0) continue
    const left = Math.round(cx - half)
    const right = Math.round(cx + half)
    context.fillRect(left, Math.round(cy) + y, Math.max(1, right - left), 1)
  }
}
function polygon(context: CanvasRenderingContext2D, points: readonly Vec[], color: string) {
  context.fillStyle = color
  const top = Math.floor(Math.min(...points.map(p => p.y)))
  const bottom = Math.ceil(Math.max(...points.map(p => p.y)))
  for (let y = top; y <= bottom; y++) {
    const cy = y + 0.5
    const xs: number[] = []
    points.forEach((p, n) => {
      const q = points[(n + 1) % points.length]!
      if ((p.y <= cy && q.y > cy) || (q.y <= cy && p.y > cy)) xs.push(p.x + ((cy - p.y) / (q.y - p.y)) * (q.x - p.x))
    })
    xs.sort((a, b) => a - b)
    for (let n = 0; n + 1 < xs.length; n += 2) context.fillRect(Math.round(xs[n]!), y, Math.max(0, Math.round(xs[n + 1]!) - Math.round(xs[n]!)), 1)
  }
}
const turned = (at: Vec, angle: number, dx: number, dy: number): Vec => ({ x: at.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: at.y + dx * Math.sin(angle) + dy * Math.cos(angle) })
function text(context: CanvasRenderingContext2D, value: string, x: number, y: number, color: string, scale = 1, shadow?: string) {
  if (shadow) text(context, value, x + scale, y + scale, shadow, scale)
  context.fillStyle = color
  eachDot(value, (dx, dy) => context.fillRect(Math.round(x + dx * scale), Math.round(y + dy * scale), scale, scale))
}
const centredText = (context: CanvasRenderingContext2D, value: string, cx: number, y: number, color: string, scale = 1, shadow?: string) =>
  text(context, value, Math.round(cx - (textWidth(value) * scale) / 2), y, color, scale, shadow)

// ---- The lights ----

type Lamp = { id: string; shape: 'round' | 'arrow' | 'box'; x: number; y: number; size: number; angle?: number; color: string; label?: string }

/** Every insert in the playfield, unlit in the painting and lit over it as the game says. */
const LAMPS: Lamp[] = [
  ...LANES.map((lane, n): Lamp => ({ id: `lane${n}`, shape: 'round', x: lane.x, y: lane.y - 4, size: 3, color: YELLOW })),
  { id: 'orbit0', shape: 'arrow', x: 48, y: 196, size: 5, angle: -0.75, color: CYAN },
  { id: 'orbit1', shape: 'arrow', x: 40, y: 186, size: 4.5, angle: -0.75, color: CYAN },
  { id: 'orbit2', shape: 'arrow', x: 33, y: 177, size: 4, angle: -0.75, color: CYAN },
  { id: 'ramp0', shape: 'arrow', x: 88, y: 230, size: 6, color: RED },
  { id: 'ramp1', shape: 'arrow', x: 88, y: 218, size: 5.5, color: RED },
  { id: 'ramp2', shape: 'arrow', x: 88, y: 207, size: 5, color: RED },
  { id: 'extra', shape: 'round', x: 88, y: 244, size: 3.5, color: GREEN },
  { id: 'scoop0', shape: 'arrow', x: 70, y: 162, size: 5, angle: -0.7, color: ORANGE },
  { id: 'scoop1', shape: 'arrow', x: 62, y: 152, size: 4.5, angle: -0.7, color: ORANGE },
  { id: 'lock0', shape: 'round', x: 66, y: 128, size: 2.5, color: ORANGE },
  { id: 'lock1', shape: 'round', x: 74, y: 134, size: 2.5, color: ORANGE },
  ...TARGETS.map((target, n): Lamp => ({ id: `target${n}`, shape: 'round', x: target.x - 9, y: target.y + TARGET_LENGTH / 2, size: 2.5, color: GREEN })),
  { id: 'drops', shape: 'arrow', x: 128, y: 172, size: 5, angle: 1.25, color: GREEN },
  ...[2, 3, 4, 5].map((n): Lamp => ({ id: `bonus${n}`, shape: 'box', x: 64 + (n - 2) * 16, y: 258, size: 6, color: ORANGE, label: `${n}×` })),
  { id: 'shoot', shape: 'box', x: 88, y: 276, size: 8, color: BLUE, label: 'SHOOT AGAIN' },
  { id: 'kick', shape: 'round', x: 13, y: 266, size: 3, color: YELLOW },
  { id: 'mystery', shape: 'box', x: 46, y: 146, size: 7, color: PURPLE, label: '?' },
  // The modes played towards Supernova, and Supernova itself.
  { id: 'modeM', shape: 'box', x: 110, y: 136, size: 6, color: ORANGE, label: 'M' },
  { id: 'modeH', shape: 'box', x: 122, y: 136, size: 6, color: CYAN, label: 'H' },
  { id: 'modeF', shape: 'box', x: 134, y: 136, size: 6, color: YELLOW, label: 'F' },
  { id: 'nova', shape: 'box', x: 122, y: 148, size: 7, color: PURPLE, label: 'NOVA' },
]

function drawLamp(context: CanvasRenderingContext2D, lamp: Lamp, lit: boolean) {
  const color = lit ? lamp.color : unlit(lamp.color)
  const boxWidth = lamp.label && lamp.label.length > 3 ? textWidth(lamp.label) + 6 : lamp.size * 2 + 4
  if (lit) {
    // A glow round the insert.
    context.globalAlpha = 0.28
    if (lamp.shape === 'box') {
      context.fillStyle = lamp.color
      context.fillRect(Math.round(lamp.x - boxWidth / 2) - 2, Math.round(lamp.y - lamp.size / 2) - 2, boxWidth + 4, lamp.size + 4)
    } else disc(context, lamp.x, lamp.y, lamp.size + 3, lamp.color)
    context.globalAlpha = 1
  }
  if (lamp.shape === 'round') {
    disc(context, lamp.x, lamp.y, lamp.size + 0.8, '#05070f')
    disc(context, lamp.x, lamp.y, lamp.size, color)
    if (lit) disc(context, lamp.x - lamp.size / 3, lamp.y - lamp.size / 3, lamp.size / 2.5, mix(lamp.color, WHITE, 0.7))
  } else if (lamp.shape === 'arrow') {
    const angle = lamp.angle ?? 0
    const s = lamp.size
    polygon(context, [turned(lamp, angle, 0, -s - 1.2), turned(lamp, angle, s + 1.2, s * 0.7 + 0.8), turned(lamp, angle, -s - 1.2, s * 0.7 + 0.8)], '#05070f')
    polygon(context, [turned(lamp, angle, 0, -s), turned(lamp, angle, s, s * 0.7), turned(lamp, angle, -s, s * 0.7)], color)
    if (lit) polygon(context, [turned(lamp, angle, 0, -s + 2), turned(lamp, angle, s * 0.4, 0), turned(lamp, angle, -s * 0.4, 0)], mix(lamp.color, WHITE, 0.6))
  } else {
    const left = Math.round(lamp.x - boxWidth / 2)
    const top = Math.round(lamp.y - lamp.size / 2)
    context.fillStyle = '#05070f'
    context.fillRect(left - 1, top - 1, boxWidth + 2, lamp.size + 2)
    context.fillStyle = color
    context.fillRect(left, top, boxWidth, lamp.size)
    if (lamp.label) centredText(context, lamp.label, lamp.x + 0.5, top + Math.round((lamp.size - 5) / 2), lit ? '#1a0d00' : mix(lamp.color, '#101838', 0.4))
  }
}

// ---- The playfield, drawn once ----

const inArch = (x: number, y: number) => y >= 96 || Math.hypot(x - 96, y - 96) <= 92

function drawPlayfield(): HTMLCanvasElement {
  const { element, context } = canvas(WIDTH, HEIGHT)
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  // The painted night sky: blue, lighter in the middle, dithered between bands.
  const bands = ['#0a1232', '#0e1844', '#132056', '#192a68', '#1f3478', '#263e86']
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const glow = 1 - Math.min(1, Math.hypot((x - 92) / 110, (y - 170) / 170))
      const at = glow * (bands.length - 1)
      const band = Math.floor(at)
      const pick = bayer[(y % 4) * 4 + (x % 4)]! / 16 < at - band ? band + 1 : band
      context.fillStyle = bands[Math.min(bands.length - 1, pick)]!
      context.fillRect(x, y, 1, 1)
    }
  }
  // Stars, a few of them crosses.
  for (let n = 0; n < 70; n++) {
    const x = ((n * 67 + 13) % 166) + 6
    const y = ((n * 131 + 29) % 290) + 8
    context.fillStyle = n % 4 ? '#7f8fd0' : '#e8ecff'
    context.fillRect(x, y, 1, 1)
    if (n % 9 === 0) {
      context.fillStyle = '#9fb0ff'
      context.fillRect(x - 1, y, 3, 1)
      context.fillRect(x, y - 1, 1, 3)
    }
  }
  // A ringed planet behind the middle of the table.
  const planet = { x: 118, y: 196, r: 17 }
  const ring = (front: boolean) => {
    for (let t = 0; t < Math.PI * 2; t += 0.01) {
      const sy = Math.sin(t)
      if (front !== sy > 0) continue
      for (const k of [27, 25, 23]) {
        context.fillStyle = k === 25 ? '#ffd7a0' : '#c98a5a'
        context.fillRect(Math.round(planet.x + Math.cos(t) * k), Math.round(planet.y + sy * k * 0.3 - Math.cos(t) * 4), 1, 1)
      }
    }
  }
  ring(false)
  for (let y = -planet.r; y <= planet.r; y++) {
    for (let x = -planet.r; x <= planet.r; x++) {
      if (x * x + y * y > planet.r * planet.r) continue
      const light = (-x - y) / planet.r / 1.4 + bayer[((y + 40) % 4) * 4 + ((x + 40) % 4)]! / 40
      const stripe = Math.floor((y + planet.r) / 5) % 2
      context.fillStyle = light > 0.55 ? '#ffb27a' : light > 0.1 ? (stripe ? '#e3734f' : '#d4623f') : light > -0.4 ? '#9a3a35' : '#5a1f2e'
      context.fillRect(planet.x + x, planet.y + y, 1, 1)
    }
  }
  ring(true)
  // The orbit channel and the shooter lane, darker; the inlanes and outlanes a little.
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const radius = Math.hypot(x + 0.5 - 96, y + 0.5 - 96)
      const channel = (y < 96 && radius > 77 && radius < 91 && x < 100) || (x > 4 && x < 20 && y >= 96 && y < 182)
      const lane = x > LANE_X && x < 188 && y > 70
      const sides = (x > 4 && x < 22 && y > 222 && y < 290) || (x > 154 && x < LANE_X && y > 222 && y < 290)
      if (channel || lane || sides) {
        context.fillStyle = sides ? 'rgba(3,5,20,0.35)' : 'rgba(3,5,20,0.5)'
        context.fillRect(x, y, 1, 1)
      }
    }
  }
  for (let y = 120; y < HEIGHT - 20; y += 14) {
    context.fillStyle = '#1d2a5c'
    context.fillRect(178, y, 5, 2)
  }
  // The title under the top of the arch, and printed words by the inserts.
  text(context, 'PIXEL', 44, 46, YELLOW, 2, '#05070f')
  text(context, 'PINBALL', 36, 60, RED, 2, '#05070f')
  centredText(context, 'JACKPOT', 88, 236, '#ffb0b8', 1, '#05070f')
  centredText(context, 'LOCK', 70, 116, '#ffd0a0', 1, '#05070f')
  centredText(context, 'BONUS', 88, 248, '#ffd0a0', 1, '#05070f')
  text(context, 'KICK', 6, 274, '#fff0a0', 1, '#05070f')
  centredText(context, 'SKILL', 133, 36, '#fff0a0', 1, '#05070f')
  for (const lamp of LAMPS) drawLamp(context, lamp, false)
  // The scoop: a hole with a metal rim.
  disc(context, SCOOP.x, SCOOP.y, 6.5, '#05070f')
  disc(context, SCOOP.x, SCOOP.y, 6, '#9aa2c0')
  disc(context, SCOOP.x, SCOOP.y, 5, '#020309')
  context.fillStyle = '#20263e'
  context.fillRect(SCOOP.x - 3, SCOOP.y + 1, 6, 2)
  // Outside the playfield: the cabinet's wood.
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const outside = x < 4 || x > 188 || !inArch(x + 0.5, y + 0.5) || (y > 276 && x < 4 + ((y - 276) * 38) / 42) || (y > 276 && x > LANE_X - ((y - 276) * 38) / 42 && x < LANE_X)
      if (outside) {
        context.fillStyle = Math.floor(x * 0.7 + y * 0.2) % 5 === 0 ? '#4a2a14' : '#3a200f'
        context.fillRect(x, y, 1, 1)
      }
    }
  }
  // Plastics over the slingshots: coloured, outlined, a star printed on each.
  const plastic = (points: Vec[], star: Vec) => {
    polygon(context, points.map(p => ({ x: p.x + 2, y: p.y + 2 })), 'rgba(0,0,0,0.5)')
    polygon(context, points, '#05070f')
    polygon(context, points.map(p => ({ x: p.x + (star.x - p.x) * 0.12, y: p.y + (star.y - p.y) * 0.12 })), '#e0316f')
    polygon(context, points.map(p => ({ x: p.x + (star.x - p.x) * 0.4, y: p.y + (star.y - p.y) * 0.4 })), '#ff6b9e')
    disc(context, star.x, star.y, 1.5, WHITE)
  }
  plastic([{ x: 33, y: 200 }, { x: 33, y: 250 }, { x: 56, y: 264 }], { x: 40, y: 238 })
  plastic([{ x: 143, y: 200 }, { x: 143, y: 250 }, { x: 120, y: 264 }], { x: 136, y: 238 })
  // The rails and guides.
  rail(context, OUTER_ARC, 3)
  rail(context, INNER_ARC, 3)
  rail(context, LEFT_WALL, 3)
  rail(context, RIGHT_WALL, 3)
  rail(context, [{ x: 188, y: 96 }, { x: 188, y: HEIGHT + 4 }], 3)
  rail(context, [{ x: LANE_X, y: FLAP.a.y }, { x: LANE_X, y: HEIGHT + 4 }], 3)
  rail(context, LEFT_GUIDE, 2)
  rail(context, RIGHT_GUIDE, 2)
  for (const x of LANE_POSTS) {
    rail(context, [{ x, y: POST_SPAN[0] }, { x, y: POST_SPAN[1] }], 3)
    disc(context, x, POST_SPAN[0], 2.5, WHITE)
    disc(context, x, POST_SPAN[0], 1.2, '#c03040')
  }
  // Rubber posts: a white ring round a red post.
  for (const post of POSTS) {
    disc(context, post.x + 1, post.y + 1, 3.5, 'rgba(0,0,0,0.5)')
    disc(context, post.x, post.y, 3.5, WHITE)
    disc(context, post.x, post.y, 1.5, '#c03040')
  }
  // The apron: steel panels either side of the drain.
  const apron = (points: Vec[]) => {
    polygon(context, points, '#2d3654')
    strokeChain(context, points.slice(0, 2), 1, '#8d94b0')
  }
  apron([{ x: 0, y: 304 }, { x: 64, y: 304 }, { x: 64, y: HEIGHT }, { x: 0, y: HEIGHT }])
  apron([{ x: 112, y: 304 }, { x: LANE_X - 1, y: 304 }, { x: LANE_X - 1, y: HEIGHT }, { x: 112, y: HEIGHT }])
  text(context, 'PIXEL', 22, 310, '#c9cfe6')
  text(context, 'PINBALL', 128, 310, '#c9cfe6')
  return element
}

/** The ramp: clear plastic up and round, then a wire down to the inlane; drawn once, laid over the ball. */
const WIRE_FROM = 6
function drawRamp(): HTMLCanvasElement {
  const { element, context } = canvas(WIDTH, HEIGHT)
  const sides = (from: number, to: number, offset: number) => {
    const points: Vec[] = []
    for (let n = from; n <= to; n++) {
      const previous = RAMP[Math.max(0, n - 1)]!
      const next = RAMP[Math.min(RAMP.length - 1, n + 1)]!
      const length = Math.hypot(next.x - previous.x, next.y - previous.y)
      points.push({ x: RAMP[n]!.x - ((next.y - previous.y) / length) * offset, y: RAMP[n]!.y + ((next.x - previous.x) / length) * offset })
    }
    return points
  }
  const left = sides(0, WIRE_FROM, -7)
  const right = sides(0, WIRE_FROM, 7)
  // Its shadow, its clear floor, its walls.
  polygon(context, [...left, ...[...right].reverse()].map(p => ({ x: p.x + 3, y: p.y + 4 })), 'rgba(0,0,0,0.35)')
  polygon(context, [...left, ...[...right].reverse()], 'rgba(120, 200, 255, 0.28)')
  strokeChain(context, left, 2, 'rgba(210, 240, 255, 0.9)')
  strokeChain(context, right, 2, 'rgba(210, 240, 255, 0.9)')
  strokeChain(context, sides(0, WIRE_FROM, -4.5), 1, 'rgba(255,255,255,0.25)')
  // A metal lip at the mouth.
  stroke(context, left[0]!, right[0]!, 2, '#c9cfe6')
  // The wire return.
  for (const offset of [-3.5, 3.5]) {
    const wire = sides(WIRE_FROM, RAMP.length - 1, offset)
    strokeChain(context, wire.map(p => ({ x: p.x + 2, y: p.y + 3 })), 1, 'rgba(0,0,0,0.5)')
    strokeChain(context, wire, 1, '#dfe4f2')
  }
  for (let n = WIRE_FROM; n < RAMP.length; n++) stroke(context, sides(n, n, -4.5)[0]!, sides(n, n, 4.5)[0]!, 1, '#8d94b0')
  return element
}

export function createRenderer(words: Words) {
  const playfield = drawPlayfield()
  const ramp = drawRamp()
  let sparks: Spark[] = []
  let popups: Popup[] = []
  let messages: Message[] = []
  let flash = 0
  let shake = 0
  let clock = 0
  let camera = HEIGHT

  function burst(x: number, y: number, count: number, color: string, speed = 55) {
    for (let n = 0; n < count; n++) {
      const angle = (n / count) * Math.PI * 2 + Math.random()
      const pace = speed * (0.5 + Math.random())
      sparks.push({ x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace, life: 0.25 + Math.random() * 0.3, color })
    }
  }

  function show(kind: string, value?: number, hold = 2) {
    const line = words(kind, value)
    if (!line) return
    const [big = '', small = ''] = line.split('|')
    messages = messages.filter(message => message.until > clock)
    messages.push({ big, small, until: clock + hold + messages.length * 0.2, blink: true })
  }

  /** What happened in the last step: sparks, scores rising, words on the display. */
  function events(list: readonly Event[]) {
    for (const event of list) {
      switch (event.kind) {
        case 'bumper': burst(event.x, event.y, 8, YELLOW); shake = Math.max(shake, 0.05); break
        case 'sling': burst(event.x, event.y, 5, '#ff6b9e', 40); break
        case 'target': case 'bank': burst(event.x - 2, event.y + 5, 7, GREEN); break
        case 'lane': burst(event.x, event.y, 6, YELLOW, 35); break
        case 'kick': case 'kickout': burst(event.x, event.y, 6, WHITE, 45); break
        case 'drain': burst(event.x, HEIGHT - 4, 12, RED, 60); break
        case 'jackpot': case 'super': burst(event.x, event.y, 30, YELLOW, 100); flash = 0.5; shake = 0.25; break
        case 'skill': case 'lock': burst(event.x, event.y, 16, ORANGE, 70); flash = 0.25; break
        case 'mystery': burst(event.x, event.y, 20, PURPLE, 80); flash = 0.2; break
        case 'bonus': messages = [{ big: grouped(event.value ?? 0), small: words('bonus', event.points) ?? '', until: clock + 2.3 }]; continue
        case 'spinner': case 'rampIn': case 'rampBack': case 'search': break
        default: if (!event.points) show(event.kind, event.value)
      }
      if (event.points && event.points >= 300) popups.push({ x: event.x, y: event.y - 6, text: grouped(event.points), life: 0.9, color: event.points >= 20000 ? YELLOW : WHITE })
    }
  }

  const blinking = (period: number, share = 0.5, phase = 0) => ((((clock + phase) % period) + period) % period) / period < share

  /** Whether an insert is lit now. */
  function lit(id: string, game: Pinball): boolean {
    const comboOpen = game.lastShot > 0 && game.time - game.lastShot < 3
    const chase = (n: number) => blinking(0.6, 0.34, -n * 0.2)
    const waiting = game.balls.length === 1 && game.balls[0]!.inLane && game.balls[0]!.vy === 0
    if (id.startsWith('lane')) {
      const n = Number(id.slice(4))
      const skill = (game.time < game.skillUntil || (waiting && game.saveArmed)) && n === game.skillLane
      return game.lanes[n]! || (skill && blinking(0.3))
    }
    const nova = supernova(game)
    if (id.startsWith('orbit')) {
      if (game.hurryValue || nova) return blinking(0.3, 0.34, -Number(id.slice(5)) * 0.1)
      return (comboOpen || game.multiball) && chase(Number(id.slice(5)))
    }
    if (id.startsWith('ramp')) return (game.multiball || game.extraLit || comboOpen) && chase(Number(id.slice(4)))
    if (id === 'extra') return game.extraLit && blinking(0.4, 0.6)
    if (id.startsWith('scoop')) return (game.lockLit || game.superLit || game.mysteryLit || game.novaLit || nova || comboOpen) && chase(Number(id.slice(5)))
    if (id === 'mystery') return game.mysteryLit && blinking(0.5, 0.6)
    if (id === 'modeM') return game.played.multiball || (game.multiball && !nova && blinking(0.4))
    if (id === 'modeH') return game.played.hurry || (!!game.hurryValue && blinking(0.4))
    if (id === 'modeF') return game.played.frenzy || (frenzy(game) && blinking(0.4))
    if (id === 'nova') return nova ? blinking(0.2) : game.novaLit && blinking(0.6, 0.5)
    if (id.startsWith('lock')) return game.locked > Number(id.slice(4)) || (game.lockLit && game.locked === Number(id.slice(4)) && blinking(0.4))
    if (id.startsWith('target')) return !game.targets[Number(id.slice(6))]
    if (id === 'drops') return !game.lockLit && !game.multiball && blinking(1.2, 0.5)
    if (id.startsWith('bonus')) return game.bonusX >= Number(id.slice(5))
    if (id === 'shoot') return game.extraBalls > 0 || (game.time < game.saveUntil && blinking(0.5))
    if (id === 'kick') return game.kickback
    return false
  }

  function drawFlipper(context: CanvasRenderingContext2D, flipper: Flipper) {
    const a = flipper.pivot
    const b = tipOf(flipper)
    const abx = b.x - a.x
    const aby = b.y - a.y
    const length2 = abx * abx + aby * aby
    const shape = (ox: number, oy: number, color: (d: number, r: number, below: boolean) => string) => {
      for (let y = Math.floor(Math.min(a.y, b.y) - 7); y <= Math.ceil(Math.max(a.y, b.y) + 7); y++) {
        for (let x = Math.floor(Math.min(a.x, b.x) - 7); x <= Math.ceil(Math.max(a.x, b.x) + 7); x++) {
          const px = x + 0.5 - ox
          const py = y + 0.5 - oy
          const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / length2))
          const cx = a.x + abx * t
          const cy = a.y + aby * t
          const d = Math.hypot(px - cx, py - cy)
          const r = FLIPPER_R.pivot + (FLIPPER_R.tip - FLIPPER_R.pivot) * t + 0.3
          if (d > r) continue
          context.fillStyle = color(d, r, (px - cx) * -aby + (py - cy) * abx > 0)
          context.fillRect(x, y, 1, 1)
        }
      }
    }
    shape(2, 2.5, () => 'rgba(0,0,0,0.4)')
    shape(0, 0, (d, r, below) => (d > r - 1.2 ? (below ? '#b01e30' : RED) : below ? '#d9d2c4' : '#fffaf0'))
    disc(context, a.x, a.y, 1.5, '#8d94b0')
    disc(context, a.x - 0.5, a.y - 0.5, 0.6, WHITE)
  }

  const BALL = ['..1221..', '.134421.', '13444421', '23444432', '23344332', '12333321', '.122221.', '..1111..']
  const BALL_COLORS: Record<string, string> = { 1: '#3e4460', 2: '#7a83a8', 3: '#bfc6e0', 4: '#f4f6ff' }
  function drawBall(context: CanvasRenderingContext2D, x: number, y: number, raised: boolean) {
    const drop = raised ? 5 : 2
    disc(context, x + drop, y + drop, BALL_R, 'rgba(0,0,0,0.45)')
    const left = Math.round(x - BALL_R)
    const top = Math.round(y - BALL_R)
    BALL.forEach((row, dy) => [...row].forEach((char, dx) => {
      const color = BALL_COLORS[char]
      if (!color) return
      context.fillStyle = color
      context.fillRect(left + dx, top + dy, 1, 1)
    }))
    context.fillStyle = WHITE
    context.fillRect(left + 2, top + 2, 2, 1)
  }

  function drawDisplay(context: CanvasRenderingContext2D, game: Pinball) {
    context.fillStyle = '#0d0600'
    context.fillRect(0, 0, WIDTH, DMD_H)
    const columns = WIDTH / 2
    context.fillStyle = '#2a1400'
    for (let y = 0; y < 17; y++) for (let x = 0; x < columns; x++) context.fillRect(x * 2, 1 + y * 2, 1, 1)
    const dots = (value: string, x: number, y: number, scale: number, color = ORANGE) => {
      context.fillStyle = color
      eachDot(value, (dx, dy) => {
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) context.fillRect((x + dx * scale + sx) * 2, 1 + (y + dy * scale + sy) * 2, 1, 1)
      })
    }
    const centred = (value: string, scale: number) => Math.max(0, Math.floor((columns - textWidth(value) * scale) / 2))
    const fits = (value: string) => textWidth(value) * 2 <= columns - 2
    messages = messages.filter(message => message.until > clock)
    const message = messages[0]
    if (game.over) {
      const over = words('gameOver') ?? 'GAME OVER'
      dots(over, centred(over, 2), 1, 2)
      dots(grouped(game.score), centred(grouped(game.score), 1), 12, 1, YELLOW)
    } else if (message) {
      const show = !message.blink || message.until - clock < 1.4 || blinking(0.16, 0.6)
      const scale = fits(message.big) ? 2 : 1
      if (show) dots(message.big, centred(message.big, scale), scale === 2 ? 1 : 4, scale)
      if (message.small) dots(message.small, centred(message.small, 1), 12, 1, YELLOW)
    } else {
      const score = grouped(game.score)
      const scale = fits(score) ? 2 : 1
      dots(score, centred(score, scale), scale === 2 ? 1 : 4, scale)
      const waiting = game.balls.length === 1 && game.balls[0]!.inLane && game.balls[0]!.vy === 0
      const left = (until: number) => Math.ceil(until - game.time)
      const mode = supernova(game) ? words('novaStatus', left(game.novaUntil))
        : game.hurryValue ? words('hurryStatus', Math.round(game.hurryValue / 1000) * 1000)
        : frenzy(game) ? words('frenzyStatus', left(game.frenzyUntil))
        : game.time < game.doubleUntil ? words('doubleStatus', left(game.doubleUntil)) : undefined
      const status = waiting && blinking(1.6, 0.5) ? (words('plunge') ?? '')
        : mode ?? `${words('ball', game.ball) ?? ''}${game.bonusX > 1 ? `  ${game.bonusX}×` : ''}${game.multiball ? `  ${words('mb') ?? ''}` : ''}`
      dots(status, centred(status, 1), 12, 1, YELLOW)
    }
    context.fillStyle = '#5a4020'
    context.fillRect(0, DMD_H - 1, WIDTH, 1)
  }

  /** Where the window onto the table should be: on the lowest ball in play, at the plunger while one waits there. */
  function follow(game: Pinball, view: number, dt: number) {
    if (view >= HEIGHT) {
      camera = 0
      return
    }
    const free = game.balls.filter(ball => ball.heldUntil === undefined)
    const lowest = free.length ? Math.max(...free.map(ball => ball.y)) : HEIGHT
    const target = Math.max(0, Math.min(HEIGHT - view, lowest - view * 0.55))
    camera = Math.max(0, Math.min(HEIGHT - view, camera + (target - camera) * Math.min(1, dt * 6)))
  }

  function paint(context: CanvasRenderingContext2D, game: Pinball, dt: number, view: number) {
    clock += dt
    for (const spark of sparks) {
      spark.x += spark.vx * dt
      spark.y += spark.vy * dt
      spark.vy += 100 * dt
      spark.life -= dt
    }
    sparks = sparks.filter(spark => spark.life > 0)
    for (const popup of popups) {
      popup.y -= 16 * dt
      popup.life -= dt
    }
    popups = popups.filter(popup => popup.life > 0)
    flash = Math.max(0, flash - dt)
    shake = Math.max(0, shake - dt)
    follow(game, view, dt)

    context.fillStyle = '#000'
    context.fillRect(0, 0, WIDTH, DMD_H + view)
    context.save()
    context.beginPath()
    context.rect(0, DMD_H, WIDTH, view)
    context.clip()
    const jolt = shake > 0 ? Math.round(Math.sin(clock * 90) * (shake > 0.1 ? 2 : 1)) : 0
    context.translate(jolt, DMD_H - Math.round(camera))
    context.drawImage(playfield, 0, 0)
    for (const lamp of LAMPS) if (lit(lamp.id, game)) drawLamp(context, lamp, true)

    // Drop targets: yellow faces standing, a slot when down.
    TARGETS.forEach((target, index) => {
      if (game.targets[index]) {
        context.fillStyle = 'rgba(0,0,0,0.5)'
        context.fillRect(target.x, target.y + 2, 5, TARGET_LENGTH)
        context.fillStyle = '#05070f'
        context.fillRect(target.x - 2, target.y - 1, 5, TARGET_LENGTH + 2)
        context.fillStyle = '#c99a10'
        context.fillRect(target.x - 1, target.y, 3, TARGET_LENGTH)
        context.fillStyle = YELLOW
        context.fillRect(target.x - 1, target.y, 2, TARGET_LENGTH)
        context.fillStyle = '#fff4c0'
        context.fillRect(target.x - 1, target.y, 1, TARGET_LENGTH)
      } else {
        context.fillStyle = '#020309'
        context.fillRect(target.x - 1, target.y, 3, TARGET_LENGTH)
      }
    })
    // The spinner: a plate across the orbit, turning as fast as it was struck.
    const blade = Math.abs(Math.cos(clock * (5 + game.spinner * 40)))
    context.fillStyle = '#8d94b0'
    context.fillRect(5, SPINNER_Y - 1, 15, 1)
    context.fillStyle = '#e9edf8'
    context.fillRect(6, Math.round(SPINNER_Y - blade * 2), 13, Math.max(1, Math.round(blade * 4)))
    // The gate at the top of the orbit and the flap at the top of the shooter lane.
    stroke(context, GATE.a, GATE.b, 2, '#c9cfe6')
    stroke(context, FLAP.a, FLAP.b, 2, '#c9cfe6')

    // Pop bumpers: a steel ring, a white body, a coloured cap with a star; ablaze when struck.
    const caps = [RED, BLUE, YELLOW]
    game.bumpers.forEach((bumper, index) => {
      const hot = bumper.lit > 0 || (frenzy(game) && blinking(0.36, 0.4, index * 0.12))
      const cap = caps[index]!
      if (hot) {
        context.globalAlpha = 0.35
        disc(context, bumper.x, bumper.y, bumper.r + 5, cap)
        context.globalAlpha = 1
      }
      disc(context, bumper.x + 2, bumper.y + 3, bumper.r, 'rgba(0,0,0,0.5)')
      disc(context, bumper.x, bumper.y, bumper.r + 0.5, '#05070f')
      disc(context, bumper.x, bumper.y, bumper.r, hot ? WHITE : '#b8bfd6')
      disc(context, bumper.x, bumper.y + 1, bumper.r - 1.5, hot ? '#fff7e0' : '#e8e6de')
      disc(context, bumper.x, bumper.y - 1, bumper.r - 3.5, '#05070f')
      disc(context, bumper.x, bumper.y - 1, bumper.r - 4, hot ? mix(cap, WHITE, 0.45) : cap)
      disc(context, bumper.x - 2, bumper.y - 3, 1.5, mix(cap, WHITE, 0.7))
      context.fillStyle = WHITE
      context.fillRect(Math.round(bumper.x) - 1, Math.round(bumper.y) - 1, 3, 1)
      context.fillRect(Math.round(bumper.x), Math.round(bumper.y) - 2, 1, 3)
    })
    // The slingshots: white rubber round each, the kicking side bulging for a moment.
    const sling = (points: readonly Vec[], kick: number, toward: number) => {
      const bulge = kick > 0 ? toward * 1.5 : 0
      strokeChain(context, points, 2, '#e8e8e8')
      stroke(context, points[0]!, points[2]!, 3, kick > 0 ? YELLOW : WHITE, bulge, -Math.abs(bulge) * 0.4)
      for (const corner of points) disc(context, corner.x, corner.y, 2, '#c03040')
    }
    sling(LEFT_SLING, game.slingKick.left, 1)
    sling(RIGHT_SLING, game.slingKick.right, -1)

    // The plunger, pulled back as far as it is charged, and its strength beside it.
    const pull = Math.round(game.charge * 8)
    context.fillStyle = '#8d94b0'
    context.fillRect(PLUNGER.x - 1, PLUNGER.y + 5 + pull, 2, HEIGHT)
    context.fillStyle = '#05070f'
    context.fillRect(PLUNGER.x - 5, PLUNGER.y + 4 + pull, 10, 4)
    context.fillStyle = RED
    context.fillRect(PLUNGER.x - 4, PLUNGER.y + 5 + pull, 8, 2)
    if (game.charging) {
      for (let n = 0; n < 10; n++) {
        context.fillStyle = n < game.charge * 10 ? (n > 7 ? RED : n > 4 ? YELLOW : GREEN) : '#1d2a5c'
        context.fillRect(LANE_X + 2, PLUNGER.y - 4 - n * 4, 2, 3)
      }
    }

    for (const ball of game.balls) {
      if (ball.ramp || ball.heldUntil !== undefined) continue
      ball.trail.slice(1).forEach((point, index) => disc(context, point.x, point.y, 2, `rgba(200,215,255,${0.22 - index * 0.06})`))
      drawBall(context, ball.x, ball.y, false)
    }
    for (const flipper of game.flippers) drawFlipper(context, flipper)

    context.drawImage(ramp, 0, 0)
    for (const ball of game.balls) if (ball.ramp) drawBall(context, ball.x, ball.y, true)

    for (const spark of sparks) {
      context.fillStyle = spark.color
      context.fillRect(Math.round(spark.x), Math.round(spark.y), 1, 1)
    }
    for (const popup of popups) centredText(context, popup.text, popup.x, popup.y, popup.life < 0.25 && Math.floor(popup.life * 30) % 2 ? '#888' : popup.color, 1, '#05070f')
    if (flash > 0) {
      context.fillStyle = `rgba(255, 240, 200, ${flash * 0.6})`
      context.fillRect(0, 0, WIDTH, HEIGHT)
    }
    if (game.over) {
      context.fillStyle = 'rgba(0,0,0,0.55)'
      context.fillRect(0, 0, WIDTH, HEIGHT)
    }
    context.restore()
    drawDisplay(context, game)
    // Where the window is on the table, when it does not show it all.
    if (view < HEIGHT) {
      context.fillStyle = 'rgba(255,255,255,0.25)'
      context.fillRect(WIDTH - 2, DMD_H + Math.round((camera / HEIGHT) * view), 1, Math.round((view / HEIGHT) * view))
    }
  }

  return { paint, events }
}
