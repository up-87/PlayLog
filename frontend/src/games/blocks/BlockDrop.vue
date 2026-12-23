<script setup lang="ts">
import { sfx } from '../audio'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame, useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { Random } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { Bag, cellsOf, dropped, emptyWell, fallMs, fits, HIDDEN, HEIGHT, LINE_POINTS, lock, RULES, spawn, turned, WIDTH, withGarbage, type Piece, type Shape, type Well } from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
const random = new Random(props.seed, `blocks|${props.level}`)
const bag = new Bag(random)
const CELL = 8
const SIDE = 38
const canvas = ref<HTMLCanvasElement | null>(null)
const state = ref<'ready' | 'playing' | 'over'>('ready')
const score = ref(0)
const lines = ref(0)
const speed = ref(rules.startLevel)
const best = bestScore(`playlog.blocks.best.${props.level}`)
const bestShown = ref(best.get())

let well: Well = withGarbage(emptyWell(), rules.garbage, random)
let piece: Piece = spawn(bag.next())
let held: Shape | undefined
let heldThisTurn = false
/** Rows just cleared, flashing before they go; the game waits meanwhile. */
let flashing: number[] = []
let flashLeft = 0
let fallDue = 0
let lockLeft = -1
let lockResets = 0
let frame = 0
let last = 0

/** Each shape its colour: bright chips on a dark board. */
const COLORS: Record<Shape | 'G', [string, string]> = {
  I: ['#3ee0ff', '#1b8fb0'], O: ['#ffd23f', '#b38b00'], T: ['#c06bff', '#7a2fb8'], S: ['#4ee36b', '#21913a'],
  Z: ['#ff5a5a', '#b02424'], J: ['#4f7dff', '#2343b0'], L: ['#ff9b3d', '#b45d0f'], G: ['#8b8678', '#55524a'],
}

function start() {
  if (state.value !== 'ready') return
  state.value = 'playing'
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

function settle() {
  const result = lock(well, piece)
  well = result.well
  heldThisTurn = false
  lockLeft = -1
  lockResets = 0
  if (result.topOut) return gameOver()
  if (!result.cleared.length) sfx('place')
  if (result.cleared.length) {
    flashing = result.cleared
    flashLeft = 220
    score.value += LINE_POINTS[result.cleared.length]! * speed.value
    lines.value += result.cleared.length
    sfx(result.cleared.length === 4 ? 'item' : 'clear')
    speed.value = Math.max(speed.value, rules.startLevel + Math.floor(lines.value / 10))
  }
  next(bag.next())
}

function next(shape: Shape) {
  piece = spawn(shape)
  if (!fits(well, piece)) gameOver()
}

function gameOver() {
  state.value = 'over'
  if (best.offer(score.value)) bestShown.value = score.value
  screen.draw()
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score: score.value }), 900)
}

function tick(now: number) {
  const elapsed = Math.min(now - last, 100)
  last = now
  if (state.value !== 'playing') return
  // On hold behind the title: nothing moves until the game goes on.
  if (paused.value) { frame = requestAnimationFrame(tick); return }
  if (flashLeft > 0) {
    flashLeft -= elapsed
    if (flashLeft <= 0) flashing = []
  } else {
    const grounded = !fits(well, { ...piece, y: piece.y + 1 })
    if (grounded) {
      if (lockLeft < 0) lockLeft = 500
      lockLeft -= elapsed
      if (lockLeft <= 0) settle()
    } else {
      lockLeft = -1
      fallDue += elapsed
      const every = fallMs(speed.value)
      while (fallDue >= every && fits(well, { ...piece, y: piece.y + 1 })) {
        fallDue -= every
        piece = { ...piece, y: piece.y + 1 }
      }
    }
  }
  screen.draw()
  if (state.value === 'playing') frame = requestAnimationFrame(tick)
}

/** A move made on the ground starts its moment before locking again, a few times at most. */
function moved(next: Piece | undefined) {
  if (!next || state.value !== 'playing' || flashLeft > 0) return false
  piece = next
  if (lockLeft >= 0 && lockResets < 15) {
    lockLeft = 500
    lockResets++
  }
  screen.draw()
  return true
}

