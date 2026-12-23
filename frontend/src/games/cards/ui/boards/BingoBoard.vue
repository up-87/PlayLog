<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BingoBall from '../bingo/BingoBall.vue'
import BingoBalls from '../bingo/BingoBalls.vue'
import BingoCardView, { type ShownRow } from '../bingo/BingoCardView.vue'
import BingoSetup from '../bingo/BingoSetup.vue'
import BingoShop from '../bingo/BingoShop.vue'
import { nameOf, spokenByPlayer, talkText, type Texts } from '../bingo/talk'
import { BALL_COLORS, BALL_HEX, BALLS, chanceWithin, likelyBy, ticketNumbers, type BallColor } from '../../games/bingo-cards'
import type { BingoView, Talk } from '../../games/bingo'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/**
 * Bingo in the hall: on top the pause button (to hear the number again), the caller's words as a
 * subtitle, and the last ball dropping in at the right; in the middle a few rows of one's cards at
 * a time, or the board of all balls drawn; below BINGO!, the view's options, and the way between
 * the views. The calculator has the board of balls first, to tap them as they are called
 * elsewhere, and the rows with their odds after it.
 */
const props = defineProps<{ match: MatchView }>()
const i18n = useI18n()
const { t } = i18n
const texts = i18n as unknown as Texts
const view = computed(() => props.match.view as BingoView)
const you = computed(() => props.match.you)
const calculator = computed(() => view.value.calculator)
const drawn = computed(() => view.value.drawn)
const last = computed(() => drawn.value[drawn.value.length - 1])
const playing = computed(() => view.value.phase === 'draw' || view.value.phase === 'check')

// ---- The clock ----
const now = ref(Date.now())
let ticker: number | undefined
onMounted(() => { ticker = window.setInterval(() => { now.value = Date.now() }, 250) })
onBeforeUnmount(() => window.clearInterval(ticker))
const seconds = (at: number) => Math.max(0, Math.ceil((at - now.value) / 1000))
const buyLeft = computed(() => (view.value.phase === 'buy' && view.value.buyUntil ? seconds(view.value.buyUntil) : undefined))

// ---- This phone's choices: the stamp's colour, rows on a view, the odds ----
const PREFS = 'playlog.bingo.view'
type Prefs = { color: BallColor; rows: number; odds?: boolean; expect?: number }
const ROW_CHOICES = [1, 2, 3, 6, 12] as const
const narrow = typeof window !== 'undefined' && window.innerWidth < 640
const prefs = ref<Prefs>((() => {
  const fallback: Prefs = { color: 'blue', rows: narrow ? 3 : 6 }
  try {
    const kept = JSON.parse(localStorage.getItem(PREFS) ?? 'null') as Partial<Prefs> | null
    return { ...fallback, ...kept, color: BALL_COLORS.includes(kept?.color as BallColor) ? kept!.color! : 'blue', rows: ROW_CHOICES.includes(kept?.rows as 1) ? kept!.rows! : fallback.rows }
  } catch {
    return fallback
  }
})())
watch(prefs, value => { try { localStorage.setItem(PREFS, JSON.stringify(value)) } catch { /* Kept for this game only. */ } }, { deep: true })
/** The odds as the rules set them, unless this phone switched them; the calculator shows them always at first. */
const odds = computed(() => prefs.value.odds ?? (calculator.value || view.value.odds))
const expect = computed(() => prefs.value.expect ?? view.value.expect)
const nextExpect = () => { prefs.value.expect = expect.value >= 90 ? 50 : expect.value >= 75 ? 90 : 75 }
const optionsOpen = ref(false)

// ---- Views: pages of rows, and the balls (first in the calculator, last in the hall) ----
const rows = computed<ShownRow[]>(() => view.value.cards.flatMap((card, c) => card.tickets.map((ticket, index) => ({ card: c, t: index, ticket }))))
const pages = computed(() => {
  const size = prefs.value.rows
  const list: ShownRow[][] = []
  for (let i = 0; i < rows.value.length; i += size) list.push(rows.value.slice(i, i + size))
  return list
})
const views = computed(() => pages.value.length + 1)
const ballsAt = computed(() => (calculator.value ? 0 : pages.value.length))
const shown = ref(0)
const onBalls = computed(() => shown.value === ballsAt.value)
const page = computed(() => pages.value[calculator.value ? shown.value - 1 : shown.value] ?? [])
watch(views, count => { if (shown.value >= count) shown.value = count - 1 })
// Fewer or more rows a view: the row looked at stays in sight.
watch(() => prefs.value.rows, (size, before) => {
  if (onBalls.value) return
  const first = (calculator.value ? shown.value - 1 : shown.value) * before
  shown.value = Math.floor(first / size) + (calculator.value ? 1 : 0)
})
const step = (by: number) => { shown.value = (shown.value + by + views.value) % views.value }
function keys(event: KeyboardEvent) {
  if ((event.target as HTMLElement | null)?.closest?.('input,textarea')) return
  if (event.key === 'ArrowLeft') step(-1)
  else if (event.key === 'ArrowRight') step(1)
}
onMounted(() => window.addEventListener('keydown', keys))
onBeforeUnmount(() => window.removeEventListener('keydown', keys))
const viewLabel = computed(() => {
  if (onBalls.value) return '🎱'
  const first = page.value[0]
  return first ? t('games.bingo.cardShort', { n: first.card + 1 }) : '🎫'
})

