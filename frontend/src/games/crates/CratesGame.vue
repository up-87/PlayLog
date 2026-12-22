<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { notForGame, useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps } from '../registry'
import { sfx, soundOn, toggleSound } from '../retro/sound'
import { H, offsetOf, paint, T, W, type Scene } from './draw'
import { LEVELS } from './levels'
import {
  bestMoves, dropLevel, keepLevel, levelText, MAX_H, MAX_W, move, offerBest, parseLevel, parseLevelText, problems, pushes, savedLevels,
  solve, solved, starsFor, startPlay, stepKind, trimRows, undo, walkTo, type Dir, type Level, type Play, type SavedLevel,
} from './logic'

/**
 * Crate Shift: forty warehouses, crates to push onto the marked spots, one at a time and never
 * pulled. Undo, restart, stars for few moves; levels of one's own laid in the editor and kept here.
 */
const props = defineProps<GameProps>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()

type Source = { kind: 'built'; index: number } | { kind: 'own'; id?: string; name: string; rows: string[] }
const screenShown = ref<'list' | 'play' | 'editor'>('list')
const best = ref(bestMoves())
const own = ref<SavedLevel[]>(savedLevels())
const solvedCount = computed(() => LEVELS.filter((_, index) => best.value[index] !== undefined).length)
const starCount = computed(() => LEVELS.reduce((sum, level, index) => sum + (best.value[index] !== undefined ? starsFor(best.value[index]!, level.solution.length) : 0), 0))
const nextUnsolved = computed(() => LEVELS.findIndex((_, index) => best.value[index] === undefined))

// ---- Playing ----

const source = shallowRef<Source>({ kind: 'built', index: 0 })
const play = shallowRef<Play>(startPlay(parseLevel(LEVELS[0]!.rows)))
/** Bumped on each move, so the counters follow. */
const moved = ref(0)
const won = ref(false)
const newBest = ref(false)
const undoAllowed = props.level !== 'hard'
const hintAllowed = props.level === 'easy'
const par = computed(() => (source.value.kind === 'built' ? LEVELS[source.value.index]!.solution.length : undefined))
const moveCount = computed(() => (moved.value, play.value.moves.length))
const pushCount = computed(() => (moved.value, pushes(play.value.moves)))

/** The step being shown: from where to where the worker (and a crate) go, and how far along. */
type Anim = { worker: [number, number]; crate?: { index: number; from: number; to: number }; push: boolean; t: number }
let anim: Anim | undefined
const queue: Dir[] = []
const STEP_MS = 95
let stride = 0
let time = 0

function open(next: Source) {
  source.value = next
  const level = parseLevel(next.kind === 'built' ? LEVELS[next.index]!.rows : next.rows)
  play.value = startPlay(level)
  queue.length = 0
  anim = undefined
  won.value = false
  newBest.value = false
  moved.value++
  screenShown.value = 'play'
  nextTick(screen.fit)
}

function restart() {
  open(source.value)
}

function take(dir: Dir) {
  if (won.value || paused.value) return
  if (queue.length < 12) queue.push(dir)
}

function startNext() {
  const dir = queue.shift()
  if (!dir) return
  const p = play.value
  const from = p.worker
  const before = [...p.crates]
  const kind = move(p, dir)
  if (kind === 'blocked') {
    queue.length = 0
    moved.value++
    return
  }
  const index = before.findIndex((at, i) => at !== p.crates[i])
  anim = { worker: [from, p.worker], crate: index >= 0 ? { index, from: before[index]!, to: p.crates[index]! } : undefined, push: kind === 'push', t: 0 }
  if (kind === 'push') sfx('push')
  moved.value++
}

function landed() {
  const p = play.value
  if (anim?.crate && p.level.spots[anim.crate.to]) sfx('coin')
  anim = undefined
  if (solved(p)) {
    won.value = true
    queue.length = 0
    sfx('item')
    if (source.value.kind === 'built') {
      newBest.value = offerBest(source.value.index, p.moves.length)
      best.value = bestMoves()
    }
  }
}

