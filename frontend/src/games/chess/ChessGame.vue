<script setup lang="ts">
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Mode, Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import type { GameProps, GameResult } from '../registry'
import { computerMove } from './ai'
import { BISHOP, ending, inCheck, key, KING, kingOf, KNIGHT, legalMoves, PAWN, play, QUEEN, ROOK, start, type Color, type Ending, type Move, type Position } from './logic'
import { PIECE_COLORS, PIECE_PATHS } from './sprites'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const mode = ref<Mode>()
/** Against the computer: the colour you play. */
const yours = ref<Color>()
const position = ref<Position>(start())
const seen = new Map<string, number>([[key(position.value), 1]])
const over = ref<Ending>()
const selected = ref<number>()
const last = ref<Move>()
const thinking = ref(false)
const promoting = ref<{ from: number; to: number }>()
const captured = ref<{ white: number[]; black: number[] }>({ white: [], black: [] })

/**
 * Each piece keeps an id from square to square, so that it slides where it goes rather than
 * appearing there.
 */
const ids = ref<number[]>(position.value.board.map((piece, square) => piece ? square + 1 : 0))

// Two on one device: whether the board turns to the side to move, kept on the device; and turning it by hand.
const TURN_KEY = 'playlog.chess.turnBoard'
const turnBoard = ref(localStorage.getItem(TURN_KEY) !== 'off')
const turnedByHand = ref(false)
function toggleTurnBoard() {
  turnBoard.value = !turnBoard.value
  try { localStorage.setItem(TURN_KEY, turnBoard.value ? 'on' : 'off') } catch { /* for this game only */ }
}
const flipped = computed(() => {
  const base = mode.value === 'computer' ? yours.value === -1 : turnBoard.value && position.value.turn === -1
  return base !== turnedByHand.value
})

const player = (color: Color): Player => (color === 1 ? 0 : 1)
const COLORS = [['#f4f1e8', '#14120c'], ['#1d1d1f', '#f4f1e8']] as const
const yourTurn = computed(() => !over.value && !thinking.value && (mode.value === 'local' || position.value.turn === yours.value))

const banner = computed(() => {
  const ended = over.value
  if (ended) {
    if (ended.kind !== 'mate') return t(`games.chess.draw.${ended.kind}`)
    if (mode.value === 'computer') return ended.winner === yours.value ? t('games.chess.youMated') : t('games.chess.computerMated')
    return t('games.chess.mated', { side: t(ended.winner === 1 ? 'games.chess.white' : 'games.chess.black') })
  }
  const check = inCheck(position.value) ? ` · ${t('games.chess.check')}` : ''
  if (mode.value === 'computer') return (position.value.turn === yours.value ? t('games.duel.yourMove') : t('games.duel.thinking')) + check
  return t('games.chess.toMove', { side: t(position.value.turn === 1 ? 'games.chess.white' : 'games.chess.black') }) + check
})

const COLOR_KEY = 'playlog.chess.color'
function chooseMode(chosen: Mode) {
  mode.value = chosen
  // Against the computer, the colour played last in this tab, without asking again.
  let stored: string | null = null
  try { stored = sessionStorage.getItem(COLOR_KEY) } catch { /* Then it is asked. */ }
  if (chosen === 'computer' && (stored === '1' || stored === '-1')) chooseColor(Number(stored) as Color)
}

function forgetColor() {
  try { sessionStorage.removeItem(COLOR_KEY) } catch { /* Nothing kept. */ }
}

function chooseColor(color: Color) {
  yours.value = color
  try { sessionStorage.setItem(COLOR_KEY, String(color)) } catch { /* Then it is asked next time. */ }
  if (color === -1) answer()
}

const targets = computed(() => selected.value === undefined ? [] : legalMoves(position.value).filter((move) => move.from === selected.value))

