<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, other, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { afloat, allSunk, computerShot, fits, freshMarks, randomFleet, shipCells, shoot, SIZE, type Mark, type Ship } from './logic'
import SeaGrid from './SeaGrid.vue'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const random = new Random(props.seed, `fleet|${props.level}`)

/**
 * The phases: each side places its fleet, then they shoot in turn. Between the turns of two on one
 * device, the screen is covered until the next player taps it, so neither sees the other's fleet.
 */
type Phase = 'place' | 'battle' | 'over'
const mode = ref<Mode>()
const phase = ref<Phase>('place')
const turn = ref<Player>(0)
const fleets = ref<[Ship[], Ship[]]>([randomFleet(random), randomFleet(random)])
/** What each player knows of the other's sea. */
const marks = ref<[Mark[], Mark[]]>([freshMarks(), freshMarks()])
const selected = ref<number>()
/** Covering the screen until [player] taps: then [then] happens. */
const handover = ref<{ player: Player; then: () => void }>()
/** The shot just made in this turn, and what it did: shown before the device is handed on. */
const shot = ref<{ cell: number; result: 'miss' | 'hit' | 'sunk'; size?: number }>()
const computerShotAt = ref<{ cell: number; result: 'miss' | 'hit' | 'sunk'; size?: number }>()
const lastAt = ref<[number | undefined, number | undefined]>([undefined, undefined])
let timer: number | undefined
onBeforeUnmount(() => window.clearTimeout(timer))

const name = (player: Player) => mode.value === 'computer' ? (player === 0 ? t('games.fleet.you') : t('games.fleet.computer')) : t(player === 0 ? 'games.duel.player1' : 'games.duel.player2')

function choose(chosen: Mode) {
  mode.value = chosen
}

// Placing: tap a ship to pick it, again to turn it; tap water to move the picked ship there.
function tapPlacing(cell: number) {
  const fleet = fleets.value[turn.value]
  const index = fleet.findIndex((ship) => shipCells(ship).includes(cell))
  if (index >= 0) {
    if (index === selected.value) turnShip()
    else selected.value = index
    return
  }
  if (selected.value === undefined) return
  const ship = fleet[selected.value]!
  const moved = { ...ship, row: Math.floor(cell / SIZE), col: cell % SIZE }
  // Where it would stick out, it is moved back in.
  if (moved.across) moved.col = Math.min(moved.col, SIZE - ship.size)
  else moved.row = Math.min(moved.row, SIZE - ship.size)
  if (fits(fleet, moved, selected.value)) setShip(selected.value, moved)
}

function turnShip() {
  if (selected.value === undefined) return
  const ship = fleets.value[turn.value][selected.value]!
  const turned = { ...ship, across: !ship.across }
  if (turned.across) turned.col = Math.min(turned.col, SIZE - ship.size)
  else turned.row = Math.min(turned.row, SIZE - ship.size)
  if (fits(fleets.value[turn.value], turned, selected.value)) setShip(selected.value, turned)
}

function setShip(index: number, ship: Ship) {
  const fleet = fleets.value[turn.value].map((s, i) => i === index ? ship : s)
  fleets.value = turn.value === 0 ? [fleet, fleets.value[1]] : [fleets.value[0], fleet]
}

function shuffle() {
  const fleet = randomFleet(random)
  fleets.value = turn.value === 0 ? [fleet, fleets.value[1]] : [fleets.value[0], fleet]
  selected.value = undefined
}

function placed() {
  selected.value = undefined
  if (mode.value === 'computer') {
    phase.value = 'battle'
    return
  }
  if (turn.value === 0) {
    handover.value = { player: 1, then: () => { turn.value = 1 } }
  } else {
    handover.value = { player: 0, then: () => { turn.value = 0; phase.value = 'battle' } }
  }
}

function takeOver() {
  const next = handover.value
  handover.value = undefined
  next?.then()
}

// Shooting.
const target = computed(() => other(turn.value))
const canShoot = computed(() => phase.value === 'battle' && !shot.value && !handover.value && (mode.value === 'local' || turn.value === 0))

function fire(cell: number) {
  if (!canShoot.value || marks.value[turn.value][cell] !== 'unknown') return
  const outcome = record(turn.value, cell)
  shot.value = { cell, result: outcome.result, size: outcome.ship?.size }
  if (allSunk(fleets.value[target.value], marks.value[turn.value])) return finish(turn.value)
  if (mode.value === 'computer') timer = window.setTimeout(computerTurn, 700)
}

function record(shooter: Player, cell: number) {
  const outcome = shoot(fleets.value[other(shooter)], marks.value[shooter], cell)
  marks.value = shooter === 0 ? [outcome.marks, marks.value[1]] : [marks.value[0], outcome.marks]
  lastAt.value = shooter === 0 ? [cell, lastAt.value[1]] : [lastAt.value[0], cell]
  return outcome
}

function computerTurn() {
  turn.value = 1
  shot.value = undefined
  timer = window.setTimeout(() => {
    const cell = computerShot(marks.value[1], afloat(fleets.value[0], marks.value[1]), props.level, random)
    const outcome = record(1, cell)
    computerShotAt.value = { cell, result: outcome.result, size: outcome.ship?.size }
    if (allSunk(fleets.value[0], marks.value[1])) return finish(1)
    turn.value = 0
  }, 650)
}

/** Two on one device: after the shot is seen, the device goes to the other player, the screen covered till then. */
function passOn() {
  const next = other(turn.value)
  handover.value = { player: next, then: () => { turn.value = next; shot.value = undefined } }
}

function finish(winner: Player) {
  phase.value = 'over'
  const text = mode.value === 'local' ? t('games.duel.wins', { player: name(winner) }) : undefined
  window.setTimeout(() => emit('finished', { outcome: mode.value === 'local' ? 'DONE' : winner === 0 ? 'WON' : 'LOST', text }), 900)
}

