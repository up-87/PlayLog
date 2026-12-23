<script setup lang="ts">
import { sfx } from '../audio'
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, swipeHandlers, useDirectionKeys, type Direction } from '../controls'
import { sprite, usePixelScreen } from '../pixels'
import { Random } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { GOLD_STEPS, newWorm, OPPOSITE, RULES, SIZE, speedOf, step, type Worm } from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
const random = new Random(props.seed, `worm|${props.level}`)
const CELL = 8
const canvas = ref<HTMLCanvasElement | null>(null)
const state = ref<'ready' | 'playing' | 'over'>('ready')
let worm: Worm = newWorm(props.level, random)
const score = ref(0)
const length = ref(worm.body.length)
const best = bestScore(`playlog.worm.best.${props.level}`)
const bestShown = ref(best.get())
/** Turns asked for, taken one a step, so two quick ones in a row both count. */
const queue: Direction[] = []
let frame = 0
let last = 0
let due = 0
let blink = 0

function turn(direction: Direction) {
  if (state.value === 'over') return
  const after = queue.at(-1) ?? worm.heading
  if (direction !== after && direction !== OPPOSITE[after] && queue.length < 3) queue.push(direction)
  start()
}

function start() {
  if (state.value !== 'ready') return
  state.value = 'playing'
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

function tick(now: number) {
  // On hold behind the title: nothing moves until the game goes on.
  if (paused.value) { frame = requestAnimationFrame(tick); return }
  due += Math.min(now - last, 100)
  last = now
  blink += 1
  const every = 1000 / speedOf(worm, rules)
  while (due >= every && !worm.dead) {
    due -= every
    const eaten = worm.eaten
    worm = step(worm, queue.shift() ?? worm.heading, rules, random)
    if (worm.eaten > eaten) sfx('coin')
    if (worm.dead) sfx('hurt')
    score.value = worm.score
    length.value = worm.body.length
  }
  screen.draw()
  if (worm.dead) {
    state.value = 'over'
    if (best.offer(worm.score)) bestShown.value = worm.score
    window.setTimeout(() => emit('finished', { outcome: 'DONE', score: worm.score }), 900)
    return
  }
  frame = requestAnimationFrame(tick)
}

const EYES = ['o..o', 'o..o']
const PACKET = ['.oooo.', 'ooaaoo', 'oaooao', 'oooooo']
const GOLD = ['..aa..', '.aooa.', 'aoaaoa', 'aoaaoa', '.aooa.', '..aa..']

function paint(context: CanvasRenderingContext2D) {
  context.fillStyle = '#0c1610'
  context.fillRect(0, 0, SIZE * CELL, SIZE * CELL)
  // The board's traces, faint.
  context.fillStyle = 'rgba(80, 255, 160, 0.07)'
  for (let n = 0; n <= SIZE; n += 2) {
    context.fillRect(n * CELL, 0, 1, SIZE * CELL)
    context.fillRect(0, n * CELL, SIZE * CELL, 1)
  }
  if (!rules.wraps) {
    context.strokeStyle = '#ffd23f'
    context.strokeRect(0.5, 0.5, SIZE * CELL - 1, SIZE * CELL - 1)
  }
  for (const wall of worm.walls) {
    context.fillStyle = '#ff6a3d'
    context.fillRect(wall.x * CELL, wall.y * CELL, CELL, CELL)
    context.fillStyle = '#8a2a12'
    context.fillRect(wall.x * CELL, wall.y * CELL + 3, CELL, 1)
    context.fillRect(wall.x * CELL + 3, wall.y * CELL, 1, 3)
  }
  sprite(context, PACKET, worm.food.x * CELL + 1, worm.food.y * CELL + 2, { o: '#2f9bff', a: '#d8f0ff' })
  if (worm.gold && (worm.gold.left > GOLD_STEPS / 4 || blink % 8 < 5)) sprite(context, GOLD, worm.gold.x * CELL + 1, worm.gold.y * CELL + 1, { o: '#fff4c2', a: '#ffb000' })
  const dead = worm.dead && blink % 10 < 5
  worm.body.forEach((cell, index) => {
    const head = index === 0
    // From the bright head the body darkens towards the tail, in stripes of data.
    context.fillStyle = dead ? '#ff4f4f' : head ? '#ffe17a' : index % 2 ? '#ffd23f' : '#e5b400'
    context.fillRect(cell.x * CELL + 1, cell.y * CELL + 1, CELL - 2, CELL - 2)
    // Joined to the segment before it, so it reads as one worm.
    const before = worm.body[index - 1]
    if (before && Math.abs(before.x - cell.x) + Math.abs(before.y - cell.y) === 1) {
      context.fillRect(Math.min(before.x, cell.x) * CELL + (before.x === cell.x ? 1 : CELL - 1), Math.min(before.y, cell.y) * CELL + (before.y === cell.y ? 1 : CELL - 1), before.x === cell.x ? CELL - 2 : 2, before.y === cell.y ? CELL - 2 : 2)
    }
  })
  const head = worm.body[0]!
  const across = worm.heading === 'left' || worm.heading === 'right'
  context.save()
  context.translate(head.x * CELL + 2, head.y * CELL + 3)
  if (!across) {
    context.translate(4, -1)
    context.rotate(Math.PI / 2)
  }
  sprite(context, EYES, 0, 0, { o: '#14120c' })
  context.restore()
}

const screen = usePixelScreen(canvas, SIZE * CELL, SIZE * CELL, 88, paint)
const swipe = swipeHandlers(turn, () => start(), 16)
useDirectionKeys(turn, (event) => {
  if (event.key !== ' ') return false
  start()
  return true
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="grid justify-items-center gap-2" data-worm>
    <div class="flex w-full items-baseline gap-3 text-sm">
      <span class="mr-auto font-mono text-xs text-muted-foreground" data-length>{{ t('games.worm.length', { count: length }) }}</span>
      <span class="font-mono text-xs text-muted-foreground" data-best>{{ t('games.worm.best', { score: bestShown }) }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(4, '0') }}</span>
    </div>
    <div class="relative grid w-full touch-none place-items-center select-none" data-worm-pad v-on="swipe">
      <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.worm.name')" />
      <p v-if="state === 'ready'" class="pointer-events-none absolute bottom-[20%] m-0 bg-card/85 px-2 font-mono text-sm font-bold" data-ready>{{ t('games.worm.start') }}</p>
    </div>
  </div>
</template>
