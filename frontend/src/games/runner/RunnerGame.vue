<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GameProps, GameResult } from '../registry'
import { Course, DATABASE_WIDTH, GRAVITY, hits, JUMP_SPEED, RUNNER, SPEEDS, takeOff, WORLD } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const canvas = ref<HTMLCanvasElement | null>(null)
const frameBox = ref<HTMLDivElement | null>(null)
/**
 * What of the world is in sight: its full height, and as much of its width as the screen's shape
 * allows, so a phone shows the runner large rather than the whole width small. The course is the
 * same everywhere; a narrow screen sees less of it ahead.
 */
let viewWidth = WORLD.width
let scale = 1
let resizer: ResizeObserver | undefined

function fit() {
  const box = frameBox.value
  if (!box || !canvas.value) return
  const width = box.clientWidth
  const height = Math.round(Math.min(220, Math.max(160, width / 3.2)))
  scale = height / WORLD.height
  viewWidth = Math.min(WORLD.width, width / scale)
  const ratio = window.devicePixelRatio || 1
  canvas.value.width = Math.round(width * ratio)
  canvas.value.height = Math.round(height * ratio)
  canvas.value.style.height = `${height}px`
  canvas.value.getContext('2d')?.setTransform(scale * ratio, 0, 0, scale * ratio, 0, 0)
  draw()
}
const state = ref<'ready' | 'running' | 'over'>('ready')
const score = ref(0)
const course = new Course(props.seed, props.level)
const speeds = SPEEDS[props.level]

let distance = 0
let speed = speeds.start
let feet = 0
let rising = 0
let ducking = false
let last = 0
let frame = 0
let step = 0

function jump() {
  if (state.value === 'ready') start()
  if (state.value === 'running' && feet === 0) rising = JUMP_SPEED
}

