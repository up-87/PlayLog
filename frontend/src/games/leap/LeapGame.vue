<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { TILE } from '../retro/platform'
import { usePad } from '../retro/pad'
import { sfx, soundOn, toggleSound, type SoundName } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { paint, type Look } from './draw'
import { LEVELS } from './levels'
import {
  blankRows, carryOf, dropLevel, keepLevel, levelText, MAX_COLS, MIN_COLS, newGame, parseLevelText, problems, ROWS, savedLevels, SCREEN_H, SCREEN_W, step,
  type Carry, type Game, type SavedLevel,
} from './logic'

/**
 * Leaf Leap: a sprout runs and jumps through six levels to the goal flags, stomping beetles and
 * birds, keeping clear of hedgehogs and spikes. Each level reached is kept on the device; levels of
 * one's own are laid in the editor and tried out with endless lives.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<{ level: number; carry: Carry }>()
const touch = useTouchScreen()
const pad = usePad()

type Mode = 'levels' | 'own' | 'editor' | 'trial'
const mode = ref<Mode>('levels')
const restored = keeper.restored
const startAt = restored && restored.level >= 0 && restored.level < LEVELS.length ? restored.level : 0
const main = shallowRef<Game>(newGame(LEVELS[startAt]!.rows, props.level, startAt, restored?.carry))
const trial = shallowRef<Game>()
/** The title card before a level: shown for its first seconds. */
const card = ref(true)
let cardTime = 0
const phase = ref(main.value.phase)
const frameWidth = ref('0px')
let done = false

const playing = computed(() => (mode.value === 'trial' ? trial.value : main.value))
const look = computed<Look>(() => (mode.value === 'trial' || mode.value === 'editor' ? 'meadow' : LEVELS[main.value.index]!.look))

function keep() {
  keeper.save({ level: main.value.index, carry: carryOf(main.value) })
}
keep()

function finish(result: GameResult) {
  if (done) return
  done = true
  window.setTimeout(() => emit('finished', result), 400)
}

function nextLevel() {
  const g = main.value
  const index = g.index + 1
  if (index >= LEVELS.length) {
    finish({ outcome: 'WON', score: g.score, text: t('games.leap.won', { score: g.score, coins: g.coins }) })
    return
  }
  main.value = newGame(LEVELS[index]!.rows, props.level, index, carryOf(g))
  card.value = true
  cardTime = 0
  keep()
}

function tick() {
  if (mode.value === 'levels') {
    const g = main.value
    if (card.value) {
      cardTime += 1 / 60
      if (cardTime > 1.8 || (cardTime > 0.4 && (pad.pressed('a') || pad.pressed('start')))) card.value = false
      pad.endStep()
      return
    }
    step(g, input())
    sounds(g)
    if (g.phase === 'cleared' && g.phaseTime > 2.2) nextLevel()
    if (g.phase === 'over' && !done) finish({ outcome: 'LOST', score: g.score, text: t('games.leap.lost', { score: g.score, level: g.index + 1 }) })
  } else if (mode.value === 'trial' && trial.value) {
    const g = trial.value
    step(g, input())
    sounds(g)
    if (g.phase === 'cleared' && g.phaseTime > 1.5) backToEditor()
  }
  pad.endStep()
}

function input() {
  return { x: pad.axis().x, jump: pad.pressed('a') || pad.pressed('up'), jumpHeld: pad.held('a') || pad.held('up') }
}

function sounds(g: Game) {
  for (const sound of g.sounds) sfx(sound as SoundName)
  g.sounds.length = 0
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, SCREEN_W, SCREEN_H, () => (mode.value === 'editor' ? 300 : touch.value ? 250 : 90), context => {
  const time = performance.now() / 1000
  if (mode.value === 'editor') {
    paintEditor(context, time)
    return
  }
  const g = playing.value
  if (g) paint(context, g, look.value, time)
})

function draw() {
  screen.draw()
  const width = canvas.value?.style.width
  if (width && width !== frameWidth.value) frameWidth.value = width
  const g = playing.value
  if (g && g.phase !== phase.value) phase.value = g.phase
}

useFixedLoop(tick, draw, paused)
watch(touch, () => nextTick(screen.fit))
watch(mode, () => nextTick(screen.fit))

const levelName = computed(() => t(`games.leap.levels.${LEVELS[main.value.index]!.key}`))
const touchButtons = computed(() => [{ button: 'a' as const, label: '▲', title: t('games.leap.jump') }])

// ---- Levels of one's own ----

const own = ref<SavedLevel[]>([])
const pasteText = ref('')
const pasteError = ref(false)