function takeBack() {
  if (!undoAllowed || won.value) return
  queue.length = 0
  anim = undefined
  if (undo(play.value)) moved.value++
}

/** Easy only: back to where the moves left the known solution, then its next step. */
function hint() {
  if (!hintAllowed || won.value || source.value.kind !== 'built') return
  const solution = LEVELS[source.value.index]!.solution
  const made = play.value.moves
  let same = 0
  while (same < made.length && same < solution.length && made[same]!.toLowerCase() === solution[same]!.toLowerCase()) same++
  queue.length = 0
  anim = undefined
  while (play.value.moves.length > same) undo(play.value)
  moved.value++
  const next = solution[same]
  if (next) take(next.toLowerCase() as Dir)
}

function goNext() {
  if (source.value.kind !== 'built') return backToList()
  const index = source.value.index + 1
  if (index < LEVELS.length) open({ kind: 'built', index })
  else backToList()
}

function backToList() {
  if (testing.value) {
    testing.value = false
    screenShown.value = 'editor'
    nextTick(screen.fit)
    return
  }
  own.value = savedLevels()
  screenShown.value = 'list'
}

let frame = 0
let last = 0
function tick(now: number) {
  frame = requestAnimationFrame(tick)
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
  last = now
  if (paused.value) return
  time += dt
  if (screenShown.value === 'play') {
    if (anim) {
      anim.t += (dt * 1000) / STEP_MS
      stride += dt * 6
      if (anim.t >= 1) landed()
    }
    if (!anim && !won.value) startNext()
  }
  screen.draw()
}

const at = (level: Level, index: number) => ({ x: index % level.w, y: Math.floor(index / level.w) })
const lerp = (level: Level, from: number, to: number, k: number) => {
  const a = at(level, from)
  const b = at(level, to)
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
}

function scene(): Scene {
  if (screenShown.value === 'editor') {
    const level = parseLevel(draftRows())
    return { level, crates: level.crates.map(index => at(level, index)), worker: level.worker >= 0 ? at(level, level.worker) : { x: -9, y: -9 }, facing: 'd', pushing: false, stride: 0, solved: false, time }
  }
  const p = play.value
  const level = p.level
  const k = anim ? Math.min(1, anim.t) : 1
  const crates = p.crates.map((index, i) => (anim?.crate?.index === i ? lerp(level, anim.crate.from, anim.crate.to, k) : at(level, index)))
  const worker = anim ? lerp(level, anim.worker[0], anim.worker[1], k) : at(level, p.worker)
  return { level, crates, worker, facing: p.facing, pushing: !!anim?.push, stride: anim ? stride : 0, solved: won.value, time }
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, W, H, () => (screenShown.value === 'editor' ? 270 : touch.value ? 260 : 130), context => {
  paint(context, scene())
  if (screenShown.value === 'editor') editorGrid(context)
})

// ---- Input on the screen: swipe to step, tap a tile to walk there (or a crate beside to push it) ----

let down: { id: number; x: number; y: number } | undefined
function tileAt(event: PointerEvent, level: Level) {
  const point = screen.toScreen(event.clientX, event.clientY)
  const off = offsetOf(level)
  const x = Math.floor((point.x / off.z - off.x) / T)
  const y = Math.floor((point.y / off.z - off.y) / T)
  return x < 0 || y < 0 || x >= level.w || y >= level.h ? -1 : y * level.w + x
}

function onDown(event: PointerEvent) {
  if (screenShown.value === 'editor') return editDown(event)
  down = { id: event.pointerId, x: event.clientX, y: event.clientY }
}
function onMove(event: PointerEvent) {
  if (screenShown.value === 'editor') editMove(event)
}
function onUp(event: PointerEvent) {
  if (screenShown.value === 'editor') {
    painting = false
    return
  }
  if (!down || down.id !== event.pointerId) return
  const dx = event.clientX - down.x
  const dy = event.clientY - down.y
  down = undefined
  if (Math.hypot(dx, dy) > 24) {
    take(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : dy > 0 ? 'd' : 'u')
    return
  }
  const p = play.value
  const target = tileAt(event, p.level)
  if (target < 0 || anim || queue.length) return
  const here = at(p.level, p.worker)
  const there = at(p.level, target)
  const dist = Math.abs(here.x - there.x) + Math.abs(here.y - there.y)
  if (dist === 1) {
    take(there.x > here.x ? 'r' : there.x < here.x ? 'l' : there.y > here.y ? 'd' : 'u')
    return
  }
  const path = walkTo(p, target)
  if (path) for (const dir of path) queue.push(dir as Dir)
}

