<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import CardBacks from '../CardBacks.vue'
import DeckStack from '../DeckStack.vue'
import PileStack from '../PileStack.vue'
import { usePileStack } from '../pileStack'
import type { Card } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Palace: play from the hand, then the face-up cards, then blind; whoever cannot go picks up the pile. */
type View = {
  phase: 'swap' | 'play' | 'over'; hands: Card[][]; counts: number[]; up: Card[][]; down: Card[][]; pile: Card[]; burnt?: { cards: Card[]; by: number } | null; deck: number; burned: number
  current: number; finished: number[]; ready: boolean[]; source: 'hand' | 'up' | 'down' | 'none'
  rules: { twoReset: boolean; sevenLower: boolean; tenBurn: boolean }
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const hand = computed(() => (you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
const up = computed(() => (you.value >= 0 ? view.value.up[you.value] ?? [] : []))
const down = computed(() => (you.value >= 0 ? view.value.down[you.value] ?? [] : []))
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const top = computed(() => view.value.pile[view.value.pile.length - 1])
const pileStack = usePileStack('palace')
/** The pile on the table, or, until the next play, the one just burned. */
const shownPile = computed(() => (view.value.pile.length ? view.value.pile : view.value.burnt?.cards ?? []))
const burnt = computed(() => !view.value.pile.length && !!view.value.burnt)
const selected = ref<number[]>([])
const swapping = ref<number | null>(null)
watch(() => [view.value.current, view.value.pile.length], () => { selected.value = [] })

function choose(card: Card, row: 'hand' | 'up') {
  if (view.value.phase === 'swap') {
    if (view.value.ready[you.value]) return
    if (row === 'hand') swapping.value = swapping.value === card.id ? null : card.id
    else if (swapping.value !== null) {
      act({ type: 'swap', hand: swapping.value, up: card.id })
      swapping.value = null
    }
    return
  }
  if (!myTurn.value || view.value.source !== row) return
  const rank = [...hand.value, ...up.value].find(each => each.id === selected.value[0])?.rank
  if (selected.value.includes(card.id)) selected.value = selected.value.filter(id => id !== card.id)
  else selected.value = rank === card.rank ? [...selected.value, card.id] : [card.id]
}

function play() {
  act({ type: 'play', cards: selected.value })
  selected.value = []
}
</script>

<template>
  <div class="flex flex-col gap-2 short:gap-1" data-palace>
    <div class="board-side">
      <SeatStrip others :seats="match.seats" :you="you" :current="view.phase === 'swap' ? match.seats.map((_, seat) => seat).filter(seat => !view.ready[seat]) : view.current" :out="match.seats.map((_, seat) => view.finished.includes(seat))" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <template v-if="seat !== you">
            <span class="flex items-center gap-1 font-bold"><CardBacks :count="view.counts[seat] ?? 0" :max="10" :width="4" /> <span class="font-normal" v-tooltip="t('games.cards.palace.faceDown', { count: view.down[seat]?.length ?? 0 })">· ▢ {{ view.down[seat]?.length ?? 0 }}</span></span>
            <span class="hand flex min-h-[calc(clamp(1.5rem,min(7cqw,6svh),2.8rem)*1.4)]"><PlayingCard v-for="card in view.up[seat]" :key="card.id" :card="card" small /></span>
          </template>
          <span class="h-4 text-[0.65rem] leading-4 font-black">{{ view.finished.includes(seat) ? `#${view.finished.indexOf(seat) + 1}` : '' }}</span>
        </template>
      </SeatStrip>

      <section class="relative flex min-h-0 flex-1 items-center justify-center gap-6 border-2 border-foreground/40 bg-[#1f6f43] p-2 text-xs font-bold text-white" data-pile>
        <span class="grid justify-items-center gap-1"><DeckStack :count="view.deck"><PlayingCard :card="{ id: -1, suit: null, rank: null, faceUp: false }" /></DeckStack>{{ t('games.cards.palace.deck', { count: view.deck }) }}</span>
        <span class="grid justify-items-center gap-1">
          <PileStack v-if="shownPile.length" :plays="shownPile.map(card => [card])" :stacked="pileStack.stacked" />
          <span v-else class="grid h-[var(--card-h)] w-[var(--card-w)] place-items-center border-2 border-dashed border-white/60">∅</span>
          <span v-if="burnt" class="h-5 border-2 border-white bg-[#14120c] px-1.5 leading-4 font-black uppercase" data-burnt><GameIcon name="fire" /> {{ t('games.cards.palace.burnt', { name: match.seats[view.burnt!.by]?.name }) }}</span>
          <span v-else class="h-5 leading-5">{{ t('games.cards.palace.pile', { count: view.pile.length }) }}</span>
          <span v-if="top?.rank === 7 && view.rules.sevenLower" class="font-black">⬇ {{ t('games.cards.palace.sevenOrLower') }}</span>
        </span>
      </section>

    </div>
    <div class="board-side">
      <!-- A strip of its own height between the table and one's cards, both rows always there: the buttons coming and going never make the table larger or smaller. -->
      <div class="grid shrink-0 grid-rows-[2.5rem_2.25rem] gap-1" data-action-strip>
        <p class="m-0 line-clamp-2 self-center text-center text-sm leading-tight font-black" role="status">
          {{ view.phase === 'swap' ? t('games.cards.palace.swapHint') : myTurn ? t(`games.cards.palace.from.${view.source}`) : t('games.cards.turnOf', { name: match.seats[view.current]?.name }) }}
        </p>
        <div class="grid">
          <Button v-if="view.phase === 'swap' && !view.ready[you]" type="button" class="font-black" data-ready @click="act({ type: 'ready' })">{{ t('games.cards.palace.ready') }}</Button>
          <div v-else-if="myTurn && view.source !== 'down'" class="grid grid-cols-2 gap-1.5">
            <Button type="button" variant="outline" class="font-black" :disabled="!view.pile.length" data-pick-up @click="act({ type: 'pickUp' })">{{ t('games.cards.palace.pickUp') }}</Button>
            <Button type="button" class="font-black" :disabled="!selected.length" data-play @click="play">{{ t('games.cards.playCards', { count: selected.length }) }}</Button>
          </div>
        </div>
      </div>

      <!-- Face down and face up side by side, the hand under them. -->
      <section class="grid justify-items-center gap-1" data-my-table>
        <div class="flex items-end gap-3">
        <div v-if="down.length" class="flex gap-1">
          <span v-for="(card, index) in down" :key="`d${index}`" class="relative">
            <button type="button" class="p-0" :disabled="!myTurn || view.source !== 'down'" :data-down="index" @click="act({ type: 'flip', index })"><PlayingCard :card="card" small /></button>
          </span>
        </div>
        <div class="flex gap-1">
          <button v-for="card in up" :key="card.id" type="button" class="p-0" :data-up="card.id" @click="choose(card, 'up')">
            <PlayingCard :card="card" :selected="selected.includes(card.id)" :playable="view.phase === 'swap' && swapping !== null" />
          </button>
        </div>
        </div>
        <div class="fan pt-2" :style="{ '--fan-n': hand.length }">
          <button v-for="card in hand" :key="card.id" type="button" class="p-0" :data-hand="card.id" @click="choose(card, 'hand')">
            <PlayingCard :card="card" :selected="selected.includes(card.id) || swapping === card.id" />
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* Three rows of cards and the pile must fit one screen: the cards take their size from its height. */
[data-palace] {
  --card-w: clamp(2.2rem, min(14vw, 8svh), 4.4rem);
  --card-h: calc(var(--card-w) * 1.4);
}
[data-palace] :deep(.playing-card) { --w: var(--card-w); }
[data-palace] :deep(.playing-card.small) { --w: clamp(1.3rem, min(6vw, 5svh), 2.2rem); }
.hand > :deep(.playing-card + .playing-card) { margin-left: calc(var(--w) * -0.3); }
</style>
