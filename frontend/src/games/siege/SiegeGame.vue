<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { gameSwitch, useGamePaused, type GameProps, type GameResult } from '../registry'
import { sfx, soundOn, toggleSound } from '../retro/sound'
import { backdrop, paint, THEMES, type ThemeName, type View } from './draw'
import { canTrick, fling, headsLeft, MAX_PULL, newGame, pouch, preview, SLING, step, trick, W, H, type Event, type Phase } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const game = newGame(props.seed, props.level)
const best = bestScore(`playlog.siege.best.${props.level}`)
const hud = ref({ fort: 1, lives: game.lives, score: 0, heads: headsLeft(game), best: best.get() })
const canvas = ref<HTMLCanvasElement | null>(null)
const view: View = { dots: [], bits: [], pops: [], flashes: [], trick: false, time: 0 }
/** The look, set on the title screen: firewalls and bugs, or with the switch snow forts and snowmen. Both play alike. */
const themeName: ThemeName = gameSwitch('siege', 'snow') ? 'snow' : 'tech'
const theme = THEMES[themeName]
/** A text in this look's words. */
const said = (key: string, values: Record<string, unknown> = {}) => t(`games.siege.themes.${themeName}.${key}`, values)
let back = backdrop(game, theme)
let backFort = game.fort
let backScenery = game.scenery
let frame = 0
let last = 0
let ended = false

/** A pull being made by a finger or the mouse: where it went down, in screen pixels. */
let drag: { id: number; x: number; y: number } | undefined
/** The pull, from the pouch's rest; also what the keys aim with. */
let pull: { dx: number; dy: number } | undefined
/** Aim kept for the keys: angle up from flat, and how far pulled (0 to 1). */
const keyAim = { angle: 0.6, power: 0.85 }
let keysAiming = false


function scatter(x: number, y: number, colors: readonly string[], count: number, speed = 60) {
  for (let n = 0; n < count; n++) {
    const angle = (n / count) * Math.PI * 2 + n
    const v = speed * (0.4 + ((n * 37) % 10) / 10)
    view.bits.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 30, life: 0.6 + (n % 4) * 0.15, color: colors[n % colors.length]!, size: n % 3 === 0 ? 2 : 1, fall: 200 })
  }
}

function show(event: Event) {
  switch (event.kind) {
    case 'break':
      scatter(event.x, event.y, theme.shards[event.material], 10)
      view.pops.push({ x: event.x, y: event.y - 6, text: String(event.points), color: '#ffffff', life: 0.9 })
      sfx('hit')
      break
    case 'head':
      scatter(event.x, event.y, theme.out, 16, 70)
      view.pops.push({ x: event.x, y: event.y - 10, text: String(event.points), color: '#ffe066', life: 1.3 })
      sfx('kill')
      break
    case 'boom':
      view.flashes.push({ x: event.x, y: event.y, life: 0.35, radius: 30 })
      scatter(event.x, event.y, ['#ffe066', '#ff9a3a', '#ffffff', '#8a8a9a'], 24, 110)
      sfx('boom')
      break
    case 'split':
      scatter(event.x, event.y, ['#ffffff', '#d8ecff'], 6, 30)
      sfx('shot')
      break
    case 'dash':
      scatter(event.x, event.y, ['#ffffff', '#9ee8ff'], 6, 30)
      sfx('dash')
      break
    case 'thud':
      scatter(event.x, event.y, ['#ffffff'], 5, 30)
      sfx('push')
      break
    case 'launch':
      sfx('whip')
      break
    case 'bonus':
      view.pops.push({ x: W / 2, y: 54, text: `+${event.points}`, color: '#ffe066', life: 2 })
      sfx('coin')
      break
  }
}

