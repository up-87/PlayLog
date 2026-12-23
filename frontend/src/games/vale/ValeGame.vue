<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTouchScreen } from '../controls'
import { camera, type Frame, project, Renderer, Scene } from '../poly/render'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { BASE_KEYS, usePad } from '../retro/pad'
import { sfx, type SoundName } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { buildFrame, cameraOf, fixedScene, LOOKS } from './draw'
import { actionOf, newWorld, type Progress, step } from './logic'

/**
 * Ember Vale: a 3D adventure with sword and shield. Walk with the stick or keys, A to swing (or
 * talk, or open), B to raise the shield, C to lock on, Shift to roll, E for the slingshot.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t, tm } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const pad = usePad({ ...BASE_KEYS, e: 'start', r: 'start', enter: 'start' })
const keeper = useGameSave<Progress>()

const world = shallowRef(newWorld(props.seed, props.level, keeper.restored))
const hud = reactive({ hp: 6, max: 6, embers: 0, keys: 0, bigKey: false, sling: false, seeds: 0, potion: false, action: '' as string, sword: false })
const shout = ref<{ text: string; until: number } | null>(null)
const bubble = ref<{ text: string; x: number; y: number; who: string } | null>(null)
const failed = ref(false)
let time = 0
let ended = false
let bubbleKey = ''

const SOUND: Record<string, SoundName> = {
  swing: 'swing', spin: 'whip', roll: 'dash', hit: 'hit', poof: 'kill', clink: 'tick', block: 'bounce', hurt: 'hurt', cut: 'pop', pot: 'drop', pick: 'coin',
  chest: 'secret', unlock: 'key', bigDoor: 'door', shutter: 'open', push: 'push', plate: 'click', eyeHit: 'secret', stun: 'power', bossDown: 'boss', talk: 'talk',
  sling: 'shot', lock: 'click', potion: 'heart', faint: 'fall', buy: 'coin', item: 'item', roar: 'boom', spit: 'pop', charge: 'dash', thud: 'tick',
}

function announce(text: string, seconds = 2.6) {
  shout.value = { text, until: time + seconds }
}
announce(t(`games.vale.places.${world.value.area.id}`))

/** One of the lines under [key] (an array in the texts), chosen by how often it has been heard. */
const heard = new Map<string, number>()
function line(key: string) {
  const lines = tm(`games.vale.talk.${key}`) as unknown
  if (Array.isArray(lines)) {
    const n = heard.get(key) ?? 0
    heard.set(key, n + 1)
    return t(`games.vale.talk.${key}.${n % lines.length}`)
  }
  return t(`games.vale.talk.${key}`)
}

let fixedArea = ''
function tick() {
  const w = world.value
  const axis = pad.axis()
  step(w, { x: axis.x, y: axis.y, sword: pad.pressed('a'), swordHeld: pad.held('a'), shield: pad.held('b'), lock: pad.pressed('c'), roll: pad.pressed('d'), item: pad.pressed('start') })
  pad.endStep()
  time += 1 / 60
  if (shout.value && time > shout.value.until) shout.value = null
  for (const event of w.events) {
    const sound = SOUND[event.kind]
    if (sound) sfx(sound)
    if (event.kind === 'area') {
      announce(t(`games.vale.places.${event.text}`))
      fixedArea = ''
    }
    if (event.kind === 'save') keeper.save(JSON.parse(JSON.stringify(w.p)) as Progress)
    if (event.kind === 'chest') announce(t(`games.vale.found.${event.text}`), 3)
    if (event.kind === 'item') announce(t('games.vale.found.sword'), 3)
    if (event.kind === 'pick' && (event.text === 'container' || event.text === 'seed')) announce(t(`games.vale.found.${event.text}`), 3.5)
    if (event.kind === 'shutter') announce(t('games.vale.opened'), 2)
    if (event.kind === 'faint') announce(t('games.vale.faint'), 2.5)
    if (event.kind === 'potion') announce(t('games.vale.potionUsed'), 2.5)
    if (event.kind === 'room' && event.text === 'den' && !w.p.done.includes('boss')) announce(t('games.vale.boss'), 3)
  }
  if (fixedArea !== w.area.id && renderer) {
    renderer.setFixed(fixedScene(w))
    fixedArea = w.area.id
  }
  const p = w.p
  Object.assign(hud, { hp: p.hp, max: p.max, embers: p.embers, keys: p.keys, bigKey: p.bigKey, sling: p.sling, seeds: p.seeds, potion: p.potion, sword: p.sword, action: actionOf(w) ?? '' })
  if (w.bubble) {
    if (w.bubble.key !== bubbleKey) {
      bubbleKey = w.bubble.key + w.bubble.until
      bubble.value = { text: line(w.bubble.key), x: 0, y: 0, who: w.bubble.who }
    }
  } else if (bubble.value) {
    bubble.value = null
    bubbleKey = ''
  }
  if (w.phase === 'won' && !ended) {
    ended = true
    sfx('win')
    keeper.save(JSON.parse(JSON.stringify(w.p)) as Progress)
    const minutes = Math.round(p.time / 60)
    window.setTimeout(() => emit('finished', { outcome: 'WON', text: t('games.vale.result', { minutes, deaths: p.deaths, embers: p.embers }) }), 3500)
  }
}

const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
let renderer: Renderer | undefined
const frame: Frame = { solid: new Scene(2048), see: new Scene(256) }

