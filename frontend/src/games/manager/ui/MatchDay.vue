<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGamePaused } from '../../registry'
import { changeFormation, clockOf, stepMinute, substitute, type MatchEvent, type Side } from '../match'
import { clubById, FORMATION_NAMES, LEVEL_RULES, ratingAt, type Formation, type Mentality } from '../model'
import { completeDay, leagueRounds, matchRandom, prepareMatch, rankOf, type Prepared } from '../season'
import { fitColor, money, POS_COLORS, useManager } from './context'
import Scoreboard from './Scoreboard.vue'
import PitchView from './PitchView.vue'
import TacticsView from './TacticsView.vue'

/**
 * Match day: the line-up first, then the match as it runs on the stadium's scoreboard and a pitch
 * seen from above, the latest moment told in one line; at the break a word to the team; at the end
 * the result, the crowd, the money and the other results.
 */
const emit = defineEmits<{ done: [] }>()
const { t } = useI18n()
const { career, act, go } = useManager()
const paused = useGamePaused()

let random = matchRandom(career.value)
const prepared = shallowRef<Prepared | undefined>(prepareMatch(career.value, random))
/** The match as it runs: mutated minute by minute, so redrawn by hand (see redraw). */
const state = shallowRef(prepared.value?.state)
const frame = ref(0)
function redraw() {
  triggerRef(state)
  frame.value++
}
const ownSide = computed<Side>(() => (state.value?.sides[0].club === career.value.clubId ? 0 : 1))
const home = computed(() => clubById(career.value, state.value!.sides[0].club))
const away = computed(() => clubById(career.value, state.value!.sides[1].club))
const kind = computed(() => (career.value.report?.kind ?? 'league'))

type Phase = 'pre' | 'live' | 'break' | 'report'
const phase = ref<Phase>('pre')
const speed = ref(1)
const SPEEDS = [700, 330, 110]
const running = ref(false)
const goal = ref<{ key: number; side: Side }>()
const showLog = ref(false)
const subbing = ref<number>()
const shaping = ref(false)
/** The word said at the break, once. */
const talked = ref<'calm' | 'fire' | 'praise'>()
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const find = (id: number | undefined) => (id ? prepared.value?.find(id) : undefined)
const name = (id: number | undefined) => find(id)?.name ?? '?'
const clubName = (side: Side) => (side === 0 ? home.value.name : away.value.name)

function eventText(event: MatchEvent): string {
  return t(`games.manager.ticker.${event.kind}.${event.variant % 3}`, {
    player: name(event.player), other: name(event.other), team: clubName(event.side), minute: clockOf(event),
    score: `${event.score[0]}:${event.score[1]}`,
  })
}
/** The latest moment worth a line. */
const latest = computed(() => {
  const events = state.value?.events ?? []
  return [...events].reverse().find((event) => event.kind !== 'save' || event.minute > 0)
})
const boardMessage = computed(() => {
  const event = latest.value
  if (!event) return ''
  const minute = `${clockOf(event)}'`
  if (event.kind === 'goal' || event.kind === 'penGoal') return `${t('games.manager.boardGoal')} ${name(event.player)} ${minute}`
  if (event.kind === 'red' || event.kind === 'secondYellow') return `${t('games.manager.boardRed')} ${name(event.player)} ${minute}`
  if (event.kind === 'sub') return `${t('games.manager.boardSub')} ${name(event.player)} ${minute}`
  if (event.kind === 'half') return t('games.manager.boardHalf')
  if (event.kind === 'end') return t('games.manager.boardEnd')
  return ''
})
const scorers = computed(() => (state.value?.events ?? []).filter((event) => event.kind === 'goal' || event.kind === 'penGoal').map((event) => ({ name: name(event.player), minute: event.minute, side: event.side })))
const timeline = computed(() => (state.value?.events ?? []).filter((event) => ['goal', 'penGoal', 'yellow', 'red', 'secondYellow', 'injury', 'sub'].includes(event.kind)))
const ICONS: Record<string, string> = { goal: '⚽', penGoal: '⚽', yellow: '🟨', red: '🟥', secondYellow: '🟥', injury: '✚', sub: '🔁' }

/** The line-up changed before kick-off, right here: the match is set up again with it. */
const editing = ref(false)
function lineupDone() {
  editing.value = false
  random = matchRandom(career.value)
  prepared.value = prepareMatch(career.value, random)
  state.value = prepared.value?.state
  redraw()
}

