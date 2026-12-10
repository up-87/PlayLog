<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GameProps, GameResult } from '../registry'
import { Course, GRAVITY, hits, JUMP_SPEED, RUNNER, SPEEDS, WORLD } from './logic'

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

function draw() {
  const context = canvas.value?.getContext('2d')
  if (!context) return
  const ink = color('--foreground')
  const accent = color('--primary')
  context.clearRect(0, 0, viewWidth, WORLD.height)
  // The ground, with marks that pass by.
  context.fillStyle = ink
  context.fillRect(0, WORLD.ground, viewWidth, 2)
  for (let x = -(distance % 40); x < viewWidth; x += 40) context.fillRect(x, WORLD.ground + 7, 12, 1)
  // The runner: a block with a visor, legs that swap while on the ground.
  const height = ducking && feet === 0 ? RUNNER.duckHeight : RUNNER.height
  const top = WORLD.ground - feet - height
  context.fillStyle = accent
  context.fillRect(RUNNER.x, top, RUNNER.width, height - 6)
  context.fillStyle = ink
  context.fillRect(RUNNER.x + RUNNER.width - 9, top + 4, 7, 4)
  const stride = feet === 0 && state.value === 'running' ? Math.floor(step / 30) % 2 : 0
  context.fillRect(RUNNER.x + 3 + stride * 4, top + height - 6, 5, 6)
  context.fillRect(RUNNER.x + RUNNER.width - 8 - stride * 4, top + height - 6, 5, 6)
  // The obstacles in sight.
  for (const obstacle of course.obstacles) {
    const x = obstacle.at - distance
    if (x > viewWidth || x + obstacle.width < 0) continue
    const y = WORLD.ground - obstacle.lift - obstacle.height
    if (obstacle.kind === 'block') {
      context.fillStyle = ink
      for (let left = x; left < x + obstacle.width - 4; left += 16) context.fillRect(left, y, 14, obstacle.height)
    } else {
      context.fillStyle = color('--destructive')
      context.fillRect(x, y + 6, obstacle.width, obstacle.height - 10)
      const wing = Math.floor(step / 20) % 2 ? 0 : 4
      context.fillRect(x - 4, y + wing, 12, 3)
      context.fillRect(x + obstacle.width - 8, y + wing, 12, 3)
    }
  }
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  if ([' ', 'ArrowUp', 'w'].includes(event.key)) {
    if (!event.repeat) jump()
  } else if (['ArrowDown', 's'].includes(event.key)) {
    ducking = event.type === 'keydown'
  } else {
    return
  }
  event.preventDefault()
}

/** On a touch screen: a tap jumps; held on the lower half, the runner ducks. */
function onPointer(event: PointerEvent) {
  const box = canvas.value!.getBoundingClientRect()
  if (event.type === 'pointerdown' && event.clientY > box.top + box.height * 0.6 && state.value === 'running') ducking = true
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
      <span class="text-muted-foreground">{{ t('games.runner.controls') }}</span>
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
