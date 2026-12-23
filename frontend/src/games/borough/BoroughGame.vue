<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import BoroughTile from './BoroughTile.vue'
import { appeal, build, connectedRoads, costAt, coverage, demand, GOALS, H, isZone, month, needs, newTown, POWER_RANGE, TOOLS, totals, W, WATER_RANGE, type Tool, type Town } from './logic'

/*
 * Little Borough: the map on one side, the town's figures and the tools on the other. Months pass
 * by themselves at the speed chosen (or stand still); the town is kept on this device each month.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Town>()
const restored = keeper.restored
const town = shallowRef<Town>(restored && restored.v === 1 ? restored : newTown(props.seed, props.level))
coverage(town.value)
const goal = GOALS[props.level]

type UiTool = Tool | 'look'
const tool = ref<UiTool>('road')
const speed = ref(1)
const overlay = ref<'none' | 'power' | 'water'>('none')
const looked = ref<number>()
const flash = ref<Set<number>>(new Set())
const denied = ref<number>()
let timer: number | undefined
let flashTimer: number | undefined
let deniedTimer: number | undefined
let finishTimer: number | undefined
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  window.clearTimeout(flashTimer)
  window.clearTimeout(deniedTimer)
  window.clearTimeout(finishTimer)
})

const MONTH_MS = [0, 2200, 1100, 550]
function schedule() {
  window.clearTimeout(timer)
  if (paused.value || !speed.value || town.value.over) return
  timer = window.setTimeout(tick, MONTH_MS[speed.value])
}
function tick() {
  const news = month(town.value)
  triggerRef(town)
  keeper.save(town.value)
  if (news.grew.length) {
    flash.value = new Set(news.grew)
    sfx('pop')
    window.clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => (flash.value = new Set()), 700)
  }
  if (town.value.over) return finish()
  schedule()
}
watch([paused, speed], schedule)
schedule()

function finish() {
  const won = town.value.over === 'won'
  sfx(won ? 'win' : 'lose')
  finishTimer = window.setTimeout(() => emit('finished', won ? { outcome: 'WON', score: totals(town.value).people } : { outcome: 'LOST', score: town.value.best }), 1800)
}

// ---- building on the map, by tap or by dragging across tiles ----

let painting = false
let painted = new Set<number>()
function apply(i: number) {
  if (town.value.over) return
  if (tool.value === 'look') {
    looked.value = i
    return
  }
  if (painted.has(i)) return
  painted.add(i)
  if (build(town.value, i, tool.value)) {
    triggerRef(town)
    keeper.save(town.value)
    sfx(tool.value === 'clear' ? 'push' : tool.value === 'road' ? 'click' : 'place')
  } else if (costAt(town.value, i, tool.value) !== undefined) {
    // Too dear.
    denied.value = i
    sfx('wrong')
    window.clearTimeout(deniedTimer)
    deniedTimer = window.setTimeout(() => (denied.value = undefined), 600)
  }
}
const draggable = (each: UiTool) => each === 'road' || each === 'home' || each === 'shop' || each === 'works' || each === 'clear'
function down(event: PointerEvent, i: number) {
  painting = draggable(tool.value)
  painted = new Set()
  apply(i)
  ;(event.currentTarget as Element).releasePointerCapture?.(event.pointerId)
}
function over(i: number) {
  if (painting) apply(i)
}
function up() {
  painting = false
}

// ---- figures ----

const figures = computed(() => {
  void town.value.month
  return totals(town.value)
})
const wanted = computed(() => {
  void town.value.month
  return demand(town.value)
})
const date = computed(() => ({ year: Math.floor(town.value.month / 12) + 1, month: (town.value.month % 12) + 1 }))
const monthsLeft = computed(() => goal.years * 12 - town.value.month)
const lookedInfo = computed(() => {
  if (looked.value === undefined) return undefined
  void town.value.month
  const tile = town.value.tiles[looked.value]!
  if (!isZone(tile.kind)) return { tile }
  return { tile, needs: needs(town.value, looked.value), appeal: Math.round(appeal(town.value, looked.value) * 10) / 10 }
})
const TOOL_ICON: Record<UiTool, string> = { road: '🛣️', home: '🏠', shop: '🏪', works: '🏭', park: '🌳', power: '⚡', pump: '💧', school: '🏫', clear: '🧹', look: '🔍' }
const toolCost = (each: Tool) => ({ road: 10, home: 20, shop: 20, works: 20, park: 60, power: 700, pump: 350, school: 600, clear: 5 })[each]
function setTax(change: number) {
  town.value.tax = Math.max(5, Math.min(15, town.value.tax + change))
  triggerRef(town)
  keeper.save(town.value)
}
const reach = (i: number) => {
  const tile = town.value.tiles[i]!
  return overlay.value === 'power' ? town.value.powered[i] || tile.kind === 'power' : overlay.value === 'water' ? town.value.watered[i] || tile.kind === 'pump' : false
}
/** What each zone lacks, worked out once per change (the road network is searched once). */
const zoneNeeds = computed(() => {
  void town.value.month
  const linked = connectedRoads(town.value)
  return town.value.tiles.map((tile, i) => (isZone(tile.kind) ? needs(town.value, i, linked) : undefined))
})
const indices = Array.from({ length: W * H }, (_, i) => i)
const money = (value: number) => `${value < 0 ? '−' : ''}${Math.abs(Math.round(value)).toLocaleString()}`
</script>

