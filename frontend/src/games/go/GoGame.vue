<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Mode, Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import { gameSwitch, type GameProps, type GameResult } from '../registry'
import { BLACK, BUDGET, canPlay, chooseMove, ended, guessDead, newSearch, PASS, play, score, startGame, WHITE, type GoState } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `go|${props.level}`)

/** Black moves first; against the computer, which colour you play is drawn. */
const mode = ref<Mode>()
const you = random.next() < 0.5 ? BLACK : WHITE
const size = gameSwitch('go', 'big') ? 13 : 9
// Shallow: the board is a class of typed arrays, replaced whole after each move.
const state = shallowRef<GoState>(startGame(size))
const thinking = ref(false)
/** After both passed: the stones taken as dead in the count, which a tap on a group changes. */
const dead = shallowRef<Set<number>>()
const done = ref(false)
const flash = ref<string>()
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const BANNER_COLORS = [['#14120c', '#f4f1e8'], ['#f4f1e8', '#14120c']] as const
const name = (color: number) => t(color === BLACK ? 'games.go.black' : 'games.go.white')
const counted = computed(() => (dead.value ? score(state.value, dead.value) : undefined))
const banner = computed(() => {
  if (counted.value && done.value) {
    const { winner, margin } = counted.value
    const by = t('games.go.by', { points: margin })
    if (mode.value === 'computer') return `${winner === you ? t('games.duel.youWon') : t('games.duel.computerWon')} ${by}`
    return `${t('games.duel.wins', { player: name(winner) })} ${by}`
  }
  if (dead.value) return t('games.go.counting')
  const passed = state.value.last === PASS ? `${t('games.go.passed', { player: name(3 - state.value.toMove) })} ` : ''
  if (mode.value === 'computer') return passed + (state.value.toMove === you ? t('games.duel.yourMove') : t('games.duel.thinking'))
  return passed + t('games.duel.playerMove', { player: name(state.value.toMove) })
})

function move(p: number) {
  const next = play(state.value, p)
  if (!next) {
    flash.value = t('games.go.notAllowed')
    sfx('wrong')
    timer = window.setTimeout(() => (flash.value = undefined), 1400)
    return
  }
  const taken = next.board.captured[state.value.toMove]! - state.value.board.captured[state.value.toMove]!
  state.value = next
  flash.value = undefined
  sfx(p === PASS ? 'click' : taken ? 'hit' : 'place')
  if (ended(next)) {
    dead.value = guessDead(next, random)
    return
  }
  computerTurn()
}

function computerTurn() {
  if (mode.value !== 'computer' || state.value.toMove === you || ended(state.value)) return
  thinking.value = true
  const search = newSearch(state.value, random)
  const budget = BUDGET[props.level]
  const started = performance.now()
  const slice = () => {
    search.run(25, budget.playouts - search.playouts)
    if (search.candidates.length && search.playouts < budget.playouts && performance.now() - started < budget.ms) {
      timer = window.setTimeout(slice, 0)
      return
    }
    const chosen = chooseMove(state.value, search, props.level, random)
    timer = window.setTimeout(() => {
      thinking.value = false
      move(chosen)
    }, Math.max(0, 500 - (performance.now() - started)))
  }
  timer = window.setTimeout(slice, 30)
}

function choose(chosen: Mode) {
  mode.value = chosen
  computerTurn()
}

function tap(p: number) {
  if (dead.value && !done.value) {
    if (!state.value.board.cells[p]) return
    const group = state.value.board.group(p)
    const next = new Set(dead.value)
    const isDead = next.has(p)
    for (const stone of group) isDead ? next.delete(stone) : next.add(stone)
    dead.value = next
    sfx('click')
    return
  }
  if (!playable.value || state.value.board.cells[p]) return
  move(p)
}

/** Ends the count as marked; in a game against the computer, also the game. */
function confirmCount() {
  done.value = true
  const { winner, black, white } = counted.value!
  const text = banner.value
  sfx(mode.value === 'computer' && winner !== you ? 'lose' : 'win')
  timer = window.setTimeout(() => emit('finished', mode.value === 'local' ? { outcome: 'DONE', text } : { outcome: winner === you ? 'WON' : 'LOST', score: Math.floor(you === BLACK ? black : white) }), 1600)
}

/** Back to playing from the count: both passed too soon, a group still in question. */
function playOn() {
  dead.value = undefined
  state.value = { ...state.value, passes: 0 }
  computerTurn()
}

const playable = computed(() => !thinking.value && !dead.value && (mode.value === 'local' || state.value.toMove === you))
const bannerPlayer = computed(() => (done.value || dead.value ? undefined : ((state.value.toMove - 1) as Player)))

