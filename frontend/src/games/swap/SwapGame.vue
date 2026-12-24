<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import EditorBar from '../EditorBar.vue'
import { bestScore, notForGame, reducedMotion } from '../controls'
import { usePixelScreen } from '../pixels'
import { newSeed } from '../random'
import { PLAY_CODE, RESULT_ACTION, useGamePaused, type GameProps, type GameResult } from '../registry'
import { EPISODES, LEVELS, PER_EPISODE } from './levels'
import {
  adjacent, canSwap, CHERRY, collapse, EDITOR_KINDS, EDITOR_MOVES, editorBoardOf, editorCode, editorIndex, emptyEditorBoard, finale, findMove,
  goalProgress, levelSeed, modeOf, newGame, playable, resolve, settle, SIZE, starsOf, swap, type Cell, type EditorBoard, type EditorKind,
  type Goal, type Piece, type Special, type Step,
} from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()
const playCode = inject(PLAY_CODE, undefined)
const offerAction = inject(RESULT_ACTION, undefined)

const mode = modeOf(props.seed)
/** A plain seed opens the saga's map; levels, endless play and editor boards have seeds of their own. */
const screenShown = ref<'map' | 'play' | 'editor'>(mode.kind === 'classic' ? 'map' : 'play')

// ---- The saga's progress, kept on this device ----

const SAGA_KEY = 'playlog.swap.saga'
function readSaga(): Record<number, number> {
  try {
    return (JSON.parse(localStorage.getItem(SAGA_KEY) ?? '{}') as { stars?: Record<number, number> }).stars ?? {}
  } catch {
    return {}
  }
}
const saga = ref(readSaga())
function keepStars(number: number, stars: number) {
  saga.value = { ...saga.value, [number]: Math.max(stars, saga.value[number] ?? 0) }
  try {
    localStorage.setItem(SAGA_KEY, JSON.stringify({ stars: saga.value }))
  } catch {
    // Then it is not kept.
  }
}
/** The furthest level open: the one after the furthest won. */
const reached = computed(() => Math.min(LEVELS.length, Math.max(0, ...Object.keys(saga.value).map(Number).filter(n => (saga.value[n] ?? 0) > 0)) + 1))
const endlessBest = bestScore(`playlog.swap.best.${props.level}`)
const EPISODE_THEMES = [
  { name: 'meadow', ground: '#3f8f3a', path: '#f4e3b0', dark: '#1f4d1d' },
  { name: 'caves', ground: '#6b4226', path: '#e8c17a', dark: '#2e1a0c' },
  { name: 'peaks', ground: '#7ab3d9', path: '#ffffff', dark: '#2a4f73' },
]
/** Back to the map: a plain code opens it. */
const openMap = () => playCode?.(newSeed())
function openLevel(number: number) {
  if (number > reached.value) return
  playCode?.(levelSeed(number))
}

// ---- The game ----

const T = 16
const W = SIZE * T
const game = newGame(props.seed, props.level)
const hud = ref({ score: 0, moves: game.moves, chain: 0, target: game.target, stage: 1, tick: 0 })
const canvas = ref<HTMLCanvasElement | null>(null)
const quick = reducedMotion()
const levelNumber = mode.kind === 'level' ? mode.number : 0
const forScore = game.goals.every(goal => goal.kind === 'score')
const starMarks = computed(() => (forScore ? [1, 1.5, 2] : [1, 1.6]).map(share => game.target * share))
const meterTop = computed(() => (mode.kind === 'endless' ? hud.value.target : starMarks.value.at(-1)! * 1.1))
const goals = computed(() => {
  void hud.value.tick
  return game.goals.filter(goal => goal.kind !== 'score' || mode.kind === 'endless').map(goal => ({ goal, ...goalProgress(game, goal) }))
})

// ---- Sprites: each colour its own shape, so they are told apart without their colour ----