<template>
  <div class="borough mx-auto grid w-full max-w-6xl gap-3 p-2 lg:grid-cols-[minmax(0,1fr)_19rem]" data-borough>
    <div class="relative min-w-0">
      <svg
        :viewBox="`0 0 ${W * 10} ${H * 10}`"
        class="map w-full touch-none select-none"
        role="grid"
        :aria-label="t('games.borough.map')"
        @pointerup="up"
        @pointerleave="up"
      >
        <g v-for="i in indices" :key="i" :data-tile="i" :data-kind="town.tiles[i]!.kind" :data-level="town.tiles[i]!.level" @pointerdown="down($event, i)" @pointerenter="over(i)">
          <BoroughTile :tile="town.tiles[i]!" :x="(i % W) * 10" :y="Math.floor(i / W) * 10" :index="i" :needs="zoneNeeds[i]" :grew="flash.has(i)" />
          <rect v-if="overlay !== 'none' && reach(i)" :x="(i % W) * 10" :y="Math.floor(i / W) * 10" width="10" height="10" :fill="overlay === 'power' ? '#ffd23f' : '#3aa0ff'" opacity="0.35" pointer-events="none" />
          <rect v-if="looked === i && tool === 'look'" :x="(i % W) * 10 + 0.5" :y="Math.floor(i / W) * 10 + 0.5" width="9" height="9" fill="none" stroke="#fff" stroke-width="1" pointer-events="none" />
          <rect v-if="denied === i" :x="(i % W) * 10" :y="Math.floor(i / W) * 10" width="10" height="10" fill="#e5484d" opacity="0.6" pointer-events="none" />
        </g>
      </svg>
      <div v-if="town.over" class="absolute inset-0 grid place-items-center bg-black/40" data-borough-over>
        <p class="m-0 border-2 border-foreground bg-card px-4 py-3 text-center text-lg font-black shadow-[4px_4px_0_var(--hard-shadow)]">
          {{ town.over === 'won' ? t('games.borough.won', { people: figures.people }) : town.debt >= 12 ? t('games.borough.bankrupt') : t('games.borough.timeUp', { people: figures.people }) }}
        </p>
      </div>
    </div>

    <div class="grid content-start gap-2 text-sm">
      <div class="grid grid-cols-2 gap-x-3 gap-y-1 border-2 border-foreground/80 bg-card p-2 font-mono text-xs font-bold shadow-[3px_3px_0_var(--hard-shadow)]">
        <span data-date><GameIcon name="calendar" /> {{ t('games.borough.date', date) }}</span>
        <span :class="town.money < 0 ? 'text-destructive' : ''" data-money><GameIcon name="coin" /> {{ money(town.money) }}</span>
        <span><GameIcon name="people" /> {{ figures.people.toLocaleString() }} / {{ goal.people.toLocaleString() }}</span>
        <span>💼 {{ t('games.borough.jobs', { jobs: figures.jobs }) }}</span>
        <span class="col-span-2 text-muted-foreground">{{ t('games.borough.monthly', { income: money(town.income), upkeep: money(town.upkeep) }) }} · {{ t('games.borough.left', { months: monthsLeft }) }}</span>
        <div class="col-span-2 h-2 border border-foreground/60 bg-background"><div class="h-full bg-primary" :style="{ width: `${Math.min(100, (figures.people / goal.people) * 100)}%` }" /></div>
        <span v-if="town.debt" class="col-span-2 text-destructive" data-debt>{{ t('games.borough.inDebt', { months: 12 - town.debt }) }}</span>
      </div>

      <!-- What the town wants: a bar each, up for more, down for less. -->
      <div class="grid grid-cols-3 gap-1 border-2 border-foreground/80 bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]" data-demand>
        <div v-for="kind in ['home', 'shop', 'works'] as const" :key="kind" class="grid justify-items-center gap-0.5">
          <div class="relative h-10 w-4 border border-foreground/60 bg-background">
            <div class="absolute inset-x-0" :class="wanted[kind] >= 0 ? 'bottom-1/2' : 'top-1/2'" :style="{ height: `${Math.abs(wanted[kind]) * 50}%`, background: kind === 'home' ? '#3bb273' : kind === 'shop' ? '#2f9bff' : '#f6ae2d' }" />
            <div class="absolute inset-x-0 top-1/2 h-px bg-foreground/60" />
          </div>
          <span class="text-[10px] font-bold">{{ TOOL_ICON[kind] }} {{ t(`games.borough.want.${kind}`) }}</span>
        </div>
      </div>

      <div class="grid grid-cols-5 gap-1" role="toolbar" :aria-label="t('games.borough.tools')">
        <button
          v-for="each in [...TOOLS, 'look' as const]"
          :key="each"
          type="button"
          class="grid justify-items-center border-2 px-1 py-1 leading-tight"
          :class="tool === each ? 'border-foreground bg-primary text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card'"
          :data-tool="each"
          v-tooltip="t(`games.borough.toolNames.${each}`)"
          @click="tool = each"
        >
          <span class="text-lg">{{ TOOL_ICON[each] }}</span>
          <span class="font-mono text-[10px] font-bold">{{ each === 'look' ? '' : toolCost(each) }}</span>
        </button>
      </div>
      <p class="m-0 text-xs text-muted-foreground" data-tool-hint>{{ t(`games.borough.toolHints.${tool}`) }}</p>

      <div v-if="lookedInfo && tool === 'look'" class="border-2 border-foreground/60 bg-card p-2 text-xs" data-looked>
        <strong>{{ t(`games.borough.kinds.${lookedInfo.tile.kind}`) }}<template v-if="isZone(lookedInfo.tile.kind)"> · {{ t('games.borough.step', { level: lookedInfo.tile.level }) }}</template></strong>
        <div v-if="lookedInfo.needs" class="mt-1 flex flex-wrap gap-2">
          <span :class="lookedInfo.needs.road ? '' : 'text-destructive'">🛣️ {{ lookedInfo.needs.road ? '✓' : '✗' }}</span>
          <span :class="lookedInfo.needs.power ? '' : 'text-destructive'"><GameIcon name="bolt" /> {{ lookedInfo.needs.power ? '✓' : '✗' }}</span>
          <span :class="lookedInfo.needs.water ? '' : 'text-destructive'">💧 {{ lookedInfo.needs.water ? '✓' : '✗' }}</span>
          <span><GameIcon name="smile" /> {{ lookedInfo.appeal }}</span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1">
        <button v-for="each in [0, 1, 2, 3]" :key="each" type="button" class="min-w-9 border-2 px-2 py-1 font-black" :class="speed === each ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30 bg-card'" :data-speed="each" @click="speed = each"><span v-if="each" class="inline-flex"><GameIcon v-for="n in each" :key="n" name="play" class="-mx-0.5" /></span><GameIcon v-else name="pause" /></button>
        <span class="ml-auto flex items-center gap-1 font-mono text-xs font-bold">
          {{ t('games.borough.tax') }}
          <button type="button" class="border-2 border-foreground/50 bg-card px-1.5" data-tax="down" @click="setTax(-1)">−</button>
          <span data-tax-rate>{{ town.tax }}%</span>
          <button type="button" class="border-2 border-foreground/50 bg-card px-1.5" data-tax="up" @click="setTax(1)">+</button>
        </span>
      </div>
      <div class="flex gap-1 text-xs">
        <button v-for="each in ['none', 'power', 'water'] as const" :key="each" type="button" class="flex-1 border-2 px-1 py-1 font-bold" :class="overlay === each ? 'border-foreground bg-card shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/30 bg-card/50'" :data-overlay="each" @click="overlay = each">
          {{ t(`games.borough.overlay.${each}`, { power: POWER_RANGE, water: WATER_RANGE }) }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.map { border: 2px solid rgb(20 18 12 / 0.8); box-shadow: 4px 4px 0 var(--hard-shadow); image-rendering: pixelated; max-height: calc(100cqh - 1rem); }
</style>
