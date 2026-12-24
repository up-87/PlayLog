<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore } from '../controls'
import { easeBox, fitView, useFlatScreen, useFrames, type Box, type View } from '../flat/screen'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { sfx } from '../retro/sound'
import { paint, type Look } from './draw'
import {
  choose, freeLines, giveCarriage, giveHub, giveTrain, handleOf, legNear, LINE_COLORS, newGame, setLine, STATION_R, stationNear, step, STEP, tunnelsLeft, type Reward,
} from './logic'

/**
 * Underline: draw lines between stations with a finger; trains run them by themselves. Each week
 * brings a train and a gift to choose; a station crowded too long ends the game.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const best = bestScore(`playlog.underline.best.${props.level}`)

const game = shallowRef(newGame(props.seed, props.level))
/** Bumped whenever the game changed, for what the bars show. */
const version = ref(0)
const speed = ref<0 | 1 | 2>(1)
const holding = ref<'train' | 'carriage' | 'hub' | null>(null)
const picked = ref<number | null>(null)
const bestShown = ref(best.get())
const look: Look = { draft: null, carry: null, picked: null, pings: [], time: 0 }
let camera: Box = { ...game.value.reveal }
let view: View = fitView(camera, 300, 300)
let owed = 0
let ended = false
let lastCoin = 0

const holder = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const screen = useFlatScreen(holder, canvas, () => 104, (context, width, height) => {
  view = fitView(pad(camera), width, height, 6)
  look.picked = picked.value
  paint(context, width, height, game.value, view, look)
})
const pad = (box: Box): Box => ({ x: box.x - 30, y: box.y - 30, w: box.w + 60, h: box.h + 60 })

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
    if (event.kind === 'deliver') {
      look.pings.push({ x: event.x, y: event.y, age: 0, color: '#1f9d55' })
      if (look.time - lastCoin > 0.12) {
        sfx('coin')
        lastCoin = look.time
      }
    } else if (event.kind === 'station') {
      look.pings.push({ x: event.x, y: event.y, age: 0, color: '#26231f' })
      sfx('pop')
    } else if (event.kind === 'week') {
      sfx('item')
    } else if (event.kind === 'over') {
      sfx('alarm')
    }
  }
  if (g.events.length) version.value++
  g.events.length = 0
  for (const ping of look.pings) ping.age += seconds
  look.pings = look.pings.filter(ping => ping.age < 0.8)
  camera = easeBox(camera, g.reveal, Math.min(1, seconds * 2))
  screen.draw()
  if (g.phase === 'over' && !ended) finish()
})

// A slow tick for the bars: the score and week change without events now and then.
let barTimer = 0
onMounted(() => (barTimer = window.setInterval(() => version.value++, 400)))
onBeforeUnmount(() => window.clearInterval(barTimer))

function finish() {
  ended = true
  const score = game.value.score
  if (best.offer(score)) bestShown.value = score
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score, text: t('games.underline.result', { score, week: game.value.week }) }), 2200)
}

const bar = computed(() => {
  void version.value
  const g = game.value
  return {
    score: g.score,
    week: g.week,
    lines: Array.from({ length: g.linesTotal }, (_, i) => ({ color: i, line: g.lines.find(line => line.color === i) })),
    pool: { ...g.pool },
    tunnels: tunnelsLeft(g, null, [], false),
    phase: g.phase,
    offer: [...g.offer],
  }
})

// ── Drawing lines ───────────────────────────────────────────────────────────

type Drag =
  | { kind: 'line'; lineId: number | null; reversed: boolean; stops: number[]; loop: boolean; moved: boolean; startedOn: number }
  | { kind: 'insert'; lineId: number; index: number }
let drag: Drag | null = null
let pointerId: number | null = null

function world(event: PointerEvent) {
  const at = screen.local(event.clientX, event.clientY)
  return view.toWorld(at.x, at.y)
}
const reach = () => Math.max(STATION_R + 8, 22 / view.scale)

