<script setup lang="ts">
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePixelScreen } from '../pixels'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { sfx, soundOn, toggleSound } from '../retro/sound'
import { FLOOR_H, floorTop, H, paint, ROOM_W, roomLeft, spotAt, W, type Icon, type View, type Walker } from './draw'
import {
  allDone, assign, averageMood, batchTime, beds, bestTalent, BUILDABLE, build, buildCost, CAP, day, dig, digCost, GOALS, HAT_TALENT, letIn, MAX_LEVEL,
  newGame, openGoals, RESOURCES, ROOM_MAKES, ROOM_TALENT, roomAt, roomById, seats, step, talentOf, TALENTS, tapRoom, upgrade, upgradeCost, wearHat, workers,
  type Critter, type Event, type Game, type Hat, type Room, type RoomKind, type Talent,
} from './logic'

/*
 * Snug Vault: the burrow on a pixel screen, the stores above it, and below it a card for what is
 * chosen (a room, an empty spot, a critter, the floor to dig) or, with nothing chosen, the next goal.
 * Critters are dragged to a room, or tapped and then the room tapped. Kept on the device every few
 * seconds and after everything done.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Game>()

const restored = keeper.restored
const game = shallowRef<Game>(restored && restored.v === 1 && restored.level === props.level ? restored : newGame(props.seed, props.level))
const version = ref(0)
const canvas = ref<HTMLCanvasElement | null>(null)
const view: View = { time: 0, walkers: new Map(), pops: [], puffs: [], napRoom: new Map() }
const selected = ref<View['selected']>()
watch(selected, value => (view.selected = value))

const ROOM_ICON: Record<RoomKind, string> = { door: '🚪', power: '⚡', water: '💧', garden: '🍓', beds: '🛏️', lounge: '🎵', knit: '🧶' }
const TALENT_ICON: Record<Talent, string> = { strong: '💪', handy: '🔧', green: '🌱', cheery: '🎵', crafty: '🧶' }
const HAT_ICON: Record<Hat, string> = { hardhat: '⛑️', propeller: '🧢', flower: '🌸', party: '🥳', bobble: '🧶', crown: '👑' }
const RES_ICON = { power: '⚡', water: '💧', food: '🍓' } as const

const critterName = (critter: { name: number }) => t(`games.vault.names.${critter.name}`)
const moodFace = (mood: number) => (mood >= 80 ? '😊' : mood >= 55 ? '🙂' : mood >= 30 ? '😐' : '😢')

// ---- what is shown around the screen ----

const hud = computed(() => {
  void version.value
  const g = game.value
  return { stock: { ...g.stock }, pop: g.critters.length, beds: beds(g), day: day(g), mood: averageMood(g) }
})
const chosenRoom = computed(() => {
  void version.value
  const s = selected.value
  return s?.kind === 'room' ? roomById(game.value, s.id) : undefined
})
const chosenCritter = computed(() => {
  void version.value
  const s = selected.value
  return s?.kind === 'critter' ? game.value.critters.find(c => c.id === s.id) : undefined
})
const nextGoal = computed(() => {
  void version.value
  return openGoals(game.value)[0]
})
const goalCount = computed(() => {
  void version.value
  return game.value.goals.length
})
const finishedAll = computed(() => {
  void version.value
  return allDone(game.value)
})
const hats = computed(() => {
  void version.value
  return [...game.value.hats]
})

/** Who could work in [room], best at its work first: everyone not already there. */
function candidates(room: Room): Critter[] {
  const talent = ROOM_TALENT[room.kind]
  const score = (c: Critter) => (talent ? talentOf(c, talent) : (talentOf(c, 'strong') + talentOf(c, 'green')) / 2) + (c.room === undefined ? 0.5 : 0)
  return game.value.critters.filter(c => c.room !== room.id).sort((a, b) => score(b) - score(a))
}

// ---- moving on ----

let saveTimer = 0
function changed() {
  version.value++
  triggerRef(game)
}
function keep() {
  keeper.save(game.value)
  saveTimer = 0
}

function popAt(room: Room | undefined, text: string, color: string, iconName?: Icon) {
  const x = room ? roomLeft(room.slot) + ROOM_W / 2 : roomLeft(0) + 40
  const y = room ? floorTop(room.floor) + 8 : 22
  view.pops.push({ x, y, text, color, icon: iconName, life: 1.4 })
}
function puffs(x: number, y: number, colors: readonly string[], count = 10) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    view.puffs.push({ x, y, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 20, life: 0.6, color: colors[i % colors.length]! })
  }
}
const middleOf = (room: Room) => ({ x: roomLeft(room.slot) + ROOM_W / 2, y: floorTop(room.floor) + FLOOR_H / 2 })