const PALETTE: [string, string, string][] = [
  ['#ff4a5a', '#8c1426', '#ffc2c8'], // red ball
  ['#ff9a2e', '#8a4300', '#ffe0b0'], // orange square
  ['#ffe03d', '#8a6d00', '#fffbd0'], // yellow drop
  ['#3ddc6a', '#0f6b2b', '#c8ffd6'], // green diamond
  ['#3fa2ff', '#0d3f87', '#cfe8ff'], // blue oval
  ['#b45cff', '#4b1487', '#ecd4ff'], // purple heart
]
const S = 12
const SHAPES: ((u: number, v: number) => boolean)[] = [
  (u, v) => u * u + v * v <= 0.95,
  (u, v) => Math.max(Math.abs(u), Math.abs(v)) <= 0.82 && Math.abs(u) + Math.abs(v) <= 1.45,
  (u, v) => v <= 0.9 && (v > 0.15 ? u * u + (v - 0.3) ** 2 <= 0.36 + 0.02 : Math.abs(u) <= ((v + 1) / 1.15) * 0.62),
  (u, v) => Math.abs(u) + Math.abs(v) * 0.95 <= 1,
  (u, v) => u * u + (v / 0.68) ** 2 <= 1,
  (u, v) => {
    const x = u * 1.25
    const y = -v * 1.25 + 0.3
    return (x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0
  },
]
/** A fish: a body and a tail. */
const FISH = (u: number, v: number) => ((u + 0.15) / 0.75) ** 2 + (v / 0.5) ** 2 <= 1 || (u > 0.45 && Math.abs(v) <= (u - 0.45) * 1.3 && u < 0.95)
/** Cherries: two round fruits and a stem. */
const CHERRIES = (u: number, v: number) => (u + 0.4) ** 2 + (v - 0.4) ** 2 <= 0.2 || (u - 0.35) ** 2 + (v - 0.5) ** 2 <= 0.2

/** A sweet drawn once into a little canvas: its colour, and what special it is. */
function render(color: number, special?: Special): HTMLCanvasElement {
  if (color === -1) special = 'bomb'
  const art = document.createElement('canvas')
  art.width = S
  art.height = S
  const context = art.getContext('2d')!
  const shape = color === CHERRY ? CHERRIES : special === 'bomb' ? SHAPES[0]! : special === 'fish' ? FISH : SHAPES[color]!
  const inShape = (i: number, j: number) => i >= 0 && j >= 0 && i < S && j < S && shape((i + 0.5) / (S / 2) - 1, (j + 0.5) / (S / 2) - 1)
  const [main, dark, light] = color === CHERRY ? ['#e0203a', '#6a0a18', '#ff9aa8'] : special === 'bomb' ? ['#5a3420', '#22120a', '#9a6440'] : PALETTE[color]!
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      if (!inShape(i, j)) continue
      const edge = !inShape(i - 1, j) || !inShape(i + 1, j) || !inShape(i, j - 1) || !inShape(i, j + 1)
      let fill = edge ? dark : main
      if (!edge && i + j < 8 && inShape(i - 2, j - 2) && !inShape(i - 3, j - 3)) fill = light
      if (special === 'row' && !edge && (j === 4 || j === 7)) fill = '#fffdf4'
      if (special === 'col' && !edge && (i === 4 || i === 7)) fill = '#fffdf4'
      if (special === 'wrap' && edge) fill = '#fffdf4'
      if (special === 'bomb' && !edge && (i * 7 + j * 5) % 6 === 0) fill = PALETTE[(i + j) % PALETTE.length]![0]
      if (special === 'fish' && !edge && i === 3 && j === 5) fill = '#14120c'
      context.fillStyle = fill
      context.fillRect(i, j, 1, 1)
    }
  }
  if (color === CHERRY) {
    context.fillStyle = '#2f7a2a'
    for (const [x, y] of [[3, 5], [4, 3], [5, 2], [6, 1], [7, 2], [8, 3], [8, 4], [7, 1]]) context.fillRect(x!, y!, 1, 1)
  }
  return art
}
const sprites = new Map<string, HTMLCanvasElement>()
function spriteOf(piece: Piece) {
  const name = `${piece.color}:${piece.special ?? ''}`
  let art = sprites.get(name)
  if (!art) sprites.set(name, (art = render(piece.color, piece.special)))
  return art
}

// ---- Where each sweet is drawn, which follows where it is on the board ----

type Shown = { x: number; y: number; vy: number; grow: number }
const shown = new Map<number, Shown>()
type Pop = { piece: Piece; x: number; y: number; age: number }
let pops: Pop[] = []
type Blast = Step['blasts'][number] & { age: number }
let blasts: Blast[] = []
type Hit = { cell: Cell; kind: string; age: number }
let hits: Hit[] = []
type Float = { x: number; y: number; text: string; age: number }
let floats: Float[] = []
let waiters: { done: () => boolean; resolve: () => void }[] = []
let busy = false
let ended = false
const selected = ref<Cell>()
const cursor = ref<Cell>({ x: 3, y: 3 })
const banner = ref('')
let idleSince = performance.now()
let hint: [Cell, Cell] | undefined
let frame = 0
let last = 0
let clock = 0

const GRAVITY = 60
const SLIDE = quick ? 30 : 11

function animate(dt: number) {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const piece = game.board[y]![x]
      if (!piece) continue
      let at = shown.get(piece.id)
      if (!at) shown.set(piece.id, (at = { x, y, vy: 0, grow: 1 }))
      at.grow = Math.min(1, at.grow + dt * 5)
      const dx = x - at.x
      at.x = Math.abs(dx) <= SLIDE * dt ? x : at.x + Math.sign(dx) * SLIDE * dt
      if (at.y < y) {
        at.vy += GRAVITY * dt * (quick ? 3 : 1)
        at.y = Math.min(y, at.y + at.vy * dt)
        if (at.y === y) at.vy = 0
      } else if (at.y > y) at.y = Math.max(y, at.y - SLIDE * dt)
    }
  }
  for (const list of [pops, blasts, hits, floats]) for (const each of list) each.age += dt
  pops = pops.filter(pop => pop.age < 0.35)
  blasts = blasts.filter(blast => blast.age < 0.5)
  hits = hits.filter(hit => hit.age < 0.4)
  floats = floats.filter(float => float.age < 0.9)
}

