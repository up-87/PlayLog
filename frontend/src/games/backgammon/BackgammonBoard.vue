<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../duel/duel'
import { BAR, CHECKERS, OFF, ownAt, type Player, type Position, type Step } from './logic'

/**
 * The Backgammon board, on its own page and at the table alike, seen from [bottom]'s side: their
 * home at the bottom right, their checkers going round against the clock. Tap a checker (one on
 * the bar is chosen by itself), then where it goes: the points it may reach light up, the tray on
 * the right when it may go off. The dice lie on the right half, those played greyed.
 */
const props = defineProps<{
  position: Position
  bottom: Player
  /** The moves allowed now; none when it is not this phone's turn. */
  steps: readonly Step[]
  /** The dice of the roll, and how many of them are played. */
  dice?: readonly number[]
  used?: number
  /** Points the last turn moved from and to, marked faintly. */
  marks?: readonly number[]
  rolling?: boolean
}>()
const emit = defineEmits<{ step: [step: Step] }>()
const { t } = useI18n()

const W = 20
const BAR_W = 16
const LEFT = 4
const TRAY = LEFT + 12 * W + BAR_W + 4
const WIDTH = TRAY + 22
const HEIGHT = 230
const POINT_H = 92

const chosen = ref<number>()
watch(() => props.steps, (steps) => {
  const froms = new Set(steps.map(step => step.from))
  if (froms.has(BAR)) chosen.value = BAR
  else chosen.value = froms.size === 1 ? [...froms][0] : undefined
}, { immediate: true })

const movable = computed(() => new Set(props.steps.map(step => step.from)))
const targets = computed(() => new Set(props.steps.filter(step => step.from === chosen.value).map(step => step.to)))

/** Where point [point] is drawn: its column (0 left to 11 right) and whether in the top row. */
function placeOf(point: number) {
  const shown = props.bottom === 1 ? point : 23 - point
  const top = shown >= 12
  const column = top ? shown - 12 : 11 - shown
  return { x: LEFT + column * W + (column >= 6 ? BAR_W : 0), top }
}

function triangle(point: number) {
  const { x, top } = placeOf(point)
  const base = top ? 4 : HEIGHT - 4
  const tip = top ? 4 + POINT_H : HEIGHT - 4 - POINT_H
  return `M${x} ${base}L${x + W} ${base}L${x + W / 2} ${tip}Z`
}

/** The checkers drawn on a point: centres, the last one carrying the count when they don't all show. */
function stackAt(point: number) {
  const { x, top } = placeOf(point)
  const player: Player = ownAt(props.position, 1, point) ? 1 : 2
  const count = ownAt(props.position, player, point)
  const shown = Math.min(count, 5)
  return {
    player,
    count,
    discs: Array.from({ length: shown }, (_, n) => ({ cx: x + W / 2, cy: top ? 4 + 9 + n * 17 : HEIGHT - 4 - 9 - n * 17 })),
  }
}

const barX = LEFT + 6 * W
/** The checkers on the bar: [bottom]'s in the upper half, where they come in, the other's below. */
function barDiscs(player: Player) {
  const count = props.position.bar[player - 1]
  const upper = player === props.bottom
  return Array.from({ length: Math.min(count, 4) }, (_, n) => ({ cx: barX + BAR_W / 2, cy: upper ? HEIGHT / 2 - 22 - n * 17 : HEIGHT / 2 + 22 + n * 17 }))
}

/** The tray: [bottom]'s checkers borne off at the bottom, the other's at the top, as thin slabs. */
function trayRects(player: Player) {
  const count = props.position.off[player - 1]
  const lower = player === props.bottom
  return Array.from({ length: count }, (_, n) => ({ x: TRAY + 2, y: lower ? HEIGHT - 8 - n * 6 : 4 + n * 6, w: 16, h: 5 }))
}

function tap(place: number) {
  if (targets.value.has(place)) {
    // Off can be reached by more than one die: the smaller plays it.
    const options = props.steps.filter(step => step.from === chosen.value && step.to === place).sort((a, b) => a.die - b.die)
    emit('step', options[0]!)
    return
  }
  if (movable.value.has(place)) chosen.value = chosen.value === place ? undefined : place
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
}
const diceShown = computed(() => {
  const dice = props.dice ?? []
  const left = LEFT + 6 * W + BAR_W + (6 * W - dice.length * 20) / 2
  return dice.map((value, n) => ({ value, x: left + n * 20 + 2, used: n < (props.used ?? 0) }))
})
const marked = computed(() => new Set(props.marks ?? []))
const color = (player: Player) => PLAYER_COLORS[player - 1]
</script>

