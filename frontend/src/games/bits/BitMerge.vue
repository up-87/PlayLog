<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GameProps, GameResult } from '../registry'
import { canMove, caption, label, randomFor, RULES, slide, spawn, type Direction, type Tile } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
const random = randomFor(props.seed, props.level)
let nextId = 1
const newId = () => nextId++

/** A tile as shown: [kind] says how it comes in, a [gone] one slides into a merge and then disappears. */
type Shown = Tile & { kind: 'new' | 'merged' | 'still' | 'gone' }
const tiles = ref<Shown[]>([])
const score = ref(0)
const gain = ref<{ id: number; points: number }>()
const over = ref<GameResult>()
// Its own best for each grid: the grids changed with v2.
const BEST_KEY = `playlog.bits.best.v2.${props.level}`
const best = ref(Number(localStorage.getItem(BEST_KEY) ?? 0) || 0)
/** How long a slide takes; merged and new tiles come in once it has ended. */
const SLIDE_MS = 120
let clearGone: number | undefined

function start() {
  const first = spawn([], rules, random, newId())!
  const second = spawn([first], rules, random, newId())!
  tiles.value = [{ ...first, kind: 'new' }, { ...second, kind: 'new' }]
}

function move(direction: Direction) {
  if (over.value) return
  const current = tiles.value.filter((tile) => tile.kind !== 'gone')
  const result = slide(current, rules.size, direction, newId)
  if (!result.moved) return
  const mergedIds = new Set(result.merged.map((tile) => tile.id))
  const after: Shown[] = result.tiles.map((tile) => ({ ...tile, kind: mergedIds.has(tile.id) ? 'merged' : 'still' }))
  const added = spawn(after, rules, random, newId())
  if (added) after.push({ ...added, kind: 'new' })
  tiles.value = [...result.gone.map((tile): Shown => ({ ...tile, kind: 'gone' })), ...after]
  window.clearTimeout(clearGone)
  clearGone = window.setTimeout(() => { tiles.value = tiles.value.filter((tile) => tile.kind !== 'gone') }, SLIDE_MS + 40)
  if (result.gained) {
    score.value += result.gained
    gain.value = { id: nextId, points: result.gained }
    if (score.value > best.value) {
      best.value = score.value
      try { localStorage.setItem(BEST_KEY, String(best.value)) } catch { /* Then only for this game. */ }
    }
  }
  if (after.some((tile) => tile.value >= rules.target)) finish({ outcome: 'WON', score: score.value })
  else if (!canMove(after, rules.size)) finish({ outcome: 'DONE', score: score.value })
}

function finish(result: GameResult) {
  over.value = result
  emit('finished', result)
}

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
  const direction = KEYS[event.key]
  if (!direction) return
  event.preventDefault()
  move(direction)
}

/** A swipe on the board: its longer side decides the direction, a short one is no move. */
let swipeFrom: { x: number; y: number } | undefined
function swipeStart(event: PointerEvent) {
  swipeFrom = { x: event.clientX, y: event.clientY }
}
function swipeEnd(event: PointerEvent) {
  if (!swipeFrom) return
  const dx = event.clientX - swipeFrom.x
  const dy = event.clientY - swipeFrom.y
  swipeFrom = undefined
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return
  move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'))
}

onMounted(() => {
  start()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.clearTimeout(clearGone)
  window.removeEventListener('keydown', onKey)
})

/** The colour of each size, from the dark green of a circuit board up to the app's yellow at 2K. */
const COLORS = ['#1d3b2a', '#1f5c36', '#17803f', '#0fa34c', '#0fb89a', '#0e9fd8', '#2f6bff', '#6d4dff', '#b13cf0', '#ff4fb3', '#ff8a00', '#ffd23f', '#ffffff']
function tileStyle(tile: Shown) {
  const power = Math.log2(tile.value)
  const background = COLORS[Math.min(power - 1, COLORS.length - 1)]!
  return {
    '--tile': background,
    transform: `translate(calc(${tile.col} * (100% + var(--gap))), calc(${tile.row} * (100% + var(--gap))))`,
    color: power >= 11 ? '#14120c' : '#f4fff8',
    zIndex: tile.kind === 'gone' ? 1 : 2,
  }
}
</script>