const KEYS: Record<string, Dir> = { arrowup: 'u', arrowdown: 'd', arrowleft: 'l', arrowright: 'r', w: 'u', s: 'd', a: 'l', d: 'r' }
function onKey(event: KeyboardEvent) {
  if (notForGame(event) || paused.value || screenShown.value !== 'play') return
  const key = event.key.toLowerCase()
  if (KEYS[key]) take(KEYS[key]!)
  else if (key === 'z' || key === 'u' || key === 'backspace') takeBack()
  else if (key === 'r') restart()
  else if (key === 'h') hint()
  else if ((key === 'enter' || key === ' ') && won.value) goNext()
  else return
  event.preventDefault()
}

onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})
watch(touch, () => nextTick(screen.fit))

const stars = computed(() => (won.value && par.value ? starsFor(play.value.moves.length, par.value) : 0))
const title = computed(() => (source.value.kind === 'built' ? t('games.crates.levelN', { n: source.value.index + 1 }) : source.value.name || t('games.crates.editor.untitled')))
const stuck = computed(() => (moved.value, !won.value && DIR_LIST.every(dir => stepKind(play.value, dir) === 'blocked')))
const DIR_LIST: readonly Dir[] = ['u', 'd', 'l', 'r']

// ---- The editor ----

type Tool = 'wall' | 'floor' | 'spot' | 'crate' | 'worker' | 'erase'
const TOOLS: readonly { tool: Tool; icon: string }[] = [
  { tool: 'wall', icon: '🧱' }, { tool: 'floor', icon: '⬜' }, { tool: 'spot', icon: '🎯' }, { tool: 'crate', icon: '📦' }, { tool: 'worker', icon: '👷' }, { tool: 'erase', icon: '✖' },
]
type Cell = { base: ' ' | '#' | '-'; spot: boolean; crate: boolean }
const tool = ref<Tool>('wall')
const cells = ref<Cell[]>([])
const workerCell = ref(-1)
const draftName = ref('')
const draftId = ref<string>()
const testing = ref(false)
const check = ref<{ state: 'idle' | 'busy' | 'found' | 'none' | 'unknown'; moves?: number }>({ state: 'idle' })
const shareText = ref('')
const pasteText = ref('')
const pasteError = ref(false)
let painting = false

function draftRows(): string[] {
  const rows: string[] = []
  for (let y = 0; y < MAX_H; y++) {
    let row = ''
    for (let x = 0; x < MAX_W; x++) {
      const index = y * MAX_W + x
      const cell = cells.value[index]!
      if (cell.base !== '-') row += cell.base
      else if (index === workerCell.value) row += cell.spot ? '+' : '@'
      else if (cell.crate) row += cell.spot ? '*' : '$'
      else row += cell.spot ? '.' : '-'
    }
    rows.push(row)
  }
  return rows
}

function loadDraft(rows: readonly string[]) {
  const level = parseLevel(rows)
  const dx = Math.floor((MAX_W - level.w) / 2)
  const dy = Math.floor((MAX_H - level.h) / 2)
  cells.value = Array.from({ length: MAX_W * MAX_H }, () => ({ base: ' ', spot: false, crate: false }))
  workerCell.value = -1
  for (let y = 0; y < level.h; y++) for (let x = 0; x < level.w; x++) {
    const from = y * level.w + x
    const to = (y + dy) * MAX_W + x + dx
    cells.value[to] = { base: level.walls[from] ? '#' : level.floor[from] ? '-' : ' ', spot: level.spots[from]!, crate: level.crates.includes(from) }
    if (from === level.worker) workerCell.value = to
  }
  check.value = { state: 'idle' }
  shareText.value = ''
}