function settled() {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const piece = game.board[y]![x]
      const at = piece && shown.get(piece.id)
      if (piece && (!at || at.x !== x || at.y !== y)) return false
    }
  }
  return true
}

function until(done: () => boolean) {
  return new Promise<void>(resolve => waiters.push({ done, resolve }))
}
function wait(seconds: number) {
  const end = clock + (quick ? seconds / 3 : seconds)
  return until(() => clock >= end)
}
const refresh = () => (hud.value = { ...hud.value, score: game.score, moves: game.moves, target: game.target, stage: game.stage, tick: hud.value.tick + 1 })

/** Shows a round of clearing: the sweets popping, the specials going off, the obstacles hit, the new ones growing in. */
function show(step: Step) {
  if (step.blasts.length) sfx('boom')
  else if (step.cleared.length) sfx(step.cleared.length > 3 ? 'clear' : 'pop')
  for (const { cell, piece } of step.cleared) {
    pops.push({ piece, x: cell.x, y: cell.y, age: 0 })
    shown.delete(piece.id)
  }
  for (const { cell, piece } of step.made) shown.set(piece.id, { x: cell.x, y: cell.y, vy: 0, grow: 0 })
  for (const blast of step.blasts) blasts.push({ ...blast, age: 0 })
  for (const hit of step.hits) hits.push({ ...hit, age: 0 })
  refresh()
}

async function fall() {
  const { falls, exits } = collapse(game)
  for (const drop of falls) if (!shown.has(drop.piece.id) || drop.fromY < 0) shown.set(drop.piece.id, { x: drop.fromX, y: drop.fromY, vy: 0, grow: 1 })
  for (const exit of exits) {
    pops.push({ piece: exit.piece, x: exit.cell.x, y: exit.cell.y, age: 0 })
    floats.push({ x: exit.cell.x, y: exit.cell.y, text: '+1000', age: 0 })
    shown.delete(exit.piece.id)
  }
  refresh()
  await until(settled)
}

function swapBoard(a: Cell, b: Cell) {
  const held = game.board[a.y]![a.x]!
  game.board[a.y]![a.x] = game.board[b.y]![b.x]!
  game.board[b.y]![b.x] = held
}

async function cascade(chain: number, prefer: Cell[] = []) {
  for (let step = resolve(game, chain, prefer); step; step = resolve(game, ++chain)) {
    hud.value = { ...hud.value, chain }
    show(step)
    await wait(0.22)
    await fall()
  }
  hud.value = { ...hud.value, chain: 0 }
}

/** Plays moving the sweet at [a] onto [b], with everything that follows, one step after another. */
async function attempt(a: Cell, b: Cell) {
  if (busy || ended || !adjacent(a, b) || b.x < 0 || b.y < 0 || b.x >= SIZE || b.y >= SIZE) return
  busy = true
  selected.value = undefined
  hint = undefined
  sfx('flip')
  if (!canSwap(game, a, b)) {
    sfx('wrong')
    // Tried and slid back, if both could move at all.
    if (game.board[a.y]![a.x] && game.board[b.y]![b.x] && !game.tiles[a.y]![a.x]!.ice && !game.tiles[b.y]![b.x]!.ice) {
      swapBoard(a, b)
      await until(settled)
      swapBoard(a, b)
      await until(settled)
    }
  } else {
    const done = swap(game, a, b)
    refresh()
    await until(settled)
    let chain = 1
    if (done && done.combo) {
      show(done.combo)
      await wait(0.35)
      await fall()
      chain = 2
    }
    await cascade(chain, [b, a])
    const outcome = settle(game)
    refresh()
    if (outcome === 'stage') await say(t('games.swap.stageUp', { stage: game.stage, moves: '+' }))
    await until(settled)
    if (game.over === 'WON' && game.moves > 0) {
      await say(t('games.swap.finale'))
      const step = finale(game)
      if (step) {
        show(step)
        await wait(0.4)
        await fall()
        await cascade(2)
      }
      refresh()
    }
    if (game.over) finish()
  }
  idleSince = performance.now()
  busy = false
}

async function say(text: string) {
  banner.value = text
  await wait(1.1)
  banner.value = ''
}

function finish() {
  ended = true
  const stars = starsOf(game)
  if (mode.kind === 'endless') {
    endlessBest.offer(game.score)
    window.setTimeout(() => emit('finished', { outcome: 'DONE', score: game.score, text: t('games.swap.endlessOver', { stage: game.stage, score: game.score.toLocaleString() }) }), 900)
    return
  }
  if (mode.kind === 'level') {
    if (stars) keepStars(levelNumber, stars)
    if (game.over === 'WON' && levelNumber < LEVELS.length) offerAction?.({ label: t('games.swap.nextLevel'), run: () => openLevel(levelNumber + 1) })
    else offerAction?.({ label: `🗺 ${t('games.swap.map')}`, run: openMap })
  } else if (mode.kind === 'custom') offerAction?.({ label: t('games.editor.editThis'), run: () => startEditing() })
  const text = game.over === 'WON'
    ? t('games.swap.levelWon', { level: levelNumber || '✎', stars: '★'.repeat(stars) + '☆'.repeat(3 - stars), score: game.score.toLocaleString() })
    : t('games.swap.levelLost', { level: levelNumber || '✎' })
  window.setTimeout(() => emit('finished', { outcome: game.over === 'WON' ? 'WON' : 'LOST', text }), 900)
}

