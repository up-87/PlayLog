<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePixelScreen } from '../pixels'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { sfx } from '../retro/sound'
import { critterSpot, FLOOR_H, floorTop, H, paint, ROOM_W, roomLeft, SURFACE, spotAt, W, type Icon, type View, type Walker } from './draw'
import {
  affords, allDone, arm, assign, averageMood, bandage, batchTime, batchUses, beds, bestTalent, BUILDABLE, build, buildCost, callBack, CAP, day, DIG, diggers, explorers,
  FAINT, FLOORS, gateMax, GOALS, HAT_TALENT, letIn, MAX_DIGGERS, MAX_LEVEL, MAX_OUT, MAX_SLING, newGame, openGoals, OUT, RESOURCES, ROOM_MAKES, ROOM_TALENT, roomAt,
  roomById, seats, step, talentOf, TALENTS, tapRoom, upgrade, upgradeCost, wearHat, workers,
  type Cost, type Critter, type Event, type Game, type Hat, type Room, type RoomKind, type Talent,
} from './logic'

/*
 * Snug Vault: the burrow on a pixel screen, the stores above it, and below it a card for what is
 * chosen (a room, an empty spot, a critter, the floor being dug, the wild above) or, with nothing
 * chosen, the next goal. Critters are dragged to a room, the dig or up into the wild, or tapped and
 * then the place tapped. Kept on the device every few seconds and after everything done.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Game>()

const restored = keeper.restored
const game = shallowRef<Game>(restored && restored.v === 2 && restored.level === props.level ? restored : newGame(props.seed, props.level))
const version = ref(0)
const canvas = ref<HTMLCanvasElement | null>(null)
const view: View = { time: 0, walkers: new Map(), pops: [], puffs: [], napRoom: new Map() }
const selected = ref<View['selected']>()
watch(selected, value => (view.selected = value))

const ROOM_ICON: Record<RoomKind, string> = { door: '🚪', power: '⚡', water: '💧', garden: '🍓', beds: '🛏️', lounge: '🎵', knit: '🧶', infirmary: '🩹', workshop: '🔨' }
const TALENT_ICON: Record<Talent, string> = { strong: '💪', handy: '🔧', green: '🌱', cheery: '🎵', crafty: '🧶' }
const HAT_ICON: Record<Hat, string> = { hardhat: '⛑️', propeller: '🧢', flower: '🌸', party: '🥳', bobble: '🧶', crown: '👑' }
const RES_ICON = { power: '⚡', water: '💧', food: '🍓' } as const
const ITEMS = [['twigs', '🪵'], ['pebbles', '🪨'], ['bandages', '🩹'], ['slings', '🪃']] as const

const critterName = (critter: { name: number }) => t(`games.vault.names.${critter.name}`)
const moodFace = (mood: number) => (mood >= 80 ? '😊' : mood >= 55 ? '🙂' : mood >= 30 ? '😐' : '😢')
const faceOf = (c: Critter) => (c.down !== undefined ? '😵' : c.health < 30 ? '🤕' : moodFace(c.mood))
/** Where a critter is, as an icon and a word. */
function placeOf(c: Critter): string {
  if (c.down !== undefined) return `😵 ${t('games.vault.fainted', { s: Math.max(0, Math.ceil(FAINT - c.down)) })}`
  if (c.room === undefined) return `💤 ${t('games.vault.asleep')}`
  if (c.room === DIG) return `⛏️ ${t('games.vault.digging')}`
  if (c.room === OUT) return `🌲 ${t(c.trip?.back !== undefined ? 'games.vault.comingHome' : 'games.vault.outside')}`
  const room = roomById(game.value, c.room)
  return room ? `${ROOM_ICON[room.kind]} ${t(`games.vault.rooms.${room.kind}`)}` : ''
}
const placeIcon = (c: Critter) => placeOf(c).split(' ')[0]

// ---- what is shown around the screen ----

