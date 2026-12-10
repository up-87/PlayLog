<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import BankBar from '../BankBar.vue'
import type { Card } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Texas Hold'em and 5-card draw: the seats with their stacks and bets, the pot, the board or the draw, and the betting. */
type View = {
  phase: string; dealer: number; small: number; big: number; ante: number; hand: number
  holes: Card[][]; community?: Card[]
  betting: { bets: number[]; folded: boolean[]; allIn: boolean[]; current: number; highBet: number; pot: number; limit: string }
  bank: { stacks: number[]; rebuys: number[]; busted: boolean[]; out: boolean[]; canRebuy: boolean; start: number; policy: string | number }
  shown: number[]; won: Record<number, number>; handNames: Record<number, string>
  can: { canCheck: boolean; toCall: number; canRaise: boolean; minTo: number; maxTo: number } | null
  drawing?: number; changed?: (number | null)[]; maxDiscard?: number
}

const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const mine = computed(() => (you.value >= 0 ? view.value.holes[you.value] ?? [] : []))
const can = computed(() => view.value.can)
const raiseTo = ref(0)
watch(can, value => { if (value) raiseTo.value = value.minTo }, { immediate: true })
const presets = computed(() => {
  const c = can.value
  if (!c || !c.canRaise || view.value.betting.limit === 'fixed') return []
  const pot = view.value.betting.pot
  return [
    { label: t('games.cards.poker.halfPot'), to: view.value.betting.highBet + Math.round(pot / 2) },
    { label: t('games.cards.poker.pot'), to: view.value.betting.highBet + pot },
    { label: t('games.cards.poker.allIn'), to: c.maxTo },
  ].map(preset => ({ ...preset, to: Math.max(c.minTo, Math.min(c.maxTo, preset.to)) }))
})

// ---- 5-card draw: the cards to throw away ----
const discards = ref<number[]>([])
const drawingNow = computed(() => view.value.phase === 'draw' && view.value.drawing === you.value)
watch(drawingNow, () => { discards.value = [] })
function toggle(card: Card) {
  if (!drawingNow.value) return
  if (discards.value.includes(card.id)) discards.value = discards.value.filter(id => id !== card.id)
  else if (discards.value.length < (view.value.maxDiscard ?? 3)) discards.value = [...discards.value, card.id]
}
const label = computed(() => (props.match.game === 'draw' ? ({ bet1: t('games.cards.poker.firstRound'), draw: t('games.cards.poker.drawRound'), bet2: t('games.cards.poker.secondRound') } as Record<string, string>)[view.value.phase] : t(`games.cards.poker.streets.${view.value.phase}`)) ?? '')
</script>

