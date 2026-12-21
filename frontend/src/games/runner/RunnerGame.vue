<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { COIN_POINTS, COIN_SIZE, collects, Course, DATABASE_WIDTH, FALL_DEPTH, floorUnder, GRAVITY, hits, JUMP_SPEED, keepToSlope, LEDGE_HEIGHT, roadAt, RUNNER, SPEEDS, takeOff, worldOf } from './logic'

/** [terrain]: Runner 2, whose road has gaps and ledges. */
const props = defineProps<GameProps & { terrain?: boolean }>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const canvas = ref<HTMLCanvasElement | null>(null)
const frameBox = ref<HTMLDivElement | null>(null)
const WORLD = worldOf(!!props.terrain)
/** The most of the course in sight on a wide screen, and the least ahead on a wide one. */
const MAX_VIEW = 900
const WIDE_VIEW = 440
/**
 * What of the world is in sight: its full height, as large as the room below the bar allows, and
 * as much of its width as the screen's shape then gives. A wide screen sees at least [WIDE_VIEW]
 * units; a phone upright shows the runner large and sees less ahead; a phone held sideways fills
 * its height. The course is the same everywhere.
 */
let viewWidth = WORLD.width
let scale = 1
let resizer: ResizeObserver | undefined

function fit() {
  const box = frameBox.value
  if (!box || !canvas.value) return
  // The frame's border, 1 pixel on each side.
  const width = box.clientWidth - 2
  const room = Math.max(150, box.clientHeight - 2)
  scale = Math.min(room / WORLD.height, Math.max(width / WIDE_VIEW, Math.min(1.05, width / 340)))
  const height = Math.round(WORLD.height * scale)
  viewWidth = Math.min(MAX_VIEW, width / scale)
  const ratio = window.devicePixelRatio || 1
  canvas.value.width = Math.round(width * ratio)
  canvas.value.height = Math.round(height * ratio)
  canvas.value.style.height = `${height}px`
  canvas.value.getContext('2d')?.setTransform(scale * ratio, 0, 0, scale * ratio, 0, 0)
  draw()
}
const state = ref<'ready' | 'running' | 'over'>('ready')
const score = ref(0)
const course = new Course(props.seed, props.level, props.terrain)
const speeds = SPEEDS[props.level]

let distance = 0
let speed = speeds.start
let feet = 0
let rising = 0
let ducking = false
/** Ducking on what carries it: only then is the runner low. */
const low = () => ducking && grounded
/** Whether something carries the runner, and how high that is (the road 0, a ledge its lift). */
let grounded = true
let floor = 0
let last = 0
let frame = 0
let step = 0
/** The coins collected, by their place in the course's list. */
const taken = new Set<number>()
const coins = ref(0)

function jump() {
  if (state.value === 'ready') start()
  if (state.value === 'running' && grounded) rising = JUMP_SPEED
}

function start() {
  if (state.value !== 'ready') return
  state.value = 'running'
  last = performance.now()
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(safeTick)
}

/** A frame that fails to draw (e.g. while the panel has no size yet) does not stop the run. */
function safeTick(now: number) {
  try {
    tick(now)
  } catch (error) {
    console.error(error)
    if (state.value === 'running') frame = requestAnimationFrame(safeTick)
  }
}

