<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { createRenderer, SCREEN_H } from './draw'
import { grouped } from './font'
import { ballWaiting, newPinball, setFlipper, setPlunger, step, WIDTH } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t, te } = useI18n()

const game = newPinball(props.level)
const best = bestScore(`playlog.pinball.best.${props.level}`)
const canvas = ref<HTMLCanvasElement | null>(null)
/** The words the display shows for what happened: "BIG|small", with the value put in. */
const renderer = createRenderer((kind, value) => {
  const key = `games.pinball.dmd.${kind}`
  return te(key) ? t(key, { value: value === undefined ? '' : grouped(value) }) : undefined
})
let frame = 0
let last = 0
let ended = false
let frameDt = 0

function tick(now: number) {
  frameDt = Math.min(1 / 30, (now - last) / 1000)
  last = now
  if (!paused.value && !game.over) {
    step(game, frameDt)
    renderer.events(game.events)
    if (game.over && !ended) {
      ended = true
      best.offer(game.score)
      window.setTimeout(() => emit('finished', { outcome: 'DONE', score: game.score }), 2500)
    }
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

// ---- Controls: each half of the table works its flipper; the right half pulls the plunger while a ball waits ----

const pointers = new Map<number, 'left' | 'right' | 'plunger'>()
function press(id: number, clientX: number) {
  const box = canvas.value!.getBoundingClientRect()
  const right = clientX - box.left > box.width / 2
  const what = right && ballWaiting(game) ? 'plunger' : right ? 'right' : 'left'
  pointers.set(id, what)
  if (what === 'plunger') setPlunger(game, true)
  else setFlipper(game, what, true)
}
function release(id: number) {
  const what = pointers.get(id)
  pointers.delete(id)
  if (what === 'plunger') setPlunger(game, false)
  else if (what && ![...pointers.values()].includes(what)) setFlipper(game, what, false)
}
function onDown(event: PointerEvent) {
  event.preventDefault()
  canvas.value?.setPointerCapture(event.pointerId)
  press(event.pointerId, event.clientX)
}
const onUp = (event: PointerEvent) => release(event.pointerId)

const LEFT_KEYS = ['ArrowLeft', 'z', 'Z', 'a', 'A', 'Shift']
const RIGHT_KEYS = ['ArrowRight', 'm', 'M', 'l', 'L', '-', '/']
const PLUNGER_KEYS = [' ', 'ArrowDown', 'Enter']
function onKey(event: KeyboardEvent, down: boolean) {
  if (notForGame(event) && event.key !== 'Shift') return
  if (LEFT_KEYS.includes(event.key)) setFlipper(game, 'left', down)
  else if (RIGHT_KEYS.includes(event.key)) setFlipper(game, 'right', down)
  else if (PLUNGER_KEYS.includes(event.key)) {
    if (!(down && event.repeat)) setPlunger(game, down)
  } else return
  event.preventDefault()
}
const keyDown = (event: KeyboardEvent) => onKey(event, true)
const keyUp = (event: KeyboardEvent) => onKey(event, false)

const screen = usePixelScreen(canvas, WIDTH, SCREEN_H, 60, context => renderer.paint(context, game, frameDt))
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', keyDown)
  window.removeEventListener('keyup', keyUp)
})
</script>

<template>
  <div class="mx-auto grid w-full justify-items-center gap-1.5" data-pinball>
    <div class="relative grid w-full justify-items-center">
      <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)] select-none" :aria-label="t('games.pinball.name')" @pointerdown="onDown" @pointerup="onUp" @pointercancel="onUp" @contextmenu.prevent />
    </div>
    <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.pinball.controls') }}</p>
  </div>
</template>
