<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useTouchScreen } from '../controls'
import { useI18n } from 'vue-i18n'
import { usePixelScreen } from '../pixels'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { fitScreen } from '../quest/view'
import { drawGame, drawMap, SCREEN_H } from './draw'
import { goal, newGame, placeName, snapshot, step, usable, type Line, type Save } from './logic'

/**
 * Lantern Isle: an island whose lighthouse went dark the night of the storm, its four flames
 * taken by the Drowned King and hidden in four dungeons, and Wren in the yellow hood to bring them
 * back. The island is walked freely, the dungeons a room at a time; the journey is kept on this
 * device as it goes.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Save>()

const seedNumber = [...props.seed].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7)
const game = shallowRef(newGame(props.level, keeper.restored, seedNumber))
const pad = usePad()
// On the dev server the game can be looked at from the console (for checking places by hand).
if (import.meta.env.DEV) (window as unknown as { lantern?: unknown }).lantern = game
const menu = ref(false)
const touch = useTouchScreen()
let done = false

/** What the talk box shows, copied from the game each frame it changes. */
const talk = ref<{ line: Line; speaker?: string; options?: Line[]; pick: number; more: boolean }>()
const banner = ref<string>()
/** The name of the part of the island just walked into, shown for a moment. */
const place = ref<string>()
let lastPlace = ''
let placeTimer = 0

function lineText(line: Line) {
  return t(`games.lantern.${line.key}`, line.values ?? {})
}

