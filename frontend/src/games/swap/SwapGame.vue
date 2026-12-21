<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame, reducedMotion } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { adjacent, canSwap, collapse, findMove, newGame, resolve, settle, SIZE, swap, type Cell, type Piece, type Special, type Step } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const T = 16
const W = SIZE * T
const game = newGame(props.seed, props.level)
const hud = ref({ score: 0, moves: game.moves, chain: 0 })
const best = bestScore(`playlog.swap.best.${props.level}`)
const bestShown = ref(best.get())
const canvas = ref<HTMLCanvasElement | null>(null)
const progress = computed(() => Math.min(1, hud.value.score / game.target))
const quick = reducedMotion()

// ---- Sprites: each colour its own shape, so they are told apart without their colour ----

const PALETTE: [string, string, string][] = [
  ['#ff4a5a', '#8c1426', '#ffc2c8'], // red ball
  ['#ff9a2e', '#8a4300', '#ffe0b0'], // orange square
  ['#ffe03d', '#8a6d00', '#fffbd0'], // yellow drop
  ['#3ddc6a', '#0f6b2b', '#c8ffd6'], // green diamond
  ['#3fa2ff', '#0d3f87', '#cfe8ff'], // blue oval
  ['#b45cff', '#4b1487', '#ecd4ff'], // purple heart
]
const S = 12
const SHAPES: ((u: number, v: number) => boolean)[] = [
  (u, v) => u * u + v * v <= 0.95,
  (u, v) => Math.max(Math.abs(u), Math.abs(v)) <= 0.82 && Math.abs(u) + Math.abs(v) <= 1.45,
  (u, v) => v <= 0.9 && (v > 0.15 ? u * u + (v - 0.3) ** 2 <= 0.36 + 0.02 : Math.abs(u) <= ((v + 1) / 1.15) * 0.62),
  (u, v) => Math.abs(u) + Math.abs(v) * 0.95 <= 1,
  (u, v) => u * u + (v / 0.68) ** 2 <= 1,
  (u, v) => {
    const x = u * 1.25
    const y = -v * 1.25 + 0.3
    return (x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0
  },
]

/** A sweet drawn once into a little canvas: its colour, and what special it is. */
function render(color: number, special?: Special): HTMLCanvasElement {
  // A bomb whose special is spent (set off with its partner) still looks like one as it goes.
  if (color < 0) special = 'bomb'
  const art = document.createElement('canvas')
  art.width = S
  art.height = S
  const context = art.getContext('2d')!
  const inShape = (i: number, j: number) => i >= 0 && j >= 0 && i < S && j < S && (special === 'bomb' ? SHAPES[0]! : SHAPES[color]!)((i + 0.5) / (S / 2) - 1, (j + 0.5) / (S / 2) - 1)
  const [main, dark, light] = special === 'bomb' ? ['#5a3420', '#22120a', '#9a6440'] : PALETTE[color]!
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      if (!inShape(i, j)) continue
      const edge = !inShape(i - 1, j) || !inShape(i + 1, j) || !inShape(i, j - 1) || !inShape(i, j + 1)
      let fill = edge ? dark : main
      if (!edge && i + j < 8 && inShape(i - 2, j - 2) && !inShape(i - 3, j - 3)) fill = light
      if (special === 'row' && !edge && (j === 4 || j === 7)) fill = '#fffdf4'
      if (special === 'col' && !edge && (i === 4 || i === 7)) fill = '#fffdf4'
      if (special === 'wrap' && edge) fill = '#fffdf4'
      if (special === 'bomb' && !edge && (i * 7 + j * 5) % 6 === 0) fill = PALETTE[(i + j) % PALETTE.length]![0]
      context.fillStyle = fill
      context.fillRect(i, j, 1, 1)
    }
  }
  return art
}
const sprites = new Map<string, HTMLCanvasElement>()
function spriteOf(piece: Piece) {
  const name = `${piece.color}:${piece.special ?? ''}`
  let art = sprites.get(name)
  if (!art) sprites.set(name, (art = render(piece.color, piece.special)))
  return art
}

// ---- Where each sweet is drawn, which follows where it is on the board ----

