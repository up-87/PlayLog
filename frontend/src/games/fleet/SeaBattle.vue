<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PLAYER_COLORS, other, type Mode, type Player } from '../duel/duel'
import ModePicker from '../duel/ModePicker.vue'
import ModeSwitch from '../duel/ModeSwitch.vue'
import TurnBanner from '../duel/TurnBanner.vue'
import { Random } from '../random'
import type { GameProps, GameResult } from '../registry'
import { afloat, allSunk, computerShot, FLEET, fits, freshMarks, randomFleet, shipCells, shoot, SIZE, type Mark, type Ship } from './logic'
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

/**
 * Placing: the ships wait in a dock below the sea. Drag one onto the sea, or tap it and then the
 * cell it should start at; tap a placed ship to turn it, drag it to move it or off the sea to take
 * it back. The direction ships are laid in can be switched; what is left can be filled at random.
 */
const draft = ref<(Ship | null)[]>(FLEET.map(() => null))
const across = ref(true)
const placeBoard = ref<HTMLElement>()
const allPlaced = computed(() => draft.value.every(Boolean))

function fitsDraft(ship: Ship, index: number) {
  return fits(draft.value.filter((other, i): other is Ship => !!other && i !== index), ship)
}

function setDraft(index: number, ship: Ship | null) {
  draft.value = draft.value.map((other, i) => i === index ? ship : other)
}

/** Where ship [index] goes with its part [part] on [cell]: clamped into the sea where it would stick out. */
function placement(index: number, cell: number, part: number, inAcross: boolean): Ship {
  const size = FLEET[index]!
  let row = Math.floor(cell / SIZE) - (inAcross ? 0 : part)
  let col = (cell % SIZE) - (inAcross ? part : 0)
  row = Math.max(0, Math.min(row, inAcross ? SIZE - 1 : SIZE - size))
  col = Math.max(0, Math.min(col, inAcross ? SIZE - size : SIZE - 1))
  return { size, row, col, across: inAcross }
}

type Drag = { index: number; part: number; fromSea: boolean; pointer: number; x: number; y: number; moved: boolean; cell?: number }
const drag = ref<Drag>()
const preview = computed(() => {
  const current = drag.value
  if (!current?.moved || current.cell === undefined) return undefined
  const ship = placement(current.index, current.cell, current.part, draft.value[current.index]?.across ?? across.value)
  return { cells: shipCells(ship), ok: fitsDraft(ship, current.index), ship }
})

function cellAt(x: number, y: number): number | undefined {
  const box = placeBoard.value?.getBoundingClientRect()
  if (!box || x < box.left || y < box.top || x >= box.right || y >= box.bottom) return undefined
  const col = Math.min(SIZE - 1, Math.floor(((x - box.left) / box.width) * SIZE))
  const row = Math.min(SIZE - 1, Math.floor(((y - box.top) / box.height) * SIZE))
  return row * SIZE + col
}

function grabFromDock(index: number, event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const part = Math.min(FLEET[index]! - 1, Math.floor(((event.clientX - box.left) / box.width) * FLEET[index]!))
  beginDrag({ index, part, fromSea: false, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false })
}

function grabFromSea(cell: number, event: PointerEvent) {
  const index = draft.value.findIndex((ship) => ship && shipCells(ship).includes(cell))
  if (index < 0) return
  beginDrag({ index, part: shipCells(draft.value[index]!).indexOf(cell), fromSea: true, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false })
}

function beginDrag(started: Drag) {
  drag.value = started
  window.addEventListener('pointermove', dragMove)
  window.addEventListener('pointerup', dragEnd)
  window.addEventListener('pointercancel', dragEnd)
}

function dragMove(event: PointerEvent) {
  const current = drag.value
  if (!current || event.pointerId !== current.pointer) return
  if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 8) return
  event.preventDefault()
  drag.value = { ...current, moved: true, cell: cellAt(event.clientX, event.clientY) }
}

function dragEnd(event: PointerEvent) {
  const current = drag.value
  if (!current || event.pointerId !== current.pointer) return
  window.removeEventListener('pointermove', dragMove)
  window.removeEventListener('pointerup', dragEnd)
  window.removeEventListener('pointercancel', dragEnd)
  const shown = preview.value
  drag.value = undefined
  if (!current.moved) {
    // A tap: on a placed ship it turns it, in the dock it picks the ship for a tap on the sea.
    if (current.fromSea) turnShip(current.index)
    else selected.value = selected.value === current.index ? undefined : current.index
    return
  }
  if (shown?.ok) {
    setDraft(current.index, shown.ship)
    selected.value = undefined
  } else if (current.cell === undefined && current.fromSea) {
    setDraft(current.index, null)
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', dragMove)
  window.removeEventListener('pointerup', dragEnd)
  window.removeEventListener('pointercancel', dragEnd)
})

