<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePixelScreen } from '../pixels'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { sfx } from '../retro/sound'
import { baseAt, COLOR, decorate, paint, type View } from './draw'
import { ARMIES, baseById, capOf, defenseOf, growthOf, H, newGame, PLAYER, send, step, strength, upgrade, upgradeCost, W, type Event, type Game, type Owner } from './logic'

/*
 * Takeover: the islands on a pixel screen, the three armies' strength above it, and below it what
 * the chosen hex is (with building it up) or how to play. Drag from a blue hex (or across several)
 * to any hex to send half their soldiers there; or tap a blue hex, then the target.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()

const game = shallowRef<Game>(newGame(props.seed, props.level))
const version = ref(0)
const canvas = ref<HTMLCanvasElement | null>(null)
const view: View = { time: 0, chosen: [], flashes: [], decor: decorate(game.value, props.seed) }
const chosen = ref<number[]>([])
const sendAll = ref(false)

const ARMY_KEY: Record<Owner, string> = { 0: 'grey', 1: 'blue', 2: 'red', 3: 'yellow' }

const hud = computed(() => {
  void version.value
  const g = game.value
  const armies = ARMIES.map(owner => ({ owner, soldiers: Math.floor(strength(g, owner)), bases: g.bases.filter(b => b.owner === owner).length, out: g.out.includes(owner) }))
  const total = Math.max(1, armies.reduce((s, a) => s + a.soldiers, 0))
  return { armies, total, time: g.time, over: g.over }
})
const chosenBase = computed(() => {
  void version.value
  return chosen.value.length === 1 ? baseById(game.value, chosen.value[0]!) : undefined
})
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function changed() {
  version.value++
  triggerRef(game)
}
function choose(ids: number[]) {
  chosen.value = ids
  view.chosen = ids
}

// ---- what happens, shown ----

let shotSound = 0
function show(event: Event) {
  const g = game.value
  switch (event.kind) {
    case 'taken': {
      const base = baseById(g, event.base)!
      view.flashes.push({ x: base.x, y: base.y, life: 0.8, color: COLOR[event.owner], kind: 'ring' })
      if (event.owner === PLAYER) sfx('boom')
      else if (event.was === PLAYER) {
        sfx('hurt')
        choose(chosen.value.filter(id => id !== base.id))
      }
      break
    }
    case 'held': {
      const base = baseById(g, event.base)!
      view.flashes.push({ x: base.x, y: base.y - 4, life: 0.4, color: '#ffffff', kind: 'puff' })
      break
    }
    case 'settled': {
      const base = baseById(g, event.base)!
      view.flashes.push({ x: base.x, y: base.y, life: 0.5, color: COLOR[event.owner], kind: 'ring' })
      break
    }
    case 'clash':
      view.flashes.push({ x: event.x, y: event.y, life: 0.5, color: '#ffe9b0', kind: 'puff' })
      break
    case 'shot': {
      const base = baseById(g, event.base)!
      view.flashes.push({ x: event.x, y: event.y, fromX: base.x + 6, fromY: base.y - 1, life: 0.15, color: '#fff3a0', kind: 'shot' })
      if (view.time - shotSound > 0.25) {
        shotSound = view.time
        sfx('shot')
      }
      break
    }
    case 'sent':
      if (event.owner === PLAYER) sfx('jump')
      break
    case 'upgraded': {
      const base = baseById(g, event.base)!
      view.flashes.push({ x: base.x, y: base.y, life: 0.6, color: '#ffe14a', kind: 'ring' })
      if (base.owner === PLAYER) sfx('open')
      break
    }
    case 'out':
      if (event.owner !== PLAYER) sfx('item')
      break
    case 'won':
      sfx('save')
      setTimeout(() => emit('finished', { outcome: 'WON', text: t('games.takeover.won', { time: clock(g.time), taken: g.taken }) }), 1400)
      break
    case 'lost':
      sfx('fall')
      setTimeout(() => emit('finished', { outcome: 'LOST', text: t('games.takeover.lost', { time: clock(g.time) }) }), 1400)
      break
  }
}

let frame = 0
let last = 0
function tick(now: number) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
  last = now
  if (!paused.value) {
    view.time += dt
    const g = game.value
    step(g, dt)
    const events = g.events.splice(0)
    for (const event of events) show(event)
    for (const flash of view.flashes) flash.life -= dt
    view.flashes = view.flashes.filter(f => f.life > 0)
    if (events.length || Math.floor(view.time * 4) !== Math.floor((view.time - dt) * 4)) changed()
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

// ---- the player's hands ----

let press: { pointer: number; x: number; y: number; moved: boolean; before: number[]; from?: number } | undefined

function order(from: number[], to: number) {
  if (send(game.value, PLAYER, from, to, sendAll.value) > 0) {
    for (const event of game.value.events.splice(0)) show(event)
    changed()
  }
  choose([])
}

function onDown(event: PointerEvent) {
  if (paused.value || game.value.over) return
  const at = screen.toScreen(event.clientX, event.clientY)
  try {
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  } catch {
    // A pointer the browser does not know (as in tests) is simply not captured.
  }
  const base = baseAt(game.value, at.x, at.y)
  const before = [...chosen.value]
  press = { pointer: event.pointerId, x: at.x, y: at.y, moved: false, before, from: base?.owner === PLAYER ? base.id : undefined }
  if (base?.owner === PLAYER) {
    // Dragging starts from this base (with the ones chosen before, if it is one of them).
    choose(before.includes(base.id) ? before : [base.id])
    view.pointer = at
    view.aim = base.id
  }
}

function onMove(event: PointerEvent) {
  if (!press || press.pointer !== event.pointerId) return
  const at = screen.toScreen(event.clientX, event.clientY)
  if (Math.hypot(at.x - press.x, at.y - press.y) > 4) press.moved = true
  if (press.from === undefined) return
  view.pointer = at
  const base = baseAt(game.value, at.x, at.y)
  view.aim = base?.id
  // Dragging through more blue bases takes them along.
  if (base?.owner === PLAYER && press.moved && !chosen.value.includes(base.id) && press.from !== undefined) choose([...chosen.value, base.id])
}

function onUp(event: PointerEvent) {
  if (!press || press.pointer !== event.pointerId) return
  const was = press
  press = undefined
  const at = screen.toScreen(event.clientX, event.clientY)
  const target = baseAt(game.value, at.x, at.y)
  // A quick flick may bring no move at all between down and up.
  if (Math.hypot(at.x - was.x, at.y - was.y) > 4) was.moved = true
  view.pointer = undefined
  view.aim = undefined
  if (event.type === 'pointercancel' || game.value.over) return
  if (was.moved && was.from !== undefined) {
    // Let go on a base: all chosen but that one go there. Let go on nothing: they stay chosen.
    if (target) {
      const from = chosen.value.filter(id => id !== target.id)
      if (from.length) order(from, target.id)
      else choose([])
    }
    return
  }
  // A tap.
  if (!target) {
    choose([])
    return
  }
  const before = was.before
  if (target.owner === PLAYER) {
    if (before.length && !before.includes(target.id)) order(before, target.id)
    else if (before.length === 1 && before[0] === target.id) choose([])
    else choose(before.includes(target.id) ? before : [target.id])
    sfx('talk')
  } else if (before.length) order(before, target.id)
  else choose([])
}

function buildUp() {
  const base = chosenBase.value
  if (base && upgrade(game.value, base)) {
    for (const event of game.value.events.splice(0)) show(event)
    changed()
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && chosen.value.length) {
    event.preventDefault()
    choose([])
  }
  if (event.key === 'a' || event.key === 'A') sendAll.value = !sendAll.value
  if ((event.key === 'u' || event.key === 'U') && chosenBase.value) buildUp()
}

// On a wide, low screen the card stands beside the map, so the map may take nearly all the height.
const wideQuery = window.matchMedia('(min-width: 760px) and (min-aspect-ratio: 5/4)')
const wide = ref(wideQuery.matches)
const onWide = () => {
  wide.value = wideQuery.matches
  requestAnimationFrame(() => screen.fit())
}
const screen = usePixelScreen(canvas, W, H, () => (wide.value ? 80 : 210), context => paint(context, game.value, view))

onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
  wideQuery.addEventListener('change', onWide)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  wideQuery.removeEventListener('change', onWide)
})
</script>

<template>
  <div class="mx-auto grid w-full gap-2" :class="wide ? 'max-w-[880px] grid-cols-[minmax(0,1fr)_16rem] items-start gap-x-3' : 'max-w-[460px] justify-items-center'" data-takeover>
    <div class="grid w-full justify-items-center gap-2">
    <div class="grid w-full max-w-[460px] gap-1 font-mono text-xs font-black" data-takeover-hud>
      <!-- The armies' strength, side by side in one bar. -->
      <div class="flex h-3 w-full overflow-hidden border-2 border-foreground/70 bg-card" :aria-label="t('games.takeover.strength')" v-tooltip="t('games.takeover.strength')">
        <span v-for="army in hud.armies" :key="army.owner" class="h-full transition-[width] duration-300" :style="{ width: `${(army.soldiers / hud.total) * 100}%`, background: COLOR[army.owner] }" />
      </div>
      <div class="flex flex-wrap items-center gap-x-3">
        <span v-for="army in hud.armies" :key="army.owner" class="flex items-center gap-1" :class="army.out ? 'line-through opacity-40' : ''" :data-army="ARMY_KEY[army.owner]" :aria-label="`${t(`games.takeover.armies.${ARMY_KEY[army.owner]}`)}: ${army.bases} · ${army.soldiers}`">
          <span class="inline-block size-2.5 border border-foreground/60" :style="{ background: COLOR[army.owner] }" />
          {{ t(`games.takeover.armies.${ARMY_KEY[army.owner]}`) }} ⬢{{ army.bases }} · {{ army.soldiers }}
        </span>
        <span class="ml-auto text-muted-foreground" data-clock><GameIcon name="timer" /> {{ clock(hud.time) }}</span>
      </div>
    </div>
    <canvas
      ref="canvas"
      class="block touch-none border-2 border-foreground/80 select-none shadow-[4px_4px_0_var(--hard-shadow)]"
      :aria-label="t('games.takeover.name')"
      data-takeover-screen
      @pointerdown.prevent="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @contextmenu.prevent
    />
    </div>
    <section class="grid min-h-[5.5rem] w-full content-start self-start gap-1.5 border-2 border-foreground/70 bg-card p-2 text-sm shadow-[3px_3px_0_var(--hard-shadow)]" data-takeover-card>
      <div class="flex items-center gap-2">
        <span class="text-xs font-bold">{{ t('games.takeover.sendLabel') }}</span>
        <button type="button" class="border-2 px-2 text-xs font-black" :class="!sendAll ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-background'" :aria-pressed="!sendAll" data-send-half @click="sendAll = false">½</button>
        <button type="button" class="border-2 px-2 text-xs font-black" :class="sendAll ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-background'" :aria-pressed="sendAll" data-send-all @click="sendAll = true">{{ t('games.takeover.all') }}</button>
        <span v-if="chosen.length > 1" class="ml-auto text-xs text-muted-foreground">{{ t('games.takeover.chosen', { n: chosen.length }) }}</span>
      </div>
      <template v-if="chosenBase">
        <div class="flex items-baseline gap-2">
          <strong>{{ t(`games.takeover.kinds.${chosenBase.kind}`) }}</strong>
          <span v-if="chosenBase.kind !== 'land'" class="font-mono text-xs text-primary">{{ '★'.repeat(chosenBase.level) }}</span>
          <span class="font-mono text-xs text-muted-foreground">{{ Math.floor(chosenBase.troops) }}/{{ capOf(chosenBase) }}<template v-if="chosenBase.kind !== 'land'"> · +{{ growthOf(game, chosenBase).toFixed(1) }}/s</template><template v-if="defenseOf(chosenBase) > 1"> · <GameIcon name="shield" />×{{ defenseOf(chosenBase) }}</template></span>
          <button v-if="upgradeCost(chosenBase) !== undefined" type="button" class="ml-auto border-2 border-foreground/70 bg-background px-2 text-xs font-bold hover:border-primary disabled:opacity-40" :disabled="chosenBase.troops < (upgradeCost(chosenBase) ?? 0) + 1" data-upgrade @click="buildUp">
            ⬆ {{ t(chosenBase.kind === 'land' ? 'games.takeover.buildCamp' : 'games.takeover.upgrade', { n: upgradeCost(chosenBase) }) }}
          </button>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ t(`games.takeover.help.${chosenBase.kind}`) }}</p>
      </template>
      <p v-else class="m-0 text-xs text-muted-foreground">{{ t('games.takeover.hint') }}</p>
    </section>
  </div>
</template>
