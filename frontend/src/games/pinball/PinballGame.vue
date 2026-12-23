<script setup lang="ts">
import { sfx, type SoundName } from '../audio'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { createRenderer, DMD_H } from './draw'
import { grouped } from './font'
import { ballWaiting, HEIGHT, newPinball, setFlipper, setPlunger, step, WIDTH } from './logic'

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

// ---- The screen: as large as the panel lets it; on a short one, a window onto the table that follows the ball ----

const buffer = document.createElement('canvas')
let view = HEIGHT
/** The least of the table's height a window shows: less and the ball comes down unseen. */
const LEAST_VIEW = 230
function fit() {
  const element = canvas.value
  if (!element?.parentElement) return
  const area = element.closest<HTMLElement>('[data-game-area]')
  const room = Math.max(200, (area?.clientHeight || window.innerHeight * 0.8) - 8)
  const across = element.parentElement.clientWidth / WIDTH
  // Whole if that is large enough, else zoomed in as far as the width and the least window allow.
  const whole = room / (HEIGHT + DMD_H)
  const scale = Math.min(across, Math.max(whole, Math.min(room / (LEAST_VIEW + DMD_H), 2.6)))
  view = Math.min(HEIGHT, Math.floor(room / scale) - DMD_H)
  buffer.width = WIDTH
  buffer.height = DMD_H + view
  const ratio = window.devicePixelRatio || 1
  element.style.width = `${Math.floor(WIDTH * scale)}px`
  element.style.height = `${Math.floor((DMD_H + view) * scale)}px`
  element.width = Math.round(WIDTH * scale * ratio)
  element.height = Math.round((DMD_H + view) * scale * ratio)
}
function draw(dt: number) {
  const element = canvas.value
  const screen = element?.getContext('2d')
  const context = buffer.getContext('2d')
  if (!element || !screen || !context) return
  renderer.paint(context, game, dt, view)
  screen.imageSmoothingEnabled = false
  screen.drawImage(buffer, 0, 0, element.width, element.height)
}

let frame = 0
let last = 0
let ended = false

/** One sound a frame for what happened on the table, the loudest first. */
const LOUD: Record<string, SoundName> = { drain: 'fall', jackpot: 'item', multiball: 'secret', extraBall: 'item', locked: 'key', super: 'power', ramp: 'rocket', scoop: 'drop', kickout: 'boom', bumper: 'hit', sling: 'bounce', target: 'pop', lane: 'coin', laneAgain: 'coin', lanes: 'clear', orbit: 'dash', spinner: 'tick', bank: 'clear', combo: 'match', kickback: 'dash', saved: 'heart', shootAgain: 'heart' }
const ORDER = Object.keys(LOUD)
function pinballSounds(events: readonly { kind: string }[]) {
  const loudest = events.map(event => event.kind).filter(kind => kind in LOUD).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0]
  if (loudest) sfx(LOUD[loudest]!)
}
function tick(now: number) {
  const dt = Math.min(1 / 30, (now - last) / 1000)
  last = now
  if (!paused.value && !game.over) {
    step(game, dt)
    renderer.events(game.events)
    pinballSounds(game.events)
    if (game.over && !ended) {
      ended = true
      best.offer(game.score)
      window.setTimeout(() => emit('finished', { outcome: 'DONE', score: game.score }), 2500)
    }
  }
  draw(paused.value ? 0 : dt)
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
  else {
    setFlipper(game, what, true)
    sfx('click')
  }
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
  if (LEFT_KEYS.includes(event.key) || RIGHT_KEYS.includes(event.key)) {
    if (down && !event.repeat) sfx('click')
    setFlipper(game, LEFT_KEYS.includes(event.key) ? 'left' : 'right', down)
  }
  else if (PLUNGER_KEYS.includes(event.key)) {
    if (!(down && event.repeat)) setPlunger(game, down)
  } else return
  event.preventDefault()
}
const keyDown = (event: KeyboardEvent) => onKey(event, true)
const keyUp = (event: KeyboardEvent) => onKey(event, false)

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(fit)
  const element = canvas.value!
  observer.observe(element.parentElement!)
  const area = element.closest('[data-game-area]')
  if (area) observer.observe(area)
  fit()
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', keyDown)
  window.removeEventListener('keyup', keyUp)
})
</script>

<template>
  <div class="mx-auto grid w-full justify-items-center" data-pinball>
    <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)] select-none" :aria-label="t('games.pinball.name')" @pointerdown="onDown" @pointerup="onUp" @pointercancel="onUp" @contextmenu.prevent />
  </div>
</template>
