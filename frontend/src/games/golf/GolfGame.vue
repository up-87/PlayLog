<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { newId } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { COURSE, type HoleSpec } from './course'
import { AIM_LENGTH, BALL_R, checkHole, COLS, HEIGHT, holeCode, holesFor, MAX_POWER, MOVER_SPEED, moverBox, parseHole, parseHoleCode, resting, roll, ROWS, STROKE_LIMIT, TILE, tileAt, WIDTH, type Ball, type Board } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const COLORS = ['#ffd23f', '#2f9bff', '#ff5fa2', '#4cd964']
type Screen = 'setup' | 'play' | 'holes' | 'edit'
const screen = ref<Screen>('setup')
const players = ref(Number(localStorage.getItem('playlog.golf.players')) || 1)
watch(players, count => localStorage.setItem('playlog.golf.players', String(count)))

// ---- The round ----

/** The holes of the round: the course, or one hole of one's own being tried. */
const holes = ref<HoleSpec[]>([])
const trying = ref(false)
const holeIndex = ref(0)
const player = ref(0)
/** Strokes per player per hole; undefined not yet played. */
const card = ref<(number | undefined)[][]>([])
const strokes = ref(0)
const cardShown = ref(false)
/** A word shown by the cup when a ball drops: Hole in one!, Birdie, Par… */
const callout = ref<string>()
const over = ref(false)

let board: Board = parseHole(COURSE[0]!)
let ball: Ball = { x: 0, y: 0, vx: 0, vy: 0, still: 1 }
let shotFrom = { x: 0, y: 0 }
let time = 0
const rolling = ref(false)
let splash = 0
const moverSpeed = MOVER_SPEED[props.level]

function startRound(list: HoleSpec[], tryOut = false) {
  holes.value = list
  trying.value = tryOut
  card.value = Array.from({ length: tryOut ? 1 : players.value }, () => list.map(() => undefined))
  holeIndex.value = 0
  player.value = 0
  over.value = false
  screen.value = 'play'
  beginHole()
}

function beginHole() {
  board = parseHole(holes.value[holeIndex.value]!)
  placeBall(board.tee)
  strokes.value = 0
  time = 0
  callout.value = undefined
}

function placeBall(at: { x: number; y: number }) {
  ball = { x: at.x, y: at.y, vx: 0, vy: 0, still: 1 }
}

function shoot(angle: number, power: number) {
  if (rolling.value || over.value || callout.value) return
  shotFrom = { x: ball.x, y: ball.y }
  ball.vx = Math.cos(angle) * power
  ball.vy = Math.sin(angle) * power
  ball.still = 0
  strokes.value++
  rolling.value = true
  sfx('hit')
}

function holeDone(sunk: boolean) {
  rolling.value = false
  card.value[player.value]![holeIndex.value] = strokes.value
  const par = board.par
  const diff = strokes.value - par
  callout.value = !sunk ? t('games.golf.picked') : strokes.value === 1 ? t('games.golf.ace') : t(`games.golf.score.${Math.max(-3, Math.min(3, diff))}`)
  window.setTimeout(() => {
    callout.value = undefined
    if (player.value + 1 < card.value.length) {
      player.value++
      placeBall(board.tee)
      strokes.value = 0
      return
    }
    player.value = 0
    if (holeIndex.value + 1 < holes.value.length) {
      holeIndex.value++
      cardShown.value = card.value.length > 1
      beginHole()
      return
    }
    finishRound()
  }, 1400)
}

const totals = computed(() => card.value.map(row => row.reduce<number>((sum, each) => sum + (each ?? 0), 0)))
const parSoFar = (upTo: number) => holes.value.slice(0, upTo).reduce((sum, hole) => sum + hole.par, 0)
const toPar = (total: number, upTo = holes.value.length) => {
  const diff = total - parSoFar(upTo)
  return diff === 0 ? 'E' : diff > 0 ? `+${diff}` : String(diff)
}