function kickOff() {
  phase.value = 'live'
  running.value = true
  tick()
}

function tick() {
  window.clearTimeout(timer)
  const current = state.value
  if (!current || !running.value) return
  if (paused.value) {
    timer = window.setTimeout(tick, 300)
    return
  }
  const happened = stepMinute(current, prepared.value!.find, random, LEVEL_RULES[career.value.level].injuries)
  redraw()
  let wait = SPEEDS[speed.value]!
  const scored = happened.find((event) => event.kind === 'goal' || event.kind === 'penGoal')
  if (scored) {
    goal.value = { key: Date.now(), side: scored.side }
    wait = Math.max(wait, 1600)
  }
  if (current.phase === 'break') {
    running.value = false
    phase.value = 'break'
    return
  }
  if (current.phase === 'over') {
    running.value = false
    timer = window.setTimeout(finish, 1400)
    return
  }
  timer = window.setTimeout(tick, wait)
}

/** Plays the rest at once. */
function skip() {
  const current = state.value
  if (!current) return
  running.value = false
  window.clearTimeout(timer)
  let guard = 0
  while (current.phase !== 'over' && guard++ < 200) {
    stepMinute(current, prepared.value!.find, random, LEVEL_RULES[career.value.level].injuries)
    // The break is passed without a word.
  }
  redraw()
  finish()
}

function toggle() {
  running.value = !running.value
  if (running.value) tick()
}

function setMentality(mentality: Mentality) {
  state.value!.sides[ownSide.value].mentality = mentality
  redraw()
}

/** A word at the break: calm, fire them up, or praise; said once. */
function talk(kind: 'calm' | 'fire' | 'praise') {
  if (talked.value) return
  talked.value = kind
  const current = state.value!
  const lead = current.score[ownSide.value] - current.score[ownSide.value === 0 ? 1 : 0]
  const effect = kind === 'calm' ? 0.3 : kind === 'fire' ? (lead < 0 ? 0.9 : lead > 0 ? -0.4 : 0.4) : lead > 0 ? 0.8 : lead < 0 ? -0.6 : 0.2
  for (const id of current.sides[ownSide.value].on) {
    const player = find(id)
    if (player) player.form = Math.max(-3, Math.min(3, player.form + effect))
  }
  redraw()
}

/** The second half begins: changes made at the break stand. */
function secondHalf() {
  subbing.value = undefined
  shaping.value = false
  phase.value = 'live'
  running.value = true
  tick()
}

function setFormation(formation: Formation) {
  changeFormation(state.value!, ownSide.value, formation, prepared.value!.find)
  shaping.value = false
  redraw()
}

function makeSub(onId: number) {
  if (subbing.value === undefined) return
  substitute(state.value!, ownSide.value, subbing.value, onId, random)
  subbing.value = undefined
  redraw()
}

function finish() {
  act((c) => completeDay(c, prepared.value))
  phase.value = 'report'
}

// ---- The report ----
const report = computed(() => career.value.report)
const otherResults = computed(() => {
  const r = report.value
  if (!r || r.kind !== 'league') return []
  const tier = clubById(career.value, career.value.clubId).tier
  const results = career.value.results[tier] ?? []
  let round = -1
  for (let i = results.length - 1; i >= 0; i--) if (results[i]) { round = i; break }
  if (round < 0) return []
  return leagueRounds(career.value, tier)[round]!.map(([h, a], index) => ({ h, a, score: results[round]![index]! })).filter((entry) => entry.h !== r.home)
})
const ratings = computed(() => [...(report.value?.ratings ?? [])].sort((a, b) => b.rating - a.rating))
function back() {
  go('office')
  emit('done')
}
void kind
</script>

