<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GameProps, GameResult } from '../registry'
import { cluesOf, makePicture, matches } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const { size, clues } = makePicture(props.seed, props.level)
/** Each cell: 0 open, 1 filled, 2 marked empty (a cross). */
const cells = ref<number[]>(new Array(size * size).fill(0))
/** Whether a tap fills or crosses out. */
const tool = ref<'fill' | 'cross'>('fill')
const done = ref(false)
const history: number[][] = []

const filled = computed(() => cells.value.map((cell) => cell === 1))
const mine = computed(() => cluesOf(filled.value, size))
/** A row or column whose runs are right already, its clue greyed. */
const rowDone = computed(() => mine.value.rows.map((row, y) => row.join() === clues.rows[y]!.join()))
const colDone = computed(() => mine.value.cols.map((col, x) => col.join() === clues.cols[x]!.join()))
const longestRow = Math.max(1, ...clues.rows.map((row) => row.length))
const longestCol = Math.max(1, ...clues.cols.map((col) => col.length))

/**
 * Painting: the first cell touched decides what a drag does to every cell it crosses (fill, cross or
 * clear), as on paper.
 */
let paint: number | undefined
function begin(cell: number, event: PointerEvent) {
  if (done.value) return
  ;(event.target as HTMLElement).releasePointerCapture?.(event.pointerId)
  const wanted = event.button === 2 || tool.value === 'cross' ? 2 : 1
  paint = cells.value[cell] === wanted ? 0 : wanted
  history.push([...cells.value])
  set(cell)
}
function over(event: PointerEvent) {
  if (paint === undefined) return
  const element = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null
  const cell = element?.closest<HTMLElement>('[data-cell]')?.dataset.cell
  if (cell !== undefined) set(Number(cell))
}
function end() {
  if (paint === undefined) return
  paint = undefined
  if (matches(filled.value, clues, size)) {
    done.value = true
    cells.value = cells.value.map((cell) => (cell === 1 ? 1 : 0))
    window.setTimeout(() => emit('finished', { outcome: 'WON' }), 1400)
  }
}
function set(cell: number) {
  if (paint === undefined || cells.value[cell] === paint) return
  cells.value = cells.value.map((value, index) => (index === cell ? paint! : value))
}
function undo() {
  const before = history.pop()
  if (before && !done.value) cells.value = before
}
const cellSize = computed(() => `calc(100cqw / ${size + longestRow * 0.62})`)
</script>

<template>
  <div class="mx-auto grid w-full gap-2" :style="{ maxWidth: `min(34rem, calc(100cqh - 6rem))` }" data-nonogram>
    <div class="flex items-center gap-2">
      <div class="flex border-2 border-foreground/80" role="radiogroup" :aria-label="t('games.nonogram.tool')">
        <button type="button" class="h-9 px-3 font-bold" :class="tool === 'fill' ? 'bg-primary text-primary-foreground' : 'bg-card'" role="radio" :aria-checked="tool === 'fill'" data-tool="fill" @click="tool = 'fill'">■ {{ t('games.nonogram.fill') }}</button>
        <button type="button" class="h-9 border-l-2 border-foreground/80 px-3 font-bold" :class="tool === 'cross' ? 'bg-primary text-primary-foreground' : 'bg-card'" role="radio" :aria-checked="tool === 'cross'" data-tool="cross" @click="tool = 'cross'">✕ {{ t('games.nonogram.cross') }}</button>
      </div>
      <button type="button" class="ml-auto h-9 border-2 border-foreground/60 bg-card px-3 font-bold" data-undo @click="undo">↶ {{ t('games.undo') }}</button>
    </div>
    <div class="nono w-full touch-none select-none" :class="{ solved: done }" style="container-type: inline-size" @pointermove="over" @pointerup="end" @pointercancel="end" @pointerleave="end" @contextmenu.prevent>
      <div class="grid" :style="{ gridTemplateColumns: `calc(${cellSize} * ${longestRow * 0.62}) repeat(${size}, ${cellSize})`, gridTemplateRows: `calc(${cellSize} * ${longestCol * 0.62}) repeat(${size}, ${cellSize})` }">
        <span />
        <span v-for="(col, x) in clues.cols" :key="`c${x}`" class="flex flex-col items-center justify-end pb-0.5 font-mono leading-[1.05] font-black" :class="[colDone[x] ? 'text-muted-foreground/50' : '', x % 5 === 4 && x < size - 1 ? 'border-r-2 border-foreground/40' : '']" :style="{ fontSize: `calc(${cellSize} * 0.5)` }" :data-col-clue="x">
          <span v-for="(run, index) in col.length ? col : [0]" :key="index">{{ run }}</span>
        </span>
        <template v-for="y in size" :key="`r${y}`">
          <span class="flex items-center justify-end gap-[0.3em] pr-1 font-mono font-black" :class="rowDone[y - 1] ? 'text-muted-foreground/50' : ''" :style="{ fontSize: `calc(${cellSize} * 0.5)` }" :data-row-clue="y - 1">
            <span v-for="(run, index) in clues.rows[y - 1]!.length ? clues.rows[y - 1] : [0]" :key="index">{{ run }}</span>
          </span>
          <button
            v-for="x in size"
            :key="x"
            type="button"
            class="nono-cell relative grid place-items-center"
            :class="[cells[(y - 1) * size + x - 1] === 1 ? 'filled' : '', x % 5 === 0 && x < size ? 'thick-r' : '', y % 5 === 0 && y < size ? 'thick-b' : '']"
            :style="{ '--d': `${((y - 1) + (x - 1)) * 25}ms` }"
            :aria-label="t('games.nonogram.cell', { row: y, column: x })"
            :aria-pressed="cells[(y - 1) * size + x - 1] === 1"
            :data-cell="(y - 1) * size + x - 1"
            @pointerdown="begin((y - 1) * size + x - 1, $event)"
          >
            <span v-if="cells[(y - 1) * size + x - 1] === 2" class="text-muted-foreground" :style="{ fontSize: `calc(${cellSize} * 0.6)` }" aria-hidden="true">✕</span>
          </button>
        </template>
      </div>
    </div>
    <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.nonogram.controls') }}</p>
  </div>
</template>

<style scoped>
.nono-cell { background: var(--card); border-right: 1px solid color-mix(in srgb, var(--foreground) 25%, transparent); border-bottom: 1px solid color-mix(in srgb, var(--foreground) 25%, transparent); }
.nono-cell:hover { background: color-mix(in srgb, var(--primary) 30%, var(--card)); }
.nono-cell.filled { background: var(--foreground); }
.nono-cell.thick-r { border-right: 2px solid color-mix(in srgb, var(--foreground) 60%, transparent); }
.nono-cell.thick-b { border-bottom: 2px solid color-mix(in srgb, var(--foreground) 60%, transparent); }
.nono > .grid { border-top: 2px solid transparent; }
.solved .nono-cell.filled { animation: nono-reveal 500ms var(--d) both; background: #ffd23f; box-shadow: inset -2px -2px 0 #b38b00; }
@keyframes nono-reveal { from { background: var(--foreground); transform: scale(0.6); } }
@media (prefers-reduced-motion: reduce) { .solved .nono-cell.filled { animation: none; } }
</style>
