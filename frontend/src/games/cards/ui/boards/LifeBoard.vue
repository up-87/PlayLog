<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import SeatStrip from '../SeatStrip.vue'
import { CAREERS, COLS, DRIVE_MS, HOUSES, ROAD, suable, type LifeState, type SquareKind } from '../../games/life'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { money, PIECE_COLORS, useWalk } from './race'

/** Life's Road: the road winding down the board in rows, two forks, the wheel, and the choices of the stops. */
const props = defineProps<{ match: MatchView }>()
const { t, locale } = useI18n()
const view = computed(() => props.match.view as LifeState & { worth: number[] })
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const cash = (amount: number) => `${money(amount, locale.value)}k`
const C = 10
const ROWS = 8

const ICONS: Record<SquareKind, string> = {
  start: '🚦', payday: '💰', money: '', baby: '👶', twins: '👯', house: '🏡', wedding: '💍', graduate: '🎓', job: '💼',
  spin: '🎡', sue: '⚖️', raise: '📈', tax: '🏛️', change: '🔄', retire: '🏖️', tuition: '📚',
}
const TILE: Partial<Record<SquareKind, string>> = { payday: '#ffe27a', wedding: '#ffb3c7', house: '#c6e8a8', graduate: '#b9d4ff', job: '#b9d4ff', retire: '#ffd08a', start: '#ffffff', change: '#b9d4ff' }
const tileColor = (kind: SquareKind, amount?: number) => TILE[kind] ?? (kind === 'money' ? (amount! > 0 ? '#bdf0c4' : '#ffc9c0') : '#f4efe2')
const BANDS = [{ row: 0, color: '#f7e08a' }, { row: 1, color: '#a9c8f5' }, { row: 4, color: '#f5b8cf' }, { row: 5, color: '#f5c08a' }]
const centerOf = (n: number) => ({ x: (ROAD[n]!.col + 0.5) * C, y: (ROAD[n]!.row + 0.5) * C })
/** The road under the tiles: a line from each square to each it leads on to. */
const links = ROAD.flatMap((square, n) => square.next.map((next) => ({ key: `${n}-${next}`, from: centerOf(n), to: centerOf(next) })))

// ---- The cars, driven square by square ----
const walk = useWalk<number>(
  () => view.value.spinId,
  () => {
    const seat = view.value.last?.seat
    if (seat === undefined || view.value.path.length < 2) return undefined
    return { key: String(seat), path: view.value.path }
  },
  DRIVE_MS,
)
const cars = computed(() => {
  const places = view.value.at.map((at, seat) => (walk.value?.key === String(seat) ? walk.value.at : at))
  return places.map((at, seat) => {
    const sharing = places.filter((other) => other === at).length
    const rank = places.slice(0, seat).filter((other) => other === at).length
    const { x, y } = centerOf(at)
    const angle = (rank / Math.max(sharing, 1)) * Math.PI * 2
    const spread = sharing > 1 ? 2.6 : 0
    return { seat, x: x + Math.cos(angle) * spread, y: y + Math.sin(angle) * spread, people: 1 + Number(view.value.married[seat]) + view.value.kids[seat]! }
  })
})

// ---- The wheel ----
const wheelTurn = ref(0)
watch(() => view.value.spinId, () => {
  // Whole turns forward, then the number at the top.
  const target = 360 - ((view.value.spin - 1) * 36)
  wheelTurn.value = wheelTurn.value - (wheelTurn.value % 360) + 360 * 3 + target
})
const forks = computed(() => (myTurn.value && view.value.step === 'route' ? ROAD[view.value.at[you.value]!]!.next : []))
const routeLabel = (index: number) => t(`games.life.routes.${view.value.at[you.value] === 0 ? (index === 0 ? 'career' : 'college') : (index === 0 ? 'family' : 'venture')}`)
const status = computed(() => {
  if (view.value.phase !== 'play') return ''
  if (!myTurn.value) return t('games.cards.turnOf', { name: props.match.seats[view.value.current]?.name })
  return t(`games.life.steps.${view.value.step}`)
})
const squareTitle = (n: number) => {
  const square = ROAD[n]!
  return square.kind === 'money' ? `${t(`games.life.money.${square.key}`)} ${square.amount! > 0 ? '+' : ''}${cash(square.amount!)}` : t(`games.life.kinds.${square.kind}`)
}
const me = computed(() => (you.value >= 0 ? you.value : undefined))
</script>