function finishRound() {
  over.value = true
  cardShown.value = true
  if (trying.value) return
  const parTotal = parSoFar(holes.value.length)
  if (card.value.length === 1) {
    const total = totals.value[0]!
    window.setTimeout(() => emit('finished', { outcome: total <= parTotal ? 'WON' : 'LOST', text: t('games.golf.result', { total, toPar: toPar(total) }) }), 2200)
  } else {
    const best = Math.min(...totals.value)
    const winners = totals.value.flatMap((total, index) => (total === best ? [t('games.golf.player', { n: index + 1 })] : []))
    window.setTimeout(() => emit('finished', { outcome: 'DONE', text: t('games.golf.winner', { who: winners.join(' & '), total: best }) }), 2200)
  }
}

// ---- Aiming: drag back from anywhere, let go to shoot ----

const canvas = ref<HTMLCanvasElement | null>(null)
let drag: { x: number; y: number } | undefined
const aim = ref<{ angle: number; power: number }>()
let keyAim = { angle: 0, power: 70 }

function canAim() {
  return screen.value === 'play' && !rolling.value && !over.value && !callout.value && !cardShown.value && !paused.value
}

function onDown(event: PointerEvent) {
  if (screen.value === 'edit') return paintAt(event)
  if (!canAim()) return
  drag = pixels.toScreen(event.clientX, event.clientY)
  canvas.value?.setPointerCapture(event.pointerId)
}
function onMove(event: PointerEvent) {
  if (screen.value === 'edit') {
    if (event.buttons) paintAt(event)
    return
  }
  if (!drag) return
  const now = pixels.toScreen(event.clientX, event.clientY)
  const dx = drag.x - now.x
  const dy = drag.y - now.y
  const power = Math.min(MAX_POWER, Math.hypot(dx, dy) * 4)
  aim.value = power < 8 ? undefined : { angle: Math.atan2(dy, dx), power }
}
function onUp() {
  if (!drag) return
  drag = undefined
  if (aim.value) {
    keyAim = { ...aim.value }
    shoot(aim.value.angle, aim.value.power)
  }
  aim.value = undefined
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event) || screen.value !== 'play') return
  if (cardShown.value && (event.key === ' ' || event.key === 'Enter')) {
    if (!over.value) cardShown.value = false
    event.preventDefault()
    return
  }
  if (!canAim()) return
  const turn = event.shiftKey ? 0.01 : 0.05
  if (event.key === 'ArrowLeft') keyAim.angle -= turn
  else if (event.key === 'ArrowRight') keyAim.angle += turn
  else if (event.key === 'ArrowUp') keyAim.power = Math.min(MAX_POWER, keyAim.power + 5)
  else if (event.key === 'ArrowDown') keyAim.power = Math.max(10, keyAim.power - 5)
  else if (event.key === ' ' || event.key === 'Enter') {
    aim.value = undefined
    shoot(keyAim.angle, keyAim.power)
    event.preventDefault()
    return
  } else return
  aim.value = { ...keyAim }
  event.preventDefault()
}

// ---- The loop ----

let frame = 0
let last = 0
function tick(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (!paused.value && screen.value === 'play') {
    time += dt
    if (splash > 0) splash -= dt
    if (rolling.value) {
      const event = roll(board, ball, dt, time, moverSpeed)
      if (event === 'sunk') {
        sfx(strokes.value <= board.par ? 'item' : 'drop')
        holeDone(true)
      } else if (event === 'water') {
        sfx('drop')
        // A stroke more, and back to where the shot began.
        splash = 0.6
        strokes.value++
        placeBall(shotFrom)
        rolling.value = false
        if (strokes.value >= STROKE_LIMIT) holeDone(false)
      } else if (resting(ball)) {
        rolling.value = false
        ball.vx = 0
        ball.vy = 0
        if (strokes.value >= STROKE_LIMIT) holeDone(false)
      }
    } else if (!callout.value) {
      // A resting ball is still pushed by a block sliding into it.
      roll(board, ball, dt, time, moverSpeed)
      if (Math.hypot(ball.vx, ball.vy) > 5) {
        rolling.value = true
        shotFrom = { x: ball.x, y: ball.y }
      }
    }
  }
  pixels.draw()
  frame = requestAnimationFrame(tick)
}

