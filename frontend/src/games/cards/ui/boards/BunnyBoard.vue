<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import SeatStrip from '../SeatStrip.vue'
import { BURROWS, hoppers, hopTo, PATH, TOP, type BunnyState } from '../../games/bunny'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { PIECE_COLORS, useWalk } from './race'

/** Bunny Hill: stepping stones winding up the hill to the clover, burrows among them, the meadow below. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as BunnyState & { left: number })
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const W = 120
const H = 112
const CX = 60
const CY = 50

/** Where stone [n] lies: a spiral from the foot of the hill up to the top. */
function stone(n: number): { x: number; y: number } {
  if (n >= TOP) return { x: CX, y: CY - 2 }
  const f = (n - 1) / (PATH - 1)
  const angle = Math.PI / 2 + f * Math.PI * 3.3
  const radius = 50 - f * 34
  return { x: CX + Math.cos(angle) * radius * 1.05, y: CY + Math.sin(angle) * radius * 0.82 }
}
const stones = Array.from({ length: PATH }, (_, index) => ({ n: index + 1, ...stone(index + 1), burrow: (BURROWS as readonly number[]).includes(index + 1) }))
const trail = stones.map((each) => `${each.x.toFixed(1)},${each.y.toFixed(1)}`).concat(`${CX},${CY - 2}`).join(' ')

/** Where bunny [bunny] of [seat] waits in the meadow, along the foot of the hill. */
function meadow(seat: number, bunny: number) {
  const count = props.match.seats.length
  const x = 8 + ((seat + 0.5) / count) * (W - 16) + (bunny - 1.5) * 5
  return { x, y: H - 6 + (bunny % 2) * 1.5 }
}

const walk = useWalk<number>(
  () => `${view.value.seq}:${view.value.last?.to}`,
  () => {
    const last = view.value.last
    if (last?.bunny === undefined || last.from === undefined || last.to === undefined) return undefined
    const start = Math.max(last.from, 0)
    const path = [last.from, ...Array.from({ length: last.to - start }, (_, n) => start + n + 1)]
    return { key: `${last.seat}:${last.bunny}`, path }
  },
  200,
)

const choices = computed(() => (myTurn.value && view.value.choosing ? new Set(hoppers(view.value, you.value)) : new Set<number>()))
const bunnies = computed(() => view.value.bunnies.flatMap((places, seat) => places.map((place, bunny) => {
  const shown = walk.value?.key === `${seat}:${bunny}` ? walk.value.at : place
  if (shown === -2) return []
  const at = shown <= -1 ? meadow(seat, bunny) : stone(shown)
  return [{ seat, bunny, place: shown, ...at, live: seat === you.value && choices.value.has(bunny) }]
})).flat())
/** Where a bunny chosen would land: a ring on the stone. */
const landings = computed(() => (myTurn.value && view.value.choosing && typeof view.value.card === 'number'
  ? [...choices.value].map((bunny) => ({ bunny, to: hopTo(view.value, view.value.bunnies[you.value]![bunny]!, view.value.card as number) }))
  : []))

function hop(bunny: number) {
  if (choices.value.has(bunny)) act({ type: 'hop', bunny })
}
// One bunny to hop only: it goes by itself after a moment.
let auto: number | undefined
watch(() => [view.value.cardId, view.value.choosing, myTurn.value] as const, () => {
  window.clearTimeout(auto)
  const only = [...choices.value]
  if (only.length !== 1) return
  auto = window.setTimeout(() => hop(only[0]!), 900)
}, { immediate: true })
onBeforeUnmount(() => window.clearTimeout(auto))

const left = (seat: number) => view.value.bunnies[seat]!.filter((place) => place !== -2).length
const cardText = computed(() => {
  const card = view.value.card
  if (card === undefined) return ''
  return card === 'mole' ? t('games.bunny.mole') : t('games.bunny.hops', { count: card })
})
const status = computed(() => {
  if (view.value.phase !== 'play') return ''
  if (!myTurn.value) return t('games.cards.turnOf', { name: props.match.seats[view.value.current]?.name })
  return view.value.choosing ? t('games.bunny.pick') : t('games.bunny.draw')
})
</script>

