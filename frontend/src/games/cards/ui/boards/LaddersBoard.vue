<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DieView from '../DieView.vue'
import SeatStrip from '../SeatStrip.vue'
import { SIZE, STEP_MS, type LaddersState } from '../../games/ladders'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { PIECE_COLORS, useWalk } from './race'

/** Snakes and Ladders: the hundred squares winding up from the bottom left, ladders and snakes over them. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as LaddersState)
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const CELL = 10

/** The middle of square [n]; 0 is the start below the board. */
function spot(n: number): { x: number; y: number } {
  if (n <= 0) return { x: 0.5 * CELL, y: 10.5 * CELL }
  const row = Math.floor((n - 1) / 10)
  const col = row % 2 === 0 ? (n - 1) % 10 : 9 - ((n - 1) % 10)
  return { x: (col + 0.5) * CELL, y: (9 - row + 0.5) * CELL }
}
const cells = Array.from({ length: SIZE }, (_, index) => ({ n: index + 1, ...spot(index + 1) }))
const ladders = computed(() => view.value.jumps.filter((jump) => jump.to > jump.from).map((jump) => {
  const a = spot(jump.from)
  const b = spot(jump.to)
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const nx = ((b.y - a.y) / length) * 2.2
  const ny = (-(b.x - a.x) / length) * 2.2
  const rungs = Math.max(2, Math.floor(length / 5))
  return {
    key: `${jump.from}`,
    rails: [{ x1: a.x + nx, y1: a.y + ny, x2: b.x + nx, y2: b.y + ny }, { x1: a.x - nx, y1: a.y - ny, x2: b.x - nx, y2: b.y - ny }],
    rungs: Array.from({ length: rungs }, (_, index) => {
      const f = (index + 0.5) / rungs
      const x = a.x + (b.x - a.x) * f
      const y = a.y + (b.y - a.y) * f
      return { x1: x + nx, y1: y + ny, x2: x - nx, y2: y - ny }
    }),
  }
}))
const SNAKE_COLORS = ['#2e8b3a', '#c0392b', '#8e44ad', '#d68910', '#1f6fb2']
const snakes = computed(() => view.value.jumps.filter((jump) => jump.to < jump.from).map((jump, index) => {
  const head = spot(jump.from)
  const tail = spot(jump.to)
  const length = Math.hypot(tail.x - head.x, tail.y - head.y)
  const nx = -(tail.y - head.y) / length
  const ny = (tail.x - head.x) / length
  const waves = Math.max(2, Math.round(length / 12))
  const points: string[] = []
  for (let step = 0; step <= waves * 8; step++) {
    const f = step / (waves * 8)
    const sway = Math.sin(f * waves * Math.PI * 2) * 2.6 * (1 - f * 0.6)
    points.push(`${(head.x + (tail.x - head.x) * f + nx * sway).toFixed(2)},${(head.y + (tail.y - head.y) * f + ny * sway).toFixed(2)}`)
  }
  return { key: `${jump.from}`, points: points.join(' '), head, color: SNAKE_COLORS[index % SNAKE_COLORS.length]! }
}))

// ---- The pieces, walked square by square, then up or down ----
const walk = useWalk<number>(
  () => view.value.rollId,
  () => {
    const last = view.value.last
    if (!last) return undefined
    const path: number[] = [last.from]
    let at = last.from
    const forward = Math.min(last.from + last.die, SIZE) - last.from
    for (let n = 0; n < forward; n++) path.push(++at)
    while (at > last.walked) path.push(--at)
    if (last.to !== last.walked) path.push(last.to)
    return { key: String(last.seat), path }
  },
  STEP_MS,
)
const pieces = computed(() => {
  const places = view.value.places.map((place, seat) => (walk.value?.key === String(seat) ? walk.value.at : place))
  return places.map((place, seat) => {
    const sharing = places.map((other, index) => ({ other, index })).filter((each) => each.other === place)
    const rank = sharing.findIndex((each) => each.index === seat)
    const { x, y } = spot(place)
    const angle = (rank / sharing.length) * Math.PI * 2
    const spread = sharing.length > 1 ? 2.4 : 0
    return { seat, x: x + (place === 0 ? seat * 6 - 1 : Math.cos(angle) * spread), y: y + (place === 0 ? 0 : Math.sin(angle) * spread), small: sharing.length > 1 && place > 0 }
  })
})
</script>

