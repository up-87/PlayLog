<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../duel/duel'
import { isKing, legalMoves, ownerOf, type Move } from './logic'

/**
 * The Checkers board, on its own page and at the table alike. Tap a piece that can move, then the
 * square to go to; a jump of several hops takes a tap for each landing square. [flipped] turns the
 * board so player 2 sits at the bottom.
 */
const props = defineProps<{ board: readonly number[]; turn?: number; canPlay: boolean; last?: Move; flipped?: boolean }>()
const emit = defineEmits<{ play: [move: Move] }>()
const { t } = useI18n()
const moves = computed(() => (props.canPlay && props.turn ? legalMoves(props.board, props.turn) : []))
const movable = computed(() => new Set(moves.value.map((move) => move.from)))
/** The piece chosen and the squares tapped for it so far. */
const chosen = ref<number>()
const path = ref<number[]>([])
watch(() => [props.board, props.turn], () => {
  chosen.value = undefined
  path.value = []
})
// Only one piece can move: it is chosen already.
watch(movable, (pieces) => { if (pieces.size === 1 && chosen.value === undefined) chosen.value = [...pieces][0] }, { immediate: true })
const fitting = computed(() => moves.value.filter((move) => move.from === chosen.value && path.value.every((cell, index) => move.path[index] === cell)))
const targets = computed(() => new Set(fitting.value.map((move) => move.path[path.value.length]).filter((cell): cell is number => cell !== undefined)))
/** Where the chosen piece stands now, partway through its jumps. */
const standing = computed(() => path.value.at(-1) ?? chosen.value)

function tap(cell: number) {
  if (!props.canPlay) return
  if (movable.value.has(cell) && path.value.length === 0) {
    chosen.value = chosen.value === cell ? undefined : cell
    return
  }
  if (!targets.value.has(cell)) return
  const next = [...path.value, cell]
  const done = fitting.value.find((move) => move.path.length === next.length && move.path.every((each, index) => each === next[index]))
  if (done) {
    emit('play', done)
    chosen.value = undefined
    path.value = []
  } else path.value = next
}
const order = computed(() => {
  const cells = [...Array(64).keys()]
  return props.flipped ? cells.reverse() : cells
})
const dark = (cell: number) => (Math.floor(cell / 8) + (cell % 8)) % 2 === 1
const lastCells = computed(() => (props.last ? new Set([props.last.from, ...props.last.path]) : new Set<number>()))
/** The piece shown on [cell]: the chosen one has moved on to where its hops have taken it so far. */
function pieceAt(cell: number): number {
  if (chosen.value !== undefined && path.value.length) {
    if (cell === chosen.value) return 0
    if (cell === standing.value) return props.board[chosen.value]!
  }
  return props.board[cell]!
}
const jumpedSoFar = computed(() => new Set(fitting.value[0]?.captures.slice(0, path.value.length) ?? []))
</script>

<template>
  <div class="checkers-board grid aspect-square w-full grid-cols-8 border-2 border-foreground/80 select-none" role="grid" :aria-label="t('games.checkers.board')">
    <button
      v-for="cell in order"
      :key="cell"
      type="button"
      class="relative min-h-0 min-w-0"
      :class="[dark(cell) ? 'sq-dark' : 'sq-light', lastCells.has(cell) ? 'sq-last' : '', targets.has(cell) ? 'sq-target' : '']"
      :disabled="!dark(cell) || !canPlay"
      :aria-label="board[cell] ? t('games.checkers.piece', { player: ownerOf(board[cell]!), count: isKing(board[cell]!) ? 2 : 1 }) : t('games.checkers.square', { cell: cell + 1 })"
      :data-cell="cell"
      :data-piece="board[cell] || undefined"
      @click="tap(cell)"
    >
      <span
        v-if="pieceAt(cell)"
        class="piece absolute inset-[12%] grid place-items-center"
        :class="{ chosen: chosen !== undefined && cell === standing, movable: movable.has(cell) && chosen === undefined, ghost: jumpedSoFar.has(cell) }"
        :style="{ background: PLAYER_COLORS[ownerOf(pieceAt(cell)) - 1] }"
      >
        <svg v-if="isKing(pieceAt(cell))" viewBox="0 0 10 8" class="w-[55%]" shape-rendering="crispEdges" aria-hidden="true"><path d="M0 2h1v1h1v-2h1v2h1v-3h2v3h1v-2h1v2h1v-1h1v6h-10z" fill="#14120c" /></svg>
      </span>
      <span v-else-if="targets.has(cell)" class="absolute inset-[34%] rounded-full bg-primary/80" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.checkers-board { box-shadow: 4px 4px 0 var(--hard-shadow); }
.sq-light { background: #efe6c8; }
.sq-dark { background: #6b4a2b; }
.sq-last { box-shadow: inset 0 0 0 3px rgb(255 210 63 / 0.7); }
.sq-target { background: #8a6a3e; }
.piece { border-radius: 50%; border: 2px solid rgb(0 0 0 / 0.7); box-shadow: inset -3px -3px 0 rgb(0 0 0 / 0.25), inset 3px 3px 0 rgb(255 255 255 / 0.4), 0 3px 0 rgb(0 0 0 / 0.45); transition: transform 0.15s; }
.piece.movable { outline: 2px dashed rgb(255 255 255 / 0.7); outline-offset: 1px; }
.piece.chosen { transform: translateY(-4px) scale(1.06); outline: 3px solid var(--primary); outline-offset: 1px; }
.piece.ghost { opacity: 0.35; }
@media (prefers-reduced-motion: reduce) { .piece { transition: none; } }
</style>
