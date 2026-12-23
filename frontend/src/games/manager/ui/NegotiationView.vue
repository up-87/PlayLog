<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { clubById, overall, playerById, STATUSES, valueOf, type Status } from '../model'
import {
  billAfter, closeDeal, dealCost, fail, freeMoney, maxYears, waitsForWindow, offerFee, offerTerms, rivalCalls, sellerName, startTalk, statusIn, TALK_SECONDS, type Mood, type Talk, type Terms,
} from '../negotiation'
import { wageBudget } from '../season'
import { money, ovrColor, useManager } from './context'

/**
 * Talks about a player, against the clock: the fee with his club first, then his contract with him.
 * Each side's face and speech bubble say how the last offer went; its patience shows as dots.
 */
const props = defineProps<{ id: number }>()
const emit = defineEmits<{ close: [outcome?: 'signed' | 'kept' | 'agreed' | 'failed'] }>()
const { t } = useI18n()
const { career, act } = useManager()

const player = computed(() => playerById(career.value, props.id)!)
const talk = ref<Talk>(startTalk(career.value, player.value))
const seller = sellerName(career.value, player.value)
/** A transfer agreed now, outside a window, is done when the next one opens. */
const later = waitsForWindow(career.value, talk.value, player.value)
const spendable = computed(() => freeMoney(career.value))
const agreed = ref(false)
const sellerClub = player.value.club > 0 && !talk.value.renewal ? clubById(career.value, player.value.club) : undefined
const offers = ref(0)
const error = ref<string>()

// ---- The clock ----

const total: number = TALK_SECONDS[career.value.level]
const left = ref(total)
let timer: number | undefined
let last = 0
function tick() {
  const now = performance.now()
  if (document.hidden) { last = now; return }
  left.value = Math.max(0, left.value - (now - last) / 1000)
  last = now
  const current = talk.value
  if (current.phase === 'contract' && current.rival && !current.rival.called && 1 - left.value / total >= current.rival.at) rivalCalls(current)
  if (left.value <= 0 && (current.phase === 'fee' || current.phase === 'contract')) act((c) => fail(c, current, 'time'))
}
onMounted(() => {
  last = performance.now()
  timer = window.setInterval(tick, 200)
})
onBeforeUnmount(() => window.clearInterval(timer))
const running = computed(() => talk.value.phase === 'fee' || talk.value.phase === 'contract')
const clockColor = computed(() => (left.value > total * 0.5 ? '#16a34a' : left.value > 10 ? '#eab308' : '#dc2626'))

// ---- The fee ----

const step5 = (value: number) => Math.max(5, Math.round(value / 5) * 5)
const feeStep = computed(() => step5(talk.value.ask * 0.05))
const fee = ref(step5(talk.value.ask * 0.75))
const sellOn = ref(0)
function makeFeeOffer() {
  if (fee.value > spendable.value) return
  offers.value++
  act((c) => offerFee(c, talk.value, fee.value, sellOn.value))
  if (talk.value.phase === 'contract') left.value = total
}

// ---- The contract ----

