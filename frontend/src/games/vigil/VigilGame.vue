<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useTouchScreen } from '../controls'
import { useI18n } from 'vue-i18n'
import { usePixelScreen } from '../pixels'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, soundOn, toggleSound } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { drawGame, SCREEN_H, SCREEN_W } from './draw'
import { continueGame, newGame, snapshot, step, type Save } from './logic'
import { STAGES } from './world'

/**
 * Night Vigil: Mira climbs Duke Valdris's keep in one night, stage by stage, with a chain whip and
 * what the candles give. Each section reached is kept on this device; lives lost are lost.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Save>()

const seedNumber = [...props.seed].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7)
const game = shallowRef(newGame(props.level, keeper.restored, seedNumber))
const pad = usePad()
const touch = useTouchScreen()
let done = false

const card = ref<string>()
const phase = ref(game.value.phase)
const frameWidth = ref('0px')

function finish(result: GameResult) {
  if (done) return
  done = true
  window.setTimeout(() => emit('finished', result), 300)
}

function goOn() {
  continueGame(game.value)
  game.value.sounds.push('save')
}

function giveUp() {
  finish({ outcome: 'LOST', score: game.value.save.score, text: t('games.vigil.lost', { score: game.value.save.score, stage: game.value.save.stage + 1 }) })
}

function tick() {
  const g = game.value
  if (g.phase === 'over') {
    if (pad.pressed('a') || pad.pressed('start')) goOn()
    else if (pad.pressed('b')) giveUp()
    pad.endStep()
    return
  }
  step(g, {
    x: pad.axis().x,
    up: pad.held('up'),
    down: pad.held('down'),
    jump: pad.pressed('a'),
    attack: pad.pressed('b'),
    sub: pad.pressed('c'),
    confirm: pad.pressed('a') || pad.pressed('b') || pad.pressed('start'),
  })
  pad.endStep()
  for (const sound of g.sounds) sfx(sound)
  g.sounds.length = 0
  if (g.dirty) {
    g.dirty = false
    keeper.save(snapshot(g))
  }
  if (g.phase === 'won') {
    const seconds = Math.floor(g.save.time)
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    finish({ outcome: 'WON', score: g.save.score, text: t('games.vigil.result', { score: g.save.score, time }) })
  }
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, SCREEN_W, SCREEN_H, () => (touch.value ? 260 : 80), context => drawGame(context, game.value, performance.now() / 1000))

function draw() {
  screen.draw()
  const width = canvas.value?.style.width
  if (width && width !== frameWidth.value) frameWidth.value = width
  const g = game.value
  if (g.card?.key !== card.value) card.value = g.card?.key
  if (g.phase !== phase.value) phase.value = g.phase
}

useFixedLoop(tick, draw, paused)

/** The words of the card shown: a stage's number, name and line, or a passage of the story. */
const cardText = computed(() => {
  const key = card.value
  if (!key) return undefined
  if (key.startsWith('stages.')) {
    const index = STAGES.findIndex(stage => `stages.${stage.key}` === key)
    return { over: t('games.vigil.stage', { n: index + 1 }), title: t(`games.vigil.${key}.name`), text: t(`games.vigil.${key}.line`) }
  }
  return { text: t(`games.vigil.${key}`) }
})

// The pad comes and goes with a finger or the mouse: the screen makes room for it.
watch(touch, () => nextTick(screen.fit))
const touchButtons = computed(() => [
  { button: 'c' as const, label: '🗡', title: t('games.vigil.touch.sub') },
  { button: 'b' as const, label: 'B', title: t('games.vigil.touch.whip') },
  { button: 'a' as const, label: 'A', title: t('games.vigil.touch.jump') },
])
</script>

<template>
  <div class="grid justify-items-center gap-1" data-vigil>
    <div class="relative w-full">
      <canvas ref="canvas" class="mx-auto block border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.vigil.name')" data-vigil-screen />
      <div class="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2" :style="{ width: frameWidth }">
        <div v-if="cardText && phase === 'card'" class="absolute inset-x-[8%] top-[24%] bottom-[6%] grid content-center justify-items-center gap-2 text-center font-mono text-white" data-vigil-card>
          <p v-if="cardText.over" class="m-0 text-xs font-black tracking-[0.3em] text-[#ff5a6a] uppercase">{{ cardText.over }}</p>
          <p v-if="cardText.title" class="m-0 font-serif text-xl font-black tracking-wide text-[#ffd23f] [text-shadow:2px_2px_0_#000] sm:text-2xl">{{ cardText.title }}</p>
          <p class="m-0 max-w-[34rem] text-[0.78rem] leading-snug whitespace-pre-line sm:text-sm">{{ cardText.text }}</p>
          <span class="animate-pulse text-xs text-white/60">▼ {{ t('games.vigil.onward') }}</span>
        </div>
        <div v-if="phase === 'over'" class="pointer-events-auto absolute inset-x-[8%] top-[28%] bottom-[8%] grid content-center justify-items-center gap-3 text-center font-mono text-white" data-vigil-over>
          <p class="m-0 font-serif text-2xl font-black tracking-widest text-[#ff3a5a] uppercase [text-shadow:2px_2px_0_#000]">{{ t('games.vigil.over') }}</p>
          <p class="m-0 text-xs text-white/80">{{ t('games.vigil.continueHint', { score: game.save.score }) }}</p>
          <div class="flex gap-3">
            <button type="button" class="border-2 border-black bg-[#ffd23f] px-3 py-1 text-sm font-black text-black shadow-[3px_3px_0_#000]" data-vigil-continue @click="goOn">{{ t('games.vigil.continue') }}</button>
            <button type="button" class="border-2 border-white/60 bg-black px-3 py-1 text-sm font-bold text-white shadow-[3px_3px_0_#000]" data-vigil-end @click="giveUp">{{ t('games.vigil.end') }}</button>
          </div>
        </div>
      </div>
    </div>
    <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span v-if="!touch" data-vigil-keys>{{ t('games.vigil.keys') }}</span>
      <span v-else />
      <button type="button" class="border-2 border-foreground/40 bg-card px-2 py-0.5 font-bold hover:border-foreground" :aria-pressed="soundOn" data-vigil-sound @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>