type Shown = { x: number; y: number; vy: number; grow: number }
const shown = new Map<number, Shown>()
type Pop = { piece: Piece; x: number; y: number; age: number }
let pops: Pop[] = []
type Blast = { cell: Cell; special: Special; color: number; age: number }
let blasts: Blast[] = []
let waiters: { done: () => boolean; resolve: () => void }[] = []
let busy = false
let ended = false
const selected = ref<Cell>()
const cursor = ref<Cell>({ x: 3, y: 3 })
let idleSince = performance.now()
let hint: [Cell, Cell] | undefined
let frame = 0
let last = 0
let clock = 0

const GRAVITY = 60
const SLIDE = quick ? 30 : 11

function animate(dt: number) {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const piece = game.board[y]![x]
      if (!piece) continue
      let at = shown.get(piece.id)
      if (!at) shown.set(piece.id, (at = { x, y, vy: 0, grow: 1 }))
      at.grow = Math.min(1, at.grow + dt * 5)
      const dx = x - at.x
      at.x = Math.abs(dx) <= SLIDE * dt ? x : at.x + Math.sign(dx) * SLIDE * dt
      if (at.y < y) {
        at.vy += GRAVITY * dt * (quick ? 3 : 1)
        at.y = Math.min(y, at.y + at.vy * dt)
        if (at.y === y) at.vy = 0
      } else if (at.y > y) at.y = Math.max(y, at.y - SLIDE * dt)
    }
  }
  for (const pop of pops) pop.age += dt
  pops = pops.filter(pop => pop.age < 0.35)
  for (const blast of blasts) blast.age += dt
  blasts = blasts.filter(blast => blast.age < 0.45)
}

function settled() {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const piece = game.board[y]![x]
      const at = piece && shown.get(piece.id)
      if (piece && (!at || at.x !== x || at.y !== y)) return false
    }
  }
  return true
}

function until(done: () => boolean) {
  return new Promise<void>(resolve => waiters.push({ done, resolve }))
}
function wait(seconds: number) {
  const end = clock + (quick ? seconds / 3 : seconds)
  return until(() => clock >= end)
}

/** Shows a round of clearing: the sweets popping, the specials going off, the new ones growing in. */
function show(step: Step) {
  for (const { cell, piece } of step.cleared) {
    pops.push({ piece, x: cell.x, y: cell.y, age: 0 })
    shown.delete(piece.id)
  }
  for (const { cell, piece } of step.made) shown.set(piece.id, { x: cell.x, y: cell.y, vy: 0, grow: 0 })
  for (const blast of step.blasts) blasts.push({ ...blast, age: 0 })
  hud.value = { ...hud.value, score: game.score }
}

async function fall() {
  for (const drop of collapse(game)) if (drop.from < 0) shown.set(drop.piece.id, { x: drop.x, y: drop.from, vy: 0, grow: 1 })
  await until(settled)
}

function swapBoard(a: Cell, b: Cell) {
  const held = game.board[a.y]![a.x]!
  game.board[a.y]![a.x] = game.board[b.y]![b.x]!
  game.board[b.y]![b.x] = held
}

/** Plays moving the sweet at [a] onto [b], with everything that follows, one step after another. */
async function attempt(a: Cell, b: Cell) {
  if (busy || ended || !adjacent(a, b) || b.x < 0 || b.y < 0 || b.x >= SIZE || b.y >= SIZE) return
  busy = true
  selected.value = undefined
  hint = undefined
  if (!canSwap(game.board, a, b)) {
    // Tried and slid back.
    swapBoard(a, b)
    await until(settled)
    swapBoard(a, b)
    await until(settled)
  } else {
    const done = swap(game, a, b)
    hud.value = { ...hud.value, moves: game.moves }
    await until(settled)
    let chain = 1
    if (done && done.combo) {
      show(done.combo)
      await wait(0.3)
      await fall()
      chain = 2
    }
    for (let step = resolve(game, chain, [b, a]); step; step = resolve(game, ++chain)) {
      hud.value = { ...hud.value, chain }
      show(step)
      await wait(0.22)
      await fall()
    }
    hud.value = { ...hud.value, chain: 0 }
    settle(game)
    await until(settled)
    if (game.over) finish()
  }
  idleSince = performance.now()
  busy = false
}

