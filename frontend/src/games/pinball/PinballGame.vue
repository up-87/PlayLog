<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { BALL_R, GATE, HEIGHT, LANE_X, missionGoal, missionOf, newPinball, PLUNGER, RULES, setFlipper, setPlunger, step, tipOf, WIDTH, type Hit } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const game = newPinball(props.level)
const best = bestScore(`playlog.pinball.best.${props.level}`)
const hud = ref({ score: 0, balls: RULES[props.level].balls, multiplier: 1, mission: missionOf(game), progress: 0, goal: missionGoal(game), multiball: false })
/** Words flashed over the table for a moment: a mission done, multiball, a ball saved. */
const banner = ref<string>()
let bannerTimer: number | undefined
const canvas = ref<HTMLCanvasElement | null>(null)
/** Scores floating up where they were made, and lights flashing on what was hit. */
let pops: (Hit & { left: number })[] = []
let frame = 0
let last = 0
let ended = false

function show(text: string) {
  banner.value = text
  window.clearTimeout(bannerTimer)
  bannerTimer = window.setTimeout(() => (banner.value = undefined), 1600)
}

function tick(now: number) {
  const dt = Math.min(1 / 30, (now - last) / 1000)
  last = now
  if (!paused.value && !game.over) {
    step(game, dt)
    for (const hit of game.hits) {
      if (hit.kind === 'mission') show(t('games.pinball.missionDone'))
      else if (hit.kind === 'multiball') show(t('games.pinball.multiball'))
      else if (hit.kind === 'jackpot') show(t('games.pinball.jackpot'))
      else if (hit.kind === 'saved') show(t('games.pinball.saved'))
      pops.push({ ...hit, left: hit.kind === 'drain' ? 0.8 : 0.6 })
    }
    game.hits = []
    hud.value = { score: game.score, balls: game.ballsLeft + (game.balls.length ? 1 : 0), multiplier: game.multiplier, mission: missionOf(game), progress: game.progress, goal: missionGoal(game), multiball: game.multiball }
    if (game.over && !ended) {
      ended = true
      best.offer(game.score)
      window.setTimeout(() => emit('finished', { outcome: 'DONE', score: game.score }), 1200)
    }
  }
  for (const pop of pops) pop.left -= dt
  pops = pops.filter(pop => pop.left > 0)
  screen.draw()
  frame = requestAnimationFrame(tick)
}

// ---- Controls: a half of the table each flipper; the plunger by holding while a ball waits ----

const pointers = new Map<number, 'left' | 'right' | 'plunger'>()
function ballWaiting() {
  return game.balls.some(ball => ball.inLane && ball.vy === 0 && ball.y >= PLUNGER.y - 1)
}
function press(id: number, clientX: number) {
  const box = canvas.value!.getBoundingClientRect()
  const right = clientX - box.left > box.width / 2
  const what = ballWaiting() && game.balls.length === 1 && right ? 'plunger' : right ? 'right' : 'left'
  pointers.set(id, what)
  if (what === 'plunger') setPlunger(game, true)
  else setFlipper(game, what, true)
}
function release(id: number) {
  const what = pointers.get(id)
  pointers.delete(id)
  if (what === 'plunger') setPlunger(game, false)
  else if (what && ![...pointers.values()].includes(what)) setFlipper(game, what, false)
}
function onDown(event: PointerEvent) {
  event.preventDefault()
  canvas.value?.setPointerCapture(event.pointerId)
  press(event.pointerId, event.clientX)
}
function onUp(event: PointerEvent) {
  release(event.pointerId)
}

