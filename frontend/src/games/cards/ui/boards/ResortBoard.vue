<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DieView from '../DieView.vue'
import SeatStrip from '../SeatStrip.vue'
import { doorSquares, LOTS, rateOf, ROAD, stagesCost, type Permit, type ResortState } from '../../games/resort'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { money, PIECE_COLORS } from './race'

/**
 * Resort Row: the ring road with the eight lots outside it, each with its buildings and the doors
 * on the road in its owner's colour; the dice, the permit die and the turn's buttons in the middle.
 */
const props = defineProps<{ match: MatchView }>()
const { t, locale } = useI18n()
const view = computed(() => props.match.view as ResortState & { worth: number[] })
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
const cash = (amount: number) => money(amount, locale.value)
const C = 10
const SIZE = 11 * C

/** The cell of road square [n]: Start at the bottom right, on along the bottom, up the left, along the top, down the right. */
function cellOf(n: number): { x: number; y: number; side: 'bottom' | 'left' | 'top' | 'right' } {
  if (n <= 8) return { x: 9 - n, y: 9, side: 'bottom' }
  if (n <= 16) return { x: 1, y: 9 - (n - 8), side: 'left' }
  if (n <= 24) return { x: 1 + (n - 16), y: 1, side: 'top' }
  return { x: 9, y: 1 + (n - 24), side: 'right' }
}
const ICONS: Record<string, string> = { start: '🏁', hall: '🏛️', bank: '🏦', gate: '🎟️' }
const LOT_COLORS = ['#7fc8a9', '#e8b04b', '#5fb0e0', '#c98d5a', '#e07a5f', '#4d9de0', '#9b7fd0', '#e05f9b']

/** Each lot's block outside the road, beside its three squares. */
const lots = computed(() => LOTS.map((lot, index) => {
  const squares = ROAD.flatMap((square, n) => (square.lot === index ? [n] : []))
  const cells = squares.map(cellOf)
  const side = cells[0]!.side
  const xs = cells.map((cell) => cell.x)
  const ys = cells.map((cell) => cell.y)
  const rect = side === 'bottom' || side === 'top'
    ? { x: Math.min(...xs) * C + 0.6, y: (side === 'bottom' ? 10 : 0) * C + 0.6, width: 3 * C - 1.2, height: C - 1.2 }
    : { x: (side === 'left' ? 0 : 10) * C + 0.6, y: Math.min(...ys) * C + 0.6, width: C - 1.2, height: 3 * C - 1.2 }
  return { index, lot, side, rect, owner: view.value.owner[index]!, built: view.value.built[index]! }
}))
/** The buildings of a lot: the main house big, then the wings, the pool last. */
function buildings(lot: (typeof lots.value)[number]) {
  const horizontal = lot.side === 'bottom' || lot.side === 'top'
  const count = lot.lot.stages.length
  return Array.from({ length: count }, (_, stage) => {
    const along = (stage + 0.5) / count
    const big = stage === 0 ? 1.2 : stage === count - 1 ? 0.85 : 0.95
    const w = 4.8 * big
    // Toward the road, leaving the outer edge to the name.
    const inward = { bottom: [0, -1], top: [0, 1], left: [1, 0], right: [-1, 0] }[lot.side]!
    const cx = (horizontal ? lot.rect.x + lot.rect.width * along : lot.rect.x + lot.rect.width / 2) + inward[0]! * 1.1
    const cy = (horizontal ? lot.rect.y + lot.rect.height / 2 : lot.rect.y + lot.rect.height * along) + inward[1]! * 1.1
    return { stage, cx, cy, w, built: stage < lot.built, pool: stage === count - 1 && count > 2 }
  })
}
/** Where a lot's name runs: along its outer edge, turned on the left and right. */
function labelAt(lot: (typeof lots.value)[number]) {
  const { x, y, width, height } = lot.rect
  if (lot.side === 'bottom') return { x: x + width / 2, y: y + height - 0.9 }
  if (lot.side === 'top') return { x: x + width / 2, y: y + 2.3 }
  const lx = lot.side === 'left' ? x + 1.9 : x + width - 1.9
  return { x: lx, y: y + height / 2, transform: `rotate(${lot.side === 'left' ? -90 : 90} ${lx} ${y + height / 2})` }
}
const road = computed(() => ROAD.map((square, n) => ({ n, square, ...cellOf(n), door: view.value.doors[n]! })))
/** Where a door sits on a road square: on the edge facing its lot. */
function doorRect(cell: { x: number; y: number; side: string }) {
  const x = cell.x * C
  const y = cell.y * C
  if (cell.side === 'bottom') return { x: x + 3, y: y + C - 2.2, width: 4, height: 2.2 }
  if (cell.side === 'top') return { x: x + 3, y, width: 4, height: 2.2 }
  if (cell.side === 'left') return { x, y: y + 3, width: 2.2, height: 4 }
  return { x: x + C - 2.2, y: y + 3, width: 2.2, height: 4 }
}

