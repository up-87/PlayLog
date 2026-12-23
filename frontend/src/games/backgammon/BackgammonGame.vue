<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, type Mode } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { reducedMotion } from '../controls'
import { Random } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import BackgammonBoard from './BackgammonBoard.vue'
import { applyStep, computerPlay, diceOf, legalSteps, openingRoll, outcome, pips, playTurn, roll, start, type Player, type Position, type Step } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()
const random = new Random(props.seed, `backgammon|${props.level}`)

/** Yellow (player 1) opens with the first roll; against the computer, which colour you play is drawn. */
const mode = ref<Mode>()
const you: Player = random.next() < 0.5 ? 1 : 2
const opening = openingRoll(random)
/** The position the turn began at, the roll, and the dice played of it so far. */
const turnStart = ref<Position>(start(1))
const dice = ref<[number, number]>(opening.roll)
const done = ref<Step[]>([])
const marks = ref<number[]>([])
const rolling = ref(false)
const blocked = ref(false)
const result = ref<{ winner: Player; points: 1 | 2 | 3 }>()
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

/** Waits [ms], longer while the game is on hold behind its title. */
function later(ms: number, then: () => void) {
  timer = window.setTimeout(() => (paused.value ? later(200, then) : then()), ms)
}

const position = computed(() => done.value.reduce(applyStep, turnStart.value))
const allDice = computed(() => diceOf(dice.value))
const legal = computed(() => (result.value || rolling.value ? [] : legalSteps(turnStart.value, dice.value, done.value)))
const humanTurn = computed(() => mode.value === 'local' || turnStart.value.turn === you)
const finishedTurn = computed(() => !result.value && !rolling.value && !blocked.value && humanTurn.value && done.value.length > 0 && !legal.value.length)
const bottom = computed<Player>(() => (mode.value === 'computer' ? you : 1))

const name = (player: Player) => t(player === 1 ? 'games.backgammon.yellow' : 'games.backgammon.blue')
const banner = computed(() => {
  if (result.value) {
    const how = t(`games.backgammon.win.${result.value.points}`)
    if (mode.value === 'computer') return `${result.value.winner === you ? t('games.duel.youWon') : t('games.duel.computerWon')} ${how}`
    return `${t('games.duel.wins', { player: name(result.value.winner) })} ${how}`
  }
  const turn = turnStart.value.turn
  if (blocked.value) return t('games.backgammon.noMove', { player: mode.value === 'computer' ? (turn === you ? t('games.cards.you') : '🤖') : name(turn) })
  if (mode.value === 'computer' && turn !== you) return t('games.duel.thinking')
  const whose = mode.value === 'computer' ? t('games.duel.yourMove') : t('games.duel.playerMove', { player: name(turn) })
  return finishedTurn.value ? `${whose} · ${t('games.backgammon.confirm')}` : whose
})

function step(chosen: Step) {
  if (!humanTurn.value) return
  done.value = [...done.value, chosen]
  sfx('place')
  if (outcome(position.value)) endTurn()
}

function undo() {
  done.value = done.value.slice(0, -1)
}

function endTurn() {
  const after = playTurn(turnStart.value, done.value)
  marks.value = done.value.flatMap(each => [each.from, each.to]).filter(point => point >= 0 && point < 24)
  const ended = outcome(after)
  turnStart.value = after
  done.value = []
  if (ended) {
    result.value = ended
    const text = banner.value
    later(1200, () => emit('finished', mode.value === 'local' ? { outcome: 'DONE', text } : { outcome: ended.winner === you ? 'WON' : 'LOST', text }))
    return
  }
  nextRoll()
}

function nextRoll() {
  rolling.value = true
  dice.value = roll(random)
  sfx('flip')
  later(reducedMotion() ? 150 : 550, () => {
    rolling.value = false
    beginTurn()
  })
}

/** With the dice down: a turn with nothing to play passes; the computer plays its moves one by one. */
function beginTurn() {
  if (!legalSteps(turnStart.value, dice.value, []).length) {
    blocked.value = true
    later(1400, () => {
      blocked.value = false
      endTurn()
    })
    return
  }
  if (mode.value !== 'computer' || turnStart.value.turn === you) return
  const chosen = computerPlay(turnStart.value, dice.value, props.level, random)
  const playNext = (index: number) => {
    if (index >= chosen.length) return later(350, endTurn)
    later(index ? 480 : 650, () => {
      done.value = [...done.value, chosen[index]!]
      playNext(index + 1)
    })
  }
  playNext(0)
}

function choose(chosen: Mode) {
  mode.value = chosen
  beginTurn()
}
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="backgammon" @choose="choose" />
  <div
    v-else
    class="mx-auto grid w-full gap-2 p-2 transition-colors duration-300"
    style="max-width: min(46rem, calc((100cqh - 10rem) * 1.3))"
    :style="{ background: result ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turnStart.turn - 1]} 14%, transparent)` }"
    data-backgammon
  >
    <TurnBanner :player="result ? undefined : ((turnStart.turn - 1) as 0 | 1)" :text="banner" />
    <div class="flex items-center justify-center gap-4 font-mono text-sm font-black">
      <span v-for="player in ([1, 2] as const)" :key="player" class="flex items-center gap-1.5" :data-pips="player">
        <span class="size-4 rounded-full border-2 border-black/60" :style="{ background: PLAYER_COLORS[player - 1] }" />
        {{ t('games.backgammon.pips', { count: pips(position, player) }) }}<span v-if="mode === 'computer'" class="text-xs font-bold text-muted-foreground"><template v-if="player === you">{{ t('games.cards.you') }}</template><GameIcon v-else name="bot" /></span>
      </span>
    </div>
    <BackgammonBoard :position="position" :bottom="bottom" :steps="humanTurn ? legal : []" :dice="allDice" :used="done.length" :marks="marks" :rolling="rolling" @step="step" />
    <div class="flex min-h-10 justify-center gap-2">
      <button v-if="humanTurn && done.length && !result" type="button" class="border-2 border-foreground/80 bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-undo @click="undo">↶ {{ t('games.undo') }}</button>
      <button v-if="finishedTurn" type="button" class="border-2 border-foreground/80 bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-done @click="endTurn">✓ {{ t('games.backgammon.done') }}</button>
    </div>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="backgammon" @change="mode = undefined" />
</template>
