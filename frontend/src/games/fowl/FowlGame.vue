<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame, useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { gameSwitch, useGamePaused, type GameProps, type GameResult } from '../registry'
import { FIRE_RATE, GROUND, newGame, pan, PAN, PARALLAX, quack, reload, RELOAD, shoot, step, VIEW_H, VIEW_W } from './logic'
import { makeScene, text } from './scene'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const W = VIEW_W
const H = VIEW_H
/** Carnage, set on the title screen: a machine gun that never runs dry, for no record. */
const carnage = gameSwitch('fowl', 'carnage')
const game = newGame(props.seed, props.level, carnage)
const hud = ref({ time: game.time, score: 0, shells: game.shells, reloading: false })
// The best of each place and time apart, as their high scores are.
const best = bestScore(`playlog.fowl.best.${props.level}.${game.place}.${game.daytime}`)
const bestShown = ref(best.get())
/** How many easter eggs are found in this game. */
const eggs = ref(0)
const PLACE_ICONS = { country: '🌾', seaside: '🌊', city: '🏙️' }
const TIME_ICONS = { morning: '🌅', noon: '☀️', evening: '🌇', night: '🌙' }
const canvas = ref<HTMLCanvasElement | null>(null)
/** How wide the scene is shown, for the buttons over it. */
const shownWidth = ref(0)
let frame = 0
let last = 0
let ended = false
/** Where the sight is, on the screen; hidden until a mouse moves over it. */
const sight = { x: W / 2, y: H / 2, shown: false }
/** Panning held by keys or the buttons: -1, 0 or 1. */
let held = 0
let edge = 0
let emptyFlash = 0
/** The machine gun held down, and the time to its next shot. */
let firing = false
let fireIn = 0

type Bit = { x: number; y: number; vx: number; vy: number; life: number; color: string; parallax: number; ground: number; size: number }
let bits: Bit[] = []
type Pop = { x: number; y: number; parallax: number; text: string; color: string; life: number }
let popups: Pop[] = []
let flashes: { x: number; y: number; life: number }[] = []

function sync() {
  hud.value = { time: Math.ceil(game.time), score: game.score, shells: game.shells, reloading: game.reloading > 0 }
}

function tick(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  if (!paused.value && !game.over) {
    pan(game, (held * 200 + edge) * dt)
    step(game, dt)
    if (firing && game.carnage) {
      fireIn -= dt
      while (fireIn <= 0) {
        // A machine gun spreads a little.
        fire(sight.x + (Math.random() - 0.5) * 5, sight.y + (Math.random() - 0.5) * 5)
        fireIn += 1 / FIRE_RATE
      }
    }
    for (const bit of bits) {
      bit.vy += 120 * dt
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.vx *= 0.96
      bit.life -= dt
    }
    bits = bits.filter(bit => bit.life > 0).slice(-500)
    for (const pop of popups) {
      pop.y -= 14 * dt
      pop.life -= dt
    }
    popups = popups.filter(pop => pop.life > 0)
    for (const flash of flashes) flash.life -= dt
    flashes = flashes.filter(flash => flash.life > 0)
    emptyFlash = Math.max(0, emptyFlash - dt)
    sync()
    if (game.over && !ended) finish()
  }
  screen.draw()
  shownWidth.value = canvas.value?.clientWidth ?? 0
  frame = requestAnimationFrame(tick)
}

function finish() {
  ended = true
  firing = false
  const accuracy = game.shots ? Math.round((game.hits / game.shots) * 100) : 0
  const words = { score: game.score, accuracy, hits: game.hits, shots: game.shots, eggs: game.found.length ? ` · 🥚 ${game.found.length}` : '' }
  if (carnage) {
    // No record for a score shot with a machine gun.
    window.setTimeout(() => emit('finished', { outcome: 'DONE', text: t('games.fowl.carnageResult', words) }), 1200)
    return
  }
  if (best.offer(game.score)) bestShown.value = game.score
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score: game.score, text: t('games.fowl.result', words) }), 1200)
}

/** Feathers, sparks or sand flying from [x], [y] on a layer moving by [parallax], down to [ground]. */
function burst(x: number, y: number, parallax: number, ground: number, colors: readonly string[], count: number, scale = 1) {
  for (let n = 0; n < count; n++) {
    const angle = (n / count) * Math.PI * 2
    const speed = (20 + ((n * 37) % 30)) * scale
    bits.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 30, life: 0.9, color: colors[n % colors.length]!, parallax, ground, size: scale < 1 ? 1 : 2 })
  }
}

