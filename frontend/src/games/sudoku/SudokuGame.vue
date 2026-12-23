<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import type { GameProps, GameResult } from '../registry'
import { conflicts, dealSudoku, PEERS } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const { puzzle, solution } = dealSudoku(props.seed, props.level)
const grid = ref([...puzzle])
/** Pencil marks: the numbers noted in a cell. */
const notes = ref<Set<number>[]>(Array.from({ length: 81 }, () => new Set()))
const selected = ref<number>(puzzle.indexOf(0))
const noting = ref(false)
const solved = ref(false)
/**
 * What the grid marks, kept on this device: numbers that clash with another in their row, column or
 * box; the cells with the number selected; and the row, column and box of the selected cell.
 */
type Settings = { clashes: boolean; same: boolean; peers: boolean }
const SETTINGS_KEY = 'playlog.sudoku.settings'
const SETTINGS: readonly (keyof Settings)[] = ['clashes', 'same', 'peers']
const settings = ref<Settings>(readSettings())
const settingsOpen = ref(false)

function readSettings(): Settings {
  const all: Settings = { clashes: true, same: true, peers: true }
  try {
    return { ...all, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings> }
  } catch {
    return all
  }
}

function toggle(setting: keyof Settings) {
  settings.value = { ...settings.value, [setting]: !settings.value[setting] }
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value))
  } catch {
    // Then it holds for this game only.
  }
}
const clashing = computed(() => settings.value.clashes ? conflicts(grid.value) : new Set<number>())
/** How often each number is placed, to grey out those done. */
const placed = computed(() => {
  const counts = Array(10).fill(0)
  grid.value.forEach(value => counts[value]++)
  return counts
})

/** Puts [value] into the selected cell, or notes it there: in notes mode, or [asNote] for a number held. 0 empties the cell. */
function enter(value: number, asNote = noting.value) {
  const cell = selected.value
  if (solved.value || cell < 0 || puzzle[cell]) return
  if (asNote && value) {
    if (grid.value[cell]) return
    const marks = new Set(notes.value[cell])
    if (marks.has(value)) marks.delete(value)
    else marks.add(value)
    notes.value[cell] = marks
    sfx('tick')
    return
  }
  grid.value[cell] = grid.value[cell] === value ? 0 : value
  sfx(value ? 'place' : 'click')
  if (value) {
    // A number placed is no longer a note in the cells that see it.
    for (const peer of PEERS[cell]!) if (notes.value[peer]!.has(value)) notes.value[peer] = new Set([...notes.value[peer]!].filter(mark => mark !== value))
  }
  if (grid.value.every((cellValue, index) => cellValue === solution[index])) {
    solved.value = true
    emit('finished', { outcome: 'WON' })
  }
}

function move(rows: number, columns: number) {
  const cell = Math.max(selected.value, 0)
  selected.value = ((Math.floor(cell / 9) + rows + 9) % 9) * 9 + ((cell % 9) + columns + 9) % 9
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
  if (moves[event.key]) move(...moves[event.key]!)
  else if (/^Digit[1-9]$/.test(event.code) && event.shiftKey) enter(Number(event.code.slice(5)), true)
  else if (/^[1-9]$/.test(event.key)) enter(Number(event.key))
  else if (['Backspace', 'Delete', '0'].includes(event.key)) enter(0)
  else if (event.key.toLowerCase() === 'n') noting.value = !noting.value
  else return
  event.preventDefault()
}