const MAKE_ICON: Record<string, Icon> = { power: 'power', water: 'water', food: 'food', hat: 'hat', acorns: 'acorn' }

function show(event: Event) {
  const g = game.value
  switch (event.kind) {
    case 'collect': {
      const room = roomById(g, event.room)
      popAt(room, `+${event.amount}`, '#ffffff', MAKE_ICON[event.what])
      if (event.acorns && room) view.pops.push({ x: roomLeft(room.slot) + ROOM_W / 2, y: floorTop(room.floor) + 18, text: `+${event.acorns}`, color: '#ffd28a', icon: 'acorn', life: 1.2 })
      sfx(event.what === 'hat' ? 'key' : 'coin')
      break
    }
    case 'auto':
      break
    case 'find':
      popAt(roomById(g, g.rooms.find(r => r.kind === 'door')?.id), `+${event.acorns}`, '#ffd28a', 'acorn')
      if (event.hat) popAt(undefined, '+1', '#ffffff', 'hat')
      sfx('coin')
      break
    case 'bunnies': {
      const room = roomById(g, event.room)
      if (room) puffs(middleOf(room).x, middleOf(room).y, ['#c8c4d6', '#9a96a8'], 14)
      view.banner = { text: t('games.vault.bunnies'), life: 2 }
      sfx('alarm')
      break
    }
    case 'shoo': {
      const room = roomById(g, event.room)
      if (room) puffs(middleOf(room).x, middleOf(room).y + 10, ['#c8c4d6', '#ffffff'], 6)
      sfx('push')
      break
    }
    case 'knock':
      sfx('door')
      break
    case 'arrive':
      puffs(roomLeft(0) + 40, 44, ['#ff4f81', '#ffffff'], 12)
      sfx('heart')
      break
    case 'leave':
      sfx('fall')
      break
    case 'goal':
      view.banner = { text: `★ ${t(`games.vault.goals.${event.goal}`)}`, life: 2.6 }
      if (event.reward) popAt(undefined, `+${event.reward}`, '#ffd28a', 'acorn')
      sfx('item')
      break
    case 'built':
    case 'upgraded': {
      const room = roomById(g, event.room)
      if (room) puffs(middleOf(room).x, middleOf(room).y, ['#ffe14a', '#ffffff', '#c99a6a'], 16)
      sfx('open')
      break
    }
    case 'dug':
      puffs(W / 2, floorTop(event.floor) + FLOOR_H / 2, ['#7b5634', '#c99a6a'], 20)
      sfx('boom')
      break
  }
}

/** Keeps every critter's walker, and which beds room each napper lies in. */
function placeWalkers() {
  const g = game.value
  const bedRooms = g.rooms.filter(r => r.kind === 'beds')
  view.napRoom.clear()
  g.critters.filter(c => c.room === undefined).forEach((c, i) => {
    const room = bedRooms[i % Math.max(1, bedRooms.length)]
    if (room) view.napRoom.set(c.id, room.id)
  })
  const alive = new Set(g.critters.map(c => c.id))
  for (const id of view.walkers.keys()) if (!alive.has(id)) view.walkers.delete(id)
  for (const critter of g.critters) {
    const at = critter.room ?? view.napRoom.get(critter.id)
    let walker = view.walkers.get(critter.id)
    if (!walker) {
      walker = { x: 12 + ((critter.id * 19) % 48), target: 36, pause: 0, facing: 1, step: 0, room: at, poof: 0 }
      view.walkers.set(critter.id, walker)
    } else if (walker.room !== at) {
      walker.room = at
      walker.x = 12 + ((critter.id * 19) % 48)
      walker.poof = 1
    }
  }
}

