<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, type SoundName } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { paint, SCREEN_H, SCREEN_W, type Extras } from './draw'
import { newRun, step } from './logic'

/**
 * Void Lance: a side-scrolling shooter. Tap fire for pellets, hold it to charge the lance; the pod
 * clamps to nose or tail, and the pod key launches it or calls it back.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const pad = usePad()
const best = bestScore(`playlog.lance.best.${props.level}`)

const run = shallowRef(newRun(props.seed, props.level))
const extras: Extras = { time: 0, shake: 0 }
const bestShown = ref(best.get())
const shout = ref<{ text: string; sub?: string; until: number } | null>(null)
let ended = false
let hitSound = 0

const SOUND: Record<string, SoundName> = { lance: 'rocket', bigLance: 'power', boom: 'kill', bigBoom: 'boom', pickup: 'item', clamp: 'click', podOut: 'dash', podCall: 'whip', boss: 'alarm', lost: 'hurt', clear: 'clear', clink: 'tick' }

function announce(text: string, sub?: string, seconds = 2.5) {
  shout.value = { text, sub, until: extras.time + seconds }
}
announce(t('games.lance.stage', { n: 1 }), t('games.lance.stages.1'))

function tick() {
  const r = run.value
  const stageBefore = r.stageNo
  const axis = pad.axis()
  step(r, { x: axis.x, y: axis.y, fire: pad.held('a'), pod: pad.pressed('c') || pad.pressed('b') })
  pad.endStep()
  extras.time += 1 / 60
  extras.shake = Math.max(0, extras.shake - 1 / 30)
  if (shout.value && extras.time > shout.value.until) shout.value = null
  for (const event of r.events) {
    const sound = SOUND[event.kind]
    if (event.kind === 'hit') {
      if (extras.time > hitSound) {
        sfx('hit')
        hitSound = extras.time + 0.08
      }
    } else if (sound) sfx(sound)
    if (event.kind === 'bigBoom') extras.shake = 1
    if (event.kind === 'lost') extras.shake = 0.6
    if (event.kind === 'boss') announce(t('games.lance.warning'), t(`games.lance.bosses.${r.stageNo}`), 3)
    if (event.kind === 'clear') announce(t('games.lance.clear'))
  }
  if (r.stageNo !== stageBefore) announce(t('games.lance.stage', { n: r.stageNo }), t(`games.lance.stages.${r.stageNo}`))
  if ((r.phase === 'over' || r.phase === 'won') && !ended) {
    ended = true
    sfx(r.phase === 'won' ? 'win' : 'over')
    if (best.offer(r.score)) bestShown.value = r.score
    window.setTimeout(() => emit('finished', { outcome: r.phase === 'won' ? 'WON' : 'LOST', score: r.score, text: t('games.lance.result', { score: r.score, stage: r.stageNo, kills: r.kills }) }), 1500)
  }
}

const canvas = ref<HTMLCanvasElement | null>(null)
/** The overlays' box: the canvas's size on the page. */
const frameStyle = ref({ width: '0px', height: '0px' })
const screen = usePixelScreen(canvas, SCREEN_W, SCREEN_H, () => (touch.value ? 190 : 60), context => paint(context, run.value, extras))
useFixedLoop(tick, () => {
  screen.draw()
  const element = canvas.value
  if (element && element.style.width !== frameStyle.value.width) frameStyle.value = { width: element.style.width, height: element.style.height }
}, paused)
watch(touch, () => nextTick(screen.fit))

const touchButtons = computed(() => [
  { button: 'c' as const, label: '◎', title: t('games.lance.pod') },
  { button: 'a' as const, label: '✦', title: t('games.lance.fire') },
])
</script>

<template>
  <div class="grid justify-items-center gap-1" data-lance>
    <div class="relative w-full">
      <canvas
        ref="canvas"
        class="mx-auto block touch-none border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)] select-none"
        :aria-label="t('games.lance.name')"
        data-lance-screen
        @contextmenu.prevent
      />
      <div class="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 overflow-hidden" :style="frameStyle">
        <div v-if="shout" class="pointer-events-none absolute inset-x-0 top-1/3 grid justify-items-center gap-1 text-center font-mono text-white [text-shadow:2px_2px_0_#000]" data-lance-banner>
          <span class="text-2xl font-black tracking-widest uppercase">{{ shout.text }}</span>
          <span v-if="shout.sub" class="text-sm font-bold tracking-wider text-[#8fd8ff] uppercase">{{ shout.sub }}</span>
        </div>
      </div>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
    <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span class="ml-auto font-mono" data-lance-best>{{ t('games.lance.best', { score: bestShown }) }}</span>
    </div>
  </div>
</template>
