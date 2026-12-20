<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { overall, playerById, POSITIONS, type Player } from '../model'
import { ownSquad, wageBill, wageBudget } from '../season'
import { money, useManager } from './context'
import PlayerRow from './PlayerRow.vue'

/** The squad: every player with his state at a glance; a tap opens his card. */
const { t } = useI18n()
const { career, showPlayer } = useManager()

type Sort = 'pos' | 'ovr' | 'age' | 'fit' | 'wage'
const sort = ref<Sort>('pos')
const squad = computed(() => {
  const players = [...ownSquad(career.value)]
  const by: Record<Sort, (a: Player, b: Player) => number> = {
    pos: (a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || overall(b) - overall(a),
    ovr: (a, b) => overall(b) - overall(a),
    age: (a, b) => a.age - b.age,
    fit: (a, b) => a.fit - b.fit,
    wage: (a, b) => b.wage - a.wage,
  }
  return players.sort(by[sort.value])
})
const wages = computed(() => wageBill(career.value))
const budget = computed(() => wageBudget(career.value))
/** Transfers agreed outside a window: they join when the next one opens. */
const arriving = computed(() => (career.value.pending ?? []).map((deal) => ({ deal, player: playerById(career.value, deal.player) })).filter((entry) => !!entry.player))
const wageText = (player: Player) => `${money(career.value, player.wage)}/${t('games.manager.weekShort')}`
</script>

<template>
  <section class="grid gap-2 pb-2" data-squad>
    <div class="flex flex-wrap items-center gap-1.5">
      <h2 class="m-0 mr-auto text-lg font-black">{{ t('games.manager.screens.squad') }} <span class="text-sm text-muted-foreground">({{ squad.length }})</span></h2>
      <button v-for="option in (['pos', 'ovr', 'age', 'fit', 'wage'] as const)" :key="option" type="button" class="border-2 px-2 py-0.5 text-xs font-bold" :class="sort === option ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" @click="sort = option">{{ t(`games.manager.sort.${option}`) }}</button>
    </div>
    <div class="grid gap-1">
      <PlayerRow v-for="player in squad" :key="player.id" :player="player" :extra="wageText(player)" @open="showPlayer(player.id)" />
    </div>
    <div v-if="arriving.length" class="grid gap-1" data-arriving>
      <h3 class="m-0 text-sm font-black uppercase">🗓️ {{ t('games.manager.arriving') }}</h3>
      <div v-for="{ deal, player } in arriving" :key="deal.player" class="opacity-70">
        <PlayerRow :player="player!" :extra="`${money(career, deal.terms.wage)}/${t('games.manager.weekShort')}`" @open="showPlayer(deal.player)" />
      </div>
    </div>
    <div class="border-2 border-foreground/50 bg-card p-1.5 text-xs" data-squad-wages>
      <div class="flex justify-between font-bold">
        <span>💶 {{ t('games.manager.squadWages', { money: money(career, wages) }) }}</span>
        <span :class="wages > budget ? 'text-red-600' : 'text-muted-foreground'">{{ t('games.manager.wageBudget', { money: money(career, budget) }) }}</span>
      </div>
      <div class="mt-1 h-2 border border-foreground/50 bg-muted"><div class="h-full" :class="wages > budget ? 'bg-red-500' : 'bg-green-600'" :style="{ width: `${Math.min(100, (wages / budget) * 100)}%` }" /></div>
      <p v-if="wages > budget" class="m-0 mt-1 text-red-600">{{ t('games.manager.overBudget') }}</p>
    </div>
  </section>
</template>