function onDown(event: PointerEvent) {
  const g = game.value
  if (g.phase === 'over' || pointerId !== null) return
  const at = world(event)
  if (holding.value) {
    // Something taken from the bar with a tap goes where the map is tapped next.
    if (putDown(holding.value, at)) sfx('place')
    holding.value = null
    version.value++
    return
  }
  // A line's end handle first: it lengthens that line.
  for (const line of g.lines) {
    for (const end of ['head', 'tail'] as const) {
      const handle = handleOf(g, line, end)
      if (handle && Math.hypot(handle.x - at.x, handle.y - at.y) < reach()) {
        const stops = end === 'head' ? [...line.stops].reverse() : [...line.stops]
        start(event, { kind: 'line', lineId: line.id, reversed: end === 'head', stops, loop: false, moved: false, startedOn: -1 }, line.color)
        return
      }
    }
  }
  const station = stationNear(g, at.x, at.y, reach())
  if (station) {
    const line = g.lines.find(each => each.id === picked.value)
    if (line?.stops.includes(station.id)) {
      // With a line picked in the bar, a tap on one of its stations takes it off the line.
      setLine(g, line.id, line.stops.filter(id => id !== station.id), line.loop && line.stops.length > 3)
      if (!g.lines.some(each => each.id === line.id)) picked.value = null
      sfx('click')
      version.value++
      return
    }
    if (freeLines(g) <= 0 || g.pool.trains <= 0) {
      sfx('hit')
      flashLines()
      return
    }
    const used = new Set(g.lines.map(each => each.color))
    start(event, { kind: 'line', lineId: null, reversed: false, stops: [station.id], loop: false, moved: false, startedOn: station.id }, LINE_COLORS.findIndex((_, i) => !used.has(i)))
    return
  }
  const leg = legNear(g, at.x, at.y, Math.max(10, 14 / view.scale))
  if (leg) {
    picked.value = leg.line.id
    start(event, { kind: 'insert', lineId: leg.line.id, index: leg.index }, leg.line.color)
    return
  }
  picked.value = null
  holding.value = null
}

function start(event: PointerEvent, made: Drag, color: number) {
  drag = made
  pointerId = event.pointerId
  ;(event.target as Element).setPointerCapture?.(event.pointerId)
  const g = game.value
  if (made.kind === 'line') look.draft = { color, stops: [...made.stops], loop: false, pointer: world(event), bad: false }
  else {
    // The leg pulled: drawn from its first station through the finger and on to its second, itself hidden meanwhile.
    const line = g.lines.find(each => each.id === made.lineId)!
    look.draft = {
      color, stops: [line.stops[made.index]!], loop: false, pointer: world(event), bad: false,
      rejoin: line.stops[(made.index + 1) % line.stops.length], skip: { line: line.id, index: made.index },
    }
  }
}

function onMove(event: PointerEvent) {
  if (!drag || event.pointerId !== pointerId || !look.draft) return
  const g = game.value
  const at = world(event)
  look.draft.pointer = at
  if (drag.kind !== 'line') {
    // The pulled leg snaps to a station it could take in.
    const line = g.lines.find(each => each.id === (drag as { lineId: number }).lineId)
    const station = stationNear(g, at.x, at.y, STATION_R + 10)
    if (station && line && !line.stops.includes(station.id)) look.draft.pointer = { x: station.x, y: station.y }
    return
  }
  const station = stationNear(g, at.x, at.y, STATION_R + 10)
  const stops = drag.stops
  if (!station) return
  const last = stops[stops.length - 1]
  if (station.id === last) {
    if (drag.loop) drag.loop = false
  } else if (station.id === stops[stops.length - 2] && !drag.loop) {
    stops.pop()
    drag.moved = true
  } else if (station.id === stops[0] && stops.length >= 3 && !drag.loop) {
    if (tunnelsLeft(g, drag.lineId, stops, true) >= 0) drag.loop = true
  } else if (!stops.includes(station.id) && !drag.loop) {
    if (tunnelsLeft(g, drag.lineId, [...stops, station.id], false) >= 0) {
      stops.push(station.id)
      drag.moved = true
      sfx('click')
      look.draft.bad = false
    } else if (!look.draft.bad) {
      look.draft.bad = true
      sfx('hit')
    }
  }
  look.draft.stops = [...stops]
  look.draft.loop = drag.loop
}

