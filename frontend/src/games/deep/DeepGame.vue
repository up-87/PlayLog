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
import { drawGame, drawMap, SCREEN_H, SCREEN_W } from './draw'
import { newGame, step, type Message, type Save } from './logic'

/**
 * Signal Deep: a salvage probe sent down to a research station lost under the ice, where
 * something crystalline has grown through the corridors. Each thing it finds opens more of the
 * station; save stations keep the way so far on this device.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Save>()

const seedNumber = [...props.seed].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 11)
const game = shallowRef(newGame(props.level, keeper.restored, seedNumber))
const pad = usePad()
const touch = useTouchScreen()
const menu = ref(false)
let done = false

const message = ref<Message>()
const banner = ref<string>()
const frameWidth = ref('0px')

function tick() {
  const g = game.value
  if (pad.pressed('start') && (g.phase === 'play' || menu.value)) menu.value = !menu.value
  if (menu.value) {
    if (pad.pressed('a') || pad.pressed('b')) menu.value = false
    pad.endStep()
    return
  }
  step(g, {
    x: pad.axis().x,
    up: pad.held('up'),
    down: pad.held('down'),
    use: pad.pressed('up'),
    jump: pad.pressed('a'),
    jumpHeld: pad.held('a'),
    fire: pad.held('b'),
    toggle: pad.pressed('c'),
    dash: pad.pressed('d'),
    confirm: pad.pressed('a') || pad.pressed('b'),
  })
  pad.endStep()
  for (const sound of g.sounds) sfx(sound)
  g.sounds.length = 0
  if (g.dirty) {
    g.dirty = false
    // What is kept is the last save station (or the start of the escape), with the map and logs seen since.
    keeper.save({ ...g.checkpoint, time: g.save.time, deaths: g.save.deaths, explored: [...g.save.explored], logs: [...g.save.logs] })
  }
  if (g.phase === 'won' && !done) {
    done = true
    const seconds = Math.floor(g.save.time)
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    const found = g.save.taken.length + g.save.items.length
    window.setTimeout(() => emit('finished', { outcome: 'WON', text: t('games.deep.result', { time, found, deaths: g.save.deaths }) }), 400)
  }
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, SCREEN_W, SCREEN_H, () => (touch.value ? 260 : 80), context => {
  const g = game.value
  const time = performance.now() / 1000
  drawGame(context, g, time)
  if (menu.value) drawMap(context, g, time)
})

function draw() {
  screen.draw()
  const width = canvas.value?.style.width
  if (width && width !== frameWidth.value) frameWidth.value = width
  const g = game.value
  if (g.message !== message.value) message.value = g.message
  const b = g.banner ? t(`games.deep.${g.banner.key}`) : undefined
  if (b !== banner.value) banner.value = b
}

useFixedLoop(tick, draw, paused)

// The pad comes and goes with a finger or the mouse: the screen makes room for it.
watch(touch, () => nextTick(screen.fit))
const touchButtons = computed(() => [
  { button: 'c' as const, label: '🚀', title: t('games.deep.touch.rockets') },
  { button: 'd' as const, label: '»', title: t('games.deep.touch.dash') },
  { button: 'start' as const, label: '☰', title: t('games.deep.touch.map') },
  { button: 'b' as const, label: 'B', title: t('games.deep.touch.fire') },
  { button: 'a' as const, label: 'A', title: t('games.deep.touch.jump') },
])
</script>

<template>
  <div class="grid justify-items-center gap-1" data-deep>
    <div class="relative w-full">
      <canvas ref="canvas" class="mx-auto block border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.deep.name')" data-deep-screen />
      <div class="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2" :style="{ width: frameWidth }">
        <p v-if="banner" class="absolute inset-x-0 top-[14%] m-0 text-center font-mono text-sm font-black tracking-widest text-[#ff5a5a] uppercase [text-shadow:2px_2px_0_#000]" data-deep-banner>{{ banner }}</p>
        <div v-if="message" class="absolute inset-x-[4%] bottom-[5%] border-2 bg-[#06070d]/95 px-3 py-2 font-mono text-[0.8rem] leading-snug text-white shadow-[3px_3px_0_#000] sm:text-sm" :class="message.log ? 'border-[#3aff8a]' : 'border-[#3ad6ff]'" data-deep-message>
          <p v-if="message.log" class="m-0 mb-1 text-[0.7rem] font-black tracking-widest text-[#3aff8a] uppercase">{{ t('games.deep.logTitle') }}</p>
          <p class="m-0 whitespace-pre-line">{{ t(`games.deep.${message.key}`, message.values ?? {}) }}</p>
          <span class="absolute right-2 bottom-1 animate-pulse text-[#3ad6ff]">▼</span>
        </div>
        <p v-if="menu" class="absolute inset-x-0 bottom-[4%] m-0 text-center font-mono text-xs text-white/70" data-deep-menu>{{ t('games.deep.mapHint') }}</p>
      </div>
    </div>
    <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span v-if="!touch" data-deep-keys>{{ t('games.deep.keys') }}</span>
      <span v-else />
      <button type="button" class="border-2 border-foreground/40 bg-card px-2 py-0.5 font-bold hover:border-foreground" :aria-pressed="soundOn" data-deep-sound @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>
