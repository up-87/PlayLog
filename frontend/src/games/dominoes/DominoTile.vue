<script setup lang="ts">
/** One domino, drawn in SVG units: [a] on the top (or left) half, [b] on the other; face down shows its back. */
const props = defineProps<{ a: number; b: number; x: number; y: number; vertical: boolean; down?: boolean; lit?: boolean }>()

/** Where the pips of [n] sit on a half of side 1. */
const SPOTS: Record<number, [number, number][]> = {
  0: [],
  1: [[0.5, 0.5]],
  2: [[0.25, 0.25], [0.75, 0.75]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.25, 0.22], [0.75, 0.22], [0.25, 0.5], [0.75, 0.5], [0.25, 0.78], [0.75, 0.78]],
}
const spots = (n: number, half: 0 | 1) => {
  const [ox, oy] = props.vertical ? [0, half] : [half, 0]
  // Lying, a six runs along the tile, not across it.
  return SPOTS[n]!.map(([sx, sy]) => (props.vertical ? [props.x + ox + sx, props.y + oy + sy] : [props.x + ox + sy, props.y + oy + sx]))
}
</script>

<template>
  <g>
    <rect :x="x + 0.06" :y="y + 0.08" :width="vertical ? 1 : 2" :height="vertical ? 2 : 1" fill="rgba(0,0,0,0.45)" />
    <rect :x="x" :y="y" :width="vertical ? 1 : 2" :height="vertical ? 2 : 1" :fill="down ? '#2f6f5e' : '#f7f1e1'" :stroke="lit ? '#ffd23f' : '#14120c'" :stroke-width="lit ? 0.12 : 0.06" />
    <template v-if="!down">
      <line v-if="vertical" :x1="x + 0.15" :x2="x + 0.85" :y1="y + 1" :y2="y + 1" stroke="#14120c" stroke-width="0.05" />
      <line v-else :x1="x + 1" :x2="x + 1" :y1="y + 0.15" :y2="y + 0.85" stroke="#14120c" stroke-width="0.05" />
      <circle v-for="([cx, cy], i) in [...spots(a, 0), ...spots(b, 1)]" :key="i" :cx="cx" :cy="cy" r="0.085" fill="#14120c" />
    </template>
    <rect v-else :x="x + 0.2" :y="y + 0.2" :width="vertical ? 0.6 : 1.6" :height="vertical ? 1.6 : 0.6" fill="none" stroke="#7fc4a8" stroke-width="0.06" />
  </g>
</template>
