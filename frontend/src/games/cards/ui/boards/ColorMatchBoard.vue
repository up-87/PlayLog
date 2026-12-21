<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import ColorCardView from '../ColorCardView.vue'
import SeatStrip from '../SeatStrip.vue'
import CardBacks from '../CardBacks.vue'
import DeckStack from '../DeckStack.vue'
import SortButtons from '../SortButtons.vue'
import { useHandSort } from '../handSort'
import TargetPicker from '../TargetPicker.vue'
import { useColorRing, usePileStack, usePlayableHints } from '../pileStack'
import { COLORS, type ColorCard, type ColorName } from '../../engine/card-engine'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { colorCardName } from '../describe'

/**
 * Color Match: the discard pile with the colour in play, the draw pile, the hand to play from, and
 * the two big buttons: LAST CARD! to call one's own last card, CATCH! to catch an opponent who forgot.
 * A wild card asks for its colour right above the hand, which stays in sight; a pair of the very
 * same card shows ×2 over it, to throw both at once.
 */
type View = {
  hands: ColorCard[][]; counts: number[]; top: ColorCard; recent?: ColorCard[]; pile: number; color: ColorName; direction: 1 | -1; current: number
  pending: number; stacked?: ColorCard[]; drawn: number | null; called: boolean[]; catchable: number | null; winner: number | null; playable: number[]; callAt?: number
  rules: { lastCard: boolean; zeroSwap: boolean; forcePlay: boolean; jumpIn: boolean; doubles?: boolean }
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const hand = computed(() => (you.value >= 0 ? view.value.hands[you.value] ?? [] : []))
/** The hand as dealt, or by colour, or by number. */
const COLOR_ORDER = ['red', 'yellow', 'green', 'blue', 'wild']
const SYMBOL_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2', 'wild', 'wild4', 'mirror']
const byColor = (a: ColorCard, b: ColorCard) => COLOR_ORDER.indexOf(a.color!) - COLOR_ORDER.indexOf(b.color!) || SYMBOL_ORDER.indexOf(a.symbol!) - SYMBOL_ORDER.indexOf(b.symbol!)
const byNumber = (a: ColorCard, b: ColorCard) => SYMBOL_ORDER.indexOf(a.symbol!) - SYMBOL_ORDER.indexOf(b.symbol!) || COLOR_ORDER.indexOf(a.color!) - COLOR_ORDER.indexOf(b.color!)
const sorting = useHandSort('colormatch', () => hand.value, { color: byColor, number: byNumber })
/** The pile: the last cards played under the top one, each a little turned. */
const pileStack = usePileStack('colormatch')
/** The top card ringed in the colour in play: always after a wild card (its colour was chosen), on every card if chosen in the settings. */
const colorRing = useColorRing()
const ringed = computed(() => colorRing.on || (view.value.top.as?.color ?? view.value.top.color) === 'wild')
const RING: Record<ColorName, string> = { red: 'ring-[#e2262f]', yellow: 'ring-[#ffc21a]', green: 'ring-[#1f9d55]', blue: 'ring-[#1e63d6]' }
const recent = computed(() => (view.value.recent?.length && pileStack.stacked ? view.value.recent : [view.value.top]))
const TILT = [-14, 9, -5, 0]
const myTurn = computed(() => view.value.current === you.value && view.value.winner === null)
/**
 * The cards that may be played lifted and the rest dimmed, unless turned off in the settings: then
 * every card can be tapped when one could play, and a card that does not go shakes.
 */
const hints = usePlayableHints()
const canTap = (card: ColorCard) => view.value.playable.includes(card.id) || (!hints.on && (myTurn.value || view.value.rules.jumpIn) && view.value.drawn === null)
const refused = ref<number | null>(null)
let refusedTimer: ReturnType<typeof setTimeout> | undefined
/**
 * The last card is called while playing: on one's turn, with a card to play and few enough left. Who
 * went out to one without calling may still call, before someone catches them.
 */
const canCall = computed(() => view.value.rules.lastCard && you.value >= 0 && !view.value.called[you.value] && hand.value.length > 0 && hand.value.length <= (view.value.callAt ?? 2)
  && ((myTurn.value && view.value.playable.length > 0) || view.value.catchable === you.value))
const canCatch = computed(() => view.value.catchable !== null && view.value.catchable !== you.value)

/** A card that needs a choice first: the colour of a wild, the player to swap hands with for a 0. */
const choosing = ref<{ card: ColorCard; twin?: number; step: 'color' | 'target' } | null>(null)
const others = computed(() => props.match.seats.map((_, seat) => seat).filter(seat => seat !== you.value))
// The table moved on (someone jumped in, the turn passed): a choice begun is dropped when its card can no longer be played.
watch(() => view.value.playable, playable => { if (choosing.value && !playable.includes(choosing.value.card.id)) choosing.value = null })

/** A card as it would count: a mirror card as the very same card as the top one. */
const acting = (card: ColorCard) => (card.symbol === 'mirror' ? { ...card, color: view.value.top.color, symbol: view.value.top.symbol } : card)
/**
 * Pairs of the very same card that may be thrown at once: the first of each pair in the hand's
 * order carries the ×2, and names the other.
 */
const pairs = computed(() => {
  const found = new Map<number, number>()
  if (!view.value.rules.doubles) return found
  const taken = new Set<number>()
  for (const card of sorting.sorted.value) {
    if (taken.has(card.id) || !canTap(card)) continue
    const twin = hand.value.find(other => other.id !== card.id && !taken.has(other.id) && other.color === card.color && other.symbol === card.symbol)
    if (!twin) continue
    found.set(card.id, twin.id)
    taken.add(card.id).add(twin.id)
  }
  return found
})
/** The cards on their way: the one chosen, with its twin when thrown as a pair. */
const going = computed(() => (choosing.value ? [choosing.value.card.id, choosing.value.twin] : []))
/** How many cards of each colour stay in the hand, to choose by. */
const left = computed(() => Object.fromEntries(COLORS.map(color => [color, hand.value.filter(card => card.color === color && !going.value.includes(card.id)).length])))

function play(card: ColorCard, twin?: number) {
  if (!view.value.playable.includes(card.id)) {
    refused.value = card.id
    clearTimeout(refusedTimer)
    refusedTimer = setTimeout(() => (refused.value = null), 400)
    return
  }
  const acts = acting(card)
  if (acts.color === 'wild') choosing.value = { card, twin, step: 'color' }
  else if (acts.symbol === '0' && view.value.rules.zeroSwap) choosing.value = { card, twin, step: 'target' }
  else {
    choosing.value = null
    act({ type: 'play', card: card.id, twin })
  }
}

function picked(value: number | string) {
  const choice = choosing.value
  if (!choice) return
  choosing.value = null
  if (choice.step === 'color') act({ type: 'play', card: choice.card.id, twin: choice.twin, color: value })
  else act({ type: 'play', card: choice.card.id, twin: choice.twin, target: value })
}
const SWATCH: Record<ColorName, string> = { red: 'bg-[#e2262f]', yellow: 'bg-[#ffc21a]', green: 'bg-[#1f9d55]', blue: 'bg-[#1e63d6]' }
</script>

<template>
  <div class="flex flex-col gap-2" data-color-match>
    <div class="board-side">
      <SeatStrip others :seats="match.seats" :you="you" :current="view.current" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <CardBacks kind="color" :count="view.counts[seat] ?? 0" :data-count="seat" />
          <!-- A call is a sticker over the seat's cards, there for all to see; the seat does not grow. -->
          <Transition name="sticker">
            <span v-if="view.catchable === seat" class="sticker absolute bottom-1.5 left-1/2 z-10 -translate-x-1/2 -rotate-3 border-2 border-[#d7263d] bg-[#14120c] px-1.5 py-0.5 text-xs font-black whitespace-nowrap text-[#ff6b7d] uppercase shadow-[2px_2px_0_var(--hard-shadow)] wobble" :data-call="seat" data-uncalled v-tooltip="t('games.cards.colorMatch.uncalled')">🚨<span class="sticker-label"> {{ t('games.cards.colorMatch.uncalled') }}</span></span>
            <span v-else-if="view.called[seat] && (view.counts[seat] ?? 0) <= 3" class="sticker absolute bottom-1.5 left-1/2 z-10 -translate-x-1/2 -rotate-3 border-2 border-foreground bg-[#d7263d] px-1.5 py-0.5 text-xs font-black whitespace-nowrap text-white uppercase shadow-[2px_2px_0_var(--hard-shadow)]" :data-call="seat" data-called v-tooltip="t('games.cards.colorMatch.called')">📣<span class="sticker-label"> {{ t('games.cards.colorMatch.called') }}</span></span>
          </Transition>
        </template>
      </SeatStrip>

      <section class="relative flex flex-1 items-center justify-center gap-6 border-2 border-foreground/40 bg-[#26303a] p-4" data-piles>
        <span class="absolute top-1 left-2 text-2xl text-white/80" v-tooltip="t('games.cards.colorMatch.direction')" data-direction>{{ view.direction === 1 ? '↻' : '↺' }}</span>
        <button type="button" class="grid justify-items-center gap-1 p-0 text-xs font-bold text-white disabled:opacity-60" :disabled="!myTurn || (view.drawn !== null && view.pending === 0)" data-draw-pile @click="act({ type: 'draw' })">
          <span class="relative">
            <DeckStack :count="view.pile"><ColorCardView :card="{ id: -1, color: null, symbol: null, faceUp: false }" /></DeckStack>
            <!-- The +2s and +4s stacked up and not yet drawn lie on the deck, what the next to draw takes, with their sum. -->
            <Transition name="owed">
              <span v-if="view.pending > 0 && view.stacked?.length" class="pointer-events-none absolute inset-0 z-10 grid place-content-center justify-items-center gap-0.5" aria-hidden="true" data-stacked>
                <TransitionGroup tag="span" name="owed-card" class="flex items-center">
                  <span v-for="(card, index) in view.stacked" :key="card.id" class="owed-card" :style="{ '--tilt': `${index % 2 ? 6 : -6}deg` }"><ColorCardView :card="{ ...card, id: -1 }" small /></span>
                </TransitionGroup>
                <span class="border-2 border-foreground bg-[#d7263d] px-1.5 text-sm font-black text-white tabular-nums shadow-[2px_2px_0_var(--hard-shadow)]" data-stacked-total>+{{ view.pending }}</span>
              </span>
            </Transition>
          </span>
          <span>{{ view.pending ? t('games.cards.colorMatch.drawPending', { count: view.pending }) : t('games.cards.colorMatch.draw') }} ({{ view.pile }})</span>
        </button>
        <div class="grid justify-items-center gap-1 text-xs font-bold text-white">
          <!-- The last cards played lie on each other, the newest on top, ringed in the colour in play after a wild card, or always if chosen. -->
          <TransitionGroup tag="div" name="pile" class="pile relative" data-discard>
            <span
              v-for="(card, index) in recent"
              :key="card.id"
              class="pile-card rounded-[0.55rem]"
              :class="index !== recent.length - 1 ? 'pointer-events-none' : ringed ? ['ring-4 ring-offset-2 ring-offset-[#26303a]', RING[view.color]] : ''" :data-ring="index === recent.length - 1 && ringed ? view.color : undefined"
              :style="{ '--tilt': `${TILT[TILT.length - recent.length + index]}deg`, '--shift': `${(index - recent.length + 1) * 0.55}rem`, zIndex: index }"
            >
              <ColorCardView v-if="index === recent.length - 1" :card="card" :label="card.color === 'wild' ? `${colorCardName(t, `${card.color}:${card.symbol}`)} – ${t(`games.cards.colors.${view.color}`)}` : colorCardName(t, `${card.color}:${card.symbol}`)" data-top-card />
              <ColorCardView v-else :card="card" aria-hidden="true" />
            </span>
          </TransitionGroup>
        </div>
      </section>

    </div>
    <div class="board-side">
      <!-- A strip of its own height between the table and the hand: what comes and goes in it (the calls, a line of text, the colour to choose) never makes the table larger or smaller. -->
      <div class="relative grid h-16 shrink-0 content-center gap-1 short:h-14" data-action-strip>
      <div class="flex flex-wrap justify-center gap-2">
        <Button v-if="canCall" type="button" class="h-10 animate-[pulse_1.2s_ease-in-out_infinite] px-5 text-base font-black" data-last-card @click="act({ type: 'callLast' })">📣 {{ t('games.cards.colorMatch.lastCard') }}</Button>
        <Button v-if="canCatch" type="button" variant="destructive" class="h-10 px-5 text-base font-black" data-catch @click="act({ type: 'catch', target: view.catchable })">🚨 {{ t('games.cards.colorMatch.catch', { name: match.seats[view.catchable!]?.name }) }}</Button>
        <Button v-if="myTurn && view.drawn !== null && !view.rules.forcePlay" type="button" variant="outline" data-pass @click="act({ type: 'pass' })">{{ t('games.cards.colorMatch.keep') }}</Button>
      </div>
      <!-- The colour of a wild card, chosen right above the hand: how many of each colour it keeps shows on each. -->
      <section v-if="choosing?.step === 'color'" class="absolute inset-x-0 bottom-0 z-30 grid gap-1.5 border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]" role="group" :aria-label="t('games.cards.colorMatch.chooseColor')" data-picker data-color-choice>
        <div class="flex items-center gap-2">
          <strong class="mr-auto text-sm font-black">{{ t('games.cards.colorMatch.chooseColor') }}</strong>
          <button type="button" class="text-sm text-muted-foreground underline" data-choice-cancel @click="choosing = null">{{ t('games.cards.cancel') }}</button>
        </div>
        <div class="grid grid-cols-4 gap-1.5">
          <button
            v-for="color in COLORS"
            :key="color"
            type="button"
            class="grid h-14 place-items-center border-2 border-foreground leading-tight font-black text-white [text-shadow:0_1px_2px_#000] short:h-11"
            :class="SWATCH[color]"
            :data-pick-color="color"
            @click="picked(color)"
          >
            <span class="text-sm">{{ t(`games.cards.colors.${color}`) }}</span>
            <span class="text-xs tabular-nums" v-tooltip="t('games.cards.colorMatch.cards', { count: left[color] })" :aria-label="t('games.cards.colorMatch.cards', { count: left[color] })">{{ left[color] }} 🂠</span>
          </button>
        </div>
      </section>
      <SortButtons class="absolute right-0 bottom-0" :modes="sorting.names" :mode="sorting.mode.value" @choose="sorting.choose" />
      <p v-if="myTurn" class="turn-banner m-0 line-clamp-2 -rotate-1 justify-self-center border-2 border-foreground bg-primary px-2 py-0.5 text-center text-sm font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]" role="status" data-your-turn>
        {{ view.drawn !== null ? t(view.rules.forcePlay ? 'games.cards.colorMatch.mustPlayDrawn' : 'games.cards.colorMatch.playDrawn') : view.pending ? t('games.cards.colorMatch.stackOrDraw', { count: view.pending }) : t('games.cards.yourTurn') }}
      </p>
      <!-- Whose turn, and with jumping in on, a short reminder on a line of its own: both whole, on any screen. -->
      <p v-else-if="view.winner === null" class="m-0 grid px-16 text-center text-sm leading-tight text-muted-foreground"><span class="truncate">{{ t('games.cards.turnOf', { name: match.seats[view.current]?.name }) }}</span><span v-if="view.rules.jumpIn" class="text-xs" data-jump-in-hint>{{ t('games.cards.colorMatch.jumpInHint') }}</span></p>
      </div>

      <section class="hand fan px-1 pb-2" :class="[view.rules.doubles ? 'pt-6' : 'pt-3', myTurn && 'my-turn']" :style="{ '--fan-n': sorting.sorted.value.length }" data-my-hand>
        <TransitionGroup name="deal">
          <span v-for="card in sorting.sorted.value" :key="card.id" class="relative shrink-0" :class="refused === card.id && 'refused'">
            <button type="button" class="p-0" :disabled="!canTap(card)" :data-hand-card="`${card.color}:${card.symbol}`" @click="play(card)">
              <ColorCardView :card="card" :playable="hints.on && view.playable.includes(card.id)" :selected="going.includes(card.id)" :dim="hints.on && (myTurn || view.rules.jumpIn) && !view.playable.includes(card.id)" :label="colorCardName(t, `${card.color}:${card.symbol}`)" />
            </button>
            <!-- Both of a pair at once: one tap on ×2 over the pair. -->
            <button
              v-if="pairs.has(card.id)"
              type="button"
              class="absolute -top-5 left-1/2 z-10 h-7 min-w-9 -translate-x-1/2 border-2 border-foreground bg-primary px-1 text-sm font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)] hover:-translate-y-0.5"
              :aria-label="t('games.cards.colorMatch.throwBoth', { card: colorCardName(t, `${card.color}:${card.symbol}`) })"
              v-tooltip="t('games.cards.colorMatch.throwBoth', { card: colorCardName(t, `${card.color}:${card.symbol}`) })"
              :data-throw-pair="`${card.color}:${card.symbol}`"
              @click="play(card, pairs.get(card.id))"
            >×2</button>
          </span>
        </TransitionGroup>
      </section>

      <TargetPicker v-if="choosing?.step === 'target'" :title="t('games.cards.colorMatch.chooseSwap')" :seats="match.seats" :choices="others" :detail="seat => t('games.cards.colorMatch.cards', { count: view.counts[seat] })" @pick="picked" @cancel="choosing = null" />
    </div>
  </div>
</template>

<style scoped>
/* One's turn: the hand lit and framed, the status line a banner that pops in, as at the other tables. */
.my-turn { background: color-mix(in srgb, var(--primary) 18%, transparent); box-shadow: inset 0 0 0 2px var(--primary); }
.turn-banner { animation: turn-pop 0.35s cubic-bezier(0.2, 0.8, 0.3, 1.4); }
@keyframes turn-pop { from { opacity: 0; transform: scale(0.6) rotate(-8deg); } }
/* A card tapped that does not go (with the hints off) shakes. */
.refused { animation: refuse 0.4s ease-in-out; }
@keyframes refuse { 20%, 60% { transform: translateX(-0.3rem); } 40%, 80% { transform: translateX(0.3rem); } }
@media (prefers-reduced-motion: reduce) { .turn-banner, .refused { animation: none; } }
.sticker-enter-active { transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.6), opacity 0.2s; }
.sticker-enter-from { opacity: 0; transform: scale(2.2); }
.sticker-leave-active { transition: opacity 0.3s; }
/* Who did not call shakes, solid, until caught or calling. */
.wobble { animation: wobble 0.9s ease-in-out infinite; }
@keyframes wobble { 0%, 100% { transform: rotate(0deg) scale(1); } 25% { transform: rotate(-4deg) scale(1.08); } 75% { transform: rotate(4deg) scale(1.08); } }
.sticker-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .sticker-enter-active { transition: none; } .wobble { animation: none; } }
.deal-enter-active { transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.3, 1.1), opacity 0.3s; }
.deal-enter-from { transform: translateY(-2rem) scale(0.8); opacity: 0; }
.deal-leave-active { transition: transform 0.25s, opacity 0.25s; position: absolute; }
.deal-leave-to { transform: translateY(-3rem); opacity: 0; }
.deal-move { transition: transform 0.3s ease; }
/* The cards owed, on the deck: side by side, each a little turned and over the one before, its sign still in sight; a new one drops on from above. */
.owed-card { transform: rotate(var(--tilt)); filter: drop-shadow(1px 2px 0 rgb(0 0 0 / 0.5)); }
.owed-card + .owed-card { margin-left: calc(clamp(1.6rem, min(6.5cqw, 9svh), 2.6rem) * -0.45); }
.owed-card-enter-active { transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.3, 1.3), opacity 0.2s; }
.owed-card-enter-from { opacity: 0; transform: translateY(-1rem) scale(1.2) rotate(var(--tilt)); }
.owed-enter-active, .owed-leave-active { transition: opacity 0.25s, transform 0.25s; }
.owed-enter-from, .owed-leave-to { opacity: 0; transform: scale(0.8); }
/* The pile: every card in the same place, the older ones shifted left and turned; larger than the deck, it is what is played on. */
.pile { display: grid; padding-left: 1.7rem; }
.pile :deep(.color-card) { --w: clamp(3rem, min(15cqw, 12svh), 5.5rem); }
.pile-card { grid-area: 1 / 1; transform: translateX(var(--shift)) rotate(var(--tilt)); transition: transform 0.25s ease; }
.pile-enter-active { transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.3, 1.2), opacity 0.2s; }
.pile-enter-from { opacity: 0; transform: translateY(-1.5rem) scale(1.15) rotate(var(--tilt)); }
.pile-leave-active { transition: opacity 0.2s; }
.pile-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .deal-enter-active, .deal-leave-active, .deal-move, .pile-card, .pile-enter-active, .pile-leave-active, .owed-card-enter-active, .owed-enter-active, .owed-leave-active { transition: none; } }
</style>
