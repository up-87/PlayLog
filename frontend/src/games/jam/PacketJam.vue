<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import EditorBar from '../EditorBar.vue'
import { RESULT_ACTION, type GameProps, type GameResult } from '../registry'
import { EXIT_ROW, layoutCode, movesOf, occupancy, out, puzzle, reach, shift, SIZE, solve, type Block } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
/** After the game, the result offers to edit this board. */
inject(RESULT_ACTION, undefined)?.({ label: t('games.editor.editThis'), run: () => { startEditing() } })

const dealt = puzzle(props.seed, props.level)
const blocks = ref<Block[]>(dealt.blocks)
/** The moves so far, as the positions before each; moves of one block in a row count as one. */
const history = ref<{ id: number; before: Block[] }[]>([])
const selected = ref<number>()
const solved = ref(false)
const board = ref<HTMLElement>()

function move(id: number, by: number) {
  if (!by || solved.value) return
  const last = history.value[history.value.length - 1]
  if (last?.id !== id) history.value.push({ id, before: blocks.value })
  blocks.value = shift(blocks.value, id, by)
  if (last?.id === id && JSON.stringify(last.before) === JSON.stringify(blocks.value)) history.value.pop()
  if (out(blocks.value)) {
    solved.value = true
    selected.value = undefined
    // The packet leaves through the exit before the result shows.
    const count = history.value.length
    // How it went, and the fewest it takes: to try again for those.
    const text = `${t('games.jam.wonIn', { count }, count)} ${count > dealt.best ? t('games.jam.fewest', { best: dealt.best }, dealt.best) : t('games.jam.perfect')}`
    window.setTimeout(() => emit('finished', { outcome: 'WON', score: count, text }), 450)
  }
}

function undo() {
  const last = history.value.pop()
  if (last && !solved.value) blocks.value = last.before
}

function restart() {
  if (solved.value) return
  blocks.value = dealt.blocks
  history.value = []
}

/** Dragging a block: how far it has been pulled, in cells, kept within the room it has. */
const drag = ref<{ id: number; from: number; offset: number; range: [number, number]; pointer: number }>()

function grab(event: PointerEvent, block: Block) {
  if (solved.value) return
  selected.value = block.id
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  drag.value = {
    id: block.id,
    from: block.across ? event.clientX : event.clientY,
    offset: 0,
    range: reach(block, occupancy(blocks.value)),
    pointer: event.pointerId,
  }
}

function pull(event: PointerEvent, block: Block) {
  const current = drag.value
  if (!current || current.id !== block.id || current.pointer !== event.pointerId) return
  const cell = board.value!.clientWidth / SIZE
  const offset = ((block.across ? event.clientX : event.clientY) - current.from) / cell
  current.offset = Math.max(current.range[0], Math.min(current.range[1], offset))
}

function drop(event: PointerEvent) {
  const current = drag.value
  if (!current || current.pointer !== event.pointerId) return
  drag.value = undefined
  move(current.id, Math.round(current.offset))
}

/**
 * The editor: blocks laid by picking a shape and tapping where it starts; tapping a block takes it
 * away. The packet stays at the left of its row. It starts from the board dealt.
 */
type Shape = { across: boolean; length: number }
const SHAPES: Shape[] = [{ across: true, length: 2 }, { across: true, length: 3 }, { across: false, length: 2 }, { across: false, length: 3 }]
const editing = ref(false)
const draft = ref<Block[]>([])
const shape = ref<Shape>(SHAPES[0]!)
const draftPath = computed(() => editing.value ? solve(draft.value) : undefined)
const draftCode = computed(() => layoutCode(draft.value))
const verdict = computed(() => draftPath.value ? t('games.jam.wayOut', { count: movesOf(draftPath.value) }, movesOf(draftPath.value)) : t('games.jam.noWayOut'))
const playable = computed(() => !!draftPath.value && movesOf(draftPath.value) > 0)

function startEditing() {
  draft.value = dealt.blocks.map((block) => ({ ...block }))
  editing.value = true
}

function tapCell(cell: number) {
  const board = occupancy(draft.value)
  const there = board[cell]!
  if (there > 0) {
    draft.value = draft.value.filter((block) => block.id !== there).map((block, id) => ({ ...block, id }))
    return
  }
  if (there === 0) return
  const row = Math.floor(cell / SIZE)
  const col = cell % SIZE
  const { across, length } = shape.value
  if (across && row === EXIT_ROW) return
  for (let step = 0; step < length; step++) {
    const r = across ? row : row + step
    const c = across ? col + step : col
    if (r >= SIZE || c >= SIZE || board[r * SIZE + c] !== -1) return
  }
  draft.value = [...draft.value, { id: draft.value.length, row, col, length, across }]
}

