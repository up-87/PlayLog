<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../../../duel/duel'
import TurnBanner from '../../../duel/TurnBanner.vue'
import ReversiBoard from '../../../reversi/ReversiBoard.vue'
import { count } from '../../../reversi/logic'
import type { ReversiState } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Reversi at the table: the first to move plays yellow. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as ReversiState)
const myTurn = computed(() => !view.value.over && view.value.turn === props.match.you)
const banner = computed(() => duelBanner(t, props.match, view.value))
const turnPlayer = computed(() => (view.value.over ? undefined : playerOf(view.value, view.value.turn)))
</script>

<template>
  <div class="mx-auto grid w-full max-w-[min(30rem,calc(100svh-15rem))] gap-2 p-2 transition-colors duration-300" :style="{ background: turnPlayer === undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnPlayer]} 14%, transparent)` }" data-reversi-table>
    <TurnBanner :player="turnPlayer" :text="banner" />
    <div class="flex justify-center gap-4 font-mono text-sm font-black">
      <span v-for="seat in [view.first, 1 - view.first]" :key="seat" class="flex items-center gap-1.5">
        <span class="size-4 rounded-full border-2 border-black/60" :style="{ background: PLAYER_COLORS[playerOf(view, seat)] }" />
        {{ count(view.board, playerOf(view, seat) + 1) }} <span class="max-w-24 truncate text-xs font-bold text-muted-foreground">{{ match.seats[seat]?.name }}</span>
      </span>
    </div>
    <ReversiBoard :board="view.board" :turn="turnPlayer === undefined ? undefined : turnPlayer + 1" :can-play="myTurn" :last="view.last" @play="cell => act({ move: cell })" />
  </div>
</template>