const shift = (dx: number) => moved(fits(well, { ...piece, x: piece.x + dx }) ? { ...piece, x: piece.x + dx } : undefined)
const rotate = (by: 1 | -1) => moved(turned(well, piece, by)) && sfx('tick')
function softDrop() {
  if (moved(fits(well, { ...piece, y: piece.y + 1 }) ? { ...piece, y: piece.y + 1 } : undefined)) {
    score.value += 1
    fallDue = 0
  }
}
function hardDrop() {
  if (state.value !== 'playing' || flashLeft > 0) return
  const landed = dropped(well, piece)
  score.value += 2 * (landed.y - piece.y)
  piece = landed
  settle()
}
function hold() {
  if (state.value !== 'playing' || heldThisTurn || flashLeft > 0) return
  const before = held
  held = piece.shape
  heldThisTurn = true
  lockLeft = -1
  sfx('flip')
  next(before ?? bag.next())
}

function act(action: 'left' | 'right' | 'down' | 'cw' | 'ccw' | 'drop' | 'hold') {
  if (state.value === 'ready') return start()
  if (action === 'left') shift(-1)
  else if (action === 'right') shift(1)
  else if (action === 'down') softDrop()
  else if (action === 'cw') rotate(1)
  else if (action === 'ccw') rotate(-1)
  else if (action === 'drop') hardDrop()
  else hold()
}

const KEYS: Record<string, Parameters<typeof act>[0]> = {
  ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowDown: 'down', s: 'down', S: 'down',
  ArrowUp: 'cw', w: 'cw', W: 'cw', x: 'cw', X: 'cw', z: 'ccw', Z: 'ccw', y: 'ccw', Y: 'ccw', ' ': 'drop', c: 'hold', C: 'hold', Shift: 'hold',
}
function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const action = KEYS[event.key]
  if (!action) return
  event.preventDefault()
  act(action)
}

/**
 * A finger on the well: sliding sideways moves a column for each column slid, sliding down drops
 * a row at a time, a quick flick down drops at once; a tap turns.
 */
let touch: { id: number; x: number; y: number; at: number; cols: number; rows: number; moved: boolean } | undefined
function cellPixels() {
  const box = canvas.value!.getBoundingClientRect()
  return (box.width / (WIDTH * CELL + SIDE)) * CELL
}
function onDown(event: PointerEvent) {
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  touch = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(), cols: 0, rows: 0, moved: false }
}
function onMove(event: PointerEvent) {
  if (!touch || touch.id !== event.pointerId || state.value !== 'playing') return
  const size = cellPixels()
  const cols = Math.trunc((event.clientX - touch.x) / size)
  while (touch.cols < cols) { shift(1); touch.cols++; touch.moved = true }
  while (touch.cols > cols) { shift(-1); touch.cols--; touch.moved = true }
  const rows = Math.trunc((event.clientY - touch.y) / size)
  while (touch.rows < rows) { softDrop(); touch.rows++; touch.moved = true }
}
function onUp(event: PointerEvent) {
  if (!touch || touch.id !== event.pointerId) return
  const dy = event.clientY - touch.y
  const quick = performance.now() - touch.at < 250
  if (!touch.moved && Math.abs(dy) < 12 && Math.abs(event.clientX - touch.x) < 12) act('cw')
  else if (quick && dy > 50 && Math.abs(dy) > Math.abs(event.clientX - touch.x) * 1.5) hardDrop()
  touch = undefined
}

function block(context: CanvasRenderingContext2D, x: number, y: number, kind: Shape | 'G', alpha = 1) {
  const [light, dark] = COLORS[kind]
  context.globalAlpha = alpha
  context.fillStyle = dark
  context.fillRect(x, y, CELL, CELL)
  context.fillStyle = light
  context.fillRect(x, y, CELL - 1, CELL - 1)
  context.fillStyle = 'rgba(255,255,255,0.55)'
  context.fillRect(x + 1, y + 1, 2, 1)
  context.fillRect(x + 1, y + 1, 1, 2)
  context.globalAlpha = 1
}

function mini(context: CanvasRenderingContext2D, shape: Shape, left: number, top: number) {
  const cells = cellsOf({ shape, turn: 0, x: 0, y: 0 })
  const minX = Math.min(...cells.map(([x]) => x))
  const maxX = Math.max(...cells.map(([x]) => x))
  const minY = Math.min(...cells.map(([, y]) => y))
  const maxY = Math.max(...cells.map(([, y]) => y))
  const size = 6
  const offX = left + (30 - (maxX - minX + 1) * size) / 2
  const offY = top + (16 - (maxY - minY + 1) * size) / 2
  const [light, dark] = COLORS[shape]
  for (const [x, y] of cells) {
    context.fillStyle = dark
    context.fillRect(offX + (x - minX) * size, offY + (y - minY) * size, size, size)
    context.fillStyle = light
    context.fillRect(offX + (x - minX) * size, offY + (y - minY) * size, size - 1, size - 1)
  }
}

