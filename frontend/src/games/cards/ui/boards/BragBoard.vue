<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import BankBar from '../BankBar.vue'
import type { Card } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Three-card brag: blind or seen, call, raise, or see the last opponent. */
type View = {
  phase: string; hand: number; dealer: number; current: number; stake: number; ante: number; cap: number; pot: number
  committed: number[]; folded: boolean[]; seen: boolean[]; hands: Card[][]; price: number; canSee: boolean
  shown: number[]; won: Record<number, number>; handNames: Record<number, string>
  bank: { stacks: number[]; rebuys: number[]; busted: boolean[]; out: boolean[]; canRebuy: boolean; start: number; policy: string | number }
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'betting' && view.value.current === you.value)
const inHand = computed(() => view.value.phase === 'betting' && you.value >= 0 && !view.value.folded[you.value])
</script>

<template>
  <div class="board-split grid gap-3" data-brag>
    <!-- Held sideways on a phone: the table on the left, one's own cards and moves on the right. -->
    <div class="board-side">
      <div class="flex flex-wrap justify-between gap-2 text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.poker.handNo', { hand: view.hand }) }}</span>
        <span>{{ t('games.cards.brag.stakes', { stake: view.stake, cap: view.cap }) }}</span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.current" :out="view.bank.out.map((out, seat) => out || view.folded[seat])" :autopilot="match.autopilot" :dealer="view.dealer">
        <template #detail="{ seat }">
          <span class="font-bold">🪙 {{ view.bank.stacks[seat]?.toLocaleString() }}</span>
          <span class="text-[0.65rem]">{{ view.folded[seat] ? t('games.cards.poker.folded') : view.seen[seat] ? t('games.cards.brag.seen') : t('games.cards.brag.blind') }}</span>
          <span v-if="seat !== you && view.hands[seat]?.length" class="flex gap-0.5"><PlayingCard v-for="(card, index) in view.hands[seat]" :key="index" :card="card" small /></span>
          <span v-if="view.handNames[seat] && view.shown.includes(seat)" class="text-[0.65rem] font-bold">{{ t(`games.cards.hands.${view.handNames[seat]}`) }}</span>
          <span v-if="view.won[seat]" class="font-black">+{{ view.won[seat] }}</span>
        </template>
      </SeatStrip>
      <section class="grid justify-items-center gap-2 border-2 border-foreground/40 bg-[#1f6f43] p-3 text-white">
        <span class="border-2 border-white/70 px-3 py-0.5 font-black" data-pot>{{ t('games.cards.poker.potAmount', { amount: view.pot }) }}</span>
        <div class="flex gap-1" data-my-cards>
          <PlayingCard v-for="(card, index) in view.hands[you] ?? []" :key="index" :card="card" />
        </div>
        <span v-if="view.handNames[you] && view.shown.includes(you)" class="font-black">{{ t(`games.cards.hands.${view.handNames[you]}`) }}</span>
      </section>
    </div>
    <div class="board-side">
      <Button v-if="inHand && !view.seen[you]" type="button" variant="outline" class="font-black" data-action="look" @click="act({ type: 'look' })">👀 {{ t('games.cards.brag.look') }}</Button>
      <div v-if="myTurn" class="grid grid-cols-2 gap-1.5" data-bet-actions>
        <Button type="button" variant="outline" class="font-black" data-action="fold" @click="act({ type: 'fold' })">{{ t('games.cards.poker.fold') }}</Button>
        <Button type="button" class="font-black" data-action="call" @click="act({ type: 'call' })">{{ t('games.cards.poker.call', { amount: view.price }) }}</Button>
        <Button type="button" class="font-black" data-action="raise" @click="act({ type: 'raise' })">{{ t('games.cards.brag.raise', { amount: (view.stake + view.ante) * (view.seen[you] ? 2 : 1) }) }}</Button>
        <Button v-if="view.canSee" type="button" class="font-black" data-action="see" @click="act({ type: 'see' })">{{ t('games.cards.brag.see', { amount: view.price * 2 }) }}</Button>
      </div>
      <Button v-if="view.phase === 'between'" type="button" class="font-black" data-next @click="act({ type: 'next' })">{{ t('games.cards.nextHand') }}</Button>
      <BankBar :bank="view.bank" :you="you" :can-leave="view.phase === 'between'" />
    </div>
  </div>
</template>