function render() {
  if (!renderer || !canvas.value) return
  const w = world.value
  if (fixedArea !== w.area.id) {
    renderer.setFixed(fixedScene(w))
    fixedArea = w.area.id
  }
  buildFrame(w, frame, time)
  const view = cameraOf(w)
  const aspect = canvas.value.width / canvas.value.height
  const matrix = camera(view.eye, view.at, aspect, 1.0, [0, 1, 0], 0.3, 220)
  renderer.draw(matrix, view.eye, frame, LOOKS[w.area.id])
  // The speech bubble over whoever speaks.
  if (bubble.value && w.bubble) {
    const at = project(matrix, [w.bubble.x, w.bubble.y + 0.9, w.bubble.z], 100, 100)
    if (at) {
      bubble.value.x = Math.max(12, Math.min(88, at.x))
      bubble.value.y = Math.max(14, Math.min(90, at.y))
    }
  }
}
useFixedLoop(tick, render, paused)

function fit() {
  const holder = stage.value
  const element = canvas.value
  if (!holder || !element) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const reserve = touch.value ? 200 : 40
  const room = Math.max(220, (area?.clientHeight || window.innerHeight * 0.75) - reserve)
  const width = holder.parentElement!.clientWidth
  const height = Math.min(room, Math.max(220, width * 0.62))
  holder.style.height = `${height}px`
  const pixel = Math.max(1.5, Math.min(3, width / 400))
  element.width = Math.round(width / pixel)
  element.height = Math.round(height / pixel)
  render()
}

let observer: ResizeObserver | undefined
onMounted(() => {
  try {
    renderer = new Renderer(canvas.value!)
  } catch {
    failed.value = true
  }
  observer = new ResizeObserver(fit)
  observer.observe(stage.value!.parentElement!)
  const area = stage.value!.closest('[data-game-area]')
  if (area) observer.observe(area)
  fit()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  renderer?.dispose()
})

/** Hearts in halves: full, half, empty. */
const hearts = computed(() => Array.from({ length: hud.max / 2 }, (_, k) => (hud.hp >= (k + 1) * 2 ? 'full' : hud.hp === k * 2 + 1 ? 'half' : 'empty')))
const touchButtons = computed(() => [
  { button: 'start' as const, label: '◉', title: t('games.vale.sling') },
  { button: 'd' as const, label: '⟳', title: t('games.vale.roll') },
  { button: 'c' as const, label: '◎', title: t('games.vale.lock') },
  { button: 'b' as const, label: '⛉', title: t('games.vale.shield') },
  { button: 'a' as const, label: hud.action === 'talk' ? '💬' : hud.action === 'open' ? '🗝' : '⚔', title: t('games.vale.act') },
])
</script>

<template>
  <div class="grid w-full justify-items-center gap-1" data-vale>
    <div class="w-full">
      <div ref="stage" class="relative mx-auto w-full touch-none overflow-hidden border-2 border-foreground bg-black shadow-[4px_4px_0_var(--hard-shadow)] select-none" data-vale-stage @contextmenu.prevent>
        <canvas ref="canvas" class="absolute inset-0 block h-full w-full [image-rendering:pixelated]" :aria-label="t('games.vale.name')" data-vale-screen />
        <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white">{{ t('games.vale.noWebgl') }}</p>
        <!-- Hearts and what Rook carries. -->
        <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 font-mono text-xs text-white [text-shadow:1px_1px_0_#000]">
          <div class="flex max-w-[50%] flex-wrap gap-0.5 text-base leading-none" :aria-label="t('games.vale.hearts', { hp: hud.hp / 2, max: hud.max / 2 })" data-vale-hearts>
            <span v-for="(heart, k) in hearts" :key="k" :class="heart === 'full' ? 'text-[#ff3a5a]' : heart === 'half' ? 'text-[#ff9aaa]' : 'text-white/25'">♥</span>
          </div>
          <div class="grid justify-items-end gap-0.5">
            <span class="text-[#ffb040]" data-vale-embers>◆ {{ hud.embers }}</span>
            <span v-if="hud.keys > 0 || hud.bigKey">🗝 {{ hud.keys }}<template v-if="hud.bigKey"> · ⚷</template></span>
            <span v-if="hud.sling">◉ {{ hud.seeds }}</span>
            <span v-if="hud.potion" class="text-[#ff6a8a]">⚗</span>
          </div>
        </div>
        <div v-if="!touch && hud.action" class="pointer-events-none absolute bottom-2 left-2 border-2 border-black bg-black/60 px-1.5 font-mono text-xs text-white" data-vale-action>A · {{ t(`games.vale.actions.${hud.action}`) }}</div>
        <div v-if="shout" class="pointer-events-none absolute inset-x-0 top-[22%] text-center font-mono text-xl font-black tracking-widest text-white uppercase [text-shadow:2px_2px_0_#000]" data-vale-banner>{{ shout.text }}</div>
        <div
          v-if="bubble"
          class="pointer-events-none absolute max-w-[60%] min-w-[8rem] -translate-x-1/2 -translate-y-full border-2 border-[#2a1a10] bg-[#fff8e8] px-2 py-1 text-sm leading-snug text-[#2a1a10] shadow-[3px_3px_0_#2a1a10]"
          :style="{ left: `${bubble.x}%`, top: `${bubble.y}%` }"
          data-vale-bubble
        >
          <b class="block text-[0.65rem] tracking-wider uppercase opacity-70">{{ t(`games.vale.names.${bubble.who}`) }}</b>
          {{ bubble.text }}
        </div>
      </div>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>
