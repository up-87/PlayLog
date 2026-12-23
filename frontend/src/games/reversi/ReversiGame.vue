<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import ReversiBoard from './ReversiBoard.vue'
import { computerMove, count, nextPlayer, play, startBoard, winner } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `reversi|${props.level}`)

/** Yellow (disc 1) moves first; against the computer, which colour you play is drawn. */
const mode = ref<Mode>()
const you = random.next() < 0.5 ? 1 : 2
const board = ref<number[]>(startBoard())
const turn = ref<number | undefined>(1)
const last = ref<number>()
const passed = ref(false)
const thinking = ref(false)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const name = (disc: number) => t(disc === 1 ? 'games.reversi.yellow' : 'games.reversi.blue')
const over = computed(() => turn.value === undefined)
const banner = computed(() => {
  if (over.value) {
    const won = winner(board.value)
    if (!won) return t('games.duel.draw')
    if (mode.value === 'computer') return won === you ? t('games.duel.youWon') : t('games.duel.computerWon')
    return t('games.duel.wins', { player: name(won) })
  }
  const prefix = passed.value ? `${t('games.reversi.passed')} ` : ''
  if (mode.value === 'computer') return prefix + (turn.value === you ? t('games.duel.yourMove') : t('games.duel.thinking'))
  return prefix + t('games.duel.playerMove', { player: name(turn.value!) })
})

function place(cell: number) {
  if (turn.value === undefined) return
  const player = turn.value
  board.value = play(board.value, player, cell)
  last.value = cell
  sfx('place')
  const next = nextPlayer(board.value, player)
  passed.value = next === player
  turn.value = next
  if (next === undefined) {
    const won = winner(board.value)
    const text = banner.value
    timer = window.setTimeout(() => emit('finished', mode.value === 'local' || !won ? { outcome: 'DONE', text } : { outcome: won === you ? 'WON' : 'LOST', score: count(board.value, you) }), 1200)
    return
  }
  computerTurn()
}

function computerTurn() {
  if (mode.value !== 'computer' || turn.value === you || turn.value === undefined) return
  thinking.value = true
  timer = window.setTimeout(() => {
    thinking.value = false
    place(computerMove(board.value, turn.value!, props.level, random))
  }, 600)
}

function choose(chosen: Mode) {
  mode.value = chosen
  computerTurn()
}
const canPlay = computed(() => !thinking.value && !over.value && (mode.value === 'local' || turn.value === you))
const bannerPlayer = computed(() => (over.value ? undefined : ((turn.value! - 1) as Player)))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="reversi" @choose="choose" />
  <div
    v-else
    class="mx-auto grid w-full gap-3 p-2 transition-colors duration-300"
    style="max-width: min(46rem, calc(100cqh - 7rem))"
    :style="{ background: over ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turn! - 1]} 14%, transparent)` }"
    data-reversi
  >
    <TurnBanner :player="bannerPlayer" :text="banner" />
    <div class="flex justify-center gap-4 font-mono text-sm font-black">
      <span v-for="disc in [1, 2]" :key="disc" class="flex items-center gap-1.5" :data-count="disc">
        <span class="size-4 rounded-full border-2 border-black/60" :style="{ background: PLAYER_COLORS[disc - 1] }" />
        {{ count(board, disc) }}<span v-if="mode === 'computer'" class="text-xs font-bold text-muted-foreground"><template v-if="disc === you">{{ t('games.cards.you') }}</template><GameIcon v-else name="bot" /></span>
      </span>
    </div>
    <ReversiBoard :board="board" :turn="turn" :can-play="canPlay" :last="last" @play="place" />
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="reversi" @change="mode = undefined" />
</template>