function tick(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  if (!paused.value) {
    clock += dt
    animate(dt)
    const ready = waiters.filter(waiter => waiter.done())
    waiters = waiters.filter(waiter => !ready.includes(waiter))
    for (const waiter of ready) waiter.resolve()
    if (!busy && !ended && !hint && now - idleSince > 6000) hint = findMove(game)
  } else idleSince = now
  if (screenShown.value === 'play') screen.draw()
  frame = requestAnimationFrame(tick)
}

// ---- Input: drag a sweet onto its neighbour, or tap one and then the other ----

let drag: { cell: Cell; x: number; y: number } | undefined
/** Whether the keys were used last, so the cursor is shown. */
let keyed = false

function cellAt(event: PointerEvent): Cell | undefined {
  const at = screen.toScreen(event.clientX, event.clientY)
  const cell = { x: Math.floor(at.x / T), y: Math.floor(at.y / T) }
  return cell.x >= 0 && cell.y >= 0 && cell.x < SIZE && cell.y < SIZE ? cell : undefined
}

function down(event: PointerEvent) {
  const cell = cellAt(event)
  keyed = false
  if (!cell || busy) return
  const at = screen.toScreen(event.clientX, event.clientY)
  drag = { cell, x: at.x, y: at.y }
  ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
}
function move(event: PointerEvent) {
  if (!drag) return
  const at = screen.toScreen(event.clientX, event.clientY)
  const dx = at.x - drag.x
  const dy = at.y - drag.y
  if (Math.max(Math.abs(dx), Math.abs(dy)) < T * 0.45) return
  const from = drag.cell
  drag = undefined
  void attempt(from, Math.abs(dx) > Math.abs(dy) ? { x: from.x + Math.sign(dx), y: from.y } : { x: from.x, y: from.y + Math.sign(dy) })
}
function up() {
  if (!drag) return
  const cell = drag.cell
  drag = undefined
  cursor.value = cell
  const chosen = selected.value
  if (chosen && adjacent(chosen, cell)) void attempt(chosen, cell)
  else selected.value = chosen && chosen.x === cell.x && chosen.y === cell.y ? undefined : cell
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event) || screenShown.value !== 'play') return
  keyed = true
  const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const stepBy = steps[event.key]
  if (stepBy) {
    const next = { x: cursor.value.x + stepBy[0], y: cursor.value.y + stepBy[1] }
    if (selected.value) void attempt(selected.value, next)
    else if (next.x >= 0 && next.y >= 0 && next.x < SIZE && next.y < SIZE) cursor.value = next
  } else if (event.key === ' ' || event.key === 'Enter') selected.value = selected.value ? undefined : { ...cursor.value }
  else if (event.key === 'Escape' && selected.value) selected.value = undefined
  else return
  event.preventDefault()
}

// ---- Drawing ----

function drawCrate(context: CanvasRenderingContext2D, x: number, y: number, boards: number) {
  const left = x * T
  const top = y * T
  context.fillStyle = '#3a200f'
  context.fillRect(left, top, T, T)
  context.fillStyle = boards > 1 ? '#8a5a2a' : '#b07a3e'
  context.fillRect(left + 1, top + 1, T - 2, T - 2)
  context.fillStyle = boards > 1 ? '#6a4018' : '#8a5a2a'
  for (const row of [5, 10]) context.fillRect(left + 1, top + row, T - 2, 1)
  context.fillRect(left + 1, top + 1, 1, T - 2)
  context.fillRect(left + T - 2, top + 1, 1, T - 2)
  if (boards > 1) {
    // A steel band round a crate of two boards.
    context.fillStyle = '#c9cfe6'
    context.fillRect(left + 1, top + 7, T - 2, 2)
    context.fillStyle = '#6b7194'
    context.fillRect(left + 3, top + 7, 1, 2)
    context.fillRect(left + T - 4, top + 7, 1, 2)
  }
  context.fillStyle = '#e0b070'
  context.fillRect(left + 2, top + 2, T - 5, 1)
}

