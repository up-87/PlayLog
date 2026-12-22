<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame, useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { sfx, soundOn, toggleSound } from '../retro/sound'
import { gateGood, gateText, H, paint, roadX, W, type View } from './draw'
import { newGame, steer, step, type Event } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const game = newGame(props.seed, props.level)
const best = bestScore(`playlog.rush.best.${props.level}`)
const state = ref<'ready' | 'playing' | 'over'>('ready')
const hud = ref({ wave: 0, score: 0, best: best.get(), rate: 1, power: 1 })
const canvas = ref<HTMLCanvasElement | null>(null)
const view: View = { bits: [], pops: [], shake: 0, bump: 0, time: 0 }
let frame = 0
let last = 0
let lastShot = 0
let lastHurt = 0
let lastKill = 0
let lastCount = game.count
const held = { left: false, right: false }
/** A finger sliding: where it went down and where the squad was steered to then. It steers like a trackpad. */
let drag: { pointer: number; finger: number; from: number } | undefined

function scatter(x: number, z: number, colors: readonly string[], count: number, speed = 3) {
  for (let n = 0; n < count; n++) {
    const angle = (n / count) * Math.PI * 2 + view.time * 7
    view.bits.push({ x, y: 0.5, z, vx: Math.cos(angle) * speed, vy: 2 + (n % 3) * 1.5, vz: Math.sin(angle) * speed, life: 0.4 + (n % 4) * 0.12, color: colors[n % colors.length]!, size: n % 3 ? 0.14 : 0.22 })
  }
}

function show(event: Event) {
  const now = view.time
  switch (event.kind) {
    case 'kill':
      scatter(event.x, event.z, ['#e3263a', '#8d0f1e', '#ffe14a'], event.enemy === 'brute' ? 30 : 5, event.enemy === 'brute' ? 6 : 3)
      if (event.enemy === 'brute') {
        view.pops.push({ x: event.x, y: 3, z: event.z, text: `+${event.points}`, color: '#ffe14a', life: 1.5, big: true })
        view.shake = 0.5
        sfx('boom')
      } else if (now - lastKill > 0.06) {
        lastKill = now
        sfx('hit')
      }
      break
    case 'hurt':
      scatter(event.x, event.z, ['#2f7bff', '#e3263a', '#ffffff'], 4)
      if (event.lost > 1) view.pops.push({ x: game.x, y: 2.5, z: game.z + 1, text: `−${event.lost}`, color: '#ff4757', life: 1.2, big: true })
      view.shake = Math.max(view.shake, event.lost > 1 ? 0.6 : 0.18)
      if (now - lastHurt > 0.08) {
        lastHurt = now
        sfx('hurt')
      }
      break
    case 'gate': {
      const good = event.gained >= 0
      view.pops.push({ x: event.x, y: 2.8, z: event.z + 0.5, text: gateText(event), color: gateGood(event) ? '#7fd0ff' : '#ff8a96', life: 1.2, big: true })
      scatter(event.x, event.z, good ? ['#7fd0ff', '#ffffff', '#2f7bff'] : ['#ff8a96', '#ffffff', '#b3122b'], 16, 5)
      sfx(good ? 'coin' : 'fall')
      break
    }
    case 'gift':
      scatter(event.x, event.z, ['#c98a3c', '#8a5520', '#ffe14a'], 18, 5)
      view.pops.push({ x: event.x, y: 2.5, z: event.z, text: event.gift === 'men' ? `+${event.amount} 👥` : `${event.gift === 'rate' ? '⚡' : '💥'} +${event.amount}%`, color: '#ffe14a', life: 1.6, big: true })
      sfx('key')
      break
    case 'wave':
      view.banner = { text: t('games.rush.waveBanner', { n: event.wave }), color: '#ffe14a', life: 1.6 }
      break
    case 'boss':
      view.banner = { text: t('games.rush.boss'), sub: t('games.rush.bossHint'), color: '#ff4757', life: 2.2 }
      sfx('boss')
      break
  }
}

function start() {
  if (state.value !== 'ready' || paused.value) return
  state.value = 'playing'
  view.banner = { text: t('games.rush.go'), color: '#ffffff', life: 1 }
}

function tick(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  if (!paused.value) {
    view.time += dt
    if (state.value === 'playing') {
      if (held.left !== held.right) steer(game, game.x + (held.right ? 3 : -3))
      step(game, dt)
      for (const event of game.events.splice(0)) show(event)
      if (game.bullets.length && view.time - lastShot > 0.14) {
        lastShot = view.time
        sfx('shot')
      }
      if (game.count !== lastCount) {
        view.bump = 1
        lastCount = game.count
      }
      hud.value = { wave: game.wave, score: game.score, best: hud.value.best, rate: game.rate, power: game.power }
      if (game.over) finish()
    }
    for (const bit of view.bits) {
      bit.vy -= 12 * dt
      bit.x += bit.vx * dt
      bit.y = Math.max(0, bit.y + bit.vy * dt)
      bit.z += bit.vz * dt
      bit.life -= dt
    }
    view.bits = view.bits.filter(bit => bit.life > 0).slice(-500)
    for (const pop of view.pops) {
      pop.y += 1.5 * dt
      pop.life -= dt
    }
    view.pops = view.pops.filter(pop => pop.life > 0)
    if (view.banner && (view.banner.life -= dt) <= 0) view.banner = undefined
    view.shake = Math.max(0, view.shake - dt * 2)
    view.bump = Math.max(0, view.bump - dt * 5)
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

function finish() {
  state.value = 'over'
  scatter(game.x, game.z, ['#2f7bff', '#163b8c', '#ffffff'], 30, 6)
  view.banner = { text: t('games.rush.fail'), color: '#ff4757', life: 2.2 }
  sfx('fall')
  if (best.offer(game.score)) hud.value = { ...hud.value, best: game.score }
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score: game.score, text: t('games.rush.result', { score: game.score, wave: game.wave }) }), 1400)
}