function tick(now: number) {
  // A long pause, e.g. a tab in the background, does not leap the runner ahead.
  // A frame's time can lie just before the start: never a step back.
  const seconds = Math.max(0, Math.min((now - last) / 1000, 0.05))
  last = Math.max(last, now)
  // On hold behind the title: nothing moves until the game goes on.
  if (paused.value) { frame = requestAnimationFrame(safeTick); return }
  speed = Math.min(speeds.max, speed + speeds.gain * seconds)
  distance += speed * seconds
  rising -= (ducking && !grounded ? GRAVITY * 2.5 : GRAVITY) * seconds
  const before = feet
  feet += rising * seconds
  floor = floorUnder(course, distance, before)
  feet = keepToSlope(feet, floor, grounded, rising, speed * seconds)
  grounded = feet <= floor
  if (grounded) {
    feet = floor
    rising = Math.max(rising, 0)
  }
  step += speed * seconds
  course.coins.forEach((coin, index) => {
    if (taken.has(index) || coin.at - distance > RUNNER.x + RUNNER.width || !collects(coin, distance, feet, low())) return
    taken.add(index)
    coins.value++
  })
  score.value = Math.floor(distance / 10) + coins.value * COIN_POINTS
  const obstacles = course.until(distance + viewWidth + 100)
  if (feet < -FALL_DEPTH || obstacles.some(obstacle => hits(obstacle, distance, feet, low()))) {
    state.value = 'over'
    draw()
    emit('finished', { outcome: 'DONE', score: score.value })
    return
  }
  draw()
  frame = requestAnimationFrame(safeTick)
}

function color(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'
}

/** A number from 0 to 1 that is always the same for [n]: where a bit of the background is, and which. */
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Everything is drawn in pixels of 2 × 2 units, at places rounded to them. */
const PX = 2
const snap = (value: number) => Math.round(value / PX) * PX

/** Draws [rows] of pixels with its top left at [left], [top]; a letter is a colour, a dot is nothing. */
function sprite(context: CanvasRenderingContext2D, rows: readonly string[], left: number, top: number, colors: Record<string, string>) {
  left = snap(left)
  top = snap(top)
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x]!]
      if (!color) continue
      context.fillStyle = color
      context.fillRect(left + x * PX, top + y * PX, PX, PX)
    }
  })
}

/**
 * The scene is drawn on a small canvas of one pixel per 2 units, then shown enlarged without
 * smoothing: crisp pixels without seams between them, whatever the screen's scale.
 */
const buffer = document.createElement('canvas')

function draw() {
  const screen = canvas.value?.getContext('2d')
  if (!screen) return
  const pixelsWide = Math.ceil(viewWidth / PX)
  if (pixelsWide < 1) return
  if (buffer.width !== pixelsWide) {
    buffer.width = pixelsWide
    buffer.height = WORLD.height / PX
  }
  const context = buffer.getContext('2d')!
  context.setTransform(1 / PX, 0, 0, 1 / PX, 0, 0)
  paint(context)
  screen.imageSmoothingEnabled = false
  screen.clearRect(0, 0, viewWidth, WORLD.height)
  screen.drawImage(buffer, 0, 0, pixelsWide * PX, WORLD.height)
}

function paint(context: CanvasRenderingContext2D) {
  const palette = {
    ink: color('--foreground'),
    accent: color('--primary'),
    card: color('--card'),
    danger: color('--destructive'),
  }
  context.clearRect(0, 0, viewWidth, WORLD.height)
  context.fillStyle = palette.card
  context.fillRect(0, 0, viewWidth, WORLD.height)
  drawHighway(context, palette)
  drawTerrain(context, palette)
  if (speeds.marks && state.value !== 'over') drawJumpMarks(context, palette.accent)
  course.coins.forEach((coin, index) => {
    const x = coin.at - distance
    if (!taken.has(index) && x < viewWidth && x + COIN_SIZE > 0) drawCoin(context, x, WORLD.ground - coin.lift - COIN_SIZE / 2, palette)
  })
  for (const obstacle of course.obstacles) {
    const x = obstacle.at - distance
    if (x > viewWidth || x + obstacle.width < 0) continue
    if (obstacle.kind === 'block') drawDatabases(context, x, obstacle.width, obstacle.height, WORLD.ground - obstacle.lift, palette)
    else if (obstacle.kind === 'wall') drawFirewall(context, x, obstacle.width, WORLD.ground - obstacle.lift, palette)
    else drawBug(context, x, WORLD.ground - obstacle.lift - obstacle.height, palette)
  }
  drawRunner(context, palette)
}

type Palette = { ink: string; accent: string; card: string; danger: string }

