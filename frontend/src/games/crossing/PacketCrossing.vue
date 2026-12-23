<script setup lang="ts">
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, swipeHandlers, useDirectionKeys, type Direction } from '../controls'
import { sprite, usePixelScreen } from '../pixels'
import { Random } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { COLS, CROSSING_POINTS, fate, layout, LIVES, placeOf, ROWS, STEP_POINTS, TIME, type Lane } from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const random = new Random(props.seed, `crossing|${props.level}`)
const CELL = 10
const canvas = ref<HTMLCanvasElement | null>(null)
const state = ref<'ready' | 'playing' | 'over'>('ready')
const score = ref(0)
const lives = ref(LIVES)
const stage = ref(0)
const timeLeft = ref(TIME)
const best = bestScore(`playlog.crossing.best.${props.level}`)
const bestShown = ref(best.get())

let lanes: Lane[] = layout(0, props.level, random)
let time = 0
let x = Math.floor(COLS / 2)
let row = 0
/** The highest row reached this crossing: each new one scores. */
let furthest = 0
/** A hop under way: from where, and how far along (0 to 1). */
let hop: { fromX: number; fromRow: number; left: number } | undefined
/** After being lost: what got it, the moment it is shown before the next try. */
let lost: { what: string; left: number } | undefined
/** The port reached: a moment of cheer before the next crossing. */
let arrived = 0
let facing: Direction = 'up'
let frame = 0
let last = 0
const HOP_MS = 90

function start() {
  if (state.value !== 'ready') return
  state.value = 'playing'
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

function move(direction: Direction) {
  start()
  if (state.value !== 'playing' || hop || lost || arrived) return
  facing = direction
  const toRow = row + (direction === 'up' ? 1 : direction === 'down' ? -1 : 0)
  // Off a stream, the packet lands square on a column again.
  const fromLane = lanes[row]!
  let toX = x + (direction === 'left' ? -1 : direction === 'right' ? 1 : 0)
  if (toRow !== row && fromLane.kind === 'stream' && lanes[toRow]?.kind !== 'stream') toX = Math.round(toX)
  if (toRow < 0 || toRow >= ROWS || toX < -0.4 || toX > COLS - 0.6) return
  hop = { fromX: x, fromRow: row, left: 1 }
  sfx('jump')
  x = toX
  row = toRow
}

function loseLife(what: string) {
  lost = { what, left: 1.1 }
  sfx(what === 'drowned' ? 'fall' : 'hurt')
  lives.value--
}

function tick(now: number) {
  const seconds = Math.min((now - last) / 1000, 0.05)
  last = now
  // On hold behind the title: nothing moves until the game goes on.
  if (paused.value) { frame = requestAnimationFrame(tick); return }
  time += seconds
  if (lost) {
    lost.left -= seconds
    if (lost.left <= 0) {
      lost = undefined
      if (lives.value <= 0) return gameOver()
      x = Math.floor(COLS / 2)
      row = 0
      timeLeft.value = TIME
    }
  } else if (arrived) {
    arrived -= seconds
    if (arrived <= 0) {
      arrived = 0
      stage.value++
      lanes = layout(stage.value, props.level, random)
      x = Math.floor(COLS / 2)
      row = 0
      furthest = 0
      timeLeft.value = TIME
    }
  } else {
    if (hop) {
      hop.left -= (seconds * 1000) / HOP_MS
      if (hop.left <= 0) {
        hop = undefined
        if (row > furthest) {
          score.value += STEP_POINTS * (row - furthest)
          furthest = row
        }
        if (row === ROWS - 1) {
          score.value += CROSSING_POINTS + Math.ceil(timeLeft.value) * 5
          arrived = 1.2
          sfx('item')
        }
      }
    }
    const lane = lanes[row]!
    // A frame carries the packet with it.
    if (!hop && lane.kind === 'stream') x += lane.speed * seconds
    if (!hop && !arrived) {
      const result = fate(lane, x, time)
      if (result !== 'ok') loseLife(result)
    }
    timeLeft.value = Math.max(0, timeLeft.value - seconds)
    if (timeLeft.value <= 0 && !lost && !arrived) loseLife('time')
  }
  screen.draw()
  if (state.value === 'playing') frame = requestAnimationFrame(tick)
}

function gameOver() {
  state.value = 'over'
  if (best.offer(score.value)) bestShown.value = score.value
  screen.draw()
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score: score.value }), 700)
}

const PACKET = ['..oooo..', '.oyyyyo.', 'oyyyyyyo', 'oyeyyeyo', 'oyyyyyyo', 'oyyrryyo', '.oyyyyo.', '..oooo..']
const SPLAT = ['o..o..o.', '.o.o.o..', '..ooo...', 'ooo.ooo.', '..ooo...', '.o.o.o..', 'o..o..o.', '........']
const CAR_COLORS = ['#ff5a5a', '#2f9bff', '#c06bff', '#ff9b3d']

