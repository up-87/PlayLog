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
import MillBoard from './MillBoard.vue'
import { computerMove, outcome, phaseOf, piecesOf, play, start, type Move, type Position } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `mill|${props.level}`)

/** Yellow (player 1) places first; against the computer, which colour you play is drawn. */
const mode = ref<Mode>()
const you = random.next() < 0.5 ? 1 : 2
const position = ref<Position>(start())
const last = ref<Move>()
const result = ref<number>()
const thinking = ref(false)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const name = (player: number) => t(player === 1 ? 'games.mill.yellow' : 'games.mill.blue')
const banner = computed(() => {
  if (result.value !== undefined) {
    if (!result.value) return t('games.duel.draw')
    if (mode.value === 'computer') return result.value === you ? t('games.duel.youWon') : t('games.duel.computerWon')
    return t('games.duel.wins', { player: name(result.value) })
  }
  const phase = t(`games.mill.phase.${phaseOf(position.value, position.value.turn)}`)
  if (mode.value === 'computer') return position.value.turn === you ? `${t('games.duel.yourMove')} · ${phase}` : t('games.duel.thinking')
  return `${t('games.duel.playerMove', { player: name(position.value.turn) })} · ${phase}`
})

function move(chosen: Move) {
  if (result.value !== undefined) return
  position.value = play(position.value, chosen)
  last.value = chosen
  sfx(chosen.remove !== undefined ? 'hit' : 'place')
  const ended = outcome(position.value)
  if (ended !== undefined) {
    result.value = ended
    const text = banner.value
    timer = window.setTimeout(() => emit('finished', mode.value === 'local' || !ended ? { outcome: 'DONE', text } : { outcome: ended === you ? 'WON' : 'LOST' }), 1000)
    return
  }
  computerTurn()
}

function computerTurn() {
  if (mode.value !== 'computer' || position.value.turn === you || result.value !== undefined) return
  thinking.value = true
  timer = window.setTimeout(() => {
    thinking.value = false
    const chosen = computerMove(position.value, props.level, random)
    if (chosen) move(chosen)
  }, 550)
}

function choose(chosen: Mode) {
  mode.value = chosen
  computerTurn()
}
const canPlay = computed(() => !thinking.value && result.value === undefined && (mode.value === 'local' || position.value.turn === you))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="mill" @choose="choose" />
  <div
    v-else
    class="mx-auto grid w-full gap-2 p-2 transition-colors duration-300"
    style="max-width: min(46rem, calc(100cqh - 9rem))"
    :style="{ background: result !== undefined ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[position.turn - 1]} 14%, transparent)` }"
    data-mill
  >
    <TurnBanner :player="result !== undefined ? undefined : ((position.turn - 1) as Player)" :text="banner" />
    <div class="flex justify-center gap-4 font-mono text-sm font-black">
      <span v-for="player in [1, 2]" :key="player" class="flex items-center gap-1.5" :data-pieces="player">
        <span class="size-4 rounded-full border-2 border-black/60" :style="{ background: PLAYER_COLORS[player - 1] }" />
        {{ piecesOf(position, player) }}<span v-if="mode === 'computer'" class="text-xs font-bold text-muted-foreground"><template v-if="player === you">{{ t('games.cards.you') }}</template><GameIcon v-else name="bot" /></span>
      </span>
    </div>
    <MillBoard :position="position" :can-play="canPlay" :last="last" @play="move" />
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="mill" @change="mode = undefined" />
</template>
