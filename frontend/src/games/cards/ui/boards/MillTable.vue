<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../../../duel/duel'
import TurnBanner from '../../../duel/TurnBanner.vue'
import MillBoard from '../../../mill/MillBoard.vue'
import { phaseOf } from '../../../mill/logic'
import type { MillState } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Mill at the table: the first to move plays yellow. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as MillState)
const myTurn = computed(() => !view.value.over && view.value.turn === props.match.you)
const banner = computed(() => {
  const text = duelBanner(t, props.match, view.value)
  return view.value.over ? text : `${text} · ${t(`games.mill.phase.${phaseOf(view.value.position, view.value.position.turn)}`)}`
})
const turnPlayer = computed(() => (view.value.over ? undefined : playerOf(view.value, view.value.turn)))
</script>

<template>
  <div class="mx-auto grid w-full max-w-[min(30rem,calc(100svh-16rem))] gap-2 p-2 transition-colors duration-300" :style="{ background: turnPlayer === undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnPlayer]} 14%, transparent)` }" data-mill-table>
    <TurnBanner :player="turnPlayer" :text="banner" />
    <MillBoard :position="view.position" :can-play="myTurn" :last="view.last" @play="move => act(move)" />
  </div>
</template>