// ---- The cars, driven square by square ----
const lastAt = ref<number[]>([...view.value.at])
const stepping = ref<Record<number, number>>({})
let timers: number[] = []
watch(() => view.value.at.join(), () => {
  timers.forEach((timer) => window.clearTimeout(timer))
  timers = []
  const before = lastAt.value
  lastAt.value = [...view.value.at]
  view.value.at.forEach((to, seat) => {
    const from = before[seat]
    if (from === undefined || from === to) return
    const steps = (to - from + ROAD.length) % ROAD.length
    for (let n = 1; n < steps; n++) timers.push(window.setTimeout(() => { stepping.value = { ...stepping.value, [seat]: (from + n) % ROAD.length } }, n * 110))
    timers.push(window.setTimeout(() => {
      const { [seat]: _done, ...rest } = stepping.value
      stepping.value = rest
    }, steps * 110))
    stepping.value = { ...stepping.value, [seat]: from }
  })
})
const cars = computed(() => {
  const places = view.value.at.map((at, seat) => (view.value.out[seat] ? -1 : stepping.value[seat] ?? at))
  return places.flatMap((at, seat) => {
    if (at < 0) return []
    const sharing = places.filter((other) => other === at).length
    const rank = places.slice(0, seat).filter((other) => other === at).length
    const cell = cellOf(at)
    const offset = sharing > 1 ? (rank - (sharing - 1) / 2) * 2.6 : 0
    return [{ seat, x: cell.x * C + C / 2 + offset, y: cell.y * C + C / 2 + (sharing > 2 ? (rank % 2 ? 1.6 : -1.6) : 0) }]
  })
})

// ---- The turn ----
const doors = computed(() => (myTurn.value && (view.value.step === 'gate' || (view.value.step === 'build' && view.value.doorShop)) ? new Set(doorSquares(view.value, you.value)) : new Set<number>()))
const buildLot = ref<number>()
const stages = ref(1)
watch(() => [view.value.step, view.value.lots.join()] as const, () => {
  buildLot.value = view.value.lots[0]
  stages.value = 1
}, { immediate: true })
const canAsk = computed(() => myTurn.value && view.value.step === 'build' && !view.value.asked && buildLot.value !== undefined && view.value.lots.includes(buildLot.value))
const maxStages = computed(() => (buildLot.value === undefined ? 0 : LOTS[buildLot.value]!.stages.length - view.value.built[buildLot.value]!))
const cost = computed(() => (buildLot.value === undefined ? 0 : stagesCost(view.value, buildLot.value, stages.value)))
function door(n: number) {
  if (doors.value.has(n)) act({ type: 'door', square: n })
}
const PERMIT_SIGNS: Record<Permit, string> = { yes: '✅', no: '⛔', half: '½', double: '×2' }
const permitShown = ref<number>()
watch(() => view.value.permit?.id, (id) => { permitShown.value = id })
const chosen = ref<number>()
const lotName = (index: number) => t(`games.resort.lots.${index}`)
const status = computed(() => {
  if (view.value.phase !== 'play') return ''
  if (!myTurn.value) return t('games.cards.turnOf', { name: props.match.seats[view.value.current]?.name })
  const square = ROAD[view.value.at[you.value]!]!
  switch (view.value.step) {
    case 'roll': return t('games.ludo.roll')
    case 'buy': return t('games.resort.forSale', { lot: lotName(square.lot!), price: cash(LOTS[square.lot!]!.land) })
    case 'gate': return t('games.resort.gateHint')
    case 'build': return view.value.asked ? t('games.resort.doorHint') : t('games.resort.buildHint')
    default: return t('games.estate.endHint')
  }
})
</script>