/** A tap on the water with a ship picked in the dock: the ship starts there. */
function tapPlacing(cell: number) {
  if (selected.value === undefined || draft.value.some((ship) => ship && shipCells(ship).includes(cell))) return
  const ship = placement(selected.value, cell, 0, across.value)
  if (!fitsDraft(ship, selected.value)) return
  setDraft(selected.value, ship)
  selected.value = draft.value.findIndex((other) => !other)
  if (selected.value < 0) selected.value = undefined
}

/** Turns a placed ship about its first cell, else about its middle, where it fits. */
function turnShip(index: number) {
  const ship = draft.value[index]!
  const middle = Math.floor(ship.size / 2)
  for (const part of [0, middle]) {
    const turned = placement(index, shipCells(ship)[part]!, part, !ship.across)
    if (fitsDraft(turned, index)) return setDraft(index, turned)
  }
}

/** The ships still in the dock, laid at random where they fit; if they cannot be, the whole fleet anew. */
function fillRandom() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const next = [...draft.value]
    let ok = true
    for (let index = 0; index < next.length && ok; index++) {
      if (next[index]) continue
      ok = false
      for (let tries = 0; tries < 200; tries++) {
        const size = FLEET[index]!
        const inAcross = random.next() < 0.5
        const ship = { size, across: inAcross, row: random.int(inAcross ? SIZE : SIZE - size + 1), col: random.int(inAcross ? SIZE - size + 1 : SIZE) }
        if (fits(next.filter((other): other is Ship => !!other), ship)) {
          next[index] = ship
          ok = true
          break
        }
      }
    }
    if (ok) {
      draft.value = next
      selected.value = undefined
      return
    }
  }
  draft.value = randomFleet(random)
}

function clearDraft() {
  draft.value = FLEET.map(() => null)
  selected.value = undefined
}

function placed() {
  if (!allPlaced.value) return
  const fleet = draft.value as Ship[]
  fleets.value = turn.value === 0 ? [fleet, fleets.value[1]] : [fleets.value[0], fleet]
  draft.value = FLEET.map(() => null)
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
  sfx(outcome.result === 'miss' ? 'drop' : outcome.result === 'sunk' ? 'boom' : 'hit')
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
  <ModePicker v-if="!mode" :level="level" game="fleet" @choose="choose" />
  <div
    v-else
    class="relative mx-auto grid w-full gap-2 p-2 transition-colors duration-300"
    style="max-width: min(46rem, calc(100cqh - 13rem))"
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
      <div ref="placeBoard" class="touch-none" data-place-board>
        <SeaGrid :fleet="draft" :selected="drag?.index ?? selected" :preview="preview" :active="selected !== undefined" :label="t('games.fleet.yourSea')" @cell="tapPlacing" @grab="grabFromSea" />
      </div>
      <div class="flex flex-wrap items-center gap-2 border-2 border-dashed border-foreground/30 p-2" data-dock>
        <span v-if="allPlaced" class="text-xs text-muted-foreground">{{ t('games.fleet.allPlaced') }}</span>
        <template v-for="(ship, index) in draft" :key="index">
          <button
            v-if="!ship"
            type="button"
            class="flex h-7 touch-none gap-px border-2 p-px"
            :class="selected === index ? 'border-primary' : 'border-transparent'"
            :style="{ opacity: drag?.index === index && drag.moved ? 0.3 : 1 }"
            v-tooltip="t('games.fleet.dockShip', { size: FLEET[index] })" :aria-label="t('games.fleet.dockShip', { size: FLEET[index] })"
            :aria-pressed="selected === index"
            :data-dock-ship="index"
            @pointerdown.prevent="grabFromDock(index, $event)"
          ><span v-for="part in FLEET[index]" :key="part" class="h-full w-5 border border-black/50 bg-[#8a97a8]" /></button>
        </template>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold" :aria-pressed="!across" data-direction @click="across = !across">{{ across ? '↔ ' + t('games.fleet.across') : '↕ ' + t('games.fleet.down') }}</button>
        <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold disabled:opacity-40" :disabled="allPlaced" data-random @click="fillRandom"><GameIcon name="dice" /> {{ t('games.fleet.fill') }}</button>
        <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold" @click="clearDraft">{{ t('games.fleet.clear') }}</button>
        <button type="button" class="ml-auto h-9 border-2 border-foreground/80 bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40" :disabled="!allPlaced" data-ready @click="placed">{{ t('games.fleet.ready') }} ▶</button>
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
  <ModeSwitch v-if="mode" :mode="mode" game="fleet" @change="mode = undefined" />
</template>
