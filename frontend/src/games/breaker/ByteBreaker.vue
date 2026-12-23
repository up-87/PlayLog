<script setup lang="ts">
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTouchScreen } from '../controls'
import { sprite, themeColor, usePixelScreen } from '../pixels'
import { Random } from '../random'
import { PLAY_CODE, RESULT_ACTION, useGamePaused, type GameProps, type GameResult } from '../registry'
import { advance, BALL, BRICK, layoutCode, LIVES, MAX_ROWS, PADDLE_Y, points, RULES, SCREEN, wall, type Ball } from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
/** After the game, the result offers to edit this board. */
inject(RESULT_ACTION, undefined)?.({ label: t('games.editor.editThis'), run: () => { editing.value = true } })

const rules = RULES[props.level]
const { bytes, bricks } = wall(props.seed, props.level)
const total = bricks.length
const debris = new Random(props.seed, 'breaker-debris')

const canvas = ref<HTMLCanvasElement | null>(null)
const state = ref<'ready' | 'playing' | 'over'>('ready')
const score = ref(0)
const lives = ref(LIVES)
let paddle = SCREEN.width / 2
let ball: Ball = onPaddle()
let speed = rules.speed
let frame = 0
let last = 0
const held = { left: false, right: false }
/** Pixels of broken bricks, flying off. */
let bits: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = []

function onPaddle(): Ball {
  return { x: paddle - BALL / 2, y: PADDLE_Y - BALL, vx: 0, vy: 0 }
}

function launch() {
  if (state.value !== 'ready') return
  state.value = 'playing'
  const angle = (debris.next() - 0.5) * 0.8
  ball = { ...ball, vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) }
  last = performance.now()
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(tick)
}

function movePaddle(to: number) {
  paddle = Math.max(rules.paddle / 2, Math.min(SCREEN.width - rules.paddle / 2, to))
  if (state.value === 'ready') {
    ball = onPaddle()
    screen.draw()
  }
}

const ROW_COLORS = ['#ef2d3b', '#ff8a00', '#ffd400', '#1fbf4a', '#00c8d7', '#2f6bff', '#9b3cf0']

