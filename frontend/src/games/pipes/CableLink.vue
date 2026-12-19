<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GameProps, GameResult } from '../registry'
import { bitCount, connected, DOWN, LEFT, makePuzzle, RIGHT, rotate, solved, UP } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const puzzle = makePuzzle(props.seed, props.level)
const size = puzzle.size
/** How many quarter turns each tile has been given in all, so it keeps turning the same way on screen. */
const turns = ref<number[]>([...puzzle.turns])
const locked = ref<boolean[]>(new Array(size * size).fill(false))
const moves = ref(0)
const done = ref(false)
const tiles = computed(() => puzzle.solution.map((ends, cell) => rotate(ends, turns.value[cell]!)))
const lit = computed(() => connected(size, puzzle.server, tiles.value))

function turn(cell: number) {
  if (done.value || locked.value[cell]) return
  turns.value = turns.value.map((value, index) => (index === cell ? value + 1 : value))
  moves.value++
  if (solved(size, puzzle.server, tiles.value)) {
    done.value = true
    window.setTimeout(() => emit('finished', { outcome: 'WON', text: t('games.pipes.wonIn', { count: moves.value }) }), 1100)
  }
}

/** A tile known right can be locked, so a stray tap does not turn it. */
function lock(cell: number) {
  if (!done.value) locked.value = locked.value.map((value, index) => (index === cell ? !value : value))
}

let press: { cell: number; timer: number; done: boolean } | undefined
function down(cell: number, event: PointerEvent) {
  if (event.button === 2) return
  press = { cell, done: false, timer: window.setTimeout(() => { if (press) { press.done = true; lock(cell); navigator.vibrate?.(15) } }, 420) }
}
function up(cell: number) {
  if (!press || press.cell !== cell) return
  window.clearTimeout(press.timer)
  if (!press.done) turn(cell)
  press = undefined
}
function cancel() {
  if (press) window.clearTimeout(press.timer)
  press = undefined
}

/** The cable of a tile in its first position (the turn is the tile's rotation), as SVG lines from the middle out. */
function arms(ends: number) {
  const result: string[] = []
  if (ends & UP) result.push('M50 50V0')
  if (ends & RIGHT) result.push('M50 50H100')
  if (ends & DOWN) result.push('M50 50V100')
  if (ends & LEFT) result.push('M50 50H0')
  return result.join('')
}
const computersLeft = computed(() => puzzle.solution.filter((ends, cell) => bitCount(ends) === 1 && cell !== puzzle.server && !lit.value.has(cell)).length)
</script>

<template>
  <div class="mx-auto grid w-full gap-2" style="max-width: min(32rem, calc(100cqh - 5.5rem))" data-pipes>
    <div class="flex items-center gap-2 font-mono text-sm">
      <span class="border-2 border-foreground/70 bg-card px-2 py-0.5 font-black" data-computers-left>🖥 {{ t('games.pipes.offline', { count: computersLeft }) }}</span>
      <span class="ml-auto border-2 border-foreground/70 bg-card px-2 py-0.5 font-black tabular-nums" data-moves>{{ t('games.pipes.moves', { count: moves }) }}</span>
    </div>
    <div
      class="pipes-board grid aspect-square w-full border-2 border-foreground/80 select-none"
      :class="{ solved: done }"
      :style="{ gridTemplateColumns: `repeat(${size}, 1fr)` }"
      role="grid"
      :aria-label="t('games.pipes.board')"
      @contextmenu.prevent
    >
      <button
        v-for="(ends, cell) in puzzle.solution"
        :key="cell"
        type="button"
        class="pipes-tile relative min-h-0 min-w-0"
        :class="{ locked: locked[cell] }"
        :aria-label="t('games.pipes.tile', { row: Math.floor(cell / size) + 1, column: (cell % size) + 1 })"
        :data-tile="cell"
        :data-lit="lit.has(cell) || undefined"
        @pointerdown="down(cell, $event)"
        @pointerup="up(cell)"
        @pointerleave="cancel"
        @pointercancel="cancel"
        @contextmenu.prevent="lock(cell)"
      >
        <svg viewBox="0 0 100 100" class="absolute inset-0 size-full transition-transform duration-150" :style="{ transform: `rotate(${turns[cell]! * 90}deg)` }" aria-hidden="true">
          <path :d="arms(ends)" stroke="#14120c" stroke-width="26" stroke-linecap="square" fill="none" />
          <path :d="arms(ends)" :stroke="lit.has(cell) ? '#ffd23f' : '#6b6658'" stroke-width="14" stroke-linecap="square" fill="none" />
          <g v-if="cell === puzzle.server">
            <rect x="22" y="18" width="56" height="64" fill="#2f9bff" stroke="#14120c" stroke-width="6" />
            <rect x="32" y="30" width="36" height="6" fill="#d8f0ff" />
            <rect x="32" y="46" width="36" height="6" fill="#d8f0ff" />
            <rect x="32" y="62" width="10" height="8" fill="#ffd23f" />
          </g>
          <g v-else-if="bitCount(ends) === 1">
            <rect x="26" y="26" width="48" height="40" :fill="lit.has(cell) ? '#4ee36b' : '#3a3f4a'" stroke="#14120c" stroke-width="6" />
            <rect x="40" y="66" width="20" height="10" fill="#14120c" />
          </g>
        </svg>
      </button>
    </div>
    <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.pipes.controls') }}</p>
  </div>
</template>

<style scoped>
.pipes-board {
  background: linear-gradient(90deg, rgb(80 255 160 / 0.06) 1px, transparent 1px) 0 0 / 1rem 1rem, #0c1610;
  box-shadow: 4px 4px 0 var(--hard-shadow);
}
.pipes-tile { border: 1px solid rgb(80 255 160 / 0.12); }
.pipes-tile:hover { background: rgb(255 210 63 / 0.12); }
.pipes-tile.locked { background: rgb(47 155 255 / 0.22); }
.solved .pipes-tile { animation: pipes-glow 600ms ease-in-out 2 alternate; }
@keyframes pipes-glow { to { background: rgb(255 210 63 / 0.3); } }
@media (prefers-reduced-motion: reduce) { .pipes-tile svg { transition: none; } .solved .pipes-tile { animation: none; } }
</style>
