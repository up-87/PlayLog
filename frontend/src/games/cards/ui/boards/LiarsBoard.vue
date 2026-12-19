<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DieView from '../DieView.vue'
import SeatStrip from '../SeatStrip.vue'
import { raises, type Bid, type Reveal } from '../../games/liars-dice'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Liar's Dice: one's own dice, the bid on the table, and a way to raise it or call it a lie. */
type View = {
  phase: 'bid' | 'reveal' | 'over'; dice: (number | null)[][]; counts: number[]; current: number; bid?: Bid; bids: Bid[]
  reveal?: Reveal; round: number; total: number; wild: boolean; spotOn: boolean
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const mine = computed(() => (you.value >= 0 ? view.value.dice[you.value] ?? [] : []))
const myTurn = computed(() => view.value.phase === 'bid' && view.value.current === you.value)
/** Each player's dice their own colour. */
const TINTS = ['#fffdf5', '#ffd23f', '#8fd3ff', '#ff9e9e', '#b8f2a4', '#e2b8ff']
const lowest = computed(() => (view.value.wild ? 2 : 1))

/** The bid being put together: the smallest raise to begin with. */
const quantity = ref(1)
const face = ref(2)
function smallest() {
  const last = view.value.bid
  if (!last) {
    quantity.value = Math.max(1, Math.round(view.value.total / 4))
    face.value = mine.value.filter((die) => die !== null && die >= lowest.value).sort((a, b) => mine.value.filter((d) => d === b).length - mine.value.filter((d) => d === a).length)[0] ?? lowest.value
    return
  }
  quantity.value = last.face < 6 ? last.quantity : last.quantity + 1
  face.value = last.face < 6 ? last.face + 1 : lowest.value
}
watch(myTurn, (turn) => { if (turn) smallest() }, { immediate: true })
const valid = computed(() => raises({ quantity: quantity.value, face: face.value }, view.value.bid, view.value.wild) && quantity.value <= view.value.total)
/** A die that counts for the bid when the cups come up. */
const counts = (die: number | null) => {
  const bid = view.value.reveal?.bid
  return !!bid && die !== null && (die === bid.face || (view.value.wild && die === 1 && bid.face !== 1))
}
const status = computed(() => {
  const reveal = view.value.reveal
  if (reveal) {
    const losers = reveal.losers.map((seat) => props.match.seats[seat]?.name).join(', ')
    return t('games.cards.liars.revealed', { count: reveal.count, face: reveal.bid.face, quantity: reveal.bid.quantity, losers })
  }
  if (myTurn.value) return view.value.bid ? t('games.cards.liars.raiseOrCall') : t('games.cards.liars.firstBid')
  if (view.value.phase === 'bid') return t('games.cards.turnOf', { name: props.match.seats[view.value.current]?.name })
  return ''
})
</script>

<template>
  <div class="flex flex-col gap-2" data-liars>
    <div class="board-side">
      <div class="flex justify-between text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.liars.round', { round: view.round }) }}</span>
        <span>{{ t('games.cards.liars.onTable', { count: view.total }) }}{{ view.wild ? ` · ${t('games.cards.liars.onesWild')}` : '' }}</span>
      </div>
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'bid' ? view.current : undefined" :out="view.counts.map((count) => count === 0)" :autopilot="match.autopilot" others>
        <template #detail="{ seat }">
          <span v-if="view.phase !== 'bid' && view.counts[seat]" class="flex flex-wrap justify-center gap-0.5 py-0.5">
            <DieView v-for="(die, index) in view.dice[seat]" :key="index" :value="die" size="1rem" :color="TINTS[seat % TINTS.length]" :lit="counts(die)" :dim="!counts(die)" />
          </span>
          <span v-else class="flex items-center gap-1 font-bold" :data-cup="view.counts[seat]">
            <span class="cup" aria-hidden="true" />× {{ view.counts[seat] }}
          </span>
        </template>
      </SeatStrip>
      <!-- The felt: the bid standing, and the bids before it fainter. -->
      <section class="felt grid min-h-32 flex-1 content-center justify-items-center gap-2 border-2 border-foreground/40 p-3 text-white" data-bid>
        <template v-if="view.bid">
          <span class="text-xs font-bold opacity-80">{{ t('games.cards.liars.bidBy', { name: match.seats[view.bid.seat]?.name }) }}</span>
          <span class="flex items-center gap-3 text-4xl font-black tabular-nums" data-current-bid>
            {{ view.bid.quantity }} ×
            <DieView :value="view.bid.face" :roll="view.bids.length" size="3rem" />
          </span>
          <span class="flex flex-wrap justify-center gap-2 text-xs opacity-70">
            <span v-for="(bid, index) in view.bids.slice(-6, -1)" :key="index" class="flex items-center gap-1">{{ bid.quantity }}×<DieView :value="bid.face" size="0.9rem" /></span>
          </span>
        </template>
        <span v-else class="text-sm font-bold opacity-80">{{ t('games.cards.liars.noBid') }}</span>
        <p v-if="view.reveal" class="m-0 bg-black/40 px-2 py-1 text-center text-sm font-black" :class="view.reveal.kind === 'spot' ? 'text-primary' : ''" data-reveal>
          {{ view.reveal.kind === 'liar' ? t('games.cards.liars.liarCalled', { name: match.seats[view.reveal.caller]?.name }) : t('games.cards.liars.spotCalled', { name: match.seats[view.reveal.caller]?.name }) }}
        </p>
      </section>
    </div>
    <div class="board-side">
      <p class="m-0 text-center text-sm font-black" role="status">{{ status }}</p>
      <!-- One's own dice, big; they roll anew each round. -->
      <section v-if="you >= 0" class="flex min-h-16 items-center justify-center gap-3 py-2" data-my-dice>
        <DieView v-for="(die, index) in mine" :key="index" :value="die" :roll="view.round" size="clamp(2.4rem, 12vw, 3.6rem)" :color="TINTS[you % TINTS.length]" :lit="counts(die)" />
        <span v-if="!mine.length" class="text-sm font-bold text-muted-foreground">{{ t('games.cards.liars.out') }}</span>
      </section>
      <section v-if="myTurn" class="grid gap-2" data-bid-controls>
        <div class="flex items-center justify-center gap-2">
          <Button type="button" variant="outline" size="sm" class="font-black" :disabled="quantity <= 1" data-less @click="quantity--">−</Button>
          <span class="w-10 text-center text-2xl font-black tabular-nums" data-quantity>{{ quantity }}</span>
          <Button type="button" variant="outline" size="sm" class="font-black" :disabled="quantity >= view.total" data-more @click="quantity++">+</Button>
          <span class="font-black">×</span>
          <span class="flex gap-1" role="radiogroup" :aria-label="t('games.cards.liars.face')">
            <button v-for="value in 6" :key="value" type="button" class="p-0.5" :class="face === value ? 'outline-3 outline-primary' : value < lowest ? 'opacity-30' : ''" role="radio" :aria-checked="face === value" :disabled="value < lowest" :data-face="value" @click="face = value">
              <DieView :value="value" size="1.8rem" />
            </button>
          </span>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <Button type="button" class="font-black" :disabled="!valid" data-place-bid @click="act({ type: 'bid', quantity, face })">{{ t('games.cards.liars.bid') }}</Button>
          <Button type="button" variant="destructive" class="font-black" :disabled="!view.bid" data-call-liar @click="act({ type: 'liar' })">{{ t('games.cards.liars.liar') }}</Button>
          <Button v-if="view.spotOn" type="button" variant="outline" class="font-black" :disabled="!view.bid" data-call-spot @click="act({ type: 'spot' })">{{ t('games.cards.liars.spot') }}</Button>
        </div>
      </section>
      <Button v-if="view.phase === 'reveal'" type="button" size="sm" class="justify-self-center font-black" data-next @click="act({ type: 'continue' })">{{ t('games.cards.nextRound') }}</Button>
    </div>
  </div>
</template>

<style scoped>
.felt { background: radial-gradient(circle at 50% 40%, #6b2f1d, #3d1a10); box-shadow: inset 0 0 0 4px rgb(0 0 0 / 0.25); }
/* A leather cup seen from the side. */
.cup { display: inline-block; width: 0.9rem; height: 1rem; background: linear-gradient(90deg, #5a2d18, #8a4a26 45%, #5a2d18); clip-path: polygon(12% 0, 88% 0, 100% 100%, 0 100%); border-top: 3px solid #2e150a; }
</style>