function tick(now: number) {
  const seconds = Math.min((now - last) / 1000, 0.04)
  last = now
  // On hold behind the title: nothing moves until the game goes on.
  if (paused.value) { frame = requestAnimationFrame(tick); return }
  if (held.left !== held.right) movePaddle(paddle + (held.right ? 1 : -1) * 170 * seconds)
  const moved = advance(ball, seconds, paddle, rules.paddle, bricks)
  ball = moved.ball
  for (const brick of moved.hit) {
    sfx(brick.hits > 0 ? 'bounce' : 'hit')
    if (brick.hits > 0) continue
    score.value += points(brick, bytes.length)
    for (let n = 0; n < 8; n++) {
      bits.push({ x: brick.x + debris.next() * BRICK.width, y: brick.y + debris.next() * BRICK.height, vx: (debris.next() - 0.5) * 60, vy: (debris.next() - 0.3) * 50, life: 0.5, color: ROW_COLORS[brick.row % ROW_COLORS.length]! })
    }
    // A little faster with every brick, up to the level's limit.
    speed = Math.min(rules.maxSpeed, speed * 1.015)
    const current = Math.hypot(ball.vx, ball.vy)
    ball = { ...ball, vx: (ball.vx / current) * speed, vy: (ball.vy / current) * speed }
  }
  bits = bits.filter((bit) => (bit.life -= seconds) > 0)
  for (const bit of bits) {
    bit.x += bit.vx * seconds
    bit.y += bit.vy * seconds
    bit.vy += 160 * seconds
  }
  if (bricks.every((brick) => brick.hits <= 0)) return end('WON')
  if (moved.lost) {
    lives.value--
    sfx('hurt')
    if (!lives.value) return end('LOST')
    state.value = 'ready'
    ball = onPaddle()
    screen.draw()
    return
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

function end(outcome: 'WON' | 'LOST') {
  state.value = 'over'
  screen.draw()
  emit('finished', { outcome, score: score.value })
}

const PADDLE_END = ['oo', 'oa', 'oa', 'oo']
function paint(context: CanvasRenderingContext2D) {
  const ink = themeColor('--foreground')
  const accent = themeColor('--primary')
  context.fillStyle = themeColor('--card')
  context.fillRect(0, 0, SCREEN.width, SCREEN.height)
  // The gaps of each byte: faint slots, so the rows read as bits.
  context.globalAlpha = 0.12
  context.fillStyle = ink
  for (let row = 0; row < bytes.length; row++) {
    for (let col = 0; col < 8; col++) {
      const x = BRICK.left + col * (BRICK.width + BRICK.gap)
      const y = BRICK.top + row * (BRICK.height + BRICK.gap)
      context.fillRect(x, y, BRICK.width, 1)
      context.fillRect(x, y + BRICK.height - 1, BRICK.width, 1)
    }
  }
  context.globalAlpha = 1
  for (const brick of bricks) {
    if (brick.hits <= 0) continue
    context.fillStyle = ink
    context.fillRect(brick.x, brick.y, BRICK.width, BRICK.height)
    context.fillStyle = ROW_COLORS[brick.row % ROW_COLORS.length]!
    context.fillRect(brick.x + 1, brick.y + 1, BRICK.width - 2, BRICK.height - 2)
    context.fillStyle = 'rgb(255 255 255 / 0.45)'
    context.fillRect(brick.x + 1, brick.y + 1, BRICK.width - 2, 1)
    if (brick.hits > 1) {
      // Armoured: dark plates with rivets.
      context.fillStyle = 'rgb(0 0 0 / 0.45)'
      context.fillRect(brick.x + 1, brick.y + 2, BRICK.width - 2, BRICK.height - 3)
      context.fillStyle = 'rgb(255 255 255 / 0.7)'
      context.fillRect(brick.x + 3, brick.y + 3, 1, 1)
      context.fillRect(brick.x + BRICK.width - 4, brick.y + 3, 1, 1)
    }
  }
  for (const bit of bits) {
    context.globalAlpha = Math.min(1, bit.life * 3)
    context.fillStyle = bit.color
    context.fillRect(Math.round(bit.x), Math.round(bit.y), 1, 1)
  }
  context.globalAlpha = 1
  // The paddle: the app's colour, ends outlined.
  const left = Math.round(paddle - rules.paddle / 2)
  context.fillStyle = ink
  context.fillRect(left, PADDLE_Y, rules.paddle, 4)
  context.fillStyle = accent
  context.fillRect(left + 1, PADDLE_Y + 1, rules.paddle - 2, 2)
  sprite(context, PADDLE_END, left, PADDLE_Y, { o: ink, a: accent })
  sprite(context, PADDLE_END.map((row) => [...row].reverse().join('')), left + rules.paddle - 2, PADDLE_Y, { o: ink, a: accent })
  if (state.value !== 'over' || bricks.every((brick) => brick.hits <= 0)) {
    context.fillStyle = ink
    context.fillRect(Math.round(ball.x), Math.round(ball.y), BALL, BALL)
  }
}

/**
 * The editor: a wall of one's own, 8 rows of 8 bits, laid by tapping; its code plays it anywhere.
 * It starts from the wall dealt.
 */
const editing = ref(false)
const draft = ref<number[]>([...Array(MAX_ROWS)].map((_, row) => bytes[row] ?? 0))
const draftCode = computed(() => layoutCode(draft.value))
const draftEmpty = computed(() => draft.value.every((byte) => !byte))
const copied = ref(false)
const playCode = inject(PLAY_CODE, undefined)

function toggle(row: number, col: number) {
  draft.value = draft.value.map((byte, index) => index === row ? byte ^ (0x80 >> col) : byte)
  copied.value = false
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(draftCode.value)
    copied.value = true
  } catch {
    copied.value = false
  }
}

// On a touch screen the strip to steer with takes room below the game, too.
const touch = useTouchScreen()
const screen = usePixelScreen(canvas, SCREEN.width, SCREEN.height, () => (touch.value ? 128 : 72), paint)
watch(touch, () => nextTick(screen.fit))

/** A finger steering: where it went down and where the paddle was then. */
let drag: { pointer: number; finger: number; from: number } | undefined

/**
 * A mouse: the paddle follows it. A finger: it slides the paddle by how far it moves, from wherever
 * it touched (the game, beside it or the strip below), like a trackpad, so it never hides the paddle
 * or the ball coming back. Pressing launches.
 */
function onPointer(event: PointerEvent) {
  if (event.type === 'pointerup' || event.type === 'pointercancel') {
    if (drag?.pointer === event.pointerId) drag = undefined
    return
  }
  if (state.value === 'over') return
  const x = screen.toScreen(event.clientX, event.clientY).x
  if (event.pointerType === 'mouse') movePaddle(x)
  else if (event.type === 'pointerdown') {
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    drag = { pointer: event.pointerId, finger: x, from: paddle }
  } else if (drag?.pointer === event.pointerId) movePaddle(drag.from + (x - drag.finger) * 1.3)
  if (event.type === 'pointerdown') launch()
}

const KEYS: Record<string, 'left' | 'right'> = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' }
function onKey(event: KeyboardEvent) {
  if (editing.value) return
  if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
  const side = KEYS[event.key]
  if (side) {
    event.preventDefault()
    held[side] = event.type === 'keydown'
    if (state.value === 'ready' && event.type === 'keydown') {
      // Before the launch the paddle moves in steps, carrying the ball.
      movePaddle(paddle + (side === 'right' ? 6 : -6))
    }
  } else if ((event.key === ' ' || event.key === 'ArrowUp') && event.type === 'keydown') {
    event.preventDefault()
    launch()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
})
</script>

<template>
  <div class="grid justify-items-center gap-2" data-breaker>
    <div class="flex w-full items-baseline gap-3 text-sm">
      <span class="mr-auto font-mono tracking-widest" v-tooltip="t('games.breaker.lives', { count: lives })" :aria-label="t('games.breaker.lives', { count: lives })" data-lives>
        <span v-for="life in LIVES" :key="life" :class="life <= lives ? 'text-primary' : 'text-muted-foreground/40'">■</span>
      </span>
      <span class="text-xs text-muted-foreground">{{ t('games.breaker.bricksLeft', { count: bricks.filter((brick) => brick.hits > 0).length, total }) }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(4, '0') }}</span>
    </div>
    <div v-if="editing" class="grid w-full max-w-sm gap-3" data-editor>
      <p class="m-0 text-sm text-muted-foreground">{{ t('games.breaker.editHint') }}</p>
      <div class="grid gap-1 border-2 border-foreground/80 bg-card p-2 shadow-[4px_4px_0_var(--hard-shadow)]">
        <div v-for="(byte, row) in draft" :key="row" class="flex items-center gap-1">
          <button
            v-for="col in 8"
            :key="col"
            type="button"
            class="h-6 min-w-0 flex-1 border-2 transition"
            :class="byte & (0x80 >> (col - 1)) ? 'border-black/60' : 'border-dashed border-foreground/20 bg-transparent'"
            :style="byte & (0x80 >> (col - 1)) ? { background: ROW_COLORS[row % ROW_COLORS.length] } : undefined"
            :aria-pressed="!!(byte & (0x80 >> (col - 1)))"
            :aria-label="t('games.breaker.brick', { row: row + 1, column: col })"
            :data-edit="`${row}-${col - 1}`"
            @click="toggle(row, col - 1)"
          />
          <span class="w-20 shrink-0 text-right font-mono text-[10px] text-muted-foreground">{{ byte.toString(2).padStart(8, '0') }}</span>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm text-muted-foreground">{{ t('games.code') }}</span>
        <code class="border-2 border-foreground/40 bg-card px-2 py-1 font-mono text-sm font-bold" data-wall-code>{{ draftEmpty ? '—' : draftCode }}</code>
        <button type="button" class="h-8 border-2 border-foreground/70 px-2 text-sm font-bold disabled:opacity-40" :disabled="draftEmpty" @click="copyCode">{{ copied ? t('games.breaker.copied') : t('games.breaker.copy') }}</button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="h-9 border-2 border-foreground/80 bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-40" :disabled="draftEmpty" data-play-wall @click="playCode?.(draftCode)">▶ {{ t('games.breaker.playWall') }}</button>
        <button type="button" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="draft = draft.map(() => 0)">{{ t('games.breaker.clear') }}</button>
        <button type="button" class="ml-auto h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="editing = false; screen.fit()">{{ t('games.breaker.back') }}</button>
      </div>
    </div>
    <!-- The whole width and, on a touch screen, a strip below take a finger, so the thumb can steer without hiding the paddle. -->
    <div
      v-show="!editing"
      class="relative grid w-full touch-none place-items-center gap-1 select-none"
      data-breaker-pad
      @pointerdown.prevent="onPointer"
      @pointermove="onPointer"
      @pointerup="onPointer"
      @pointercancel="onPointer"
    >
      <canvas
        ref="canvas"
        class="block touch-none border-2 border-foreground/80 select-none shadow-[4px_4px_0_var(--hard-shadow)]"
        :aria-label="t('games.breaker.name')"
      />
      <div v-if="touch" class="pointer-events-none grid h-12 w-full place-items-center border-2 border-dashed border-foreground/25 font-mono text-xs text-muted-foreground" aria-hidden="true">◀ {{ t('games.swarm.slide') }} ▶</div>
      <p v-if="state === 'ready'" class="pointer-events-none absolute bottom-[22%] m-0 bg-card/80 px-2 font-mono text-sm font-bold" data-ready>{{ t('games.breaker.start') }}</p>
    </div>
    <button
      v-if="!editing && state === 'ready' && !score && lives === LIVES"
      type="button"
      class="h-8 border-2 border-foreground/60 px-3 text-sm font-bold hover:border-primary hover:text-primary"
      data-edit-wall
      @click="editing = true"
    >✎ {{ t('games.breaker.edit') }}</button>
  </div>
</template>