function paint(context: CanvasRenderingContext2D) {
  context.imageSmoothingEnabled = false
  context.fillStyle = '#14101f'
  context.fillRect(0, 0, W, W)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const tile = game.tiles[y]![x]!
      if (tile.gap) continue
      context.fillStyle = (x + y) % 2 ? '#2a1d3d' : '#33254a'
      context.fillRect(x * T, y * T, T, T)
      if (tile.jelly > 0) {
        // Jelly: pink, deeper for two coats, with a shine.
        context.fillStyle = tile.jelly > 1 ? '#d23a8a' : '#a8327a'
        context.fillRect(x * T + 1, y * T + 1, T - 2, T - 2)
        context.fillStyle = tile.jelly > 1 ? '#ff7ac0' : '#d45aa0'
        context.fillRect(x * T + 2, y * T + 2, T - 6, 1)
        context.fillRect(x * T + 2, y * T + 2, 1, 4)
      }
    }
  }
  // The board's edge round the gaps.
  context.fillStyle = '#5a4a7a'
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (game.tiles[y]![x]!.gap) continue
      const gap = (dx: number, dy: number) => {
        const nx = x + dx
        const ny = y + dy
        return nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || game.tiles[ny]![nx]!.gap
      }
      if (gap(-1, 0)) context.fillRect(x * T, y * T, 1, T)
      if (gap(1, 0)) context.fillRect(x * T + T - 1, y * T, 1, T)
      if (gap(0, -1)) context.fillRect(x * T, y * T, T, 1)
      if (gap(0, 1)) context.fillRect(x * T, y * T + T - 1, T, 1)
    }
  }
  const mark = (cell: Cell, color: string) => {
    context.strokeStyle = color
    context.strokeRect(cell.x * T + 0.5, cell.y * T + 0.5, T - 1, T - 1)
  }
  if (selected.value) {
    context.fillStyle = 'rgba(255, 210, 63, 0.25)'
    context.fillRect(selected.value.x * T, selected.value.y * T, T, T)
  }
  const wiggle = new Map<string, number>()
  if (hint) for (const cell of hint) wiggle.set(`${cell.x},${cell.y}`, Math.round(Math.sin(clock * 14)))
  context.save()
  context.beginPath()
  context.rect(0, 0, W, W)
  context.clip()
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const piece = game.board[y]![x]
      const at = piece && shown.get(piece.id)
      if (!piece || !at) continue
      const size = Math.max(1, Math.round(S * at.grow))
      const shake = wiggle.get(`${x},${y}`) ?? 0
      const left = Math.round(at.x * T + (T - size) / 2) + shake
      const top = Math.round(at.y * T + (T - size) / 2)
      if (piece.special === 'bomb' || piece.special === 'wrap' || piece.special === 'fish') {
        context.fillStyle = `rgba(255, 253, 244, ${0.12 + 0.1 * Math.sin(clock * 6 + piece.id)})`
        context.fillRect(Math.round(at.x * T) + 1, Math.round(at.y * T) + 1, T - 2, T - 2)
      }
      context.drawImage(spriteOf(piece), left, top, size, size)
    }
  }
  // Crates, and ice over the sweets it holds.
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const tile = game.tiles[y]![x]!
      if (tile.crate > 0) drawCrate(context, x, y, tile.crate)
      if (tile.ice > 0) {
        context.fillStyle = 'rgba(190, 235, 255, 0.45)'
        context.fillRect(x * T + 1, y * T + 1, T - 2, T - 2)
        context.fillStyle = 'rgba(255, 255, 255, 0.85)'
        context.fillRect(x * T + 2, y * T + 2, 4, 1)
        context.fillRect(x * T + 2, y * T + 3, 1, 2)
        context.fillRect(x * T + T - 5, y * T + T - 4, 2, 1)
        context.strokeStyle = 'rgba(220, 245, 255, 0.9)'
        context.strokeRect(x * T + 1.5, y * T + 1.5, T - 3, T - 3)
      }
    }
  }
  for (const pop of pops) {
    const share = pop.age / 0.35
    const size = Math.max(1, Math.round(S * (1 - share)))
    const cx = pop.x * T + T / 2
    const cy = pop.y * T + T / 2
    context.drawImage(spriteOf(pop.piece), Math.round(cx - size / 2), Math.round(cy - size / 2), size, size)
    context.fillStyle = pop.piece.color >= 0 ? PALETTE[pop.piece.color]![2] : '#fffdf4'
    const spread = 3 + share * 9
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.4], [0, 1.4]] as const) context.fillRect(Math.round(cx + dx * spread), Math.round(cy + dy * spread), 1, 1)
  }
  for (const hit of hits) {
    // Splinters, shards, splashes.
    const share = hit.age / 0.4
    const cx = hit.cell.x * T + T / 2
    const cy = hit.cell.y * T + T / 2
    context.fillStyle = hit.kind === 'crate' ? '#e0b070' : hit.kind === 'ice' ? '#e8f8ff' : '#ff7ac0'
    for (let n = 0; n < 6; n++) {
      const angle = (n / 6) * Math.PI * 2 + hit.cell.x
      context.fillRect(Math.round(cx + Math.cos(angle) * share * 10), Math.round(cy + Math.sin(angle) * share * 10 + share * share * 6), 2, 2)
    }
  }
  for (const blast of blasts) {
    const fade = 1 - blast.age / 0.5
    context.fillStyle = `rgba(255, 253, 244, ${fade * 0.8})`
    const { x, y } = blast.cell
    if (blast.special === 'row') context.fillRect(0, y * T + T / 2 - 2 * fade, W, 4 * fade + 1)
    else if (blast.special === 'col') context.fillRect(x * T + T / 2 - 2 * fade, 0, 4 * fade + 1, W)
    else if (blast.special === 'wrap') {
      const reachOut = (1 + (1 - fade) * 1.5) * T
      context.strokeStyle = `rgba(255, 253, 244, ${fade})`
      context.lineWidth = 2
      context.strokeRect(x * T + T / 2 - reachOut, y * T + T / 2 - reachOut, reachOut * 2, reachOut * 2)
      context.lineWidth = 1
    } else if (blast.special === 'fish') {
      // The fish swims to its mark.
      if (blast.to) {
        const share = Math.min(1, blast.age / 0.35)
        const fx = (x + (blast.to.x - x) * share) * T + 2
        const fy = (y + (blast.to.y - y) * share) * T + 2 - Math.sin(share * Math.PI) * 10
        context.drawImage(spriteOf({ id: 0, color: Math.max(0, blast.color), special: 'fish' }), Math.round(fx), Math.round(fy))
      }
    } else {
      context.fillStyle = `rgba(255, 253, 244, ${fade * 0.45})`
      context.fillRect(0, 0, W, W)
    }
  }
  for (const float of floats) {
    context.fillStyle = `rgba(255, 210, 63, ${1 - float.age / 0.9})`
    context.font = 'bold 7px monospace'
    context.fillText(float.text, float.x * T - 2, float.y * T + 6 - float.age * 14)
  }
  context.restore()
  if (!selected.value && keyed) mark(cursor.value, 'rgba(255, 253, 244, 0.6)')
  if (selected.value) mark(selected.value, '#ffd23f')
}