function finish() {
  ended = true
  if (best.offer(game.score)) bestShown.value = game.score
  window.setTimeout(() => emit('finished', { outcome: game.over === 'WON' ? 'WON' : 'LOST', score: game.score }), 900)
}

function tick(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  if (!paused.value) {
    clock += dt
    animate(dt)
    const ready = waiters.filter(waiter => waiter.done())
    waiters = waiters.filter(waiter => !ready.includes(waiter))
    for (const waiter of ready) waiter.resolve()
    if (!busy && !ended && !hint && now - idleSince > 6000) hint = findMove(game.board)
  } else idleSince = now
  screen.draw()
  frame = requestAnimationFrame(tick)
}

// ---- Input: drag a sweet onto its neighbour, or tap one and then the other ----

let drag: { cell: Cell; x: number; y: number } | undefined
/** Whether the keys were used last, so the cursor is shown. */
let keyed = false

function cellAt(event: PointerEvent): Cell | undefined {
  const at = screen.toScreen(event.clientX, event.clientY)
  const cell = { x: Math.floor(at.x / T), y: Math.floor(at.y / T) }
  return cell.x >= 0 && cell.y >= 0 && cell.x < SIZE && cell.y < SIZE ? cell : undefined
}

function down(event: PointerEvent) {
  const cell = cellAt(event)
  keyed = false
  if (!cell || busy) return
  const at = screen.toScreen(event.clientX, event.clientY)
  drag = { cell, x: at.x, y: at.y }
  ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
}
function move(event: PointerEvent) {
  if (!drag) return
  const at = screen.toScreen(event.clientX, event.clientY)
  const dx = at.x - drag.x
  const dy = at.y - drag.y
  if (Math.max(Math.abs(dx), Math.abs(dy)) < T * 0.45) return
  const from = drag.cell
  drag = undefined
  void attempt(from, Math.abs(dx) > Math.abs(dy) ? { x: from.x + Math.sign(dx), y: from.y } : { x: from.x, y: from.y + Math.sign(dy) })
}
function up() {
  if (!drag) return
  const cell = drag.cell
  drag = undefined
  cursor.value = cell
  const chosen = selected.value
  if (chosen && adjacent(chosen, cell)) void attempt(chosen, cell)
  else selected.value = chosen && chosen.x === cell.x && chosen.y === cell.y ? undefined : cell
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  keyed = true
  const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const stepBy = steps[event.key]
  if (stepBy) {
    const next = { x: cursor.value.x + stepBy[0], y: cursor.value.y + stepBy[1] }
    if (selected.value) void attempt(selected.value, next)
    else if (next.x >= 0 && next.y >= 0 && next.x < SIZE && next.y < SIZE) cursor.value = next
  } else if (event.key === ' ' || event.key === 'Enter') selected.value = selected.value ? undefined : { ...cursor.value }
  else if (event.key === 'Escape') selected.value = undefined
  else return
  event.preventDefault()
}

// ---- Drawing ----

