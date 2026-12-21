import { eachDot, grouped, textWidth } from './font'
import {
  BALL_R, FLAP, FLIPPER_R, HEIGHT, INNER_ARC, KICKBACK_X, LANE_POSTS, LANE_X, POST_SPAN, LANES, LEFT_SLING, LEFT_WALL, OUTER_ARC, OUTLANE_POST,
  PLUNGER, RAMP, RIGHT_GUIDE, RIGHT_SLING, SCOOP, SPINNER_Y, TARGET_LENGTH, TARGETS, tipOf, WIDTH, type Event, type Flipper, type Pinball, type Vec,
} from './logic'

/**
 * How Pixel Pinball looks: a synthwave playfield drawn once (a sun, a grid, chrome rails), and over
 * it every frame the lights, bumpers, targets, balls, flippers, the see-through ramp, sparks and
 * scores, and above the table a dot-matrix display in orange.
 */
export const DMD_H = 34
export const SCREEN_H = HEIGHT + DMD_H

type Words = (kind: string, value?: number) => string | undefined
type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string }
type Popup = { x: number; y: number; text: string; life: number; color: string }
type Message = { big: string; small: string; until: number; blink?: boolean }

const PINK = '#ff4fa3'
const CYAN = '#5ff3ff'
const YELLOW = '#ffd23f'
const GREEN = '#4cd964'
const ORANGE = '#ff8a1f'
const RED = '#ff3b5c'

function canvas(width: number, height: number) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  return { element, context: element.getContext('2d')! }
}

/** Plots a line of [size]-pixel squares from [a] to [b]. */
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
const strokeChain = (context: CanvasRenderingContext2D, points: readonly Vec[], size: number, color: string, ox = 0, oy = 0) => {
  for (let n = 1; n < points.length; n++) stroke(context, points[n - 1]!, points[n]!, size, color, ox, oy)
}
/** A chrome rail along [points]: a dark edge, the steel, a light top. */
function rail(context: CanvasRenderingContext2D, points: readonly Vec[]) {
  strokeChain(context, points, 4, '#0b0a1a')
  strokeChain(context, points, 3, '#6b7194')
  strokeChain(context, points, 2, '#b8c0e0')
  strokeChain(context, points, 1, '#f4f6ff', -0.5, -0.5)
}
function disc(context: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  context.fillStyle = color
  for (let y = -Math.floor(r); y <= Math.floor(r); y++) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)))
    context.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2 + 1, 1)
  }
}
function triangle(context: CanvasRenderingContext2D, points: readonly Vec[], color: string) {
  context.fillStyle = color
  const [a, b, c] = points as [Vec, Vec, Vec]
  const top = Math.floor(Math.min(a.y, b.y, c.y))
  const bottom = Math.ceil(Math.max(a.y, b.y, c.y))
  const left = Math.floor(Math.min(a.x, b.x, c.x))
  const right = Math.ceil(Math.max(a.x, b.x, c.x))
  const side = (p: Vec, q: Vec, x: number, y: number) => (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x)
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const s1 = side(a, b, x + 0.5, y + 0.5)
      const s2 = side(b, c, x + 0.5, y + 0.5)
      const s3 = side(c, a, x + 0.5, y + 0.5)
      if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) context.fillRect(x, y, 1, 1)
    }
  }
}
/** An arrow insert pointing [angle] (0 is up): a lamp in the playfield. */
function arrow(context: CanvasRenderingContext2D, at: Vec, angle: number, size: number, color: string) {
  const turn = (dx: number, dy: number) => ({ x: at.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: at.y + dx * Math.sin(angle) + dy * Math.cos(angle) })
  triangle(context, [turn(0, -size), turn(size * 0.8, size * 0.6), turn(-size * 0.8, size * 0.6)], color)
}
function text(context: CanvasRenderingContext2D, value: string, x: number, y: number, color: string, scale = 1) {
  context.fillStyle = color
  eachDot(value, (dx, dy) => context.fillRect(Math.round(x + dx * scale), Math.round(y + dy * scale), scale, scale))
}

