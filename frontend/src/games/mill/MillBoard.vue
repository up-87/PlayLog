<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../duel/duel'
import { COORDS, legalMoves, MILLS, type Move, type Position } from './logic'

/**
 * The Mill board, on its own page and at the table alike: three squares joined at their middles.
 * Tap a point to place, or a piece and then where it goes; after closing a mill, tap the piece of
 * the other's to take. The pieces still in hand wait beside the board.
 */
const props = defineProps<{ position: Position; canPlay: boolean; last?: Move }>()
const emit = defineEmits<{ play: [move: Move] }>()
const { t } = useI18n()
const moves = computed(() => (props.canPlay ? legalMoves(props.position) : []))
const from = ref<number>()
/** The piece placed or moved, waiting for the piece to take. */
const pending = ref<{ from?: number; to: number }>()
watch(() => props.position, () => {
  from.value = undefined
  pending.value = undefined
})
const placing = computed(() => moves.value.some((move) => move.from === undefined))
const movable = computed(() => new Set(moves.value.flatMap((move) => (move.from === undefined ? [] : [move.from]))))
const targets = computed(() => {
  if (pending.value) return new Set<number>()
  if (placing.value) return new Set(moves.value.map((move) => move.to))
  return new Set(moves.value.filter((move) => move.from === from.value).map((move) => move.to))
})
const takeable = computed(() => (pending.value ? new Set(moves.value.filter((move) => move.from === pending.value!.from && move.to === pending.value!.to && move.remove !== undefined).map((move) => move.remove!)) : new Set<number>()))

function tap(point: number) {
  if (!props.canPlay) return
  if (pending.value) {
    if (takeable.value.has(point)) emit('play', { ...pending.value, remove: point })
    return
  }
  if (!placing.value && movable.value.has(point)) {
    from.value = from.value === point ? undefined : point
    return
  }
  if (!targets.value.has(point)) return
  const chosen = { from: placing.value ? undefined : from.value, to: point }
  const options = moves.value.filter((move) => move.from === chosen.from && move.to === chosen.to)
  if (options.length === 1 && options[0]!.remove === undefined) emit('play', options[0]!)
  else pending.value = chosen
}

/** What shows on [point], with the piece placed or moved already where it went while a piece to take is chosen. */
function pieceAt(point: number): number {
  const pend = pending.value
  if (pend) {
    if (point === pend.to) return props.position.turn
    if (point === pend.from) return 0
  }
  return props.position.board[point]!
}
const at = (point: number) => ({ x: 10 + COORDS[point]![0] * 30, y: 10 + COORDS[point]![1] * 30 })
const lines = [
  ...[0, 1, 2].map((ring) => {
    const a = at(ring * 8)
    const b = at(ring * 8 + 4)
    return `M${a.x} ${a.y}H${b.x}V${b.y}H${a.x}Z`
  }),
  ...[1, 3, 5, 7].map((k) => `M${at(k).x} ${at(k).y}L${at(k + 16).x} ${at(k + 16).y}`),
].join('')
const millsShown = computed(() => MILLS.filter((mill) => mill.every((point) => props.position.board[point] && props.position.board[point] === props.position.board[mill[0]])))
</script>

<template>
  <div class="grid w-full gap-2" data-mill-board>
    <div v-for="player in [2, 1]" :key="player" class="flex h-5 items-center gap-1" :class="player === 2 ? 'order-first' : 'order-last'" :data-hand="player">
      <span v-for="n in position.hand[player - 1]" :key="n" class="size-4 rounded-full border-2 border-black/60" :style="{ background: PLAYER_COLORS[player - 1] }" aria-hidden="true" />
      <span v-if="position.hand[player - 1]" class="ml-1 font-mono text-xs font-black">{{ position.hand[player - 1] }}</span>
    </div>
    <svg viewBox="0 0 200 200" class="mill-board aspect-square w-full border-2 border-foreground/80 select-none" role="grid" :aria-label="t('games.mill.board')">
      <path :d="lines" fill="none" stroke="#14120c" stroke-width="3" />
      <path v-for="(mill, index) in millsShown" :key="index" :d="`M${at(mill[0]).x} ${at(mill[0]).y}L${at(mill[2]).x} ${at(mill[2]).y}`" :stroke="PLAYER_COLORS[position.board[mill[0]]! - 1]" stroke-width="5" opacity="0.8" class="mill-line" fill="none" />
      <g v-for="point in 24" :key="point" :data-point="point - 1" :data-piece="pieceAt(point - 1) || undefined" class="cursor-pointer" role="button" :aria-label="pieceAt(point - 1) ? t('games.mill.piece', { player: pieceAt(point - 1) }) : t('games.mill.point', { point })" @click="tap(point - 1)">
        <circle :cx="at(point - 1).x" :cy="at(point - 1).y" r="11" fill="transparent" />
        <rect v-if="!pieceAt(point - 1)" :x="at(point - 1).x - 3.5" :y="at(point - 1).y - 3.5" width="7" height="7" :fill="targets.has(point - 1) ? '#ffd23f' : '#14120c'" :class="{ 'mill-target': targets.has(point - 1) }" />
        <g v-else :class="{ 'mill-chosen': from === point - 1, 'mill-take': takeable.has(point - 1), 'mill-last': last && (last.to === point - 1) }">
          <circle :cx="at(point - 1).x" :cy="at(point - 1).y + 1.5" r="9" fill="rgba(0,0,0,0.45)" />
          <circle :cx="at(point - 1).x" :cy="at(point - 1).y" r="9" :fill="PLAYER_COLORS[pieceAt(point - 1) - 1]" stroke="#14120c" stroke-width="2" />
          <circle :cx="at(point - 1).x - 2.5" :cy="at(point - 1).y - 2.5" r="2.5" fill="rgba(255,255,255,0.5)" />
          <circle v-if="movable.has(point - 1) && from === undefined && !pending" :cx="at(point - 1).x" :cy="at(point - 1).y" r="11.5" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-dasharray="3 2" />
        </g>
      </g>
    </svg>
    <p v-if="pending" class="m-0 text-center text-sm font-black text-destructive" role="status" data-take-hint>{{ t('games.mill.take') }}</p>
  </div>
</template>

<style scoped>
.mill-board { background: #e9d8a6; box-shadow: 4px 4px 0 var(--hard-shadow); }
.mill-chosen { transform-box: fill-box; transform-origin: center; transform: scale(1.18); }
.mill-take { animation: mill-shake 500ms ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.mill-target { animation: mill-pulse 900ms ease-in-out infinite alternate; }
.mill-line { stroke-linecap: square; }
@keyframes mill-shake { 25% { transform: rotate(-8deg); } 75% { transform: rotate(8deg); } }
@keyframes mill-pulse { to { opacity: 0.4; } }
@media (prefers-reduced-motion: reduce) { .mill-take, .mill-target { animation: none; } }
</style>
