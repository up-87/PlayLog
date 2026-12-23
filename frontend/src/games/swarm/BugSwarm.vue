<script setup lang="ts">
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTouchScreen } from '../controls'
import { useI18n } from 'vue-i18n'
import { sprite, themeColor, usePixelScreen } from '../pixels'
import { Random } from '../random'
import EditorBar from '../EditorBar.vue'
import { RESULT_ACTION, useGamePaused, type GameProps, type GameResult } from '../registry'
import { beat, BUG, firewalls, formation, LANDING, levelPattern, LIVES, march, MAX_ROWS, MAX_WAVES, overlaps, patternCode, patternOf, PLAYER, RULES, SCREEN, WALL, worth, type Pattern } from './logic'

const props = defineProps<GameProps>()
const paused = useGamePaused()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
/** The swarm: a code from the editor gives its own, else the level's. */
const pattern = patternOf(props.seed) ?? levelPattern(props.level)
const waves = pattern.waves
const random = new Random(props.seed, `swarm|${props.level}`)
const canvas = ref<HTMLCanvasElement | null>(null)
const state = ref<'ready' | 'playing' | 'over'>('ready')
const score = ref(0)
const lives = ref(LIVES)
const wave = ref(0)

let bugs = formation(props.level, 0, pattern)
let walls = firewalls()
let direction: 1 | -1 = 1
let sinceBeat = 0
let step = 0
let player = SCREEN.width / 2
let target: number | undefined
/** A finger dragging: where it touched and where the byte was then. It steers like a trackpad. */
let drag: { pointer: number; finger: number; from: number } | undefined
let shot: { x: number; y: number } | undefined
let bombs: { x: number; y: number }[] = []
let bursts: { x: number; y: number; life: number }[] = []
/** After a hit the byte blinks and cannot be hit again for a moment. */
let shielded = 0
let pause = 0
let frame = 0
let last = 0
const held = { left: false, right: false }

