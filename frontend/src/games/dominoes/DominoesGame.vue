<script setup lang="ts">
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import { gameSwitch, type GameProps, type GameResult } from '../registry'
import DominoTile from './DominoTile.vue'
import { computerPlay, deal, draw, ends, isDouble, lay, mustDraw, pass, pips, playsOf, roundOver, same, sidesFor, TARGET, type Play, type Round, type Side, type Tile } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `dominoes|${props.level}`)
const block = gameSwitch('dominoes', 'block')

const mode = ref<Mode>()
/** Against the computer you are seat 0; two on one device, each in turn holds the device. */
const round = shallowRef<Round>(deal(random, block))
const scores = ref<[number, number]>([0, 0])
const result = ref<ReturnType<typeof roundOver>>()
const chosen = ref<Tile>()
/** Two on one device: the tiles stay hidden until the one whose turn it is asks to see them. */
const curtain = ref(false)
const notes = ref<[string | undefined, string | undefined]>([undefined, undefined])
const busy = ref(false)
let timer: number | undefined
let noteTimers: number[] = []
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  noteTimers.forEach(window.clearTimeout)
})

const viewer = computed<0 | 1>(() => (mode.value === 'local' ? round.value.turn : 0))
const name = (seat: number) => (mode.value === 'computer' ? (seat === 0 ? t('games.dominoes.you') : t('games.dominoes.computer')) : t(seat === 0 ? 'games.duel.player1' : 'games.duel.player2'))
const matchOver = computed(() => scores.value[0] >= TARGET || scores.value[1] >= TARGET)
const banner = computed(() => {
  if (result.value) {
    const { winner, points, blocked } = result.value
    if (matchOver.value) {
      const won = scores.value[0] >= TARGET ? 0 : 1
      return mode.value === 'computer' ? (won === 0 ? t('games.duel.youWon') : t('games.duel.computerWon')) : t('games.duel.wins', { player: name(won) })
    }
    if (winner === undefined) return t('games.dominoes.drawnRound')
    return t(blocked ? 'games.dominoes.blockedRound' : 'games.dominoes.wonRound', { player: name(winner), points })
  }
  if (mode.value === 'computer') return round.value.turn === 0 ? t('games.duel.yourMove') : t('games.duel.thinking')
  return t('games.duel.playerMove', { player: name(round.value.turn) })
})

function note(seat: 0 | 1, text: string) {
  notes.value[seat] = text
  noteTimers.push(window.setTimeout(() => (notes.value[seat] = undefined), 1800))
}

/** After every move: the round's end, or the next turn. */
function after(next: Round) {
  round.value = next
  chosen.value = undefined
  const over = roundOver(next)
  if (over) {
    result.value = over
    if (over.winner !== undefined) scores.value[over.winner] += over.points
    sfx(over.winner === undefined ? 'over' : mode.value === 'computer' && over.winner === 1 ? 'lose' : 'clear')
    if (matchOver.value) {
      const won = scores.value[0] >= TARGET ? 0 : 1
      const text = banner.value
      timer = window.setTimeout(() => emit('finished', mode.value === 'local' ? { outcome: 'DONE', text } : { outcome: won === 0 ? 'WON' : 'LOST', score: scores.value[0] }), 2600)
    }
    return
  }
  if (mode.value === 'local') curtain.value = true
  computerTurn()
}

function play(chosenPlay: Play) {
  sfx('place')
  after(lay(round.value, chosenPlay))
}

function drawOne() {
  const seat = round.value.turn
  const next = draw(round.value)
  round.value = next
  sfx('flip')
  note(seat, t('games.dominoes.drew'))
}

function passTurn() {
  const seat = round.value.turn
  note(seat, t('games.dominoes.passed'))
  sfx('wrong')
  after(pass(round.value))
}

function computerTurn() {
  if (mode.value !== 'computer' || round.value.turn !== 1 || result.value) return
  busy.value = true
  const step = () => {
    const chosenPlay = computerPlay(round.value, props.level, random)
    if (chosenPlay) {
      busy.value = false
      return play(chosenPlay)
    }
    if (mustDraw(round.value)) {
      drawOne()
      timer = window.setTimeout(step, 420)
      return
    }
    busy.value = false
    passTurn()
  }
  timer = window.setTimeout(step, 700)
}

