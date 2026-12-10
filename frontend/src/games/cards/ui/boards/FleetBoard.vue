<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { PLAYER_COLORS } from '../../../duel/duel'
import TurnBanner from '../../../duel/TurnBanner.vue'
import SeaGrid from '../../../fleet/SeaGrid.vue'
import { randomFleet, type Ship } from '../../../fleet/logic'
import { newSeed, Random } from '../../../random'
import type { FleetView } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Sea Battle at the table: each places a fleet, then they shoot in turns; who sinks all the other's ships wins. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as FleetView)
const you = computed(() => props.match.you)
const rival = computed(() => 1 - Math.max(0, you.value))
const rivalName = computed(() => props.match.seats[rival.value]?.name ?? '')
const placing = computed(() => view.value.phase === 'place')
const ready = computed(() => you.value < 0 || view.value.ready[you.value])
const myTurn = computed(() => !view.value.over && !placing.value && view.value.turn === you.value)

/** The fleet this phone proposes while placing: at random, shuffled anew at a tap. */
const draft = ref<Ship[]>(randomFleet(new Random(newSeed())))
const shuffle = () => { draft.value = randomFleet(new Random(newSeed())) }

const banner = computed(() => {
  if (placing.value) return ready.value ? t('games.cards.fleet.waitingPlace', { name: rivalName.value }) : t('games.fleet.place')
  return duelBanner(t, props.match, view.value)
})
const turnPlayer = computed(() => (view.value.over || placing.value ? undefined : playerOf(view.value, view.value.turn)))
const lastAt = (shooter: number) => (view.value.shot?.seat === shooter ? view.value.shot.cell : undefined)
</script>

<template>
  <div class="mx-auto grid w-full max-w-[min(34rem,calc((100svh-17rem)/1.6))] sm:max-w-[min(48rem,calc((100svh-15rem)*1.6))] gap-3 p-2 transition-colors duration-300" :style="{ background: turnPlayer === undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnPlayer]} 14%, transparent)` }" data-fleet>
    <TurnBanner :player="turnPlayer" :text="banner" />
    <template v-if="placing">
      <template v-if="!ready">
        <div class="mx-auto w-full max-w-[calc(100svh-19rem)]"><SeaGrid :fleet="draft" :label="t('games.fleet.yourFleet')" /></div>
        <div class="flex gap-2">
          <Button type="button" variant="outline" class="flex-1" data-shuffle @click="shuffle">🔀 {{ t('games.cards.fleet.shuffle') }}</Button>
          <Button type="button" class="flex-1" data-ready @click="act({ type: 'place', fleet: draft })">{{ t('games.fleet.ready') }}</Button>
        </div>
      </template>
      <div v-else-if="you >= 0" class="mx-auto w-full max-w-[calc(100svh-19rem)]"><SeaGrid :fleet="view.fleets[you] ?? []" :label="t('games.fleet.yourFleet')" /></div>
    </template>
    <!-- Narrow, the seas one under the other, the own smaller; wide, side by side. -->
    <div v-else class="grid gap-3 sm:grid-cols-[3fr_2fr] sm:items-start">
      <section class="grid gap-1" data-their-sea>
        <strong class="text-sm">{{ t('games.cards.fleet.seaOf', { name: rivalName }) }}</strong>
        <SeaGrid :marks="view.marks[Math.max(0, you)]" :fleet="view.fleets[rival] ?? []" :active="myTurn" :last="lastAt(Math.max(0, you))" :label="t('games.fleet.theirSea')" @cell="act({ type: 'shoot', cell: $event })" />
      </section>
      <section v-if="you >= 0" class="grid gap-1" data-your-sea>
        <strong class="text-sm">{{ t('games.fleet.yourSea') }}</strong>
        <div class="max-w-[60%] sm:max-w-none">
          <SeaGrid :marks="view.marks[rival]" :fleet="view.fleets[you] ?? []" :last="lastAt(rival)" :label="t('games.fleet.yourSea')" />
        </div>
      </section>
    </div>
  </div>
</template>