<template>
  <div class="flex flex-col gap-2" data-resort>
    <div class="board-side">
      <SeatStrip :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :out="view.out" :autopilot="match.autopilot">
        <template #detail="{ seat }">
          <span class="flex items-center gap-1 font-bold tabular-nums"><span class="size-3 rounded-full border-2 border-black/60" :style="{ background: PIECE_COLORS[seat] }" />{{ cash(view.cash[seat]!) }}</span>
        </template>
      </SeatStrip>
      <p class="m-0 text-center text-xs font-bold text-muted-foreground">{{ view.options.rounds ? t('games.resort.round', { round: Math.min(view.round, Number(view.options.rounds)), total: view.options.rounds }) : '' }}</p>
    </div>
    <div class="board-side">
      <div class="relative mx-auto aspect-square w-full max-w-[min(38rem,calc(100svh-12rem))]" data-resort-board>
        <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" class="resort-board absolute inset-0 size-full select-none" role="img" :aria-label="t('games.resort.board')">
          <rect x="0" y="0" :width="SIZE" :height="SIZE" fill="#a9d98b" />
          <rect :x="2 * C" :y="2 * C" :width="7 * C" :height="7 * C" fill="#8fcf72" stroke="#5f9e47" stroke-width="0.5" />
          <!-- The road. -->
          <g v-for="each in road" :key="each.n" :data-road="each.n" @click="door(each.n)">
            <rect :x="each.x * C" :y="each.y * C" :width="C" :height="C" :fill="each.square.kind === 'lot' ? '#5d5d66' : '#ece3c8'" stroke="#2b2b30" stroke-width="0.4" />
            <line v-if="each.square.kind === 'lot'" v-bind="each.side === 'bottom' || each.side === 'top' ? { x1: each.x * C + 2, y1: each.y * C + C / 2, x2: each.x * C + 8, y2: each.y * C + C / 2 } : { x1: each.x * C + C / 2, y1: each.y * C + 2, x2: each.x * C + C / 2, y2: each.y * C + 8 }" stroke="#f5f0dc" stroke-width="0.6" stroke-dasharray="2 1.5" />
            <text v-else :x="each.x * C + C / 2" :y="each.y * C + C / 2 + 2.4" text-anchor="middle" font-size="6.2">{{ ICONS[each.square.kind] }}</text>
            <rect v-if="each.door >= 0" v-bind="doorRect(each)" :fill="PIECE_COLORS[each.door]" stroke="#111" stroke-width="0.35" class="door" />
            <rect v-if="doors.has(each.n)" :x="each.x * C + 0.8" :y="each.y * C + 0.8" :width="C - 1.6" :height="C - 1.6" fill="none" stroke="#ffd23f" stroke-width="1" class="pick" />
          </g>
          <!-- The lots, outside the road. -->
          <g v-for="lot in lots" :key="`lot${lot.index}`" class="lot" :data-lot="lot.index" @click="chosen = chosen === lot.index ? undefined : lot.index">
            <rect v-bind="lot.rect" :fill="lot.owner >= 0 ? '#f3ead2' : '#cfe8b8'" :stroke="lot.owner >= 0 ? PIECE_COLORS[lot.owner] : '#6a8a5a'" :stroke-width="lot.owner >= 0 ? 1.4 : 0.6" :stroke-dasharray="lot.owner >= 0 ? undefined : '1.5 1'" />
            <title>{{ lotName(lot.index) }}</title>
            <text v-bind="labelAt(lot)" text-anchor="middle" font-size="2.1" font-weight="800" fill="#2b3a22">{{ lotName(lot.index) }}</text>
            <template v-for="building in buildings(lot)" :key="building.stage">
              <template v-if="building.built">
                <rect v-if="building.pool" :x="building.cx - building.w / 2" :y="building.cy - building.w / 3" :width="building.w" :height="(building.w * 2) / 3" rx="1.2" fill="#43b3e6" stroke="#1d5f80" stroke-width="0.35" />
                <g v-else>
                  <rect :x="building.cx - building.w / 2" :y="building.cy - building.w / 2" :width="building.w" :height="building.w" :fill="LOT_COLORS[lot.index]" stroke="#1d140a" stroke-width="0.4" />
                  <rect :x="building.cx - building.w / 2 - 0.4" :y="building.cy - building.w / 2 - 0.9" :width="building.w + 0.8" height="1.4" :fill="lot.owner >= 0 ? PIECE_COLORS[lot.owner] : '#555'" stroke="#1d140a" stroke-width="0.3" />
                  <rect v-for="win in 4" :key="win" :x="building.cx - building.w / 2 + 0.8 + ((win - 1) % 2) * (building.w / 2 - 0.2)" :y="building.cy - building.w / 2 + 1.4 + Math.floor((win - 1) / 2) * (building.w / 2 - 0.8)" :width="building.w / 2 - 1.4" height="1.2" fill="#fff6c8" opacity="0.9" />
                </g>
              </template>
              <rect v-else :x="building.cx - building.w / 2" :y="building.cy - building.w / 2" :width="building.w" :height="building.w" fill="none" stroke="#6a8a5a" stroke-width="0.35" stroke-dasharray="0.8 0.8" opacity="0.7" />
            </template>
          </g>
          <!-- The cars. -->
          <g v-for="car in cars" :key="`car${car.seat}`" class="car" :style="{ transform: `translate(${car.x}px, ${car.y}px)` }" :data-car="car.seat">
            <rect x="-2.4" y="-1.5" width="4.8" height="3" rx="1" :fill="PIECE_COLORS[car.seat]" stroke="#111" stroke-width="0.4" />
            <rect x="-1.2" y="-1.1" width="2.2" height="2.2" rx="0.4" fill="#cfefff" opacity="0.85" />
          </g>
        </svg>
        <!-- The middle. -->
        <div class="absolute flex flex-col items-center justify-center gap-1.5 overflow-y-auto p-1 text-center text-[#1d140a]" style="left: 18.2%; top: 18.2%; width: 63.6%; height: 63.6%">
          <template v-if="chosen !== undefined">
            <div class="w-full max-w-56 border-2 border-[#1d140a] bg-[#fffaf0] text-xs" data-lot-card>
              <div class="p-1 font-black" :style="{ background: LOT_COLORS[chosen] }">{{ lotName(chosen) }}</div>
              <p class="m-0 px-2 pt-1">{{ t('games.resort.land', { amount: cash(LOTS[chosen]!.land) }) }} · {{ t('games.resort.doorPrice', { amount: cash(LOTS[chosen]!.door) }) }}</p>
              <table class="mx-auto my-1">
                <tbody>
                  <tr v-for="(stageCost, stage) in LOTS[chosen]!.stages" :key="stage" :class="{ 'font-black': stage === view.built[chosen]! - 1 }">
                    <td class="text-left">{{ t(`games.resort.stage.${stage === 0 ? 'main' : stage === LOTS[chosen]!.stages.length - 1 && LOTS[chosen]!.stages.length > 2 ? 'pool' : 'wing'}`) }}</td>
                    <td class="px-1 text-right tabular-nums">{{ cash(stageCost) }}</td>
                    <td class="text-right tabular-nums">🌙 {{ cash(LOTS[chosen]!.rates[stage]!) }}</td>
                  </tr>
                </tbody>
              </table>
              <p class="m-0 px-2 pb-1 font-bold">{{ view.owner[chosen]! >= 0 ? t('games.estate.ownedBy', { name: match.seats[view.owner[chosen]!]?.name }) : t('games.resort.free') }}</p>
            </div>
            <Button type="button" size="sm" variant="outline" @click="chosen = undefined">{{ t('games.close') }}</Button>
          </template>
          <template v-else>
            <div class="flex items-center gap-2">
              <DieView v-for="(die, index) in view.dice" :key="index" :value="view.rollId ? die : null" :roll="view.rollId" size="clamp(1.6rem, 6vw, 2.4rem)" />
              <span v-if="view.permit && permitShown === view.permit.id" :key="view.permit.id" class="permit grid size-[clamp(1.6rem,6vw,2.4rem)] place-items-center border-2 border-foreground bg-white text-sm font-black" :class="view.permit.face" data-permit>{{ PERMIT_SIGNS[view.permit.face] }}</span>
            </div>
            <p v-if="view.stay" :key="`stay${view.stay.id}`" class="stay m-0 text-xs font-bold">🌙 × {{ view.stay.nights }} · {{ lotName(view.stay.lot) }} · {{ cash(view.stay.amount) }}</p>
            <p class="m-0 text-sm font-black" role="status">{{ status }}</p>
            <div v-if="myTurn" class="flex flex-wrap justify-center gap-1.5">
              <Button v-if="view.step === 'roll'" type="button" class="font-black" data-roll @click="act({ type: 'roll' })"><GameIcon name="dice" /> {{ t('games.ludo.rollButton') }}</Button>
              <template v-else-if="view.step === 'buy'">
                <Button type="button" class="font-black" data-buy @click="act({ type: 'buy' })">🔑 {{ t('games.estate.buy', { amount: cash(LOTS[ROAD[view.at[you]!]!.lot!]!.land) }) }}</Button>
                <Button type="button" variant="outline" data-decline @click="act({ type: 'decline' })">{{ t('games.estate.decline') }}</Button>
              </template>
              <template v-else>
                <template v-if="canAsk">
                  <div v-if="view.lots.length > 1" class="flex flex-wrap justify-center gap-1">
                    <Button v-for="lot in view.lots" :key="lot" type="button" size="sm" :variant="buildLot === lot ? 'default' : 'outline'" :data-build-lot="lot" @click="buildLot = lot; stages = 1">{{ lotName(lot) }}</Button>
                  </div>
                  <div class="flex items-center gap-1 text-xs font-bold">
                    <Button type="button" size="sm" variant="outline" :disabled="stages <= 1" @click="stages--">−</Button>
                    <span class="min-w-16">{{ t('games.resort.stages', { count: stages }) }}</span>
                    <Button type="button" size="sm" variant="outline" :disabled="stages >= maxStages" @click="stages++">+</Button>
                  </div>
                  <Button type="button" class="font-black" :disabled="view.cash[you]! < cost" data-ask @click="act({ type: 'build', lot: buildLot, stages })">🏗️ {{ t('games.resort.ask', { amount: cash(cost) }) }}</Button>
                </template>
                <Button v-if="view.step !== 'gate'" type="button" :variant="canAsk ? 'outline' : 'default'" class="font-black" data-end-turn @click="act({ type: 'end' })">✓ {{ t('games.estate.endTurn') }}</Button>
              </template>
            </div>
            <p v-if="myTurn && view.lots.length && buildLot !== undefined && view.step === 'build'" class="m-0 text-[0.65rem] opacity-70">{{ lotName(buildLot) }}: 🌙 {{ cash(rateOf(view, buildLot)) }}</p>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.resort-board { border: 2px solid #1d140a; box-shadow: 4px 4px 0 var(--hard-shadow); }
.lot { cursor: pointer; }
.car { transition: transform 110ms linear; }
.pick { animation: pick 0.8s ease-in-out infinite alternate; cursor: pointer; }
.door { animation: door 0.4s cubic-bezier(0.2, 0.8, 0.3, 1.4); transform-box: fill-box; transform-origin: center; }
.permit { box-shadow: 2px 2px 0 var(--hard-shadow); animation: permit 0.5s cubic-bezier(0.2, 0.8, 0.3, 1.3); }
.permit.no { background: #ffd6d6; }
.permit.double { background: #ffe6b8; }
.permit.half { background: #d6f5d6; }
.stay { animation: permit 0.4s ease-out; }
@keyframes pick { to { stroke: #fff; } }
@keyframes door { from { transform: scale(0); } }
@keyframes permit { from { transform: rotate(-200deg) scale(0.3); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .car { transition: none; } .pick, .door, .permit, .stay { animation: none; } }
</style>