const LEFT_KEYS = ['ArrowLeft', 'z', 'Z', 'a', 'A', 'Shift']
const RIGHT_KEYS = ['ArrowRight', 'm', 'M', 'l', 'L', '-', '/']
const PLUNGER_KEYS = [' ', 'ArrowDown', 'Enter']
function onKey(event: KeyboardEvent, down: boolean) {
  if (notForGame(event) && event.key !== 'Shift') return
  if (LEFT_KEYS.includes(event.key)) setFlipper(game, 'left', down)
  else if (RIGHT_KEYS.includes(event.key)) setFlipper(game, 'right', down)
  else if (PLUNGER_KEYS.includes(event.key)) {
    if (down && event.repeat) return event.preventDefault()
    setPlunger(game, down)
  } else return
  event.preventDefault()
}
const keyDown = (event: KeyboardEvent) => onKey(event, true)
const keyUp = (event: KeyboardEvent) => onKey(event, false)

// ---- Drawing ----

function line(context: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
  for (let n = 0; n <= steps; n++) context.fillRect(Math.round(x0 + ((x1 - x0) * n) / steps), Math.round(y0 + ((y1 - y0) * n) / steps), 1, 1)
}
function disc(context: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y))
    context.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1)
  }
}
const flashOn = (kind: Hit['kind'], x: number, y: number) => pops.some(pop => pop.kind === kind && Math.abs(pop.x - x) < 8 && Math.abs(pop.y - y) < 8)

function paint(context: CanvasRenderingContext2D) {
  const { table } = game
  // The playfield: deep blue with a pattern of dots, the lane a little darker.
  context.fillStyle = '#16123a'
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.fillStyle = '#211b52'
  for (let y = 4; y < HEIGHT; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < WIDTH; x += 6) context.fillRect(x, y, 1, 1)
  context.fillStyle = '#0e0b26'
  context.fillRect(LANE_X + 1, 56, 116 - LANE_X - 1, HEIGHT - 56)
  // A logo in the middle, under everything.
  context.fillStyle = '#2c2470'
  disc(context, 55, 138, 9)
  context.fillStyle = '#16123a'
  disc(context, 55, 138, 6)
  for (const segment of table.segments) {
    context.fillStyle = segment.kind === 'sling' ? (flashOn('sling', (segment.a.x + segment.b.x) / 2, (segment.a.y + segment.b.y) / 2) ? '#ffffff' : '#ff5fa2') : '#c9c3ff'
    line(context, segment.a.x, segment.a.y, segment.b.x, segment.b.y)
  }
  context.fillStyle = '#8a80d8'
  line(context, GATE.a.x, GATE.a.y, GATE.b.x, GATE.b.y)
  for (const lane of table.lanes) {
    context.fillStyle = lane.lit ? '#ffd23f' : '#3d3480'
    disc(context, lane.x, lane.y, 2)
  }
  for (const target of table.targets) {
    context.fillStyle = target.down ? '#3d3480' : '#4cd964'
    context.fillRect(Math.round(target.x - target.w / 2), Math.round(target.y - 1), target.w, target.down ? 1 : 3)
  }
  // The saucer: lit while multiball pays the jackpot there.
  context.fillStyle = game.multiball && Math.floor(game.time * 6) % 2 ? '#ffd23f' : '#3d3480'
  disc(context, table.saucer.x, table.saucer.y, 4)
  context.fillStyle = '#0b0820'
  disc(context, table.saucer.x, table.saucer.y, 2)
  for (const bumper of table.bumpers) {
    const lit = flashOn('bumper', bumper.x, bumper.y)
    context.fillStyle = lit ? '#ffffff' : '#ff6a3d'
    disc(context, bumper.x, bumper.y, bumper.r)
    context.fillStyle = lit ? '#ffd23f' : '#ffb000'
    disc(context, bumper.x, bumper.y, bumper.r - 2)
    context.fillStyle = '#fff4c2'
    disc(context, bumper.x - 1, bumper.y - 1, 1)
  }
  // The flippers: thick bars from their pivots.
  for (const flipper of table.flippers) {
    const tip = tipOf(flipper)
    context.fillStyle = '#ffd23f'
    for (let d = 0; d <= flipper.length; d += 0.5) {
      const share = d / flipper.length
      const size = share < 0.5 ? 4 : share < 0.85 ? 3 : 2
      const x = flipper.pivot.x + (tip.x - flipper.pivot.x) * share
      const y = flipper.pivot.y + (tip.y - flipper.pivot.y) * share
      context.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size)
    }
    context.fillStyle = '#ffffff'
    line(context, flipper.pivot.x, flipper.pivot.y - 1, tip.x, tip.y - 1)
  }
  // The plunger, pulled back as far as it is charged.
  context.fillStyle = '#ff3b3b'
  context.fillRect(PLUNGER.x - 2, PLUNGER.y + 3 + Math.round(game.charge * 5), 5, 2)
  context.fillStyle = '#c9c3ff'
  context.fillRect(PLUNGER.x, PLUNGER.y + 5 + Math.round(game.charge * 5), 1, HEIGHT)
  for (const ball of game.balls) {
    context.fillStyle = '#6d6d8a'
    disc(context, ball.x, ball.y, Math.ceil(BALL_R))
    context.fillStyle = '#e8e8f4'
    disc(context, ball.x - 0.5, ball.y - 0.5, Math.floor(BALL_R))
    context.fillStyle = '#ffffff'
    context.fillRect(Math.round(ball.x - 1), Math.round(ball.y - 1), 1, 1)
  }
  // Points rising from where they were made.
  for (const pop of pops) {
    if (!pop.points) continue
    context.fillStyle = pop.kind === 'jackpot' || pop.kind === 'mission' ? '#ffd23f' : '#ffffff'
    const rise = (0.6 - pop.left) * 18
    const digits = String(pop.points).length
    for (let n = 0; n < Math.min(digits, 5); n++) context.fillRect(Math.round(pop.x - digits + n * 2), Math.round(pop.y - 6 - rise), 1, 2)
  }
  if (game.over) {
    context.fillStyle = 'rgba(0,0,0,0.5)'
    context.fillRect(0, 0, WIDTH, HEIGHT)
  }
}