const demand = computed(() => talk.value.demand)
const round1 = (value: number) => Math.round(value * 10) / 10
const opening = (): Terms => ({
  wage: round1(demand.value.wage * 0.85),
  years: demand.value.years,
  signOn: Math.round(demand.value.signOn * 0.5),
  status: talk.value.renewal ? player.value.status ?? statusIn(career.value, player.value) : statusIn(career.value, player.value),
  clause: talk.value.renewal ? player.value.clause ?? 0 : 0,
  goalBonus: talk.value.renewal ? player.value.goalBonus ?? 0 : 0,
})
const terms = ref<Terms>(opening())
const steps = computed(() => ({
  wage: Math.max(0.1, round1(demand.value.wage * 0.05)),
  signOn: Math.max(1, Math.round(demand.value.signOn * 0.1)),
  clause: step5(valueOf(player.value) * 0.1),
  goalBonus: Math.max(0.1, round1(demand.value.wage * 0.05)),
}))
type Numeric = 'wage' | 'signOn' | 'clause' | 'goalBonus' | 'years'
function nudge(key: Numeric, by: number) {
  const next = { ...terms.value }
  if (key === 'years') next.years = Math.max(1, Math.min(maxYears(player.value.age), next.years + by))
  else if (key === 'clause') next.clause = next.clause === 0 && by > 0 ? step5(valueOf(player.value) * 1.5) : Math.max(0, next.clause + by * steps.value.clause)
  else next[key] = Math.max(key === 'wage' ? 0.5 : 0, round1(next[key] + by * steps.value[key]))
  terms.value = next
}
const setStatus = (status: Status) => { terms.value = { ...terms.value, status } }
const meetAll = () => { terms.value = { ...demand.value } }
const cost = computed(() => dealCost(talk.value, terms.value))
const bill = computed(() => billAfter(career.value, player.value, terms.value))
const budget = computed(() => wageBudget(career.value))
function makeOffer() {
  if (cost.value > spendable.value) return
  offers.value++
  let signed = false
  act((c) => {
    if (!offerTerms(c, talk.value, terms.value)) return
    const closed = closeDeal(c, talk.value, playerById(c, props.id)!, terms.value)
    error.value = closed === 'money' ? t('games.manager.refusal.money') : undefined
    agreed.value = closed === 'later'
    signed = !error.value
  })
  if (!signed && talk.value.phase === 'done') talk.value.phase = 'contract'
}

function leave() {
  if (running.value && offers.value) act((c) => fail(c, talk.value, 'walk'))
  emit('close', talk.value.phase === 'done' ? (talk.value.renewal ? 'kept' : agreed.value ? 'agreed' : 'signed') : offers.value ? 'failed' : undefined)
}

// ---- Faces and words ----

const FACES: Record<Mood, string> = { open: '🙂', close: '😏', far: '😕', insulted: '😠', accept: '🤝', walk: '🚪', rival: '📞', time: '⌛' }
const across = computed(() => (talk.value.phase === 'fee' || (talk.value.phase === 'failed' && !talk.value.fee && talk.value.floor) ? 'club' : 'player'))
const line = computed(() => {
  const current = talk.value
  const params = { money: money(career.value, current.ask), club: current.rival?.club ?? '', player: player.value.name }
  if (across.value === 'club') return t(`games.manager.talk.club.${current.mood}`, params)
  return t(`games.manager.talk.player.${current.mood}`, params)
})
const patience = computed(() => (across.value === 'club' ? talk.value.clubPatience : talk.value.patience))
const patienceMax = 5 + 2
const character = computed(() => (Object.entries(talk.value.character) as [string, number][]).filter(([, value]) => value > 0.65).map(([key]) => key))
const statusLabel = (status: Status) => t(`games.manager.status.${status}`)

watch(() => talk.value.mood, () => {
  // A shake of the face for a bad answer.
  const face = document.querySelector<HTMLElement>('[data-talk-face]')
  if (face && ['insulted', 'far', 'walk'].includes(talk.value.mood)) face.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-12deg)' }, { transform: 'rotate(12deg)' }, { transform: 'rotate(0)' }], { duration: 350 })
})
</script>

