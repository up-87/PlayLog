<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { sprite, usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { build, canBuild, COLS, newGame, onPath, pointAt, rangeOf, refund, ROWS, RULES, sell, startWave, step, TOWER_KINDS, TOWERS, towerAt, upgrade, upgradeCost, type EnemyKind, type TowerKind } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const T = 12
const W = COLS * T
const H = ROWS * T
const game = newGame(props.seed, props.level)
const rules = RULES[props.level]
/** What the panel shows, copied from the game each frame (it is not reactive itself). */
const hud = ref({ bytes: game.bytes, integrity: game.integrity, wave: 0, score: 0, running: false, queue: 0 })
const chosen = ref<{ x: number; y: number }>()
const fast = ref(false)
const best = bestScore(`playlog.defense.best.${props.level}`)
const canvas = ref<HTMLCanvasElement | null>(null)
let frame = 0
let last = 0
let ended = false
/** Bumped when a defence is built, upgraded or sold, so the panel reads the game again. */
const changed = ref(0)

const chosenTower = computed(() => (changed.value, chosen.value ? towerAt(game, chosen.value.x, chosen.value.y) : undefined))
const chosenFree = computed(() => (changed.value, chosen.value ? canBuild(game, chosen.value.x, chosen.value.y) : false))

function sync() {
  hud.value = { bytes: game.bytes, integrity: game.integrity, wave: game.wave, score: game.score, running: game.waveRunning, queue: game.queue.length }
}

function tick(now: number) {
  const elapsed = Math.min(0.1, (now - last) / 1000)
  last = now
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
    changed.value++
    sync()
  }
}
function improve() {
  if (chosenTower.value && upgrade(game, chosenTower.value)) {
    changed.value++
    sync()
  }
}
function remove() {
  if (!chosenTower.value) return
  sell(game, chosenTower.value)
  chosen.value = undefined
  changed.value++
  sync()
}
function nextWave() {
  if (startWave(game)) sync()
}

function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const index = ['1', '2', '3', '4'].indexOf(event.key)
  if (index >= 0 && chosenFree.value) place(TOWER_KINDS[index]!)
  else if (event.key === 'u' || event.key === 'U') improve()
  else if (event.key === 'x' || event.key === 'X') remove()
  else if (event.key === 'f' || event.key === 'F') fast.value = !fast.value
  else if (event.key === ' ' || event.key === 'Enter') nextWave()
  else if (event.key === 'Escape') chosen.value = undefined
  else return
  event.preventDefault()
}

// ---- Drawing ----

const TOWER_COLORS: Record<TowerKind, string> = { blaster: '#ffd23f', cannon: '#ff6a3d', throttle: '#5ad1ff', sniper: '#c38bff' }
const ENEMY_SPRITES: Record<EnemyKind, { rows: string[]; colors: Record<string, string> }> = {
  ping: { rows: ['.oo.', 'oaao', 'oaao', '.oo.'], colors: { o: '#7dff9b', a: '#14120c' } },
  worm: { rows: ['.ooo.', 'oaoao', 'ooooo', '.o.o.'], colors: { o: '#ff4fa3', a: '#14120c' } },
  trojan: { rows: ['.ooooo.', 'oaaaaao', 'oaoooao', 'oaoooao', 'oaaaaao', '.ooooo.'], colors: { o: '#c9a26b', a: '#6b4a24' } },
  swarm: { rows: ['oo', 'oo'], colors: { o: '#ff9f1c' } },
  rootkit: { rows: ['..oooo..', '.oaooao.', 'oooooooo', 'oaoaaoao', 'oooooooo', '.o.oo.o.', 'o..oo..o'], colors: { o: '#ff3b3b', a: '#fff4c2' } },
}
const TOWER_SPRITES: Record<TowerKind, string[]> = {
  blaster: ['..aa..', '.aaaa.', 'aabbaa', 'aabbaa', '.aaaa.', '..aa..'],
  cannon: ['.aaaa.', 'aabbaa', 'abbbba', 'abbbba', 'aabbaa', '.aaaa.'],
  throttle: ['a....a', '.a..a.', '..bb..', '..bb..', '.a..a.', 'a....a'],
  sniper: ['...a..', '..aa..', '.abba.', '.abba.', 'aaaaaa', 'a....a'],
}

