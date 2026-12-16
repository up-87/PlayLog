<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BALL_HEX, BALLS, chanceWithin, COLUMNS, LINES, likelyBy, ticketNumbers, type BallColor, type BingoCard } from '../../games/bingo-cards'
import type { Stamp } from '../../games/bingo'

/**
 * One bingo card: its rows (3 lines of 9 columns each) as large as the room allows, one below the
 * other when it is tall, side by side when it is wide. A stamp lands exactly where it is touched;
 * held longer, it takes more ink. Stamps cannot be taken back. With the odds shown, each row tells
 * how many of its numbers are unstamped, by which ball it is likely full, and its jackpot chance.
 */
const props = defineProps<{
  card: BingoCard
  stamps: Stamp[]
  color: BallColor
  /** Whether stamping is possible now. */
  live: boolean
  drawn: number
  odds: boolean
  expect: number
  limit: number
}>()
const emit = defineEmits<{ stamp: [stamp: { t: number; x: number; y: number; ink: number }] }>()
const { t } = useI18n()

// ---- Size: the layout whose fields are largest ----
const box = ref<HTMLElement>()
const room = ref({ width: 320, height: 480 })
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!box.value) return
  const measure = () => { if (box.value) room.value = { width: box.value.clientWidth, height: box.value.clientHeight } }
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure)
    observer.observe(box.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())

/** A label line above each row for its odds, in fields. */
const label = computed(() => (props.odds ? 0.55 : 0))
const GAP = 0.3
const layout = computed(() => {
  const count = props.card.tickets.length
  let best = { across: 1, cell: 0 }
  for (const across of [1, 2, 3]) {
    if (across > count) continue
    const down = Math.ceil(count / across)
    const wide = across * COLUMNS + (across - 1) * GAP
    const tall = down * (LINES + label.value) + (down - 1) * GAP
    // Each row has a border of 2px round it.
    const cell = Math.min((room.value.width - across * 4) / wide, (room.value.height - down * 4) / tall)
    if (cell > best.cell * 1.05) best = { across, cell }
  }
  return { across: best.across, cell: Math.max(14, Math.floor(Math.min(best.cell, 64))) }
})

// ---- Stamps: what is stamped, and the stamp being pressed ----
const stampedOn = computed(() => props.card.tickets.map((_, index) => new Set(props.stamps.filter(stamp => stamp.t === index && stamp.n > 0).map(stamp => stamp.n))))
/** Stamps sent and not yet back from the host. */
const sent = ref<(Stamp & { key: number })[]>([])
watch(() => props.stamps.length, () => {
  sent.value = sent.value.filter(mine => !props.stamps.some(stamp => stamp.t === mine.t && Math.abs(stamp.x - mine.x) < 0.002 && Math.abs(stamp.y - mine.y) < 0.002))
})
const pressing = ref<{ t: number; x: number; y: number; ink: number; since: number; id: number } | null>(null)
let frame = 0
let key = 0
const inkAfter = (ms: number) => Math.min(1, 0.3 + ms / 900)

function down(event: PointerEvent, ticket: number) {
  if (!props.live || pressing.value) return
  const area = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (event.clientX - area.left) / area.width
  const y = (event.clientY - area.top) / area.height
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  pressing.value = { t: ticket, x, y, ink: inkAfter(0), since: performance.now(), id: event.pointerId }
  const grow = () => {
    if (!pressing.value) return
    pressing.value.ink = inkAfter(performance.now() - pressing.value.since)
    if (pressing.value.ink < 1) frame = requestAnimationFrame(grow)
  }
  frame = requestAnimationFrame(grow)
}

function up(event: PointerEvent) {
  const press = pressing.value
  if (!press || press.id !== event.pointerId) return
  cancelAnimationFrame(frame)
  pressing.value = null
  const ink = inkAfter(performance.now() - press.since)
  sent.value.push({ t: press.t, x: press.x, y: press.y, ink, color: props.color, n: 0, key: ++key })
  emit('stamp', { t: press.t, x: press.x, y: press.y, ink })
}

function cancel() {
  cancelAnimationFrame(frame)
  pressing.value = null
}
onBeforeUnmount(() => cancelAnimationFrame(frame))

