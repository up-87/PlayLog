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

type Hand = { cards: Card[]; bet: number; done: boolean; doubled: boolean; result?: string; paid?: number; total: number }
type View = {
  phase: 'bet' | 'play' | 'settled' | 'over'; round: number; rounds: number; minBet: number; maxBet: number
  dealer: Card[]; dealerTotal: number; hands: Hand[][]; bets: number[]; current: { seat: number; hand: number }; shoe: number
  bank: { stacks: number[]; rebuys: number[]; busted: boolean[]; out: boolean[]; canRebuy: boolean; start: number; policy: string | number }
  choices: { hit: boolean; stand: boolean; double: boolean; split: boolean; surrender: boolean }
}

const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const myHands = computed(() => (you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
const myTurn = computed(() => view.value.phase === 'play' && view.value.current.seat === you.value)
const stack = computed(() => view.value.bank.stacks[you.value] ?? 0)
const canBet = computed(() => view.value.phase === 'bet' && you.value >= 0 && !view.value.bank.out[you.value] && !view.value.bank.busted[you.value] && !view.value.bets[you.value])
const bet = ref(0)
watch(() => [view.value.minBet, stack.value], () => {
  bet.value = Math.min(Math.max(bet.value || view.value.minBet * 2, view.value.minBet), view.value.maxBet, stack.value)
}, { immediate: true })
const chips = computed(() => [1, 2, 5, 10, 25].map(factor => factor * view.value.minBet).filter(value => value <= Math.min(view.value.maxBet, stack.value)))
const MOVES = ['hit', 'stand', 'double', 'split', 'surrender'] as const
</script>

<template>
  <div class="grid gap-3" data-blackjack>
    <div class="flex justify-between text-xs font-bold text-muted-foreground">
      <span>{{ view.rounds ? t('games.cards.roundOf', { round: view.round, rounds: view.rounds }) : t('games.cards.round', { round: view.round }) }}</span>
      <span>{{ t('games.cards.blackjack.shoe', { count: view.shoe }) }}</span>
    </div>
    <section class="grid justify-items-center gap-1 border-2 border-foreground/40 bg-[#1f6f43] p-3 text-white" data-dealer>
      <span class="text-sm font-black">{{ t('games.cards.dealer') }} · {{ view.dealerTotal }}</span>
      <TransitionGroup name="deal" tag="div" class="flex min-h-[calc(clamp(2.4rem,min(11cqw,14svh),4.4rem)*1.4)] flex-wrap justify-center gap-1">
        <PlayingCard v-for="(card, index) in view.dealer" :key="index" :card="card" />
      </TransitionGroup>
    </section>

    <SeatStrip :seats="match.seats" :you="you" :current="view.current.seat" :out="view.bank.out" :autopilot="match.autopilot">
      <template #detail="{ seat }">
        <span class="font-bold">🪙 {{ view.bank.stacks[seat]?.toLocaleString() }}</span>
        <span v-if="view.phase === 'bet'" class="text-[0.65rem]">{{ view.bets[seat] ? t('games.cards.blackjack.bet', { amount: view.bets[seat] }) : view.bank.out[seat] ? '—' : '…' }}</span>
        <span v-for="(hand, index) in seat === you ? [] : view.hands[seat]" :key="index" class="flex items-center gap-0.5">
          <PlayingCard v-for="(card, cardIndex) in hand.cards" :key="cardIndex" :card="card" small />
          <span class="ml-0.5 font-black">{{ hand.total }}</span>
          <span v-if="hand.result" class="text-[0.6rem] uppercase">{{ t(`games.cards.blackjack.results.${hand.result}`) }}</span>
        </span>
      </template>
    </SeatStrip>

    <section v-if="myHands.length" class="grid gap-2" data-my-hands>
      <div v-for="(hand, index) in myHands" :key="index" class="grid justify-items-center gap-1 border-2 p-2" :class="myTurn && view.current.hand === index ? 'border-primary bg-primary/15' : 'border-foreground/20'">
        <TransitionGroup name="deal" tag="div" class="flex flex-wrap justify-center gap-1">
          <PlayingCard v-for="card in hand.cards" :key="card.id" :card="card" />
        </TransitionGroup>
        <span class="text-sm font-black">
          {{ t('games.cards.blackjack.total', { total: hand.total }) }} · {{ t('games.cards.blackjack.bet', { amount: hand.bet }) }}
          <template v-if="hand.result"> · {{ t(`games.cards.blackjack.results.${hand.result}`) }} <template v-if="hand.paid">(+{{ hand.paid }})</template></template>
        </span>
      </div>
    </section>

    <div v-if="myTurn" class="grid grid-cols-3 gap-1.5" data-moves>
      <Button v-for="move in MOVES.filter(each => view.choices[each])" :key="move" type="button" class="font-black" :data-move="move" @click="act({ type: move })">{{ t(`games.cards.blackjack.moves.${move}`) }}</Button>
    </div>

    <form v-if="canBet" class="grid gap-2 border-2 border-foreground/80 bg-card p-3" data-bet @submit.prevent="act({ type: 'bet', amount: bet })">
      <span class="text-sm font-bold">{{ t('games.cards.blackjack.placeBet', { min: view.minBet, max: view.maxBet }) }}</span>
      <div class="flex flex-wrap gap-1">
        <button v-for="chip in chips" :key="chip" type="button" class="grid size-12 place-items-center rounded-full border-4 border-dashed border-white bg-[#d7263d] text-xs font-black text-white shadow-[2px_2px_0_var(--hard-shadow)]" :data-chip="chip" @click="bet = chip">{{ chip }}</button>
      </div>
      <input v-model.number="bet" type="range" :min="view.minBet" :max="Math.min(view.maxBet, stack)" :step="view.minBet" :aria-label="t('games.cards.blackjack.betAmount')" />
      <Button type="submit" class="font-black" data-place-bet>{{ t('games.cards.blackjack.deal', { amount: bet }) }}</Button>
    </form>
    <p v-else-if="view.phase === 'bet' && view.bets[you]" class="m-0 text-center text-sm font-bold">⏳ {{ t('games.cards.blackjack.waitingBets') }}</p>
    <Button v-if="view.phase === 'settled'" type="button" class="font-black" data-next @click="act({ type: 'next' })">{{ t('games.cards.nextHand') }}</Button>

    <BankBar :bank="view.bank" :you="you" :can-leave="view.phase === 'bet'" />
  </div>
</template>

<style scoped>
.deal-enter-active { transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.3, 1.1), opacity 0.35s; }
.deal-enter-from { transform: translate(0, -2rem) rotate(-8deg) scale(0.8); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .deal-enter-active { transition: none; } }
</style>
