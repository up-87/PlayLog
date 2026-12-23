<script setup lang="ts">
import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx, type SoundName } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { H, W } from '../shmup/core'
import { paint, SCREEN_H, SCREEN_W, type Extras } from './draw'
import { CRAFTS, newRun, step } from './logic'

/**
 * Teacup Squadron: pick a teapot, a toaster or a rubber duck, then shoot your way through cakes,
 * a bathroom and a disco on the moon. The bosses talk in speech bubbles; fortune cookies say what
 * they did in a little bubble by the ship.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t, tm } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const pad = usePad()
const best = bestScore(`playlog.teacup.best.${props.level}`)

const run = shallowRef(newRun(props.seed, props.level))
const extras: Extras = { time: 0, shake: 0 }
const bestShown = ref(best.get())
const view = reactive({ phase: run.value.phase as string, craft: run.value.craft as string, stage: 1 })
const shout = ref<{ text: string; sub?: string; until: number } | null>(null)
const quip = ref<{ text: string; x: number; y: number } | null>(null)
const fortune = ref<{ text: string; x: number; y: number; until: number } | null>(null)
let ended = false
let quipKey = ''

const SOUND: Record<string, SoundName> = { pop: 'pop', bigPop: 'boom', sugar: 'coin', fortune: 'secret', bomb: 'clear', whistle: 'power', shield: 'bounce', lost: 'hurt', boss: 'boss', clear: 'win', choose: 'click', start: 'item' }

function announce(text: string, sub?: string, seconds = 2.5) {
  shout.value = { text, sub, until: extras.time + seconds }
}

/** One of the lines under [key] in the texts (an array), picked by the time. */
function line(key: string) {
  const lines = tm(`games.teacup.quips.${key}`) as unknown
  if (Array.isArray(lines) && lines.length) return t(`games.teacup.quips.${key}.${Math.floor(extras.time * 7) % lines.length}`)
  return t(`games.teacup.quips.${key}`)
}

