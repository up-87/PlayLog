<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import SortButtons from '../SortButtons.vue'
import { useHandSort } from '../handSort'
import { SUITS, type Card } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Hearts: pass three cards, follow suit, and take as few hearts (and the queen of spades) as you can. */
type View = {
  phase: 'pass' | 'play' | 'trickDone' | 'handOver' | 'over'; hands: Card[][]; counts: number[]; trick: { seat: number; card: Card }[]; trickWinner: number
  current: number; passed: boolean[]; direction: string; legal: number[]; taken: number[]; scores: number[]; handScores: number[]; broken: boolean; hand: number; target: number
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const hand = computed(() => (you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
/** The hand by suit, as the game deals it, or by rank. */
const sorting = useHandSort('hearts', () => hand.value, {
  suit: null,
  rank: (a: Card, b: Card) => a.rank! - b.rank! || SUITS.indexOf(a.suit!) - SUITS.indexOf(b.suit!),
})
const passing = computed(() => view.value.phase === 'pass' && you.value >= 0 && !view.value.passed[you.value])
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const selected = ref<number[]>([])
watch(() => view.value.hand, () => { selected.value = [] })

function tap(card: Card) {
  if (passing.value) {
    if (selected.value.includes(card.id)) selected.value = selected.value.filter(id => id !== card.id)
    else if (selected.value.length < 3) selected.value = [...selected.value, card.id]
  } else if (myTurn.value && view.value.legal.includes(card.id)) act({ type: 'play', card: card.id })
}
</script>

<template>
  <div class="board-split grid gap-3" data-hearts>
    <!-- Held sideways on a phone: the table on the left, one's own cards and moves on the right. -->
    <div class="board-side">
      <div class="flex justify-between text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.hearts.handNo', { hand: view.hand, target: view.target }) }}</span>
        <span>{{ view.broken ? `💔 ${t('games.cards.hearts.broken')}` : '' }}</span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'pass' ? match.seats.map((_, seat) => seat).filter(seat => !view.passed[seat]) : view.current" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="font-bold">{{ t('games.cards.points', { count: view.scores[seat] }) }}</span>
          <span class="text-[0.65rem]">{{ t('games.cards.hearts.taken', { count: view.taken[seat] }) }}</span>
        </template>
      </SeatStrip>
      <button type="button" class="grid min-h-32 grid-cols-4 items-end gap-1 border-2 border-foreground/40 bg-[#1f6f43] p-3 text-xs font-bold text-white" :disabled="view.phase !== 'trickDone' && view.phase !== 'handOver'" data-trick @click="act({ type: 'continue' })">
        <span v-for="(seat, index) in match.seats" :key="seat.id" class="grid justify-items-center gap-1" :class="view.trickWinner === index ? 'scale-105' : ''">
          <PlayingCard v-if="view.trick.find(play => play.seat === index)" :card="view.trick.find(play => play.seat === index)!.card" :selected="view.trickWinner === index" />
          <span class="truncate">{{ seat.name }}</span>
        </span>
      </button>
    </div>
    <div class="board-side">
      <section v-if="view.phase === 'handOver' || view.phase === 'over'" class="grid gap-1 border-2 border-primary bg-card p-3 text-sm" data-hand-scores>
        <strong>{{ t('games.cards.hearts.handScores') }}</strong>
        <span v-for="(seat, index) in match.seats" :key="seat.id">{{ seat.name }}: +{{ view.handScores[index] }} → {{ view.scores[index] }}</span>
        <Button v-if="view.phase === 'handOver'" type="button" size="sm" class="mt-1 font-black" data-next @click="act({ type: 'continue' })">{{ t('games.cards.nextHand') }}</Button>
      </section>
      <p class="m-0 text-center text-sm font-black" role="status">
        {{ passing ? t(`games.cards.hearts.pass.${view.direction}`, { count: 3 - selected.length }) : view.phase === 'pass' ? t('games.cards.hearts.waitingPass') : myTurn ? t('games.cards.yourTurn') : view.phase === 'play' ? t('games.cards.turnOf', { name: match.seats[view.current]?.name }) : '' }}
      </p>
      <Button v-if="passing" type="button" class="font-black" :disabled="selected.length !== 3" data-pass-cards @click="act({ type: 'pass', cards: selected }); selected = []">{{ t('games.cards.hearts.passCards') }}</Button>
      <SortButtons class="justify-center" :modes="sorting.names" :mode="sorting.mode.value" @choose="sorting.choose" />
      <section class="flex flex-wrap justify-center gap-1 pt-3" data-my-hand>
        <button v-for="card in sorting.sorted.value" :key="card.id" type="button" class="p-0" :disabled="!passing && !(myTurn && view.legal.includes(card.id))" @click="tap(card)">
          <PlayingCard :card="card" :selected="selected.includes(card.id)" :playable="myTurn && view.legal.includes(card.id)" :dim="myTurn && !view.legal.includes(card.id)" />
        </button>
      </section>
    </div>
  </div>
</template>
