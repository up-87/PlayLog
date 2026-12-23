<script setup lang="ts">
import { computed } from 'vue'
import { capacity, goal, hullOf, type Fx, type Ship } from './logic'
import { CREW, SYSTEMS } from './ships'

/*
 * One ship, drawn in the fight's picture: its hull, rooms tinted red as their air runs out, each
 * system's sign (dim when broken), fires and breaches, the crew as round tokens walking from room
 * to room, the shield bubble with a ring a layer, and what just hit it.
 */
const props = defineProps<{
  ship: Ship
  /** Where the ship's top left corner sits, and the size of a tile. */
  x: number
  y: number
  tile: number
  side: 'me' | 'foe'
  fx: Fx[]
  selected?: number
  /** Per room, the numbers of the guns aimed at it. */
  targets?: Record<number, number[]>
  aiming?: boolean
  /** Bumped whenever the ship changed in place. */
  version?: number
}>()
const emit = defineEmits<{ room: [index: number]; crew: [id: number] }>()

const plan = computed(() => hullOf(props.ship))
const size = computed(() => {
  const rooms = plan.value.rooms
  return { w: Math.max(...rooms.map(room => room.x + room.w)), h: Math.max(...rooms.map(room => room.y + room.h)) }
})
const T = computed(() => props.tile)
const rect = (index: number) => {
  const room = plan.value.rooms[index]!
  return { x: props.x + room.x * T.value, y: props.y + room.y * T.value, w: room.w * T.value, h: room.h * T.value }
}
const centre = (index: number) => {
  const r = rect(index)
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}
/** The spot of the [slot]th tile of a room, for a crew member standing there. */
function tileAt(index: number, slot: number) {
  const room = plan.value.rooms[index]!
  const at = slot % (room.w * room.h)
  return { x: props.x + (room.x + (at % room.w) + 0.5) * T.value, y: props.y + (room.y + Math.floor(at / room.w) + 0.5) * T.value }
}

const doors = computed(() =>
  plan.value.doors.map(([a, b]) => {
    const p = plan.value.rooms[a]!
    const q = plan.value.rooms[b]!
    // The shared wall: vertical when one room ends where the other begins sideways.
    if (p.x + p.w === q.x || q.x + q.w === p.x) {
      const wx = p.x + p.w === q.x ? q.x : p.x
      const top = Math.max(p.y, q.y)
      const bottom = Math.min(p.y + p.h, q.y + q.h)
      return { x: props.x + wx * T.value - 2, y: props.y + ((top + bottom) / 2) * T.value - T.value * 0.2, w: 4, h: T.value * 0.4 }
    }
    const wy = p.y + p.h === q.y ? q.y : p.y
    const left = Math.max(p.x, q.x)
    const right = Math.min(p.x + p.w, q.x + q.w)
    return { x: props.x + ((left + right) / 2) * T.value - T.value * 0.2, y: props.y + wy * T.value - 2, w: T.value * 0.4, h: 4 }
  }),
)

const crewSpots = computed(() => {
  void props.version
  const counts = new Map<number, number>()
  return props.ship.crew.map(each => {
    if (each.path.length) {
      const from = centre(each.room)
      const to = centre(each.path[0]!)
      const k = Math.min(1, each.step)
      return { each, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }
    }
    const slot = counts.get(each.room) ?? 0
    counts.set(each.room, slot + 1)
    return { each, ...tileAt(each.room, slot) }
  })
})