<template>
  <svg :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" class="backgammon-board w-full border-2 border-foreground/80 select-none" role="grid" :aria-label="t('games.backgammon.board')" data-backgammon-board>
    <rect :x="LEFT" y="4" :width="12 * W + BAR_W" :height="HEIGHT - 8" fill="#2f6b3a" />
    <rect :x="barX" y="0" :width="BAR_W" :height="HEIGHT" fill="#5a3a1c" />
    <rect :x="TRAY" y="4" width="20" :height="HEIGHT - 8" fill="#3d2814" />
    <g v-for="point in 24" :key="point" :data-point="point - 1" class="cursor-pointer" role="button" :aria-label="t('games.backgammon.point', { point: point })" @click="tap(point - 1)">
      <rect :x="placeOf(point - 1).x" :y="placeOf(point - 1).top ? 4 : HEIGHT / 2" :width="W" :height="HEIGHT / 2 - 4" fill="transparent" />
      <path :d="triangle(point - 1)" :fill="targets.has(point - 1) ? '#ffd23f' : (point % 2 ? '#e9d8a6' : '#b5482b')" :class="{ 'bg-target': targets.has(point - 1) }" :opacity="marked.has(point - 1) && !targets.has(point - 1) ? 0.6 : 1" />
      <template v-if="stackAt(point - 1).count">
        <g v-for="(disc, n) in stackAt(point - 1).discs" :key="n" :class="{ 'bg-chosen': chosen === point - 1 && n === stackAt(point - 1).discs.length - 1 }" :data-checker="stackAt(point - 1).player">
          <circle :cx="disc.cx" :cy="disc.cy + 1.5" r="8.5" fill="rgba(0,0,0,0.45)" />
          <circle :cx="disc.cx" :cy="disc.cy" r="8.5" :fill="color(stackAt(point - 1).player)" stroke="#14120c" stroke-width="1.6" />
          <circle v-if="movable.has(point - 1) && chosen === undefined && n === stackAt(point - 1).discs.length - 1" :cx="disc.cx" :cy="disc.cy" r="10.5" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-dasharray="3 2" />
        </g>
        <text v-if="stackAt(point - 1).count > 5" :x="stackAt(point - 1).discs[4]!.cx" :y="stackAt(point - 1).discs[4]!.cy + 3.5" text-anchor="middle" font-size="10" font-weight="900" fill="#14120c">{{ stackAt(point - 1).count }}</text>
      </template>
    </g>
    <g data-point="bar" class="cursor-pointer" role="button" :aria-label="t('games.backgammon.bar')" @click="tap(BAR)">
      <rect :x="barX" y="0" :width="BAR_W" :height="HEIGHT" fill="transparent" />
      <template v-for="player in ([1, 2] as const)" :key="player">
        <g v-for="(disc, n) in barDiscs(player)" :key="n" :class="{ 'bg-chosen': chosen === BAR && player === position.turn && n === 0 }" :data-bar-checker="player">
          <circle :cx="disc.cx" :cy="disc.cy" r="7.5" :fill="color(player)" stroke="#14120c" stroke-width="1.6" />
        </g>
        <text v-if="position.bar[player - 1] > 1" :x="barX + BAR_W / 2" :y="player === bottom ? HEIGHT / 2 - 4 : HEIGHT / 2 + 10" text-anchor="middle" font-size="9" font-weight="900" fill="#ffffff">{{ position.bar[player - 1] }}</text>
      </template>
    </g>
    <g data-point="off" class="cursor-pointer" role="button" :aria-label="t('games.backgammon.off')" @click="tap(OFF)">
      <rect :x="TRAY" y="0" width="20" :height="HEIGHT" :fill="targets.has(OFF) ? '#ffd23f' : 'transparent'" :class="{ 'bg-target': targets.has(OFF) }" />
      <template v-for="player in ([1, 2] as const)" :key="player">
        <rect v-for="(slab, n) in trayRects(player)" :key="n" :x="slab.x" :y="slab.y" :width="slab.w" :height="slab.h" :fill="color(player)" stroke="#14120c" stroke-width="1" :data-off="player" />
      </template>
      <text v-for="player in ([1, 2] as const)" v-show="position.off[player - 1] && position.off[player - 1] < CHECKERS" :key="`n${player}`" :x="TRAY + 10" :y="player === bottom ? HEIGHT - 14 - position.off[player - 1] * 6 : 14 + position.off[player - 1] * 6" text-anchor="middle" font-size="8" font-weight="900" fill="#ffffff">{{ position.off[player - 1] }}</text>
    </g>
    <g v-for="(die, n) in diceShown" :key="n" :class="{ 'bg-rolling': rolling }" :opacity="die.used ? 0.35 : 1" :data-die="die.value" pointer-events="none">
      <rect :x="die.x" :y="HEIGHT / 2 - 8" width="16" height="16" fill="#fffdf4" stroke="#14120c" stroke-width="1.6" />
      <circle v-for="(pip, k) in PIPS[die.value]" :key="k" :cx="die.x + 8 + pip[0] * 4.2" :cy="HEIGHT / 2 + pip[1] * 4.2" r="1.6" fill="#14120c" />
    </g>
  </svg>
</template>

<style scoped>
.backgammon-board { background: #1f4a28; box-shadow: 4px 4px 0 var(--hard-shadow); }
.bg-chosen { transform-box: fill-box; transform-origin: center; transform: scale(1.2); }
.bg-target { animation: bg-pulse 900ms ease-in-out infinite alternate; }
.bg-rolling { animation: bg-roll 120ms steps(2) infinite; transform-box: fill-box; transform-origin: center; }
@keyframes bg-pulse { to { opacity: 0.5; } }
@keyframes bg-roll { 50% { transform: rotate(18deg); } }
@media (prefers-reduced-motion: reduce) { .bg-target, .bg-rolling { animation: none; } }
</style>