function paint(context: CanvasRenderingContext2D) {
  context.fillStyle = '#0d1f14'
  context.fillRect(0, 0, W, H)
  // A board of circuits: faint dots at the tiles' corners.
  context.fillStyle = 'rgba(120, 255, 170, 0.12)'
  for (let x = 0; x <= COLS; x++) for (let y = 0; y <= ROWS; y++) context.fillRect(x * T, y * T, 1, 1)
  // The wire.
  for (const tile of game.path) {
    context.fillStyle = '#2b3d33'
    context.fillRect(tile.x * T, tile.y * T, T, T)
  }
  context.fillStyle = '#4a6b58'
  game.path.forEach((tile, index) => {
    const next = game.path[index + 1]
    context.fillRect(tile.x * T + 5, tile.y * T + 5, 2, 2)
    if (next) context.fillRect(Math.min(tile.x, next.x) * T + 5, Math.min(tile.y, next.y) * T + 5, Math.abs(next.x - tile.x) * T + 2, Math.abs(next.y - tile.y) * T + 2)
  })
  // The server at the end of the wire, its lights the integrity left.
  const end = game.path[game.path.length - 1]!
  context.fillStyle = '#c9c9c9'
  context.fillRect(end.x * T + 1, end.y * T, T - 2, T)
  const share = game.integrity / rules.integrity
  for (let n = 0; n < 4; n++) {
    context.fillStyle = n < Math.ceil(share * 4) ? (share > 0.5 ? '#40ff7a' : share > 0.25 ? '#ffd23f' : '#ff4040') : '#333'
    context.fillRect(end.x * T + 3, end.y * T + 2 + n * 2.5, 6, 1)
  }
  // The chosen tile, and the reach of a defence there.
  const pick = chosen.value
  if (pick) {
    context.strokeStyle = '#ffd23f'
    context.strokeRect(pick.x * T + 0.5, pick.y * T + 0.5, T - 1, T - 1)
    const tower = towerAt(game, pick.x, pick.y)
    if (tower) {
      context.beginPath()
      context.arc((tower.x + 0.5) * T, (tower.y + 0.5) * T, rangeOf(tower.kind, tower.level) * T, 0, Math.PI * 2)
      context.strokeStyle = 'rgba(255, 210, 63, 0.6)'
      context.stroke()
    }
  }
  for (const tower of game.towers) {
    const left = tower.x * T + 3
    const top = tower.y * T + 3
    context.fillStyle = '#1b1b1b'
    context.fillRect(tower.x * T + 1, tower.y * T + 1, T - 2, T - 2)
    sprite(context, TOWER_SPRITES[tower.kind], left, top, { a: TOWER_COLORS[tower.kind], b: '#fffdf4' })
    // Its level as pips at the bottom.
    context.fillStyle = '#fffdf4'
    for (let n = 0; n <= tower.level; n++) context.fillRect(tower.x * T + 2 + n * 3, tower.y * T + T - 2, 2, 1)
  }
  for (const enemy of game.enemies) {
    const at = pointAt(game.path, enemy.dist)
    const art = ENEMY_SPRITES[enemy.kind]
    const width = art.rows[0]!.length
    sprite(context, art.rows, at.x * T - width / 2, at.y * T - art.rows.length / 2, enemy.slowFor > 0 ? { ...art.colors, o: '#9fe8ff' } : art.colors)
    if (enemy.hp < enemy.maxHp) {
      context.fillStyle = '#400'
      context.fillRect(Math.round(at.x * T - 4), Math.round(at.y * T - art.rows.length / 2 - 3), 8, 1)
      context.fillStyle = '#4f4'
      context.fillRect(Math.round(at.x * T - 4), Math.round(at.y * T - art.rows.length / 2 - 3), Math.max(1, Math.round((8 * enemy.hp) / enemy.maxHp)), 1)
    }
  }
  for (const flash of game.flashes) {
    if (flash.kind === 'beam') {
      context.strokeStyle = TOWER_COLORS[flash.tower!]
      context.lineWidth = flash.tower === 'sniper' ? 1.5 : 1
      context.beginPath()
      context.moveTo(flash.x * T, flash.y * T)
      context.lineTo(flash.tx! * T, flash.ty! * T)
      context.stroke()
      context.lineWidth = 1
    } else if (flash.kind === 'blast') {
      context.fillStyle = `rgba(255, 140, 60, ${flash.left * 2})`
      context.beginPath()
      context.arc(flash.x * T, flash.y * T, flash.radius! * T * (1 - flash.left * 2), 0, Math.PI * 2)
      context.fill()
    } else {
      context.fillStyle = flash.kind === 'leak' ? '#ff4040' : '#fffdf4'
      const spread = (0.4 - flash.left) * 12
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) context.fillRect(Math.round(flash.x * T + dx * spread), Math.round(flash.y * T + dy * spread), 1, 1)
    }
  }
  if (game.over) {
    context.fillStyle = 'rgba(0,0,0,0.55)'
    context.fillRect(0, 0, W, H)
  }
}

