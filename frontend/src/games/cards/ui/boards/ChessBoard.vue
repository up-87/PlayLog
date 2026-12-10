<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TurnBanner from '../../../duel/TurnBanner.vue'
import { BISHOP, inCheck, kingOf, KNIGHT, legalMoves, QUEEN, ROOK } from '../../../chess/logic'
import { PIECE_COLORS, PIECE_PATHS } from '../../../chess/sprites'
import type { ChessState } from '../../games/duels'
import type { MatchView } from '../../protocol'
import { act } from '../../session'
import { duelBanner, playerOf } from './duel'

/** Chess at the table: the first drawn plays White; Black sees the board turned. */
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as ChessState)
const position = computed(() => view.value.position)
const myTurn = computed(() => !view.value.over && view.value.turn === props.match.you)
const mine = computed(() => (props.match.you >= 0 && playerOf(view.value, props.match.you) === 1 ? -1 : 1))
const turnedByHand = ref(false)
const flipped = computed(() => (mine.value === -1) !== turnedByHand.value)
const COLORS = [['#f4f1e8', '#14120c'], ['#1d1d1f', '#f4f1e8']] as const

const selected = ref<number>()
const promoting = ref<{ from: number; to: number }>()
watch(() => view.value.seq, () => { selected.value = undefined; promoting.value = undefined })

const banner = computed(() => {
  const ending = view.value.ending
  if (ending && ending.kind !== 'mate') return t(`games.chess.draw.${ending.kind}`)
  const check = !view.value.over && inCheck(position.value) ? ` · ${t('games.chess.check')}` : ''
  return duelBanner(t, props.match, view.value) + check
})
const turnPlayer = computed(() => (view.value.over ? undefined : playerOf(view.value, view.value.turn)))
const targets = computed(() => (selected.value === undefined ? [] : legalMoves(position.value).filter(move => move.from === selected.value)))

function tap(square: number) {
  if (!myTurn.value || promoting.value) return
  const move = targets.value.find(each => each.to === square)
  if (move) {
    if (move.promotion) promoting.value = { from: move.from, to: move.to }
    else act({ from: move.from, to: move.to })
    selected.value = undefined
    return
  }
  const piece = position.value.board[square]!
  selected.value = Math.sign(piece) === position.value.turn && selected.value !== square ? square : undefined
}

function promote(kind: number) {
  const chosen = promoting.value
  promoting.value = undefined
  if (chosen) act({ ...chosen, promotion: kind })
}

const at = (index: number) => (flipped.value ? 63 - index : index)
const checked = computed(() => (!view.value.over && inCheck(position.value) ? kingOf(position.value.board, position.value.turn) : -1))
const SYMBOL = ['', 'p', 'n', 'b', 'r', 'q', 'k']
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king']
const squareName = (square: number) => 'abcdefgh'[square % 8]! + (8 - Math.floor(square / 8))
const side = (color: 1 | -1) => (color === 1 ? 'white' : 'black')
/** The pieces taken from the side shown at the top, then at the bottom. */
const takenTop = computed(() => (flipped.value ? view.value.captured.black : view.value.captured.white))
const takenBottom = computed(() => (flipped.value ? view.value.captured.white : view.value.captured.black))
</script>