/** A stamp's look: round, its ink thicker in the middle, the number shining through. */
function stampStyle(stamp: { x: number; y: number; ink: number; color: BallColor }, seed: number) {
  const size = layout.value.cell * (0.82 + stamp.ink * 0.22)
  const alpha = Math.round((0.35 + stamp.ink * 0.5) * 255).toString(16).padStart(2, '0')
  const edge = Math.round((0.2 + stamp.ink * 0.45) * 255).toString(16).padStart(2, '0')
  const hex = BALL_HEX[stamp.color]
  return {
    left: `${stamp.x * 100}%`,
    top: `${stamp.y * 100}%`,
    width: `${size}px`,
    height: `${size}px`,
    background: `radial-gradient(circle at ${45 + (seed % 10)}% ${40 + (seed % 13)}%, ${hex}${alpha} 0 45%, ${hex}${edge} 62%, transparent 71%)`,
    transform: `translate(-50%, -50%) rotate(${(seed * 47) % 360}deg)`,
  }
}

// ---- Odds of each row ----
function rowOdds(index: number) {
  const numbers = ticketNumbers(props.card.tickets[index]!)
  const missing = numbers.filter(n => !stampedOn.value[index]!.has(n)).length
  const by = likelyBy(missing, props.drawn, props.expect / 100)
  const jackpot = props.limit > props.drawn ? chanceWithin(missing, BALLS - props.drawn, props.limit - props.drawn) : 0
  return { missing, by, jackpot }
}
const percent = (chance: number) => (chance >= 0.01 ? `${Math.round(chance * 100)}%` : chance > 0 ? '<1%' : '0%')
</script>

<template>
  <div ref="box" class="grid min-h-0 place-items-center overflow-hidden" data-bingo-card>
    <div class="grid" :style="{ gridTemplateColumns: `repeat(${layout.across}, ${layout.cell * COLUMNS}px)`, columnGap: `${layout.cell * GAP}px`, rowGap: `${layout.cell * GAP}px` }">
      <div v-for="(ticket, index) in card.tickets" :key="index" class="grid" :data-ticket="index">
        <div v-if="odds" class="flex items-end justify-between gap-1 overflow-hidden px-0.5 leading-none font-bold whitespace-nowrap text-muted-foreground" :style="{ height: `${layout.cell * label}px`, fontSize: `${Math.max(9, layout.cell * 0.36)}px` }" data-row-odds>
          <span>{{ t('games.bingo.odds.missing', { count: rowOdds(index).missing }) }}</span>
          <span>{{ t('games.bingo.odds.by', { ball: rowOdds(index).by, chance: expect }) }}</span>
          <span v-if="limit > drawn">💰 {{ percent(rowOdds(index).jackpot) }}</span>
        </div>
        <div
          class="relative grid touch-none border-2 border-foreground bg-card select-none"
          :class="live ? 'cursor-crosshair' : ''"
          :style="{ gridTemplateColumns: `repeat(${COLUMNS}, ${layout.cell}px)`, gridTemplateRows: `repeat(${LINES}, ${layout.cell}px)` }"
          @pointerdown="down($event, index)"
          @pointerup="up"
          @pointercancel="cancel"
          @contextmenu.prevent
        >
          <template v-for="(line, l) in ticket" :key="l">
            <span
              v-for="(n, c) in line"
              :key="c"
              class="grid place-items-center border-foreground/25 font-mono font-bold tabular-nums"
              :class="[c < COLUMNS - 1 ? 'border-r' : '', l < LINES - 1 ? 'border-b' : '', n ? 'text-foreground' : 'bg-muted/60']"
              :style="{ fontSize: `${layout.cell * 0.46}px` }"
              :data-number="n || undefined"
            >{{ n || '' }}</span>
          </template>
          <span v-for="(stamp, s) in stamps.filter(each => each.t === index)" :key="`s${s}`" class="pointer-events-none absolute rounded-full mix-blend-multiply dark:mix-blend-screen" :style="stampStyle(stamp, s + index * 7)" :data-stamp="stamp.n" />
          <span v-for="stamp in sent.filter(each => each.t === index)" :key="`p${stamp.key}`" class="pointer-events-none absolute rounded-full mix-blend-multiply dark:mix-blend-screen" :style="stampStyle(stamp, stamp.key)" />
          <span v-if="pressing && pressing.t === index" class="pointer-events-none absolute rounded-full mix-blend-multiply dark:mix-blend-screen" :style="stampStyle({ ...pressing, color }, 3)" data-pressing />
        </div>
      </div>
    </div>
  </div>
</template>
