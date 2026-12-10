<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import ColorCardView from '../ColorCardView.vue'
import SeatStrip from '../SeatStrip.vue'
import TargetPicker from '../TargetPicker.vue'
import { COLORS, type ColorCard, type ColorName } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { colorCardName } from '../describe'

/**
 * Color Match: the discard pile with the colour in play, the draw pile, the hand to play from, and
 * the two big buttons: LAST CARD! to call one's own last card, CATCH! to catch an opponent who forgot.
 */
type View = {
  hands: ColorCard[][]; counts: number[]; top: ColorCard; pile: number; color: ColorName; direction: 1 | -1; current: number
  pending: number; drawn: number | null; called: boolean[]; catchable: number | null; winner: number | null; playable: number[]
  rules: { lastCard: boolean; zeroSwap: boolean; forcePlay: boolean; jumpIn: boolean }
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const hand = computed(() => (you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
const myTurn = computed(() => view.value.current === you.value && view.value.winner === null)
const canCall = computed(() => view.value.rules.lastCard && you.value >= 0 && !view.value.called[you.value] && hand.value.length > 0 && hand.value.length <= 2)
const canCatch = computed(() => view.value.catchable !== null && view.value.catchable !== you.value)
const RING: Record<ColorName, string> = { red: 'ring-[#e2262f]', yellow: 'ring-[#ffc21a]', green: 'ring-[#1f9d55]', blue: 'ring-[#1e63d6]' }

/** A card that needs a choice first: the colour of a wild, the player to swap hands with for a 0. */
const choosing = ref<{ card: ColorCard; color?: ColorName; step: 'color' | 'target' } | null>(null)
const others = computed(() => props.match.seats.map((_, seat) => seat).filter(seat => seat !== you.value))

function play(card: ColorCard) {
  if (!view.value.playable.includes(card.id)) return
  if (card.color === 'wild') choosing.value = { card, step: 'color' }
  else if (card.symbol === '0' && view.value.rules.zeroSwap) choosing.value = { card, step: 'target' }
  else act({ type: 'play', card: card.id })
}

function picked(value: number | string) {
  const choice = choosing.value
  if (!choice) return
  if (choice.step === 'color') {
    choosing.value = null
    act({ type: 'play', card: choice.card.id, color: value })
  } else {
    choosing.value = null
    act({ type: 'play', card: choice.card.id, target: value })
  }
}
</script>

<template>
  <div class="board-split grid gap-3" data-color-match>
    <!-- Held sideways on a phone: the table on the left, one's own cards and moves on the right. -->
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.current" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="font-bold" :data-count="seat">🂠 {{ view.counts[seat] }}</span>
          <span v-if="view.counts[seat] === 1 && view.called[seat]" class="text-[0.65rem] font-black uppercase">{{ t('games.cards.colorMatch.called') }}</span>
          <span v-if="view.catchable === seat" class="animate-pulse text-[0.65rem] font-black uppercase text-destructive">{{ t('games.cards.colorMatch.uncalled') }}</span>
        </template>
      </SeatStrip>

      <section class="relative flex items-center justify-center gap-6 border-2 border-foreground/40 bg-[#26303a] p-4" data-piles>
        <span class="absolute top-1 left-2 text-2xl text-white/80" :title="t('games.cards.colorMatch.direction')" data-direction>{{ view.direction === 1 ? '↻' : '↺' }}</span>
        <button type="button" class="grid justify-items-center gap-1 p-0 text-xs font-bold text-white disabled:opacity-60" :disabled="!myTurn || (view.drawn !== null && view.pending === 0)" data-draw-pile @click="act({ type: 'draw' })">
          <ColorCardView :card="{ id: -1, color: null, symbol: null, faceUp: false }" />
          <span>{{ view.pending ? t('games.cards.colorMatch.drawPending', { count: view.pending }) : t('games.cards.colorMatch.draw') }} ({{ view.pile }})</span>
        </button>
        <div class="grid justify-items-center gap-1 text-xs font-bold text-white">
          <Transition name="flip" mode="out-in">
            <span :key="view.top.id" class="rounded-[0.55rem] ring-4 ring-offset-2 ring-offset-[#26303a]" :class="RING[view.color]">
              <ColorCardView :card="view.top" :label="colorCardName(t, `${view.top.color}:${view.top.symbol}`)" data-top-card />
            </span>
          </Transition>
          <span data-current-color>{{ t(`games.cards.colors.${view.color}`) }}</span>
        </div>
      </section>

    </div>
    <div class="board-side">
      <div class="flex flex-wrap justify-center gap-2">
        <Button v-if="canCall" type="button" class="h-12 animate-[pulse_1.2s_ease-in-out_infinite] px-6 text-lg font-black" data-last-card @click="act({ type: 'callLast' })">📣 {{ t('games.cards.colorMatch.lastCard') }}</Button>
        <Button v-if="canCatch" type="button" variant="destructive" class="h-12 px-6 text-lg font-black" data-catch @click="act({ type: 'catch', target: view.catchable })">🚨 {{ t('games.cards.colorMatch.catch', { name: match.seats[view.catchable!]?.name }) }}</Button>
        <Button v-if="myTurn && view.drawn !== null && !view.rules.forcePlay" type="button" variant="outline" data-pass @click="act({ type: 'pass' })">{{ t('games.cards.colorMatch.keep') }}</Button>
      </div>
      <p v-if="myTurn" class="m-0 text-center text-sm font-black" role="status">
        {{ view.drawn !== null ? t(view.rules.forcePlay ? 'games.cards.colorMatch.mustPlayDrawn' : 'games.cards.colorMatch.playDrawn') : view.pending ? t('games.cards.colorMatch.stackOrDraw', { count: view.pending }) : t('games.cards.yourTurn') }}
      </p>
      <p v-else-if="view.winner === null" class="m-0 text-center text-sm text-muted-foreground">{{ t('games.cards.turnOf', { name: match.seats[view.current]?.name }) }}<template v-if="view.rules.jumpIn"> · {{ t('games.cards.colorMatch.jumpInHint') }}</template></p>

      <section class="hand flex gap-1 overflow-x-auto px-1 pt-3 pb-2" data-my-hand>
        <TransitionGroup name="deal">
          <button v-for="card in hand" :key="card.id" type="button" class="p-0" :disabled="!view.playable.includes(card.id)" :data-hand-card="`${card.color}:${card.symbol}`" @click="play(card)">
            <ColorCardView :card="card" :playable="view.playable.includes(card.id)" :dim="(myTurn || view.rules.jumpIn) && !view.playable.includes(card.id)" :label="colorCardName(t, `${card.color}:${card.symbol}`)" />
          </button>
        </TransitionGroup>
      </section>

      <TargetPicker v-if="choosing?.step === 'color'" :title="t('games.cards.colorMatch.chooseColor')" :colors="COLORS" @pick="picked" @cancel="choosing = null" />
      <TargetPicker v-else-if="choosing?.step === 'target'" :title="t('games.cards.colorMatch.chooseSwap')" :seats="match.seats" :choices="others" :detail="seat => t('games.cards.colorMatch.cards', { count: view.counts[seat] })" @pick="picked" @cancel="choosing = null" />
    </div>
  </div>
</template>

<style scoped>
.hand { justify-content: safe center; }
.hand > * + * { margin-left: -0.6rem; }
.deal-enter-active { transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.3, 1.1), opacity 0.3s; }
.deal-enter-from { transform: translateY(-2rem) scale(0.8); opacity: 0; }
.deal-leave-active { transition: transform 0.25s, opacity 0.25s; position: absolute; }
.deal-leave-to { transform: translateY(-3rem); opacity: 0; }
.flip-enter-active, .flip-leave-active { transition: transform 0.2s, opacity 0.2s; }
.flip-enter-from { transform: rotateY(90deg) scale(1.1); }
.flip-leave-to { transform: rotateY(-90deg); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .deal-enter-active, .deal-leave-active, .flip-enter-active, .flip-leave-active { transition: none; } }
</style>