/** Starts the machine gun at once, firing on while held. */
function startFiring() {
  firing = true
  fireIn = 0
}

function fire(x: number, y: number) {
  const shot = shoot(game, x, y)
  if (shot.result === 'empty') {
    emptyFlash = 0.4
    sfx('click')
  }
  if (shot.result === 'empty' || shot.result === 'busy') return
  sfx(shot.result === 'hit' ? 'kill' : 'shot')
  flashes.push({ x, y, life: 0.12 })
  if (shot.result === 'spot') {
    const parallax = shot.spot.parallax
    burst(x + game.view * parallax, y, parallax, H, shot.egg ? ['#ffd23f', '#fffdf4', '#ff8ad8'] : ['#fffdf4'], shot.egg ? 16 : 5)
    if (shot.egg) {
      eggs.value = game.found.length
      popups.push({ x: x + game.view * parallax, y: y - 8, parallax, text: '+' + shot.points, color: '#ff8ad8', life: 1.4 })
    }
  }
  if (shot.result === 'hit') {
    const target = shot.target
    const parallax = PARALLAX[target.depth]!
    const layerX = x + game.view * parallax
    const colors = target.kind === 'balloon' ? ['#ff4a5a', '#fffdf4']
      : target.kind === 'critter' ? { country: ['#fffdf4', '#e8e2d0'], seaside: ['#e8503a'], city: ['#232328'] }[game.place]
      : target.kind === 'gold' ? ['#ffd23f', '#fff2a8']
      : target.kind === 'ufo' ? ['#9ae8ff', '#8a8a9a', '#ffe066']
      : target.kind === 'fin' ? ['#e8f4ff', '#5ad1ff']
      : { country: ['#8a7a68', '#c9bba8', '#2f8a3e'], seaside: ['#f4f4f0', '#9aa4ae'], city: ['#9a9aa8', '#5a9a8a', '#7a7a8a'] }[game.place]
    const count = target.kind === 'critter' ? 6 : game.carnage ? 20 : 12
    burst(layerX, y, parallax, GROUND[target.depth]! + 2, colors, count, target.depth === 2 ? 0.5 : 1)
    const text = shot.seconds ? `+${shot.seconds}s` : shot.points > 0 ? `+${shot.points}` : `${shot.points}`
    popups.push({ x: layerX, y: y - 8, parallax, text, color: shot.egg ? '#ff8ad8' : shot.points < 0 ? '#ff4040' : shot.seconds ? '#5ad1ff' : '#ffd23f', life: 1 })
    if (shot.egg) eggs.value = game.found.length
  }
  sync()
}

function doReload() {
  if (reload(game)) {
    sfx('door')
    sync()
  }
}

// ---- Input: a mouse aims and clicks, pans at the screen's edges; a finger taps to shoot and drags to pan ----

let touch: { id: number; x: number; y: number; moved: boolean } | undefined

function onDown(event: PointerEvent) {
  const at = screen.toScreen(event.clientX, event.clientY)
  if (event.pointerType === 'mouse') {
    sight.x = at.x
    sight.y = at.y
    sight.shown = true
    if (event.button === 0 && game.carnage) startFiring()
    else if (event.button === 2) doReload()
    else if (event.button === 0) {
      if (inShells(at.x, at.y)) doReload()
      else fire(at.x, at.y)
    }
    return
  }
  touch = { id: event.pointerId, x: at.x, y: at.y, moved: false }
  ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
  if (game.carnage) {
    // A finger held down fires where it is, and aims as it moves; the arrows pan.
    sight.x = at.x
    sight.y = at.y
    sight.shown = true
    startFiring()
  }
}
function onMove(event: PointerEvent) {
  const at = screen.toScreen(event.clientX, event.clientY)
  if (event.pointerType === 'mouse') {
    sight.x = at.x
    sight.y = at.y
    sight.shown = true
    const zone = 20
    edge = at.x < zone ? -260 * (1 - Math.max(0, at.x) / zone) : at.x > W - zone ? 260 * (1 - Math.max(0, W - at.x) / zone) : 0
    return
  }
  if (!touch || touch.id !== event.pointerId) return
  if (game.carnage) {
    sight.x = at.x
    sight.y = at.y
    return
  }
  const dx = at.x - touch.x
  if (!touch.moved && Math.abs(dx) < 6) return
  touch.moved = true
  // The scene follows the finger, as a page does.
  pan(game, -dx * 1.4)
  touch.x = at.x
}
function onUp(event: PointerEvent) {
  if (!touch || touch.id !== event.pointerId) return
  const at = screen.toScreen(event.clientX, event.clientY)
  const tapped = !touch.moved
  touch = undefined
  if (game.carnage) {
    firing = false
    sight.shown = false
    return
  }
  if (!tapped) return
  sight.x = at.x
  sight.y = at.y
  if (inShells(at.x, at.y)) doReload()
  else fire(at.x, at.y)
}
/** A mouse button let go anywhere stops the machine gun; a finger is let go in [onUp]. */
function stopFiring(event: PointerEvent) {
  if (event.pointerType === 'mouse') firing = false
}
function onLeave() {
  edge = 0
  sight.shown = false
}
const inShells = (x: number, y: number) => x > W - 8 - game.maxShells * 5 && y > H - 16