<template>
  <div class="fixed inset-0 z-50 grid place-items-center bg-black/60 p-3" data-negotiation>
    <div class="max-h-full w-full max-w-md overflow-y-auto border-2 border-foreground bg-card p-3 shadow-[6px_6px_0_var(--hard-shadow)]" role="dialog" :aria-label="t('games.manager.talk.title', { player: player.name })">
      <!-- Who, and the clock. -->
      <div class="flex items-center gap-2">
        <div class="min-w-0 flex-1">
          <div class="text-xs font-black uppercase text-muted-foreground">{{ talk.renewal ? t('games.manager.talk.renewalTitle') : t('games.manager.talk.title', { player: '' }) }}</div>
          <div class="truncate text-lg font-black">{{ player.name }} <span class="font-mono" :style="{ color: ovrColor(overall(player)) }">{{ overall(player) }}</span></div>
        </div>
        <div v-if="running" class="w-24 text-right" data-clock>
          <div class="font-mono text-2xl font-black tabular-nums leading-none" :class="left <= 10 ? 'animate-pulse' : ''" :style="{ color: clockColor }"><GameIcon name="timer" /> {{ Math.ceil(left) }}</div>
          <div class="mt-1 h-2 border border-foreground/60 bg-muted"><div class="h-full transition-[width] duration-200" :style="{ width: `${(left / total) * 100}%`, background: clockColor }" /></div>
        </div>
      </div>

      <p v-if="later" class="m-0 mt-2 border-2 border-amber-500 bg-amber-500/15 px-2 py-1 text-xs font-bold" data-window-hint>🗓️ {{ t('games.manager.talk.laterHint') }}</p>

      <!-- The two steps. -->
      <div v-if="!talk.renewal && talk.floor" class="mt-2 flex gap-1 text-[0.65rem] font-black uppercase">
        <span class="flex-1 border-2 px-1 py-0.5 text-center" :class="talk.phase === 'fee' ? 'border-foreground bg-foreground text-background' : 'border-green-600 text-green-700'">1 · {{ t('games.manager.talk.stepFee') }} {{ talk.fee ? '✓' : '' }}</span>
        <span class="flex-1 border-2 px-1 py-0.5 text-center" :class="talk.phase === 'contract' ? 'border-foreground bg-foreground text-background' : 'border-foreground/30'">2 · {{ t('games.manager.talk.stepContract') }}</span>
      </div>

      <!-- Across the table: a face, what it says, its patience. -->
      <div class="mt-3 flex items-start gap-2">
        <span v-if="across === 'club' && sellerClub" class="grid h-12 w-12 shrink-0 place-items-center border-2 border-foreground text-xs font-black" :style="{ background: sellerClub.colors[0], color: sellerClub.colors[1] }">{{ sellerClub.short }}</span>
        <span v-else class="grid h-12 w-12 shrink-0 place-items-center border-2 border-foreground bg-muted text-3xl leading-none" data-talk-face>{{ FACES[talk.mood] }}</span>
        <div class="relative min-w-0 flex-1 border-2 border-foreground bg-[#fffbe8] p-2 text-sm font-semibold text-[#1f1d16]" data-talk-line>
          <span class="absolute -left-2 top-3 h-3 w-3 rotate-45 border-b-2 border-l-2 border-foreground bg-[#fffbe8]" />
          <span v-if="across === 'club'" class="mr-1">{{ FACES[talk.mood] }}</span>{{ line }}
          <div class="mt-1 flex items-center gap-1 text-[0.65rem] font-bold uppercase text-[#1f1d16]/70">
            {{ t('games.manager.talk.patience') }}
            <span v-for="n in Math.min(patienceMax, Math.max(patience, 0))" :key="n" class="inline-block h-2 w-2 rounded-full bg-[#1f1d16]" />
          </div>
        </div>
      </div>
      <div v-if="across === 'player' && character.length" class="mt-1.5 flex flex-wrap gap-1 pl-14 text-[0.65rem] font-bold">
        <span v-for="key in character" :key="key" class="border border-foreground/50 px-1">{{ t(`games.manager.talk.character.${key}`) }}</span>
      </div>

      <!-- The fee. -->
      <div v-if="talk.phase === 'fee'" class="mt-3 grid gap-2" data-fee-talk>
        <div class="flex items-center justify-between text-sm"><b>{{ t('games.manager.talk.theyAsk') }}</b><span class="border-2 border-foreground bg-muted px-2 font-mono font-black">{{ money(career, talk.ask) }}</span></div>
        <div class="flex items-center gap-1.5">
          <b class="flex-1 text-sm">{{ t('games.manager.talk.ourFee') }}</b>
          <button type="button" class="h-8 w-8 border-2 border-foreground bg-card font-black" data-fee-down @click="fee = Math.max(5, fee - feeStep)">−</button>
          <span class="w-20 text-center font-mono text-lg font-black tabular-nums" :class="fee > spendable ? 'text-red-600' : ''" data-fee>{{ money(career, fee) }}</span>
          <button type="button" class="h-8 w-8 border-2 border-foreground bg-card font-black" data-fee-up @click="fee += feeStep">+</button>
        </div>
        <div class="flex items-center gap-1.5 text-sm">
          <b class="flex-1">{{ t('games.manager.talk.sellOn') }}</b>
          <button v-for="pct in [0, 10, 20]" :key="pct" type="button" class="border-2 px-2 py-0.5 text-xs font-bold" :class="sellOn === pct ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" :data-sell-on="pct" @click="sellOn = pct">{{ pct }}%</button>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.manager.talk.feeHint', { club: seller }) }}</p>
        <button type="button" class="h-10 border-2 border-foreground bg-primary font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-50" :disabled="fee > spendable" data-offer-fee @click="makeFeeOffer">
          {{ fee > spendable ? t('games.manager.refusal.money') : t('games.manager.talk.offer') }}
        </button>
      </div>

      <!-- The contract: what he asks, what we offer. -->
      <div v-else-if="talk.phase === 'contract'" class="mt-3 grid gap-1.5" data-contract-talk>
        <div class="grid grid-cols-[1fr_auto_auto] items-center gap-x-2 gap-y-1.5 text-sm">
          <span class="text-[0.65rem] font-black uppercase text-muted-foreground" />
          <span class="text-right text-[0.65rem] font-black uppercase text-muted-foreground">{{ t('games.manager.talk.heAsks') }}</span>
          <span class="text-center text-[0.65rem] font-black uppercase text-muted-foreground">{{ t('games.manager.talk.weOffer') }}</span>

          <template v-for="row in ([
            { key: 'wage', label: t('games.manager.talk.wage'), asks: `${money(career, demand.wage)}/${t('games.manager.weekShort')}`, ours: money(career, terms.wage), low: terms.wage < demand.wage },
            { key: 'years', label: t('games.manager.talk.years'), asks: String(demand.years), ours: String(terms.years), low: terms.years !== demand.years },
            { key: 'signOn', label: t('games.manager.talk.signOn'), asks: money(career, demand.signOn), ours: money(career, terms.signOn), low: terms.signOn < demand.signOn },
            { key: 'goalBonus', label: t('games.manager.talk.goalBonus'), asks: demand.goalBonus ? money(career, demand.goalBonus) : '—', ours: terms.goalBonus ? money(career, terms.goalBonus) : '—', low: terms.goalBonus < demand.goalBonus },
            { key: 'clause', label: t('games.manager.talk.clause'), asks: demand.clause ? money(career, demand.clause) : '—', ours: terms.clause ? money(career, terms.clause) : t('games.manager.talk.none'), low: !!demand.clause && (!terms.clause || terms.clause > demand.clause) },
          ] as const)" :key="row.key">
            <span class="font-bold">{{ row.label }}</span>
            <span class="text-right font-mono text-xs">{{ row.asks }}</span>
            <span class="flex items-center gap-1">
              <button type="button" class="h-7 w-7 border-2 border-foreground bg-card font-black" :data-down="row.key" @click="nudge(row.key, -1)">−</button>
              <span class="w-16 text-center font-mono font-black tabular-nums" :class="row.low ? 'text-amber-600' : 'text-green-700'" :data-term="row.key">{{ row.ours }}</span>
              <button type="button" class="h-7 w-7 border-2 border-foreground bg-card font-black" :data-up="row.key" @click="nudge(row.key, 1)">+</button>
            </span>
          </template>
        </div>
        <div class="text-sm">
          <b>{{ t('games.manager.talk.status') }}</b>
          <div class="mt-1 grid grid-cols-4 gap-1">
            <button v-for="status in STATUSES" :key="status" type="button" class="relative border-2 px-1 py-1 text-[0.7rem] font-bold leading-tight" :class="terms.status === status ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" :data-status="status" @click="setStatus(status)">
              {{ statusLabel(status) }}
              <span v-if="demand.status === status" class="absolute -right-1 -top-1.5 text-xs" v-tooltip="t('games.manager.talk.heAsks')"><GameIcon name="star" /></span>
            </button>
          </div>
          <p class="m-0 mt-1 text-[0.7rem] text-muted-foreground">{{ t('games.manager.talk.statusHint', { status: statusLabel(statusIn(career, player)) }) }}</p>
        </div>

        <!-- What it costs: now, and a week. -->
        <div class="grid grid-cols-2 gap-1.5 text-xs">
          <div class="border border-foreground/40 p-1" :class="cost > spendable ? 'border-red-500 bg-red-500/10' : ''">
            <b>{{ t('games.manager.talk.costNow') }}</b> {{ money(career, cost) }}
            <div class="text-muted-foreground">{{ t('games.manager.talk.inBank', { money: money(career, spendable) }) }}</div>
          </div>
          <div class="border border-foreground/40 p-1" :class="bill > budget ? 'border-red-500 bg-red-500/10' : ''" data-wage-budget>
            <b>{{ t('games.manager.talk.billAfter') }}</b> {{ money(career, bill) }}
            <div class="mt-0.5 h-1.5 border border-foreground/50 bg-muted"><div class="h-full" :class="bill > budget ? 'bg-red-500' : 'bg-green-600'" :style="{ width: `${Math.min(100, (bill / budget) * 100)}%` }" /></div>
            <div class="text-muted-foreground">{{ t('games.manager.talk.budget', { money: money(career, budget) }) }}</div>
          </div>
        </div>
        <p v-if="error" class="m-0 text-sm font-bold text-red-600">{{ error }}</p>
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" class="h-10 border-2 border-foreground bg-card text-sm font-bold" data-meet-all @click="meetAll">{{ t('games.manager.talk.meetAll') }}</button>
          <button type="button" class="h-10 border-2 border-foreground bg-primary font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-50" :disabled="cost > spendable" data-offer-terms @click="makeOffer">{{ t('games.manager.talk.offer') }}</button>
        </div>
      </div>

      <!-- The end of the talks. -->
      <div v-else class="mt-3 grid place-items-center gap-1 py-2 text-center" :data-talk-end="talk.phase">
        <span class="talk-stamp border-4 px-3 py-1 text-2xl font-black uppercase" :class="talk.phase === 'done' ? 'border-green-600 text-green-700' : 'border-red-500 text-red-600'">
          {{ talk.phase === 'done' ? (talk.renewal ? t('games.manager.talk.kept') : agreed ? t('games.manager.talk.agreed') : t('games.manager.talk.signed')) : t('games.manager.talk.failed') }}
        </span>
        <span v-if="talk.phase === 'done' && agreed" class="text-xs text-muted-foreground">{{ t('games.manager.talk.joinsLater') }}</span>
        <span v-if="talk.phase === 'failed'" class="text-xs text-muted-foreground">{{ t('games.manager.talk.coolOff') }}</span>
      </div>

      <div class="mt-3 flex justify-end">
        <button type="button" class="border-2 border-foreground bg-card px-3 py-1 text-sm font-bold" data-leave-talk @click="leave">{{ running ? t('games.manager.talk.leave') : t('games.close') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.talk-stamp { transform: rotate(-6deg); animation: talk-stamp 0.35s ease-out; }
@keyframes talk-stamp { from { transform: rotate(-6deg) scale(2.2); opacity: 0; } to { transform: rotate(-6deg) scale(1); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .talk-stamp { animation: none; } }
</style>
