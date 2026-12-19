<script setup lang="ts">
import { computed, ref, watch } from 'vue'

/**
 * A die in 3D: an ivory cube with rounded edges and sunken pips, that tumbles over several times
 * when [roll] changes and lands showing [value]; without a value (a die under a cup) its faces are
 * blank. [color] tints it (each player's dice their own); [held] lifts it, as a die put aside;
 * [lit] rings it, as a die that counts.
 */
const props = withDefaults(defineProps<{ value: number | null; roll?: number | string; size?: string; color?: string; held?: boolean; lit?: boolean; dim?: boolean }>(), { roll: 0, size: '3rem', color: '#fffdf5' })

/** The pips of each face on a 3 × 3 grid, by cell (0 top left … 8 bottom right). */
const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
/** Where each face sits on the cube, and how the cube turns to show it to the front. */
const FACES: { face: number; place: string }[] = [
  { face: 1, place: 'rotateY(0deg)' }, { face: 6, place: 'rotateY(180deg)' }, { face: 2, place: 'rotateY(90deg)' },
  { face: 5, place: 'rotateY(-90deg)' }, { face: 3, place: 'rotateX(90deg)' }, { face: 4, place: 'rotateX(-90deg)' },
]
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] }

/** Whole turns added with every roll, so the cube always tumbles forward, never back. */
const spins = ref({ x: 0, y: 0 })
const tumbling = ref(false)
let rolls = 0
watch(() => props.roll, () => {
  rolls++
  // A little different for every die and roll, but never random on the host: only how it looks.
  const turnsX = 2 + ((rolls * 7 + (props.value ?? 3)) % 3)
  const turnsY = 1 + ((rolls * 5 + (props.value ?? 2) * 3) % 3)
  spins.value = { x: spins.value.x + turnsX * 360, y: spins.value.y + turnsY * 360 }
  tumbling.value = true
  window.setTimeout(() => { tumbling.value = false }, 900)
})
const transform = computed(() => {
  const [x, y] = SHOW[props.value ?? 1]!
  return `rotateX(${x + spins.value.x}deg) rotateY(${y + spins.value.y}deg)`
})
</script>

<template>
  <span class="die" :class="{ held, lit, dim, tumbling }" :style="{ '--d': size, '--tint': color }" :data-die="value ?? 'hidden'" role="img" :aria-label="value ? String(value) : '?'">
    <span class="shadow" aria-hidden="true" />
    <span class="hop">
      <span class="cube" :style="{ transform }">
        <span v-for="side in FACES" :key="side.face" class="face" :style="{ transform: `${side.place} translateZ(calc(var(--d) / 2))` }">
          <template v-if="value !== null">
            <span v-for="cell in 9" :key="cell" class="cell"><span v-if="PIPS[side.face]!.includes(cell - 1)" class="pip" :class="{ red: side.face === 1 }" /></span>
          </template>
        </span>
      </span>
    </span>
  </span>
</template>

<style scoped>
.die { position: relative; display: inline-block; width: var(--d); height: var(--d); perspective: calc(var(--d) * 6); flex-shrink: 0; transition: transform 0.2s; }
.hop { position: absolute; inset: 0; }
.cube { position: absolute; inset: 0; transform-style: preserve-3d; transition: transform 0.9s cubic-bezier(0.2, 0.75, 0.25, 1.05); }
.face {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: repeat(3, 1fr) / repeat(3, 1fr);
  padding: 12%;
  border-radius: 18%;
  background: radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--tint) 70%, white), var(--tint) 55%, color-mix(in srgb, var(--tint) 82%, #000) 100%);
  box-shadow: inset 0 0 0 calc(var(--d) * 0.03) rgb(0 0 0 / 0.35), inset calc(var(--d) * -0.06) calc(var(--d) * -0.06) calc(var(--d) * 0.1) rgb(0 0 0 / 0.18);
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.cell { display: grid; place-items: center; }
.pip {
  width: 72%;
  height: 72%;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #4a463b, #14120c 70%);
  box-shadow: inset 0 calc(var(--d) * 0.02) calc(var(--d) * 0.02) rgb(0 0 0 / 0.8), 0 calc(var(--d) * 0.012) 0 rgb(255 255 255 / 0.55);
}
.pip.red { width: 95%; height: 95%; background: radial-gradient(circle at 35% 30%, #ff6b6b, #c0161d 70%); }
.shadow { position: absolute; left: 8%; right: 8%; bottom: -10%; height: 18%; border-radius: 50%; background: rgb(0 0 0 / 0.35); filter: blur(2px); transition: transform 0.2s, opacity 0.2s; }
/* A roll: the die hops up while it turns and bounces as it lands. */
.tumbling .hop { animation: die-hop 0.9s cubic-bezier(0.3, 0.6, 0.4, 1); }
.tumbling .shadow { animation: die-shadow 0.9s cubic-bezier(0.3, 0.6, 0.4, 1); }
.held { transform: translateY(-18%); }
.held .shadow { transform: scale(0.75); opacity: 0.6; }
.held .face { box-shadow: inset 0 0 0 calc(var(--d) * 0.06) var(--primary), inset calc(var(--d) * -0.06) calc(var(--d) * -0.06) calc(var(--d) * 0.1) rgb(0 0 0 / 0.18); }
.lit .face { box-shadow: inset 0 0 0 calc(var(--d) * 0.07) #1fbf4a, 0 0 calc(var(--d) * 0.25) rgb(31 191 74 / 0.6); }
.dim { opacity: 0.45; }
@keyframes die-hop { 0% { transform: translateY(0); } 30% { transform: translateY(-70%); } 62% { transform: translateY(0); } 76% { transform: translateY(-14%); } 88% { transform: translateY(0); } 94% { transform: translateY(-4%); } }
@keyframes die-shadow { 30% { transform: scale(0.45); opacity: 0.35; } 62% { transform: scale(1); opacity: 1; } 76% { transform: scale(0.85); } }
@media (prefers-reduced-motion: reduce) {
  .cube { transition: none; }
  .tumbling .hop, .tumbling .shadow { animation: none; }
}
</style>
