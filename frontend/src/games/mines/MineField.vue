<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { cleared, flood, layField, neighbours, RULES, type Field } from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
const total = rules.cols * rules.rows
let field: Field | undefined
const open = ref<boolean[]>(new Array(total).fill(false))
const flags = ref<boolean[]>(new Array(total).fill(false))
const over = ref<'won' | 'lost'>()
/** The mine that went off. */
const blown = ref<number>()
/** With the flag tool on, a tap flags instead of opening; a long press always flags. */
const flagging = ref(false)
const seconds = ref(0)
let clock: number | undefined
onBeforeUnmount(() => window.clearInterval(clock))
const flagsLeft = computed(() => rules.mines - flags.value.filter(Boolean).length)

function reveal(cell: number) {
  if (over.value || flags.value[cell]) return
  if (!field) {
    field = layField(rules, props.seed, props.level, cell)
    clock = window.setInterval(() => { if (!paused.value) seconds.value++ }, 1000)
  }
  if (open.value[cell]) return chord(cell)
  if (field.mines[cell]) return lose(cell)
  const opened = flood(field, open.value, flags.value, cell)
  open.value = open.value.map((value, index) => value || opened.includes(index))
  sfx(opened.length > 1 ? 'flip' : 'click')
  if (cleared(field, open.value)) win()
}

/** A number tapped with as many flags around it: its other neighbours open. */
function chord(cell: number) {
  if (!field || !field.counts[cell]) return
  const around = neighbours(field.cols, field.rows, cell)
  if (around.filter((other) => flags.value[other]).length !== field.counts[cell]) return
  for (const other of around) {
    if (flags.value[other] || open.value[other]) continue
    if (field.mines[other]) return lose(other)
    const opened = flood(field, open.value, flags.value, other)
    open.value = open.value.map((value, index) => value || opened.includes(index))
  }
  if (cleared(field, open.value)) win()
}

function toggleFlag(cell: number) {
  if (over.value || open.value[cell]) return
  flags.value = flags.value.map((value, index) => (index === cell ? !value : value))
  sfx('place')
}

function lose(cell: number) {
  sfx('boom')
  blown.value = cell
  over.value = 'lost'
  window.clearInterval(clock)
  window.setTimeout(() => emit('finished', { outcome: 'LOST' }), 1200)
}

function win() {
  over.value = 'won'
  window.clearInterval(clock)
  flags.value = field!.mines.slice()
  window.setTimeout(() => emit('finished', { outcome: 'WON', score: seconds.value, text: t('games.mines.wonIn', { seconds: seconds.value }) }), 900)
}

/** A long press flags, so a phone needs no second button. */
let press: { cell: number; timer: number; done: boolean } | undefined
function down(cell: number, event: PointerEvent) {
  if (event.button === 2) return
  press = { cell, done: false, timer: window.setTimeout(() => { if (press) { press.done = true; toggleFlag(cell); navigator.vibrate?.(20) } }, 380) }
}
function up(cell: number) {
  if (!press || press.cell !== cell) return
  window.clearTimeout(press.timer)
  const done = press.done
  press = undefined
  if (done) return
  if (flagging.value && !open.value[cell]) toggleFlag(cell)
  else reveal(cell)
}
function cancel() {
  if (press) window.clearTimeout(press.timer)
  press = undefined
}

const NUMBER_COLORS = ['', '#2f9bff', '#1fbf4a', '#ff5a5a', '#8a5cff', '#ff8a00', '#14b8a6', '#14120c', '#6b7280']
const showMine = (cell: number) => over.value && field?.mines[cell] && (over.value === 'lost' || false)
</script>

<template>
  <div class="mx-auto grid w-full gap-2" :style="{ maxWidth: `min(${rules.cols * 2.6}rem, calc((100cqh - 5.25rem) * ${rules.cols / rules.rows}))` }" data-mines>
    <div class="flex items-center gap-2 font-mono text-sm">
      <span class="border-2 border-foreground/70 bg-card px-2 py-0.5 font-black tabular-nums" data-flags-left><GameIcon name="flag" /> {{ flagsLeft }}</span>
      <span class="border-2 border-foreground/70 bg-card px-2 py-0.5 font-black tabular-nums" data-time><GameIcon name="timer" /> {{ seconds }}</span>
      <button
        type="button"
        class="ml-auto h-9 border-2 px-3 font-bold"
        :class="flagging ? 'border-foreground bg-primary text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]' : 'border-foreground/60 bg-card'"
        :aria-pressed="flagging"
        data-flag-tool
        @click="flagging = !flagging"
      ><GameIcon name="flag" /> {{ t('games.mines.flagTool') }}</button>
    </div>
    <div
      class="mines-board grid w-full border-2 border-foreground/80 bg-foreground/80 select-none"
      :style="{ gridTemplateColumns: `repeat(${rules.cols}, 1fr)`, gap: '2px', padding: '2px' }"
      role="grid"
      :aria-label="t('games.mines.board')"
      @contextmenu.prevent
    >
      <button
        v-for="cell in total"
        :key="cell"
        type="button"
        class="mines-cell relative grid aspect-square min-w-0 place-items-center font-mono leading-none font-black"
        :class="[open[cell - 1] ? 'open' : 'closed', blown === cell - 1 ? 'blown' : '', over === 'won' && flags[cell - 1] ? 'won-flag' : '']"
        :style="{ color: open[cell - 1] ? NUMBER_COLORS[field?.counts[cell - 1] ?? 0] : undefined, fontSize: `min(${18 / rules.cols * 3}cqw, 1.3rem)` }"
        :aria-label="open[cell - 1] ? String(field?.counts[cell - 1] || t('games.mines.empty')) : flags[cell - 1] ? t('games.mines.flag') : t('games.mines.closed')"
        :data-cell="cell - 1"
        :data-open="open[cell - 1] || undefined"
        @pointerdown="down(cell - 1, $event)"
        @pointerup="up(cell - 1)"
        @pointerleave="cancel"
        @pointercancel="cancel"
        @contextmenu.prevent="toggleFlag(cell - 1)"
      >
        <template v-if="showMine(cell - 1) && !flags[cell - 1]"><GameIcon name="bomb" /></template>
        <template v-else-if="flags[cell - 1]"><GameIcon name="flag" /></template>
        <template v-else-if="open[cell - 1] && field?.counts[cell - 1]">{{ field.counts[cell - 1] }}</template>
      </button>
    </div>
  </div>
</template>

<style scoped>
.mines-board { container-type: inline-size; box-shadow: 4px 4px 0 var(--hard-shadow); }
.closed { background: #c9c3ac; box-shadow: inset 2px 2px 0 #f2eedd, inset -2px -2px 0 #8f8a78; }
.closed:hover { background: #ffe17a; }
.open { background: var(--card); animation: mines-open 140ms ease-out; }
.blown { background: #ff5a5a !important; animation: mines-blow 400ms ease-out; }
.won-flag { animation: mines-cheer 500ms ease-in-out infinite alternate; }
@keyframes mines-open { from { transform: scale(0.85); } }
@keyframes mines-blow { 0% { transform: scale(1.6); } 100% { transform: scale(1); } }
@keyframes mines-cheer { to { background: #ffe17a; } }
@media (prefers-reduced-motion: reduce) { .open, .blown, .won-flag { animation: none; } }
</style>
