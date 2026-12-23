<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { clubById, countryOfClub } from '../model'
import { FLAGS } from '../names'
import { directMoves, leagueRounds, ownTier, standings } from '../season'
import { playoffPlaces } from '../playoffs'
import { useManager } from './context'

/** The tables of the three tiers, the latest results, and how far the cups have come. */
const { t } = useI18n()
const { career } = useManager()
type Tab = 'league' | 'cup' | 'cont'
const tab = ref<Tab>('league')
const tier = ref(ownTier(career.value))
const rows = computed(() => standings(career.value, tier.value))
/** The last league round played. */
const lastRound = computed(() => {
  const results = career.value.results[tier.value] ?? []
  for (let round = results.length - 1; round >= 0; round--) if (results[round]) return round
  return -1
})
const lastResults = computed(() => {
  const round = lastRound.value
  if (round < 0) return []
  const pairs = leagueRounds(career.value, tier.value)[round]!
  return pairs.map(([home, away], index) => ({ home, away, score: career.value.results[tier.value]![round]![index]! }))
})
const places = computed(() => playoffPlaces(career.value.country, tier.value, rows.value.length))
const zone = (index: number) => {
  if (tier.value > 0 && index < directMoves(career.value, tier.value - 1).up) return 'border-l-green-500'
  if (tier.value === 0 && index < 4) return 'border-l-sky-500'
  if (index >= rows.value.length - (tier.value < 2 ? directMoves(career.value, tier.value).down : 2)) return 'border-l-red-500'
  if (places.value.has(index)) return 'border-l-amber-500'
  return 'border-l-transparent'
}
/** This season's play-off ties that touch the tier shown: going up from it, or down out of it. */
const playoffTies = computed(() => {
  const playoffs = career.value.playoffs
  if (!playoffs || playoffs.season !== career.value.season) return []
  return playoffs.ties.filter((entry) => entry.clubs && (entry.line === tier.value || entry.line === tier.value - 1))
})
const legsText = (goals: [number, number][]) => goals.map(([a, b]) => `${a}:${b}`).join(' · ')
const club = (id: number) => clubById(career.value, id)
const knockout = computed(() => (tab.value === 'cup' ? career.value.cup : career.value.continental))
const inIt = computed(() => knockout.value.alive.includes(career.value.clubId))
const playedRounds = computed(() => knockout.value.ties.map((ties, round) => ({ round, tie: ties?.find((tie) => tie.includes(career.value.clubId)) })).filter((entry) => entry.tie))
</script>