<template>
  <div class="flex flex-col gap-2" data-bunny>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :out="match.seats.map((_, seat) => !left(seat))" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-0.5 font-bold" :aria-label="t('games.bunny.left', { count: left(seat) })">
            <span v-for="bunny in view.bunnies[seat]" :key="bunny" class="size-2.5 rounded-full border border-black/60" :style="{ background: bunny === -2 ? 'transparent' : PIECE_COLORS[seat] }" />
          </span>
        </template>
      </SeatStrip>
      <div class="flex items-center justify-center gap-3">
        <!-- The deck and the card turned up. -->
        <button type="button" class="deck relative h-16 w-12 border-2 border-foreground/80" :disabled="!myTurn || view.choosing" :aria-label="t('games.bunny.drawButton')" data-bunny-deck @click="act({ type: 'draw' })">
          <span class="absolute inset-0 grid place-items-center text-xl">🐾</span>
          <span class="absolute right-0.5 bottom-0 text-[0.6rem] font-black text-white">{{ view.left }}</span>
        </button>
        <Transition name="flip" mode="out-in">
          <div v-if="view.card !== undefined" :key="view.cardId" class="card grid h-16 w-12 place-items-center border-2 border-foreground/80 bg-[#fffaf0] text-center leading-none text-[#1d140a]" :class="{ mole: view.card === 'mole' }" data-bunny-card>
            <svg v-if="view.card === 'mole'" viewBox="-4.5 -4 9 8" class="size-9" aria-hidden="true"><ellipse cx="0" cy="1" rx="3" ry="2.4" fill="#5a3b26" stroke="#2a1a0e" stroke-width="0.35" /><circle cx="0" cy="-0.6" r="1.9" fill="#6b4a32" stroke="#2a1a0e" stroke-width="0.35" /><ellipse cx="0" cy="0.4" rx="0.75" ry="0.55" fill="#f19bb0" /><circle cx="-0.75" cy="-1" r="0.25" fill="#111" /><circle cx="0.75" cy="-1" r="0.25" fill="#111" /><path d="M -2.6 1.6 l -1 0.6 M -2.6 1.9 l -0.6 0.9 M 2.6 1.6 l 1 0.6 M 2.6 1.9 l 0.6 0.9" stroke="#f19bb0" stroke-width="0.4" /></svg>
            <span v-else class="flex flex-col items-center gap-0.5 text-lg font-black"><span>{{ view.card }}</span><span class="text-[0.6rem]">{{ '🐾'.repeat(view.card) }}</span></span>
          </div>
        </Transition>
        <div class="grid gap-1">
          <Button v-if="myTurn && !view.choosing" type="button" class="font-black" data-draw @click="act({ type: 'draw' })">🃏 {{ t('games.bunny.drawButton') }}</Button>
          <p class="m-0 max-w-44 text-sm font-black" role="status">{{ status }}</p>
          <p v-if="cardText" class="m-0 text-xs text-muted-foreground">{{ cardText }}</p>
        </div>
      </div>
    </div>
    <div class="board-side">
      <svg :viewBox="`0 0 ${W} ${H}`" class="hill mx-auto w-full max-w-[min(34rem,calc((100svh-15rem)*1.07))] select-none" role="img" :aria-label="t('games.bunny.board')">
        <defs>
          <radialGradient id="bunny-hill" cx="50%" cy="38%" r="60%">
            <stop offset="0%" stop-color="#9fd86a" />
            <stop offset="70%" stop-color="#5fae3c" />
            <stop offset="100%" stop-color="#3f8a2a" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" :width="W" :height="H" fill="#7cc4e8" />
        <rect x="0" :y="H - 16" :width="W" height="16" fill="#6cbf45" />
        <ellipse :cx="CX" :cy="CY + 6" rx="60" ry="50" fill="url(#bunny-hill)" stroke="#2f6b1f" stroke-width="0.8" />
        <ellipse :cx="CX" :cy="CY + 2" rx="38" ry="31" fill="none" stroke="#ffffff22" stroke-width="6" />
        <polyline :points="trail" fill="none" stroke="#c9a46a" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" />
        <polyline :points="trail" fill="none" stroke="#e2c690" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
        <g v-for="each in stones" :key="each.n">
          <template v-if="view.open.includes(each.n)">
            <ellipse :cx="each.x" :cy="each.y + 0.4" rx="4.2" ry="3.2" fill="#6b4423" />
            <ellipse :cx="each.x" :cy="each.y + 0.6" rx="3.2" ry="2.3" fill="#120a04" class="burrow-open" />
          </template>
          <ellipse v-else :cx="each.x" :cy="each.y" rx="3.4" ry="2.7" :fill="each.burrow ? '#a58a6a' : '#d8d2c4'" :stroke="each.burrow ? '#5b3f22' : '#8b8576'" stroke-width="0.5" :stroke-dasharray="each.burrow ? '1 0.8' : undefined" />
        </g>
        <!-- The mole, at the burrow it opened last. -->
        <g v-if="view.open.length" :key="`mole${view.open.at(-1)}`" :transform="`translate(${stone(view.open.at(-1)!).x + 4.5} ${stone(view.open.at(-1)!).y - 2.5})`"><g class="mole-pop"><ellipse cx="0" cy="1" rx="3" ry="2.4" fill="#5a3b26" stroke="#2a1a0e" stroke-width="0.35" /><circle cx="0" cy="-0.6" r="1.9" fill="#6b4a32" stroke="#2a1a0e" stroke-width="0.35" /><ellipse cx="0" cy="0.4" rx="0.75" ry="0.55" fill="#f19bb0" /><circle cx="-0.75" cy="-1" r="0.25" fill="#111" /><circle cx="0.75" cy="-1" r="0.25" fill="#111" /><path d="M -2.6 1.6 l -1 0.6 M -2.6 1.9 l -0.6 0.9 M 2.6 1.6 l 1 0.6 M 2.6 1.9 l 0.6 0.9" stroke="#f19bb0" stroke-width="0.4" /></g></g>
        <!-- The clover on top. -->
        <g :transform="`translate(${CX} ${CY - 2})`">
          <circle r="7" fill="#3f8a2a" opacity="0.5" />
          <circle v-for="leaf in 4" :key="leaf" :cx="Math.cos((leaf * Math.PI) / 2) * 2.4" :cy="Math.sin((leaf * Math.PI) / 2) * 2.4" r="2.4" fill="#2fbf3a" stroke="#1a6b22" stroke-width="0.4" />
          <circle r="0.9" fill="#f5c400" />
        </g>
        <circle v-for="landing in landings" :key="`l${landing.bunny}`" v-bind="{ cx: stone(landing.to).x, cy: stone(landing.to).y }" r="3.8" fill="none" stroke="#111" stroke-width="0.7" stroke-dasharray="1.4 1" class="target" />
        <!-- The bunnies. -->
        <g
          v-for="each in bunnies"
          :key="`${each.seat}:${each.bunny}`"
          class="bunny"
          :class="{ live: each.live }"
          :style="{ transform: `translate(${each.x}px, ${each.y - 2}px) scale(1.45)`, '--fur': PIECE_COLORS[each.seat] }"
          :data-bunny-piece="`${each.seat}:${each.bunny}`"
          :role="each.live ? 'button' : undefined"
          :aria-label="each.live ? t('games.bunny.hopBunny', { n: each.bunny + 1 }) : undefined"
          @click="each.seat === you && hop(each.bunny)"
        >
          <ellipse cx="0" cy="2.3" rx="2.6" ry="0.9" fill="rgb(0 0 0 / 0.3)" />
          <ellipse cx="-0.9" cy="-3.6" rx="0.6" ry="1.8" fill="var(--fur)" stroke="#222" stroke-width="0.3" transform="rotate(-12 -0.9 -3.6)" />
          <ellipse cx="0.9" cy="-3.6" rx="0.6" ry="1.8" fill="var(--fur)" stroke="#222" stroke-width="0.3" transform="rotate(12 0.9 -3.6)" />
          <ellipse cx="-0.9" cy="-3.5" rx="0.25" ry="1.1" fill="#ffd0dc" transform="rotate(-12 -0.9 -3.5)" />
          <ellipse cx="0.9" cy="-3.5" rx="0.25" ry="1.1" fill="#ffd0dc" transform="rotate(12 0.9 -3.5)" />
          <ellipse cx="0" cy="0.6" rx="2.3" ry="1.9" fill="var(--fur)" stroke="#222" stroke-width="0.35" />
          <ellipse cx="0" cy="1" rx="1.2" ry="1.1" fill="#fff" opacity="0.85" />
          <circle cx="2.1" cy="1.2" r="0.6" fill="#fff" stroke="#222" stroke-width="0.2" />
          <circle cx="0" cy="-1.5" r="1.45" fill="var(--fur)" stroke="#222" stroke-width="0.35" />
          <circle cx="-0.5" cy="-1.7" r="0.24" fill="#111" />
          <circle cx="0.5" cy="-1.7" r="0.24" fill="#111" />
          <circle cx="0" cy="-1.1" r="0.22" fill="#ff7a9a" />
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.hill { box-shadow: 4px 4px 0 var(--hard-shadow); }
.deck { background: repeating-linear-gradient(45deg, #2f6b1f, #2f6b1f 4px, #3f8a2a 4px, #3f8a2a 8px); box-shadow: 3px 3px 0 var(--hard-shadow); }
.deck:not(:disabled) { cursor: pointer; animation: deck-nudge 1.2s ease-in-out infinite alternate; }
.card { box-shadow: 3px 3px 0 var(--hard-shadow); }
.card.mole { background: #6b4423; color: white; }
.bunny { transition: transform 190ms ease-out; }
.bunny.live { cursor: pointer; animation: bunny-bob 0.6s ease-in-out infinite alternate; }
.burrow-open { animation: burrow 400ms ease-out; transform-box: fill-box; transform-origin: center; }
.mole-pop { animation: mole 600ms cubic-bezier(0.2, 0.8, 0.3, 1.4); }
.target { animation: spin 2s linear infinite; transform-box: fill-box; transform-origin: center; }
.flip-enter-active, .flip-leave-active { transition: transform 0.18s; }
.flip-enter-from, .flip-leave-to { transform: rotateY(90deg); }
@keyframes bunny-bob { to { filter: drop-shadow(0 0 1.5px #000); translate: 0 -1px; } }
@keyframes deck-nudge { to { transform: translateY(-3px); } }
@keyframes burrow { from { transform: scale(0.1); } }
@keyframes mole { from { opacity: 0; transform: translateY(4px); } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .bunny, .flip-enter-active, .flip-leave-active { transition: none; } .bunny.live, .deck, .burrow-open, .mole-pop, .target { animation: none; } }
</style>