function paint(context: CanvasRenderingContext2D) {
  context.imageSmoothingEnabled = false
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      context.fillStyle = (x + y) % 2 ? '#2a1d3d' : '#33254a'
      context.fillRect(x * T, y * T, T, T)
    }
  }
  const mark = (cell: Cell, color: string) => {
    context.strokeStyle = color
    context.strokeRect(cell.x * T + 0.5, cell.y * T + 0.5, T - 1, T - 1)
  }
  if (selected.value) {
    context.fillStyle = 'rgba(255, 210, 63, 0.25)'
    context.fillRect(selected.value.x * T, selected.value.y * T, T, T)
  }
  const wiggle = new Map<string, number>()
  if (hint) for (const cell of hint) wiggle.set(`${cell.x},${cell.y}`, Math.round(Math.sin(clock * 14)))
  context.save()
  context.beginPath()
  context.rect(0, 0, W, W)
  context.clip()
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const piece = game.board[y]![x]
      const at = piece && shown.get(piece.id)
      if (!piece || !at) continue
      const size = Math.max(1, Math.round(S * at.grow))
      const shake = wiggle.get(`${x},${y}`) ?? 0
      const left = Math.round(at.x * T + (T - size) / 2) + shake
      const top = Math.round(at.y * T + (T - size) / 2)
      if (piece.special === 'bomb' || piece.special === 'wrap') {
        // A glow that comes and goes.
        context.fillStyle = `rgba(255, 253, 244, ${0.12 + 0.1 * Math.sin(clock * 6 + piece.id)})`
        context.fillRect(Math.round(at.x * T) + 1, Math.round(at.y * T) + 1, T - 2, T - 2)
      }
      context.drawImage(spriteOf(piece), left, top, size, size)
    }
  }
  for (const pop of pops) {
    const share = pop.age / 0.35
    const size = Math.max(1, Math.round(S * (1 - share)))
    const cx = pop.x * T + T / 2
    const cy = pop.y * T + T / 2
    context.drawImage(spriteOf(pop.piece), Math.round(cx - size / 2), Math.round(cy - size / 2), size, size)
    context.fillStyle = pop.piece.color >= 0 ? PALETTE[pop.piece.color]![2] : '#fffdf4'
    const spread = 3 + share * 9
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.4], [0, 1.4]] as const) context.fillRect(Math.round(cx + dx * spread), Math.round(cy + dy * spread), 1, 1)
  }
  for (const blast of blasts) {
    const fade = 1 - blast.age / 0.45
    context.fillStyle = `rgba(255, 253, 244, ${fade * 0.8})`
    const { x, y } = blast.cell
    if (blast.special === 'row') context.fillRect(0, y * T + T / 2 - 2 * fade, W, 4 * fade + 1)
    else if (blast.special === 'col') context.fillRect(x * T + T / 2 - 2 * fade, 0, 4 * fade + 1, W)
    else if (blast.special === 'wrap') {
      const reachOut = (1 + (1 - fade) * 1.5) * T
      context.strokeStyle = `rgba(255, 253, 244, ${fade})`
      context.lineWidth = 2
      context.strokeRect(x * T + T / 2 - reachOut, y * T + T / 2 - reachOut, reachOut * 2, reachOut * 2)
      context.lineWidth = 1
    } else {
      context.fillStyle = `rgba(255, 253, 244, ${fade * 0.45})`
      context.fillRect(0, 0, W, W)
    }
  }
  context.restore()
  if (!selected.value && keyed) mark(cursor.value, 'rgba(255, 253, 244, 0.6)')
  if (selected.value) mark(selected.value, '#ffd23f')
}

const screen = usePixelScreen(canvas, W, W, 150, paint)
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="mx-auto grid w-full max-w-xl justify-items-center gap-2" data-swap>
    <div class="flex w-full items-center gap-3 font-mono text-sm font-black">
      <span class="flex items-center gap-1" :class="hud.moves <= 5 ? 'text-destructive' : ''" data-moves>👆 {{ hud.moves }}</span>
      <div class="relative h-3 flex-1 border-2 border-foreground/80 bg-card" :title="t('games.swap.target', { score: game.target })" data-progress>
        <div class="h-full bg-primary transition-[width]" :style="{ width: `${progress * 100}%` }" />
        <span class="absolute -top-0.5 right-0.5 text-[0.6rem] leading-none">{{ progress >= 1 ? '★' : '☆' }}</span>
      </div>
      <span class="text-lg tabular-nums" data-score>{{ String(hud.score).padStart(5, '0') }}</span>
    </div>
    <div class="relative flex w-full justify-center">
      <canvas ref="canvas" tabindex="0" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)] outline-none" :aria-label="t('games.swap.name')" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="drag = undefined" />
      <span v-if="hud.chain > 1" :key="hud.chain" class="swap-chain pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 border-2 border-foreground/80 bg-primary px-2 font-mono text-xl font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-chain>×{{ hud.chain }}</span>
    </div>
    <div class="flex w-full justify-between font-mono text-xs text-muted-foreground">
      <span>{{ t('games.swap.target', { score: game.target }) }}</span>
      <span data-best>{{ t('games.swap.best', { score: bestShown }) }}</span>
    </div>
  </div>
</template>

<style scoped>
.swap-chain {
  animation: swap-chain 0.4s ease-out;
}
@keyframes swap-chain {
  from {
    transform: translate(-50%, 0.5rem) scale(1.4);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .swap-chain {
    animation: none;
  }
}
</style>