/** A number held on the pad notes it instead of placing it; the click that ends the hold does nothing more. */
const HOLD_MS = 450
let holdTimer: number | undefined
let held = false
function holdStart(value: number) {
  held = false
  window.clearTimeout(holdTimer)
  holdTimer = window.setTimeout(() => {
    held = true
    enter(value, true)
    navigator.vibrate?.(15)
  }, HOLD_MS)
}
function holdEnd() {
  window.clearTimeout(holdTimer)
}
function pad(value: number) {
  if (held) {
    held = false
    return
  }
  enter(value)
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const sameValue = (cell: number) => settings.value.same && grid.value[cell] !== 0 && grid.value[cell] === grid.value[selected.value]
const related = (cell: number) => settings.value.peers && selected.value >= 0 && PEERS[selected.value]!.includes(cell)

function cellClass(cell: number) {
  const row = Math.floor(cell / 9)
  const column = cell % 9
  return [
    'relative grid aspect-square place-items-center border-border text-lg font-bold select-none sm:text-2xl',
    column % 3 === 2 && column < 8 ? 'border-r-2 border-r-foreground/70' : 'border-r',
    row % 3 === 2 && row < 8 ? 'border-b-2 border-b-foreground/70' : 'border-b',
    cell === selected.value ? 'bg-primary/30' : sameValue(cell) ? 'bg-primary/15' : related(cell) ? 'bg-muted' : 'bg-card',
    puzzle[cell] ? 'text-foreground' : clashing.value.has(cell) ? 'text-destructive' : 'text-primary',
  ]
}
</script>

<template>
  <div class="mx-auto grid w-full gap-3" style="max-width: min(46rem, calc(100cqh - 7rem))" data-sudoku>
    <div class="grid grid-cols-9 border-2 border-foreground/70" role="grid" :aria-label="t('games.sudoku.name')">
      <button
        v-for="(value, cell) in grid"
        :key="cell"
        type="button"
        role="gridcell"
        :class="cellClass(cell)"
        :aria-label="t('games.sudoku.cell', { row: Math.floor(cell / 9) + 1, column: (cell % 9) + 1, value: value || '–' })"
        :data-cell="cell"
        @click="selected = cell"
      >
        <template v-if="value">{{ value }}</template>
        <span v-else-if="notes[cell]!.size" class="grid size-full grid-cols-3 p-px text-[10px] leading-none font-semibold text-muted-foreground sm:p-0.5 sm:text-xs">
          <span v-for="mark in 9" :key="mark" class="grid place-items-center">{{ notes[cell]!.has(mark) ? mark : '' }}</span>
        </span>
      </button>
    </div>
    <div class="grid grid-cols-9 gap-1" role="group" :aria-label="t('games.sudoku.numbers')">
      <button
        v-for="value in 9"
        :key="value"
        type="button"
        class="h-11 border bg-card font-black transition select-none hover:border-primary disabled:opacity-30"
        :class="noting ? 'border-primary text-sm text-muted-foreground' : 'border-border text-xl'"
        :disabled="solved || placed[value] >= 9"
        :data-number="value"
        @pointerdown="holdStart(value)"
        @pointerup="holdEnd"
        @pointerleave="holdEnd"
        @pointercancel="holdEnd"
        @contextmenu.prevent
        @click="pad(value)"
      >{{ value }}</button>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button type="button" :variant="noting ? 'default' : 'outline'" :aria-pressed="noting" :disabled="solved" data-notes @click="noting = !noting">✎ {{ t('games.sudoku.notes') }}</Button>
      <Button type="button" variant="outline" :disabled="solved" @click="enter(0)">{{ t('games.sudoku.erase') }}</Button>
      <div class="relative ml-auto">
        <Button type="button" variant="outline" :aria-expanded="settingsOpen" aria-controls="sudoku-settings" :aria-label="t('games.sudoku.settings')" data-settings @click="settingsOpen = !settingsOpen"><GameIcon name="gear" /></Button>
        <div v-if="settingsOpen" id="sudoku-settings" class="absolute right-0 bottom-full z-20 mb-2 grid w-72 gap-1 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-settings-menu>
          <strong class="mb-1 text-sm">{{ t('games.sudoku.settings') }}</strong>
          <label v-for="setting in SETTINGS" :key="setting" class="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-sm">
            {{ t(`games.sudoku.show.${setting}`) }}
            <button
              type="button"
              role="switch"
              class="relative h-6 w-11 shrink-0 border-2 border-foreground/70 transition"
              :class="settings[setting] ? 'bg-primary' : 'bg-muted'"
              :aria-checked="settings[setting]"
              :data-setting="setting"
              @click="toggle(setting)"
            ><span class="absolute top-0.5 size-4 bg-foreground transition-all" :class="settings[setting] ? 'left-[1.4rem]' : 'left-0.5'" /></button>
          </label>
          <p class="m-0 mt-1 border-t border-border pt-2 text-xs text-muted-foreground">{{ t('games.sudoku.notesHint') }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