// ---- Input: the mouse leads the squad; a finger slides it from wherever it touched; ← → or A D ----

function onPointer(event: PointerEvent) {
  if (state.value === 'over') return
  if (event.type === 'pointerup' || event.type === 'pointercancel') {
    if (drag?.pointer === event.pointerId) drag = undefined
    return
  }
  const x = roadX(screen.toScreen(event.clientX, event.clientY).x)
  if (event.pointerType === 'mouse') {
    steer(game, x)
  } else if (event.type === 'pointerdown') {
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    drag = { pointer: event.pointerId, finger: x, from: game.x }
  } else if (drag?.pointer === event.pointerId) {
    steer(game, drag.from + (x - drag.finger) * 1.5)
  }
  if (event.type === 'pointerdown') start()
}

const KEYS: Record<string, 'left' | 'right'> = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' }
function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const side = KEYS[event.key]
  if (side) {
    event.preventDefault()
    held[side] = event.type === 'keydown'
    if (!held.left && !held.right) steer(game, game.x)
    if (event.type === 'keydown') start()
  } else if ((event.key === ' ' || event.key === 'Enter') && event.type === 'keydown') {
    event.preventDefault()
    start()
  }
}

// On a touch screen the strip to steer with takes room below the game, too.
const touch = useTouchScreen()
const screen = usePixelScreen(canvas, W, H, () => (touch.value ? 132 : 76), context => paint(context, game, view))
watch(touch, () => nextTick(screen.fit))

onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
})
</script>

<template>
  <div class="mx-auto grid w-full justify-items-center gap-2" data-rush>
    <div class="flex w-full max-w-[420px] items-baseline gap-3 font-mono text-sm font-black">
      <span data-wave>🌊 {{ t('games.rush.wave', { n: Math.max(1, hud.wave) }) }}</span>
      <span v-if="hud.rate > 1" v-tooltip="t('games.rush.rate')" :aria-label="t('games.rush.rate')" data-rate>⚡{{ Math.round(hud.rate * 100) }}%</span>
      <span v-if="hud.power > 1" v-tooltip="t('games.rush.power')" :aria-label="t('games.rush.power')" data-power>💥{{ Math.round(hud.power * 100) }}%</span>
      <span class="text-xs text-muted-foreground" data-best>{{ t('games.rush.best', { score: hud.best }) }}</span>
      <span class="ml-auto text-lg tabular-nums" data-score>{{ String(hud.score).padStart(5, '0') }}</span>
    </div>
    <!-- The whole width and a strip below take a finger, so the thumb can steer without hiding the squad. -->
    <div
      class="relative grid w-full touch-none place-items-center gap-1 select-none"
      data-rush-pad
      @pointerdown.prevent="onPointer"
      @pointermove="onPointer"
      @pointerup="onPointer"
      @pointercancel="onPointer"
      @contextmenu.prevent
    >
      <canvas
        ref="canvas"
        class="block touch-none border-2 border-foreground/80 select-none shadow-[4px_4px_0_var(--hard-shadow)]"
        :aria-label="t('games.rush.name')"
        data-rush-screen
      />
      <div v-if="touch" class="pointer-events-none grid h-12 w-full max-w-[420px] place-items-center border-2 border-dashed border-foreground/25 font-mono text-xs text-muted-foreground" aria-hidden="true">◀ {{ t('games.rush.slide') }} ▶</div>
      <div v-if="state === 'ready'" class="pointer-events-none absolute inset-x-0 top-[18%] grid justify-items-center gap-2 text-center" data-ready>
        <p class="m-0 -rotate-3 border-2 border-black bg-[#ffe14a] px-3 py-1 text-lg font-black text-black uppercase shadow-[3px_3px_0_#000]" data-bait>{{ t('games.rush.bait') }}</p>
        <p class="m-0 animate-pulse bg-card/85 px-2 font-mono text-sm font-bold">{{ t('games.rush.start') }}</p>
      </div>
    </div>
    <div class="flex w-full max-w-[420px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span data-rush-help>{{ t('games.rush.controls') }}</span>
      <button type="button" class="border-2 border-foreground/40 bg-card px-2 py-0.5 font-bold hover:border-foreground" :aria-pressed="soundOn" data-rush-sound @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>
  </div>
</template>
