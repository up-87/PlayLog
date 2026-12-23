<script setup lang="ts">
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { computerMove, empty, play, sizeFor, winningPath, type Board } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `hex|${props.level}`)

/** Yellow (1) joins top and bottom and places first; against the computer, which colour you play is drawn. */
const mode = ref<Mode>()
const you = random.next() < 0.5 ? 1 : 2
const size = sizeFor(props.level)
const board = ref<Board>(empty(size))
const turn = ref(1)
const last = ref<number>()
const path = ref<number[]>()
const won = ref(0)
const thinking = ref(false)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const name = (player: number) => t(player === 1 ? 'games.hex.yellow' : 'games.hex.blue')
const banner = computed(() => {
  if (won.value) {
    if (mode.value === 'computer') return won.value === you ? t('games.duel.youWon') : t('games.duel.computerWon')
    return t('games.duel.wins', { player: name(won.value) })
  }
  if (mode.value === 'computer') return turn.value === you ? `${t('games.duel.yourMove')} · ${t(`games.hex.goal${you}`)}` : t('games.duel.thinking')
  return `${t('games.duel.playerMove', { player: name(turn.value) })} · ${t(`games.hex.goal${turn.value}`)}`
})

function place(cell: number) {
  if (won.value || board.value.cells[cell]) return
  const player = turn.value
  board.value = play(board.value, player, cell)
  last.value = cell
  sfx('place')
  const joined = winningPath(board.value, player)
  if (joined) {
    path.value = joined
    won.value = player
    const text = banner.value
    sfx(mode.value === 'computer' && player !== you ? 'lose' : 'win')
    timer = window.setTimeout(() => emit('finished', mode.value === 'local' ? { outcome: 'DONE', text } : { outcome: player === you ? 'WON' : 'LOST' }), 1600)
    return
  }
  turn.value = player === 1 ? 2 : 1
  computerTurn()
}

function computerTurn() {
  if (mode.value !== 'computer' || turn.value === you || won.value) return
  thinking.value = true
  // A frame first, so "thinking" shows before the search holds the page.
  timer = window.setTimeout(() => {
    const cell = computerMove(board.value, turn.value, props.level, random)
    timer = window.setTimeout(() => {
      thinking.value = false
      place(cell)
    }, 350)
  }, 250)
}

function choose(chosen: Mode) {
  mode.value = chosen
  computerTurn()
}

const canPlay = computed(() => !thinking.value && !won.value && (mode.value === 'local' || turn.value === you))
const bannerPlayer = computed(() => (won.value ? undefined : ((turn.value - 1) as Player)))

/** Pointy-topped hexagons, each row half a cell further right. */
const R = 10
const W = Math.sqrt(3) * R
const PAD = 18
const centre = (cell: number) => {
  const r = Math.floor(cell / size)
  const c = cell % size
  return { x: PAD + W / 2 + W * (c + r / 2), y: PAD + R + 1.5 * R * r }
}
const width = PAD * 2 + W * (size + (size - 1) / 2)
const height = PAD * 2 + 2 * R + 1.5 * R * (size - 1)
const hexagon = (x: number, y: number, radius = R) =>
  Array.from({ length: 6 }, (_, k) => {
    const angle = (Math.PI / 3) * k + Math.PI / 6
    return `${(x + radius * Math.cos(angle)).toFixed(2)},${(y + radius * Math.sin(angle)).toFixed(2)}`
  }).join(' ')
/** The four edges as triangles from the middle, under the cells: top and bottom yellow, left and right blue. */
const edges = (() => {
  const middle = centre((size * size - 1) / 2)
  const out = (cell: number) => {
    const at = centre(cell)
    const dx = at.x - middle.x
    const dy = at.y - middle.y
    const scale = 1 + (R * 2.6) / Math.hypot(dx, dy)
    return `${middle.x + dx * scale},${middle.y + dy * scale}`
  }
  const [tl, tr, bl, br] = [out(0), out(size - 1), out(size * (size - 1)), out(size * size - 1)]
  const m = `${middle.x},${middle.y}`
  return [
    { points: `${tl} ${tr} ${m}`, player: 1 },
    { points: `${bl} ${br} ${m}`, player: 1 },
    { points: `${tl} ${bl} ${m}`, player: 2 },
    { points: `${tr} ${br} ${m}`, player: 2 },
  ]
})()
const onPath = computed(() => new Set(path.value ?? []))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="hex" :online="false" @choose="choose" />
  <div
    v-else
    class="mx-auto grid w-full gap-3 p-2 transition-colors duration-300"
    :style="{ maxWidth: `min(60rem, calc((100cqh - 8rem) * ${(width / height).toFixed(3)}))`, background: won ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turn - 1]} 14%, transparent)` }"
    data-hex
  >
    <TurnBanner :player="bannerPlayer" :text="banner" />
    <svg :viewBox="`0 0 ${width} ${height}`" class="hex-board w-full select-none" role="grid" :aria-label="t('games.hex.board')">
      <polygon v-for="(edge, index) in edges" :key="index" :points="edge.points" :fill="PLAYER_COLORS[edge.player - 1]" stroke="#14120c" stroke-width="1.5" stroke-linejoin="round" />
      <g
        v-for="(value, cell) in board.cells"
        :key="cell"
        :data-cell="cell"
        :data-stone="value || undefined"
        :class="{ playable: canPlay && !value }"
        role="button"
        :aria-label="value ? t('games.hex.stone', { player: name(value) }) : t('games.hex.cell', { cell: cell + 1 })"
        @click="canPlay && !value && place(cell)"
      >
        <polygon class="cell" :points="hexagon(centre(cell).x, centre(cell).y)" stroke="#14120c" stroke-width="1.2" />
        <template v-if="value">
          <circle :cx="centre(cell).x + 0.8" :cy="centre(cell).y + 1.2" :r="R * 0.68" fill="rgba(0,0,0,0.45)" />
          <circle :cx="centre(cell).x" :cy="centre(cell).y" :r="R * 0.68" :fill="PLAYER_COLORS[value - 1]" stroke="#14120c" stroke-width="1.5" :class="{ dropped: cell === last }" />
          <circle :cx="centre(cell).x - 2" :cy="centre(cell).y - 2" :r="R * 0.18" fill="rgba(255,255,255,0.55)" />
          <circle v-if="onPath.has(cell)" :cx="centre(cell).x" :cy="centre(cell).y" :r="R * 0.3" fill="#14120c" class="path-dot" />
          <rect v-else-if="cell === last" :x="centre(cell).x - 1.6" :y="centre(cell).y - 1.6" width="3.2" height="3.2" fill="#14120c" />
        </template>
      </g>
    </svg>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="hex" @change="mode = undefined" />
</template>

<style scoped>
.hex-board { filter: drop-shadow(4px 4px 0 var(--hard-shadow)); }
.cell { fill: #d9c9a3; transition: fill 120ms; }
.playable { cursor: pointer; }
.playable:hover .cell { fill: #f1e4c2; }
.dropped { animation: hex-drop 220ms cubic-bezier(0.2, 0.8, 0.3, 1.3); transform-box: fill-box; transform-origin: center; }
.path-dot { animation: hex-pulse 700ms ease-in-out infinite alternate; }
@keyframes hex-drop { from { scale: 1.6; opacity: 0; } }
@keyframes hex-pulse { to { opacity: 0.3; } }
@media (prefers-reduced-motion: reduce) { .dropped, .path-dot { animation: none; } }
</style>
