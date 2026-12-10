<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../../../duel/duel'
import TurnBanner from '../../../duel/TurnBanner.vue'
import type { GridState } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Tic Tac Toe at the table: three in a row wins; the first to move plays X. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as GridState)
const myTurn = computed(() => !view.value.over && view.value.turn === props.match.you)
const banner = computed(() => duelBanner(t, props.match, view.value))
const turnPlayer = computed(() => (view.value.over ? undefined : playerOf(view.value, view.value.turn)))
</script>

<template>
  <div class="mx-auto grid w-full max-w-[min(24rem,calc(100svh-14rem))] gap-3 p-2 transition-colors duration-300" :style="{ background: turnPlayer === undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnPlayer]} 14%, transparent)` }" data-ttt>
    <TurnBanner :player="turnPlayer" :text="banner" />
    <div class="ttt-board grid aspect-square w-full grid-cols-3 gap-2 border-2 border-foreground/80 bg-foreground/80 p-2 select-none" role="grid" :aria-label="t('games.ttt.board')">
      <button
        v-for="(value, cell) in view.board"
        :key="cell"
        type="button"
        class="relative grid place-items-center bg-card"
        :class="{ 'ttt-won': view.line?.includes(cell) }"
        :disabled="!myTurn || !!value"
        :aria-label="value ? match.seats[value === 1 ? view.first : 1 - view.first]?.name : t('games.ttt.cell', { cell: cell + 1 })"
        :data-cell="cell"
        :data-mark="value || undefined"
        @click="act({ move: cell })"
      >
        <svg v-if="value === 1" viewBox="0 0 10 10" class="ttt-mark size-[70%]" shape-rendering="crispEdges" aria-hidden="true">
          <path d="M0 0h2v1h1v1h1v1h2v-1h1v-1h1v-1h2v2h-1v1h-1v1h-1v2h1v1h1v1h1v2h-2v-1h-1v-1h-1v-1h-2v1h-1v1h-1v1h-2v-2h1v-1h1v-1h1v-2h-1v-1h-1v-1h-1z" :fill="PLAYER_COLORS[0]" stroke="#14120c" stroke-width="0.5" />
        </svg>
        <svg v-else-if="value === 2" viewBox="0 0 10 10" class="ttt-mark size-[70%]" shape-rendering="crispEdges" aria-hidden="true">
          <path d="M3 0h4v1h2v2h1v4h-1v2h-2v1h-4v-1h-2v-2h-1v-4h1v-2h2zM4 3v1h-1v2h1v1h2v-1h1v-2h-1v-1z" fill-rule="evenodd" :fill="PLAYER_COLORS[1]" stroke="#14120c" stroke-width="0.5" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.ttt-board { box-shadow: 4px 4px 0 var(--hard-shadow); }
.ttt-mark { animation: ttt-in 200ms cubic-bezier(0.2, 0.8, 0.3, 1.3); }
.ttt-won { animation: ttt-blink 600ms 300ms ease-in-out infinite alternate; }
@keyframes ttt-in { from { transform: scale(0.2) rotate(-20deg); opacity: 0; } }
@keyframes ttt-blink { to { background: color-mix(in srgb, var(--primary) 45%, var(--card)); } }
@media (prefers-reduced-motion: reduce) {
  .ttt-mark, .ttt-won { animation: none; }
}
</style>
