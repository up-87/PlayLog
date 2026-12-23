<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { computerMove, legalMoves, over, play, start, storeOf, winner, type Position } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `mancala|${props.level}`)

/** Yellow (player 1, the near row) sows first; against the computer, which side you play is drawn. */
const mode = ref<Mode>()
const you: 1 | 2 = random.next() < 0.5 ? 1 : 2
const position = ref<Position>(start())
/** The seeds as shown: they follow the position seed by seed while a move is sown. */
const shown = ref<number[]>([...position.value.pits])
const sowing = ref(false)
const lit = ref<number>()
const again = ref(false)
const thinking = ref(false)
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const ended = computed(() => over(position.value) && !sowing.value)
const name = (player: number) => t(player === 1 ? 'games.mancala.yellow' : 'games.mancala.blue')
const banner = computed(() => {
  if (ended.value) {
    const won = winner(position.value)
    if (!won) return t('games.duel.draw')
    if (mode.value === 'computer') return won === you ? t('games.duel.youWon') : t('games.duel.computerWon')
    return t('games.duel.wins', { player: name(won) })
  }
  const prefix = again.value ? `${t('games.mancala.again')} ` : ''
  if (mode.value === 'computer') return prefix + (position.value.turn === you ? t('games.duel.yourMove') : t('games.duel.thinking'))
  return prefix + t('games.duel.playerMove', { player: name(position.value.turn) })
})

/** Sows [pit]: the seeds fly one by one, then a capture and a swept board show before the next move. */
function sow(pit: number) {
  if (sowing.value || ended.value) return
  const before = position.value
  const { position: after, sowing: steps } = play(before, pit)
  position.value = after
  sowing.value = true
  const pits = [...before.pits]
  pits[pit] = 0
  shown.value = [...pits]
  lit.value = pit
  sfx('click')
  const fast = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const stepMs = fast ? 0 : Math.max(70, 190 - steps.path.length * 8)
  let index = 0
  const next = () => {
    if (index < steps.path.length) {
      const at = steps.path[index++]!
      pits[at]!++
      shown.value = [...pits]
      lit.value = at
      sfx('tick')
      timer = window.setTimeout(next, stepMs)
      return
    }
    if (steps.captured) {
      sfx('match')
      lit.value = steps.captured.from
    }
    timer = window.setTimeout(settle, steps.captured || steps.swept ? (fast ? 0 : 450) : 120)
  }
  const settle = () => {
    shown.value = [...after.pits]
    lit.value = undefined
    sowing.value = false
    again.value = steps.again && !over(after)
    if (steps.again) sfx('pop')
    if (over(after)) return finish()
    computerTurn()
  }
  timer = window.setTimeout(next, stepMs)
}

function finish() {
  const won = winner(position.value)
  const text = banner.value
  sfx(mode.value === 'computer' && won && won !== you ? 'lose' : 'win')
  timer = window.setTimeout(() => emit('finished', mode.value === 'local' || !won ? { outcome: 'DONE', text } : { outcome: won === you ? 'WON' : 'LOST', score: position.value.pits[storeOf(you)] }), 1200)
}

function computerTurn() {
  if (mode.value !== 'computer' || position.value.turn === you || ended.value) return
  thinking.value = true
  timer = window.setTimeout(() => {
    thinking.value = false
    sow(computerMove(position.value, props.level, random))
  }, 650)
}

function choose(chosen: Mode) {
  mode.value = chosen
  computerTurn()
}

const canPlay = computed(() => !thinking.value && !sowing.value && !ended.value && (mode.value === 'local' || position.value.turn === you))
const playable = computed(() => (canPlay.value ? new Set(legalMoves(position.value)) : new Set<number>()))
const bannerPlayer = computed(() => (ended.value ? undefined : ((position.value.turn - 1) as Player)))
/** Your row is the near one, against the computer; two on one device, yellow's. The far row runs right to left, as seen from across. */
const flipped = computed(() => mode.value === 'computer' && you === 2)
const farRow = computed(() => (flipped.value ? [5, 4, 3, 2, 1, 0] : [12, 11, 10, 9, 8, 7]))
const nearRow = computed(() => (flipped.value ? [7, 8, 9, 10, 11, 12] : [0, 1, 2, 3, 4, 5]))
/** The far player's store on the left, the near one's on the right. */
const stores = computed(() => (flipped.value ? [6, 13] : [13, 6]))
/** Where the seeds of a pit lie: a loose heap that keeps its place as seeds come and go. */
function seedSpots(pit: number, count: number) {
  const spots: { x: number; y: number; hue: number }[] = []
  const shownCount = Math.min(count, 18)
  for (let i = 0; i < shownCount; i++) {
    const angle = i * 2.399 + pit
    const radius = 10 + Math.sqrt(i) * 11
    spots.push({ x: 50 + Math.cos(angle) * Math.min(radius, 32), y: 50 + Math.sin(angle) * Math.min(radius, 32), hue: (pit * 37 + i * 53) % 4 })
  }
  return spots
}
/** A store's seeds: a long heap down its middle, up to 36 drawn. */
function storeSpots(store: number, count: number) {
  return Array.from({ length: Math.min(count, 36) }, (_, i) => {
    const angle = i * 2.399 + store
    const radius = Math.sqrt(i + 1) * 6
    return { x: 50 + Math.cos(angle) * Math.min(radius, 30), y: 110 + Math.sin(angle) * Math.min(radius * 2.6, 90), hue: (store * 37 + i * 53) % 4 }
  })
}
const SEED_COLORS = ['#e94f37', '#3bb273', '#f6ae2d', '#7768ae']
const sideOf = (pit: number) => (pit < 7 ? 1 : 2)
</script>

