<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore } from '../controls'
import { easeBox, fitView, useFlatScreen, useFrames, type Box, type View } from '../flat/screen'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { sfx } from '../retro/sound'
import { paint, type Look } from './draw'
import { buildingAt, cellOf, choose, eraseRoad, inside, layRoad, newGame, placeRoad, placeRoundabout, revealed, REWARD_ROADS, RULES, step, STEP, xyOf, type Reward } from './logic'

/**
 * Commute: lay roads with a finger from houses to the workplaces of their colour; the cars drive by
 * themselves. Each week brings more road and a gift to choose; a workplace kept waiting ends it.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const best = bestScore(`playlog.commute.best.${props.level}`)

const game = shallowRef(newGame(props.seed, props.level))
const version = ref(0)
const speed = ref<0 | 1 | 2>(1)
const tool = ref<'road' | 'erase' | 'roundabout'>('road')
const bestShown = ref(best.get())
const look: Look = { hover: null, tool: 'road', pings: [], time: 0 }
let camera: Box = { ...game.value.reveal }
let view: View = fitView(camera, 300, 300)
let owed = 0
let ended = false
let lastTrip = 0

const holder = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const screen = useFlatScreen(holder, canvas, () => 96, (context, width, height) => {
  view = fitView({ x: camera.x - 0.6, y: camera.y - 0.6, w: camera.w + 1.2, h: camera.h + 1.2 }, width, height, 4)
  look.tool = tool.value
  paint(context, width, height, game.value, view, look)
})

useFrames(seconds => {
  const g = game.value
  look.time += seconds
  if (!paused.value && g.phase === 'play' && speed.value > 0) {
    owed += seconds * speed.value
    while (owed >= STEP && g.phase === 'play') {
      step(g)
      owed -= STEP
    }
    if (g.phase !== 'play') owed = 0
  }
  for (const event of g.events) {
    if (event.kind === 'trip') {
      look.pings.push({ x: event.x, y: event.y, age: 0, color: '#ffffff' })
      if (look.time - lastTrip > 0.15) {
        sfx('coin')
        lastTrip = look.time
      }
    } else if (event.kind === 'house' || event.kind === 'work') {
      look.pings.push({ x: event.x, y: event.y, age: 0, color: '#2a2622' })
      sfx('pop')
    } else if (event.kind === 'week') sfx('item')
    else if (event.kind === 'over') sfx('alarm')
  }
  if (g.events.length) version.value++
  g.events.length = 0
  for (const ping of look.pings) ping.age += seconds
  look.pings = look.pings.filter(ping => ping.age < 0.8)
  camera = easeBox(camera, g.reveal, Math.min(1, seconds * 2))
  screen.draw()
  if (g.phase === 'over' && !ended) finish()
})

let barTimer = 0
onMounted(() => (barTimer = window.setInterval(() => version.value++, 400)))
onBeforeUnmount(() => window.clearInterval(barTimer))

function finish() {
  ended = true
  const score = game.value.score
  if (best.offer(score)) bestShown.value = score
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score, text: t('games.commute.result', { score, week: game.value.week }) }), 2200)
}

const bar = computed(() => {
  void version.value
  const g = game.value
  return { score: g.score, week: g.week, stock: { ...g.stock }, phase: g.phase, offer: [...g.offer] }
})

// ── Laying roads ────────────────────────────────────────────────────────────

let pointerId: number | null = null
let erasing = false
let last: number | null = null
let rejected = false

function cellAt(event: PointerEvent) {
  const at = screen.local(event.clientX, event.clientY)
  const w = view.toWorld(at.x, at.y)
  const x = Math.floor(w.x)
  const y = Math.floor(w.y)
  return inside(x, y) ? { x, y, cell: cellOf(x, y) } : null
}

function onDown(event: PointerEvent) {
  const g = game.value
  if (g.phase === 'over' || pointerId !== null) return
  const at = cellAt(event)
  if (!at) return
  if (tool.value === 'roundabout') {
    if (placeRoundabout(g, at.cell)) sfx('place')
    else sfx('hit')
    tool.value = 'road'
    version.value++
    return
  }
  pointerId = event.pointerId
  ;(event.target as Element).setPointerCapture?.(event.pointerId)
  erasing = tool.value === 'erase' || event.button === 2
  rejected = false
  last = null
  if (erasing) {
    if (eraseRoad(g, at.cell)) sfx('click')
    look.hover = { x: at.x, y: at.y }
  } else {
    const building = buildingAt(g, at.cell)
    if (building ? building.door === at.cell : g.roads.has(at.cell)) last = at.cell
    else if (!building && revealed(g, at.x, at.y)) {
      if (placeRoad(g, at.cell)) {
        last = at.cell
        sfx('click')
      } else reject()
    }
  }
  version.value++
}

function reject() {
  if (rejected) return
  rejected = true
  sfx('hit')
}

function onMove(event: PointerEvent) {
  const at = cellAt(event)
  if (tool.value !== 'road') look.hover = at ? { x: at.x, y: at.y } : null
  if (event.pointerId !== pointerId || !at) return
  const g = game.value
  if (erasing) {
    if (eraseRoad(g, at.cell)) sfx('click')
    return
  }
  if (last === null) {
    // Begun off the roads: the road starts at the first cell where it may.
    const building = buildingAt(g, at.cell)
    if (building ? building.door === at.cell : g.roads.has(at.cell)) last = at.cell
    else if (!building && placeRoad(g, at.cell)) last = at.cell
    return
  }
  // Cell by cell towards the finger, so a quick stroke leaves no gaps.
  let guard = 0
  while (last !== at.cell && guard++ < 40) {
    const from = xyOf(last)
    const next = cellOf(from.x + Math.sign(at.x - from.x), from.y + Math.sign(at.y - from.y))
    const before = g.stock.roads + g.stock.bridges
    if (!layRoad(g, last, next)) {
      reject()
      // Stopped by a building or the stock; going on from a door or road met there.
      const building = buildingAt(g, next)
      if ((building && building.door === next) || g.roads.has(next)) last = next
      else break
    } else {
      if (g.stock.roads + g.stock.bridges < before) sfx('click')
      last = next
    }
  }
  version.value++
}

function onUp(event: PointerEvent) {
  if (event.pointerId !== pointerId) return
  pointerId = null
  last = null
  erasing = false
  version.value++
}

function pick(reward: Reward) {
  choose(game.value, reward)
  sfx('place')
  version.value++
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  if (event.key === ' ') {
    speed.value = speed.value === 0 ? 1 : 0
    event.preventDefault()
  } else if (event.key === '1') speed.value = 1
  else if (event.key === '2') speed.value = 2
  else if (event.key === 'e' || event.key === 'E') tool.value = tool.value === 'erase' ? 'road' : 'erase'
  else if (event.key === 'Escape' && tool.value !== 'road') {
    event.preventDefault()
    tool.value = 'road'
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const REWARD_ICON: Record<Reward, string> = { roads: '🛣️', bridge: '🌉', roundabout: '⭕' }
</script>

<template>
  <div ref="holder" class="relative mx-auto grid w-full max-w-[1100px] gap-1 select-none" data-commute>
    <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
      <div class="flex items-center gap-3 font-mono">
        <span class="font-bold" data-commute-score>🚗 {{ bar.score }}</span>
        <span class="text-muted-foreground" data-commute-week>{{ t('games.commute.week', { week: bar.week }) }}</span>
        <span class="text-xs text-muted-foreground">{{ t('games.commute.best', { score: bestShown }) }}</span>
      </div>
      <div class="flex gap-1">
        <button
          v-for="value in [0, 1, 2] as const"
          :key="value"
          type="button"
          class="h-8 w-9 border-2 border-foreground text-sm"
          :class="speed === value ? 'bg-primary text-primary-foreground' : 'bg-background'"
          :aria-label="t(`games.commute.speed.${value}`)"
          v-tooltip="t(`games.commute.speed.${value}`)"
          :data-commute-speed="value"
          @click="speed = value"
        >
          {{ ['⏸', '▶', '⏩'][value] }}
        </button>
      </div>
    </div>
    <canvas
      ref="canvas"
      class="block touch-none border-2 border-foreground shadow-[4px_4px_0_var(--hard-shadow)]"
      :aria-label="t('games.commute.name')"
      data-commute-map
      @pointerdown.prevent="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="look.hover = null"
      @contextmenu.prevent
    />
    <div class="flex flex-wrap items-center gap-1.5 text-sm">
      <button
        v-for="kind in ['road', 'erase'] as const"
        :key="kind"
        type="button"
        class="h-8 border-2 border-foreground px-2 text-sm"
        :class="tool === kind ? 'bg-primary text-primary-foreground' : 'bg-background'"
        :data-commute-tool="kind"
        @click="tool = kind"
      >
        {{ kind === 'road' ? '✏️' : '🧽' }} {{ t(`games.commute.tool.${kind}`) }}
      </button>
      <div class="ml-auto flex items-center gap-1.5 font-mono">
        <span class="h-8 border-2 border-foreground/40 px-2 py-1" v-tooltip="t('games.commute.stock.roads')" :aria-label="t('games.commute.stock.roads')" data-commute-roads>🛣️ {{ bar.stock.roads }}</span>
        <span class="h-8 border-2 border-foreground/40 px-2 py-1" v-tooltip="t('games.commute.stock.bridges')" :aria-label="t('games.commute.stock.bridges')">🌉 {{ bar.stock.bridges }}</span>
        <button
          type="button"
          class="h-8 border-2 border-foreground px-2 disabled:opacity-35"
          :class="tool === 'roundabout' ? 'bg-primary text-primary-foreground' : 'bg-background'"
          :disabled="bar.stock.roundabouts <= 0"
          v-tooltip="t('games.commute.stock.roundabouts')"
          :aria-label="t('games.commute.stock.roundabouts')"
          data-commute-tool="roundabout"
          @click="tool = tool === 'roundabout' ? 'road' : 'roundabout'"
        >
          ⭕ {{ bar.stock.roundabouts }}
        </button>
      </div>
    </div>
    <p v-if="tool === 'roundabout'" class="text-center text-xs text-muted-foreground">{{ t('games.commute.placeRoundabout') }}</p>
    <div v-if="bar.phase === 'reward'" class="absolute inset-0 z-10 grid place-items-center bg-black/30" data-commute-reward>
      <div class="grid gap-3 border-2 border-foreground bg-background p-4 shadow-[4px_4px_0_var(--hard-shadow)]">
        <p class="text-center font-bold">{{ t('games.commute.newWeek', { week: bar.week }) }}</p>
        <p class="text-center text-sm text-muted-foreground">{{ t('games.commute.gotRoads', { count: RULES[props.level].weekRoads }) }}</p>
        <div class="flex gap-3">
          <button
            v-for="reward in bar.offer"
            :key="reward"
            type="button"
            class="grid w-32 justify-items-center gap-1 border-2 border-foreground bg-background p-3 hover:bg-primary hover:text-primary-foreground"
            :data-commute-offer="reward"
            @click="pick(reward)"
          >
            <span class="text-3xl">{{ REWARD_ICON[reward] }}</span>
            <span class="text-sm font-bold">{{ t(`games.commute.reward.${reward}`, { count: REWARD_ROADS }) }}</span>
            <span class="text-xs">{{ t(`games.commute.rewardHint.${reward}`) }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