<template>
  <section class="grid gap-2 pb-2" data-table>
    <div class="grid grid-cols-3 gap-1">
      <button v-for="option in (['league', 'cup', 'cont'] as const)" :key="option" type="button" class="border-2 py-1 text-sm font-black" :class="tab === option ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" :data-table-tab="option" @click="tab = option">{{ t(`games.manager.competition.${option}`) }}</button>
    </div>

    <template v-if="tab === 'league'">
      <div class="flex gap-1">
        <button v-for="option in [0, 1, 2]" :key="option" type="button" class="border-2 px-2 py-0.5 text-xs font-bold" :class="tier === option ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-card'" @click="tier = option">{{ t(`games.manager.tiers.${option}`) }}</button>
      </div>
      <div class="border-2 border-foreground bg-card shadow-[3px_3px_0_var(--hard-shadow)]">
        <div class="grid grid-cols-[1.5rem_1fr_1.6rem_2.2rem_2rem] gap-1 border-b-2 border-foreground px-1 py-0.5 text-[0.65rem] font-black uppercase">
          <span>#</span><span>{{ t('games.manager.club') }}</span><span class="text-right">{{ t('games.manager.playedShort') }}</span><span class="text-right">+/−</span><span class="text-right">{{ t('games.manager.pointsShort') }}</span>
        </div>
        <div v-for="(row, index) in rows" :key="row.club" class="grid grid-cols-[1.5rem_1fr_1.6rem_2.2rem_2rem] items-center gap-1 border-b border-l-4 border-b-foreground/10 px-1 py-0.5 text-sm" :class="[zone(index), row.club === career.clubId ? 'bg-primary/30 font-black' : '']" :data-row="row.club">
          <span class="font-mono text-xs">{{ index + 1 }}</span>
          <span class="flex min-w-0 items-center gap-1"><span class="h-3 w-3 shrink-0 border border-foreground/60" :style="{ background: club(row.club).colors[0] }" /><span class="truncate">{{ club(row.club).name }}</span></span>
          <span class="text-right font-mono text-xs">{{ row.played }}</span>
          <span class="text-right font-mono text-xs">{{ row.gf - row.ga > 0 ? '+' : '' }}{{ row.gf - row.ga }}</span>
          <span class="text-right font-mono font-black">{{ row.points }}</span>
        </div>
      </div>
      <div v-if="playoffTies.length" class="border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]" data-playoffs>
        <h3 class="m-0 mb-1 text-xs font-black uppercase">{{ t('games.manager.competition.playoff') }}</h3>
        <div v-for="entry in playoffTies" :key="entry.id" class="mt-1 grid gap-0.5 border-l-4 pl-1.5" :class="entry.final ? 'border-l-amber-500' : 'border-l-foreground/20'" :data-playoff-tie="entry.id">
          <span class="text-[0.6rem] font-black uppercase text-muted-foreground">{{ t(`games.manager.playoffRounds.${entry.stage}`) }} · {{ t(`games.manager.tiers.${entry.line}`) }}</span>
          <span class="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 text-xs" :class="entry.clubs!.includes(career.clubId) ? 'font-black' : ''">
            <span class="truncate text-right" :class="entry.winner === entry.clubs![0] ? 'font-black' : entry.winner ? 'opacity-50' : ''"><GameIcon v-if="entry.winner === entry.clubs![0]" name="check" /> {{ club(entry.clubs![0]).name }}</span>
            <span class="font-mono">{{ entry.goals.length ? legsText(entry.goals) : '–' }}<template v-if="entry.pens"> ({{ entry.pens[0] }}:{{ entry.pens[1] }} {{ t('games.manager.pens') }})</template></span>
            <span class="truncate" :class="entry.winner === entry.clubs![1] ? 'font-black' : entry.winner ? 'opacity-50' : ''">{{ club(entry.clubs![1]).name }} <GameIcon v-if="entry.winner === entry.clubs![1]" name="check" /></span>
          </span>
        </div>
      </div>
      <div v-if="lastResults.length" class="border-2 border-foreground/40 bg-card p-2">
        <h3 class="m-0 mb-1 text-xs font-black uppercase text-muted-foreground">{{ t('games.manager.round', { round: lastRound + 1 }) }}</h3>
        <div v-for="result in lastResults" :key="result.home" class="grid grid-cols-[1fr_auto_1fr] gap-2 text-xs" :class="result.home === career.clubId || result.away === career.clubId ? 'font-black' : ''">
          <span class="truncate text-right">{{ club(result.home).name }}</span>
          <span class="font-mono">{{ result.score[0] }}:{{ result.score[1] }}</span>
          <span class="truncate">{{ club(result.away).name }}</span>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]">
        <div class="text-sm font-black">{{ inIt ? t('games.manager.stillIn', { count: knockout.alive.length }) : knockout.ties.length || tab === 'cup' ? t('games.manager.out') : t('games.manager.notQualified') }}</div>
        <div v-for="{ round, tie } in playedRounds" :key="round" class="mt-1 flex items-center gap-2 text-sm">
          <span class="w-24 shrink-0 text-xs text-muted-foreground">{{ t(`games.manager.${tab}Rounds.${round}`) }}</span>
          <span class="min-w-0 flex-1 truncate">{{ FLAGS[countryOfClub(tie![0])] }} {{ club(tie![0]).name }} – {{ FLAGS[countryOfClub(tie![1])] }} {{ club(tie![1]).name }}</span>
          <GameIcon :name="tie![2] === career.clubId ? 'check' : 'cross'" />
        </div>
      </div>
      <div class="flex flex-wrap gap-1">
        <span v-for="id in knockout.alive" :key="id" class="border border-foreground/40 bg-card px-1 text-xs" :class="id === career.clubId ? 'bg-primary font-black' : ''">{{ tab === 'cont' ? FLAGS[countryOfClub(id)] : '' }} {{ club(id).name }}</span>
      </div>
    </template>
  </section>
</template>