const screen = usePixelScreen(canvas, W, H, 190, paint)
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
      <span :class="hud.integrity <= rules.integrity / 4 ? 'text-destructive' : ''" data-integrity>❤ {{ hud.integrity }}</span>
      <span data-bytes>💾 {{ hud.bytes }}</span>
      <span class="ml-auto text-lg tabular-nums" data-score>{{ String(hud.score).padStart(5, '0') }}</span>
    </div>
    <canvas ref="canvas" class="block touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.defense.name')" @pointerdown="tap" />
    <div class="grid min-h-24 w-full gap-2" data-panel>
      <div v-if="chosenFree" class="grid grid-cols-4 gap-1.5" data-build>
        <button v-for="(kind, index) in TOWER_KINDS" :key="kind" type="button" :disabled="hud.bytes < TOWERS[kind][0]!.cost" class="grid justify-items-center gap-0.5 border-2 border-foreground/80 bg-card px-1 py-1.5 text-xs font-black shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" :data-build-kind="kind" @click="place(kind)">
          <span class="size-3" :style="{ background: TOWER_COLORS[kind] }" />
          <span>{{ t(`games.defense.towers.${kind}.name`) }}</span>
          <span class="font-mono">💾{{ TOWERS[kind][0]!.cost }} <span class="hidden text-muted-foreground sm:inline">[{{ index + 1 }}]</span></span>
        </button>
      </div>
      <div v-else-if="chosenTower" class="flex flex-wrap items-center gap-2" data-tower>
        <span class="text-sm font-black">{{ t(`games.defense.towers.${chosenTower.kind}.name`) }} · {{ t('games.defense.level', { level: chosenTower.level + 1 }) }}</span>
        <span class="text-xs text-muted-foreground">{{ t(`games.defense.towers.${chosenTower.kind}.hint`) }}</span>
        <span class="ml-auto flex gap-1.5">
          <button v-if="nextCost !== undefined" type="button" :disabled="hud.bytes < nextCost" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" data-upgrade @click="improve">⬆ 💾{{ nextCost }}</button>
          <button type="button" class="border-2 border-foreground/80 bg-card px-3 py-1 text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)]" data-sell @click="remove">✕ +{{ refund(chosenTower) }}</button>
        </span>
      </div>
      <p v-else class="m-0 text-center text-xs text-muted-foreground">{{ t('games.defense.hint') }}</p>
      <div class="flex justify-center gap-2">
        <button type="button" :disabled="hud.queue > 0 || hud.wave >= rules.waves || !!game.over" class="border-2 border-foreground/80 bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" data-next-wave @click="nextWave">
          ▶ {{ hud.running ? t('games.defense.early') : t('games.defense.next') }}
        </button>
        <button type="button" class="border-2 border-foreground/80 px-3 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" :class="fast ? 'bg-primary text-primary-foreground' : 'bg-card'" :aria-pressed="fast" data-fast @click="fast = !fast">⏩ ×2</button>
      </div>
    </div>
  </div>
</template>