const hud = computed(() => {
  void version.value
  const g = game.value
  return { stock: { ...g.stock }, pop: g.critters.length, beds: beds(g), day: day(g), mood: averageMood(g), raid: g.raid, over: g.over }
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

const able = (c: Critter) => c.down === undefined && c.room !== OUT
/** Who could work in [room] (or dig, or go out), best at it first: everyone able not already there. */
function candidates(to: Room | typeof DIG | typeof OUT): Critter[] {
  const talent = typeof to === 'object' ? ROOM_TALENT[to.kind] : to === DIG ? 'strong' : 'green'
  const id = typeof to === 'object' ? to.id : to
  const score = (c: Critter) => talentOf(c, talent ?? 'strong') + (c.room === undefined ? 0.5 : 0) + (to === OUT ? c.health / 25 + c.sling : 0)
  return game.value.critters.filter(c => c.room !== id && able(c) && (to !== OUT || c.health >= 30)).sort((a, b) => score(b) - score(a))
}
const diggersNow = computed(() => {
  void version.value
  return diggers(game.value)
})
const explorersNow = computed(() => {
  void version.value
  return explorers(game.value)
})
const placedIn = (room: Room) => game.value.critters.filter(c => c.room === room.id)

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

const MAKE_ICON: Record<string, Icon> = { power: 'power', water: 'water', food: 'food', hat: 'hat', acorns: 'acorn', bandage: 'bandage', sling: 'sling' }
const danger = (text: string) => (view.banner = { text, life: 2.6, danger: true })
const nameOf = (id: number) => { const c = game.value.critters.find(c => c.id === id); return c ? critterName(c) : '' }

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
    case 'hurt':
      break
    case 'fire': {
      const room = roomById(g, event.room)
      if (room) puffs(middleOf(room).x, middleOf(room).y, ['#ff5a1f', '#ffb21f'], 14)
      danger(`🔥 ${t('games.vault.fire', { room: room ? t(`games.vault.rooms.${room.kind}`) : '' })}`)
      sfx('fire')
      break
    }
    case 'spread':
      danger(`🔥 ${t('games.vault.spread')}`)
      sfx('fire')
      break
    case 'fireOut': {
      const room = roomById(g, event.room)
      if (room) puffs(middleOf(room).x, middleOf(room).y - 6, ['#c8c4d6', '#ffffff'], 12)
      sfx('push')
      break
    }
    case 'gnawers': {
      const room = roomById(g, event.room)
      if (room) puffs(middleOf(room).x, middleOf(room).y + 10, ['#6f6878', '#a39cb0'], 14)
      danger(`🐀 ${t('games.vault.gnawers', { n: event.count })}`)
      sfx('alarm')
      break
    }
    case 'raid':
      danger(`🦡 ${t('games.vault.raid', { n: event.count })}`)
      sfx('boss')
      break
    case 'gate':
      sfx('door')
      break
    case 'broken':
      danger(`🚪 ${t('games.vault.broken')}`)
      sfx('boom')
      break
    case 'repelled':
      view.banner = { text: `🛡️ ${t('games.vault.repelled')}`, life: 2.6 }
      popAt(roomById(g, g.rooms.find(r => r.kind === 'door')?.id), `+${event.acorns}`, '#ffd28a', 'acorn')
      sfx('item')
      break
    case 'hit': {
      const room = roomById(g, event.room)
      if (room) puffs(middleOf(room).x, middleOf(room).y + 12, event.beaten ? ['#ffffff', '#ffe14a'] : ['#ffffff'], event.beaten ? 10 : 3)
      sfx(event.beaten ? 'kill' : 'hit')
      break
    }
    case 'faint':
      danger(`😵 ${t('games.vault.faint', { name: nameOf(event.critter) })}`)
      sfx('hurt')
      break
    case 'lost':
      danger(`💔 ${t('games.vault.lost', { name: critterName(event) })}`)
      sfx('fall')
      break
    case 'revived':
      sfx('heart')
      break
    case 'stolen': {
      const room = roomById(g, event.room)
      if (event.acorns) popAt(room, `−${event.acorns}`, '#ff8a96', 'acorn')
      sfx('swing')
      break
    }
    case 'home': {
      const trip = event.trip
      let y = 18
      for (const [amount, name] of [[trip.twigs, 'twig'], [trip.pebbles, 'pebble'], [trip.acorns, 'acorn'], [trip.bandages, 'bandage'], [trip.slings, 'sling'], [trip.hats.length, 'hat']] as const) {
        if (!amount) continue
        view.pops.push({ x: roomLeft(0) + 50, y, text: `+${amount}`, color: '#ffffff', icon: name, life: 1.8 })
        y += 9
      }
      sfx('coin')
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
      if (event.nest) danger(`🐀 ${t('games.vault.nest')}`)
      else view.banner = { text: `⛏️ ${t('games.vault.dug')}`, life: 2.2 }
      sfx('boom')
      break
    case 'over':
      sfx('secret')
      keep()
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
  if (critter.room === undefined || critter.down !== undefined) return
  if (walker.pause > 0) {
    walker.pause -= dt
    walker.step = 0
    return
  }
  const speed = (10 + critter.mood / 10) * (critter.room === OUT ? 1.6 : 1) * (critter.health < 30 ? 0.5 : 1)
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
    const spot = critterSpot(g, view, critter)
    // Nappers on the bunks are reached through the beds room's card instead.
    if (!spot || spot.bunk) continue
    const d = Math.hypot(spot.x - x, spot.y - 5 - y)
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
    if (spot === 'surface') sendTo(was.critter, OUT)
    else if (spot && spot.floor === game.value.floors) sendTo(was.critter, DIG)
    else {
      const room = spot ? roomAt(game.value, spot.floor, spot.slot) : undefined
      if (room) sendTo(was.critter, room)
    }
    return
  }
  tap(at.x, at.y, was.critter)
}

function sendTo(critter: Critter, to: Room | typeof DIG | typeof OUT) {
  if (assign(game.value, critter, to)) {
    sfx('jump')
    selected.value = typeof to === 'object' ? { kind: 'room', id: to.id } : to === DIG ? { kind: 'dig' } : { kind: 'surface' }
    act(true)
  } else {
    const why = critter.down !== undefined ? 'games.vault.cannotFainted' : to === OUT && critter.health < 30 ? 'games.vault.tooHurt' : 'games.vault.full'
    if (typeof to === 'object') popAt(to, t(why), '#ff8a96')
    else view.pops.push({ x: W / 2, y: to === OUT ? 20 : floorTop(game.value.floors) + 10, text: t(why), color: '#ff8a96', life: 1.4 })
    sfx('hit')
  }
}

function tap(x: number, y: number, critter?: Critter) {
  const g = game.value
  const spot = spotAt(x, y)
  if (critter?.down !== undefined && critter) {
    selected.value = { kind: 'critter', id: critter.id }
    sfx('talk')
    return
  }
  if (spot === 'surface') {
    if (g.visitor && x > roomLeft(0) + 30 && x < roomLeft(0) + 60 && y > SURFACE - 30) {
      if (!act2(letIn(g))) {
        view.banner = { text: t('games.vault.noBed'), life: 2 }
        sfx('hit')
      }
    } else if (chosenCritter.value && !critter && chosenCritter.value.room !== OUT) sendTo(chosenCritter.value, OUT)
    else if (critter) selected.value = { kind: 'critter', id: critter.id }
    else selected.value = { kind: 'surface' }
    sfx('talk')
    return
  }
  if (!spot) {
    selected.value = undefined
    return
  }
  const room = roomAt(g, spot.floor, spot.slot)
  if (room && (room.foes.length > 0 || room.fire > 0 || (room.progress >= 1 && room.kind !== 'lounge' && room.kind !== 'beds'))) {
    act(tapRoom(g, room))
    return
  }
  const holding = chosenCritter.value
  if (holding && !critter && (room || spot.floor === g.floors)) {
    sendTo(holding, room ?? DIG)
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
function healChosen(critter: Critter) {
  if (act2(bandage(game.value, critter))) sfx('heart')
}
function armChosen(critter: Critter) {
  if (act2(arm(game.value, critter))) sfx('key')
}
function comeHome(critter: Critter) {
  act(callBack(game.value, critter))
}
function giveUp() {
  const g = game.value
  emit('finished', { outcome: 'LOST', text: t('games.vault.resultLost', { day: day(g) }) })
}
function upgradeChosen() {
  if (chosenRoom.value) act(upgrade(game.value, chosenRoom.value))
}
function moveHere(critter: Critter) {
  const s = selected.value
  if (chosenRoom.value) sendTo(critter, chosenRoom.value)
  else if (s?.kind === 'dig') sendTo(critter, DIG)
  else if (s?.kind === 'surface') sendTo(critter, OUT)
}
function sendToNap(critter: Critter) {
  const s = selected.value
  act(assign(game.value, critter, undefined))
  selected.value = s
}
function putOn(hat: Hat) {
  if (chosenCritter.value && act2(wearHat(game.value, chosenCritter.value, hat))) sfx('key')
}
function celebrate() {
  const g = game.value
  emit('finished', { outcome: 'WON', text: t('games.vault.result', { day: day(g), pop: g.critters.length }) })
}

const costLabel = (cost: Cost | undefined) => (cost === undefined ? '' : `🌰${cost.acorns} 🪵${cost.twigs} 🪨${cost.pebbles}`)
const usesLabel = (room: Room) => Object.entries(batchUses(room)).map(([key, n]) => `${key === 'food' ? '🍓' : key === 'twigs' ? '🪵' : '🪨'}${n}`).join(' ')
const heartBar = (health: number) => `${health > 60 ? '💚' : health > 30 ? '💛' : '❤️'}${Math.round(health)}`
const roomSpeed = (room: Room) => {
  const time = batchTime(game.value, room)
  return time === undefined ? undefined : Math.round(time)
}

// ---- keys: Escape lets go of what is chosen ----

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && selected.value) {
    event.preventDefault()
    selected.value = undefined
  }
}

// On a wide, low screen the card stands beside the vault, so the vault may take nearly all the height.
// Elsewhere the card keeps one height, so the vault does not grow and shrink with what it shows.
const wideQuery = window.matchMedia('(min-width: 760px) and (min-aspect-ratio: 5/4)')
const wide = ref(wideQuery.matches)
const onWide = () => {
  wide.value = wideQuery.matches
  requestAnimationFrame(() => screen.fit())
}
const screen = usePixelScreen(canvas, W, H, () => (wide.value ? 70 : 270), context => paint(context, game.value, view))

onMounted(() => {
  placeWalkers()
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
  wideQuery.addEventListener('change', onWide)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  wideQuery.removeEventListener('change', onWide)
  keep()
})
</script>

<template>
  <div class="mx-auto grid w-full gap-2" :class="wide ? 'max-w-[900px] grid-cols-[minmax(0,1fr)_19rem] items-start gap-x-3' : 'max-w-[460px] justify-items-center'" data-vault>
    <div class="grid w-full justify-items-center gap-2">
    <div class="grid w-full max-w-[460px] grid-cols-[repeat(3,1fr)_auto] items-center gap-x-2 gap-y-1 font-mono text-xs font-black" data-vault-hud>
      <div v-for="res in RESOURCES" :key="res" v-tooltip="t(`games.vault.res.${res}`)" class="grid grid-cols-[auto_1fr] items-center gap-1" :aria-label="`${t(`games.vault.res.${res}`)} ${Math.round(hud.stock[res])}`" :data-stock="res">
        <span>{{ RES_ICON[res] }}</span>
        <span class="relative h-3 border-2 border-foreground/70 bg-card">
          <span class="absolute inset-y-0 left-0" :class="hud.stock[res] < 15 ? 'animate-pulse bg-[#ff5c7a]' : res === 'power' ? 'bg-[#ffc400]' : res === 'water' ? 'bg-[#2f9bff]' : 'bg-[#ff3b5c]'" :style="{ width: `${(hud.stock[res] / CAP) * 100}%` }" />
        </span>
      </div>
      <span v-tooltip="t('games.vault.acorns')" class="text-sm tabular-nums" :aria-label="t('games.vault.acorns')" data-acorns>🌰 {{ Math.floor(hud.stock.acorns) }}</span>
      <span class="col-span-4 flex flex-wrap gap-x-3 text-muted-foreground">
        <span v-for="[key, sign] in ITEMS" :key="key" v-tooltip="t(`games.vault.items.${key}`)" class="tabular-nums text-foreground" :aria-label="`${t(`games.vault.items.${key}`)} ${hud.stock[key]}`" :data-item="key">{{ sign }} {{ hud.stock[key] }}</span>
        <span v-tooltip="t('games.vault.population')" :aria-label="t('games.vault.population')" data-pop><GameIcon name="people" /> {{ hud.pop }}/{{ hud.beds }}</span>
        <span v-tooltip="t('games.vault.mood')" :aria-label="t('games.vault.mood')">{{ moodFace(hud.mood) }} {{ Math.round(hud.mood) }}</span>
        <span data-day>☀️ {{ t('games.vault.day', { n: hud.day }) }}</span>
        <span v-if="hud.raid" class="animate-pulse font-black text-[#ff4b4b]" data-raid>🦡 {{ t('games.vault.raidOn') }}</span>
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
    </div>

    <!-- The card for what is chosen. -->
    <section class="block w-full overflow-y-auto pr-1 pb-1" :class="wide ? 'max-h-[calc(100dvh-7rem)]' : 'h-[11.5rem]'" data-vault-card-box>
    <div class="grid min-h-full content-start gap-2 border-2 border-foreground/70 bg-card p-2 text-sm shadow-[3px_3px_0_var(--hard-shadow)]" data-vault-card>
      <div v-if="hud.over" class="grid gap-2" data-over>
        <strong>💔 {{ t('games.vault.overTitle') }}</strong>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.vault.overText', { day: hud.day }) }}</p>
        <button type="button" class="justify-self-start border-2 border-foreground bg-primary px-3 py-1 font-black text-primary-foreground" data-give-up @click="giveUp">{{ t('games.vault.overButton') }}</button>
      </div>

      <template v-else-if="selected?.kind === 'slot'">
        <strong>{{ t('games.vault.buildTitle') }}</strong>
        <div class="grid grid-cols-4 gap-1.5">
          <button
            v-for="kind in BUILDABLE"
            :key="kind"
            type="button"
            class="grid justify-items-center border-2 border-foreground/60 bg-background px-0.5 py-1 text-xs font-bold hover:border-primary disabled:opacity-40"
            :disabled="!affords(game, buildCost(game, kind))"
            v-tooltip="t(`games.vault.roomHelp.${kind}`)"
            :data-build="kind"
            @click="buildHere(kind)"
          >
            <span class="text-lg leading-none">{{ ROOM_ICON[kind] }}</span>
            <span class="leading-tight">{{ t(`games.vault.rooms.${kind}`) }}</span>
            <span class="font-mono text-[10px] leading-tight text-muted-foreground">{{ costLabel(buildCost(game, kind)) }}</span>
          </button>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.vault.materialsHint') }}</p>
      </template>

      <template v-else-if="selected?.kind === 'dig'">
        <div class="flex items-baseline gap-2">
          <strong>⛏️ {{ t('games.vault.digTitle') }}</strong>
          <span v-if="game.floors < FLOORS" class="font-mono text-xs text-muted-foreground" data-dig-progress>{{ Math.floor(game.digging * 100) }}%</span>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ game.floors < FLOORS ? t('games.vault.digHelp') : t('games.vault.digDone') }}</p>
        <div class="flex flex-wrap gap-1" data-diggers>
          <span v-for="c in diggersNow" :key="c.id" class="flex items-center gap-1 border-2 border-foreground/60 bg-background px-1.5 text-xs">
            <button type="button" class="font-bold hover:text-primary" @click="selected = { kind: 'critter', id: c.id }">{{ faceOf(c) }} {{ critterName(c) }}</button>
            <span class="font-mono">💪{{ talentOf(c, 'strong') }}</span>
            <button type="button" class="text-muted-foreground hover:text-foreground" :aria-label="t('games.vault.toBed')" v-tooltip="t('games.vault.toBed')" @click="sendToNap(c)"><GameIcon name="sleep" /></button>
          </span>
          <span v-for="n in Math.max(0, MAX_DIGGERS - diggersNow.length)" :key="`free${n}`" class="border-2 border-dashed border-foreground/30 px-3 text-xs text-muted-foreground">+</span>
        </div>
        <details v-if="game.floors < FLOORS && diggersNow.length < MAX_DIGGERS" class="text-xs" open>
          <summary class="cursor-pointer font-bold">{{ t('games.vault.whoHere') }}</summary>
          <div class="mt-1 flex max-h-20 flex-wrap gap-1 overflow-y-auto">
            <button v-for="c in candidates(DIG).slice(0, 12)" :key="c.id" type="button" class="border-2 border-foreground/40 bg-background px-1.5 hover:border-primary" :data-candidate="c.id" @click="moveHere(c)">
              {{ placeIcon(c) }} {{ critterName(c) }} <span class="font-mono">💪{{ talentOf(c, 'strong') }}</span>
            </button>
          </div>
        </details>
      </template>

      <template v-else-if="selected?.kind === 'surface'">
        <strong>🌲 {{ t('games.vault.outTitle') }}</strong>
        <p class="m-0 text-xs text-muted-foreground">{{ t('games.vault.outHelp') }}</p>
        <div class="grid gap-1" data-explorers>
          <div v-for="c in explorersNow" :key="c.id" class="flex flex-wrap items-center gap-x-2 border-2 border-foreground/60 bg-background px-1.5 text-xs">
            <button type="button" class="font-bold hover:text-primary" @click="selected = { kind: 'critter', id: c.id }">{{ faceOf(c) }} {{ critterName(c) }}</button>
            <span class="font-mono">{{ heartBar(c.health) }}</span>
            <span class="font-mono text-muted-foreground">🪵{{ c.trip?.twigs ?? 0 }} 🪨{{ c.trip?.pebbles ?? 0 }} 🌰{{ c.trip?.acorns ?? 0 }}<template v-if="c.trip?.bandages"> 🩹{{ c.trip.bandages }}</template><template v-if="c.trip?.slings"> 🪃{{ c.trip.slings }}</template><template v-if="c.trip?.hats.length"> 🎩{{ c.trip.hats.length }}</template></span>
            <span v-if="c.trip?.back !== undefined" class="ml-auto text-muted-foreground">↩ {{ Math.ceil(c.trip.back) }}s</span>
            <button v-else type="button" class="ml-auto border-2 border-foreground/70 bg-card px-1.5 font-bold hover:border-primary" :data-call-back="c.id" @click="comeHome(c)">↩ {{ t('games.vault.callBack') }}</button>
          </div>
          <span v-if="!explorersNow.length" class="text-xs text-muted-foreground">{{ t('games.vault.nobodyOut') }}</span>
        </div>
        <details v-if="explorersNow.length < MAX_OUT" class="text-xs" open>
          <summary class="cursor-pointer font-bold">{{ t('games.vault.whoOut') }}</summary>
          <div class="mt-1 flex max-h-20 flex-wrap gap-1 overflow-y-auto">
            <button v-for="c in candidates(OUT).slice(0, 12)" :key="c.id" type="button" class="border-2 border-foreground/40 bg-background px-1.5 hover:border-primary" :data-candidate="c.id" @click="moveHere(c)">
              {{ placeIcon(c) }} {{ critterName(c) }} <span class="font-mono">{{ heartBar(c.health) }}</span>
            </button>
          </div>
        </details>
      </template>

      <template v-else-if="chosenRoom">
        <div class="flex items-baseline gap-2">
          <strong>{{ ROOM_ICON[chosenRoom.kind] }} {{ t(`games.vault.rooms.${chosenRoom.kind}`) }}</strong>
          <span class="font-mono text-xs text-primary">{{ '★'.repeat(chosenRoom.level) }}{{ '☆'.repeat(MAX_LEVEL - chosenRoom.level) }}</span>
          <span v-if="roomSpeed(chosenRoom) !== undefined && ROOM_MAKES[chosenRoom.kind]" class="font-mono text-xs text-muted-foreground"><GameIcon name="timer" /> {{ roomSpeed(chosenRoom) }}s<template v-if="usesLabel(chosenRoom)"> · {{ usesLabel(chosenRoom) }}</template></span>
          <button v-if="upgradeCost(chosenRoom) !== undefined" type="button" class="ml-auto border-2 border-foreground/70 bg-background px-1.5 font-mono text-[11px] font-bold hover:border-primary disabled:opacity-40" :disabled="!affords(game, upgradeCost(chosenRoom))" data-upgrade @click="upgradeChosen">
            ⬆ {{ costLabel(upgradeCost(chosenRoom)) }}
          </button>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ t(`games.vault.roomHelp.${chosenRoom.kind}`) }}</p>
        <p v-if="chosenRoom.fire > 0" class="m-0 text-xs font-bold text-[#ff4b4b]" data-room-fire><GameIcon name="fire" /> {{ t('games.vault.burning') }}</p>
        <p v-if="chosenRoom.foes.length" class="m-0 text-xs font-bold text-[#ff4b4b]" data-room-foes>
          {{ chosenRoom.foes.some(f => f.kind === 'bandit') ? '🦡' : '🐀' }} {{ t('games.vault.foesHere', { n: chosenRoom.foes.length }) }}
        </p>
        <p v-if="chosenRoom.kind === 'door'" class="m-0 font-mono text-xs" data-gate><GameIcon name="door" /> {{ t('games.vault.gate') }} {{ Math.round(game.gate) }}/{{ gateMax(game) }}</p>
        <template v-if="chosenRoom.kind === 'beds'">
          <p class="m-0 text-xs">{{ t('games.vault.napping', { n: game.critters.filter(c => c.room === undefined).length }) }}</p>
          <div class="flex flex-wrap gap-1">
            <button v-for="c in game.critters.filter(c => c.room === undefined)" :key="c.id" type="button" class="border-2 border-foreground/40 bg-background px-1.5 text-xs hover:border-primary" @click="selected = { kind: 'critter', id: c.id }">
              {{ c.down !== undefined ? '😵' : '💤' }} {{ critterName(c) }} {{ TALENT_ICON[bestTalent(c)] }} <span class="font-mono">{{ heartBar(c.health) }}</span>
            </button>
          </div>
        </template>
        <template v-else>
          <div class="flex flex-wrap gap-1" data-workers>
            <span v-for="c in placedIn(chosenRoom)" :key="c.id" class="flex items-center gap-1 border-2 border-foreground/60 bg-background px-1.5 text-xs">
              <button type="button" class="font-bold hover:text-primary" @click="selected = { kind: 'critter', id: c.id }">{{ faceOf(c) }} {{ critterName(c) }}</button>
              <span v-if="ROOM_TALENT[chosenRoom.kind]" class="font-mono">{{ TALENT_ICON[ROOM_TALENT[chosenRoom.kind]!] }}{{ talentOf(c, ROOM_TALENT[chosenRoom.kind]!) }}</span>
              <span class="font-mono">{{ heartBar(c.health) }}</span>
              <button v-if="c.down !== undefined" type="button" class="font-bold hover:text-primary disabled:opacity-40" :disabled="hud.stock.bandages < 1" :aria-label="t('games.vault.bandage')" v-tooltip="t('games.vault.bandage')" @click="healChosen(c)">🩹</button>
              <button v-else type="button" class="text-muted-foreground hover:text-foreground" :aria-label="t('games.vault.toBed')" v-tooltip="t('games.vault.toBed')" @click="sendToNap(c)"><GameIcon name="sleep" /></button>
            </span>
            <span v-for="n in Math.max(0, seats(chosenRoom) - workers(game, chosenRoom).length)" :key="`free${n}`" class="border-2 border-dashed border-foreground/30 px-3 text-xs text-muted-foreground">+</span>
          </div>
          <details v-if="workers(game, chosenRoom).length < seats(chosenRoom)" class="text-xs" open>
            <summary class="cursor-pointer font-bold">{{ t('games.vault.whoHere') }}</summary>
            <div class="mt-1 flex max-h-20 flex-wrap gap-1 overflow-y-auto">
              <button v-for="c in candidates(chosenRoom).slice(0, 12)" :key="c.id" type="button" class="border-2 border-foreground/40 bg-background px-1.5 hover:border-primary" :data-candidate="c.id" @click="moveHere(c)">
                {{ placeIcon(c) }} {{ critterName(c) }}
                <span v-if="ROOM_TALENT[chosenRoom.kind]" class="font-mono">{{ TALENT_ICON[ROOM_TALENT[chosenRoom.kind]!] }}{{ talentOf(c, ROOM_TALENT[chosenRoom.kind]!) }}</span>
              </button>
            </div>
          </details>
        </template>
      </template>

      <template v-else-if="chosenCritter">
        <div class="flex flex-wrap items-baseline gap-x-2">
          <strong>{{ faceOf(chosenCritter) }} {{ critterName(chosenCritter) }}</strong>
          <span class="font-mono text-xs" data-health>{{ heartBar(chosenCritter.health) }}</span>
          <span class="text-xs text-muted-foreground">{{ placeOf(chosenCritter) }}</span>
          <button v-if="chosenCritter.room !== undefined && chosenCritter.room !== OUT && chosenCritter.down === undefined" type="button" class="ml-auto border-2 border-foreground/50 bg-background px-1.5 text-xs hover:border-primary" @click="sendToNap(chosenCritter)"><GameIcon name="sleep" /> {{ t('games.vault.toBed') }}</button>
          <button v-if="chosenCritter.room === OUT && chosenCritter.trip?.back === undefined" type="button" class="ml-auto border-2 border-foreground/50 bg-background px-1.5 text-xs hover:border-primary" @click="comeHome(chosenCritter)">↩ {{ t('games.vault.callBack') }}</button>
        </div>
        <div class="flex flex-wrap gap-2 font-mono text-xs" data-talents>
          <span v-for="talent in TALENTS" :key="talent" v-tooltip="t(`games.vault.talents.${talent}`)" :aria-label="t(`games.vault.talents.${talent}`)" :class="bestTalent(chosenCritter) === talent ? 'font-black text-primary' : ''">
            {{ TALENT_ICON[talent] }}{{ talentOf(chosenCritter, talent) }}
          </span>
          <span v-if="chosenCritter.hat">· {{ HAT_ICON[chosenCritter.hat] }} {{ t(`games.vault.hats.${chosenCritter.hat}`) }}</span>
          <span v-if="chosenCritter.sling">· 🪃 {{ t('games.vault.slingLevel', { n: chosenCritter.sling }) }}</span>
        </div>
        <div v-if="chosenCritter.room !== OUT" class="flex flex-wrap gap-1 text-xs">
          <button type="button" class="border-2 border-foreground/60 bg-background px-1.5 font-bold hover:border-primary disabled:opacity-40" :disabled="hud.stock.bandages < 1 || (chosenCritter.health >= 100 && chosenCritter.down === undefined)" data-bandage @click="healChosen(chosenCritter)">🩹 {{ t('games.vault.bandage') }} ({{ hud.stock.bandages }})</button>
          <button v-if="chosenCritter.down === undefined" type="button" class="border-2 border-foreground/60 bg-background px-1.5 font-bold hover:border-primary disabled:opacity-40" :disabled="hud.stock.slings < 1 || chosenCritter.sling >= MAX_SLING" data-arm @click="armChosen(chosenCritter)">🪃 {{ t('games.vault.arm') }} ({{ hud.stock.slings }})</button>
          <button v-if="chosenCritter.down === undefined" type="button" class="border-2 border-foreground/60 bg-background px-1.5 font-bold hover:border-primary disabled:opacity-40" :disabled="explorersNow.length >= MAX_OUT || chosenCritter.health < 30" data-send-out @click="sendTo(chosenCritter, OUT)">🌲 {{ t('games.vault.sendOut') }}</button>
          <button v-if="chosenCritter.down === undefined && game.floors < FLOORS && chosenCritter.room !== DIG" type="button" class="border-2 border-foreground/60 bg-background px-1.5 font-bold hover:border-primary disabled:opacity-40" :disabled="diggersNow.length >= MAX_DIGGERS" data-send-dig @click="sendTo(chosenCritter, DIG)">⛏️ {{ t('games.vault.sendDig') }}</button>
        </div>
        <p class="m-0 text-xs text-muted-foreground">{{ chosenCritter.down !== undefined ? t('games.vault.faintHint') : t('games.vault.sendHint') }}</p>
        <div v-if="hats.length && chosenCritter.room !== OUT" class="flex flex-wrap items-center gap-1 text-xs" data-hat-box>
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
    </div>
    </section>
  </div>
</template>