<template>
  <div class="flex flex-col gap-2" data-life>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :out="match.seats.map((_, seat) => view.retired.includes(seat))" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-1 font-bold tabular-nums"><span class="size-3 rounded-full border-2 border-black/60" :style="{ background: PIECE_COLORS[seat] }" />{{ cash(view.cash[seat]!) }}</span>
        </template>
      </SeatStrip>
      <p v-if="me !== undefined" class="m-0 text-center text-xs font-bold" data-life-sheet>
        {{ view.career[me]! >= 0 ? `💼 ${t(`games.life.careers.${CAREERS[view.career[me]!]!.key}`)} · ${cash(view.salary[me]!)}` : view.degree[me] ? '🎓' : '' }}
        <template v-if="view.married[me]"> · 💍</template>
        <template v-if="view.kids[me]"> · 👶 {{ view.kids[me] }}</template>
        <template v-if="view.houses[me]!.length"> · 🏡 {{ view.houses[me]!.map((house) => t(`games.life.houses.${HOUSES[house]!.key}`)).join(', ') }}</template>
        <template v-if="view.loans[me]"> · <GameIcon name="bank" /> −{{ cash(view.loans[me]! * 20) }}</template>
      </p>
    </div>
    <div class="board-side">
      <svg :viewBox="`-1 -1 ${COLS * C + 2} ${ROWS * C + 2}`" class="life-board mx-auto w-full max-w-[min(44rem,calc((100svh-17rem)*1.5))] select-none" role="img" :aria-label="t('games.life.board')">
        <rect x="-1" y="-1" :width="COLS * C + 2" :height="ROWS * C + 2" fill="#9fd47c" />
        <!-- The branches of the two forks, each row its own colour. -->
        <rect v-for="band in BANDS" :key="band.row" :x="C * 0.6" :y="band.row * C + 0.4" :width="COLS * C - C * 0.6" :height="C - 0.8" :fill="band.color" opacity="0.75" />
        <g stroke-linecap="round">
          <line v-for="link in links" :key="link.key" :x1="link.from.x" :y1="link.from.y" :x2="link.to.x" :y2="link.to.y" stroke="#5c5c66" stroke-width="6" />
          <line v-for="link in links" :key="`m${link.key}`" :x1="link.from.x" :y1="link.from.y" :x2="link.to.x" :y2="link.to.y" stroke="#f5f0dc" stroke-width="0.4" stroke-dasharray="1.5 1.5" />
        </g>
        <g v-for="(square, n) in ROAD" :key="n" :data-life-square="n">
          <rect :x="(square.col + 0.5) * C - 3.5" :y="(square.row + 0.5) * C - 3.5" width="7" height="7" rx="1.4" :fill="tileColor(square.kind, square.amount)" :stroke="square.stop ? '#c0161d' : '#3b3b40'" :stroke-width="square.stop ? 0.9 : 0.45" :class="{ fork: forks.includes(n) }" @click="forks.includes(n) && act({ type: 'route', to: n })">
            <title>{{ squareTitle(n) }}</title>
          </rect>
          <text v-if="square.kind === 'money'" :x="(square.col + 0.5) * C" :y="(square.row + 0.5) * C + 1.3" text-anchor="middle" font-size="3.4" font-weight="900" :fill="square.amount! > 0 ? '#11692a' : '#a3170c'" pointer-events="none">{{ square.amount! > 0 ? '+' : '' }}{{ square.amount }}</text>
          <text v-else :x="(square.col + 0.5) * C" :y="(square.row + 0.5) * C + 1.8" text-anchor="middle" font-size="4.6" pointer-events="none">{{ ICONS[square.kind] }}</text>
        </g>
        <g v-for="car in cars" :key="`car${car.seat}`" class="car" :style="{ transform: `translate(${car.x}px, ${car.y}px)` }" :data-car="car.seat">
          <rect x="-2.8" y="-1.7" width="5.6" height="3.4" rx="1.2" :fill="PIECE_COLORS[car.seat]" stroke="#111" stroke-width="0.45" />
          <circle v-for="person in Math.min(car.people, 6)" :key="person" :cx="-1.9 + ((person - 1) % 3) * 1.9" :cy="person > 3 ? 0.7 : -0.6" r="0.6" :fill="person === 1 ? '#3a7bd5' : person === 2 ? '#e0559b' : '#fff'" stroke="#111" stroke-width="0.2" />
        </g>
      </svg>
    </div>
    <div class="board-side">
      <div class="flex flex-wrap items-center justify-center gap-3">
        <!-- The wheel: 1 to 10, the number under the pointer at the top. -->
        <button type="button" class="wheel relative size-20 p-0" :disabled="!myTurn || view.step !== 'spin'" :aria-label="t('games.life.spinButton')" data-life-wheel @click="act({ type: 'spin' })">
          <svg viewBox="-12 -13 24 25" class="size-full">
            <g class="dial" :style="{ transform: `rotate(${wheelTurn}deg)` }">
              <path v-for="n in 10" :key="n" :d="`M 0 0 L ${Math.sin(((n - 1.5) * Math.PI) / 5) * 11} ${-Math.cos(((n - 1.5) * Math.PI) / 5) * 11} A 11 11 0 0 1 ${Math.sin(((n - 0.5) * Math.PI) / 5) * 11} ${-Math.cos(((n - 0.5) * Math.PI) / 5) * 11} Z`" :fill="['#e0362c', '#f08a24', '#f5c400', '#1fa34a', '#2f6fe0'][(n - 1) % 5]" stroke="#111" stroke-width="0.3" />
              <text v-for="n in 10" :key="`n${n}`" :x="Math.sin(((n - 1) * Math.PI) / 5) * 7.6" :y="-Math.cos(((n - 1) * Math.PI) / 5) * 7.6 + 1.3" text-anchor="middle" font-size="3.6" font-weight="900" fill="#fff" stroke="#111" stroke-width="0.25">{{ n }}</text>
              <circle r="2.2" fill="#fff" stroke="#111" stroke-width="0.4" />
            </g>
            <path d="M -1.6 -12.6 L 1.6 -12.6 L 0 -9.4 Z" fill="#111" />
          </svg>
        </button>
        <div class="grid max-w-80 gap-1.5 text-center">
          <p class="m-0 text-sm font-black" role="status">{{ status }}</p>
          <div v-if="myTurn" class="flex flex-wrap justify-center gap-1.5">
            <Button v-if="view.step === 'spin'" type="button" class="font-black" data-spin @click="act({ type: 'spin' })">🎡 {{ t('games.life.spinButton') }}</Button>
            <template v-else-if="view.step === 'route'">
              <Button v-for="(to, index) in forks" :key="to" type="button" :variant="index ? 'outline' : 'default'" class="font-black" :data-route="to" @click="act({ type: 'route', to })">{{ routeLabel(index) }}</Button>
            </template>
            <template v-else-if="view.step === 'career'">
              <button v-for="career in view.offer" :key="career" type="button" class="choice grid border-2 border-foreground bg-card px-2 py-1 text-left text-xs" :data-career="career" @click="act({ type: 'career', career })">
                <span class="font-black">{{ CAREERS[career]!.degree ? '🎓 ' : '' }}{{ t(`games.life.careers.${CAREERS[career]!.key}`) }}</span>
                <span class="tabular-nums">{{ t('games.life.salary', { amount: cash(CAREERS[career]!.salary) }) }}</span>
              </button>
              <Button v-if="view.keep" type="button" variant="outline" data-keep @click="act({ type: 'keep' })">{{ t('games.life.keep') }}</Button>
            </template>
            <template v-else-if="view.step === 'house'">
              <button v-for="house in view.offer" :key="house" type="button" class="choice grid border-2 border-foreground bg-card px-2 py-1 text-left text-xs" :data-house="house" @click="act({ type: 'house', house })">
                <span class="font-black">🏡 {{ t(`games.life.houses.${HOUSES[house]!.key}`) }}</span>
                <span class="tabular-nums">{{ cash(HOUSES[house]!.price) }}</span>
              </button>
              <Button type="button" variant="outline" data-skip @click="act({ type: 'skip' })">{{ t('games.life.skip') }}</Button>
            </template>
            <template v-else-if="view.step === 'sue'">
              <Button v-for="seat in suable(view, you)" :key="seat" type="button" variant="outline" :data-sue="seat" @click="act({ type: 'sue', seat })">⚖️ {{ match.seats[seat]?.name }}</Button>
            </template>
          </div>
          <p v-if="myTurn && view.step === 'house'" class="m-0 text-[0.65rem] text-muted-foreground">{{ t('games.life.loanHint') }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.life-board { border: 2px solid #1d140a; box-shadow: 4px 4px 0 var(--hard-shadow); }
.car { transition: transform 150ms ease-in-out; }
.fork { cursor: pointer; animation: fork 0.7s ease-in-out infinite alternate; }
.dial { transition: transform 1.4s cubic-bezier(0.15, 0.7, 0.25, 1); transform-origin: 0 0; }
.wheel:not(:disabled) { cursor: pointer; }
.wheel:not(:disabled) svg { animation: wheel-hint 1s ease-in-out infinite alternate; }
.choice { box-shadow: 3px 3px 0 var(--hard-shadow); }
.choice:hover { background: var(--primary); color: var(--primary-foreground); }
@keyframes fork { to { stroke: #ffd23f; stroke-width: 1.4; } }
@keyframes wheel-hint { to { filter: drop-shadow(0 0 3px var(--primary)); } }
@media (prefers-reduced-motion: reduce) { .car, .dial { transition: none; } .fork, .wheel svg { animation: none; } }
</style>