/** Pixel digits, 3 × 5, for the bits drifting far behind. */
const DIGITS = { 0: ['ooo', 'o.o', 'o.o', 'o.o', 'ooo'], 1: ['.o.', 'oo.', '.o.', '.o.', 'ooo'] }

/**
 * The data highway: a few bits far behind, drifting slowly; the road in pixels, its edge, grit and
 * lane marks moving with the obstacles, as one.
 */
function drawHighway(context: CanvasRenderingContext2D, palette: Palette) {
  context.globalAlpha = 0.1
  const far = distance * 0.15
  for (let column = Math.floor(far / 34); column * 34 - far < viewWidth; column++) {
    if (hash(column) < 0.5) continue
    sprite(context, DIGITS[hash(column * 7) < 0.5 ? 0 : 1], column * 34 - far, 16 + snap(hash(column * 13) * (WORLD.ground - 66)), { o: palette.ink })
  }
  context.globalAlpha = 1
  const road = { o: palette.ink }
  context.fillStyle = palette.ink
  context.fillRect(0, WORLD.ground, viewWidth, PX)
  // The road below its edge: grit, a lane mark every 40 units, a packet now and then.
  const shift = snap(distance)
  context.globalAlpha = 0.3
  for (let x = -(shift % 8); x < viewWidth; x += 8) {
    const place = (x + shift) / 8
    if (hash(place) < 0.3) context.fillRect(x, WORLD.ground + 4 + snap(hash(place * 3) * 22), PX, PX)
  }
  context.globalAlpha = 0.55
  for (let x = -(shift % 40); x < viewWidth; x += 40) sprite(context, ['oooooo'], x, WORLD.ground + 10, road)
  context.globalAlpha = 1
  for (let packet = Math.floor(shift / 120); packet * 120 - shift < viewWidth; packet++) {
    sprite(context, ['aaa'], packet * 120 - shift + snap(hash(packet) * 60), WORLD.ground + 16, { a: palette.accent })
  }
}

/**
 * Runner 2's road: a gap is a hole into the dark below the road, its edges drawn; a ledge is a
 * pixel shelf of the app's colour with lights along it.
 */
function drawTerrain(context: CanvasRenderingContext2D, palette: Palette) {
  for (const hill of course.hills) drawHill(context, hill, palette)
  for (const hole of course.holes) {
    const x = snap(hole.at - distance)
    const width = snap(hole.width)
    if (x > viewWidth || x + width < 0) continue
    context.fillStyle = palette.card
    context.fillRect(x, WORLD.ground, width, WORLD.height - WORLD.ground)
    context.fillStyle = '#000'
    context.globalAlpha = 0.55
    context.fillRect(x, WORLD.ground, width, WORLD.height - WORLD.ground)
    context.globalAlpha = 1
    context.fillStyle = palette.ink
    context.fillRect(x - PX, WORLD.ground, PX, WORLD.height - WORLD.ground)
    context.fillRect(x + width, WORLD.ground, PX, WORLD.height - WORLD.ground)
  }
  for (const ledge of course.ledges) {
    const x = snap(ledge.at - distance)
    const width = snap(ledge.width)
    if (x > viewWidth || x + width < 0) continue
    const top = snap(WORLD.ground - ledge.lift)
    context.fillStyle = palette.ink
    context.fillRect(x, top, width, LEDGE_HEIGHT)
    context.fillStyle = palette.accent
    context.fillRect(x + PX, top + PX, width - 2 * PX, LEDGE_HEIGHT - 2 * PX)
    context.fillStyle = palette.ink
    for (let light = x + 6; light < x + width - 4; light += 12) context.fillRect(light, top + 4, PX, PX)
  }
}

/**
 * A hill: the road raised on a mound of data, in steps of whole pixels. Its edge in the road's ink,
 * the mound below it shaded, with grit and lane marks moving along as on the road.
 */
