<script setup lang="ts">
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Mode, Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { computerMove, inCheck, legalMoves, outcome, play, start, type Move, type Position } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `xiangqi|${props.level}`)

/** Red moves first, from the bottom; against the computer, which side you play is drawn, and your side is always below. */
const mode = ref<Mode>()
const youRed = random.next() < 0.5
const position = shallowRef<Position>(start())
const chosen = ref<number>()
const last = ref<Move>()
const ended = ref<'red' | 'black' | 'draw'>()
const thinking = ref(false)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const BANNER_COLORS = [['#c8302c', '#fff6e8'], ['#1d1b18', '#f4efe2']] as const
const side = (red: boolean) => t(red ? 'games.xiangqi.red' : 'games.xiangqi.black')
const banner = computed(() => {
  if (ended.value) {
    if (ended.value === 'draw') return t('games.duel.draw')
    const redWon = ended.value === 'red'
    const how = inCheck(position.value.board, position.value.red) ? t('games.xiangqi.mate') : t('games.xiangqi.stuck')
    if (mode.value === 'computer') return `${how} ${redWon === youRed ? t('games.duel.youWon') : t('games.duel.computerWon')}`
    return `${how} ${t('games.duel.wins', { player: side(redWon) })}`
  }
  const check = inCheck(position.value.board, position.value.red) ? `${t('games.xiangqi.check')} ` : ''
  if (mode.value === 'computer') return check + (position.value.red === youRed ? t('games.duel.yourMove') : t('games.duel.thinking'))
  return check + t('games.duel.playerMove', { player: side(position.value.red) })
})

function move(chosenMove: Move) {
  const taken = position.value.board[chosenMove.to] !== 0
  position.value = play(position.value, chosenMove)
  last.value = chosenMove
  chosen.value = undefined
  sfx(taken ? 'hit' : 'place')
  const over = outcome(position.value)
  if (over) {
    ended.value = over
    const text = banner.value
    const won = over !== 'draw' && (over === 'red') === youRed
    sfx(mode.value === 'computer' && over !== 'draw' && !won ? 'lose' : 'win')
    timer = window.setTimeout(() => emit('finished', mode.value === 'local' || over === 'draw' ? { outcome: 'DONE', text } : { outcome: won ? 'WON' : 'LOST' }), 1600)
    return
  }
  if (inCheck(position.value.board, position.value.red)) sfx('alarm')
  computerTurn()
}

function computerTurn() {
  if (mode.value !== 'computer' || position.value.red === youRed || ended.value) return
  thinking.value = true
  timer = window.setTimeout(() => {
    const started = performance.now()
    const chosenMove = computerMove(position.value, props.level, random)
    timer = window.setTimeout(() => {
      thinking.value = false
      move(chosenMove)
    }, Math.max(0, 450 - (performance.now() - started)))
  }, 60)
}

function choose(chosenMode: Mode) {
  mode.value = chosenMode
  computerTurn()
}

const canPlay = computed(() => !thinking.value && !ended.value && (mode.value === 'local' || position.value.red === youRed))
const moves = computed(() => (canPlay.value ? legalMoves(position.value) : []))
const targets = computed(() => new Set(chosen.value === undefined ? [] : moves.value.filter(each => each.from === chosen.value).map(each => each.to)))
function tap(square: number) {
  if (!canPlay.value) return
  const piece = position.value.board[square]!
  if (piece && (piece > 0) === position.value.red) {
    chosen.value = chosen.value === square ? undefined : square
    sfx('click')
    return
  }
  if (chosen.value !== undefined && targets.value.has(square)) move({ from: chosen.value, to: square })
}

