<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DieView from '../DieView.vue'
import SeatStrip from '../SeatStrip.vue'
import { BOARDS, isSafe, legalMoves, type LudoState } from '../../games/ludo'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { PIECE_COLORS, useWalk } from './race'

/**
 * Ludo: the cross of 40 or the Ludo board of 52, each built from one quarter turned round the
 * middle; the player's own colour always sits at the bottom left. Pieces walk square by square.
 */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as LudoState)
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const geometry = computed(() => BOARDS[view.value.board])
const N = computed(() => (view.value.board === 'cross' ? 11 : 15))
const CELL = 10

type Point = [number, number]
const QUARTER: Record<string, Point[]> = {
  cross: [[0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [4, 0], [5, 0]],
  ludo: [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0]],
}
const HOME: Record<string, Point[]> = {
  cross: [[1, 5], [2, 5], [3, 5], [4, 5]],
  ludo: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6.25, 7]],
}
const YARD: Record<string, Point[]> = {
  cross: [[0, 0], [1, 0], [0, 1], [1, 1]],
  ludo: [[1.5, 1.5], [3.5, 1.5], [1.5, 3.5], [3.5, 3.5]],
}
/** [point] turned a quarter clockwise [times] round the board's middle. */
function turn(point: Point, times: number): Point {
  let [x, y] = point
  for (let n = 0; n < ((times % 4) + 4) % 4; n++) [x, y] = [N.value - 1 - y, x]
  return [x, y]
}
const trackCell = (square: number): Point => {
  const quarter = QUARTER[view.value.board]!
  return turn(quarter[square % quarter.length]!, Math.floor(square / quarter.length))
}
const homeCell = (color: number, index: number) => turn(HOME[view.value.board]![index]!, color)
const yardCell = (color: number, piece: number) => turn(YARD[view.value.board]![piece]!, color)

/** Where a piece of [color] at [place] stands. */
function cellOf(color: number, piece: number, place: number): Point {
  const { squares, track } = geometry.value
  if (place < 0) return yardCell(color, piece)
  if (place < track) return trackCell((place + color * (squares / 4)) % squares)
  return homeCell(color, place - track)
}
const center = (point: Point) => ({ x: (point[0] + 0.5) * CELL, y: (point[1] + 0.5) * CELL })

/** The board turned so the player's colour sits at the bottom left (colour 3's corner). */
// Shared by several people, the board stays turned toward its owner.
const home = computed(() => props.match.home ?? you.value)
const myColor = computed(() => (home.value >= 0 ? view.value.colors[home.value] : undefined))
const rotation = computed(() => (myColor.value === undefined ? 0 : ((3 - myColor.value) * 90) % 360))

const squares = computed(() => Array.from({ length: geometry.value.squares }, (_, square) => {
  const quarter = geometry.value.squares / 4
  const start = square % quarter === 0 ? square / quarter : undefined
  return { square, ...center(trackCell(square)), start, safe: isSafe(view.value, square), star: view.value.options.safe === 'stars' && square % quarter === 8 }
}))
const colorsInPlay = computed(() => [0, 1, 2, 3])

// ---- The pieces, a walk shown square by square ----
const walk = useWalk<number>(
  // The move itself, not seq: the next roll bumps seq too, and would show the move again.
  () => JSON.stringify(view.value.last ?? null),
  () => {
    const last = view.value.last
    if (!last) return undefined
    const path = last.from < 0 ? [last.from, last.to] : Array.from({ length: last.to - last.from + 1 }, (_, n) => last.from + n)
    return { key: `${last.seat}:${last.piece}`, path }
  },
  140,
)
const pieces = computed(() => {
  const list = view.value.pieces.flatMap((places, seat) => places.map((place, piece) => {
    const color = view.value.colors[seat]!
    const shown = walk.value?.key === `${seat}:${piece}` ? walk.value.at : place
    return { seat, piece, color, place, cell: cellOf(color, piece, shown) }
  }))
  // Pieces sharing a square stand side by side.
  const byCell = new Map<string, number>()
  return list.map((each) => {
    const key = each.cell.join(':')
    const rank = byCell.get(key) ?? 0
    byCell.set(key, rank + 1)
    const sharing = list.filter((other) => other.cell.join(':') === key).length
    const { x, y } = center(each.cell)
    const spread = sharing > 1 ? 2.2 : 0
    const angle = (rank / sharing) * Math.PI * 2
    return { ...each, x: x + Math.cos(angle) * spread, y: y + Math.sin(angle) * spread, small: sharing > 1 }
  })
})
const movable = computed(() => (myTurn.value && view.value.moving ? new Set(view.value.movable) : new Set<number>()))
/** Where each movable piece would go, marked on the board. */
const targets = computed(() => {
  if (!myTurn.value || !view.value.moving) return []
  const color = view.value.colors[you.value]!
  return legalMoves(view.value, you.value, view.value.die).map((move) => ({ piece: move.piece, ...center(cellOf(color, move.piece, move.to)) }))
})