function paint(context: CanvasRenderingContext2D) {
  const w = WIDTH * CELL
  context.fillStyle = '#10131a'
  context.fillRect(0, 0, w + SIDE, HEIGHT * CELL)
  context.fillStyle = 'rgba(120, 160, 255, 0.07)'
  for (let x = 1; x < WIDTH; x++) context.fillRect(x * CELL, 0, 1, HEIGHT * CELL)
  for (let y = HIDDEN; y < HEIGHT + HIDDEN; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const kind = well[y]![x]
      if (kind) block(context, x * CELL, (y - HIDDEN) * CELL, kind)
    }
    if (flashing.includes(y)) {
      context.fillStyle = Math.floor(flashLeft / 55) % 2 ? '#ffffff' : '#ffd23f'
      context.fillRect(0, (y - HIDDEN) * CELL, w, CELL)
    }
  }
  if (state.value !== 'over' && flashLeft <= 0) {
    // Where it lands, faintly, then the shape itself.
    for (const [x, y] of cellsOf(dropped(well, piece))) if (y >= HIDDEN) block(context, x * CELL, (y - HIDDEN) * CELL, piece.shape, 0.22)
    for (const [x, y] of cellsOf(piece)) if (y >= HIDDEN) block(context, x * CELL, (y - HIDDEN) * CELL, piece.shape)
  }
  if (state.value === 'over') {
    context.fillStyle = 'rgba(0,0,0,0.55)'
    context.fillRect(0, 0, w, HEIGHT * CELL)
  }
  // The side: what is held, and the next three.
  context.fillStyle = '#1b2030'
  context.fillRect(w, 0, SIDE, HEIGHT * CELL)
  context.fillStyle = '#ffd23f'
  context.fillRect(w, 0, 1, HEIGHT * CELL)
  context.font = 'bold 6px ui-monospace, monospace'
  context.textAlign = 'center'
  context.fillStyle = '#9aa3b8'
  context.fillText('HOLD', w + SIDE / 2, 9)
  if (held) {
    context.globalAlpha = heldThisTurn ? 0.4 : 1
    mini(context, held, w + 4, 12)
    context.globalAlpha = 1
  }
  context.fillStyle = '#9aa3b8'
  context.fillText('NEXT', w + SIDE / 2, 42)
  bag.peek(3).forEach((shape, index) => mini(context, shape, w + 4, 46 + index * 20))
}

const screen = usePixelScreen(canvas, WIDTH * CELL + SIDE, HEIGHT * CELL, () => (touchScreen.value ? 110 : 40), paint)
/** The buttons under the well, while it is played by touch. */
const touchScreen = useTouchScreen()
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})

const BUTTONS = [
  { action: 'ccw', label: '⟲' }, { action: 'left', label: '◀' }, { action: 'down', label: '▼' },
  { action: 'right', label: '▶' }, { action: 'cw', label: '⟳' }, { action: 'hold', label: '⇄' }, { action: 'drop', label: '⤓' },
] as const
</script>

<template>
  <div class="grid justify-items-center gap-2" data-blocks>
    <div class="flex w-full items-baseline gap-3 font-mono text-xs text-muted-foreground">
      <span data-lines>{{ t('games.blocks.lines', { count: lines }) }}</span>
      <span data-speed>{{ t('games.blocks.speed', { level: speed }) }}</span>
      <span class="ml-auto" data-best>{{ t('games.blocks.best', { score: bestShown }) }}</span>
      <span class="text-lg font-black text-foreground tabular-nums" data-score>{{ String(score).padStart(6, '0') }}</span>
    </div>
    <div class="relative grid w-full touch-none place-items-center select-none" data-blocks-pad @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="touch = undefined">
      <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.blocks.name')" />
      <p v-if="state === 'ready'" class="pointer-events-none absolute top-[40%] m-0 bg-card/85 px-2 font-mono text-sm font-bold" data-ready>{{ t('games.blocks.start') }}</p>
    </div>
    <div v-if="touchScreen" class="grid w-full max-w-sm grid-cols-7 gap-1">
      <button v-for="button in BUTTONS" :key="button.action" type="button" class="h-11 touch-manipulation border-2 border-foreground/70 bg-card text-lg font-black active:bg-primary" :aria-label="t(`games.blocks.keys.${button.action}`)" :data-key="button.action" @click="act(button.action)">{{ button.label }}</button>
    </div>
  </div>
</template>