function drawHill(context: CanvasRenderingContext2D, hill: (typeof course.hills)[number], palette: Palette) {
  const start = snap(hill.at - distance)
  const end = snap(hill.at + hill.rise + hill.top + hill.fall - distance)
  if (start > viewWidth || end < 0) return
  const shift = snap(distance)
  for (let x = Math.max(start, -(shift % PX)); x < Math.min(end, viewWidth); x += PX) {
    const place = x + shift
    const surface = WORLD.ground - snap(roadAt([hill], place + PX / 2))
    if (surface >= WORLD.ground) continue
    context.fillStyle = palette.card
    context.fillRect(x, surface, PX, WORLD.ground - surface + PX)
    context.fillStyle = palette.ink
    context.globalAlpha = 0.12
    context.fillRect(x, surface + PX, PX, WORLD.ground - surface)
    context.globalAlpha = 0.3
    if (place % 8 === 0 && hash(place / 8) < 0.35 && WORLD.ground - surface > 16) context.fillRect(x, surface + 14 + snap(hash(place / 8 + 0.5) * (WORLD.ground - surface - 16)), PX, PX)
    context.globalAlpha = 0.55
    if (place % 40 < 12 && WORLD.ground - surface > 12) context.fillRect(x, surface + 10, PX, PX)
    context.globalAlpha = 1
    context.fillRect(x, surface, PX, PX)
    // Where the slope steps, the edge is drawn down to the next step: one line, no stairs of dots.
    const next = WORLD.ground - snap(roadAt([hill], place + PX + PX / 2))
    if (next > surface + PX) context.fillRect(x, surface, PX, next - surface)
    if (next < surface - PX) context.fillRect(x, next, PX, surface - next)
  }
}

/** A pixel arrow on the road where to jump, on easy, and the jump's arc in dots. Passed ones fade. */
const ARROW = ['..a..', '.aaa.', 'aa.aa']
function drawJumpMarks(context: CanvasRenderingContext2D, accent: string) {
  const runnerMiddle = RUNNER.x + RUNNER.width / 2
  // Over the stacks and the gaps, and onto the ledges just past their start.
  const jumps: { at: number; width: number; from?: number; road?: boolean }[] = [
    ...course.obstacles.filter((obstacle) => obstacle.kind === 'block').map((block) => ({ at: block.at, width: block.width, from: block.lift, road: true })),
    ...course.holes.filter((hole) => !course.ledges.some((ledge) => ledge.at < hole.at && hole.at < ledge.at + ledge.width)),
    ...course.ledges.map((ledge) => ({ at: ledge.at, width: 24, height: 0, from: ledge.from })),
  ]
  for (const obstacle of jumps) {
    const base = WORLD.ground - (obstacle.from ?? 0)
    const mark = takeOff(obstacle, speed) - distance + runnerMiddle
    if (mark > viewWidth + 20 || obstacle.at + obstacle.width - distance < 0) continue
    context.globalAlpha = mark < runnerMiddle - 6 ? 0.25 : 0.9
    sprite(context, ARROW, mark - 5, base + (base === WORLD.ground || obstacle.road ? 4 : LEDGE_HEIGHT + 2), { a: accent })
    context.globalAlpha *= 0.45
    context.fillStyle = accent
    const air = (2 * JUMP_SPEED) / GRAVITY
    for (let time = 0.04; time < air; time += 0.045) {
      const lift = JUMP_SPEED * time - (GRAVITY * time * time) / 2
      context.fillRect(snap(mark + speed * time), snap(base - lift), PX, PX)
    }
  }
  context.globalAlpha = 1
}

/** A coin that turns: full, half, edge, half. */
const COIN = [
  ['.ooo.', 'oaaao', 'oahao', 'oaaao', '.ooo.'],
  ['.oo.', 'oaao', 'ohao', 'oaao', '.oo.'],
  ['o', 'o', 'o', 'o', 'o'],
]
function drawCoin(context: CanvasRenderingContext2D, x: number, y: number, palette: Palette) {
  const turn = [0, 1, 2, 1][Math.floor(performance.now() / 140) % 4]!
  const rows = COIN[turn]!
  sprite(context, rows, x + ((5 - rows[0]!.length) * PX) / 2, y, { o: palette.ink, a: palette.accent, h: palette.card })
}

