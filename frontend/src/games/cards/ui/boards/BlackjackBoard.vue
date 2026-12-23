<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import BankBar from '../BankBar.vue'
import ShoeGauge from '../ShoeGauge.vue'
import type { Card } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

type Hand = { cards: Card[]; bet: number; done: boolean; doubled: boolean; result?: string; paid?: number; total: number }
type View = {
  phase: 'bet' | 'play' | 'settled' | 'over'; round: number; rounds: number; minBet: number; maxBet: number
  dealer: Card[]; dealerTotal: number; hands: Hand[][]; bets: number[]; current: { seat: number; hand: number }; shoe: number
  decks: number; cutAt: number; cutOut: boolean
  bank: { stacks: number[]; rebuys: number[]; busted: boolean[]; out: boolean[]; canRebuy: boolean; start: number; policy: string | number }
  choices: { hit: boolean; stand: boolean; double: boolean; split: boolean; surrender: boolean }
}

/**
 * Black Jack in the height of one screen: the green table takes the room left, with the dealer
 * at the top, the others small in the middle and the player's own hands at the bottom; under it
 * one bar of what to do now (bet, move, next hand) beside the player's tokens.
 */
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
const others = computed(() => props.match.seats.length > 1)
</script>

<template>
  <div class="flex flex-col gap-2 short:gap-1" data-blackjack>
    <div class="board-side">
      <section class="felt relative flex min-h-0 flex-1 flex-col justify-between gap-1 border-2 border-foreground bg-[#1f6f43] p-2 text-white shadow-[4px_4px_0_var(--hard-shadow)] short:gap-1 short:p-1">
        <div class="flex items-center justify-between gap-2 text-[0.7rem] font-bold">
          <span class="opacity-80">{{ view.rounds ? t('games.cards.roundOf', { round: view.round, rounds: view.rounds }) : t('games.cards.round', { round: view.round }) }}</span>
          <ShoeGauge :decks="view.decks" :left="view.shoe" :cut-at="view.cutAt" :cut-out="view.cutOut" />
        </div>

        <div class="grid justify-items-center gap-1" data-dealer>
          <span class="text-sm font-black">{{ t('games.cards.dealer') }} · {{ view.dealerTotal }}</span>
          <TransitionGroup name="deal" tag="div" class="hand flex min-h-[var(--card-h)] justify-center">
            <PlayingCard v-for="(card, index) in view.dealer" :key="index" :card="card" />
          </TransitionGroup>
        </div>

        <SeatStrip v-if="others" class="others text-foreground" others :seats="match.seats" :you="you" :current="view.current.seat" :out="view.bank.out" :autopilot="match.autopilot">
          <template #detail="{ seat }">
            <span class="font-bold"><GameIcon name="coin" /> {{ view.bank.stacks[seat]?.toLocaleString() }}</span>
            <span v-if="view.phase === 'bet'" class="text-[0.65rem]">{{ view.bets[seat] ? t('games.cards.blackjack.bet', { amount: view.bets[seat] }) : view.bank.out[seat] ? '—' : '…' }}</span>
            <span v-for="(hand, index) in view.hands[seat]" :key="index" class="flex items-center">
              <span class="hand flex"><PlayingCard v-for="(card, cardIndex) in hand.cards" :key="cardIndex" :card="card" small /></span>
              <span class="ml-1 font-black">{{ hand.total }}</span>
              <span v-if="hand.result" class="ml-0.5 text-[0.6rem] uppercase">{{ t(`games.cards.blackjack.results.${hand.result}`) }}</span>
            </span>
          </template>
        </SeatStrip>

        <div class="flex flex-wrap items-end justify-center gap-2" data-my-hands>
          <div v-for="(hand, index) in myHands" :key="index" class="grid justify-items-center gap-1 border-2 px-2 py-1" :class="myTurn && view.current.hand === index ? 'border-[#ffd23f] bg-white/15' : 'border-transparent'">
            <TransitionGroup name="deal" tag="div" class="hand flex justify-center">
              <PlayingCard v-for="card in hand.cards" :key="card.id" :card="card" />
            </TransitionGroup>
            <span class="text-sm font-black">
              {{ t('games.cards.blackjack.total', { total: hand.total }) }} · {{ t('games.cards.blackjack.bet', { amount: hand.bet }) }}
              <template v-if="hand.result"> · {{ t(`games.cards.blackjack.results.${hand.result}`) }} <template v-if="hand.paid">(+{{ hand.paid }})</template></template>
            </span>
          </div>
          <span v-if="!myHands.length" class="min-h-[var(--card-h)] text-sm font-bold opacity-80">{{ canBet ? t('games.cards.blackjack.placeBet', { min: view.minBet, max: view.maxBet }) : '' }}</span>
        </div>
      </section>

    </div>
    <div class="board-side">
      <!-- What to do now, always in one place under the table. -->
      <div class="grid min-h-12 content-center gap-1.5">
        <div v-if="myTurn" class="flex gap-1.5" data-moves>
          <Button v-for="move in MOVES.filter(each => view.choices[each])" :key="move" type="button" class="h-12 flex-1 px-1 font-black" :data-move="move" @click="act({ type: move })">{{ t(`games.cards.blackjack.moves.${move}`) }}</Button>
        </div>

        <form v-else-if="canBet" class="flex flex-wrap items-center gap-1.5" data-bet @submit.prevent="act({ type: 'bet', amount: bet })">
          <button
            v-for="chip in chips"
            :key="chip"
            type="button"
            class="grid size-11 place-items-center rounded-full border-4 border-dashed text-xs font-black shadow-[2px_2px_0_var(--hard-shadow)]"
            :class="chip === bet ? 'border-[#ffd23f] bg-[#14120c] text-[#ffd23f]' : 'border-white bg-[#d7263d] text-white'"
            :aria-pressed="chip === bet"
            :data-chip="chip"
            @click="bet = chip"
          >{{ chip }}</button>
          <Button type="submit" class="h-11 min-w-28 flex-1 text-base font-black" data-place-bet>{{ t('games.cards.blackjack.deal', { amount: bet }) }}</Button>
        </form>

        <p v-else-if="view.phase === 'bet' && view.bets[you]" class="m-0 text-center text-sm font-bold"><GameIcon name="hourglass" /> {{ t('games.cards.blackjack.waitingBets') }}</p>
        <Button v-else-if="view.phase === 'settled'" type="button" class="h-12 text-base font-black" data-next @click="act({ type: 'next' })">{{ t('games.cards.nextHand') }}</Button>
      </div>

      <BankBar :bank="view.bank" :you="you" :can-leave="view.phase === 'bet'" />
    </div>
  </div>
</template>

<style scoped>
/* Cards as big as the height allows: the table must fit the screen with the bar under it. */
[data-blackjack] {
  --card-w: clamp(2.2rem, min(15vw, 8.5svh), 4.6rem);
  --card-h: calc(var(--card-w) * 1.4);
}
[data-blackjack] :deep(.playing-card) { --w: var(--card-w); }
[data-blackjack] :deep(.playing-card.small) { --w: clamp(1.2rem, min(6vw, 4.5svh), 2rem); }
/* Cards in a hand overlap a little, so many of them stay in one row. */
.hand > :deep(.playing-card + .playing-card) { margin-left: calc(var(--w) * -0.3); }
.others :deep(.seat) { min-width: 4.5rem; padding: 0.15rem 0.35rem; }
.deal-enter-active { transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.3, 1.1), opacity 0.35s; }
.deal-enter-from { transform: translate(0, -2rem) rotate(-8deg) scale(0.8); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .deal-enter-active { transition: none; } }
</style>
