<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../../../duel/duel'
import TurnBanner from '../../../duel/TurnBanner.vue'
import { COLS, landing } from '../../../four/logic'
import type { GridState } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Four in a Row at the table: drop chips into a column, four in a line wins; the first to move plays yellow. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as GridState)
const myTurn = computed(() => !view.value.over && view.value.turn === props.match.you)
const banner = computed(() => duelBanner(t, props.match, view.value))
const turnPlayer = computed(() => (view.value.over ? undefined : playerOf(view.value, view.value.turn)))
const mine = computed(() => (props.match.you >= 0 ? playerOf(view.value, props.match.you) : 0))
const hover = ref<number>()
</script>

<template>
  <div class="four mx-auto grid w-full max-w-[min(30rem,calc((100svh-14rem)*7/6))] gap-3 p-2 transition-colors duration-300" :style="{ background: turnPlayer === undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnPlayer]} 14%, transparent)` }" data-four>
    <TurnBanner :player="turnPlayer" :text="banner" />
    <div class="four-board relative grid aspect-[7/6] w-full grid-cols-7 border-2 border-foreground/80 select-none" role="grid" :aria-label="t('games.four.board')" @pointerleave="hover = undefined">
      <button
        v-for="col in COLS"
        :key="col"
        type="button"
        class="relative z-10 h-full"
        :style="{ gridColumn: col, gridRow: '1 / span 6' }"
        :aria-label="t('games.four.column', { column: col })"
        :disabled="!myTurn || landing(view.board, col - 1) < 0"
        :data-column="col - 1"
        @pointerenter="hover = col - 1"
        @click="act({ move: col - 1 })"
      />
      <span v-for="(value, cell) in view.board" :key="cell" class="four-cell relative grid place-items-center" :style="{ gridColumn: (cell % COLS) + 1, gridRow: Math.floor(cell / COLS) + 1 }">
        <span
          v-if="value"
          :key="`chip-${cell}`"
          class="four-chip absolute inset-[12%] border-2 border-black/60"
          :class="{ 'four-falling': cell === view.last, 'four-won': view.line?.includes(cell) }"
          :style="{ background: PLAYER_COLORS[value - 1], '--fall': `${-(Math.floor(cell / COLS) + 1) * 100}%` }"
          :data-chip="value"
        />
        <span
          v-else-if="hover !== undefined && myTurn && cell === landing(view.board, hover) * COLS + hover"
          class="absolute inset-[12%] border-2 border-dashed border-foreground/50"
          :style="{ background: `color-mix(in srgb, ${PLAYER_COLORS[mine]} 30%, transparent)` }"
        />
      </span>
    </div>
  </div>
</template>

<style scoped>
.four-board { grid-template-rows: repeat(6, 1fr); background: #1c2733; box-shadow: 4px 4px 0 var(--hard-shadow); }
.four-cell::before { content: ''; position: absolute; inset: 12%; background: rgb(0 0 0 / 0.45); box-shadow: inset 2px 2px 0 rgb(0 0 0 / 0.5); }
.four-chip { box-shadow: inset -3px -3px 0 rgb(0 0 0 / 0.25), inset 3px 3px 0 rgb(255 255 255 / 0.35); }
.four-falling { animation: four-fall 380ms cubic-bezier(0.5, 0, 0.75, 0) both, four-land 160ms 380ms ease-out; }
.four-won { animation: four-glow 700ms 400ms ease-in-out infinite alternate; }
@keyframes four-fall { from { transform: translateY(calc(var(--fall) * 1.3)); } }
@keyframes four-land { 50% { transform: translateY(-6%) scaleY(0.92); } }
@keyframes four-glow { to { outline: 3px solid var(--foreground); outline-offset: 2px; } }
@media (prefers-reduced-motion: reduce) {
  .four-falling, .four-won { animation: none; }
}
</style>