const hull = computed(() => {
  const pad = T.value * 0.35
  return { x: props.x - pad, y: props.y - pad, w: size.value.w * T.value + pad * 2, h: size.value.h * T.value + pad * 2 }
})
const colour = computed(() => (props.ship.plan === 'ark' ? '#5fa86f' : '#c0563f'))
const airTint = (o2: number) => (o2 >= 60 ? 'transparent' : `rgba(229, 72, 77, ${((60 - o2) / 60) * 0.55})`)
const sysState = (index: number) => {
  const system = props.ship.rooms[index]!.system
  if (!system) return undefined
  const sys = props.ship.systems[system]!
  return { icon: SYSTEMS[system].icon, broken: capacity(sys) === 0, hurt: sys.damage > 0 }
}
const fxAt = (index: number) => props.fx.filter(fx => fx.room === index)
const fxText = (fx: Fx) => (fx.kind === 'hit' ? `−${fx.amount}` : fx.kind === 'miss' ? '✗' : fx.kind === 'death' ? '💀' : fx.kind === 'fire' ? '🔥' : fx.kind === 'breach' ? '🕳️' : '')
const shieldFlash = computed(() => props.fx.some(fx => fx.kind === 'shield' && fx.age < 0.35))
</script>

<template>
  <g :data-ship="side">
    <!-- The shield bubble: one ring a layer. -->
    <ellipse
      v-for="layer in ship.layers"
      :key="`l${layer}`"
      :cx="hull.x + hull.w / 2"
      :cy="hull.y + hull.h / 2"
      :rx="hull.w / 2 + 10 + layer * 6"
      :ry="hull.h / 2 + 10 + layer * 6"
      class="shield"
      :class="{ flash: shieldFlash }"
    />
    <path
      :d="side === 'me'
        ? `M${hull.x + 6} ${hull.y} H${hull.x + hull.w - 4} Q${hull.x + hull.w + T * 0.9} ${hull.y + hull.h / 2} ${hull.x + hull.w - 4} ${hull.y + hull.h} H${hull.x + 6} Q${hull.x - 4} ${hull.y + hull.h / 2} ${hull.x + 6} ${hull.y} Z`
        : `M${hull.x + 4} ${hull.y} H${hull.x + hull.w - 6} Q${hull.x + hull.w + 4} ${hull.y + hull.h / 2} ${hull.x + hull.w - 6} ${hull.y + hull.h} H${hull.x + 4} Q${hull.x - T * 0.9} ${hull.y + hull.h / 2} ${hull.x + 4} ${hull.y} Z`"
      :fill="`color-mix(in srgb, ${colour} 30%, #1b2230)`"
      :stroke="colour"
      stroke-width="3"
    />
    <g v-for="(room, index) in ship.rooms" :key="index" :data-room="index" :class="{ aimable: aiming }" @click="emit('room', index)">
      <rect :x="rect(index).x" :y="rect(index).y" :width="rect(index).w" :height="rect(index).h" class="room" :class="{ pick: aiming }" />
      <rect :x="rect(index).x" :y="rect(index).y" :width="rect(index).w" :height="rect(index).h" :fill="airTint(room.o2)" pointer-events="none" />
      <text v-if="sysState(index)" :x="centre(index).x" :y="centre(index).y + T * 0.24" :font-size="T * 0.7" text-anchor="middle" class="sys" :class="{ hurt: sysState(index)!.hurt, broken: sysState(index)!.broken }">{{ sysState(index)!.icon }}</text>
      <g v-if="sysState(index)?.hurt" pointer-events="none">
        <path :d="`M${rect(index).x + 4} ${rect(index).y + rect(index).h - 4} l${T * 0.25} ${-T * 0.3} l${T * 0.1} ${T * 0.15} l${T * 0.25} ${-T * 0.3}`" stroke="#ffd23f" stroke-width="2" fill="none" />
      </g>
      <text v-if="room.fire > 0" :x="centre(index).x" :y="centre(index).y + T * 0.15" :font-size="T * (0.4 + room.fire * 0.25)" text-anchor="middle" class="fire" pointer-events="none">🔥</text>
      <circle v-if="room.breach" :cx="rect(index).x + rect(index).w - T * 0.3" :cy="rect(index).y + rect(index).h - T * 0.3" :r="T * 0.16" fill="#05070b" stroke="#9aa4b4" stroke-dasharray="3 2" pointer-events="none" />
      <rect v-if="room.fix > 0" :x="rect(index).x + 2" :y="rect(index).y + rect(index).h - 5" :width="(rect(index).w - 4) * room.fix" height="3" fill="#ffd23f" pointer-events="none" />
      <g v-if="targets?.[index]?.length" pointer-events="none">
        <circle :cx="centre(index).x" :cy="centre(index).y" :r="T * 0.34" fill="none" stroke="#ffd23f" stroke-width="2" />
        <line :x1="centre(index).x - T * 0.45" :x2="centre(index).x + T * 0.45" :y1="centre(index).y" :y2="centre(index).y" stroke="#ffd23f" stroke-width="1.5" />
        <line :y1="centre(index).y - T * 0.45" :y2="centre(index).y + T * 0.45" :x1="centre(index).x" :x2="centre(index).x" stroke="#ffd23f" stroke-width="1.5" />
        <text :x="centre(index).x + T * 0.3" :y="centre(index).y - T * 0.28" :font-size="T * 0.28" class="mark">{{ targets[index]!.join('') }}</text>
      </g>
      <text v-for="fx in fxAt(index)" :key="fx.id" :x="centre(index).x" :y="centre(index).y - fx.age * 18" :font-size="T * 0.42" text-anchor="middle" class="fx" :class="fx.kind" :opacity="1 - fx.age / 1.4" pointer-events="none">{{ fxText(fx) }}</text>
    </g>
    <rect v-for="(door, index) in doors" :key="`d${index}`" :x="door.x" :y="door.y" :width="door.w" :height="door.h" fill="#e0a85a" pointer-events="none" />
    <g v-for="{ each, x: cx, y: cy } in crewSpots" :key="each.id" :data-crew="side === 'me' ? each.id : undefined" class="crew" :class="{ mine: side === 'me' }" @click.stop="side === 'me' ? emit('crew', each.id) : emit('room', goal(each))">
      <circle :cx="cx" :cy="cy" :r="T * 0.3" :fill="CREW[each.kind].color" :stroke="selected === each.id ? '#ffd23f' : '#0b0f16'" :stroke-width="selected === each.id ? 3 : 1.5" />
      <circle :cx="cx - T * 0.1" :cy="cy - T * 0.05" :r="T * 0.05" fill="#0b0f16" />
      <circle :cx="cx + T * 0.1" :cy="cy - T * 0.05" :r="T * 0.05" fill="#0b0f16" />
      <rect :x="cx - T * 0.3" :y="cy + T * 0.34" :width="T * 0.6" height="3" fill="#0b0f16" />
      <rect :x="cx - T * 0.3" :y="cy + T * 0.34" :width="T * 0.6 * Math.max(0, each.hp / CREW[each.kind].hp)" height="3" :fill="each.hp / CREW[each.kind].hp > 0.5 ? '#46c46e' : '#e5484d'" />
    </g>
  </g>
</template>

<style scoped>
.room { fill: #2b3445; stroke: #0b0f16; stroke-width: 2; }
.room.pick { cursor: crosshair; }
.aimable:hover .room { fill: #3d4a61; }
.sys { pointer-events: none; opacity: 0.45; }
.sys.hurt { opacity: 0.3; }
.sys.broken { opacity: 0.15; filter: grayscale(1); }
.shield { fill: rgba(64, 160, 255, 0.07); stroke: rgba(110, 190, 255, 0.55); stroke-width: 2; pointer-events: none; }
.shield.flash { stroke: #c8ecff; stroke-width: 4; }
.fire { animation: flicker 0.4s infinite alternate; }
.fx { font-weight: 900; font-family: ui-monospace, monospace; paint-order: stroke; stroke: #0b0f16; stroke-width: 3px; }
.fx.hit { fill: #ff5a5f; }
.fx.miss { fill: #c9d1dc; }
.mark { fill: #ffd23f; font-weight: 900; font-family: ui-monospace, monospace; }
.crew.mine { cursor: pointer; }
@keyframes flicker { to { opacity: 0.7; } }
@media (prefers-reduced-motion: reduce) { .fire { animation: none; } }
</style>
