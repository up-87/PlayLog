<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore } from '../controls'
import { usePixelScreen } from '../pixels'
import { gameSwitch, useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, type SoundName } from '../retro/sound'
import { paint, SCREEN_H, SCREEN_W, type Extras } from './draw'
import { flap, newFlight, step } from './logic'

/**
 * Bumble Hop: tap to lift the bee, through the gaps between the bamboo stalks; one touch ends it.
 * With the items switch on, bubbles in the gaps hold a shield, slow time, a tiny bee or double points.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const pad = usePad()
const items = gameSwitch('bumble', 'items')
const best = bestScore(`playlog.bumble.best.${props.level}${items ? '.items' : ''}`)

const flight = shallowRef(newFlight(props.seed, props.level, items))
const extras: Extras = { time: 0, bits: [], flapAt: -1 }
const bestShown = ref(best.get())
let tapped = false
let ended = false

const SOUND: Record<string, SoundName> = { flap: 'jump', pass: 'coin', shield: 'hit', over: 'hurt' }

function burst(x: number, y: number, color: string, n = 12) {
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * Math.PI * 2
    extras.bits.push({ x, y, vx: Math.cos(angle) * 50, vy: Math.sin(angle) * 50 - 20, life: 0.6, color })
  }
}

function tick() {
  const f = flight.value
  if (tapped || pad.pressed('a') || pad.pressed('up') || pad.pressed('start')) {
    flap(f)
    extras.flapAt = extras.time
  }
  tapped = false
  pad.endStep()
  step(f)
  extras.time += 1 / 60
  for (const event of f.events) {
    const sound = event.kind.startsWith('item:') ? 'item' : SOUND[event.kind]
    if (sound) sfx(sound)
    if (event.kind === 'over') burst(event.x, event.y, '#ffc72a', 16)
    if (event.kind === 'shield') burst(event.x, event.y, '#3aa8ff')
    if (event.kind.startsWith('item:')) burst(event.x, event.y, '#ffffff', 8)
  }
  f.events.length = 0
  for (const bit of extras.bits) {
    bit.vy += 120 / 60
    bit.x += bit.vx / 60
    bit.y += bit.vy / 60
    bit.life -= 1 / 60
  }
  extras.bits = extras.bits.filter(bit => bit.life > 0)
  if (f.phase === 'over' && !ended) {
    ended = true
    if (best.offer(f.score)) bestShown.value = f.score
    window.setTimeout(() => emit('finished', { outcome: 'DONE', score: f.score, text: t('games.bumble.result', { score: f.score }), variant: items ? 'items' : undefined }), 1100)
  }
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, SCREEN_W, SCREEN_H, 40, context => paint(context, flight.value, extras))
useFixedLoop(tick, () => screen.draw(), paused)

function onDown() {
  tapped = true
}
</script>

<template>
  <div class="grid justify-items-center gap-1" data-bumble>
    <canvas
      ref="canvas"
      class="mx-auto block touch-none border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)] select-none"
      :aria-label="t('games.bumble.name')"
      data-bumble-screen
      @pointerdown.prevent="onDown"
      @contextmenu.prevent
    />
    <div class="flex w-full max-w-[640px] items-center justify-end gap-2 text-xs text-muted-foreground">
      <span v-if="items" data-bumble-items><GameIcon name="gift" /></span>
      <span class="font-mono" data-bumble-best>{{ t('games.bumble.best', { score: bestShown }) }}</span>
    </div>
  </div>
</template>