function onUp(event: PointerEvent) {
  if (!drag || event.pointerId !== pointerId) return
  const g = game.value
  const made = drag
  drag = null
  pointerId = null
  look.draft = null
  if (made.kind === 'line') {
    const stops = made.reversed ? [...made.stops].reverse() : made.stops
    if (made.lineId === null) {
      if (stops.length >= 2 && setLine(g, null, stops, made.loop)) {
        sfx('place')
        picked.value = null
      }
    } else if (made.moved || made.loop) {
      if (setLine(g, made.lineId, stops, made.loop)) sfx('place')
    }
  } else {
    const at = world(event)
    const station = stationNear(g, at.x, at.y, STATION_R + 10)
    const line = g.lines.find(each => each.id === made.lineId)
    if (station && line && !line.stops.includes(station.id)) {
      const stops = [...line.stops]
      stops.splice(made.index + 1, 0, station.id)
      if (setLine(g, line.id, stops, line.loop)) sfx('place')
      else sfx('hit')
    }
  }
  version.value++
}

function onCancel(event: PointerEvent) {
  if (event.pointerId !== pointerId) return
  drag = null
  pointerId = null
  look.draft = null
}

// ── Putting trains, carriages and interchanges down ─────────────────────────

/** The line at ([x], [y]): one through the station there, or the track there. */
function lineAt(at: { x: number; y: number }) {
  const g = game.value
  const station = stationNear(g, at.x, at.y, reach())
  const leg = legNear(g, at.x, at.y, Math.max(12, 18 / view.scale))
  if (station) {
    const through = g.lines.filter(line => line.stops.includes(station.id))
    if (through.length) return { line: leg && through.includes(leg.line) ? leg.line : through[0]!, station }
  }
  return leg ? { line: leg.line, station: undefined } : undefined
}

/** Where [kind] would go if let go at [at]: a line for a train or carriage, a station for an interchange. */
function targetOf(kind: 'train' | 'carriage' | 'hub', at: { x: number; y: number }) {
  const g = game.value
  if (kind === 'hub') {
    const station = stationNear(g, at.x, at.y, reach())
    return { line: null, station: station && !station.hub ? station.id : null }
  }
  const found = lineAt(at)
  if (!found || (kind === 'carriage' && !g.trains.some(train => train.line === found.line.id))) return { line: null, station: null }
  return { line: found.line.id, station: found.station?.id ?? null }
}

function putDown(kind: 'train' | 'carriage' | 'hub', at: { x: number; y: number }) {
  const g = game.value
  const target = targetOf(kind, at)
  if (kind === 'hub') return target.station !== null && giveHub(g, target.station)
  if (target.line === null) return false
  return kind === 'train' ? giveTrain(g, target.line, at) : giveCarriage(g, target.line, at)
}

/** A drag from a bar button: [moved] once it went far enough to be a drag rather than a tap. */
let carrying: { kind: 'train' | 'carriage' | 'hub'; pointerId: number; x: number; y: number; moved: boolean } | null = null

