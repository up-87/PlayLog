<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BALL_HEX, BALLS, ballColor, chanceWithin, COLUMNS, LINES, likelyBy, ticketNumbers, type BallColor, type Ticket } from '../../games/bingo-cards'
import type { Stamp } from '../../games/bingo'

/** A row as a view shows it: which card it is on, which row of it, and its numbers. */
export type ShownRow = { card: number; t: number; ticket: Ticket }

/**
 * Some bingo rows (3 lines of 9 columns each), as large as the room allows: one below the other
 * when it is tall, side by side when it is wide. A stamp lands exactly where it is touched; held
 * longer, it takes more ink; it cannot be taken back. In the calculator the drawn numbers are
 * marked by themselves, and a tap on a number draws it, or takes it back. With the odds shown, each row tells how many of its numbers are left, by
 * which ball it is likely full, and its jackpot chance; a tap on them changes how likely.
 */
const props = defineProps<{
  rows: ShownRow[]
  /** The stamps of every card, by card. */
  stamps: Stamp[][]
  color: BallColor
  /** Whether stamping is possible now. */
  live: boolean
  drawn: number[]
  /** The calculator: the drawn numbers are marked, and count as such for the odds. */
  calculator: boolean
  /** The calculator while balls are drawn: a number tapped is drawn or taken back. */
  picking?: boolean
  odds: boolean
  expect: number
  limit: number
  /** Whether to name the card a row is on. */
  named: boolean
}>()
const emit = defineEmits<{ stamp: [stamp: { card: number; t: number; x: number; y: number; ink: number }]; expect: []; pick: [n: number] }>()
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

/** A label line above each row, in fields. */
const LABEL = 0.6
const GAP = 0.3
const layout = computed(() => {
  const count = props.rows.length
  let best = { across: 1, cell: 0 }
  for (let across = 1; across <= Math.min(count, 4); across++) {
    const down = Math.ceil(count / across)
    const wide = across * COLUMNS + (across - 1) * GAP
    const tall = down * (LINES + LABEL) + (down - 1) * GAP
    // Each row has a border of 2px round it.
    const cell = Math.min((room.value.width - across * 4) / wide, (room.value.height - down * 4) / tall)
    if (cell > best.cell * 1.05) best = { across, cell }
  }
  return { across: best.across, cell: Math.max(14, Math.floor(Math.min(best.cell, 72))) }
})

// ---- Stamps: what is stamped, and the stamp being pressed ----
const drawnSet = computed(() => new Set(props.drawn))
/** Numbers that count as marked on a row: the drawn ones in the calculator, else those stamped. */
function markedOn(row: ShownRow): Set<number> {
  if (props.calculator) return drawnSet.value
  return new Set((props.stamps[row.card] ?? []).filter(stamp => stamp.t === row.t && stamp.n > 0).map(stamp => stamp.n))
}
const stampsOf = (row: ShownRow) => (props.stamps[row.card] ?? []).filter(stamp => stamp.t === row.t)
/** The calculator's marks: each drawn number of the row, in its field, in its ball's colour. */
function marksOf(row: ShownRow) {
  const marks: { x: number; y: number; ink: number; color: BallColor; n: number }[] = []
  row.ticket.forEach((line, l) => line.forEach((n, c) => {
    if (n && drawnSet.value.has(n)) marks.push({ x: (c + 0.5) / COLUMNS, y: (l + 0.5) / LINES, ink: 0.8, color: ballColor(n), n })
  }))
  return marks
}

/** Stamps sent and not yet back from the host. */
const sent = ref<(Stamp & { key: number; card: number })[]>([])
watch(() => props.stamps.map(each => each.length).join(), () => {
  sent.value = sent.value.filter(mine => !(props.stamps[mine.card] ?? []).some(stamp => stamp.t === mine.t && Math.abs(stamp.x - mine.x) < 0.002 && Math.abs(stamp.y - mine.y) < 0.002))
})
const pressing = ref<{ card: number; t: number; x: number; y: number; ink: number; since: number; id: number } | null>(null)
let frame = 0
let key = 0
const inkAfter = (ms: number) => Math.min(1, 0.35 + ms / 800)

/** The calculator: the number under a tap is drawn, or taken back. */
function pick(event: MouseEvent, row: ShownRow) {
  if (!props.picking) return
  const area = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const column = Math.floor(((event.clientX - area.left) / area.width) * COLUMNS)
  const line = Math.floor(((event.clientY - area.top) / area.height) * LINES)
  const n = row.ticket[line]?.[column]
  if (n) emit('pick', n)
}

function down(event: PointerEvent, row: ShownRow) {
  if (!props.live || pressing.value) return
  const area = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (event.clientX - area.left) / area.width
  const y = (event.clientY - area.top) / area.height
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  pressing.value = { card: row.card, t: row.t, x, y, ink: inkAfter(0), since: performance.now(), id: event.pointerId }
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
  sent.value.push({ card: press.card, t: press.t, x: press.x, y: press.y, ink, color: props.color, n: 0, key: ++key })
  emit('stamp', { card: press.card, t: press.t, x: press.x, y: press.y, ink })
}

function cancel() {
  cancelAnimationFrame(frame)
  pressing.value = null
}
onBeforeUnmount(() => cancelAnimationFrame(frame))

