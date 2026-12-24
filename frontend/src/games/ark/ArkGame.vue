<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { sfx } from '../audio'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import ArkShip from './ArkShip.vue'
import {
  answer, aim, buyItem, buyStuff, canJump, caught, COLUMNS, DT, evasion, flee, freePower, hullOf, jump, leave, newRun, nextSector, order, sellGun, SECTORS,
  setPower, step, storeOf, toggleGun, upgrade, upgradeReactor, FUEL_PRICE, MISSILE_PRICE, REPAIR_PRICE, type Fight, type Run,
} from './logic'
import { CREW, EVENT_ICON, MAX_REACTOR, reactorCost, SYSTEM_IDS, SYSTEMS, upgradeCost, WEAPON_SLOTS, WEAPONS, type SystemId, type WeaponId } from './ships'

/*
 * Ark Runner's page. On the map, the sector's beacons and the flare creeping in from the left; in a
 * fight, both ships in one picture with the shots flying between them, and under it the ark's
 * power, its guns and its crew. The clock runs in real time and stops at will (and at a fight's
 * start). The run is kept on the device after every step, and every few seconds in a fight.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const tk = (key: string, values?: Record<string, unknown>) => t(`games.ark.${key}`, values ?? {})
const keeper = useGameSave<Run>()
const restored = keeper.restored
const run = shallowRef<Run>(restored && restored.v === 1 ? restored : newRun(props.seed, props.level))
const held = useGamePaused()

const paused = ref(true)
const selectedCrew = ref<number>()
const aimingGun = ref<number>()
const showYard = ref(false)
let finished = false
let timer: number | undefined

function commit() {
  bump()
  keeper.save(run.value)
  const screen = run.value.screen
  if (screen.kind === 'over' && !finished) {
    finished = true
    sfx(screen.won ? 'win' : 'lose')
    timer = window.setTimeout(() => emit('finished', { outcome: screen.won ? 'WON' : 'LOST' }), 1800)
  }
}

/** Bumped on every change: the run is changed in place, so what is drawn from it reads this to stay fresh. */
const version = ref(0)
function bump() {
  version.value++
  triggerRef(run)
}
const fight = computed<Fight | undefined>(() => (version.value, run.value.screen.kind === 'fight' ? run.value.screen.fight : undefined))
const ship = computed(() => (version.value, run.value.ship))

// ---- the clock ----

let raf = 0
let last = 0
let spare = 0
let sinceSave = 0
let lastFx = 0
let lastShots = 0
function frame(now: number) {
  raf = requestAnimationFrame(frame)
  const ms = Math.min(250, last ? now - last : 0)
  last = now
  const current = fight.value
  if (!current || paused.value || held.value) return
  spare += ms
  let stepped = false
  while (spare >= DT * 1000) {
    spare -= DT * 1000
    step(run.value)
    stepped = true
    if (run.value.screen.kind !== 'fight') break
  }
  if (!stepped) return
  sounds(current)
  sinceSave += ms
  if (run.value.screen.kind !== 'fight' || sinceSave > 3000) {
    sinceSave = 0
    if (run.value.screen.kind !== 'fight') endOfFight()
    commit()
  } else bump()
}
function sounds(current: Fight) {
  const fresh = current.fx.filter(fx => fx.id > lastFx)
  for (const fx of fresh) {
    if (fx.kind === 'hit') sfx(fx.side === 'me' ? 'hurt' : 'boom')
    else if (fx.kind === 'shield') sfx('bounce')
    else if (fx.kind === 'miss') sfx('swing')
    else if (fx.kind === 'fire') sfx('fire')
    else if (fx.kind === 'death') sfx('kill')
  }
  if (fresh.length) lastFx = Math.max(...fresh.map(fx => fx.id))
  const fired = current.shots.filter(shot => shot.id > lastShots)
  if (fired.some(shot => shot.from === 'me')) sfx(fired.some(shot => WEAPONS[shot.weapon].missile) ? 'rocket' : 'shot')
  if (fired.length) lastShots = Math.max(...fired.map(shot => shot.id))
}
function endOfFight() {
  selectedCrew.value = undefined
  aimingGun.value = undefined
  paused.value = true
}
onMounted(() => {
  raf = requestAnimationFrame(frame)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.clearTimeout(timer)
  window.removeEventListener('keydown', onKey)
})
// A fight begins paused, so the captain can look before the shooting starts.
watch(
  () => run.value.screen.kind,
  kind => {
    if (kind !== 'fight') return
    paused.value = true
    lastFx = 0
    lastShots = 0
    sfx(fight.value?.foe.plan === 'warden' ? 'boss' : 'alarm')
  },
)
function togglePause() {
  if (!fight.value) return
  paused.value = !paused.value
  sfx('click')
}
function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  if (event.key === ' ' && fight.value) {
    event.preventDefault()
    togglePause()
  } else if (/^[1-4]$/.test(event.key) && fight.value) tapGun(Number(event.key) - 1)
  else if (event.key === 'Escape' && (selectedCrew.value !== undefined || aimingGun.value !== undefined)) {
    event.preventDefault()
    selectedCrew.value = undefined
    aimingGun.value = undefined
  }
}