function paint(context: CanvasRenderingContext2D) {
  const height = ROWS * CELL
  lanes.forEach((lane, index) => {
    const top = height - (index + 1) * CELL
    if (lane.kind === 'safe') {
      context.fillStyle = index === ROWS - 1 ? '#2b2410' : '#1e2a1e'
      context.fillRect(0, top, COLS * CELL, CELL)
      context.fillStyle = index === ROWS - 1 ? '#ffd23f' : '#2f4a2f'
      for (let c = 0; c < COLS; c += 2) context.fillRect(c * CELL + 4, top + 4, 2, 2)
    } else if (lane.kind === 'road') {
      context.fillStyle = '#23232b'
      context.fillRect(0, top, COLS * CELL, CELL)
      context.fillStyle = '#4a4a55'
      for (let c = 0; c < COLS; c++) context.fillRect(c * CELL + 2, top + CELL - 1, 5, 1)
    } else {
      context.fillStyle = '#0b2a4a'
      context.fillRect(0, top, COLS * CELL, CELL)
      // Bits flowing along the stream.
      context.fillStyle = '#1d5d93'
      const drift = (time * lane.speed * CELL) % (COLS * CELL)
      for (let c = 0; c < COLS + 1; c++) context.fillRect(((c * 23 + drift) % (COLS * CELL) + COLS * CELL) % (COLS * CELL), top + ((c * 7) % 8), 2, 1)
    }
    for (const thing of lane.things) {
      for (const shift of [0, -lane.period, lane.period]) {
        const left = (placeOf(lane, thing, time) + shift) * CELL
        if (left > COLS * CELL || left + thing.length * CELL < 0) continue
        const w = thing.length * CELL
        if (lane.kind === 'road') {
          const color = CAR_COLORS[thing.look]!
          context.fillStyle = '#000'
          context.fillRect(left + 1, top + 2, w - 2, CELL - 3)
          context.fillStyle = color
          context.fillRect(left + 1, top + 1, w - 2, CELL - 3)
          context.fillStyle = '#d8f0ff'
          const front = lane.speed > 0 ? left + w - 4 : left + 2
          context.fillRect(front, top + 2, 2, CELL - 5)
          context.fillStyle = '#14120c'
          context.fillRect(left + 2, top + CELL - 2, 2, 1)
          context.fillRect(left + w - 4, top + CELL - 2, 2, 1)
        } else {
          context.fillStyle = '#17803f'
          context.fillRect(left + 1, top + 1, w - 2, CELL - 2)
          context.fillStyle = '#4ee36b'
          context.fillRect(left + 1, top + 1, w - 2, 2)
          context.fillStyle = '#0c3d1c'
          for (let n = 1; n < thing.length; n++) context.fillRect(left + n * CELL, top + 3, 1, CELL - 5)
        }
      }
    }
  })
  // The port: an open socket at the top.
  context.fillStyle = '#ffd23f'
  context.fillRect(Math.floor(COLS / 2) * CELL - 6, 0, CELL + 12, 2)
  // The packet, mid-hop where it is hopping.
  let px = x
  let py = row
  let lift = 0
  if (hop) {
    const along = 1 - Math.max(0, hop.left)
    px = hop.fromX + (x - hop.fromX) * along
    py = hop.fromRow + (row - hop.fromRow) * along
    lift = Math.sin(along * Math.PI) * 2
  }
  const left = px * CELL + 1
  const top = height - (py + 1) * CELL + 1 - lift
  if (lost) sprite(context, SPLAT, left, top, { o: lost.what === 'drowned' ? '#7fd0ff' : '#ff5a5a' })
  else {
    context.save()
    context.translate(left + 4, top + 4)
    context.rotate({ up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[facing])
    sprite(context, PACKET, -4, -4, { o: '#14120c', y: '#ffd23f', e: '#14120c', r: '#ff6a3d' })
    context.restore()
  }
  if (arrived || lost || state.value === 'over') {
    context.fillStyle = 'rgba(0,0,0,0.5)'
    context.fillRect(0, height / 2 - 9, COLS * CELL, 16)
    context.fillStyle = arrived ? '#ffd23f' : '#ffffff'
    context.font = 'bold 8px ui-monospace, monospace'
    context.textAlign = 'center'
    context.fillText(arrived ? t('games.crossing.arrived') : state.value === 'over' ? 'GAME OVER' : t(`games.crossing.lost.${lost!.what}`), COLS * CELL / 2, height / 2 + 2)
  }
}

const screen = usePixelScreen(canvas, COLS * CELL, ROWS * CELL, 108, paint)
const swipe = swipeHandlers(move, () => move('up'), 18)
useDirectionKeys(move, (event) => {
  if (event.key !== ' ') return false
  move('up')
  return true
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="grid justify-items-center gap-2" data-crossing>
    <div class="flex w-full items-center gap-3 text-sm">
      <span class="font-mono tracking-widest" v-tooltip="t('games.crossing.lives', { count: lives })" :aria-label="t('games.crossing.lives', { count: lives })" data-lives>
        <span v-for="life in LIVES" :key="life" :class="life <= lives ? 'text-primary' : 'text-muted-foreground/40'">■</span>
      </span>
      <span class="font-mono text-xs text-muted-foreground" data-stage>{{ t('games.crossing.stage', { stage: stage + 1 }) }}</span>
      <span class="h-2 flex-1 border border-foreground/50" aria-hidden="true"><span class="block h-full transition-[width]" :class="timeLeft < 10 ? 'bg-destructive' : 'bg-primary'" :style="{ width: `${(timeLeft / TIME) * 100}%` }" /></span>
      <span class="font-mono text-xs text-muted-foreground" data-best>{{ t('games.crossing.best', { score: bestShown }) }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(5, '0') }}</span>
    </div>
    <div class="relative grid w-full touch-none place-items-center select-none" data-crossing-pad v-on="swipe">
      <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.crossing.name')" />
      <p v-if="state === 'ready'" class="pointer-events-none absolute bottom-[25%] m-0 bg-card/85 px-2 font-mono text-sm font-bold" data-ready>{{ t('games.crossing.start') }}</p>
    </div>
  </div>
</template>