<template>
  <div class="mx-auto grid w-full gap-3" style="max-width: min(30rem, calc(100cqh - 6rem))" data-bits>
    <div class="flex items-end gap-2">
      <p class="m-0 flex-1 text-sm text-muted-foreground">{{ t('games.bits.rules', { target: label(rules.target) }) }}</p>
      <div class="relative grid min-w-20 border-2 border-foreground/80 bg-card px-2 py-1 text-right font-mono" data-score>
        <span class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase">{{ t('games.bits.score') }}</span>
        <span class="text-lg leading-tight font-black tabular-nums">{{ score }}</span>
        <span v-if="gain" :key="gain.id" class="bits-gain pointer-events-none absolute -top-1 right-2 font-mono text-sm font-black text-primary">+{{ gain.points }}</span>
      </div>
      <div class="grid min-w-20 border-2 border-foreground/40 bg-card px-2 py-1 text-right font-mono" data-best>
        <span class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase">{{ t('games.bits.best') }}</span>
        <span class="text-lg leading-tight font-black tabular-nums">{{ best }}</span>
      </div>
    </div>
    <div
      class="bits-board relative aspect-square w-full touch-none border-2 border-foreground/80 select-none"
      :style="{ '--n': rules.size, '--gap': '0.5rem' }"
      role="application"
      :aria-label="t('games.bits.board')"
      data-board
      @pointerdown="swipeStart"
      @pointerup="swipeEnd"
      @pointercancel="swipeFrom = undefined"
    >
      <div class="absolute inset-0 grid p-[var(--gap)]" :style="{ gridTemplateColumns: `repeat(${rules.size}, 1fr)`, gap: 'var(--gap)' }">
        <span v-for="cell in rules.size * rules.size" :key="cell" class="bits-socket" />
      </div>
      <div class="absolute inset-0 p-[var(--gap)]">
        <div class="relative size-full">
          <div
            v-for="tile in tiles"
            :key="tile.id"
            class="bits-slot absolute top-0 left-0"
            :style="tileStyle(tile)"
            :data-tile="tile.value"
            :data-kind="tile.kind"
          >
            <div class="bits-tile grid size-full content-center justify-items-center" :class="`bits-${tile.kind}`">
              <span class="font-mono leading-none font-black" :class="label(tile.value).length > 3 ? 'text-[min(5.5cqw,1.4rem)]' : 'text-[min(8cqw,2rem)]'">{{ label(tile.value) }}</span>
              <span class="mt-0.5 font-mono text-[min(2.6cqw,0.7rem)] leading-none opacity-70">{{ caption(tile.value) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.bits.controls') }}</p>
  </div>
</template>

<style scoped>
/* The board: a dark circuit board, its traces faint, each cell a socket. */
.bits-board {
  container-type: inline-size;
  background:
    linear-gradient(90deg, rgb(80 255 160 / 0.06) 1px, transparent 1px) 0 0 / 1.25rem 1.25rem,
    linear-gradient(rgb(80 255 160 / 0.06) 1px, transparent 1px) 0 0 / 1.25rem 1.25rem,
    #0c1610;
  box-shadow: 4px 4px 0 var(--hard-shadow);
}
.bits-socket { border: 1px dashed rgb(80 255 160 / 0.18); background: rgb(0 0 0 / 0.25); }
.bits-slot {
  width: calc((100% - (var(--n) - 1) * var(--gap)) / var(--n));
  height: calc((100% - (var(--n) - 1) * var(--gap)) / var(--n));
  transition: transform 120ms cubic-bezier(0.2, 0.7, 0.3, 1);
}
.bits-tile {
  background: var(--tile);
  border: 2px solid rgb(0 0 0 / 0.45);
  box-shadow: 3px 3px 0 rgb(0 0 0 / 0.55), 0 0 14px color-mix(in srgb, var(--tile) 45%, transparent);
}
/* New tiles grow in after the slide; merged ones appear as the two arrive, and bulge. */
.bits-new { animation: bits-appear 160ms ease-out 110ms backwards; }
.bits-merged { animation: bits-merge 200ms ease-out 100ms backwards; }
.bits-gone { opacity: 0.9; }
.bits-gain { animation: bits-gain 700ms ease-out forwards; }
@keyframes bits-appear { from { transform: scale(0); opacity: 0; } }
@keyframes bits-merge { 0% { transform: scale(0.7); opacity: 0; } 55% { transform: scale(1.18); opacity: 1; } 100% { transform: scale(1); } }
@keyframes bits-gain { from { transform: translateY(0); opacity: 1; } to { transform: translateY(-1.6rem); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .bits-slot { transition: none; }
  .bits-new, .bits-merged, .bits-gain { animation: none; }
}
</style>
