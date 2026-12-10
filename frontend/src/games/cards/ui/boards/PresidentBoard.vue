<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import CardBacks from '../CardBacks.vue'
import SortButtons from '../SortButtons.vue'
import { useHandSort } from '../handSort'
import { SUITS, type Card } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** President: beat the last play with as many cards of a higher rank, or pass; first out is President. */
type View = {
  phase: string; hands: Card[][]; counts: number[]; pile: { seat: number; cards: Card[] }[]; current: number; passed: boolean[]
  finished: number[]; revolution: boolean; round: number; rounds: number; scores: number[]; lastPlaces: number[]
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const hand = computed(() => (you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
/** The hand by rank, low to high as the game deals it, or by suit. */
const sorting = useHandSort('president', () => hand.value, {
  rank: null,
  suit: (a: Card, b: Card) => SUITS.indexOf(a.suit!) - SUITS.indexOf(b.suit!) || hand.value.indexOf(a) - hand.value.indexOf(b),
})
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const top = computed(() => view.value.pile[view.value.pile.length - 1])
const selected = ref<number[]>([])
watch(() => hand.value.length, () => { selected.value = selected.value.filter(id => hand.value.some(card => card.id === id)) })

/** Tapping a card selects it with the others of its rank, up to as many as the pile needs. */
function toggle(card: Card) {
  if (selected.value.includes(card.id)) {
    selected.value = selected.value.filter(id => id !== card.id)
    return
  }
  const rank = hand.value.find(each => each.id === selected.value[0])?.rank
  const need = top.value?.cards.length
  if (rank !== card.rank || (need !== undefined && selected.value.length >= need)) selected.value = [card.id]
  else selected.value = [...selected.value, card.id]
}

function play() {
  act({ type: 'play', cards: selected.value })
  selected.value = []
}

const title = (seat: number) => {
  const place = view.value.finished.indexOf(seat)
  const last = view.value.lastPlaces.indexOf(seat)
  const index = place >= 0 ? place : last
  if (index < 0) return ''
  const count = props.match.seats.length
  const key = index === 0 ? 'president' : index === count - 1 ? 'scum' : index === 1 && count > 3 ? 'vice' : index === count - 2 && count > 3 ? 'viceScum' : 'citizen'
  return t(`games.cards.president.titles.${key}`)
}
</script>

<template>
  <div class="board-split grid gap-3" data-president>
    <!-- Held sideways on a phone: the table on the left, one's own cards and moves on the right. -->
    <div class="board-side">
      <div class="flex justify-between text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.roundOf', { round: view.round, rounds: view.rounds }) }}</span>
        <span v-if="view.revolution" class="font-black text-destructive">🔄 {{ t('games.cards.president.revolution') }}</span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.current" :out="match.seats.map((_, seat) => view.finished.includes(seat))" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <CardBacks :count="view.counts[seat] ?? 0" />
          <span v-if="title(seat)" class="text-[0.65rem] font-black">{{ title(seat) }}</span>
          <span v-if="view.passed[seat]" class="text-[0.65rem] uppercase">{{ t('games.cards.passed') }}</span>
          <span class="text-[0.65rem]">{{ t('games.cards.points', { count: view.scores[seat] }) }}</span>
        </template>
      </SeatStrip>
      <section class="grid min-h-28 justify-items-center gap-1 border-2 border-foreground/40 bg-[#1f6f43] p-3 text-white" data-pile>
        <template v-if="top">
          <div class="flex gap-1"><PlayingCard v-for="card in top.cards" :key="card.id" :card="card" /></div>
          <span class="text-xs font-bold">{{ match.seats[top.seat]?.name }}</span>
        </template>
        <span v-else class="self-center text-sm font-bold">{{ t('games.cards.president.openPile') }}</span>
      </section>
    </div>
    <div class="board-side">
      <p class="m-0 text-center text-sm font-black" role="status">{{ view.phase === 'roundOver' ? t('games.cards.roundOver') : myTurn ? (top ? t('games.cards.president.beat', { count: top.cards.length }) : t('games.cards.president.lead')) : t('games.cards.turnOf', { name: match.seats[view.current]?.name }) }}</p>
      <div v-if="myTurn" class="grid grid-cols-2 gap-1.5">
        <Button type="button" variant="outline" class="font-black" :disabled="!top" data-pass @click="act({ type: 'pass' })">{{ t('games.cards.pass') }}</Button>
        <Button type="button" class="font-black" :disabled="!selected.length" data-play @click="play">{{ t('games.cards.playCards', { count: selected.length }) }}</Button>
      </div>
      <Button v-if="view.phase === 'roundOver'" type="button" class="font-black" data-next @click="act({ type: 'next' })">{{ t('games.cards.nextRound') }}</Button>
      <SortButtons class="justify-center" :modes="sorting.names" :mode="sorting.mode.value" @choose="sorting.choose" />
      <section class="hand flex flex-wrap justify-center gap-1 pt-3" data-my-hand>
        <button v-for="card in sorting.sorted.value" :key="card.id" type="button" class="p-0" :disabled="!myTurn" @click="toggle(card)">
          <PlayingCard :card="card" :selected="selected.includes(card.id)" />
        </button>
      </section>
    </div>
  </div>
</template>
