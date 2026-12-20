<script setup lang="ts">
import { computed } from 'vue'

/**
 * The ground from above, as it grows: an old main stand and some terraces at first, then stands on
 * every side, roofs, a second tier, closed corners; floodlights, and a scoreboard as good as it is.
 */
const props = defineProps<{ stands: number; board: number; colors: readonly [string, string]; building?: string }>()

const seats = (n: number, x: number, y: number, w: number, h: number, color: string) =>
  Array.from({ length: n }, (_, i) => ({ x: x + (w / n) * i, y, w: w / n - 0.6, h, color }))
const blocks = computed(() => {
  const level = props.stands
  const [main, trim] = props.colors
  const out: { x: number; y: number; w: number; h: number; color: string }[] = []
  // The main stand from the start; the others as the ground grows.
  out.push(...seats(8, 22, 64, 56, 7 + (level >= 4 ? 3 : 0), main))
  if (level >= 1) out.push(...seats(8, 22, level >= 4 ? 3 : 6, 56, 7 + (level >= 4 ? 3 : 0), trim === '#ffffff' ? '#9ca3af' : trim))
  else out.push({ x: 26, y: 9, w: 48, h: 3, color: '#a8a29e' })
  if (level >= 2) {
    out.push({ x: 8, y: 20, w: 9 + (level >= 4 ? 3 : 0), h: 34, color: '#78716c' })
    out.push({ x: 83 - (level >= 4 ? 3 : 0), y: 20, w: 9 + (level >= 4 ? 3 : 0), h: 34, color: '#78716c' })
  } else out.push({ x: 11, y: 24, w: 4, h: 26, color: '#a8a29e' }, { x: 85, y: 24, w: 4, h: 26, color: '#a8a29e' })
  if (level >= 5) out.push({ x: 8, y: 6, w: 12, h: 12, color: '#57534e' }, { x: 80, y: 6, w: 12, h: 12, color: '#57534e' }, { x: 8, y: 56, w: 12, h: 12, color: '#57534e' }, { x: 80, y: 56, w: 12, h: 12, color: '#57534e' })
  return out
})
const roofed = computed(() => props.stands >= 3)
const lights = computed(() => (props.stands >= 2 ? [[6, 4], [94, 4], [6, 70], [94, 70]] : props.stands >= 1 ? [[20, 60], [80, 60]] : []))
const BOARD_COLORS = ['#14532d', '#111111', '#1c1917', '#0f172a']
</script>

<template>
  <svg viewBox="0 0 100 76" class="mx-auto block w-full max-w-[calc(30svh*100/76)] border-2 border-foreground bg-[#6b8f4e] shadow-[4px_4px_0_var(--hard-shadow)]" role="img" :aria-label="`stadium level ${stands}`" data-stadium>
    <rect x="0" y="0" width="100" height="76" fill="#7a9a5a" />
    <rect v-if="stands >= 6" x="4" y="1" width="92" height="74" rx="10" fill="#44403c" />
    <!-- The pitch. -->
    <rect x="20" y="17" width="60" height="42" fill="#2f8f3a" stroke="#fff" stroke-width="0.6" />
    <rect v-for="n in 6" :key="n" :x="20 + (n - 1) * 10" y="17" width="5" height="42" fill="#2a8235" />
    <line x1="50" y1="17" x2="50" y2="59" stroke="#fff" stroke-width="0.5" />
    <circle cx="50" cy="38" r="5" fill="none" stroke="#fff" stroke-width="0.5" />
    <rect x="20" y="29" width="7" height="18" fill="none" stroke="#fff" stroke-width="0.5" />
    <rect x="73" y="29" width="7" height="18" fill="none" stroke="#fff" stroke-width="0.5" />
    <!-- The stands. -->
    <rect v-for="(block, index) in blocks" :key="index" :x="block.x" :y="block.y" :width="block.w" :height="block.h" :fill="block.color" stroke="#1f1d16" stroke-width="0.3" />
    <rect v-if="roofed" x="21" :y="stands >= 4 ? 73.5 : 70.5" width="58" height="1.2" fill="#e7e5e4" />
    <!-- The scoreboard. -->
    <g data-stadium-board>
      <rect x="40" y="0.5" width="20" height="5" :fill="BOARD_COLORS[board]" stroke="#1f1d16" stroke-width="0.4" />
      <text x="50" y="4.2" text-anchor="middle" font-size="3.2" font-family="monospace" font-weight="bold" :fill="board === 0 ? '#fff' : board === 1 ? '#facc15' : board === 2 ? '#f59e0b' : '#38bdf8'">1:0</text>
    </g>
    <g v-for="([x, y], index) in lights" :key="`l${index}`">
      <rect :x="x! - 0.6" :y="y!" width="1.2" height="5" fill="#57534e" />
      <rect :x="x! - 2" :y="y! - 1.2" width="4" height="1.6" fill="#fef08a" stroke="#1f1d16" stroke-width="0.2" />
    </g>
    <text v-if="building" x="94" y="74" text-anchor="end" font-size="6">🏗️</text>
  </svg>
</template>