function openOwn() {
  own.value = savedLevels()
  mode.value = 'own'
}
function backToLevels() {
  mode.value = 'levels'
  pad.clear()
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

// ---- The editor ----

const TOOLS: readonly { char: string; icon: string }[] = [
  { char: '#', icon: '🟫' }, { char: 'B', icon: '🧱' }, { char: '=', icon: '➖' }, { char: 'x', icon: '🪵' }, { char: '?', icon: '❓' }, { char: '!', icon: '❤️' },
  { char: 'o', icon: '🪙' }, { char: '^', icon: '🔺' }, { char: 'S', icon: '🌀' }, { char: 'M', icon: '↔️' }, { char: 'V', icon: '↕️' },
  { char: 'e', icon: '🐞' }, { char: 'h', icon: '🦔' }, { char: 'b', icon: '🐦' }, { char: 'P', icon: '🌱' }, { char: 'C', icon: '🚩' }, { char: 'G', icon: '🏁' }, { char: '.', icon: '⬜' },
]
const tool = ref('#')
const draft = ref<string[]>(blankRows())
const draftName = ref('')
const draftId = ref<string>()
const scroll = ref(0)
const notice = ref('')
const draftGame = computed(() => newGame(draft.value, props.level, -1, undefined, true))
const draftProblems = computed(() => problems(draft.value))
const draftCols = computed(() => draft.value[0]!.length)
const maxScroll = computed(() => Math.max(0, draftCols.value * TILE - SCREEN_W))

function edit(name = '', rows: readonly string[] = blankRows(), id?: string) {
  draftName.value = name
  draftId.value = id
  draft.value = [...rows]
  scroll.value = 0
  notice.value = ''
  mode.value = 'editor'
}

function paintEditor(context: CanvasRenderingContext2D, time: number) {
  const g = draftGame.value
  g.camera = Math.min(scroll.value, maxScroll.value)
  paint(context, g, 'meadow', time)
  context.fillStyle = 'rgba(255,255,255,0.12)'
  const offset = -(g.camera % TILE)
  for (let x = offset; x < SCREEN_W; x += TILE) context.fillRect(Math.round(x), 11, 1, SCREEN_H - 11)
  for (let y = TILE; y < SCREEN_H; y += TILE) context.fillRect(0, y, SCREEN_W, 1)
}

function setTile(col: number, row: number) {
  if (col < 0 || row < 0 || row >= ROWS || col >= draftCols.value) return
  const char = tool.value
  if (draft.value[row]![col] === char) return
  const rows = draft.value.map(r => r.split(''))
  // One start only: a new one moves it.
  if (char === 'P') for (const r of rows) for (let c = 0; c < r.length; c++) if (r[c] === 'P') r[c] = '.'
  rows[row]![col] = char
  draft.value = rows.map(r => r.join(''))
  notice.value = ''
}

let painting = false
let lastCell = ''
function cellOf(event: PointerEvent) {
  const point = screen.toScreen(event.clientX, event.clientY)
  return { col: Math.floor((point.x + Math.min(scroll.value, maxScroll.value)) / TILE), row: Math.floor(point.y / TILE) }
}
function editDown(event: PointerEvent) {
  if (mode.value !== 'editor') return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  painting = true
  const cell = cellOf(event)
  lastCell = `${cell.col},${cell.row}`
  setTile(cell.col, cell.row)
}
function editMove(event: PointerEvent) {
  if (!painting || mode.value !== 'editor' || tool.value === 'P') return
  const cell = cellOf(event)
  const key = `${cell.col},${cell.row}`
  if (key === lastCell) return
  const [c0, r0] = lastCell.split(',').map(Number) as [number, number]
  const steps = Math.max(Math.abs(cell.col - c0), Math.abs(cell.row - r0))
  for (let s = 1; s <= steps; s++) setTile(Math.round(c0 + ((cell.col - c0) * s) / steps), Math.round(r0 + ((cell.row - r0) * s) / steps))
  lastCell = key
}
function editUp() {
  painting = false
}

function resize(by: number) {
  const cols = Math.max(MIN_COLS, Math.min(MAX_COLS, draftCols.value + by))
  draft.value = draft.value.map((row, r) => (cols > row.length ? row + (r >= 10 ? '#' : '.').repeat(cols - row.length) : row.slice(0, cols)))
}

function tryDraft() {
  if (draftProblems.value.length) return
  trial.value = newGame(draft.value, props.level, -1, undefined, true)
  mode.value = 'trial'
  pad.clear()
}
function backToEditor() {
  mode.value = 'editor'
  trial.value = undefined
}
function keepDraft() {
  draftId.value = keepLevel(draftName.value.trim() || t('games.leap.editor.untitled'), draft.value, draftId.value)
  notice.value = t('games.leap.editor.kept')
}
async function copyDraft() {
  const text = levelText(draftName.value || t('games.leap.editor.untitled'), draft.value)
  try {
    await navigator.clipboard.writeText(text)
    notice.value = t('games.leap.editor.copied')
  } catch {
    notice.value = text
  }
}
</script>

<template>
  <div class="grid justify-items-center gap-1" data-leap>
    <!-- Levels of one's own: a list, pasting, building. -->
    <div v-if="mode === 'own'" class="grid w-full max-w-[640px] gap-2" data-leap-own>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="h-9 border-2 border-foreground/60 px-2 text-sm font-bold" data-leap-back @click="backToLevels">◀ {{ t('games.leap.backToGame') }}</button>
        <p class="m-0 flex-1 font-black">✎ {{ t('games.leap.own') }}</p>
        <button type="button" class="h-9 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-leap-build @click="edit()">{{ t('games.leap.editor.build') }}</button>
      </div>
      <p v-if="!own.length" class="m-0 text-sm text-muted-foreground">{{ t('games.leap.noOwn') }}</p>
      <div v-for="level in own" :key="level.id" class="flex items-center gap-2 border-2 border-foreground/30 bg-card px-2 py-1" data-leap-own-level>
        <span class="min-w-0 flex-1 truncate font-bold">{{ level.name }}</span>
        <button type="button" class="h-8 border-2 border-foreground/70 px-2 text-sm font-bold" :aria-label="t('games.leap.editor.edit')" @click="edit(level.name, level.rows, level.id)">✎</button>
        <button type="button" class="h-8 border-2 border-foreground/40 px-2 text-sm font-bold" :aria-label="t('games.leap.editor.drop')" @click="removeOwn(level.id)">🗑</button>
      </div>
      <form class="flex flex-wrap gap-2" @submit.prevent="pasteLevel">
        <input v-model="pasteText" class="h-9 min-w-0 flex-1 border-2 border-input bg-background px-2 font-mono text-xs" placeholder="LL1:…" :aria-label="t('games.leap.editor.paste')" data-leap-paste />
        <button type="submit" class="h-9 border-2 border-foreground/70 px-3 text-sm font-bold" :disabled="!pasteText.trim()">📋 {{ t('games.leap.editor.paste') }}</button>
      </form>
      <p v-if="pasteError" class="m-0 text-sm text-destructive" role="alert">{{ t('games.leap.editor.pasteFailed') }}</p>
    </div>

    <template v-else>
      <div v-if="mode === 'editor'" class="grid w-full max-w-[640px] gap-2" data-leap-editor>
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="draftName" class="h-9 min-w-0 flex-1 border-2 border-input bg-background px-2 text-sm font-bold" maxlength="40" :placeholder="t('games.leap.editor.untitled')" :aria-label="t('games.leap.editor.name')" data-leap-name />
          <button type="button" class="grid size-9 place-items-center border-2 border-foreground/70 text-lg" v-tooltip="t('games.leap.editor.back')" :aria-label="t('games.leap.editor.back')" data-leap-editor-back @click="openOwn">✕</button>
        </div>
        <div class="flex flex-wrap gap-1" role="radiogroup" :aria-label="t('games.leap.editor.tools')">
          <button
            v-for="each in TOOLS"
            :key="each.char"
            type="button"
            role="radio"
            class="grid size-9 place-items-center border-2 text-base"
            :class="tool === each.char ? 'border-foreground bg-primary' : 'border-foreground/30 bg-card'"
            :aria-checked="tool === each.char"
            v-tooltip="t(`games.leap.editor.tile.${each.char === '.' ? 'air' : each.char === '#' ? 'ground' : each.char === '=' ? 'ledge' : each.char === '?' ? 'coinBox' : each.char === '!' ? 'heartBox' : each.char === '^' ? 'spikes' : each.char}`)"
            :data-leap-tool="each.char"
            @click="tool = each.char"
          >{{ each.icon }}</button>
        </div>
      </div>
      <div v-else class="flex w-full max-w-[640px] items-center gap-2 text-xs font-bold">
        <template v-if="mode === 'levels'">
          <span class="font-mono" data-leap-level>{{ t('games.leap.levelN', { n: main.index + 1, of: LEVELS.length }) }} · {{ levelName }}</span>
          <button type="button" class="ml-auto h-7 border-2 border-foreground/50 px-2" data-leap-open-own @click="openOwn">✎ {{ t('games.leap.own') }}</button>
        </template>
        <template v-else>
          <span>{{ draftName || t('games.leap.editor.untitled') }}</span>
          <button type="button" class="ml-auto h-7 border-2 border-foreground/50 px-2" data-leap-trial-back @click="backToEditor">✎ {{ t('games.leap.editor.backToEditor') }}</button>
        </template>
      </div>

      <div class="relative w-full">
        <canvas
          ref="canvas"
          class="mx-auto block touch-none border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]"
          :aria-label="t('games.leap.name')"
          data-leap-screen
          @pointerdown.prevent="editDown"
          @pointermove="editMove"
          @pointerup="editUp"
          @pointercancel="editUp"
          @contextmenu.prevent
        />
        <div class="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2" :style="{ width: frameWidth }">
          <div v-if="mode === 'levels' && card" class="absolute inset-0 grid content-center justify-items-center gap-1 bg-black/70 text-center font-mono text-white" data-leap-card>
            <p class="m-0 text-xs font-black tracking-[0.3em] text-[#5ad83c] uppercase">{{ t('games.leap.levelN', { n: main.index + 1, of: LEVELS.length }) }}</p>
            <p class="m-0 text-2xl font-black text-[#ffd23f] [text-shadow:2px_2px_0_#000]">{{ levelName }}</p>
          </div>
          <div v-else-if="phase === 'cleared'" class="absolute inset-x-0 top-1/3 text-center font-mono text-2xl font-black text-[#ffd23f] [text-shadow:2px_2px_0_#000]" data-leap-cleared>{{ t('games.leap.cleared') }}</div>
          <div v-else-if="phase === 'over'" class="absolute inset-x-0 top-1/3 text-center font-mono text-2xl font-black text-[#ff5a6a] [text-shadow:2px_2px_0_#000]">{{ t('games.leap.over') }}</div>
        </div>
      </div>

      <template v-if="mode === 'editor'">
        <label class="flex w-full max-w-[640px] items-center gap-2 text-xs font-bold">↔
          <input v-model.number="scroll" type="range" min="0" :max="maxScroll" step="8" class="flex-1" :aria-label="t('games.leap.editor.scroll')" data-leap-scroll />
          <button type="button" class="h-7 border-2 border-foreground/50 px-2" v-tooltip="t('games.leap.editor.narrower')" @click="resize(-10)">−</button>
          <span class="font-mono tabular-nums">{{ draftCols }}</span>
          <button type="button" class="h-7 border-2 border-foreground/50 px-2" v-tooltip="t('games.leap.editor.wider')" @click="resize(10)">+</button>
        </label>
        <div class="grid w-full max-w-[640px] gap-2">
          <p class="m-0 text-sm font-bold" :class="draftProblems.length ? 'text-destructive' : ''" data-leap-verdict>{{ draftProblems.length ? draftProblems.map(problem => t(`games.leap.editor.problem.${problem}`)).join(' ') : t('games.leap.editor.ready') }}</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="h-10 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground disabled:opacity-40" :disabled="draftProblems.length > 0" data-leap-try @click="tryDraft">▶ {{ t('games.leap.editor.try') }}</button>
            <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold" data-leap-keep @click="keepDraft">💾 {{ t('games.leap.editor.keep') }}</button>
            <button type="button" class="h-10 border-2 border-foreground/70 px-3 text-sm font-bold" data-leap-copy @click="copyDraft">📋 {{ t('games.leap.editor.copy') }}</button>
            <button type="button" class="h-10 border-2 border-foreground/40 px-3 text-sm font-bold" @click="draft = blankRows()">{{ t('games.leap.editor.clear') }}</button>
          </div>
          <p v-if="notice" class="m-0 font-mono text-xs break-all text-muted-foreground" data-leap-notice>{{ notice }}</p>
          <p class="m-0 text-xs text-muted-foreground">{{ t('games.leap.editor.hint') }}</p>
        </div>
      </template>
      <template v-else>
        <div class="flex w-full max-w-[640px] items-center justify-between gap-2 text-xs text-muted-foreground">
          <span v-if="!touch" data-leap-keys>{{ t('games.leap.keys') }}</span>
          <span v-else />
          <button type="button" class="border-2 border-foreground/40 bg-card px-2 py-0.5 font-bold hover:border-foreground" :aria-pressed="soundOn" @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
        </div>
        <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
      </template>
    </template>
  </div>
</template>
