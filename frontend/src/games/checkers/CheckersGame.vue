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
import CheckersBoard from './CheckersBoard.vue'
import { computerMove, legalMoves, ownerOf, play, QUIET_LIMIT, startBoard, type Move } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `checkers|${props.level}`)

/** Yellow (player 1, at the bottom) moves first; against the computer, which side you play is drawn. */
const mode = ref<Mode>()
const you = random.next() < 0.5 ? 1 : 2
const board = ref<number[]>(startBoard())
const turn = ref(1)
const last = ref<Move>()
const quiet = ref(0)
/** How it ended: the winner, or 0 for a draw. */
const result = ref<number>()
const thinking = ref(false)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const name = (player: number) => t(player === 1 ? 'games.checkers.yellow' : 'games.checkers.blue')
const banner = computed(() => {
  if (result.value !== undefined) {
    if (!result.value) return t('games.duel.draw')
    if (mode.value === 'computer') return result.value === you ? t('games.duel.youWon') : t('games.duel.computerWon')
    return t('games.duel.wins', { player: name(result.value) })
  }
  if (mode.value === 'computer') return turn.value === you ? t('games.duel.yourMove') : t('games.duel.thinking')
  return t('games.duel.playerMove', { player: name(turn.value) })
})

function move(chosen: Move) {
  if (result.value !== undefined) return
  board.value = play(board.value, chosen)
  last.value = chosen
  sfx(chosen.captures.length ? 'hit' : 'place')
  quiet.value = chosen.captures.length ? 0 : quiet.value + 1
  const next = turn.value === 1 ? 2 : 1
  if (!legalMoves(board.value, next).length) return end(turn.value)
  if (quiet.value >= QUIET_LIMIT) return end(0)
  turn.value = next
  computerTurn()
}

function end(winner: number) {
  result.value = winner
  const text = banner.value
  timer = window.setTimeout(() => emit('finished', mode.value === 'local' || !winner ? { outcome: 'DONE', text } : { outcome: winner === you ? 'WON' : 'LOST' }), 1000)
}

function computerTurn() {
  if (mode.value !== 'computer' || turn.value === you || result.value !== undefined) return
  thinking.value = true
  timer = window.setTimeout(() => {
    thinking.value = false
    const chosen = computerMove(board.value, turn.value, props.level, random)
    if (chosen) move(chosen)
  }, 500)
}

function choose(chosen: Mode) {
  mode.value = chosen
  computerTurn()
}
const canPlay = computed(() => !thinking.value && result.value === undefined && (mode.value === 'local' || turn.value === you))
const left = (player: number) => board.value.filter((piece) => ownerOf(piece) === player).length
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="checkers" @choose="choose" />
  <div
    v-else
    class="mx-auto grid w-full gap-3 p-2 transition-colors duration-300"
    style="max-width: min(46rem, calc(100cqh - 7rem))"
    :style="{ background: result !== undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turn - 1]} 14%, transparent)` }"
    data-checkers
  >
    <TurnBanner :player="result !== undefined ? undefined : ((turn - 1) as Player)" :text="banner" />
    <div class="flex justify-center gap-4 font-mono text-sm font-black">
      <span v-for="player in [1, 2]" :key="player" class="flex items-center gap-1.5" :data-left="player">
        <span class="size-4 rounded-full border-2 border-black/60" :style="{ background: PLAYER_COLORS[player - 1] }" />
        {{ left(player) }}<span v-if="mode === 'computer'" class="text-xs font-bold text-muted-foreground"><template v-if="player === you">{{ t('games.cards.you') }}</template><GameIcon v-else name="bot" /></span>
      </span>
    </div>
    <CheckersBoard :board="board" :turn="turn" :can-play="canPlay" :last="last" :flipped="mode === 'computer' && you === 2" @play="move" />
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="checkers" @change="mode = undefined" />
</template>
