<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { overall, POSITIONS, type Player } from '../model'
import { ownSquad } from '../season'
import { money, useManager } from './context'
import PlayerRow from './PlayerRow.vue'

/** The squad: every player with his state at a glance; a tap opens his card. */
const { t } = useI18n()
const { career, showPlayer } = useManager()

type Sort = 'pos' | 'ovr' | 'age' | 'fit'
const sort = ref<Sort>('pos')
const squad = computed(() => {
  const players = [...ownSquad(career.value)]
  const by: Record<Sort, (a: Player, b: Player) => number> = {
    pos: (a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || overall(b) - overall(a),
    ovr: (a, b) => overall(b) - overall(a),
    age: (a, b) => a.age - b.age,
    fit: (a, b) => a.fit - b.fit,
  }
  return players.sort(by[sort.value])
})
const wages = computed(() => squad.value.reduce((sum, player) => sum + player.wage, 0))
</script>

<template>
  <section class="grid gap-2 pb-2" data-squad>
    <div class="flex flex-wrap items-center gap-1.5">
      <h2 class="m-0 mr-auto text-lg font-black">{{ t('games.manager.screens.squad') }} <span class="text-sm text-muted-foreground">({{ squad.length }})</span></h2>
      <button v-for="option in (['pos', 'ovr', 'age', 'fit'] as const)" :key="option" type="button" class="border-2 px-2 py-0.5 text-xs font-bold" :class="sort === option ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" @click="sort = option">{{ t(`games.manager.sort.${option}`) }}</button>
    </div>
    <div class="grid gap-1">
      <PlayerRow v-for="player in squad" :key="player.id" :player="player" @open="showPlayer(player.id)" />
    </div>
    <p class="m-0 text-xs text-muted-foreground">{{ t('games.manager.squadWages', { money: money(career, wages) }) }}</p>
  </section>
</template>
