<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { clubById, overall, playerById, STATS, valueOf, YELLOW_LIMIT, yellowsIn } from '../model'
import { NATION_FLAGS } from '../names'
import { coolingWeeks, demandsOf, talkRefusal } from '../negotiation'
import { askingPrice, release, releaseCost } from '../season'
import { bansOf, COMP_ICONS, fitColor, formIcon, money, ovrColor, POS_COLORS, promise, useManager } from './context'
import NegotiationView from './NegotiationView.vue'

/** A player's card: his stats and state, and what can be done with him: keep, sell, let go, or buy. */
const props = defineProps<{ id: number }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const { career, act } = useManager()

const player = computed(() => playerById(career.value, props.id))
const own = computed(() => player.value?.club === career.value.clubId)
const ovr = computed(() => (player.value ? overall(player.value) : 0))
const stars = computed(() => (player.value ? promise(career.value, player.value) : undefined))
const refusal = computed(() => (player.value ? talkRefusal(career.value, player.value, own.value) : undefined))
/** What he would ask of us, roughly: shown before the talks. */
const asks = computed(() => (player.value ? demandsOf(career.value, player.value, own.value) : undefined))
const message = ref<string>()
const confirmRelease = ref(false)
const talking = ref(false)

function talked(outcome?: 'signed' | 'kept' | 'agreed' | 'failed') {
  talking.value = false
  if (outcome) message.value = t(`games.manager.talk.outcome.${outcome}`, { player: player.value?.name })
}
function toggleList() {
  act((c) => {
    c.listed = c.listed.includes(props.id) ? c.listed.filter((id) => id !== props.id) : [...c.listed, props.id]
  })
}
function doRelease() {
  act((c) => release(c, playerById(c, props.id)!))
  emit('close')
}
</script>

<template>
  <div class="fixed inset-0 z-40 grid place-items-center bg-black/50 p-3" data-player-card @click.self="emit('close')">
    <div v-if="player" class="max-h-full w-full max-w-sm overflow-y-auto border-2 border-foreground bg-card p-3 shadow-[6px_6px_0_var(--hard-shadow)]" role="dialog" :aria-label="player.name">
      <div class="flex items-start gap-2">
        <span class="grid h-12 w-12 shrink-0 place-items-center border-2 border-foreground text-xl font-black text-white" :style="{ background: POS_COLORS[player.pos] }">{{ t(`games.manager.pos.${player.pos}`) }}</span>
        <div class="min-w-0 flex-1">
          <div class="truncate text-xl font-black">{{ NATION_FLAGS[player.nat] }} {{ player.name }}</div>
          <div class="text-sm text-muted-foreground">
            {{ t('games.manager.ageYears', { age: player.age }) }} · {{ t(`games.manager.posLong.${player.pos}`) }}
            <template v-if="!own && player.club > 0"> · {{ clubById(career, player.club).name }}</template>
            <template v-if="player.club === 0"> · {{ t('games.manager.freeAgent') }}</template>
          </div>
          <div v-if="player.trait" class="mt-0.5 inline-block border border-foreground/60 px-1 text-xs font-bold">{{ t(`games.manager.traits.${player.trait}`) }}</div>
        </div>
        <div class="text-right">
          <div class="font-mono text-3xl font-black leading-none" :style="{ color: ovrColor(ovr) }">{{ ovr }}</div>
          <div v-if="stars" class="text-sm text-amber-500">{{ '★'.repeat(stars) }}<span class="opacity-25">{{ '★'.repeat(5 - stars) }}</span></div>
        </div>
      </div>

      <div class="mt-3 grid gap-1">
        <div v-for="(stat, index) in STATS" :key="stat" class="flex items-center gap-2 text-xs">
          <span class="w-20 font-bold">{{ t(`games.manager.stats.${stat}`) }}</span>
          <span class="h-3 flex-1 border border-foreground/60 bg-muted"><span class="block h-full bg-foreground/80" :style="{ width: `${player.st[index]}%` }" /></span>
          <span class="w-6 text-right font-mono font-black tabular-nums">{{ Math.round(player.st[index]!) }}</span>
        </div>
      </div>

      <div class="mt-3 grid grid-cols-2 gap-1.5 text-xs">
        <div class="border border-foreground/40 p-1"><b>{{ t('games.manager.fitness') }}</b><div class="mt-0.5 h-2 border border-foreground/50 bg-muted"><div class="h-full" :style="{ width: `${player.fit}%`, background: fitColor(player.fit) }" /></div></div>
        <div class="border border-foreground/40 p-1"><b>{{ t('games.manager.morale') }}</b> {{ formIcon(player.form) }}</div>
        <div v-if="player.inj" class="border border-foreground/40 p-1">🚑 {{ t('games.manager.injuredFor', { weeks: player.inj }, player.inj) }}</div>
        <div v-for="entry in bansOf(player)" :key="entry.comp" class="border border-red-500 p-1" :data-card-ban="entry.comp">🟥{{ COMP_ICONS[entry.comp] }} {{ t(`games.manager.bannedIn.${entry.comp}`, { count: entry.count }, entry.count) }}</div>
        <div v-if="player.yel || player.cyel || player.xyel" class="col-span-2 flex flex-wrap gap-x-2 border border-foreground/40 p-1" data-card-yellows>
          <template v-for="comp in (['league', 'cup', 'cont'] as const)" :key="comp">
            <span v-if="yellowsIn(player, comp)" :class="(yellowsIn(player, comp) + 1) % YELLOW_LIMIT[comp] === 0 ? 'font-black text-amber-700' : ''">🟨 {{ t(`games.manager.competition.${comp}`) }} {{ yellowsIn(player, comp) % YELLOW_LIMIT[comp] }}/{{ YELLOW_LIMIT[comp] }}</span>
          </template>
        </div>
        <div class="border border-foreground/40 p-1" data-card-wage><b>{{ own ? t('games.manager.wage') : t('games.manager.asksWage') }}</b> {{ money(career, own ? player.wage : asks!.wage) }}/{{ t('games.manager.weekShort') }}</div>
        <div class="border border-foreground/40 p-1"><b>{{ t('games.manager.value') }}</b> {{ money(career, valueOf(player)) }}</div>
        <div v-if="own" class="border border-foreground/40 p-1"><b>{{ t('games.manager.contract') }}</b> {{ t('games.manager.seasonsLeft', { count: player.con }, player.con) }}</div>
