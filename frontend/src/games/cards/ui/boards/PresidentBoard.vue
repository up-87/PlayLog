<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import CardBacks from '../CardBacks.vue'
import SortButtons from '../SortButtons.vue'
import PileStack from '../PileStack.vue'
import { usePileStack } from '../pileStack'
import { useHandSort } from '../handSort'
import { SUITS, type Card } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/**
 * President: beat the last play with as many cards of a higher rank, or pass; first out is President.
 * Before a round the places swap cards: who gives confirms what goes, and sees it again during the round.
 */
type Play = { seat: number; cards: Card[] }
type Trade = { giver: number; taker: number; count: number; cards: number[]; forced: boolean; ready: boolean }
type View = {
  phase: string; hands: Card[][]; counts: number[]; pile: Play[]; current: number; passed: boolean[]
  finished: number[]; revolution: boolean; round: number; rounds: number; scores: number[]; lastPlaces: number[]
  cleared?: { plays: Play[]; by: number; why: 'two' | 'passed' } | null; received?: number[]; swapped?: { gave: Card[]; got: Card[] } | null; trades?: Trade[]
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
const pileStack = usePileStack('president')
/** The pile on the table: the plays since it was last cleared, or, until the next play, those just cleared. */
const shownPile = computed(() => (view.value.pile.length ? view.value.pile : view.value.cleared?.plays ?? []))
const faded = computed(() => !view.value.pile.length && !!view.value.cleared)
const name = (seat: number | undefined) => (seat === undefined ? '' : props.match.seats[seat]?.name ?? '')

/** The swap: the trade one still has to confirm, the cards it gives (chosen for a forced one, preset to one's lowest otherwise). */
const myTrade = computed(() => (view.value.phase === 'swap' ? view.value.trades?.find(trade => trade.giver === you.value && !trade.ready) : undefined))
const giving = ref<number[]>([])
// Preset once per swap; later snapshots (others confirming) keep one's choice.
watch(() => (myTrade.value ? `${view.value.round}:${myTrade.value.taker}` : ''), () => { giving.value = myTrade.value ? [...myTrade.value.cards] : [] }, { immediate: true })
const received = computed(() => view.value.received ?? [])
const swapped = computed(() => (view.value.phase !== 'swap' && (view.value.swapped?.gave.length || view.value.swapped?.got.length) ? view.value.swapped : null))

function give() {
  act({ type: 'give', cards: giving.value })
}

/** Tapping a card selects it with the others of its rank, up to as many as the pile needs; in the swap, any cards up to as many as one gives. */
function toggle(card: Card) {
  if (myTrade.value) {
    if (myTrade.value.forced) return
    if (giving.value.includes(card.id)) giving.value = giving.value.filter(id => id !== card.id)
    else giving.value = [...giving.value, card.id].slice(-myTrade.value.count)
    return
  }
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
  <div class="flex flex-col gap-2" data-president>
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
      <section class="relative grid min-h-28 flex-1 content-center justify-items-center gap-1 border-2 border-foreground/40 bg-[#1f6f43] p-3 text-white" data-pile>
        <template v-if="shownPile.length">
          <PileStack :plays="shownPile.map(play => play.cards)" :stacked="pileStack.stacked" :faded="faded" />
          <!-- Who played the top cards; a pile just cleared says why, until the next play. -->
          <span v-if="faded" class="border-2 border-white bg-[#14120c] px-1.5 text-xs font-black uppercase" data-cleared>{{ t(`games.cards.president.cleared.${view.cleared!.why}`, { name: name(view.cleared!.by) }) }}</span>
          <span v-else class="text-xs font-bold">{{ name(top?.seat) }}</span>
        </template>
        <span v-else class="self-center text-sm font-bold">{{ view.phase === 'swap' ? t('games.cards.president.swapping') : t('games.cards.president.openPile') }}</span>
      </section>
    </div>
    <div class="board-side">
      <!-- The status line, the hand's order in its corner: no row of its own. -->
      <div class="relative px-20">
      <p v-if="view.phase === 'swap'" class="m-0 text-center text-sm font-black" role="status">
        {{ myTrade ? t(myTrade.forced ? 'games.cards.president.giveBest' : 'games.cards.president.giveChoice', { count: myTrade.count, name: name(myTrade.taker) }) : t('games.cards.president.waitingSwap') }}
      </p>
      <p v-else class="m-0 text-center text-sm font-black" role="status">{{ view.phase === 'roundOver' ? t('games.cards.roundOver') : myTurn ? (top ? t('games.cards.president.beat', { count: top.cards.length }) : t('games.cards.president.lead')) : t('games.cards.turnOf', { name: match.seats[view.current]?.name }) }}</p>
      <SortButtons class="absolute top-1/2 right-0 -translate-y-1/2" :modes="sorting.names" :mode="sorting.mode.value" @choose="sorting.choose" />
      </div>
      <div v-if="myTurn" class="grid grid-cols-2 gap-1.5">
        <Button type="button" variant="outline" class="font-black" :disabled="!top" data-pass @click="act({ type: 'pass' })">{{ t('games.cards.pass') }}</Button>
        <Button type="button" class="font-black" :disabled="!selected.length" data-play @click="play">{{ t('games.cards.playCards', { count: selected.length }) }}</Button>
      </div>
      <Button v-if="myTrade" type="button" class="font-black" :disabled="giving.length !== myTrade.count" data-give @click="give">{{ t('games.cards.president.give', { count: myTrade.count, name: name(myTrade.taker) }) }}</Button>
      <!-- What one gave and got in the swap, for the whole round. -->
      <div v-if="swapped" class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-bold" data-swapped>
        <span v-if="swapped.gave.length" class="flex items-center gap-1">{{ t('games.cards.president.gave') }} <PlayingCard v-for="card in swapped.gave" :key="card.id" :card="card" mini /></span>
        <span v-if="swapped.got.length" class="flex items-center gap-1">{{ t('games.cards.president.got') }} <PlayingCard v-for="card in swapped.got" :key="card.id" :card="card" mini /></span>
      </div>
      <Button v-if="view.phase === 'roundOver'" type="button" class="font-black" data-next @click="act({ type: 'next' })">{{ t('games.cards.nextRound') }}</Button>
      <section class="hand fan pt-3" :style="{ '--fan-n': sorting.sorted.value.length }" data-my-hand>
        <button v-for="card in sorting.sorted.value" :key="card.id" type="button" class="relative p-0" :disabled="myTrade ? myTrade.forced : !myTurn" :data-hand-card="card.id" @click="toggle(card)">
          <PlayingCard :card="card" :selected="myTrade ? giving.includes(card.id) : selected.includes(card.id)" />
          <!-- Got in the swap: marked until one first plays. -->
          <span v-if="received.includes(card.id)" class="absolute -top-2 left-1/2 z-10 -translate-x-1/2 border-2 border-foreground bg-primary px-1 text-[0.6rem] leading-tight font-black text-primary-foreground" data-received>{{ t('games.cards.president.new') }}</span>
        </button>
      </section>
    </div>
  </div>
</template>