<template>
  <div class="fixed inset-0 z-30 overflow-y-auto bg-background p-2" data-match-day>
    <div v-if="state" class="mx-auto grid max-w-3xl gap-2">
      <Scoreboard
        :level="career.facilities.board"
        :home="home"
        :away="away"
        :score="[...state.score]"
        :clock="clockOf(state)"
        :minute="state.minute"
        :message="boardMessage"
        :goal-key="goal?.key"
        :goal-side="goal?.side"
        :scorers="scorers"
        :possession="[...state.possession]"
      />

      <!-- Before kick-off: the eleven. -->
      <template v-if="phase === 'pre'">
        <div class="border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]">
          <div class="mb-1 flex items-center justify-between text-xs font-black uppercase"><span>{{ t('games.manager.lineup') }} · {{ career.tactics.formation }}</span><span>{{ t(`games.manager.mentality.${career.tactics.mentality}`) }}</span></div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm">
            <div v-for="(id, index) in state.sides[ownSide].on" :key="index" class="flex items-center gap-1">
              <span class="w-6 text-center text-[0.6rem] font-black text-white" :style="{ background: POS_COLORS[state.sides[ownSide].slots[index]!] }">{{ t(`games.manager.pos.${state.sides[ownSide].slots[index]}`) }}</span>
              <span class="min-w-0 flex-1 truncate">{{ name(id) }}</span>
              <span class="h-1.5 w-6 bg-muted"><span class="block h-full" :style="{ width: `${find(id)?.fit ?? 0}%`, background: fitColor(find(id)?.fit ?? 0) }" /></span>
            </div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="h-11 border-2 border-foreground bg-card font-bold" data-change-lineup @click="editing = true"><GameIcon name="clipboard" /> {{ t('games.manager.changeLineup') }}</button>
          <button type="button" class="h-11 border-2 border-foreground bg-primary font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-kick-off-match @click="kickOff">⚽ {{ t('games.manager.kickOff') }}</button>
        </div>

        <!-- The line-up, changed without leaving the match. -->
        <div v-if="editing" class="fixed inset-0 z-40 overflow-y-auto bg-background p-2" data-lineup-editor>
          <div class="mx-auto grid max-w-3xl gap-2">
            <TacticsView />
            <button type="button" class="sticky bottom-0 h-12 border-2 border-foreground bg-primary text-lg font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)]" data-lineup-done @click="lineupDone">✓ {{ t('games.manager.lineupDone') }}</button>
          </div>
        </div>
      </template>

      <!-- The match. -->
      <template v-else-if="phase === 'live' || phase === 'break'">
        <PitchView :state="state" :frame="frame" :home="home" :away="away" :flash="goal && Date.now() - goal.key < 1600 ? goal.side : undefined" />
        <div class="flex min-h-10 items-center gap-2 border-2 border-foreground bg-card px-2 py-1 text-sm font-semibold" data-highlight aria-live="polite">
          <span class="shrink-0 font-mono text-xs font-black">{{ latest ? `${clockOf(latest)}'` : '' }}</span>
          <span :key="state.events.length" class="highlight flex-1">{{ latest ? eventText(latest) : '' }}</span>
        </div>
        <!-- The match so far, as signs along the clock. -->
        <div class="relative h-6 border-2 border-foreground/50 bg-card" data-timeline>
          <div class="absolute inset-y-0 left-0 bg-primary/30" :style="{ width: `${Math.min(100, (state.minute / 90) * 100)}%` }" />
          <div class="absolute inset-y-0 left-1/2 border-l border-foreground/40" />
          <span v-for="(event, index) in timeline" :key="index" class="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-xs leading-none" :class="event.side === ownSide ? '' : 'opacity-60'" :style="{ left: `${Math.min(98, (event.minute / 90) * 100)}%` }" v-tooltip="eventText(event)">{{ ICONS[event.kind] }}</span>
        </div>

        <div v-if="phase === 'break'" class="border-2 border-foreground bg-[#fffbe8] p-2 text-[#1f1d16] shadow-[3px_3px_0_var(--hard-shadow)]" data-half-time>
          <div class="text-sm font-black">☕ {{ t('games.manager.halfTimeTalk') }}</div>
          <div class="mt-1 grid grid-cols-3 gap-1.5">
            <button v-for="talkKind in (['calm', 'fire', 'praise'] as const)" :key="talkKind" type="button" class="border-2 border-[#1f1d16] px-1 py-1 text-xs font-bold disabled:opacity-40" :class="talked === talkKind ? 'bg-[#ffe17a]' : 'bg-white'" :disabled="!!talked && talked !== talkKind" :data-talk="talkKind" @click="talk(talkKind)">{{ t(`games.manager.talk.${talkKind}`) }}</button>
          </div>
          <p class="m-0 mt-1.5 text-xs">{{ t('games.manager.halfTimeChanges') }}</p>
        </div>

        <div class="grid gap-1.5">
          <button v-if="phase === 'break'" type="button" class="h-11 border-2 border-foreground bg-primary font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-second-half @click="secondHalf">▶ {{ t('games.manager.secondHalf') }}</button>
          <div v-else class="flex gap-1">
            <button type="button" class="h-9 w-12 border-2 border-foreground bg-card font-bold" v-tooltip="running ? t('games.manager.pause') : t('games.manager.play')" :aria-label="running ? t('games.manager.pause') : t('games.manager.play')" data-pause @click="toggle"><GameIcon :name="running ? 'pause' : 'play'" /></button>
            <button v-for="(_, index) in SPEEDS" :key="index" type="button" class="h-9 flex-1 border-2 text-xs font-black" :class="speed === index ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" @click="speed = index">{{ ['1×', '2×', '4×'][index] }}</button>
            <button type="button" class="h-9 border-2 border-foreground bg-card px-2 text-xs font-bold" data-skip @click="skip">⏭ {{ t('games.manager.skip') }}</button>
            <button type="button" class="h-9 w-10 border-2 border-foreground bg-card" v-tooltip="t('games.manager.log')" :aria-label="t('games.manager.log')" @click="showLog = !showLog"><GameIcon name="scroll" /></button>
          </div>
          <div class="grid grid-cols-5 gap-1">
            <button v-for="m in ([0, 1, 2] as const)" :key="m" type="button" class="h-9 truncate border-2 px-0.5 text-xs font-bold" :class="state.sides[ownSide].mentality === m ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-card'" :data-live-mentality="m" @click="setMentality(m)">{{ ['🛡️', '⚖️', '⚔️'][m] }} {{ t(`games.manager.mentality.${m}`) }}</button>
            <button type="button" class="h-9 border-2 text-xs font-bold" :class="shaping ? 'border-foreground bg-foreground text-background' : 'border-foreground bg-card'" v-tooltip="t('games.manager.formation')" data-shape @click="shaping = !shaping; subbing = undefined"><GameIcon name="clipboard" /> {{ state.sides[ownSide].formation }}</button>
            <button type="button" class="h-9 border-2 border-foreground bg-card text-xs font-bold disabled:opacity-40" :disabled="!state.sides[ownSide].subsLeft" v-tooltip="t('games.manager.substitutions')" data-subs @click="subbing = subbing === undefined ? -1 : undefined; shaping = false">🔁 {{ state.sides[ownSide].subsLeft }}</button>
          </div>
          <!-- Another shape: the players take the new places where they play best. -->
          <div v-if="shaping" class="grid grid-cols-3 gap-1 border-2 border-foreground bg-card p-2 sm:grid-cols-6" data-shape-panel>
            <button v-for="option in FORMATION_NAMES" :key="option" type="button" class="h-8 border-2 font-mono text-xs font-black" :class="state.sides[ownSide].formation === option ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-background'" :data-formation="option" @click="setFormation(option)">{{ option }}</button>
          </div>
          <!-- Changing players: who goes off, then who comes on. -->
          <div v-if="subbing !== undefined" class="border-2 border-foreground bg-card p-2" data-sub-panel>
            <div class="mb-1 text-xs font-black uppercase">{{ subbing === -1 ? t('games.manager.whoOff') : t('games.manager.whoOn') }}</div>
            <div class="grid grid-cols-2 gap-1">
              <template v-if="subbing === -1">
                <button v-for="(id, index) in state.sides[ownSide].on" v-show="id" :key="index" type="button" class="flex items-center gap-1 border border-foreground/40 px-1 py-0.5 text-left text-xs" @click="subbing = id">
                  <span class="min-w-0 flex-1 truncate font-bold">{{ name(id) }}</span>
                  <span class="h-1.5 w-6 bg-muted"><span class="block h-full" :style="{ width: `${find(id)?.fit ?? 0}%`, background: fitColor(find(id)?.fit ?? 0) }" /></span>
                </button>
              </template>
              <template v-else>
                <button v-for="id in state.sides[ownSide].bench" :key="id" type="button" class="flex items-center gap-1 border border-foreground/40 px-1 py-0.5 text-left text-xs" @click="makeSub(id)">
                  <span class="w-6 text-center text-[0.6rem] font-black text-white" :style="{ background: POS_COLORS[find(id)!.pos] }">{{ t(`games.manager.pos.${find(id)!.pos}`) }}</span>
                  <span class="min-w-0 flex-1 truncate font-bold">{{ name(id) }}</span>
                  <span class="font-mono">{{ Math.round(ratingAt(find(id)!, state.sides[ownSide].slots[state.sides[ownSide].on.indexOf(subbing)] ?? find(id)!.pos)) }}</span>
                </button>
              </template>
            </div>
          </div>
        </div>
        <div v-if="showLog" class="grid max-h-60 gap-0.5 overflow-y-auto border-2 border-foreground/40 bg-card p-2 text-xs" data-match-log>
          <div v-for="(event, index) in [...state.events].reverse()" :key="index"><b class="font-mono">{{ clockOf(event) }}'</b> {{ eventText(event) }}</div>
        </div>
      </template>

      <!-- The report. -->
      <template v-else-if="report">
        <div class="border-2 border-foreground bg-card p-3 text-center shadow-[3px_3px_0_var(--hard-shadow)]" data-report>
          <div class="text-xs font-black uppercase text-muted-foreground">{{ t('games.manager.fullTime') }}</div>
          <div class="font-mono text-4xl font-black">{{ report.score[0] }}:{{ report.score[1] }}</div>
          <div v-if="report.agg" class="text-sm font-bold" data-aggregate>{{ t('games.manager.aggregate', { home: report.agg[0], away: report.agg[1] }) }}</div>
          <div v-if="report.pens" class="text-sm font-bold">{{ t('games.manager.afterPens', { home: report.pens[0], away: report.pens[1] }) }}</div>
          <div class="mt-1 flex flex-wrap justify-center gap-x-3 text-xs">
            <span v-for="(scorer, index) in report.scorers" :key="index">⚽ {{ scorer.name }} {{ scorer.minute }}'</span>
          </div>
          <div v-if="report.attendance" class="mt-2 flex justify-center gap-3 text-sm font-bold">
            <span><GameIcon name="people" /> {{ report.attendance.toLocaleString() }}</span>
            <span class="text-green-600"><GameIcon name="ticket" /> {{ money(career, report.income, true) }}</span>
          </div>
          <div v-if="report.kind === 'league' && career.day >= 0" class="mt-1 text-sm">{{ t('games.manager.nowRank', { rank: rankOf(career) }) }}</div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div class="border-2 border-foreground/40 bg-card p-2">
            <h3 class="m-0 mb-1 text-xs font-black uppercase">{{ t('games.manager.ratings') }}</h3>
            <div v-for="entry in ratings.slice(0, 11)" :key="entry.id" class="flex justify-between text-xs">
              <span class="truncate">{{ career.players.find((p) => p.id === entry.id)?.name }}</span>
              <span class="font-mono font-black" :class="entry.rating >= 7.5 ? 'text-green-600' : entry.rating < 5.5 ? 'text-red-500' : ''">{{ entry.rating.toFixed(1) }}</span>
            </div>
          </div>
          <div class="border-2 border-foreground/40 bg-card p-2">
            <h3 class="m-0 mb-1 text-xs font-black uppercase">{{ t('games.manager.otherResults') }}</h3>
            <div v-for="entry in otherResults" :key="entry.h" class="grid grid-cols-[1fr_auto_1fr] gap-1 text-[0.65rem]">
              <span class="truncate text-right">{{ clubById(career, entry.h).short }}</span>
              <span class="font-mono font-bold">{{ entry.score[0] }}:{{ entry.score[1] }}</span>
              <span class="truncate">{{ clubById(career, entry.a).short }}</span>
            </div>
          </div>
        </div>
        <button type="button" class="h-12 border-2 border-foreground bg-primary text-lg font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)]" data-back-office @click="back">🏢 {{ t('games.manager.backToOffice') }}</button>
      </template>
    </div>
    <div v-else class="mx-auto max-w-sm p-4 text-center">
      <p>{{ t('games.manager.noMatchToday') }}</p>
      <button type="button" class="border-2 border-foreground bg-card px-3 py-1 font-bold" @click="emit('done')">{{ t('games.close') }}</button>
    </div>
  </div>
</template>

<style scoped>
.highlight { animation: highlight-in 350ms ease-out; }
@keyframes highlight-in { from { transform: translateX(-8px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .highlight { animation: none; } }
</style>