// ---- Drawing ----

const SLOPE_ART: Record<string, string[]> = {
  '>': ['.o..', '..o.', '.o..'],
  '<': ['..o.', '.o..', '..o.'],
  '^': ['.....', '..o..', '.o.o.'],
  'v': ['.o.o.', '..o..', '.....'],
}

function drawTiles(context: CanvasRenderingContext2D, tiles: readonly string[], showCup: boolean) {
  context.fillStyle = '#14120c'
  context.fillRect(0, 0, WIDTH, HEIGHT)
  tiles.forEach((row, y) => [...row].forEach((char, x) => {
    const left = x * TILE
    const top = y * TILE
    if (char === ' ') return
    if (char === '#') {
      context.fillStyle = '#7a4b2a'
      context.fillRect(left, top, TILE, TILE)
      context.fillStyle = '#9c6a3f'
      context.fillRect(left, top, TILE, 1)
      context.fillRect(left + ((y % 2) * 4), top + 4, 1, 4)
      context.fillStyle = '#4e2e17'
      context.fillRect(left, top + 7, TILE, 1)
      return
    }
    if (char === '~') {
      context.fillStyle = '#2a6fdb'
      context.fillRect(left, top, TILE, TILE)
      context.fillStyle = '#7fb6ff'
      const wave = Math.floor(time * 3 + x + y) % 4
      context.fillRect(left + wave * 2, top + 3, 2, 1)
      return
    }
    context.fillStyle = (x + y) % 2 ? '#3fae4a' : '#46b852'
    if (char === ':') context.fillStyle = (x + y) % 2 ? '#e3c98a' : '#ead39a'
    context.fillRect(left, top, TILE, TILE)
    if (char === ':') {
      context.fillStyle = '#c8a764'
      context.fillRect(left + 2, top + 2, 1, 1)
      context.fillRect(left + 5, top + 5, 1, 1)
    }
    const art = SLOPE_ART[char]
    if (art) {
      context.fillStyle = 'rgba(20, 60, 20, 0.55)'
      art.forEach((line, dy) => [...line].forEach((pixel, dx) => {
        if (pixel === 'o') context.fillRect(left + 2 + dx, top + 2 + dy, 1, 1)
      }))
    }
    if (char === '=' || char === 'I') {
      context.fillStyle = 'rgba(30, 40, 30, 0.5)'
      if (char === '=') context.fillRect(left, top + 3, TILE, 2)
      else context.fillRect(left + 3, top, 2, TILE)
    }
    if (char === 'S') {
      context.fillStyle = 'rgba(255,255,255,0.35)'
      context.fillRect(left + 1, top + 1, TILE - 2, TILE - 2)
    }
    if (char === 'H' && showCup) {
      context.fillStyle = '#14120c'
      context.fillRect(left + 2, top + 2, 4, 4)
      context.fillRect(left + 1, top + 3, 6, 2)
      context.fillRect(left + 3, top + 1, 2, 6)
    }
  }))
}

