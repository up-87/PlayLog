<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../../../duel/duel'
import TurnBanner from '../../../duel/TurnBanner.vue'
import CheckersBoard from '../../../checkers/CheckersBoard.vue'
import type { CheckersState } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Checkers at the table: the first to move plays yellow; each phone sees its own pieces at the bottom. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as CheckersState)
const myTurn = computed(() => !view.value.over && view.value.turn === props.match.you)
const banner = computed(() => duelBanner(t, props.match, view.value))
const turnPlayer = computed(() => (view.value.over ? undefined : playerOf(view.value, view.value.turn)))
const flipped = computed(() => props.match.you >= 0 && playerOf(view.value, props.match.you) === 1)
</script>

<template>
  <div class="mx-auto grid w-full max-w-[min(30rem,calc(100svh-14rem))] gap-2 p-2 transition-colors duration-300" :style="{ background: turnPlayer === undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnPlayer]} 14%, transparent)` }" data-checkers-table>
    <TurnBanner :player="turnPlayer" :text="banner" />
    <CheckersBoard :board="view.board" :turn="turnPlayer === undefined ? undefined : turnPlayer + 1" :can-play="myTurn" :last="view.last" :flipped="flipped" @play="move => act(move)" />
  </div>
</template>
