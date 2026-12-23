<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { clubById, PLEDGES, type Pledge } from '../model'
import { beginSeason, boardOffer, sponsorOffers } from '../season'
import { money, useManager } from './context'

/** Before a season: how the last one went, then the goals with the board, the pledge to the fans and the sponsor. */
const { t } = useI18n()
const { career, act } = useManager()

const offer = computed(() => boardOffer(career.value))
const sponsors = computed(() => sponsorOffers(career.value))
const last = computed(() => career.value.history.at(-1))
const ambition = ref(1)
const pledge = ref<Pledge>('attack')
const sponsor = ref(0)

function kickOff() {
  act((c) => beginSeason(c, ambition.value, pledge.value, sponsor.value))
}
const card = (on: boolean) => (on ? 'border-foreground bg-primary/30 shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card')
</script>

<template>
  <section class="grid gap-3 pb-2" data-preseason>
    <div v-if="last" class="border-2 border-foreground bg-foreground p-3 text-background shadow-[3px_3px_0_var(--hard-shadow)]" data-last-season>
      <div class="text-xs font-black uppercase opacity-70">{{ t('games.manager.seasonReview', { season: last.season }) }}</div>
      <div class="mt-1 text-lg font-black">{{ t('games.manager.finished', { rank: last.rank, tier: t(`games.manager.tiers.${last.tier}`) }) }}</div>
      <div class="mt-1 text-sm"><GameIcon :name="last.met ? 'check' : 'cross'" /> {{ t(last.met ? 'games.manager.goalMet' : 'games.manager.goalMissed', { rank: last.goal }) }}</div>
      <div v-if="last.club !== career.clubId" class="mt-1 text-sm">💼 {{ t('games.manager.newClubNow', { club: clubById(career, career.clubId).name }) }}</div>
      <div class="mt-1 flex flex-wrap gap-2 text-sm">
        <span><GameIcon name="trophy" /> {{ career.honours.leagues }}</span><span><GameIcon name="medal" /> {{ career.honours.cups }}</span><span>🌍 {{ career.honours.continental }}</span><span>⬆️ {{ career.honours.promotions }}</span>
      </div>
    </div>

    <div>
      <h3 class="m-0 text-sm font-black uppercase">🏛️ {{ t('games.manager.ambitionTitle') }}</h3>
      <p class="m-0 mb-1 text-xs text-muted-foreground">{{ t('games.manager.ambitionHint', { rank: offer.expected }) }}</p>
      <div class="grid grid-cols-3 gap-1.5">
        <button v-for="(option, index) in offer.ambitions" :key="option.key" type="button" class="border-2 p-1.5 text-left text-xs" :class="card(ambition === index)" :data-ambition="option.key" @click="ambition = index">
          <div class="text-sm font-black">{{ t(`games.manager.ambitions.${option.key}`) }}</div>
          <div class="font-bold"><GameIcon name="target" /> {{ t('games.manager.goalRank', { rank: option.rank }) }}</div>
          <div>{{ t('games.manager.bonus', { money: money(career, option.bonus) }) }}</div>
          <div v-if="option.boost">{{ t('games.manager.boost', { money: money(career, option.boost) }) }}</div>
          <div v-if="option.trust">{{ t('games.manager.trust', { value: option.trust }) }}</div>
        </button>
      </div>
      <p class="m-0 mt-1 text-xs text-muted-foreground"><GameIcon name="trophy" /> {{ t('games.manager.goalCup', { round: t(`games.manager.cupRounds.${Math.min(5, offer.cup)}`) }) }}</p>
    </div>

    <div>
      <h3 class="m-0 mb-1 text-sm font-black uppercase">📣 {{ t('games.manager.pledgeTitle') }}</h3>
      <div class="grid grid-cols-3 gap-1.5">
        <button v-for="option in PLEDGES" :key="option" type="button" class="border-2 p-1.5 text-left text-xs" :class="card(pledge === option)" :data-pledge="option" @click="pledge = option">
          <div class="text-sm font-black">{{ t(`games.manager.pledges.${option}.short`) }}</div>
          <div>{{ t(`games.manager.pledges.${option}.long`) }}</div>
        </button>
      </div>
    </div>

    <div>
      <h3 class="m-0 mb-1 text-sm font-black uppercase">🤝 {{ t('games.manager.sponsorTitle') }}</h3>
      <div class="grid grid-cols-3 gap-1.5">
        <button v-for="(option, index) in sponsors" :key="option.key" type="button" class="border-2 p-1.5 text-left text-xs" :class="card(sponsor === index)" :data-sponsor="option.key" @click="sponsor = index">
          <div class="truncate text-sm font-black">{{ option.name }}</div>
          <div>{{ t('games.manager.perWeek', { money: money(career, option.weekly) }) }}</div>
          <div v-if="option.perWin">{{ t('games.manager.perWin', { money: money(career, option.perWin) }) }}</div>
          <div v-if="option.upfront">{{ t('games.manager.upfront', { money: money(career, option.upfront) }) }}</div>
        </button>
      </div>
    </div>

    <button type="button" class="h-12 border-2 border-foreground bg-primary text-lg font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)]" data-kick-off @click="kickOff">
      ⚽ {{ t('games.manager.kickOffSeason', { season: career.season }) }}
    </button>
  </section>
</template>