function paint(context: CanvasRenderingContext2D) {
  if (screen.value === 'edit') {
    drawTiles(context, draft.value, true)
    context.fillStyle = 'rgba(255,255,255,0.08)'
    for (let x = 1; x < COLS; x++) context.fillRect(x * TILE, 0, 1, HEIGHT)
    for (let y = 1; y < ROWS; y++) context.fillRect(0, y * TILE, WIDTH, 1)
    return
  }
  drawTiles(context, board.tiles, true)
  for (const mover of board.movers) {
    const box = moverBox(mover, time, moverSpeed)
    context.fillStyle = '#d9822b'
    context.fillRect(Math.round(box.x), Math.round(box.y), box.w, box.h)
    context.fillStyle = '#8a4a12'
    context.fillRect(Math.round(box.x), Math.round(box.y) + box.h - 1, box.w, 1)
    context.fillStyle = '#ffb05a'
    context.fillRect(Math.round(box.x), Math.round(box.y), box.w, 1)
  }
  // The flag, unless the ball is right by the cup.
  const nearCup = Math.hypot(ball.x - board.cup.x, ball.y - board.cup.y) < 10
  if (!nearCup) {
    context.fillStyle = '#fffdf4'
    context.fillRect(Math.round(board.cup.x), Math.round(board.cup.y) - 9, 1, 9)
    context.fillStyle = '#ff3b3b'
    context.fillRect(Math.round(board.cup.x) + 1, Math.round(board.cup.y) - 9, 4, 3)
  }
  if (splash > 0) {
    context.fillStyle = '#cfe6ff'
    const spread = (0.6 - splash) * 10
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) context.fillRect(Math.round(shotFrom.x + dx * spread), Math.round(shotFrom.y + dy * spread), 1, 1)
  }
  if (aim.value && !rolling.value) {
    const reach = (AIM_LENGTH[props.level] * aim.value.power) / MAX_POWER
    const share = aim.value.power / MAX_POWER
    context.fillStyle = share > 0.8 ? '#ff4040' : share > 0.5 ? '#ffd23f' : '#fffdf4'
    for (let d = 4; d < reach; d += 3) {
      const x = ball.x + Math.cos(aim.value.angle) * d
      const y = ball.y + Math.sin(aim.value.angle) * d
      if (tileAt(board, x, y) === '#' || tileAt(board, x, y) === ' ') break
      context.fillRect(Math.round(x), Math.round(y), 1, 1)
    }
  }
  if (!callout.value || !Math.hypot(ball.x - board.cup.x, ball.y - board.cup.y)) {
    const sunk = ball.x === board.cup.x && ball.y === board.cup.y && !!callout.value
    if (!sunk) {
      context.fillStyle = 'rgba(0,0,0,0.35)'
      context.fillRect(Math.round(ball.x - BALL_R) + 1, Math.round(ball.y - BALL_R) + 1, 3, 3)
      context.fillStyle = '#ffffff'
      context.fillRect(Math.round(ball.x - BALL_R), Math.round(ball.y - BALL_R), 3, 3)
      context.fillStyle = COLORS[player.value]!
      context.fillRect(Math.round(ball.x - BALL_R) + 1, Math.round(ball.y - BALL_R) + 1, 1, 1)
    }
  }
}

const pixels = usePixelScreen(canvas, WIDTH, HEIGHT, 148, paint)
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})
watch(screen, () => requestAnimationFrame(() => pixels.fit()))

// ---- Own holes ----