<template>
  <ModePicker v-if="!mode" :level="level" game="mancala" :online="false" @choose="choose" />
  <div
    v-else
    class="mx-auto grid w-full gap-3 p-2 transition-colors duration-300"
    style="max-width: min(52rem, calc((100cqh - 9rem) * 2.6))"
    :style="{ background: ended ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[position.turn - 1]} 14%, transparent)` }"
    data-mancala
  >
    <TurnBanner :player="bannerPlayer" :text="banner" />
    <div class="mancala-board grid grid-cols-[1.2fr_repeat(6,1fr)_1.2fr] grid-rows-2 gap-1.5 border-2 border-foreground/80 p-2 select-none" role="grid" :aria-label="t('games.mancala.board')">
      <div v-for="store in stores" :key="store" class="store row-span-2 grid place-items-center" :class="store === stores[0] ? 'col-start-1 row-start-1' : 'col-start-8 row-start-1'" :data-store="sideOf(store)" :style="{ outlineColor: PLAYER_COLORS[sideOf(store) - 1] }">
        <svg viewBox="0 0 100 220" class="h-full w-full" aria-hidden="true">
          <circle v-for="(spot, i) in storeSpots(store, shown[store]!)" :key="i" :cx="spot.x" :cy="spot.y" r="7" :fill="SEED_COLORS[spot.hue]" stroke="#14120c" stroke-width="1.5" />
        </svg>
        <span class="count absolute bottom-1 font-mono text-lg font-black" :class="{ lit: lit === store }">{{ shown[store] }}</span>
        <span class="absolute top-1 text-[10px] font-black" :style="{ color: PLAYER_COLORS[sideOf(store) - 1] }"><GameIcon v-if="mode === 'computer' && sideOf(store) !== you" name="bot" /><template v-else>{{ mode === 'computer' ? t('games.cards.you') : name(sideOf(store)) }}</template></span>
      </div>
      <button
        v-for="pit in [...farRow, ...nearRow]"
        :key="pit"
        type="button"
        class="pit relative aspect-square min-w-0"
        :class="{ lit: lit === pit, playable: playable.has(pit) }"
        :style="{ '--side': PLAYER_COLORS[sideOf(pit) - 1] }"
        :disabled="!playable.has(pit)"
        :aria-label="t('games.mancala.pit', { seeds: shown[pit] })"
        :data-pit="pit"
        :data-seeds="shown[pit]"
        @click="sow(pit)"
      >
        <svg viewBox="0 0 100 100" class="absolute inset-0 h-full w-full" aria-hidden="true">
          <circle v-for="(spot, i) in seedSpots(pit, shown[pit]!)" :key="i" :cx="spot.x" :cy="spot.y" r="9" :fill="SEED_COLORS[spot.hue]" stroke="#14120c" stroke-width="2" />
        </svg>
        <span class="count absolute right-0.5 bottom-0 font-mono text-xs font-black">{{ shown[pit] }}</span>
      </button>
    </div>
  </div>
  <ModeSwitch v-if="mode" :mode="mode" game="mancala" @change="mode = undefined" />
</template>

<style scoped>
.mancala-board { background: #8a5a2b; box-shadow: 4px 4px 0 var(--hard-shadow); }
.pit, .store { background: #5e3a17; border: 2px solid #2b1a08; box-shadow: inset 3px 3px 0 rgb(0 0 0 / 0.35); position: relative; }
.store { outline: 3px solid transparent; outline-offset: -6px; }
.pit { border-bottom: 4px solid var(--side); }
.pit.playable { cursor: pointer; }
.pit.playable:hover { background: #74491f; }
.pit:disabled { cursor: default; }
.pit.lit, .store:has(.lit) { background: #9a6a35; }
.count { color: #fff6dc; text-shadow: 1px 1px 0 #000; }
</style>