/** The last letters typed, for the word that gives the ducks their hats. */
let typed = ''
function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  if (event.key.length === 1 && /[a-z]/i.test(event.key)) {
    typed = (typed + event.key.toUpperCase()).slice(-5)
    if (typed === 'QUACK' && quack(game)) {
      eggs.value = game.found.length
      popups.push({ x: sight.x + game.view, y: sight.y - 8, parallax: 1, text: 'QUACK!', color: '#ff8ad8', life: 1.6 })
      sync()
    }
  }
  if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') held = -1
  else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') held = 1
  else if (event.key === ' ' && game.carnage) {
    if (!event.repeat) startFiring()
  } else if (event.key === ' ' || event.key === 'r' || event.key === 'R') doReload()
  else return
  event.preventDefault()
}
function onKeyUp(event: KeyboardEvent) {
  if (event.key === ' ') firing = false
  if ((held < 0 && ['ArrowLeft', 'a', 'A'].includes(event.key)) || (held > 0 && ['ArrowRight', 'd', 'D'].includes(event.key))) held = 0
}

// ---- Drawing: the scene, what flies about, the light, then the shells and the sight on top ----

const scene = makeScene(game, props.seed)

function paint(context: CanvasRenderingContext2D) {
  scene.back(context)
  for (const bit of bits) {
    context.fillStyle = bit.color
    context.fillRect(Math.round(bit.x - game.view * bit.parallax), Math.round(Math.min(bit.y, bit.ground)), bit.size, 1)
  }
  scene.front(context, sight)
  for (const pop of popups) text(context, pop.text, pop.x - game.view * pop.parallax, pop.y, pop.color)
  for (const flash of flashes) {
    context.fillStyle = `rgba(255, 240, 180, ${flash.life * 6})`
    context.fillRect(Math.round(flash.x) - 3, Math.round(flash.y), 7, 1)
    context.fillRect(Math.round(flash.x), Math.round(flash.y) - 3, 1, 7)
  }
  if (game.carnage) {
    // A belt of cartridges that runs through the gun as it fires.
    const run = game.shots % 5
    context.fillStyle = '#1b1b1b'
    context.fillRect(W - 62, H - 13, 56, 10)
    for (let n = 0; n < 12; n++) {
      const x = W - 10 - n * 5 + run
      if (x < W - 62 || x > W - 9) continue
      context.fillStyle = '#e0b84a'
      context.fillRect(x, H - 11, 3, 5)
      context.fillStyle = '#b0702a'
      context.fillRect(x, H - 6, 3, 2)
    }
  } else {
    // The shells, bottom right: tap them to reload.
    const reloaded = game.reloading > 0 ? Math.floor((1 - game.reloading / RELOAD) * game.maxShells) : game.shells
    for (let n = 0; n < game.maxShells; n++) {
      const x = W - 8 - n * 5
      const full = n < reloaded
      context.fillStyle = emptyFlash > 0 && Math.floor(emptyFlash * 10) % 2 ? '#ff4040' : '#1b1b1b'
      context.fillRect(x - 1, H - 13, 5, 10)
      context.fillStyle = full ? '#d8323c' : '#555'
      context.fillRect(x, H - 12, 3, 6)
      context.fillStyle = full ? '#e0b84a' : '#777'
      context.fillRect(x, H - 6, 3, 2)
    }
  }
  // Arrows where the scene goes on.
  context.fillStyle = 'rgba(255, 253, 244, 0.7)'
  if (game.view > 2) for (let n = 0; n < 4; n++) context.fillRect(3 + n, H / 2 - n, 1, n * 2 + 1)
  if (game.view < PAN - 2) for (let n = 0; n < 4; n++) context.fillRect(W - 4 - n, H / 2 - n, 1, n * 2 + 1)
  if (sight.shown && !game.over) {
    const x = Math.round(sight.x)
    const y = Math.round(sight.y)
    for (const [color, offset] of [['#1b1b1b', 1], [game.reloading > 0 ? '#999' : '#ff3030', 0]] as const) {
      context.fillStyle = color
      for (let n = 0; n < 24; n++) {
        const angle = (n / 24) * Math.PI * 2
        context.fillRect(Math.round(x + Math.cos(angle) * 6) + offset, Math.round(y + Math.sin(angle) * 6) + offset, 1, 1)
      }
      context.fillRect(x - 9 + offset, y + offset, 5, 1)
      context.fillRect(x + 5 + offset, y + offset, 5, 1)
      context.fillRect(x + offset, y - 9 + offset, 1, 5)
      context.fillRect(x + offset, y + 5 + offset, 1, 5)
    }
  }
  if (game.over) {
    context.fillStyle = 'rgba(0, 0, 0, 0.45)'
    context.fillRect(0, 0, W, H)
  }
}