/**
 * A database: a pixel cylinder, its lid in the app's colour, a disc line every few pixels.
 * [height] in units, made whole pixels; 10 pixels wide, as [DATABASE_WIDTH].
 */
function databaseRows(pixels: number): string[] {
  const rows = ['..oooooo..', '.oaaaaaao.', 'oooaaaaooo']
  // Every few pixels a disc's edge, curving down in the middle; a light on the first.
  for (let row = 0; rows.length < pixels - 1; row++) {
    rows.push(row % 6 === 3 ? 'oobbbbbboo' : row % 6 === 4 ? 'obboooobbo' : row === 1 ? 'obbbbbbabo' : 'obbbbbbbbo')
  }
  rows.push('.oooooooo.')
  return rows
}
const DATABASE_BODY = '#56657a'
const databases = new Map<number, string[]>()
function drawDatabases(context: CanvasRenderingContext2D, left: number, width: number, height: number, bottom: number, palette: Palette) {
  const pixels = Math.round(height / PX)
  if (!databases.has(pixels)) databases.set(pixels, databaseRows(pixels))
  for (let x = left; x < left + width - 1; x += DATABASE_WIDTH) {
    sprite(context, databases.get(pixels)!, x, bottom - pixels * PX, { o: palette.ink, a: palette.accent, b: DATABASE_BODY })
  }
}

/**
 * A firewall hanging over the road, its lower edge at [bottom]: a band of red bricks in dark
 * mortar, flames licking down from it, on cables from the top of the picture.
 */
function drawFirewall(context: CanvasRenderingContext2D, left: number, width: number, bottom: number, palette: Palette) {
  const x = snap(left)
  const w = snap(width)
  const base = snap(bottom)
  const band = 20
  context.fillStyle = palette.ink
  context.globalAlpha = 0.5
  for (let cable = x + 8; cable < x + w - 4; cable += 32) context.fillRect(cable, 0, PX, base - band)
  context.globalAlpha = 1
  context.fillRect(x, base - band, w, band)
  context.fillStyle = palette.danger
  for (let row = 0; row < 4; row++) {
    const y = base - band + PX + row * 4
    for (let brick = x + PX + (row % 2 ? 4 : 0); brick < x + w - PX; brick += 8) {
      context.fillRect(brick, y, Math.min(6, x + w - PX - brick), 2)
    }
  }
  // Flames flicker along the edge, as the road moves.
  context.fillStyle = palette.accent
  for (let flame = x + 2; flame < x + w - 2; flame += 6) {
    if (hash(flame + Math.floor(step / 10) * 31) < 0.55) context.fillRect(flame, base, PX, PX)
  }
}

/** A bug in the data: a red pixel beetle, its legs crawling the air. 17 × 9 pixels, as a drone's 34 × 18 units. */
const BUG = [
  ['o.....o.o.o......', '.o...rrrrrrr.....', '..orrrrrrrrrrr...', 'orrorrrrrrrrrrr..', 'rrrrrrrrrrrrrrrr.', 'orrorrrrrrrrrrr..', '..orrrrrrrrrrr...', '.o...rrrrrrr.....', 'o......o.o.o.....'],
  ['o....o.o.o.......', '.o...rrrrrrr.....', '..orrrrrrrrrrr...', 'orrorrrrrrrrrrr..', 'rrrrrrrrrrrrrrrr.', 'orrorrrrrrrrrrr..', '..orrrrrrrrrrr...', '.o...rrrrrrr.....', 'o.....o.o.o......'],
]
function drawBug(context: CanvasRenderingContext2D, x: number, y: number, palette: Palette) {
  sprite(context, BUG[Math.floor(step / 18) % 2]!, x, y, { o: palette.ink, r: palette.danger })
}

/**
 * The runner, 12 pixels wide: a byte with an antenna, an eye and the Log logos' L for a mouth.
 * o is the outline, a the app's colour, h its shine, e the eye and the mouth.
 */
