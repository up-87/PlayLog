<script setup lang="ts">
import { computed, provide, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGameSave, type GameProps, type GameResult } from '../registry'
import { clubById, type Career } from './model'
import { calendarOf, ownClub } from './season'
import { MANAGER, money, SCREENS, type Screen } from './ui/context'
import NewCareer from './ui/NewCareer.vue'
import OfficeView from './ui/OfficeView.vue'
import SquadView from './ui/SquadView.vue'
import TacticsView from './ui/TacticsView.vue'
import TrainingView from './ui/TrainingView.vue'
import ClubView from './ui/ClubView.vue'
import TableView from './ui/TableView.vue'
import MarketView from './ui/MarketView.vue'
import MatchDay from './ui/MatchDay.vue'
import PlayerCard from './ui/PlayerCard.vue'
import SackedView from './ui/SackedView.vue'

/*
 * The football manager: a career over many seasons, kept on this device after every step. Its
 * screens share the career through MANAGER; the office leads from week to week, the match day
 * opens over everything.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const keeper = useGameSave<Career>()
const restored = keeper.restored
const career = shallowRef<Career | undefined>(restored && restored.v === 1 ? restored : undefined)
const screen = ref<Screen>('office')
const playing = ref(false)
const shownPlayer = ref<number>()

function save() {
  if (career.value) keeper.save(career.value)
}
function act(change: (career: Career) => void) {
  if (!career.value) return
  change(career.value)
  triggerRef(career)
  save()
}
provide(MANAGER, {
  career: career as never,
  act,
  go: (to: Screen) => { screen.value = to },
  showPlayer: (id: number) => { shownPlayer.value = id },
})

function started(made: Career) {
  career.value = made
  save()
}

const club = computed(() => (career.value ? ownClub(career.value) : undefined))
const dateLabel = computed(() => {
  const c = career.value
  if (!c) return ''
  if (c.day < 0) return t('games.manager.preseason', { season: c.season })
  const days = calendarOf(c).days
  const date = days[Math.min(c.day, days.length - 1)]!
  return t('games.manager.dateLabel', { season: c.season, week: c.day + 1, weeks: days.length, kind: t(`games.manager.competition.${date.kind}`) })
})

/** The career is over: retired by choice, or no club wants the manager. */
function finish(outcome: 'DONE' | 'LOST') {
  const c = career.value!
  const seasons = c.history.length
  const trophies = c.honours.leagues + c.honours.cups + c.honours.continental
  emit('finished', {
    outcome,
    score: Math.round(c.rep),
    text: t(outcome === 'DONE' ? 'games.manager.retiredText' : 'games.manager.noOffersText', { seasons, trophies, promotions: c.honours.promotions, club: clubById(c, c.clubId).name }),
  })
}
</script>

<template>
  <div class="manager mx-auto flex h-full w-full max-w-3xl flex-col gap-2" data-manager>
    <NewCareer v-if="!career" :seed="props.seed" :level="props.level" @start="started" />
    <template v-else-if="club">
      <!-- The club's bar: crest, name, money, the week. -->
      <header class="flex items-center gap-2 border-2 border-foreground bg-card px-2 py-1 shadow-[3px_3px_0_var(--hard-shadow)]">
        <span class="crest grid h-8 w-8 shrink-0 place-items-center border-2 border-foreground text-[0.6rem] font-black" :style="{ background: club.colors[0], color: club.colors[1] }">{{ club.short }}</span>
        <div class="min-w-0 flex-1 leading-tight">
          <div class="truncate font-black" data-club-name>{{ club.name }}</div>
          <div class="truncate text-xs text-muted-foreground">{{ dateLabel }}</div>
        </div>
        <span class="border-2 border-foreground/70 px-2 py-0.5 font-mono text-sm font-black tabular-nums" :class="career.money < 0 ? 'bg-red-500 text-white' : 'bg-primary text-primary-foreground'" data-money>{{ money(career, career.money) }}</span>
      </header>

      <main class="min-h-0 flex-1 overflow-y-auto">
        <OfficeView v-if="screen === 'office'" @play="playing = true" @retire="finish('DONE')" />
        <SquadView v-else-if="screen === 'squad'" />
        <TacticsView v-else-if="screen === 'tactics'" />
        <TrainingView v-else-if="screen === 'training'" />
        <ClubView v-else-if="screen === 'club'" />
        <TableView v-else-if="screen === 'table'" />
        <MarketView v-else-if="screen === 'market'" />
      </main>

      <nav class="grid grid-cols-7 border-2 border-foreground bg-card shadow-[3px_3px_0_var(--hard-shadow)]" :aria-label="t('games.manager.menu')">
        <button
          v-for="item in SCREENS"
          :key="item.key"
          type="button"
          class="flex flex-col items-center gap-0.5 border-r border-foreground/20 py-1 text-[0.6rem] font-bold last:border-r-0"
          :class="screen === item.key ? 'bg-primary text-primary-foreground' : ''"
          :aria-current="screen === item.key ? 'page' : undefined"
          :data-screen="item.key"
          @click="screen = item.key"
        >
          <span class="text-lg leading-none">{{ item.icon }}</span>
          <span class="max-w-full truncate px-0.5">{{ t(`games.manager.screens.${item.key}`) }}</span>
        </button>
      </nav>

      <MatchDay v-if="playing" @done="playing = false" />
      <PlayerCard v-if="shownPlayer !== undefined" :id="shownPlayer" @close="shownPlayer = undefined" />
      <SackedView v-if="career.sacked" @over="finish('LOST')" />
    </template>
  </div>
</template>

<style scoped>
.crest { clip-path: polygon(0 0, 100% 0, 100% 70%, 50% 100%, 0 70%); }
</style>
