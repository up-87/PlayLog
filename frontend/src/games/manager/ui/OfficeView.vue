<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Random } from '../../random'
import { decide } from '../events'
import { clubById } from '../model'
import { calendarOf, completeDay, fixtureOn, rankOf, standings } from '../season'
import { money, useManager } from './context'
import { NOTE_ICONS, noteParams, noteText } from './texts'
import Preseason from './Preseason.vue'
import PressView from './PressView.vue'
import Meter from './Meter.vue'

/** The office: the next match, the decisions on the desk, the board and the fans, the news. */
const emit = defineEmits<{ play: []; retire: [] }>()
const { t } = useI18n()
const { career, act, go } = useManager()

const decisions = computed(() => career.value.notes.filter((note) => note.choices))
const news = computed(() => career.value.notes.filter((note) => !note.choices).slice(0, 8))
const today = computed(() => (career.value.day >= 0 ? fixtureOn(career.value) : undefined))
const upcoming = computed(() => {
  const c = career.value
  for (let day = c.day; day < calendarOf(c).days.length && day >= 0; day++) {
    const fixture = fixtureOn(c, day)
    if (fixture) return { ...fixture, day }
  }
  return undefined
})
const opponent = computed(() => {
  const next = upcoming.value
  if (!next) return undefined
  const id = next.home === career.value.clubId ? next.away : next.home
  return { club: clubById(career.value, id), home: next.home === career.value.clubId, rank: next.kind === 'league' && career.value.day > 0 ? rankOf(career.value, id) : 0 }
})
const rank = computed(() => (career.value.day > 0 ? rankOf(career.value) : 0))
const played = computed(() => {
  const tier = clubById(career.value, career.value.clubId).tier
  return career.value.day > 0 ? standings(career.value, tier).find((row) => row.club === career.value.clubId)?.played ?? 0 : 0
})

/** What a decision changed, floated over the desk for a moment. */
const changes = ref<{ key: number; items: { label: string; value: string; good: boolean }[] }>()
const pile = ref<HTMLElement>()

function choose(noteId: number, choice: string) {
  const before = { money: career.value.money, fans: career.value.fans, board: career.value.board }
  act((c) => decide(c, noteId, choice, new Random(c.seed, `decide|${noteId}|${choice}`)))
  const after = career.value
  const items = [
    { label: '💰', delta: after.money - before.money, text: (d: number) => money(after, d, true) },
    { label: '📣', delta: after.fans - before.fans, text: (d: number) => `${d > 0 ? '+' : ''}${Math.round(d)}` },
    { label: '🏛️', delta: after.board - before.board, text: (d: number) => `${d > 0 ? '+' : ''}${Math.round(d)}` },
  ].filter((item) => Math.abs(item.delta) >= 0.5).map((item) => ({ label: item.label, value: item.text(item.delta), good: item.delta > 0 }))
  if (items.length) {
    const key = Date.now()
    changes.value = { key, items }
    window.setTimeout(() => { if (changes.value?.key === key) changes.value = undefined }, 2400)
  }
}

/** On to the next match: days without one pass at once; decisions on the desk come first. */
function proceed() {
  if (decisions.value.length) {
    pile.value?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300 })
    return
  }
  if (today.value) {
    emit('play')
    return
  }
  act((c) => {
    let guard = 0
    while (c.day >= 0 && !fixtureOn(c) && !c.sacked && !c.notes.some((note) => note.choices) && guard++ < 60) completeDay(c)
  })
}

const confirmRetire = ref(false)
const competition = (kind: string) => t(`games.manager.competition.${kind}`)
const round = computed(() => {
  const next = upcoming.value
  if (!next) return ''
  if (next.kind === 'playoff') return t(`games.manager.playoffRounds.${next.round}`) + (next.leg ? ` · ${t('games.manager.leg', { leg: next.leg })}` : '')
  return next.kind === 'league' ? t('games.manager.round', { round: next.round + 1 }) : t(`games.manager.${next.kind}Rounds.${next.round}`)
})
</script>

