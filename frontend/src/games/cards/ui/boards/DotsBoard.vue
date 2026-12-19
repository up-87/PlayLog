<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SeatStrip from '../SeatStrip.vue'
import type { DotsState } from '../../games/dots'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Dots and Boxes: tap between two dots to draw a line; a box closed takes its owner's colour. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as DotsState)
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const COLORS = ['#ffd23f', '#2f9bff', '#ff5a5a', '#1fbf4a']
const GAP = 20
const PAD = 6
const width = computed(() => view.value.cols * GAP + PAD * 2)
const height = computed(() => view.value.rows * GAP + PAD * 2)
const horizontal = computed(() => (view.value.rows + 1) * view.value.cols)
/** Where line [line] runs, in the board's units. */
function ends(line: number) {
  const { cols } = view.value
  if (line < horizontal.value) {
    const r = Math.floor(line / cols)
    const c = line % cols
    return { x1: PAD + c * GAP, y1: PAD + r * GAP, x2: PAD + (c + 1) * GAP, y2: PAD + r * GAP }
  }
  const index = line - horizontal.value
  const r = Math.floor(index / (cols + 1))
  const c = index % (cols + 1)
  return { x1: PAD + c * GAP, y1: PAD + r * GAP, x2: PAD + c * GAP, y2: PAD + (r + 1) * GAP }
}
</script>

<template>
  <div class="flex flex-col gap-2" data-dots>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-1 font-bold"><span class="size-3 border-2 border-black/60" :style="{ background: COLORS[seat] }" />{{ t('games.cards.dots.boxes', { count: view.scores[seat] }) }}</span>
        </template>
      </SeatStrip>
      <p class="m-0 text-center text-sm font-black" role="status">{{ myTurn ? t('games.cards.dots.yourTurn') : view.phase === 'play' ? t('games.cards.turnOf', { name: match.seats[view.current]?.name }) : '' }}</p>
    </div>
    <div class="board-side">
      <svg :viewBox="`0 0 ${width} ${height}`" class="dots-board mx-auto w-full max-w-[min(32rem,calc(100svh-15rem))] border-2 border-foreground/80 bg-card text-foreground select-none" role="grid" :aria-label="t('games.cards.dots.board')">
        <rect v-for="(owner, box) in view.boxes" v-show="owner >= 0" :key="`b${box}`" :x="PAD + (box % view.cols) * GAP + 1.5" :y="PAD + Math.floor(box / view.cols) * GAP + 1.5" :width="GAP - 3" :height="GAP - 3" :fill="COLORS[owner]" class="dots-box" :data-box="box" :data-owner="owner" />
        <g v-for="(owner, line) in view.lines" :key="`l${line}`">
          <line v-bind="ends(line)" :stroke="owner >= 0 ? 'currentColor' : 'transparent'" :stroke-width="line === view.last ? 3 : 2" stroke-linecap="square" :class="{ 'dots-new': line === view.last }" />
          <line v-if="line === view.last" v-bind="ends(line)" :stroke="COLORS[owner]" stroke-width="1.2" stroke-linecap="square" />
          <line
            v-if="owner < 0"
            v-bind="ends(line)"
            stroke="transparent"
            stroke-width="9"
            class="dots-hit"
            :class="{ live: myTurn }"
            role="button"
            :aria-label="t('games.cards.dots.line', { line: line + 1 })"
            :data-line="line"
            @click="myTurn && act({ line })"
          />
        </g>
        <template v-for="r in view.rows + 1" :key="`r${r}`">
          <rect v-for="c in view.cols + 1" :key="`d${r}-${c}`" :x="PAD + (c - 1) * GAP - 1.8" :y="PAD + (r - 1) * GAP - 1.8" width="3.6" height="3.6" fill="currentColor" />
        </template>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.dots-board { box-shadow: 4px 4px 0 var(--hard-shadow); }
.dots-hit.live { cursor: pointer; }
.dots-hit.live:hover { stroke: color-mix(in srgb, var(--primary) 70%, transparent); }
.dots-box { animation: dots-fill 300ms cubic-bezier(0.2, 0.8, 0.3, 1.3); transform-box: fill-box; transform-origin: center; }
.dots-new { animation: dots-draw 250ms ease-out; }
@keyframes dots-fill { from { transform: scale(0.2); } }
@keyframes dots-draw { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .dots-box, .dots-new { animation: none; } }
</style>
