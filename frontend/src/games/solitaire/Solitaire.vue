<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PlayingCard from '../cards/ui/PlayingCard.vue'
import type { Card as TableCard } from '../cards/engine/card-engine'
import type { GameProps, GameResult } from '../registry'
import { allOpen, autoStep, autoTarget, cardsOf, deal, drawStock, isRun, move, won, type Card, type Game, type Pile, type Variant } from './logic'

const props = defineProps<GameProps & { variant: Variant }>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const game = ref<Game>(deal(props.variant, props.level, props.seed))
const history: Game[] = []
const over = ref(false)
const cols = game.value.columns.length
/** A card that could not go anywhere shakes. */
const shaking = ref<number>()

/** A card of these games as the card table draws it: the ace there is 14. */
const shown = (card: Card): TableCard => ({ id: card.id, suit: card.up ? card.suit : null, rank: card.up ? (card.rank === 1 ? 14 : card.rank) : null, faceUp: card.up })

function apply(next: Game | undefined) {
  if (!next || over.value) return false
  history.push(game.value)
  game.value = next
  sfx('flip')
  if (won(next)) {
    over.value = true
    window.setTimeout(() => emit('finished', { outcome: 'WON', text: t('games.solitaire.wonIn', { count: next.moves }) }), 900)
  }
  return true
}

function undo() {
  const before = history.pop()
  if (before && !over.value) game.value = before
}

function tapStock() {
  apply(drawStock(game.value))
}

function tap(pile: Pile, index: number) {
  const cards = cardsOf(game.value, pile)
  const card = cards[index]
  if (!card?.up) return
  const target = autoTarget(game.value, pile, index)
  if (!target || !apply(move(game.value, pile, index, target))) {
    shaking.value = card.id
    sfx('wrong')
    window.setTimeout(() => { if (shaking.value === card.id) shaking.value = undefined }, 350)
  }
}

let finishing: number | undefined
function finish() {
  const step = () => {
    const next = autoStep(game.value)
    if (next && apply(next)) finishing = window.setTimeout(step, 90)
  }
  step()
}
onBeforeUnmount(() => window.clearTimeout(finishing))
const canFinish = computed(() => allOpen(game.value) && !over.value)

// ---- Dragging a card (and the run on it) to a pile of one's choice ----
const drag = ref<{ pile: Pile; index: number; dx: number; dy: number; pointer: number; startX: number; startY: number; moved: boolean }>()
function down(pile: Pile, index: number, event: PointerEvent) {
  const cards = cardsOf(game.value, pile)
  if (!cards[index]?.up || over.value) return
  if (pile.startsWith('col') && !isRun(game.value, cards, index)) return
  if ((pile === 'waste' || pile.startsWith('found')) && index !== cards.length - 1) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  drag.value = { pile, index, dx: 0, dy: 0, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false }
}
function moveDrag(event: PointerEvent) {
  const current = drag.value
  if (!current || current.pointer !== event.pointerId) return
  current.dx = event.clientX - current.startX
  current.dy = event.clientY - current.startY
  if (Math.hypot(current.dx, current.dy) > 8) current.moved = true
}
function up(event: PointerEvent) {
  const current = drag.value
  if (!current || current.pointer !== event.pointerId) return
  drag.value = undefined
  if (!current.moved) return tap(current.pile, current.index)
  const target = document.elementsFromPoint(event.clientX, event.clientY).map((element) => (element as HTMLElement).closest<HTMLElement>('[data-pile]')).find((element) => element && element.dataset.pile !== current.pile)
  const pile = target?.dataset.pile as Pile | undefined
  if (pile) apply(move(game.value, current.pile, current.index, pile))
}
const lifted = (pile: Pile, index: number) => drag.value?.moved && drag.value.pile === pile && index >= drag.value.index
const liftStyle = (pile: Pile, index: number) => (lifted(pile, index) ? { transform: `translate(${drag.value!.dx}px, ${drag.value!.dy}px)`, zIndex: 50 + index } : undefined)

// ---- The columns fan down as far as the room allows ----
const tableau = ref<HTMLElement>()
const room = ref({ width: 360, height: 400 })
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => {
    const element = tableau.value
    if (!element) return
    const area = element.closest<HTMLElement>('[data-game-area]')
    const height = (area?.clientHeight ?? window.innerHeight * 0.75) - (element.getBoundingClientRect().top - (area?.getBoundingClientRect().top ?? 0)) - 12
    room.value = { width: element.clientWidth, height: Math.max(200, height) }
  })
  if (tableau.value) {
    observer.observe(tableau.value)
    const area = tableau.value.closest('[data-game-area]')
    if (area) observer.observe(area)
  }
})
onBeforeUnmount(() => observer?.disconnect())
const cardWidth = computed(() => Math.min(76, (room.value.width - (cols - 1) * 4) / cols))
const cardHeight = computed(() => cardWidth.value * 1.4)
/** The offset of each card in a column from the top: face-down ones closer, squeezed when the column is long. */
function offsets(column: readonly Card[]) {
  const down = cardHeight.value * 0.14
  const open = cardHeight.value * 0.3
  const wanted = column.reduce((sum, card, index) => sum + (index < column.length - 1 ? (card.up ? open : down) : 0), 0)
  const squeeze = Math.min(1, (room.value.height - cardHeight.value) / Math.max(1, wanted))
  let at = 0
  return column.map((card) => {
    const top = at
    at += (card.up ? open : down) * squeeze
    return top
  })
}
const foundationIcon = ['♠', '♥', '♦', '♣']
</script>

