<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { createRenderer, H, T, TOWER_COLORS, W } from './draw'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { build, canBuild, COLS, FIRST_WAIT, WAVE_WAIT, newGame, onPath, refund, ROWS, RULES, sell, startWave, step, TOWER_KINDS, TOWERS, towerAt, upgrade, upgradeCost, type TowerKind } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const game = newGame(props.seed, props.level)
const rules = RULES[props.level]
/** What the panel shows, copied from the game each frame (it is not reactive itself). */
const hud = ref({ bytes: game.bytes, integrity: game.integrity, wave: 0, score: 0, running: false, queue: 0, countdown: game.countdown, enemies: 0 })
const chosen = ref<{ x: number; y: number }>()
const fast = ref(false)
const best = bestScore(`playlog.defense.best.${props.level}`)
const canvas = ref<HTMLCanvasElement | null>(null)
let frame = 0
let shownDt = 0
let last = 0
let ended = false
/** Bumped when a defence is built, upgraded or sold, so the panel reads the game again. */
const changed = ref(0)

const chosenTower = computed(() => (changed.value, chosen.value ? towerAt(game, chosen.value.x, chosen.value.y) : undefined))
const chosenFree = computed(() => (changed.value, chosen.value ? canBuild(game, chosen.value.x, chosen.value.y) : false))

function sync() {
  hud.value = { bytes: game.bytes, integrity: game.integrity, wave: game.wave, score: game.score, running: game.waveRunning, queue: game.queue.length, countdown: Math.ceil(game.countdown), enemies: game.enemies.length }
}

function tick(now: number) {
  const elapsed = Math.min(0.1, (now - last) / 1000)
  last = now
  shownDt = paused.value ? 0 : elapsed
  if (!paused.value && !game.over) {
    const steps = fast.value ? 2 : 1
    for (let n = 0; n < steps; n++) step(game, elapsed)
    sync()
    if (game.over && !ended) finish()
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

function finish() {
  ended = true
  best.offer(game.score)
  window.setTimeout(() => emit('finished', { outcome: game.over === 'WON' ? 'WON' : 'LOST', score: game.score }), 1200)
}

function tap(event: PointerEvent) {
  const at = screen.toScreen(event.clientX, event.clientY)
  const x = Math.floor(at.x / T)
  const y = Math.floor(at.y / T)
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS || onPath(game, x, y)) {
    chosen.value = undefined
    return
  }
  chosen.value = chosen.value?.x === x && chosen.value?.y === y ? undefined : { x, y }
}

function place(kind: TowerKind) {
  if (chosen.value && build(game, kind, chosen.value.x, chosen.value.y)) {
    sfx('place')
    changed.value++
    sync()
  }
}
function improve() {
  if (chosenTower.value && upgrade(game, chosenTower.value)) {
    sfx('power')
    changed.value++
    sync()
  }
}
function remove() {
  if (!chosenTower.value) return
  sell(game, chosenTower.value)
  sfx('coin')
  chosen.value = undefined
  changed.value++
  sync()
}
function nextWave() {
  if (startWave(game)) {
    sfx('alarm')
    sync()
  }
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const index = ['1', '2', '3', '4'].indexOf(event.key)
  if (index >= 0 && chosenFree.value) place(TOWER_KINDS[index]!)
  else if (event.key === 'u' || event.key === 'U') improve()
  else if (event.key === 'x' || event.key === 'X') remove()
  else if (event.key === 'f' || event.key === 'F') fast.value = !fast.value
  else if (event.key === ' ' || event.key === 'Enter') nextWave()
  else if (event.key === 'Escape' && chosen.value) chosen.value = undefined
  else return
  event.preventDefault()
}

// ---- Drawing ----

const renderer = createRenderer(game)
const paint = (context: CanvasRenderingContext2D) => renderer.paint(context, shownDt, chosen.value)

const screen = usePixelScreen(canvas, W, H, 200, paint)
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
})

