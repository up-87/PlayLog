<script setup lang="ts">
import { computed } from 'vue'
import type { MatchState } from '../match'
import type { Club } from '../model'
import { slotPlaces } from './pitch'

/**
 * The match from above, stylised: both elevens in their shapes, pushed up and back as the ball
 * goes, and the ball where the last thing happened. The home side plays to the right.
 */
const props = defineProps<{ state: MatchState; frame: number; home: Club; away: Club; flash?: 0 | 1 }>()

// [frame] changes with every minute: the state itself is changed in place.
const shift = computed(() => props.frame * 0 + (props.state.ball.x - 50) * 0.32)
function sidePlayers(index: 0 | 1) {
  const side = props.state.sides[index]
  const places = slotPlaces(side.formation)
  return side.on.map((id, slot) => {
    const place = places[slot]!
    // Upright places turned on their side: from our goal (bottom) to theirs (top) becomes left to right.
    const depth = (100 - place.y) * 0.9 + 3
    const x = index === 0 ? depth + shift.value : 100 - depth + shift.value
    const keeper = slot === 0
    return { id, slot, x: Math.max(2, Math.min(98, keeper ? (index === 0 ? 4 : 96) : x)), y: 6 + place.x * 0.52, keeper }
  }).filter((player) => player.id)
}
const homePlayers = computed(() => {
  void props.frame
  return sidePlayers(0)
})
const awayPlayers = computed(() => {
  void props.frame
  return sidePlayers(1)
})
const ball = computed(() => {
  void props.frame
  return { x: props.state.ball.x, y: 4 + props.state.ball.y * 0.56 }
})
/** How far apart two colours are, roughly. */
function distance(a: string, b: string) {
  const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
  const [x, y] = [rgb(a), rgb(b)]
  return Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!)
}
/** The away side changes to its second colour where the shirts would clash. */
const awayShirt = computed(() => (distance(props.home.colors[0], props.away.colors[0]) < 120 ? props.away.colors[1] : props.away.colors[0]))
const kit = (club: Club, keeper: boolean) => (keeper ? '#f59e0b' : club === props.away ? awayShirt.value : club.colors[0])
</script>

<template>
  <svg viewBox="0 0 100 60" class="pitch-view mx-auto block w-full max-w-[calc(32svh*5/3)] border-2 border-foreground" role="img" aria-hidden="true" data-pitch-view>
    <rect width="100" height="60" fill="#2f8f3a" />
    <rect v-for="n in 5" :key="n" :x="(n - 1) * 20" width="10" height="60" fill="#2a8235" />
    <rect x="1" y="1" width="98" height="58" fill="none" stroke="#fff" stroke-width="0.4" opacity="0.8" />
    <line x1="50" y1="1" x2="50" y2="59" stroke="#fff" stroke-width="0.4" opacity="0.8" />
    <circle cx="50" cy="30" r="7" fill="none" stroke="#fff" stroke-width="0.4" opacity="0.8" />
    <rect x="1" y="17" width="12" height="26" fill="none" stroke="#fff" stroke-width="0.4" opacity="0.8" />
    <rect x="87" y="17" width="12" height="26" fill="none" stroke="#fff" stroke-width="0.4" opacity="0.8" />
    <rect x="0" y="26" width="1.2" height="8" :fill="flash === 1 ? '#facc15' : '#fff'" />
    <rect x="98.8" y="26" width="1.2" height="8" :fill="flash === 0 ? '#facc15' : '#fff'" />
    <g v-for="player in homePlayers" :key="`h${player.id}`" class="mover" :style="{ transform: `translate(${player.x}px, ${player.y}px)` }">
      <circle r="2" :fill="kit(home, player.keeper)" stroke="#000" stroke-width="0.4" />
    </g>
    <g v-for="player in awayPlayers" :key="`a${player.id}`" class="mover" :style="{ transform: `translate(${player.x}px, ${player.y}px)` }">
      <circle r="2" :fill="kit(away, player.keeper)" stroke="#fff" stroke-width="0.4" />
    </g>
    <g class="mover ball" :style="{ transform: `translate(${ball.x}px, ${ball.y}px)` }">
      <circle r="1.3" fill="#fff" stroke="#000" stroke-width="0.3" />
    </g>
  </svg>
</template>

<style scoped>
.pitch-view { box-shadow: 4px 4px 0 var(--hard-shadow); }
.mover { transition: transform 420ms ease-in-out; }
.ball { transition-duration: 300ms; }
@media (prefers-reduced-motion: reduce) { .mover { transition: none; } }
</style>