// ---- the picture of a fight ----

const portrait = ref(typeof window !== 'undefined' && window.innerWidth < 720)
function measure() {
  portrait.value = window.innerWidth < 720
}
onMounted(() => window.addEventListener('resize', measure))
onBeforeUnmount(() => window.removeEventListener('resize', measure))

const sizeOf = (hull: ReturnType<typeof hullOf>) => ({ w: Math.max(...hull.rooms.map(room => room.x + room.w)), h: Math.max(...hull.rooms.map(room => room.y + room.h)) })
const layout = computed(() => {
  void version.value
  const foe = fight.value?.foe
  const mine = sizeOf(hullOf(ship.value))
  const theirs = foe ? sizeOf(hullOf(foe)) : { w: 5, h: 2 }
  if (portrait.value) {
    const tile = 34
    const width = 360
    return { tile, width, height: 420, me: { x: (width - mine.w * tile) / 2, y: 34 }, foe: { x: (width - theirs.w * tile) / 2, y: 260 + (4 - theirs.h) * tile * 0.5 } }
  }
  const tile = 34
  return { tile, width: 780, height: 230, me: { x: 40, y: 44 }, foe: { x: 420 + (9 - theirs.w) * tile * 0.5, y: 44 + (4 - theirs.h) * tile * 0.5 } }
})
function roomCentre(side: 'me' | 'foe', index: number) {
  const target = side === 'me' ? ship.value : fight.value!.foe
  const room = hullOf(target).rooms[index]
  const at = layout.value[side]
  if (!room) return { x: at.x, y: at.y }
  return { x: at.x + (room.x + room.w / 2) * layout.value.tile, y: at.y + (room.y + room.h / 2) * layout.value.tile }
}
const shotsDrawn = computed(() => {
  void version.value
  const current = fight.value
  if (!current) return []
  return current.shots.map(shot => {
    const weapon = WEAPONS[shot.weapon]
    const from = shot.from === 'me' ? 'me' : 'foe'
    const to = shot.from === 'me' ? 'foe' : 'me'
    const shooter = from === 'me' ? ship.value : current.foe
    const start = roomCentre(from, shooter.rooms.findIndex(room => room.system === 'weapons'))
    const end = roomCentre(to, shot.room)
    const k = Math.max(0, Math.min(1, 1 - shot.t / (weapon.beam ? 0.5 : 1.1)))
    return { id: shot.id, beam: !!weapon.beam, missile: !!weapon.missile, mine: shot.from === 'me', start, end, x: start.x + (end.x - start.x) * k, y: start.y + (end.y - start.y) * k, shown: shot.t <= (weapon.beam ? 0.5 : 1.1) }
  })
})
const myFx = computed(() => (version.value, fight.value?.fx.filter(fx => fx.side === 'me') ?? []))
const foeFx = computed(() => (version.value, fight.value?.fx.filter(fx => fx.side === 'foe') ?? []))
const targets = computed(() => {
  void version.value
  const marks: Record<number, number[]> = {}
  ship.value.guns.forEach((gun, index) => {
    if (gun.target !== undefined) (marks[gun.target] ??= []).push(index + 1)
  })
  return marks
})

function tapMyRoom(index: number) {
  if (selectedCrew.value === undefined) return
  if (order(ship.value, selectedCrew.value, index)) sfx('click')
  else sfx('wrong')
  bump()
}
function tapCrew(id: number) {
  selectedCrew.value = selectedCrew.value === id ? undefined : id
  aimingGun.value = undefined
  sfx('click')
}
function tapFoeRoom(index: number) {
  if (aimingGun.value === undefined) return
  aim(run.value, aimingGun.value, index)
  sfx('tick')
  aimingGun.value = undefined
  bump()
}
function tapGun(index: number) {
  const gun = ship.value.guns[index]
  if (!gun) return
  if (!gun.on && !toggleGun(ship.value, index)) {
    sfx('wrong')
    return
  }
  selectedCrew.value = undefined
  aimingGun.value = aimingGun.value === index ? undefined : index
  sfx('click')
  bump()
}
function powerGun(index: number) {
  if (toggleGun(ship.value, index)) sfx(ship.value.guns[index]!.on ? 'power' : 'click')
  else sfx('wrong')
  if (aimingGun.value === index && !ship.value.guns[index]!.on) aimingGun.value = undefined
  commitIfCalm()
}
function power(system: SystemId, delta: 1 | -1) {
  if (setPower(ship.value, system, delta)) sfx(delta > 0 ? 'power' : 'click')
  else sfx('wrong')
  commitIfCalm()
}
function commitIfCalm() {
  if (fight.value) bump()
  else commit()
}
function jumpAway() {
  if (flee(run.value)) {
    sfx('dash')
    endOfFight()
    commit()
  }
}