function edit(name = '', rows: readonly string[] = [], id?: string) {
  draftName.value = name
  draftId.value = id
  loadDraft(rows.length ? rows : ['#####', '#@$.#', '#####'])
  screenShown.value = 'editor'
  nextTick(screen.fit)
}

function paintAt(index: number) {
  if (index < 0) return
  const cell = { ...cells.value[index]! }
  switch (tool.value) {
    case 'wall': Object.assign(cell, { base: '#', spot: false, crate: false }); break
    case 'floor': Object.assign(cell, { base: '-', spot: false, crate: false }); break
    case 'spot': Object.assign(cell, { base: '-', spot: true }); break
    case 'crate': Object.assign(cell, { base: '-', crate: true }); if (workerCell.value === index) workerCell.value = -1; break
    case 'worker': Object.assign(cell, { base: '-', crate: false }); workerCell.value = index; break
    case 'erase': Object.assign(cell, { base: ' ', spot: false, crate: false }); break
  }
  if (cell.base !== '-' && workerCell.value === index) workerCell.value = -1
  const next = [...cells.value]
  next[index] = cell
  cells.value = next
  check.value = { state: 'idle' }
  shareText.value = ''
}

function editIndex(event: PointerEvent) {
  const point = screen.toScreen(event.clientX, event.clientY)
  const x = Math.floor(point.x / T)
  const y = Math.floor(point.y / T)
  return x < 0 || y < 0 || x >= MAX_W || y >= MAX_H ? -1 : y * MAX_W + x
}
let lastPainted = -1
function editDown(event: PointerEvent) {
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  painting = true
  lastPainted = editIndex(event)
  paintAt(lastPainted)
}
function editMove(event: PointerEvent) {
  if (!painting || tool.value === 'worker') return
  const index = editIndex(event)
  if (index < 0 || index === lastPainted) return
  // Every cell on the way since the last one: a quick drag skips cells between its events.
  if (lastPainted >= 0) {
    const [x0, y0, x1, y1] = [lastPainted % MAX_W, Math.floor(lastPainted / MAX_W), index % MAX_W, Math.floor(index / MAX_W)]
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let s = 1; s < steps; s++) paintAt(Math.round(y0 + ((y1 - y0) * s) / steps) * MAX_W + Math.round(x0 + ((x1 - x0) * s) / steps))
  }
  paintAt((lastPainted = index))
}

function editorGrid(context: CanvasRenderingContext2D) {
  context.fillStyle = 'rgba(255,255,255,0.07)'
  for (let x = 1; x < MAX_W; x++) context.fillRect(x * T, 0, 1, H)
  for (let y = 1; y < MAX_H; y++) context.fillRect(0, y * T, W, 1)
}

const draftLevel = computed(() => parseLevel(trimRows(draftRows()).length ? trimRows(draftRows()) : ['']))
const draftProblems = computed(() => (cells.value, workerCell.value, problems(draftLevel.value)))

function testDraft() {
  if (draftProblems.value.length) return
  testing.value = true
  open({ kind: 'own', id: draftId.value, name: draftName.value, rows: trimRows(draftRows()) })
}

function checkDraft() {
  if (draftProblems.value.length) return
  check.value = { state: 'busy' }
  window.setTimeout(() => {
    const found = solve(draftLevel.value, 150_000)
    check.value = found.moves !== undefined ? { state: 'found', moves: found.moves.length } : { state: found.exhausted ? 'none' : 'unknown' }
  }, 30)
}

function keepDraft() {
  draftId.value = keepLevel(draftName.value.trim() || t('games.crates.editor.untitled'), draftRows(), draftId.value)
  own.value = savedLevels()
  shareText.value = t('games.crates.editor.kept')
}

async function copyDraft() {
  const text = levelText(draftName.value || t('games.crates.editor.untitled'), draftRows())
  try {
    await navigator.clipboard.writeText(text)
    shareText.value = t('games.crates.editor.copied')
  } catch {
    shareText.value = text
  }
}