/** A stamp's look: round and strong, its ink thickest in the middle, a little uneven at the rim. */
function stampStyle(stamp: { x: number; y: number; ink: number; color: BallColor }, seed: number) {
  const size = layout.value.cell * (0.86 + stamp.ink * 0.2)
  const hex = (alpha: number) => BALL_HEX[stamp.color] + Math.round(alpha * 255).toString(16).padStart(2, '0')
  return {
    left: `${stamp.x * 100}%`,
    top: `${stamp.y * 100}%`,
    width: `${size}px`,
    height: `${size}px`,
    background: `radial-gradient(circle at ${45 + (seed % 10)}% ${40 + (seed % 13)}%, ${hex(0.7 + stamp.ink * 0.3)} 0 50%, ${hex(0.5 + stamp.ink * 0.4)} 64%, transparent 71%)`,
    transform: `translate(-50%, -50%) rotate(${(seed * 47) % 360}deg)`,
  }
}

// ---- Odds of each row ----
function rowOdds(row: ShownRow) {
  const marked = markedOn(row)
  const missing = ticketNumbers(row.ticket).filter(n => !marked.has(n)).length
  const out = props.drawn.length
  const by = likelyBy(missing, out, props.expect / 100)
  const jackpot = props.limit > out ? chanceWithin(missing, BALLS - out, props.limit - out) : 0
  return { missing, by, jackpot }
}
const percent = (chance: number) => (chance >= 0.01 ? `${Math.round(chance * 100)}%` : chance > 0 ? '<1%' : '0%')
</script>

<template>
  <div ref="box" class="grid min-h-0 place-items-center overflow-hidden" data-bingo-card>
    <div class="grid" :style="{ gridTemplateColumns: `repeat(${layout.across}, ${layout.cell * COLUMNS + 4}px)`, columnGap: `${layout.cell * GAP}px`, rowGap: `${layout.cell * GAP}px` }">
      <div v-for="row in rows" :key="`${row.card}-${row.t}`" class="grid" :data-ticket="row.t" :data-card="row.card">
        <button
          type="button"
          class="flex items-end gap-2 overflow-hidden px-0.5 text-left leading-none font-bold whitespace-nowrap text-muted-foreground"
          :class="odds ? 'hover:text-foreground' : 'cursor-default'"
          :style="{ height: `${layout.cell * LABEL}px`, fontSize: `${Math.max(10, layout.cell * 0.36)}px` }"
          :disabled="!odds"
          v-tooltip="odds ? t('games.bingo.odds.tap') : undefined"
          data-row-odds
          @click="emit('expect')"
        >
          <span v-if="named" class="text-foreground/70">{{ t('games.bingo.rowName', { card: row.card + 1, row: row.t + 1 }) }}</span>
          <template v-if="odds">
            <span :class="rowOdds(row).missing <= 1 ? 'text-primary' : ''">{{ t('games.bingo.odds.missing', { count: rowOdds(row).missing }) }}</span>
            <span class="ml-auto">{{ t('games.bingo.odds.by', { ball: rowOdds(row).by, chance: expect }) }}</span>
            <span v-if="limit > drawn.length"><GameIcon name="coin" /> {{ percent(rowOdds(row).jackpot) }}</span>
          </template>
        </button>
        <div
          class="relative grid touch-none border-2 border-foreground bg-card select-none"
          :class="live ? 'cursor-crosshair' : picking ? 'cursor-pointer' : ''"
          :style="{ gridTemplateColumns: `repeat(${COLUMNS}, ${layout.cell}px)`, gridTemplateRows: `repeat(${LINES}, ${layout.cell}px)` }"
          @pointerdown="down($event, row)"
          @pointerup="up"
          @pointercancel="cancel"
          @click="pick($event, row)"
          @contextmenu.prevent
        >
          <template v-for="(line, l) in row.ticket" :key="l">
            <span
              v-for="(n, c) in line"
              :key="c"
              class="border-foreground/25"
              :class="[c < COLUMNS - 1 ? 'border-r' : '', l < LINES - 1 ? 'border-b' : '', n ? '' : 'bg-muted/60']"
              :data-number="n || undefined"
            />
          </template>
          <span v-for="(stamp, s) in calculator ? marksOf(row) : stampsOf(row)" :key="`s${s}`" class="pointer-events-none absolute rounded-full" :style="stampStyle(stamp, s + row.t * 7)" :data-stamp="stamp.n" />
          <span v-for="stamp in sent.filter(each => each.card === row.card && each.t === row.t)" :key="`p${stamp.key}`" class="pointer-events-none absolute rounded-full" :style="stampStyle(stamp, stamp.key)" />
          <span v-if="pressing && pressing.card === row.card && pressing.t === row.t" class="pointer-events-none absolute rounded-full" :style="stampStyle({ ...pressing, color }, 3)" data-pressing />
          <!-- The numbers over the ink, readable on every colour. -->
          <span class="pointer-events-none absolute inset-0 grid" :style="{ gridTemplateColumns: `repeat(${COLUMNS}, ${layout.cell}px)`, gridTemplateRows: `repeat(${LINES}, ${layout.cell}px)` }">
            <template v-for="(line, l) in row.ticket" :key="l">
              <span v-for="(n, c) in line" :key="c" class="number grid place-items-center font-mono font-bold tabular-nums text-foreground" :style="{ fontSize: `${layout.cell * 0.46}px` }">{{ n || '' }}</span>
            </template>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.number { text-shadow: 0 0 2px var(--card), 0 0 3px var(--card), 0 0 4px var(--card); }
</style>