const systemsShown = computed(() => (version.value, SYSTEM_IDS.filter(id => ship.value.systems[id])))
const bars = (id: SystemId) => {
  const sys = ship.value.systems[id]!
  return Array.from({ length: sys.level }, (_, i) => (i >= sys.level - sys.damage ? 'broken' : i < sys.power ? 'on' : 'off'))
}
const free = computed(() => (version.value, freePower(ship.value)))
const crewRoomIcon = (room: number) => {
  const system = ship.value.rooms[room]?.system
  return system ? SYSTEMS[system].icon : '·'
}
const evade = computed(() => (version.value, Math.round(evasion(ship.value) * 100)))
const foeEvade = computed(() => (version.value, (fight.value ? Math.round(evasion(fight.value.foe) * 100) : 0)))

// ---- the map ----

const MAP_W = 640
const MAP_H = 300
/** The flare's edge: just past the last column it has reached, so every beacon in the red burns. */
const frontX = computed(() => (version.value, run.value.front < 0 ? 0 : (0.06 + ((Math.min(run.value.front, COLUMNS - 1) + 0.25) / (COLUMNS - 1)) * 0.88) * MAP_W))
const beaconsDrawn = computed(() =>
  run.value.beacons.map((beacon, index) => ({
    index,
    beacon,
    x: beacon.x * MAP_W,
    y: beacon.y * MAP_H,
    here: index === run.value.at,
    reach: canJump(run.value, index),
    burning: caught(run.value, index),
    icon:
      beacon.kind === 'store' ? '🛒' : beacon.kind === 'exit' ? '🚪' : beacon.kind === 'boss' ? '👑' : beacon.visited ? (beacon.kind === 'event' && beacon.event ? EVENT_ICON[beacon.event] : '') : '?',
  })),
)
const links = computed(() => {
  const seen = new Set<string>()
  const lines: { a: number; b: number; reach: boolean }[] = []
  run.value.beacons.forEach((beacon, a) => {
    for (const b of beacon.links) {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      if (seen.has(key)) continue
      seen.add(key)
      lines.push({ a, b, reach: (a === run.value.at && canJump(run.value, b)) || (b === run.value.at && canJump(run.value, a)) })
    }
  })
  return lines
})
function tapBeacon(index: number) {
  if (!canJump(run.value, index)) return
  jump(run.value, index)
  showYard.value = false
  const screen = run.value.screen
  sfx(screen.kind === 'map' && screen.scorched ? 'fire' : 'dash')
  commit()
}
function onwards() {
  if (nextSector(run.value)) {
    sfx('power')
    commit()
  }
}
const atExit = computed(() => run.value.screen.kind === 'map' && run.value.beacons[run.value.at]!.kind === 'exit')

// ---- rooms of the run ----

function choose(first: boolean) {
  answer(run.value, first)
  sfx('click')
  commit()
}
function done() {
  leave(run.value)
  sfx('click')
  commit()
}
function buy(what: 'fuel' | 'missiles' | 'repair') {
  sfx(buyStuff(run.value, what) ? 'coin' : 'wrong')
  commit()
}
function buyAt(index: number) {
  sfx(buyItem(run.value, index) ? 'item' : 'wrong')
  commit()
}
function sell(index: number) {
  sfx(sellGun(run.value, index) ? 'coin' : 'wrong')
  commit()
}
function raise(system: SystemId) {
  sfx(upgrade(run.value, system) ? 'power' : 'wrong')
  commit()
}
function raiseReactor() {
  sfx(upgradeReactor(run.value) ? 'power' : 'wrong')
  commit()
}
const store = computed(() => storeOf(run.value))
const weaponLine = (id: WeaponId) => {
  const weapon = WEAPONS[id]
  return `${weapon.shots}×${weapon.damage} · ${weapon.charge}s · ⚡${weapon.power}`
}
const weaponNote = (id: WeaponId) => (WEAPONS[id].missile ? tk('missileNote') : WEAPONS[id].beam ? tk('beamNote') : '')
const eventDone = computed(() => (run.value.screen.kind === 'event' ? run.value.screen.done : undefined))
const deltas = (values: { scrap?: number; fuel?: number; missiles?: number; hull?: number }) =>
  [
    values.scrap ? `⚙️ ${values.scrap > 0 ? '+' : ''}${values.scrap}` : '',
    values.fuel ? `⛽ ${values.fuel > 0 ? '+' : ''}${values.fuel}` : '',
    values.missiles ? `🚀 ${values.missiles > 0 ? '+' : ''}${values.missiles}` : '',
    values.hull ? `❤️ ${values.hull > 0 ? '+' : ''}${values.hull}` : '',
  ].filter(Boolean)
