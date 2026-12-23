<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { ARM_HOLES, computerMove, HOLES, isHome, movesFrom, opposite, play, SEATS, start, type Move, type Position } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `halma|${props.level}`)

const COLORS = ['#ffd23f', '#2f9bff', '#e5484d', '#3bb273', '#a06cd5', '#ff8c2b']
const COLOR_NAMES = ['yellow', 'blue', 'red', 'green', 'purple', 'orange']
/** How many play and who of them is a person, as set last time on this device. */
type Setup = { players: number; people: boolean[] }
const SETUP_KEY = 'playlog.halma.setup'
function keptSetup(): Setup {
  try {
    const kept = JSON.parse(localStorage.getItem(SETUP_KEY) ?? 'null') as Setup | null
    if (kept && SEATS[kept.players] && kept.people.length === kept.players) return kept
  } catch {
    // The usual then.
  }
  return { players: 2, people: [true, false] }
}
const setup = ref<Setup>(keptSetup())
function setPlayers(players: number) {
  setup.value = { players, people: Array.from({ length: players }, (_, seat) => setup.value.people[seat] ?? seat === 0) }
}
function togglePerson(seat: number) {
  const people = [...setup.value.people]
  people[seat] = !people[seat]
  setup.value = { ...setup.value, people }
}

const position = ref<Position>()
const people = ref<boolean[]>([])
const chosen = ref<number>()
/** A piece on its way, hop by hop: where it stands now. */
const moving = ref<{ seat: number; at: number }>()
const lastMove = ref<Move>()
const winner = ref<number>()
const turns = ref(0)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

function begin() {
  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(setup.value))
  } catch {
    // Not kept.
  }
  people.value = [...setup.value.people]
  position.value = start(setup.value.players)
  next()
}

const onlyOnePerson = computed(() => people.value.filter(Boolean).length === 1)
const seatName = (seat: number) => {
  if (onlyOnePerson.value && people.value[seat]) return t('games.cards.you')
  return t(`games.halma.colors.${COLOR_NAMES[seat]}`) + (people.value[seat] ? '' : ' 🤖')
}
const banner = computed(() => {
  if (!position.value) return ''
  if (winner.value !== undefined) {
    if (onlyOnePerson.value) return people.value[winner.value] ? t('games.duel.youWon') : t('games.halma.botWon', { player: seatName(winner.value) })
    return t('games.duel.wins', { player: seatName(winner.value) })
  }
  const seat = position.value.turn
  if (!people.value[seat]) return t('games.halma.thinking', { player: seatName(seat) })
  if (onlyOnePerson.value) return t('games.duel.yourMove')
  return t('games.duel.playerMove', { player: seatName(seat) })
})

function next() {
  const current = position.value!
  if (people.value[current.turn]) return
  timer = window.setTimeout(() => move(computerMove(current, props.level, random)), 450)
}

/** Moves a piece hop by hop, then hands the turn on. */
function move(chosenMove: Move) {
  const before = position.value!
  const seat = before.turn
  chosen.value = undefined
  const fast = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let hop = 0
  moving.value = { seat, at: chosenMove.from }
  movingFrom.value = chosenMove.from
  const step = () => {
    if (hop < chosenMove.path.length) {
      moving.value = { seat, at: chosenMove.path[hop++]! }
      sfx(chosenMove.path.length > 1 || hop > 1 ? 'bounce' : 'place')
      timer = window.setTimeout(step, fast ? 0 : 170)
      return
    }
    moving.value = undefined
    const after = play(before, chosenMove)
    position.value = after
    lastMove.value = chosenMove
    turns.value++
    if (isHome(after, seat)) return finish(seat)
    if (turns.value > 600) return finish(closest(after))
    next()
  }
  step()
}

/** Past the turn limit, who has least left to go wins. */
function closest(after: Position) {
  let best = 0
  let fewest = Infinity
  after.arms.forEach((arm, seat) => {
    const outside = after.board.filter((value, hole) => value === seat + 1 && !ARM_HOLES[opposite(arm)]!.includes(hole)).length
    if (outside < fewest) {
      fewest = outside
      best = seat
    }
  })
  return best
}

function finish(seat: number) {
  winner.value = seat
  const text = banner.value
  const youWon = onlyOnePerson.value && people.value[seat]
  sfx(onlyOnePerson.value && !youWon ? 'lose' : 'win')
  timer = window.setTimeout(() => emit('finished', onlyOnePerson.value ? { outcome: youWon ? 'WON' : 'LOST' } : { outcome: 'DONE', text }), 1600)
}

const myTurn = computed(() => position.value && winner.value === undefined && !moving.value && people.value[position.value.turn])
const targets = computed(() => (myTurn.value && chosen.value !== undefined ? movesFrom(position.value!.board, chosen.value) : []))
function tap(hole: number) {
  if (!myTurn.value) return
  const board = position.value!.board
  if (board[hole] === position.value!.turn + 1) {
    chosen.value = chosen.value === hole ? undefined : hole
    sfx('click')
    return
  }
  const target = targets.value.find(each => each.to === hole)
  if (target) move(target)
}

