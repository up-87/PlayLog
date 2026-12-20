<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Level } from '../../registry'
import { clubPower, makeWorld, startingClub, type Career } from '../model'
import { COUNTRIES, FLAGS, type Country } from '../names'
import { newCareer } from '../season'

/** A new career: the country, then the club; the smallest club of the third tier is chosen at first. */
const props = defineProps<{ seed: string; level: Level }>()
const emit = defineEmits<{ start: [career: Career] }>()
const { t, locale } = useI18n()

const country = ref<Country>((COUNTRIES as readonly string[]).includes(locale.value) ? (locale.value as Country) : 'en')
const tier = ref(2)
const world = computed(() => makeWorld(props.seed, props.level, country.value))
const chosen = ref<number>(startingClub(world.value.clubs).id)
watch(country, () => {
  tier.value = 2
  chosen.value = startingClub(world.value.clubs).id
})
const clubs = computed(() =>
  world.value.clubs
    .filter((club) => club.tier === tier.value)
    .map((club) => ({ club, power: clubPower(world.value.players.filter((player) => player.club === club.id)) }))
    .sort((a, b) => a.power - b.power),
)
const starting = computed(() => startingClub(world.value.clubs).id)
const busy = ref(false)

function start() {
  busy.value = true
  // Gives the button a moment to show it is working: dealing the other countries takes a little.
  window.setTimeout(() => emit('start', newCareer(props.seed, props.level, country.value, chosen.value)), 30)
}
const stars = (power: number) => Math.max(1, Math.min(5, Math.round((power - 38) / 7)))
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
    <div>
      <div class="mb-1 flex flex-wrap gap-1.5">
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
      <div class="grid max-h-[45cqh] gap-1 overflow-y-auto pr-1">
        <button
          v-for="{ club, power } in clubs"
          :key="club.id"
          type="button"
          class="flex items-center gap-2 border-2 px-2 py-1 text-left"
          :class="chosen === club.id ? 'border-foreground bg-primary/30 shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card'"
          :data-club="club.id"
          @click="chosen = club.id"
        >
          <span class="grid h-6 w-6 shrink-0 place-items-center border border-foreground text-[0.5rem] font-black" :style="{ background: club.colors[0], color: club.colors[1] }">{{ club.short }}</span>
          <span class="min-w-0 flex-1 truncate font-bold">{{ club.name }}</span>
          <span v-if="club.id === starting" class="border border-foreground bg-primary px-1 text-[0.6rem] font-black uppercase text-primary-foreground">{{ t('games.manager.suggested') }}</span>
          <span class="text-xs" :aria-label="t('games.manager.strength')">{{ '★'.repeat(stars(power)) }}<span class="opacity-25">{{ '★'.repeat(5 - stars(power)) }}</span></span>
        </button>
      </div>
    </div>
    <button type="button" class="h-12 border-2 border-foreground bg-primary text-lg font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)] disabled:opacity-60" :disabled="busy" data-start-career @click="start">
      {{ busy ? t('games.manager.dealing') : t('games.manager.startCareer') }}
    </button>
  </section>
</template>
