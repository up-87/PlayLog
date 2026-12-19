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
import { presidentValid, type PresidentState } from '../../games/president'

/**
 * President: beat the last play with as many cards of a higher rank, or pass; first out is President.
 * Before a round the places swap cards: who gives confirms what goes; the cards one got are marked in the hand.
 */
type Play = { seat: number; cards: Card[] }
type Trade = { giver: number; taker: number; count: number; cards: number[]; forced: boolean; ready: boolean }
type View = {
  phase: string; hands: Card[][]; counts: number[]; pile: Play[]; current: number; passed: boolean[]
  finished: number[]; revolution: boolean; equalSkip?: boolean; round: number; rounds: number; scores: number[]; lastPlaces: number[]
  cleared?: { plays: Play[]; by: number; why: 'two' | 'passed' } | null; received?: number[]; trades?: Trade[]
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
/** The cards chosen, if the rules let them go on the pile now: only then is there a button to play them. */
const legal = computed(() => {
  const cards = selected.value.map(id => hand.value.find(card => card.id === id)).filter((card): card is Card => !!card)
  return myTurn.value && presidentValid({ pile: view.value.pile, revolution: view.value.revolution, options: { equalSkip: view.value.equalSkip } } as unknown as PresidentState, cards)
})
watch(() => hand.value.length, () => { selected.value = selected.value.filter(id => hand.value.some(card => card.id === id)) })
const pileStack = usePileStack('president')
/** The pile on the table: the plays since it was last cleared, or, until the next play, those just cleared. */
const shownPile = computed(() => (view.value.pile.length ? view.value.pile : view.value.cleared?.plays ?? []))
const cleared = computed(() => !view.value.pile.length && !!view.value.cleared)
const name = (seat: number | undefined) => (seat === undefined ? '' : props.match.seats[seat]?.name ?? '')

/** The swap: the trade one still has to confirm, the cards it gives (chosen for a forced one, preset to one's lowest otherwise). */
const myTrade = computed(() => (view.value.phase === 'swap' ? view.value.trades?.find(trade => trade.giver === you.value && !trade.ready) : undefined))
const giving = ref<number[]>([])
// Preset once per swap; later snapshots (others confirming) keep one's choice.
watch(() => (myTrade.value ? `${view.value.round}:${myTrade.value.taker}` : ''), () => { giving.value = myTrade.value ? [...myTrade.value.cards] : [] }, { immediate: true })
const received = computed(() => view.value.received ?? [])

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
      <SeatStrip others :seats="match.seats" :you="you" :current="view.current" :out="match.seats.map((_, seat) => view.finished.includes(seat))" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <CardBacks :count="view.counts[seat] ?? 0" />
          <!-- The title's line is there before there is a title, and a pass is a sticker over the cards: the seat never grows. -->
          <span class="h-4 max-w-full truncate text-[0.65rem] leading-4 font-black">{{ title(seat) }}</span>
          <span v-if="view.passed[seat]" class="absolute top-6 left-1/2 z-10 -translate-x-1/2 -rotate-3 border-2 border-foreground bg-[#14120c] px-1 text-[0.65rem] font-black whitespace-nowrap text-white uppercase shadow-[2px_2px_0_var(--hard-shadow)]" data-passed>{{ t('games.cards.passed') }}</span>
          <span class="text-[0.65rem]">{{ t('games.cards.points', { count: view.scores[seat] }) }}</span>
        </template>
      </SeatStrip>
      <!-- As tall as its largest cards with the line under them, whether it holds cards or not. -->
      <section class="relative grid min-h-[calc(max(3.4rem,min(6.2rem,13.3svh))+3.5rem)] flex-1 content-center justify-items-center gap-1 border-2 border-foreground/40 bg-[#1f6f43] p-3 text-white" data-pile>
        <span v-if="view.revolution" class="absolute top-1.5 left-1.5 -rotate-3 border-2 border-foreground bg-destructive px-1 text-[0.65rem] font-black text-white uppercase shadow-[2px_2px_0_var(--hard-shadow)]" data-revolution>🔄 {{ t('games.cards.president.revolution') }}</span>
        <template v-if="shownPile.length">
          <PileStack :plays="shownPile.map(play => play.cards)" :stacked="pileStack.stacked" />
          <!-- Who played the top cards; a pile just cleared says why, until the next play. -->
          <span v-if="cleared" class="h-5 border-2 border-white bg-[#14120c] px-1.5 text-xs leading-4 font-black uppercase" data-cleared>{{ t(`games.cards.president.cleared.${view.cleared!.why}`, { name: name(view.cleared!.by) }) }}</span>
          <span v-else class="h-5 text-xs leading-5 font-bold">{{ name(top?.seat) }}</span>
        </template>
        <!-- One's own lead on an empty table, a new round's above all: a sticker one cannot miss. -->
        <span v-else-if="myTurn" class="turn-sticker self-center -rotate-3 border-2 border-foreground bg-primary px-3 py-1 text-xl font-black text-primary-foreground uppercase shadow-[3px_3px_0_var(--hard-shadow)]" data-your-lead>{{ t('games.cards.president.yourLead') }}</span>
        <span v-else class="self-center text-sm font-bold">{{ view.phase === 'swap' ? t('games.cards.president.swapping') : t('games.cards.president.openPile') }}</span>
      </section>
    </div>
    <div class="board-side">
      <!-- A strip of its own height between the table and the hand, each row always there: what comes and goes in it (the buttons) never makes the table larger or smaller. -->
      <div class="grid shrink-0 grid-rows-[2.5rem_2.25rem] gap-1" data-action-strip>
        <!-- The status line; in its corners, neither with a row of its own, the round with one's title and points, and the hand's order. -->
        <div class="relative grid content-center px-20">
          <span class="absolute top-1/2 left-0 grid w-19 -translate-y-1/2 text-[0.65rem] leading-tight font-bold text-muted-foreground" data-my-score>
            <span class="truncate">{{ t('games.cards.roundOf', { round: view.round, rounds: view.rounds }) }}</span>
            <span v-if="you >= 0" class="truncate text-foreground">{{ [title(you), t('games.cards.points', { count: view.scores[you] })].filter(Boolean).join(' · ') }}</span>
          </span>
          <p v-if="view.phase === 'swap'" class="m-0 line-clamp-2 text-center text-sm leading-tight font-black" role="status">
            {{ myTrade ? t(myTrade.forced ? 'games.cards.president.giveBest' : 'games.cards.president.giveChoice', { count: myTrade.count, name: name(myTrade.taker) }) : t('games.cards.president.waitingSwap') }}
          </p>
          <p v-else class="m-0 line-clamp-2 justify-self-center text-center text-sm leading-tight font-black" :class="myTurn && 'turn-banner -rotate-1 border-2 border-foreground bg-primary px-2 py-0.5 text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]'" role="status">{{ view.phase === 'roundOver' ? t('games.cards.roundOver') : myTurn ? (top ? t('games.cards.president.beat', { count: top.cards.length }) : t('games.cards.president.lead')) : t('games.cards.turnOf', { name: match.seats[view.current]?.name }) }}</p>
          <SortButtons class="absolute top-1/2 right-0 -translate-y-1/2" :modes="sorting.names" :mode="sorting.mode.value" @choose="sorting.choose" />
        </div>
        <div class="grid">
          <!-- Play only when the cards chosen may go on the pile; Pass only when there is a pile to pass on. -->
          <div v-if="myTurn" class="grid auto-cols-fr grid-flow-col gap-1.5">
            <Button v-if="top" type="button" variant="outline" class="font-black" data-pass @click="act({ type: 'pass' })">{{ t('games.cards.pass') }}</Button>
            <Button v-if="legal" type="button" class="font-black" data-play @click="play">{{ t('games.cards.playCards', { count: selected.length }) }}</Button>
          </div>
          <Button v-else-if="myTrade" type="button" class="font-black" :disabled="giving.length !== myTrade.count" data-give @click="give">{{ t('games.cards.president.give', { count: myTrade.count, name: name(myTrade.taker) }) }}</Button>
          <Button v-else-if="view.phase === 'roundOver'" type="button" class="font-black" data-next @click="act({ type: 'next' })">{{ t('games.cards.nextRound') }}</Button>
        </div>
      </div>
      <section class="hand fan pt-3" :class="myTurn && 'my-turn'" :style="{ '--fan-n': sorting.sorted.value.length }" data-my-hand>
        <button v-for="card in sorting.sorted.value" :key="card.id" type="button" class="relative p-0" :disabled="myTrade ? myTrade.forced : !myTurn" :data-hand-card="card.id" @click="toggle(card)">
          <PlayingCard :card="card" :selected="myTrade ? giving.includes(card.id) : selected.includes(card.id)" />
          <!-- Got in the swap: marked until one first plays. -->
          <span v-if="received.includes(card.id)" class="absolute -top-2 left-1/2 z-10 -translate-x-1/2 border-2 border-foreground bg-primary px-1 text-[0.6rem] leading-tight font-black text-primary-foreground" data-received>{{ t('games.cards.president.new') }}</span>
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* One's turn: the hand lit and framed, the status line a banner that pops in. */
.my-turn { background: color-mix(in srgb, var(--primary) 18%, transparent); box-shadow: inset 0 0 0 2px var(--primary); }
.turn-banner { animation: turn-pop 0.35s cubic-bezier(0.2, 0.8, 0.3, 1.4); }
.turn-sticker { animation: turn-pop 0.4s cubic-bezier(0.2, 0.8, 0.3, 1.4); }
@keyframes turn-pop { from { opacity: 0; transform: scale(0.6) rotate(-8deg); } }
@media (prefers-reduced-motion: reduce) { .turn-banner, .turn-sticker { animation: none; } }
</style>