function tap(square: number) {
  if (!yourTurn.value || promoting.value) return
  const piece = position.value.board[square]!
  const move = targets.value.find((m) => m.to === square)
  if (move) {
    if (move.promotion) promoting.value = { from: move.from, to: move.to }
    else make(move)
    return
  }
  selected.value = Math.sign(piece) === position.value.turn && selected.value !== square ? square : undefined
}

function promote(kind: number) {
  const chosen = promoting.value
  promoting.value = undefined
  if (chosen) make({ ...chosen, promotion: kind })
}

function make(move: Move) {
  const before = position.value
  const board = before.board
  const next = [...ids.value]
  const moving = next[move.from]!
  const taken = board[move.to] ? move.to : Math.abs(board[move.from]!) === PAWN && move.to === before.passant ? move.to + 8 * before.turn : -1
  sfx(taken >= 0 ? 'hit' : 'place')
  if (taken >= 0) {
    const piece = board[taken]!
    captured.value = piece > 0 ? { ...captured.value, white: [...captured.value.white, Math.abs(piece)] } : { ...captured.value, black: [...captured.value.black, Math.abs(piece)] }
    next[taken] = 0
  }
  next[move.to] = moving
  next[move.from] = 0
  if (Math.abs(board[move.from]!) === KING && Math.abs(move.to - move.from) === 2) {
    const kingSide = move.to > move.from
    const rookFrom = kingSide ? move.to + 1 : move.to - 2
    const rookTo = kingSide ? move.to - 1 : move.to + 1
    next[rookTo] = next[rookFrom]!
    next[rookFrom] = 0
  }
  ids.value = next
  position.value = play(before, move)
  last.value = move
  selected.value = undefined
  const id = key(position.value)
  seen.set(id, (seen.get(id) ?? 0) + 1)
  const ended = ending(position.value, seen)
  if (ended) return finish(ended)
  if (mode.value === 'computer' && position.value.turn !== yours.value) answer()
}

// The computer thinks in a worker where there is one, else here after the board is drawn.
let worker: Worker | undefined
let timer: number | undefined
function answer() {
  thinking.value = true
  const asked = { position: JSON.parse(JSON.stringify(position.value)) as Position, level: props.level, seed: props.seed }
  const done = (move: Move) => {
    thinking.value = false
    if (!over.value) make(move)
  }
  if (typeof Worker !== 'undefined') {
    try {
      worker ??= new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<Move>) => window.setTimeout(() => done(event.data), 250)
      worker.postMessage(asked)
      return
    } catch {
      worker = undefined
    }
  }
  timer = window.setTimeout(() => done(computerMove(asked.position, asked.level, asked.seed)), 300)
}
onBeforeUnmount(() => {
  worker?.terminate()
  window.clearTimeout(timer)
})

function finish(ended: Ending) {
  over.value = ended
  const text = banner.value
  window.setTimeout(() => {
    if (mode.value === 'local' || ended.kind !== 'mate') emit('finished', { outcome: 'DONE', text })
    else emit('finished', { outcome: ended.winner === yours.value ? 'WON' : 'LOST', text })
  }, 800)
}