/** The playfield that never changes, drawn once. */
function drawPlayfield(): HTMLCanvasElement {
  const { element, context } = canvas(WIDTH, HEIGHT)
  // A dusk sky, dithered between bands.
  const bands = ['#2a0f4a', '#26104d', '#1e1250', '#171552', '#11164b', '#0c1642', '#0a1338', '#08102c', '#070c22']
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  for (let y = 0; y < HEIGHT; y++) {
    const at = (y / HEIGHT) * (bands.length - 1)
    const band = Math.floor(at)
    const mix = at - band
    for (let x = 0; x < WIDTH; x++) {
      context.fillStyle = bayer[(y % 4) * 4 + (x % 4)]! / 16 < mix ? bands[band + 1]! : bands[band]!
      context.fillRect(x, y, 1, 1)
    }
  }
  // Stars.
  for (let n = 0; n < 40; n++) {
    const x = (n * 53) % 137 + 8
    const y = (n * 97) % 120 + 4
    context.fillStyle = n % 3 ? '#6b5fa8' : '#c9c3ff'
    context.fillRect(x, y, 1, 1)
  }
  // The sun behind the middle of the table, striped as it sets.
  const sun = { x: 75, y: 152, r: 24 }
  for (let y = -sun.r; y <= 0; y++) {
    const stripe = y > -14 && (y + 30) % 5 < (y > -6 ? 3 : 2)
    if (stripe) continue
    const half = Math.floor(Math.sqrt(sun.r * sun.r - y * y))
    const share = (y + sun.r) / sun.r
    context.fillStyle = share < 0.35 ? '#ffe27a' : share < 0.6 ? '#ffb347' : share < 0.8 ? '#ff7a5c' : '#ff4f8b'
    context.fillRect(sun.x - half, sun.y + y, half * 2 + 1, 1)
  }
  // The grid running to the horizon.
  context.fillStyle = '#ff4fa3'
  context.fillRect(8, sun.y, LANE_X - 10, 1)
  context.fillStyle = '#7a2a8a'
  for (let k = 1; k < 12; k++) {
    const y = sun.y + Math.round(Math.pow(k, 1.7) * 1.2)
    if (y < HEIGHT) context.fillRect(8, y, LANE_X - 10, 1)
  }
  for (let k = -9; k <= 9; k++) stroke(context, { x: sun.x + k * 3, y: sun.y }, { x: sun.x + k * 26, y: HEIGHT }, 1, '#5a1e6e')
  // The title in the top left.
  text(context, 'PIXEL', 45, 31, '#14082a', 2)
  text(context, 'PIXEL', 44, 30, CYAN, 2)
  text(context, 'PINBALL', 33, 44, '#14082a', 2)
  text(context, 'PINBALL', 32, 43, PINK, 2)
  // The orbit channel and the shooter lane, darker.
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const dx = x + 0.5 - 81.5
      const dy = y + 0.5 - 76
      const radius = Math.hypot(dx, dy)
      const inChannel = (dy < 0 && radius > 64.5 && radius < 74.5) || (x > 7 && x < 17 && y >= 76 && y < 150)
      const inLane = x > LANE_X + 1 && x < 156 && y > 70
      if (inChannel || inLane) {
        context.fillStyle = 'rgba(5, 3, 20, 0.55)'
        context.fillRect(x, y, 1, 1)
      }
    }
  }
  // Outside the table: the cabinet's wood.
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const dx = x + 0.5 - 81.5
      const dy = y + 0.5 - 76
      const outside = x < 5 || x > 158 || (dy < 0 && Math.hypot(dx, dy) > 76.5) || (y > 172 && x < 6 + ((y - 172) * 38) / 48 - 1 && y < 222)
      if (outside) {
        context.fillStyle = (x + y) % 7 === 0 ? '#3a1d10' : '#2a140a'
        context.fillRect(x, y, 1, 1)
      }
    }
  }
  // Plastics under the slingshots.
  triangle(context, LEFT_SLING, '#7a1450')
  triangle(context, RIGHT_SLING, '#7a1450')
  triangle(context, [{ x: 32, y: 168 }, { x: 32, y: 186 }, { x: 39, y: 192 }], '#c2257a')
  triangle(context, [{ x: 117, y: 168 }, { x: 117, y: 186 }, { x: 110, y: 192 }], '#c2257a')
  // The rails.
  rail(context, OUTER_ARC)
  rail(context, INNER_ARC)
  rail(context, LEFT_WALL)
  rail(context, [{ x: 157, y: 76 }, { x: 157, y: HEIGHT + 4 }])
  rail(context, [{ x: LANE_X, y: 100 }, { x: LANE_X, y: HEIGHT + 4 }])
  rail(context, RIGHT_GUIDE)
  rail(context, [LEFT_SLING[0], LEFT_SLING[1], LEFT_SLING[2]])
  rail(context, [RIGHT_SLING[0], RIGHT_SLING[1], RIGHT_SLING[2]])
  for (const x of LANE_POSTS) rail(context, [{ x, y: POST_SPAN[0] }, { x, y: POST_SPAN[1] }])
  disc(context, OUTLANE_POST.x, OUTLANE_POST.y, 2.5, '#b8c0e0')
  disc(context, OUTLANE_POST.x - 0.5, OUTLANE_POST.y - 0.5, 1, '#ffffff')
  stroke(context, FLAP.a, FLAP.b, 2, '#8a8fb8')
  // The scoop: a hole with a metal rim.
  disc(context, SCOOP.x, SCOOP.y, 5, '#b8c0e0')
  disc(context, SCOOP.x, SCOOP.y, 4, '#05030f')
  context.fillStyle = '#2a2650'
  context.fillRect(SCOOP.x - 2, SCOOP.y + 1, 5, 2)
  // Lane markings in the shooter lane.
  for (let y = 120; y < 240; y += 12) {
    context.fillStyle = '#2b2860'
    context.fillRect(149, y, 3, 1)
  }
  // The apron at the bottom.
  for (let y = HEIGHT - 6; y < HEIGHT; y++) {
    context.fillStyle = y === HEIGHT - 6 ? '#6b7194' : '#1d1b3a'
    context.fillRect(6, y, 54, 1)
    context.fillRect(90, y, LANE_X - 90, 1)
  }
  return element
}