const screen = usePixelScreen(canvas, WIDTH, HEIGHT, 120, paint)
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.clearTimeout(bannerTimer)
  window.removeEventListener('keydown', keyDown)
  window.removeEventListener('keyup', keyUp)
})
</script>

<template>
  <div class="mx-auto grid w-full justify-items-center gap-1.5" data-pinball>
    <div class="flex w-full max-w-md items-baseline gap-3 font-mono text-sm font-black">
      <span data-balls>{{ '●'.repeat(Math.max(0, hud.balls)) }}<span class="text-muted-foreground">{{ '○'.repeat(Math.max(0, RULES[level].balls - hud.balls)) }}</span></span>
      <span v-if="hud.multiplier > 1" class="text-primary" data-multiplier>×{{ hud.multiplier }}</span>
      <span class="ml-auto text-lg tabular-nums" data-score>{{ String(hud.score).padStart(7, '0') }}</span>
    </div>
    <div class="flex w-full max-w-md items-center gap-2 text-xs font-bold" data-mission>
      <template v-if="hud.multiball"><span class="text-primary">{{ t('games.pinball.multiballHint') }}</span></template>
      <template v-else>
        <span class="text-muted-foreground">{{ t(`games.pinball.missions.${hud.mission}`) }}</span>
        <span class="flex gap-0.5"><span v-for="n in Math.min(hud.goal, 15)" :key="n" class="inline-block h-2 w-1.5" :class="n <= Math.round((hud.progress / hud.goal) * Math.min(hud.goal, 15)) ? 'bg-primary' : 'bg-foreground/20'" /></span>
      </template>
    </div>
    <div class="relative grid w-full justify-items-center">
      <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)] select-none" :aria-label="t('games.pinball.name')" @pointerdown="onDown" @pointerup="onUp" @pointercancel="onUp" @contextmenu.prevent />
      <p v-if="banner" class="pointer-events-none absolute inset-x-0 top-1/3 m-0 text-center text-2xl font-black text-primary [text-shadow:2px_2px_0_#000]" data-banner>{{ banner }}</p>
    </div>
    <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.pinball.controls') }}</p>
  </div>
</template>
