<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { playerById, POSITIONS, type Pos } from '../model'
import { demandsOf } from '../negotiation'
import { askingPrice, calendarOf, marketOpen, wouldJoin } from '../season'
import { money, useManager } from './context'
import PlayerRow from './PlayerRow.vue'

/** The market: players other clubs would sell, and those without a club; and our own on the list. */
const { t } = useI18n()
const { career, showPlayer } = useManager()
const filter = ref<Pos | 'all'>('all')
const open = computed(() => career.value.day < 0 || marketOpen(career.value))
/** Weeks until the next window opens: the winter break, or the summer. */
const untilOpen = computed(() => {
  const calendar = calendarOf(career.value)
  return (career.value.day < calendar.winter ? calendar.winter : calendar.days.length) - career.value.day
})
const offers = computed(() =>
  career.value.market
    .map((id) => playerById(career.value, id))
    .filter((player) => !!player && player.club !== career.value.clubId && (filter.value === 'all' || player.pos === filter.value))
    .map((player) => player!),
)
const listed = computed(() => career.value.listed.map((id) => playerById(career.value, id)).filter((player) => !!player).map((player) => player!))
const price = (id: number) => {
  const player = playerById(career.value, id)!
  const wage = `${money(career.value, demandsOf(career.value, player, false).wage)}/${t('games.manager.weekShort')}`
  return player.club === 0 ? `${t('games.manager.freeAgentShort')} · ${wage}` : `${money(career.value, askingPrice(player))} · ${wage}`
}
</script>

<template>
  <section class="grid gap-2 pb-2" data-market>
    <div class="flex items-center gap-2">
      <h2 class="m-0 flex-1 text-lg font-black">{{ t('games.manager.screens.market') }}</h2>
      <span class="border-2 px-2 py-0.5 text-xs font-black" :class="open ? 'border-green-600 bg-green-500/20' : 'border-red-500 bg-red-500/10'">{{ open ? t('games.manager.windowOpen') : t('games.manager.windowClosed') }}</span>
    </div>
    <p v-if="!open" class="m-0 border-2 border-amber-500 bg-amber-500/15 px-2 py-1 text-xs font-bold" data-window-shut>🗓️ {{ t('games.manager.windowShutHint', { count: untilOpen }, untilOpen) }}</p>
    <div class="flex flex-wrap gap-1">
      <button v-for="option in (['all', ...POSITIONS] as const)" :key="option" type="button" class="border-2 px-2 py-0.5 text-xs font-bold" :class="filter === option ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" @click="filter = option">{{ option === 'all' ? t('games.manager.all') : t(`games.manager.pos.${option}`) }}</button>
    </div>
    <div class="grid gap-1">
      <div v-for="player in offers" :key="player.id" :class="wouldJoin(career, player) ? '' : 'opacity-55'">
        <PlayerRow :player="player" :extra="price(player.id)" @open="showPlayer(player.id)" />
      </div>
      <p v-if="!offers.length" class="m-0 text-sm text-muted-foreground">{{ t('games.manager.marketEmpty') }}</p>
    </div>
    <p class="m-0 text-xs text-muted-foreground">{{ t('games.manager.marketHint') }}</p>
    <div v-if="listed.length" class="grid gap-1">
      <h3 class="m-0 text-sm font-black uppercase">🏷️ {{ t('games.manager.ourListed') }}</h3>
      <PlayerRow v-for="player in listed" :key="player.id" :player="player" @open="showPlayer(player.id)" />
    </div>
  </section>
</template>