function walk(walker: Walker, dt: number, critter: Critter) {
  walker.poof = Math.max(0, walker.poof - dt * 2)
  if (critter.room === undefined) return
  if (walker.pause > 0) {
    walker.pause -= dt
    walker.step = 0
    return
  }
  const speed = 10 + critter.mood / 10
  const gap = walker.target - walker.x
  if (Math.abs(gap) < 1) {
    walker.pause = 0.8 + ((critter.id * 7 + Math.floor(view.time)) % 5) * 0.5
    walker.target = 8 + ((critter.id * 31 + Math.floor(view.time * 13)) % (ROOM_W - 16))
    return
  }
  walker.facing = gap > 0 ? 1 : -1
  walker.x += Math.sign(gap) * Math.min(Math.abs(gap), speed * dt)
  walker.step = Math.floor(view.time * 6) % 2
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
    placeWalkers()
    for (const critter of g.critters) {
      const walker = view.walkers.get(critter.id)
      if (walker) walk(walker, dt, critter)
    }
    for (const puff of view.puffs) {
      puff.x += puff.vx * dt
      puff.y += puff.vy * dt
      puff.vy += 60 * dt
      puff.life -= dt
    }
    view.puffs = view.puffs.filter(p => p.life > 0)
    for (const pop of view.pops) {
      pop.y -= 10 * dt
      pop.life -= dt
    }
    view.pops = view.pops.filter(p => p.life > 0)
    if (view.banner && (view.banner.life -= dt) <= 0) view.banner = undefined
    // The stores and the card follow a few times a second; the game is kept every few seconds.
    if (events.length || Math.floor(view.time * 4) !== Math.floor((view.time - dt) * 4)) changed()
    saveTimer += dt
    if (saveTimer > 5) keep()
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

function act(done: boolean) {
  if (!done) return
  for (const event of game.value.events.splice(0)) show(event)
  placeWalkers()
  changed()
  keep()
}

// ---- the player's hands ----

function critterAt(x: number, y: number): Critter | undefined {
  const g = game.value
  let best: Critter | undefined
  let distance = 9
  for (const critter of g.critters) {
    const roomId = critter.room ?? view.napRoom.get(critter.id)
    const room = roomById(g, roomId)
    const walker = view.walkers.get(critter.id)
    if (!room || !walker) continue
    // Nappers on the bunks are reached through the beds room's card instead.
    if (critter.room === undefined) continue
    const cx = roomLeft(room.slot) + walker.x
    const cy = floorTop(room.floor) + FLOOR_H - 10
    const d = Math.hypot(cx - x, cy - y)
    if (d < distance) {
      distance = d
      best = critter
    }
  }
  return best
}

let press: { pointer: number; x: number; y: number; critter?: Critter; moved: boolean } | undefined

function onDown(event: PointerEvent) {
  if (paused.value) return
  const at = screen.toScreen(event.clientX, event.clientY)
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  press = { pointer: event.pointerId, x: at.x, y: at.y, critter: critterAt(at.x, at.y), moved: false }
}

function onMove(event: PointerEvent) {
  if (!press || press.pointer !== event.pointerId) return
  const at = screen.toScreen(event.clientX, event.clientY)
  if (Math.hypot(at.x - press.x, at.y - press.y) > 5) press.moved = true
  if (press.moved && press.critter) view.dragging = { id: press.critter.id, x: at.x, y: at.y }
}

function onUp(event: PointerEvent) {
  if (!press || press.pointer !== event.pointerId) return
  const at = screen.toScreen(event.clientX, event.clientY)
  const was = press
  press = undefined
  view.dragging = undefined
  if (event.type === 'pointercancel') return
  if (was.moved && was.critter) {
    const spot = spotAt(at.x, at.y)
    const room = spot && spot !== 'surface' ? roomAt(game.value, spot.floor, spot.slot) : undefined
    if (room) sendTo(was.critter, room)
    return
  }
  tap(at.x, at.y, was.critter)
}

function sendTo(critter: Critter, room: Room) {
  if (assign(game.value, critter, room)) {
    sfx('jump')
    selected.value = { kind: 'room', id: room.id }
    act(true)
  } else {
    popAt(room, t('games.vault.full'), '#ff8a96')
    sfx('hit')
  }
}

function tap(x: number, y: number, critter?: Critter) {
  const g = game.value
  const spot = spotAt(x, y)
  if (spot === 'surface') {
    if (g.visitor && x > roomLeft(0) + 30 && x < roomLeft(0) + 80) {
      if (!act2(letIn(g))) {
        view.banner = { text: t('games.vault.noBed'), life: 2 }
        sfx('hit')
      }
    } else selected.value = undefined
    return
  }
  if (!spot) {
    selected.value = undefined
    return
  }
  const room = roomAt(g, spot.floor, spot.slot)
  if (room && (room.bunnies > 0 || room.progress >= 1) && room.kind !== 'lounge' && room.kind !== 'beds') {
    act(tapRoom(g, room))
    return
  }
  const holding = chosenCritter.value
  if (holding && room && !critter) {
    sendTo(holding, room)
    return
  }
  if (critter) {
    selected.value = { kind: 'critter', id: critter.id }
    sfx('talk')
    return
  }
  if (room) selected.value = { kind: 'room', id: room.id }
  else if (spot.floor < g.floors) selected.value = { kind: 'slot', floor: spot.floor, slot: spot.slot }
  else if (spot.floor === g.floors) selected.value = { kind: 'dig' }
  else selected.value = undefined
  sfx('talk')
}
const act2 = (done: unknown) => {
  act(!!done)
  return !!done
}

// ---- the card's buttons ----

function buildHere(kind: RoomKind) {
  const s = selected.value
  if (s?.kind !== 'slot') return
  if (act2(build(game.value, s.floor, s.slot, kind))) {
    const room = roomAt(game.value, s.floor, s.slot)
    if (room) selected.value = { kind: 'room', id: room.id }
  }
}
function digNext() {
  if (act2(dig(game.value))) selected.value = undefined
}
function upgradeChosen() {
  if (chosenRoom.value) act(upgrade(game.value, chosenRoom.value))
}
function moveHere(critter: Critter) {
  if (chosenRoom.value) sendTo(critter, chosenRoom.value)
}
function sendToNap(critter: Critter) {
  act(assign(game.value, critter, undefined))
}
function putOn(hat: Hat) {
  if (chosenCritter.value && act2(wearHat(game.value, chosenCritter.value, hat))) sfx('key')
}
function celebrate() {
  const g = game.value
  emit('finished', { outcome: 'WON', text: t('games.vault.result', { day: day(g), pop: g.critters.length }) })
}

const costLabel = (cost: number | undefined) => (cost === undefined ? '' : `🌰 ${cost}`)
const roomSpeed = (room: Room) => {
  const time = batchTime(game.value, room)
  return time === undefined ? undefined : Math.round(time)
}

// ---- keys: Escape lets go of what is chosen ----

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') selected.value = undefined
}