const shotText = (what?: { result: 'miss' | 'hit' | 'sunk'; size?: number }) => !what ? '' : what.result === 'miss' ? t('games.fleet.miss') : what.result === 'hit' ? t('games.fleet.hit') : t('games.fleet.sunk', { size: what.size })

const banner = computed(() => {
  if (phase.value === 'over') return mode.value === 'local' ? t('games.duel.wins', { player: name(allSunk(fleets.value[1], marks.value[0]) ? 0 : 1) }) : allSunk(fleets.value[1], marks.value[0]) ? t('games.duel.youWon') : t('games.duel.computerWon')
  if (phase.value === 'place') return mode.value === 'local' ? t('games.fleet.placeFor', { player: name(turn.value) }) : t('games.fleet.place')
  if (shot.value && mode.value === 'local') return shotText(shot.value)
  if (mode.value === 'computer') return turn.value === 0 ? t('games.fleet.aim') : t('games.duel.thinking')
  return t('games.fleet.aimFor', { player: name(turn.value) })
})

/** The ships of the side being shot at, the shooter's view: which are sunk. */
const shooter = computed<Player>(() => mode.value === 'computer' ? 0 : turn.value)
const remaining = computed(() => fleets.value[other(shooter.value)].map((ship) => ({ size: ship.size, sunk: shipCells(ship).every((cell) => marks.value[shooter.value][cell] === 'sunk') })))
</script>

<template>
  <ModePicker v-if="!mode" :level="level" @choose="choose" />
  <div
    v-else
    class="relative mx-auto grid w-full gap-2 p-2 transition-colors duration-300"
    style="max-width: min(28rem, calc(100cqh - 13rem))"
    :style="{ background: phase === 'over' || handover ? undefined : `color-mix(in srgb, ${PLAYER_COLORS[turn]} 14%, transparent)` }"
    data-fleet
  >
    <TurnBanner v-if="!handover" :player="phase === 'over' ? undefined : turn" :text="banner" />

    <!-- Between turns of two on one device: nothing of either fleet is there until the next player taps. -->
    <button
      v-if="handover"
      type="button"
      class="grid min-h-[60cqh] place-content-center gap-3 border-4 border-foreground/80 p-6 text-center text-[#14120c]"
      :style="{ background: PLAYER_COLORS[handover.player] }"
      data-handover
      @click="takeOver"
    >
      <span class="text-2xl font-black">{{ t('games.fleet.handoverTitle', { player: name(handover.player) }) }}</span>
      <span class="text-base font-bold">{{ t('games.fleet.handoverHint', { player: name(handover.player) }) }}</span>
      <span class="mx-auto mt-2 border-2 border-black/70 bg-white/70 px-4 py-2 font-black">{{ t('games.fleet.handoverTap') }}</span>
    </button>

    <template v-else-if="phase === 'place'">
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.fleet.placeHint') }}</p>
      <SeaGrid :fleet="fleets[turn]" :selected="selected" active :label="t('games.fleet.yourSea')" @cell="tapPlacing" />
      <div class="flex flex-wrap gap-2">
        <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold" data-shuffle @click="shuffle">⟲ {{ t('games.fleet.shuffle') }}</button>
        <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold disabled:opacity-40" :disabled="selected === undefined" data-turn-ship @click="turnShip">↻ {{ t('games.fleet.turn') }}</button>
        <button type="button" class="ml-auto h-9 border-2 border-foreground/80 bg-primary px-4 text-sm font-bold text-primary-foreground" data-ready @click="placed">{{ t('games.fleet.ready') }} ▶</button>
      </div>
    </template>

    <template v-else>
      <div class="flex items-center gap-2 text-xs">
        <span class="text-muted-foreground">{{ t('games.fleet.theirShips') }}</span>
        <span v-for="(ship, index) in remaining" :key="index" class="flex gap-px" :class="ship.sunk ? 'opacity-30' : ''" :data-afloat="ship.sunk ? undefined : ship.size">
          <span v-for="part in ship.size" :key="part" class="size-2 bg-foreground" />
        </span>
      </div>
      <SeaGrid
        :marks="marks[mode === 'computer' ? 0 : turn]"
        :fleet="phase === 'over' ? fleets[mode === 'computer' ? 1 : other(turn)] : undefined"
        :active="canShoot"
        :last="lastAt[mode === 'computer' ? 0 : turn]"
        :label="t('games.fleet.theirSea')"
        data-target
        @cell="fire"
      />
      <div class="flex items-start gap-3">
        <div class="w-[42%] shrink-0">
          <SeaGrid :fleet="fleets[mode === 'computer' ? 0 : turn]" :marks="marks[mode === 'computer' ? 1 : other(turn)]" :last="lastAt[mode === 'computer' ? 1 : other(turn)]" :label="t('games.fleet.yourSea')" data-own />
        </div>
        <div class="grid gap-2 text-sm">
          <span class="text-xs text-muted-foreground">{{ t('games.fleet.yourFleet') }}</span>
          <span v-if="mode === 'computer' && computerShotAt" class="font-bold" data-computer-shot>{{ t('games.fleet.computerShot', { result: shotText(computerShotAt) }) }}</span>
          <button v-if="mode === 'local' && shot && phase === 'battle'" type="button" class="h-10 border-2 border-foreground/80 px-3 text-sm font-black text-[#14120c]" :style="{ background: PLAYER_COLORS[other(turn)] }" data-pass @click="passOn">{{ t('games.fleet.pass', { player: name(other(turn)) }) }} ▶</button>
        </div>
      </div>
    </template>

  </div>
</template>