function pasteLevel() {
  const level = parseLevelText(pasteText.value)
  pasteError.value = !level
  if (!level) return
  pasteText.value = ''
  edit(level.name, level.rows)
}

function removeOwn(id: string) {
  dropLevel(id)
  own.value = savedLevels()
}

/** What a level of one's own amounts to, for the list: its crates. */
const cratesIn = (rows: readonly string[]) => parseLevel(rows).crates.length
const ownPlayable = (rows: readonly string[]) => problems(parseLevel(rows)).length === 0
</script>

<template>
  <div class="mx-auto grid w-full max-w-[720px] justify-items-center gap-2" data-crates>
    <!-- The levels: forty built in, and those of one's own. -->
    <div v-if="screenShown === 'list'" class="grid w-full gap-3" data-crates-list>
      <div class="flex flex-wrap items-baseline gap-3 font-mono text-sm font-black">
        <span data-crates-solved>📦 {{ t('games.crates.solved', { n: solvedCount, of: LEVELS.length }) }}</span>
        <span data-crates-stars>⭐ {{ starCount }} / {{ LEVELS.length * 3 }}</span>
      </div>
      <div class="mx-auto grid w-full max-w-lg grid-cols-5 gap-1.5 sm:grid-cols-8">
        <button
          v-for="(level, index) in LEVELS"
          :key="index"
          type="button"
          class="grid aspect-square place-items-center border-2 p-0.5 font-mono font-black shadow-[2px_2px_0_var(--hard-shadow)]"
          :class="index === nextUnsolved ? 'border-foreground bg-primary text-primary-foreground' : best[index] !== undefined ? 'border-foreground/70 bg-card' : 'border-foreground/40 bg-card/60 text-muted-foreground'"
          :aria-label="t('games.crates.levelN', { n: index + 1 })"
          :data-crates-level="index"
          @click="open({ kind: 'built', index })"
        >
          <span class="text-base leading-none">{{ index + 1 }}</span>
          <span class="text-[0.6rem] leading-none tracking-tighter">{{ best[index] !== undefined ? '★'.repeat(starsFor(best[index]!, level.solution.length)) + '☆'.repeat(3 - starsFor(best[index]!, level.solution.length)) : '·' }}</span>
        </button>
      </div>

      <div class="grid gap-2 border-t-2 border-foreground/20 pt-3">
        <div class="flex flex-wrap items-center gap-2">
          <p class="m-0 flex-1 font-black">✎ {{ t('games.crates.own') }}</p>
          <button type="button" class="h-9 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-crates-build @click="edit()">{{ t('games.crates.editor.build') }}</button>
        </div>
        <p v-if="!own.length" class="m-0 text-sm text-muted-foreground">{{ t('games.crates.noOwn') }}</p>
        <div v-for="level in own" :key="level.id" class="flex flex-wrap items-center gap-2 border-2 border-foreground/30 bg-card px-2 py-1" data-crates-own>
          <span class="min-w-0 flex-1 truncate font-bold">{{ level.name }}</span>
          <span class="text-xs text-muted-foreground">📦 {{ cratesIn(level.rows) }}</span>
          <button type="button" class="h-8 border-2 border-foreground/70 px-2 text-sm font-bold disabled:opacity-40" :disabled="!ownPlayable(level.rows)" data-crates-own-play @click="open({ kind: 'own', id: level.id, name: level.name, rows: level.rows })">▶</button>
          <button type="button" class="h-8 border-2 border-foreground/70 px-2 text-sm font-bold" :aria-label="t('games.crates.editor.edit')" @click="edit(level.name, level.rows, level.id)">✎</button>
          <button type="button" class="h-8 border-2 border-foreground/40 px-2 text-sm font-bold" :aria-label="t('games.crates.editor.drop')" @click="removeOwn(level.id)">🗑</button>
        </div>
        <form class="flex flex-wrap gap-2" @submit.prevent="pasteLevel">
          <input v-model="pasteText" class="h-9 min-w-0 flex-1 border-2 border-input bg-background px-2 font-mono text-xs" :placeholder="t('games.crates.editor.pastePlaceholder')" :aria-label="t('games.crates.editor.paste')" data-crates-paste />
          <button type="submit" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold" :disabled="!pasteText.trim()">📋 {{ t('games.crates.editor.paste') }}</button>
        </form>
        <p v-if="pasteError" class="m-0 text-sm text-destructive" role="alert">{{ t('games.crates.editor.pasteFailed') }}</p>
      </div>
    </div>

    <!-- A level being played, or laid in the editor: the same pixel screen. -->
    <template v-else>
      <div v-if="screenShown === 'play'" class="flex w-full items-baseline gap-3 font-mono text-sm font-black">
        <button type="button" class="border-2 border-foreground/60 px-2 text-xs font-bold" data-crates-back @click="backToList">◀ {{ testing ? t('games.crates.editor.backToEditor') : t('games.crates.levels') }}</button>
        <span class="truncate" data-crates-title>{{ title }}</span>
        <span class="ml-auto tabular-nums" v-tooltip="t('games.crates.movesTip')" data-crates-moves>👣 {{ moveCount }}</span>
        <span class="tabular-nums" v-tooltip="t('games.crates.pushesTip')" data-crates-pushes>📦 {{ pushCount }}</span>
        <span v-if="par" class="text-xs text-muted-foreground" v-tooltip="t('games.crates.parTip')">/ {{ par }}</span>
      </div>
      <div v-else class="grid w-full gap-2" data-crates-editor>
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="draftName" class="h-9 min-w-0 flex-1 border-2 border-input bg-background px-2 text-sm font-bold" maxlength="40" :placeholder="t('games.crates.editor.untitled')" :aria-label="t('games.crates.editor.name')" data-crates-name />
          <button type="button" class="grid size-9 place-items-center border-2 border-foreground/70 text-lg" v-tooltip="t('games.crates.editor.back')" :aria-label="t('games.crates.editor.back')" data-crates-editor-back @click="screenShown = 'list'; own = savedLevels()">✕</button>
        </div>
        <div class="flex flex-wrap gap-1" role="radiogroup" :aria-label="t('games.crates.editor.tools')">
          <button
            v-for="each in TOOLS"
            :key="each.tool"
            type="button"
            role="radio"
            class="flex h-9 items-center gap-1 border-2 px-2 text-sm font-bold"
            :class="tool === each.tool ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-card'"
            :aria-checked="tool === each.tool"
            :data-crates-tool="each.tool"
            @click="tool = each.tool"
          >{{ each.icon }} <span class="hidden sm:inline">{{ t(`games.crates.editor.tool.${each.tool}`) }}</span></button>
        </div>
      </div>

      <div class="relative flex w-full justify-center">
        <canvas
          ref="canvas"
          class="block touch-none border-2 border-foreground [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)] select-none"
          :aria-label="t('games.crates.name')"
          data-crates-screen
          @pointerdown.prevent="onDown"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onUp"
          @contextmenu.prevent
        />
        <div v-if="screenShown === 'play' && won" class="absolute inset-0 grid place-items-center bg-black/40" data-crates-won>
          <div class="grid justify-items-center gap-2 border-2 border-foreground bg-card px-5 py-3 text-center shadow-[4px_4px_0_var(--hard-shadow)]">
            <p class="m-0 text-xl font-black">{{ t('games.crates.done') }}</p>
            <p v-if="par" class="m-0 text-2xl tracking-widest text-[#e0a800]" data-crates-stars-won>{{ '★'.repeat(stars) }}{{ '☆'.repeat(3 - stars) }}</p>
            <p class="m-0 font-mono text-sm">{{ t('games.crates.result', { moves: moveCount, pushes: pushCount }) }}<template v-if="newBest"> · {{ t('games.crates.newBest') }}</template></p>
            <div class="flex flex-wrap justify-center gap-2">
              <button type="button" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold" @click="restart">↺ {{ t('games.crates.again') }}</button>
              <button v-if="!testing" type="button" class="h-9 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground" data-crates-next @click="goNext">{{ source.kind === 'built' && source.index + 1 < LEVELS.length ? t('games.crates.next') : t('games.crates.levels') }} ▶</button>
              <button v-else type="button" class="h-9 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground" @click="backToList">✎ {{ t('games.crates.editor.backToEditor') }}</button>
            </div>
          </div>
        </div>
      </div>

      <template v-if="screenShown === 'play'">
        <p v-if="stuck" class="m-0 text-sm font-bold text-destructive">{{ t('games.crates.stuck') }}</p>
        <div class="flex w-full flex-wrap items-center justify-center gap-2">
          <button v-if="undoAllowed" type="button" class="h-10 border-2 border-foreground/70 bg-card px-3 text-sm font-bold shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="!moveCount || won" data-crates-undo @click="takeBack">↶ {{ t('games.crates.undo') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/70 bg-card px-3 text-sm font-bold shadow-[2px_2px_0_var(--hard-shadow)]" data-crates-restart @click="restart">↺ {{ t('games.crates.restart') }}</button>
          <button v-if="hintAllowed && source.kind === 'built'" type="button" class="h-10 border-2 border-foreground/70 bg-card px-3 text-sm font-bold shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="won" data-crates-hint @click="hint">💡 {{ t('games.crates.hint') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/40 bg-card px-2 font-bold" :aria-pressed="soundOn" @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
        </div>
        <div v-if="touch" class="grid grid-cols-3 gap-1" data-crates-pad>
          <span />
          <button type="button" class="size-14 border-2 border-foreground bg-card text-xl font-black shadow-[3px_3px_0_var(--hard-shadow)] active:translate-y-0.5" :aria-label="t('games.crates.dir.u')" @click="take('u')">▲</button>
          <span />
          <button type="button" class="size-14 border-2 border-foreground bg-card text-xl font-black shadow-[3px_3px_0_var(--hard-shadow)] active:translate-y-0.5" :aria-label="t('games.crates.dir.l')" @click="take('l')">◀</button>
          <button type="button" class="size-14 border-2 border-foreground bg-card text-xl font-black shadow-[3px_3px_0_var(--hard-shadow)] active:translate-y-0.5" :aria-label="t('games.crates.dir.d')" @click="take('d')">▼</button>
          <button type="button" class="size-14 border-2 border-foreground bg-card text-xl font-black shadow-[3px_3px_0_var(--hard-shadow)] active:translate-y-0.5" :aria-label="t('games.crates.dir.r')" @click="take('r')">▶</button>
        </div>
        <p v-else class="m-0 text-xs text-muted-foreground" data-crates-keys>{{ t('games.crates.keys') }}</p>
      </template>

      <div v-else class="grid w-full gap-2">
        <p class="m-0 text-sm font-bold" :class="draftProblems.length ? 'text-destructive' : ''" data-crates-verdict>
          {{ draftProblems.length ? draftProblems.map(problem => t(`games.crates.editor.problem.${problem}`)).join(' ') : check.state === 'idle' ? t('games.crates.editor.ready') : t(`games.crates.editor.check.${check.state}`, { moves: check.moves }) }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="h-10 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground disabled:opacity-40" :disabled="draftProblems.length > 0" data-crates-test @click="testDraft">▶ {{ t('games.crates.editor.test') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold disabled:opacity-40" :disabled="draftProblems.length > 0 || check.state === 'busy'" data-crates-check @click="checkDraft">🔍 {{ t('games.crates.editor.checkIt') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold" data-crates-keep @click="keepDraft">💾 {{ t('games.crates.editor.keep') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold" data-crates-copy @click="copyDraft">📋 {{ t('games.crates.editor.copy') }}</button>
          <button type="button" class="h-10 border-2 border-foreground/40 px-3 text-sm font-bold" @click="loadDraft([])">{{ t('games.crates.editor.clear') }}</button>
        </div>
        <p v-if="shareText" class="m-0 font-mono text-xs break-all text-muted-foreground" data-crates-share>{{ shareText }}</p>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.crates.editor.hint') }}</p>
      </div>
    </template>
  </div>
</template>
