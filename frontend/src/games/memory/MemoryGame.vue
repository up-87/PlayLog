<script setup lang="ts">
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Random } from '../random'
import type { GameProps, GameResult, Level } from '../registry'

/**
 * Memory: turn two cards at a time; a pair stays face up, two different ones turn back. The deck
 * of pictures and its order come from the seed.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const GRID: Record<Level, { cols: number; pairs: number }> = { easy: { cols: 4, pairs: 8 }, medium: { cols: 4, pairs: 10 }, hard: { cols: 6, pairs: 18 } }
const PICTURES = ['💾', '🖥️', '🕹️', '📡', '🔋', '🛰️', '🤖', '👾', '🎮', '💡', '🔌', '📟', '⌨️', '🖱️', '🧲', '🚀', '🔭', '🧪', '🎲', '🧩', '⚙️', '📀']
const grid = GRID[props.level]
const random = new Random(props.seed, `memory|${props.level}`)
const chosen = random.shuffle(PICTURES).slice(0, grid.pairs)
const cards = random.shuffle([...chosen, ...chosen]).map((picture, id) => ({ id, picture }))

const up = ref<number[]>([])
const found = ref<Set<string>>(new Set())
const moves = ref(0)
const missed = ref<number[]>([])
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))
const done = computed(() => found.value.size === grid.pairs)

function flip(index: number) {
  const card = cards[index]!
  if (found.value.has(card.picture) || up.value.includes(index) || done.value) return
  // A third tap turns the two that did not match back at once.
  if (up.value.length === 2) {
    window.clearTimeout(timer)
    up.value = []
    missed.value = []
  }
  up.value = [...up.value, index]
  sfx('flip')
  if (up.value.length < 2) return
  moves.value++
  const [a, b] = up.value.map((each) => cards[each]!)
  if (a!.picture === b!.picture) {
    found.value = new Set([...found.value, a!.picture])
    sfx('match')
    up.value = []
    if (done.value) {
      const perfect = moves.value === grid.pairs
      window.setTimeout(() => emit('finished', { outcome: 'WON', text: t(perfect ? 'games.memory.perfect' : 'games.memory.wonIn', { count: moves.value }) }), 900)
    }
  } else {
    missed.value = [...up.value]
    timer = window.setTimeout(() => {
      up.value = []
      missed.value = []
    }, 900)
  }
}
</script>

<template>
  <div class="mx-auto grid w-full gap-2" :style="{ maxWidth: `min(${grid.cols * 6}rem, calc((100cqh - 4rem) * ${grid.cols / Math.ceil((grid.pairs * 2) / grid.cols)} * 0.72))` }" data-memory>
    <div class="flex items-center gap-2 font-mono text-sm">
      <span class="border-2 border-foreground/70 bg-card px-2 py-0.5 font-black" data-pairs>{{ t('games.memory.pairs', { found: found.size, total: grid.pairs }) }}</span>
      <span class="ml-auto border-2 border-foreground/70 bg-card px-2 py-0.5 font-black tabular-nums" data-moves>{{ t('games.memory.moves', { count: moves }) }}</span>
    </div>
    <div class="grid w-full gap-2" :style="{ gridTemplateColumns: `repeat(${grid.cols}, 1fr)`, containerType: 'inline-size' }" role="grid" :aria-label="t('games.memory.board')">
      <button
        v-for="(card, index) in cards"
        :key="card.id"
        type="button"
        class="memory-card relative aspect-[3/4] min-w-0"
        :class="{ up: up.includes(index) || found.has(card.picture), found: found.has(card.picture), missed: missed.includes(index) }"
        :aria-label="up.includes(index) || found.has(card.picture) ? card.picture : t('games.memory.hidden')"
        :data-card="index"
        :data-found="found.has(card.picture) || undefined"
        @click="flip(index)"
      >
        <span class="inner">
          <span class="face front grid place-items-center" :style="{ fontSize: `min(${36 / grid.cols}cqw, 3rem)` }">{{ card.picture }}</span>
          <span class="face back" aria-hidden="true" />
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.memory-card { perspective: 600px; }
.inner { position: absolute; inset: 0; transform-style: preserve-3d; transition: transform 0.35s cubic-bezier(0.3, 0.7, 0.4, 1.2); transform: rotateY(180deg); }
.up .inner { transform: rotateY(0deg); }
.face { position: absolute; inset: 0; border: 2px solid #14120c; backface-visibility: hidden; -webkit-backface-visibility: hidden; box-shadow: 3px 3px 0 var(--hard-shadow); }
.front { background: #fffdf5; }
.back {
  transform: rotateY(180deg);
  background:
    linear-gradient(90deg, rgb(20 18 12 / 0.15) 2px, transparent 2px) 0 0 / 10px 10px,
    linear-gradient(rgb(20 18 12 / 0.15) 2px, transparent 2px) 0 0 / 10px 10px,
    #ffd23f;
}
.memory-card:hover:not(.up) .back { background-color: #ffe17a; }
.found .front { background: #e9ffe9; border-color: #1fbf4a; }
.missed .front { animation: memory-shake 300ms 350ms; }
@keyframes memory-shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
@media (prefers-reduced-motion: reduce) { .inner { transition: none; } .missed .front { animation: none; } }
</style>