function start() {
  if (state.value !== 'ready') return
  state.value = 'playing'
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

function tick(now: number) {
  const seconds = Math.min((now - last) / 1000, 0.04)
  last = now
  // On hold behind the title: nothing moves until the game goes on.
  if (paused.value) { frame = requestAnimationFrame(tick); return }
  if (pause > 0) {
    pause -= seconds
    screen.draw()
    frame = requestAnimationFrame(tick)
    return
  }
  // The byte: towards the finger, or with the keys.
  const speed = 95 * seconds
  if (target !== undefined) player += Math.max(-speed * 3, Math.min(speed * 3, target - player))
  else if (held.left !== held.right) player += held.right ? speed : -speed
  player = Math.max(PLAYER.width / 2 + 2, Math.min(SCREEN.width - PLAYER.width / 2 - 2, player))
  shielded = Math.max(0, shielded - seconds)

  // It fires by itself, one shot at a time.
  if (!shot) shot = { x: Math.round(player), y: PLAYER.y - 4 }
  shot.y -= 190 * seconds
  if (shot.y < 0) shot = undefined

  const alive = bugs.filter((bug) => bug.alive)
  sinceBeat += seconds
  if (sinceBeat >= beat(props.level, alive.length, bugs.length)) {
    sinceBeat = 0
    step++
    direction = march(bugs, direction)
    // Bugs walking into a firewall wear it away.
    walls = walls.filter((cell) => !alive.some((bug) => overlaps(bug.x, bug.y, BUG.width, BUG.height, cell.x, cell.y, WALL.cell, WALL.cell)))
  }
  // Bombs from the lowest bug of a column.
  if (random.next() < rules.bombs * seconds && alive.length) {
    const columns = new Map<number, (typeof alive)[number]>()
    for (const bug of alive) {
      const column = Math.round(bug.x)
      if (!columns.has(column) || columns.get(column)!.y < bug.y) columns.set(column, bug)
    }
    const from = random.pick([...columns.values()])
    bombs.push({ x: from.x + 4, y: from.y + BUG.height })
  }
  for (const bomb of bombs) bomb.y += rules.bombSpeed * seconds

  if (shot) {
    const hitBug = alive.find((bug) => overlaps(shot!.x, shot!.y, 1, 4, bug.x, bug.y, BUG.width, BUG.height))
    const hitWall = walls.find((cell) => overlaps(shot!.x, shot!.y, 1, 4, cell.x, cell.y, WALL.cell, WALL.cell))
    const hitBomb = bombs.find((bomb) => overlaps(shot!.x - 1, shot!.y, 3, 4, bomb.x - 1, bomb.y, 3, 5))
    if (hitBug) {
      hitBug.alive = false
      sfx('kill')
      score.value += worth(hitBug)
      bursts.push({ x: hitBug.x, y: hitBug.y, life: 0.25 })
      shot = undefined
    } else if (hitWall) {
      walls = walls.filter((cell) => cell !== hitWall)
      shot = undefined
    } else if (hitBomb) {
      bombs = bombs.filter((bomb) => bomb !== hitBomb)
      bursts.push({ x: hitBomb.x - 4, y: hitBomb.y - 1, life: 0.2 })
      sfx('pop')
      shot = undefined
    }
  }
  bombs = bombs.filter((bomb) => {
    const wallCell = walls.find((cell) => overlaps(bomb.x - 1, bomb.y, 3, 5, cell.x, cell.y, WALL.cell, WALL.cell))
    if (wallCell) {
      walls = walls.filter((cell) => cell !== wallCell)
      return false
    }
    if (!shielded && overlaps(bomb.x - 1, bomb.y, 3, 5, player - PLAYER.width / 2, PLAYER.y, PLAYER.width, PLAYER.height)) {
      lives.value--
      sfx('hurt')
      shielded = 1.4
      bursts.push({ x: player - 4, y: PLAYER.y, life: 0.35 })
      return false
    }
    return bomb.y < SCREEN.height
  })
  bursts = bursts.filter((burst) => (burst.life -= seconds) > 0)

  if (!lives.value || alive.some((bug) => bug.alive && bug.y + BUG.height >= LANDING)) return end('LOST')
  if (bugs.every((bug) => !bug.alive)) {
    if (wave.value + 1 >= waves) return end('WON')
    wave.value++
    bugs = formation(props.level, wave.value, pattern)
    direction = 1
    bombs = []
    pause = 0.8
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

function end(outcome: 'WON' | 'LOST') {
  state.value = 'over'
  screen.draw()
  emit('finished', { outcome, score: score.value })
}

/** Three kinds of bug, two steps of their legs each; the byte with its L mouth. */
const BUGS = [
  [['..o...o..', '...ooo...', '..ooooo..', '.oo.o.oo.', 'ooooooooo', '.o.....o.', 'o.......o'], ['..o...o..', '...ooo...', '..ooooo..', '.oo.o.oo.', 'ooooooooo', '..o...o..', '.o.....o.']],
  [['.o.....o.', '..ooooo..', '.ooooooo.', 'oo.ooo.oo', 'ooooooooo', 'o.o...o.o', '...o.o...'], ['.o.....o.', 'o.ooooo.o', 'ooooooooo', 'oo.ooo.oo', '.ooooooo.', '..o...o..', '.o.....o.']],
  [['...ooo...', '.ooooooo.', 'ooooooooo', 'o..ooo..o', 'ooooooooo', '..o...o..', '.o.o.o.o.'], ['...ooo...', '.ooooooo.', 'ooooooooo', 'o..ooo..o', 'ooooooooo', '.o.o.o.o.', 'o.......o']],
]
const BUG_COLORS = ['#ef2d3b', '#9b3cf0', '#1fbf4a']
const BYTE = ['....a....', '.ooooooo.', 'oaaaaaaao', 'oaaaaeaao', 'oaaeaaaao', 'oaaeeeaao', 'oaaaaaaao', '.ooooooo.']
const BOMB = [['o..', '.o.', '..o', '.o.', 'o..'], ['..o', '.o.', 'o..', '.o.', '..o']]
const BURST = ['o.o.o', '.o.o.', 'oo.oo', '.o.o.', 'o.o.o']

function paint(context: CanvasRenderingContext2D) {
  const ink = themeColor('--foreground')
  const accent = themeColor('--primary')
  context.fillStyle = themeColor('--card')
  context.fillRect(0, 0, SCREEN.width, SCREEN.height)
  // A faint grid, as of a screen of data.
  context.globalAlpha = 0.06
  context.fillStyle = ink
  for (let y = 8; y < SCREEN.height; y += 16) context.fillRect(0, y, SCREEN.width, 1)
  context.globalAlpha = 0.35
  context.fillRect(0, LANDING + PLAYER.height + 2, SCREEN.width, 1)
  context.globalAlpha = 1
  for (const bug of bugs) {
    if (bug.alive) sprite(context, BUGS[bug.kind]![step % 2]!, bug.x, bug.y, { o: BUG_COLORS[bug.kind]! })
  }
  context.fillStyle = accent
  for (const cell of walls) context.fillRect(cell.x, cell.y, WALL.cell, WALL.cell)
  context.fillStyle = 'rgb(0 0 0 / 0.25)'
  for (const cell of walls) context.fillRect(cell.x, cell.y + 1, WALL.cell, 1)
  for (const bomb of bombs) sprite(context, BOMB[Math.floor(bomb.y / 4) % 2]!, bomb.x - 1, bomb.y, { o: themeColor('--destructive') })
  if (shot) {
    context.fillStyle = accent
    context.fillRect(shot.x, Math.round(shot.y), 1, 4)
  }
  for (const burst of bursts) sprite(context, BURST, burst.x + 2, burst.y + 1, { o: ink })
  if (state.value !== 'over' || lives.value > 0) {
    if (!shielded || Math.floor(shielded * 10) % 2) sprite(context, BYTE, player - PLAYER.width / 2, PLAYER.y, { o: ink, a: accent, e: ink })
  }
  if (pause > 0) {
    context.fillStyle = accent
    context.font = 'bold 10px ui-monospace, monospace'
    context.textAlign = 'center'
    context.fillText(`WAVE ${wave.value + 1}/${waves}`, SCREEN.width / 2, 100)
  }
}

/** The editor: the swarm's rows of eight, a tap setting or taking a bug, and its waves; it starts from the swarm played. */
const editing = ref(false)
const draft = ref<Pattern>({ rows: [...pattern.rows, ...new Array<number>(MAX_ROWS - pattern.rows.length).fill(0)], waves: pattern.waves })
/** Empty rows at the bottom are left out of the swarm. */
const trimmed = computed<Pattern>(() => {
  const rows = [...draft.value.rows]
  while (rows.length && !rows[rows.length - 1]) rows.pop()
  return { rows, waves: draft.value.waves }
})
const draftBugs = computed(() => trimmed.value.rows.reduce((sum, row) => sum + row.toString(2).split('1').length - 1, 0))
function toggleBug(row: number, col: number) {
  draft.value = { ...draft.value, rows: draft.value.rows.map((bits, index) => index === row ? bits ^ (0x80 >> col) : bits) }
}
inject(RESULT_ACTION, undefined)?.({ label: t('games.editor.editThis'), run: () => { editing.value = true } })

// On a touch screen the strip to steer with takes room below the game, too.
const touch = useTouchScreen()
const screen = usePixelScreen(canvas, SCREEN.width, SCREEN.height, () => (touch.value ? 128 : 72), paint)
watch(touch, () => nextTick(screen.fit))

/**
 * A mouse: the byte follows it. A finger: it steers by how far it slides, from wherever it touched
 * (the game, beside it or the strip below), so it never covers the byte.
 */
function onPointer(event: PointerEvent) {
  if (state.value === 'over') return
  if (event.type === 'pointerup' || event.type === 'pointercancel') {
    if (drag?.pointer === event.pointerId) drag = undefined
    target = undefined
    return
  }
  const x = screen.toScreen(event.clientX, event.clientY).x
  if (event.pointerType === 'mouse') {
    target = x
  } else if (event.type === 'pointerdown') {
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    drag = { pointer: event.pointerId, finger: x, from: player }
    target = player
  } else if (drag?.pointer === event.pointerId) {
    target = drag.from + (x - drag.finger) * 1.3
  }
  if (event.type === 'pointerdown') start()
}

const KEYS: Record<string, 'left' | 'right'> = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' }
function onKey(event: KeyboardEvent) {
  if (editing.value) return
  if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
  const side = KEYS[event.key]
  if (side) {
    event.preventDefault()
    held[side] = event.type === 'keydown'
    target = undefined
    if (event.type === 'keydown') start()
  } else if (event.key === ' ' && event.type === 'keydown') {
    event.preventDefault()
    start()
  }
}

onMounted(() => {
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
  <div class="grid justify-items-center gap-2" data-swarm>
    <div class="flex w-full items-baseline gap-3 text-sm">
      <span class="mr-auto font-mono tracking-widest" v-tooltip="t('games.swarm.lives', { count: lives })" :aria-label="t('games.swarm.lives', { count: lives })" data-lives>
        <span v-for="life in LIVES" :key="life" :class="life <= lives ? 'text-primary' : 'text-muted-foreground/40'">■</span>
      </span>
      <span class="font-mono text-xs text-muted-foreground" data-wave>{{ t('games.swarm.wave', { wave: wave + 1, waves }) }}</span>
      <span class="font-mono text-lg font-black tabular-nums" data-score>{{ String(score).padStart(4, '0') }}</span>
    </div>
    <div v-if="editing" class="grid w-full max-w-sm gap-3" data-swarm-editor>
      <p class="m-0 text-sm text-muted-foreground">{{ t('games.swarm.editHint') }}</p>
      <div class="grid gap-1 border-2 border-foreground/80 bg-card p-2 shadow-[4px_4px_0_var(--hard-shadow)]">
        <div v-for="(bits, row) in draft.rows" :key="row" class="grid grid-cols-8 gap-1">
          <button
            v-for="col in 8"
            :key="col"
            type="button"
            class="grid aspect-square place-items-center border-2"
            :class="bits & (0x80 >> (col - 1)) ? 'border-black/60' : 'border-dashed border-foreground/20'"
            :style="bits & (0x80 >> (col - 1)) ? { background: ['#ef2d3b', '#9b3cf0', '#9b3cf0', '#1fbf4a', '#1fbf4a'][row] } : undefined"
            :aria-pressed="!!(bits & (0x80 >> (col - 1)))"
            :aria-label="t('games.swarm.place', { row: row + 1, column: col })"
            :data-bug-cell="`${row}-${col - 1}`"
            @click="toggleBug(row, col - 1)"
          >{{ bits & (0x80 >> (col - 1)) ? '👾' : '' }}</button>
        </div>
      </div>
      <div class="flex items-center gap-2 text-sm">
        <span class="text-muted-foreground">{{ t('games.swarm.wavesLabel') }}</span>
        <button v-for="count in MAX_WAVES" :key="count" type="button" class="h-8 w-8 border-2 font-bold" :class="draft.waves === count ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/50'" :aria-pressed="draft.waves === count" @click="draft = { ...draft, waves: count }">{{ count }}</button>
      </div>
      <EditorBar :code="patternCode(trimmed)" :verdict="draftBugs ? t('games.swarm.verdict', { bugs: draftBugs, waves: draft.waves }) : t('games.swarm.noBugs')" :playable="draftBugs > 0" @clear="draft = { rows: new Array(MAX_ROWS).fill(0), waves: draft.waves }" @back="editing = false; screen.fit()" />
    </div>
    <!-- The whole width and a strip below take a finger, so the thumb can steer without hiding the game. -->
    <div
      v-show="!editing"
      class="relative grid w-full touch-none place-items-center gap-1 select-none"
      data-swarm-pad
      @pointerdown.prevent="onPointer"
      @pointermove="onPointer"
      @pointerup="onPointer"
      @pointercancel="onPointer"
    >
      <canvas
        ref="canvas"
        class="block touch-none border-2 border-foreground/80 select-none shadow-[4px_4px_0_var(--hard-shadow)]"
        :aria-label="t('games.swarm.name')"
      />
      <div v-if="touch" class="pointer-events-none grid h-12 w-full place-items-center border-2 border-dashed border-foreground/25 font-mono text-xs text-muted-foreground" aria-hidden="true">◀ {{ t('games.swarm.slide') }} ▶</div>
      <p v-if="state === 'ready'" class="pointer-events-none absolute bottom-[30%] m-0 bg-card/80 px-2 font-mono text-sm font-bold" data-ready>{{ t('games.swarm.start') }}</p>
    </div>
    <button v-if="!editing && state === 'ready'" type="button" class="h-8 border-2 border-foreground/60 px-3 text-sm font-bold hover:border-primary hover:text-primary" data-edit-swarm @click="editing = true">✎ {{ t('games.editor.build') }}</button>
  </div>
</template>
