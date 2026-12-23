<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Level } from '../../registry'
import { clubPower, makeWorld, type Career } from '../model'
import { COUNTRIES, FLAGS, type Country } from '../names'
import { newCareer } from '../season'
import { startCareer, startPreviews, type StartKind } from '../starts'
import { money } from './context'

/** A new career: the country, then one of its six starting clubs, each in its own setting; or any club at all. */
const props = defineProps<{ seed: string; level: Level }>()
const emit = defineEmits<{ start: [career: Career] }>()
const { t, locale } = useI18n()

const country = ref<Country>((COUNTRIES as readonly string[]).includes(locale.value) ? (locale.value as Country) : 'en')
const starts = computed(() => startPreviews(props.seed, props.level, country.value))
/** The setting chosen, or a club of the free list. */
const kind = ref<StartKind | undefined>('underdog')
const free = ref(false)
const tier = ref(2)
const world = computed(() => (free.value ? makeWorld(props.seed, props.level, country.value) : undefined))
const chosen = ref<number>(0)
watch(country, () => {
  kind.value = 'underdog'
  free.value = false
  tier.value = 2
})
const clubs = computed(() =>
  (world.value?.clubs ?? [])
    .filter((club) => club.tier === tier.value)
    .map((club) => ({ club, power: clubPower(world.value!.players.filter((player) => player.club === club.id)) }))
    .sort((a, b) => a.power - b.power),
)
function pickFree(id: number) {
  chosen.value = id
  kind.value = undefined
}
function pickStart(option: StartKind) {
  kind.value = option
  chosen.value = 0
}
const busy = ref(false)
const ready = computed(() => !!kind.value || !!chosen.value)

function start() {
  busy.value = true
  const picked = kind.value
  // Gives the button a moment to show it is working: dealing the other countries takes a little.
  window.setTimeout(() => emit('start', picked ? startCareer(props.seed, props.level, country.value, picked) : newCareer(props.seed, props.level, country.value, chosen.value)), 30)
}
const stars = (power: number) => Math.max(1, Math.min(5, Math.round((power - 38) / 7)))
const cash = (thousands: number) => money({ country: country.value }, thousands)
const seats = (count: number) => (count >= 1000 ? `${Math.round(count / 1000)}k` : String(count))
</script>

<template>
  <section class="grid gap-3" data-new-career>
    <div class="border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
      <h2 class="m-0 text-xl font-black">⚽ {{ t('games.manager.newCareer') }}</h2>
      <p class="m-0 mt-1 text-sm text-muted-foreground">{{ t('games.manager.newCareerHint') }}</p>
    </div>
    <div>
      <h3 class="m-0 mb-1 text-sm font-black uppercase">{{ t('games.manager.country') }}</h3>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="option in COUNTRIES"
          :key="option"
          type="button"
          class="flex items-center gap-1 border-2 px-2 py-1 text-sm font-bold"
          :class="country === option ? 'border-foreground bg-primary text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/40 bg-card'"
          :data-country="option"
          @click="country = option"
        >
          <span class="text-lg leading-none">{{ FLAGS[option] }}</span>{{ t(`games.manager.countries.${option}`) }}
        </button>
      </div>
    </div>
    <div class="grid max-h-[52cqh] gap-1.5 overflow-y-auto pr-1">
      <button
        v-for="option in starts"
        :key="option.kind"
        type="button"
        class="grid gap-1 border-2 p-2 text-left"
        :class="kind === option.kind ? 'border-foreground bg-primary/30 shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card'"
        :data-start="option.kind"
        :data-club="option.club.id"
        @click="pickStart(option.kind)"
      >
        <span class="flex items-center gap-2">
          <span class="grid h-7 w-7 shrink-0 place-items-center border border-foreground text-[0.55rem] font-black" :style="{ background: option.club.colors[0], color: option.club.colors[1] }">{{ option.club.short }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate font-black leading-tight">{{ option.club.name }}</span>
            <span class="block text-[0.65rem] font-black uppercase text-muted-foreground">{{ t(`games.manager.starts.${option.kind}.title`) }} · {{ t(`games.manager.tiers.${option.club.tier}`) }}</span>
          </span>
          <span class="shrink-0 text-xs" v-tooltip="t('games.manager.strength')" :aria-label="t('games.manager.strength')">{{ '★'.repeat(stars(option.power)) }}<span class="opacity-25">{{ '★'.repeat(5 - stars(option.power)) }}</span></span>
        </span>
        <span class="text-xs leading-snug">{{ t(`games.manager.starts.${option.kind}.text`, { club: option.club.name, town: option.club.town }) }}</span>
        <span class="flex flex-wrap gap-1 text-[0.7rem] font-bold">
          <span class="border border-foreground/50 bg-background px-1" v-tooltip="t('games.manager.startMoney')"><GameIcon name="coin" /> {{ cash(option.money) }}</span>
          <span class="border border-foreground/50 bg-background px-1" v-tooltip="t('games.manager.startSeats')">🏟️ {{ seats(option.seats) }}</span>
          <span class="border border-foreground/50 bg-background px-1" v-tooltip="t('games.manager.startFans')">📣 {{ option.fans }}</span>
          <span class="border border-foreground/50 bg-background px-1" v-tooltip="t('games.manager.startPatience')">🏛️ {{ '●'.repeat(option.patience) }}<span class="opacity-25">{{ '●'.repeat(5 - option.patience) }}</span></span>
          <span class="border border-foreground/50 bg-background px-1" v-tooltip="t('games.manager.startYouth')">🌱 {{ option.youth }}</span>
          <span v-if="option.loan" class="border border-red-500 bg-background px-1 text-red-600" v-tooltip="t('games.manager.startLoan')"><GameIcon name="coin" /> {{ t('games.manager.startLoanText', { weekly: cash(option.loan.weekly), weeks: option.loan.weeks }) }}</span>
        </span>
      </button>
      <button v-if="!free" type="button" class="border-2 border-dashed border-foreground/40 bg-card px-2 py-1.5 text-sm font-bold" data-free-choice @click="free = true">
        {{ t('games.manager.anyClub') }}
      </button>
      <div v-else class="grid gap-1">
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="option in [0, 1, 2]"
            :key="option"
            type="button"
            class="border-2 px-2 py-0.5 text-xs font-black uppercase"
            :class="tier === option ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'"
            :data-tier="option"
            @click="tier = option"
          >{{ t(`games.manager.tiers.${option}`) }}</button>
        </div>
        <button
          v-for="{ club, power } in clubs"
          :key="club.id"
          type="button"
          class="flex items-center gap-2 border-2 px-2 py-1 text-left"
          :class="chosen === club.id ? 'border-foreground bg-primary/30 shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card'"
          :data-free-club="club.id"
          @click="pickFree(club.id)"
        >
          <span class="grid h-6 w-6 shrink-0 place-items-center border border-foreground text-[0.5rem] font-black" :style="{ background: club.colors[0], color: club.colors[1] }">{{ club.short }}</span>
          <span class="min-w-0 flex-1 truncate font-bold">{{ club.name }}</span>
          <span class="text-xs" v-tooltip="t('games.manager.strength')" :aria-label="t('games.manager.strength')">{{ '★'.repeat(stars(power)) }}<span class="opacity-25">{{ '★'.repeat(5 - stars(power)) }}</span></span>
        </button>
      </div>
    </div>
    <button type="button" class="h-12 border-2 border-foreground bg-primary text-lg font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)] disabled:opacity-60" :disabled="busy || !ready" data-start-career @click="start">
      {{ busy ? t('games.manager.dealing') : t('games.manager.startCareer') }}
    </button>
  </section>
</template>