const CELL = 10
const MARGIN = 8
const extent = MARGIN * 2 + CELL * (size - 1)
const x = (p: number) => MARGIN + CELL * state.value.board.colOf(p)
const y = (p: number) => MARGIN + CELL * state.value.board.rowOf(p)
const points = state.value.board.points()
const STARS: Record<number, number[]> = { 9: [2, 4, 6], 13: [3, 6, 9] }
const stars = computed(() =>
  STARS[size]!.flatMap(r => STARS[size]!.map(c => ({ r, c }))).filter(({ r, c }) => size === 13 || (r !== 4 && c !== 4) || (r === 4 && c === 4)),
)
/** Which points show a hint dot for the next stone: free and allowed. */
const hover = ref<number>()
const hoverOk = computed(() => hover.value !== undefined && playable.value && canPlay(state.value, hover.value))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="go" :online="false" @choose="choose" />
  <div v-else class="mx-auto grid w-full gap-2 p-2" style="max-width: min(46rem, calc(100cqh - 9rem))" data-go>
    <TurnBanner :player="bannerPlayer" :text="flash ?? banner" :colors="BANNER_COLORS" />
    <div class="flex items-center justify-between gap-2 font-mono text-xs font-black">
      <span v-for="color in [BLACK, WHITE]" :key="color" class="flex items-center gap-1.5" :data-captures="color">
        <span class="size-4 rounded-full border-2 border-black/70" :style="{ background: color === BLACK ? '#14120c' : '#f4f1e8' }" />
        {{ name(color) }}<span v-if="mode === 'computer'" class="text-muted-foreground"><template v-if="color === you">{{ t('games.cards.you') }}</template><GameIcon v-else name="bot" /></span>
        <span class="text-muted-foreground">· {{ t('games.go.captured', { count: state.board.captured[color] }) }}</span>
        <span v-if="counted" class="text-primary" :data-points="color">· {{ color === BLACK ? counted.black : counted.white }}</span>
      </span>
    </div>
    <svg :viewBox="`0 0 ${extent} ${extent}`" class="go-board aspect-square w-full select-none" role="grid" :aria-label="t('games.go.board')" @pointerleave="hover = undefined">
      <rect x="0" y="0" :width="extent" :height="extent" fill="#dcb46a" />
      <g stroke="#3a2a12" stroke-width="0.35">
        <line v-for="i in size" :key="`h${i}`" :x1="MARGIN" :x2="extent - MARGIN" :y1="MARGIN + CELL * (i - 1)" :y2="MARGIN + CELL * (i - 1)" />
        <line v-for="i in size" :key="`v${i}`" :y1="MARGIN" :y2="extent - MARGIN" :x1="MARGIN + CELL * (i - 1)" :x2="MARGIN + CELL * (i - 1)" />
      </g>
      <rect v-for="star in stars" :key="`${star.r}-${star.c}`" :x="MARGIN + CELL * star.c - 0.9" :y="MARGIN + CELL * star.r - 0.9" width="1.8" height="1.8" fill="#3a2a12" />
      <g v-for="p in points" :key="p" :data-point="p" :data-stone="state.board.cells[p] || undefined" :data-dead="dead?.has(p) || undefined" role="button" :aria-label="state.board.cells[p] ? name(state.board.cells[p]!) : t('games.go.point', { row: state.board.rowOf(p) + 1, col: state.board.colOf(p) + 1 })" @click="tap(p)" @pointerenter="hover = p">
        <rect :x="x(p) - CELL / 2" :y="y(p) - CELL / 2" :width="CELL" :height="CELL" fill="transparent" />
        <template v-if="state.board.cells[p]">
          <circle :cx="x(p) + 0.5" :cy="y(p) + 0.7" r="4.6" fill="rgba(0,0,0,0.35)" :opacity="dead?.has(p) ? 0.3 : 1" />
          <circle :cx="x(p)" :cy="y(p)" r="4.6" :fill="state.board.cells[p] === BLACK ? '#1b1a17' : '#f4f1e8'" stroke="#14120c" stroke-width="0.5" :opacity="dead?.has(p) ? 0.35 : 1" :class="{ dropped: p === state.last }" />
          <circle :cx="x(p) - 1.4" :cy="y(p) - 1.4" r="1.2" :fill="state.board.cells[p] === BLACK ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.9)'" :opacity="dead?.has(p) ? 0.35 : 1" />
          <rect v-if="p === state.last && !dead" :x="x(p) - 1.3" :y="y(p) - 1.3" width="2.6" height="2.6" :fill="state.board.cells[p] === BLACK ? '#ffd23f' : '#d6402f'" />
        </template>
        <rect
          v-if="counted && (!state.board.cells[p] || dead?.has(p)) && counted.owner[p]"
          :x="x(p) - 1.6"
          :y="y(p) - 1.6"
          width="3.2"
          height="3.2"
          :fill="counted.owner[p] === BLACK ? '#14120c' : '#f4f1e8'"
          stroke="#14120c"
          stroke-width="0.3"
          :data-owner="counted.owner[p]"
        />
        <circle v-if="hover === p && hoverOk && !state.board.cells[p]" :cx="x(p)" :cy="y(p)" r="4.2" :fill="state.toMove === BLACK ? '#1b1a17' : '#f4f1e8'" opacity="0.4" pointer-events="none" />
      </g>
    </svg>
    <div class="flex flex-wrap justify-center gap-2">
      <template v-if="dead && !done">
        <p class="m-0 w-full text-center text-xs text-muted-foreground">{{ t('games.go.countHint') }}</p>
        <button type="button" class="border-2 border-foreground/80 bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-count @click="confirmCount">{{ t('games.go.count') }}</button>
        <button type="button" class="border-2 border-foreground/80 bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-play-on @click="playOn">{{ t('games.go.playOn') }}</button>
      </template>
      <button v-else-if="!done" type="button" class="border-2 border-foreground/80 bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="!playable" data-pass @click="move(PASS)">{{ t('games.go.pass') }}</button>
    </div>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="go" @change="mode = undefined" />
</template>

<style scoped>
.go-board { border: 2px solid rgb(20 18 12 / 0.8); box-shadow: 4px 4px 0 var(--hard-shadow); }
.dropped { animation: go-drop 200ms cubic-bezier(0.2, 0.8, 0.3, 1.3); transform-box: fill-box; transform-origin: center; }
@keyframes go-drop { from { scale: 1.5; opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .dropped { animation: none; } }
</style>
