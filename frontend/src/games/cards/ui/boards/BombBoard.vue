<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import ActionCardView from '../ActionCardView.vue'
import SeatStrip from '../SeatStrip.vue'
import CardBacks from '../CardBacks.vue'
import DeckStack from '../DeckStack.vue'
import TargetPicker from '../TargetPicker.vue'
import type { ActionCard } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Bomb Draw: play action cards, then draw one; a bomb without a defuse is the end. */
type View = {
  hands: ActionCard[][]; counts: number[]; deck: number; bombs: number; discardTop: ActionCard | null; alive: boolean[]; out: number[]
  current: number; turns: number; peek: ActionCard[] | null; favor: { from: number; target: number } | null; defusing: number | null; pairSteal: boolean
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const hand = computed(() => (you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
const myTurn = computed(() => view.value.current === you.value && !view.value.favor && view.value.defusing === null && view.value.alive[you.value])
const giving = computed(() => view.value.favor?.target === you.value)
const hiding = computed(() => view.value.defusing === you.value)
const selected = ref<number[]>([])
const picking = ref(false)
watch(() => [view.value.current, hand.value.length], () => { selected.value = [] })

const chosen = computed(() => selected.value.map(id => hand.value.find(card => card.id === id)!).filter(Boolean))
const PAIRS = ['star', 'moon', 'sun', 'cloud']
const playable = computed(() => {
  const cards = chosen.value
  if (cards.length === 1) return !['defuse', 'bomb', ...PAIRS].includes(cards[0]!.kind!)
  return cards.length === 2 && view.value.pairSteal && cards[0]!.kind === cards[1]!.kind && !['defuse', 'bomb'].includes(cards[0]!.kind!)
})
const needsTarget = computed(() => chosen.value.length === 2 || chosen.value[0]?.kind === 'favor')
const others = computed(() => props.match.seats.map((_, seat) => seat).filter(seat => seat !== you.value && view.value.alive[seat]))

function tap(card: ActionCard) {
  if (giving.value) return act({ type: 'give', card: card.id })
  if (!myTurn.value) return
  if (selected.value.includes(card.id)) selected.value = selected.value.filter(id => id !== card.id)
  else selected.value = selected.value.length >= 2 ? [card.id] : [...selected.value, card.id]
}

function play(target?: number) {
  picking.value = false
  act({ type: 'play', cards: selected.value, target })
  selected.value = []
}

const positions = computed(() => {
  const deck = view.value.deck
  return [
    { label: t('games.cards.bomb.top'), position: 0 },
    { label: t('games.cards.bomb.second'), position: Math.min(1, deck) },
    { label: t('games.cards.bomb.middle'), position: Math.floor(deck / 2) },
    { label: t('games.cards.bomb.bottom'), position: deck },
    { label: t('games.cards.bomb.random'), position: Math.floor(Math.random() * (deck + 1)) },
  ]
})
</script>

<template>
  <div class="flex flex-col gap-2" data-bomb-draw>
    <div class="board-side">
      <SeatStrip others :seats="match.seats" :you="you" :current="view.favor ? view.favor.target : view.defusing ?? view.current" :out="view.alive.map(alive => !alive)" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <CardBacks v-if="view.alive[seat]" kind="action" :count="view.counts[seat] ?? 0" />
          <span v-else class="font-bold"><GameIcon name="burst" /></span>
          <span class="h-4 text-[0.65rem] leading-4 font-black">{{ seat === view.current && view.turns > 1 ? t('games.cards.bomb.turns', { count: view.turns }) : '' }}</span>
        </template>
      </SeatStrip>
      <section class="relative flex flex-1 items-center justify-center gap-6 border-2 border-foreground/40 bg-[#3b1f2b] p-3 text-xs font-bold text-white" data-piles>
        <button type="button" class="grid justify-items-center gap-1 p-0 text-white disabled:opacity-60" :disabled="!myTurn" data-draw @click="act({ type: 'draw' })">
          <DeckStack :count="view.deck"><ActionCardView :card="{ id: -1, kind: null, faceUp: false }" /></DeckStack>
          <span>{{ t('games.cards.bomb.deck', { count: view.deck }) }}</span>
          <span class="text-[#ffb3b3]"><GameIcon name="bomb" /> {{ t('games.cards.bomb.odds', { bombs: view.bombs, percent: view.deck ? Math.round((view.bombs / view.deck) * 100) : 0 }) }}</span>
        </button>
        <span class="grid justify-items-center gap-1">
          <ActionCardView v-if="view.discardTop" :card="view.discardTop" />
          <span v-else class="aspect-[1/1.4] w-[clamp(2.6rem,min(12cqw,15svh),4.6rem)] border-2 border-dashed border-white/40" aria-hidden="true" />
          <span>{{ t('games.cards.bomb.discard') }}</span>
        </span>
        <!-- The cards one peeks at lie over the table, which keeps its size. -->
        <section v-if="view.peek" class="absolute top-1/2 left-1/2 z-20 grid -translate-x-1/2 -translate-y-1/2 justify-items-center gap-1 border-2 border-foreground bg-card p-2 text-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-peek>
          <span class="text-xs font-bold">🔭 {{ t('games.cards.bomb.peekTitle') }}</span>
          <div class="flex gap-1"><ActionCardView v-for="(card, index) in view.peek" :key="index" :card="card" small /></div>
        </section>
      </section>
    </div>
    <div class="board-side">
      <!-- A strip of its own height: the buttons coming and going never make the table larger or smaller. -->
      <div class="grid shrink-0 grid-rows-[2.5rem_2.25rem] gap-1" data-action-strip>
      <p class="m-0 line-clamp-2 self-center text-center text-sm leading-tight font-black" role="status">
        {{ giving ? t('games.cards.bomb.give', { name: match.seats[view.favor!.from]?.name }) : hiding ? t('games.cards.bomb.hide') : myTurn ? t('games.cards.bomb.yourTurn') : !view.alive[you] && you >= 0 ? t('games.cards.bomb.exploded') : t('games.cards.turnOf', { name: match.seats[view.current]?.name }) }}
      </p>
      <div v-if="hiding" class="grid grid-cols-5 gap-1" data-hide>
        <Button v-for="option in positions" :key="option.label" type="button" variant="outline" class="h-9 min-w-0 px-0.5 text-xs font-black" @click="act({ type: 'hide', position: option.position })"><span class="truncate">{{ option.label }}</span></Button>
      </div>
      <div v-else-if="myTurn" class="grid grid-cols-2 gap-1.5">
        <Button type="button" variant="outline" class="font-black" :disabled="!playable" data-play @click="needsTarget ? (picking = true) : play()">{{ t('games.cards.playCards', { count: selected.length }) }}</Button>
        <Button type="button" class="font-black" data-draw-card @click="act({ type: 'draw' })">{{ t('games.cards.bomb.drawEnd') }}</Button>
      </div>
      <div v-else />
      </div>
      <section class="hand fan pt-3" :style="{ '--fan-n': hand.length }" data-my-hand>
        <button v-for="card in hand" :key="card.id" type="button" class="p-0" :disabled="!myTurn && !giving" @click="tap(card)">
          <ActionCardView :card="card" :selected="selected.includes(card.id)" />
        </button>
      </section>
      <TargetPicker v-if="picking" :title="t(chosen.length === 2 ? 'games.cards.bomb.stealFrom' : 'games.cards.bomb.favorFrom')" :seats="match.seats" :choices="others" :detail="seat => `🂠 ${view.counts[seat]}`" @pick="value => play(Number(value))" @cancel="picking = false" />
    </div>
  </div>
</template>