const screen = usePixelScreen(canvas, W, W, () => (screenShown.value === 'editor' ? 170 : 64), paint)

// ---- The editor: a mirrored board, its moves, colours and cherries ----

const draft = ref<EditorBoard>(editorBoardOf(props.seed) ?? emptyEditorBoard())
const tool = ref<EditorKind>('jelly')
const draftCode = computed(() => editorCode(draft.value))
const draftPlayable = computed(() => playable(draft.value))
const verdict = computed(() => (draftPlayable.value ? t('games.swap.editor.ok') : t('games.swap.editor.tooFew')))
function startEditing() {
  screenShown.value = 'editor'
}
function paintCell(x: number, y: number) {
  const cells = [...draft.value.cells]
  cells[editorIndex(x, y)] = tool.value
  draft.value = { ...draft.value, cells }
}
const editorCell = (x: number, y: number) => draft.value.cells[editorIndex(x, y)]!
const EDITOR_LOOK: Record<EditorKind, string> = { plain: 'bg-[#33254a]', gap: 'bg-[#14101f]', jelly: 'bg-[#a8327a]', crate: 'bg-[#b07a3e]' }
const goalIcon = (goal: Goal) => (goal.kind === 'jelly' ? 'jelly' : goal.kind === 'drop' ? 'cherry' : goal.kind === 'collect' ? `color${goal.color}` : 'score')
const swatch = (color: number) => ({ backgroundColor: PALETTE[color]![0], borderColor: PALETTE[color]![1] })