function start() {
  state.value = 'running'
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

function tick(now: number) {
  // A long pause, e.g. a tab in the background, does not leap the runner ahead.
  const seconds = Math.min((now - last) / 1000, 0.05)
  last = now
  speed = Math.min(speeds.max, speed + speeds.gain * seconds)
  distance += speed * seconds
  rising -= (ducking && feet > 0 ? GRAVITY * 2.5 : GRAVITY) * seconds
  feet = Math.max(0, feet + rising * seconds)
  if (feet === 0) rising = Math.max(rising, 0)
  step += speed * seconds
  score.value = Math.floor(distance / 10)
  const obstacles = course.until(distance + WORLD.width + 100)
  if (obstacles.some(obstacle => hits(obstacle, distance, feet, ducking))) {
    state.value = 'over'
    draw()
    emit('finished', { outcome: 'DONE', score: score.value })
    return
  }
  draw()
  frame = requestAnimationFrame(tick)
}

function color(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'
}

/** A number from 0 to 1 that is always the same for [n]: where a bit of the background is, and which. */
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function draw() {
  const context = canvas.value?.getContext('2d')
  if (!context) return
  const ink = color('--foreground')
  const accent = color('--primary')
  const card = color('--card')
  const danger = color('--destructive')
  context.clearRect(0, 0, viewWidth, WORLD.height)
  context.fillStyle = card
  context.fillRect(0, 0, viewWidth, WORLD.height)
  drawHighway(context, ink, accent)
  if (speeds.marks && state.value !== 'over') drawJumpMarks(context, accent)
  for (const obstacle of course.obstacles) {
    const x = obstacle.at - distance
    if (x > viewWidth || x + obstacle.width < 0) continue
    if (obstacle.kind === 'block') drawDatabases(context, obstacle.at - distance, obstacle.width, obstacle.height, ink, accent, card)
    else drawBug(context, x, WORLD.ground - obstacle.lift - obstacle.height, obstacle.width, obstacle.height, danger, ink)
  }
  drawRunner(context, ink, accent)
}

/**
 * The data highway: a few bits far behind, drifting slowly; the road itself, its marks and the
 * packets on it moving with the obstacles, as one.
 */
function drawHighway(context: CanvasRenderingContext2D, ink: string, accent: string) {
  context.font = '700 9px ui-monospace, monospace'
  context.globalAlpha = 0.12
  context.fillStyle = ink
  const far = distance * 0.15
  for (let column = Math.floor(far / 34); column * 34 - far < viewWidth; column++) {
    if (hash(column) < 0.5) continue
    context.fillText(hash(column * 7) < 0.5 ? '0' : '1', column * 34 - far, 20 + hash(column * 13) * 70)
  }
  context.globalAlpha = 1
  context.fillStyle = ink
  context.fillRect(0, WORLD.ground, viewWidth, 2)
  context.globalAlpha = 0.35
  for (let x = -(distance % 40); x < viewWidth; x += 40) context.fillRect(x, WORLD.ground + 8, 14, 2)
  context.globalAlpha = 1
  context.fillStyle = accent
  for (let packet = Math.floor(distance / 120); packet * 120 - distance < viewWidth; packet++) {
    context.fillRect(packet * 120 - distance + hash(packet) * 60, WORLD.ground + 14, 6, 2)
  }
}

/**
 * On easy: before each stack, an arrow on the road where to jump, and the arc of that jump in dots,
 * at the speed the runner has now. Marks already passed fade out.
 */
function drawJumpMarks(context: CanvasRenderingContext2D, accent: string) {
  const runnerMiddle = RUNNER.x + RUNNER.width / 2
  context.fillStyle = accent
  for (const obstacle of course.obstacles) {
    if (obstacle.kind !== 'block') continue
    const mark = takeOff(obstacle, speed) - distance + runnerMiddle
    if (mark > viewWidth + 20 || obstacle.at + obstacle.width - distance < 0) continue
    context.globalAlpha = mark < runnerMiddle - 6 ? 0.25 : 0.9
    // The arrow: a chevron pointing up, on the road.
    context.beginPath()
    context.moveTo(mark - 6, WORLD.ground + 10)
    context.lineTo(mark, WORLD.ground + 3)
    context.lineTo(mark + 6, WORLD.ground + 10)
    context.lineTo(mark + 3, WORLD.ground + 10)
    context.lineTo(mark, WORLD.ground + 7)
    context.lineTo(mark - 3, WORLD.ground + 10)
    context.fill()
    // The arc the feet would take from there.
    context.globalAlpha *= 0.45
    const air = (2 * JUMP_SPEED) / GRAVITY
    for (let time = 0.03; time < air; time += 0.035) {
      const lift = JUMP_SPEED * time - (GRAVITY * time * time) / 2
      context.fillRect(mark + speed * time - 1, WORLD.ground - lift - 1, 2, 2)
    }
  }
  context.globalAlpha = 1
}

/** A stack of databases side by side: cylinders, their discs marked, a light on each. */
function drawDatabases(context: CanvasRenderingContext2D, left: number, width: number, height: number, ink: string, accent: string, card: string) {
  const top = WORLD.ground - height
  for (let x = left; x < left + width - 1; x += DATABASE_WIDTH) {
    const middle = x + DATABASE_WIDTH / 2
    const radius = DATABASE_WIDTH / 2 - 1
    context.fillStyle = ink
    context.fillRect(x + 1, top + 3, DATABASE_WIDTH - 2, height - 6)
    context.beginPath()
    context.ellipse(middle, WORLD.ground - 3, radius, 3, 0, 0, Math.PI * 2)
    context.fill()
    context.strokeStyle = card
    context.lineWidth = 1.2
    for (let band = top + 12; band < WORLD.ground - 6; band += 10) {
      context.beginPath()
      context.ellipse(middle, band, radius, 3, 0, 0, Math.PI)
      context.stroke()
      context.fillStyle = accent
      context.fillRect(x + DATABASE_WIDTH - 6, band - 6, 2, 2)
    }
    context.fillStyle = ink
    context.beginPath()
    context.ellipse(middle, top + 3, radius, 3, 0, 0, Math.PI * 2)
    context.fill()
    context.strokeStyle = accent
    context.beginPath()
    context.ellipse(middle, top + 3, radius, 3, 0, 0, Math.PI * 2)
    context.stroke()
  }
}

/** A bug in the data: a red body, legs that crawl the air, feelers ahead. */
function drawBug(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, danger: string, ink: string) {
  const crawl = Math.floor(step / 18) % 2 ? 2 : -2
  context.fillStyle = danger
  context.fillRect(x + 4, y + 3, width - 8, height - 6)
  context.fillRect(x, y + 6, 6, height - 12)
  context.fillStyle = ink
  for (let leg = 0; leg < 3; leg++) {
    const legX = x + 9 + leg * 8 + (leg % 2 ? crawl : -crawl)
    context.fillRect(legX, y, 2, 3)
    context.fillRect(legX, y + height - 3, 2, 3)
  }
  context.fillRect(x - 5, y + 4, 5, 1)
  context.fillRect(x - 5, y + height - 5, 5, 1)
  context.fillRect(x + 1, y + 7, 2, 2)
}

/**
 * The runner as pixel art, 12 by 20 pixels of 2 units: a byte with an antenna, an eye and the Log
 * logos' L for a mouth, on legs that stride. o is the outline, a the app's colour, h its shine, e the
 * eye and the mouth.
 */
const SPRITE = [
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
const LEGS = {
  stand: ['...o....o...', '...o....o...', '...o....o...', '...o....o...', '...oo...oo..', '............'],
  one: ['...o....o...', '..o.....o...', '.o......o...', 'o.......o...', 'oo......oo..', '............'],
  two: ['...o....o...', '...o.....o..', '...o......o.', '...o.......o', '...oo......o', '............'],
}
const SHUT_EYE = 'oaaaaaaeeaao'

function drawSprite(context: CanvasRenderingContext2D, rows: string[], left: number, top: number, pixelHeight: number, colors: Record<string, string>) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x]!]
      if (!color) continue
      context.fillStyle = color
      context.fillRect(left + x * 2, top + y * pixelHeight, 2, pixelHeight + 0.05)
    }
  })
}