function move(piece: number) {
  if (movable.value.has(piece)) act({ type: 'move', piece })
}
// One piece to move only: it goes by itself after a moment.
let auto: number | undefined
watch(() => [view.value.rollId, view.value.moving, myTurn.value] as const, () => {
  window.clearTimeout(auto)
  if (!myTurn.value || !view.value.moving || view.value.movable.length !== 1) return
  const piece = view.value.movable[0]!
  auto = window.setTimeout(() => move(piece), 900)
}, { immediate: true })
onBeforeUnmount(() => window.clearTimeout(auto))

const status = computed(() => {
  if (view.value.phase !== 'play') return ''
  if (!myTurn.value) return t('games.cards.turnOf', { name: props.match.seats[view.value.current]?.name })
  if (view.value.moving) return view.value.movable.length > 1 ? t('games.ludo.pick') : t('games.ludo.going')
  if (view.value.tries) return t('games.ludo.tries', { n: view.value.tries + 1 })
  return t('games.ludo.roll')
})
const homeCount = (seat: number) => view.value.pieces[seat]!.filter((place) => place >= geometry.value.track).length
</script>

<template>
  <div class="flex flex-col gap-2" data-ludo>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-1 font-bold"><span class="size-3 rounded-full border-2 border-black/60" :style="{ background: PIECE_COLORS[view.colors[seat]!] }" />{{ t('games.ludo.home', { count: homeCount(seat) }) }}</span>
        </template>
      </SeatStrip>
      <div class="flex items-center justify-center gap-3">
        <button type="button" class="p-0" :disabled="!myTurn || view.moving" :aria-label="t('games.ludo.rollButton')" data-ludo-die @click="act({ type: 'roll' })">
          <DieView :value="view.die || null" :roll="view.rollId" :color="view.phase === 'play' ? PIECE_COLORS[view.colors[view.current]!] : undefined" size="clamp(2.4rem, 10vw, 3.2rem)" />
        </button>
        <Button v-if="myTurn && !view.moving" type="button" class="font-black" data-roll @click="act({ type: 'roll' })"><GameIcon name="dice" /> {{ t('games.ludo.rollButton') }}</Button>
        <p class="m-0 max-w-48 text-sm font-black" role="status">{{ status }}</p>
      </div>
    </div>
    <div class="board-side">
      <svg :viewBox="`-2 -2 ${N * CELL + 4} ${N * CELL + 4}`" class="ludo-board mx-auto w-full max-w-[min(34rem,calc(100svh-14rem))] select-none" role="img" :aria-label="t('games.ludo.board')">
        <rect x="-2" y="-2" :width="N * CELL + 4" :height="N * CELL + 4" fill="#f3e6c4" stroke="#3b2a14" stroke-width="1.5" />
        <g :transform="`rotate(${rotation} ${(N * CELL) / 2} ${(N * CELL) / 2})`">
          <!-- The Ludo board: yards in the corners, home columns into the coloured middle. -->
          <template v-if="view.board === 'ludo'">
            <template v-for="color in colorsInPlay" :key="`y${color}`">
              <g :transform="`rotate(${color * 90} ${(N * CELL) / 2} ${(N * CELL) / 2})`">
                <rect x="0" y="0" :width="6 * CELL" :height="6 * CELL" :fill="PIECE_COLORS[color]" stroke="#3b2a14" stroke-width="0.6" />
                <rect :x="CELL" :y="CELL" :width="4 * CELL" :height="4 * CELL" fill="#fffaf0" stroke="#3b2a14" stroke-width="0.5" />
                <circle v-for="spot in YARD.ludo" :key="spot.join()" :cx="(spot[0] + 0.5) * CELL" :cy="(spot[1] + 0.5) * CELL" r="3.6" :fill="PIECE_COLORS[color]" opacity="0.35" />
                <rect v-for="index in 5" :key="index" :x="index * CELL" :y="7 * CELL" :width="CELL" :height="CELL" :fill="PIECE_COLORS[color]" stroke="#3b2a14" stroke-width="0.4" />
                <polygon :points="`${6 * CELL},${6 * CELL} ${7.5 * CELL},${7.5 * CELL} ${6 * CELL},${9 * CELL}`" :fill="PIECE_COLORS[color]" stroke="#3b2a14" stroke-width="0.5" />
              </g>
            </template>
            <g v-for="square in squares" :key="`s${square.square}`">
              <rect :x="square.x - CELL / 2" :y="square.y - CELL / 2" :width="CELL" :height="CELL" :fill="square.start !== undefined ? PIECE_COLORS[square.start] : '#fffaf0'" stroke="#3b2a14" stroke-width="0.4" />
              <text v-if="square.star" :x="square.x" :y="square.y + 2.6" text-anchor="middle" font-size="7" fill="#3b2a14" opacity="0.55">★</text>
            </g>
          </template>
          <!-- The cross: round fields joined by a line, yards of four in the corners, home rows of four. -->
          <template v-else>
            <polyline :points="squares.map((square) => `${square.x},${square.y}`).concat(`${squares[0]!.x},${squares[0]!.y}`).join(' ')" fill="none" stroke="#3b2a14" stroke-width="0.8" />
            <circle v-for="square in squares" :key="`s${square.square}`" :cx="square.x" :cy="square.y" r="4.1" :fill="square.start !== undefined ? PIECE_COLORS[square.start] : '#fffaf0'" stroke="#3b2a14" stroke-width="0.7" />
            <template v-for="color in colorsInPlay" :key="`h${color}`">
              <circle v-for="index in 4" :key="`h${color}-${index}`" v-bind="{ cx: center(homeCell(color, index - 1)).x, cy: center(homeCell(color, index - 1)).y }" r="4.1" :fill="PIECE_COLORS[color]" fill-opacity="0.55" stroke="#3b2a14" stroke-width="0.7" />
              <circle v-for="piece in 4" :key="`y${color}-${piece}`" v-bind="{ cx: center(yardCell(color, piece - 1)).x, cy: center(yardCell(color, piece - 1)).y }" r="4.1" :fill="PIECE_COLORS[color]" fill-opacity="0.8" stroke="#3b2a14" stroke-width="0.7" />
            </template>
            <text :x="(N * CELL) / 2" :y="(N * CELL) / 2 + 3" text-anchor="middle" font-size="9" fill="#3b2a14" opacity="0.4">🎲</text>
          </template>
          <!-- Safe start squares: a ring. -->
          <template v-if="view.options.safe !== 'none'">
            <circle v-for="square in squares.filter((each) => each.safe && each.start !== undefined)" :key="`safe${square.square}`" :cx="square.x" :cy="square.y" r="2" fill="none" stroke="#3b2a14" stroke-width="0.5" opacity="0.6" />
          </template>
          <circle v-for="target in targets" :key="`t${target.piece}`" :cx="target.x" :cy="target.y" r="3.2" fill="none" stroke="#111" stroke-width="0.9" stroke-dasharray="1.6 1.2" class="target" />
          <!-- The pieces: upright whichever way the board is turned. -->
          <g
            v-for="piece in pieces"
            :key="`${piece.seat}:${piece.piece}`"
            class="piece"
            :class="{ live: movable.has(piece.piece) && piece.seat === you }"
            :style="{ transform: `translate(${piece.x}px, ${piece.y}px) rotate(${-rotation}deg) scale(${piece.small ? 0.72 : 1})` }"
            :data-piece="`${piece.seat}:${piece.piece}`"
            :role="movable.has(piece.piece) && piece.seat === you ? 'button' : undefined"
            :aria-label="movable.has(piece.piece) && piece.seat === you ? t('games.ludo.movePiece', { n: piece.piece + 1 }) : undefined"
            @click="piece.seat === you && move(piece.piece)"
          >
            <ellipse cx="0" cy="3.3" rx="3.6" ry="1.4" fill="rgb(0 0 0 / 0.3)" />
            <path d="M -3.2 3 Q -3 -0.5 -1.2 -1.2 L 1.2 -1.2 Q 3 -0.5 3.2 3 Z" :fill="PIECE_COLORS[piece.color]" stroke="#1d140a" stroke-width="0.6" />
            <circle cx="0" cy="-2.4" r="2.1" :fill="PIECE_COLORS[piece.color]" stroke="#1d140a" stroke-width="0.6" />
            <circle cx="-0.7" cy="-3.1" r="0.7" fill="white" opacity="0.7" />
          </g>
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.ludo-board { box-shadow: 4px 4px 0 var(--hard-shadow); }
.piece { transition: transform 130ms linear; }
.piece.live { cursor: pointer; animation: ludo-pulse 0.9s ease-in-out infinite alternate; }
.target { animation: ludo-spin 2s linear infinite; transform-box: fill-box; transform-origin: center; }
@keyframes ludo-pulse { to { filter: drop-shadow(0 0 2px #fff) drop-shadow(0 0 3px #000); } }
@keyframes ludo-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .piece { transition: none; } .piece.live, .target { animation: none; } }
</style>