const screen = usePixelScreen(canvas, W, H, 270, context => paint(context, game.value, view))

onMounted(() => {
  placeWalkers()
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  keep()
})
</script>

<template>
  <div class="mx-auto grid w-full max-w-[460px] justify-items-center gap-2" data-vault>
    <div class="grid w-full grid-cols-[repeat(3,1fr)_auto] items-center gap-x-2 gap-y-1 font-mono text-xs font-black" data-vault-hud>
      <div v-for="res in RESOURCES" :key="res" v-tooltip="t(`games.vault.res.${res}`)" class="grid grid-cols-[auto_1fr] items-center gap-1" :aria-label="`${t(`games.vault.res.${res}`)} ${Math.round(hud.stock[res])}`" :data-stock="res">
        <span>{{ RES_ICON[res] }}</span>
        <span class="relative h-3 border-2 border-foreground/70 bg-card">
          <span class="absolute inset-y-0 left-0" :class="hud.stock[res] < 15 ? 'animate-pulse bg-[#ff5c7a]' : res === 'power' ? 'bg-[#ffc400]' : res === 'water' ? 'bg-[#2f9bff]' : 'bg-[#ff3b5c]'" :style="{ width: `${(hud.stock[res] / CAP) * 100}%` }" />
        </span>
      </div>
      <span v-tooltip="t('games.vault.acorns')" class="text-sm tabular-nums" :aria-label="t('games.vault.acorns')" data-acorns>🌰 {{ Math.floor(hud.stock.acorns) }}</span>
      <span class="col-span-4 flex gap-3 text-muted-foreground">
        <span v-tooltip="t('games.vault.population')" :aria-label="t('games.vault.population')" data-pop>👥 {{ hud.pop }}/{{ hud.beds }}</span>
        <span v-tooltip="t('games.vault.mood')" :aria-label="t('games.vault.mood')">{{ moodFace(hud.mood) }} {{ Math.round(hud.mood) }}</span>
        <span data-day>☀️ {{ t('games.vault.day', { n: hud.day }) }}</span>
        <button type="button" class="ml-auto border-2 border-foreground/40 bg-card px-1.5 leading-none hover:border-foreground" :aria-pressed="soundOn" :aria-label="t('games.vault.sound')" data-vault-sound @click="toggleSound">{{ soundOn ? '🔊' : '🔇' }}</button>
      </span>
    </div>
    <canvas
      ref="canvas"
      class="block touch-none border-2 border-foreground/80 select-none shadow-[4px_4px_0_var(--hard-shadow)]"
      :aria-label="t('games.vault.name')"
      data-vault-screen
      @pointerdown.prevent="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @contextmenu.prevent
    />

    <!-- The card for what is chosen. -->
    <section class="grid min-h-[7.5rem] w-full content-start gap-2 border-2 border-foreground/70 bg-card p-2 text-sm shadow-[3px_3px_0_var(--hard-shadow)]" data-vault-card>
      <template v-if="selected?.kind === 'slot'">
        <strong>{{ t('games.vault.buildTitle') }}</strong>
        <div class="grid grid-cols-3 gap-1.5">
          <button
            v-for="kind in BUILDABLE"
            :key="kind"
            type="button"
            class="grid justify-items-center border-2 border-foreground/60 bg-background px-1 py-1 text-xs font-bold hover:border-primary disabled:opacity-40"
            :disabled="hud.stock.acorns < buildCost(game, kind)"
            v-tooltip="t(`games.vault.roomHelp.${kind}`)"
            :data-build="kind"
            @click="buildHere(kind)"
          >
            <span class="text-lg leading-none">{{ ROOM_ICON[kind] }}</span>
            <span>{{ t(`games.vault.rooms.${kind}`) }}</span>
            <span class="font-mono text-muted-foreground">{{ costLabel(buildCost(game, kind)) }}</span>
          </button>
        </div>
      </template>

      <template v-else-if="selected?.kind === 'dig'">
        <strong>{{ t('games.vault.digTitle') }}</strong>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.vault.digHelp') }}</p>
        <button type="button" class="justify-self-start border-2 border-foreground bg-primary px-3 py-1 font-black text-primary-foreground disabled:opacity-40" :disabled="digCost(game) === undefined || hud.stock.acorns < (digCost(game) ?? 0)" data-dig @click="digNext">
          ⛏️ {{ t('games.vault.dig') }} · {{ costLabel(digCost(game)) }}
        </button>
      </template>

      <template v-else-if="chosenRoom">
        <div class="flex items-baseline gap-2">
          <strong>{{ ROOM_ICON[chosenRoom.kind] }} {{ t(`games.vault.rooms.${chosenRoom.kind}`) }}</strong>
          <span class="font-mono text-xs text-primary">{{ '★'.repeat(chosenRoom.level) }}{{ '☆'.repeat(MAX_LEVEL - chosenRoom.level) }}</span>
          <span v-if="roomSpeed(chosenRoom) !== undefined && ROOM_MAKES[chosenRoom.kind]" class="font-mono text-xs text-muted-foreground">⏱ {{ roomSpeed(chosenRoom) }}s</span>
          <button v-if="upgradeCost(chosenRoom) !== undefined" type="button" class="ml-auto border-2 border-foreground/70 bg-background px-2 text-xs font-bold hover:border-primary disabled:opacity-40" :disabled="hud.stock.acorns < (upgradeCost(chosenRoom) ?? 0)" data-upgrade @click="upgradeChosen">
            ⬆ {{ costLabel(upgradeCost(chosenRoom)) }}
          </button>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ t(`games.vault.roomHelp.${chosenRoom.kind}`) }}</p>
        <template v-if="chosenRoom.kind === 'beds'">
          <p class="m-0 text-xs">{{ t('games.vault.napping', { n: game.critters.filter(c => c.room === undefined).length }) }}</p>
          <div class="flex flex-wrap gap-1">
            <button v-for="c in game.critters.filter(c => c.room === undefined)" :key="c.id" type="button" class="border-2 border-foreground/40 bg-background px-1.5 text-xs hover:border-primary" @click="selected = { kind: 'critter', id: c.id }">
              💤 {{ critterName(c) }} {{ TALENT_ICON[bestTalent(c)] }}
            </button>
          </div>
        </template>
        <template v-else>
          <div class="flex flex-wrap gap-1" data-workers>
            <span v-for="c in workers(game, chosenRoom)" :key="c.id" class="flex items-center gap-1 border-2 border-foreground/60 bg-background px-1.5 text-xs">
              <button type="button" class="font-bold hover:text-primary" @click="selected = { kind: 'critter', id: c.id }">{{ moodFace(c.mood) }} {{ critterName(c) }}</button>
              <span v-if="ROOM_TALENT[chosenRoom.kind]" class="font-mono">{{ TALENT_ICON[ROOM_TALENT[chosenRoom.kind]!] }}{{ talentOf(c, ROOM_TALENT[chosenRoom.kind]!) }}</span>
              <button type="button" class="text-muted-foreground hover:text-foreground" :aria-label="t('games.vault.toBed')" v-tooltip="t('games.vault.toBed')" @click="sendToNap(c)">💤</button>
            </span>
            <span v-for="n in Math.max(0, seats(chosenRoom) - workers(game, chosenRoom).length)" :key="`free${n}`" class="border-2 border-dashed border-foreground/30 px-3 text-xs text-muted-foreground">+</span>
          </div>
          <details v-if="workers(game, chosenRoom).length < seats(chosenRoom)" class="text-xs" open>
            <summary class="cursor-pointer font-bold">{{ t('games.vault.whoHere') }}</summary>
            <div class="mt-1 flex max-h-20 flex-wrap gap-1 overflow-y-auto">
              <button v-for="c in candidates(chosenRoom).slice(0, 12)" :key="c.id" type="button" class="border-2 border-foreground/40 bg-background px-1.5 hover:border-primary" :data-candidate="c.id" @click="moveHere(c)">
                {{ c.room === undefined ? '💤' : ROOM_ICON[roomById(game, c.room)!.kind] }} {{ critterName(c) }}
                <span v-if="ROOM_TALENT[chosenRoom.kind]" class="font-mono">{{ TALENT_ICON[ROOM_TALENT[chosenRoom.kind]!] }}{{ talentOf(c, ROOM_TALENT[chosenRoom.kind]!) }}</span>
              </button>
            </div>
          </details>
        </template>
      </template>

      <template v-else-if="chosenCritter">
        <div class="flex items-baseline gap-2">
          <strong>{{ moodFace(chosenCritter.mood) }} {{ critterName(chosenCritter) }}</strong>
          <span class="text-xs text-muted-foreground">{{ chosenCritter.room === undefined ? `💤 ${t('games.vault.asleep')}` : `${ROOM_ICON[roomById(game, chosenCritter.room)!.kind]} ${t(`games.vault.rooms.${roomById(game, chosenCritter.room)!.kind}`)}` }}</span>
          <button v-if="chosenCritter.room !== undefined" type="button" class="ml-auto border-2 border-foreground/50 bg-background px-1.5 text-xs hover:border-primary" @click="sendToNap(chosenCritter)">💤 {{ t('games.vault.toBed') }}</button>
        </div>
        <div class="flex flex-wrap gap-2 font-mono text-xs" data-talents>
          <span v-for="talent in TALENTS" :key="talent" v-tooltip="t(`games.vault.talents.${talent}`)" :aria-label="t(`games.vault.talents.${talent}`)" :class="bestTalent(chosenCritter) === talent ? 'font-black text-primary' : ''">
            {{ TALENT_ICON[talent] }}{{ talentOf(chosenCritter, talent) }}
          </span>
          <span v-if="chosenCritter.hat">· {{ HAT_ICON[chosenCritter.hat] }} {{ t(`games.vault.hats.${chosenCritter.hat}`) }}</span>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.vault.sendHint') }}</p>
        <div v-if="hats.length" class="flex flex-wrap items-center gap-1 text-xs" data-hat-box>
          <span class="font-bold">{{ t('games.vault.hatBox') }}</span>
          <button v-for="(hat, i) in hats" :key="`${hat}${i}`" type="button" class="border-2 border-foreground/40 bg-background px-1 hover:border-primary" v-tooltip="`${t(`games.vault.hats.${hat}`)} · ${HAT_TALENT[hat] === 'all' ? t('games.vault.allTalents') : t(`games.vault.talents.${HAT_TALENT[hat]}`)}`" :data-hat="hat" @click="putOn(hat)">
            {{ HAT_ICON[hat] }}
          </button>
        </div>
      </template>

      <template v-else>
        <div v-if="finishedAll" class="grid gap-2" data-all-done>
          <strong>🎉 {{ t('games.vault.allDone') }}</strong>
          <button type="button" class="justify-self-start border-2 border-foreground bg-primary px-3 py-1 font-black text-primary-foreground" data-celebrate @click="celebrate">{{ t('games.vault.celebrate') }}</button>
        </div>
        <div v-else-if="nextGoal" class="flex items-baseline gap-2" data-goal>
          <strong>★ {{ t(`games.vault.goals.${nextGoal}`) }}</strong>
          <span class="ml-auto font-mono text-xs text-muted-foreground">{{ goalCount }}/{{ GOALS.length }}</span>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.vault.hint') }}</p>
      </template>
    </section>
  </div>
</template>