function drawRunner(context: CanvasRenderingContext2D, ink: string, accent: string) {
  const low = ducking && feet === 0
  const height = low ? RUNNER.duckHeight : RUNNER.height
  const pixelHeight = height / 20
  const running = state.value === 'running' && feet === 0
  const stride = running ? Math.floor(step / 26) % 2 : -1
  const bob = running && stride === 1 ? -1 : 0
  const top = WORLD.ground - feet - height + bob
  const body = state.value === 'over' ? [...SPRITE.slice(0, 5), 'oahaaaaaaaao', SHUT_EYE, ...SPRITE.slice(7)] : SPRITE
  const legs = feet > 0 ? LEGS.one : stride === 0 ? LEGS.one : stride === 1 ? LEGS.two : LEGS.stand
  const colors = { o: ink, a: accent, h: 'rgb(255 255 255 / 0.55)', e: ink }
  drawSprite(context, body, RUNNER.x, top, pixelHeight, colors)
  drawSprite(context, legs, RUNNER.x, top + body.length * pixelHeight - bob, pixelHeight, colors)
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  if ([' ', 'ArrowUp', 'w'].includes(event.key)) {
    if (!event.repeat) jump()
  } else if (['ArrowDown', 's'].includes(event.key) && speeds.duck) {
    ducking = event.type === 'keydown'
  } else {
    return
  }
  event.preventDefault()
}

/** On a touch screen: a tap jumps; held on the lower half, the runner ducks where the level lets it. */
function onPointer(event: PointerEvent) {
  const box = canvas.value!.getBoundingClientRect()
  if (event.type === 'pointerdown' && speeds.duck && event.clientY > box.top + box.height * 0.6 && state.value === 'running') ducking = true
  else if (event.type === 'pointerdown') jump()
  else ducking = false
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  course.until(WORLD.width + 100)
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
  <div class="grid gap-3" data-runner>
    <div class="flex items-baseline justify-between text-sm">
      <span class="text-muted-foreground">{{ speeds.duck ? t('games.runner.controls') : t('games.runner.controlsEasy') }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(5, '0') }}</span>
    </div>
    <div ref="frameBox" class="relative border border-border bg-card">
      <canvas
        ref="canvas"
        class="block w-full touch-none select-none"
        :aria-label="t('games.runner.name')"
        @pointerdown.prevent="onPointer"
        @pointerup="onPointer"
        @pointercancel="onPointer"
      />
      <p v-if="state === 'ready'" class="pointer-events-none absolute inset-0 m-0 grid place-items-center text-lg font-bold" data-ready>{{ t('games.runner.start') }}</p>
    </div>
  </div>
</template>
