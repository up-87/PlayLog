<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { clubById, countryOfClub } from '../model'
import { FLAGS } from '../names'
import { acceptJob } from '../season'
import { useManager } from './context'

/** Sacked: the clubs that still want the manager, or the end of the career when none does. */
const emit = defineEmits<{ over: [] }>()
const { t } = useI18n()
const { career, act, go } = useManager()
const offers = computed(() => career.value.sacked?.offers.map((id) => clubById(career.value, id)) ?? [])

function take(id: number) {
  act((c) => acceptJob(c, id))
  go('office')
}
</script>

<template>
  <div class="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3" data-sacked>
    <div class="w-full max-w-sm border-2 border-foreground bg-card p-4 shadow-[6px_6px_0_var(--hard-shadow)]" role="dialog">
      <div class="text-4xl"><GameIcon name="box" /></div>
      <h2 class="m-0 mt-1 text-xl font-black">{{ t('games.manager.sackedTitle') }}</h2>
      <p class="m-0 mt-1 text-sm">{{ offers.length ? t('games.manager.sackedOffers') : t('games.manager.sackedNone') }}</p>
      <div class="mt-3 grid gap-1.5">
        <button v-for="club in offers" :key="club.id" type="button" class="flex items-center gap-2 border-2 border-foreground bg-card px-2 py-1.5 text-left shadow-[2px_2px_0_var(--hard-shadow)] hover:bg-primary/30" :data-offer="club.id" @click="take(club.id)">
          <span class="text-lg">{{ FLAGS[countryOfClub(club.id)] }}</span>
          <span class="grid h-7 w-7 place-items-center border border-foreground text-[0.55rem] font-black" :style="{ background: club.colors[0], color: club.colors[1] }">{{ club.short }}</span>
          <span class="min-w-0 flex-1"><b class="block truncate">{{ club.name }}</b><span class="text-xs text-muted-foreground">{{ t(`games.manager.tiers.${club.tier}`) }}</span></span>
        </button>
      </div>
      <button v-if="!offers.length" type="button" class="mt-3 h-10 w-full border-2 border-foreground bg-primary font-black text-primary-foreground" data-career-over @click="emit('over')">{{ t('games.manager.endCareer') }}</button>
    </div>
  </div>
</template>