function tick(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  if (!paused.value && game.phase !== 'over') {
    const before = game.phase
    step(game, dt)
    view.time += dt
    for (const event of game.events.splice(0)) show(event)
    if (before !== game.phase) {
      if (game.phase === 'cleared') sfx('item')
      else if (game.phase === 'failed') sfx('fall')
    }
    for (const bit of view.bits) {
      bit.vy += bit.fall * dt
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.life -= dt
    }
    view.bits = view.bits.filter(bit => bit.life > 0).slice(-400)
    for (const pop of view.pops) {
      pop.y -= 12 * dt
      pop.life -= dt
    }
    view.pops = view.pops.filter(pop => pop.life > 0)
    for (const flash of view.flashes) flash.life -= dt
    view.flashes = view.flashes.filter(flash => flash.life > 0)
    if (game.fort !== backFort || game.scenery !== backScenery) {
      back = backdrop(game, theme)
      backFort = game.fort
      backScenery = game.scenery
    }
    if (game.phase !== 'aim') {
      pull = undefined
      drag = undefined
    } else if (keysAiming && !drag) pull = keyPull()
    view.pull = pull && pouchOffset(pull)
    view.dots = pull ? preview(pull.dx, pull.dy, game.rules.preview) : []
    view.trick = canTrick(game)
    hud.value = { fort: Math.min(game.fort + 1, game.rules.forts), lives: game.lives, score: game.score, heads: headsLeft(game), best: hud.value.best }
    // step may have ended it.
    if ((game.phase as Phase) === 'over' && !ended) finish()
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

const pouchOffset = (p: { dx: number; dy: number }) => {
  const at = pouch(p.dx, p.dy)
  return { dx: at.x - SLING.x, dy: at.y - SLING.y }
}
const keyPull = () => ({ dx: -Math.cos(keyAim.angle) * keyAim.power * MAX_PULL, dy: Math.sin(keyAim.angle) * keyAim.power * MAX_PULL })

function finish() {
  ended = true
  if (best.offer(game.score)) hud.value = { ...hud.value, best: game.score }
  const forts = game.won ? game.rules.forts : game.fort
  window.setTimeout(() => emit('finished', { outcome: game.won ? 'WON' : 'LOST', score: game.score, text: said(game.won ? 'won' : 'lost', { score: game.score, forts, of: game.rules.forts }) }), 900)
}

// ---- Input: pull back anywhere and let go; a tap while it flies does its trick ----

function onDown(event: PointerEvent) {
  if (paused.value) return
  if (game.phase === 'flying') {
    trick(game)
    return
  }
  if (game.phase !== 'aim' || drag) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  const at = screen.toScreen(event.clientX, event.clientY)
  drag = { id: event.pointerId, x: at.x, y: at.y }
  keysAiming = false
  pull = undefined
}
function onMove(event: PointerEvent) {
  if (!drag || drag.id !== event.pointerId) return
  const at = screen.toScreen(event.clientX, event.clientY)
  // A little more pull than the finger moves, so a small screen needs no long drag.
  pull = { dx: (at.x - drag.x) * 1.4, dy: (at.y - drag.y) * 1.4 }
}
function onUp(event: PointerEvent) {
  if (!drag || drag.id !== event.pointerId) return
  drag = undefined
  if (pull && event.type === 'pointerup') fling(game, pull.dx, pull.dy)
  pull = undefined
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event) || paused.value) return
  const key = event.key
  if (key === ' ' || key === 'Enter') {
    if (game.phase === 'flying') trick(game)
    else if (game.phase === 'aim') {
      if (!keysAiming) keysAiming = true
      else fling(game, keyPull().dx, keyPull().dy)
    }
  } else if (['ArrowUp', 'w', 'W'].includes(key)) keyAim.angle = Math.min(1.45, keyAim.angle + 0.03)
  else if (['ArrowDown', 's', 'S'].includes(key)) keyAim.angle = Math.max(-0.4, keyAim.angle - 0.03)
  else if (['ArrowRight', 'd', 'D'].includes(key)) keyAim.power = Math.min(1, keyAim.power + 0.03)
  else if (['ArrowLeft', 'a', 'A'].includes(key)) keyAim.power = Math.max(0.2, keyAim.power - 0.03)
  else return
  if (key !== ' ' && key !== 'Enter') keysAiming = true
  event.preventDefault()
}

const screen = usePixelScreen(canvas, W, H, 70, context => paint(context, game, view, back, theme))
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="mx-auto grid w-full justify-items-center gap-2" data-siege :data-theme="themeName">
    <div class="flex w-full max-w-[960px] items-baseline gap-3 font-mono text-sm font-black">
      <span data-fort>{{ themeName === 'snow' ? '🏰' : '🧱' }} {{ said('fort', { n: hud.fort, of: game.rules.forts }) }}</span>
      <span v-tooltip="t('games.siege.lives')" :aria-label="t('games.siege.lives')" data-lives>{{ '❤️'.repeat(Math.max(0, hud.lives)) }}</span>
      <span v-tooltip="said('heads')" :aria-label="said('heads')" data-heads>{{ themeName === 'snow' ? '☃️' : '🐞' }} {{ hud.heads }}</span>
      <span class="text-xs text-muted-foreground" data-best>{{ t('games.siege.best', { score: hud.best }) }}</span>
      <span class="ml-auto text-lg tabular-nums" data-score>{{ String(hud.score).padStart(5, '0') }}</span>
    </div>
    <div class="relative flex w-full justify-center">
      <canvas
        ref="canvas"
        class="block touch-none border-2 border-foreground/80 select-none shadow-[4px_4px_0_var(--hard-shadow)]"
        :aria-label="t('games.siege.name')"
        data-siege-screen
        @pointerdown.prevent="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @contextmenu.prevent
      />
    </div>
    <div class="flex w-full max-w-[960px] items-center justify-between gap-2 text-xs text-muted-foreground">
      <span data-siege-help>{{ t('games.siege.controls') }}</span>
      <button type="button" class="border-2 border-foreground/40 bg-card px-2 py-0.5 font-bold hover:border-foreground" :aria-pressed="soundOn" data-siege-sound @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
    </div>
  </div>
</template>
