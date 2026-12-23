<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { canPlant, computerMove, N, pathLength, play, start, steps, winner, type Hedge, type Move, type Position } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `hedges|${props.level}`)

/** Yellow starts from the bottom; against the computer, which colour you play is drawn, and your pawn starts below. */
const mode = ref<Mode>()
const you: 0 | 1 = random.next() < 0.5 ? 0 : 1
const position = shallowRef<Position>(start())
const won = ref<0 | 1>()
const thinking = ref(false)
/** Planting: the hedge shown before it is planted, turned with a button. */
const planting = ref(false)
const draft = ref<Hedge>({ r: 3, c: 3, dir: 'h' })
const lastHedge = ref<Hedge>()
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const name = (player: number) => t(player === 0 ? 'games.hedges.yellow' : 'games.hedges.blue')
const banner = computed(() => {
  if (won.value !== undefined) {
    if (mode.value === 'computer') return won.value === you ? t('games.duel.youWon') : t('games.duel.computerWon')
    return t('games.duel.wins', { player: name(won.value) })
  }
  if (mode.value === 'computer') return position.value.turn === you ? t('games.duel.yourMove') : t('games.duel.thinking')
  return t('games.duel.playerMove', { player: name(position.value.turn) })
})

function move(chosen: Move) {
  position.value = play(position.value, chosen)
  planting.value = false
  if (chosen.kind === 'hedge') lastHedge.value = chosen.hedge
  sfx(chosen.kind === 'hedge' ? 'push' : 'jump')
  const done = winner(position.value)
  if (done !== undefined) {
    won.value = done
    const text = banner.value
    sfx(mode.value === 'computer' && done !== you ? 'lose' : 'win')
    timer = window.setTimeout(() => emit('finished', mode.value === 'local' ? { outcome: 'DONE', text } : { outcome: done === you ? 'WON' : 'LOST' }), 1400)
    return
  }
  computerTurn()
}

function computerTurn() {
  if (mode.value !== 'computer' || position.value.turn === you || won.value !== undefined) return
  thinking.value = true
  timer = window.setTimeout(() => {
    const started = performance.now()
    const chosen = computerMove(position.value, props.level, random)
    timer = window.setTimeout(() => {
      thinking.value = false
      move(chosen)
    }, Math.max(0, 550 - (performance.now() - started)))
  }, 60)
}

function choose(chosenMode: Mode) {
  mode.value = chosenMode
  computerTurn()
}

const canPlay = computed(() => !thinking.value && won.value === undefined && (mode.value === 'local' || position.value.turn === you))
const stepTargets = computed(() => new Set(canPlay.value && !planting.value ? steps(position.value) : []))
const draftOk = computed(() => canPlant(position.value, draft.value))
function tapCell(cell: number) {
  if (!canPlay.value) return
  if (planting.value) {
    // The hedge goes to the cell's lower right corner (kept on the field).
    const r = Math.min(7, Math.floor(cell / N))
    const c = Math.min(7, cell % N)
    const same = draft.value.r === r && draft.value.c === c
    if (same && draftOk.value) return move({ kind: 'hedge', hedge: draft.value })
    draft.value = { ...draft.value, r, c }
    sfx('click')
    return
  }
  if (stepTargets.value.has(cell)) move({ kind: 'step', to: cell })
}
function togglePlanting() {
  planting.value = !planting.value
  sfx('click')
}
function turnDraft() {
  draft.value = { ...draft.value, dir: draft.value.dir === 'h' ? 'v' : 'h' }
}