</script>

<template>
  <div class="mx-auto grid w-full max-w-5xl content-start gap-2 p-2" data-ark>
    <!-- The run's figures. -->
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-2 border-foreground/80 bg-card px-2 py-1 font-mono text-xs font-black shadow-[3px_3px_0_var(--hard-shadow)]">
      <span class="flex items-center gap-1" data-hull v-tooltip="tk('hull')">
        <GameIcon name="heart" />
        <span class="relative inline-block h-3 w-24 border border-foreground/70 bg-background">
          <span class="absolute inset-y-0 left-0" :class="ship.hp / ship.maxHp > 0.35 ? 'bg-[#46c46e]' : 'bg-[#e5484d]'" :style="{ width: `${Math.max(0, ship.hp / ship.maxHp) * 100}%` }" />
        </span>
        {{ Math.max(0, ship.hp) }}/{{ ship.maxHp }}
      </span>
      <span data-fuel v-tooltip="tk('fuel')" :class="{ 'text-[#e5484d]': run.fuel <= 2 }"><GameIcon name="fuel" /> {{ run.fuel }}</span>
      <span data-missiles v-tooltip="tk('missiles')">🚀 {{ run.missiles }}</span>
      <span data-scrap v-tooltip="tk('scrap')"><GameIcon name="gear" /> {{ run.scrap }}</span>
      <span>🌌 {{ tk('sector', { sector: run.sector, sectors: SECTORS }) }}</span>
      <button v-if="!fight && run.screen.kind !== 'over'" type="button" class="ml-auto border-2 border-foreground/70 bg-background px-2 py-0.5" data-yard @click="showYard = !showYard"><GameIcon name="wrench" /> {{ tk('yard') }}</button>
    </div>

    <!-- The shipyard: raise systems and the reactor for scrap, anywhere but in a fight. -->
    <div v-if="showYard && !fight && run.screen.kind !== 'over'" class="grid gap-2 border-2 border-dashed border-foreground/40 bg-card p-2" data-yard-panel>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
        <div v-for="id in systemsShown" :key="id" class="grid gap-1 border border-foreground/30 p-1.5 text-xs">
          <span class="font-bold">{{ SYSTEMS[id].icon }} {{ tk(`systems.${id}`) }}</span>
          <span class="flex gap-0.5"><span v-for="n in SYSTEMS[id].max" :key="n" class="h-2.5 w-2.5 border border-foreground/60" :class="n <= ship.systems[id]!.level ? 'bg-[#46c46e]' : ''" /></span>
          <button
            v-if="ship.systems[id]!.level < SYSTEMS[id].max"
            type="button"
            class="border-2 border-foreground/70 bg-background px-1 py-0.5 font-bold disabled:opacity-40"
            :disabled="run.scrap < upgradeCost(id, ship.systems[id]!.level)"
            :data-upgrade="id"
            @click="raise(id)"
          >⬆️ <GameIcon name="gear" /> {{ upgradeCost(id, ship.systems[id]!.level) }}</button>
          <span v-else class="text-muted-foreground">{{ tk('maxed') }}</span>
        </div>
        <div class="grid gap-1 border border-foreground/30 p-1.5 text-xs">
          <span class="font-bold"><GameIcon name="bolt" /> {{ tk('reactor') }} {{ ship.reactor }}</span>
          <span class="text-muted-foreground">{{ tk('reactorHint') }}</span>
          <button v-if="ship.reactor < MAX_REACTOR" type="button" class="border-2 border-foreground/70 bg-background px-1 py-0.5 font-bold disabled:opacity-40" :disabled="run.scrap < reactorCost(ship.reactor)" data-upgrade-reactor @click="raiseReactor">⬆️ <GameIcon name="gear" /> {{ reactorCost(ship.reactor) }}</button>
        </div>
      </div>
      <p class="m-0 text-xs text-muted-foreground">{{ tk('systemsHint') }}</p>
    </div>

    <!-- The sector map. -->
    <div v-if="run.screen.kind === 'map'" class="grid gap-2" data-map>
      <svg :viewBox="`0 0 ${MAP_W} ${MAP_H}`" class="w-full border-2 border-foreground/80 bg-[#0b1020] shadow-[3px_3px_0_var(--hard-shadow)]">
        <defs>
          <linearGradient id="ark-front" x1="0" x2="1">
            <stop offset="0" stop-color="#ff5a1f" stop-opacity="0.75" />
            <stop offset="0.85" stop-color="#ff8a3d" stop-opacity="0.35" />
            <stop offset="1" stop-color="#ffb347" stop-opacity="0" />
          </linearGradient>
        </defs>
        <circle v-for="n in 40" :key="`s${n}`" :cx="(n * 157) % MAP_W" :cy="(n * 89) % MAP_H" :r="n % 5 === 0 ? 1.4 : 0.7" fill="#c9d6ff" opacity="0.5" />
        <rect v-if="frontX > 0" x="0" y="0" :width="frontX + 24" :height="MAP_H" fill="url(#ark-front)" class="front" data-front />
        <line v-for="line in links" :key="`${line.a}-${line.b}`" :x1="beaconsDrawn[line.a]!.x" :y1="beaconsDrawn[line.a]!.y" :x2="beaconsDrawn[line.b]!.x" :y2="beaconsDrawn[line.b]!.y" :stroke="line.reach ? '#ffd23f' : '#4a5677'" :stroke-width="line.reach ? 2.5 : 1.5" :stroke-dasharray="line.reach ? '' : '4 4'" />
        <g v-for="b in beaconsDrawn" :key="b.index" :data-beacon="b.index" :data-kind="b.beacon.kind" :class="{ reach: b.reach }" @click="tapBeacon(b.index)">
          <circle :cx="b.x" :cy="b.y" :r="b.reach ? 16 : 12" :fill="b.burning ? '#7a2a14' : b.beacon.visited ? '#27314a' : '#34416a'" :stroke="b.here ? '#46c46e' : b.reach ? '#ffd23f' : '#6a7aa8'" :stroke-width="b.here || b.reach ? 3 : 1.5" />
          <text :x="b.x" :y="b.y + 5" text-anchor="middle" font-size="14" :fill="b.icon === '?' ? '#c9d6ff' : undefined" font-weight="900" pointer-events="none">{{ b.icon }}</text>
          <text v-if="b.here" :x="b.x" :y="b.y - 20" text-anchor="middle" font-size="18" pointer-events="none">🛸</text>
        </g>
        <text v-if="run.screen.scorched" :x="beaconsDrawn[run.at]!.x" :y="beaconsDrawn[run.at]!.y + 34" text-anchor="middle" font-size="16" class="scorch" font-weight="900" fill="#ff8a3d">🔥 −{{ run.screen.scorched }}</text>
      </svg>
      <p class="m-0 text-xs text-muted-foreground">{{ tk('mapHint') }}</p>
      <button v-if="atExit" type="button" class="justify-self-center border-2 border-foreground bg-primary px-5 py-2 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-next-sector @click="onwards">🚀 {{ tk('next') }}</button>
    </div>

    <!-- A fight. -->
    <template v-else-if="fight">
      <div class="relative border-2 border-foreground/80 bg-[#0b1020] shadow-[3px_3px_0_var(--hard-shadow)]" data-fight>
        <svg :viewBox="`0 0 ${layout.width} ${layout.height}`" class="block max-h-[55vh] w-full">
          <circle v-for="n in 30" :key="`s${n}`" :cx="(n * 211) % layout.width" :cy="(n * 97) % layout.height" r="0.8" fill="#c9d6ff" opacity="0.45" />
          <ArkShip :ship="ship" :version="version" side="me" :x="layout.me.x" :y="layout.me.y" :tile="layout.tile" :fx="myFx" :selected="selectedCrew" @room="tapMyRoom" @crew="tapCrew" />
          <ArkShip :ship="fight.foe" :version="version" side="foe" :x="layout.foe.x" :y="layout.foe.y" :tile="layout.tile" :fx="foeFx" :targets="targets" :aiming="aimingGun !== undefined" @room="tapFoeRoom" />
          <template v-for="shot in shotsDrawn" :key="shot.id">
            <line v-if="shot.beam && shot.shown" :x1="shot.start.x" :y1="shot.start.y" :x2="shot.end.x" :y2="shot.end.y" :stroke="shot.mine ? '#7dff9a' : '#ff6a6a'" stroke-width="3" opacity="0.8" />
            <circle v-else-if="shot.shown" :cx="shot.x" :cy="shot.y" :r="shot.missile ? 5 : 3.5" :fill="shot.missile ? '#ffb347' : shot.mine ? '#7dff9a' : '#ff6a6a'" />
          </template>
        </svg>
        <div class="pointer-events-none absolute right-1 grid justify-items-end gap-0.5 font-mono text-[10px] font-black text-[#e6ecff] sm:text-xs" :class="portrait ? 'top-[46%]' : 'top-1'" data-foe-status>
          <span>{{ tk(`foes.${fight.foe.plan}`) }}</span>
          <span class="flex items-center gap-1">
            <GameIcon name="heart" />
            <span class="relative inline-block h-2.5 w-20 border border-[#e6ecff]/70">
              <span class="absolute inset-y-0 left-0 bg-[#e5484d]" :style="{ width: `${Math.max(0, fight.foe.hp / fight.foe.maxHp) * 100}%` }" />
            </span>
            {{ Math.max(0, fight.foe.hp) }}
          </span>
          <span><GameIcon name="shield" /> {{ fight.foe.layers }} · ↯ {{ foeEvade }}%</span>
          <span v-if="fight.foe.fleeing" class="text-[#ffb347]">🏃 {{ tk('fleeing') }} {{ Math.round(fight.foe.ftl * 100) }}%</span>
        </div>
        <div class="pointer-events-none absolute top-1 left-1 font-mono text-[10px] font-black text-[#e6ecff] sm:text-xs" data-my-status>
          <GameIcon name="shield" /> {{ ship.layers }} · ↯ {{ evade }}%
        </div>
        <button v-if="paused" type="button" class="absolute inset-x-0 bottom-1 mx-auto w-fit border-2 border-foreground bg-[#ffd23f] px-3 py-1 font-black text-[#0b0f16] shadow-[2px_2px_0_var(--hard-shadow)]" data-resume @click="togglePause">▶ {{ fight.time === 0 ? tk('engage') : tk('resume') }}</button>
      </div>

      <p class="m-0 min-h-4 text-center text-xs font-bold text-primary" data-hint>
        <template v-if="aimingGun !== undefined">{{ tk('aimHint', { weapon: tk(`weapons.${ship.guns[aimingGun]!.id}`) }) }}</template>
        <template v-else-if="selectedCrew !== undefined">{{ tk('crewHint', { name: ship.crew.find(each => each.id === selectedCrew)?.name ?? '' }) }}</template>
        <template v-else-if="paused">{{ tk('pausedHint') }}</template>
      </p>

      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="border-2 border-foreground bg-card px-3 py-1 font-black shadow-[2px_2px_0_var(--hard-shadow)]" data-pause @click="togglePause"><GameIcon :name="paused ? 'play' : 'pause'" /> {{ paused ? tk('resume') : tk('pause') }}</button>
        <span class="flex items-center gap-1 font-mono text-xs font-black" data-ftl>
          🌀
          <span class="relative inline-block h-3 w-24 border border-foreground/70 bg-background">
            <span class="absolute inset-y-0 left-0 bg-[#2f9bff]" :style="{ width: `${ship.ftl * 100}%` }" />
          </span>
        </span>
        <button type="button" class="border-2 border-foreground bg-[#2f9bff] px-3 py-1 font-black text-white shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="ship.ftl < 1 || fight.foe.plan === 'warden'" data-flee @click="jumpAway">{{ tk('jumpAway') }}</button>
      </div>

      <!-- Power: a column of bars a system, the reactor's free bars beside. -->
      <div class="flex flex-wrap items-end gap-2 border-2 border-foreground/60 bg-card p-1.5" data-power>
        <div class="grid justify-items-center gap-0.5 text-[10px] font-black" data-reactor>
          <span class="flex flex-col-reverse gap-0.5"><span v-for="n in ship.reactor" :key="n" class="h-1.5 w-5 border border-foreground/60" :class="n <= free ? 'bg-[#46c46e]' : 'bg-foreground/25'" /></span>
          <span><GameIcon name="bolt" />{{ free }}</span>
        </div>
        <div v-for="id in systemsShown" :key="id" class="grid justify-items-center gap-0.5" :data-system="id">
          <button v-if="id !== 'weapons'" type="button" class="h-5 w-7 border border-foreground/60 bg-background text-[10px] leading-none" :data-up="id" @click="power(id, 1)">▲</button>
          <span class="flex flex-col-reverse gap-0.5">
            <span v-for="(bar, n) in bars(id)" :key="n" class="h-2 w-6 border border-foreground/60" :class="{ 'bg-[#46c46e]': bar === 'on', 'bg-[#e5484d]': bar === 'broken' }" />
          </span>
          <button v-if="id !== 'weapons'" type="button" class="h-5 w-7 border border-foreground/60 bg-background text-[10px] leading-none" :data-down="id" @click="power(id, -1)">▼</button>
          <span class="text-base leading-none" v-tooltip="tk(`systems.${id}`)">{{ SYSTEMS[id].icon }}</span>
        </div>
      </div>

      <!-- Guns: tap to aim (powering it if off), ⏻ to cut its power. -->
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" data-guns>
        <div v-for="(gun, index) in ship.guns" :key="index" class="gun relative grid gap-1 border-2 bg-card p-1.5 text-xs" :class="{ on: gun.on, aiming: aimingGun === index }" :data-gun="index">
          <button type="button" class="grid gap-0.5 text-left" :data-aim="index" @click="tapGun(index)">
            <span class="font-bold">{{ index + 1 }} · {{ WEAPONS[gun.id].icon }} {{ tk(`weapons.${gun.id}`) }}</span>
            <span class="font-mono text-[10px] text-muted-foreground">{{ weaponLine(gun.id) }}<template v-if="WEAPONS[gun.id].missile"> · 🚀{{ run.missiles }}</template></span>
            <span class="relative block h-2 border border-foreground/60 bg-background">
              <span class="absolute inset-y-0 left-0" :class="gun.charge >= WEAPONS[gun.id].charge ? 'bg-[#ffd23f]' : 'bg-[#46c46e]'" :style="{ width: `${(gun.charge / WEAPONS[gun.id].charge) * 100}%` }" />
            </span>
          </button>
          <button type="button" class="absolute top-1 right-1 size-6 border border-foreground/60 text-xs" :class="gun.on ? 'bg-[#46c46e]' : 'bg-background'" :data-gun-power="index" v-tooltip="tk('gunPower')" @click="powerGun(index)">⏻</button>
        </div>
      </div>

      <!-- Crew: tap one, then a room of the ark. -->
      <div class="flex flex-wrap gap-1.5" data-crew-list>
        <button
          v-for="each in ship.crew"
          :key="each.id"
          type="button"
          class="flex items-center gap-1 border-2 bg-card px-1.5 py-0.5 text-xs"
          :class="selectedCrew === each.id ? 'border-[#ffd23f]' : 'border-foreground/50'"
          :data-crew-chip="each.id"
          @click="tapCrew(each.id)"
        >
          <span class="size-3 rounded-full border border-foreground" :style="{ background: CREW[each.kind].color }" />
          <strong>{{ each.name }}</strong>
          <span class="relative inline-block h-1.5 w-8 border border-foreground/60"><span class="absolute inset-y-0 left-0 bg-[#46c46e]" :style="{ width: `${Math.max(0, each.hp / CREW[each.kind].hp) * 100}%` }" /></span>
          <span>{{ crewRoomIcon(each.path.at(-1) ?? each.room) }}</span>
        </button>
      </div>
    </template>

    <!-- Something met between the stars. -->
    <div v-else-if="run.screen.kind === 'event'" class="grid justify-items-center gap-3 text-center" data-event>
      <span class="text-5xl">{{ EVENT_ICON[run.screen.event] }}</span>
      <p class="m-0 max-w-lg text-sm">{{ tk(`events.${run.screen.event}.text`) }}</p>
      <div v-if="!eventDone" class="flex flex-wrap justify-center gap-2">
        <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-choice="0" @click="choose(true)">{{ tk(`events.${run.screen.event}.a`) }}</button>
        <button type="button" class="border-2 border-foreground/60 bg-card px-4 py-1.5 font-bold" data-choice="1" @click="choose(false)">{{ tk(`events.${run.screen.event}.b`) }}</button>
      </div>
      <template v-else>
        <strong>{{ tk(`outcomes.${eventDone.key}`, { name: eventDone.name ?? '' }) }}</strong>
        <span class="flex flex-wrap justify-center gap-2 font-mono text-sm font-black">
          <span v-for="each in deltas(eventDone)" :key="each" class="border-2 border-foreground/60 bg-card px-2">{{ each }}</span>
          <span v-if="eventDone.crew" class="border-2 border-foreground/60 bg-card px-2"><GameIcon name="person" /> {{ eventDone.name }} ({{ tk(`kinds.${eventDone.crew}.name`) }})</span>
          <span v-if="eventDone.weapon" class="border-2 border-foreground/60 bg-card px-2">{{ WEAPONS[eventDone.weapon].icon }} {{ tk(`weapons.${eventDone.weapon}`) }}</span>
        </span>
        <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-leave @click="done">{{ tk('onwards') }}</button>
      </template>
    </div>

    <!-- After a fight. -->
    <div v-else-if="run.screen.kind === 'reward'" class="grid justify-items-center gap-3 py-2 text-center" data-reward>
      <span class="text-5xl">{{ run.screen.reward.how === 'escaped' ? '💨' : '' }}<GameIcon v-if="run.screen.reward.how !== 'escaped'" name="trophy" /></span>
      <strong>{{ tk(`rewards.${run.screen.reward.how}`) }}</strong>
      <span class="flex flex-wrap justify-center gap-2 font-mono text-sm font-black">
        <span v-for="each in deltas(run.screen.reward)" :key="each" class="border-2 border-foreground/60 bg-card px-2">{{ each }}</span>
        <span v-if="run.screen.reward.weapon" class="border-2 border-foreground/60 bg-card px-2">{{ WEAPONS[run.screen.reward.weapon].icon }} {{ tk(`weapons.${run.screen.reward.weapon}`) }}</span>
      </span>
      <button type="button" class="border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-leave @click="done">{{ tk('onwards') }}</button>
    </div>

    <!-- A store. -->
    <div v-else-if="run.screen.kind === 'store' && store" class="grid gap-3" data-store>
      <div class="flex flex-wrap justify-center gap-2">
        <button type="button" class="border-2 border-foreground/70 bg-card px-3 py-1.5 text-sm font-bold disabled:opacity-40" :disabled="run.scrap < FUEL_PRICE" data-buy="fuel" @click="buy('fuel')"><GameIcon name="fuel" /> +1 · <GameIcon name="gear" /> {{ FUEL_PRICE }}</button>
        <button type="button" class="border-2 border-foreground/70 bg-card px-3 py-1.5 text-sm font-bold disabled:opacity-40" :disabled="run.scrap < MISSILE_PRICE" data-buy="missiles" @click="buy('missiles')">🚀 +1 · <GameIcon name="gear" /> {{ MISSILE_PRICE }}</button>
        <button type="button" class="border-2 border-foreground/70 bg-card px-3 py-1.5 text-sm font-bold disabled:opacity-40" :disabled="run.scrap < REPAIR_PRICE || ship.hp >= ship.maxHp" data-buy="repair" @click="buy('repair')"><GameIcon name="heart" /> +1 · <GameIcon name="gear" /> {{ REPAIR_PRICE }}</button>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          v-for="(item, index) in store.items"
          :key="index"
          type="button"
          class="grid gap-1 border-2 border-foreground/60 bg-card p-2 text-left text-xs disabled:opacity-40"
          :disabled="item.sold || run.scrap < item.price || (item.kind === 'weapon' && ship.guns.length >= WEAPON_SLOTS)"
          :data-item="index"
          @click="buyAt(index)"
        >
          <template v-if="item.kind === 'weapon'">
            <strong>{{ WEAPONS[item.id].icon }} {{ tk(`weapons.${item.id}`) }}</strong>
            <span class="font-mono text-[10px]">{{ weaponLine(item.id) }}</span>
            <span v-if="weaponNote(item.id)" class="text-[10px] text-muted-foreground">{{ weaponNote(item.id) }}</span>
          </template>
          <template v-else>
            <strong class="flex items-center gap-1"><span class="size-3 rounded-full border border-foreground" :style="{ background: CREW[item.crew].color }" /> {{ tk(`kinds.${item.crew}.name`) }}</strong>
            <span class="text-[10px] text-muted-foreground">{{ tk(`kinds.${item.crew}.text`) }}</span>
          </template>
          <span class="font-mono font-black"><template v-if="item.sold">{{ tk('sold') }}</template><template v-else><GameIcon name="gear" /> {{ item.price }}</template></span>
        </button>
      </div>
      <div class="flex flex-wrap items-center justify-center gap-2 text-xs">
        <span class="font-bold">{{ tk('yourGuns') }}</span>
        <button v-for="(gun, index) in ship.guns" :key="index" type="button" class="border-2 border-foreground/50 bg-card px-2 py-1 disabled:opacity-40" :disabled="ship.guns.length <= 1" :data-sell="index" @click="sell(index)">
          {{ WEAPONS[gun.id].icon }} {{ tk('sell') }} · <GameIcon name="gear" /> {{ Math.round(WEAPONS[gun.id].price / 2) }}
        </button>
      </div>
      <button type="button" class="justify-self-center border-2 border-foreground bg-primary px-4 py-1.5 font-black text-primary-foreground" data-leave @click="done">{{ tk('leave') }}</button>
    </div>

    <div v-else-if="run.screen.kind === 'over'" class="grid justify-items-center gap-2 py-6 text-center" data-over>
      <span class="text-5xl">{{ run.screen.won ? '🌱' : '💥' }}</span>
      <strong class="text-lg">{{ run.screen.won ? tk('victory') : tk('lost', { sector: run.sector }) }}</strong>
    </div>
  </div>
</template>

<style scoped>
.gun { border-color: rgb(127 127 127 / 0.5); }
.gun.on { border-color: var(--foreground); box-shadow: 2px 2px 0 var(--hard-shadow); }
.gun.aiming { border-color: #ffd23f; animation: pulse 700ms ease-in-out infinite alternate; }
.reach { cursor: pointer; }
.reach circle { animation: pulse 900ms ease-in-out infinite alternate; }
.front { animation: creep 3s ease-in-out infinite alternate; }
.scorch { animation: rise 1.6s ease-out forwards; }
@keyframes pulse { to { opacity: 0.75; } }
@keyframes creep { to { opacity: 0.8; } }
@keyframes rise { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-20px); } }
@media (prefers-reduced-motion: reduce) { .gun.aiming, .reach circle, .front, .scorch { animation: none; } }
</style>