<template>
  <div class="board-split flex flex-col gap-2 short:gap-1" :data-poker="match.game">
    <!-- Held sideways on a phone: the table on the left, one's own cards and moves on the right. -->
    <div class="board-side">
      <div class="flex flex-wrap justify-between gap-2 text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.poker.handNo', { hand: view.hand }) }} · {{ label }}</span>
        <span>{{ view.ante ? t('games.cards.poker.ante', { ante: view.ante }) : t('games.cards.poker.blinds', { small: view.small, big: view.big }) }} · {{ t(`games.cards.options.holdem.limitValues.${view.betting.limit}`) }}</span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'draw' ? view.drawing : view.betting.current" :out="view.bank.out.map((out, seat) => out || view.betting.folded[seat])" :autopilot="match.autopilot" :dealer="view.dealer">
        <template #detail="{ seat }">
          <span class="font-bold">🪙 {{ view.bank.stacks[seat]?.toLocaleString() }}</span>
          <span v-if="view.betting.bets[seat]" class="text-[0.65rem]">{{ t('games.cards.poker.bet', { amount: view.betting.bets[seat] }) }}</span>
          <span v-if="view.betting.allIn[seat]" class="text-[0.65rem] font-black uppercase">{{ t('games.cards.poker.allIn') }}</span>
          <span v-else-if="view.betting.folded[seat] && !view.bank.out[seat] && view.phase !== 'between'" class="text-[0.65rem] uppercase">{{ t('games.cards.poker.folded') }}</span>
          <span v-if="view.changed?.[seat] !== null && view.changed?.[seat] !== undefined" class="text-[0.65rem]">{{ t('games.cards.poker.changed', { count: view.changed[seat] }) }}</span>
          <span v-if="seat !== you && view.holes[seat]?.length" class="flex">
            <PlayingCard v-for="(card, index) in view.holes[seat]" :key="index" :card="card" small :dim="view.betting.folded[seat]" />
          </span>
          <span v-if="view.handNames[seat]" class="text-[0.65rem] font-bold">{{ t(`games.cards.hands.${view.handNames[seat]}`) }}</span>
          <span v-if="view.won[seat]" class="font-black">+{{ view.won[seat] }}</span>
        </template>
      </SeatStrip>

      <section class="grid min-h-0 flex-1 content-center justify-items-center gap-2 border-2 border-foreground/40 bg-[#1f6f43] p-2 text-white" data-table-felt>
        <span class="border-2 border-white/70 px-3 py-0.5 font-black" data-pot>{{ t('games.cards.poker.potAmount', { amount: view.betting.pot.toLocaleString() }) }}</span>
        <TransitionGroup v-if="view.community" name="deal" tag="div" class="flex min-h-[calc(clamp(2.4rem,min(11cqw,9.5svh),4.4rem)*1.4)] flex-wrap justify-center gap-1">
          <PlayingCard v-for="card in view.community" :key="card.id" :card="card" />
        </TransitionGroup>
      </section>

    </div>
    <div class="board-side">
      <section v-if="mine.length" class="grid justify-items-center gap-1" data-my-cards>
        <TransitionGroup name="deal" tag="div" class="flex flex-wrap justify-center gap-1">
          <button v-for="card in mine" :key="card.id" type="button" class="p-0" :disabled="!drawingNow" :aria-pressed="discards.includes(card.id)" :data-hole="card.id" @click="toggle(card)">
            <PlayingCard :card="card" :selected="discards.includes(card.id)" :dim="view.betting.folded[you] && view.phase !== 'between'" />
          </button>
        </TransitionGroup>
        <span v-if="view.handNames[you]" class="text-sm font-black">{{ t(`games.cards.hands.${view.handNames[you]}`) }}</span>
      </section>

      <div v-if="drawingNow" class="grid gap-1" data-draw>
        <span class="text-center text-sm font-bold">{{ t('games.cards.poker.chooseDiscards', { max: view.maxDiscard }) }}</span>
        <Button type="button" class="font-black" data-discard @click="act({ type: 'discard', cards: discards })">{{ discards.length ? t('games.cards.poker.drawCards', { count: discards.length }) : t('games.cards.poker.standPat') }}</Button>
      </div>

      <!-- Two rows at most: fold, call or check, raise; then how much. -->
      <div v-if="can" class="grid gap-1.5" data-bet-actions>
        <div class="flex gap-1.5">
          <Button type="button" variant="outline" class="h-11 flex-1 px-1 font-black" data-action="fold" @click="act({ type: 'fold' })">{{ t('games.cards.poker.fold') }}</Button>
          <Button v-if="can.canCheck" type="button" class="h-11 flex-1 px-1 font-black" data-action="check" @click="act({ type: 'check' })">{{ t('games.cards.poker.check') }}</Button>
          <Button v-else type="button" class="h-11 flex-1 px-1 font-black" data-action="call" @click="act({ type: 'call' })">{{ t('games.cards.poker.call', { amount: can.toCall }) }}</Button>
          <Button v-if="can.canRaise" type="button" class="h-11 flex-1 px-1 font-black" data-action="raise" @click="act({ type: 'raise', to: raiseTo })">
            {{ raiseTo >= can.maxTo && view.betting.limit !== 'fixed' ? t('games.cards.poker.allInFor', { amount: raiseTo }) : t(view.betting.highBet ? 'games.cards.poker.raiseTo' : 'games.cards.poker.betAmount', { amount: raiseTo }) }}
          </Button>
        </div>
        <div v-if="can.canRaise && (presets.length || can.maxTo > can.minTo)" class="flex items-center gap-1">
          <button v-for="preset in presets" :key="preset.label" type="button" class="h-8 shrink-0 border px-2 text-xs font-bold" @click="raiseTo = preset.to">{{ preset.label }}</button>
          <input v-if="can.maxTo > can.minTo" v-model.number="raiseTo" class="min-w-0 flex-1" type="range" :min="can.minTo" :max="can.maxTo" :step="Math.max(1, Math.round(view.big / 2) || 1)" :aria-label="t('games.cards.poker.raiseTo', { amount: raiseTo })" />
        </div>
      </div>
      <Button v-if="view.phase === 'between'" type="button" class="font-black" data-next @click="act({ type: 'next' })">{{ t('games.cards.nextHand') }}</Button>
      <BankBar :bank="view.bank" :you="you" :can-leave="view.phase === 'between'" />
    </div>
  </div>
</template>

<style scoped>
.deal-enter-active { transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.3, 1.1), opacity 0.35s; }
.deal-enter-from { transform: translate(0, -2rem) rotate(-8deg) scale(0.8); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .deal-enter-active { transition: none; } }
</style>