function onKey(event: KeyboardEvent) {
  if (editing.value) return
  if (event.target instanceof HTMLInputElement || selected.value === undefined) return
  const block = blocks.value[selected.value]!
  const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
  if (!by) return
  const along = block.across ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
  if (!along.includes(event.key)) return
  event.preventDefault()
  const [back, forth] = reach(block, occupancy(blocks.value))
  if (by >= back && by <= forth) move(block.id, by)
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const moves = computed(() => history.value.length)

function blockStyle(block: Block) {
  const cell = 100 / SIZE
  const pulled = drag.value?.id === block.id ? drag.value.offset : 0
  const leaving = solved.value && block.id === 0 ? SIZE - block.col : 0
  const col = block.col + (block.across ? pulled + leaving : 0)
  const row = block.row + (block.across ? 0 : pulled)
  return {
    left: `${col * cell}%`,
    top: `${row * cell}%`,
    width: `${(block.across ? block.length : 1) * cell}%`,
    height: `${(block.across ? 1 : block.length) * cell}%`,
    transition: drag.value?.id === block.id ? 'none' : undefined,
  }
}

/** The blocks' colours: the packet in the app's colour, the others the greys and blues of cables. */
const SHADES = ['#3a4250', '#4b5566', '#2f4a6b', '#55606e', '#36536f', '#45505e']
</script>

<template>
  <div v-if="editing" class="mx-auto grid w-full gap-3" style="max-width: min(28rem, calc(100cqh - 11rem))" data-jam-editor>
    <p class="m-0 text-sm text-muted-foreground">{{ t('games.jam.editHint') }}</p>
    <div class="flex gap-2" role="group" :aria-label="t('games.jam.shapes')">
      <button
        v-for="option in SHAPES"
        :key="`${option.across}${option.length}`"
        type="button"
        class="grid h-12 flex-1 place-items-center border-2"
        :class="option === shape ? 'border-primary bg-primary/20' : 'border-foreground/40'"
        :aria-pressed="option === shape"
        v-tooltip="t(option.across ? 'games.jam.across' : 'games.jam.down', { length: option.length })" :aria-label="t(option.across ? 'games.jam.across' : 'games.jam.down', { length: option.length })"
        :data-shape="`${option.across ? 'a' : 'd'}${option.length}`"
        @click="shape = option"
      >
        <span class="border-2 border-black/60 bg-[#4b5566]" :style="option.across ? { width: `${option.length * 0.75}rem`, height: '0.75rem' } : { width: '0.75rem', height: `${option.length * 0.75}rem` }" />
      </button>
    </div>
    <div class="relative pr-[calc(100%/6*0.3)]">
      <div class="jam-board relative grid aspect-square grid-cols-6 border-2 border-foreground/80 select-none" data-edit-board>
        <button v-for="cell in SIZE * SIZE" :key="cell" type="button" class="min-h-0 hover:bg-primary/10" :aria-label="t('games.jam.cell', { row: Math.floor((cell - 1) / SIZE) + 1, column: ((cell - 1) % SIZE) + 1 })" :data-edit-cell="cell - 1" @click="tapCell(cell - 1)" />
        <span
          v-for="block in draft"
          :key="`${block.id}-${block.row}-${block.col}`"
          class="pointer-events-none absolute p-[3px]"
          :style="{ left: `${(block.col * 100) / SIZE}%`, top: `${(block.row * 100) / SIZE}%`, width: `${((block.across ? block.length : 1) * 100) / SIZE}%`, height: `${((block.across ? 1 : block.length) * 100) / SIZE}%` }"
        >
          <span class="grid size-full place-items-center border-2 border-black/60 font-mono text-xs font-black" :class="block.id === 0 ? 'bg-primary text-primary-foreground' : 'text-white/70'" :style="block.id === 0 ? undefined : { background: SHADES[block.id % SHADES.length] }">{{ block.id === 0 ? 'PKT ▶' : '' }}</span>
        </span>
      </div>
      <div class="absolute right-0 border-2 border-l-0 border-foreground/80 bg-primary/25" :style="{ top: `calc(${EXIT_ROW} * (100% / 6) + 2px)`, height: 'calc(100% / 6 - 4px)', width: 'calc(100% / 6 * 0.3 + 2px)' }" aria-hidden="true" />
    </div>
    <EditorBar :code="draftCode" :verdict="verdict" :playable="playable" @clear="draft = [draft[0]!]" @back="editing = false" />
  </div>
  <div v-else class="mx-auto grid w-full gap-3" style="max-width: min(28rem, calc(100cqh - 6.5rem))" data-jam>
    <div class="flex items-center gap-2 text-sm">
      <span class="mr-auto text-muted-foreground">{{ t('games.jam.goal') }}</span>
      <span class="font-mono font-bold whitespace-nowrap tabular-nums" data-moves>{{ t('games.jam.moves', { count: moves, best: dealt.best }, moves) }}</span>
    </div>
    <div class="relative pr-[calc(100%/6*0.3)]">
      <div
        ref="board"
        class="jam-board relative aspect-square touch-none border-2 border-foreground/80 select-none"
        role="application"
        :aria-label="t('games.jam.board')"
        data-board
      >
        <button
          v-for="block in blocks"
          :key="block.id"
          type="button"
          class="jam-block absolute p-[3px] outline-none"
          :class="{ 'jam-dragging': drag?.id === block.id, 'jam-leaving': solved && block.id === 0 }"
          :style="blockStyle(block)"
          :aria-label="block.id === 0 ? t('games.jam.packet') : t('games.jam.block', { row: block.row + 1, column: block.col + 1 })"
          :aria-pressed="selected === block.id"
          :data-block="block.id"
          @pointerdown="grab($event, block)"
          @pointermove="pull($event, block)"
          @pointerup="drop"
          @pointercancel="drop"
          @focus="selected = block.id"
        >
          <span
            class="relative grid size-full place-items-center border-2 border-black/60 font-mono text-xs font-black shadow-[3px_3px_0_rgb(0_0_0/0.45)]"
            :class="[block.id === 0 ? 'bg-primary text-primary-foreground' : 'text-white/70', selected === block.id && !solved ? 'ring-2 ring-primary ring-offset-2 ring-offset-transparent' : '']"
            :style="block.id === 0 ? undefined : { background: SHADES[block.id % SHADES.length] }"
          >
            <template v-if="block.id === 0">PKT ▶</template>
            <span v-else class="jam-grip" :class="block.across ? 'jam-grip-across' : 'jam-grip-down'" />
          </span>
        </button>
      </div>
      <!-- The exit: a port in the board's right edge, on the packet's row. -->
      <div class="jam-exit absolute right-0 border-2 border-l-0 border-foreground/80 bg-primary/25" :style="{ top: `calc(${EXIT_ROW} * (100% / 6) + 2px)`, height: 'calc(100% / 6 - 4px)', width: 'calc(100% / 6 * 0.3 + 2px)' }" aria-hidden="true" />
    </div>
    <div class="flex items-center gap-2">
      <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold whitespace-nowrap disabled:opacity-40" :disabled="!moves || solved" data-undo @click="undo">↶ {{ t('games.undo') }}</button>
      <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold whitespace-nowrap disabled:opacity-40" :disabled="!moves || solved" data-restart @click="restart">⟲ {{ t('games.jam.restart') }}</button>
      <button v-if="!moves && !solved" type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold whitespace-nowrap hover:border-primary hover:text-primary" data-edit-board-open @click="startEditing">✎ {{ t('games.editor.build') }}</button>
      <span class="ml-auto text-right text-xs text-muted-foreground">{{ t('games.jam.controls') }}</span>
    </div>
  </div>
</template>

<style scoped>
.jam-board {
  background:
    linear-gradient(90deg, color-mix(in srgb, var(--foreground) 10%, transparent) 1px, transparent 1px) 0 0 / calc(100% / 6) 100%,
    linear-gradient(color-mix(in srgb, var(--foreground) 10%, transparent) 1px, transparent 1px) 0 0 / 100% calc(100% / 6),
    var(--card);
  box-shadow: 4px 4px 0 var(--hard-shadow);
}
.jam-block { transition: left 140ms cubic-bezier(0.2, 0.7, 0.3, 1), top 140ms cubic-bezier(0.2, 0.7, 0.3, 1); cursor: grab; }
.jam-dragging { cursor: grabbing; z-index: 2; }
.jam-leaving { transition: left 420ms cubic-bezier(0.5, 0, 0.9, 0.4); z-index: 3; }
/* Grooves across a block's length, as on a connector: they show which way it slides. */
.jam-grip { width: 40%; height: 40%; opacity: 0.5; }
.jam-grip-across { background: repeating-linear-gradient(90deg, currentColor 0 2px, transparent 2px 6px); height: 30%; }
.jam-grip-down { background: repeating-linear-gradient(0deg, currentColor 0 2px, transparent 2px 6px); width: 30%; }
@media (prefers-reduced-motion: reduce) {
  .jam-block, .jam-leaving { transition: none; }
}
</style>