onMounted(() => {
  // The map opens at the furthest level reached.
  if (screenShown.value === 'map') window.setTimeout(() => document.querySelector(`[data-level="${reached.value}"]`)?.scrollIntoView({ block: 'center', behavior: quick ? 'auto' : 'smooth' }), 50)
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
  <!-- The saga's map: three episodes of levels on a winding path, endless play and the editor above. -->
  <div v-if="screenShown === 'map'" class="mx-auto grid w-full max-w-xl gap-3" data-swap-map>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="grid gap-0.5 border-2 border-foreground/80 bg-primary p-2 text-left font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-endless @click="playCode?.(levelSeed(0))">
        <span class="text-lg">∞ {{ t('games.swap.endless') }}</span>
        <span class="text-xs font-bold opacity-80">{{ t('games.swap.best', { score: endlessBest.get() }) }}</span>
      </button>
      <button type="button" class="grid gap-0.5 border-2 border-foreground/80 bg-card p-2 text-left font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-open-editor @click="startEditing">
        <span class="text-lg">✎ {{ t('games.editor.build') }}</span>
        <span class="text-xs font-bold text-muted-foreground">{{ t('games.swap.editor.short') }}</span>
      </button>
    </div>
    <section v-for="episode in EPISODES" :key="episode" class="relative grid gap-2 border-2 border-foreground/80 p-3 shadow-[4px_4px_0_var(--hard-shadow)]" :style="{ backgroundColor: EPISODE_THEMES[episode - 1]!.ground }" :data-episode="episode">
      <h3 class="m-0 inline-block justify-self-start border-2 border-foreground/80 bg-card px-2 text-sm font-black">{{ t(`games.swap.episodes.${EPISODE_THEMES[episode - 1]!.name}`) }}</h3>
      <div class="relative grid grid-cols-4 gap-x-2 gap-y-4 py-1">
        <!-- The path from level to level: along the first row, down at its end, back along the second. -->
        <span class="absolute top-[calc(25%-3px)] right-[12.5%] left-[12.5%] h-1.5" :style="{ backgroundColor: EPISODE_THEMES[episode - 1]!.path }" />
        <span class="absolute top-[25%] right-[12.5%] h-1/2 w-1.5" :style="{ backgroundColor: EPISODE_THEMES[episode - 1]!.path }" />
        <span class="absolute top-[calc(75%-3px)] right-[12.5%] left-[12.5%] h-1.5" :style="{ backgroundColor: EPISODE_THEMES[episode - 1]!.path }" />
        <button
          v-for="slot in PER_EPISODE"
          :key="slot"
          type="button"
          class="relative grid size-12 place-items-center justify-self-center border-2 font-mono text-lg font-black shadow-[3px_3px_0_rgba(0,0,0,0.5)] transition-transform sm:size-14"
          :class="[
            (episode - 1) * PER_EPISODE + slot > reached ? 'cursor-not-allowed border-black/50 bg-[#2a2a2a] text-white/60' : 'border-foreground/90 bg-card hover:-translate-y-0.5',
            (episode - 1) * PER_EPISODE + slot === reached && !saga[reached] ? 'swap-next' : '',
          ]"
          :style="{ gridColumn: Math.floor((slot - 1) / 4) % 2 ? 4 - ((slot - 1) % 4) : ((slot - 1) % 4) + 1, gridRow: Math.floor((slot - 1) / 4) + 1 }"
          :disabled="(episode - 1) * PER_EPISODE + slot > reached"
          :data-level="(episode - 1) * PER_EPISODE + slot"
          @click="openLevel((episode - 1) * PER_EPISODE + slot)"
        >
          <span v-if="(episode - 1) * PER_EPISODE + slot > reached" aria-hidden="true"><GameIcon name="lock" /></span>
          <span v-else>{{ (episode - 1) * PER_EPISODE + slot }}</span>
          <span v-if="saga[(episode - 1) * PER_EPISODE + slot]" class="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-foreground px-0.5 text-[0.6rem] leading-tight text-[#ffd23f]">{{ '★'.repeat(saga[(episode - 1) * PER_EPISODE + slot]!) }}{{ '☆'.repeat(3 - saga[(episode - 1) * PER_EPISODE + slot]!) }}</span>
        </button>
      </div>
    </section>
  </div>

  <!-- The editor. -->
  <div v-else-if="screenShown === 'editor'" class="mx-auto grid w-full max-w-md gap-3" data-swap-editor>
    <p class="m-0 text-sm text-muted-foreground">{{ t('games.swap.editor.hint') }}</p>
    <div class="grid grid-cols-4 gap-1" role="group" :aria-label="t('games.swap.editor.tools')">
      <button v-for="kind in EDITOR_KINDS" :key="kind" type="button" class="grid h-11 place-items-center border-2 text-[11px] font-bold" :class="kind === tool ? 'border-primary bg-primary/20' : 'border-foreground/40'" :aria-pressed="kind === tool" :data-tool="kind" @click="tool = kind">
        <span class="block size-5 border border-foreground/60" :class="EDITOR_LOOK[kind]" />{{ t(`games.swap.editor.kind.${kind}`) }}
      </button>
    </div>
    <div class="grid aspect-square w-full grid-cols-8 border-2 border-foreground/80 select-none" data-edit-board>
      <template v-for="y in SIZE" :key="y">
        <button v-for="x in SIZE" :key="x" type="button" class="relative border border-black/30" :class="EDITOR_LOOK[editorCell(x - 1, y - 1)]" :aria-label="t(`games.swap.editor.kind.${editorCell(x - 1, y - 1)}`)" :data-edit-cell="`${x - 1},${y - 1}`" @click="paintCell(x - 1, y - 1)">
          <span v-if="draft.cherries && y === 1 && (x === 4 || x === 5) && editorCell(x - 1, 0) === 'plain'" class="absolute inset-0 grid place-items-center text-sm">🍒</span>
        </button>
      </template>
    </div>
    <div class="grid grid-cols-3 gap-2 text-xs font-bold">
      <label class="grid gap-1">{{ t('games.swap.editor.moves') }}
        <select v-model.number="draft.moves" class="h-9 border-2 border-input bg-background px-1" data-edit-moves><option v-for="moves in EDITOR_MOVES" :key="moves" :value="moves">{{ moves }}</option></select>
      </label>
      <label class="grid gap-1">{{ t('games.swap.editor.colors') }}
        <select v-model.number="draft.colors" class="h-9 border-2 border-input bg-background px-1" data-edit-colors><option v-for="colors in [4, 5, 6]" :key="colors" :value="colors">{{ colors }}</option></select>
      </label>
      <label class="grid gap-1">🍒 {{ t('games.swap.editor.cherries') }}
        <select v-model.number="draft.cherries" class="h-9 border-2 border-input bg-background px-1" data-edit-cherries><option v-for="count in [0, 1, 2, 3]" :key="count" :value="count">{{ count }}</option></select>
      </label>
    </div>
    <EditorBar :code="draftCode" :verdict="verdict" :playable="draftPlayable" @clear="draft = emptyEditorBoard()" @back="screenShown = mode.kind === 'classic' ? 'map' : 'play'" />
  </div>

  <!-- A game: kept in the page, only hidden, so its canvas is there from the start. -->
  <div v-show="screenShown === 'play'" class="mx-auto grid w-full max-w-xl justify-items-center gap-2" data-swap>
    <div class="flex w-full items-center gap-3 font-mono text-sm font-black">
      <button v-if="mode.kind !== 'classic'" v-tooltip="t('games.swap.map')" type="button" class="grid size-10 shrink-0 place-items-center border-2 border-foreground/80 bg-card text-lg shadow-[3px_3px_0_var(--hard-shadow)]" :aria-label="t('games.swap.map')" data-open-map @click="openMap">🗺</button>
      <span class="flex flex-col items-center border-2 border-foreground/80 bg-card px-2 leading-tight" :class="hud.moves <= 5 ? 'text-destructive' : ''" data-moves><span class="text-[0.55rem] text-muted-foreground">{{ t('games.swap.movesLeft') }}</span>{{ hud.moves }}</span>
      <div class="grid flex-1 gap-1">
        <div class="flex items-center justify-between text-xs">
          <span v-if="mode.kind === 'level'" data-level-number>{{ t('games.swap.levelShort', { level: levelNumber }) }}</span>
          <span v-else-if="mode.kind === 'endless'" data-stage>∞ {{ t('games.swap.stage', { stage: hud.stage }) }}</span>
          <span v-else>✎</span>
          <span class="text-lg tabular-nums" data-score>{{ hud.score.toLocaleString() }}</span>
        </div>
        <!-- The score, against the stars (or the stage's target in endless play). -->
        <div class="relative h-3 border-2 border-foreground/80 bg-card" data-progress>
          <div class="h-full bg-primary transition-[width]" :style="{ width: `${Math.min(1, hud.score / meterTop) * 100}%` }" />
          <template v-if="mode.kind !== 'endless'">
            <span v-for="(mark, n) in starMarks" :key="n" class="absolute -top-2 -translate-x-1/2 text-xs leading-none" :class="hud.score >= mark ? 'text-[#ffd23f]' : 'text-muted-foreground'" :style="{ left: `${(mark / meterTop) * 100}%` }">★</span>
          </template>
          <span v-else class="absolute -top-0.5 right-1 text-[0.6rem] leading-none">{{ hud.target.toLocaleString() }}</span>
        </div>
      </div>
    </div>
    <div v-if="goals.length" class="flex w-full flex-wrap justify-center gap-2" data-goals>
      <span v-for="(entry, n) in goals" :key="n" class="flex items-center gap-1.5 border-2 border-foreground/80 bg-card px-2 py-0.5 font-mono text-sm font-black" :class="entry.done >= entry.needed ? 'bg-[#bff0c6] text-[#14120c]' : ''" :data-goal="goalIcon(entry.goal)">
        <span v-if="entry.goal.kind === 'jelly'" class="block size-4 border border-[#6a1048] bg-[#d23a8a]" />
        <span v-else-if="entry.goal.kind === 'drop'">🍒</span>
        <span v-else-if="entry.goal.kind === 'collect'" class="block size-4 border-2" :style="swatch(entry.goal.color)" />
        <span v-if="entry.done >= entry.needed">✓</span>
        <span v-else-if="entry.goal.kind === 'jelly'">{{ entry.needed - entry.done }}</span>
        <span v-else>{{ entry.done }}/{{ entry.needed }}</span>
      </span>
    </div>
    <div class="relative flex w-full justify-center">
      <canvas ref="canvas" tabindex="0" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)] outline-none" :aria-label="t('games.swap.name')" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="drag = undefined" />
      <span v-if="hud.chain > 1" :key="hud.chain" class="swap-chain pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 border-2 border-foreground/80 bg-primary px-2 font-mono text-xl font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-chain>×{{ hud.chain }}</span>
      <span v-if="banner" class="swap-chain pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border-2 border-foreground/80 bg-card px-3 py-1 text-center font-black whitespace-nowrap shadow-[3px_3px_0_var(--hard-shadow)]" data-banner>{{ banner }}</span>
    </div>
  </div>
</template>

<style scoped>
.swap-chain {
  animation: swap-chain 0.4s ease-out;
}
@keyframes swap-chain {
  from {
    transform: translate(-50%, 0.5rem) scale(1.4);
    opacity: 0;
  }
}
.swap-next {
  animation: swap-next 1s ease-in-out infinite;
}
@keyframes swap-next {
  50% {
    transform: translateY(-3px);
    box-shadow: 0 0 0 3px #ffd23f;
  }
}
@media (prefers-reduced-motion: reduce) {
  .swap-chain,
  .swap-next {
    animation: none;
  }
}
</style>