<template>
  <div class="flex flex-col gap-2" data-ladders>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-1 font-bold"><span class="size-3 rounded-full border-2 border-black/60" :style="{ background: PIECE_COLORS[seat] }" />{{ view.places[seat] || '–' }}</span>
        </template>
      </SeatStrip>
      <div class="flex items-center justify-center gap-3">
        <button type="button" class="p-0" :disabled="!myTurn" :aria-label="t('games.ludo.rollButton')" data-ladders-die @click="act({ type: 'roll' })">
          <DieView :value="view.die || null" :roll="view.rollId" :color="view.phase === 'play' ? PIECE_COLORS[view.current] : undefined" size="clamp(2.4rem, 10vw, 3.2rem)" />
        </button>
        <Button v-if="myTurn" type="button" class="font-black" data-roll @click="act({ type: 'roll' })"><GameIcon name="dice" /> {{ t('games.ludo.rollButton') }}</Button>
        <p v-else class="m-0 text-sm font-black" role="status">{{ view.phase === 'play' ? t('games.cards.turnOf', { name: match.seats[view.current]?.name }) : '' }}</p>
      </div>
    </div>
    <div class="board-side">
      <svg :viewBox="`-1 -1 ${10 * CELL + 2} ${11 * CELL + 2}`" class="ladders-board mx-auto w-full max-w-[min(31rem,calc((100svh-14rem)*0.91))] select-none" role="img" :aria-label="t('games.ladders.board')">
        <rect v-for="cell in cells" :key="cell.n" :x="cell.x - CELL / 2" :y="cell.y - CELL / 2" :width="CELL" :height="CELL" :fill="(Math.floor((cell.n - 1) / 10) + cell.n) % 2 ? '#fff3c4' : '#ffd98a'" stroke="#7a5a2a" stroke-width="0.25" />
        <text v-for="cell in cells" :key="`n${cell.n}`" :x="cell.x - CELL / 2 + 0.8" :y="cell.y - CELL / 2 + 2.8" font-size="2.6" font-weight="700" fill="#7a5a2a">{{ cell.n }}</text>
        <text :x="spot(SIZE).x" :y="spot(SIZE).y + 2.5" text-anchor="middle" font-size="6">🏆</text>
        <rect x="0" :y="10 * CELL" :width="10 * CELL" :height="CELL" fill="#cfe8b0" stroke="#7a5a2a" stroke-width="0.25" />
        <g v-for="ladder in ladders" :key="`l${ladder.key}`" stroke-linecap="round">
          <line v-for="(rail, index) in ladder.rails" :key="index" v-bind="rail" stroke="#6b3e17" stroke-width="1.1" />
          <line v-for="(rung, index) in ladder.rungs" :key="`r${index}`" v-bind="rung" stroke="#a0662d" stroke-width="0.8" />
        </g>
        <g v-for="snake in snakes" :key="`s${snake.key}`">
          <polyline :points="snake.points" fill="none" stroke="#1d140a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
          <polyline :points="snake.points" fill="none" :stroke="snake.color" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
          <polyline :points="snake.points" fill="none" stroke="#fff6" stroke-width="0.5" stroke-dasharray="1 2" />
          <ellipse :cx="snake.head.x" :cy="snake.head.y" rx="2.6" ry="2.1" :fill="snake.color" stroke="#1d140a" stroke-width="0.5" />
          <circle :cx="snake.head.x - 0.9" :cy="snake.head.y - 0.6" r="0.5" fill="white" />
          <circle :cx="snake.head.x + 0.9" :cy="snake.head.y - 0.6" r="0.5" fill="white" />
        </g>
        <g
          v-for="piece in pieces"
          :key="piece.seat"
          class="piece"
          :style="{ transform: `translate(${piece.x}px, ${piece.y}px) scale(${piece.small ? 0.75 : 1})` }"
          :data-piece="piece.seat"
        >
          <ellipse cx="0" cy="3.3" rx="3.4" ry="1.3" fill="rgb(0 0 0 / 0.3)" />
          <path d="M -3 3 Q -2.8 -0.5 -1.1 -1.1 L 1.1 -1.1 Q 2.8 -0.5 3 3 Z" :fill="PIECE_COLORS[piece.seat]" stroke="#1d140a" stroke-width="0.6" />
          <circle cx="0" cy="-2.2" r="2" :fill="PIECE_COLORS[piece.seat]" stroke="#1d140a" stroke-width="0.6" />
          <circle cx="-0.6" cy="-2.9" r="0.6" fill="white" opacity="0.7" />
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.ladders-board { box-shadow: 4px 4px 0 var(--hard-shadow); }
.piece { transition: transform 160ms ease-in-out; }
@media (prefers-reduced-motion: reduce) { .piece { transition: none; } }
</style>