function stamp(mark: { card: number; t: number; x: number; y: number; ink: number }) {
  act({ type: 'stamp', ...mark, color: prefs.value.color })
}

// ---- BINGO! ----
const called = computed(() => view.value.calling.some(entry => entry.seat === you.value))
const canCall = computed(() => playing.value && !view.value.banned && view.value.cards.length > 0 && drawn.value.length > 0 && !called.value)
const canRepeat = computed(() => view.value.phase === 'draw' && drawn.value.length > 0 && !view.value.banned && you.value >= 0)
const who = (entry: { seat?: number; table?: number }) => (entry.seat !== undefined ? props.match.seats[entry.seat]?.name ?? '?' : t('games.bingo.table', { n: entry.table }))
const iWon = computed(() => view.value.winners.some(entry => entry.seat === you.value))

// ---- The calculator's summary: the best row, and the chance of a bingo soon ----
const summary = computed(() => {
  const out = new Set(drawn.value)
  const left = BALLS - drawn.value.length
  const missing = rows.value.map(row => ticketNumbers(row.ticket).filter(n => !out.has(n)))
  if (!missing.length) return undefined
  const fewest = Math.min(...missing.map(list => list.length))
  const best = rows.value[missing.findIndex(list => list.length === fewest)]!
  // The next ball makes a bingo if it is the last number of any row.
  const single = new Set(missing.filter(list => list.length === 1).map(list => list[0]!))
  const within = (m: number) => 1 - missing.reduce((none, list) => none * (1 - chanceWithin(list.length, left, Math.min(m, left))), 1)
  return {
    fewest,
    best,
    by: likelyBy(fewest, drawn.value.length, expect.value / 100),
    next: left > 0 ? single.size / left : 0,
    five: within(5),
    ten: within(10),
    full: fewest === 0,
  }
})
const percent = (chance: number) => (chance >= 0.995 ? '100%' : chance >= 0.01 ? `${Math.round(chance * 100)}%` : chance > 0 ? '<1%' : '0%')

// ---- The talk: the subtitle shows the newest line, the hall's talk all of them ----
const line = (each: Talk) => {
  const text = talkText(texts, each, props.match.seats)
  return spokenByPlayer(each) ? `${nameOf(texts, each, props.match.seats)}: ${text}` : text
}
const latest = computed(() => view.value.talk[view.value.talk.length - 1])
const subtitle = computed(() => (latest.value ? { seq: latest.value.seq, text: line(latest.value), player: spokenByPlayer(latest.value) } : undefined))
const talkOpen = ref(false)
const talkList = ref<HTMLOListElement>()
watch([talkOpen, () => view.value.talk.length], async () => {
  await nextTick()
  talkList.value?.scrollTo?.({ top: talkList.value.scrollHeight })
})
/** A subtitle too long for its strip runs through it. */
const strip = ref<HTMLElement>()
const runs = ref<{ seconds: number; by: number } | null>(null)
watch(subtitle, async () => {
  runs.value = null
  // After the change of line has played.
  await new Promise(resolve => setTimeout(resolve, 450))
  const text = strip.value?.querySelector('span') as HTMLElement | null
  const over = text && strip.value ? text.scrollWidth - strip.value.clientWidth + 16 : 0
  if (over > 2) runs.value = { seconds: Math.max(2, over / 40), by: over }
}, { immediate: true })
</script>

