<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { sfx, soundOn, toggleSound } from '../retro/sound'
import { H, paint, stoneAt, W, type View } from './draw'
import { canMatch, cleared, findPair, freeStones, newGame, restore, scoreOf, shuffle, snapshot, stonesLeft, take, undo, type Save } from './logic'

/**
 * Stone Pairs: stones stacked in layers on a felt table; two free stones of one sign go together.
 * Every deal can be cleared; shuffles deal the stones left anew when no pair is free. Kept on the device.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Save>()

const game = shallowRef(restore(newGame(props.seed, props.level), keeper.restored))
const changed = ref(0)
const picked = ref<number>()
let lit: number[] = []
let litUntil = 0
const going: { index: number; t: number }[] = []
let shake: { index: number; t: number } | undefined
let time = 0
let ended = false
const dimBlocked = ref(readDim())

function readDim() {
  try {
    return localStorage.getItem('playlog.pairs.dim') !== '0'
  } catch {
    return true
  }
}
function toggleDim() {
  dimBlocked.value = !dimBlocked.value
  try {
    localStorage.setItem('playlog.pairs.dim', dimBlocked.value ? '1' : '0')
  } catch {
    // Then for now.
  }
}

const left = computed(() => (changed.value, stonesLeft(game.value)))
const free = computed(() => (changed.value, new Set(freeStones(game.value.places, game.value.left))))
const open = computed(() => (changed.value, findPair(game.value)))
const openPairs = computed(() => {
  changed.value
  const bySign = new Map<number, number>()
  for (const i of free.value) bySign.set(game.value.signs[i]!, (bySign.get(game.value.signs[i]!) ?? 0) + 1)
  let pairs = 0
  for (const n of bySign.values()) pairs += Math.floor(n / 2)
  return pairs
})
const shufflesLeft = computed(() => (changed.value, game.value.shuffles - game.value.shufflesUsed))
const clock = ref('0:00')
const stuck = computed(() => !open.value && left.value > 0)

function save() {
  keeper.save(snapshot(game.value))
}

function pick(index: number) {
  if (paused.value || ended || index < 0) return
  const g = game.value
  if (!free.value.has(index)) {
    shake = { index, t: 0 }
    sfx('hit')
    return
  }
  if (picked.value === undefined || picked.value === index) {
    picked.value = picked.value === index ? undefined : index
    sfx('talk')
    return
  }
  const first = picked.value
  if (canMatch(g, first, index)) {
    take(g, first, index)
    going.push({ index: first, t: 0 }, { index, t: 0 })
    picked.value = undefined
    lit = []
    sfx('coin')
    changed.value++
    save()
    if (cleared(g)) finish(true)
  } else {
    // Another sign: that stone is picked instead.
    picked.value = index
    sfx('talk')
  }
}

function hint() {
  if (ended) return
  const pair = open.value
  if (!pair) return
  game.value.hints++
  lit = [...pair]
  litUntil = time + 2.5
  changed.value++
  save()
}

function doShuffle() {
  if (ended || !shuffle(game.value)) return
  picked.value = undefined
  lit = []
  sfx('secret')
  changed.value++
  save()
}

function takeBack() {
  if (ended) return
  const pair = undo(game.value)
  if (!pair) return
  picked.value = undefined
  changed.value++
  save()
}

function giveUp() {
  finish(false)
}

function finish(won: boolean) {
  if (ended) return
  ended = true
  const g = game.value
  const score = scoreOf(g)
  sfx(won ? 'item' : 'fall')
  window.setTimeout(() => emit('finished', won
    ? { outcome: 'WON', score, text: t('games.pairs.won', { time: clock.value, score }) }
    : { outcome: 'LOST', score, text: t('games.pairs.lost', { left: stonesLeft(g), of: g.places.length }) }), 700)
}

let frame = 0
let last = 0
let lastSecond = -1
function tick(now: number) {
  frame = requestAnimationFrame(tick)
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
  last = now
  if (paused.value) return
  time += dt
  if (!ended) {
    game.value.seconds += dt
    const s = Math.floor(game.value.seconds)
    if (s !== lastSecond) {
      lastSecond = s
      clock.value = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
      if (s % 10 === 0) save()
    }
  }
  for (const each of going) each.t += dt * 3
  while (going.length && going[0]!.t >= 1) going.shift()
  if (shake) {
    shake.t += dt * 2.5
    if (shake.t >= 1) shake = undefined
  }
  if (lit.length && time > litUntil) lit = []
  screen.draw()
}

function view(): View {
  const g = game.value
  return { places: g.places, signs: g.signs, left: g.left, free: free.value, picked: picked.value, lit, going, shake, dimBlocked: dimBlocked.value, time }
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, W, H, 120, context => paint(context, view()))

function onDown(event: PointerEvent) {
  const at = screen.toScreen(event.clientX, event.clientY)
  pick(stoneAt(game.value, at.x, at.y))
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event) || paused.value) return
  const key = event.key.toLowerCase()
  if (key === 'h') hint()
  else if (key === 'z' || key === 'backspace') takeBack()
  else if (key === 's') doShuffle()
  else if (key === 'escape') picked.value = undefined
  else return
  event.preventDefault()
}

onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="mx-auto grid w-full max-w-[760px] justify-items-center gap-2" data-pairs>
    <div class="flex w-full flex-wrap items-baseline gap-3 font-mono text-sm font-black">
      <span v-tooltip="t('games.pairs.leftTip')" data-pairs-left>🪨 {{ left }}</span>
      <span v-tooltip="t('games.pairs.openTip')" data-pairs-open>🔓 {{ openPairs }}</span>
      <span class="text-xs text-muted-foreground">{{ t(`games.pairs.layouts.${game.layout.key}`) }}</span>
      <span class="ml-auto tabular-nums" data-pairs-clock>⏱ {{ clock }}</span>
    </div>
    <div class="relative flex w-full justify-center">
      <canvas
        ref="canvas"
        class="block touch-none border-2 border-foreground [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)] select-none"
        :aria-label="t('games.pairs.name')"
        data-pairs-screen
        @pointerdown.prevent="onDown"
        @contextmenu.prevent
      />
      <div v-if="stuck" class="absolute inset-x-0 bottom-3 flex justify-center" data-pairs-stuck>
        <div class="flex flex-wrap items-center justify-center gap-2 border-2 border-foreground bg-card px-3 py-2 shadow-[4px_4px_0_var(--hard-shadow)]">
          <span class="text-sm font-black">{{ t('games.pairs.stuck') }}</span>
          <button v-if="shufflesLeft > 0" type="button" class="h-9 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground" data-pairs-shuffle-now @click="doShuffle">🔀 {{ t('games.pairs.shuffle') }} ({{ shufflesLeft }})</button>
          <button v-if="game.taken.length" type="button" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="takeBack">↶ {{ t('games.pairs.undo') }}</button>
          <button type="button" class="h-9 border-2 border-foreground/40 px-3 text-sm font-bold" data-pairs-give-up @click="giveUp">{{ t('games.pairs.giveUp') }}</button>
        </div>
      </div>
    </div>
    <div class="flex w-full flex-wrap items-center justify-center gap-2">
      <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-3 text-sm font-bold shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="!game.taken.length" data-pairs-undo @click="takeBack">↶ {{ t('games.pairs.undo') }}</button>
      <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-3 text-sm font-bold shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="!open" v-tooltip="t('games.pairs.hintTip')" data-pairs-hint @click="hint">💡 {{ t('games.pairs.hint') }}</button>
      <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-3 text-sm font-bold shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="shufflesLeft <= 0" v-tooltip="t('games.pairs.shuffleTip')" data-pairs-shuffle @click="doShuffle">🔀 {{ shufflesLeft }}</button>
      <button type="button" class="h-10 border-2 px-3 text-sm font-bold" :class="dimBlocked ? 'border-foreground bg-primary/20' : 'border-foreground/40 bg-card'" :aria-pressed="dimBlocked" v-tooltip="t('games.pairs.dimTip')" data-pairs-dim @click="toggleDim">◐</button>
      <button type="button" class="h-10 border-2 border-foreground/40 bg-card px-2 font-bold" :aria-pressed="soundOn" @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>
    <p class="m-0 text-xs text-muted-foreground">{{ t('games.pairs.help') }}</p>
  </div>
</template>