/** Your pawn starts below: against the computer as blue, the field is turned. */
const flipped = computed(() => mode.value === 'computer' && you === 1)
const CELL = 10
const GAP = 2
const STEP = CELL + GAP
const SIZE = N * STEP - GAP
const view = (cell: number) => {
  const r = Math.floor(cell / N)
  const c = cell % N
  return flipped.value ? { r: N - 1 - r, c: N - 1 - c } : { r, c }
}
const cellBox = (cell: number) => {
  const { r, c } = view(cell)
  return { x: c * STEP, y: r * STEP }
}
/** A hedge's rectangle in the grooves; flipping maps corner (r, c) to (7−r, 7−c). */
function hedgeBox(hedge: Hedge) {
  const r = flipped.value ? 7 - hedge.r : hedge.r
  const c = flipped.value ? 7 - hedge.c : hedge.c
  return hedge.dir === 'h' ? { x: c * STEP, y: r * STEP + CELL, w: CELL * 2 + GAP, h: GAP } : { x: c * STEP + CELL, y: r * STEP, w: GAP, h: CELL * 2 + GAP }
}
const cells = Array.from({ length: N * N }, (_, i) => i)
const bannerPlayer = computed(() => (won.value !== undefined ? undefined : (position.value.turn as Player)))
const goalRowView = (player: 0 | 1) => {
  const row = player === 0 ? 0 : N - 1
  return flipped.value ? N - 1 - row : row
}
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="hedges" :online="false" @choose="choose" />
  <div v-else class="mx-auto grid w-full gap-2 p-2" style="max-width: min(36rem, calc(100cqh - 10rem))" data-hedges>
    <TurnBanner :player="bannerPlayer" :text="banner" />
    <div class="flex items-center justify-between font-mono text-xs font-black">
      <span v-for="player in [0, 1] as const" :key="player" class="flex items-center gap-1" :data-left="player">
        <span class="size-3 rounded-full border-2 border-black/70" :style="{ background: PLAYER_COLORS[player] }" />
        <GameIcon v-if="mode === 'computer' && player !== you" name="bot" /><template v-else>{{ mode === 'computer' ? t('games.cards.you') : name(player) }}</template>
        <span class="whitespace-nowrap">🌿{{ position.left[player] }}</span>
        <span class="whitespace-nowrap text-muted-foreground">· {{ t('games.hedges.toGo', { steps: pathLength(position, player) }) }}</span>
      </span>
    </div>
    <svg :viewBox="`-3 -3 ${SIZE + 6} ${SIZE + 6}`" class="hedge-field w-full select-none" role="grid" :aria-label="t('games.hedges.board')">
      <rect v-for="player in [0, 1] as const" :key="`goal${player}`" x="-3" :y="goalRowView(player) * STEP - 2" :width="SIZE + 6" :height="CELL + 4" :fill="PLAYER_COLORS[player]" opacity="0.35" />
      <g v-for="cell in cells" :key="cell" :data-cell="cell" :data-step="stepTargets.has(cell) || undefined" role="button" :aria-label="t('games.hedges.cell')" @click="tapCell(cell)">
        <rect :x="cellBox(cell).x" :y="cellBox(cell).y" :width="CELL" :height="CELL" fill="#8fc46a" stroke="#4d7a32" stroke-width="0.4" :class="{ reachable: stepTargets.has(cell) }" />
        <rect v-if="stepTargets.has(cell)" :x="cellBox(cell).x + 3.5" :y="cellBox(cell).y + 3.5" width="3" height="3" :fill="PLAYER_COLORS[position.turn]" stroke="#14120c" stroke-width="0.4" />
      </g>
      <rect v-for="(hedge, i) in position.hedges" :key="`h${i}`" v-bind="{ x: hedgeBox(hedge).x - 0.4, y: hedgeBox(hedge).y - 0.4, width: hedgeBox(hedge).w + 0.8, height: hedgeBox(hedge).h + 0.8 }" fill="#6b3f17" stroke="#f0d58a" stroke-width="0.5" :class="{ planted: hedge === lastHedge }" data-hedge />
      <rect v-if="planting" v-bind="{ x: hedgeBox(draft).x - 0.4, y: hedgeBox(draft).y - 0.4, width: hedgeBox(draft).w + 0.8, height: hedgeBox(draft).h + 0.8 }" :fill="draftOk ? '#ffd23f' : '#e5484d'" stroke="#14120c" stroke-width="0.4" opacity="0.85" pointer-events="none" data-draft />
      <g v-for="player in [0, 1] as const" :key="`pawn${player}`" pointer-events="none" :data-pawn="player" :data-at="position.pawns[player]">
        <circle :cx="cellBox(position.pawns[player]).x + CELL / 2 + 0.6" :cy="cellBox(position.pawns[player]).y + CELL / 2 + 0.9" r="3.6" fill="rgba(0,0,0,0.4)" class="pawn" />
        <circle :cx="cellBox(position.pawns[player]).x + CELL / 2" :cy="cellBox(position.pawns[player]).y + CELL / 2" r="3.6" :fill="PLAYER_COLORS[player]" stroke="#14120c" stroke-width="0.7" class="pawn" />
        <circle :cx="cellBox(position.pawns[player]).x + CELL / 2 - 1.1" :cy="cellBox(position.pawns[player]).y + CELL / 2 - 1.1" r="0.9" fill="rgba(255,255,255,0.6)" class="pawn" />
      </g>
    </svg>
    <div class="flex flex-wrap items-center justify-center gap-2">
      <button type="button" class="border-2 border-foreground px-3 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" :class="planting ? 'bg-primary text-primary-foreground' : 'bg-card'" :disabled="!canPlay || position.left[position.turn] === 0" data-plant @click="togglePlanting">🌿 {{ planting ? t('games.hedges.cancel') : t('games.hedges.plant') }}</button>
      <template v-if="planting">
        <button type="button" class="border-2 border-foreground bg-card px-3 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-turn-hedge @click="turnDraft">↻ {{ t('games.hedges.turn') }}</button>
        <button type="button" class="border-2 border-foreground bg-primary px-3 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="!draftOk" data-place @click="move({ kind: 'hedge', hedge: draft })">✓ {{ t('games.hedges.place') }}</button>
      </template>
    </div>
    <p v-if="planting" class="m-0 text-center text-xs text-muted-foreground">{{ t('games.hedges.plantHint') }}</p>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="hedges" @change="mode = undefined" />
</template>

<style scoped>
.hedge-field { background: #24401a; border: 2px solid rgb(20 18 12 / 0.8); box-shadow: 4px 4px 0 var(--hard-shadow); }
.reachable { cursor: pointer; fill: #b4dd8c; }
.pawn { transition: cx 220ms ease-out, cy 220ms ease-out; }
.planted { animation: hedge-grow 260ms ease-out; transform-box: fill-box; transform-origin: center; }
@keyframes hedge-grow { from { scale: 0.2; } }
@media (prefers-reduced-motion: reduce) { .pawn { transition: none; } .planted { animation: none; } }
</style>