function onPoolDown(kind: 'train' | 'carriage' | 'hub', event: PointerEvent) {
  if (game.value.phase === 'over' || carrying) return
  carrying = { kind, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
  ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
}

function overMap(event: PointerEvent) {
  const box = canvas.value?.getBoundingClientRect()
  return !!box && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
}

function onPoolMove(event: PointerEvent) {
  if (!carrying || event.pointerId !== carrying.pointerId) return
  if (!carrying.moved && Math.hypot(event.clientX - carrying.x, event.clientY - carrying.y) < 8) return
  carrying.moved = true
  holding.value = null
  if (!overMap(event)) {
    look.carry = null
    return
  }
  const at = world(event)
  look.carry = { kind: carrying.kind, ...at, ...targetOf(carrying.kind, at) }
}

function onPoolUp(event: PointerEvent) {
  if (!carrying || event.pointerId !== carrying.pointerId) return
  const made = carrying
  carrying = null
  look.carry = null
  // A tap takes it in hand, to put down with a tap on the map or a line in the bar.
  if (!made.moved) return hold(made.kind)
  if (overMap(event)) {
    if (putDown(made.kind, world(event))) sfx('place')
    else sfx('hit')
  }
  version.value++
}

function onPoolCancel(event: PointerEvent) {
  if (carrying?.pointerId !== event.pointerId) return
  carrying = null
  look.carry = null
}

// ── The bars ────────────────────────────────────────────────────────────────

const linesFlash = ref(false)
function flashLines() {
  linesFlash.value = true
  window.setTimeout(() => (linesFlash.value = false), 600)
}

function onLine(color: number) {
  const g = game.value
  const line = g.lines.find(each => each.color === color)
  if (!line) return
  if (holding.value === 'train') {
    if (giveTrain(g, line.id)) sfx('place')
    holding.value = null
  } else if (holding.value === 'carriage') {
    if (giveCarriage(g, line.id)) sfx('place')
    holding.value = null
  } else {
    picked.value = picked.value === line.id ? null : line.id
  }
  version.value++
}

function removePicked() {
  const g = game.value
  const line = g.lines.find(each => each.id === picked.value)
  if (line) setLine(g, line.id, [], false)
  picked.value = null
  sfx('click')
  version.value++
}

function hold(kind: 'train' | 'carriage' | 'hub') {
  holding.value = holding.value === kind ? null : kind
  picked.value = null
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
  else if (event.key === 'Escape' && (holding.value || picked.value)) {
    event.preventDefault()
    holding.value = null
    picked.value = null
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const REWARD_ICON: Record<Reward, string> = { line: '〰️', carriage: '🚃', tunnel: '🕳️', hub: '⭕' }

/** A small picture of a rider's shape for the bar. */
function iconStyle(color: number) {
  return { background: LINE_COLORS[color] }
}
</script>

<template>
  <div ref="holder" class="relative mx-auto grid w-full max-w-[1100px] gap-1 select-none" data-underline>
    <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
      <div class="flex items-center gap-3 font-mono">
        <span class="font-bold" data-underline-score>🚇 {{ bar.score }}</span>
        <span class="text-muted-foreground" data-underline-week>{{ t('games.underline.week', { week: bar.week }) }}</span>
        <span class="text-xs text-muted-foreground">{{ t('games.underline.best', { score: bestShown }) }}</span>
      </div>
      <div class="flex gap-1">
        <button
          v-for="value in [0, 1, 2] as const"
          :key="value"
          type="button"
          class="h-8 w-9 border-2 border-foreground text-sm"
          :class="speed === value ? 'bg-primary text-primary-foreground' : 'bg-background'"
          :aria-label="t(`games.underline.speed.${value}`)"
          v-tooltip="t(`games.underline.speed.${value}`)"
          :data-underline-speed="value"
          @click="speed = value"
        >
          {{ ['⏸', '▶', '⏩'][value] }}
        </button>
      </div>
    </div>
    <canvas
      ref="canvas"
      class="block touch-none border-2 border-foreground shadow-[4px_4px_0_var(--hard-shadow)]"
      :aria-label="t('games.underline.name')"
      data-underline-map
      @pointerdown.prevent="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onCancel"
      @contextmenu.prevent
    />
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <div class="flex items-center gap-1.5" :class="linesFlash ? 'animate-pulse' : ''" data-underline-lines>
        <button
          v-for="slot in bar.lines"
          :key="slot.color"
          type="button"
          class="h-8 w-8 rounded-full border-[3px] transition-transform"
          :class="[slot.line ? '' : 'opacity-35', slot.line && picked === slot.line.id ? 'scale-125' : '', holding === 'train' || holding === 'carriage' ? 'animate-pulse' : '']"
          :style="{ borderColor: LINE_COLORS[slot.color], ...(slot.line ? iconStyle(slot.color) : {}) }"
          :aria-label="t('games.underline.lineN', { n: slot.color + 1 })"
          :data-underline-line="slot.color"
          @click="onLine(slot.color)"
        />
      </div>
      <button v-if="picked !== null" type="button" class="h-8 border-2 border-foreground bg-background px-2 text-xs" data-underline-remove @click="removePicked"><GameIcon name="trash" /> {{ t('games.underline.remove') }}</button>
      <div class="ml-auto flex items-center gap-1.5">
        <button
          v-for="kind in ['train', 'carriage', 'hub'] as const"
          :key="kind"
          type="button"
          class="h-8 touch-none border-2 border-foreground px-2 font-mono text-sm disabled:opacity-35"
          :class="[holding === kind ? 'bg-primary text-primary-foreground' : 'bg-background', kind === 'train' && linesFlash ? 'animate-pulse' : '']"
          :disabled="bar.pool[kind === 'train' ? 'trains' : kind === 'carriage' ? 'carriages' : 'hubs'] <= 0"
          :aria-label="t(`games.underline.pool.${kind}`)"
          v-tooltip="t(`games.underline.pool.${kind}`)"
          :data-underline-pool="kind"
          @pointerdown.prevent="onPoolDown(kind, $event)"
          @pointermove="onPoolMove"
          @pointerup="onPoolUp"
          @pointercancel="onPoolCancel"
          @keydown.enter.prevent="hold(kind)"
          @keydown.space.prevent="hold(kind)"
        >
          {{ { train: '🚆', carriage: '🚃', hub: '⭕' }[kind] }} {{ bar.pool[kind === 'train' ? 'trains' : kind === 'carriage' ? 'carriages' : 'hubs'] }}
        </button>
        <span class="h-8 border-2 border-foreground/40 px-2 py-1 font-mono text-sm" v-tooltip="t('games.underline.pool.tunnel')" :aria-label="t('games.underline.pool.tunnel')">🕳️ {{ bar.tunnels }}</span>
      </div>
    </div>
    <p v-if="holding" class="text-center text-xs text-muted-foreground" data-underline-hint>{{ t(`games.underline.place.${holding}`) }}</p>
    <div v-if="bar.phase === 'reward'" class="absolute inset-0 z-10 grid place-items-center bg-black/30" data-underline-reward>
      <div class="grid gap-3 border-2 border-foreground bg-background p-4 shadow-[4px_4px_0_var(--hard-shadow)]">
        <p class="text-center font-bold">{{ t('games.underline.newWeek', { week: bar.week }) }}</p>
        <p class="text-center text-sm text-muted-foreground">{{ t('games.underline.gotTrain') }}</p>
        <div class="flex gap-3">
          <button
            v-for="reward in bar.offer"
            :key="reward"
            type="button"
            class="grid w-32 justify-items-center gap-1 border-2 border-foreground bg-background p-3 hover:bg-primary hover:text-primary-foreground"
            :data-underline-offer="reward"
            @click="pick(reward)"
          >
            <span class="text-3xl">{{ REWARD_ICON[reward] }}</span>
            <span class="text-sm font-bold">{{ t(`games.underline.reward.${reward}`) }}</span>
            <span class="text-xs">{{ t(`games.underline.rewardHint.${reward}`) }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
