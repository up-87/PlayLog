<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BingoBall from '../bingo/BingoBall.vue'
import BingoBalls from '../bingo/BingoBalls.vue'
import BingoCardView from '../bingo/BingoCardView.vue'
import BingoShop from '../bingo/BingoShop.vue'
import { nameOf, spokenByPlayer, talkText, type Texts } from '../bingo/talk'
import { BALL_COLORS, BALL_HEX, type BallColor } from '../../games/bingo-cards'
import type { BingoView, Talk } from '../../games/bingo'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/**
 * Bingo in the hall: on top the pause button (to hear the number again), the caller's words as a
 * subtitle, and the last ball dropping in at the right; in the middle one card at a time, or the
 * board of all balls drawn; below BINGO!, the stamp's colour, and the way between the views.
 */
const props = defineProps<{ match: MatchView }>()
const i18n = useI18n()
const { t } = i18n
const texts = i18n as unknown as Texts
const view = computed(() => props.match.view as BingoView)
const you = computed(() => props.match.you)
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

// ---- Views: each card, then the balls ----
const views = computed(() => view.value.cards.length + 1)
const shown = ref(0)
const onBalls = computed(() => shown.value >= view.value.cards.length)
watch(views, count => { if (shown.value >= count) shown.value = count - 1 })
const step = (by: number) => { shown.value = (shown.value + by + views.value) % views.value }
function keys(event: KeyboardEvent) {
  if ((event.target as HTMLElement | null)?.closest?.('input,textarea')) return
  if (event.key === 'ArrowLeft') step(-1)
  else if (event.key === 'ArrowRight') step(1)
}
onMounted(() => window.addEventListener('keydown', keys))
onBeforeUnmount(() => window.removeEventListener('keydown', keys))

// ---- The stamp's colour, kept on this phone ----
const COLOR_KEY = 'playlog.bingo.stamp'
const stored = (() => { try { return localStorage.getItem(COLOR_KEY) } catch { return null } })()
const color = ref<BallColor>(BALL_COLORS.includes(stored as BallColor) ? (stored as BallColor) : 'blue')
const picking = ref(false)
function choose(value: BallColor) {
  color.value = value
  picking.value = false
  try { localStorage.setItem(COLOR_KEY, value) } catch { /* Then it is blue again next time. */ }
}

function stamp(card: number, mark: { t: number; x: number; y: number; ink: number }) {
  act({ type: 'stamp', card, ...mark, color: color.value })
}