<template>
  <div class="mx-auto grid w-full max-w-[min(30rem,calc(100svh-20rem))] gap-2 p-2" data-chess>
    <TurnBanner :player="turnPlayer" :colors="COLORS" :text="banner" />
    <div class="flex min-h-5 items-center gap-1" data-captured-top>
      <svg v-for="(kind, index) in takenTop" :key="index" viewBox="0 0 12 12" class="size-4" shape-rendering="crispEdges" aria-hidden="true">
        <path :d="PIECE_PATHS[kind]!.outline" :fill="PIECE_COLORS[flipped ? 'black' : 'white'].outline" />
        <path :d="PIECE_PATHS[kind]!.body" :fill="PIECE_COLORS[flipped ? 'black' : 'white'].body" />
      </svg>
    </div>
    <div class="chess-board relative grid aspect-square w-full grid-cols-8 grid-rows-8 border-2 border-foreground/80 select-none" role="grid" :aria-label="t('games.chess.board')">
      <button
        v-for="index in 64"
        :key="index"
        type="button"
        class="chess-square relative grid min-h-0 min-w-0 place-items-center"
        :class="[
          ((Math.floor(at(index - 1) / 8) + at(index - 1)) % 2) ? 'chess-dark' : 'chess-light',
          { 'chess-selected': selected === at(index - 1), 'chess-last': view.last && (view.last.from === at(index - 1) || view.last.to === at(index - 1)), 'chess-check': checked === at(index - 1) },
        ]"
        :aria-label="squareName(at(index - 1))"
        :data-square="squareName(at(index - 1))"
        @click="tap(at(index - 1))"
      >
        <svg
          v-if="position.board[at(index - 1)]"
          viewBox="0 0 12 12"
          class="relative z-[1] size-full p-[8%]"
          shape-rendering="crispEdges"
          :data-piece="(position.board[at(index - 1)]! > 0 ? 'w' : 'b') + SYMBOL[Math.abs(position.board[at(index - 1)]!)]"
          :aria-label="t(`games.chess.pieces.${NAMES[Math.abs(position.board[at(index - 1)]!)]}`)"
        >
          <path :d="PIECE_PATHS[Math.abs(position.board[at(index - 1)]!)]!.outline" :fill="PIECE_COLORS[side(Math.sign(position.board[at(index - 1)]!) as 1 | -1)].outline" />
          <path :d="PIECE_PATHS[Math.abs(position.board[at(index - 1)]!)]!.body" :fill="PIECE_COLORS[side(Math.sign(position.board[at(index - 1)]!) as 1 | -1)].body" />
          <path :d="PIECE_PATHS[Math.abs(position.board[at(index - 1)]!)]!.shine" :fill="PIECE_COLORS[side(Math.sign(position.board[at(index - 1)]!) as 1 | -1)].shine" />
        </svg>
        <span v-if="targets.some(move => move.to === at(index - 1))" class="absolute z-[2]" :class="position.board[at(index - 1)] ? 'chess-capture inset-0' : 'chess-dot inset-[36%]'" />
        <span v-if="(index - 1) % 8 === 0" class="pointer-events-none absolute top-0.5 left-0.5 font-mono text-[9px] leading-none font-bold opacity-60">{{ 8 - Math.floor(at(index - 1) / 8) }}</span>
        <span v-if="index > 56" class="pointer-events-none absolute right-0.5 bottom-0 font-mono text-[9px] leading-none font-bold opacity-60">{{ 'abcdefgh'[at(index - 1) % 8] }}</span>
      </button>
      <div v-if="promoting" class="absolute inset-0 z-10 grid place-items-center bg-black/50" data-promotion>
        <div class="grid gap-2 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <strong class="text-sm">{{ t('games.chess.promote') }}</strong>
          <div class="flex gap-2">
            <button v-for="kind in [QUEEN, ROOK, BISHOP, KNIGHT]" :key="kind" type="button" class="size-14 border-2 border-foreground/60 bg-[#e9dfc4] p-1 hover:border-primary" :aria-label="t(`games.chess.pieces.${NAMES[kind]}`)" :data-promote="SYMBOL[kind]" @click="promote(kind)">
              <svg viewBox="0 0 12 12" class="size-full" shape-rendering="crispEdges" aria-hidden="true">
                <path :d="PIECE_PATHS[kind]!.outline" :fill="PIECE_COLORS[side(mine)].outline" />
                <path :d="PIECE_PATHS[kind]!.body" :fill="PIECE_COLORS[side(mine)].body" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
    <div class="flex min-h-5 items-center gap-1" data-captured-bottom>
      <svg v-for="(kind, index) in takenBottom" :key="index" viewBox="0 0 12 12" class="size-4" shape-rendering="crispEdges" aria-hidden="true">
        <path :d="PIECE_PATHS[kind]!.outline" :fill="PIECE_COLORS[flipped ? 'white' : 'black'].outline" />
        <path :d="PIECE_PATHS[kind]!.body" :fill="PIECE_COLORS[flipped ? 'white' : 'black'].body" />
      </svg>
    </div>
    <button type="button" class="h-8 justify-self-start border-2 border-foreground/70 bg-card px-2 text-sm font-bold" :aria-pressed="turnedByHand" data-flip @click="turnedByHand = !turnedByHand">⇅ {{ t('games.chess.flip') }}</button>
  </div>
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
</style>