type OwnHole = { id: string; name: string; par: number; rows: string[] }
const OWN_KEY = 'playlog.golf.holes'
const own = ref<OwnHole[]>(loadOwn())
function loadOwn(): OwnHole[] {
  try {
    const list = JSON.parse(localStorage.getItem(OWN_KEY) ?? '[]') as OwnHole[]
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
function storeOwn() {
  localStorage.setItem(OWN_KEY, JSON.stringify(own.value))
}

const BLANK = (): string[] => Array.from({ length: ROWS }, (_, y) => (y === 0 || y === ROWS - 1 ? '#'.repeat(COLS) : `#${'.'.repeat(COLS - 2)}#`))
const draft = ref<string[]>(BLANK())
const draftName = ref('')
const draftPar = ref(3)
const draftId = ref<string>()
const brush = ref('#')
const PALETTE = ['.', '#', ' ', 'S', 'H', '~', ':', '<', '>', '^', 'v', '=', 'I']
const pasted = ref('')
const pasteError = ref(false)
const copied = ref(false)

const draftSpec = computed<HoleSpec>(() => ({ par: draftPar.value, rows: draft.value }))
const draftProblem = computed(() => checkHole(draftSpec.value))
const draftCode = computed(() => holeCode(draftSpec.value))

/** The tile painted last in this stroke of the brush, to fill the tiles between when the pointer jumps. */
let lastPainted: { x: number; y: number } | undefined
function paintAt(event: PointerEvent) {
  const at = pixels.toScreen(event.clientX, event.clientY)
  const x = Math.floor(at.x / TILE)
  const y = Math.floor(at.y / TILE)
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return
  if (event.type === 'pointerdown') {
    lastPainted = undefined
    canvas.value?.setPointerCapture(event.pointerId)
  }
  const from = lastPainted ?? { x, y }
  lastPainted = { x, y }
  const steps = Math.max(Math.abs(x - from.x), Math.abs(y - from.y))
  if (steps > 1 && brush.value !== 'S' && brush.value !== 'H') {
    for (let n = 1; n < steps; n++) paintTile(Math.round(from.x + ((x - from.x) * n) / steps), Math.round(from.y + ((y - from.y) * n) / steps))
  }
  paintTile(x, y)
}
function paintTile(x: number, y: number) {
  let rows = [...draft.value]
  // Only one tee and one cup: placing one moves it.
  if (brush.value === 'S' || brush.value === 'H') rows = rows.map(row => row.replaceAll(brush.value, '.'))
  const row = rows[y]!
  rows[y] = row.slice(0, x) + brush.value + row.slice(x + 1)
  draft.value = rows
  copied.value = false
}

function editHole(hole?: OwnHole) {
  draftId.value = hole?.id
  draftName.value = hole?.name ?? ''
  draftPar.value = hole?.par ?? 3
  draft.value = hole ? parseHole(hole).tiles : BLANK()
  screen.value = 'edit'
}
function saveDraft() {
  const hole: OwnHole = { id: draftId.value ?? newId(), name: draftName.value.trim() || t('games.golf.untitled'), par: draftPar.value, rows: [...draft.value] }
  draftId.value = hole.id
  const index = own.value.findIndex(each => each.id === hole.id)
  if (index >= 0) own.value.splice(index, 1, hole)
  else own.value.push(hole)
  storeOwn()
}
function removeHole(hole: OwnHole) {
  own.value = own.value.filter(each => each.id !== hole.id)
  storeOwn()
}
function importCode() {
  const spec = parseHoleCode(pasted.value)
  pasteError.value = !spec
  if (!spec) return
  pasted.value = ''
  editHole()
  draft.value = parseHole(spec).tiles
  draftPar.value = spec.par
}
async function copyCode() {
  try {
    await navigator.clipboard.writeText(draftCode.value)
    copied.value = true
  } catch {
    copied.value = false
  }
}
function tryDraft() {
  if (draftProblem.value) return
  saveDraft()
  startRound([draftSpec.value], true)
}

const holeNumber = computed(() => holeIndex.value + 1)
const playerName = (index: number) => t('games.golf.player', { n: index + 1 })
</script>

<template>
  <div class="mx-auto grid w-full max-w-3xl justify-items-center gap-2" data-golf>
    <div v-if="screen === 'setup'" class="grid w-full max-w-sm gap-3 py-2" data-golf-setup>
      <strong>{{ t('games.golf.players') }}</strong>
      <div class="grid grid-cols-4 gap-2">
        <button v-for="n in 4" :key="n" type="button" class="border-2 border-foreground/80 py-2 font-black shadow-[3px_3px_0_var(--hard-shadow)]" :class="players === n ? 'bg-primary text-primary-foreground' : 'bg-card'" :data-players="n" @click="players = n">
          <span v-for="k in n" :key="k" class="mx-px inline-block size-2.5 border border-black/60" :style="{ background: COLORS[k - 1] }" />
          <span class="block">{{ n }}</span>
        </button>
      </div>
      <button type="button" class="border-2 border-foreground/80 bg-primary px-4 py-3 text-lg font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)]" data-start-round @click="startRound(COURSE.slice(0, holesFor(level, COURSE.length)) as HoleSpec[])">
        ⛳ {{ t('games.golf.start', { count: holesFor(level, COURSE.length) }) }}
      </button>
      <button type="button" class="border-2 border-foreground/80 bg-card px-4 py-2 font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-own-holes @click="screen = 'holes'">✎ {{ t('games.golf.ownHoles') }}</button>
    </div>

    <div v-else-if="screen === 'holes'" class="grid w-full max-w-md gap-2 py-2" data-golf-holes>
      <strong>{{ t('games.golf.ownHoles') }}</strong>
      <p v-if="!own.length" class="m-0 text-sm text-muted-foreground">{{ t('games.golf.noHoles') }}</p>
      <div v-for="hole in own" :key="hole.id" class="flex items-center gap-2 border-2 border-foreground/40 bg-card p-2" data-own-hole>
        <span class="mr-auto font-bold">{{ hole.name }} <span class="text-xs text-muted-foreground">{{ t('games.golf.par', { par: hole.par }) }}</span></span>
        <button type="button" class="border-2 border-foreground/70 px-2 text-sm font-bold" :disabled="!!checkHole(hole)" @click="startRound([hole], true)">▶</button>
        <button type="button" class="border-2 border-foreground/70 px-2 text-sm font-bold" @click="editHole(hole)">✎</button>
        <button type="button" class="border-2 border-foreground/70 px-2 text-sm font-bold" :aria-label="t('games.golf.delete')" @click="removeHole(hole)"><GameIcon name="trash" /></button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="border-2 border-foreground/80 bg-primary px-3 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-new-hole @click="editHole()">＋ {{ t('games.golf.newHole') }}</button>
        <button type="button" class="ml-auto border-2 border-foreground/70 px-3 py-1.5 font-bold" @click="screen = 'setup'">{{ t('games.editor.back') }}</button>
      </div>
      <form class="flex gap-2" @submit.prevent="importCode">
        <input v-model="pasted" class="min-w-0 flex-1 border-2 border-foreground/60 bg-card px-2 py-1 font-mono text-sm" :placeholder="t('games.golf.pastePlaceholder')" data-paste-hole />
        <button type="submit" class="border-2 border-foreground/70 px-3 font-bold">{{ t('games.golf.paste') }}</button>
      </form>
      <p v-if="pasteError" class="m-0 text-sm text-destructive">{{ t('games.golf.badCode') }}</p>
    </div>

    <div v-show="screen === 'play' || screen === 'edit'" class="grid w-full justify-items-center gap-2">
      <div v-if="screen === 'play'" class="flex w-full flex-wrap items-baseline gap-x-3 font-mono text-sm font-black">
        <span data-hole>{{ trying ? t('games.golf.ownHole') : t('games.golf.hole', { n: holeNumber, total: holes.length }) }} · {{ t('games.golf.par', { par: holes[holeIndex]?.par }) }}</span>
        <span class="flex items-center gap-1" data-turn><span class="inline-block size-3" :style="{ background: COLORS[player] }" />{{ card.length > 1 ? playerName(player) : '' }}</span>
        <span data-strokes>{{ t('games.golf.strokes', { count: strokes }) }}</span>
        <button v-if="!trying" type="button" class="ml-auto border-2 border-foreground/70 px-2 text-xs font-bold" data-card-toggle @click="cardShown = !cardShown"><GameIcon name="clipboard" /> {{ t('games.golf.card') }}</button>
      </div>
      <div class="relative grid w-full justify-items-center">
        <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.golf.name')" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" />
        <p v-if="callout" class="pointer-events-none absolute inset-x-0 top-1/3 m-0 text-center text-2xl font-black text-white [text-shadow:2px_2px_0_#000]" data-callout>{{ callout }}</p>
        <div v-if="cardShown && screen === 'play'" class="absolute inset-0 grid place-items-center overflow-auto bg-background/85 p-2" data-scorecard>
          <div class="grid gap-2">
            <table class="border-collapse font-mono text-xs">
              <thead>
                <tr><th class="px-1 text-left">#</th><th v-for="(_, index) in holes" :key="index" class="px-1">{{ index + 1 }}</th><th class="px-1">Σ</th></tr>
                <tr class="text-muted-foreground"><td class="px-1">{{ t('games.golf.parShort') }}</td><td v-for="(hole, index) in holes" :key="index" class="px-1 text-center">{{ hole.par }}</td><td class="px-1 text-center">{{ parSoFar(holes.length) }}</td></tr>
              </thead>
              <tbody>
                <tr v-for="(row, index) in card" :key="index">
                  <td class="px-1"><span class="inline-block size-2.5" :style="{ background: COLORS[index] }" /></td>
                  <td v-for="(score, hole) in row" :key="hole" class="px-1 text-center font-black" :class="score !== undefined && score < holes[hole]!.par ? 'text-[#4cd964]' : score !== undefined && score > holes[hole]!.par ? 'text-destructive' : ''">{{ score ?? '·' }}</td>
                  <td class="px-1 text-center font-black">{{ totals[index] }} <span class="text-muted-foreground">({{ toPar(totals[index]!, row.filter(each => each !== undefined).length) }})</span></td>
                </tr>
              </tbody>
            </table>
            <button v-if="!over" type="button" class="justify-self-center border-2 border-foreground/80 bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-card-close @click="cardShown = false">
              {{ card.length > 1 && strokes === 0 ? t('games.golf.next', { who: playerName(player) }) : t('games.golf.continue') }}
            </button>
          </div>
        </div>
        <div v-if="trying && over" class="absolute inset-0 grid place-items-center bg-background/85" data-tried>
          <div class="grid justify-items-center gap-2">
            <strong class="text-xl">{{ t('games.golf.triedIn', { count: card[0]![0] }) }}</strong>
            <div class="flex gap-2">
              <button type="button" class="border-2 border-foreground/80 bg-primary px-3 py-1.5 font-black text-primary-foreground" @click="startRound(holes, true)">↻ {{ t('games.golf.again') }}</button>
              <button type="button" class="border-2 border-foreground/80 bg-card px-3 py-1.5 font-black" @click="screen = draftId ? 'edit' : 'holes'">✎ {{ t('games.golf.backToEditor') }}</button>
            </div>
          </div>
        </div>
      </div>
      <div v-if="screen === 'edit'" class="grid w-full gap-2" data-golf-editor>
        <div class="flex flex-wrap gap-1">
          <button v-for="char in PALETTE" :key="char" type="button" class="min-w-9 border-2 px-1.5 py-1 text-xs font-bold" :class="brush === char ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/60 bg-card'" :data-brush="char" @click="brush = char">
            {{ t(`games.golf.tiles.${PALETTE.indexOf(char)}`) }}
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="draftName" class="min-w-0 flex-1 border-2 border-foreground/60 bg-card px-2 py-1 text-sm" :placeholder="t('games.golf.holeName')" maxlength="30" data-hole-name />
          <label class="flex items-center gap-1 text-sm font-bold">{{ t('games.golf.parShort') }}
            <select v-model.number="draftPar" class="border-2 border-foreground/60 bg-card px-1 py-1">
              <option v-for="par in [2, 3, 4, 5, 6]" :key="par" :value="par">{{ par }}</option>
            </select>
          </label>
        </div>
        <p class="m-0 font-mono text-sm font-bold" :class="draftProblem ? 'text-destructive' : ''" data-verdict>{{ draftProblem ? t(`games.golf.problem.${draftProblem}`) : t('games.golf.playable') }}</p>
        <div class="flex flex-wrap items-center gap-2">
          <code class="max-w-full truncate border-2 border-foreground/40 bg-card px-2 py-1 font-mono text-xs" data-hole-code>{{ draftProblem ? '—' : draftCode }}</code>
          <button type="button" class="border-2 border-foreground/70 px-2 text-sm font-bold disabled:opacity-40" :disabled="!!draftProblem" @click="copyCode">{{ copied ? t('games.editor.copied') : t('games.editor.copy') }}</button>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="border-2 border-foreground/80 bg-primary px-3 py-1.5 font-black text-primary-foreground disabled:opacity-40" :disabled="!!draftProblem" data-try-hole @click="tryDraft">▶ {{ t('games.editor.play') }}</button>
          <button type="button" class="border-2 border-foreground/70 px-3 py-1.5 font-bold" data-save-hole @click="saveDraft(); screen = 'holes'"><GameIcon name="save" /> {{ t('games.golf.save') }}</button>
          <button type="button" class="border-2 border-foreground/70 px-3 py-1.5 font-bold" @click="draft = BLANK()">{{ t('games.editor.clear') }}</button>
          <button type="button" class="ml-auto border-2 border-foreground/70 px-3 py-1.5 font-bold" @click="screen = 'holes'">{{ t('games.editor.back') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
