<script setup lang="ts">
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, other, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { computerMove, free, winner } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `ttt|${props.level}`)

/** Against the computer you are X (player 0); who starts is drawn. */
const mode = ref<Mode>()
const board = ref<number[]>(new Array(9).fill(0))
const turn = ref<Player>(random.next() < 0.5 ? 0 : 1)
const won = ref<{ player: number; cells: readonly number[] }>()
const over = ref(false)
const thinking = ref(false)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const name = (player: Player) => t(player === 0 ? 'games.ttt.x' : 'games.ttt.o')
const banner = computed(() => {
  if (over.value) {
    if (!won.value) return t('games.duel.draw')
    if (mode.value === 'computer') return won.value.player === 1 ? t('games.duel.youWon') : t('games.duel.computerWon')
    return t('games.duel.wins', { player: name((won.value.player - 1) as Player) })
  }
  if (mode.value === 'computer') return turn.value === 0 ? t('games.duel.yourMove') : t('games.duel.thinking')
  return t('games.duel.playerMove', { player: name(turn.value) })
})

function mark(cell: number) {
  if (over.value || board.value[cell]) return
  board.value = board.value.map((value, index) => index === cell ? turn.value + 1 : value)
  sfx('place')
  const line = winner(board.value)
  if (line || !free(board.value).length) {
    won.value = line
    over.value = true
    const text = banner.value
    window.setTimeout(() => emit('finished', mode.value === 'local' || !line ? { outcome: 'DONE', text } : { outcome: line.player === 1 ? 'WON' : 'LOST' }), 700)
    return
  }
  turn.value = other(turn.value)
  computerTurn()
}

/** Against the computer, on its turn: it moves after a moment. */
function computerTurn() {
  if (mode.value === 'computer' && turn.value === 1) {
    thinking.value = true
    timer = window.setTimeout(() => {
      thinking.value = false
      mark(computerMove(board.value, 2, props.level, random))
    }, 450)
  }
}

function choose(chosen: Mode) {
  mode.value = chosen
  computerTurn()
}

function tap(cell: number) {
  if (!thinking.value && (mode.value === 'local' || turn.value === 0)) mark(cell)
}
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="ttt" @choose="choose" />
  <div
    v-else
    class="mx-auto grid w-full gap-3 p-2 transition-colors duration-300"
    style="max-width: min(46rem, calc(100cqh - 5rem))"
    :style="{ background: over ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turn]} 14%, transparent)` }"
    data-ttt
  >
    <TurnBanner :player="over ? undefined : turn" :text="banner" />
    <div class="ttt-board grid aspect-square w-full grid-cols-3 grid-rows-3 gap-2 border-2 border-foreground/80 bg-foreground/80 p-2 select-none" role="grid" :aria-label="t('games.ttt.board')">
      <button
        v-for="(value, cell) in board"
        :key="cell"
        type="button"
        class="relative min-h-0 min-w-0 bg-card"
        :class="{ 'ttt-won': won?.cells.includes(cell) }"
        :disabled="over || !!value || thinking || (mode === 'computer' && turn === 1)"
        :aria-label="value ? name((value - 1) as Player) : t('games.ttt.cell', { cell: cell + 1 })"
        :data-cell="cell"
        :data-mark="value || undefined"
        @click="tap(cell)"
      >
        <svg v-if="value === 1" viewBox="0 0 10 10" class="ttt-mark absolute inset-[15%] size-[70%]" shape-rendering="crispEdges" aria-hidden="true">
          <path d="M0 0h2v1h1v1h1v1h2v-1h1v-1h1v-1h2v2h-1v1h-1v1h-1v2h1v1h1v1h1v2h-2v-1h-1v-1h-1v-1h-2v1h-1v1h-1v1h-2v-2h1v-1h1v-1h1v-2h-1v-1h-1v-1h-1z" :fill="PLAYER_COLORS[0]" stroke="#14120c" stroke-width="0.5" />
        </svg>
        <svg v-else-if="value === 2" viewBox="0 0 10 10" class="ttt-mark absolute inset-[15%] size-[70%]" shape-rendering="crispEdges" aria-hidden="true">
          <path d="M3 0h4v1h2v2h1v4h-1v2h-2v1h-4v-1h-2v-2h-1v-4h1v-2h2zM4 3v1h-1v2h1v1h2v-1h1v-2h-1v-1z" fill-rule="evenodd" :fill="PLAYER_COLORS[1]" stroke="#14120c" stroke-width="0.5" />
        </svg>
      </button>
    </div>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="ttt" @change="mode = undefined" />
</template>

<style scoped>
.ttt-board { box-shadow: 4px 4px 0 var(--hard-shadow); }
.ttt-mark { animation: ttt-in 200ms cubic-bezier(0.2, 0.8, 0.3, 1.3); }
.ttt-won { animation: ttt-blink 600ms 300ms ease-in-out infinite alternate; }
@keyframes ttt-in { from { transform: scale(0.2) rotate(-20deg); opacity: 0; } }
@keyframes ttt-blink { to { background: color-mix(in srgb, var(--primary) 45%, var(--card)); } }
@media (prefers-reduced-motion: reduce) {
  .ttt-mark, .ttt-won { animation: none; }
}
</style>
