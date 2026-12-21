<script setup lang="ts">
import { computed } from 'vue'
import type { MatchState } from '../match'
import { FORMATIONS, type Club } from '../model'
import { slotPlaces } from './pitch'

/**
 * The match from above, stylised: both elevens in their shapes, each player on his own way. The
 * lines follow the ball by their part (defenders hold, forwards push), the side with the ball
 * pushes up and spreads, the other drops and closes in around the ball, the nearest player of each
 * goes for it and one more comes to help; everyone wanders a little and moves at his own pace. The
 * home side plays to the right.
 */
const props = defineProps<{ state: MatchState; frame: number; home: Club; away: Club; flash?: 0 | 1 }>()

/** A steady number in [−1, 1] for a player and a minute: his own little wandering. */
function wobble(id: number, frame: number, salt: number) {
  const value = Math.sin(id * 12.9898 + frame * 78.233 + salt * 37.719) * 43758.5453
  return (value - Math.floor(value)) * 2 - 1
}
/** How much each line follows the ball up and down the pitch, and across. */
const FOLLOW = { df: [0.28, 0.18], mf: [0.42, 0.3], fw: [0.5, 0.22] } as const

function sidePlayers(index: 0 | 1) {
  const state = props.state
  const side = state.sides[index]
  const places = slotPlaces(side.formation)
  const [df, mf] = FORMATIONS[side.formation]
  const frame = props.frame
  const attacking = state.holder === index
  // The ball as this side sees it: 0 at its own goal, 100 at the other.
  const ballDepth = index === 0 ? state.ball.x : 100 - state.ball.x
  const ballWidth = state.ball.y
  const spots = side.on.map((id, slot) => {
    if (!id) return undefined
    const place = places[slot]!
    if (slot === 0) {
      // The keeper stays on his line, a step out when the ball comes close.
      const out = ballDepth < 25 ? 4 : 1
      return { id, slot, depth: out, width: 50 + (ballWidth - 50) * 0.25, keeper: true }
    }
    const line = slot <= df ? 'df' : slot <= df + mf ? 'mf' : 'fw'
    const [up, across] = FOLLOW[line]
    let depth = 100 - place.y + (ballDepth - 50) * up + (attacking ? 7 : -5) * (line === 'df' ? 0.6 : 1)
    // With the ball the side spreads; without it, it closes in towards the ball.
    let width = place.x + (ballWidth - place.x) * (attacking ? across * 0.6 : across * 1.6)
    if (attacking) width = 50 + (width - 50) * 1.12
    depth += wobble(id, frame, 1) * 3
    width += wobble(id, frame, 2) * 4
    return { id, slot, depth, width, keeper: false }
  })
  // The nearest goes for the ball, the next one comes to help.
  const near = spots
    .filter((spot): spot is NonNullable<typeof spot> => !!spot && !spot.keeper)
    .map((spot) => ({ spot, gap: Math.hypot(spot.depth - ballDepth, (spot.width - ballWidth) * 0.6) }))
    .sort((a, b) => a.gap - b.gap)
  near.slice(0, 2).forEach(({ spot }, rank) => {
    const pull = rank === 0 ? (attacking ? 0.85 : 0.7) : 0.3
    spot.depth += (ballDepth - (attacking ? 1.5 : -2.5) - spot.depth) * pull
    spot.width += (ballWidth - spot.width) * pull
  })
  return spots
    .filter((spot): spot is NonNullable<typeof spot> => !!spot)
    .map((spot) => {
      const depth = Math.max(2, Math.min(97, spot.depth))
      const x = index === 0 ? 2 + depth * 0.96 : 98 - depth * 0.96
      // Each at his own pace: some quicker to react than others.
      const pace = 320 + Math.round((wobble(spot.id, 0, 3) + 1) * 170)
      const delay = Math.round((wobble(spot.id, frame, 4) + 1) * 60)
      return { id: spot.id, slot: spot.slot, x, y: 6 + Math.max(0, Math.min(100, spot.width)) * 0.48 + 3, keeper: spot.keeper, pace, delay }
    })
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
    <g v-for="player in homePlayers" :key="`h${player.id}`" class="mover" :style="{ transform: `translate(${player.x}px, ${player.y}px)`, transitionDuration: `${player.pace}ms`, transitionDelay: `${player.delay}ms` }">
      <circle r="2" :fill="kit(home, player.keeper)" stroke="#000" stroke-width="0.4" />
    </g>
    <g v-for="player in awayPlayers" :key="`a${player.id}`" class="mover" :style="{ transform: `translate(${player.x}px, ${player.y}px)`, transitionDuration: `${player.pace}ms`, transitionDelay: `${player.delay}ms` }">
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