<template>
  <div class="flex min-h-[calc(100svh-6.5rem)] flex-col gap-1.5 short:min-h-[calc(100svh-4.5rem)]" data-bingo>
    <!-- The calculator: what it is, how many balls are out, the last one -->
    <div v-if="calculator" class="flex h-12 shrink-0 items-center gap-2 short:h-10">
      <span class="grid h-full min-w-0 flex-1 items-center truncate border-2 border-foreground/70 bg-card px-2 text-sm font-bold" data-bingo-calculator>
        🧮 {{ t('games.bingo.calc.title') }} · {{ t('games.bingo.drawnCount', { count: drawn.length }) }}
      </span>
      <button v-if="view.phase === 'draw'" type="button" class="grid h-full w-11 shrink-0 place-items-center border-2 border-foreground bg-card text-lg font-black enabled:hover:bg-muted disabled:opacity-35" :disabled="!last" :aria-label="t('games.bingo.calc.undo')" v-tooltip="t('games.bingo.calc.undo')" data-calc-undo @click="last && act({ type: 'pick', n: last })">↶</button>
      <span class="grid size-12 shrink-0 place-items-center short:size-10">
        <BingoBall v-if="last && !onBalls" :key="last" :n="last" size="2.75rem" plop />
      </span>
    </div>
    <!-- Pause · the caller's words · the last ball -->
    <div v-else class="flex h-12 shrink-0 items-center gap-2 short:h-10">
      <button
        type="button"
        class="grid size-11 shrink-0 place-items-center border-2 border-foreground bg-card text-lg font-black shadow-[2px_2px_0_var(--hard-shadow)] enabled:hover:bg-muted disabled:opacity-35 short:size-9"
        :disabled="!canRepeat"
        :aria-label="t('games.bingo.repeat')"
        v-tooltip="t('games.bingo.repeat')"
        data-bingo-repeat
        @click="act({ type: 'repeat' })"
      ><GameIcon name="pause" /></button>
      <button
        ref="strip"
        type="button"
        class="relative h-full min-w-0 flex-1 overflow-hidden border-y-2 border-foreground/70 bg-foreground px-2 text-left text-background"
        :aria-label="t('games.bingo.talkTitle')"
        :aria-expanded="talkOpen"
        data-bingo-subtitle
        @click="talkOpen = !talkOpen"
      >
        <Transition name="sub" mode="out-in">
          <span v-if="subtitle" :key="subtitle.seq" class="absolute inset-y-0 left-2 flex items-center text-sm font-bold whitespace-nowrap short:text-xs" :class="[runs ? 'running' : '', subtitle.player ? 'text-primary' : '']" :style="runs ? { animationDuration: `${runs.seconds}s`, '--run': `-${runs.by}px` } : {}" aria-live="polite">
            {{ subtitle.player ? '🙋' : '🎤' }} {{ subtitle.text }}
          </span>
        </Transition>
      </button>
      <span class="grid size-12 shrink-0 place-items-center short:size-10" data-bingo-last>
        <BingoBall v-if="last && !onBalls && playing" :key="last" :n="last" size="2.75rem" plop />
      </span>
    </div>

    <!-- The hall's talk, from the subtitle -->
    <section v-if="talkOpen && !calculator" class="relative z-10 -mb-1 grid max-h-[40svh] grid-rows-[auto_1fr] border-2 border-foreground bg-card shadow-[3px_3px_0_var(--hard-shadow)]" data-bingo-talk>
      <div class="flex items-center border-b border-border px-2 py-1">
        <strong class="mr-auto text-sm">🎤 {{ t('games.bingo.talkTitle') }}</strong>
        <button type="button" class="grid size-7 place-items-center border-2 border-foreground/70 font-black" v-tooltip="t('games.close')" :aria-label="t('games.close')" @click="talkOpen = false">✓</button>
      </div>
      <ol ref="talkList" class="m-0 grid list-none content-start gap-0.5 overflow-y-auto p-2 text-sm">
        <li v-for="each in view.talk" :key="each.seq" class="border-l-4 pl-2" :class="spokenByPlayer(each) ? (each.who === you ? 'border-primary font-bold' : 'border-foreground/40') : 'border-foreground/10 text-muted-foreground'">{{ line(each) }}</li>
      </ol>
    </section>

    <!-- What the hall waits for: a check, a win, or someone shown out -->
    <p v-if="view.phase === 'check'" class="m-0 shrink-0 border-2 border-foreground bg-primary px-2 py-1 text-center text-sm font-black text-primary-foreground" role="status" data-bingo-check>
      🔎 {{ t('games.bingo.checking', { names: view.calling.map(who).join(', '), seconds: seconds(view.checkUntil) }) }}
    </p>
    <div v-if="!calculator && (view.phase === 'won' || view.phase === 'over')" class="grid shrink-0 justify-items-center gap-1 border-2 border-foreground p-2 text-center shadow-[3px_3px_0_var(--hard-shadow)]" :class="iWon ? 'bg-primary text-primary-foreground' : 'bg-card'" role="status" data-bingo-won>
      <strong class="text-xl" :class="view.jackpot ? 'jackpot' : ''"><GameIcon :name="view.jackpot ? 'coin' : 'star'" /> {{ view.jackpot ? t('games.bingo.jackpot') : 'BINGO!' }}</strong>
      <span v-if="view.winners.length" class="text-sm font-bold">{{ t('games.bingo.winners', { names: view.winners.map(who).join(', '), amount: view.paid.toLocaleString(), balls: drawn.length }) }}</span>
      <span v-else class="text-sm">{{ t('games.bingo.noWinner') }}</span>
    </div>
    <p v-if="view.banned" class="m-0 shrink-0 border-2 border-destructive bg-card px-2 py-1 text-center text-sm font-bold" role="alert" data-bingo-banned><GameIcon name="door" /> {{ t('games.bingo.bannedYou') }}</p>

    <!-- The main view -->
    <div class="relative min-h-0 flex-1">
      <BingoSetup v-if="view.phase === 'setup'" class="absolute inset-0" :cards="view.cards" />
      <BingoShop v-else-if="view.phase === 'buy'" class="absolute inset-0" :view="view" :you="you" :seconds-left="buyLeft" />
      <BingoBalls v-else-if="onBalls" class="absolute inset-0" :drawn="drawn" :limit="calculator ? 0 : view.limit" :pickable="calculator && view.phase === 'draw'" @pick="act({ type: 'pick', n: $event })">
        <div v-if="calculator && summary && odds" class="grid max-w-md gap-0.5 border-2 border-foreground bg-card px-2 py-1 text-center text-xs font-bold sm:text-sm" data-calc-summary>
          <span v-if="summary.full" class="text-base font-black text-primary">🎉 {{ t('games.bingo.calc.full', { name: t('games.bingo.rowName', { card: summary.best.card + 1, row: summary.best.t + 1 }) }) }}</span>
          <template v-else>
            <span>{{ t('games.bingo.calc.best', { name: t('games.bingo.rowName', { card: summary.best.card + 1, row: summary.best.t + 1 }), count: summary.fewest }) }} · <button type="button" class="underline decoration-dotted" v-tooltip="t('games.bingo.odds.tap')" @click="nextExpect">{{ t('games.bingo.odds.by', { ball: summary.by, chance: expect }) }}</button></span>
            <span class="text-muted-foreground">{{ t('games.bingo.calc.soon', { next: percent(summary.next), five: percent(summary.five), ten: percent(summary.ten) }) }}</span>
          </template>
        </div>
      </BingoBalls>
      <BingoCardView
        v-else
        :key="`${prefs.rows}-${shown}`"
        class="absolute inset-0"
        :rows="page"
        :stamps="view.stamps"
        :color="prefs.color"
        :live="playing && !view.banned && !calculator"
        :drawn="drawn"
        :calculator="calculator"
        :picking="calculator && view.phase === 'draw'"
        :odds="odds"
        :expect="expect"
        :limit="calculator ? 0 : view.limit"
        :named="true"
        @stamp="stamp"
        @expect="nextExpect"
        @pick="act({ type: 'pick', n: $event })"
      />
    </div>

    <!-- BINGO! (or back to the cards) · the view's options · the views -->
    <div v-if="view.phase !== 'buy' && view.phase !== 'setup'" class="relative flex h-12 shrink-0 items-stretch gap-2 short:h-10">
      <button
        v-if="!calculator"
        type="button"
        class="min-w-0 flex-1 border-2 border-foreground bg-primary px-3 text-xl font-black tracking-wider text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)] enabled:active:translate-x-0.5 enabled:active:translate-y-0.5 enabled:active:shadow-none disabled:opacity-40 short:text-lg"
        :disabled="!canCall"
        data-bingo-call
        @click="act({ type: 'bingo' })"
      >{{ called ? t('games.bingo.called') : 'BINGO!' }}</button>
      <button v-else type="button" class="min-w-0 flex-1 border-2 border-foreground bg-card px-3 text-sm font-black hover:bg-muted" data-calc-edit @click="act({ type: 'edit' })">✏ {{ t('games.bingo.calc.edit') }}</button>
      <button type="button" class="grid w-11 shrink-0 place-items-center border-2 border-foreground bg-card" :class="optionsOpen ? 'bg-primary' : ''" :aria-label="t('games.bingo.viewOptions')" v-tooltip="t('games.bingo.viewOptions')" :aria-expanded="optionsOpen" data-view-options @click="optionsOpen = !optionsOpen">
        <span v-if="!calculator" class="size-6 rounded-full border-2 border-foreground/40" :style="{ background: BALL_HEX[prefs.color] }" />
        <span v-else class="text-lg"><GameIcon name="gear" /></span>
      </button>
      <!-- The view's options: the stamp's colour, rows a view, the odds -->
      <section v-if="optionsOpen" class="absolute right-0 bottom-full z-20 mb-1 grid w-72 gap-2 border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]" :aria-label="t('games.bingo.viewOptions')" data-view-options-panel @keydown.esc="optionsOpen = false">
        <div v-if="!calculator" class="grid gap-1">
          <span class="text-xs font-bold">{{ t('games.bingo.stampColor') }}</span>
          <div class="flex justify-between" role="group">
            <button v-for="each in BALL_COLORS" :key="each" type="button" class="size-9 rounded-full border-2" :class="each === prefs.color ? 'border-foreground ring-2 ring-foreground' : 'border-transparent'" :style="{ background: BALL_HEX[each] }" v-tooltip="t(`games.bingo.colors.${each}`)" :aria-label="t(`games.bingo.colors.${each}`)" :aria-pressed="each === prefs.color" :data-color="each" @click="prefs.color = each" />
          </div>
        </div>
        <div class="grid gap-1">
          <span class="text-xs font-bold">{{ t('games.bingo.rowsPerView') }}</span>
          <div class="flex border border-border" role="group">
            <button v-for="each in ROW_CHOICES" :key="each" type="button" class="h-8 flex-1 text-sm font-bold" :class="each === prefs.rows ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'" :aria-pressed="each === prefs.rows" :data-rows="each" @click="prefs.rows = each">{{ each }}</button>
          </div>
        </div>
        <div class="grid gap-1">
          <span class="text-xs font-bold">{{ t('games.cards.options.bingo.odds') }}</span>
          <div class="flex border border-border" role="group">
            <button v-for="each in [false, true]" :key="String(each)" type="button" class="h-8 flex-1 text-sm font-bold" :class="each === odds ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'" :aria-pressed="each === odds" :data-odds="each" @click="prefs.odds = each">{{ t(each ? 'games.cards.on' : 'games.cards.off') }}</button>
          </div>
        </div>
        <div v-if="odds" class="grid gap-1">
          <span class="text-xs font-bold">{{ t('games.cards.options.bingo.expect') }}</span>
          <div class="flex border border-border" role="group">
            <button v-for="each in [50, 75, 90]" :key="each" type="button" class="h-8 flex-1 text-sm font-bold" :class="each === expect ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'" :aria-pressed="each === expect" @click="prefs.expect = each">{{ each }}%</button>
          </div>
        </div>
        <button type="button" class="h-8 border-2 border-foreground/70 text-sm font-black hover:border-primary" @click="optionsOpen = false">✓</button>
      </section>
      <div class="flex shrink-0 items-stretch border-2 border-foreground bg-card" role="group" :aria-label="t('games.bingo.views')">
        <button type="button" class="px-3 text-lg font-black hover:bg-muted" v-tooltip="t('games.bingo.previous')" :aria-label="t('games.bingo.previous')" data-view-prev @click="step(-1)">‹</button>
        <span class="grid min-w-16 place-items-center px-1 text-xs leading-tight font-black tabular-nums" data-view-number>{{ viewLabel }}<br />{{ shown + 1 }}/{{ views }}</span>
        <button type="button" class="px-3 text-lg font-black hover:bg-muted" v-tooltip="t('games.bingo.next')" :aria-label="t('games.bingo.next')" data-view-next @click="step(1)">›</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sub-enter-active, .sub-leave-active { transition: opacity 0.2s, transform 0.2s; }
.sub-enter-from { opacity: 0; transform: translateY(60%); }
.sub-leave-to { opacity: 0; transform: translateY(-60%); }
.running { animation: run linear 1 forwards; animation-delay: 0.8s; }
@keyframes run {
  from { transform: translateX(0); }
  to { transform: translateX(var(--run)); }
}
.jackpot { animation: shine 0.6s ease-in-out infinite alternate; }
@keyframes shine { to { transform: scale(1.12); } }
@media (prefers-reduced-motion: reduce) {
  .running, .jackpot { animation: none; }
}
</style>