const BODY = [
  '......a.....',
  '......o.....',
  '..oooooooo..',
  '.oaaaaaaaao.',
  'oahhaaaaaaao',
  'oahaaaaeeaao',
  'oaaaaaaeeaao',
  'oaaaaaaaaaao',
  'oaaaaaeaaaao',
  'oaaaaaeaaaao',
  'oaaaaaeeeaao',
  'oaaaaaaaaaao',
  '.oaaaaaaaao.',
  '..oooooooo..',
]
/** When the run is over: the eye shut. */
const BODY_OVER = BODY.map((row, index) => index === 5 ? 'oahaaaaaaaao' : index === 6 ? 'oaaaaaaooaao' : row)
/**
 * Ducking: squashed low and wide, 15 pixels with the antenna blown back behind it, the eye narrowed
 * to a slit under a frowning brow, the mouth's L flattened. 9 rows, and 2 of scuttling legs.
 */
const BODY_LOW = [
  'aaooo..........',
  '....ooooooooo..',
  '...oaaaaaaaaao.',
  '..oahhaaaaoooao',
  '..oahaaaaaaeeao',
  '..oaaaaaaaaaaao',
  '..oaaaaaaeaaaao',
  '..oaaaaaaeeeaao',
  '...ooooooooooo.',
]
/** The legs, 6 rows: four steps of a run, the jump's tucked legs, standing. */
const STRIDE = ['...o....o...', '..o......o..', '.o.......o..', '.o........o.', 'oo........oo', '............']
const PASS = ['....o..o....', '....o..o....', '....o...o...', '...o....o...', '...oo...oo..', '............']
const mirror = (rows: string[]) => rows.map((row) => [...row].reverse().join(''))
const RUN = [STRIDE, PASS, mirror(STRIDE), mirror(PASS)]
const TUCK = ['...o....o...', '..oo...oo...', '..o....o....', '............', '............', '............']
const STAND = ['...o....o...', '...o....o...', '...o....o...', '...o....o...', '...oo...oo..', '............']
const LOW_LEGS = [
  ['....o..o..o..o.', '...o..o..o..o..'],
  ['....o..o..o..o.', '.....o..o..o..o'],
]
/** The streaks of air behind the ducking runner, flickering as it scuttles. */
const STREAKS = [['oooo..', '......', '..oooo', '......', 'ooo...'], ['..oooo', '......', 'ooo...', '......', '.oooo.']]
/** A drop of sweat, while a firewall hangs right above. */
const DROP = ['.d.', 'ddd', 'ddd']

function drawRunner(context: CanvasRenderingContext2D, palette: Palette) {
  const colors = { o: palette.ink, a: palette.accent, h: 'rgb(255 255 255 / 0.55)', e: palette.ink }
  const isLow = low()
  // A shadow on what carries it, smaller the higher the jump; none over a gap.
  const under = Number.isFinite(floor) ? floor : floorUnder(course, distance, feet)
  if (Number.isFinite(under)) {
    const shadow = snap(Math.max(6, RUNNER.width - (feet - under) / 4))
    context.globalAlpha = 0.25
    context.fillStyle = palette.ink
    context.fillRect(snap(RUNNER.x + (RUNNER.width - shadow) / 2), WORLD.ground - under - PX, shadow, PX)
    context.globalAlpha = 1
  }
  if (isLow) {
    const top = WORLD.ground - feet - RUNNER.duckHeight
    const scuttle = state.value === 'running' ? Math.floor(step / 10) % 2 : 0
    sprite(context, [...BODY_LOW, ...LOW_LEGS[scuttle]!], RUNNER.x - 3 * PX, top, colors)
    if (state.value === 'running') {
      context.globalAlpha = 0.35
      sprite(context, STREAKS[scuttle]!, RUNNER.x - 7 * PX - 12, top + 4 * PX, { o: palette.ink })
      context.globalAlpha = 1
    }
    const wall = course.obstacles.some((obstacle) => obstacle.kind === 'wall' && obstacle.at - distance < RUNNER.x + RUNNER.width && obstacle.at + obstacle.width - distance > RUNNER.x)
    if (wall) sprite(context, DROP, RUNNER.x + RUNNER.width + PX, top + 2 * PX + (Math.floor(step / 14) % 3) * PX, { d: '#6cc6ff' })
    return
  }
  const running = state.value === 'running'
  const phase = Math.floor(step / 16) % 4
  const legs = !grounded ? TUCK : running ? RUN[phase]! : STAND
  // At each stride the body is lowest; it rises as the legs pass.
  const bob = running && grounded && phase % 2 === 1 ? -PX : 0
  const body = state.value === 'over' ? BODY_OVER : BODY
  sprite(context, [...body, ...legs], RUNNER.x, WORLD.ground - feet - RUNNER.height + bob, colors)
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  if ([' ', 'ArrowUp', 'w'].includes(event.key)) {
    if (event.type === 'keydown' && !event.repeat) jump()
  } else if (['ArrowDown', 's'].includes(event.key) && speeds.duck) {
    ducking = event.type === 'keydown'
  } else {
    return
  }
  event.preventDefault()
}

