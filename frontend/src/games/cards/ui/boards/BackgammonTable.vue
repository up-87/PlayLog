<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS } from '../../../duel/duel'
import TurnBanner from '../../../duel/TurnBanner.vue'
import BackgammonBoard from '../../../backgammon/BackgammonBoard.vue'
import { applyStep, diceOf, legalSteps, outcome, pips, type Player, type Step } from '../../../backgammon/logic'
import type { BackgammonState } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Backgammon at the table: the first to move plays yellow and opens; each phone sees its own home at the bottom right. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as BackgammonState)
const myTurn = computed(() => !view.value.over && view.value.turn === props.match.you)
/** The dice played so far this turn, on this phone only until the turn is sent. */
const done = ref<Step[]>([])
watch(() => view.value.seq, () => (done.value = []))
const position = computed(() => done.value.reduce(applyStep, view.value.position))
const legal = computed(() => (myTurn.value ? legalSteps(view.value.position, view.value.roll, done.value) : []))
const complete = computed(() => myTurn.value && done.value.length > 0 && !legal.value.length)
const me = computed<Player>(() => (props.match.you === undefined ? 1 : ((playerOf(view.value, props.match.you) + 1) as Player)))
const marks = computed(() => (view.value.last ?? []).flatMap(each => [each.from, each.to]).filter(point => point >= 0 && point < 24))
const banner = computed(() => {
  const text = duelBanner(t, props.match, view.value)
  const passed = view.value.passed
  if (!view.value.over && passed) return `${t('games.backgammon.noMove', { player: props.match.seats[passed.seat]?.name ?? '' })} · ${text}`
  return complete.value ? `${text} · ${t('games.backgammon.confirm')}` : text
})
const turnPlayer = computed(() => (view.value.over ? undefined : playerOf(view.value, view.value.turn)))

function step(chosen: Step) {
  done.value = [...done.value, chosen]
  if (outcome(position.value)) send()
}
function send() {
  act({ steps: done.value })
}
</script>

<template>
  <div class="mx-auto grid w-full max-w-[min(40rem,calc((100svh-16rem)*1.3))] gap-2 p-2 transition-colors duration-300" :style="{ background: turnPlayer === undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnPlayer]} 14%, transparent)` }" data-backgammon-table>
    <TurnBanner :player="turnPlayer" :text="banner" />
    <div class="flex justify-center gap-4 font-mono text-sm font-black">
      <span v-for="seat in [view.first, 1 - view.first]" :key="seat" class="flex items-center gap-1.5">
        <span class="size-4 rounded-full border-2 border-black/60" :style="{ background: PLAYER_COLORS[playerOf(view, seat)] }" />
        {{ pips(position, (playerOf(view, seat) + 1) as Player) }} <span class="max-w-24 truncate text-xs font-bold text-muted-foreground">{{ match.seats[seat]?.name }}</span>
      </span>
    </div>
    <BackgammonBoard :position="position" :bottom="me" :steps="legal" :dice="view.over ? [] : diceOf(view.roll)" :used="done.length" :marks="marks" @step="step" />
    <div class="flex min-h-10 justify-center gap-2">
      <button v-if="myTurn && done.length" type="button" class="border-2 border-foreground/80 bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-undo @click="done = done.slice(0, -1)">↶ {{ t('games.undo') }}</button>
      <button v-if="complete" type="button" class="border-2 border-foreground/80 bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-done @click="send">✓ {{ t('games.backgammon.done') }}</button>
    </div>
  </div>
</template>
