<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import PlayingCard from '../PlayingCard.vue'
import SeatStrip from '../SeatStrip.vue'
import type { Card } from '../../engine/card-engine'
import { sortHand, type DokoResult, type DokoState } from '../../games/doppelkopf'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Doppelkopf: the tricks, who is known to be Re or Kontra, and one's own announcement. */
type View = {
  phase: DokoState['phase']; hands: Card[][]; counts: number[]; trick: { seat: number; card: Card }[]; trickWinner: number; current: number; dealer: number
  legal: number[]; sides: ('re' | 'kontra' | null)[]; announced: DokoState['announced']; mayAnnounce: boolean; takenPoints: number[] | null; tricks: number[]
  scores: number[]; deal: number; deals: number; result?: DokoResult; silent: boolean
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const hand = computed(() => sortHand(you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const mySide = computed(() => (you.value >= 0 ? view.value.sides[you.value] : null))
function tap(card: Card) {
  if (myTurn.value && view.value.legal.includes(card.id)) act({ type: 'play', card: card.id })
}
const sideLabel = (side: 're' | 'kontra' | null) => (side ? t(`games.cards.doko.${side}`) : '?')
</script>

<template>
  <div class="flex flex-col gap-2" data-doppelkopf>
    <div class="board-side">
      <div class="flex flex-wrap justify-between gap-x-3 text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.skat.dealNo', { deal: Math.min(view.deal, view.deals), deals: view.deals }) }}</span>
        <span>
          <template v-if="view.announced.re !== null">📢 {{ t('games.cards.doko.re') }} </template>
          <template v-if="view.announced.kontra !== null">📢 {{ t('games.cards.doko.kontra') }}</template>
        </span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :dealer="view.dealer" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="font-bold">{{ t('games.cards.points', { count: view.scores[seat] }) }}</span>
          <span class="text-[0.65rem]" :data-side="view.sides[seat] ?? 'unknown'">
            <span class="px-1 font-black" :class="view.sides[seat] === 're' ? 'bg-[#2f9bff] text-white' : view.sides[seat] === 'kontra' ? 'bg-[#ff5a5a] text-white' : 'opacity-60'">{{ sideLabel(view.sides[seat]) }}</span>
            · {{ t('games.cards.skat.tricks', { count: view.tricks[seat] }) }}
          </span>
        </template>
      </SeatStrip>
      <button type="button" class="felt grid min-h-32 flex-1 items-center gap-1 border-2 border-foreground/40 p-3 text-xs font-bold text-white" :class="view.result && view.phase !== 'play' && view.phase !== 'trickDone' ? 'grid-cols-1' : 'grid-cols-4'" :disabled="view.phase !== 'trickDone' && view.phase !== 'handOver'" data-trick @click="act({ type: 'continue' })">
        <template v-if="view.result && (view.phase === 'handOver' || view.phase === 'over')">
          <span class="grid justify-items-center gap-1 text-sm" data-hand-result>
            <span class="text-base font-black text-primary">{{ t(view.result.winner === 're' ? 'games.cards.doko.reWon' : 'games.cards.doko.kontraWon', { points: view.result.rePoints }) }}</span>
            <span>{{ t('games.cards.doko.reWere', { names: view.result.re.map((seat) => match.seats[seat]?.name).join(' & ') }) }}<template v-if="view.result.solo"> · {{ t('games.cards.doko.silent') }}</template></span>
            <span class="flex flex-wrap justify-center gap-1">
              <span v-for="(part, index) in view.result.parts" :key="index" class="bg-black/35 px-1.5">{{ t(`games.cards.doko.parts.${part.replace(/^[+-]/, '')}`) }}{{ part.startsWith('-') ? ' −1' : '' }}</span>
            </span>
            <span class="text-lg font-black">{{ t('games.cards.doko.gamePoints', { count: view.result.points }) }}</span>
          </span>
        </template>
        <template v-else>
          <span v-for="(seat, index) in match.seats" :key="seat.id" class="grid justify-items-center gap-1" :class="view.trickWinner === index ? 'scale-105' : ''">
            <PlayingCard v-if="view.trick.find((play) => play.seat === index)" :card="view.trick.find((play) => play.seat === index)!.card" :selected="view.trickWinner === index" />
            <span class="max-w-full truncate">{{ seat.name }}</span>
          </span>
        </template>
      </button>
    </div>
    <div class="board-side">
      <p class="m-0 text-center text-sm font-black" role="status">
        {{ myTurn ? t('games.cards.yourTurn') : view.phase === 'play' ? t('games.cards.turnOf', { name: match.seats[view.current]?.name }) : '' }}
        <span v-if="mySide && view.phase !== 'handOver' && view.phase !== 'over'" class="ml-2 text-xs font-bold text-muted-foreground">{{ view.silent ? t('games.cards.doko.youSilent') : t('games.cards.doko.youAre', { side: sideLabel(mySide) }) }}</span>
      </p>
      <Button v-if="view.mayAnnounce" type="button" variant="outline" class="justify-self-center font-black" data-announce @click="act({ type: 'announce' })">📢 {{ t('games.cards.doko.announce', { side: sideLabel(mySide) }) }}</Button>
      <Button v-if="view.phase === 'handOver'" type="button" size="sm" class="justify-self-center font-black" data-next @click="act({ type: 'continue' })">{{ t('games.cards.nextHand') }}</Button>
      <section class="fan pt-3" :style="{ '--fan-n': hand.length }" data-my-hand>
        <button v-for="card in hand" :key="card.id" type="button" class="p-0" :disabled="!(myTurn && view.legal.includes(card.id))" @click="tap(card)">
          <PlayingCard :card="card" :playable="myTurn && view.legal.includes(card.id)" :dim="myTurn && !view.legal.includes(card.id)" />
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.felt { background: #1f6f43; }
</style>