function tick() {
  const r = run.value
  const stageBefore = r.stageNo
  const axis = pad.axis()
  step(r, { x: axis.x, y: axis.y, fire: r.phase === 'pick' ? pad.pressed('a') || pad.pressed('start') : pad.held('a'), bomb: pad.pressed('b') || pad.pressed('c'), left: pad.pressed('left'), right: pad.pressed('right') })
  pad.endStep()
  extras.time += 1 / 60
  extras.shake = Math.max(0, extras.shake - 1 / 30)
  if (shout.value && extras.time > shout.value.until) shout.value = null
  if (fortune.value && extras.time > fortune.value.until) fortune.value = null
  for (const event of r.events) {
    const sound = SOUND[event.kind]
    if (sound) sfx(sound)
    if (event.kind === 'bigPop' || event.kind === 'bomb') extras.shake = 1
    if (event.kind === 'start') announce(t('games.teacup.stage', { n: 1 }), t('games.teacup.stages.1'))
    if (event.kind === 'boss') announce(t('games.teacup.warning'), t(`games.teacup.bosses.${r.stageNo}`), 2.5)
    if (event.kind === 'fortune' || event.kind === 'shield' || event.kind === 'sugar') {
      const text = event.kind === 'fortune' ? t(`games.teacup.fortunes.${event.text}`) : event.kind === 'shield' ? t('games.teacup.shieldPop') : t('games.teacup.sweeter', { n: event.text })
      fortune.value = { text, x: r.ship.x, y: r.ship.y, until: extras.time + 1.8 }
    }
  }
  if (fortune.value) Object.assign(fortune.value, { x: r.ship.x, y: r.ship.y })
  // The boss's line, over its head.
  if (r.quip) {
    const boss = r.foes.find(foe => foe.boss)
    if (r.quip.key !== quipKey) {
      quipKey = r.quip.key
      quip.value = { text: line(r.quip.key), x: boss?.x ?? W - 70, y: (boss?.y ?? H / 2) - 30 }
    } else if (quip.value && boss) Object.assign(quip.value, { x: boss.x, y: boss.y - 30 })
  } else if (quip.value) {
    quip.value = null
    quipKey = ''
  }
  if (r.stageNo !== stageBefore) announce(t('games.teacup.stage', { n: r.stageNo }), t(`games.teacup.stages.${r.stageNo}`))
  view.phase = r.phase
  view.craft = r.craft
  view.stage = r.stageNo
  if ((r.phase === 'over' || r.phase === 'won') && !ended) {
    ended = true
    sfx(r.phase === 'won' ? 'win' : 'over')
    if (best.offer(r.score)) bestShown.value = r.score
    window.setTimeout(() => emit('finished', { outcome: r.phase === 'won' ? 'WON' : 'LOST', score: r.score, text: t('games.teacup.result', { score: r.score, stage: r.stageNo, craft: t(`games.teacup.crafts.${r.craft}.name`) }) }), 1500)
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

/** On the pick screen, a tap on a ship picks it, a second tap takes off. */
function onDown(event: PointerEvent) {
  const r = run.value
  if (r.phase !== 'pick') return
  const at = screen.toScreen(event.clientX, event.clientY)
  const i = Math.round((at.x - W / 2) / 90) + 1
  const craft = CRAFTS[Math.max(0, Math.min(2, i))]!
  if (craft === r.craft) pad.set('tap', 'start', true)
  else r.craft = craft
  view.craft = r.craft
  sfx('click')
}
function onUp() {
  pad.set('tap', 'start', false)
}

const percent = (x: number, y: number) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` })
const touchButtons = computed(() => [
  { button: 'b' as const, label: '♨', title: t('games.teacup.kettle') },
  { button: 'a' as const, label: '✦', title: t('games.teacup.fire') },
])
</script>

<template>
  <div class="grid justify-items-center gap-1" data-teacup>
    <div class="relative w-full">
      <canvas
        ref="canvas"
        class="mx-auto block touch-none border-2 border-foreground bg-[#ffe6f2] [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)] select-none"
        :aria-label="t('games.teacup.name')"
        data-teacup-screen
        @pointerdown.prevent="onDown"
        @pointerup="onUp"
        @pointercancel="onUp"
        @contextmenu.prevent
      />
      <div class="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 overflow-hidden" :style="frameStyle">
        <template v-if="view.phase === 'pick'">
          <p class="pointer-events-none absolute inset-x-0 top-[6%] m-0 text-center font-mono text-lg font-black text-[#3a2a4a] [text-shadow:1px_1px_0_#fff]" data-teacup-pick>{{ t('games.teacup.pick') }}</p>
          <p class="pointer-events-none absolute inset-x-0 top-[68%] m-0 text-center font-mono text-base font-black text-[#3a2a4a]">{{ t(`games.teacup.crafts.${view.craft}.name`) }}</p>
          <p class="pointer-events-none absolute inset-x-4 top-[78%] m-0 text-center text-xs text-[#3a2a4a]">{{ t(`games.teacup.crafts.${view.craft}.hint`) }}</p>
          <p class="pointer-events-none absolute inset-x-0 bottom-[3%] m-0 text-center font-mono text-[0.65rem] text-[#3a2a4a]/70">{{ touch ? t('games.teacup.pickTouch') : t('games.teacup.pickKeys') }}</p>
        </template>
        <div v-if="shout" class="pointer-events-none absolute inset-x-0 top-1/3 grid justify-items-center gap-1 text-center font-mono" :class="view.stage === 3 ? 'text-white [text-shadow:2px_2px_0_#000]' : 'text-[#3a2a4a] [text-shadow:2px_2px_0_#fff]'" data-teacup-banner>
          <span class="text-2xl font-black tracking-widest uppercase">{{ shout.text }}</span>
          <span v-if="shout.sub" class="text-sm font-bold tracking-wider text-[#ff5a9a] uppercase">{{ shout.sub }}</span>
        </div>
        <div
          v-if="quip"
          class="pointer-events-none absolute max-w-[45%] -translate-x-3/4 -translate-y-full border-2 border-[#3a2a4a] bg-white px-2 py-1 text-center text-xs leading-tight font-bold text-[#3a2a4a] shadow-[2px_2px_0_#3a2a4a]"
          :style="percent(quip.x, quip.y)"
          data-teacup-quip
        >{{ quip.text }}<span class="absolute -bottom-2 left-3/4 size-3 rotate-45 border-r-2 border-b-2 border-[#3a2a4a] bg-white" /></div>
        <div
          v-if="fortune"
          class="pointer-events-none absolute -translate-x-1/2 -translate-y-[180%] border-2 border-[#3a2a4a] bg-[#fff8d8] px-1.5 text-[0.7rem] font-black whitespace-nowrap text-[#3a2a4a]"
          :style="percent(fortune.x, fortune.y)"
          data-teacup-fortune
        >{{ fortune.text }}</div>
      </div>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
    <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span class="ml-auto font-mono" data-teacup-best>{{ t('games.teacup.best', { score: bestShown }) }}</span>
    </div>
  </div>
</template>