function tick() {
  const g = game.value
  if (pad.pressed('start') && (g.phase === 'play' || menu.value)) menu.value = !menu.value
  if (menu.value) {
    if (pad.pressed('c') || pad.pressed('right') || pad.pressed('left')) {
      const owned = usable(g)
      if (owned.length) g.save.selected = owned[(owned.indexOf(g.save.selected as never) + (pad.pressed('left') ? owned.length - 1 : 1)) % owned.length] ?? null
    }
    if (pad.pressed('a') || pad.pressed('b')) menu.value = false
    pad.endStep()
    return
  }
  const axis = pad.axis()
  step(g, {
    dx: axis.x,
    dy: axis.y,
    attack: pad.pressed('a'),
    item: pad.pressed('b'),
    next: pad.pressed('c'),
    up: pad.pressed('up'),
    down: pad.pressed('down'),
    hold: pad.held('a'),
  })
  pad.endStep()
  for (const sound of g.sounds) sfx(sound)
  g.sounds.length = 0
  if (g.dirty) {
    g.dirty = false
    keeper.save(snapshot(g))
  }
  if (g.phase === 'won' && !done) {
    done = true
    const seconds = Math.floor(g.save.time)
    const time = `${Math.floor(seconds / 3600) ? `${Math.floor(seconds / 3600)}:` : ''}${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
    window.setTimeout(() => emit('finished', { outcome: 'WON', text: t('games.lantern.result', { time, deaths: g.save.deaths }) }), 600)
  }
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, fitScreen, SCREEN_H, () => (touch.value ? 232 : 62), context => {
  const g = game.value
  const time = performance.now() / 1000
  drawGame(context, g, time)
  if (menu.value) drawMap(context, g, time)
})

/** The canvas's width on the page, which the talk box and the map's words keep to. */
const frameWidth = ref('0px')
/** How many page pixels a screen pixel is: the words over the screen grow with it (full screen). */
const frameScale = ref(2)
const words = computed(() => {
  const k = frameScale.value
  return {
    talk: { fontSize: `${Math.max(13, Math.min(22, k * 4)).toFixed(1)}px`, maxWidth: `${Math.round(270 * k)}px` },
    place: { fontSize: `${Math.max(16, Math.min(34, k * 6)).toFixed(1)}px` },
    banner: { fontSize: `${Math.max(14, Math.min(26, k * 4.6)).toFixed(1)}px` },
    menu: { fontSize: `${Math.max(12, Math.min(20, k * 3.6)).toFixed(1)}px` },
  }
})

function draw() {
  screen.draw()
  const width = canvas.value?.style.width
  if (width && width !== frameWidth.value) {
    frameWidth.value = width
    frameScale.value = (parseFloat(canvas.value?.style.height ?? '') || SCREEN_H * 2) / SCREEN_H
  }
  const g = game.value
  const now = g.talk
  if (!now) talk.value = undefined
  else {
    const last = now.index >= now.lines.length - 1
    const line = now.lines[now.index]!
    const options = last ? now.choice?.options : undefined
    const pick = now.choice?.pick ?? 0
    const was = talk.value
    if (!was || was.line !== line || was.pick !== pick || was.options !== options) talk.value = { line, speaker: now.speaker, options, pick, more: !last }
  }
  const b = g.banner ? t(`games.lantern.${g.banner.key}`) : undefined
  if (b !== banner.value) banner.value = b
  const here = placeName(g)
  // Not while a scene shows somewhere else: the name comes when the view is back with the hero.
  if (here !== lastPlace && g.phase === 'play' && !g.cine?.actors.length) {
    lastPlace = here
    place.value = t(`games.lantern.places.${here}`)
    window.clearTimeout(placeTimer)
    placeTimer = window.setTimeout(() => { place.value = undefined }, 2600)
  }
}

useFixedLoop(tick, draw, paused)

const items = computed(() => {
  void menu.value
  return game.value.save.items
})
/** What to do next, shown with the map. */
const aim = computed(() => {
  void menu.value
  return t(`games.lantern.${goal(game.value).key}`)
})
// The pad comes and goes with a finger or the mouse: the screen makes room for it.
watch(touch, () => nextTick(screen.fit))
const touchButtons = computed(() => [
  { button: 'c' as const, label: '⟳', title: t('games.lantern.touch.next') },
  { button: 'start' as const, label: '☰', title: t('games.lantern.touch.map') },
  { button: 'b' as const, label: 'B', title: t('games.lantern.touch.item') },
  { button: 'a' as const, label: 'A', title: t('games.lantern.touch.sword') },
])
</script>

<template>
  <div class="grid justify-items-center gap-1" data-lantern>
    <div class="relative w-full">
      <canvas ref="canvas" class="mx-auto block border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.lantern.name')" data-lantern-screen />
      <div class="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2" :style="{ width: frameWidth }">
      <p v-if="place && !banner && !talk" class="pointer-events-none absolute inset-x-0 top-[13%] m-0 text-center font-serif font-black tracking-wide text-white italic [text-shadow:2px_2px_0_#000] transition-opacity" :style="words.place" data-lantern-place>{{ place }}</p>
      <p v-if="banner" class="pointer-events-none absolute inset-x-0 top-[12%] m-0 text-center font-mono font-black tracking-widest text-[#ffd23f] uppercase [text-shadow:2px_2px_0_#000]" :style="words.banner" data-lantern-banner>{{ banner }}</p>
      <div v-if="talk" class="pointer-events-auto absolute bottom-[4%] left-1/2 w-[94%] -translate-x-1/2 border-2 border-[#ffd23f] bg-[#141018]/95 px-3 py-2 font-mono leading-snug text-white shadow-[3px_3px_0_#000]" data-lantern-talk :style="words.talk">
        <p v-if="talk.speaker" class="m-0 mb-0.5 text-[0.85em] font-black tracking-wide text-[#ffd23f] uppercase">{{ t(`games.lantern.names.${talk.speaker}`) }}</p>
        <p class="m-0 whitespace-pre-line">{{ lineText(talk.line) }}</p>
        <ul v-if="talk.options" class="m-0 mt-1 grid list-none gap-0.5 p-0" data-lantern-options>
          <li v-for="(option, index) in talk.options" :key="index" :class="index === talk.pick ? 'text-[#ffd23f]' : 'text-white/70'">{{ index === talk.pick ? '▶' : '  ' }} {{ lineText(option) }}</li>
        </ul>
        <span v-if="talk.more" class="absolute right-2 bottom-1 animate-pulse text-[#ffd23f]">▼</span>
      </div>
      <div v-if="menu" class="pointer-events-none absolute inset-x-0 bottom-[6%] grid justify-items-center gap-1 font-mono text-white" :style="words.menu" data-lantern-menu>
        <p class="m-0 text-[0.9em] font-black tracking-widest text-[#ffd23f] uppercase">{{ t(`games.lantern.areas.${game.save.area}`) }}</p>
        <p class="m-0 flex flex-wrap justify-center gap-x-3">
          <span v-for="item in items" :key="item" :class="item === game.save.selected ? 'text-[#ffd23f]' : ''">{{ item === game.save.selected ? '▶ ' : '' }}{{ t(`games.lantern.itemNames.${item}`) }}</span>
        </p>
        <p class="m-0 max-w-[90%] text-center text-[#a8d8ff]" data-lantern-goal>{{ aim }}</p>
        <p class="m-0 text-white/60">{{ t('games.lantern.menuHint') }}</p>
      </div>
      </div>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>