<template>
  <Preseason v-if="career.day < 0" />
  <section v-else class="grid gap-2 pb-2" data-office>
    <!-- The next match. -->
    <div class="relative border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]" data-next-match>
      <template v-if="upcoming && opponent">
        <div class="flex items-center justify-between text-xs font-black uppercase text-muted-foreground">
          <span>{{ competition(upcoming.kind) }} · {{ round }}</span>
          <span>{{ today ? t('games.manager.today') : t('games.manager.inWeeks', { count: upcoming.day - career.day }, upcoming.day - career.day) }}</span>
        </div>
        <div class="mt-1 flex items-center gap-2">
          <span class="grid h-10 w-10 shrink-0 place-items-center border-2 border-foreground text-xs font-black" :style="{ background: opponent.club.colors[0], color: opponent.club.colors[1] }">{{ opponent.club.short }}</span>
          <div class="min-w-0 flex-1">
            <div class="truncate text-lg font-black leading-tight" data-opponent>{{ opponent.home ? t('games.manager.vsHome', { club: opponent.club.name }) : t('games.manager.vsAway', { club: opponent.club.name }) }}</div>
            <div class="text-xs text-muted-foreground">
              <span v-if="opponent.rank">{{ t('games.manager.theirRank', { rank: opponent.rank }) }} · </span>
              <span v-if="rank">{{ t('games.manager.ourRank', { rank, played }) }}</span>
            </div>
          </div>
        </div>
      </template>
      <div v-else class="font-bold">{{ t('games.manager.noMatches') }}</div>
      <button type="button" class="mt-2 h-11 w-full border-2 border-foreground bg-primary text-base font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)] active:translate-x-px active:translate-y-px" data-continue @click="proceed">
        {{ decisions.length ? t('games.manager.decideFirst', { count: decisions.length }) : today ? `⚽ ${t('games.manager.toMatch')}` : `▶ ${t('games.manager.continue')}` }}
      </button>
    </div>

    <!-- The decisions on the desk: a pile, the top one to decide. -->
    <div v-if="decisions.length" ref="pile" class="relative" data-decisions>
      <div v-for="n in Math.min(2, decisions.length - 1)" :key="n" class="absolute inset-0 border-2 border-foreground bg-card" :style="{ transform: `translate(${n * 4}px, ${n * 4}px)`, zIndex: -n }" />
      <div class="relative border-2 border-foreground bg-[#fffbe8] p-3 text-[#1f1d16] shadow-[3px_3px_0_var(--hard-shadow)]" :data-note="decisions[0]!.key">
        <div class="flex items-start gap-2">
          <span class="text-2xl leading-none">{{ NOTE_ICONS[decisions[0]!.key] ?? '✉️' }}</span>
          <p class="m-0 flex-1 text-sm font-semibold">{{ noteText(t, decisions[0]!) }}</p>
          <span v-if="decisions.length > 1" class="border border-[#1f1d16] px-1 text-xs font-black">+{{ decisions.length - 1 }}</span>
        </div>
        <div class="mt-2 grid gap-1.5" :class="decisions[0]!.choices!.length > 2 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'">
          <button
            v-for="choice in decisions[0]!.choices"
            :key="choice"
            type="button"
            class="min-h-9 border-2 border-[#1f1d16] bg-white px-2 py-1 text-sm font-bold hover:bg-[#ffe17a]"
            :data-choice="choice"
            @click="choose(decisions[0]!.id, choice)"
          >{{ t(`games.manager.events.${decisions[0]!.key}.${choice}`, noteParams(t, decisions[0]!)) }}</button>
        </div>
      </div>
    </div>
    <Transition name="manager-float">
      <div v-if="changes" :key="changes.key" class="pointer-events-none flex justify-center gap-2" data-changes>
        <span v-for="item in changes.items" :key="item.label" class="border-2 border-foreground px-2 py-0.5 text-sm font-black shadow-[2px_2px_0_var(--hard-shadow)]" :class="item.good ? 'bg-green-400 text-black' : 'bg-red-400 text-black'">{{ item.label }} {{ item.value }}</span>
      </div>
    </Transition>

    <!-- The last match. -->
    <button v-if="career.report" type="button" class="flex items-center gap-2 border-2 border-foreground/60 bg-card px-2 py-1 text-left text-sm" data-last-report @click="go('table')">
      <span class="text-xs font-black uppercase text-muted-foreground">{{ t('games.manager.lastMatch') }}</span>
      <span class="min-w-0 flex-1 truncate font-bold">{{ clubById(career, career.report.home).short }} {{ career.report.score[0] }}:{{ career.report.score[1] }} {{ clubById(career, career.report.away).short }}<template v-if="career.report.pens"> ({{ career.report.pens[0] }}:{{ career.report.pens[1] }} {{ t('games.manager.pens') }})</template></span>
      <span v-if="career.report.attendance" class="text-xs text-muted-foreground"><GameIcon name="people" /> {{ career.report.attendance.toLocaleString() }}</span>
    </button>

    <!-- The board and the fans. -->
    <div class="grid grid-cols-2 gap-2">
      <Meter icon="🏛️" :label="t('games.manager.board')" :value="career.board" data-board />
      <Meter icon="📣" :label="t('games.manager.fans')" :value="career.fans" data-fans />
    </div>
    <div v-if="career.goal" class="flex flex-wrap gap-1.5 text-xs" data-goals>
      <span class="border-2 border-foreground/50 bg-card px-1.5 py-0.5 font-bold" :class="rank && rank <= career.goal.rank ? 'border-green-600' : rank ? 'border-red-500' : ''"><GameIcon name="target" /> {{ t('games.manager.goalRank', { rank: career.goal.rank }) }}</span>
      <span class="border-2 border-foreground/50 bg-card px-1.5 py-0.5 font-bold"><GameIcon name="trophy" /> {{ t('games.manager.goalCup', { round: t(`games.manager.cupRounds.${Math.min(5, career.goal.cup)}`) }) }}</span>
      <span class="border-2 border-foreground/50 bg-card px-1.5 py-0.5 font-bold">🤝 {{ t(`games.manager.pledges.${career.goal.pledge}.short`) }}</span>
      <span class="border-2 border-foreground/50 bg-card px-1.5 py-0.5 font-bold"><GameIcon name="star" /> {{ t('games.manager.reputation', { value: Math.round(career.rep) }) }}</span>
    </div>

    <!-- The local paper. -->
    <PressView />

    <!-- The news. -->
    <div v-if="news.length" class="grid gap-1" data-news>
      <h3 class="m-0 text-xs font-black uppercase text-muted-foreground">{{ t('games.manager.newsTitle') }}</h3>
      <div v-for="note in news" :key="note.id" class="flex items-start gap-2 border-l-4 border-foreground/60 bg-card px-2 py-1 text-sm" :data-news-key="note.key">
        <span class="leading-tight">{{ NOTE_ICONS[note.key] ?? '📰' }}</span>
        <span class="flex-1 leading-tight">{{ noteText(t, note) }}</span>
      </div>
    </div>

    <div class="mt-2 flex justify-end">
      <button v-if="!confirmRetire" type="button" class="text-xs text-muted-foreground underline" data-retire @click="confirmRetire = true">{{ t('games.manager.retire') }}</button>
      <span v-else class="flex items-center gap-2 text-xs">
        {{ t('games.manager.retireConfirm') }}
        <button type="button" class="border-2 border-foreground bg-red-500 px-2 py-0.5 font-bold text-white" data-retire-yes @click="emit('retire')">{{ t('games.manager.retireYes') }}</button>
        <button type="button" class="border-2 border-foreground bg-card px-2 py-0.5 font-bold" @click="confirmRetire = false">{{ t('games.manager.retireNo') }}</button>
      </span>
    </div>
  </section>
</template>

<style scoped>
.manager-float-enter-active { animation: manager-float 2.4s ease-out; }
.manager-float-leave-active { transition: opacity 0.2s; }
.manager-float-leave-to { opacity: 0; }
@keyframes manager-float { 0% { transform: translateY(8px); opacity: 0; } 12% { transform: translateY(0); opacity: 1; } 80% { opacity: 1; } 100% { transform: translateY(-10px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .manager-float-enter-active { animation: none; } }
</style>