<div v-if="own && player.status" class="border border-foreground/40 p-1"><b>{{ t('games.manager.talk.status') }}</b> {{ t(`games.manager.status.${player.status}`) }}<span v-if="player.snub" class="text-red-600"> · {{ t('games.manager.snubbed', { count: player.snub }) }}</span></div>
        <div v-if="own && player.clause" class="border border-foreground/40 p-1"><b>{{ t('games.manager.talk.clause') }}</b> {{ money(career, player.clause) }}</div>
        <div v-if="own && player.goalBonus" class="border border-foreground/40 p-1"><b>{{ t('games.manager.talk.goalBonus') }}</b> {{ money(career, player.goalBonus) }}</div>
        <div v-if="own && player.sellOn" class="border border-foreground/40 p-1"><b>{{ t('games.manager.talk.sellOn') }}</b> {{ player.sellOn.pct }}% · {{ clubById(career, player.sellOn.club).short }}</div>
        <div v-if="player.apps" class="border border-foreground/40 p-1"><b>{{ t('games.manager.seasonStats') }}</b> {{ player.apps }} · ⚽{{ player.goals }} · ⌀{{ (player.rating / player.apps).toFixed(1) }}</div>
      </div>

      <p v-if="message" class="m-0 mt-2 border-2 border-foreground bg-primary/30 p-1.5 text-sm font-bold" data-card-message>{{ message }}</p>

      <div class="mt-3 flex flex-wrap gap-1.5">
        <template v-if="own">
          <button v-if="player.con <= 2" type="button" class="border-2 border-foreground bg-card px-2 py-1 text-sm font-bold disabled:opacity-50" :disabled="!!refusal" data-renew @click="talking = true">📝 {{ t('games.manager.renewTalk') }}</button>
          <span v-if="player.con <= 2 && refusal" class="self-center text-xs text-muted-foreground">{{ t(`games.manager.refusal.${refusal}`, { count: coolingWeeks(career, player) }) }}</span>
          <button type="button" class="border-2 border-foreground bg-card px-2 py-1 text-sm font-bold" data-list @click="toggleList">🏷️ {{ career.listed.includes(player.id) ? t('games.manager.unlist') : t('games.manager.list') }}</button>
          <button v-if="!confirmRelease" type="button" class="border-2 border-foreground bg-card px-2 py-1 text-sm font-bold" @click="confirmRelease = true"><GameIcon name="door" /> {{ t('games.manager.release') }}</button>
          <button v-else type="button" class="border-2 border-foreground bg-red-500 px-2 py-1 text-sm font-bold text-white" data-release @click="doRelease">{{ t('games.manager.releaseConfirm', { money: money(career, releaseCost(player)) }) }}</button>
        </template>
        <template v-else-if="player.club >= 0">
          <button type="button" class="border-2 border-foreground bg-primary px-2 py-1 text-sm font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-50" :disabled="!!refusal" data-buy @click="talking = true">
            🤝 {{ player.club === 0 ? t('games.manager.talkFree') : t('games.manager.talkFor', { money: money(career, askingPrice(player)) }) }}
          </button>
          <span v-if="refusal" class="self-center text-xs text-muted-foreground">{{ t(`games.manager.refusal.${refusal}`, { count: coolingWeeks(career, player) }) }}</span>
        </template>
        <button type="button" class="ml-auto border-2 border-foreground bg-card px-3 py-1 text-sm font-bold" data-close-card @click="emit('close')">{{ t('games.close') }}</button>
      </div>
    </div>
    <NegotiationView v-if="talking && player" :id="player.id" @close="talked" />
  </div>
</template>