<template>
  <div class="sol mx-auto grid w-full max-w-[44rem] gap-2" :style="{ '--cw': `${cardWidth}px` }" :data-solitaire="variant" @pointermove="moveDrag" @pointerup="up" @pointercancel="drag = undefined">
    <div class="flex items-center gap-2 font-mono text-sm">
      <span class="border-2 border-foreground/70 bg-card px-2 py-0.5 font-black tabular-nums" data-moves>{{ t('games.solitaire.moves', { count: game.moves }) }}</span>
      <span v-if="variant === 'spider'" class="border-2 border-foreground/70 bg-card px-2 py-0.5 font-black" data-done>{{ t('games.solitaire.runs', { done: game.done }) }}</span>
      <span v-if="variant === 'klondike' && game.passesLeft !== Infinity" class="text-xs text-muted-foreground" data-passes>{{ t('games.solitaire.passes', { count: game.passesLeft }) }}</span>
      <button v-if="canFinish" type="button" class="h-9 border-2 border-foreground bg-primary px-3 font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]" data-finish @click="finish"><GameIcon name="bolt" /> {{ t('games.solitaire.finish') }}</button>
      <button type="button" class="ml-auto h-9 border-2 border-foreground/60 bg-card px-3 font-bold" :disabled="!history.length" data-undo @click="undo">↶ {{ t('games.undo') }}</button>
    </div>

    <!-- The top row: the stock and waste or the free cells, and the foundations. -->
    <div class="grid gap-1" :style="{ gridTemplateColumns: `repeat(${cols}, 1fr)` }">
      <template v-if="variant !== 'freecell'">
        <button type="button" class="slot relative" v-tooltip="t('games.solitaire.stock', { count: game.stock.length })" :aria-label="t('games.solitaire.stock', { count: game.stock.length })" data-pile="stock" @click="tapStock">
          <PlayingCard v-if="game.stock.length" :card="{ id: -1, suit: null, rank: null, faceUp: false }" />
          <span v-else class="grid size-full place-items-center text-2xl text-muted-foreground">↻</span>
          <span v-if="game.stock.length" class="absolute right-0.5 bottom-0.5 bg-foreground px-1 font-mono text-[0.65rem] font-black text-background">{{ variant === 'spider' ? game.stock.length / 10 : game.stock.length }}</span>
        </button>
      </template>
      <template v-if="variant === 'klondike'">
        <div class="slot relative" data-pile="waste">
          <span v-for="(card, index) in game.waste.slice(-game.draw)" :key="card.id" class="absolute top-0" :style="[{ left: `${index * 18}%`, zIndex: index }, liftStyle('waste', game.waste.length - Math.min(game.draw, game.waste.length) + index) ?? {}]" @pointerdown="index === Math.min(game.draw, game.waste.length) - 1 && down('waste', game.waste.length - 1, $event)">
            <PlayingCard :card="shown(card)" :class="{ shake: shaking === card.id }" />
          </span>
        </div>
        <span />
      </template>
      <template v-if="variant === 'freecell'">
        <div v-for="(cell, n) in game.cells" :key="`cell${n}`" class="slot relative" :data-pile="`cell${n}`">
          <span v-if="cell" class="absolute inset-0" :style="liftStyle(`cell${n}`, 0)" @pointerdown="down(`cell${n}`, 0, $event)"><PlayingCard :card="shown(cell)" :class="{ shake: shaking === cell.id }" /></span>
        </div>
        <span v-for="n in 4 - game.cells.length" :key="`gap${n}`" />
      </template>
      <template v-if="variant === 'spider'">
        <span class="col-span-2 flex items-center gap-0.5 self-center">
          <span v-for="n in game.done" :key="n" class="inline-block h-6 w-4 border-2 border-foreground bg-primary" aria-hidden="true" />
        </span>
      </template>
      <template v-if="variant !== 'spider'">
        <div v-for="(pile, n) in game.foundations" :key="`found${n}`" class="slot relative" :data-pile="`found${n}`">
          <span class="absolute inset-0 grid place-items-center text-2xl text-muted-foreground/60" aria-hidden="true">{{ foundationIcon[n] }}</span>
          <span v-if="pile.length" class="absolute inset-0" :style="liftStyle(`found${n}`, pile.length - 1)" @pointerdown="down(`found${n}`, pile.length - 1, $event)"><PlayingCard :card="shown(pile.at(-1)!)" /></span>
        </div>
      </template>
    </div>

    <!-- The columns. -->
    <div ref="tableau" class="grid min-h-[12rem] gap-1" :style="{ gridTemplateColumns: `repeat(${cols}, 1fr)` }">
      <div v-for="(column, n) in game.columns" :key="n" class="relative" :style="{ height: `${(offsets(column).at(-1) ?? 0) + cardHeight}px` }" :data-pile="`col${n}`">
        <span v-if="!column.length" class="slot absolute inset-x-0 top-0" aria-hidden="true" />
        <span
          v-for="(card, index) in column"
          :key="card.id"
          class="sol-card absolute left-0 touch-none"
          :class="{ shake: shaking === card.id, dragging: lifted(`col${n}`, index) }"
          :style="[{ top: `${offsets(column)[index]}px`, zIndex: index }, liftStyle(`col${n}`, index) ?? {}]"
          :data-col-card="`${n}-${index}`"
          @pointerdown="down(`col${n}`, index, $event)"
        >
          <PlayingCard :card="shown(card)" />
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sol :deep(.playing-card) { --w: var(--cw) !important; }
.slot { display: block; width: var(--cw); height: calc(var(--cw) * 1.4); border: 2px dashed color-mix(in srgb, var(--foreground) 25%, transparent); }
.sol-card { cursor: grab; }
.sol-card.dragging { cursor: grabbing; filter: drop-shadow(4px 6px 0 rgb(0 0 0 / 0.35)); }
.shake { animation: sol-shake 300ms; }
@keyframes sol-shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
@media (prefers-reduced-motion: reduce) { .shake { animation: none; } }
</style>