// Drawing: pointy-topped hex grid, each hole a circle.
const X = (q: number, r: number) => Math.sqrt(3) * (q + r / 2)
const Y = (r: number) => 1.5 * r
const xs = HOLES.map(h => X(h.q, h.r))
const ys = HOLES.map(h => Y(h.r))
const PAD = 1.4
const box = { x: Math.min(...xs) - PAD, y: Math.min(...ys) - PAD, w: Math.max(...xs) - Math.min(...xs) + PAD * 2, h: Math.max(...ys) - Math.min(...ys) + PAD * 2 }
const armColor = (hole: number) => {
  if (!position.value) return undefined
  const seat = position.value.arms.findIndex(arm => ARM_HOLES[arm]!.includes(hole) || ARM_HOLES[opposite(arm)]!.includes(hole))
  return seat < 0 ? undefined : COLORS[seat]
}
/** The hole a piece on its way left, shown empty meanwhile. */
const movingFrom = ref<number>()
const pieceAt = (hole: number) => (moving.value && hole === movingFrom.value ? 0 : position.value!.board[hole]!)
const trail = computed(() => (lastMove.value ? [lastMove.value.from, ...lastMove.value.path] : []))
const trailPath = computed(() => trail.value.map((hole, i) => `${i ? 'L' : 'M'}${xs[hole]!.toFixed(2)} ${ys[hole]!.toFixed(2)}`).join(''))
</script>

<template>
  <div v-if="!position" class="mx-auto grid w-full max-w-sm gap-3 py-4" data-halma-setup>
    <strong class="text-base">{{ t('games.halma.howMany') }}</strong>
    <div class="grid grid-cols-4 gap-2">
      <button v-for="count in [2, 3, 4, 6]" :key="count" type="button" class="border-2 px-2 py-2 font-black" :class="setup.players === count ? 'border-foreground bg-primary text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]' : 'border-foreground/40 bg-card'" :data-players="count" @click="setPlayers(count)">{{ count }}</button>
    </div>
    <p class="m-0 text-xs text-muted-foreground">{{ t('games.halma.seatsHint') }}</p>
    <div class="grid gap-1.5">
      <button v-for="(person, seat) in setup.people" :key="seat" type="button" class="flex items-center gap-2 border-2 border-foreground/60 bg-card px-3 py-2 text-left font-bold" :data-seat="seat" @click="togglePerson(seat)">
        <span class="size-4 shrink-0 rounded-full border-2 border-black/70" :style="{ background: COLORS[seat] }" />
        <span class="flex-1">{{ t(`games.halma.colors.${COLOR_NAMES[seat]}`) }}</span>
        <span><GameIcon :name="person ? 'person' : 'bot'" /> {{ person ? t('games.halma.person') : t('games.halma.computer') }}</span>
      </button>
    </div>
    <button type="button" class="border-2 border-foreground bg-primary px-4 py-2 font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)]" data-start @click="begin">▶ {{ t('games.halma.start') }}</button>
  </div>
  <div v-else class="mx-auto grid w-full gap-2 p-2" :style="{ maxWidth: `min(44rem, calc((100cqh - 6rem) * ${(box.w / box.h).toFixed(3)}))` }" data-halma>
    <p
      class="m-0 flex items-center gap-2 border-2 border-foreground/80 px-3 py-2 font-black text-[#14120c] transition-colors"
      :style="{ background: winner === undefined ? COLORS[position.turn] : COLORS[winner] }"
      role="status"
      aria-live="polite"
    >
      <span class="size-3 shrink-0 border-2 border-black/70 bg-white/60" />{{ banner }}
    </p>
    <svg :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`" class="halma-board w-full select-none" role="grid" :aria-label="t('games.halma.board')">
      <path v-if="trail.length > 1" :d="trailPath" fill="none" stroke="#14120c" stroke-width="0.18" stroke-dasharray="0.4 0.3" opacity="0.55" />
      <g v-for="(_, index) in HOLES" :key="index" :data-hole="index" :data-piece="pieceAt(index) || undefined" :data-target="targets.some(each => each.to === index) || undefined" role="button" :aria-label="t('games.halma.hole')" @click="tap(index)">
        <circle :cx="xs[index]" :cy="ys[index]" r="0.78" fill="transparent" />
        <circle :cx="xs[index]" :cy="ys[index]" r="0.34" :fill="armColor(index) ? `color-mix(in srgb, ${armColor(index)} 45%, #c9b48a)` : '#b29c72'" stroke="#5a4526" stroke-width="0.08" />
        <template v-if="pieceAt(index)">
          <circle :cx="xs[index]! + 0.08" :cy="ys[index]! + 0.12" r="0.62" fill="rgba(0,0,0,0.4)" />
          <circle :cx="xs[index]" :cy="ys[index]" r="0.62" :fill="COLORS[pieceAt(index) - 1]" stroke="#14120c" stroke-width="0.13" :class="{ chosen: chosen === index }" />
          <circle :cx="xs[index]! - 0.18" :cy="ys[index]! - 0.18" r="0.16" fill="rgba(255,255,255,0.55)" />
        </template>
        <circle v-if="targets.some(each => each.to === index)" :cx="xs[index]" :cy="ys[index]" r="0.42" :fill="COLORS[position.turn]" stroke="#14120c" stroke-width="0.1" class="target" />
      </g>
      <g v-if="moving" pointer-events="none">
        <circle :cx="xs[moving.at]! + 0.1" :cy="ys[moving.at]! + 0.25" r="0.66" fill="rgba(0,0,0,0.35)" />
        <circle :cx="xs[moving.at]" :cy="ys[moving.at]! - 0.12" r="0.66" :fill="COLORS[moving.seat]" stroke="#14120c" stroke-width="0.13" class="hopping" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.halma-board { background: #e3cf9f; border: 2px solid rgb(20 18 12 / 0.8); box-shadow: 4px 4px 0 var(--hard-shadow); }
.chosen { stroke: #ffffff; stroke-width: 0.2; }
.target { opacity: 0.55; animation: halma-pulse 800ms ease-in-out infinite alternate; }
.hopping { transition: cx 160ms ease-out, cy 160ms ease-out; }
@keyframes halma-pulse { to { opacity: 0.25; } }
@media (prefers-reduced-motion: reduce) { .target { animation: none; } .hopping { transition: none; } }
</style>