const nextCost = computed(() => (changed.value, chosenTower.value ? upgradeCost(chosenTower.value) : undefined))
</script>

<template>
  <div class="mx-auto grid w-full max-w-3xl justify-items-center gap-2" data-defense>
    <div class="flex w-full flex-wrap items-baseline gap-x-3 font-mono text-sm font-black">
      <span data-wave>{{ t('games.defense.wave', { wave: hud.wave, total: rules.waves }) }}</span>
      <span :class="hud.integrity <= rules.integrity / 4 ? 'text-destructive' : ''" data-integrity><GameIcon name="heart" /> {{ hud.integrity }}</span>
      <span data-bytes><GameIcon name="save" /> {{ hud.bytes }}</span>
      <span class="ml-auto text-lg tabular-nums" data-score>{{ String(hud.score).padStart(5, '0') }}</span>
    </div>
    <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.defense.name')" @pointerdown="tap" />
    <div class="grid min-h-24 w-full gap-2" data-panel>
      <div v-if="chosenFree" class="grid grid-cols-4 gap-1.5" data-build>
        <button v-for="(kind, index) in TOWER_KINDS" :key="kind" type="button" :disabled="hud.bytes < TOWERS[kind][0]!.cost" class="grid justify-items-center gap-0.5 border-2 border-foreground/80 bg-card px-1 py-1.5 text-xs font-black shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" :data-build-kind="kind" @click="place(kind)">
          <span class="size-3" :style="{ background: TOWER_COLORS[kind] }" />
          <span>{{ t(`games.defense.towers.${kind}.name`) }}</span>
          <span class="font-mono"><GameIcon name="save" />{{ TOWERS[kind][0]!.cost }} <span class="hidden text-muted-foreground sm:inline">[{{ index + 1 }}]</span></span>
        </button>
      </div>
      <div v-else-if="chosenTower" class="flex flex-wrap items-center gap-2" data-tower>
        <span class="text-sm font-black">{{ t(`games.defense.towers.${chosenTower.kind}.name`) }} · {{ t('games.defense.level', { level: chosenTower.level + 1 }) }}</span>
        <span class="text-xs text-muted-foreground">{{ t(`games.defense.towers.${chosenTower.kind}.hint`) }}</span>
        <span class="ml-auto flex gap-1.5">
          <button v-if="nextCost !== undefined" type="button" :disabled="hud.bytes < nextCost" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" data-upgrade @click="improve">⬆ <GameIcon name="save" />{{ nextCost }}</button>
          <button type="button" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-sell @click="remove">✕ +{{ refund(chosenTower) }}</button>
        </span>
      </div>
      <p v-else class="m-0 text-center text-xs text-muted-foreground">{{ t('games.defense.hint') }}</p>
      <div class="flex justify-center gap-2">
        <button type="button" :disabled="hud.queue > 0 || hud.wave >= rules.waves || !!game.over" class="relative overflow-hidden border-2 border-foreground/80 bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" data-next-wave @click="nextWave">
          <!-- The time until the next wave comes by itself, running out. -->
          <span v-if="!hud.running && hud.wave < rules.waves" class="absolute inset-y-0 left-0 bg-black/20" :style="{ width: `${(hud.countdown / (hud.wave ? WAVE_WAIT : FIRST_WAIT)) * 100}%` }" />
          <span class="relative">▶ {{ hud.running || hud.wave >= rules.waves ? t('games.defense.early') : t('games.defense.comingIn', { wave: hud.wave + 1, seconds: hud.countdown }) }}</span>
        </button>
        <button type="button" class="border-2 border-foreground/80 px-3 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" :class="fast ? 'bg-primary text-primary-foreground' : 'bg-card'" :aria-pressed="fast" data-fast @click="fast = !fast">⏩ ×2</button>
      </div>
    </div>
  </div>
</template>