function choose(chosenMode: Mode) {
  mode.value = chosenMode
  if (chosenMode === 'local') curtain.value = true
  computerTurn()
}

function nextRound() {
  const leader = result.value?.winner ?? round.value.turn
  result.value = undefined
  round.value = deal(random, block, leader)
  if (mode.value === 'local') curtain.value = true
  computerTurn()
}

const myTurn = computed(() => !result.value && !busy.value && !curtain.value && (mode.value === 'local' || round.value.turn === 0))
const playable = computed(() => (myTurn.value ? playsOf(round.value) : []))
const fits = (tile: Tile) => playable.value.some(each => same(each.tile, tile))
const chosenSides = computed<Side[]>(() => (chosen.value ? sidesFor(round.value, chosen.value) : []))
function tapTile(tile: Tile) {
  if (!fits(tile)) return
  const sides = sidesFor(round.value, tile)
  if (sides.length === 1) return play({ tile, side: sides[0]! })
  chosen.value = chosen.value && same(chosen.value, tile) ? undefined : tile
  sfx('click')
}

/** The line laid as a snake: rows of [COLS] units, every other row running back; doubles stand across. */
const COLS = 15
const ROW = 2.4
const layout = computed(() => {
  const placed: { a: number; b: number; x: number; y: number; vertical: boolean; index: number }[] = []
  let x = 0
  let row = 0
  let dir = 1
  round.value.line.forEach((laid, index) => {
    const width = isDouble(laid.tile) ? 1 : 2
    if (dir === 1 ? x + width > COLS : x - width < 0) {
      row++
      dir = -dir
      x = dir === 1 ? 0 : COLS
    }
    const left = dir === 1 ? x : x - width
    const y = row * ROW + (isDouble(laid.tile) ? 0 : 0.5)
    const [a, b] = dir === 1 ? [laid.left, laid.right] : [laid.right, laid.left]
    placed.push({ a, b, x: left, y, vertical: isDouble(laid.tile), index })
    x += dir * width
  })
  return { placed, rows: row + 1 }
})
const lineHeight = computed(() => Math.max(3, layout.value.rows * ROW))
const handOf = (seat: 0 | 1) => round.value.hands[seat]
const weight = (seat: 0 | 1) => round.value.hands[seat].reduce((sum, tile) => sum + pips(tile), 0)
const bannerPlayer = computed(() => (result.value ? undefined : (round.value.turn as Player)))
const open = computed(() => ends(round.value))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="dominoes" :online="false" @choose="choose" />
  <div v-else class="mx-auto grid w-full max-w-3xl gap-2 p-2" data-dominoes>
    <TurnBanner :player="bannerPlayer" :text="banner" />
    <div class="flex items-center justify-between font-mono text-xs font-black">
      <span v-for="seat in [0, 1] as const" :key="seat" class="flex items-center gap-1.5" :data-score="seat">
        <span class="size-3 border-2 border-black/70" :style="{ background: PLAYER_COLORS[seat] }" />{{ name(seat) }} {{ scores[seat] }}/{{ TARGET }}
      </span>
      <span class="text-muted-foreground" data-boneyard>{{ block ? t('games.dominoes.blockGame') : t('games.dominoes.boneyard', { count: round.boneyard.length }) }}</span>
    </div>
    <!-- The other's hand: backs, unless the round is over. -->
    <div class="relative flex min-h-12 flex-wrap justify-center gap-1" :data-hand="1 - viewer">
      <svg v-for="(tile, i) in handOf((1 - viewer) as 0 | 1)" :key="`${tile[0]}${tile[1]}`" viewBox="-0.1 -0.1 1.3 2.3" class="h-12 w-auto" :data-other-tile="i">
        <DominoTile :a="tile[0]" :b="tile[1]" :x="0" :y="0" vertical :down="!result" />
      </svg>
      <span v-if="notes[1 - viewer]" class="bubble absolute -bottom-2 left-1/2 -translate-x-1/2 border-2 border-foreground bg-card px-2 py-0.5 text-xs font-black" data-note>{{ notes[1 - viewer] }}</span>
    </div>
    <svg :viewBox="`-0.4 -0.4 ${COLS + 0.8} ${lineHeight + 0.8}`" class="felt w-full" :aria-label="t('games.dominoes.line')" data-line>
      <DominoTile v-for="each in layout.placed" :key="each.index" :a="each.a" :b="each.b" :x="each.x" :y="each.y" :vertical="each.vertical" :lit="!!chosen && (each.index === 0 || each.index === round.line.length - 1)" />
      <text v-if="!round.line.length" :x="COLS / 2" :y="1.6" text-anchor="middle" font-size="0.7" fill="#cfe9dc" font-weight="900">{{ t('games.dominoes.empty') }}</text>
    </svg>
    <div v-if="chosen && chosenSides.length === 2" class="flex justify-center gap-2" data-sides>
      <button type="button" class="border-2 border-foreground bg-primary px-3 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-side="left" @click="play({ tile: chosen, side: 'left' })">◀ {{ t('games.dominoes.onLeft', { pips: open![0] }) }}</button>
      <button type="button" class="border-2 border-foreground bg-primary px-3 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-side="right" @click="play({ tile: chosen, side: 'right' })">{{ t('games.dominoes.onRight', { pips: open![1] }) }} ▶</button>
    </div>
    <!-- Your hand, or the one whose turn it is. -->
    <div v-if="curtain && !result" class="grid justify-items-center gap-2 border-2 border-dashed border-foreground/50 p-4" data-curtain>
      <strong>{{ t('games.dominoes.handOver', { player: name(round.turn) }) }}</strong>
      <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-show-hand @click="curtain = false">{{ t('games.dominoes.showHand') }}</button>
    </div>
    <div v-else class="relative flex min-h-20 flex-wrap justify-center gap-1.5" :data-hand="viewer">
      <button
        v-for="tile in handOf(viewer)"
        :key="`${tile[0]}${tile[1]}`"
        type="button"
        class="hand-tile"
        :class="{ fits: fits(tile), picked: chosen && same(chosen, tile) }"
        :disabled="!fits(tile)"
        :data-tile="`${tile[0]}-${tile[1]}`"
        :aria-label="t('games.dominoes.tile', { a: tile[0], b: tile[1] })"
        @click="tapTile(tile)"
      >
        <svg viewBox="-0.1 -0.1 1.3 2.3" class="h-20 w-auto"><DominoTile :a="tile[0]" :b="tile[1]" :x="0" :y="0" vertical /></svg>
      </button>
      <span v-if="notes[viewer]" class="bubble absolute -top-3 left-1/2 -translate-x-1/2 border-2 border-foreground bg-card px-2 py-0.5 text-xs font-black">{{ notes[viewer] }}</span>
    </div>
    <div class="flex flex-wrap items-center justify-center gap-2">
      <template v-if="myTurn && !playable.length">
        <button v-if="mustDraw(round)" type="button" class="border-2 border-foreground bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-draw @click="drawOne">{{ t('games.dominoes.draw') }}</button>
        <button v-else type="button" class="border-2 border-foreground bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-pass @click="passTurn">{{ t('games.dominoes.pass') }}</button>
      </template>
      <template v-if="result && !matchOver">
        <span class="font-mono text-xs">{{ t('games.dominoes.hands', { a: weight(0), b: weight(1) }) }}</span>
        <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-next-round @click="nextRound">{{ t('games.dominoes.nextRound') }}</button>
      </template>
    </div>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="dominoes" @change="mode = undefined" />
</template>

<style scoped>
.felt { background: #1f5a47; border: 2px solid rgb(20 18 12 / 0.8); box-shadow: 4px 4px 0 var(--hard-shadow); }
.hand-tile { transition: transform 120ms; opacity: 0.55; }
.hand-tile.fits { opacity: 1; cursor: pointer; transform: translateY(-4px); }
.hand-tile.picked { transform: translateY(-10px); filter: drop-shadow(0 0 4px #ffd23f); }
.bubble { box-shadow: 2px 2px 0 var(--hard-shadow); animation: bubble-in 160ms ease-out; }
@keyframes bubble-in { from { scale: 0.6; opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .hand-tile { transition: none; } .bubble { animation: none; } }
</style>