const screen = usePixelScreen(canvas, W, H, 60, paint)
/** The pan buttons over the scene, while it is played by touch. */
const touchScreen = useTouchScreen()
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('pointerup', stopFiring)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('pointerup', stopFiring)
})
</script>

<template>
  <div class="mx-auto grid w-full justify-items-center gap-2" data-fowl>
    <div class="flex w-full items-baseline gap-3 font-mono text-sm font-black" :style="shownWidth ? { maxWidth: `${shownWidth}px` } : undefined">
      <span :class="hud.time <= 10 ? 'text-destructive' : ''" data-time><GameIcon name="timer" /> {{ hud.time }}</span>
      <span v-tooltip="`${t(`games.fowl.choice.place.${game.place}`)} · ${t(`games.fowl.choice.time.${game.daytime}`)}`" data-scene>{{ PLACE_ICONS[game.place] }}{{ TIME_ICONS[game.daytime] }}</span>
      <span v-if="eggs" v-tooltip="t('games.fowl.eggs')" data-eggs>🥚{{ eggs }}</span>
      <span v-if="carnage" class="border-2 border-foreground/80 bg-destructive px-1.5 text-xs text-white" v-tooltip="t('games.fowl.switches.carnage.hint')" data-carnage>{{ t('games.fowl.switches.carnage.name') }}</span>
      <span v-else class="text-xs text-muted-foreground" data-best>{{ t('games.fowl.best', { score: bestShown }) }}</span>
      <button v-if="!carnage" type="button" class="ml-auto self-center border-2 border-foreground/80 px-2 py-0.5 text-xs font-black shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :class="hud.shells === 0 ? 'bg-primary text-primary-foreground' : 'bg-card'" :disabled="hud.reloading || hud.shells === game.maxShells" data-reload @click="doReload">⟳ {{ t('games.fowl.reload') }}</button>
      <span class="text-lg tabular-nums" :class="carnage ? 'ml-auto' : ''" data-score>{{ String(hud.score).padStart(4, '0') }}</span>
    </div>
    <!-- The scene as large as the room allows; on a touch screen the pan buttons lie over its edges. -->
    <div class="relative flex w-full justify-center">
      <canvas ref="canvas" class="block cursor-none touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.fowl.name')" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointerleave="onLeave" @pointercancel="touch = undefined; firing = false" @contextmenu.prevent />
      <div class="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 items-center justify-between p-2" :class="touchScreen ? 'flex' : 'hidden'" :style="{ width: `${shownWidth}px` }">
        <button type="button" class="pointer-events-auto border-2 border-foreground/80 bg-card/70 px-3 py-3 text-lg font-black shadow-[3px_3px_0_var(--hard-shadow)] select-none touch-none" :aria-label="t('games.fowl.left')" data-pan-left @pointerdown="held = -1" @pointerup="held = 0" @pointerleave="held = 0" @pointercancel="held = 0">◀</button>
        <button type="button" class="pointer-events-auto border-2 border-foreground/80 bg-card/70 px-3 py-3 text-lg font-black shadow-[3px_3px_0_var(--hard-shadow)] select-none touch-none" :aria-label="t('games.fowl.right')" data-pan-right @pointerdown="held = 1" @pointerup="held = 0" @pointerleave="held = 0" @pointercancel="held = 0">▶</button>
      </div>
    </div>
  </div>
</template>