/** Black below when you play black against the computer. */
const flipped = computed(() => mode.value === 'computer' && !youRed)
const CELL = 10
const M = 7
const px = (square: number) => {
  const file = square % 9
  const rank = Math.floor(square / 9)
  return flipped.value ? { x: M + CELL * (8 - file), y: M + CELL * (9 - rank) } : { x: M + CELL * file, y: M + CELL * rank }
}
const W = M * 2 + CELL * 8
const H = M * 2 + CELL * 9
const NAMES: Record<number, string> = { 1: '帥', 2: '仕', 3: '相', 4: '傌', 5: '俥', 6: '炮', 7: '兵', [-1]: '將', [-2]: '士', [-3]: '象', [-4]: '馬', [-5]: '車', [-6]: '砲', [-7]: '卒' }
const KINDS = ['', 'general', 'advisor', 'elephant', 'horse', 'chariot', 'cannon', 'soldier']
const lines = (() => {
  const parts: string[] = []
  for (let rank = 0; rank < 10; rank++) parts.push(`M${M} ${M + rank * CELL}H${M + 8 * CELL}`)
  for (let file = 0; file < 9; file++) {
    if (file === 0 || file === 8) parts.push(`M${M + file * CELL} ${M}V${M + 9 * CELL}`)
    else parts.push(`M${M + file * CELL} ${M}V${M + 4 * CELL}M${M + file * CELL} ${M + 5 * CELL}V${M + 9 * CELL}`)
  }
  // The palaces' diagonals.
  for (const top of [0, 7]) parts.push(`M${M + 3 * CELL} ${M + top * CELL}l${2 * CELL} ${2 * CELL}M${M + 5 * CELL} ${M + top * CELL}l${-2 * CELL} ${2 * CELL}`)
  return parts.join('')
})()
const squares = Array.from({ length: 90 }, (_, i) => i)
const bannerPlayer = computed(() => (ended.value ? undefined : ((position.value.red ? 0 : 1) as Player)))
const generalInCheck = computed(() => (inCheck(position.value.board, position.value.red) ? position.value.board.indexOf(position.value.red ? 1 : -1) : -1))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="xiangqi" :online="false" @choose="choose" />
  <div v-else class="mx-auto grid w-full gap-2 p-2" :style="{ maxWidth: `min(38rem, calc((100cqh - 6rem) * ${(W / H).toFixed(3)}))` }" data-xiangqi>
    <TurnBanner :player="bannerPlayer" :text="banner" :colors="BANNER_COLORS" />
    <svg :viewBox="`0 0 ${W} ${H}`" class="xq-board w-full select-none" role="grid" :aria-label="t('games.xiangqi.board')">
      <rect x="0" y="0" :width="W" :height="H" fill="#e7c48a" />
      <path :d="lines" fill="none" stroke="#5b3a16" stroke-width="0.5" />
      <text :x="W / 2" :y="M + 4.5 * CELL + 2" text-anchor="middle" font-size="5" fill="#5b3a16" opacity="0.7" font-weight="700">{{ t('games.xiangqi.river') }}</text>
      <rect v-if="last" :x="px(last.from).x - 4.6" :y="px(last.from).y - 4.6" width="9.2" height="9.2" fill="#ffd23f" opacity="0.4" />
      <g v-for="square in squares" :key="square" :data-square="square" :data-piece="position.board[square] || undefined" role="button" :aria-label="position.board[square] ? `${side(position.board[square]! > 0)} ${t(`games.xiangqi.pieces.${KINDS[Math.abs(position.board[square]!)]}`)}` : t('games.xiangqi.point')" :data-target="targets.has(square) || undefined" @click="tap(square)">
        <rect :x="px(square).x - CELL / 2" :y="px(square).y - CELL / 2" :width="CELL" :height="CELL" fill="transparent" />
        <template v-if="position.board[square]">
          <circle :cx="px(square).x + 0.5" :cy="px(square).y + 0.8" r="4.4" fill="rgba(0,0,0,0.35)" />
          <circle :cx="px(square).x" :cy="px(square).y" r="4.4" fill="#f6e7c6" :stroke="chosen === square ? '#ffd23f' : square === generalInCheck ? '#ff3b30' : '#3b2a12'" :stroke-width="chosen === square || square === generalInCheck ? 1 : 0.5" />
          <circle :cx="px(square).x" :cy="px(square).y" r="3.5" fill="none" :stroke="position.board[square]! > 0 ? '#c8302c' : '#1d1b18'" stroke-width="0.35" />
          <text :x="px(square).x" :y="px(square).y + 1.75" text-anchor="middle" font-size="4.8" font-weight="900" :fill="position.board[square]! > 0 ? '#c8302c' : '#1d1b18'">{{ NAMES[position.board[square]!] }}</text>
          <circle v-if="targets.has(square)" :cx="px(square).x" :cy="px(square).y" r="4.9" fill="none" stroke="#ffd23f" stroke-width="0.8" class="pulse" />
        </template>
        <circle v-else-if="targets.has(square)" :cx="px(square).x" :cy="px(square).y" r="1.6" fill="#ffd23f" stroke="#3b2a12" stroke-width="0.3" class="pulse" />
      </g>
    </svg>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="xiangqi" @change="mode = undefined" />
</template>

<style scoped>
.xq-board { border: 2px solid rgb(20 18 12 / 0.8); box-shadow: 4px 4px 0 var(--hard-shadow); }
.pulse { animation: xq-pulse 800ms ease-in-out infinite alternate; }
@keyframes xq-pulse { to { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
</style>