// Drawing: squares in the board's order as seen, pieces placed by where they stand.
const view = (square: number) => flipped.value ? 63 - square : square
const place = (square: number) => ({ transform: `translate(${(view(square) % 8) * 100}%, ${Math.floor(view(square) / 8) * 100}%)` })
const pieces = computed(() => position.value.board.flatMap((piece, square) => piece ? [{ id: ids.value[square]!, piece, square }] : []).sort((a, b) => a.id - b.id))
const checked = computed(() => inCheck(position.value) ? kingOf(position.value.board, position.value.turn) : -1)
const SYMBOL = ['', 'p', 'n', 'b', 'r', 'q', 'k']
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king']
const squareName = (square: number) => 'abcdefgh'[square % 8]! + (8 - Math.floor(square / 8))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="chess" @choose="chooseMode" />
  <div v-else-if="mode === 'computer' && !yours" class="mx-auto grid w-full max-w-sm gap-3 py-4" data-color-picker>
    <strong>{{ t('games.chess.pickColor') }}</strong>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="border-2 border-foreground/80 bg-[#f4f1e8] p-4 font-black text-[#14120c] shadow-[4px_4px_0_var(--hard-shadow)]" data-play-as="white" @click="chooseColor(1)">{{ t('games.chess.white') }}</button>
      <button type="button" class="border-2 border-foreground/80 bg-[#1d1d1f] p-4 font-black text-[#f4f1e8] shadow-[4px_4px_0_var(--hard-shadow)]" data-play-as="black" @click="chooseColor(-1)">{{ t('games.chess.black') }}</button>
    </div>
  </div>
  <div
    v-else
    class="mx-auto grid w-full gap-2 p-2 transition-colors duration-300"
    style="max-width: min(46rem, calc(100cqh - 7.5rem))"
    :style="{ background: over ? undefined : position.turn === 1 ? 'color-mix(in srgb, #f4f1e8 16%, transparent)' : 'color-mix(in srgb, #000 30%, transparent)' }"
    data-chess
  >
    <TurnBanner :player="over ? undefined : player(position.turn)" :colors="COLORS" :text="banner" />
    <div class="flex min-h-5 items-center gap-1" data-captured-top>
      <svg v-for="(kind, index) in (flipped ? captured.black : captured.white)" :key="index" viewBox="0 0 12 12" class="size-4" shape-rendering="crispEdges" aria-hidden="true">
        <path :d="PIECE_PATHS[kind]!.outline" :fill="PIECE_COLORS[flipped ? 'black' : 'white'].outline" />
        <path :d="PIECE_PATHS[kind]!.body" :fill="PIECE_COLORS[flipped ? 'black' : 'white'].body" />
      </svg>
    </div>
    <div class="chess-board relative grid aspect-square w-full grid-cols-8 grid-rows-8 border-2 border-foreground/80 select-none" role="grid" :aria-label="t('games.chess.board')">
      <button
        v-for="index in 64"
        :key="index"
        type="button"
        class="chess-square relative min-h-0 min-w-0"
        :class="[
          ((Math.floor(view(index - 1) / 8) + view(index - 1)) % 2) ? 'chess-dark' : 'chess-light',
          { 'chess-selected': selected === view(index - 1), 'chess-last': last && (last.from === view(index - 1) || last.to === view(index - 1)), 'chess-check': checked === view(index - 1) },
        ]"
        :aria-label="squareName(view(index - 1))"
        :data-square="squareName(view(index - 1))"
        @click="tap(view(index - 1))"
      >
        <span v-if="targets.some((move) => move.to === view(index - 1))" class="absolute" :class="position.board[view(index - 1)] ? 'chess-capture inset-0' : 'chess-dot inset-[36%]'" />
        <span v-if="(index - 1) % 8 === 0" class="pointer-events-none absolute top-0.5 left-0.5 font-mono text-[9px] leading-none font-bold opacity-60">{{ 8 - Math.floor(view(index - 1) / 8) }}</span>
        <span v-if="index > 56" class="pointer-events-none absolute right-0.5 bottom-0 font-mono text-[9px] leading-none font-bold opacity-60">{{ 'abcdefgh'[view(index - 1) % 8] }}</span>
      </button>
      <div class="pointer-events-none absolute inset-0">
        <svg
          v-for="piece in pieces"
          :key="piece.id"
          viewBox="0 0 12 12"
          class="chess-piece absolute top-0 left-0 h-[12.5%] w-[12.5%] p-[1.2%]"
          :style="place(piece.square)"
          shape-rendering="crispEdges"
          :data-piece="(piece.piece > 0 ? 'w' : 'b') + SYMBOL[Math.abs(piece.piece)]"
          :data-on="squareName(piece.square)"
          :aria-label="t(`games.chess.pieces.${NAMES[Math.abs(piece.piece)]}`)"
        >
          <path :d="PIECE_PATHS[Math.abs(piece.piece)]!.outline" :fill="PIECE_COLORS[piece.piece > 0 ? 'white' : 'black'].outline" />
          <path :d="PIECE_PATHS[Math.abs(piece.piece)]!.body" :fill="PIECE_COLORS[piece.piece > 0 ? 'white' : 'black'].body" />
          <path :d="PIECE_PATHS[Math.abs(piece.piece)]!.shine" :fill="PIECE_COLORS[piece.piece > 0 ? 'white' : 'black'].shine" />
        </svg>
      </div>
      <div v-if="promoting" class="absolute inset-0 z-10 grid place-items-center bg-black/50" data-promotion>
        <div class="grid gap-2 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <strong class="text-sm">{{ t('games.chess.promote') }}</strong>
          <div class="flex gap-2">
            <button v-for="kind in [QUEEN, ROOK, BISHOP, KNIGHT]" :key="kind" type="button" class="size-14 border-2 border-foreground/60 bg-[#e9dfc4] p-1 hover:border-primary" :aria-label="t(`games.chess.pieces.${NAMES[kind]}`)" :data-promote="SYMBOL[kind]" @click="promote(kind)">
              <svg viewBox="0 0 12 12" class="size-full" shape-rendering="crispEdges" aria-hidden="true">
                <path :d="PIECE_PATHS[kind]!.outline" :fill="PIECE_COLORS[position.turn === 1 ? 'white' : 'black'].outline" />
                <path :d="PIECE_PATHS[kind]!.body" :fill="PIECE_COLORS[position.turn === 1 ? 'white' : 'black'].body" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
    <div class="flex min-h-5 items-center gap-1" data-captured-bottom>
      <svg v-for="(kind, index) in (flipped ? captured.white : captured.black)" :key="index" viewBox="0 0 12 12" class="size-4" shape-rendering="crispEdges" aria-hidden="true">
        <path :d="PIECE_PATHS[kind]!.outline" :fill="PIECE_COLORS[flipped ? 'white' : 'black'].outline" />
        <path :d="PIECE_PATHS[kind]!.body" :fill="PIECE_COLORS[flipped ? 'white' : 'black'].body" />
      </svg>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="h-8 border-2 border-foreground/70 bg-card px-2 text-sm font-bold" :aria-pressed="turnedByHand" data-flip @click="turnedByHand = !turnedByHand">⇅ {{ t('games.chess.flip') }}</button>
      <label v-if="mode === 'local'" class="flex cursor-pointer items-center gap-2 text-sm">
        <button
          type="button"
          role="switch"
          class="relative h-6 w-11 shrink-0 border-2 border-foreground/70 transition"
          :class="turnBoard ? 'bg-primary' : 'bg-muted'"
          :aria-checked="turnBoard"
          data-turn-board
          @click="toggleTurnBoard"
        ><span class="absolute top-0.5 size-4 bg-foreground transition-all" :class="turnBoard ? 'left-[1.4rem]' : 'left-0.5'" /></button>
        {{ t('games.chess.turnBoard') }}
      </label>
    </div>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="chess" @change="mode = undefined; yours = undefined; forgetColor()" />
</template>

<style scoped>
.chess-board { box-shadow: 4px 4px 0 var(--hard-shadow); }
.chess-light { background: #e9dfc4; color: #6f8a9b; }
.chess-dark { background: #6f8a9b; color: #e9dfc4; }
.chess-last::before { content: ''; position: absolute; inset: 0; background: rgb(255 210 63 / 0.38); }
.chess-selected::before { content: ''; position: absolute; inset: 0; background: rgb(255 210 63 / 0.7); }
.chess-check::before { content: ''; position: absolute; inset: 0; background: rgb(239 45 59 / 0.7); }
.chess-dot { background: rgb(20 18 12 / 0.45); }
.chess-capture { box-shadow: inset 0 0 0 4px rgb(20 18 12 / 0.5); }
.chess-piece { transition: transform 180ms cubic-bezier(0.2, 0.7, 0.3, 1); }
@media (prefers-reduced-motion: reduce) {
  .chess-piece { transition: none; }
}
</style>
