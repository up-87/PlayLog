<script setup lang="ts">
import { nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, soundOn, toggleSound, type SoundName } from '../retro/sound'
import { paint, SCREEN_H, SCREEN_W, type Extras } from './draw'
import { newRun, step } from './logic'

/**
 * Horizon Run: the road steers itself through its bends; the player moves the car left and right
 * round what lies on it, through orbs and boost arrows, ever faster, until the lives are gone.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const pad = usePad()
const best = bestScore(`playlog.horizon.best.${props.level}`)

const run = shallowRef(newRun(props.seed, props.level))
const extras: Extras = { time: 0, steer: 0, bits: [] }
const bestShown = ref(best.get())
/** Steering by touch or mouse: held on the left or right of the screen, or on the buttons below it. */
const pointerSteer = new Map<number, number>()
const buttonSteer = ref(0)
let ended = false

const SOUND: Record<string, SoundName> = { orb: 'coin', boost: 'dash', crash: 'boom', smash: 'kill', over: 'fall' }

function tick() {
  const r = run.value
  let steer = pad.axis().x + buttonSteer.value
  for (const value of pointerSteer.values()) steer += value
  steer = Math.max(-1, Math.min(1, steer))
  extras.steer += (steer - extras.steer) * 0.25
  step(r, { steer })
  pad.endStep()
  extras.time += 1 / 60
  for (const event of r.events) {
    const sound = SOUND[event.kind]
    if (sound) sfx(sound)
    if (event.kind === 'crash' || event.kind === 'smash') {
      for (let i = 0; i < 14; i++) {
        const angle = (i / 14) * Math.PI * 2
        extras.bits.push({ x: SCREEN_W / 2, y: SCREEN_H - 16, vx: Math.cos(angle) * 60, vy: Math.sin(angle) * 60 - 40, life: 0.6, color: event.kind === 'crash' ? '#ff8a2a' : '#ffe03a' })
      }
    }
  }
  r.events.length = 0
  for (const bit of extras.bits) {
    bit.vy += 160 / 60
    bit.x += bit.vx / 60
    bit.y += bit.vy / 60
    bit.life -= 1 / 60
  }
  extras.bits = extras.bits.filter(bit => bit.life > 0)
  if (r.over && !ended) {
    ended = true
    if (best.offer(r.score)) bestShown.value = r.score
    window.setTimeout(() => emit('finished', { outcome: 'DONE', score: r.score, text: t('games.horizon.result', { score: r.score, distance: Math.floor(r.s * 4), orbs: r.orbs }) }), 1200)
  }
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, SCREEN_W, SCREEN_H, () => (touch.value ? 170 : 80), context => paint(context, run.value, extras))
useFixedLoop(tick, () => screen.draw(), paused)
watch(touch, () => nextTick(screen.fit))

function aim(event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (event.clientX - box.left) / box.width - 0.5
  pointerSteer.set(event.pointerId, Math.abs(x) < 0.06 ? 0 : Math.sign(x))
}
function onDown(event: PointerEvent) {
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  aim(event)
}
function onMove(event: PointerEvent) {
  if (pointerSteer.has(event.pointerId)) aim(event)
}
function onUp(event: PointerEvent) {
  pointerSteer.delete(event.pointerId)
}
</script>

<template>
  <div class="grid justify-items-center gap-1" data-horizon>
    <canvas
      ref="canvas"
      class="mx-auto block touch-none border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)] select-none"
      :aria-label="t('games.horizon.name')"
      data-horizon-screen
      @pointerdown.prevent="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @contextmenu.prevent
    />
    <div v-if="touch" class="flex w-full max-w-[640px] justify-between gap-4 px-1 pt-1 select-none" data-horizon-buttons>
      <button
        v-for="side in [-1, 1]"
        :key="side"
        type="button"
        class="h-16 flex-1 touch-none border-2 border-foreground bg-card text-2xl font-black shadow-[3px_3px_0_var(--hard-shadow)]"
        :class="buttonSteer === side ? 'translate-y-0.5 bg-primary! shadow-none' : ''"
        :aria-label="side < 0 ? t('games.horizon.left') : t('games.horizon.right')"
        @pointerdown.prevent="buttonSteer = side"
        @pointerup="buttonSteer = 0"
        @pointercancel="buttonSteer = 0"
        @pointerleave="buttonSteer = 0"
        @contextmenu.prevent
      >{{ side < 0 ? '◀' : '▶' }}</button>
    </div>
    <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span v-if="!touch" data-horizon-keys>{{ t('games.horizon.keys') }}</span>
      <span v-else />
      <span class="ml-auto font-mono" data-horizon-best>{{ t('games.horizon.best', { score: bestShown }) }}</span>
      <button type="button" class="border-2 border-foreground/40 bg-card px-2 py-0.5 font-bold hover:border-foreground" :aria-pressed="soundOn" @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>
  </div>
</template>