/** The ramp's plastic, drawn once, shown see-through over the table. */
function drawRamp(): HTMLCanvasElement {
  const { element, context } = canvas(WIDTH, HEIGHT)
  const half = 4.5
  for (let n = 1; n < RAMP.length; n++) {
    const a = RAMP[n - 1]!
    const b = RAMP[n]!
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    for (let s = 0; s <= length; s += 0.4) {
      const x = a.x + ((b.x - a.x) * s) / length
      const y = a.y + ((b.y - a.y) * s) / length
      for (let o = -half; o <= half; o += 0.5) {
        const edge = Math.abs(o) > half - 1
        context.fillStyle = edge ? '#d9fbff' : Math.abs(o) < 1 ? '#3fb8d8' : '#2a8fb8'
        context.fillRect(Math.round(x + nx * o), Math.round(y + ny * o), 1, 1)
      }
    }
  }
  // The mouth: a lip across the entrance.
  const mouth = RAMP[0]!
  context.fillStyle = '#ffffff'
  context.fillRect(Math.round(mouth.x - 5), Math.round(mouth.y + 1), 11, 1)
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

  function burst(x: number, y: number, count: number, color: string, speed = 60) {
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
        case 'bumper': burst(event.x, event.y, 7, YELLOW); shake = Math.max(shake, 0.06); break
        case 'sling': burst(event.x, event.y, 5, PINK, 45); break
        case 'target': case 'bank': burst(event.x + 2, event.y + 3, 6, GREEN); break
        case 'lane': burst(event.x, event.y, 6, CYAN, 40); break
        case 'spinner': break
        case 'kick': case 'kickout': burst(event.x, event.y, 6, '#ffffff', 50); break
        case 'drain': burst(event.x, HEIGHT - 2, 10, RED, 70); break
        case 'jackpot': case 'super': burst(event.x, event.y, 30, YELLOW, 110); flash = 0.5; shake = 0.25; break
        case 'skill': case 'lock': burst(event.x, event.y, 16, ORANGE, 80); flash = 0.25; break
        case 'bonus': messages = [{ big: grouped(event.value ?? 0), small: words('bonus', event.points) ?? '', until: clock + 2.3 }]; continue
        default: if (!event.points) show(event.kind, event.value)
      }
      if (event.points && event.points >= 300) popups.push({ x: event.x, y: event.y - 4, text: grouped(event.points), life: 0.8, color: event.points >= 20000 ? YELLOW : '#ffffff' })
    }
  }

  function drawFlipper(context: CanvasRenderingContext2D, flipper: Flipper) {
    const a = flipper.pivot
    const b = tipOf(flipper)
    const left = Math.floor(Math.min(a.x, b.x) - 4)
    const right = Math.ceil(Math.max(a.x, b.x) + 4)
    const top = Math.floor(Math.min(a.y, b.y) - 4)
    const bottom = Math.ceil(Math.max(a.y, b.y) + 4)
    const abx = b.x - a.x
    const aby = b.y - a.y
    const length2 = abx * abx + aby * aby
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const px = x + 0.5
        const py = y + 0.5
        const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / length2))
        const d = Math.hypot(px - (a.x + abx * t), py - (a.y + aby * t))
        const r = FLIPPER_R.pivot + (FLIPPER_R.tip - FLIPPER_R.pivot) * t + 0.4
        if (d > r) continue
        // Rubber round the edge, white body, a shadowed underside.
        const below = (px - (a.x + abx * t)) * -aby + (py - (a.y + aby * t)) * abx > 0
        context.fillStyle = d > r - 1 ? RED : below ? '#d8cfc0' : '#fff8ec'
        context.fillRect(x, y, 1, 1)
      }
    }
    disc(context, a.x, a.y, 1, '#8a8fa8')
  }

  const BALL = ['.1221.', '134421', '234432', '233332', '122221', '.1111.']
  const BALL_COLORS: Record<string, string> = { 1: '#4a5070', 2: '#8a92b4', 3: '#c9cfe6', 4: '#ffffff' }
  function drawBall(context: CanvasRenderingContext2D, x: number, y: number, raised: boolean) {
    context.fillStyle = 'rgba(0,0,0,0.45)'
    const drop = raised ? 4 : 1.5
    disc(context, x + drop, y + drop + 0.5, BALL_R, 'rgba(0,0,0,0.45)')
    BALL.forEach((row, dy) => [...row].forEach((char, dx) => {
      const color = BALL_COLORS[char]
      if (!color) return
      context.fillStyle = color
      context.fillRect(Math.round(x - 3) + dx, Math.round(y - 3) + dy, 1, 1)
    }))
  }

  /** Lights that blink: on for [share] of each [period] seconds. */
  const blinking = (period: number, share = 0.5, phase = 0) => ((clock + phase) % period) / period < share

  function drawLights(context: CanvasRenderingContext2D, game: Pinball) {
    const chase = game.multiball
    // Top lanes: lit, or blinking for the skill shot.
    LANES.forEach((lane, index) => {
      const skill = game.time < game.skillUntil || (game.balls.length === 1 && game.balls[0]!.inLane && game.balls[0]!.vy === 0 && game.saveArmed)
      const lit = game.lanes[index] || (skill && index === game.skillLane && blinking(0.3))
      disc(context, lane.x, lane.y - 9, 2.5, lit ? YELLOW : '#4a3a10')
      if (lit) disc(context, lane.x - 0.5, lane.y - 9.5, 0.8, '#ffffff')
    })
    // Bonus multiplier: 2× to 5× in a row under the bumpers.
    for (let n = 2; n <= 5; n++) {
      const lit = game.bonusX >= n || (chase && blinking(0.6, 0.25, n * 0.15))
      const x = 52 + (n - 2) * 12
      context.fillStyle = lit ? ORANGE : '#3a1f08'
      context.fillRect(x, 120, 9, 6)
      text(context, `${n}×`, x + 1, 120.5, lit ? '#1a0a00' : '#5a3010')
    }
    // The ramp's arrow: white, red when it pays a jackpot, green with an extra ball.
    const rampColor = game.multiball ? (blinking(0.25) ? RED : '#5a1020') : game.extraLit ? (blinking(0.4) ? GREEN : '#0f3a18') : blinking(1.2, 0.5) ? '#e6e6ff' : '#3a3a60'
    arrow(context, { x: 60, y: 146 }, 0, 5, rampColor)
    // Extra ball and shoot again.
    disc(context, 60, 157, 2.5, game.extraLit ? GREEN : '#0f3a18')
    disc(context, 74.5, 244, 3, game.extraBalls > 0 || (game.time < game.saveUntil && blinking(0.5)) ? (game.extraBalls > 0 ? YELLOW : CYAN) : '#20305a')
    // The scoop's arrow: orange when a lock is lit, yellow for the super jackpot.
    const scoopLit = game.lockLit ? ORANGE : game.superLit ? YELLOW : undefined
    arrow(context, { x: 47, y: 108 }, -0.6, 4, scoopLit && blinking(0.35) ? scoopLit : '#4a2a10')
    for (let n = 0; n < 2; n++) disc(context, 52 + n * 6, 101, 1.6, game.locked > n ? ORANGE : '#3a1f08')
    // Orbit arrows, chasing in multiball.
    arrow(context, { x: 12, y: 160 }, 0, 3.5, chase && blinking(0.4) ? CYAN : '#1f4a5a')
    arrow(context, { x: 138, y: 148 }, 0, 3.5, chase && blinking(0.4, 0.5, 0.2) ? CYAN : '#1f4a5a')
    // Lights by the targets, and the kickback's.
    TARGETS.forEach((target, index) => disc(context, target.x + 9, target.y + TARGET_LENGTH / 2, 1.6, game.targets[index] ? '#0f3a18' : GREEN))
    disc(context, (KICKBACK_X + LANE_X) / 2, 232, 2.5, game.kickback ? (blinking(0.8, 0.7) ? YELLOW : '#8a6a10') : '#3a2a08')
  }

  function drawDisplay(context: CanvasRenderingContext2D, game: Pinball) {
    context.fillStyle = '#0d0600'
    context.fillRect(0, 0, WIDTH, DMD_H)
    // Every dot of the display, dim, then those lit.
    context.fillStyle = '#2a1400'
    for (let y = 0; y < 16; y++) for (let x = 0; x < 80; x++) context.fillRect(x * 2, 1 + y * 2, 1, 1)
    const dots = (value: string, x: number, y: number, scale: number, color = ORANGE) => {
      context.fillStyle = color
      eachDot(value, (dx, dy) => {
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) context.fillRect((x + dx * scale + sx) * 2, 1 + (y + dy * scale + sy) * 2, 1, 1)
      })
    }
    const centred = (value: string, scale: number) => Math.max(0, Math.floor((80 - textWidth(value) * scale) / 2))
    messages = messages.filter(message => message.until > clock)
    const message = messages[0]
    if (game.over) {
      const over = words('gameOver') ?? 'GAME OVER'
      dots(over, centred(over, 2), 1, 2)
      dots(grouped(game.score), centred(grouped(game.score), 1), 12, 1, YELLOW)
    } else if (message) {
      const show = !message.blink || message.until - clock < 1.4 || blinking(0.16, 0.6)
      const scale = textWidth(message.big) * 2 <= 78 ? 2 : 1
      if (show) dots(message.big, centred(message.big, scale), scale === 2 ? 1 : 4, scale)
      if (message.small) dots(message.small, centred(message.small, 1), 12, 1, YELLOW)
    } else {
      const score = grouped(game.score)
      const scale = textWidth(score) * 2 <= 78 ? 2 : 1
      dots(score, centred(score, scale), scale === 2 ? 1 : 4, scale)
      const waiting = game.balls.length === 1 && game.balls[0]!.inLane && game.balls[0]!.vy === 0
      const status = waiting && blinking(1.6, 0.5) ? (words('plunge') ?? '') : `${words('ball', game.ball) ?? ''}${game.bonusX > 1 ? `  ${game.bonusX}×` : ''}${game.multiball ? `  ${words('mb') ?? ''}` : ''}`
      dots(status, centred(status, 1), 12, 1, YELLOW)
    }
    context.fillStyle = '#3a2a1a'
    context.fillRect(0, DMD_H - 1, WIDTH, 1)
  }

  function paint(context: CanvasRenderingContext2D, game: Pinball, dt: number) {
    clock += dt
    for (const spark of sparks) {
      spark.x += spark.vx * dt
      spark.y += spark.vy * dt
      spark.vy += 120 * dt
      spark.life -= dt
    }
    sparks = sparks.filter(spark => spark.life > 0)
    for (const popup of popups) {
      popup.y -= 18 * dt
      popup.life -= dt
    }
    popups = popups.filter(popup => popup.life > 0)
    flash = Math.max(0, flash - dt)
    shake = Math.max(0, shake - dt)

    context.fillStyle = '#000'
    context.fillRect(0, 0, WIDTH, SCREEN_H)
    drawDisplay(context, game)
    context.save()
    const jolt = shake > 0 ? Math.round(Math.sin(clock * 90) * (shake > 0.1 ? 2 : 1)) : 0
    context.translate(jolt, DMD_H)
    context.drawImage(playfield, 0, 0)
    drawLights(context, game)

    // Drop targets: standing green, or a slot when down.
    TARGETS.forEach((target, index) => {
      if (game.targets[index]) {
        context.fillStyle = '#1f7a35'
        context.fillRect(target.x - 1, target.y, 3, TARGET_LENGTH + 1)
        context.fillStyle = GREEN
        context.fillRect(target.x, target.y, 2, TARGET_LENGTH)
        context.fillStyle = '#d8ffe0'
        context.fillRect(target.x + 1, target.y, 1, TARGET_LENGTH)
      } else {
        context.fillStyle = '#05030f'
        context.fillRect(target.x - 1, target.y, 2, TARGET_LENGTH + 1)
      }
    })
    // The spinner: a blade turning as fast as it was struck.
    const blade = Math.abs(Math.cos(clock * (6 + game.spinner * 40)))
    context.fillStyle = '#e6ebff'
    context.fillRect(7, Math.round(SPINNER_Y - blade * 1.5), 10, Math.max(1, Math.round(blade * 3)))
    context.fillStyle = '#8a8fb8'
    context.fillRect(6, SPINNER_Y, 1, 1)
    context.fillRect(17, SPINNER_Y, 1, 1)
    // The scoop glows when it means something.
    if (game.lockLit || game.superLit) disc(context, SCOOP.x, SCOOP.y - 6, 1.2, blinking(0.3) ? ORANGE : '#4a2a10')

    // Pop bumpers: a skirt, a ring, a cap with a star; white when struck.
    for (const bumper of game.bumpers) {
      const lit = bumper.lit > 0
      disc(context, bumper.x + 1.5, bumper.y + 2, bumper.r, 'rgba(0,0,0,0.5)')
      disc(context, bumper.x, bumper.y, bumper.r + (lit ? 1 : 0), lit ? '#ffffff' : '#5a1e8a')
      disc(context, bumper.x, bumper.y, bumper.r - 1.5, lit ? YELLOW : PINK)
      disc(context, bumper.x, bumper.y - 0.5, bumper.r - 3.5, lit ? '#ffffff' : '#ffd9ec')
      context.fillStyle = lit ? ORANGE : '#c2257a'
      context.fillRect(Math.round(bumper.x) - 2, Math.round(bumper.y) - 1, 5, 1)
      context.fillRect(Math.round(bumper.x), Math.round(bumper.y) - 3, 1, 5)
    }
    // Slingshot rubbers, bulging for a moment when they kick.
    const rubber = (points: readonly Vec[], kick: number, toward: number) => {
      const bulge = kick > 0 ? toward : 0
      stroke(context, points[0]!, points[2]!, 2, kick > 0 ? '#ffffff' : '#f0f0f0', bulge, -Math.abs(bulge) * 0.5)
    }
    rubber(LEFT_SLING, game.slingKick.left, 1)
    rubber(RIGHT_SLING, game.slingKick.right, -1)

    // The plunger, pulled back as far as it is charged.
    const pull = Math.round(game.charge * 6)
    context.fillStyle = '#8a8fb8'
    context.fillRect(PLUNGER.x, PLUNGER.y + 4 + pull, 1, HEIGHT)
    context.fillStyle = RED
    context.fillRect(PLUNGER.x - 3, PLUNGER.y + 3 + pull, 7, 2)
    if (game.charging) {
      context.fillStyle = game.charge > 0.9 ? YELLOW : '#ffffff'
      context.fillRect(LANE_X + 3, Math.round(PLUNGER.y - 2 - game.charge * 30), 1, Math.round(game.charge * 30))
    }

    for (const ball of game.balls) {
      if (ball.ramp) continue
      ball.trail.slice(1).forEach((point, index) => disc(context, point.x, point.y, 1.2, `rgba(200,210,255,${0.25 - index * 0.07})`))
      drawBall(context, ball.x, ball.y, false)
    }
    for (const flipper of game.flippers) drawFlipper(context, flipper)

    context.globalAlpha = 0.62
    context.drawImage(ramp, 0, 0)
    context.globalAlpha = 1
    for (const ball of game.balls) if (ball.ramp) drawBall(context, ball.x, ball.y, true)

    for (const spark of sparks) {
      context.fillStyle = spark.color
      context.fillRect(Math.round(spark.x), Math.round(spark.y), 1, 1)
    }
    for (const popup of popups) text(context, popup.text, popup.x - textWidth(popup.text) / 2, popup.y, popup.life < 0.25 && Math.floor(popup.life * 30) % 2 ? '#888' : popup.color)
    if (flash > 0) {
      context.fillStyle = `rgba(255, 240, 200, ${flash * 0.6})`
      context.fillRect(0, 0, WIDTH, HEIGHT)
    }
    if (game.over) {
      context.fillStyle = 'rgba(0,0,0,0.55)'
      context.fillRect(0, 0, WIDTH, HEIGHT)
    }
    context.restore()
  }

  return { paint, events }
}
