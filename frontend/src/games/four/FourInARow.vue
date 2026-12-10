<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, other, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { COLS, computerMove, emptyBoard, full, landing, winner } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `four|${props.level}`)

const mode = ref<Mode>()
const board = ref<number[]>(emptyBoard())
/** Player 0 drops chips of 1, player 1 of 2; against the computer, you are player 0. */
const turn = ref<Player>(0)
const last = ref<number>()
const won = ref<{ player: number; cells: number[] }>()
const over = ref(false)
const thinking = ref(false)
const hover = ref<number>()
let timer: number | undefined

const name = (player: Player) => t(player === 0 ? 'games.duel.player1' : 'games.duel.player2')
const banner = computed(() => {
  if (over.value) return won.value ? (mode.value === 'local' ? t('games.duel.wins', { player: name((won.value.player - 1) as Player) }) : won.value.player === 1 ? t('games.duel.youWon') : t('games.duel.computerWon')) : t('games.duel.draw')
  if (mode.value === 'computer') return turn.value === 0 ? t('games.duel.yourMove') : t('games.duel.thinking')
  return t('games.duel.playerMove', { player: name(turn.value) })
})
const yourTurn = computed(() => !over.value && (mode.value === 'local' || turn.value === 0))

function drop(col: number) {
  const row = landing(board.value, col)
  if (row < 0 || over.value) return
  const cell = row * COLS + col
  board.value = board.value.map((value, index) => index === cell ? turn.value + 1 : value)
  last.value = cell
  const line = winner(board.value)
  if (line || full(board.value)) return end(line)
  turn.value = other(turn.value)
  if (mode.value === 'computer' && turn.value === 1) {
    thinking.value = true
    // Shown thinking a moment, and the chip landed, before it answers.
    timer = window.setTimeout(() => {
      thinking.value = false
      drop(computerMove(board.value, 2, props.level, random))
    }, 450)
  }
}

function play(col: number) {
  if (yourTurn.value && !thinking.value) drop(col)
}

function end(line?: { player: number; cells: number[] }) {
  won.value = line
  over.value = true
  window.setTimeout(() => {
    if (mode.value === 'local') {
      emit('finished', { outcome: 'DONE', text: line ? t('games.duel.wins', { player: name((line.player - 1) as Player) }) : t('games.duel.draw') })
    } else {
      emit('finished', { outcome: !line ? 'DONE' : line.player === 1 ? 'WON' : 'LOST', text: line ? undefined : t('games.duel.draw') })
    }
  }, 700)
}

function onKey(event: KeyboardEvent) {
  if (!mode.value || event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
  const col = Number(event.key) - 1
  if (col >= 0 && col < COLS) play(col)
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="four" @choose="mode = $event" />
  <div
    v-else
    class="four mx-auto grid w-full gap-3 p-2 transition-colors duration-300"
    style="max-width: min(30rem, calc((100cqh - 6rem) * 7 / 6))"
    :style="{ background: over ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turn]} 14%, transparent)` }"
    data-four
  >
    <TurnBanner :player="over ? undefined : turn" :text="banner" />
    <div class="four-board relative grid aspect-[7/6] w-full grid-cols-7 border-2 border-foreground/80 select-none" role="grid" :aria-label="t('games.four.board')" @pointerleave="hover = undefined">
      <button
        v-for="col in COLS"
        :key="col"
        type="button"
        class="relative z-10 h-full"
        :style="{ gridColumn: col, gridRow: '1 / span 6' }"
        :aria-label="t('games.four.column', { column: col })"
        :disabled="!yourTurn || thinking || landing(board, col - 1) < 0"
        :data-column="col - 1"
        @pointerenter="hover = col - 1"
        @click="play(col - 1)"
      />
      <span
        v-for="(value, cell) in board"
        :key="cell"
        class="four-cell relative grid place-items-center"
        :style="{ gridColumn: (cell % COLS) + 1, gridRow: Math.floor(cell / COLS) + 1 }"
      >
        <span
          v-if="value"
          :key="`chip-${cell}`"
          class="four-chip absolute inset-[12%] border-2 border-black/60"
          :class="{ 'four-falling': cell === last, 'four-won': won?.cells.includes(cell) }"
          :style="{ background: PLAYER_COLORS[value - 1], '--fall': `${-(Math.floor(cell / COLS) + 1) * 100}%` }"
          :data-chip="value"
        />
        <span
          v-else-if="hover !== undefined && yourTurn && !thinking && cell === landing(board, hover) * COLS + hover"
          class="absolute inset-[12%] border-2 border-dashed border-foreground/50"
          :style="{ background: `color-mix(in srgb, ${PLAYER_COLORS[turn]} 30%, transparent)` }"
        />
      </span>
    </div>
    <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.four.controls') }}</p>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="four" @change="mode = undefined" />
</template>

<style scoped>
.four { outline: none; }
.four-board {
  grid-template-rows: repeat(6, 1fr);
  background: #1c2733;
  box-shadow: 4px 4px 0 var(--hard-shadow);
}
.four-cell::before { content: ''; position: absolute; inset: 12%; background: rgb(0 0 0 / 0.45); box-shadow: inset 2px 2px 0 rgb(0 0 0 / 0.5); }
.four-chip { box-shadow: inset -3px -3px 0 rgb(0 0 0 / 0.25), inset 3px 3px 0 rgb(255 255 255 / 0.35); }
.four-falling { animation: four-fall 380ms cubic-bezier(0.5, 0, 0.75, 0) both, four-land 160ms 380ms ease-out; }
.four-won { animation: four-glow 700ms 400ms ease-in-out infinite alternate; }
@keyframes four-fall { from { transform: translateY(calc(var(--fall) * 1.3)); } }
@keyframes four-land { 50% { transform: translateY(-6%) scaleY(0.92); } }
@keyframes four-glow { to { outline: 3px solid var(--foreground); outline-offset: 2px; } }
@media (prefers-reduced-motion: reduce) {
  .four-falling, .four-won { animation: none; }
}
</style>