/** A finger on the road: where it went down, and whether it has jumped or ducked yet. */
let finger: { id: number; y: number; done: boolean } | undefined
/** How far a finger slides, in CSS pixels, before it is a slide and no longer a tap. */
const SLIDE = 18

/**
 * On a touch screen: a tap jumps; sliding down ducks for as long as the finger stays down (in the
 * air the runner drops quicker), sliding up jumps at once. A tap waits for the finger to lift, as it
 * might still slide down; where the level has nothing to duck under, it jumps as the finger touches.
 */
function onPointer(event: PointerEvent) {
  if (event.type === 'pointerdown') {
    if (finger) return
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    const now = state.value !== 'running' || !speeds.duck
    if (now) jump()
    finger = { id: event.pointerId, y: event.clientY, done: now }
    return
  }
  if (finger?.id !== event.pointerId) return
  if (event.type === 'pointermove') {
    if (finger.done || state.value !== 'running') return
    const slid = event.clientY - finger.y
    if (slid > SLIDE) ducking = true
    else if (slid < -SLIDE) jump()
    else return
    finger.done = true
    return
  }
  if (event.type === 'pointerup' && !finger.done) jump()
  finger = undefined
  ducking = false
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  course.until(MAX_VIEW + 100)
  resizer = new ResizeObserver(fit)
  if (frameBox.value) resizer.observe(frameBox.value)
  fit()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  resizer?.disconnect()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
})
</script>

<template>
  <!-- The frame takes the room the page leaves, and the picture fits in it (see fit). -->
  <div class="flex h-full flex-col gap-2" data-runner>
    <div class="flex items-baseline justify-between text-sm">
      <span class="text-muted-foreground">{{ speeds.duck ? t('games.runner.controls') : t('games.runner.controlsEasy') }}</span>
      <span class="ml-auto font-mono text-sm font-bold text-muted-foreground tabular-nums" v-tooltip="t('games.runner.coins')" :aria-label="t('games.runner.coins')" data-coins>◉ {{ coins }}</span>
      <span class="ml-3 font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(5, '0') }}</span>
    </div>
    <div ref="frameBox" class="grid min-h-[150px] flex-1 content-center">
      <div class="relative border border-border bg-card">
        <canvas
          ref="canvas"
          class="block w-full touch-none select-none"
          :aria-label="t(terrain ? 'games.runner2.name' : 'games.runner.name')"
          @pointerdown.prevent="onPointer"
          @pointermove="onPointer"
          @pointerup="onPointer"
          @pointercancel="onPointer"
        />
        <p v-if="state === 'ready'" class="pointer-events-none absolute inset-0 m-0 grid place-items-center text-lg font-bold" data-ready>{{ t('games.runner.start') }}</p>
      </div>
    </div>
  </div>
</template>