// ---- BINGO! ----
const called = computed(() => view.value.calling.some(entry => entry.seat === you.value))
const canCall = computed(() => playing.value && !view.value.banned && view.value.cards.length > 0 && drawn.value.length > 0 && !called.value)
const canRepeat = computed(() => view.value.phase === 'draw' && drawn.value.length > 0 && !view.value.banned && you.value >= 0)
const who = (entry: { seat?: number; table?: number }) => (entry.seat !== undefined ? props.match.seats[entry.seat]?.name ?? '?' : t('games.bingo.table', { n: entry.table }))
const iWon = computed(() => view.value.winners.some(entry => entry.seat === you.value))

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
    <!-- Pause · the caller's words · the last ball -->
    <div class="flex h-12 shrink-0 items-center gap-2 short:h-10">
      <button
        type="button"
        class="grid size-11 shrink-0 place-items-center border-2 border-foreground bg-card text-lg font-black shadow-[2px_2px_0_var(--hard-shadow)] enabled:hover:bg-muted disabled:opacity-35 short:size-9"
        :disabled="!canRepeat"
        :aria-label="t('games.bingo.repeat')"
        :title="t('games.bingo.repeat')"
        data-bingo-repeat
        @click="act({ type: 'repeat' })"
      >⏸</button>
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
    <section v-if="talkOpen" class="relative z-10 -mb-1 grid max-h-[40svh] grid-rows-[auto_1fr] border-2 border-foreground bg-card shadow-[3px_3px_0_var(--hard-shadow)]" data-bingo-talk>
      <div class="flex items-center border-b border-border px-2 py-1">
        <strong class="mr-auto text-sm">🎤 {{ t('games.bingo.talkTitle') }}</strong>
        <button type="button" class="grid size-7 place-items-center border-2 border-foreground/70 font-black" :aria-label="t('games.close')" @click="talkOpen = false">✓</button>
      </div>
      <ol ref="talkList" class="m-0 grid list-none content-start gap-0.5 overflow-y-auto p-2 text-sm">
        <li v-for="each in view.talk" :key="each.seq" class="border-l-4 pl-2" :class="spokenByPlayer(each) ? (each.who === you ? 'border-primary font-bold' : 'border-foreground/40') : 'border-foreground/10 text-muted-foreground'">{{ line(each) }}</li>
      </ol>
    </section>

    <!-- What the hall waits for: a check, a win, or someone shown out -->
    <p v-if="view.phase === 'check'" class="m-0 shrink-0 border-2 border-foreground bg-primary px-2 py-1 text-center text-sm font-black text-primary-foreground" role="status" data-bingo-check>
      🔎 {{ t('games.bingo.checking', { names: view.calling.map(who).join(', '), seconds: seconds(view.checkUntil) }) }}
    </p>
    <div v-if="view.phase === 'won' || view.phase === 'over'" class="grid shrink-0 justify-items-center gap-1 border-2 border-foreground p-2 text-center shadow-[3px_3px_0_var(--hard-shadow)]" :class="iWon ? 'bg-primary text-primary-foreground' : 'bg-card'" role="status" data-bingo-won>
      <strong class="text-xl" :class="view.jackpot ? 'jackpot' : ''">{{ view.jackpot ? '💰 ' + t('games.bingo.jackpot') : '🎉 BINGO!' }}</strong>
      <span v-if="view.winners.length" class="text-sm font-bold">{{ t('games.bingo.winners', { names: view.winners.map(who).join(', '), amount: view.paid.toLocaleString(), balls: drawn.length }) }}</span>
      <span v-else class="text-sm">{{ t('games.bingo.noWinner') }}</span>
    </div>
    <p v-if="view.banned" class="m-0 shrink-0 border-2 border-destructive bg-card px-2 py-1 text-center text-sm font-bold" role="alert" data-bingo-banned>🚪 {{ t('games.bingo.bannedYou') }}</p>

    <!-- The main view -->
    <div class="relative min-h-0 flex-1">
      <BingoShop v-if="view.phase === 'buy'" class="absolute inset-0" :view="view" :you="you" :seconds-left="buyLeft" />
      <BingoBalls v-else-if="onBalls" class="absolute inset-0" :drawn="drawn" :limit="view.limit" />
      <BingoCardView
        v-else
        :key="view.cards[shown]!.id"
        class="absolute inset-0"
        :card="view.cards[shown]!"
        :stamps="view.stamps[shown] ?? []"
        :color="color"
        :live="playing && !view.banned"
        :drawn="drawn.length"
        :odds="view.odds"
        :expect="view.expect"
        :limit="view.limit"
        @stamp="stamp(shown, $event)"
      />
    </div>

    <!-- BINGO! · the stamp's colour · the views -->
    <div v-if="view.phase !== 'buy'" class="relative flex h-12 shrink-0 items-stretch gap-2 short:h-10">
      <button
        type="button"
        class="min-w-0 flex-1 border-2 border-foreground bg-primary px-3 text-xl font-black tracking-wider text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)] enabled:active:translate-x-0.5 enabled:active:translate-y-0.5 enabled:active:shadow-none disabled:opacity-40 short:text-lg"
        :disabled="!canCall"
        data-bingo-call
        @click="act({ type: 'bingo' })"
      >{{ called ? t('games.bingo.called') : 'BINGO!' }}</button>
      <button type="button" class="grid w-11 shrink-0 place-items-center border-2 border-foreground bg-card" :aria-label="t('games.bingo.stampColor')" :aria-expanded="picking" data-stamp-color @click="picking = !picking">
        <span class="size-6 rounded-full border-2 border-foreground/40" :style="{ background: BALL_HEX[color] }" />
      </button>
      <div v-if="picking" class="absolute right-0 bottom-full z-20 mb-1 flex gap-1 border-2 border-foreground bg-card p-1 shadow-[3px_3px_0_var(--hard-shadow)]" role="group" :aria-label="t('games.bingo.stampColor')">
        <button v-for="each in BALL_COLORS" :key="each" type="button" class="size-9 rounded-full border-2" :class="each === color ? 'border-foreground' : 'border-transparent'" :style="{ background: BALL_HEX[each] }" :aria-label="t(`games.bingo.colors.${each}`)" :aria-pressed="each === color" :data-color="each" @click="choose(each)" />
      </div>
      <div class="flex shrink-0 items-stretch border-2 border-foreground bg-card" role="group" :aria-label="t('games.bingo.views')">
        <button type="button" class="px-3 text-lg font-black hover:bg-muted" :aria-label="t('games.bingo.previous')" data-view-prev @click="step(-1)">‹</button>
        <span class="grid min-w-14 place-items-center px-1 text-sm font-black tabular-nums" data-view-number>{{ onBalls ? '🎱' : '🎫' }} {{ shown + 1 }}/{{ views }}</span>
        <button type="button" class="px-3 text-lg font-black hover:bg-muted" :aria-label="t('games.bingo.next')" data-view-next @click="step(1)">›</button>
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
